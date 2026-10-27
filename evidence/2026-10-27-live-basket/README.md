# One-second pre-payment basket verification

PR: https://github.com/cena261/iot/pull/1. Base: `redesign/uniqlo-dayo`; feature branch: `feat/uniqlo-payment-experience`. Existing checkout work was pushed and PR created before adding this feature. Latest upstream teammate documents and SNTP retry fix are preserved.

ESP32 resamples the selected tags for the second initial cycle, then sends a fresh signed `inventory_check` every 1000 ms. Checks have an independent monotonic sequence and are bound to the active boot/connection/epoch/inventory session. Unchanged sets leave business revision, tokens, payment and original 120-second expiry unchanged. Changed sets cancel prepared/pending payment and atomically rebuild the cart using trusted catalog prices. Unknown and empty baskets cannot pay but can recover through subsequent checks.

Stale checks beyond 2500 ms cause abort at the next tick/control; a healthy device heartbeat cannot replace a basket observation. A successful simulation requires a new observation at/after the nominal resolve time. Sampling is periodic, so changes between readings are detected at a subsequent reading rather than instantly. Deploy firmware and Node-RED together: the old firmware lacks the required check stream.

## Browser evidence

- `01-removed-item.png`: prepared QR invalidated after removing one AIRism; 4 garments, 4 SKUs, 1,746,000 VND.
- `02-pending-cancelled.png`: removal during pending returns to review; no old order is created.
- `03-revised-receipt.png`: new card attempt successfully pays the revised 1,746,000-VND basket.

Captured from the running local Node-RED/MQTT preview at 1366×768. Chromium reported no page errors. The preview toolbar changes selected tags; the periodic signed device observation performs the update without another Place Basket. The same browser suite also covers restoring five items, empty/unknown recovery, QR/card success, retry, reload, offline cancellation and responsive layouts.

## Validation

Final available suite: **151 passed, 1 skipped, 0 failed** across 152 tests:

```text
node --test tests/unit/*.test.mjs tests/integration/*.test.mjs tests/dashboard/customer-template.test.mjs tests/dashboard/preview-checkout.test.mjs tests/dashboard/preview-live-device.test.mjs
```

Requires a host C++ compiler and the ArduinoJson dependency downloaded by PlatformIO. The skip is the pre-existing macOS-only CommonCrypto auth test. The black-box MQTT test helper was also run against the local broker and real customer UI, so existing Docker payment tests now use the approved QR/card flow instead of the obsolete direct Confirm checkout.

Final PlatformIO ESP32 build with dummy simulation credentials succeeded: RAM 48,264 / 327,680 bytes (14.7%), flash 963,505 / 1,310,720 bytes (73.5%). Firmware publishing regression compiles the actual `publishInventoryCheck` → `publishJson` definitions and production signer with a recording transport and deterministic platform HMAC primitive. It reproduced the missing signing route, then verified MAC append and no transmission on auth/signing failure. This tests routing and wire construction; the platform crypto primitive and hardware/network timing require separate device verification.

Fresh independent review found one important issue: the new firmware leaf was initially omitted from the existing signed-uplink predicate. It was fixed after the actual-publisher test failed, then the entire available suite and ESP32 build were rerun successfully. No critical or deferred minor findings.

The full `npm test` passed the available unit/integration stages before failing at the DB stage with `spawnSync docker ENOENT`. Docker system/DB/Telegram suites remain unverified on this host. The historical E2E assertion suite also has the previously identified missing `sample-serial.log` fixture. No production broker, database, Telegram or payment provider was contacted by the local verification; no Wokwi or physical hardware run is claimed.
