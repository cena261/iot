// Implementation of the device network layer: connect (Wi-Fi → NTP → TLS →
// MQTT), publish input events, validate and hand over incoming messages.
#include "mqtt_link.h"

#include <ArduinoJson.h>
#include <WiFi.h>
#include <time.h>

#include <cstring>

#include "ca_cert.h"
#include "config.h"
#include "inventory_codec.h"
#include <esp_system.h>

namespace {
constexpr uint32_t MIN_VALID_EPOCH = 1700000000UL;
constexpr uint32_t MAX_RETRY_MS = 5000;

bool isOneOf(const char *value, const char *const *allowed, size_t count) {
  if (value == nullptr) return false;
  for (size_t index = 0; index < count; ++index) {
    if (strcmp(value, allowed[index]) == 0) return true;
  }
  return false;
}

bool isDisplayText(const char *value) {
  if (value == nullptr) return false;
  while (*value != '\0') {
    const uint8_t character = static_cast<uint8_t>(*value);
    if (character < 0x20 || character > 0x7E || character == '|') {
      return false;
    }
    ++value;
  }
  return true;
}
}  // namespace

MqttLink *MqttLink::instance_ = nullptr;

// Configures the TLS/MQTT client and starts the Wi-Fi association. Nothing
// blocks here; the connection is made from loop().
void MqttLink::begin(CommandHandler commandHandler,
                     DisplayHandler displayHandler, ModeHandler modeHandler, LinkHandler linkHandler) {
  modeHandler_ = modeHandler; linkHandler_ = linkHandler;
  snprintf(bootId_, sizeof(bootId_), "%08lX", static_cast<unsigned long>(esp_random()));
  commandHandler_ = commandHandler;
  displayHandler_ = displayHandler;
  instance_ = this;

  tlsClient_.setCACert(ISRG_ROOT_X1);
  tlsClient_.setTimeout(AppConfig::TCP_CONNECT_TIMEOUT_S);
  tlsClient_.setHandshakeTimeout(AppConfig::TLS_HANDSHAKE_TIMEOUT_S);
  client_.setServer(AppConfig::MQTT_HOST_VALUE, AppConfig::MQTT_PORT);
  client_.setBufferSize(AppConfig::MQTT_BUFFER_SIZE);
  client_.setKeepAlive(AppConfig::MQTT_KEEPALIVE_SECONDS);
  client_.setSocketTimeout(AppConfig::MQTT_SOCKET_TIMEOUT_S);
  client_.setCallback(receiveThunk);

  WiFi.mode(WIFI_STA);
  WiFi.begin("Wokwi-GUEST", "", 6);
}

// Drives the link: keeps Wi-Fi/time ready, services MQTT, reconnects with a
// backoff, and reports a session that the broker or the network closed.
void MqttLink::loop() {
  serviceWifiAndTime();
  if (!wifiReady_ || !timeReady_) return;

  if (client_.connected()) {
    client_.loop();
    if (modeReceived_ && millis()-lastStatusAt_ >= 20000) publishStatus();
    if (dropRequested_) {
      dropRequested_ = false;
      linkUp_ = false;
      modeKnown_ = false;
      modeReceived_ = false;
      if (linkHandler_) linkHandler_();
      client_.disconnect();
      nextAttemptAt_ = millis();
    }
    return;
  }

  if (linkUp_) {
    // The broker or the network closed a working session.
    linkUp_ = false;
      modeKnown_ = false;
      modeReceived_ = false;
      if (linkHandler_) linkHandler_();
    Serial.printf("MQTT_DOWN|rc=%d|\n", client_.state());
    nextAttemptAt_ = millis();
  }

  if (static_cast<int32_t>(millis() - nextAttemptAt_) >= 0) attemptConnect();
}

// Wi-Fi association and SNTP. A wrong clock makes the TLS handshake fail, so
// MQTT is only attempted once the time is plausible.
void MqttLink::serviceWifiAndTime() {
  if (WiFi.status() != WL_CONNECTED) {
    if (wifiReady_) {
      wifiReady_ = false;
      timeReady_ = false;
      if (linkUp_) {
        linkUp_ = false;
      modeKnown_ = false;
      modeReceived_ = false;
      if (linkHandler_) linkHandler_();
        client_.disconnect();
        Serial.printf("MQTT_DOWN|rc=%d|\n", MQTT_CONNECTION_LOST);
      }
      lastWifiRetryAt_ = millis();
    } else if (millis() - lastWifiRetryAt_ >= AppConfig::WIFI_RETRY_MS) {
      lastWifiRetryAt_ = millis();
      WiFi.reconnect();
    }
    return;
  }

  if (!wifiReady_) {
    wifiReady_ = true;
    Serial.printf("WIFI_OK|ip=%s|\n", WiFi.localIP().toString().c_str());
    configTime(7 * 3600, 0, "pool.ntp.org");
  }

  if (!timeReady_ && time(nullptr) > MIN_VALID_EPOCH) {
    timeReady_ = true;
    Serial.println("NTP_OK|");
    nextAttemptAt_ = millis();
  }
}

