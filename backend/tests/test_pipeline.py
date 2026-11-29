"""Unit tests for checklist schema, transcript parsing, Gradium grouping, and deterministic resolution."""

from types import SimpleNamespace

from app import checklist, llm, resolver, storage


def test_classify_all_supported_uploads():
    assert storage.classify_upload("walkthrough.mp4")[0] == "clip"
    assert storage.classify_upload("note.mp3")[0] == "clip"
    assert storage.classify_upload("voice.wav")[0] == "clip"
    assert storage.classify_upload("roof.jpeg")[0] == "photo"
    assert storage.classify_upload("power_of_attorney.pdf") == ("photo", "application/pdf")
    assert storage.classify_upload("transcript-1.json")[0] == "transcript"
    assert storage.classify_upload("notes.txt")[0] == "transcript"
    assert storage.classify_upload("captions.vtt")[0] == "transcript"


def test_parse_transcript_formats():
    reonic = b'{"meetingName":"Test","segments":[{"timeSeconds":3.2,"speaker":"Speaker 1","text":"Hello"},{"timeSeconds":6.5,"speaker":"Speaker 2","text":"Hi"}]}'
    segs = storage.parse_transcript_bytes(reonic, "t.json")
    assert len(segs) == 2
    assert segs[0]["start_s"] == 3.2
    assert segs[0]["speaker"] == "Speaker 1"

    vtt = b"WEBVTT\n\n00:00:01.000 --> 00:00:03.500\nConsultant: Let's check the meter.\n"
    vsegs = storage.parse_transcript_bytes(vtt, "t.vtt")
    assert len(vsegs) == 1
    assert vsegs[0]["speaker"] == "Consultant"
    assert vsegs[0]["start_s"] == 1.0

    txt = b"Homeowner: The roof is new.\nConsultant: Great.\n"
    tsegs = storage.parse_transcript_bytes(txt, "notes.txt")
    assert len(tsegs) == 2
    assert tsegs[0]["speaker"] == "Homeowner"

    # Strict validation rejects JSON null and non-finite timestamps (NaN / Infinity)
    import pytest

    for bad in (
        b"null",
        b'{"segments":[{"timeSeconds":"NaN","text":"hi"}]}',
        b'{"segments":[{"timeSeconds":"Infinity","text":"hi"}]}',
        f'{{"segments":[{{"timeSeconds":{10**309},"text":"hi"}}]}}'.encode(),
    ):
        with pytest.raises(ValueError):
            storage.parse_transcript_bytes(bad, "bad.json", strict=True)


def test_gradium_timestamp_grouping():
    toks = [
        SimpleNamespace(text="Ah,", start_s=0.0, stop_s=0.0),
        SimpleNamespace(text="Mr.", start_s=3.76, stop_s=3.76),
        SimpleNamespace(text="Hopf.", start_s=4.2, stop_s=4.4),
        SimpleNamespace(text="This", start_s=6.0, stop_s=6.0),
        SimpleNamespace(text="way.", start_s=6.5, stop_s=6.7),
    ]
    segs = llm.group_gradium_timestamps(toks)
    assert len(segs) == 2
    assert segs[0]["text"] == "Ah, Mr. Hopf."
    assert segs[0]["start_s"] > 3.0
    assert segs[1]["text"] == "This way."


def test_generic_conditional_action_evaluation():
    mini_template = {
        "type": "h360Offer",
        "blocks": [
            {
                "name": "HP",
                "segments": [
                    {
                        "name": "Basics",
                        "items": [
                            {
                                "id": "item-1111",
                                "type": "Radio",
                                "title": "Solar thermal?",
                                "required": True,
                                "parts": [
                                    {"id": "part-yes", "text": "Yes"},
                                    {"id": "part-no", "text": "No"},
                                ],
                            },
                            {
                                "id": "item-2222",
                                "type": "Freetext",
                                "title": "Solar details",
                                "required": True,
                                "conditionalAction": {
                                    "action": "show",
                                    "condition": {
                                        "type": "partFilled",
                                        "filled": True,
                                        "itemId": "item-1111",
                                        "partId": "part-yes",
                                    },
                                },
                            },
                        ],
                    }
                ],
            }
        ],
    }
    specs = checklist.extract_field_specs(mini_template)
    hidden_when_no = checklist.evaluate_conditions(specs, {"item-1111": {"part-no"}})
    assert ("item-2222", "") in hidden_when_no
    hidden_when_yes = checklist.evaluate_conditions(specs, {"item-1111": {"part-yes"}})
    assert ("item-2222", "") not in hidden_when_yes


