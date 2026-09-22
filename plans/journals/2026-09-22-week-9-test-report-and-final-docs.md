---
title: Week 9 test report and final documentation
date: 2026-09-22
summary: "Wrote architecture, wiring, test report, demo script and the technical report draft; commented the main modules; fixed two high-priority review findings about the Wokwi budget line and the latency source of truth; pushed week-09."
---

# Week 9 test report and final documentation

## What happened
- Full regression on the same commit before writing any number: unit 26, black-box middleware 15, dashboard login 7, E2E log assertions 9 — all `# fail 0`; `./scripts/e2e.sh --tag w09 --runs 1` passed with `LATENCY_A p50 281 / max 423 ms`, `LATENCY_B p50 235 / max 239 ms`, no reconnects.
- New documents: `docs/architecture.md` (4-layer diagram, uplink and downlink sequences, state machine, deployment view, design-decision table), `docs/wiring.md` (pin table derived from `firmware/diagram.json`), `docs/test-report.md` (57 automated cases, TC01–TC11 all pass, bug-fix history, known limitations), `docs/demo-script.md` (10 scenes, who narrates which layer), `docs/report/bao-cao-ky-thuat.md` (technical report draft), `docs/weekly/week-09.md`.
- `docs/mqtt-topics.md` finalized (`request` accepts only `clear`/`checkout`, `fw` is `w07`); `docs/node-red-flow.md` gained screenshots of all four editor tabs.
- Module comments added to `firmware/src/{config.h,main.cpp,mqtt_link.cpp,mqtt_link.h}` and `checkout-core.cjs` with no logic change (build `SUCCESS`, unit tests green).
- Screenshots are user-captured: Wokwi CLI's `take-screenshot` only accepts a single part id, and the Node-RED editor requires a login that must not be scripted into a capture tool. Saved as `.jpg`, converted to `.png` to match the docs.

## Review findings worth remembering
- The Task 8.4 link checker only validates markdown links, so five scenario paths written in backticks (`tests/w0*.test.yaml` instead of `firmware/tests/…`) passed the gate while being wrong. Backticked paths need a separate check or a real link.
- "Numbers live in one place" only holds if that place is updated: `docs/test-report.md` pointed at `docs/e2e-results.md` for latency and duplicated the week-9 numbers anyway, because `e2e-results.md` still ended at week 8. The pointer resolved, so nothing failed.
- "Only `cart` is retained" was written in two documents; the capture shows three retained topics (`sys/middleware/status`, device `status`, `cart`). The claim was true only for the messages Node-RED sends downstream.
- `WOKWI_MINUTES_LEFT` moved 12 → 17 because the team re-read the Wokwi dashboard and reported 19, minus 2 for the w09 run. The runner only ever decrements, so any upward edit looks like tampering unless the run log records it. It now does.

## Decision
- Kept the user-supplied budget figure (19 before the run) rather than the runner-computed 10, and documented the reconciliation instead of silently reverting a user-reported number.

## Next steps
- Phase 9 (week-10): final regression, deliverables checklist, Q&A prep, `.docx` report and `.pptx` slides — no new features. Rotate the Wokwi account before the first run rather than spending the remaining budget.
- The demo video is the team's to record from `docs/demo-script.md`; it does not block week 10.
- Wokwi: WOKWI_MINUTES_LEFT=17 on the current account.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
