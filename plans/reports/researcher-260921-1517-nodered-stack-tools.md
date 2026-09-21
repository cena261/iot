# Node-RED Stack + Instructor Tool List — Research Report

Scope: Smart Checkout (topic 51, Nhóm 18/N18). Requirements source: `Huong_dan_de_tai_51_Smart_Checkout.md` and topic-51 row in the workbook dump (Middleware = Node-RED/equivalent + Product DB; Application = Web/Dashboard/Blynk/Home Assistant/Telegram/equivalent; grader accepts any framework, values architecture/logic/evidence). Planning input only, no files were changed.

## 1. Node-RED in Docker

**Image tag — correction to the task's assumption.** As of today, Docker Hub `nodered/node-red` is no longer pinned at 4.x as "current stable": `latest` now maps to **5.0.7** (Node-RED 5.x), pushed ~13 days ago; 4.x is still published and maintained as a parallel line (`4.1.15-22`, `4.1-debian`, etc.), pushed ~12 days ago. [hub.docker.com/r/nodered/node-red/tags](https://hub.docker.com/r/nodered/node-red/tags) [Node-RED release notes/Wikipedia confirm 5.0.4 shipped 2026-07-30] For a student project needing maximum node-compatibility and forum answers, **pin `nodered/node-red:4.1.15-22`** (or the 4.1 line) rather than tracking `latest`/5.x — safer, still receiving patches, and every existing Node-RED tutorial/forum answer targets 4.x. Unverified: exact reason FlowFuse/Node-RED core jumped to 5.x this fast; not investigated further (out of scope).

