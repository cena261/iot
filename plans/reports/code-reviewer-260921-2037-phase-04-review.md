# Code Review: Phase 4 (W5 middleware), branch week-05, uncommitted changes

## Scope
- Files: 10 modified/deleted tracked files (+128/-222) and about 1,580 lines of new untracked files: `middleware/**` (compose, Dockerfile, settings.js, flows.json, flows_cred.json, products.json, lib/checkout-core.cjs), `tests/**`, `package.json`, `package-lock.json`, `scripts/middleware.sh`, `firmware/tests/w05-middleware.test.yaml`, `docs/node-red-flow.md`, `docs/weekly/week-05.md`, `evidence/w05-events-sample.jsonl`
- Spec: `plans/260921-0822-smart-checkout-final/phase-04-week05-middleware.md`, contract `docs/mqtt-topics.md`
- Checks I ran again: `npm run test:unit` 16/16 `# fail 0`; `npm run test:middleware` 9/9 `# fail 0`; `pio run -e esp32dev` SUCCESS with no compiler warnings; `bash -n` passed on both scripts; `node --check` passed on settings.js, the core module and the tests; all 7 function-node bodies compile (`new Function`); the container env keys match the allowlist (no TESTER/DEVICE passwords); the port is bound to `127.0.0.1` only; persisted `global.json` holds only `products`, `carts`, `orderSeq` (`checkoutCore` is not persisted).
- Not run: Wokwi (per the constraints), shellcheck (not installed).

## Overall Assessment
The core logic is clean, pure and well tested. The flows follow the contract, and every payload shape (display, cart, checkout, alert) matches `docs/mqtt-topics.md`. The firmware thin-edge refactor is correct. One finding blocks the commit: the planned `git add -A` would commit Node-RED's session-token file. The other findings are durability and robustness gaps, plus some drift in the contract docs.

## Critical / High

### H1. `.sessions.json` is not gitignored, so `git add -A` in Task 4.7 would commit live editor access tokens
- Where: `.gitignore` (the middleware block ignores `context/`, `logs/`, `node_modules/`, `.config.*.json`, `*.backup`, but not `.sessions.json`).
- Evidence: `git check-ignore -v middleware/node-red/data/.sessions.json` matches nothing. Node-RED's localfilesystem storage writes `userDir/.sessions.json` (bearer tokens, 7-day expiry) on the first editor login. Setup-guide section 7 step 5 tells the user to log in.
- Failure: the user logs in (as the guide says), then Task 4.7 runs `git add -A` and the file is committed. `secret-scan.sh` scans only for values taken from `.env` and the Wokwi token, so it will not catch random session tokens. They end up on the remote. The port is loopback-only, which limits the damage, but a credential still lands in git history.
- Fix: add `middleware/node-red/data/.sessions.json` to `.gitignore`, and check with `git check-ignore`, before Task 4.7.

## Medium

### M1. The order sequence and carts can roll back after a crash (30 s flush window), which can reissue order IDs
- Where: `settings.js:22-25` (`localfilesystem` with default cache and `flushInterval` 30 s), and `fn_checkout` in flows.json (`global.set('orderSeq', …)`).
- Failure: a checkout sets `orderSeq.n = 4` in memory. If Docker Desktop quits, the host loses power, or `docker kill` hits within 30 s, the file keeps `n = 3`. After restart the next checkout issues `ORD-YYYYMMDD-0004` a second time. The same thing can bring back a paid cart (a checked-out cart reappears). A graceful `middleware.sh down` flushes, so the normal path is fine.
- Fix: set `contextStorage.default.config.flushInterval` to a small value (for example 1 s), or use a separate store with `cache: false` for `orderSeq` and `carts`. At minimum, record the window in `docs/node-red-flow.md`, which currently says the state "giữ qua khởi động lại" (survives restarts) without qualification.

### M2. Degraded middleware gives no feedback at all: scans before products load, or with a broken products.json, are silently dropped
- Where: `fn_scan` (`if (!products) { node.warn(...); return null; }`), `file_products`/`json_products` (no error path), and firmware `readRfid()` (no local "waiting" state once the publish succeeds).
- Failure 1: on a fresh clone (no persisted context), a scan in the first ~0.5 s after connect, or any scan while `products.json` fails to parse, gets no display, no alert and no log line. The device publishes `TX|rfid…` and the customer sees and hears nothing.
- Failure 2 (opposite case): because `global.products` lives in the persisted `localfilesystem` store, a malformed `products.json` after the first run leaves the previous catalog in place. Old prices are served with only a json-node error in the logs.
- Failure 3: when MQTT is up but Node-RED is down, every scan and every Confirm is silently ignored. The offline screen appears only when MQTT itself is down.
- Fix: in `fn_scan`, publish an `INFO`/`UNKNOWN_ITEM`-style display plus a log line (for example `PRODUCTS_NOT_LOADED`) instead of returning null. Validate the products shape (uid → {sku, name, integer price}) before `global.set`, and log `PRODUCTS_LOAD_FAILED` on error. Optionally add a firmware response timeout, but that is scope for a later phase.

