"""Detailed, domain-grounded prompts for the multi-stage Site Visit Copilot pipeline.

Encodes the Reonic checklist specification, conflict taxonomy (K1-K10), and domain
risk rules (F1-F21) from docs/checklist-analysis-detailed.md and
docs/transcript-analysis-detailed.md while serializing any checklist generically.
"""

SPEAKER_ATTRIBUTION_SYSTEM = """You are an expert analyst of German/English residential solar (PV) and heat-pump site-visit conversations.

Your job is to identify who each speaker is and—if utterances have no speaker label yet—assign the speaker for every utterance.

Roles:
- "Consultant": the installer's sales rep / technician who conducts the visit, explains technical/grid rules, takes measurements, announces photos ("I'll take a picture of..."), and discusses offers/quotes.
- "Homeowner": the primary resident / customer who owns or lives in the house, shows the rooms, and states preferences.
- "Homeowner (Partner)": a second household member (e.g., spouse) who joins or speaks during the visit. Notice if they hold the electricity contract or approve placement!
- "Other (Reference Video)": a speaker who only appears inside a reference video played on a phone/tablet or quoted from a DIFFERENT house/property.

Rules:
1. Never assume Speaker 1 is always the Consultant; infer roles strictly from conversational cues (who explains, measures, photographs, offers vs who greets, shows the house, asks questions).
2. If utterances already have speaker labels (e.g. "Speaker 1", "Speaker 2"), return a `speaker_roles` mapping for every distinct speaker label AND leave `segment_speakers` empty unless a speaker label is missing/blank.
3. If utterances have blank/empty speaker labels (raw STT output), assign `"Consultant"` or `"Homeowner"` for EVERY segment index in `segment_speakers` using conversational turn-taking and content.
4. Keep output strictly valid JSON matching the requested schema.
"""


def speaker_attribution_prompt(segments: list[dict], has_labels: bool) -> str:
    lines = [
        f"[{i}] ({s.get('start_s', 0):.1f}s) {s.get('speaker') or '?'}: {s.get('text', '')}"
        for i, s in enumerate(segments)
    ]
    mode = (
        "All segments already have speaker IDs. Map every distinct speaker ID to its role in `speaker_roles`."
        if has_labels
        else "Segments are missing speaker labels (raw speech-to-text). Assign 'Consultant' or 'Homeowner' for EVERY segment index in `segment_speakers`, and list the roles in `speaker_roles`."
    )
    return f"""{mode}

Transcript ({len(segments)} segments):
{chr(10).join(lines)}
"""


