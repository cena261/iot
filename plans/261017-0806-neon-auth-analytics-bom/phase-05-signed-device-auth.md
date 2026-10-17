---
phase: 5
title: "Signed device authentication"
status: pending
priority: P1
effort: "16h"
dependencies: [1, 4]
---

# Phase 5: Signed device authentication (slide steps 1a–1d and the KEY in 2a)

## Goal

A device must prove it holds the device secret before Node-RED accepts any of its uplinks, and every later uplink must carry a MAC made with a session key that is never transmitted. Node-RED's answer is MAC'd too, so the handshake authenticates both ends. This phase implements the authentication topics and the "KEY" of the reference slide.

## Why this design

- **The gap today:** every broker client uses the same credential type, and HiveMQ Free has no per-topic ACL. So anyone with broker credentials can publish as `checkout01`.
- **Why the key is never sent:** any key sent over MQTT could be read by every broker client. Therefore:
  - the device and Node-RED share a secret `S` (`DEVICE_AUTH_SECRET`, 32 bytes, 64 hex characters). The project has one device, so it has one secret. Adding a device later means adding a secret per device; that is out of scope here;
  - both sides derive the session key `K` locally;
  - every uplink is signed with `K`.
- **Replays:** exact replays of signed collect messages are already neutralised by the existing `bootId`, `connectionId` and `seq` rules. Replays of status beats are blocked by the `uptimeS` monotonic check added in Phase 4, Task 4.4.
- **Disabling a device:** a device can be disabled in the Neon `devices` table without rotating broker passwords.

## Protocol (normative — copy into `docs/mqtt-topics.md` in Task 5.8)

Topics have exactly three levels (`smartcheckout/{id}/{leaf}`); the runtime rejects anything else.

1. **Auth request.** After MQTT CONNECT, the device subscribes to `smartcheckout/{id}/auth_result` and publishes **non-retained, QoS 1** to `smartcheckout/{id}/auth`:
   ```json
   {"schema":1,"deviceId":"checkout01","bootId":"8HEX","connectionId":"8HEX","ts":1791620115,"nonce":"16 lowercase hex","mac":"64 lowercase hex"}
   ```
   - `mac = hex(HMAC-SHA256(S, "auth|"+deviceId+"|"+bootId+"|"+connectionId+"|"+ts+"|"+nonce))`.
   - `ts` is Unix seconds from NTP.
2. **Server checks**, in order. The first failure becomes `reason`:
   - `bad-request`: wrong schema or fields;
   - `unknown-device`: the device is not in the configured `DEVICE_ID` list;
   - `device-disabled`: the registry row has `enabled=false`;
   - `stale-ts`: `|ts - now| > 60`;
   - `replayed-nonce`: the nonce was seen in the last 10 minutes;
   - `bad-mac`: constant-time comparison fails.
3. **Auth result.** Node-RED publishes **non-retained** to `smartcheckout/{id}/auth_result`:
   ```json
   {"schema":1,"deviceId":"…","bootId":"…","connectionId":"…","nonce":"<request nonce>","result":"PASS","serverNonce":"16 lowercase hex","expiresInS":86400,"mac":"64 hex"}
   ```
   - On failure, `result` is `"FAIL"` and the message has `"reason":"<reason>"` instead of `serverNonce` and `expiresInS`.
   - `mac = hex(HMAC-SHA256(S, "result|"+deviceId+"|"+bootId+"|"+connectionId+"|"+nonce+"|"+result+"|"+(serverNonce or reason)))`.
   - The device ignores any `auth_result` whose `bootId`, `connectionId` or `nonce` differs from its pending request, or whose `mac` is wrong. This blocks a forged PASS or FAIL.
   - **Exception:** for `bad-request` and `reauth-required` the server may not know a valid nonce. It then sends `nonce:""`. The device accepts such a FAIL only when the `mac` verifies with `nonce=""`.
