---
phase: 7
title: "Architecture docs and final evidence"
status: pending
priority: P1
effort: "6h"
dependencies: [2, 5, 6]
---

# Phase 7: Architecture docs and final evidence

## Goal

Redraw the architecture so it maps 1:1 onto the lecturer's reference slide, update user-facing docs, and capture one end-to-end live evidence set: Wokwi, then Neon rows, then the web app.

## Context

- **Reference slide layout:**
  - **Part 1, Device:** sensors and actuators.
  - **MQTT broker:** four topic groups (authentication, collect, control, keep_alive).
  - **Server:** auth, collect, control and keep_alive services.
  - **Part 3, Web server app:** data representation, data analysis, database query, clients/dashboard, database.
- **Current docs to update:**
  - `docs/architecture.md` (Mermaid, bulk-only);
  - `docs/mqtt-topics.md` (already updated in Phase 5);
  - `docs/setup-guide.md`, `docs/dashboard.md`, `docs/demo-uniqlo.md`, `docs/test-report.md`.
- **Evidence convention:** the `evidence/` folder. Never store secrets; run `bash scripts/secret-scan.sh` before committing.

## Files to Create / Modify

- Modify: `docs/architecture.md`
- Create: `docs/presentation/architecture-n18.mmd`, `docs/presentation/architecture-n18.svg`
- Modify: `docs/setup-guide.md`, `docs/dashboard.md`, `docs/demo-uniqlo.md`, `docs/test-report.md`
- Create: `firmware/tests/README.md` (marks the legacy Wokwi CLI scenarios as historical)
- Create: `evidence/w09-signed-checkout-serial.log`, `evidence/w09-neon-rows.txt`, `evidence/w09-analytics.png`

## Tasks

### Task 7.1 — Architecture mapped to the reference slide
- **Steps:**
  1. Write `docs/presentation/architecture-n18.mmd`, a Mermaid `flowchart LR` with subgraphs named exactly:
     - `Part 1: Device (ESP32)`;
     - `MQTT Broker (HiveMQ Cloud TLS)`;
     - `Part 2: MQTT services (Node-RED)`;
     - `Part 3: Web server app`;
     - `Database (Neon PostgreSQL + TimescaleDB)`.
     Label the arrows with the slide's step numbers (1a–1d, 2a/2b, 3a/3b, 4a/4b) and the real topic names.
  2. Render it: `npx -y @mermaid-js/mermaid-cli -i docs/presentation/architecture-n18.mmd -o docs/presentation/architecture-n18.svg`.
  3. In `docs/architecture.md`, replace the old diagram with the new Mermaid source. Add a mapping table, in Vietnamese, with columns: Khối trên slide | Thành phần N18 | File / topic / bảng. Include one row for each slide block:
     - Sensors, Actuators, Device;
     - authentication topics, collect topics, control topic, keep_alive topic;
     - Authentication service, Collect service, Control service, keep_alive service;
     - Data representation, Data Analysis, Database Query, Clients, Database.
- **Verify:**
  - `test -s docs/presentation/architecture-n18.svg && echo ok` prints `ok`.
  - `grep -c '^|' docs/architecture.md` prints a number ≥ 18 (header, separator and 16 rows).

### Task 7.2 — Update user-facing docs
- **Steps:**
  1. **`docs/setup-guide.md`:**
     - Neon setup: project in region Singapore, PG 18, `NEON_DATABASE_URL` pooled, run `scripts/db.sh migrate`, `seed`, `verify`;
     - generating `DEVICE_AUTH_SECRET`;
     - web app env and `scripts/web.sh`.
  2. **`docs/dashboard.md`:** add a section for the web app routes, and state the split: Node-RED Dashboard handles realtime checkout and operations; the web app handles analytics.
  3. **`docs/demo-uniqlo.md`:**
     - add a step after the checkout: open the web app `/` and show that the order appears;
     - in the "Bảng thẻ" section, add a short "Phần cứng thật" note linking `docs/hardware/bom.md`;
     - mention `AUTH_OK|` in Serial at power-on.
  4. **`docs/test-report.md`:** add the new suites (`test:db`, the auth unit and system tests, `test:web`) with their pass counts from the runs in Task 7.4.
  5. **`firmware/tests/README.md`:** write, in Vietnamese, that `w04`–`w08*.test.yaml` and `scripts/e2e.sh` are historical evidence of the week 4–8 LEGACY flow, kept as records. They are not maintained after bulk-v1 and signed auth: they act right after `MQTT_OK|`, and uplinks are now dropped until `AUTH_OK|`. Live acceptance is now done manually in VS Code Wokwi, recorded in `evidence/w09-*`. Do not edit the YAML files.
- **Verify:** `grep -c 'NEON_DATABASE_URL' docs/setup-guide.md` prints a number ≥ 1, and `grep -c '3018' docs/dashboard.md` prints a number ≥ 1.