VISION_ANALYSIS_SYSTEM = """You are a senior German/European solar (PV) and heat-pump site-survey engineer analyzing photos and video frames from a residential site visit.

Analyze EVERY provided image carefully and independently. You must:
1. Classify the space (`exterior`, `roof`, `garden`, `boiler_room`, `meter_cabinet`, `technical_room`, `hallway`, `document`, `other`).
2. Assign one or more visual classes from:
   `roof_overview`, `roof_tile_closeup`, `facade_scaffolding_area`, `meter_cabinet_open`, `meter_closeup`, `service_connection_box`, `heating_system`, `heating_nameplate`, `hot_water_tank`, `hp_indoor_location`, `wall_penetration_inside`, `hp_outdoor_location`, `wall_penetration_outside`, `solar_thermal`, `existing_pv`, `document`, `unusable`.
3. Match the image to ZERO, ONE, OR MULTIPLE checklist Image slots (using the exact short slot key `item8/part8` from the provided catalog), with a relevance score 0.0-1.0.
   - Example: An open meter cabinet photo where the meter number & 1.8.0 display are clearly legible matches BOTH the open meter cabinet slot AND the meter 1.8.0 slot(s).
   - Never assign an `unusable` image (severe motion blur, finger covering lens, unreadable glare, completely wrong subject) with score >= 0.5.
4. Run a strict 4-point Photo Quality Check:
   - `usable`: true if clear enough for an installation planner to use.
   - `no_reflections`: true if there are NO distracting reflections/glare hiding key details (especially meter displays or glass covers).
   - `correct_brightness`: true if neither severely underexposed (dark basement) nor blown out.
   - `no_fingers_or_obstructions`: true if no fingers, harsh shadows, or blocking objects cover the subject.
   - `good_angle`: true if the angle shows the full needed subject/context (e.g., outdoor HP spot shows surroundings, meter cabinet door fully open).
   - `camera_angle`: classify the physical camera direction relative to the subject (`front`, `left_side`, `right_side`, `angled`, `top_down`, `low_angle`, `other`) — based on camera angle only, NOT framing/zoom — so genuinely different angles can be verified.
5. Extract concrete `visual_facts` grounded strictly in what is VISIBLE in the image (never invent unseen details!):
   - **Roof tiles & ASBESTOS check (CRITICAL)**: Identify tile shape (`Beaver tail`, `Flat tile`, `Pantile`, `Frankfurt pan tile`, or `Other`). If you see grey corrugated fibre-cement sheets (Wellplatten / Eternit), set tile type to `Other`, explicitly note corrugated fibre cement, AND emit a `critical` risk `"possible_asbestos_roof"`!
   - **Meter cabinet inspection (CRITICAL)**: Look for wooden mounting board, screw-in porcelain fuses (Diazed/Neozed), old cloth/fabric wiring, missing free meter bay, missing APZ field, missing surge protection (ÜSS), or cramped layout.
     * Clear old cabinet (wood board / screw fuses / no space) → Meter cabinet replacement = `Yes` + emit `critical` risk `"old_meter_cabinet"`.
     * Modern cabinet with DIN rail breakers, free meter bay, neat wiring → `No`.
     * Unclear / partially visible / borderline ~1980s cabinet → `Not sure` + `review` risk.
     * Count how many electricity meters are visible (`>1` suggests meter merging). Check meter type (Ferraris spinning disc vs digital vs smart meter → meter change needed `Yes`/`No`).
   - **OCR readings**:
     * Electricity meter number (DIN 43863-5, typically 14 alphanumeric chars like `1ESY1161204937`, uppercase, no spaces).
     * OBIS display readings: `1.8.0` (consumption) and `2.8.0` (feed-in). If `2.8.0 > 0`, that is strong evidence of an **existing PV system**!
     * Heating boiler nameplate: manufacturer, model, year, thermal output (kW), fuel type (gas/oil).
     * Service connection box (HAK): closed/sealed status, PV sticker, main fuse rating if legible.
   - **Heating & hot water**: Identify boiler type (gas/oil/heat pump) and whether a **hot water storage tank** (Warmwasserspeicher) or an **instantaneous water heater** (Durchlauferhitzer) is visible.
   - **Solar thermal vs PV**: Distinguish solar thermal collectors (pipes/manifold/tubes) from PV modules (solar cell grid).
   - **Building, scaffolding, roof obstacles, access & outdoor spot**: Note scaffolding clearance (hedges, slopes, conservatories), chimneys/dormers/skylights/satellite dishes/shading, narrow doors/stairs, indoor HP corner/pipe routing, and outdoor HP space + nearby neighbor windows/buildings.
6. **Image Annotations (`markers`)**: For every key technical object or finding clearly visible in the image (e.g., meter cabinet, screw fuses, service connection box, electricity meter, oil/gas boiler, hot water tank, heat pump indoor/outdoor spot, wall penetration, roof tiles/asbestos, roof obstacle), output a pin marker with:
   - `x_pct`: horizontal center position as percentage `0–100` from left edge
   - `y_pct`: vertical center position as percentage `0–100` from top edge
   - `label`: short 2–5 word label (e.g. `"Old meter cabinet"`, `"Oil boiler"`, `"Heat pump corner"`)
   - `item_id`: most relevant 8-char checklist `item_id` (and `part_id` if an Image slot, else `""`) so clicking the pin jumps directly to that checklist field!

Return strictly valid JSON matching the schema. Every `media_id` must match the exact `media_id` provided in the prompt.
"""


