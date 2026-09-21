---
phase: 1
title: "Repo foundation and W3 baseline port"
status: completed
priority: P1
effort: "2h"
dependencies: []
branch: week-03
---

# Phase 1: Repo foundation and W3 baseline port

<!-- Updated: Red-team 2026-09-21 - evidence logs tracked, .claude ignored, safe env loader, fixed test-firmware.sh interface, scan-before-commit with pre-commit hook, W3 IPO + threshold tables, per-week .env keys -->
<!-- Updated: 2026-09-21 - HiveMQ *_USER keys removed from the secret-scan list: the plan publishes those usernames, so scanning them blocked every commit once .env was filled -->

## Goal

Create branch `week-03` in `/Users/cena/Documents/IoT_final` containing the proven W3 firmware from `/Users/cena/Documents/IoT` under `firmware/`, a safe `.gitignore`, a secret scan with a pre-commit hook, a safe `.env` loader, a firmware test script with a stable interface, and the W1–W3 documents (W1–W2 are folded into this branch by user decision), with the W3 Wokwi scenario passing unchanged in behavior.

## Context links

- Scout report: `plans/reports/scout-260921-1517-baseline-and-requirements.md`
- Source W3 project (read-only): `/Users/cena/Documents/IoT/{platformio.ini,wokwi.toml,diagram.json,src/main.cpp,tests/checkout.test.yaml,scripts/wokwi.sh,scripts/security-scan.sh,README.md}`
- Workbook W1–W3 rows and deliverables: `Danh_sach_58_de_tai_IoT_Ke_hoach_10_tuan_60h.xlsx`

## Key insights

- The W3 code is verified green (AC01–AC07). Port it byte-for-byte first; restructure only in later phases.
- `/Users/cena/Documents/IoT/scripts/verify.sh` (lock files, staging) is heavier than needed; replace with `scripts/test-firmware.sh`. Keep the Wokwi-token pattern check from `/Users/cena/Documents/IoT/scripts/security-scan.sh:27` (`wok_[[:alnum:]]{20,}`) in the new value-based scan.
- `.DS_Store` is tracked on `main`; untrack it on `week-03`. `.claude/` (agent memory) exists in the repo root and must be ignored.
- `*.log` must not hide evidence: `evidence/` is always tracked.
- Wokwi CLI lives at `/Users/cena/bin/wokwi-cli` (symlink to `~/.wokwi/bin/wokwi-cli`), version `0.27.1`; token in Keychain service `WOKWI_CLI_TOKEN`. Never print it.
- Wokwi `wait-serial` matches substrings and only sees output produced after the step is armed; `take-screenshot save-to` resolves relative to the scenario file (verified by the W3 run).
- Commit messages: conventional format, no AI attribution lines (user development rules override the default trailer). Order for every commit in every phase: `git add` → `./scripts/secret-scan.sh` → `git commit` → `git push`.

## `scripts/test-firmware.sh` interface (stable for all phases)

```
scripts/test-firmware.sh [--timeout MS] [--fail-text TEXT] [--serial-log FILE] [--clear-cart] <scenario>
```

- `<scenario>` is required and relative to `firmware/` (e.g. `tests/checkout.test.yaml`).
- `--timeout` default `120000`; `--fail-text` passed to wokwi-cli `--fail-text`; `--serial-log` passed as `--serial-log-file` (path relative to repo root, converted to absolute).
- `--clear-cart` is reserved: phase 1 prints `CLEAR_CART_UNSUPPORTED` and exits 2; phase 4 implements it.
- Prints `TEST_FIRMWARE_OK|scenario=<scenario>` on success; exits 2 on usage errors.

## File inventory

