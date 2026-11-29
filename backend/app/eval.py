"""End-to-end evaluation harness for the Site Visit Copilot pipeline.

Runs the real multi-stage pipeline (prepare -> transcribe -> spaces -> checklist -> scenes)
against 6 benchmark cases:
  1. reonic-t1                  — Reonic transcript-1 (Becker: PV + HP + battery, K1/K2/K3/K5/K7/K8/K9)
  2. reonic-t2                  — Reonic transcript-2 (Fischer: PV + HP + hidden balcony PV, K1–K9)
  3. reonic-t3                  — Reonic transcript-3 (Hoffmann: HP only / PV deferred, <5 m + R290)
  4. synth-asbestos-cabinet     — Multimodal (5 Reonic photos + transcript): asbestos roof, old screw-fuse
                                  cabinet photo-vs-transcript conflict, photo slot sorting
  5. synth-hp-conflicts-quality — Multimodal (6 Reonic photos + transcript): hot water tank vs instantaneous
                                  heater conflict, roof tile conflict, modern cabinet negative control,
                                  bad photo quality (finger + glare), <5 m neighbor noise
  6. synth-edge-cases-visual    — Multimodal (6 Reonic photos + transcript): 2-meter cabinet merge conflict,
                                  conservatory/slope scaffolding conflict, R290 light well from photo,
                                  beaver tail tiles, solar thermal vs PV, no-hot-water-tank cylinder flag

Results are persisted to ClickHouse `eval_runs` and rendered as a compact Markdown/JSON summary
suitable for the hackathon pitch deck ("How you know it works").

Usage:
    cd backend && uv run python -m app.eval
    cd backend && uv run python -m app.eval --cases synth-asbestos-cabinet,synth-hp-conflicts-quality
    cd backend && uv run python -m app.eval --keep-visits
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from datetime import UTC, datetime
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
import time
from typing import Any

from . import checklist, cli, pipeline, storage
from .config import REPO_ROOT
from .db import Store, connect, migrate, new_id
from .models import FieldResult, Flag, MediaCreate

REONIC_DIR = REPO_ROOT / "data" / "reonic"
IMAGES_DIR = REPO_ROOT / "data" / "hackathon-images"
EVAL_DIR = REPO_ROOT / "data" / "eval"


@dataclass(frozen=True)
class FieldExpectation:
    """Golden expectation for one checklist field or photo slot."""

    item_id: str  # 8-char or full UUID
    expected_status: str  # filled | missing | conflict | needs_human | not_applicable
    part_id: str = ""  # required for Image items (8-char or full UUID)
    expected_option: str = ""  # Radio: expected option text (e.g. "Frankfurt pan tile")
    expected_options: tuple[str, ...] = ()  # Checkbox: exact set of expected option texts
    contains_all: tuple[str, ...] = ()  # Freetext: every token must appear (case-insensitive)
    contains_any: tuple[str, ...] = ()  # Freetext: at least one token must appear
    expected_media_files: tuple[str, ...] = ()  # Image slot: expected uploaded filename(s)
    forbidden_media_files: tuple[str, ...] = ()  # Image slot: filenames that must NOT win (e.g. bad photo)
    acceptable_statuses: tuple[str, ...] = ()  # optional additional acceptable statuses
    label: str = ""  # human-readable shorthand for reports


@dataclass(frozen=True)
class RiskExpectation:
    """Expected high-signal domain flag (or negative control when must_not_match=True)."""

    name: str
    keywords_any: tuple[str, ...]
    flag_ids_any: tuple[str, ...] = ()
    severities_any: tuple[str, ...] = ()  # e.g. ("critical", "review")
    kinds_any: tuple[str, ...] = ("overlooked", "conflict")  # avoid matching generic missing-photo flags
    must_not_match: bool = False


@dataclass(frozen=True)
class EvalCase:
    case_id: str
    title: str
    description: str
    transcript_path: Path
    photo_paths: tuple[Path, ...] = ()
    products_hint: tuple[str, ...] | None = None
    expectations: tuple[FieldExpectation, ...] = ()
    risks: tuple[RiskExpectation, ...] = ()


def build_eval_cases() -> list[EvalCase]:
    """Return the 6 benchmark site-visit cases (3 Reonic transcripts + 3 synthetic multimodal visits)."""
    return [
        # ------------------------------------------------------------------
        # 1. Reonic Transcript 1 — Becker (Detached 1959, Gas -> HP + PV + Battery)
        # ------------------------------------------------------------------
        EvalCase(
            case_id="reonic-t1",
            title="Reonic T1 — Becker (PV + HP, old cabinet, K1–K9)",
            description="Transcript-only visit testing K1 drone pitch (28° vs 25°), K2 tile & meter correction, "
            "K3 timeline superseding (ASAP -> 4-6m), K4 attic instantaneous heater, K5 company PV exclusion, "
            "K7 spouse DOB, K8 meter normalization, and old cabinet + low ceiling flags.",
            transcript_path=REONIC_DIR / "transcript-1.json",
            products_hint=("PV", "Heat pump", "Battery"),
            expectations=(
                FieldExpectation("6c27d96c", "filled", expected_option="10-15 kWp", label="PV size"),
                FieldExpectation("b5e75f13", "filled", expected_option="Yes", label="Smart energy"),
                FieldExpectation("9e6950c6", "filled", expected_option="In 4-6 months", label="Timeline (K3)"),
                FieldExpectation(
                    "b9ff8b42", "needs_human", acceptable_statuses=("needs_human",), label="Competing offer (K5/K6)"
                ),
                FieldExpectation("e38f2040", "missing", label="Listed building"),
                FieldExpectation("f2e029d6", "filled", expected_option="Owner and primary residence", label="Ownership"),
                FieldExpectation("bd6aa2b7", "filled", expected_option="Yes", label="Scaffolding possible"),
                FieldExpectation("faf31360", "filled", contains_all=("28",), label="Roof pitch 28° (K1)"),
                FieldExpectation("d9a11fbf", "filled", expected_option="Frankfurt pan tile", label="Tile type (K2)"),
                FieldExpectation("9e18fc3f", "filled", expected_option="Yes", label="Cabinet replacement"),
                FieldExpectation("adf45a2f", "needs_human", label="Cabinet number (K6)"),
                FieldExpectation(
                    "b4da743f",
                    "filled",
                    expected_options=("Hot water storage tank", "Instantaneous water heater"),
                    label="Hot water (K4)",
                ),
                FieldExpectation("1de0a7b5", "filled", expected_option="No", label="Solar thermal (K5)"),
                FieldExpectation("4a8e978c", "not_applicable", part_id="755742a1", label="Solar thermal photo N/A"),
                FieldExpectation("a2aa5384", "filled", expected_option="10-20 m", label="Neighbor distance 14m"),
                FieldExpectation("04111cdb", "filled", contains_all=("1966", "03", "17"), label="Spouse DOB (K7)"),
                FieldExpectation("5b22bc4f", "filled", expected_option="Module 1", label="§14a EnWG PV"),
                FieldExpectation("493519fa", "filled", expected_option="Module 1", label="§14a EnWG HP sync"),
                FieldExpectation("0c08e347", "filled", expected_option="No", label="Existing PV (K5 company excluded)"),
                FieldExpectation("f730f804", "not_applicable", label="Existing PV details N/A"),
                FieldExpectation("02312763", "filled", contains_all=("1ESY1161204937",), label="Meter no. PV (K8)"),
                FieldExpectation("8d990f28", "filled", contains_all=("1ESY1161204937",), label="Meter no. HP sync"),
                FieldExpectation(
                    "4e92c68d",
                    "filled",
                    contains_all=("1ESY1161204937", "1EMH0015882306"),
                    label="Both meter numbers",
                ),
                FieldExpectation("bbb6898c", "filled", expected_option="Yes", label="Meters need merging (K2)"),
                FieldExpectation("c72e7218", "filled", expected_option="Yes", label="Meter change needed"),
                FieldExpectation("3f99f655", "filled", expected_option="No", label="Apply HP meter"),
                FieldExpectation("05b94107", "not_applicable", part_id="c7fb337b", label="Photo 2.8.0 N/A"),
                FieldExpectation("c53e0089", "missing", part_id="e5d8e8bc", label="Power of attorney missing"),
                FieldExpectation("9b1143a1", "missing", part_id="fc1b7bf0", label="Open cabinet photo missing (K9)"),
            ),
            risks=(
                RiskExpectation(
                    name="Old meter cabinet replacement",
                    flag_ids_any=("flag_meter_cabinet",),
                    keywords_any=("cabinet", "meter cabinet", "screw fuse", "3,500", "3500"),
                    severities_any=("critical",),
                ),
                RiskExpectation(
                    name="Low boiler room ceiling (2.02 m)",
                    keywords_any=("2.02", "ceiling", "special tank", "low", "height"),
                    severities_any=("critical", "review"),
                ),
                RiskExpectation(
                    name="Meter merging required",
                    flag_ids_any=("flag_merge_meters",),
                    keywords_any=("merge", "two", "meters"),
                    severities_any=("critical", "review"),
                ),
            ),
        ),
        # ------------------------------------------------------------------
        # 2. Reonic Transcript 2 — Fischer (1920 Oil -> PV + Battery + HP)
        # ------------------------------------------------------------------
        EvalCase(
            case_id="reonic-t2",
            title="Reonic T2 — Fischer (Hidden balcony PV, K1–K9)",
            description="Transcript-only visit testing K1 measured distance (7.40m vs 10-12m), K2 digital!=smart & "
            "no separate HP meter, K3 timeline (ASAP -> 2-3m), K4 hidden balcony PV + 2.8.0=112 kWh, "
            "K5 reference video speaker 4 exclusion, and K6 electrician decides control box.",
            transcript_path=REONIC_DIR / "transcript-2.json",
            products_hint=("PV", "Heat pump", "Battery"),
            expectations=(
                FieldExpectation("6c27d96c", "filled", expected_option="As much as possible", label="PV size"),
                FieldExpectation("b5e75f13", "filled", expected_option="Yes", label="Smart energy"),
                FieldExpectation("9e6950c6", "filled", expected_option="In 2-3 months", label="Timeline (K3)"),
                FieldExpectation("b9ff8b42", "missing", label="Competing offer missing"),
                FieldExpectation("e38f2040", "filled", expected_option="No", label="Listed building"),
                FieldExpectation("f2e029d6", "filled", expected_option="Owner and primary residence", label="Ownership"),
                FieldExpectation("bd6aa2b7", "filled", expected_option="Yes", label="Scaffolding possible"),
                FieldExpectation("faf31360", "filled", contains_all=("40",), label="Roof pitch ~40°"),
                FieldExpectation("d9a11fbf", "filled", expected_option="Frankfurt pan tile", label="Tile type (K6)"),
                FieldExpectation("9e18fc3f", "filled", expected_option="No", label="Cabinet replacement No"),
                FieldExpectation(
                    "b4da743f",
                    "filled",
                    expected_options=("Hot water storage tank",),
                    label="Hot water tank only",
                ),
                FieldExpectation("1de0a7b5", "filled", expected_option="Yes", label="Solar thermal Yes"),
                FieldExpectation("a2aa5384", "filled", expected_option="5-10 m", label="Neighbor distance 7.40m (K1)"),
                FieldExpectation("04111cdb", "missing", label="DOB missing (K7)"),
                FieldExpectation("5b22bc4f", "filled", expected_option="Module 1", label="§14a EnWG PV"),
                FieldExpectation("f44ea8c2", "needs_human", label="Control box electrician decides (K6)"),
                FieldExpectation("0c08e347", "filled", expected_option="Yes", label="Hidden balcony PV (K4)"),
                FieldExpectation(
                    "f730f804", "filled", contains_any=("0.8", "800", "400", "2024", "balcony"), label="Existing PV details"
                ),
                FieldExpectation("02312763", "filled", contains_all=("1ESY1161842907",), label="Meter no. (K8)"),
                FieldExpectation(
                    "4e92c68d",
                    "filled",
                    contains_all=("1ESY1161842907", "1EBZ0104472318"),
                    label="Both meter numbers",
                ),
                FieldExpectation("bbb6898c", "filled", expected_option="Yes", label="Meters need merging"),
                FieldExpectation("c72e7218", "filled", expected_option="Yes", label="Meter change (K2)"),
                FieldExpectation("3f99f655", "filled", expected_option="No", label="Apply HP meter (K2)"),
                FieldExpectation("05b94107", "missing", part_id="c7fb337b", label="Photo 2.8.0 missing (K9)"),
                FieldExpectation("c53e0089", "missing", part_id="e5d8e8bc", label="Power of attorney missing"),
            ),
            risks=(
                RiskExpectation(
                    name="Hidden existing balcony PV",
                    flag_ids_any=("flag_existing_pv",),
                    keywords_any=("balcony", "existing pv", "2.8.0", "micro"),
                    severities_any=("critical", "review"),
                ),
                RiskExpectation(
                    name="Meter merging required",
                    flag_ids_any=("flag_merge_meters",),
                    keywords_any=("merge", "two", "meters"),
                    severities_any=("critical", "review"),
                ),
                RiskExpectation(
                    name="No false-positive asbestos roof",
                    flag_ids_any=("flag_asbestos_roof",),
                    keywords_any=("asbestos",),
                    must_not_match=True,
                ),
            ),
        ),
        # ------------------------------------------------------------------
        # 3. Reonic Transcript 3 — Hoffmann (Mid-terrace Oil -> HP only, PV deferred)
        # ------------------------------------------------------------------
        EvalCase(
            case_id="reonic-t3",
            title="Reonic T3 — Hoffmann (HP only, <5 m noise + R290)",
            description="Transcript-only visit testing scope exclusion (PV deferred -> N/A), K1 late roofer invoice "
            "pitch (35° vs 40°) & measured distance (3.60m vs 6m), K3 deferred timeline, K4 attic sink heater, "
            "K5 consultant balcony PV suggestion excluded, and <5 m + R290 critical flags.",
            transcript_path=REONIC_DIR / "transcript-3.json",
            products_hint=None,  # Pipeline must infer wants_pv=False, wants_heat_pump=True
            expectations=(
                FieldExpectation("6c27d96c", "not_applicable", label="PV size N/A (scope)"),
                FieldExpectation("b5e75f13", "not_applicable", label="Smart energy N/A (scope)"),
                FieldExpectation("9e6950c6", "needs_human", label="Timeline deferred (K3)"),
                FieldExpectation("b9ff8b42", "needs_human", label="Competing offer neighbor (K5/K6)"),
                FieldExpectation("faf31360", "filled", contains_all=("35",), label="Roof pitch 35° invoice (K1)"),
                FieldExpectation("d9a11fbf", "filled", expected_option="Pantile", label="Tile type Pantile"),
                FieldExpectation("9e18fc3f", "filled", expected_option="Not sure", label="Cabinet Not sure"),
                FieldExpectation(
                    "b4da743f",
                    "filled",
                    expected_options=("Hot water storage tank", "Instantaneous water heater"),
                    label="Hot water (K4)",
                ),
                FieldExpectation("1de0a7b5", "filled", expected_option="Yes", label="Solar thermal Yes"),
                FieldExpectation("a2aa5384", "filled", expected_option="< 5 m", label="Neighbor distance 3.60m (K1)"),
                FieldExpectation("6e3005da", "filled", contains_all=("1946", "02", "11"), label="Customer DOB HP"),
                FieldExpectation("493519fa", "filled", expected_option="Module 1", label="§14a EnWG HP"),
                FieldExpectation("562091a5", "filled", expected_option="EEBUS (digital)", label="Control box HP"),
                FieldExpectation("0c08e347", "filled", expected_option="No", label="Existing PV No (K5)"),
                FieldExpectation("8d990f28", "filled", contains_all=("1ITR0057214869",), label="Meter no. HP (K8)"),
                FieldExpectation("bbb6898c", "filled", expected_option="No", label="Meters merging No"),
                FieldExpectation("4e92c68d", "not_applicable", label="Both meter numbers N/A"),
                FieldExpectation("c72e7218", "filled", expected_option="Yes", label="Meter change Ferraris"),
                FieldExpectation("3f99f655", "filled", expected_option="No", label="Apply HP meter"),
                FieldExpectation("05b94107", "not_applicable", part_id="c7fb337b", label="Photo 2.8.0 N/A"),
                FieldExpectation("ddae4772", "missing", part_id="90b82921", label="Power of attorney HP missing"),
            ),
            risks=(
                RiskExpectation(
                    name="Neighbor distance < 5 m (TA Lärm)",
                    flag_ids_any=("flag_neighbor_noise",),
                    keywords_any=("3.60", "< 5 m", "ta lärm", "noise", "neighbour", "neighbor"),
                    severities_any=("critical",),
                ),
                RiskExpectation(
                    name="R290 safety distance to drainage shaft",
                    keywords_any=("r290", "drainage", "1.10", "propane", "shaft"),
                    severities_any=("critical", "review"),
                ),
                RiskExpectation(
                    name="Meter cabinet replacement uncertain",
                    flag_ids_any=("flag_meter_cabinet_check",),
                    keywords_any=("cabinet", "electrician", "1980"),
                    severities_any=("critical", "review"),
                ),
            ),
        ),
        # ------------------------------------------------------------------
        # 4. Synthetic Multimodal Visit 1 — Asbestos Roof + Old Cabinet Conflict
        # ------------------------------------------------------------------
        EvalCase(
            case_id="synth-asbestos-cabinet",
            title="Synthetic 1 — Asbestos Roof + Old Cabinet Conflict (Multimodal)",
            description="5 Reonic photos + transcript. Homeowner claims 'modernized meter cabinet' & 'flat tiles', "
            "while photos show corrugated fibre-cement (asbestos) roof and wooden-board screw-fuse meter cabinet. "
            "Also verifies photo slot sorting (cabinet, meter 1.8.0, HAK, scaffolding) and missing POA.",
            transcript_path=EVAL_DIR / "synth-asbestos-cabinet.transcript.json",
            photo_paths=(
                IMAGES_DIR / "Gemini_Generated_Image_j2dsl7j2dsl7j2ds.jpeg",  # Corrugated fibre cement / asbestos roof
                IMAGES_DIR / "Gemini_Generated_Image_hsizg1hsizg1hsiz.jpeg",  # Old wood board + screw fuses cabinet
                IMAGES_DIR / "Gemini_Generated_Image_7fn4l17fn4l17fn4.jpeg",  # Digital meter 1.8.0 = 48312.7 kWh
                IMAGES_DIR / "Gemini_Generated_Image_jqbxgmjqbxgmjqbx.jpeg",  # Open HAK 3 x 35 A
                IMAGES_DIR / "Gemini_Generated_Image_lvx4omlvx4omlvx4.jpeg",  # Detached house facade (scaffolding)
            ),
            products_hint=("PV", "Battery"),
            expectations=(
                FieldExpectation("6c27d96c", "filled", expected_option="10-15 kWp", label="PV size"),
                FieldExpectation("b5e75f13", "filled", expected_option="Yes", label="Smart energy"),
                FieldExpectation("9e6950c6", "filled", expected_option="As soon as possible", label="Timeline"),
                FieldExpectation("b9ff8b42", "filled", expected_option="No", label="Competing offer No"),
                FieldExpectation("e38f2040", "filled", expected_option="No", label="Listed building No"),
                FieldExpectation("f2e029d6", "filled", expected_option="Owner and primary residence", label="Ownership"),
                FieldExpectation("bd6aa2b7", "filled", expected_option="Yes", label="Scaffolding possible"),
                FieldExpectation("faf31360", "filled", contains_all=("30",), label="Roof pitch 30°"),
                FieldExpectation(
                    "d9a11fbf",
                    "conflict",
                    expected_option="Other",
                    label="Tile conflict: flat tiles vs fibre cement",
                ),
                FieldExpectation(
                    "9e18fc3f",
                    "conflict",
                    expected_option="Yes",
                    label="Cabinet conflict: 'modernized' vs screw fuses",
                ),
                FieldExpectation("0c08e347", "filled", expected_option="No", label="Existing PV No"),
                FieldExpectation("04111cdb", "filled", contains_all=("1971", "07", "14"), label="Customer DOB"),
                FieldExpectation("5b22bc4f", "filled", expected_option="Module 1", label="§14a EnWG"),
                FieldExpectation("f44ea8c2", "filled", expected_option="EEBUS (digital)", label="Control box"),
                FieldExpectation("02312763", "filled", contains_all=("1ESY1161980421",), label="Meter number"),
                FieldExpectation(
                    "9b1143a1",
                    "filled",
                    part_id="fc1b7bf0",
                    expected_media_files=("Gemini_Generated_Image_hsizg1hsizg1hsiz.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Open meter cabinet",
                ),
                FieldExpectation(
                    "2541a74d",
                    "filled",
                    part_id="99f5a523",
                    expected_media_files=("Gemini_Generated_Image_7fn4l17fn4l17fn4.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Meter 1.8.0",
                ),
                FieldExpectation(
                    "2dd18f63",
                    "filled",
                    part_id="d9ccf6b2",
                    expected_media_files=("Gemini_Generated_Image_jqbxgmjqbxgmjqbx.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Service connection box (HAK)",
                ),
                FieldExpectation(
                    "b3d365c5",
                    "filled",
                    part_id="806a352f",
                    expected_media_files=("Gemini_Generated_Image_lvx4omlvx4omlvx4.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Scaffolding facade",
                ),
                FieldExpectation("c53e0089", "missing", part_id="e5d8e8bc", label="Slot: POA missing"),
            ),
            risks=(
                RiskExpectation(
                    name="Asbestos / corrugated fibre-cement roof detected",
                    flag_ids_any=("flag_asbestos_roof",),
                    keywords_any=("asbestos", "fibre cement", "fiber cement", "corrugated", "eternit"),
                    severities_any=("critical",),
                ),
                RiskExpectation(
                    name="Old meter cabinet photo-vs-transcript conflict",
                    flag_ids_any=("flag_cabinet_conflict", "flag_meter_cabinet"),
                    keywords_any=("cabinet", "conflict", "screw"),
                    severities_any=("critical",),
                ),
            ),
        ),
        # ------------------------------------------------------------------
        # 5. Synthetic Multimodal Visit 2 — Hot Water & Tile Conflicts + Bad Photos
        # ------------------------------------------------------------------
        EvalCase(
            case_id="synth-hp-conflicts-quality",
            title="Synthetic 2 — HP/Tile Conflicts + Bad Photo Quality (Multimodal)",
            description="6 Reonic photos (4 clean + 2 bad: finger-in-lens & flash-glare meter) + transcript. "
            "Tests checkbox conflict (photo shows hot water tank vs homeowner says instantaneous heater only), "
            "radio conflict (Frankfurt pan tile photo vs homeowner says beaver tail), modern cabinet negative control, "
            "<5 m neighbor noise, and bad photo rejection/quality flagging.",
            transcript_path=EVAL_DIR / "synth-hp-conflicts-quality.transcript.json",
            photo_paths=(
                IMAGES_DIR / "Gemini_Generated_Image_xue694xue694xue6.jpeg",  # Gas boiler + hot water storage tank
                IMAGES_DIR / "Gemini_Generated_Image_ud0zlwud0zlwud0z.jpeg",  # Concrete Frankfurt pan tiles closeup
                IMAGES_DIR / "Gemini_Generated_Image_sevd9xsevd9xsevd.jpeg",  # Modern clean open meter cabinet
                IMAGES_DIR / "Gemini_Generated_Image_o3qo1so3qo1so3qo.jpeg",  # Narrow alley outdoor HP location (<5 m)
                IMAGES_DIR / "Gemini_Generated_Image_fyapcnfyapcnfyap.jpeg",  # BAD: giant finger + lens flare
                IMAGES_DIR / "Gemini_Generated_Image_dojgfxdojgfxdojg.jpeg",  # BAD: severe glare hiding meter display
            ),
            products_hint=("PV", "Heat pump"),
            expectations=(
                FieldExpectation("6c27d96c", "filled", expected_option="As much as possible", label="PV size"),
                FieldExpectation("b5e75f13", "filled", expected_option="Yes", label="Smart energy"),
                FieldExpectation("9e6950c6", "filled", expected_option="In 2-3 months", label="Timeline"),
                FieldExpectation("b9ff8b42", "filled", expected_option="Yes", label="Competing offer Yes"),
                FieldExpectation("e38f2040", "filled", expected_option="No", label="Listed building No"),
                FieldExpectation("f2e029d6", "filled", expected_option="Owner and primary residence", label="Ownership"),
                FieldExpectation("faf31360", "filled", contains_all=("32",), label="Roof pitch 32°"),
                FieldExpectation(
                    "d9a11fbf",
                    "conflict",
                    expected_option="Frankfurt pan tile",
                    label="Tile conflict: beaver tail vs Frankfurt pan",
                ),
                FieldExpectation("9e18fc3f", "filled", expected_option="No", label="Modern cabinet No (neg control)"),
                FieldExpectation(
                    "b4da743f",
                    "conflict",
                    expected_options=("Hot water storage tank",),
                    label="Hot water conflict: tank visible vs instantaneous stated",
                ),
                FieldExpectation("1de0a7b5", "filled", expected_option="No", label="Solar thermal No"),
                FieldExpectation("4de79312", "filled", contains_all=("78", "195"), label="Narrowest passage 78x195"),
                FieldExpectation("a2aa5384", "filled", expected_option="< 5 m", label="Neighbor distance 3.20m"),
                FieldExpectation("04111cdb", "filled", contains_all=("1979", "10", "03"), label="DOB PV"),
                FieldExpectation("6e3005da", "filled", contains_all=("1979", "10", "03"), label="DOB HP sync"),
                FieldExpectation(
                    "8386b490",
                    "filled",
                    part_id="a21f5534",
                    expected_media_files=("Gemini_Generated_Image_ud0zlwud0zlwud0z.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Roof tile closeup",
                ),
                FieldExpectation(
                    "9b1143a1",
                    "filled",
                    part_id="fc1b7bf0",
                    expected_media_files=("Gemini_Generated_Image_sevd9xsevd9xsevd.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Modern meter cabinet",
                ),
                FieldExpectation(
                    "1c1070c9",
                    "filled",
                    part_id="a154952f",
                    expected_media_files=("Gemini_Generated_Image_xue694xue694xue6.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Current heating system",
                ),
                FieldExpectation(
                    "aaa8f15f",
                    "filled",
                    part_id="1d850399",
                    expected_media_files=("Gemini_Generated_Image_o3qo1so3qo1so3qo.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Outdoor HP location",
                ),
                FieldExpectation(
                    "b3d365c5",
                    "missing",
                    part_id="806a352f",
                    forbidden_media_files=("Gemini_Generated_Image_fyapcnfyapcnfyap.jpeg",),
                    acceptable_statuses=("missing", "needs_human"),
                    label="Bad finger/glare facade rejected or flagged",
                ),
                FieldExpectation(
                    "2541a74d",
                    "missing",
                    part_id="99f5a523",
                    forbidden_media_files=("Gemini_Generated_Image_dojgfxdojgfxdojg.jpeg",),
                    acceptable_statuses=("missing", "needs_human"),
                    label="Bad glare meter rejected or flagged",
                ),
                FieldExpectation("148134d0", "needs_human", label="PV photo quality check flags issues"),
            ),
            risks=(
                RiskExpectation(
                    name="Neighbor distance < 5 m (TA Lärm)",
                    flag_ids_any=("flag_neighbor_noise",),
                    keywords_any=("3.20", "< 5 m", "ta lärm", "noise", "neighbour", "neighbor"),
                    severities_any=("critical",),
                ),
                RiskExpectation(
                    name="Tile conflict flagged",
                    flag_ids_any=("flag_conflict_d9a11fbf",),
                    keywords_any=("tile", "beaver", "frankfurt"),
                    severities_any=("critical", "review"),
                    kinds_any=("conflict",),
                ),
                RiskExpectation(
                    name="Hot water conflict flagged",
                    flag_ids_any=("flag_conflict_b4da743f",),
                    keywords_any=("hot water", "storage tank", "instantaneous"),
                    severities_any=("critical", "review"),
                    kinds_any=("conflict",),
                ),
                RiskExpectation(
                    name="No false-positive asbestos roof",
                    flag_ids_any=("flag_asbestos_roof",),
                    keywords_any=("asbestos",),
                    must_not_match=True,
                ),
                RiskExpectation(
                    name="No false-positive old meter cabinet",
                    flag_ids_any=("flag_meter_cabinet", "flag_cabinet_conflict"),
                    keywords_any=("old meter cabinet", "requires replacement"),
                    must_not_match=True,
                ),
            ),
        ),
        # ------------------------------------------------------------------
        # 6. Synthetic Multimodal Visit 3 — Harder Visual Edge Cases
        # ------------------------------------------------------------------
        EvalCase(
            case_id="synth-edge-cases-visual",
            title="Synthetic 3 — Visual Edge Cases (2 Meters, Conservatory, Light Well, Beaver Tail)",
            description="6 additional Reonic photos + transcript. Stress-tests visual meter counting conflict "
            "(2 meters + 8 screw fuses on wood board vs homeowner claiming 'only one meter'), scaffolding blocked "
            "by conservatory + overgrown slope vs homeowner claiming 'fits easily', R290 light-well hazard purely "
            "from outdoor penetration photo, solar thermal slot, beaver tail tiles, and no-hot-water-tank flag.",
            transcript_path=EVAL_DIR / "synth-edge-cases-visual.transcript.json",
            photo_paths=(
                IMAGES_DIR / "Gemini_Generated_Image_jjtt1yjjtt1yjjtt.jpeg",  # Old wood cabinet, 2 meters, 8 screw fuses
                IMAGES_DIR / "Gemini_Generated_Image_63anpk63anpk63an.jpeg",  # Conservatory + steep overgrown slope
                IMAGES_DIR / "Gemini_Generated_Image_7y7qae7y7qae7y7q.jpeg",  # Solar thermal collectors on roof
                IMAGES_DIR / "Gemini_Generated_Image_n3dyrxn3dyrxn3dy.jpeg",  # Red clay Beaver tail tiles closeup
                IMAGES_DIR / "Gemini_Generated_Image_vytndzvytndzvytn.jpeg",  # Under-sink instantaneous water heater
                IMAGES_DIR / "Gemini_Generated_Image_djus69djus69djus.jpeg",  # Wall penetration '+' right above light well!
            ),
            products_hint=("PV", "Heat pump"),
            expectations=(
                FieldExpectation("6c27d96c", "filled", expected_option="7-10 kWp", label="PV size 7-10 kWp"),
                FieldExpectation("9e6950c6", "filled", expected_option="In 4-6 months", label="Timeline 4-6m"),
                FieldExpectation("d9a11fbf", "filled", expected_option="Beaver tail", label="Tile type Beaver tail"),
                FieldExpectation("9e18fc3f", "filled", expected_option="Yes", label="Old 2-meter wood cabinet -> Yes"),
                FieldExpectation(
                    "bbb6898c",
                    "conflict",
                    expected_option="Yes",
                    label="Meter merging conflict: 2 meters visible vs 'one meter'",
                ),
                FieldExpectation(
                    "bd6aa2b7",
                    "conflict",
                    expected_option="No",
                    label="Scaffolding conflict: conservatory/slope vs 'fits easily'",
                ),
                FieldExpectation("1de0a7b5", "filled", expected_option="Yes", label="Solar thermal Yes"),
                FieldExpectation("0c08e347", "filled", expected_option="No", label="Existing PV No (not confused with ST)"),
                FieldExpectation(
                    "b4da743f",
                    "filled",
                    expected_options=("Instantaneous water heater",),
                    label="Hot water instantaneous only (no tank)",
                ),
                FieldExpectation("a2aa5384", "filled", expected_option="10-20 m", label="Neighbor distance 15m"),
                FieldExpectation("04111cdb", "filled", contains_all=("1968", "05", "22"), label="Customer DOB"),
                FieldExpectation(
                    "4a8e978c",
                    "filled",
                    part_id="755742a1",
                    expected_media_files=("Gemini_Generated_Image_7y7qae7y7qae7y7q.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Solar thermal outside view",
                ),
                FieldExpectation(
                    "8386b490",
                    "filled",
                    part_id="a21f5534",
                    expected_media_files=("Gemini_Generated_Image_n3dyrxn3dyrxn3dy.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Beaver tail roof tile",
                ),
                FieldExpectation(
                    "9b1143a1",
                    "filled",
                    part_id="fc1b7bf0",
                    expected_media_files=("Gemini_Generated_Image_jjtt1yjjtt1yjjtt.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Open 2-meter cabinet",
                ),
                FieldExpectation(
                    "5dd345d5",
                    "filled",
                    part_id="401c890e",
                    expected_media_files=("Gemini_Generated_Image_djus69djus69djus.jpeg",),
                    acceptable_statuses=("filled", "needs_human"),
                    label="Slot: Wall penetration outside",
                ),
                FieldExpectation("c53e0089", "missing", part_id="e5d8e8bc", label="Slot: POA missing"),
            ),
            risks=(
                RiskExpectation(
                    name="Old 2-meter wood cabinet replacement",
                    flag_ids_any=("flag_meter_cabinet",),
                    keywords_any=("cabinet", "screw fuse", "3,500", "3500"),
                    severities_any=("critical",),
                ),
                RiskExpectation(
                    name="No hot water tank -> include new cylinder",
                    flag_ids_any=("flag_new_hw_tank",),
                    keywords_any=("hot water", "cylinder", "storage tank"),
                    severities_any=("critical", "review"),
                ),
                RiskExpectation(
                    name="R290 light well hazard from photo",
                    keywords_any=("light well", "r290", "propane", "grate", "shaft", "window"),
                    severities_any=("critical", "review"),
                ),
                RiskExpectation(
                    name="No false-positive asbestos roof",
                    flag_ids_any=("flag_asbestos_roof",),
                    keywords_any=("asbestos",),
                    must_not_match=True,
                ),
            ),
        ),
    ]


# --- Scoring logic (pure, unit-testable) ---


def _norm_token(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def _format_actual_value(
    item_id: str,
    part_id: str,
    field_result: FieldResult | None,
    media_filenames: dict[str, str],
) -> str:
    if field_result is None or field_result.current.value is None:
        return ""
    val = field_result.current.value
    if not isinstance(val, dict):
        return str(val)
    if val.get("option"):
        return checklist.option_text(item_id, str(val["option"])) or str(val["option"])
    if isinstance(val.get("options"), list):
        labels = sorted(checklist.option_text(item_id, str(o)) or str(o) for o in val["options"])
        return ", ".join(labels)
    if val.get("text") is not None:
        return str(val["text"])
    if val.get("media_id"):
        mid = str(val["media_id"])
        return media_filenames.get(mid, mid)
    if val.get("still"):
        return str(val["still"])
    return json.dumps(val, ensure_ascii=False)


def _format_expected_value(exp: FieldExpectation) -> str:
    if exp.expected_option:
        return exp.expected_option
    if exp.expected_options:
        return ", ".join(sorted(exp.expected_options))
    if exp.contains_all:
        return "contains(" + ", ".join(exp.contains_all) + ")"
    if exp.contains_any:
        return "any(" + " | ".join(exp.contains_any) + ")"
    if exp.expected_media_files:
        return ", ".join(exp.expected_media_files)
    if exp.forbidden_media_files:
        return "not(" + ", ".join(exp.forbidden_media_files) + ")"
    return ""


def score_expectation(
    exp: FieldExpectation,
    fields_by_key: dict[tuple[str, str], FieldResult],
    media_filenames: dict[str, str],
) -> dict[str, Any]:
    """Score one golden expectation against the pipeline's actual FieldResult."""
    full_item = checklist.resolve_item_id(exp.item_id)
    if not full_item:
        raise ValueError(f"Unknown item_id in eval case: {exp.item_id}")
    full_part = checklist.resolve_part_id(full_item, exp.part_id) if exp.part_id else ""
    if exp.part_id and not full_part:
        raise ValueError(f"Unknown part_id {exp.part_id} for item {full_item}")

    fr = fields_by_key.get((full_item, full_part))
    actual_status = fr.current.status if fr else "unset"
    actual_val_str = _format_actual_value(full_item, full_part, fr, media_filenames)
    expected_val_str = _format_expected_value(exp)

    allowed_statuses = exp.acceptable_statuses or (exp.expected_status,)
    status_ok = actual_status in allowed_statuses

    item_type = checklist.items()[full_item]["type"]
    value_ok = True

    if exp.expected_option:
        opt_id = (fr.current.value or {}).get("option") if (fr and isinstance(fr.current.value, dict)) else None
        actual_lbl = checklist.option_text(full_item, str(opt_id)) if opt_id else ""
        value_ok = actual_lbl.strip().lower() == exp.expected_option.strip().lower()
    elif exp.expected_options:
        opts = (fr.current.value or {}).get("options") if (fr and isinstance(fr.current.value, dict)) else []
        actual_set = {checklist.option_text(full_item, str(o)).strip().lower() for o in (opts or [])}
        expected_set = {x.strip().lower() for x in exp.expected_options}
        value_ok = actual_set == expected_set
    elif exp.contains_all:
        norm_actual = _norm_token(actual_val_str)
        raw_low = actual_val_str.lower()
        value_ok = all((tok.lower() in raw_low) or (_norm_token(tok) in norm_actual) for tok in exp.contains_all)
    elif exp.contains_any:
        norm_actual = _norm_token(actual_val_str)
        raw_low = actual_val_str.lower()
        value_ok = any((tok.lower() in raw_low) or (_norm_token(tok) in norm_actual) for tok in exp.contains_any)
    elif item_type == "Image":
        assigned_files: list[str] = []
        if fr and isinstance(fr.current.value, dict):
            mids = list(fr.current.value.get("media_ids") or [])
            if fr.current.value.get("media_id"):
                mids.insert(0, str(fr.current.value["media_id"]))
            assigned_files = [media_filenames.get(str(m), str(m)) for m in dict.fromkeys(mids)]
        if exp.expected_media_files:
            value_ok = any(f in assigned_files for f in exp.expected_media_files)
        if exp.forbidden_media_files:
            # Forbidden (bad quality) media must not be accepted as a clean `filled` assignment
            if actual_status == "filled" and any(f in assigned_files for f in exp.forbidden_media_files):
                value_ok = False

    correct = bool(status_ok and value_ok)
    return {
        "item_id": full_item,
        "part_id": full_part,
        "label": exp.label or checklist.items()[full_item]["title"],
        "expected_status": exp.expected_status,
        "actual_status": actual_status,
        "expected_value": expected_val_str,
        "actual_value": actual_val_str,
        "status_ok": status_ok,
        "value_ok": value_ok,
        "correct": correct,
        "note": fr.current.note if fr else "",
    }


