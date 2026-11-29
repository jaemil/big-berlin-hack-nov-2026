"""Deterministic cross-source resolution, conflict detection, and domain flag rules.

Pure functions operating on structured facts (from transcript + vision) and the
Reonic checklist schema so the entire resolution layer is fast, auditable, and
directly unit-testable without hitting external APIs.
"""

from dataclasses import dataclass, field
import re
from typing import Any, Literal

from . import checklist
from .models import EvidenceRef, FieldSuggestion, Media, Status

# Well-known item IDs from the Reonic example checklist (used only when present
# in the active template; unknown checklists still work generically).
ID_PV_SIZE = "6c27d96c-a094-4a04-a792-66b929c22029"
ID_SMART_ENERGY = "b5e75f13-f2fc-4213-8877-e749616d3f8e"
ID_TIMELINE = "9e6950c6-70b7-4121-acb7-f4a348826585"
ID_COMPETING_OFFER = "b9ff8b42-c19f-4c29-977e-0a5eaaf41984"
ID_WISHES = "3a610b58-00e9-4a9f-8250-dfde30075803"
ID_TILE_TYPE = "d9a11fbf-48f0-41ce-a06a-4ff3ad12a64b"
ID_METER_CABINET_REPLACE = "9e18fc3f-02f8-4064-bc94-9179ee9393de"
ID_METER_CABINET_NUM = "adf45a2f-3f33-4c4f-a737-c1ea25e40034"
ID_HOT_WATER = "b4da743f-5a00-4b3f-b8d5-2a2760ad8a3a"
ID_SOLAR_THERMAL = "1de0a7b5-efbc-484b-8b99-b7894753754a"
ID_SOLAR_THERMAL_PHOTO = "4a8e978c-35ba-49ef-b311-dc0b423a03d7"
ID_HOT_WATER_INFO = "aeea755f-d220-41f8-9175-f22d35fbc349"
ID_PASSAGE = "4de79312-09c1-4786-af04-56ff91d32a12"
ID_DISTANCE = "a2aa5384-bca5-49f5-8528-3055955fa440"
ID_OUTDOOR_INFO = "ba7ef50f-a44a-41ce-8ed4-09bac0bfbce0"
ID_BUILDING_INFO = "c492d8da-7a50-4054-b0ee-6a3420847abf"
ID_EXISTING_PV = "0c08e347-ba0f-481b-875a-622e45450818"
ID_EXISTING_PV_DETAILS = "f730f804-c238-4e42-aa2e-a58745297225"
ID_METER_NO_PV = "02312763-1094-45f4-89a8-7df62a843f2e"
ID_METER_NO_HP = "8d990f28-3dc4-43fc-9476-e34b06c5bb4f"
ID_BOTH_METERS = "4e92c68d-178d-421d-bfe0-e730784e6feb"
ID_MERGING = "bbb6898c-dffd-44d9-8e06-a42e5643d9de"
ID_METER_280_PHOTO = "05b94107-b12a-45c5-9682-a538d7f8a6e4"
ID_QUALITY_PV = "148134d0-069e-402e-8098-3799af32c279"
ID_QUALITY_HP = "025b3032-678d-4113-828c-ac733e37f1cf"
ID_DOB_PV = "04111cdb-40ae-4417-a193-33ded8e28e7d"
ID_DOB_HP = "6e3005da-1499-4a57-91de-79d6f15719b5"
ID_14A_PV = "5b22bc4f-0c46-4db2-acca-80a4c1ad48a5"
ID_14A_HP = "493519fa-c6eb-463f-bc3b-1585317f8716"
ID_CTRL_PV = "f44ea8c2-194d-4f0a-acb8-e9c93513b6d4"
ID_CTRL_HP = "562091a5-de37-4c4a-93a9-500f85b53a52"
ID_LOC_PV = "28e68255-1c6f-4cec-93a1-f13444060f26"
ID_LOC_HP = "56a5c6e3-8b48-4181-9015-1ba7b54b6282"
ID_METER18_PV = "2541a74d-d6fb-4c29-b866-1a159bdac688"
ID_METER18_HP = "8725cdfd-dd2a-4a6f-8de6-a927291132ab"
ID_POA_PV = "c53e0089-f574-4d16-87e6-12e4046ac946"
ID_POA_HP = "ddae4772-80e2-452f-b0a7-d32d8fc084e9"
ID_APPLY_METER_HP = "3f99f655-a4fe-4fc8-87d0-411c9d5083c7"
ID_SERVICE_BOX_PHOTO = "2dd18f63-5bfd-474b-81d0-f7a8f4ebc287"

# Customer-intent fields where the latest binding homeowner decision wins (K3).
INTENT_ITEMS = {ID_PV_SIZE, ID_SMART_ENERGY, ID_TIMELINE, ID_COMPETING_OFFER, ID_WISHES}