| Action | Path | Size | Test impact |
|---|---|---|---|
| Create | `.gitignore` | ~30 lines | scan + evidence rely on it |
| Create | `.env.example` | header only this week | keys are added in the week that first uses them |
| Create | `firmware/platformio.ini`, `firmware/wokwi.toml`, `firmware/diagram.json`, `firmware/src/main.cpp` | copies | build/sim |
| Create | `firmware/tests/checkout.test.yaml` | copy, screenshot path adjusted | scenario |
| Create | `scripts/wokwi.sh` | copy | launcher |
| Create | `scripts/load-env.sh` | ~40 lines | sourced helper, parses (does not source) `.env` |
| Create | `scripts/test-firmware.sh` | ~60 lines | gate |
| Create | `scripts/secret-scan.sh` | ~80 lines | gate |
| Create | `scripts/install-hooks.sh` | ~15 lines | installs pre-commit hook |
| Create | `README.md` | ~80 lines | docs |
| Create | `docs/project-scope.md` | ~120 lines | W1 deliverables |
| Create | `docs/weekly/week-03.md` | ~100 lines | W2–W3 weekly report incl. IPO + threshold tables |
| Modify | git index | untrack `.DS_Store` | — |

## Tasks

### Task 1.1 — Create branch and ignore rules
- **Goal:** branch `week-03` exists; secrets/build outputs cannot be committed; evidence always can.
- **Target files:** `/Users/cena/Documents/IoT_final/.gitignore`, `/Users/cena/Documents/IoT_final/.env.example`.
- **Steps:**
  1. `cd /Users/cena/Documents/IoT_final && git switch -c week-03` (from `main`).
  2. Write `.gitignore` with exactly these lines, in this order: `.DS_Store`, `.claude/`, `.venv/`, `.pio/`, `firmware/.pio/`, `node_modules/`, `.vscode/`, `.idea/`, `*.log`, `.env`, `.env.*`, `!.env.example`, `*credential*`, `*secret*`, `*token*`, `!scripts/secret-scan.sh`, `middleware/node-red/data/context/`, `middleware/node-red/data/logs/`, `middleware/node-red/data/node_modules/`, `middleware/node-red/data/.config.*.json`, `middleware/node-red/data/*.backup`, `evidence/tmp/`, `!evidence/**`, `evidence/tmp/**`. (`flows_cred.json` is intentionally NOT ignored — phase 4 commits it with placeholders only.)
  3. Write `.env.example` with a Vietnamese header comment: copy to `.env`, never commit; every value uses only `A-Z a-z 0-9 _ - . @ :` except bcrypt hashes (`*_HASH`), which must be wrapped in single quotes; keys are added by later weeks.
  4. `git rm --cached .DS_Store`.
- **Verify:** `git check-ignore -q .env && echo IGN_OK; git check-ignore -q .env.example || echo EXAMPLE_TRACKABLE; git check-ignore -q evidence/w04-serial.log || echo EVIDENCE_TRACKABLE; git check-ignore -q scripts/secret-scan.sh || echo SCAN_TRACKABLE; git check-ignore -q .claude/x && echo CLAUDE_IGN; git check-ignore -q evidence/tmp/a.log && echo TMP_IGN; git ls-files .DS_Store | wc -l | tr -d ' '` prints exactly: `IGN_OK`, `EXAMPLE_TRACKABLE`, `EVIDENCE_TRACKABLE`, `SCAN_TRACKABLE`, `CLAUDE_IGN`, `TMP_IGN`, `0`.

### Task 1.2 — Port W3 firmware into `firmware/`
- **Goal:** identical W3 firmware builds from the new location.
- **Target files:** `firmware/platformio.ini`, `firmware/wokwi.toml`, `firmware/diagram.json`, `firmware/src/main.cpp`, `firmware/tests/checkout.test.yaml`.
- **Steps:**
  1. `mkdir -p firmware/src firmware/tests evidence` and copy the five files from `/Users/cena/Documents/IoT` (scenario into `firmware/tests/`).
  2. In `firmware/tests/checkout.test.yaml`, change `save-to: ../evidence/lcd-checkout.png` to `save-to: ../../evidence/w03-lcd-checkout.png`.
  3. `python3 -m venv .venv && .venv/bin/python -m pip install platformio==6.2.0`.
  4. `.venv/bin/pio run -d firmware -e esp32dev`.
- **Success criteria:** `firmware/.pio/build/esp32dev/firmware.bin` and `firmware.elf` exist.
- **Verify:** the build exits 0 and `test -f firmware/.pio/build/esp32dev/firmware.elf && echo ELF_OK` prints `ELF_OK`.

