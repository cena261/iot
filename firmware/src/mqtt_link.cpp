// Implementation of the device network layer: connect (Wi-Fi → NTP → TLS →
// MQTT), publish input events, validate and hand over incoming messages.
#include "mqtt_link.h"

#include <ArduinoJson.h>
#include <WiFi.h>
#include <time.h>

#include <cstring>

#include "ca_cert.h"
#include "config.h"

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
                     DisplayHandler displayHandler) {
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
    if (dropRequested_) {
      dropRequested_ = false;
      linkUp_ = false;
      client_.disconnect();
      nextAttemptAt_ = millis();
    }
    return;
  }

  if (linkUp_) {
    // The broker or the network closed a working session.
    linkUp_ = false;
    Serial.printf("MQTT_DOWN|rc=%d|\r\n", client_.state());
    nextAttemptAt_ = millis();
  }

  if (static_cast<int32_t>(millis() - nextAttemptAt_) >= 0) attemptConnect();
}

// Wi-Fi association and SNTP. A wrong clock makes the TLS handshake fail, so
// MQTT is only attempted once the time is plausible.
void MqttLink::requestTime() {
  lastNtpRequestAt_ = millis();
  configTime(7 * 3600, 0, "pool.ntp.org", "time.google.com", "time.cloudflare.com");
}

void MqttLink::serviceWifiAndTime() {
  if (WiFi.status() != WL_CONNECTED) {
    if (wifiReady_) {
      wifiReady_ = false;
      timeReady_ = false;
      if (linkUp_) {
        linkUp_ = false;
        client_.disconnect();
        Serial.printf("MQTT_DOWN|rc=%d|\r\n", MQTT_CONNECTION_LOST);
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
    Serial.printf("WIFI_OK|ip=%s|\r\n", WiFi.localIP().toString().c_str());
    requestTime();
  }

  if (!timeReady_ && time(nullptr) > MIN_VALID_EPOCH) {
    timeReady_ = true;
    Serial.println("NTP_OK|");
    nextAttemptAt_ = millis();
  } else if (!timeReady_ && millis() - lastNtpRequestAt_ >= NTP_RETRY_MS) {
    // A lost first SNTP packet would otherwise keep the device offline for minutes.
    Serial.println("NTP_WAIT|");
    requestTime();
  }
}

// One blocking connect attempt (bounded by the timeouts in config.h): LWT on
// the retained `status` topic, then subscribe to `command` and `display`.
void MqttLink::attemptConnect() {
  char clientId[64];
  char statusTopic[96];
  char commandTopic[96];
  char displayTopic[96];
  char offlinePayload[96];
  snprintf(clientId, sizeof(clientId), "n18-%s", AppConfig::DEVICE_ID_VALUE);
  buildTopic(statusTopic, sizeof(statusTopic), "status");
  buildTopic(commandTopic, sizeof(commandTopic), "command");
  buildTopic(displayTopic, sizeof(displayTopic), "display");
  snprintf(offlinePayload, sizeof(offlinePayload),
           "{\"deviceId\":\"%s\",\"online\":false}",
           AppConfig::DEVICE_ID_VALUE);

  const bool connected = client_.connect(
      clientId, AppConfig::MQTT_USER_VALUE, AppConfig::MQTT_PASS_VALUE,
      statusTopic, 1, true, offlinePayload, true);
  if (!connected) {
    Serial.printf("MQTT_DOWN|rc=%d|\r\n", client_.state());
    scheduleRetry();
    return;
  }

  client_.subscribe(commandTopic, 1);
  client_.subscribe(displayTopic, 1);
  if (connectedOnce_) ++reconnects_;
  connectedOnce_ = true;
  linkUp_ = true;
  connectedAt_ = millis();
  retryDelayMs_ = 1000;
  publishStatus();
  Serial.printf("MQTT_OK|reconnects=%lu|\r\n",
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
  document["uid"] = uid;
  document["seq"] = sequence;
  document["ms"] = inputMs;
  document["ts"] = static_cast<uint32_t>(time(nullptr));
  char payload[256];
  serializeJson(document, payload, sizeof(payload));
  return publishJson("rfid", payload, false);
}

bool MqttLink::publishSensor(const char *type, int value, uint32_t sequence,
                             uint32_t inputMs) {
  JsonDocument document;
  document["deviceId"] = AppConfig::DEVICE_ID_VALUE;
  document["type"] = type;
  document["value"] = value;
  document["seq"] = sequence;
  document["ms"] = inputMs;
  document["ts"] = static_cast<uint32_t>(time(nullptr));
  char payload[256];
  serializeJson(document, payload, sizeof(payload));
  return publishJson("sensor", payload, false);
}

bool MqttLink::publishSensor(const char *type, const char *value,
                             uint32_t sequence, uint32_t inputMs) {
  JsonDocument document;
  document["deviceId"] = AppConfig::DEVICE_ID_VALUE;
  document["type"] = type;
  document["value"] = value;
  document["seq"] = sequence;
  document["ms"] = inputMs;
  document["ts"] = static_cast<uint32_t>(time(nullptr));
  char payload[256];
  serializeJson(document, payload, sizeof(payload));
  return publishJson("sensor", payload, false);
}

void MqttLink::publishStatus() {
  JsonDocument document;
  document["deviceId"] = AppConfig::DEVICE_ID_VALUE;
  document["online"] = true;
  document["fw"] = AppConfig::FW_VERSION;
  document["ip"] = WiFi.localIP().toString();
  document["rssi"] = WiFi.RSSI();
  document["uptimeS"] = millis() / 1000;
  char payload[256];
  serializeJson(document, payload, sizeof(payload));
  if (publishJson("status", payload, true)) {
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
  JsonDocument document;
  const DeserializationError error = deserializeJson(document, payload, length);
  if (error) {
    printInvalid(topic);
    return;
  }

  const char *leaf = strrchr(topic, '/');
  leaf = leaf == nullptr ? topic : leaf + 1;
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
        "INFO",        "ITEM_REMOVED",  "VOUCHER_APPLIED", "VOUCHER_REJECTED",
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

    DisplayMessage message = {};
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
  Serial.printf("RX_INVALID|topic=%s|\r\n", leaf);
}
