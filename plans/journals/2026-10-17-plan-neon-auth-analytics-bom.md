---
title: Plan Neon persistence, signed device auth, analytics app and BOM
date: 2026-10-17
summary: Mapped the Uniqlo-style checkout onto the lecturer's reference architecture and red-teamed a seven-phase handover plan.
---

# Plan Neon persistence, signed device auth, analytics app and BOM

## What happened

The lecturer asked for three things:
- a full hardware BOM, down to power parts and screws;
- an architecture that follows the "Smart Hydroponic Farming" reference slide;
- integration of Neon and a time-series database.

A brainstorm turned the two links he sent into one decision: Neon PostgreSQL 18 with the TimescaleDB 2.24 extension. A Neon project was created in Singapore, and a hypertable plus `time_bucket()` were verified inside a rolled-back transaction. The pooled connection string sits in `.env` and is read only through `scripts/load-env.sh`.

The plan `plans/261017-0806-neon-auth-analytics-bom` has seven phases:
1. live Wokwi baseline;
2. BOM and enclosure;
3. schema and tooling;
4. Node-RED outbox writer;
5. signed device authentication;
6. Next.js analytics app;
7. docs and evidence.

Every task carries a mechanical Verify step and a Failure Protocol, for execution by a weaker model.

## Decisions

- **keep_alive already exists.** Status is republished every 20 s, and the presence timeout is 45 s. It is persisted rather than duplicated, and a monotonic `uptimeS` check rejects replayed beats.
- **Device auth signs uplinks.** It does not hand out a key over MQTT:
  - HiveMQ Free has no per-topic ACL, so any transmitted key would be readable by every broker client;
  - both ends derive the session key from a shared secret, the request nonce and the server nonce;
  - the MAC is appended as the last JSON field and verified over the exact received bytes;
  - `auth_result` is MAC'd too, so the handshake authenticates both ends.
- **Persistence never blocks checkout.** A file outbox, idempotent UUID keys, per-record savepoints with a dead-letter file, and a pool `'error'` listener keep a Neon outage from crashing Node-RED.
- **`order_uid` is the primary key.** The human order ID comes from a context counter and can repeat if that context is lost.
- **The registry polls rarely.** It runs only while the device is active, every 10 min, to stay inside Neon Free's 100 CU-hours a month.
- **Dashboard split:** Node-RED Dashboard keeps the realtime checkout. A Next.js app reusing the KLCN Arc components shows analytics, behind the same dashboard login (user decision).

## Verification and review

Kongming red-teamed the draft and returned ready-after-fixes, with 5 critical, 8 high, 11 medium and 10 low findings. The critical ones:
- the pool crashing Node-RED on an unhandled `'error'` event;
- an outage test that could not pass within the 30 s test timeout;
- a disabled-device test leaking state into the shared stack;
- test helpers double-encoding signed payloads;
- missing Radix dependencies in the web app.

All findings were applied. Verified this session:
- the node `pg` client connects to Neon;
- the RFC 4231 test vector digest is correct;
- the TimescaleDB image tag exists;
- the KLCN lockfile versions;
- the code anchors referenced by the plan.

`ak plan validate` reports the plan valid.

## Side notes

- Two earlier commits carried an AI attribution trailer, against the user's commit rule. They were rewritten without changing their trees. The redesign branch was force-pushed with a lease; the `lab` branch is local only.
- The Wokwi CLI cloud runs about six times slower than real time and drops MQTT keepalive. Live acceptance therefore uses VS Code Wokwi.
