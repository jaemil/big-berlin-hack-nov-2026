# Site Visit Copilot — Evaluation Report (`eval_7055d60d5e67`)

- **Timestamp (UTC):** 2026-11-29 09:25:30 UTC
- **Overall exact accuracy (status + value):** **117/117 (100.0%)**
- **Overall status accuracy:** **117/117 (100.0%)**
- **Domain risk & negative-control checks:** **16/16 (100.0%)**
- **Total runtime:** 545.2s across 5 visits (persisted in ClickHouse `eval_runs`)

## Per-Case Results

| Case | Inputs | Exact Acc. | Status Acc. | Risk Checks | Time | Stages (`spaces` / `scenes`) |
|---|---|---:|---:|---:|---:|---|
| `reonic-t1` | transcript only | 29/29 (100%) | 29/29 (100%) | 3/3 | 100.1s | `skipped` / `skipped` |
| `reonic-t2` | transcript only | 25/25 (100%) | 25/25 (100%) | 3/3 | 123.3s | `skipped` / `skipped` |
| `reonic-t3` | transcript only | 21/21 (100%) | 21/21 (100%) | 3/3 | 107.5s | `skipped` / `skipped` |
| `synth-asbestos-cabinet` | transcript + 5 photos | 20/20 (100%) | 20/20 (100%) | 2/2 | 102.8s | `done` / `skipped` |
| `synth-hp-conflicts-quality` | transcript + 6 photos | 22/22 (100%) | 22/22 (100%) | 5/5 | 111.5s | `done` / `skipped` |

## Accuracy by Expected Status

| Expected Status | Correct | Total | Accuracy |
|---|---:|---:|---:|
| `filled` | 89 | 89 | 100.0% |
| `conflict` | 4 | 4 | 100.0% |
| `needs_human` | 6 | 6 | 100.0% |
| `missing` | 11 | 11 | 100.0% |
| `not_applicable` | 7 | 7 | 100.0% |

## Domain Risks & Negative Controls

| Case | Check | Result | Matched Flag |
|---|---|---|---|
| `reonic-t1` | Old meter cabinet replacement | **PASS** | [critical/overlooked] Old meter cabinet requires replacement (~€3,500 allowance) before PV/heat pump connectio |
| `reonic-t1` | Low boiler room ceiling (2.02 m) | **PASS** | [critical/overlooked] Boiler room ceiling is only 2.02 m (standard tank needs 2.10 m), requiring a special low |
| `reonic-t1` | Meter merging required | **PASS** | [review/overlooked] Multiple active electricity meters must be merged — verify both meter numbers. |
| `reonic-t2` | Hidden existing balcony PV | **PASS** | [review/overlooked] Existing PV / balcony solar system detected — must be declared in grid operator registrati |
| `reonic-t2` | Meter merging required | **PASS** | [review/overlooked] Multiple active electricity meters must be merged — verify both meter numbers. |
| `reonic-t2` | No false-positive asbestos roof | **PASS** | (none — expected) |
| `reonic-t3` | Neighbor distance < 5 m (TA Lärm) | **PASS** | [critical/overlooked] Heat pump outdoor unit is < 5 m from neighbouring building/window — check TA Lärm noise  |
| `reonic-t3` | R290 safety distance to drainage shaft | **PASS** | [review/overlooked] Exterior drainage shaft with pump is 1.10 m from the planned R290 outdoor unit (marginal a |
| `reonic-t3` | Meter cabinet replacement uncertain | **PASS** | [review/overlooked] Meter cabinet replacement uncertain — master electrician must inspect before installation. |
| `synth-asbestos-cabinet` | Asbestos / corrugated fibre-cement roof detected | **PASS** | [critical/overlooked] Possible asbestos roof (corrugated fibre cement): specialist inspection & abatement requ |
| `synth-asbestos-cabinet` | Old meter cabinet photo-vs-transcript conflict | **PASS** | [critical/conflict] Meter cabinet conflict: Photo vs. conversation conflict: visual evidence indicates 'Yes',  |
| `synth-hp-conflicts-quality` | Neighbor distance < 5 m (TA Lärm) | **PASS** | [critical/overlooked] Heat pump outdoor unit is < 5 m from neighbouring building/window — check TA Lärm noise  |
| `synth-hp-conflicts-quality` | Tile conflict flagged | **PASS** | [critical/conflict] Tile type: Photo vs. conversation conflict: visual evidence indicates 'Frankfurt pan tile' |
| `synth-hp-conflicts-quality` | Hot water conflict flagged | **PASS** | [review/conflict] How is hot water supplied?: Photo vs. conversation conflict: photo shows Hot water storage t |
| `synth-hp-conflicts-quality` | No false-positive asbestos roof | **PASS** | (none — expected) |
| `synth-hp-conflicts-quality` | No false-positive old meter cabinet | **PASS** | (none — expected) |

## Mismatches & Where It Still Fails (0)

No field mismatches in this run.