4. **Session key.** Both sides compute `K = HMAC-SHA256(S, "session|"+deviceId+"|"+bootId+"|"+connectionId+"|"+nonce+"|"+serverNonce)` as 32 raw bytes.
5. **Signed uplinks.** Every `inventory`, `sensor`, `rfid` and online `status` payload ends with `,"mac":"<64 hex>"}`.
   - Take the JSON produced today without `mac`, called `body`, which ends with `}`.
   - `canonical = body.slice(0,-1) + ',"mac":""}'`.
   - `mac = hex(HMAC-SHA256(K, canonical))`.
   - `wire = body.slice(0,-1) + ',"mac":"' + mac + '"}'`.
   - **Server side:**
     - verify the **original** `msg.payload` text (`Buffer` → `toString('utf8')`);
     - never re-serialise it, and never verify `JSON.stringify(parsed)`;
     - the text must end with `,"mac":"` + 64 hex + `"}`;
     - canonical text = the original text with the last 74 characters replaced by `,"mac":""}`.
6. **LWT stays unsigned.** `status` with `online:false` is fixed at CONNECT, before authentication. Its only effect is aborting a session, which is fail-safe.
7. **Rejection reasons:**
   - an uplink whose `bootId`/`connectionId` has no live authenticated session is rejected with `unauthenticated`;
   - a wrong MAC is rejected with `bad-mac`.
   On `unauthenticated`, Node-RED publishes `auth_result` FAIL `reauth-required` (with `nonce:""`), at most once per 5 s per device. Sessions live in memory only, so a Node-RED restart forces re-auth.
8. **Device behaviour:**
   - it sends nothing except `auth` until it receives a verified PASS;
   - after PASS it prints `AUTH_OK|` and then publishes `status` (MODE_SYNC) exactly as today;
   - on a verified FAIL it prints `AUTH_FAIL|reason=<r>|`, shows `AUTH FAILED` / `CHECK DEVICE` on the LCD, and retries after 10 s (after 1 s for `reauth-required`);
   - after 5 s with no valid answer it prints `AUTH_TIMEOUT|` and retries with a new nonce.
9. **Registry** (`devices` table): only an explicit `enabled=false` row blocks a device.
   - The refresh interval is `DEVICE_REGISTRY_REFRESH_MS`, default 600000 (10 min). The isolated tests use 1000.
   - A refresh only queries Neon when the device sent an uplink in the last 10 minutes. This keeps Neon Free compute (100 CU-h/month) asleep while idle.
   - If the DB is unreachable, the last known registry applies. With no registry at all, the configured `DEVICE_ID` list applies, so checkout never depends on Neon.

Residual risk (document it, do not fix it here):
- downlinks `mode`, `display` and `command` remain unsigned;
- a holder of broker credentials can cause denial of service, but cannot create orders or fake an auth result.

## Files to Create / Modify

- Modify: `.env` (add `DEVICE_AUTH_SECRET`, never printed), `.env.example`
- Modify: `firmware/platformio.ini`, `firmware/src/config.h`, `firmware/src/inventory_codec.cpp`
- Create: `firmware/src/device_auth.h`, `firmware/src/device_auth.cpp`, `firmware/src/device_auth_mbedtls.cpp`
- Modify: `firmware/src/mqtt_link.h`, `firmware/src/mqtt_link.cpp`, `firmware/src/main.cpp`
- Create: `middleware/node-red/data/lib/device-auth.cjs`, `middleware/node-red/data/lib/device-registry.cjs`
- Modify: `middleware/node-red/data/lib/inventory-core.cjs` (`validateEvent`)
- Modify: `middleware/node-red/data/lib/bulk-orchestration.cjs` (`createRuntime`, `dispatch`)
- Modify: `middleware/node-red/data/settings.js`, `middleware/docker-compose.yml`, `middleware/node-red/data/flows.json`
- Modify: `tests/helpers/mqtt-client.mjs`, `tests/helpers/live-device.mjs`, `tests/helpers/bulk-fixtures.mjs`, `tests/helpers/isolated-stack.mjs`, `tests/middleware/middleware-mqtt.test.mjs`
- Create: `tests/helpers/device-signer.mjs`
- Create: `tests/unit/device-auth.test.mjs`, `tests/unit/firmware-device-auth.test.mjs`, `tests/middleware/device-auth.test.mjs`
- Create: `docs/decisions/device-auth.md`
- Modify: `docs/mqtt-topics.md`

## Tasks

