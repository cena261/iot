---
title: Researcher — Wokwi ESP32 to HiveMQ Cloud MQTT (planning input)
date: 2026-09-21
---

# Researcher: Wokwi + HiveMQ Cloud MQTT facts

Planning input only. No project files modified. Existing W3 code (`/Users/cena/Documents/IoT`) uses PlatformIO 6.2.0, `espressif32@7.0.1` (Arduino core 2.x), `wokwi-cli` 0.27.1, `scripts/wokwi.sh` reading the CLI token from Keychain (`WOKWI_CLI_TOKEN`), and a `[wokwi]`-only `wokwi.toml` (no `[net]` section today).

## 1. Wokwi networking

- **SSID/auth**: open network `"Wokwi-GUEST"`, no password, BSSID `42:13:37:55:aa:01`, channel 6. Confirmed on the official guide: [ESP32 WiFi Networking — Wokwi Docs](https://docs.wokwi.com/guides/esp32-wifi).
- **Stack depth**: Wokwi simulates the full network stack from 802.11 MAC up through IP/TCP/UDP/DNS/HTTP/MQTT/CoAP — this is why plain `WiFi.begin("Wokwi-GUEST")` + PubSubClient works without any special shim. Source: DeepWiki summary citing wokwi-docs, cross-checked against the WiFi guide above — [IoT Gateway and Network Forwarding | DeepWiki](https://deepwiki.com/wokwi/wokwi-docs/5.2-iot-gateway-and-network-forwarding).
- **Public vs Private gateway** (from the same WiFi guide):
  | | Public Gateway (default) | Private Gateway (`wokwigw`) |
  |---|---|---|
  | Cost | Free, all plans | **Paid plan required** (Wokwi Club/Hobby+/Pro) — [wokwi.com/pricing](https://wokwi.com/pricing) |
  | Location | Wokwi cloud | Runs on your machine |
  | Outgoing conns | Yes | Yes |
  | Incoming conns | No | Yes |
  | Monitoring | Traffic monitored for security — avoid sensitive data | Not monitored |
  | IP | Simulated device gets `10.10.0.2` | `10.13.37.2`; your machine reachable from sim as `host.wokwi.internal` |
- **CLI/VS Code support**: both the CLI and the VS Code extension use the same `wokwi.toml`/`diagram.json` project files, and the VS Code extension additionally bundles a Private Gateway build ("Wokwi for VS Code includes a bundled version of the Wokwi Private IoT Gateway... With a Wokwi Hobby+ or Pro plan, you can add custom WiFi access points") — [Wokwi CLI Installation](https://docs.wokwi.com/wokwi-ci/cli-installation) (for the CLI/VS Code parity claim) and search-result text sourced from the WiFi guide page above for the bundled-gateway claim. **Unverified**: I could not confirm from primary docs whether the bundled gateway inside the VS Code extension works without a paid subscription — the pricing page explicitly gates the private gateway behind a paid plan, so treat "free in VS Code" as unconfirmed; assume paid-only unless you test it.
- **Protocols**: TCP and UDP supported; **ICMP/ping is not supported**; HTTPS and SNTP/NTP work. Source: [ESP32 WiFi Networking — Wokwi Docs](https://docs.wokwi.com/guides/esp32-wifi).
- **Latency/limits**: no quantified latency numbers published in the docs I could reach; only qualitative "public = slower/monitored, private = faster/stable." Treat as **unverified** for hard numbers — budget generous timeouts (see §4) rather than relying on a specific ms figure.
- **CLI simulation quota**: one search result states the Wokwi free plan gives "50 minutes of CI/CD simulation execution per month" (from [Wokwi Plan and Pricing](https://wokwi.com/pricing) via search summary, not independently re-fetched) — **unverified, re-check the pricing page directly before relying on it** for repeated CI runs.
- **Recommendation for this project**: use the free public gateway (`Wokwi-GUEST`, no `[net]` block needed in `wokwi.toml`) — it's sufficient for outbound TLS MQTT to HiveMQ Cloud and matches the course's free-tier constraint; do not add the private gateway unless a paid plan is already in hand.

## 2. TLS MQTT to HiveMQ Cloud from the simulated ESP32

- **Feasibility confirmed**: multiple public Wokwi projects demonstrate `WiFi.h` + `WiFiClientSecure.h` + `PubSubClient.h` connecting to `*.hivemq.cloud` on port 8883 with a `PROGMEM` root CA string, e.g. [Wokwi project "mqtt hivemq 8883"](https://wokwi.com/projects/412959476396004353) and [TLS/SSL MQTT example](https://wokwi.com/projects/388969936039412737). These are community projects, not official docs — treat as pattern evidence, not a guarantee, but the pattern is consistent across ≥3 independent projects.
- **Root CA**: HiveMQ Cloud serves Let's Encrypt certificates; the required root is **ISRG Root X1** (Let's Encrypt's current root, not the deprecated DST Root CA X3). Load it with `WiFiClientSecure::setCACert(isrg_root_x1_pem)`. Sources: [Let's Encrypt — Chains of Trust](https://letsencrypt.org/certificates/), [Let's Encrypt — Certificate Compatibility](https://letsencrypt.org/docs/certificate-compatibility/), corroborated by HiveMQ community threads, e.g. [Configuring TLS encryption — HiveMQ forum](https://community.hivemq.com/t/configuring-tls-encryption/3297/2). Pull the current PEM directly from `https://letsencrypt.org/certs/isrgrootx1.pem` at implementation time rather than hardcoding a copy from a search result.
- **`setInsecure()` alternative**: exists on `WiFiClientSecure` and skips certificate validation entirely — connection stays encrypted but has no protection against impersonation/MITM; ESP32's `WiFiClientSecure` also does not check cert `notBefore`/`notAfter` dates. Acceptable only for quick local smoke tests, not for the graded submission. Source: search-summarized from Espressif/community issue threads, e.g. [arduino-esp32 issue #4992](https://github.com/espressif/arduino-esp32/issues/4992) and general WiFiClientSecure documentation for ESP32; **recommend `setCACert(ISRG Root X1)` for the deliverable**, `setInsecure()` only for a throwaway connectivity smoke test.
- **Time/SNTP requirement**: TLS certificate validation needs a roughly-correct wall clock; the simulated ESP32 boots without RTC state, so call `configTime()`/`configTzTime()` against an NTP pool (e.g. `pool.ntp.org`, reachable since SNTP works per §1) **before** opening the TLS socket, or the handshake can fail on date checks. This is the standard pattern in ESP32 WiFiClientSecure examples; **partially unverified** — I did not find a Wokwi-specific bug report proving this is mandatory in Wokwi specifically (vs. general ESP32 guidance), so budget time for this as a likely-needed step and confirm empirically in first import.
- **PubSubClient (2.8, matches user's stated toolchain) buffer size**: default `MQTT_MAX_PACKET_SIZE` is 128 bytes (payload+header), configurable by editing the library header or, in library versions that expose it, calling `client.setBufferSize(size)` (max `65536` since the parameter is `uint16_t`). Source: search-summarized from [PubSubClient API docs](http://pubsubclient.knolleary.net/api) and GitHub issue discussion, e.g. [knolleary/pubsubclient #501](https://github.com/knolleary/pubsubclient/issues/501). For this project's small JSON payloads (SKU/cart events), raise the buffer to something like 512 bytes via `setBufferSize()` rather than editing the vendored header, to keep `lib_deps` pinning simple.
- **ArduinoJson**: major version 7 is current; recent patch releases (7.2.x–7.4.x) exist per [ArduinoJson Releases](https://github.com/bblanchon/ArduinoJson/releases) and [ArduinoJson 7 Release Notes](https://arduinojson.org/v7/revisions/). Exact latest patch is a moving target — pin `bblanchon/ArduinoJson@^7` (or a specific patch confirmed against the Releases page at implementation time) rather than trusting a specific version number surfaced by search.
- **Recommended stack for this project**: `WiFiClientSecure` (bundled with `espressif32@7.0.1`/Arduino core 2.x) + `knolleary/PubSubClient@2.8` with `setBufferSize()` raised + `bblanchon/ArduinoJson@^7`. All three are compatible with Arduino-ESP32 2.x per the pattern seen in the Wokwi example projects above.

## 3. HiveMQ Cloud free tier ("Serverless") in 2026

- **Setup steps** (non-expert path), per [Getting Started with HiveMQ Cloud](https://docs.hivemq.com/hivemq-cloud/quick-start-guide.html):
  1. Go to hivemq.com, "Start Free," sign up (GitHub/Google/LinkedIn/email), verify email.
  2. Click "Create Serverless Cluster" — it deploys automatically within moments.
  3. Open "Manage Cluster" → **Access Management** tab → Edit Credentials → "Add Credentials" to create a per-client username/password pair; save it immediately (shown once).
  4. The **Overview** tab shows the cluster URL, TLS MQTT port (8883), WebSocket port (8884), and ready-to-copy TLS MQTT / TLS WebSocket URLs.
  5. Use the **Web Client** tab to test: enter credentials (or auto-generate test ones), Connect, subscribe to a topic, publish a message — no local tooling needed for a first smoke test.
- **Limits** (free/Serverless tier), consistently reported across the pricing page and a HiveMQ support-forum reply from a HiveMQ team member:
  - 100 concurrent MQTT device connections — [HiveMQ Pricing](https://www.hivemq.com/pricing/).
  - 10 GB data traffic per month — same source, corroborated in [HiveMQ Cloud Serverless vs Starter blog](https://www.hivemq.com/blog/hivemq-cloud-serverless-vs-starter-mqtt-iot-or-iiot/).
  - 5 MB max message size; ~3 days data retention — search-summarized, not re-verified against a primary HiveMQ doc page; treat these two numbers as **unverified pending a direct check of the console/limits page** at project setup time.
  - No documented messages-per-minute rate limit on the free tier: a HiveMQ team member ("Aaron") states there is no message-rate limitation, only the monthly data cap — [HiveMQ community forum thread](https://community.hivemq.com/t/any-limit-on-message-per-minute-hour-per-connection/2410).
  - Supports MQTT 3.1, 3.1.1, and 5.0; TLS/SSL required — [Getting Started with HiveMQ Cloud](https://docs.hivemq.com/hivemq-cloud/quick-start-guide.html).
- **Ports**: 8883 for TLS MQTT, 8884 for TLS WebSocket (WSS). **Plain unencrypted 1883 is not offered on Serverless** — every source (quick-start guide, pricing page, community threads) only ever lists TLS ports; I found no mention of a plain-1883 option on the free tier, so treat "1883 not available" as the working assumption, confirmed by absence across all sources checked.
- **Idle/inactivity cluster deletion**: **unresolved / unverified.** I could not find an official HiveMQ doc stating a specific inactivity-based auto-deletion policy for Serverless clusters (distinct from the *Starter* plan's 15-day free-trial expiry, which is a different, paid-tier trial — [HiveMQ Cloud Starter blog](https://www.hivemq.com/blog/introducing-hivemq-cloud-starter-unlimited-connections-on-the-cloud/)). Given a 10-week course, **verify this directly in the HiveMQ console** (or ask support) before relying on a cluster staying alive across the whole term; do not assume it persists untouched for 10 weeks without checking.
- **Credential model**: per-client username/password pairs created under Access Management; no anonymous auth. Matches the quick-start guide above.

## 4. Wokwi CLI automation scenarios (YAML)

- **Reference doc**: [Wokwi Automation Scenarios](https://docs.wokwi.com/wokwi-ci/automation-scenarios) — the page itself states the automation API "is not fully documented yet, and may change in the future," so cross-check against example projects when a control name is unclear.
- **Step types confirmed** (already used correctly in the existing `tests/checkout.test.yaml`):
  - `delay: <duration>` (e.g. `250ms`).
  - `wait-serial: '<substring>'` — waits for matching serial output.
  - `write-serial` — send text or a numeric byte array to the serial console.
  - `set-control: { part-id, control, value }` — drive a controllable part property.
  - `expect-pin: { part-id, pin, value }` — assert pin logic level.
  - `take-screenshot: { part-id, save-to, compare-with }` — capture/compare a part's rendering; needs `part-id` plus at least one of `save-to`/`compare-with`.
  - Touch gestures (`touch`, `touch-press`, `touch-move`, `touch-release`) exist for touchscreen parts — not relevant to this project.
- **Limits**: search summary reports a cap of **200 steps and 20 screenshots per run**, sourced from the same automation-scenarios doc page — **partially unverified**, I could not re-confirm the exact numbers via direct fetch (the WebFetch pass that returned step syntax did not surface this line); re-check the doc page directly if the scenario grows near that size. The existing `checkout.test.yaml` (≈60 steps, 1 screenshot) is well under any plausible cap.
- **`board-mfrc522` controls**: `card` (integer 0–5, selects a built-in preset) and `tagPresent` (`1` = present, `0` = remove). Documented at [board-mfrc522 RFID Reader — Wokwi Docs](https://docs.wokwi.com/parts/board-mfrc522), matches exactly what `tests/checkout.test.yaml` already does.
- **`wokwi-pir-motion-sensor`**: **confirmed to exist**, documented at [wokwi-pir-motion-sensor Reference — Wokwi Docs](https://docs.wokwi.com/parts/wokwi-pir-motion-sensor). Pins: `VCC`, `GND`, `OUT` (digital). Controllable attributes: `delayTime` (seconds `OUT` stays high, default 5), `inhibitTime` (seconds ignored after trigger, default 1.2), `retrigger` (set `"0"` to disable retriggering). Two conflicting descriptions of how to *trigger* it turned up in research:
  - The part-reference page (fetched directly) describes only a GUI popup ("Simulate Motion" click) and does not show a `set-control` trigger example.
  - A separate search summary claims a scenario syntax `set-control: { part-id: pir1, control: trigger, value: 1 }` to raise `OUT` programmatically.
  **This is unverified/conflicting** — the control name (`trigger` vs. something else) was not confirmed in the primary doc fetch. Before relying on this in a scenario, either test `control: trigger` empirically against CLI 0.27.1 or open the part in the web editor's control panel to read the exact control name, since the docs site itself admits the automation API isn't fully documented.
- **Timeout/CLI flags** (from [Wokwi CLI Usage](https://docs.wokwi.com/wokwi-ci/cli-usage)): default `--timeout` is 30 simulated seconds (auto-exit after); override with `--timeout <ms>`, and `--timeout-exit-code <n>` sets the exit code on timeout (default 42). Other relevant flags: `--scenario <path>`, `--expect-text`, `--fail-text`, `--serial-log-file`, `--elf`, `--diagram-file`, `--quiet`/`-q`. No version-specific notes for 0.27.x surfaced in the doc fetch — **unverified**, check `wokwi-cli` GitHub releases (https://github.com/wokwi/wokwi-cli/releases) for a 0.27.1 changelog entry if a specific behavior needs pinning down.
- **Combining a scenario with an external MQTT publisher/subscriber for E2E testing**: the CLI docs I could reach say nothing explicit about running external processes in parallel with a scenario run, and I found no worked example of `wokwi-cli --scenario ... & mosquitto_sub ...`-style orchestration in the sources checked. **This is the single biggest open question for the plan** (see Unresolved Questions). What is established: the simulated ESP32 does reach the real internet via the public gateway (§1), and HiveMQ Cloud is a real internet-reachable broker (§3), so nothing in the docs suggests it's *blocked* — but there is no documented, supported "wait for external MQTT ack" scenario step. The practical pattern (not officially documented, inferred from how CI wrappers work) would be: shell script starts `mosquitto_sub` in the background (or a Node/Python MQTT client) subscribed to the device's publish topic, then runs `wokwi-cli --scenario ...` in the foreground, then checks the subscriber's captured output — coordination and timing (network+TLS handshake latency to HiveMQ, on top of Wokwi's own gateway latency, which is unquantified per §1) has to be handled by the wrapper script, not by scenario YAML itself, since scenario `wait-serial` only observes the simulated device's serial port, not external MQTT traffic.

## 5. macOS Homebrew mosquitto clients for HiveMQ Cloud TLS

- **Install**: `brew install mosquitto` — [Homebrew Formulae: mosquitto](https://formulae.brew.sh/formula/mosquitto). Binaries include `mosquitto_pub`, `mosquitto_sub`, `mosquitto_passwd`, etc. On Apple Silicon, installs under `/opt/homebrew` (e.g. `/opt/homebrew/bin/mosquitto_pub`); on Intel Macs, under `/usr/local`. Per the earlier scout report, this machine does not have mosquitto installed yet.
- **TLS example commands** (general Eclipse Mosquitto usage, corroborated by a HiveMQ-specific community thread):
  ```sh
  mosquitto_sub -h <cluster-id>.s1.eu.hivemq.cloud -p 8883 \
    -u "<username>" -P "<password>" \
    --capath /etc/ssl/certs/ \
    -t "checkout/events" -v

  mosquitto_pub -h <cluster-id>.s1.eu.hivemq.cloud -p 8883 \
    -u "<username>" -P "<password>" \
    --capath /etc/ssl/certs/ \
    -t "checkout/events" -m '{"sku":"SP001","total":10000}'
  ```
  Sources: [mosquitto_pub man page](https://mosquitto.org/man/mosquitto_pub-1.html), [mosquitto_sub man page](https://mosquitto.org/man/mosquitto_sub-1.html), a paho-dev mailing-list thread specifically about HiveMQ TLS + mosquitto clients ([Eclipse paho-dev list](https://www.eclipse.org/lists/paho-dev/msg04689.html)).
- **macOS caveat on `--capath`**: `/etc/ssl/certs/` is a Linux convention; on macOS this path is typically empty/absent. **Recommend `--cafile` with an explicit PEM instead of `--capath` on macOS** — download `https://letsencrypt.org/certs/isrgrootx1.pem` and pass `--cafile isrgrootx1.pem`, or use Homebrew's OpenSSL CA bundle (`brew --prefix openssl`)`/cert.pem` if present. This substitution is my inference from the general `--capath` requirements (must be `.crt`-suffixed files, needs `openssl rehash`, per the mosquitto man page) combined with the fact that macOS doesn't ship a Linux-style `/etc/ssl/certs/` directory — **verify path exists locally before scripting it into a repeatable test**.
- Port 8883 auto-enables TLS in mosquitto clients when no other cert option forces plaintext — [mosquitto_pub man page](https://mosquitto.org/man/mosquitto_pub-1.html).

## Unresolved questions

1. Does Wokwi CLI 0.27.1 support running an external process (mosquitto_sub/Node script) concurrently with `--scenario` in a way that's documented/supported, or is this purely a shell-orchestration pattern the plan has to build itself? (§4 — biggest gap.)
2. Is the Private IoT Gateway bundled with the VS Code extension usable without a paid Wokwi plan, or does it still require Hobby+/Pro/Club even inside VS Code? (§1.)
3. Does HiveMQ Cloud Serverless silently delete/suspend a cluster after some period of inactivity, and if so after how many days — relevant given the course runs 10 weeks? (§3 — check the HiveMQ console directly or ask support.)
4. Confirm the exact `wokwi-pir-motion-sensor` scenario `control` name for programmatic triggering (`trigger` vs. something else) against a live CLI 0.27.1 run before writing a scenario that depends on it. (§4 — only relevant if the plan adds a PIR sensor; current diagram.json has none.)
5. Confirm current exact patch versions to pin (`PubSubClient`, `ArduinoJson@7.x`) against their release pages at implementation time rather than trusting the version numbers surfaced by search in this report.
6. Confirm HiveMQ Serverless free-tier message-size (5 MB) and retention (3 days) figures against the live console/docs — sourced only from a secondary search summary here, not a primary HiveMQ doc page.

Status: DONE_WITH_CONCERNS
Summary: All five questions answered with sourced facts for planning a Wokwi-to-HiveMQ-Cloud MQTT demo; core path (Wokwi-GUEST → public gateway → TLS 8883 → HiveMQ Cloud Serverless with ISRG Root X1) is well-evidenced across official docs and community examples, but CLI+external-publisher E2E orchestration, HiveMQ idle-cluster deletion policy, and the PIR scenario control name remain unverified and are flagged above.
Concerns/Blockers: Six unresolved items listed above should be spot-checked (mostly quick doc/console lookups, one live CLI test) before the plan locks in scenario/test design or assumes a 10-week-stable HiveMQ cluster.
