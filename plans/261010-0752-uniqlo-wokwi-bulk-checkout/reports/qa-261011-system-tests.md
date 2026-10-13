# QA — bulk checkout, 2026-10-11

User authorized test creation and execution after the earlier compile-only handoff. Branch: `redesign/uniqlo-dayo`. No production business code was changed during this test task.

## Results

| Suite | Command | Passing tests |
| --- | --- | ---: |
| Unit, including production C++ serializer on host | `npm run test:unit` | 81 |
| Actual orchestration with isolated context and controlled time | `npm run test:integration` | 26 |
| Existing historical log-parser fixtures | `npm run test:e2e-assert` | 9 |
| Real Mosquitto + Node-RED + Chromium/HTTP/socket authentication | `npm run test:system` | 11 |
| Total | `npm test` | 127 |

Zero failures, cancellations, or skips in the final run. Historical parser fixtures are parser coverage, not firmware E2E evidence. Raw final TAP and coverage output accompany this report in `test-evidence/`.

Critical JavaScript coverage: **97.04% lines, 92.90% branches, 96.04% functions**. Inventory core has 100% lines / 92.83% branches; orchestration has 100% lines / 91.09% branches. `test:coverage` enforces 80% lines, branches, and functions. Metrics exclude Vue templates and C++ code, which have execution coverage through browser and native tests respectively, without instrumented percentages.

## Coverage matrix

| Feature and owner | Before | Added/current evidence | Level |
| --- | --- | --- | --- |
| Legacy cart/receipt formatting, checkout-core.cjs | Existing unit coverage | Existing assertions preserved; obsolete request acceptance replaced by current correlation contract | Unit |
| Catalog/registry integrity, inventory-core.cjs | No bulk suite | Five physical tags, four SKUs, duplicate SKU quantity, exact total, invalid catalog | Unit/integration |
| Inventory protocol and replay | No bulk suite | B01–B13 domain cases, bounded schema, partial/mismatched cycles, unknown EPC, stale identity, replay | Unit/integration |
| Mode/session/reset/expiry | No bulk suite | CAS, revision/epoch binding, empty/expired checkout, reconnect/LWT, presence deadlines, legacy timers | Unit/integration |
| Startup and retained floors, bulk-orchestration.cjs | No bulk suite | Rebase, broker settle, fail-closed catalog, retained guards, CAS conflict, order/receipt claims | Integration |
| Dashboard action authorization | HTTP/socket tests existed | Malformed/expired/stale/single-use tokens; fixed target mode tokens; current auth suite | Integration/system |
| Actual Node-RED flow and MQTT | Historical request-based suite | Five EPC aggregation, physical checkout, replay, unknown blocking, forged request rejection | System |
| Receipt path | Historical external Telegram test | Winning order logs exactly one RECEIPT_SKIPPED without Telegram API URL | System |
| Customer and operations templates | No browser suite | UI checkout → order ID, hidden EPC, unknown blocking, mobile overflow, explicit mode confirmation and restore | Chromium system |
| Firmware inventory_codec.cpp | Compile only | Compile/run actual C++ serializer, both cycles, empty basket, capacity/cycle/tag bounds, duplicate/null/lowercase EPC rejection | Native unit |
| ESP32 lifecycle and peripheral behavior | Compile only | Not executed by this suite | Pending Wokwi/hardware |

## Isolation and execution

System runner copies the production flows, settings, catalog, registry, and modules into a temporary user directory. Only the MQTT transport configuration and event-log path are replaced. It launches unique Docker containers/network, publishes loopback-only random ports, and generates a temporary Dashboard credential. Telegram is explicitly unconfigured. It does not read production `.env`, connect to HiveMQ, clear production carts, or send messages. System files run sequentially; browser restores BULK after its mode-change scenario. Cleanup removes only test resources.

Prerequisites: Node 24, npm dependencies, Docker, local image built with `docker build -t n18-node-red:local middleware/node-red`, `npx playwright install chromium`, a C++17 compiler, and PlatformIO's ArduinoJson dependency installed by the firmware build. Mosquitto uses image `eclipse-mosquitto:2.0.22`.

## Failures investigated and corrected

- Startup-floor integration fixture bootstrapped too early. Added explicit cold-start control; production code unchanged.
- Docker Desktop did not publish ports on an internal network. Dedicated test bridge now uses loopback port bindings, with no configured external service endpoints.
- Chromium binary was initially absent. Installed the version required by pinned Playwright 1.62.1.
- Receipt test expected the obsolete `telegram_not_configured` string. Confirmed actual receipt function contract and asserted `not_configured`.
- Initial browser scenario left LEGACY mode active for later files. Added explicit mode restoration; final full-suite run verifies independence of scenarios.
- Mutation check replaced duplicate-SKU quantity increment with assignment. The B01/B02 test failed as expected. Restored original source bytes immediately and reran the complete suite green. Expected-red mutation is recorded separately.

## Remaining limits

No Wokwi CLI simulation, real ESP32/RFID/IR timing, HiveMQ TLS/ACL outage exercise, real Telegram delivery, crash/power-loss durability, or measured hardware E2E latency is claimed. B14/B15 physical/live acceptance and manual visual sign-off remain open. Existing Wokwi YAML/shell runners target the historical protocol and are not part of `npm test`.