# Coupled field pairs between PV and HP Grid Operator Registration blocks.
COUPLED_ITEM_PAIRS: list[tuple[str, str]] = [
    (ID_DOB_PV, ID_DOB_HP),
    (ID_14A_PV, ID_14A_HP),
    (ID_CTRL_PV, ID_CTRL_HP),
    (ID_METER_NO_PV, ID_METER_NO_HP),
    (ID_LOC_PV, ID_LOC_HP),
]
COUPLED_IMAGE_PAIRS: list[tuple[tuple[str, str], tuple[str, str]]] = [
    (
        (ID_METER18_PV, "99f5a523-c637-4204-a0f9-2b7cf5a1cb3f"),
        (ID_METER18_HP, "c2cc9f8f-e808-45d9-aae5-762d7e284408"),
    ),
    (
        (ID_POA_PV, "e5d8e8bc-9bca-4106-be3b-8424e5bce0f4"),
        (ID_POA_HP, "90b82921-6619-43ba-a147-0b9f91d87485"),
    ),
]

# Factually essential grid-registration fields even though `required: false` in JSON.
ESSENTIAL_OPTIONAL_ITEMS = {
    ID_DOB_PV,
    ID_DOB_HP,
    ID_METER_NO_PV,
    ID_METER_NO_HP,
    ID_METER18_PV,
    ID_METER18_HP,
    ID_POA_PV,
    ID_POA_HP,
    ID_SERVICE_BOX_PHOTO,
}

SOURCE_RANK: dict[str, int] = {
    "photo_reading": 4,
    "visual": 4,
    "measurement": 4,
    "document": 4,
    "consultant_statement": 3,
    "homeowner_statement": 2,
    "estimate": 1,
}


@dataclass
class ExtractedFact:
    item_id: str
    part_id: str = ""
    option_id: str = ""
    option_ids: list[str] = field(default_factory=list)
    value_text: str = ""
    source_kind: str = "homeowner_statement"  # photo_reading|visual|measurement|document|consultant_statement|homeowner_statement|estimate
    target_entity: str = "this_house"  # this_house|other_entity
    utterance_kind: str = "fact"  # fact|wish|consultant_proposal|self_correction
    option_fit: str = "exact"  # exact|approximate|poor
    confidence: float = 0.7
    note: str = ""
    segment_idx: int | None = None
    ts_s: float | None = None
    speaker: str = ""
    quote: str = ""
    media_id: str = ""
    space: str = ""


@dataclass
class SlotAssignment:
    item_id: str
    part_id: str
    media_ids: list[str]
    best_media_id: str
    best_uri: str
    confidence: float
    space: str = ""
    caption: str = ""
    ts_s: float | None = None
    quality_issues: list[str] = field(default_factory=list)


@dataclass
class PhotoQualitySummary:
    no_reflections: bool = True
    correct_brightness: bool = True
    no_fingers_or_obstructions: bool = True
    different_angles: bool = True
    total_photos: int = 0
    issues: list[str] = field(default_factory=list)


@dataclass
class ProposedFlag:
    flag_id: str
    item_id: str
    part_id: str
    severity: Literal["critical", "review", "info"]
    kind: Literal["missing", "conflict", "overlooked"]
    message: str


@dataclass
class ScopeHint:
    wants_pv: bool | None = None
    wants_heat_pump: bool | None = None
    wants_battery: bool | None = None


@dataclass
class ResolutionOutput:
    suggestions: list[FieldSuggestion]
    flags: list[ProposedFlag]


def normalize_meter_number(raw: str) -> str:
    """Normalize German DIN 43863-5 meter numbers (uppercase alphanumeric, no whitespace)."""
    cleaned = re.sub(r"[^A-Za-z0-9]", "", raw or "").upper()
    return cleaned if len(cleaned) >= 8 else (raw or "").strip()


def _fact_evidence(f: ExtractedFact) -> EvidenceRef | None:
    if f.source_kind in ("visual", "photo_reading") and f.media_id:
        return EvidenceRef(
            source="media",
            media_id=f.media_id,
            ts_s=f.ts_s,
            space=f.space or None,
            viewpoint=f.quote or f.note or None,
        )
    if f.media_id or f.quote:
        return EvidenceRef(
            source="transcript",
            media_id=f.media_id or "transcript",
            segment_id=f"seg_{f.segment_idx:04d}" if f.segment_idx is not None else None,
            ts_s=f.ts_s,
            speaker=f.speaker or None,
            quote=f.quote[:200] if f.quote else None,
            space=f.space or None,
        )
    return None


def _dedupe_evidence(refs: list[EvidenceRef | None]) -> list[EvidenceRef]:
    seen: set[tuple] = set()
    out: list[EvidenceRef] = []
    for r in refs:
        if r is None:
            continue
        key = (r.source, r.media_id, r.segment_id, r.quote, r.viewpoint)
        if key in seen:
            continue
        seen.add(key)
        out.append(r)
    return out


def _is_visual(f: ExtractedFact) -> bool:
    return f.source_kind in ("visual", "photo_reading")