### Task 5.1 — Create the shared secret
- **Steps:**
  1. Run:
     ```
     python3 -c "import secrets,re;p='.env';s=open(p).read();assert not re.search(r'(?m)^DEVICE_AUTH_SECRET=',s);open(p,'a').write(('' if s.endswith('\n') else '\n')+'DEVICE_AUTH_SECRET='+secrets.token_hex(32)+'\n');print('DEVICE_AUTH_SECRET added')"
     ```
  2. Append to `.env.example`:
     ```
     # 64 lowercase hex; shared by firmware build and Node-RED. Generate with: python3 -c "import secrets;print(secrets.token_hex(32))"
     DEVICE_AUTH_SECRET=
     # Registry refresh (ms); Neon is only queried while the device is active.
     DEVICE_REGISTRY_REFRESH_MS=600000
     ```
- **Verify:** `(. scripts/load-env.sh && python3 -c "import os,re;print('ok' if re.fullmatch(r'[0-9a-f]{64}',os.environ['DEVICE_AUTH_SECRET']) else 'bad')")` prints `ok`.

### Task 5.2 — Node-RED auth library and its unit tests (test first)
- **Target files:** `tests/unit/device-auth.test.mjs`, then `middleware/node-red/data/lib/device-auth.cjs`.
- **Exports (exact):**
  - `hmacHex(keyBufOrHex, text)`
  - `authMac(secretHex, p)`
  - `resultMac(secretHex, r)`
  - `deriveSessionKey(secretHex, p, serverNonce)`, which returns a Buffer
  - `signBody(keyBuf, bodyText)`, which returns the wire text
  - `canonicalOf(rawText)`, which returns `{ok, canonical, mac, reason}`
  - `verifyUplink(keyBuf, rawText)`, which returns `{ok, reason}`
  - `checkAuthRequest(p, {secretHex, allowed, isDisabled, nowS, seen})`, which returns `{ok, reason}`
  - `newNonce()`, which returns 16 lowercase hex characters
- **Steps:**
  1. Write the tests first. They cover:
     - **RFC 4231 test case 2:** key `"Jefe"`, data `"what do ya want for nothing?"`, expected `5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843`, checked through `hmacHex`;
     - a sign/verify round trip;
     - a raw text whose `mac` is not the last field, which fails with `bad-mac-position`;
     - one changed byte, which fails with `bad-mac`;
     - every reason in protocol step 2;
     - `resultMac` for PASS and for FAIL with `nonce:""`.
  2. Run `node --test tests/unit/device-auth.test.mjs`. It must fail (red).
  3. Implement the module with Node `crypto` only. Use `crypto.timingSafeEqual` for every MAC comparison. `seen` is a `Map(nonce → expiryMs)`, pruned on each call.
- **Verify:**
  - Red step: the command in step 2 exits non-zero. A pass at this point counts as a failure.
  - Green step: after the implementation, `node --test tests/unit/device-auth.test.mjs` exits 0 and prints `# fail 0`.

### Task 5.3 — Device registry
- **Target file:** `middleware/node-red/data/lib/device-registry.cjs`
- **Steps:**
  1. Implement `createRegistry({url, refreshMs, log})` returning `{isDisabled(deviceId) → boolean, touch(deviceId), close()}`.
  2. Create one `pg.Pool` lazily, with `connectionString: require('./db-writer.cjs').toPgUrl(url)`, `max: 1`. Register `pool.on('error', …)` immediately and log `DEVICE_REGISTRY_RETRY|reason=<code>`. Without this listener, Node-RED can crash.
  3. A timer (`unref`) runs every `refreshMs`. It queries `SELECT device_id, enabled FROM devices` **only if** `touch()` was called within the last 10 minutes, and keeps the last good map.
  4. Run one query at startup.
  5. With an empty URL, `isDisabled` always returns false.
- **Verify:** `node -e "const r=require('./middleware/node-red/data/lib/device-registry.cjs').createRegistry({url:''});console.log(r.isDisabled('checkout01'))"` prints `false`.