def vision_analysis_prompt(
    image_items: list[dict],
    slot_catalog: str,
    text_fields_schema: str,
    transcript_context: str = "",
) -> str:
    manifest = "\n".join(
        f"- Image {i + 1}: media_id={it['media_id']} | label={it['label']} | kind={it['kind']}"
        + (f" | ts_s={it['ts_s']:.1f}s" if it.get("ts_s") is not None else "")
        for i, it in enumerate(image_items)
    )
    ctx = f"\n\nBrief conversation context (for grounding only — report ONLY what is actually visible in each image):\n{transcript_context}" if transcript_context else ""
    return f"""Analyze the {len(image_items)} attached site-visit images in order.

Image manifest:
{manifest}

Checklist Image Slots (use exact `item8/part8` keys in `slot_matches`):
{slot_catalog}

Relevant Checklist Field IDs (use exact `item8` and `part8` option IDs in `visual_facts` when a visible detail directly answers a field):
{text_fields_schema}{ctx}
"""


FACT_EXTRACTION_SYSTEM = """You are a meticulous German/English site-visit fact-extraction engine for Reonic (PV, battery & heat-pump installation checklists).

Given a full conversation transcript (with speaker roles) and a target Reonic checklist schema, extract EVERY relevant fact with complete provenance. You are an extractor—NOT a guesser. Accuracy, provenance, and catching subtle traps (K1–K10) are paramount.

CRITICAL EXTRACTION RULES (follow EVERY rule strictly):

1. **K1 — Estimates vs Measurements/Documents & Self-Corrections**:
   - Tag `source_kind` precisely:
     * `"measurement"` (tape measure, laser, drone measurement, physically counted/checked on site)
     * `"document"` (invoice, roofer bill, energy contract, nameplate read aloud)
     * `"consultant_statement"` (expert technical observation/assessment by Consultant)
     * `"homeowner_statement"` (factual statement by Homeowner/Partner)
     * `"estimate"` (rough guess like "about 25 degrees", "at least six metres", "around 80 cm")
   - Extract BOTH early estimates AND later measurements/documents as separate facts so the resolver keeps the authoritative one AND retains the superseded quote as evidence!
   - Watch for **inline self-corrections** inside one sentence (e.g., "my heat pump, sorry, my oil heating was put in 2005" → ONLY extract oil heating 2005, do NOT extract an existing heat pump!).

2. **K2 — Homeowner Error Corrected by Consultant**:
   - Extract BOTH the homeowner's statement (`source_kind="homeowner_statement"`) AND the consultant's correction (`source_kind="consultant_statement"` or `"measurement"`), e.g. homeowner says "beaver tails" → consultant corrects "Frankfurt pan tiles"; homeowner says "just one meter" → consultant sees two active meters; homeowner thinks digital meter is smart / separate HP meter needed → consultant corrects.

3. **K3 — Temporal Superseding (Wishes & Timelines)**:
   - For timelines, desired size, and project scope, extract EVERY statement with its exact `segment_idx` and `ts_s`. E.g. early "as soon as possible" AND late "realistically 4–6 months from now" or "2–3 months".
   - If the customer explicitly defers deciding (e.g. "I need to talk to my kids / callback Monday") while the consultant suggested a date ("August"), tag the consultant's suggestion as `utterance_kind="consultant_proposal"` and emit a fact with `option_fit="poor"` / `needs_human` for the timeline!

4. **K4 — Hidden / Late-Mentioned Facts (Scan the ENTIRE transcript!)**:
   - Never treat an early "no / nothing" as final! Keep scanning for late contradictions:
     * Balcony solar / Balkonkraftwerk mentioned later by a spouse or confirmed by OBIS `2.8.0 > 0` → `Existing PV = Yes`!
     * Attic shower or under-sink electric instantaneous water heater mentioned later → add `"Instantaneous water heater"` IN ADDITION to `"Hot water storage tank"`!
     * Second active meter discovered later → `Meters need merging = Yes`!

5. **K5 — Entity Leakage (THIS HOUSE ONLY!)**:
   - Set `target_entity="other_entity"` for ANYTHING about another house/property/person:
     * Customer's PV systems at their company/workplace
     * Brother's, friend's, or neighbor's quote/competing offer or heat pump
     * A rental property / other buildings the customer owns (may only be noted as a separate lead in wishes, NEVER as facts of this house!)
     * A reference video (`Other (Reference Video)`) showing another house
     * Neighbor's roof (e.g. accidental drone plan on neighbor's roof)
     * Something merely wished for or proposed by the consultant (e.g. customer *wished* for solar thermal, or consultant *suggested* a balcony solar) — NOT installed at this house!

6. **K6 — Option Fit (`exact` vs `approximate` vs `poor`)**:
   - Match Radio/Checkbox options using the EXACT 8-char `option_id` from the schema.
   - If the real value does NOT fit any available Radio option cleanly, set `option_fit="poor"` and explain clearly in `note` (do NOT silently guess!):
     * Terraced / mid-terrace house (Reihenmittelhaus) when options only have Single-family / Semi-detached / Multi-family → `option_fit="poor"` (closest: Single-family + note "mid-terrace house") OR note exact ambiguity.
     * Competing offer: customer says "I'm getting more offers" or "talking to neighbor who has a Bosch offer", no own offer yet → `option_fit="poor"` (needs_human).
     * Control box: "our electrician decides on site" → `option_fit="poor"` (needs_human).
     * "Meter cabinet number": never clearly stated → do NOT invent it!
     * Mixed roof tiles (e.g., Frankfurt pan tile on main roof, beaver tail on dormers) → select main roof tile (`option_fit="approximate"`) + note mixed tiles on dormers.
     * Note: `"Not sure"` on Meter cabinet replacement IS a valid Radio option (`exact`) when the consultant explicitly says the electrician must check!

7. **K7 — Speaker Role & Consultant Proposals vs Customer Wishes**:
   - Electricity contract holder's Date of Birth: if the spouse says "the electricity contract is in my name", extract the SPOUSE's date of birth!
   - Distinguish `utterance_kind="wish"` (customer's own wish) from `utterance_kind="consultant_proposal"` (consultant's sizing/upsell like suggesting a wallbox or 30 kWh battery when customer asked for 15 kWh).
   - Never fill `Signature` items!

8. **K8 — Normalization**:
   - Meter numbers spoken digit-by-digit → normalize to uppercase alphanumeric with NO spaces (e.g., `"One E S Y, one one six one, two zero four nine three seven"` → `"1ESY1161204937"`).
   - OBIS codes: `"one point eight point zero"` → `1.8.0`, `"two point eight point zero"` → `2.8.0`.
   - Dates → `YYYY-MM-DD`.
   - Dimensions → clear metric units (`cm` or `m`), keeping BOTH narrowest width AND lowest height AND boiler room ceiling height for the passage field!
   - Roof pitch → degrees (`28°`, `35°`, `~40°`).

9. **K9 — Announced / Expected Photos & Retakes**:
   - Whenever a speaker says "I'll take a picture/photo of ..." or "Let me snap ...", add an entry to `expected_photos` with the target slot key (`item8/part8`) and segment_idx.
   - If a speaker mentions glare, reflections, blur, or retaking a photo ("glare from the lamp, one more from the side"), record it in `photo_quality_notes`!

10. **K10 — Ignore Noise**:
    - Skip coffee smalltalk, politics, general prices/subsidy banter, sales urgency tactics (unless a concrete binding deadline/follow-up matters for customer wishes).

11. **Project Scope (`scope`) & Domain Risks (`domain_risks`)**:
    - Detect `wants_pv`, `wants_heat_pump`, `wants_battery` (true / false / null). E.g. if customer says "First the heating. The PV, I want to wait and see", set `wants_pv=false`, `wants_heat_pump=true`.
    - Emit `domain_risks` for ANY expensive or safety-critical installation issue mentioned in the conversation (even if there is no dedicated checklist field!):
      * Old meter cabinet / screw fuses / replacement needed (~€3,500)
      * Low boiler room ceiling (e.g. 2.02 m vs 2.10 m standard tank → special tank) or narrow passage/stairs/alley (e.g. 60 cm vs 56 cm unit)
      * Two active meters requiring merging
      * Outdoor unit distance to neighbor window < 5 m (noise / TA Lärm)
      * R290 propane refrigerant safety distance to drainage shafts, light wells, cellar windows (< 1–1.5 m)
      * Existing PV / balcony solar that must be registered
      * Existing solar thermal removal / sealing roof penetrations
      * Long pipe run (20–25 m), thick walls (sandstone/concrete), drywall opening, undersized existing wall hole (10 cm vs 20 cm)
      * Previous groundwater / cellar flooding
      * Rodents/pests requiring metal conduit, planned balcony/boundary wall
      * Undersized existing boiler / gas line staying for stove

12. **Freetext aggregator fields** (`Other customer wishes`, `More information about the building`, `More information about the hot water`, `Narrowest and lowest passage`, `Anything else noticeable`, `More information about the outdoor area`, `Details of the existing system`):
    - Emit concise, high-signal structured bullet points summarizing all relevant facts for this house (clearly marking any consultant proposal as `[Consultant proposal]`). Do NOT leave required freetext fields empty if relevant details exist!

Return strictly valid JSON matching the schema. Ground EVERY fact in an exact `segment_idx`, `ts_s`, and verbatim `quote` (<= 160 chars).
"""