def _order_key(f: ExtractedFact) -> tuple[int, float]:
    return (f.segment_idx if f.segment_idx is not None else -1, f.ts_s if f.ts_s is not None else -1.0)


def _radio_value_key(f: ExtractedFact, item_id: str) -> str | None:
    if f.option_id:
        return checklist.resolve_part_id(item_id, f.option_id)
    if f.value_text:
        return checklist.resolve_part_id(item_id, f.value_text)
    return None


def _resolve_radio(spec: checklist.FieldSpec, facts: list[ExtractedFact]) -> FieldSuggestion | None:
    if not facts:
        return None

    # Check if every fact signals poor option fit with no clean option
    is_intent = spec.item_id in INTENT_ITEMS
    eligible: list[tuple[ExtractedFact, str | None]] = []
    for f in facts:
        if f.target_entity == "other_entity":
            continue
        if is_intent and f.utterance_kind == "consultant_proposal":
            continue
        opt = _radio_value_key(f, spec.item_id)
        eligible.append((f, opt))

    if not eligible:
        return None

    # If the highest-ranked / latest facts explicitly have poor option_fit and no valid option
    if is_intent:
        eligible.sort(key=lambda pair: (_order_key(pair[0]), SOURCE_RANK.get(pair[0].source_kind, 2)))
        winner, win_opt = eligible[-1]
        if winner.option_fit == "poor":
            return FieldSuggestion(
                item_id=spec.item_id,
                value={"option": win_opt} if win_opt else None,
                status="needs_human",
                confidence=min(winner.confidence, 0.55),
                evidence=_dedupe_evidence([_fact_evidence(f) for f, _ in eligible[-3:]]),
                note=winner.note or "Customer statement does not cleanly match a single option.",
            )
        if not win_opt:
            return None
        earlier_diff = [f for f, o in eligible[:-1] if o and o != win_opt]
        note = winner.note
        if earlier_diff:
            prev_lbl = checklist.option_text(spec.item_id, _radio_value_key(earlier_diff[0], spec.item_id) or "")
            win_lbl = checklist.option_text(spec.item_id, win_opt)
            sup = f"Later decision ({win_lbl}) supersedes earlier statement ({prev_lbl})."
            note = f"{sup} {note}".strip() if note else sup
        return FieldSuggestion(
            item_id=spec.item_id,
            value={"option": win_opt},
            status="filled",
            confidence=winner.confidence,
            evidence=_dedupe_evidence([_fact_evidence(winner), *[_fact_evidence(f) for f in earlier_diff[:2]]]),
            note=note,
        )

    # Technical / physical fields: rank by source authority, then recency
    # K4: A late concrete positive finding overrides an early negative ("no, nothing").
    visual_facts = [(f, o) for f, o in eligible if _is_visual(f) and o]
    spoken_facts = [(f, o) for f, o in eligible if not _is_visual(f)]

    # Check if all facts are poor-fit (K6: e.g., Reihenmittelhaus, electrician decides)
    if not visual_facts and all(f.option_fit == "poor" for f, _ in spoken_facts):
        latest, latest_opt = sorted(spoken_facts, key=lambda p: _order_key(p[0]))[-1]
        return FieldSuggestion(
            item_id=spec.item_id,
            value={"option": latest_opt} if latest_opt else None,
            status="needs_human",
            confidence=min(latest.confidence, 0.55),
            evidence=_dedupe_evidence([_fact_evidence(f) for f, _ in spoken_facts[-3:]]),
            note=latest.note or "Value does not cleanly fit available checklist options.",
        )

    with_opt = [(f, o) for f, o in eligible if o]
    if not with_opt:
        latest = sorted([f for f, _ in eligible], key=_order_key)[-1]
        return FieldSuggestion(
            item_id=spec.item_id,
            value=None,
            status="needs_human",
            confidence=min(latest.confidence, 0.45),
            evidence=_dedupe_evidence([_fact_evidence(latest)]),
            note=latest.note or "Needs human review.",
        )

    # Sort by (source_rank, order_key, confidence)
    with_opt.sort(key=lambda p: (SOURCE_RANK.get(p[0].source_kind, 2), _order_key(p[0]), p[0].confidence))
    winner, win_opt = with_opt[-1]
    win_lbl = checklist.option_text(spec.item_id, win_opt)

    # Cross-source conflict check: visual evidence disagrees with spoken evidence!
    spoken_with_opt = [(f, o) for f, o in spoken_facts if o]
    status: Status = "filled"
    notes: list[str] = []
    if winner.note:
        notes.append(winner.note)

    if visual_facts and spoken_with_opt:
        # Take highest-authority spoken fact
        spoken_with_opt.sort(key=lambda p: (SOURCE_RANK.get(p[0].source_kind, 2), _order_key(p[0])))
        best_spoken, spoken_opt = spoken_with_opt[-1]
        best_visual, visual_opt = sorted(visual_facts, key=lambda p: p[0].confidence)[-1]
        if visual_opt != spoken_opt:
            # Photo vs conversation disagreement -> flag as conflict!
            win_opt = visual_opt
            winner = best_visual
            v_lbl = checklist.option_text(spec.item_id, visual_opt)
            s_lbl = checklist.option_text(spec.item_id, spoken_opt)
            status = "conflict"
            notes.insert(
                0,
                f"Photo vs. conversation conflict: visual evidence indicates '{v_lbl}', "
                f"while conversation stated '{s_lbl}'.",
            )
            ev = _dedupe_evidence([_fact_evidence(best_visual), _fact_evidence(best_spoken)])
            return FieldSuggestion(
                item_id=spec.item_id,
                value={"option": win_opt},
                status=status,
                confidence=min(best_visual.confidence, 0.7),
                evidence=ev,
                note=" ".join(notes).strip(),
            )

    # Check if an earlier estimate / homeowner error was superseded by a higher-authority fact
    disagreeing = [
        (f, o)
        for f, o in with_opt[:-1]
        if o != win_opt
    ]
    if disagreeing:
        prev_f, prev_o = disagreeing[-1]
        prev_lbl = checklist.option_text(spec.item_id, prev_o)
        # If same rank & both homeowner statements without measurement/consultant resolution -> conflict
        if (
            not _is_visual(winner)
            and SOURCE_RANK.get(prev_f.source_kind, 2) == SOURCE_RANK.get(winner.source_kind, 2)
            and prev_f.speaker
            and winner.speaker
            and prev_f.speaker != winner.speaker
            and spec.item_id != ID_EXISTING_PV  # K4: spouse remembering balcony PV resolves "no"
        ):
            status = "conflict"
            notes.insert(0, f"Conflicting statements: '{prev_lbl}' ({prev_f.speaker}) vs '{win_lbl}' ({winner.speaker}).")
        else:
            notes.append(f"Supersedes earlier '{prev_lbl}' ({prev_f.source_kind.replace('_', ' ')}).")

    if winner.option_fit == "poor" and status == "filled":
        status = "needs_human"

    ev = _dedupe_evidence([_fact_evidence(winner), *[_fact_evidence(f) for f, _ in disagreeing[:2]]])
    return FieldSuggestion(
        item_id=spec.item_id,
        value={"option": win_opt},
        status=status,
        confidence=winner.confidence,
        evidence=ev,
        note=" ".join(dict.fromkeys(n for n in notes if n)).strip(),
    )