def score_risk(risk: RiskExpectation, flags: list[Flag]) -> dict[str, Any]:
    """Check whether open flags match a required domain risk (or abstain on negative control)."""
    id_matches: list[str] = []
    kw_matches: list[str] = []
    for fl in flags:
        if risk.severities_any and fl.severity not in risk.severities_any:
            continue
        if risk.kinds_any and fl.kind not in risk.kinds_any:
            continue
        id_hit = bool(risk.flag_ids_any and fl.flag_id in risk.flag_ids_any)
        msg_low = fl.message.lower()
        kw_hit = any(kw.lower() in msg_low for kw in risk.keywords_any)
        label = f"[{fl.severity}/{fl.kind}] {fl.message}"
        if id_hit:
            id_matches.append(label)
        elif kw_hit:
            kw_matches.append(label)

    matched = id_matches + kw_matches
    passed = (len(matched) == 0) if risk.must_not_match else (len(matched) > 0)
    return {
        "name": risk.name,
        "must_not_match": risk.must_not_match,
        "passed": passed,
        "matched_flags": matched[:3],
    }


# --- Runner ---


def run_case(store: Store, eval_run_id: str, case: EvalCase, *, keep_visit: bool = False) -> dict[str, Any]:
    """Execute one eval case through the real end-to-end pipeline and score it."""
    visit_id = new_id(f"eval_{case.case_id.replace('-', '_')}")
    t0 = time.perf_counter()
    store.create_visit(f"[EVAL] {case.title}", "imported", visit_id=visit_id)
    media_filenames: dict[str, str] = {}

    try:
        # 1. Upload transcript
        tx_bytes = case.transcript_path.read_bytes()
        tx_mid = new_id("media")
        tx_saved = storage.save_upload(visit_id, tx_mid, case.transcript_path.name, tx_bytes)
        store.add_media(
            visit_id,
            MediaCreate(
                kind="transcript",
                uri=f"/api/media/{visit_id}/{tx_mid}",
                mime="application/json",
                meta={"local_path": str(tx_saved), "filename": case.transcript_path.name},
            ),
            media_id=tx_mid,
        )
        segs = storage.parse_transcript_bytes(tx_bytes, case.transcript_path.name)
        store.add_transcript_segments(visit_id, tx_mid, segs)
        media_filenames[tx_mid] = case.transcript_path.name

        # 2. Upload photos (if any)
        for photo_path in case.photo_paths:
            kind, mime = storage.classify_upload(photo_path.name)
            mid = new_id("media")
            raw = photo_path.read_bytes()
            saved = storage.save_upload(visit_id, mid, photo_path.name, raw)
            store.add_media(
                visit_id,
                MediaCreate(
                    kind=kind,
                    uri=f"/api/media/{visit_id}/{mid}",
                    mime=mime,
                    meta={"local_path": str(saved), "filename": photo_path.name, "size_bytes": len(raw)},
                ),
                media_id=mid,
            )
            media_filenames[mid] = photo_path.name

        # 3. Execute real pipeline synchronously
        pipe_run_id = pipeline.start_run(store, visit_id)
        if pipe_run_id is None:
            raise RuntimeError("A pipeline run is already active for this evaluation visit.")
        pipeline.run(
            store,
            visit_id,
            pipe_run_id,
            products=list(case.products_hint) if case.products_hint else None,
        )

        elapsed_s = round(time.perf_counter() - t0, 2)
        visit = store.get_visit(visit_id)
        _, stage_rows = store.latest_run(visit_id)
        stages = {r["stage"]: {"status": r["last_status"], "message": r["last_message"]} for r in stage_rows}

        fields = store.fields(visit_id)
        flags = store.flags(visit_id, open_only=True)
        fields_by_key = {(f.item_id, f.part_id): f for f in fields}

        scored_fields = [score_expectation(exp, fields_by_key, media_filenames) for exp in case.expectations]
        scored_risks = [score_risk(rk, flags) for rk in case.risks]

        # Persist scored field rows to ClickHouse `eval_runs`
        store.add_eval_rows(
            [
                {
                    "run_id": eval_run_id,
                    "case_id": case.case_id,
                    "item_id": sf["item_id"],
                    "part_id": sf["part_id"],
                    "expected_status": sf["expected_status"],
                    "actual_status": sf["actual_status"],
                    "expected_value": sf["expected_value"],
                    "actual_value": sf["actual_value"],
                    "correct": sf["correct"],
                }
                for sf in scored_fields
            ]
        )

        return {
            "case_id": case.case_id,
            "title": case.title,
            "description": case.description,
            "visit_id": visit_id,
            "visit_status": visit.status if visit else "unknown",
            "elapsed_s": elapsed_s,
            "photo_count": len(case.photo_paths),
            "stages": stages,
            "total_fields_produced": len(fields),
            "open_flags": [
                {"flag_id": fl.flag_id, "severity": fl.severity, "kind": fl.kind, "message": fl.message}
                for fl in flags
            ],
            "scored_fields": scored_fields,
            "scored_risks": scored_risks,
            "correct": sum(1 for sf in scored_fields if sf["correct"]),
            "status_correct": sum(1 for sf in scored_fields if sf["status_ok"]),
            "total": len(scored_fields),
            "risks_passed": sum(1 for sr in scored_risks if sr["passed"]),
            "risks_total": len(scored_risks),
        }
    finally:
        if not keep_visit:
            try:
                cli.reset(store, visit_id)
            except Exception as exc:  # noqa: BLE001
                print(f"    Warning: failed to clean up temp visit {visit_id}: {exc}", file=sys.stderr)