// One blocking connect attempt (bounded by the timeouts in config.h): LWT on
// the retained `status` topic, then subscribe to `command` and `display`.
void MqttLink::attemptConnect() {
  char clientId[64];
  char statusTopic[96];
  char commandTopic[96];
  char displayTopic[96];
  char offlinePayload[192];
  char modeTopic[96];
  modeKnown_ = false;
      modeReceived_ = false;
  if (linkHandler_) linkHandler_();
  snprintf(connectionId_, sizeof(connectionId_), "%08lX", static_cast<unsigned long>(esp_random()));
  buildTopic(modeTopic, sizeof(modeTopic), "mode");
  snprintf(clientId, sizeof(clientId), "n18-%s", AppConfig::DEVICE_ID_VALUE);
  buildTopic(statusTopic, sizeof(statusTopic), "status");
  buildTopic(commandTopic, sizeof(commandTopic), "command");
  buildTopic(displayTopic, sizeof(displayTopic), "display");
  snprintf(offlinePayload, sizeof(offlinePayload),
           "{\"deviceId\":\"%s\",\"bootId\":\"%s\",\"connectionId\":\"%s\",\"online\":false}",
           AppConfig::DEVICE_ID_VALUE, bootId_, connectionId_);

  const bool connected = client_.connect(
      clientId, AppConfig::MQTT_USER_VALUE, AppConfig::MQTT_PASS_VALUE,
      statusTopic, 1, true, offlinePayload, true);
  if (!connected) {
    Serial.printf("MQTT_DOWN|rc=%d|\n", client_.state());
    scheduleRetry();
    return;
  }

  client_.subscribe(commandTopic, 1);
  client_.subscribe(displayTopic, 1);
  client_.subscribe(modeTopic, 1);
  if (connectedOnce_) ++reconnects_;
  connectedOnce_ = true;
  linkUp_ = true;
  connectedAt_ = millis();
  retryDelayMs_ = 1000;
  publishStatus();
  Serial.printf("MQTT_OK|reconnects=%lu|\n",
                static_cast<unsigned long>(reconnects_));
}

void MqttLink::scheduleRetry() {
  nextAttemptAt_ = millis() + retryDelayMs_;
  if (retryDelayMs_ < 2000) {
    retryDelayMs_ = 2000;
  } else {
    retryDelayMs_ = MAX_RETRY_MS;
  }
}

bool MqttLink::publishRfid(const char *uid, uint32_t sequence,
                           uint32_t inputMs) {
  JsonDocument document;
  document["deviceId"] = AppConfig::DEVICE_ID_VALUE;
  document["bootId"] = bootId_;
  document["connectionId"] = connectionId_;
  document["modeEpoch"] = modeEpoch_;
  document["uid"] = uid;
  document["seq"] = sequence;
  document["ms"] = inputMs;
  document["ts"] = static_cast<uint32_t>(time(nullptr));
  char payload[512];
  serializeJson(document, payload, sizeof(payload));
  return publishJson("rfid", payload, false);
}

bool MqttLink::publishSensor(const char *type, int value, uint32_t sequence,
                             uint32_t inputMs) {
  JsonDocument document;
  document["deviceId"] = AppConfig::DEVICE_ID_VALUE;
  document["bootId"] = bootId_;
  document["connectionId"] = connectionId_;
  document["modeEpoch"] = modeEpoch_;
  document["type"] = type;
  document["value"] = value;
  if (bulk() && strcmp(type, "button") == 0) document["sessionId"] = sessionId_;
  document["seq"] = sequence;
  document["ms"] = inputMs;
  document["ts"] = static_cast<uint32_t>(time(nullptr));
  char payload[512];
  serializeJson(document, payload, sizeof(payload));
  return publishJson("sensor", payload, false);
}