def _resolve_checkbox(spec: checklist.FieldSpec, facts: list[ExtractedFact]) -> FieldSuggestion | None:
    if not facts:
        return None
    valid = [f for f in facts if f.target_entity != "other_entity"]
    if not valid:
        return None

    visual_opts: set[str] = set()
    spoken_opts: set[str] = set()
    ev_list: list[EvidenceRef | None] = []
    notes: list[str] = []

    for f in valid:
        raw_ids = list(f.option_ids) + ([f.option_id] if f.option_id else [])
        resolved_ids = [pid for r in raw_ids if (pid := checklist.resolve_part_id(spec.item_id, r))]
        if not resolved_ids and f.value_text:
            for chunk in re.split(r"[,;/+&]", f.value_text):
                pid = checklist.resolve_part_id(spec.item_id, chunk.strip())
                if pid:
                    resolved_ids.append(pid)
        for pid in resolved_ids:
            if _is_visual(f):
                visual_opts.add(pid)
            else:
                spoken_opts.add(pid)
        ev_list.append(_fact_evidence(f))
        if f.note:
            notes.append(f.note)

    # Special case: Photo shows storage tank while homeowner ONLY mentioned instantaneous heater -> conflict!
    status: Status = "filled"
    combined = sorted(visual_opts | spoken_opts)
    if not combined:
        return None

    if visual_opts and spoken_opts and not visual_opts.issubset(spoken_opts):
        # Visual saw something the conversation contradicted / omitted (e.g. tank visible vs instantaneous stated)
        v_labels = ", ".join(checklist.option_text(spec.item_id, p) for p in sorted(visual_opts))
        s_labels = ", ".join(checklist.option_text(spec.item_id, p) for p in sorted(spoken_opts))
        status = "conflict"
        notes.insert(0, f"Photo vs. conversation conflict: photo shows {v_labels}, conversation mentioned {s_labels}.")
        chosen = sorted(visual_opts) if len(spoken_opts) == 1 and spec.item_id == ID_HOT_WATER else combined
    else:
        chosen = combined

    confs = [f.confidence for f in valid if f.confidence]
    return FieldSuggestion(
        item_id=spec.item_id,
        value={"options": chosen},
        status=status,
        confidence=round(max(confs) if confs else 0.75, 2),
        evidence=_dedupe_evidence(ev_list[:5]),
        note=" ".join(dict.fromkeys(n for n in notes if n)).strip(),
    )


