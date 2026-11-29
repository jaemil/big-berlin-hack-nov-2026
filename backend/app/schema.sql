-- Site Visit Copilot schema. Everything is append-only: a change is a new row,
-- and the current state is the newest row (FINAL / argMax). See docs/concept.md §9.

CREATE TABLE IF NOT EXISTS visits (
    visit_id    String,
    address     String,
    source      LowCardinality(String),   -- scripted | recorded | imported
    status      LowCardinality(String),   -- created | processing | ready | failed
    created_at  DateTime64(6, 'UTC'),
    updated_at  DateTime64(6, 'UTC')
) ENGINE = ReplacingMergeTree(updated_at)
ORDER BY visit_id;

CREATE TABLE IF NOT EXISTS media (
    visit_id    String,
    media_id    String,
    kind        LowCardinality(String),   -- clip | photo | frame | still | splat | transcript
    uri         String,
    mime        String,
    duration_s  Nullable(Float32),
    space       LowCardinality(String),   -- exterior | garden | boiler_room | meter_cabinet | ''
    meta        String,                   -- JSON
    created_at  DateTime64(6, 'UTC')
) ENGINE = MergeTree
ORDER BY (visit_id, media_id);

CREATE TABLE IF NOT EXISTS transcript_segments (
    visit_id    String,
    media_id    String,
    segment_id  String,
    start_s     Float32,
    end_s       Float32,
    speaker     LowCardinality(String),
    text        String,
    created_at  DateTime64(6, 'UTC')
) ENGINE = MergeTree
ORDER BY (visit_id, media_id, start_s);

CREATE TABLE IF NOT EXISTS facts (
    visit_id    String,
    fact_id     String,
    item_id     String,
    part_id     String,
    value       String,                   -- JSON
    quote       String,
    speaker     LowCardinality(String),
    media_id    String,
    ts_s        Nullable(Float32),
    confidence  Float32,
    created_at  DateTime64(6, 'UTC')
) ENGINE = MergeTree
ORDER BY (visit_id, item_id, fact_id);

CREATE TABLE IF NOT EXISTS field_values (
    visit_id    String,
    item_id     String,
    part_id     String,
    value       String,                   -- JSON; option ids, not labels
    status      LowCardinality(String),   -- filled | missing | conflict | needs_human | not_applicable
    source      LowCardinality(String),   -- ai | human
    confidence  Nullable(Float32),
    evidence    String,                   -- JSON array of evidence refs
    note        String,
    author      String,
    version_at  DateTime64(6, 'UTC')
) ENGINE = MergeTree
ORDER BY (visit_id, item_id, part_id, version_at);

CREATE TABLE IF NOT EXISTS flags (
    visit_id    String,
    flag_id     String,
    item_id     String,
    part_id     String,
    severity    LowCardinality(String),   -- critical | review | info
    kind        LowCardinality(String),   -- missing | conflict | overlooked
    message     String,
    resolved    UInt8,
    version_at  DateTime64(6, 'UTC')
) ENGINE = ReplacingMergeTree(version_at)
ORDER BY (visit_id, flag_id);

CREATE TABLE IF NOT EXISTS processing_events (
    visit_id    String,
    run_id      String,
    stage       LowCardinality(String),
    status      LowCardinality(String),   -- running | done | skipped | failed
    message     String,
    at          DateTime64(6, 'UTC')
) ENGINE = MergeTree
ORDER BY (visit_id, run_id, at);

CREATE TABLE IF NOT EXISTS eval_runs (
    run_id          String,
    case_id         String,
    item_id         String,
    part_id         String,
    expected_status LowCardinality(String),
    actual_status   LowCardinality(String),
    expected_value  String,
    actual_value    String,
    correct         UInt8,
    created_at      DateTime64(6, 'UTC')
) ENGINE = MergeTree
ORDER BY (run_id, case_id, item_id, part_id);

-- Customer contact for the share link SMS code (Vonage Verify). Read only through
-- /internal/..., which the Next.js proxy does not forward.
CREATE TABLE IF NOT EXISTS customer_contacts (
    visit_id    String,
    phone       String,                   -- E.164 digits without '+'
    updated_at  DateTime64(6, 'UTC')
) ENGINE = ReplacingMergeTree(updated_at)
ORDER BY visit_id;
