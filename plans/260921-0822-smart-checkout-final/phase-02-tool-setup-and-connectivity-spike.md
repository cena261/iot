---
phase: 2
title: "Tool setup and connectivity spike"
status: completed
priority: P1
effort: "2h"
dependencies: [1]
branch: week-04
---

# Phase 2: Tool setup and connectivity spike

<!-- Updated: Red-team 2026-09-21 - topic-scoped credentials, safe password charset, Wokwi CI quota budget, PIR timing attrs, subshell builds, per-week setup-guide sections, device-credential exposure note -->

## Goal

Write a Vietnamese setup guide and tool evaluation for the instructor's tool list, get the user's topic-scoped HiveMQ Cloud credentials into a local `.env`, record the Wokwi CI minute quota, and prove with throwaway code that (a) Mosquitto clients reach HiveMQ Cloud over TLS, (b) a Wokwi-simulated ESP32 reaches HiveMQ Cloud over TLS via `Wokwi-GUEST`, and (c) the PIR part can be triggered from a Wokwi scenario.

## Context links

- `plans/reports/researcher-260921-1517-wokwi-hivemq.md` (§1 networking, §2 TLS, §3 HiveMQ setup, §4 scenario controls, §5 mosquitto)
- `plans/reports/researcher-260921-1517-nodered-stack-tools.md` (§5 tool verdicts)

## Key insights

- Wokwi public gateway is free and egresses from Wokwi's cloud; the private gateway is paid → not used. The compiled firmware (with the device MQTT password) is uploaded to Wokwi's cloud on every run, so the device credential must be topic-scoped and rotated after grading.
- HiveMQ Cloud Serverless: TLS-only (8883 MQTT, 8884 WSS), per-credential username/password, no anonymous. **Free tier has no per-topic permission** (confirmed 2026-09-21); every credential reaches every topic. User decision (option A): keep three role credentials, dedicated cluster, rotate the device password after grading, document the limitation.
- ESP32 TLS needs ISRG Root X1 (`setCACert`) and a correct clock (`configTime` before connecting).
- `wokwi-pir-motion-sensor` defaults `delayTime` 5 s, `inhibitTime` 1.2 s; set `delayTime: "1"`, `inhibitTime: "0.1"` so repeated triggers produce new rising edges. The scenario control name is unverified.
- Node-RED env substitution in credential fields is confirmed by source (`@node-red/runtime@4.1.15 lib/nodes/index.js:102-106`, reported by the red-team); no spike needed.
- macOS has no `/etc/ssl/certs`; use `--cafile certs/isrgrootx1.pem`.

## HiveMQ credentials (per role; topic column is convention only, not enforced)

| Username | Used by | Permission (Publish + Subscribe) |
|---|---|---|
| `n18-checkout01` | ESP32 firmware | `smartcheckout/checkout01/#` |
| `n18-nodered` | Node-RED | `smartcheckout/#` |
| `n18-tester` | scripts, tests, mosquitto clients | `smartcheckout/#` |

Passwords: generated, 24+ chars from `A-Z a-z 0-9 _ -` only (`openssl rand -base64 48 | tr -dc 'A-Za-z0-9_-' | head -c 28`). A grader credential is added in phase 9.

## File inventory

| Action | Path | Notes |
|---|---|---|
| Create | `docs/setup-guide.md` | Vietnamese, sections 1–5 + troubleshooting (later weeks append their sections) |
| Create | `docs/tools-evaluation.md` | the 7 links explained plainly + verdict |
| Modify | `.env.example` | add `DEVICE_ID=checkout01`, `HIVEMQ_HOST=`, `HIVEMQ_PORT=8883`, `HIVEMQ_DEVICE_USER=`, `HIVEMQ_DEVICE_PASS=`, `HIVEMQ_NODERED_USER=`, `HIVEMQ_NODERED_PASS=`, `HIVEMQ_TESTER_USER=`, `HIVEMQ_TESTER_PASS=` |
| Create | `certs/isrgrootx1.pem` | public root CA (safe to commit) |
| Create | `scripts/mqtt-smoke.sh` | loopback pub/sub against HiveMQ |
| Create (scratch, not committed) | `$SCRATCH/spike/…` | throwaway Wokwi spike project |
| Create | `docs/decisions/connectivity-spike.md` | spike results, PIR control, Wokwi quota and run budget |

