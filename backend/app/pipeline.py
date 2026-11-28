"""Post-visit processing. Each stage reads and writes through the Store.

The stages are placeholders until the real integrations land (ffmpeg, Gradium,
Gemini, World Labs Atlas). A stage that is not implemented reports `skipped`,
never a fake `done`.
"""

import threading
from collections.abc import Callable

from .db import Store, new_id


class NotImplementedStage(Exception):
    pass


def _todo(name: str) -> Callable[[Store, str], None]:
    def stage(store: Store, visit_id: str) -> None:
        raise NotImplementedStage(f"{name} is not connected yet")

    return stage


# (key, label shown in the frontend, implementation, required)
# A failed optional stage does not fail the visit: the checklist must stay
# usable while 3D generation fails or is still running.
STAGES: list[tuple[str, str, Callable[[Store, str], None], bool]] = [
    ("prepare", "Preparing recording", _todo("ffmpeg ingest"), True),
    ("transcribe", "Transcribing conversation", _todo("Gradium transcription"), True),
    ("spaces", "Finding spaces and selecting evidence", _todo("Gemini segmentation"), True),
    ("checklist", "Completing checklist and checking gaps", _todo("Gemini extraction"), True),
    ("scenes", "Preparing 3D spaces", _todo("World Labs Atlas"), False),
]
LABELS = {key: label for key, label, _, _ in STAGES}


# Visits with a worker in this process. A stored `processing` status can outlive a
# restart, so it must not block a retry.
ACTIVE: set[str] = set()
_LOCK = threading.Lock()


def start_run(store: Store, visit_id: str) -> str | None:
    """Reserve the visit and record a new run. None if a run is already active."""
    with _LOCK:
        if visit_id in ACTIVE:
            return None
        ACTIVE.add(visit_id)
    try:
        run_id = new_id("run")
        for key, _, _, _ in STAGES:
            store.add_event(visit_id, run_id, key, "pending")
        store.set_visit_status(visit_id, "processing")
        return run_id
    except BaseException:
        ACTIVE.discard(visit_id)
        raise


def run(store: Store, visit_id: str, run_id: str) -> None:
    try:
        _run(store, visit_id, run_id)
    finally:
        ACTIVE.discard(visit_id)


def _run(store: Store, visit_id: str, run_id: str) -> None:
    failed = False
    for key, _, fn, required in STAGES:
        store.add_event(visit_id, run_id, key, "running")
        try:
            fn(store, visit_id)
        except NotImplementedStage as e:
            store.add_event(visit_id, run_id, key, "skipped", str(e))
        except Exception as e:  # noqa: BLE001 - surface any stage failure to the UI
            store.add_event(visit_id, run_id, key, "failed", f"{type(e).__name__}: {e}")
            if required:
                failed = True
                break
        else:
            store.add_event(visit_id, run_id, key, "done")
    store.set_visit_status(visit_id, "failed" if failed else "ready")