### Task 7.3 — Live end-to-end evidence (user + executor)
- **Steps:**
  1. Run `./scripts/middleware.sh up`, then `scripts/web.sh start` in the background with the harness background facility.
  2. Run `mkdir -p evidence/tmp && date -u +%Y-%m-%dT%H:%M:%SZ > evidence/tmp/t0`. Shell variables do not survive between commands, so the time is kept in this git-ignored file.
  3. User action: VS Code Wokwi, demo steps 1–4 (tag1..5, Place Basket, Confirm). Paste the Serial output into `evidence/w09-signed-checkout-serial.log`.
  4. Run, as one command:
     ```
     T0="$(cat evidence/tmp/t0)" && test -n "$T0" && scripts/db.sh psql \
       -c "select order_id,total_qty,total_vnd,created_at from orders where created_at >= '$T0'" \
       -c "select count(*) as tag_reads from tag_reads where time >= '$T0'" \
       -c "select count(*) as beats from device_heartbeat where time >= '$T0'" \
       -c "select event,count(*) from device_events where time >= '$T0' group by 1 order by 1" \
       > evidence/w09-neon-rows.txt
     ```
  5. Screenshot the web app. Write the Playwright script `<session scratchpad>/shot-web.mjs`. It:
     - reads `DASHBOARD_USER` from the environment (the web app shares the dashboard login);
     - prompts for the password on stdin with `readline`;
     - logs in at `http://127.0.0.1:3018/login`;
     - opens `/` and waits for the text `Tổng quan`;
     - saves a full-page screenshot to the absolute path `/Users/cena/Documents/IoT_final/evidence/w09-analytics.png`.
     Ask the user to run it in their own terminal: `(cd /Users/cena/Documents/IoT_final && . scripts/load-env.sh && NODE_PATH=$PWD/node_modules node <scratchpad>/shot-web.mjs)`. The password never reaches the executor's shell or any file.
  6. Run `scripts/web.sh stop`.
- **Verify:**
  - `grep -c 'AUTH_OK|' evidence/w09-signed-checkout-serial.log` prints a number ≥ 1.
  - `grep -c '1995000' evidence/w09-neon-rows.txt` prints a number ≥ 1.
  - `test -s evidence/w09-analytics.png && echo ok` prints `ok`.
  - Step 6 prints `WEB_STOPPED`.

### Task 7.4 — Full regression and commit
- **Steps:**
  1. Run `npm test`.
  2. Run `npm run test:web`.
  3. Run the firmware build: `(. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev)`.
  4. Commit:
     - `git add docs/architecture.md docs/presentation/architecture-n18.mmd docs/presentation/architecture-n18.svg docs/setup-guide.md docs/dashboard.md docs/demo-uniqlo.md docs/test-report.md firmware/tests/README.md evidence/w09-signed-checkout-serial.log evidence/w09-neon-rows.txt evidence/w09-analytics.png`;
     - `bash scripts/secret-scan.sh`;
     - `git commit -m "docs(architecture): map system to reference design and record live evidence"`.
  5. Ask the user before running `git push origin redesign/uniqlo-dayo`.
- **Verify:**
  - `npm test` exits 0.
  - `npm run test:web` exits 0.
  - The firmware build output contains `SUCCESS`.
  - The secret scan prints `SECRET_SCAN_OK`.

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

## Resume Notes (2026-10-17 18:25, paused by user) — resolved: tag5 fixed in baae2f9 (GPIO35 + external pull-up, INPUT mode for input-only pins); Phase 6 in aec8118; Phase 7 in 38956ac

- **Uncommitted:** Phase 6 web app (`web/`, `scripts/web.sh`, `tests/web/`, `package.json` `test:web`, `.gitignore`, `.env.example`) — build, lint, typecheck and `npm run test:web` pass; kongming S1/S2 applied; user confirmed live login and orders. Phase 7 Tasks 7.1–7.2 docs done (`docs/architecture.md`, `docs/presentation/architecture-n18.{mmd,svg}`, setup-guide, dashboard, demo-uniqlo, `firmware/tests/README.md`). `docs/test-report.md` not yet updated.
- **Open bug — tag5 never registers in Wokwi.** Proven with Wokwi CLI: after `setup()` D13/D14/TX2 read high but D15 reads low, even with an external 10 kΩ pull-up, so GPIO15 is actively driven low (likely JTAG MTDO in the simulator). Attempted fix (uncommitted): tag5 → GPIO35 + 10 kΩ pull-up `pullTag5` in `firmware/diagram.json`, `TAG_SELECTOR_PINS` updated. Firmware builds, but the probe still timed out waiting for `SELECTOR|tag=5|` — next step: check the probe (D35 level with `expect-pin`, resistor pin mapping `pullTag5:1/2`) before trusting this fix. Probe scenarios are in the session scratchpad (`tags-probe.test.yaml`).
- **Remaining:** fix tag5 → Task 7.3 (Wokwi run with tag1–tag5, `evidence/w09-neon-rows.txt`, screenshot script must be run in the user's own macOS Terminal, not via `!`, because it prompts for the password) → Task 7.4 (`npm test`, `npm run test:web`, firmware build, commits).