### Task 5.4 — Enforce auth in validation, runtime and flows
- **Target files:** `inventory-core.cjs`, `bulk-orchestration.cjs`, `settings.js`, `docker-compose.yml`, `flows.json`.
- **Steps:**
  1. **`inventory-core.cjs` `validateEvent(topic, p, allowedDeviceIds)`:**
     - append `'mac'` to the field lists of `inventory`, `rfid` and `sensor`, and to the online `status` list (not the LWT list);
     - after the existing exact-fields check, reject a `mac` that does not match `/^[0-9a-f]{64}$/` with `bad-mac-format`;
     - add the leaf `auth` with exact fields `schema, deviceId, bootId, connectionId, ts, nonce, mac`. Handle it right after the `bad-identity` check and **before** the `bad-clock` check, because auth has no `seq`/`ms`. Return `{ok:true,deviceId,leaf}` only if `schema===1`, `uint(ts)`, `/^[0-9a-f]{16}$/` matches `nonce` and `/^[0-9a-f]{64}$/` matches `mac`; otherwise return `reject('bad-request')`.
  2. **`bulk-orchestration.cjs` `createRuntime(options)`:**
     - accept `options.auth = {secretHex, registry}`. Throw `Error('auth secret required')` unless `secretHex` is 64 lowercase hex characters;
     - keep `authSessions = new Map()` (`deviceId → {bootId, connectionId, key, expiresAt}`), `seenNonces = new Map()`, `reauthSentAt = {}` and `badRequestSentAt = {}`.
  3. **`dispatch`, auth requests.** In the event branch (around line 172), when `leaf==='auth'`:
     - if `check.ok` is false and the topic device is in `allowed`: publish FAIL `bad-request` with `nonce:""`, at most once per 5 s per device;
     - if `check.ok`: call `options.auth.registry.touch(deviceId)` and run `checkAuthRequest`;
       - on PASS: store the session, and push `wire(deviceId,'auth_result',{schema:1,deviceId,bootId,connectionId,nonce,result:'PASS',serverNonce,expiresInS:86400,mac})`;
       - on FAIL: push the FAIL result with its `mac`.
     - Log `AUTH_PASS`, or `AUTH_FAIL` with `{reason}`. The Phase 4 `deviceEvent` persists both. Then skip all other event handling for this message.
  4. **`dispatch`, signed leaves.** Make this the **first statement** inside the `else {` block that handles valid events (around line 174), before the `lastSeen`/`statusDiagnostics` updates. It applies to `inventory`, `rfid`, `sensor`, and `status` when `p.online===true`:
     - require a session in `authSessions.get(deviceId)` that matches `p.bootId` and `p.connectionId` and has not expired;
     - require `verifyUplink(session.key, rawText)` to pass, where `rawText` is the original `msg.payload` (convert a `Buffer` with `toString('utf8')`);
     - otherwise log `REJECTED` with reason `unauthenticated` or `bad-mac`, apply protocol step 7, and skip the rest of the event;
     - on success, call `options.auth.registry.touch(deviceId)`.
  5. **`settings.js`:**
     - read `process.env.DEVICE_AUTH_SECRET`, and throw at startup unless it is 64 lowercase hex characters (the same pattern as the admin credentials);
     - pass `auth: {secretHex, registry: require('./lib/device-registry.cjs').createRegistry({url: process.env.NEON_DATABASE_URL, refreshMs: Number(process.env.DEVICE_REGISTRY_REFRESH_MS)||600000})}` to `createRuntime`, next to `persist`.
  6. **`docker-compose.yml`:** add `DEVICE_AUTH_SECRET: ${DEVICE_AUTH_SECRET:?DEVICE_AUTH_SECRET missing in .env}` and `DEVICE_REGISTRY_REFRESH_MS: ${DEVICE_REGISTRY_REFRESH_MS:-600000}`.
  7. **`flows.json`:** add one `mqtt in` node with id `mqtt_in_auth` on the "Canonical checkout" tab:
     - topic `smartcheckout/+/auth`, datatype `utf8`, QoS 1, broker `cfg_hivemq`;
     - copy the `wires` value of the existing node whose topic is `smartcheckout/+/inventory`.
- **Verify:** `npm run test:unit` exits 0. Integration and system tests may fail until Task 5.6; that is expected.