**docker-compose with mounted /data:**
```yaml
services:
  node-red:
    image: nodered/node-red:4.1.15-22
    environment:
      - TZ=Asia/Saigon
      - NODE_RED_CREDENTIAL_SECRET=${NODE_RED_CREDENTIAL_SECRET}
      - MQTT_USER=${MQTT_USER}
      - MQTT_PASS=${MQTT_PASS}
    ports:
      - "1880:1880"
    volumes:
      - ./data:/data
```
Base compose/run pattern confirmed at [nodered.org/docs/getting-started/docker](https://nodered.org/docs/getting-started/docker) (official docs show `-v node_red_data:/data` and a compose example equivalent to the above).

**Pre-installing nodes via package.json / custom Dockerfile:** put a `package.json` with dependencies (e.g. `node-red-contrib-telegrambot`) in `/data`, either as a plain host-mounted file (Node-RED runs `npm install` in `/data` on start when using bind-mount + no lockfile conflicts) or via a build-time Dockerfile:
```dockerfile
FROM nodered/node-red:4.1.15-22
WORKDIR /data
COPY package.json /data
RUN npm install --no-update-notifier --no-fund --only=production
```
Source: official docker docs + `node-red-docker` repo custom-build README. [nodered.org/docs/getting-started/docker](https://nodered.org/docs/getting-started/docker), [github.com/node-red/node-red-docker/blob/master/docker-custom/README.md](https://github.com/node-red/node-red-docker/blob/master/docker-custom/README.md)

**Committing flows.json + credentials safely:**
- `flows_cred.json` is encrypted automatically. Set a fixed `credentialSecret` string in `settings.js` (or via env var `credentialSecret: process.env.NODE_RED_CREDENTIAL_SECRET`) so the file is portable across machines/CI; if you don't set one, Node-RED generates a random key per instance and the committed `flows_cred.json` becomes undecryptable elsewhere. **Once set, never change it** — changing it orphans the existing `flows_cred.json`. Source: [Node-RED wiki — Design: Encryption of credentials](https://github.com/node-red/node-red/wiki/Design:-Encryption-of-credentials), [Node-RED docker docs](https://nodered.org/docs/getting-started/docker).
- For MQTT broker credentials specifically, use `${MQTT_USER}` / `${MQTT_PASS}` style env-var substitution in the mqtt-broker config node fields (Node-RED settings/config nodes support `env` var syntax in recent 3.x/4.x). Commit `flows.json` (safe, no secrets) and `flows_cred.json` (safe, encrypted with the shared `credentialSecret`) to git; keep the actual `credentialSecret` value itself, and `MQTT_USER`/`MQTT_PASS`, only in a gitignored `.env`.

**settings.js adminAuth (basic):**
```js
adminAuth: {
  type: "credentials",
  users: [{ username: "admin", password: "$2a$08$...bcrypt-hash...", permissions: "*" }]
}
```
Password must be a bcrypt hash generated with `node-red-admin hash-pw`, not a plaintext string. The older `httpAdminAuth` (HTTP basic auth) is deprecated — do not use it. Source: [nodered.org/docs/user-guide/runtime/securing-node-red](https://nodered.org/docs/user-guide/runtime/securing-node-red).

**File-based context store to persist cart/orders across restart:**
```js
contextStorage: { default: { module: "localfilesystem" } }
```
Stores context under `~/.node-red/context/` (i.e. `/data/context/` in the container), one file per flow/global scope, flushed to disk every 30s by default (`flushInterval` configurable). This is a good fit for the cart/order-log persistence requirement without adding a real database. Source: [nodered.org/docs/api/context/store/localfilesystem](https://nodered.org/docs/api/context/store/localfilesystem), [nodered.org/docs/user-guide/context](https://nodered.org/docs/user-guide/context). Caveat found in the Node-RED issue tracker: the localfilesystem store does not persist native `Map`/`Set` objects — keep cart state as plain objects/arrays, not Map/Set. [github.com/node-red/node-red/issues/3554](https://github.com/node-red/node-red/issues/3554)

## 2. Dashboard

`node-red-dashboard` (1.x, Angular-based) is **formally deprecated** since 2024-06-27; its npm metadata literally carries a `deprecated` field pointing to `@flowfuse/node-red-dashboard` or `node-red-contrib-uibuilder` as replacements (verified via `npm registry` API, latest 1.x = 3.6.6). [npmjs.com/package/node-red-dashboard](https://www.npmjs.com/package/node-red-dashboard), [FlowFuse blog — Dashboard 1 deprecated](https://flowfuse.com/blog/2024/06/dashboard-1-deprecated/)

`@flowfuse/node-red-dashboard` (Dashboard 2.0) is the actively maintained successor — current published version **1.31.0** (verified via npm registry, published 2026-08-27), `engines.node >= 14`. [npmjs.com/package/@flowfuse/node-red-dashboard](https://www.npmjs.com/package/@flowfuse/node-red-dashboard), [dashboard.flowfuse.com](https://dashboard.flowfuse.com/) **Recommendation: use `@flowfuse/node-red-dashboard`, not the 1.x package** — it is the one actually being developed, and pulling in a deprecated package for a graded project is a needless risk.

Relevant widgets: `ui-table` (cart grid), `ui-text` (total/status text), `ui-button` (Checkout/Clear), `ui-notification` / `ui-toast` (alerts), `ui-template` (custom HTML if needed). Default UI path is `/dashboard` (Dashboard 2.0 keeps this convention). `ui-table` example: it consumes `msg.payload` as an **array of flat objects**, one object per row, same keys per object become column headers — e.g. `[{name:"Coca Cola", qty:2, price:10000, subtotal:20000}, ...]`; send `[]` to clear the table. Source: [dashboard.flowfuse.com/nodes/widgets/ui-table.html](https://dashboard.flowfuse.com/nodes/widgets/ui-table.html), [FlowFuse blog — Exploring Dashboard 2.0 widgets](https://flowfuse.com/blog/2024/05/exploring-node-red-dashboard-2-widgets/).

## 3. Telegram (optional, main-branch only per your scope doc)

`node-red-contrib-telegrambot` current version **19.0.3** (verified npm registry, published 2026-09-12); package README states it requires **Node.js >= 22.19** — check this against your Node-RED container's bundled Node runtime before adding it, since older 4.1.x images may ship an older Node (unverified exact Node version baked into `nodered/node-red:4.1.15-22`; worth a quick `docker exec ... node -v` check before committing to this node). [npmjs.com/package/node-red-contrib-telegrambot](https://www.npmjs.com/package/node-red-contrib-telegrambot), [github.com/windkh/node-red-contrib-telegrambot](https://github.com/windkh/node-red-contrib-telegrambot)

BotFather setup: message `@BotFather` → `/newbot` → follow prompts → copy the issued token → send the bot a `/start` message from your account to open a chat → fetch your `chat_id` via `curl "https://api.telegram.org/bot<TOKEN>/getUpdates"`. Source: [flowfuse.com/docs/node-red/notification/telegram/](https://flowfuse.com/docs/node-red/notification/telegram/), general BotFather docs cross-referenced in search results.

Alternative with fewer deps: a plain **HTTP Request node** to `https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<ID>&text=<message>` (GET or POST). No extra npm package, no extra node-type surface to explain in the report, and avoids the Node.js-version constraint above. Given this is an optional feature on a side branch, **HTTP Request node is the simpler choice for a 3-person team already juggling ESP32 + MQTT + Node-RED + Dashboard** — one fewer moving part to install/version/document. Source: [Node-RED forum — telegram bot question with http POST](https://discourse.nodered.org/t/a-telegram-bot-question-with-http-post/4608).

Bot token security: never hardcode in a flow node's config; put it in `.env` and reference it. Node-RED's Function/Http Request nodes can read `process.env.TELEGRAM_TOKEN` if `settings.js` has `functionGlobalContext` or if you build the URL inside a Function node using `env.get("TELEGRAM_TOKEN")` (Node-RED 1.3+ built-in `env` global for flow/function nodes). Treat it like the MQTT credentials: env var + gitignored `.env`, not committed to `flows.json`.

## 4. Testing Node-RED flows

Two viable approaches, both real and documented:

- **`node-red-node-test-helper` + Mocha**: official framework, `helper.init(require.resolve('node-red'))`, then `helper.load(nodeDef, flow, credentials, callback)`, asserting on `msg` received by a Mock/Helper node. Convention: test files as `test/**/*_spec.js`, `npm test` → `mocha "test/**/*_spec.js"`. Must explicitly catch assertion errors and forward to `done()`, since Node-RED swallows in-flow exceptions — a bare failed `assert` inside a callback will just hang/timeout instead of failing loudly. Source: [github.com/node-red/node-red-node-test-helper](https://github.com/node-red/node-red-node-test-helper), [nodered.org test helper README](https://github.com/node-red/node-red-node-test-helper/blob/master/README.md).
- **Black-box via MQTT** using a local `eclipse-mosquitto:2` container: publish a UID to `smartcheckout/checkout01/rfid` from a test script, subscribe to `smartcheckout/checkout01/display`, assert the payload. Mosquitto 2.x defaults to loopback-only; you must supply a `mosquitto.conf` with `listener 1883` + `allow_anonymous true` (fine for a local, non-exposed test broker) and mount it at `/mosquitto/config/mosquitto.conf`. Source: [hub.docker.com/_/eclipse-mosquitto](https://hub.docker.com/_/eclipse-mosquitto), [Cedalo — Mosquitto Docker Configuration guide](https://www.cedalo.com/blog/mosquitto-docker-configuration-ultimate-guide), [DataCamp — Mosquitto Docker tutorial](https://www.datacamp.com/tutorial/mosquitto-docker).

**Which is simpler/more robust for this team:** the **MQTT black-box approach** is the better fit here, for three concrete reasons specific to this project, not a generic preference. (1) The rubric explicitly rewards demonstrating the uplink/downlink MQTT contract and the automation rules end-to-end (Rule 1–4) — a black-box MQTT test literally exercises the same path the grader will watch in the demo, doubling as demo-rehearsal material. (2) `node-red-node-test-helper` requires wrapping each piece of logic as an isolated testable node/subflow with mocked config nodes, which adds real complexity when most of the business logic here likely sits inline in Function nodes and linked flows rather than as a custom packaged node — the test-helper API is designed for people authoring publishable node modules, not consumer flows. (3) The team already has a local Mosquitto-capable Docker setup as fallback per the instructor's proposed stack; reusing that for a disposable test broker costs nothing extra. Trade-off to disclose: MQTT black-box tests are integration-level (need Node-RED + broker both running) and can't isolate a single Function node's pure logic as tightly as a unit test can — acceptable for a project this size where the deliverable is the working flow, not a reusable node package.

## 5. Instructor tool list — evaluation for Smart Checkout

**Node-RED ([nodered.org](https://nodered.org)) — Use.** It is the explicit "Middleware" choice in both the topic-51 guide and the workbook row, already the stated architecture ("Node-RED là bộ não chính"), and is what sections 1–4 above are built around. No alternative changes the grading story; switching away would mean re-deriving Product DB, cart, rules, and dashboard elsewhere for zero rubric benefit.

**Blynk ([blynk.io](https://blynk.io)) — Skip.** Blynk's current free tier is capped at 5 devices / 20 datastreams per template (verified via Blynk's own limits doc + community posts, updated 2026-06-02) — technically enough for 5 SKUs, but Blynk's mental model is device-telemetry dashboards with widget-bound datastreams, not a stateful cart/order engine with duplicate-scan filtering and multi-step checkout logic. Building that logic would mean writing it in Blynk's more limited automation layer instead of Node-RED's Function nodes, working against the architecture the guide already prescribes. [docs.blynk.io/en/blynk.console/limits](https://docs.blynk.io/en/blynk.console/limits)

**Wokwi ([wokwi.com](https://wokwi.com)) — Use.** Already the mandated simulator per both source docs ("Mô phỏng: Wokwi", "BẮT BUỘC dùng Wokwi..."). Confirmed to support ESP32 Wi-Fi + MQTT simulation and RFID-RC522 component simulation as of 2026, matching this project's exact sensing needs. [wokwi.com/esp32](https://wokwi.com/esp32), example RFID+MQTT Wokwi projects found in search. This is Layer 1 (Sensing/Physical), not a middleware/application choice — no conflict with the rest of the stack.

**Adafruit IO ([io.adafruit.com](https://io.adafruit.com)) — Skip.** Free tier throttles to 30 data points/minute across MQTT+HTTP combined (verified, 2026 rate-limit docs) — workable for slow RFID scans but adds a second cloud MQTT-ish service on top of HiveMQ Cloud for no architectural gain, since Node-RED already owns the dashboard and business logic. Its value proposition (quick feed-based dashboards without a middleware) is redundant once Node-RED + Dashboard 2.0 are already in the stack; it would only make sense as a *replacement* for Node-RED's dashboard, which the guide has already ruled out. [Adafruit IO rate-limit sources found in search — treat the specific "30/min" figure as reasonably well-corroborated but not fetched from the primary Adafruit docs page directly; verify against io.adafruit.com/api/docs if adopted]

**Home Assistant ([home-assistant.io](https://home-assistant.io)) — Skip.** HA is built around a home-automation entity/automation model (Entities/Helpers/Scripts/Events tabs) and is heavier to stand up than a single Node-RED container for a project whose real requirement is a cart/order/checkout state machine, not smart-home device orchestration. Community sources consistently describe Node-RED as the better fit specifically when "logic becomes complex" and workflows benefit from visual node-based organization — which is this project's actual shape. Adding HA on top of Node-RED would be two middleware layers for one job. [xda-developers — Node-RED replaced my HA automations](https://www.xda-developers.com/node-red-has-replaced-my-complex-home-assistant-automations/), [thesmarthomebook.com — Node-RED with HA guide](https://www.thesmarthomebook.com/2020/12/09/the-beginners-guide-to-node-red-with-home-assistant-part-1-mqtt/)

**Mosquitto ([mosquitto.org](https://mosquitto.org)) — Optional (test/dev role only).** Not needed as the production broker — the guide and workbook both specify HiveMQ Cloud for the live demo path. Its correct role here is exactly what section 4 uses it for: a disposable local broker (`eclipse-mosquitto:2` in Docker, `allow_anonymous` for loopback testing) to run automated/offline MQTT black-box tests without touching the real HiveMQ Cloud credentials or quota. Keep it in the dev/test compose file only, not in the demo-path architecture diagram.

**HiveMQ ([hivemq.com](https://hivemq.com)) — Use.** Already the explicit broker choice in the environment description (TLS 8883, HiveMQ Cloud). Its Serverless free tier (100 connections, 10 GB/month traffic, 3-day retention, 5 MB message cap — verified 2026 pricing) comfortably covers one ESP32 + one Node-RED subscriber for a class demo. [hivemq.com/pricing](https://www.hivemq.com/pricing/) No reason to add a second broker for the live path; Mosquitto stays test-only per above.

## Unresolved questions

- Exact Node.js version bundled inside `nodered/node-red:4.1.15-22` was not verified against `node-red-contrib-telegrambot`'s `>=22.19` requirement — run `docker exec <container> node -v` before adding that node if the team picks the contrib-node route over the plain HTTP Request node.
- The "30 data points/minute" Adafruit IO figure came from secondary sources in this pass, not a direct fetch of `io.adafruit.com/api/docs`; low-stakes since the verdict is Skip regardless, but flag if anyone revisits Adafruit IO.
- Whether `settings.js` env-var substitution (`${MQTT_USER}`) inside an mqtt-broker *config node's* UI fields is supported natively in Node-RED 4.1.x specifically (vs. only inside `settings.js`/Function-node `env.get()`) was not independently re-verified beyond the general env-var pattern found in docker docs — confirm by testing once the flow is built, since config-node field env substitution has had version-dependent behavior historically.

Status: DONE
Summary: All five research areas were sourced with URLs and cross-checked against npm registry / Docker Hub live data; the instructor's tool list is ranked Use (Node-RED, Wokwi, HiveMQ), Optional (Mosquitto, test-only), Skip (Blynk, Adafruit IO, Home Assistant) with project-specific reasoning tied to the existing four-layer architecture.
Concerns/Blockers: The task brief assumed `nodered/node-red:4.x` is "current stable" — Docker Hub now serves 5.0.7 as `latest`; recommend explicitly pinning `nodered/node-red:4.1.15-22` rather than `latest` to avoid an unplanned major-version jump mid-project. See "Unresolved questions" for two low-risk items worth a quick live check before implementation.