### M3. The duplicate rule can block a valid scan after a device reboot (device clock reset against the persisted `lastScan`)
- Where: `checkout-core.cjs:89-92`. Only a negative `elapsed` counts as a reboot, and `lastScan` persists in `localfilesystem`.
- Failure: the device scans Coca at `ms = 11834` (cart not checked out), reboots, reconnects, and scans Coca again at `ms = 12500`. `elapsed = 666` returns `DUPLICATE`, so the scan is rejected with a red LED. This is realistic on Wokwi, where boot-to-scan timing repeats run to run (the evidence shows 11834 and 11628). Only `--clear-cart` protects the W5 scenario today. The same failure hits a real device after a power cycle.
- Fix: reset `carts[deviceId].lastScan` when `fn_device_status` sees a live (non-retained) `online:true` transition, or key `lastScan` on a boot id or `uptimeS`.

### M4. The single-instance guard fails open without saying so
- Where: `scripts/middleware.sh:23-26` (`mosquitto_sub … 2>/dev/null || true`).
- Failure: if `mosquitto_sub` is missing, the tester credentials are wrong, or 8883 is blocked, the substitution returns empty and `up` starts. With no retained message, a timeout (exit 27) is the only benign case. Every other exit code means the guard did not run. Malformed JSON also passes silently (acceptable, but log it). Two more gaps:
  - The `host` field is always `n18-node-red` (compose `hostname:`), so it cannot tell machines apart. Two machines with the same `NODE_RED_INSTANCE` pass the guard, then fight over the same client id (takeover ping-pong).
  - The check-then-start is not atomic (TOCTOU), which is acceptable for a team of this size.
- Handled correctly: no retained message → proceeds; own instance → proceeds; `online:false` will → proceeds; `online:true` from another instance → refuses. A stale `online:true` after a crash lasts at most about 45 s (keepalive 30 × 1.5 before the broker publishes the will), and during that window the guard fails closed.
- Fix: capture the `mosquitto_sub` exit code. On anything other than 0 or 27, print `MIDDLEWARE_GUARD_UNAVAILABLE` and refuse (or require `--force`). Send the host's real hostname (`HOST_HOSTNAME` via compose) instead of the container's.

### M5. The contract doc `docs/mqtt-topics.md` is now wrong in three places (not updated in this diff)
- Line 97: says the W3 serial lines `ITEM_ADDED|…` and `CHECKOUT_CONFIRMED|…` "vẫn giữ nguyên" (remain unchanged). The firmware removed them.
- Lines 39-41: say the sys status birth is `{"online":true}`. The birth message was removed on purpose.
- The serial contract block does not list the new `SCAN_REJECTED|reason=offline|` / `CONFIRM_REJECTED|reason=offline|` tokens. Also, the `status` example still shows `"fw":"w04"`, and `display` shows `PRODUCT_ADDED holdMs 1500` (only an example, but it contradicts the new 10000).
- This is the phase-5 contract of record, so fix it before the commit.

## Low

- L1. Prototype-named device IDs: `DEVICE_ID_PATTERN` (`checkout-core.cjs:19`) accepts `__proto__`, `constructor`, `toString`. `carts[deviceId]` and `history[deviceId] || []` then resolve to inherited members. I verified that `applyScan(carts.constructor…)` throws `"undefined" is not valid JSON`, and `history.toString.push` throws TypeError. `request clear` on `__proto__` replaces the in-memory `carts` prototype. Impact is limited to function-node errors (anyone holding the shared credentials can trigger them), and nothing persists. Fix: reject those names in `validateEvent`, and use `Object.hasOwn` in the flows. `fn_device_status` also takes deviceId from the topic without validation.
- L2. `test-firmware.sh --clear-cart` (lines 41-58):
  - The fixed `sleep 2` before publishing races the TLS subscribe, which can give a false `CLEAR_CART_FAILED`.
  - `-C 1` takes the first live display of any type, so a concurrent display gives a false failure.
  - If `mosquitto_pub` fails, `set -e` exits and leaves the background subscriber running (up to 10 s) and the mktemp file behind (no `trap`).
  - All of these fail safe, and nothing secret is printed. `-P` on argv is visible in `ps`, as in the existing scripts.
  - Fix: add a `trap` for cleanup, filter on the `CART_CLEARED` type (loop with `-C` > 1 until matched or timed out), and retry the publish once.