### Task 5.5 — Firmware signing and auth state machine
- **Target files:** `firmware/platformio.ini`, `firmware/src/config.h`, `firmware/src/device_auth.{h,cpp}`, `firmware/src/device_auth_mbedtls.cpp`, `firmware/src/mqtt_link.{h,cpp}`, `firmware/src/main.cpp`, `firmware/src/inventory_codec.cpp`
- **Steps:**
  1. **`platformio.ini`:** add `'-DDEVICE_AUTH_SECRET="${sysenv.DEVICE_AUTH_SECRET}"'` to `build_flags`.
  2. **`config.h`:** add an `#ifndef DEVICE_AUTH_SECRET` default `""`, plus `static_assert(sizeof(DEVICE_AUTH_SECRET) == 65, "DEVICE_AUTH_SECRET must be 64 hex chars");` and `constexpr const char *DEVICE_AUTH_SECRET_VALUE = DEVICE_AUTH_SECRET;` inside `AppConfig`.
  3. **`device_auth.h`:** declare
     - `bool hmacSha256(const uint8_t *key, size_t keyLen, const uint8_t *msg, size_t msgLen, uint8_t out[32]);`, implemented **only** in `device_auth_mbedtls.cpp` with `mbedtls/md.h` (`mbedtls_md_hmac` with `MBEDTLS_MD_SHA256`);
     - `bool hexToBytes(const char *hex, uint8_t *out, size_t outLen);`
     - `void bytesToHex(const uint8_t *in, size_t len, char *out);`
     - `bool authMacHex(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId, uint32_t ts, const char *nonce, char out[65]);`
     - `bool resultMacHex(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId, const char *nonce, const char *result, const char *tail, char out[65]);`
     - `bool deriveSessionKey(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId, const char *nonce, const char *serverNonce, uint8_t key[32]);`
     - `bool signBody(const uint8_t key[32], const char *body, char *wire, size_t wireCap);`. It returns false if `body` does not end with `}` or `wireCap < strlen(body) + 75`.
  4. **`device_auth.cpp`:** implement everything except `hmacSha256`. It must compile on the host with only `<cstdint>`, `<cstddef>`, `<cstring>` and `<cstdio>`, for the Task 5.7 test.
  5. **`inventory_codec.cpp`:** in the packet-size guard, reserve the 74 MAC bytes. Change `packet >= 1024` to `packet + 74 >= 1024`, and `size + 1 > capacity` to `size + 75 > capacity`.
  6. **`mqtt_link`:**
     - add the state `enum class AuthState { Idle, Pending, Ok, Failed }`, plus members `authState_`, `authNonce_[17]`, `sessionKey_[32]`, `secret_[32]` (filled once from `DEVICE_AUTH_SECRET_VALUE` in `begin`), `authDeadline_` and `authRetryAt_`;
     - in `attemptConnect()`, subscribe to the `auth_result` topic. Replace the final `publishStatus();` call with `startAuth();`, which builds the request with a random nonce from `esp_random()` and publishes it, unsigned by `K`, using `client_.publish`;
     - in `receive()`, handle `auth_result` per protocol steps 3 and 8. On a verified PASS: derive `K`, set `Ok`, print `AUTH_OK|`, call `publishStatus()`;
     - in `publishJson()`, when `leaf` is `inventory`, `rfid`, `sensor` or `status`:
       - if `authState_ != Ok`, return false without publishing;
       - otherwise sign into a local `char wire[AppConfig::MQTT_BUFFER_SIZE]` with `signBody`. If signing fails, print `TX_TOO_LARGE|leaf=<leaf>|` and return false;
     - in `loop()`, handle the auth timeout and retries. The periodic 20 s status only runs when `authState_ == Ok`;
     - `synchronized()` additionally requires `authState_ == Ok`;
     - every new connection resets `authState_` to `Idle`.
  7. **`main.cpp`:** on `AUTH_FAIL`, show `AUTH FAILED` / `CHECK DEVICE` on the LCD with the existing `showLocalMessage(line1, line2, holdMs)`. Expose a link callback or a getter from `mqtt_link` for this.
  8. Build: `(. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev)`.
- **Verify:**
  - The build exits 0, and its output contains `SUCCESS`.
  - `node --test tests/unit/firmware-inventory-codec.test.mjs` exits 0.