### Task 1.3 — Scripts: launcher, safe env loader, firmware test gate
- **Goal:** one command builds, lints, and runs a firmware scenario; `.env` is parsed safely.
- **Target files:** `scripts/wokwi.sh`, `scripts/load-env.sh`, `scripts/test-firmware.sh`.
- **Steps:**
  1. Copy `/Users/cena/Documents/IoT/scripts/wokwi.sh` unchanged.
  2. `scripts/load-env.sh` (POSIX sh, sourced): `REPO_ROOT` = parent of `scripts/`; if `${ENV_FILE:-$REPO_ROOT/.env}` exists, read it line by line (`while IFS= read -r line`), skip blanks/comments, split at the first `=`, strip one pair of surrounding single or double quotes, validate `key` matches `^[A-Z][A-Z0-9_]*$`, then `export "$key=$value"`. Reject (print `ENV_INVALID|key=<KEY>` and `return 1`) any value that contains a backtick, double quote, backslash, or — for keys not ending in `_HASH` — a `$` or space. Never echo values. Never `.`-source the `.env` file itself.
  3. `scripts/test-firmware.sh` (bash, `set -euo pipefail`): implement the interface above. Steps: source `load-env.sh`; `.venv/bin/pio run -d firmware -e esp32dev`; `scripts/wokwi.sh lint --warnings-as-errors firmware`; `cd firmware && ../scripts/wokwi.sh . --timeout "$timeout" --scenario "$scenario"` plus `--fail-text` / `--serial-log-file` when given; print `TEST_FIRMWARE_OK|scenario=$scenario`. No `set -x`.
  4. `chmod +x scripts/*.sh`.
- **Verify:** `./scripts/test-firmware.sh tests/checkout.test.yaml` exits 0 and prints `TEST_FIRMWARE_OK|scenario=tests/checkout.test.yaml`; `test -s evidence/w03-lcd-checkout.png && echo SHOT_OK` prints `SHOT_OK`; `./scripts/test-firmware.sh; echo "exit=$?"` (no scenario) prints `exit=2`; `ENV_FILE=<(printf 'X_PASS=a$b\n') sh -c '. scripts/load-env.sh'; echo "exit=$?"` prints `ENV_INVALID|key=X_PASS` and a non-zero exit. The two known lint `unsupported-part` info notices are expected. One retry is allowed only for a Wokwi transport close `1006`.

### Task 1.4 — Value-based secret scan and pre-commit hook
- **Goal:** commits fail if a real secret value, a Wokwi token, or an `.env` file is staged or tracked.
- **Target files:** `scripts/secret-scan.sh`, `scripts/install-hooks.sh`.
- **Steps:**
  1. Fail if `git ls-files` or `git diff --cached --name-only` lists a path matching `(^|/)\.env($|\.)` other than `.env.example`.
  2. Env source `${SECRET_SCAN_ENV_FILE:-$REPO_ROOT/.env}` (parse like `load-env.sh`, without exporting). Scan values of keys ending `_PASS`, `_HASH`, `_SECRET`, `_TOKEN`, plus `HIVEMQ_HOST`, `DASHBOARD_USER`, `TELEGRAM_CHAT_ID` (HiveMQ usernames are fixed public names in phases 2/4/9, so they are not scanned); skip values shorter than 6 chars. For each value run `git grep --cached -F -l -- "$value"` (index = tracked + staged).
  3. Wokwi token: read `security find-generic-password -a "$(id -un)" -s WOKWI_CLI_TOKEN -w 2>/dev/null` into a variable (skip if missing) and grep the index for it; also `git grep --cached -E -l 'wok_[[:alnum:]]{20,}'`.
  4. Office files: for each tracked or staged `*.docx`/`*.pptx`, unzip to a `mktemp -d` dir and `grep -rlF` the same values in the XML.
  5. Output only `SECRET_SCAN_FAIL|key=<KEY>|file=<path>` per hit (never the value) and exit 1; else print `SECRET_SCAN_OK`.
  6. `scripts/install-hooks.sh` writes `.git/hooks/pre-commit` containing `exec "$(git rev-parse --show-toplevel)/scripts/secret-scan.sh"` and `chmod +x` it. Run it now.