`$SCRATCH` = the session scratchpad directory (never inside the repo).

## Tasks

### Task 2.0 — Pre-phase scout
- **Steps:** `git switch week-03 && git pull --ff-only && git switch -c week-04`; list `firmware/`, `scripts/`.
- **Verify:** `git branch --show-current` prints `week-04`; `test -x scripts/test-firmware.sh && test -x .git/hooks/pre-commit && echo SCOUT_OK` prints `SCOUT_OK`.

### Task 2.1 — Tool evaluation doc
- **Target files:** `docs/tools-evaluation.md`.
- **Steps:** Vietnamese, one section per tool with "Là gì / Dùng vào tầng nào / Có dùng không / Vì sao": Wokwi (Dùng – tầng 1), HiveMQ Cloud (Dùng – tầng 2 broker), Mosquitto (Dùng – công cụ `mosquitto_pub/sub` để test và thu log; không làm broker chính), Node-RED (Dùng – tầng 3 middleware + tầng 4 Dashboard 2.0), Blynk / Adafruit IO / Home Assistant (Không dùng – trùng vai trò Node-RED; lý do cụ thể từ báo cáo research). Add "Cách trả lời giảng viên" (rubric: "không khóa framework"). Cite source URLs.
- **Verify:** `grep -c '^## ' docs/tools-evaluation.md` prints ≥ 7.

### Task 2.2 — Setup guide (sections for weeks 1–4)
- **Target files:** `docs/setup-guide.md`.
- **Steps:** Vietnamese, numbered sections, each ending with a "Kiểm tra thành công" line:
  1. Công cụ nền: Homebrew, Git, Python 3.9+, Docker Desktop, VS Code + "PlatformIO IDE" + "Wokwi Simulator"; `./scripts/install-hooks.sh`.
  2. Wokwi: tài khoản, CI token, Wokwi CLI 0.27.1, lưu token vào Keychain bằng `security add-generic-password -a "$(id -un)" -s WOKWI_CLI_TOKEN -w` (lệnh tự hỏi token); xem hạn mức phút CI trong dashboard Wokwi.
  3. HiveMQ Cloud: đăng ký → Create Serverless Cluster → Overview (host, port 8883) → Access Management → tạo 3 credential theo bảng "HiveMQ credentials" ở trên, mỗi cái đúng topic filter; tạo mật khẩu bằng lệnh `openssl` ở trên; lưu ngay; thử bằng Web Client; ghi lại chính sách xóa cluster khi không hoạt động.
  4. File `.env`: `cp .env.example .env`, điền giá trị (không dấu cách, không `$ " \` `), không commit, không gửi qua chat; `./scripts/secret-scan.sh`.
  5. Mosquitto clients: `brew install mosquitto`; `./scripts/mqtt-smoke.sh`.
  6. Chỉ một máy chạy middleware trong cả học kỳ (máy demo); máy khác chỉ chạy khi máy chính tắt Node-RED (quyết định của nhóm).
  7. Xử lý sự cố: wifi trường chặn 8883 → hotspot điện thoại; Wokwi lỗi 1006 → chạy lại 1 lần; cluster bị xóa → tạo lại, cập nhật `.env`; hết phút CI Wokwi → dùng simulator VS Code + test Node (xem `docs/decisions/connectivity-spike.md`).
- **Verify:** `grep -c 'Kiểm tra thành công' docs/setup-guide.md` prints ≥ 6.