### Task 5.6 — Make the test helpers authenticate and sign
- **Steps:**
  1. **`tests/helpers/mqtt-client.mjs`:** add `publishRaw(topic, text)` to the returned client. It publishes `text` as-is (QoS 1, not retained). Keep `publish(topic, obj)` unchanged.
  2. **Create `tests/helpers/device-signer.mjs`.** Load `middleware/node-red/data/lib/device-auth.cjs` through `createRequire(import.meta.url)`. Export:
     - `signPayload(keyBuf, obj)`, which returns `signBody(keyBuf, JSON.stringify(obj))`;
     - `authRequest({deviceId, bootId, connectionId, secretHex, ts})`, which returns `{payload, nonce}`;
     - `sessionKeyFrom(secretHex, req, result)`.
  3. **`tests/helpers/isolated-stack.mjs`:**
     - generate a random 64-hex `DEVICE_AUTH_SECRET`;
     - pass it and `DEVICE_REGISTRY_REFRESH_MS=1000` to the Node-RED container through `variables`;
     - expose `TEST_DEVICE_AUTH_SECRET` in the returned `env`.
  4. **`tests/helpers/live-device.mjs`:**
     - right after `connectTester`, authenticate: publish `authRequest({…, ts: Math.floor(Date.now()/1000)})` to `${base}/auth`, `waitFor` the `${base}/auth_result` with `result==='PASS'`, and derive `key`;
     - change `ack`, `basket` and `confirm` to send `client.publishRaw(topic, signPayload(key, p))` instead of `client.publish(topic, p)`;
     - `confirm()` now returns `{payload: p, wire}`.
     - Every system test that uses `liveDevice` is then signed automatically: `tests/middleware/middleware-mqtt.test.mjs`, `tests/middleware/telegram-receipt.test.mjs`, `tests/dashboard/dashboard-browser.test.mjs` and `tests/middleware/db-persistence.test.mjs`.
  5. **`tests/middleware/middleware-mqtt.test.mjs` (around line 9):** the replay step must replay the **same signed text**. Change it to `await device.client.publishRaw(\`${device.base}/sensor\`, confirmed.wire)` and keep its assertion. It still tests replay (`REPLAY`/no second order), not `bad-mac`.
  6. **`tests/helpers/bulk-fixtures.mjs` `runtimeHarness`:**
     - pass `auth: {secretHex: TEST_SECRET, registry: {isDisabled: () => false, touch() {}}}` to `createRuntime`, where `TEST_SECRET` is exported as a fixed 64-hex constant;
     - wrap `mqtt(leaf, payload, retain)` like this:
       - for the signed leaves (`inventory`, `rfid`, `sensor`, and `status` with `online===true`), authenticate automatically on the first use of each `bootId`/`connectionId` pair. Dispatch an `auth` message with `ts = Math.floor(Date.now()/1000)` (the mocked clock), read `serverNonce` from the `auth_result` wire, and derive the key;
       - sign object payloads with `signPayload`;
       - accept an option `mqtt(leaf, payload, retain, {unsigned: true})` for negative tests;
       - leave string payloads unchanged; they are already raw.
     - With this wrapper, `tests/integration/bulk-orchestration.test.mjs` needs no edits.
- **Verify:** `npm run test:unit && npm run test:integration && npm run test:system` exits 0, and each suite prints `# fail 0`.

### Task 5.7 — New auth tests
- **Steps:**
  1. **`tests/unit/firmware-device-auth.test.mjs`:** follow the pattern of `tests/unit/firmware-inventory-codec.test.mjs`.
     - Compile `firmware/src/device_auth.cpp` together with a test-provided `hmacSha256` written with CommonCrypto (`#include <CommonCrypto/CommonHMAC.h>`, `CCHmac(kCCHmacAlgSHA256, key, keyLen, msg, msgLen, out)`).
     - Assert that `authMacHex`, `resultMacHex`, `deriveSessionKey` and `signBody` produce exactly the `device-auth.cjs` results for the same inputs.
     - Call `t.skip('CommonCrypto requires macOS')` when `process.platform !== 'darwin'`.
  2. **`tests/middleware/device-auth.test.mjs`** (system). Use `connectTester`, `publishRaw`, `device-signer.mjs` and `dbQuery`. Test cases:
     - PASS, then a signed checkout succeeds;
     - the `auth_result` `mac` verifies with `resultMac`;
     - a wrong secret gives FAIL `bad-mac`;
     - a replayed nonce gives FAIL `replayed-nonce`;
     - `ts` 120 s in the past gives FAIL `stale-ts`;
     - a malformed auth body gives FAIL `bad-request`;
     - a signed inventory with one byte changed is rejected, and no `cart` message changes within 3 s;
     - an unsigned inventory is rejected as `unauthenticated`, and an `auth_result` FAIL `reauth-required` is published;
     - **disabled device.** Wrap it in `try { … } finally { … }`:
       - `try`: run `dbQuery("UPDATE devices SET enabled=false WHERE device_id='checkout01'")`, publish one signed uplink so the registry is touched, wait 2.5 s, then auth gives FAIL `device-disabled`;
       - `finally`: always run `UPDATE … SET enabled=true`, then wait 2.5 s. This file shares the stack with the other system tests; leaving the device disabled breaks them.
     - `device_events` contains `AUTH_PASS` and `AUTH_FAIL` rows.
