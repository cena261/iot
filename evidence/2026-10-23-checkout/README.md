# Local simulated checkout verification

Branch: `feat/uniqlo-payment-experience`, based on `redesign/uniqlo-dayo`.

Actual Node-RED 4.1.15 + Dashboard 1.31.0, local Aedes MQTT broker, HMAC-authenticated simulated device, Playwright Chromium. No production broker, DB, Telegram or payment provider used. Screenshots show a five-garment/four-SKU basket totaling 1,995,000 VND. QR contains demo text only.

- `01-welcome.png`: basket placement and four-step journey, 1366×768 viewport.
- `02-review.png`: recognized garments, quantities, server total and continue action.
- `03-qr.png`: prepared QR simulation and order summary.
- `04-mobile-qr.png`: same journey at 390×844, full page.
- `05-receipt.png`: successful simulated receipt and finish action.

Available local suite: **139 passed, 1 skipped, 0 failed** across 140 tests. Command: `node --test tests/unit/*.test.mjs tests/integration/*.test.mjs tests/dashboard/customer-template.test.mjs tests/dashboard/preview-checkout.test.mjs` with host C++ compiler and PlatformIO ArduinoJson available. The skip is the existing macOS-only CommonCrypto firmware auth host test.

Browser coverage includes QR/card success, no order at selection, reload while pending, failure/retry, unknown EPC, physical Confirm, disconnect during pending, and no horizontal overflow at 1366×768, 1024×768 and 390×844. QR geometry is checked through the real Dashboard HTML parser. Runtime regressions cover duplicate tabs, stale tokens, changed inventory/identity, LEGACY Confirm preserving receipt, and receipt finish/expiry releasing the completed LCD session. A host C++ regression covers persistent payment/receipt guidance, blocked readiness, early release and timer fallback.

PlatformIO ESP32 firmware compile succeeded using dummy local simulation values: RAM 48,248 / 327,680 bytes (14.7%), flash 962,481 / 1,310,720 bytes (73.4%). Wokwi/hardware LCD, LED and buzzer timing were not run.

The complete `npm test` remains blocked at `test:db` by `spawnSync docker ENOENT`; `test:system` is blocked by the same missing Docker executable. The historical `test:e2e-assert` is blocked by the baseline missing `tests/e2e/fixtures/sample-serial.log`. These checks are not claimed passing. Production DB/Telegram delivery and Docker deployment remain unverified here.

Final independent code review found two important receipt interaction issues; both were reproduced and fixed with regressions. No critical findings or deferred minor findings. Visual acceptance remains for the user to assess in the running preview.