### Task 2.3 — USER ACTION GATE: HiveMQ Cloud, `.env`, Wokwi quota
- **Steps:**
  1. Add the HiveMQ keys to `.env.example` (inventory row).
  2. STOP and ask the user (ask-user capability) to follow `docs/setup-guide.md` sections 2–4, then reply with only: "done", the Wokwi CI minutes per month shown in their dashboard, and the HiveMQ inactivity policy they saw. Never ask for secrets in chat.
  3. Presence check without printing: `(. scripts/load-env.sh && for k in HIVEMQ_HOST HIVEMQ_DEVICE_USER HIVEMQ_DEVICE_PASS HIVEMQ_NODERED_USER HIVEMQ_NODERED_PASS HIVEMQ_TESTER_USER HIVEMQ_TESTER_PASS; do eval "v=\${$k:-}"; [ -n "$v" ] || echo "MISSING $k"; done; echo ENV_LOADED)`.
- **Verify:** the check prints only `ENV_LOADED` (no `MISSING`, no `ENV_INVALID`); `git check-ignore -q .env && echo IGNORED` prints `IGNORED`.

### Task 2.4 — Root CA and Mosquitto smoke test
- **Target files:** `certs/isrgrootx1.pem`, `scripts/mqtt-smoke.sh`.
- **Steps:**
  1. `brew list mosquitto >/dev/null 2>&1 || brew install mosquitto`.
  2. `mkdir -p certs && curl -fsSL https://letsencrypt.org/certs/isrgrootx1.pem -o certs/isrgrootx1.pem`.
  3. `scripts/mqtt-smoke.sh`: source `load-env.sh`; topic `smartcheckout/smoke/$(date +%s)`; background `mosquitto_sub -h "$HIVEMQ_HOST" -p 8883 --cafile certs/isrgrootx1.pem -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" -t "$topic" -C 1 -W 15 > "$tmpfile"`; sleep 2; `mosquitto_pub` same options `-m smoke-ok`; wait; print `MQTT_SMOKE_OK` if `$tmpfile` contains `smoke-ok`, else `MQTT_SMOKE_FAIL` and exit 1. No `set -x`.
- **Verify:** `openssl x509 -in certs/isrgrootx1.pem -noout -fingerprint -sha256` prints `sha256 Fingerprint=96:BC:EC:06:26:49:76:F3:74:60:77:9A:CF:28:C5:A7:CF:E8:A3:C0:AA:E1:1A:8F:FC:EE:05:C0:BD:DF:08:C6` (prefix wording may differ; the hex must match); `./scripts/mqtt-smoke.sh` prints `MQTT_SMOKE_OK`.

### Task 2.5 — Wokwi → HiveMQ TLS spike (scratch only)
- **Target files:** `$SCRATCH/spike/{platformio.ini,wokwi.toml,diagram.json,src/main.cpp,spike-motion.test.yaml,spike-trigger.test.yaml}`.
- **Steps:**
  1. `platformio.ini`: same platform as `firmware/`, `lib_deps = knolleary/PubSubClient@2.8`, `build_flags` `'-DMQTT_HOST="${sysenv.HIVEMQ_HOST}"'`, `'-DMQTT_USER="${sysenv.HIVEMQ_DEVICE_USER}"'`, `'-DMQTT_PASS="${sysenv.HIVEMQ_DEVICE_PASS}"'`.
  2. `diagram.json`: `board-esp32-devkit-v1` + `wokwi-pir-motion-sensor` id `pir1` with attrs `{"delayTime":"1","inhibitTime":"0.1"}` (VCC→3V3, GND→GND, OUT→D33), serial monitor wiring as in `firmware/diagram.json`.
  3. `main.cpp`: `WiFi.begin("Wokwi-GUEST", "", 6)` → `WIFI_OK`; `configTime(7*3600, 0, "pool.ntp.org")`, wait until `time(nullptr) > 1700000000` → `NTP_OK`; `WiFiClientSecure::setCACert(<certs/isrgrootx1.pem as raw string>)`; `PubSubClient` `setBufferSize(512)`, client id `n18-checkout01-spike`, user/pass from build flags; `MQTT_OK` or `MQTT_FAIL|rc=<state>`; subscribe `smartcheckout/checkout01/spike/down`; publish `smartcheckout/checkout01/spike/up` `hello`; on message print `RX|<payload>`; print `PIR|1` / `PIR|0` on GPIO33 edges; print `T|<millis>` next to `MQTT_OK`.
  4. Build in a subshell: `(. scripts/load-env.sh && .venv/bin/pio run -d "$SCRATCH/spike")`.
  5. Before the sim: `mosquitto_pub … -t smartcheckout/checkout01/spike/down -m ping-down -r` (retained, tester creds).
  6. Two scenario files that differ only in the PIR control: both `wait-serial: 'MQTT_OK'`, `wait-serial: 'RX|ping-down'`, then `set-control: {part-id: pir1, control: <motion|trigger>, value: 1}` and `wait-serial: 'PIR|1'`. Run `spike-motion.test.yaml` first; run `spike-trigger.test.yaml` only if the first fails at the PIR step: `cd "$SCRATCH/spike" && /Users/cena/Documents/IoT_final/scripts/wokwi.sh . --timeout 90000 --scenario spike-motion.test.yaml`.
  7. Afterwards clear the retained message: `mosquitto_pub … -t smartcheckout/checkout01/spike/down -r -n`.
