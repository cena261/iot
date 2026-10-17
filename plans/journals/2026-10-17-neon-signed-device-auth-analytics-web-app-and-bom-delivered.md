---
title: "Neon, signed device auth, analytics web app and BOM delivered"
date: 2026-10-17
summary: All 7 phases of plan 261017-0806 shipped on redesign/uniqlo-dayo; tag5 Wokwi bug root-caused to GPIO15; system tests only flaky under host CPU load
---

# Neon, signed device auth, analytics web app and BOM delivered

## What happened
- Executed plan `261017-0806-neon-auth-analytics-bom` end to end with kongming checkpoints (commits c19bfa1..38956ac).
- Phase 3: Neon PostgreSQL 18 + TimescaleDB schema, 7 analysis views, `scripts/db.sh`; Neon restore branch `pre-migrate-001` before the first migrate. Kongming caught a non-atomic migrate (file and version row in separate transactions) — fixed.
- Phase 4: `db-writer.cjs` with a durable JSONL outbox; checkout never awaits Neon; outage test proves an order lands after the DB returns. The keep_alive `uptimeS` freshness check broke an integration test whose fixture resent a fixed uptime — fixed the fixture, not the check.
- Phase 5: HMAC device auth (session key derived on both ends, never on the broker). Kongming review found a nonce-less FAIL lockout on the device and the server signing unvalidated bootId/connectionId — both fixed in 7123efb.
- Phase 6: Next.js 16 analytics app reusing the KLCN Arc components; `session-cookie.ts` (renamed from the plan's `session-token.ts` because `.gitignore` blocks `*token*`); kongming S1/S2 (bcrypt always runs, session re-checked in the layout).
- Phase 2/7: Vietnamese BOM (Circular 08/2021 Appendix 6: 918.4–923 MHz, ≤500 mW ERP), enclosure SVG with 22 screws, architecture mapped 1:1 to the reference slide, live evidence `evidence/w09-*` with order ORD-20261017-0006 (1,995,000 VND) in Neon.

## Root causes worth remembering
- **tag5 never registered in Wokwi:** GPIO15 (strapping, JTAG MTDO) reads LOW after `setup()` even with an external 10 kΩ pull-up. Moved tag5 to GPIO35 with an external pull-up and `pinMode(INPUT)` (input-only pins reject INPUT_PULLUP). A follow-up false negative came from the CLI probe pressing during the blocking TLS connect.
- **System tests timing out:** every failure was the isolated Node-RED missing its 8 s windows while the host ran a game or the VS Code Wokwi simulator (load 6–34). All suites pass on an idle host; startup waits were raised (DB 180 s, Node-RED 90 s + retained-mode readiness).
- Wokwi CLI cloud cannot reach `AUTH_OK` (MQTT keepalive drops at ~6× slower than real time); live acceptance stays manual in VS Code Wokwi.

## Decision
- Accepted deviations recorded in phase files: 5 V 2 A adapter (margin 1.77), R200 in its own box beside the antenna (no local RF cable > 20 cm), `auth` at QoS 0 (PubSubClient limit), test DB fast-init flags.

## Next steps
- Downlinks (`mode`, `display`, `command`) remain unsigned — documented residual risk in `docs/decisions/device-auth.md`.
- Ask the user before `git push origin redesign/uniqlo-dayo`.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