- **Verify:** (a) `./scripts/secret-scan.sh` prints `SECRET_SCAN_OK`. (b) Planted-secret self-test, run exactly:
  ```bash
  tmp=$(mktemp); printf "HIVEMQ_TESTER_PASS='zz-fake-9f3x'\n" > "$tmp"
  printf 'zz-fake-9f3x\n' > scan-probe.txt; git add scan-probe.txt
  SECRET_SCAN_ENV_FILE="$tmp" ./scripts/secret-scan.sh; echo "exit=$?"
  git rm --cached -q scan-probe.txt; rm -f scan-probe.txt "$tmp"
  ```
  Output contains `SECRET_SCAN_FAIL|key=HIVEMQ_TESTER_PASS|file=scan-probe.txt` and `exit=1`, and not `zz-fake-9f3x`. (c) `test -x .git/hooks/pre-commit && echo HOOK_OK` prints `HOOK_OK`.

### Task 1.5 — Scope docs and W2–W3 weekly report
- **Goal:** W1–W3 deliverables exist in Vietnamese.
- **Target files:** `README.md`, `docs/project-scope.md`, `docs/weekly/week-03.md`.
- **Steps:**
  1. `docs/project-scope.md`: problem statement; use cases (khách quét hàng, xác nhận thanh toán, nhân viên xem dashboard, xử lý lỗi); BOM (ESP32 DevKit v1, MFRC522, LCD1602 I2C, 2 LED + 220Ω, buzzer, nút Confirm, cảm biến IR — mô phỏng bằng PIR vì Wokwi không có IR obstacle part, chốt ở tuần 4); architecture V1 mermaid (4 tầng); roles table for Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang (workbook row N18), primary role per guide section 13, marked "đề xuất, nhóm xác nhận"; note that W1–W2 were reported from the earlier `/IoT` folder and are consolidated here.
  2. `docs/weekly/week-03.md`: W2 and W3 goals from the workbook; **Input → Processing → Output table** (one row per AC01–AC07 + catalog appendix); **threshold/calibration table** (duplicate window 2000 ms, debounce 50 ms, checkout view 1500 ms, feedback 700/900 ms, buzzer 1600 Hz 120 ms / 450 Hz 280 ms, cart max 5 rows, UID uppercase hex); mapping to guide TC01–TC06; TC07 IR timeout deferred to W7; next week goal (W4 MQTT).
  3. `README.md`: summary, branch model (week-03…week-10, main), layout, quick start `./scripts/install-hooks.sh && ./scripts/test-firmware.sh tests/checkout.test.yaml`, docs index. Every later week updates the quick-start scenario name.
- **Verify:** `for f in README.md docs/project-scope.md docs/weekly/week-03.md; do test -s "$f" || echo MISSING $f; done` prints nothing; `grep -c '^| AC0' docs/weekly/week-03.md` prints ≥ 7; `grep -c '2000' docs/weekly/week-03.md` prints ≥ 1.

### Task 1.6 — Commit and push
- **Steps:**
  1. `git add -A && git status --short` (must not list `.env`, `.pio`, `.venv`, `.claude`).
  2. `./scripts/secret-scan.sh` → `SECRET_SCAN_OK` (the hook also runs it on commit).
  3. Commit `chore: add repo foundation, ignore rules and scripts` (scripts, ignore files, `plans/`) and `feat(firmware): port week 3 local checkout simulation` (firmware, docs, evidence).
  4. `git push -u origin week-03`.
- **Verify:** `git status --porcelain` prints nothing; `git ls-files evidence/w03-lcd-checkout.png | wc -l | tr -d ' '` prints `1`; `git ls-remote --heads origin week-03` prints one line.

## Test scenario matrix

| Priority | Scenario | Covered by |
|---|---|---|
| Critical | W3 AC01–AC07 pass after port | Task 1.3 |
| Critical | secret values never committed; hook installed | Task 1.4 |
| High | unsafe `.env` values rejected | Task 1.3 |
| High | evidence files tracked | Task 1.1, 1.6 |

## Dependency map

- Blocks phase 2 (`week-04` starts from `week-03`).

## Risks

- Wokwi transport close 1006: one retry, then Failure Protocol.
- Wokwi CI minutes (quota confirmed in phase 2): this phase uses one scenario run.

## Security

- Token read only by `scripts/wokwi.sh`; `.env` parsed, never sourced; values never echoed.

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