def _resolve_freetext(spec: checklist.FieldSpec, facts: list[ExtractedFact]) -> FieldSuggestion | None:
    valid = [f for f in facts if f.target_entity != "other_entity" and (f.value_text.strip() or f.note.strip())]
    if not valid:
        return None

    # Special unclear field K6: Meter cabinet number
    if spec.item_id == ID_METER_CABINET_NUM and all(f.option_fit == "poor" for f in valid):
        latest = sorted(valid, key=_order_key)[-1]
        return FieldSuggestion(
            item_id=spec.item_id,
            value={"text": latest.value_text.strip()} if latest.value_text.strip() else None,
            status="needs_human",
            confidence=0.4,
            evidence=_dedupe_evidence([_fact_evidence(latest)]),
            note=latest.note or "Semantics of 'Meter cabinet number' are ambiguous; confirm with planner.",
        )

    # Single-value precision fields (meter number, DOB, roof pitch, meter location) -> highest-authority/latest wins
    single_value_ids = {
        ID_DOB_PV,
        ID_DOB_HP,
        ID_METER_NO_PV,
        ID_METER_NO_HP,
        ID_LOC_PV,
        ID_LOC_HP,
        "faf31360-166e-49e0-b2e1-0448c2138fc5",  # Roof pitch
    }
    if spec.item_id in single_value_ids:
        valid.sort(key=lambda f: (SOURCE_RANK.get(f.source_kind, 2), _order_key(f), f.confidence))
        winner = valid[-1]
        text = winner.value_text.strip()
        if spec.item_id in (ID_METER_NO_PV, ID_METER_NO_HP):
            text = normalize_meter_number(text)
        earlier = [f for f in valid[:-1] if f.value_text.strip() and f.value_text.strip().lower() != text.lower()]
        notes = [winner.note] if winner.note else []
        if earlier:
            notes.append(f"Supersedes earlier '{earlier[-1].value_text.strip()}'.")
        status: Status = "needs_human" if winner.option_fit == "poor" else "filled"
        return FieldSuggestion(
            item_id=spec.item_id,
            value={"text": text},
            status=status,
            confidence=winner.confidence,
            evidence=_dedupe_evidence([_fact_evidence(winner), *[_fact_evidence(f) for f in earlier[:2]]]),
            note=" ".join(dict.fromkeys(n for n in notes if n)).strip(),
        )

    # Aggregator freetext fields (wishes, building info, hot water info, passage, noticeable, outdoor)
    # Deduplicate points, putting higher-authority / visual facts cleanly together
    valid.sort(key=lambda f: (0 if _is_visual(f) else 1, _order_key(f)))
    points: list[str] = []
    seen_low: set[str] = set()
    ev_list: list[EvidenceRef | None] = []
    for f in valid:
        txt = f.value_text.strip()
        if not txt:
            continue
        if f.utterance_kind == "consultant_proposal" and "[consultant" not in txt.lower():
            txt = f"[Consultant proposal] {txt}"
        low = txt.lower()
        if low not in seen_low:
            seen_low.add(low)
            points.append(txt)
        ev_list.append(_fact_evidence(f))

    if not points:
        return None
    joined = "; ".join(points) if len(points) <= 3 else "\n".join(f"• {p}" for p in points)
    return FieldSuggestion(
        item_id=spec.item_id,
        value={"text": joined[:1400]},
        status="filled",
        confidence=round(max(f.confidence for f in valid), 2),
        evidence=_dedupe_evidence(ev_list[:5]),
        note="",
    )


def _is_option_selected(sugg: FieldSuggestion | None, item_id: str, expected_text: str) -> bool:
    if not sugg or sugg.status != "filled" or not isinstance(sugg.value, dict):
        return False
    opt = sugg.value.get("option")
    if isinstance(opt, str):
        return checklist.option_text(item_id, opt).lower() == expected_text.lower()
    opts = sugg.value.get("options")
    if isinstance(opts, list):
        return any(checklist.option_text(item_id, o).lower() == expected_text.lower() for o in opts)
    return False