- L3. `lcdTotal` (`checkout-core.cjs:40-42`) silently truncates totals ≥ 100,000,000 (`TOTAL 123,456,78`), showing a wrong amount. This is unrealistic for the demo, but consider `TOTAL>99,999,999` or dropping the `TOTAL ` prefix.
- L4. Timestamps are UTC `Z` (`toISOString`) while the order-ID date uses Asia/Ho_Chi_Minh, and the contract examples show `+07:00`. Both are valid ISO, but between 00:00 and 07:00 local time, `checkout.ts` shows the previous day while `orderId` shows the current day. Emit `+07:00`, or document UTC.
- L5. Unbounded growth: `lastScan` keeps every UID (including unknown ones) until checkout or clear, any valid deviceId creates a persisted `carts` entry (even an empty-cart Confirm does), and `events.jsonl` has no rotation. Acceptable for demo scale. Note it.
- L6. Spec deviations that are not documented: Ingest uses a 4-output function instead of `switch` + link-out, and `mqtt in` uses `utf8` with parsing in the function instead of "parsed JSON" (reasonable: it lets parse failures be logged as `REJECTED`). Retained rejects log `deviceId:"unknown"` even though the topic carries the device. Mention both under "Khác biệt" (Differences) in `node-red-flow.md`.
- L7. `docs/decisions/connectivity-spike.md:64-65`: the blank line before the three new rows splits the table, so they render as plain text. Remove the blank line.
- L8. Test runs share the global `orderSeq` with `checkout01`, so demo order numbers have gaps (`test01` consumes them). Document or key the sequence per device.
- L9. `PRODUCT_ADDED holdMs 10000` also keeps the green LED lit for 10 s, because `applyRemoteFeedback` ties LED duration to `holdMs`. This is consistent with the docs, but it changes the W4 UX. Confirm it is intended.
- L10. setup-guide says the hash starts with `$2y$` or `$2b$`, while the plan's verify regex also accepts `$2a$`. This is cosmetic.

## Checklist results requested

(a) Acceptance criteria:
- Tasks 4.1–4.6 are met, with only the deviations listed above.
- Task 4.7 (commits, fresh-clone check, push) has not run yet, and H1 must be fixed first.
- Evidence check: `grep -c test01 evidence/w05-events-sample.jsonl` gives `0`.
- The API table matches exactly: `applyScan`, `applyCheckout`, `clearCart` (ignores its argument, fine), `cartView`, `nextOrderId`, `formatVnd`, `lcdTotal`, `validateEvent`, `logLine`. The `holdMs` values match the Updated note (10000, 3000, 3000, 3000, 3000, 1500). The unit tests cover every case listed in Task 4.2.

(b) Flows:
- Context usage is correct: carts, orderSeq and products use the default store; history and deviceOnline use memory.
- Retained inbound events are rejected. Outbound `retain` comes only from `msg`, and only `cart` is retained (the black-box test confirms this).
- Order IDs use the VN date and the sequence increments only on SUCCESS.
- Payload shapes match the contract.
- Every publish point reaches `li_log` (the announce message is not logged, which is fine).
- Before products load: see M2.
- Scan and checkout for the same device: no interleaving is possible. Each function runs synchronously on a single thread, and both paths have the same hop count, so FIFO delivery keeps arrival order.
- Persistence: see M1.

(c) Firmware:
- The W4 `TX|`/`RX|`/`MQTT_*` tokens are unchanged.
- Offline rejects Scan and Confirm with the offline screen and a red LED, and queues nothing.
- The offline screen clears `remoteDisplayActive`, and an incoming display clears `localScreenActive`.
- IR is unchanged (offline IR is dropped silently, which is acceptable).
- The build is clean.

(d) Scripts: see M4 and L2. No script prints a secret.

(e) Security:
- Auth is mandatory (the startup throw was verified by reading `settings.js:6-9`).
- `credentialSecret:false`, and `flows_cred.json` holds only placeholders.
- The env allowlist and the loopback port were verified live.
- `functionExternalModules:false`.
- H1 is the only leak path I found.

(f) Docs: `node-red-flow.md`, `week-05.md` and README match the code and evidence apart from M1 (the restart claim), L6 and L7. `mqtt-topics.md` drift: M5.

(g) Lint, build and tests pass. No shellcheck is available.

## Recommended Actions
1. Add `.sessions.json` to `.gitignore` (H1) before any `git add -A`.
2. Reduce `flushInterval` for the order sequence and carts, or document the window (M1).
3. Make `fn_scan` answer when products are missing, and validate products.json (M2).
4. Reset `lastScan` on a live device `online:true` (M3).
5. Fail the middleware guard closed on connection errors (M4).
6. Update `docs/mqtt-topics.md` (M5), then fix the connectivity-spike table (L7).

## Metrics
- Type coverage: not applicable (plain JS/C++).
- Tests: 16 unit + 9 black-box pass. The core module is fully exercised. The flows are covered black-box only.
- Lint issues: 0 (build and syntax checks). Shellcheck was not run.

## Unresolved Questions
- Should the demo tolerate a crash of up to 30 s without reissuing order IDs (M1), or is documenting it enough for coursework?
- Is a 10 s green LED on every add intended (L9)?

Status: DONE_WITH_CONCERNS
Summary: Logic, flows, firmware and tests match the spec and pass. One blocker before commit: Node-RED's `.sessions.json` is not gitignored and would be committed by Task 4.7's `git add -A`.
Concerns: crash-window order-ID reuse (M1), silent degraded mode (M2), duplicate false positive after a device reboot (M3), guard fails open (M4), stale contract doc (M5).
