"""The Reonic checklist template, indexed and serialized generically for the pipeline."""

from dataclasses import dataclass
from functools import lru_cache
import json
from typing import Any

from .config import REPO_ROOT

TEMPLATE_PATH = REPO_ROOT / "data" / "reonic" / "checklist.example.en.json"

# Items that only display text or planning views and never hold an answer.
DISPLAY_ONLY = {"Title", "Description", "PlannedLayout", "Datasheets", "ComponentList", "CircuitPlan"}
ANSWERABLE_TYPES = {"Radio", "Checkbox", "Freetext", "Image", "Signature"}


@dataclass(frozen=True)
class FieldSpec:
    item_id: str
    part_id: str
    short_item_id: str
    short_part_id: str
    block_index: int
    block_name: str
    segment_index: int
    segment_name: str
    heading: str
    type: str
    title: str
    slot_title: str
    description: str
    required: bool
    options: tuple[tuple[str, str, str], ...]  # (full_id, short_id, text)
    block_condition: dict[str, Any] | None = None
    segment_condition: dict[str, Any] | None = None
    item_condition: dict[str, Any] | None = None

    @property
    def key(self) -> tuple[str, str]:
        return (self.item_id, self.part_id)

    @property
    def short_key(self) -> str:
        return f"{self.short_item_id}/{self.short_part_id}" if self.short_part_id else self.short_item_id


@lru_cache
def template() -> dict:
    return json.loads(TEMPLATE_PATH.read_text())


@lru_cache
def items() -> dict[str, dict]:
    out = {}
    for bi, block in enumerate(template()["blocks"]):
        for si, segment in enumerate(block["segments"]):
            for item in segment["items"]:
                out[item["id"]] = {
                    **item,
                    "block": block["name"],
                    "block_index": bi,
                    "segment": segment["name"],
                    "segment_index": si,
                }
    return out


def _short_id_map(raw_ids: list[str]) -> dict[str, str]:
    """Use unique 8-char prefixes when collision-free, else full IDs."""
    prefixes = [i[:8] for i in raw_ids]
    if len(set(prefixes)) == len(raw_ids):
        return {i: i[:8] for i in raw_ids}
    return {i: i for i in raw_ids}


def extract_field_specs(tmpl: dict | None = None) -> list[FieldSpec]:
    """Flatten any Reonic checklist JSON into answerable FieldSpec entries in display order."""
    data = tmpl or template()
    all_ids: list[str] = []
    for block in data.get("blocks", []):
        for seg in block.get("segments", []):
            for item in seg.get("items", []):
                if item.get("id"):
                    all_ids.append(item["id"])
                for p in item.get("parts", []) or []:
                    if p.get("id"):
                        all_ids.append(p["id"])
    short = _short_id_map(all_ids)

    specs: list[FieldSpec] = []
    for bi, block in enumerate(data.get("blocks", [])):
        b_cond = block.get("conditionalAction")
        for si, seg in enumerate(block.get("segments", [])):
            s_cond = seg.get("conditionalAction")
            heading = ""
            segment_desc = ""
            for item in seg.get("items", []):
                itype = item.get("type", "")
                if itype == "Title":
                    heading = (item.get("title") or "").strip()
                    continue
                if itype == "Description":
                    segment_desc = (item.get("description") or item.get("title") or "").strip()
                    continue
                if itype not in ANSWERABLE_TYPES:
                    continue

                item_id = item["id"]
                title = (item.get("title") or "").strip()
                desc = (item.get("description") or "").strip() or segment_desc
                i_cond = item.get("conditionalAction")

                if itype == "Image":
                    for part in item.get("parts", []) or []:
                        pid = part["id"]
                        pdesc = (part.get("description") or "").strip() or desc
                        specs.append(
                            FieldSpec(
                                item_id=item_id,
                                part_id=pid,
                                short_item_id=short[item_id],
                                short_part_id=short[pid],
                                block_index=bi,
                                block_name=block["name"],
                                segment_index=si,
                                segment_name=seg["name"],
                                heading=heading,
                                type="Image",
                                title=title,
                                slot_title=(part.get("title") or "").strip(),
                                description=pdesc,
                                required=bool(part.get("required")),
                                options=(),
                                block_condition=b_cond,
                                segment_condition=s_cond,
                                item_condition=i_cond,
                            )
                        )
                else:
                    parts = item.get("parts", []) or []
                    opts = tuple((p["id"], short[p["id"]], (p.get("text") or "").strip()) for p in parts)
                    req = any(p.get("required") for p in parts) if itype == "Checkbox" else bool(item.get("required"))
                    specs.append(
                        FieldSpec(
                            item_id=item_id,
                            part_id="",
                            short_item_id=short[item_id],
                            short_part_id="",
                            block_index=bi,
                            block_name=block["name"],
                            segment_index=si,
                            segment_name=seg["name"],
                            heading=heading,
                            type=itype,
                            title=title,
                            slot_title="",
                            description=desc,
                            required=req,
                            options=opts,
                            block_condition=b_cond,
                            segment_condition=s_cond,
                            item_condition=i_cond,
                        )
                    )
    return specs


@lru_cache
def field_specs() -> tuple[FieldSpec, ...]:
    return tuple(extract_field_specs())


@lru_cache
def image_slots() -> tuple[FieldSpec, ...]:
    return tuple(s for s in field_specs() if s.type == "Image")


@lru_cache
def id_lookup() -> tuple[dict[str, str], dict[str, str]]:
    """Return (item_prefix_or_full -> full_item_id, part_prefix_or_full -> full_part_id)."""
    item_map: dict[str, str] = {}
    part_map: dict[str, str] = {}
    for s in field_specs():
        item_map[s.item_id] = s.item_id
        item_map[s.short_item_id] = s.item_id
        if s.part_id:
            part_map[s.part_id] = s.part_id
            part_map[s.short_part_id] = s.part_id
        for pid, spid, _ in s.options:
            part_map[pid] = pid
            part_map[spid] = pid
    return item_map, part_map


