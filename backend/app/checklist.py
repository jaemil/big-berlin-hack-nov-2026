"""The Reonic checklist template, indexed by item id."""

import json
from functools import lru_cache

from .config import REPO_ROOT

TEMPLATE_PATH = REPO_ROOT / "data" / "reonic" / "checklist.example.en.json"

# Items that only display text and never hold a value.
DISPLAY_ONLY = {"Title", "Description"}


@lru_cache
def template() -> dict:
    return json.loads(TEMPLATE_PATH.read_text())


@lru_cache
def items() -> dict[str, dict]:
    out = {}
    for block in template()["blocks"]:
        for segment in block["segments"]:
            for item in segment["items"]:
                out[item["id"]] = {**item, "block": block["name"], "segment": segment["name"]}
    return out


def validate_field(item_id: str, part_id: str) -> dict:
    """Return the item, or raise ValueError if the id or part id is unknown."""
    item = items().get(item_id)
    if item is None:
        raise ValueError(f"unknown checklist item {item_id}")
    if item["type"] in DISPLAY_ONLY:
        raise ValueError(f"item {item_id} is a {item['type']} and holds no value")
    if part_id and part_id not in {p["id"] for p in item.get("parts", [])}:
        raise ValueError(f"unknown part {part_id} for item {item_id}")
    return item
