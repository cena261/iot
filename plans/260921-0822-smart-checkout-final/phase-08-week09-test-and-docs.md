---
phase: 8
title: "W9 test report and documentation"
status: complete
priority: P1
effort: "3h"
dependencies: [7]
branch: week-09
---

# Phase 8: W9 test report and documentation

<!-- Updated: Red-team 2026-09-21 - firmware module comments (checklist #1), git-tracked link check, test report links e2e results instead of duplicating, tagged e2e run -->

## Goal

Finalize every documentation deliverable in Vietnamese — test report, final architecture, wiring, MQTT topics, middleware flow, demo video script, and the technical report draft — with no new scope, only fixes and standardization.

## Workbook W9 row

2h test cases; 2h fix/robustness; 2h finalize docs, diagrams, source, video draft. Deliverables: test report, final architecture, wiring, MQTT topics, source, middleware flow, video demo draft. No large new scope.

## File inventory

| Action | Path | Content |
|---|---|---|
| Create | `docs/architecture.md` | final 4-layer diagram (mermaid flowchart), uplink and downlink sequence diagrams, state machine, deployment view (Wokwi cloud gateway → HiveMQ Cloud ← Node-RED on laptop), design decisions (logic in middleware, TLS, per-device state) |
| Create | `docs/wiring.md` | pin table (from `firmware/diagram.json`), power notes, Wokwi screenshot, PIR/IR substitution note |
| Modify | `docs/mqtt-topics.md` | final contract incl. `request`, middleware status |
| Modify | `docs/node-red-flow.md` | final rules R1–R6, flow screenshots per tab |
| Create | `docs/test-report.md` | TC01–TC11 results table (Pass/Fail, date, verification type Automated/Manual-with-evidence, evidence link), unit/black-box/E2E counts, links to `docs/e2e-results.md` for latency (numbers are not duplicated), known limitations |
| Modify | `firmware/src/*.cpp`, `firmware/src/*.h`, `middleware/node-red/data/lib/checkout-core.cjs` | header comment per module + short comments on the main functions (checklist #1 "chú thích các module chính"); no behaviour change |
| Create | `docs/demo-script.md` | 5-minute video script: normal scenario, unknown UID, duplicate, IR timeout, empty cart, remote clear, middleware down; who narrates which layer |
| Create | `docs/report/bao-cao-ky-thuat.md` | technical report draft: mục tiêu, yêu cầu, thiết kế 4 tầng, thuật toán (rules + state machine), kết quả đo (latency, pass rates), vấn đề gặp phải, hướng cải tiến, phụ lục (topics, wiring, links) |
| Create | `evidence/w09-wiring.png`, `evidence/w09-flow-*.png` | screenshots |
| Create | `docs/weekly/week-09.md` | weekly report |

## Tasks

### Task 8.0 — Pre-phase scout
- **Steps:** `git switch week-08 && git switch -c week-09`; list `docs/` and `evidence/`; read `docs/e2e-results.md`.
- **Verify:** `test -s docs/e2e-results.md && test -s docs/test-cases.md && echo DOCS_INPUT_OK` prints `DOCS_INPUT_OK`.

### Task 8.1 — Full regression before writing results
- **Steps:** run all tests.
- **Verify:** `npm run test:unit && npm run test:middleware && npm run test:dashboard && npm run test:e2e-assert` print `# fail 0` each, and `./scripts/e2e.sh --tag w09 --runs 1` prints `E2E_OK|tag=w09|runs=1`.

### Task 8.2 — Screenshots
- **Steps:** (a) Wokwi circuit: `take-screenshot` supports only single parts, so ask the user to open the project in VS Code Wokwi and save a screenshot to `evidence/w09-wiring.png`; (b) Node-RED flow tabs: agent-browser (if available) logs in to the editor with credentials read from env at run time (never echoed) and saves `evidence/w09-flow-ingest.png`, `w09-flow-logic.png`, `w09-flow-logging.png`, `w09-flow-dashboard.png`; otherwise user captures them.
- **Verify:** `ls evidence/w09-*.png | wc -l | tr -d ' '` prints a number ≥ 5.

### Task 8.2b — Comment the main modules
- **Steps:** add module header comments and main-function comments in firmware sources and `checkout-core.cjs` (English or Vietnamese, consistent per file); no logic change.
- **Verify:** `(. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev)` prints `SUCCESS`; `npm run test:unit` prints `# fail 0`; `git diff --stat week-08 -- firmware/src middleware/node-red/data/lib | tail -1` shows only insertions of comments (reviewed by reading the diff).

### Task 8.3 — Write documents
- **Steps:** write/modify every file in the inventory. Each claim cites a file or evidence path. Test report numbers come from actual test output, not estimates. Keep each doc ≤ 800 lines.
- **Verify:** `for f in docs/architecture.md docs/wiring.md docs/test-report.md docs/demo-script.md docs/report/bao-cao-ky-thuat.md; do test -s "$f" || echo MISSING $f; done` prints nothing; `grep -c '^| TC' docs/test-report.md` prints `11`.

### Task 8.4 — Link check
- **Steps:** check every relative markdown link in `docs/` and `README.md` resolves.
- **Verify:** `node -e "const fs=require('fs'),p=require('path');let bad=0;for(const f of require('child_process').execSync('git ls-files \"*.md\"').toString().trim().split('\n')){const tracked=new Set(require('child_process').execSync('git ls-files').toString().trim().split('\n'));const t=fs.readFileSync(f,'utf8');for(const m of t.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)){const l=m[1];if(/^(https?:|mailto:)/.test(l))continue;const r=p.normalize(p.join(p.dirname(f),l));if(!tracked.has(r)&&![...tracked].some(x=>x.startsWith(r+'/'))){console.log('BROKEN',f,l);bad++}}}process.exit(bad?1:0)" (run after `git add -A`, so it checks what will be committed)` exits 0.

### Task 8.5 — USER ACTION: video draft
- **Steps:** tell the user the draft video is theirs to record (QuickTime screen recording) following `docs/demo-script.md`; the plan does not block on it. Record in `docs/weekly/week-09.md` whether it exists.
- **Verify:** no verification needed (user-owned deliverable, tracked in the weekly report).

### Task 8.6 — Commit and push
- **Steps:** `git add -A` → Task 8.4 link check → `./scripts/secret-scan.sh` → commits `docs: add final architecture, wiring and test report`, `docs: comment main firmware and middleware modules`, `docs: add demo script and technical report draft` → push `week-09`.
- **Verify:** `./scripts/secret-scan.sh` prints `SECRET_SCAN_OK`; `git ls-remote --heads origin week-09` prints one line.

## Dependency map

- Needs phase 7 results. Blocks phase 9.

## Risks

- Docs drift from code: every number is copied from test output of Task 8.1 on the same commit.

## Security

- Screenshots must not show `.env`, terminal history with secrets, or the HiveMQ console credential page.

## Failure Protocol
If any Verify step does not meet its stated pass condition, STOP this phase.
Do not improvise a fix, retry blindly, or reason around the failure.
Spawn the `kongming` subagent for next-step counsel and pass:
- the phase and task id,
- what you attempted (the steps you ran),
- the exact command and its full output,
- the pass condition it failed to meet.
Apply kongming's guidance, then re-run the Verify step.
If `kongming` cannot be spawned in this environment, STOP and report the same
failure evidence to the user. Never continue by self-reasoning.