bool MqttLink::publishSensor(const char *type, const char *value,
                             uint32_t sequence, uint32_t inputMs) {
  JsonDocument document;
  document["deviceId"] = AppConfig::DEVICE_ID_VALUE;
  document["bootId"] = bootId_;
  document["connectionId"] = connectionId_;
  document["modeEpoch"] = modeEpoch_;
  document["type"] = type;
  document["value"] = value;
  if (bulk() && strcmp(type, "button") == 0) document["sessionId"] = sessionId_;
  document["seq"] = sequence;
  document["ms"] = inputMs;
  document["ts"] = static_cast<uint32_t>(time(nullptr));
  char payload[512];
  serializeJson(document, payload, sizeof(payload));
  return publishJson("sensor", payload, false);
}

void MqttLink::publishStatus() {
  JsonDocument document;
  document["deviceId"] = AppConfig::DEVICE_ID_VALUE;
  document["bootId"] = bootId_;
  document["connectionId"] = connectionId_;
  document["modeEpoch"] = modeEpoch_;
  document["online"] = true;
  document["mode"] = mode_;
  document["fw"] = AppConfig::FW_VERSION;
  document["ip"] = WiFi.localIP().toString();
  document["rssi"] = WiFi.RSSI();
  document["uptimeS"] = millis() / 1000;
  char payload[512];
  serializeJson(document, payload, sizeof(payload));
  if (publishJson("status", payload, true)) {
    lastStatusAt_ = millis();
    modeKnown_ = modeReceived_;
    Serial.printf("MODE_SYNC|boot=%s|conn=%s|mode=%s|epoch=%llu|ms=%lu|\n", bootId_,connectionId_,mode_,modeEpoch_,static_cast<unsigned long>(millis()));
    Serial.println("TX|status|online=1|");
  }
}

bool MqttLink::dropForTest() {
  if (millis() - connectedAt_ < AppConfig::RECONNECT_COMMAND_GUARD_MS) {
    return false;
  }
  dropRequested_ = true;
  return true;
}

void MqttLink::receiveThunk(char *topic, byte *payload, unsigned int length) {
  if (instance_ != nullptr) instance_->receive(topic, payload, length);
}

