---
title: Week 10 skipped, main extras shipped and hardened
date: 2026-09-22
summary: "Phase 9 dropped after its final regression by the team's decision; Phase 10 added a Telegram receipt and persistent order history on main; code review found the failure path was silently dead and the Extras tab trusted broker input, both fixed and verified with a real network failure."
---

# Week 10 skipped, main extras shipped and hardened

## What happened
- Phase 9 (week-10 deliverables) was stopped after Task 9.1. The final regression ran and stayed: unit 26 / middleware 15 / dashboard 7 / e2e-assert 9 green, `./scripts/e2e.sh --tag w10 --runs 2` passed. The team then chose to drop the rest; the four prep documents and the finished `.docx` were deleted, the regression evidence and budget bookkeeping were kept. Recorded in the phase file under "Trạng thái thực tế".
- Switched to a third Wokwi account before running anything (the old one had 17 minutes). Budget now 44.
- Phase 10 on `main`: new Extras tab — Telegram receipt after each checkout, the 100 newest orders persisted to disk, today's revenue on the dashboard. Firmware untouched (`git diff week-10 main -- firmware/` empty). `E2E_OK|tag=main|runs=1`, and that run's own checkout produced the real 30.000 đ receipt in the phone screenshot.

## Defects worth remembering
- **Wrong message contract, twice.** The Extras log outputs sent `{payload: logLine(...)}` but `fn_log` builds the line from `msg.deviceId` / `msg.event` / `msg.fields`. Result: timestamp-only lines, no error anywhere. The first diagnosis fixed only the branch the failing test touched; the advisor pointed out the `RECEIPT_SENT` and `RECEIPT_FAILED` branches had the same bug — exactly the branches the phase verify depended on. `fn_log` now warns when `msg.event` is missing.
- **Parallel test files sharing one live device.** `node --test` runs files concurrently; two black-box files drove `test01` on one broker and one Node-RED. Passed alone, failed together. Fixed with `--test-concurrency=1` rather than a second device id, because the Product DB is global and a new device id would only have isolated carts.
- **`senderr: true` with no Catch node.** The HTTP node sent transport errors only to a Catch node that did not exist, so a blocked network produced no `RECEIPT_FAILED`, no toast, and made the carefully written redaction dead code. Verified the fix with a real transport failure (pointing `api.telegram.org` at `127.0.0.1` inside the container): `RECEIPT_FAILED` with reason `ECONNREFUSED` in 0.25 s instead of silence. A wrong token would not have proved it — Telegram still answers HTTP 401, which always worked.
- **A second ingest path that skipped the first one's rules.** The Extras tab subscribes to the broker directly, bypassing `fn_validate`. With no per-topic ACL on the free HiveMQ tier, anyone able to publish could write permanent junk into the order history or send arbitrary text through the bot. It now rejects retained messages and malformed orders.
- **Test orders in real numbers.** 26 of 27 persisted orders were from `test01`; the revenue widget would have shown all of them. Dashboard widgets now follow `DEVICE_ID` like every other widget.
- **Bot token pasted into `.env.example`.** The pre-commit secret scan blocked it; `git log --all -S` confirmed it never reached history. The scan reads the git index, so the fix needed a re-`git add` before it passed.

## Decisions
- Two planned `feat` commits merged into one: both features live in the same `fn_extras` node, and a split would have produced a commit that calls a function not yet defined.
- Receipts still go out for every device so the black-box test can exercise the send path; only the dashboard filters to the demo device.

## Next steps
- Demo video (team-owned, postponed) from `docs/demo-script.md`; keep the `main`-only extras out of the graded part or label them as a bonus.
- Workbook checklist item 10 (slide/poster) has no file; item 9 is covered by `docs/report/bao-cao-ky-thuat.md` unless the instructor requires Word/PDF.
- Open question: clear `global.orders` between demo sessions or not.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