def resolve_item_id(raw: str) -> str | None:
    if not raw:
        return None
    clean = raw.strip().strip("[]")
    if "/" in clean:
        clean = clean.split("/", 1)[0]
    imap, _ = id_lookup()
    return imap.get(clean)


def resolve_part_id(item_id: str, raw: str) -> str | None:
    """Resolve a part/option ID from full UUID, 8-char prefix, or exact/case-insensitive label."""
    if not raw or not item_id:
        return None
    clean = raw.strip().strip("[]")
    if "/" in clean:
        clean = clean.split("/", 1)[1]
    item = items().get(item_id)
    if not item:
        return None
    parts = item.get("parts", []) or []
    for p in parts:
        if p["id"] == clean or p["id"].startswith(clean):
            return p["id"]
    low = clean.lower()
    for p in parts:
        label = (p.get("text") or p.get("title") or "").strip().lower()
        if label and label == low:
            return p["id"]
    for p in parts:
        label = (p.get("text") or p.get("title") or "").strip().lower()
        if label and (low in label or label in low):
            return p["id"]
    return None


def option_text(item_id: str, part_id: str) -> str:
    item = items().get(item_id)
    if not item:
        return ""
    for p in item.get("parts", []) or []:
        if p["id"] == part_id:
            return (p.get("text") or p.get("title") or "").strip()
    return ""


def evaluate_conditions(
    specs: list[FieldSpec] | tuple[FieldSpec, ...],
    filled_parts: dict[str, set[str]],
) -> set[tuple[str, str]]:
    """Evaluate Reonic ConditionalAction rules in document order.

    Returns the set of (item_id, part_id) keys that are HIDDEN by explicit conditions.
    """
    hidden: set[tuple[str, str]] = set()
    active_parts: dict[str, set[str]] = {}

    def cond_holds(cond_action: dict[str, Any] | None) -> bool:
        if not cond_action:
            return True
        action = cond_action.get("action")
        cond = cond_action.get("condition") or {}
        if cond.get("type") != "partFilled":
            return True
        target_item = cond.get("itemId", "")
        target_part = cond.get("partId", "")
        want_filled = bool(cond.get("filled"))
        is_filled = target_part in active_parts.get(target_item, set())
        matched = is_filled == want_filled
        if action == "show":
            return matched
        if action == "hide":
            return not matched
        return True

    for s in specs:
        visible = (
            cond_holds(s.block_condition)
            and cond_holds(s.segment_condition)
            and cond_holds(s.item_condition)
        )
        if not visible:
            hidden.add(s.key)
            continue
        # Record active filled parts for subsequent backward-referencing conditions
        if s.item_id in filled_parts:
            if s.type == "Image":
                if s.part_id in filled_parts[s.item_id]:
                    active_parts.setdefault(s.item_id, set()).add(s.part_id)
            else:
                active_parts.setdefault(s.item_id, set()).update(filled_parts[s.item_id])
    return hidden


def serialize_text_fields_for_prompt(specs: list[FieldSpec] | tuple[FieldSpec, ...] | None = None) -> str:
    """Compact schema description of all non-Signature, non-Image checklist fields for Gemini."""
    specs = specs or field_specs()
    lines: list[str] = []
    last_section = ""
    for s in specs:
        if s.type in ("Signature", "Image"):
            continue
        sec = f"Block {s.block_index + 1}: {s.block_name} > {s.segment_name}"
        if sec != last_section:
            lines.append(f"\n### {sec}")
            last_section = sec
        req = " [REQUIRED]" if s.required else ""
        head = f" ({s.heading})" if s.heading else ""
        if s.options:
            opts = " | ".join(f"{sid}={text}" for _, sid, text in s.options)
            lines.append(f"- [{s.short_item_id}] {s.type}{req}{head}: {s.title} :: Options: {opts}")
        else:
            lines.append(f"- [{s.short_item_id}] {s.type}{req}{head}: {s.title}")
    return "\n".join(lines).strip()


def serialize_image_slots_for_prompt(specs: list[FieldSpec] | tuple[FieldSpec, ...] | None = None) -> str:
    """Compact catalog of all Image slots for Gemini Vision classification."""
    slots = [s for s in (specs or field_specs()) if s.type == "Image"]
    lines: list[str] = []
    for s in slots:
        req = " [REQUIRED]" if s.required else ""
        desc = f" — {s.description[:120]}" if s.description and s.description.lower() != s.slot_title.lower() else ""
        lines.append(
            f"- [{s.short_item_id}/{s.short_part_id}]{req} ({s.block_name} > {s.segment_name}): "
            f"{s.title} :: Slot: {s.slot_title}{desc}"
        )
    return "\n".join(lines)


def validate_field(item_id: str, part_id: str) -> dict:
    """Return the item, or raise ValueError if the id or part id is unknown."""
    item = items().get(item_id)
    if item is None:
        raise ValueError(f"unknown checklist item {item_id}")
    if item["type"] in DISPLAY_ONLY:
        raise ValueError(f"item {item_id} is a {item['type']} and holds no value")
    # Image items hold one value per photo slot (part). Every other item holds one
    # value; selected Radio/Checkbox options go in the value, not the key.
    if item["type"] == "Image":
        if part_id not in {p["id"] for p in item.get("parts", [])}:
            raise ValueError(f"image item {item_id} needs a valid photo slot part_id")
    elif part_id:
        raise ValueError(f"{item['type']} item {item_id} takes no part_id; put options in the value")
    return item