- **Verify:** one scenario exits 0 with all waits matched. If both fail only at the PIR step, record `PIR_CONTROL=none` (not a phase failure) and use the fallback in Task 2.6. A failure before `RX|ping-down` is a phase failure.

### Task 2.6 — Record spike decisions and Wokwi run budget
- **Target files:** `docs/decisions/connectivity-spike.md`.
- **Steps:** record: date; CLI version; boot→`MQTT_OK` time; `PIR_CONTROL=motion|trigger|none` (fallback for `none`: `wokwi-pushbutton` id `irSensor` labelled "IR" on GPIO33, active-low, control `pressed`); whether `configTime` was required; smoke result; `HIVEMQ_INACTIVITY_POLICY=<user answer>`; `WOKWI_CI_MINUTES_MONTH=<user answer>`; a run budget table (phases 3–10 planned runs: P3 2, P4 1, P5 1, P6 3, P7 4, P8 1, P9 2, P10 1 ≈ 15 runs × ~2.5 min) and a rule: log every CLI run with date and minutes in this file; if remaining minutes < 10, stop CLI runs and use the fallback (VS Code interactive sim + Node black-box tests + last green evidence).
- **Verify:** `grep -E '^PIR_CONTROL=(motion|trigger|none)$' docs/decisions/connectivity-spike.md` prints one line; `grep -E '^WOKWI_CI_MINUTES_MONTH=[0-9]+' docs/decisions/connectivity-spike.md` prints one line.

### Task 2.7 — Commit (push at end of phase 3)
- **Steps:** `git add -A` → `./scripts/secret-scan.sh` (`SECRET_SCAN_OK`) → commits `docs: add setup guide, tool evaluation and connectivity spike results`, `chore: add root CA, HiveMQ env keys and MQTT smoke script`.
- **Verify:** `git status --porcelain` prints nothing.

## Test scenario matrix

| Priority | Scenario | Task |
|---|---|---|
| Critical | laptop TLS pub/sub to HiveMQ | 2.4 |
| Critical | Wokwi ESP32 TLS connect + downlink receive with the scoped device credential | 2.5 |
| High | PIR scenario trigger or recorded fallback | 2.5–2.6 |
| High | Wokwi quota known and budgeted | 2.6 |

## Dependency map

- Needs phase 1. Blocks phase 3 (reuses the spike connection code, PIR decision, run budget).

## Risks

- Slow TLS handshake: timeout 90 s; persistent `MQTT_FAIL|rc=-2` after `NTP_OK` → Failure Protocol (never switch to `setInsecure()` silently).
- `MQTT_FAIL|rc=5` (not authorized) → check the `.env` username/password match the HiveMQ credential.

## Security

- Device credential is exposed to Wokwi's cloud (compiled into firmware) → not topic-scoped on the free tier (accepted, option A); rotate after grading (noted in `docs/setup-guide.md`).
- Retained test messages are cleared after the spike.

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
