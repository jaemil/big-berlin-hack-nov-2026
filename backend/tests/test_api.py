"""Integration tests against a throwaway database on the configured ClickHouse."""

import os
import uuid

import pytest
from fastapi.testclient import TestClient

if not os.environ.get("CLICKHOUSE_HOST"):
    from app import config  # noqa: F401 - loads .env

if not os.environ.get("CLICKHOUSE_HOST"):
    pytest.skip("CLICKHOUSE_HOST not set", allow_module_level=True)

from app import db  # noqa: E402
from app.cli import DEMO_VISIT, seed  # noqa: E402
from app.main import app  # noqa: E402

CABINET = "9e18fc3f-02f8-4064-bc94-9179ee9393de"
SIGNATURE = "e0d8bd3b-0d3e-4a17-b804-9d4e11145ecd"


@pytest.fixture(scope="module")
def client():
    name = f"site_visit_test_{uuid.uuid4().hex[:8]}"
    db.migrate(name)
    store = db.Store(db.connect(database=name))
    seed(store)
    app.dependency_overrides[db.store] = lambda: store
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        db.connect(database="default").command(f"DROP DATABASE IF EXISTS {name}")


def test_seeded_checklist(client):
    body = client.get(f"/api/visits/{DEMO_VISIT}/checklist").json()
    statuses = {f["item_id"]: f["current"]["status"] for f in body["fields"]}
    assert statuses[CABINET] == "conflict"
    assert body["flags"][0]["severity"] == "critical"
    assert {"flag_cabinet", "flag_nameplate", "flag_dob"} <= {f["flag_id"] for f in body["flags"]}
    assert statuses["b4da743f-5a00-4b3f-b8d5-2a2760ad8a3a"] == "filled"  # hot water, from the basement clip
    assert all(f["current"]["source"] == "ai" for f in body["fields"])


def test_correction_wins_and_keeps_history(client):
    r = client.post(f"/api/visits/{DEMO_VISIT}/fields/{CABINET}/corrections",
                    json={"value": {"option": "yes"}, "status": "filled", "note": "Confirmed on call"})
    assert r.status_code == 201
    field = r.json()
    assert field["current"]["source"] == "human"
    assert field["ai_suggestion"]["status"] == "conflict"

    # A later AI rerun must not override the human value.
    client.post(f"/api/visits/{DEMO_VISIT}/fields",
                json=[{"item_id": CABINET, "status": "needs_human", "value": None}])
    current = next(f for f in client.get(f"/api/visits/{DEMO_VISIT}/checklist").json()["fields"]
                   if f["item_id"] == CABINET)
    assert current["current"]["source"] == "human"
    assert current["ai_suggestion"]["status"] == "needs_human"

    history = client.get(f"/api/visits/{DEMO_VISIT}/fields/{CABINET}/history").json()
    assert [h["source"] for h in history] == ["ai", "human", "ai"]

    open_flags = client.get(f"/api/visits/{DEMO_VISIT}/checklist?open_flags_only=true").json()["flags"]
    assert not any(f["item_id"] == CABINET for f in open_flags)


def test_ai_cannot_sign(client):
    r = client.post(f"/api/visits/{DEMO_VISIT}/fields",
                    json=[{"item_id": SIGNATURE, "status": "filled", "value": "signed"}])
    assert r.status_code == 422


def test_unknown_item_rejected(client):
    r = client.post(f"/api/visits/{DEMO_VISIT}/fields/not-an-item/corrections", json={"status": "filled"})
    assert r.status_code == 422


def test_new_visit_processing_reports_skipped_stages(client):
    visit = client.post("/api/visits", json={"address": "Teststraße 1"}).json()
    vid = visit["visit_id"]
    client.post(f"/api/visits/{vid}/media", json={"kind": "clip", "uri": "s3://x.mp4", "mime": "video/mp4"})
    r = client.post(f"/api/visits/{vid}/process")
    assert r.status_code == 202
    # TestClient runs background tasks before returning.
    progress = client.get(f"/api/visits/{vid}/progress").json()
    assert progress["status"] == "ready"
    assert {s["status"] for s in progress["stages"]} == {"skipped"}
    assert len(client.get(f"/api/visits/{vid}/media").json()) == 1


BOX = "2dd18f63-5bfd-474b-81d0-f7a8f4ebc287"
BOX_SLOT = "d9ccf6b2-9ec7-43bb-b41a-c7a26471bcd0"


def test_transcript_segments_can_be_registered(client):
    vid = client.post("/api/visits", json={"address": "Teststraße 2"}).json()["visit_id"]
    media = client.post(f"/api/visits/{vid}/media", json={"kind": "transcript", "uri": "t.json"}).json()
    seg = {"start_s": 1.5, "end_s": 3, "speaker": "Homeowner", "text": "The tank is new."}
    r = client.post(f"/api/visits/{vid}/media/{media['media_id']}/segments", json=[seg])
    assert r.status_code == 201
    assert [s["text"] for s in client.get(f"/api/visits/{vid}/transcript").json()] == ["The tank is new."]
    assert client.post(f"/api/visits/{vid}/media/nope/segments", json=[seg]).status_code == 404


def test_flag_follows_status_change(client):
    vid = client.post("/api/visits", json={"address": "Teststraße 3"}).json()["visit_id"]
    for status in ["missing", "conflict"]:
        client.post(f"/api/visits/{vid}/fields", json=[{"item_id": BOX, "part_id": BOX_SLOT, "status": status}])
    flags = client.get(f"/api/visits/{vid}/checklist?open_flags_only=true").json()["flags"]
    assert [f["kind"] for f in flags] == ["conflict"]


