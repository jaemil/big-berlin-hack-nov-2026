"""uv run python -m app.cli migrate | seed | process <file1> [file2 ...]"""

from pathlib import Path
import sys

from . import checklist, pipeline, storage
from .db import Store, connect, migrate, new_id
from .models import EvidenceRef, FieldSuggestion, MediaCreate

DEMO_VISIT = "demo-lindenstrasse-24"


def option(item_id: str, text: str) -> str:
    return next(p["id"] for p in checklist.items()[item_id]["parts"] if p.get("text") == text)


def seed(s: Store, visit_id: str = DEMO_VISIT) -> None:
    """The scripted boiler-room visit from lib/visit.ts. Fictional demo data."""
    if s.get_visit(visit_id):
        print(f"{visit_id} already exists; nothing to do")
        return
    s.create_visit("Lindenstraße 24, Berlin", "scripted", visit_id=visit_id)
    clip = s.add_media(visit_id, MediaCreate(kind="clip", uri="data/demo/meter-room-walkin.mp4",
                                             mime="video/mp4", duration_s=75, space="boiler_room"))
    stills = {
        name: s.add_media(visit_id, MediaCreate(kind="still", uri=f"/{name}.webp", mime="image/webp",
                                                space=space)).media_id
        for name, space in [("cabinet", "meter_cabinet"), ("tank", "boiler_room"),
                            ("height", "boiler_room"), ("location", "boiler_room")]
    }
    lines = [
        ("seg_cabinet", 18, "Consultant", "This is the original meter cabinet. We should allow for a replacement."),
        ("seg_tank", 32, "Homeowner", "I thought the hot water came from an instantaneous heater."),
        ("seg_height", 46, "Consultant", "The ceiling measures two metres and two centimetres here."),
        ("seg_location", 64, "Consultant", "We have space for the indoor unit here beside the pipework."),
    ]
    s.add_transcript_segments(visit_id, clip.media_id, [
        {"segment_id": sid, "start_s": t, "end_s": t + 4, "speaker": who, "text": text}
        for sid, t, who, text in lines
    ])

    def ev(key: str, t: float, who: str, quote: str, space: str) -> list[EvidenceRef]:
        return [
            EvidenceRef(source="transcript", media_id=clip.media_id, segment_id=f"seg_{key}", ts_s=t,
                        speaker=who, quote=quote, space=space),
            EvidenceRef(source="media", media_id=stills[key], ts_s=t, space=space),
        ]

    cabinet = "9e18fc3f-02f8-4064-bc94-9179ee9393de"
    tank = "b4da743f-5a00-4b3f-b8d5-2a2760ad8a3a"
    box = "2dd18f63-5bfd-474b-81d0-f7a8f4ebc287"
    indoor = "7715652d-e2de-475b-9653-781ce74620f3"
    s.add_flag(visit_id, cabinet, "", "critical", "overlooked",
               "Old meter cabinet: allow for a replacement cabinet", flag_id="flag_cabinet")
    s.add_suggestions(visit_id, [
        FieldSuggestion(item_id=cabinet, value={"option": option(cabinet, "Not sure")}, status="needs_human",
                        confidence=0.6, note="Original cabinet; replacement to confirm",
                        evidence=ev("cabinet", 18, *lines[0][2:], "meter_cabinet")),
        FieldSuggestion(item_id=tank, value={"options": [option(tank, "Hot water storage tank")]},
                        status="conflict", confidence=0.35,
                        note="Photo shows a storage tank; homeowner mentions an instantaneous heater",
                        evidence=ev("tank", 32, *lines[1][2:], "boiler_room")),
        FieldSuggestion(item_id=box, part_id="d9ccf6b2-9ec7-43bb-b41a-c7a26471bcd0", value=None,
                        status="missing", note="No usable frame of the connection box"),
        FieldSuggestion(item_id=indoor, part_id="30ec4aa4-f3d4-4958-adc6-c342358069c9",
                        value={"media_id": stills["location"]}, status="filled", confidence=0.9,
                        evidence=ev("location", 64, *lines[3][2:], "boiler_room")),
    ])
    s.set_visit_status(visit_id, "ready")
    print(f"seeded {visit_id}")


def process_files(s: Store, paths: list[str], address: str = "CLI Site Visit") -> None:
    visit = s.create_visit(address, "imported")
    for raw in paths:
        p = Path(raw).resolve()
        if not p.is_file():
            raise SystemExit(f"file not found: {raw}")
        kind, mime = storage.classify_upload(p.name)
        mid = new_id("media")
        m = s.add_media(
            visit.visit_id,
            MediaCreate(
                kind=kind,
                uri=f"/api/media/{visit.visit_id}/{mid}",
                mime=mime,
                meta={"local_path": str(p), "filename": p.name},
            ),
            media_id=mid,
        )
        if kind == "transcript":
            segs = storage.parse_transcript_bytes(p.read_bytes(), p.name)
            if segs:
                s.add_transcript_segments(visit.visit_id, m.media_id, segs)
    run_id = pipeline.start_run(s, visit.visit_id)
    assert run_id is not None
    pipeline.run(s, visit.visit_id, run_id)
    fields = s.fields(visit.visit_id)
    flags = s.flags(visit.visit_id, open_only=True)
    filled = sum(1 for f in fields if f.current.status == "filled")
    conflicts = sum(1 for f in fields if f.current.status == "conflict")
    missing = sum(1 for f in fields if f.current.status == "missing")
    print(f"visit={visit.visit_id} status={s.get_visit(visit.visit_id).status}")
    print(f"fields={len(fields)} filled={filled} conflict={conflicts} missing={missing} open_flags={len(flags)}")
    for fl in flags:
        print(f"  [{fl.severity}/{fl.kind}] {fl.message}")


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "migrate":
        migrate()
        print("schema up to date")
    elif cmd == "seed":
        migrate()
        seed(Store(connect()))
    elif cmd == "process" and len(sys.argv) > 2:
        migrate()
        process_files(Store(connect()), sys.argv[2:])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
