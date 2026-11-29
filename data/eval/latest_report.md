# Site Visit Copilot — Evaluation Report (`eval_21be1b0e2e84`)

- **Timestamp (UTC):** 2026-11-29 09:47:28 UTC
- **Overall exact accuracy (status + value):** **132/133 (99.2%)**
- **Overall status accuracy:** **132/133 (99.2%)**
- **Domain risk & negative-control checks:** **20/20 (100.0%)**
- **Total runtime:** 643.6s across 6 visits (persisted in ClickHouse `eval_runs`)

## Per-Case Results

| Case | Inputs | Exact Acc. | Status Acc. | Risk Checks | Time | Stages (`spaces` / `scenes`) |
|---|---|---:|---:|---:|---:|---|
| `reonic-t1` | transcript only | 29/29 (100%) | 29/29 (100%) | 3/3 | 107.5s | `skipped` / `skipped` |
| `reonic-t2` | transcript only | 25/25 (100%) | 25/25 (100%) | 3/3 | 113.2s | `skipped` / `skipped` |
| `reonic-t3` | transcript only | 20/21 (95%) | 20/21 (95%) | 3/3 | 109.3s | `skipped` / `skipped` |
| `synth-asbestos-cabinet` | transcript + 5 photos | 20/20 (100%) | 20/20 (100%) | 2/2 | 107.3s | `done` / `skipped` |
| `synth-hp-conflicts-quality` | transcript + 6 photos | 22/22 (100%) | 22/22 (100%) | 5/5 | 91.9s | `done` / `skipped` |
| `synth-edge-cases-visual` | transcript + 6 photos | 16/16 (100%) | 16/16 (100%) | 4/4 | 114.3s | `done` / `skipped` |

## Accuracy by Expected Status

| Expected Status | Correct | Total | Accuracy |
|---|---:|---:|---:|
| `filled` | 102 | 102 | 100.0% |
| `conflict` | 6 | 6 | 100.0% |
| `needs_human` | 5 | 6 | 83.3% |
| `missing` | 12 | 12 | 100.0% |
| `not_applicable` | 7 | 7 | 100.0% |

## Domain Risks & Negative Controls

| Case | Check | Result | Matched Flag |
|---|---|---|---|
| `reonic-t1` | Old meter cabinet replacement | **PASS** | [critical/overlooked] Old meter cabinet requires replacement (~€3,500 allowance) before PV/heat pump connectio |
| `reonic-t1` | Low boiler room ceiling (2.02 m) | **PASS** | [critical/overlooked] Boiler room ceiling is only 2.02 m (vs. 2.10 m standard) and basement door is 72 x 192 c |
| `reonic-t1` | Meter merging required | **PASS** | [review/overlooked] Multiple active electricity meters must be merged — verify both meter numbers. |
| `reonic-t2` | Hidden existing balcony PV | **PASS** | [review/overlooked] Existing PV / balcony solar system detected — must be declared in grid operator registrati |
| `reonic-t2` | Meter merging required | **PASS** | [review/overlooked] Multiple active electricity meters must be merged — verify both meter numbers. |
| `reonic-t2` | No false-positive asbestos roof | **PASS** | (none — expected) |
| `reonic-t3` | Neighbor distance < 5 m (TA Lärm) | **PASS** | [critical/overlooked] Heat pump outdoor unit is < 5 m from neighbouring building/window — check TA Lärm noise  |
| `reonic-t3` | R290 safety distance to drainage shaft | **PASS** | [review/overlooked] Planned R290 outdoor unit is 1.10 m from the drainage pump shaft (only 10 cm above the 1.0 |
| `reonic-t3` | Meter cabinet replacement uncertain | **PASS** | [review/overlooked] Meter cabinet replacement uncertain — master electrician must inspect before installation. |
| `synth-asbestos-cabinet` | Asbestos / corrugated fibre-cement roof detected | **PASS** | [critical/overlooked] Possible asbestos roof (corrugated fibre cement): specialist inspection & abatement requ |
| `synth-asbestos-cabinet` | Old meter cabinet photo-vs-transcript conflict | **PASS** | [critical/conflict] Meter cabinet conflict: Photo vs. conversation conflict: visual evidence indicates 'Yes',  |
| `synth-hp-conflicts-quality` | Neighbor distance < 5 m (TA Lärm) | **PASS** | [critical/overlooked] Heat pump outdoor unit is < 5 m from neighbouring building/window — check TA Lärm noise  |
| `synth-hp-conflicts-quality` | Tile conflict flagged | **PASS** | [critical/conflict] Tile type: Photo vs. conversation conflict: visual evidence indicates 'Frankfurt pan tile' |
| `synth-hp-conflicts-quality` | Hot water conflict flagged | **PASS** | [review/conflict] How is hot water supplied?: Photo vs. conversation conflict: photo shows Hot water storage t |
| `synth-hp-conflicts-quality` | No false-positive asbestos roof | **PASS** | (none — expected) |
| `synth-hp-conflicts-quality` | No false-positive old meter cabinet | **PASS** | (none — expected) |
| `synth-edge-cases-visual` | Old 2-meter wood cabinet replacement | **PASS** | [critical/overlooked] Old meter cabinet requires replacement (~€3,500 allowance) before PV/heat pump connectio |
| `synth-edge-cases-visual` | No hot water tank -> include new cylinder | **PASS** | [review/overlooked] No existing hot water storage tank — include a new hot water cylinder in the heat pump quo |
| `synth-edge-cases-visual` | R290 light well hazard from photo | **PASS** | [review/overlooked] Marked outdoor wall penetration is directly below a basement window and above a metal ligh |
| `synth-edge-cases-visual` | No false-positive asbestos roof | **PASS** | (none — expected) |

## Mismatches & Where It Still Fails (1)

| Case | Field | Expected | Actual | Note |
|---|---|---|---|---|
| `reonic-t3` | Competing offer neighbor (K5/K6) | `needs_human` | `not_applicable` | PV is out of scope for this visit. |