def resolve_checklist(
    *,
    facts: list[ExtractedFact],
    slot_assignments: dict[tuple[str, str], SlotAssignment],
    scope: ScopeHint,
    products_hint: list[str] | None = None,
    photo_quality_pv: PhotoQualitySummary | None = None,
    photo_quality_hp: PhotoQualitySummary | None = None,
    expected_photos: list[dict] | None = None,
    quality_notes_from_transcript: list[str] | None = None,
    visual_risks: list[dict] | None = None,
    specs: list[checklist.FieldSpec] | tuple[checklist.FieldSpec, ...] | None = None,
) -> ResolutionOutput:
    """Resolve all checklist fields and generate deterministic flags."""
    all_specs = list(specs or checklist.field_specs())
    facts_by_item: dict[str, list[ExtractedFact]] = {}
    for f in facts:
        fid = checklist.resolve_item_id(f.item_id)
        if fid:
            f.item_id = fid
            facts_by_item.setdefault(fid, []).append(f)

    # Determine effective product scope (user hint overrides only if scope wasn't contradicted)
    wants_pv = scope.wants_pv
    wants_hp = scope.wants_heat_pump
    if products_hint:
        low = {p.lower() for p in products_hint}
        if wants_pv is None:
            wants_pv = "pv" in low or "solar" in low
        if wants_hp is None:
            wants_hp = "heat pump" in low or "hp" in low

    by_key: dict[tuple[str, str], FieldSuggestion] = {}

    # 1. Resolve text / choice / image items
    for spec in all_specs:
        if spec.type == "Signature":
            continue
        if spec.type == "Image":
            slot = slot_assignments.get(spec.key)
            if slot and slot.best_media_id:
                ev = [
                    EvidenceRef(
                        source="media",
                        media_id=slot.best_media_id,
                        ts_s=slot.ts_s,
                        space=slot.space or None,
                        viewpoint=slot.caption or spec.slot_title,
                    )
                ]
                note = "; ".join(slot.quality_issues) if slot.quality_issues else ""
                by_key[spec.key] = FieldSuggestion(
                    item_id=spec.item_id,
                    part_id=spec.part_id,
                    value={"still": slot.best_uri, "media_id": slot.best_media_id, "media_ids": slot.media_ids},
                    status="needs_human" if slot.quality_issues else "filled",
                    confidence=round(slot.confidence, 2),
                    evidence=ev,
                    note=note,
                )
            continue

        item_facts = facts_by_item.get(spec.item_id, [])
        if spec.type == "Radio":
            sugg = _resolve_radio(spec, item_facts)
        elif spec.type == "Checkbox":
            sugg = _resolve_checkbox(spec, item_facts)
        elif spec.type == "Freetext":
            sugg = _resolve_freetext(spec, item_facts)
        else:
            sugg = None
        if sugg is not None:
            by_key[spec.key] = sugg

    # 2. Resolve Photo Quality Check checkboxes from vision quality assessments
    for q_id, q_summary in [(ID_QUALITY_PV, photo_quality_pv), (ID_QUALITY_HP, photo_quality_hp)]:
        q_item = checklist.items().get(q_id)
        if not q_item or not q_summary or q_summary.total_photos == 0:
            continue
        parts = q_item.get("parts", [])
        checks = [
            q_summary.no_reflections,
            q_summary.correct_brightness,
            q_summary.no_fingers_or_obstructions,
            q_summary.different_angles,
        ]
        passed_ids = [p["id"] for p, ok in zip(parts, checks) if ok]
        all_passed = len(passed_ids) == len(parts)
        note_parts = list(q_summary.issues)
        if quality_notes_from_transcript:
            note_parts.extend(quality_notes_from_transcript)
        by_key[(q_id, "")] = FieldSuggestion(
            item_id=q_id,
            value={"options": passed_ids},
            status="filled" if all_passed and not note_parts else "needs_human",
            confidence=0.82,
            evidence=[],
            note="; ".join(dict.fromkeys(note_parts)) if note_parts else f"{len(passed_ids)} of {len(parts)} checks passed",
        )

    # 3. Sync coupled / duplicate fields across PV & HP Grid Operator Registration blocks
    for pv_id, hp_id in COUPLED_ITEM_PAIRS:
        pv_s = by_key.get((pv_id, ""))
        hp_s = by_key.get((hp_id, ""))
        if pv_s and not hp_s and hp_id in checklist.items():
            by_key[(hp_id, "")] = _mirror_suggestion(pv_s, pv_id, hp_id)
        elif hp_s and not pv_s and pv_id in checklist.items():
            by_key[(pv_id, "")] = _mirror_suggestion(hp_s, hp_id, pv_id)

    for pv_key, hp_key in COUPLED_IMAGE_PAIRS:
        pv_s = by_key.get(pv_key)
        hp_s = by_key.get(hp_key)
        if pv_s and not hp_s and hp_key[0] in checklist.items():
            by_key[hp_key] = pv_s.model_copy(update={"item_id": hp_key[0], "part_id": hp_key[1]})
        elif hp_s and not pv_s and pv_key[0] in checklist.items():
            by_key[pv_key] = hp_s.model_copy(update={"item_id": pv_key[0], "part_id": pv_key[1]})

    # 4. Evaluate explicit Reonic ConditionalAction rules (generic for any checklist).
    # Only confirmed (`filled`) answers may trigger show/hide conditions; tentative
    # (`conflict` / `needs_human`) answers must never hide follow-up evidence.
    filled_parts: dict[str, set[str]] = {}
    for (iid, pid), s in by_key.items():
        if s.status != "filled":
            continue
        if pid:
            filled_parts.setdefault(iid, set()).add(pid)
        elif isinstance(s.value, dict):
            if s.value.get("option"):
                filled_parts.setdefault(iid, set()).add(str(s.value["option"]))
            for opt in s.value.get("options") or []:
                filled_parts.setdefault(iid, set()).add(str(opt))
    hidden_keys = checklist.evaluate_conditions(all_specs, filled_parts)

    # 5. Apply implicit conditional `not_applicable` rules + fill remaining visible missing fields
    solar_no = _is_option_selected(by_key.get((ID_SOLAR_THERMAL, "")), ID_SOLAR_THERMAL, "No")
    pv_existing_no = _is_option_selected(by_key.get((ID_EXISTING_PV, "")), ID_EXISTING_PV, "No")
    merging_no = _is_option_selected(by_key.get((ID_MERGING, "")), ID_MERGING, "No")

    expected_by_slot: dict[tuple[str, str], dict] = {}
    for ep in expected_photos or []:
        raw_slot = str(ep.get("slot") or "")
        if "/" in raw_slot:
            si, sp = raw_slot.split("/", 1)
            fi = checklist.resolve_item_id(si)
            fp = checklist.resolve_part_id(fi or "", sp) if fi else None
            if fi and fp:
                expected_by_slot[(fi, fp)] = ep

    for spec in all_specs:
        if spec.type == "Signature":
            continue
        if spec.key in hidden_keys:
            by_key[spec.key] = FieldSuggestion(
                item_id=spec.item_id,
                part_id=spec.part_id,
                value=None,
                status="not_applicable",
                note="Hidden by checklist condition.",
            )
            continue

        # Implicit dependencies (§5 of checklist-analysis-detailed.md)
        na_reason = _implicit_na_reason(spec, wants_pv, wants_hp, solar_no, pv_existing_no, merging_no, by_key)
        if na_reason and spec.key not in by_key:
            by_key[spec.key] = FieldSuggestion(
                item_id=spec.item_id,
                part_id=spec.part_id,
                value=None,
                status="not_applicable",
                note=na_reason,
            )
            continue

        # Meter cabinet number K6 if nothing found and cabinet block is in scope
        if spec.item_id == ID_METER_CABINET_NUM and spec.key not in by_key:
            by_key[spec.key] = FieldSuggestion(
                item_id=spec.item_id,
                value=None,
                status="needs_human",
                note="Meter cabinet number not mentioned or legible; confirm required identifier.",
            )
            continue

        # Mark visible required fields (or essential grid registration / expected photos) as `missing`
        if spec.key not in by_key:
            is_expected = spec.key in expected_by_slot
            if spec.required or spec.item_id in ESSENTIAL_OPTIONAL_ITEMS or is_expected:
                note = "Not found in the uploaded recording or photos."
                if is_expected:
                    q_txt = str(expected_by_slot[spec.key].get("quote") or "")
                    note = f"Photo announced during visit ('{q_txt[:90]}') but no matching photo was uploaded."
                by_key[spec.key] = FieldSuggestion(
                    item_id=spec.item_id,
                    part_id=spec.part_id,
                    value=None,
                    status="missing",
                    note=note,
                )

    # 6. Cross-field consistency rules & deterministic domain flags
    flags: list[ProposedFlag] = []
    seen_flag_ids: set[str] = set()

    def push_flag(
        flag_id: str,
        item_id: str,
        part_id: str,
        severity: Literal["critical", "review", "info"],
        kind: Literal["missing", "conflict", "overlooked"],
        message: str,
    ) -> None:
        if flag_id in seen_flag_ids or item_id not in checklist.items():
            return
        seen_flag_ids.add(flag_id)
        flags.append(ProposedFlag(flag_id, item_id, part_id, severity, kind, message))

    # Flag: Asbestos roof (from visual_risks or tile_type note)
    tile_s = by_key.get((ID_TILE_TYPE, ""))
    asbestos_hit = any("asbestos" in str(r).lower() or "fibre cement" in str(r).lower() or "fiber cement" in str(r).lower() for r in (visual_risks or []))
    if asbestos_hit or (tile_s and ("asbestos" in tile_s.note.lower() or "fibre cement" in tile_s.note.lower() or "corrugated" in tile_s.note.lower())):
        push_flag(
            "flag_asbestos_roof",
            ID_TILE_TYPE,
            "",
            "critical",
            "overlooked",
            "Possible asbestos roof (corrugated fibre cement): specialist inspection & abatement required before installation.",
        )

    # Flag: Old meter cabinet replacement needed / unclear
    cab_s = by_key.get((ID_METER_CABINET_REPLACE, ""))
    if cab_s:
        if cab_s.status == "conflict":
            push_flag(
                "flag_cabinet_conflict",
                ID_METER_CABINET_REPLACE,
                "",
                "critical",
                "conflict",
                f"Meter cabinet conflict: {cab_s.note}",
            )
        elif _is_option_selected(cab_s, ID_METER_CABINET_REPLACE, "Yes"):
            push_flag(
                "flag_meter_cabinet",
                ID_METER_CABINET_REPLACE,
                "",
                "critical",
                "overlooked",
                "Old meter cabinet requires replacement (~€3,500 allowance) before PV/heat pump connection.",
            )
        elif _is_option_selected(cab_s, ID_METER_CABINET_REPLACE, "Not sure"):
            push_flag(
                "flag_meter_cabinet_check",
                ID_METER_CABINET_REPLACE,
                "",
                "review",
                "overlooked",
                "Meter cabinet replacement uncertain — master electrician must inspect before installation.",
            )

    # Flag: Neighbor distance < 5 m (TA Lärm noise risk)
    dist_s = by_key.get((ID_DISTANCE, ""))
    if dist_s and _is_option_selected(dist_s, ID_DISTANCE, "< 5 m"):
        push_flag(
            "flag_neighbor_noise",
            ID_DISTANCE,
            "",
            "critical",
            "overlooked",
            "Heat pump outdoor unit is < 5 m from neighbouring building/window — check TA Lärm noise limits.",
        )

    # Flag: No hot water storage tank
    hw_s = by_key.get((ID_HOT_WATER, ""))
    if hw_s and hw_s.status == "filled" and not _is_option_selected(hw_s, ID_HOT_WATER, "Hot water storage tank"):
        push_flag(
            "flag_new_hw_tank",
            ID_HOT_WATER,
            "",
            "review",
            "overlooked",
            "No existing hot water storage tank — include a new hot water cylinder in the heat pump quote.",
        )

    # Flag: Existing PV (e.g. balcony solar) must be registered
    epv_s = by_key.get((ID_EXISTING_PV, ""))
    if epv_s and _is_option_selected(epv_s, ID_EXISTING_PV, "Yes"):
        push_flag(
            "flag_existing_pv",
            ID_EXISTING_PV,
            "",
            "review",
            "overlooked",
            "Existing PV / balcony solar system detected — must be declared in grid operator registration.",
        )

    # Flag: Meters need merging
    mrg_s = by_key.get((ID_MERGING, ""))
    if mrg_s and _is_option_selected(mrg_s, ID_MERGING, "Yes"):
        push_flag(
            "flag_merge_meters",
            ID_MERGING,
            "",
            "review",
            "overlooked",
            "Multiple active electricity meters must be merged — verify both meter numbers.",
        )

    # Flag: Any unresolved cross-source conflicts on other items (meter cabinet handled above)
    for (iid, pid), s in by_key.items():
        if s.status == "conflict" and iid != ID_METER_CABINET_REPLACE:
            title = checklist.items()[iid]["title"]
            push_flag(
                f"flag_conflict_{iid[:8]}",
                iid,
                pid,
                "critical" if iid in (ID_METER_CABINET_REPLACE, ID_TILE_TYPE, ID_EXISTING_PV) else "review",
                "conflict",
                f"{title}: {s.note or 'Conflicting evidence between photo and conversation.'}",
            )

    # Preserve checklist document order
    ordered = [by_key[spec.key] for spec in all_specs if spec.key in by_key]
    return ResolutionOutput(suggestions=ordered, flags=flags)


