---
phase: 1
title: "Live Wokwi baseline"
status: pending
priority: P1
effort: "1h"
dependencies: []
---

# Phase 1: Live Wokwi baseline

## Goal

Capture repeatable evidence that the current bulk checkout works end to end in VS Code Wokwi, before Phase 5 changes the wire protocol.

## Context

- On 2026-10-17 a **Wokwi CLI** smoke run never reached `READY_TO_PAY`.
  - Cause: the cloud simulator ran about 6× slower than real time. MQTT keepalive expired (`MQTT_DOWN|rc=-3`), and button presses made during the blocking reconnect were lost.
- The same day, `middleware/node-red/data/logs/events.jsonl` recorded `STABILIZING` → `READY_TO_PAY` → `SUCCESS` from a manual VS Code run. So the flow works in real time.
- This phase turns that into stored evidence.
- **Do not use the Wokwi CLI here.** VS Code Wokwi runs in real time and costs no CI minutes.

## Files to Create / Modify

- Create: `evidence/w09-baseline-serial.log`
- Create: `evidence/w09-baseline-events.jsonl`

## Tasks

### Task 1.1 — Build firmware and start middleware
- **Goal:** the redesign firmware and flows are running.
- **Target files:** none edited.
- **Steps:**
  1. Run `(. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev)` from the repo root.
  2. Run `./scripts/middleware.sh up`.
  3. Run `./scripts/middleware.sh status`.
- **Success criteria:** the firmware compiles and Node-RED is running.
- **Verify:**
  - The build command exits 0, and its output contains `SUCCESS`.
  - `./scripts/middleware.sh status` prints a line that contains both `n18-node-red` and `Up` (this is `docker compose ps` output).

### Task 1.2 — Record a manual checkout (user action)
- **Goal:** one complete basket checkout is recorded.
- **Target files:** `evidence/w09-baseline-serial.log`, `evidence/w09-baseline-events.jsonl`.
- **Steps:**
  1. Record the start time in a file, because shell variables do not survive between commands:
     `mkdir -p evidence/tmp && date -u +%Y-%m-%dT%H:%M:%SZ > evidence/tmp/t0` (`evidence/tmp/` is git-ignored).
  2. Ask the user to follow `docs/demo-uniqlo.md` steps 1–4 in VS Code Wokwi: press tag1..tag5, then Place Basket, then Confirm.
  3. Ask the user to paste the Wokwi Serial Monitor text into `evidence/w09-baseline-serial.log`.
  4. Run, as one command:
     ```
     python3 -c "import sys,json;t0=open('evidence/tmp/t0').read().strip();assert t0;[print(l,end='') for l in open('middleware/node-red/data/logs/events.jsonl') if json.loads(l)['ts']>=t0]" > evidence/w09-baseline-events.jsonl
     ```
- **Success criteria:** both files exist and show one full checkout that happened after `t0`.
- **Verify:**
  - `grep -c 'TX|inventory|.*cycle=2' evidence/w09-baseline-serial.log` prints a number ≥ 1.
  - `grep -c '"event":"SUCCESS"' evidence/w09-baseline-events.jsonl` prints a number ≥ 1.
  - `wc -l < evidence/w09-baseline-events.jsonl` prints a number < 200. A larger number means `t0` was ignored.

### Task 1.3 — Commit the evidence
- **Goal:** the baseline is versioned, and no secret is committed.
- **Steps:**
  1. Run `git add evidence/w09-baseline-serial.log evidence/w09-baseline-events.jsonl`.
  2. Run `bash scripts/secret-scan.sh`. It scans the git index, so it must run after `git add`.
  3. Run `git commit -m "test(evidence): record live bulk checkout baseline"`. Never add AI attribution lines (no `Co-Authored-By`) to any commit in this plan.
- **Verify:**
  - Step 2 prints `SECRET_SCAN_OK`.
  - `git log -1 --format=%s` prints `test(evidence): record live bulk checkout baseline`.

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