def test_field_keys_are_unambiguous(client):
    option = "b174a574"  # a Radio option is not a field key
    radio = client.get("/api/checklist/template").json()
    part = next(p["id"] for b in radio["blocks"] for s in b["segments"] for i in s["items"]
                if i["id"] == CABINET for p in i["parts"] if p["id"].startswith(option))
    r = client.post(f"/api/visits/{DEMO_VISIT}/fields/{CABINET}/corrections",
                    json={"part_id": part, "status": "filled"})
    assert r.status_code == 422
    r = client.post(f"/api/visits/{DEMO_VISIT}/fields/{BOX}/corrections", json={"status": "filled"})
    assert r.status_code == 422


def test_upload_and_serve_media_and_facts(client):
    vid = client.post("/api/visits", json={"address": "Uploadstraße 4"}).json()["visit_id"]
    payload = b'{"segments":[{"timeSeconds":1.0,"speaker":"Speaker 1","text":"Test line"}]}'
    r = client.post(
        f"/api/visits/{vid}/upload",
        files=[("files", ("visit.json", payload, "application/json"))],
    )
    assert r.status_code == 201
    uploaded = r.json()
    assert len(uploaded) == 1
    assert uploaded[0]["kind"] == "transcript"
    media_id = uploaded[0]["media_id"]

    # Transcript segments were automatically parsed and saved on upload
    tx = client.get(f"/api/visits/{vid}/transcript").json()
    assert [s["text"] for s in tx] == ["Test line"]

    # Media endpoint serves back the exact uploaded bytes
    served = client.get(f"/api/media/{vid}/{media_id}")
    assert served.status_code == 200
    assert served.content == payload

    # Facts endpoint returns empty list before processing
    assert client.get(f"/api/visits/{vid}/facts").json() == []


def test_media_serving_blocks_repo_and_cross_visit_paths(client):
    vid1 = client.post("/api/visits", json={"address": "Sec A"}).json()["visit_id"]
    vid2 = client.post("/api/visits", json={"address": "Sec B"}).json()["visit_id"]

    # Upload a legitimate file to visit 1
    up = client.post(
        f"/api/visits/{vid1}/upload",
        files=[("files", ("secret.txt", b"Homeowner: private note", "text/plain"))],
    ).json()[0]
    visit1_local = up["meta"]["local_path"]

    # Attempt to register .env and visit 1's local path under visit 2 via public /media API
    m_env = client.post(
        f"/api/visits/{vid2}/media",
        json={"kind": "photo", "uri": ".env", "meta": {"local_path": ".env"}},
    ).json()
    m_other = client.post(
        f"/api/visits/{vid2}/media",
        json={"kind": "photo", "uri": visit1_local, "meta": {"local_path": visit1_local}},
    ).json()
    assert "local_path" not in m_env["meta"]
    assert client.get(f"/api/media/{vid2}/{m_env['media_id']}").status_code == 404
    assert client.get(f"/api/media/{vid2}/{m_other['media_id']}").status_code == 404


def test_upload_invalid_transcript_returns_422_without_partial_writes(client):
    vid = client.post("/api/visits", json={"address": "Bad Upload"}).json()["visit_id"]
    r = client.post(
        f"/api/visits/{vid}/upload",
        files=[
            ("files", ("good.txt", b"Consultant: hello", "text/plain")),
            ("files", ("broken.json", b'{"segments":[{"timeSeconds":"not-a-number","text":"hi"}]}', "application/json")),
        ],
    )
    assert r.status_code == 422
    assert "broken.json" in r.text
    # Entire batch rolled back: neither media nor transcript segments saved
    assert client.get(f"/api/visits/{vid}/media").json() == []
    assert client.get(f"/api/visits/{vid}/transcript").json() == []


def test_facts_latest_run_only_and_flag_reconciliation(client):
    from app.models import FactRecord

    store = app.dependency_overrides[db.store]()
    vid = client.post("/api/visits", json={"address": "Rerunstraße 9"}).json()["visit_id"]

    # Two sequential fact batches -> GET /facts returns only the latest batch (no duplicates)
    store.add_facts(vid, [FactRecord(item_id=CABINET, value={"text": "run1"}, quote="run1")])
    store.add_facts(vid, [FactRecord(item_id=CABINET, value={"text": "run2"}, quote="run2")])
    facts = client.get(f"/api/visits/{vid}/facts").json()
    assert [f["quote"] for f in facts] == ["run2"]

    # Stale curated flags can be resolved cleanly
    store.add_flags(vid, [("flag_old_stale", CABINET, "", "review", "overlooked", "Old flag")])
    open_before = store.flags(vid, open_only=True)
    assert any(f.flag_id == "flag_old_stale" for f in open_before)
    store.resolve_flags(vid, open_before)
    assert store.flags(vid, open_only=True) == []


def test_customer_phone_is_internal_only(client):
    assert client.get(f"/api/visits/{DEMO_VISIT}/contact").status_code == 404
    assert client.get(f"/internal/visits/{DEMO_VISIT}/contact").json() == {"phone": "4915100000024"}
    assert client.get("/internal/visits/nope/contact").status_code == 404


def test_internal_contact_requires_token_when_set(client, monkeypatch):
    monkeypatch.setenv("INTERNAL_API_TOKEN", "s3cret")
    assert client.get(f"/internal/visits/{DEMO_VISIT}/contact").status_code == 403
    ok = client.get(f"/internal/visits/{DEMO_VISIT}/contact", headers={"x-internal-token": "s3cret"})
    assert ok.status_code == 200


def test_normalize_phone():
    assert db.normalize_phone("+49 176 1234 5678") == "4917612345678"
    assert db.normalize_phone("0176 12345678") == "4917612345678"
    assert db.normalize_phone("0049 30 123456") == "4930123456"
    assert db.normalize_phone("12") == ""