- **Verify:**
  - `node --test tests/unit/firmware-device-auth.test.mjs` exits 0.
  - `node scripts/test-system.mjs tests/middleware/device-auth.test.mjs` exits 0 and prints `# fail 0`.
  - `npm run test:system` exits 0. This proves the disabled-device test restores state for the other files.

### Task 5.8 — Docs, full suite, live check, commits
- **Steps:**
  1. Write `docs/decisions/device-auth.md` in Vietnamese, covering the "Why this design" and protocol sections, plus the residual risk.
  2. Update `docs/mqtt-topics.md`: add the `auth` and `auth_result` rows to the table, the `mac` rule, and the rejection reasons.
  3. Run `npm test`.
  4. Rebuild and restart: `./scripts/middleware.sh down && docker compose --env-file .env -f middleware/docker-compose.yml build && ./scripts/middleware.sh up`.
  5. Run `mkdir -p evidence/tmp && date -u +%Y-%m-%dT%H:%M:%SZ > evidence/tmp/t0`.
  6. User action: run the VS Code Wokwi demo steps 1–4 of `docs/demo-uniqlo.md`. Save the serial output to `evidence/w09-auth-serial.log`.
  7. Run, as one command:
     ```
     scripts/db.sh psql -c "select count(*) from orders where created_at >= '$(cat evidence/tmp/t0)'"
     ```
  8. First commit, code and tests:
     - `git add firmware/platformio.ini firmware/src middleware/node-red/data/lib middleware/node-red/data/settings.js middleware/node-red/data/flows.json middleware/docker-compose.yml tests .env.example`;
     - `bash scripts/secret-scan.sh`;
     - `git commit -m "feat(auth): sign device uplinks with per-session HMAC keys"`.
  9. Second commit, docs and evidence:
     - `git add docs/decisions/device-auth.md docs/mqtt-topics.md evidence/w09-auth-serial.log`;
     - `bash scripts/secret-scan.sh`;
     - `git commit -m "docs(auth): document signed device authentication"`.
- **Verify:**
  - Step 3 exits 0.
  - `grep -c 'AUTH_OK|' evidence/w09-auth-serial.log` prints a number ≥ 1.
  - `grep -c 'TX|inventory|.*cycle=2' evidence/w09-auth-serial.log` prints a number ≥ 1.
  - Step 7 prints a number ≥ 1. This server-side check proves the signed uplinks were accepted.
  - `scripts/db.sh psql -c "select count(*) from v_auth_events where event='AUTH_PASS'"` prints a number ≥ 1.
  - Both secret scans print `SECRET_SCAN_OK`.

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

## Review Follow-ups (kongming, 2026-10-17) — resolved in 7123efb (must-fix 1–2, rate limit per connection, early renewal, static wire buffer, secret parse check)

Go, with two must-fix items before merge:
1. **Firmware lockout:** `receiveAuthResult` accepts a nonce-less FAIL while already Ok. A forged malformed `auth` with the device's public bootId/connectionId makes the server sign a real `FAIL bad-request` (nonce ""), locking the device out for 10 s, repeatable. Fix: accept nonce-less `bad-request` only while Pending; for nonce-less `reauth-required` while Ok, call `startAuth()` immediately (no Failed state, no 10 s wait).
2. **Server signs unvalidated identity:** `authResult` signs any string bootId/connectionId on the bad-request path (`|` makes the MAC text ambiguous). Fix: if either fails `^[0-9A-F]{8}$`, log and send no reply.

Nice-to-have: rate-limit all FAIL replies through `failReply`, keyed by `deviceId|bootId|connectionId`; re-auth before `expiresInS`; make the 1 KB `wire` buffer static; check the `hexToBytes` result for the secret.