def test_resolution_k1_to_k8_conflicts_and_flags():
    facts = [
        # K1: estimate 6m -> measured 3.60m (< 5 m) + critical TA Lärm flag
        resolver.ExtractedFact(
            item_id=resolver.ID_DISTANCE,
            option_id="47566c1b",  # 5-10 m
            source_kind="estimate",
            segment_idx=10,
            ts_s=50.0,
            speaker="Homeowner",
            quote="Six metres at least.",
        ),
        resolver.ExtractedFact(
            item_id=resolver.ID_DISTANCE,
            option_id="4039a434",  # < 5 m
            source_kind="measurement",
            segment_idx=12,
            ts_s=62.0,
            speaker="Consultant",
            quote="Measured 3.60 m to the neighbour's window.",
        ),
        # K2 + Photo conflict: homeowner says beaver tail, photo shows Frankfurt pan tile -> conflict
        resolver.ExtractedFact(
            item_id=resolver.ID_TILE_TYPE,
            option_id="1b6d6905",  # Beaver tail
            source_kind="homeowner_statement",
            segment_idx=20,
            ts_s=100.0,
            speaker="Homeowner",
            quote="They're beaver tails, I think.",
        ),
        resolver.ExtractedFact(
            item_id=resolver.ID_TILE_TYPE,
            option_id="60547455",  # Frankfurt pan tile
            source_kind="visual",
            confidence=0.92,
            media_id="media_tile",
            space="roof",
            quote="Close-up shows concrete Frankfurt pan tiles.",
        ),
        # K3: timeline ASAP superseded by 4-6 months; consultant proposal ignored
        resolver.ExtractedFact(
            item_id=resolver.ID_TIMELINE,
            option_id="01f71abe",  # ASAP
            source_kind="homeowner_statement",
            utterance_kind="wish",
            segment_idx=5,
            speaker="Homeowner",
            quote="As soon as possible.",
        ),
        resolver.ExtractedFact(
            item_id=resolver.ID_TIMELINE,
            option_id="74500378",  # 4-6 months
            source_kind="homeowner_statement",
            utterance_kind="wish",
            segment_idx=90,
            speaker="Homeowner",
            quote="Realistically 4 to 6 months from now.",
        ),
        resolver.ExtractedFact(
            item_id=resolver.ID_TIMELINE,
            option_id="eae19f44",  # 2-3 months
            source_kind="consultant_statement",
            utterance_kind="consultant_proposal",
            segment_idx=95,
            speaker="Consultant",
            quote="We could squeeze you in in 2 months.",
        ),
        # K5: company PV is other_entity -> ignored!
        resolver.ExtractedFact(
            item_id=resolver.ID_EXISTING_PV,
            option_id="3ce3e0ff",  # Yes
            source_kind="homeowner_statement",
            target_entity="other_entity",
            segment_idx=30,
            speaker="Homeowner",
            quote="I have two big systems at my company.",
        ),
        resolver.ExtractedFact(
            item_id=resolver.ID_EXISTING_PV,
            option_id="92e943e4",  # No
            source_kind="homeowner_statement",
            target_entity="this_house",
            segment_idx=31,
            speaker="Homeowner",
            quote="No, nothing here at this house.",
        ),
        # K4: Checkbox union (storage tank + attic instantaneous heater)
        resolver.ExtractedFact(
            item_id=resolver.ID_HOT_WATER,
            option_ids=["9bf40ee2"],  # Hot water storage tank
            source_kind="homeowner_statement",
            segment_idx=40,
            speaker="Homeowner",
            quote="160L tank in the basement.",
        ),
        resolver.ExtractedFact(
            item_id=resolver.ID_HOT_WATER,
            option_ids=["827fc899"],  # Instantaneous water heater
            source_kind="homeowner_statement",
            segment_idx=45,
            speaker="Homeowner",
            quote="Attic shower has an instantaneous heater.",
        ),
        # K8: meter number normalization + coupled PV -> HP sync
        resolver.ExtractedFact(
            item_id=resolver.ID_METER_NO_PV,
            value_text="1 esy 1161 2049 37",
            source_kind="measurement",
            segment_idx=50,
            speaker="Consultant",
            quote="One E S Y 1161 2049 37",
        ),
        # Solar thermal = No -> photo becomes not_applicable
        resolver.ExtractedFact(
            item_id=resolver.ID_SOLAR_THERMAL,
            option_id="7c454444",  # No
            source_kind="homeowner_statement",
            segment_idx=55,
            speaker="Homeowner",
            quote="No solar thermal.",
        ),
    ]

    res = resolver.resolve_checklist(
        facts=facts,
        slot_assignments={},
        scope=resolver.ScopeHint(wants_pv=True, wants_heat_pump=True),
        visual_risks=[{"code": "possible_asbestos_roof", "message": "Corrugated fibre cement roof"}],
    )
    by_key = {(s.item_id, s.part_id): s for s in res.suggestions}

    # K1: measurement won
    assert by_key[(resolver.ID_DISTANCE, "")].status == "filled"
    assert by_key[(resolver.ID_DISTANCE, "")].value["option"].startswith("4039a434")

    # K2 + visual conflict
    assert by_key[(resolver.ID_TILE_TYPE, "")].status == "conflict"
    assert by_key[(resolver.ID_TILE_TYPE, "")].value["option"].startswith("60547455")
    assert len(by_key[(resolver.ID_TILE_TYPE, "")].evidence) == 2

    # K3: later customer decision won over earlier ASAP and over consultant proposal
    assert by_key[(resolver.ID_TIMELINE, "")].status == "filled"
    assert by_key[(resolver.ID_TIMELINE, "")].value["option"].startswith("74500378")

    # K5: company PV ignored -> existing PV is No -> 2.8.0 photo & details are not_applicable
    assert by_key[(resolver.ID_EXISTING_PV, "")].value["option"].startswith("92e943e4")
    assert by_key[(resolver.ID_EXISTING_PV_DETAILS, "")].status == "not_applicable"

    # K4: both hot water options checked
    assert len(by_key[(resolver.ID_HOT_WATER, "")].value["options"]) == 2

    # K8 + coupled field sync PV -> HP
    assert by_key[(resolver.ID_METER_NO_PV, "")].value == {"text": "1ESY1161204937"}
    assert by_key[(resolver.ID_METER_NO_HP, "")].value == {"text": "1ESY1161204937"}

    # Implicit not_applicable for solar thermal photo
    st_photo = [s for s in res.suggestions if s.item_id == resolver.ID_SOLAR_THERMAL_PHOTO][0]
    assert st_photo.status == "not_applicable"

    # Critical flags raised: asbestos + neighbor noise + tile conflict
    flag_ids = {f.flag_id for f in res.flags}
    assert "flag_asbestos_roof" in flag_ids
    assert "flag_neighbor_noise" in flag_ids
    assert any(f.kind == "conflict" and f.item_id == resolver.ID_TILE_TYPE for f in res.flags)