// Validates an incoming message before it can reach the screen: JSON, known
// display type/led/beep, printable ASCII without '|' (the serial separator)
// and an integer holdMs; anything else is reported as RX_INVALID.
void MqttLink::receive(char *topic, byte *payload, unsigned int length) {
  if (length > 1536) { printInvalid(topic); return; }
  JsonDocument document;
  const DeserializationError error = deserializeJson(document, payload, length);
  if (error) {
    printInvalid(topic);
    return;
  }

  const char *leaf = strrchr(topic, '/');
  leaf = leaf == nullptr ? topic : leaf + 1;
  if (strcmp(leaf, "mode") == 0) {
    const char *mode = document["mode"] | "";
    const char *id = document["deviceId"] | "";
    const JsonVariantConst epochValue = document["modeEpoch"];
    const JsonVariantConst revisionValue = document["revision"];
    const uint64_t epoch = epochValue.as<uint64_t>();
    bool fieldsValid = document.size() == 5 && document["schema"].as<int>() == 1;
    for (JsonPairConst pair : document.as<JsonObjectConst>()) {
      const char *key = pair.key().c_str();
      if (strcmp(key,"schema") && strcmp(key,"deviceId") && strcmp(key,"mode") && strcmp(key,"modeEpoch") && strcmp(key,"revision")) fieldsValid = false;
    }
    if (!fieldsValid || strcmp(id, AppConfig::DEVICE_ID_VALUE) ||
        (strcmp(mode,"BULK") && strcmp(mode,"LEGACY")) ||
        !epochValue.is<uint64_t>() || epoch > 9007199254740990ULL ||
        !revisionValue.is<uint64_t>() || revisionValue.as<uint64_t>() > 9007199254740990ULL ||
        (modeKnown_ && (epoch < modeEpoch_ || (epoch == modeEpoch_ && strcmp(mode,mode_))))) {
      printInvalid(topic); return;
    }
    const bool changed = !modeKnown_ || epoch != modeEpoch_ || strcmp(mode,mode_);
    modeEpoch_ = epoch; strlcpy(mode_,mode,sizeof(mode_));
    if (changed) { sessionId_[0] = 0; ModeMessage message = {}; strlcpy(message.mode,mode_,sizeof(message.mode)); message.modeEpoch=epoch; if(modeHandler_) modeHandler_(message); }
    modeKnown_ = false;
    modeReceived_ = true;
    publishStatus();
    return;
  }
  if (strcmp(leaf, "command") == 0) {
    const char *command = document["cmd"].as<const char *>();
    if (command == nullptr || command[0] == '\0') {
      printInvalid(topic);
      return;
    }
    if (commandHandler_ != nullptr) commandHandler_(command);
    return;
  }

  if (strcmp(leaf, "display") == 0) {
    static const char *const TYPES[] = {
        "READY",       "PRODUCT_ADDED", "UNKNOWN_ITEM", "DUPLICATE",
        "EMPTY_CART",  "CHECKOUT_OK",   "CART_CLEARED", "TAG_TIMEOUT",
        "INFO", "INVENTORY_START", "BASKET_READY", "INVENTORY_ERROR",
        "EMPTY_BASKET", "SESSION_EXPIRED",
    };
    static const char *const LEDS[] = {"green", "red", "off"};
    static const char *const BEEPS[] = {"ok", "error", "none"};
    const char *type = document["type"].as<const char *>();
    const char *line1 = document["line1"] | "";
    const char *line2 = document["line2"] | "";
    const char *led = document["led"] | "off";
    const char *beep = document["beep"] | "none";
    const JsonVariantConst holdValue = document["holdMs"];
    const bool holdValid = holdValue.isNull() || holdValue.is<uint32_t>();
    const uint32_t holdMs = holdValue | 0;
    if (!holdValid ||
        !isOneOf(type, TYPES, sizeof(TYPES) / sizeof(TYPES[0])) ||
        !isOneOf(led, LEDS, sizeof(LEDS) / sizeof(LEDS[0])) ||
        !isOneOf(beep, BEEPS, sizeof(BEEPS) / sizeof(BEEPS[0])) ||
        !isDisplayText(line1) || !isDisplayText(line2) || holdMs > 10000) {
      printInvalid(topic);
      return;
    }

    if ((!modeKnown_ || strcmp(document["bootId"] | "",bootId_) ||
        strcmp(document["connectionId"] | "",connectionId_) ||
        !document["modeEpoch"].is<uint64_t>() || document["modeEpoch"].as<uint64_t>() != modeEpoch_)) { printInvalid(topic); return; }
    if (!document["revision"].is<uint64_t>() || document["revision"].as<uint64_t>() > 9007199254740990ULL) { printInvalid(topic); return; }
    const char *session = document["sessionId"] | "";
    const char *order = document["orderId"] | "";
    if (strlen(session) >= 32 || strlen(order) >= 64 || !isDisplayText(order) ||
        (bulk() && strcmp(type,"BASKET_READY") == 0 && strlen(session) != 21) ||
        (strcmp(type,"CHECKOUT_OK") == 0 && order[0] == 0)) { printInvalid(topic); return; }
    DisplayMessage message = {};
    message.revision = document["revision"].as<uint64_t>();
    strlcpy(message.sessionId, document["sessionId"] | "", sizeof(message.sessionId));
    strlcpy(message.orderId, document["orderId"] | "", sizeof(message.orderId));
    message.modeEpoch = document["modeEpoch"] | 0ULL;
    strlcpy(message.type, type, sizeof(message.type));
    strlcpy(message.line1, line1, sizeof(message.line1));
    strlcpy(message.line2, line2, sizeof(message.line2));
    strlcpy(message.led, led, sizeof(message.led));
    strlcpy(message.beep, beep, sizeof(message.beep));
    message.holdMs = holdMs;
    if (displayHandler_ != nullptr) displayHandler_(message);
    return;
  }

  printInvalid(topic);
}

void MqttLink::buildTopic(char *destination, size_t size,
                          const char *leaf) const {
  snprintf(destination, size, "smartcheckout/%s/%s",
           AppConfig::DEVICE_ID_VALUE, leaf);
}

bool MqttLink::publishJson(const char *leaf, const char *payload,
                           bool retained) {
  if (!client_.connected()) return false;
  char topic[96];
  buildTopic(topic, sizeof(topic), leaf);
  return client_.publish(topic, payload, retained);
}

void MqttLink::printInvalid(const char *topic) const {
  const char *leaf = strrchr(topic, '/');
  leaf = leaf == nullptr ? topic : leaf + 1;
  Serial.printf("RX_INVALID|topic=%s|\n", leaf);
}

bool MqttLink::publishInventory(const char *session, uint8_t cycle,
 const char *const *epcs, size_t count, uint32_t sequence, uint32_t inputMs) {
  if (!synchronized() || !bulk()) return false;
  char payload[1024];
  if (!InventoryCodec::build(payload,sizeof(payload),AppConfig::DEVICE_ID_VALUE,
      bootId_,connectionId_,modeEpoch_,session,cycle,epcs,count,sequence,inputMs,
      static_cast<uint32_t>(time(nullptr)))) {
    Serial.println("TX_REJECTED|inventory|reason=payload-boundary|"); return false;
  }
  return publishJson("inventory",payload,false);
}