def _mirror_suggestion(src: FieldSuggestion, src_item_id: str, dst_item_id: str) -> FieldSuggestion:
    dst_item = checklist.items()[dst_item_id]
    val = src.value
    if dst_item["type"] == "Radio" and isinstance(val, dict) and val.get("option"):
        lbl = checklist.option_text(src_item_id, str(val["option"]))
        mapped = checklist.resolve_part_id(dst_item_id, lbl)
        val = {"option": mapped} if mapped else None
    elif dst_item["type"] == "Checkbox" and isinstance(val, dict) and isinstance(val.get("options"), list):
        mapped_opts = [
            m
            for o in val["options"]
            if (m := checklist.resolve_part_id(dst_item_id, checklist.option_text(src_item_id, str(o))))
        ]
        val = {"options": mapped_opts}
    return src.model_copy(update={"item_id": dst_item_id, "value": val})


def _implicit_na_reason(
    spec: checklist.FieldSpec,
    wants_pv: bool | None,
    wants_hp: bool | None,
    solar_no: bool,
    pv_existing_no: bool,
    merging_no: bool,
    by_key: dict[tuple[str, str], FieldSuggestion],
) -> str | None:
    if spec.item_id == ID_SOLAR_THERMAL_PHOTO and solar_no:
        return "No solar thermal system present."
    if spec.item_id in (ID_EXISTING_PV_DETAILS, ID_METER_280_PHOTO) and pv_existing_no:
        return "No existing PV / feed-in system."
    if spec.item_id == ID_BOTH_METERS and merging_no:
        return "Only one active meter; no merging required."

    # Scope exclusions: if customer explicitly declined PV (keep Meter cabinet & shared info if already found)
    is_pv_only_block = (
        (spec.block_name == "PV" and "Meter cabinet" not in spec.segment_name)
        or (spec.block_name.startswith("Step 1") and spec.segment_name == "PV system")
    )
    if wants_pv is False and is_pv_only_block:
        # Still keep PV-block items that have direct facts, otherwise mark N/A
        if spec.key not in by_key:
            return "PV is out of scope for this visit."

    is_hp_only_block = (
        spec.block_name == "Heat pump"
        or (spec.block_name.startswith("Step 1") and spec.segment_name == "Heat pump")
    )
    if wants_hp is False and is_hp_only_block:
        if spec.key not in by_key:
            return "Heat pump is out of scope for this visit."
    return None