def test_conflict_answer_does_not_hide_dependent_fields():
    # Conflicting answer on Solar Thermal (photo says No, homeowner says Yes) must NOT mark
    # the Solar Thermal photo slot as not_applicable.
    facts = [
        resolver.ExtractedFact(
            item_id=resolver.ID_SOLAR_THERMAL,
            option_id="1e25cf27",  # Yes
            source_kind="homeowner_statement",
            segment_idx=1,
            speaker="Homeowner",
            quote="Yes, we have solar thermal collectors.",
        ),
        resolver.ExtractedFact(
            item_id=resolver.ID_SOLAR_THERMAL,
            option_id="7c454444",  # No
            source_kind="visual",
            media_id="m_roof",
            quote="No collectors visible on this roof side.",
        ),
    ]
    res = resolver.resolve_checklist(
        facts=facts,
        slot_assignments={},
        scope=resolver.ScopeHint(wants_pv=True, wants_heat_pump=True),
    )
    by_item = {s.item_id: s for s in res.suggestions}
    assert by_item[resolver.ID_SOLAR_THERMAL].status == "conflict"
    assert by_item[resolver.ID_SOLAR_THERMAL_PHOTO].status == "missing"


def test_photo_quality_requires_multiple_angles_and_relevant_photos():
    # Single photo should NOT pass "different angles" -> needs_human; empty HP quality stays unset.
    res = resolver.resolve_checklist(
        facts=[],
        slot_assignments={},
        scope=resolver.ScopeHint(wants_pv=True, wants_heat_pump=True),
        photo_quality_pv=resolver.PhotoQualitySummary(
            no_reflections=True,
            correct_brightness=True,
            no_fingers_or_obstructions=True,
            different_angles=False,
            total_photos=1,
            issues=["Only one angle captured; different angles not verified."],
        ),
        photo_quality_hp=resolver.PhotoQualitySummary(total_photos=0),
    )
    by_item = {s.item_id: s for s in res.suggestions}
    assert by_item[resolver.ID_QUALITY_PV].status == "needs_human"
    assert len(by_item[resolver.ID_QUALITY_PV].value["options"]) == 3
    assert resolver.ID_QUALITY_HP not in by_item