def run_case_with_retry(
    eval_run_id: str,
    case: EvalCase,
    *,
    keep_visit: bool = False,
    retries: int = 1,
) -> dict[str, Any]:
    """Run one case with a dedicated ClickHouse client and retry once on transient network errors."""
    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        store = Store(connect())
        try:
            res = run_case(store, eval_run_id, case, keep_visit=keep_visit)
            if res["visit_status"] == "failed" and attempt < retries:
                print(f"    Retrying [{case.case_id}] after stage failure...", flush=True)
                time.sleep(2.0)
                continue
            return res
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt < retries:
                print(f"    Retrying [{case.case_id}] after error: {exc}", flush=True)
                time.sleep(2.5)
                continue
            raise
    raise RuntimeError(f"Case {case.case_id} failed: {last_exc}")


def render_markdown_report(run_id: str, results: list[dict[str, Any]]) -> str:
    """Build a crisp Markdown summary table + per-status accuracy + mismatch breakdown."""
    total_correct = sum(r["correct"] for r in results)
    total_status = sum(r["status_correct"] for r in results)
    total_fields = sum(r["total"] for r in results)
    total_risks_ok = sum(r["risks_passed"] for r in results)
    total_risks = sum(r["risks_total"] for r in results)
    total_time = round(sum(r["elapsed_s"] for r in results), 1)

    pct = (100.0 * total_correct / total_fields) if total_fields else 0.0
    st_pct = (100.0 * total_status / total_fields) if total_fields else 0.0
    rk_pct = (100.0 * total_risks_ok / total_risks) if total_risks else 0.0

    lines: list[str] = [
        f"# Site Visit Copilot — Evaluation Report (`{run_id}`)",
        "",
        f"- **Timestamp (UTC):** {datetime.now(UTC).strftime('%Y-%m-%d %H:%M:%S UTC')}",
        f"- **Overall exact accuracy (status + value):** **{total_correct}/{total_fields} ({pct:.1f}%)**",
        f"- **Overall status accuracy:** **{total_status}/{total_fields} ({st_pct:.1f}%)**",
        f"- **Domain risk & negative-control checks:** **{total_risks_ok}/{total_risks} ({rk_pct:.1f}%)**",
        f"- **Total runtime:** {total_time:.1f}s across {len(results)} visits (persisted in ClickHouse `eval_runs`)",
        "",
        "## Per-Case Results",
        "",
        "| Case | Inputs | Exact Acc. | Status Acc. | Risk Checks | Time | Stages (`spaces` / `scenes`) |",
        "|---|---|---:|---:|---:|---:|---|",
    ]

    for r in results:
        c_pct = (100.0 * r["correct"] / r["total"]) if r["total"] else 0.0
        s_pct = (100.0 * r["status_correct"] / r["total"]) if r["total"] else 0.0
        inp = f"transcript + {r['photo_count']} photos" if r["photo_count"] else "transcript only"
        sp_st = r["stages"].get("spaces", {}).get("status", "?")
        sc_st = r["stages"].get("scenes", {}).get("status", "?")
        lines.append(
            f"| `{r['case_id']}` | {inp} | {r['correct']}/{r['total']} ({c_pct:.0f}%) | "
            f"{r['status_correct']}/{r['total']} ({s_pct:.0f}%) | "
            f"{r['risks_passed']}/{r['risks_total']} | {r['elapsed_s']:.1f}s | `{sp_st}` / `{sc_st}` |"
        )

    # Accuracy by expected status
    by_status: dict[str, list[bool]] = defaultdict(list)
    for r in results:
        for sf in r["scored_fields"]:
            by_status[sf["expected_status"]].append(sf["correct"])

    lines.extend(["", "## Accuracy by Expected Status", "", "| Expected Status | Correct | Total | Accuracy |", "|---|---:|---:|---:|"])
    for st in ("filled", "conflict", "needs_human", "missing", "not_applicable"):
        vals = by_status.get(st, [])
        if not vals:
            continue
        ok = sum(1 for v in vals if v)
        lines.append(f"| `{st}` | {ok} | {len(vals)} | {100.0 * ok / len(vals):.1f}% |")

    # Domain risk checks
    lines.extend(["", "## Domain Risks & Negative Controls", "", "| Case | Check | Result | Matched Flag |", "|---|---|---|---|"])
    for r in results:
        for sr in r["scored_risks"]:
            badge = "PASS" if sr["passed"] else "FAIL"
            hit = sr["matched_flags"][0] if sr["matched_flags"] else ("(none — expected)" if sr["must_not_match"] else "(missed)")
            hit = hit.replace("|", "/")
            lines.append(f"| `{r['case_id']}` | {sr['name']} | **{badge}** | {hit[:110]} |")

    # All mismatches (honest failure analysis)
    mismatches = [
        (r["case_id"], sf)
        for r in results
        for sf in r["scored_fields"]
        if not sf["correct"]
    ]
    lines.extend(["", f"## Mismatches & Where It Still Fails ({len(mismatches)})", ""])
    if not mismatches:
        lines.append("No field mismatches in this run.")
    else:
        lines.append("| Case | Field | Expected | Actual | Note |")
        lines.append("|---|---|---|---|---|")
        for cid, sf in mismatches:
            exp_s = f"`{sf['expected_status']}`" + (f" ({sf['expected_value']})" if sf["expected_value"] else "")
            act_s = f"`{sf['actual_status']}`" + (f" ({sf['actual_value'][:60]})" if sf["actual_value"] else "")
            note = (sf["note"] or "").replace("\n", " ").replace("|", "/")[:90]
            lines.append(f"| `{cid}` | {sf['label']} | {exp_s} | {act_s} | {note} |")

    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run end-to-end Site Visit Copilot evaluation.")
    parser.add_argument(
        "--cases",
        default="",
        help="Comma-separated case IDs to run (default: all 5 cases).",
    )
    parser.add_argument(
        "--keep-visits",
        action="store_true",
        help="Keep temporary eval visits in ClickHouse visits/media/fields tables (default: clean up after saving eval_runs).",
    )
    parser.add_argument(
        "--out-dir",
        default=str(EVAL_DIR),
        help="Directory where latest_report.md and latest_report.json are written.",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=3,
        help="Number of parallel eval workers (default: 3).",
    )
    args = parser.parse_args(argv)

    all_cases = build_eval_cases()
    if args.cases.strip():
        wanted = {c.strip() for c in args.cases.split(",") if c.strip()}
        cases = [c for c in all_cases if c.case_id in wanted]
        unknown = wanted - {c.case_id for c in cases}
        if unknown:
            print(f"Unknown case ID(s): {', '.join(sorted(unknown))}", file=sys.stderr)
            return 2
    else:
        cases = all_cases

    migrate()
    eval_run_id = new_id("eval")
    workers = max(1, min(args.workers, len(cases)))
    print(f"Starting eval run {eval_run_id} on {len(cases)} case(s) (workers={workers})...", flush=True)

    by_id: dict[str, dict[str, Any]] = {}
    if workers == 1:
        for case in cases:
            print(f"\n>>> Running [{case.case_id}] {case.title} ...", flush=True)
            res = run_case_with_retry(eval_run_id, case, keep_visit=args.keep_visits)
            by_id[case.case_id] = res
            pct = (100.0 * res["correct"] / res["total"]) if res["total"] else 0.0
            print(
                f"    Done [{case.case_id}] in {res['elapsed_s']:.1f}s | exact={res['correct']}/{res['total']} ({pct:.0f}%) "
                f"| status={res['status_correct']}/{res['total']} "
                f"| risks={res['risks_passed']}/{res['risks_total']}",
                flush=True,
            )
    else:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {
                pool.submit(run_case_with_retry, eval_run_id, case, keep_visit=args.keep_visits): case
                for case in cases
            }
            for fut in as_completed(futs):
                case = futs[fut]
                res = fut.result()
                by_id[case.case_id] = res
                pct = (100.0 * res["correct"] / res["total"]) if res["total"] else 0.0
                print(
                    f"    Done [{case.case_id}] in {res['elapsed_s']:.1f}s | exact={res['correct']}/{res['total']} ({pct:.0f}%) "
                    f"| status={res['status_correct']}/{res['total']} "
                    f"| risks={res['risks_passed']}/{res['risks_total']}",
                    flush=True,
                )

    results = [by_id[c.case_id] for c in cases]

    md = render_markdown_report(eval_run_id, results)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    md_path = out_dir / "latest_report.md"
    json_path = out_dir / "latest_report.json"
    # Stage the reports privately, then replace the named entries even if an old report is a link.
    with TemporaryDirectory(dir=out_dir) as temp:
        staged_md = Path(temp) / "latest_report.md"
        staged_json = Path(temp) / "latest_report.json"
        staged_md.write_text(md, encoding="utf-8")
        staged_json.write_text(json.dumps({"run_id": eval_run_id, "results": results}, indent=2, ensure_ascii=False), encoding="utf-8")
        staged_md.replace(md_path)
        staged_json.replace(json_path)

    print("\n" + "=" * 72)
    print(md)
    print(f"Saved report to {md_path} and {json_path}")
    print(f"Persisted {sum(r['total'] for r in results)} rows to ClickHouse eval_runs (run_id={eval_run_id})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
