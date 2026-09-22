---
title: "Smart Checkout final project (topic 51, group N18)"
description: "Deliver the full four-layer RFID Smart Checkout (Wokwi ESP32 → HiveMQ Cloud MQTT → Node-RED → Dashboard 2.0) as one weekly branch per workbook milestone, with main as the finished product."
status: in-progress
priority: P1
effort: 27h
branch: main
tags: [feature, embedded, iot, infra, docs]
blockedBy: []
blocks: []
created: 2026-09-21
---

# Smart Checkout final project

## Overview

Build the complete topic-51 system in `/Users/cena/Documents/IoT_final`. Each workbook week (W3–W10) gets its own git branch that contains exactly what that week's row in `Danh_sach_58_de_tai_IoT_Ke_hoach_10_tuan_60h.xlsx` asks for, so the team can present one branch per weekly report. `main` receives `week-10` by fast-forward and then main-only extras (Telegram receipt, order history).

## Brainstorm contract (accepted)

- **Outcome:** `RFID/PIR/button → ESP32 (Wokwi) → MQTT (HiveMQ Cloud, TLS 8883) → Node-RED (Product DB, cart, rules, log) → Dashboard 2.0 → MQTT → ESP32 → LCD/LED/buzzer`, plus every item of the workbook "Checklist Deliverables" sheet.
- **Constraints:** simulation mandatory (Wokwi, CLI 0.27.1 pinned); PlatformIO 6.2.0 + `espressif32@7.0.1`; integer VND; no secret in git (`.env` + macOS Keychain only); conventional commits without AI references.
- **Non-goals:** real payment, QR, login system beyond Node-RED auth, inventory, mobile app, React/REST backend, physical hardware (optional bonus after W8 only).
- **Acceptance:** repeatable demo of the three guide scenarios (normal 30,000 VND, unknown UID, duplicate scan) + fault cases; TC01–TC09 verified by automated tests and TC10–TC11 by manual runs with committed evidence; every checklist deliverable maps to a committed file in `docs/`, `evidence/` or `deliverables/`, except the user-owned demo video (tracked as a link or `CHỜ NHÓM QUAY`).

## Branch model

`main (init) → week-03 → week-04 → … → week-10 → (ff) main → final/extras → main`. Each `week-NN` branch is created from the previous week branch when its phase starts, verified, then pushed (with `plans/`). W1–W2 deliverables are consolidated into `week-03` docs (user decision). Weekly scope follows the workbook strictly: `.env.example` keys and setup-guide sections are added in the week that first needs them; persistent order history, revenue and Telegram go only to `main`.

## Tool decisions (from research reports)

| Tool | Verdict | Role |
|---|---|---|
| Wokwi | Use | Layer 1 simulation, CLI scenarios |
| HiveMQ Cloud (Serverless free) | Use | Layer 2 broker, TLS 8883 |
| Node-RED 4.1 (Docker) | Use | Layer 3 middleware + Layer 4 Dashboard 2.0 |
| Mosquitto | Use (clients) | `mosquitto_pub/sub` for smoke tests, logs, evidence (not the production broker) |
| Blynk, Adafruit IO, Home Assistant | Skip | Duplicate Node-RED's role; explained in `docs/tools-evaluation.md` |
| Telegram Bot API | main only | Receipt after checkout |

## Phases

| # | Phase | Branch | Effort | Status |
|---|---|---|---|---|
| 1 | [Repo foundation and W3 baseline port](./phase-01-start.md) | week-03 | 2h | Completed |
| 2 | [Tool setup and connectivity spike](./phase-02-tool-setup-and-connectivity-spike.md) | week-04 | 2h | Completed |
| 3 | [W4 connected device](./phase-03-week04-connected-device.md) | week-04 | 3h | Completed |
| 4 | [W5 middleware](./phase-04-week05-middleware.md) | week-05 | 4h | Completed |
| 5 | [W6 application dashboard](./phase-05-week06-application-dashboard.md) | week-06 | 3h | Completed |
| 6 | [W7 automation rules and abnormal scenarios](./phase-06-week07-automation-rules.md) | week-07 | 3h | Completed |
| 7 | [W8 end-to-end integration](./phase-07-week08-end-to-end.md) | week-08 | 3h | Completed |
| 8 | [W9 test report and documentation](./phase-08-week09-test-and-docs.md) | week-09 | 3h | Completed |
| 9 | [W10 final deliverables](./phase-09-week10-final-deliverables.md) | week-10 | 2h | Skipped (chỉ chạy Task 9.1) |
| 10 | [Main final extras](./phase-10-main-final-extras.md) | main | 2h | Pending |

Phases run strictly in order; each depends on the previous one. Phase 2 contains blocking user actions (HiveMQ account and credentials).

## Research and scout evidence

- [Scout: baseline and requirements](../reports/scout-260921-1517-baseline-and-requirements.md)
- [Research: Wokwi + HiveMQ Cloud](../reports/researcher-260921-1517-wokwi-hivemq.md)
- [Research: Node-RED stack and tool evaluation](../reports/researcher-260921-1517-nodered-stack-tools.md)

## Team and runtime decisions

- Only one machine (the demo machine) runs Node-RED against the shared HiveMQ cluster; `scripts/middleware.sh` refuses to start when another instance is online.
- HiveMQ credentials are per role but NOT topic-scoped: the Serverless free tier has no per-topic permission (confirmed in the console on 2026-09-21; user chose to accept this and document it — option A). The device credential is compiled into firmware that Wokwi's cloud executes, so it is rotated after grading. A time-limited grader credential is added in phase 9.
- Wokwi CI minutes are budgeted in `docs/decisions/connectivity-spike.md` (≈ 15 networked runs planned for phases 3–10); every run is logged there.
- `effort` in this plan is agent execution time, not the workbook's ≥ 60 h per student; members log their own hours in `docs/work-log.md`.