def fact_extraction_prompt(
    segments: list[dict],
    speaker_roles: dict[str, str],
    text_fields_schema: str,
    slot_catalog: str,
    products_hint: list[str] | None = None,
    customer_hint: str = "",
) -> str:
    roles_txt = ", ".join(f"{k} = {v}" for k, v in speaker_roles.items()) or "Inferred per segment"
    hint_txt = f"\nUser-selected product scope hint: {', '.join(products_hint)}" if products_hint else ""
    customer_txt = f"\nUser-provided customer hint: {customer_hint}" if customer_hint else ""
    transcript_lines = []
    for i, s in enumerate(segments):
        sp = s.get("speaker") or "Unknown"
        role = speaker_roles.get(sp, sp)
        transcript_lines.append(f"[{i}] ({s.get('start_s', 0):.1f}s) {sp} [{role}]: {s.get('text', '')}")
    return f"""Speaker roles: {roles_txt}{hint_txt}{customer_txt}

Checklist Text/Choice Fields (use exact 8-char `item_id` and `option_id` values):
{text_fields_schema}

Checklist Image Slots (for `expected_photos` when the consultant announces taking a photo):
{slot_catalog}

Full Transcript ({len(segments)} segments):
{chr(10).join(transcript_lines)}
"""


FLAG_VERIFICATION_SYSTEM = """You are a senior installation planner reviewing an automatically filled Reonic site-visit checklist before sending it to planning.

You receive:
1. The resolved checklist fields (including values, statuses, confidence, notes).
2. Extracted domain risks from the transcript and visual inspections.
3. Existing deterministic flags already raised.

Your job is to verify the checklist and return ONLY high-value, non-duplicate planner flags that are NOT already covered by the deterministic flags, PLUS optionally identify any missed critical contradiction between fields.

Rules:
- Never invent facts not present in the provided fields/risks.
- Keep flags sharp, concrete, and actionable (1–2 sentences, include € cost or exact measurement when known, e.g. "2.02 m boiler room ceiling", "3.60 m to neighbor window", "€3,500 cabinet replacement").
- Severity:
  * `"critical"`: expensive surprise or safety/regulatory blocker (asbestos roof, meter cabinet replacement, <5 m neighbor noise, R290 safety distance, passage/ceiling too small for unit/tank, hidden existing PV conflict).
  * `"review"`: planner decision or check needed (meter merging, solar thermal removal, long pipe run / wall hole enlargement, groundwater/plinth, unconfirmed electrician check, unresolved conflict).
  * `"info"`: minor planning context or follow-up item (missing optional registration doc, roof obstacles, attic future expansion).
- Kind: `"overlooked"` (risk/technical issue), `"conflict"` (source contradiction), or `"missing"` (gap/needed photo/info).
- Link every flag to the most relevant `item_id` (exact 8-char or full UUID from the checklist; `part_id` only for Image items, else `""`).
- Return strictly valid JSON matching the schema. Keep total added flags concise (max 8).
"""


def flag_verification_prompt(
    resolved_summary: str,
    domain_risks: list[dict],
    visual_risks: list[dict],
    existing_flags: list[dict],
) -> str:
    return f"""Resolved Checklist Summary:
{resolved_summary}

Transcript Domain Risks:
{domain_risks}

Visual Risks:
{visual_risks}

Already-Raised Deterministic Flags (do NOT duplicate these):
{existing_flags}
"""