def test_vision_mime_filter_and_streaming_upload_limit(tmp_path):
    from io import BytesIO
    import pytest

    assert llm.is_vision_supported(tmp_path / "photo.jpg", "image/jpeg")
    assert llm.is_vision_supported(tmp_path / "doc.pdf", "application/pdf")
    assert not llm.is_vision_supported(tmp_path / "data.csv", "text/csv")
    assert not llm.is_vision_supported(tmp_path / "vec.svg", "image/svg+xml")
    assert not llm.is_vision_supported(tmp_path / "blob.bin", "application/octet-stream")

    with pytest.raises(OverflowError):
        storage.save_upload_stream("visit_limit_test", "m1", "big.bin", BytesIO(b"x" * 2048), max_bytes=1024, chunk_size=512)
    # Partial file must be cleaned up on overflow
    visit_dir = storage.visit_upload_dir("visit_limit_test")
    assert list(visit_dir.glob("m1_*")) == []


def test_resolver_item_constants_match_checklist_template():
    items = checklist.items()
    for name in dir(resolver):
        if name.startswith("ID_"):
            val = getattr(resolver, name)
            assert val in items, f"resolver.{name}={val} not in checklist template"


def test_eval_cases_and_scoring_are_schema_valid():
    from datetime import UTC, datetime
    from app import eval as eval_mod
    from app.models import FieldResult, FieldVersion, Flag

    cases = eval_mod.build_eval_cases()
    assert len(cases) == 6
    for c in cases:
        assert c.transcript_path.is_file(), f"missing transcript {c.transcript_path}"
        for p in c.photo_paths:
            assert p.is_file(), f"missing photo {p}"
        for exp in c.expectations:
            full_item = checklist.resolve_item_id(exp.item_id)
            assert full_item is not None, f"{c.case_id}: bad item_id {exp.item_id}"
            full_part = checklist.resolve_part_id(full_item, exp.part_id) if exp.part_id else ""
            checklist.validate_field(full_item, full_part)

    # Smoke-test scoring functions
    now = datetime.now(UTC)
    yes_opt = checklist.resolve_part_id(resolver.ID_METER_CABINET_REPLACE, "b174a574")
    fr = FieldResult(
        item_id=resolver.ID_METER_CABINET_REPLACE,
        part_id="",
        current=FieldVersion(
            value={"option": yes_opt},
            status="conflict",
            source="ai",
            confidence=0.7,
            evidence=[],
            note="Photo vs conversation",
            author="pipeline",
            version_at=now,
        ),
        ai_suggestion=None,
        versions=1,
    )
    exp = eval_mod.FieldExpectation("9e18fc3f", "conflict", expected_option="Yes")
    scored = eval_mod.score_expectation(exp, {(resolver.ID_METER_CABINET_REPLACE, ""): fr}, {})
    assert scored["correct"] is True

    fl = Flag(
        flag_id="flag_asbestos_roof",
        item_id=resolver.ID_TILE_TYPE,
        part_id="",
        severity="critical",
        kind="overlooked",
        message="Possible asbestos roof detected.",
        resolved=False,
        version_at=now,
    )
    rk_pos = eval_mod.RiskExpectation("Asbestos", keywords_any=("asbestos",), severities_any=("critical",))
    rk_neg = eval_mod.RiskExpectation("No asbestos", keywords_any=("asbestos",), must_not_match=True)
    assert eval_mod.score_risk(rk_pos, [fl])["passed"] is True
    assert eval_mod.score_risk(rk_neg, [fl])["passed"] is False
    assert eval_mod.score_risk(rk_neg, [])["passed"] is True