## Execution rules for every phase

- Before a phase starts, run its "Pre-phase scout" task (deep mode).
- Every phase file carries a Failure Protocol: on any failed Verify, stop and escalate to `kongming`.
- `$SCRATCH` means the executor session's scratchpad directory (never inside the repo).
- Never print `.env` values, Keychain secrets, or tokens. `.env` is parsed by `scripts/load-env.sh`, never sourced directly.
- Commit order everywhere: `git add` → `scripts/secret-scan.sh` (also a pre-commit hook) → `git commit` → push after the phase Verify steps pass.
- Push a branch only after its phase Verify steps all pass.

## Red Team Review

### Session — 2026-09-21
**Findings:** 15 consolidated from 40 raw (15 accepted, 3 sub-points rejected)
**Severity breakdown:** 4 Critical, 7 High, 4 Medium
**Reviewers:** Security Adversary, Failure Mode Analyst, Assumption Destroyer, Scope & Complexity Critic (+ kongming checkpoint: Go with 4 corrections)

| # | Finding | Severity | Disposition | Applied To |
|---|---|---|---|---|
| 1 | `*.log` ignore dropped evidence logs | Critical | Accept | Phase 1, 3, 7, 8 |
| 2 | `flows_cred.json` ignored → fresh clone cannot log in | Critical | Accept (commit placeholders, `credentialSecret:false`, fresh-clone check) | Phase 1, 4 |
| 3 | Duplicate window measured on Node-RED clock (latency race) | Critical | Accept (device `ms`, lastScan reset) | Phase 3, 4, 7 |
| 4 | Middleware status matched `+/status`; no close msg; R5 undefined/retained semantics | Critical | Accept (`smartcheckout/sys/…`, exact R5 table) | Phase 3, 4, 6 |
| 5 | Secret scan ran before staging; push before scan | High | Accept (order + pre-commit hook) | All phases |
| 6 | Duplicate Node-RED/device client ids across members | High | Accept (single instance guard, `restart: "no"`) | Phase 2, 4, 7, 9 |
| 7 | Retained `cart` satisfied test waits early | High | Accept (retain-aware helper) | Phase 4, 7 |
| 8 | CJS module under `"type":"module"` | High | Accept (`checkout-core.cjs`) | Phase 4, 10 |
| 9 | `test-firmware.sh` / npm script contracts inconsistent | High | Accept (stable interface, exact scripts, inventories) | Phase 1, 4, 5, 7 |
| 10 | Reconnect storm (W4) and timer-based remote actions (W6/W8) | High | Accept (event-triggered once, background sim) | Phase 3, 5, 7 |
| 11 | Over-scoped broker creds; device cred on Wokwi cloud; no grader path | High | Accept (topic scopes, grader credential); rate limiting rejected (out of threat model) | Phase 2, 9 |
| 12 | No plaintext passwords for auth tests | Medium | Accept (`*_PASS` keys) | Phase 4, 5 |
| 13 | Auth fail-open, socket.io unprotected, all secrets in container | Medium | Accept (throw, `ioMiddleware`, allowlist) | Phase 4, 5 |
| 14 | `.env` parser disagreement; wrong bcrypt command | Medium | Accept (charset rule, parsing loader, `--entrypoint npx`) | Phase 1, 2, 4 |
| 15 | PIR inhibit, latency pairing, E1 vs E2E thresholds, Wokwi quota, evidence overwrite, week-branch leakage, W3 IPO/threshold tables, guide deviations, Telegram msg props, `.claude/` | Medium | Accept; `ps` password exposure and Q&A reduction rejected | Phase 1–10 |

### Whole-Plan Consistency Sweep
- Searched all plan files for superseded terms: `checkout-core.js`, `smartcheckout/middleware/status`, `tests/middleware/checkout-core`, `env_file`, `NODE_RED_CREDENTIAL_SECRET`, untagged `e2e.sh --runs`, `flow.history`, Telegram as `request` publisher — none remain.
- E1 (6000 ms) is above the E2E latency ceiling (4000 ms) in phases 6 and 7.
- No unresolved contradictions.

## Validation Log

### Session 1 — 2026-09-21
- Red-team findings: apply all (user).
- W1–W2: consolidated into `week-03` docs (user).
- Middleware: only one machine runs Node-RED during the term (user).
- Git: executor pushes each week branch after verification, `plans/` committed (user).
- Earlier decisions reused: HiveMQ Cloud broker; one branch per week following the workbook; `main` = finished product with Telegram receipt; instructor tools used where useful with Vietnamese setup guides.

### Verification Results
- Tier: Full (10 phases). Claims checked by reviewers: 47 (security) + contract/flow/scope audits; failures found were fixed in this session (evidence ignore, flows_cred, subshell wording, plaintext passwords, scan order, mosquitto install dependency documented in phase 2).
- Verified externally: ISRG Root X1 fingerprint, `nodered/node-red:4.1.15-22` tag, `@flowfuse/node-red-dashboard@1.31.0`, Node-RED credential env substitution (4.1.15 source), Wokwi CLI flags (`--scenario`, `--serial-log-file`, `--fail-text`, `--timeout`).
- Still unverified (handled by spike/fallback): PIR control name, Wokwi CI quota, HiveMQ inactivity policy.
