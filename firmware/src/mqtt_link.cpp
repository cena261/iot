// Implementation of the device network layer: connect (Wi-Fi → NTP → TLS →
// MQTT), publish input events, validate and hand over incoming messages.
#include "mqtt_link.h"

#include <ArduinoJson.h>
#include <WiFi.h>
#include <time.h>

#include <cstring>

#include "ca_cert.h"
#include "config.h"
#include "device_auth.h"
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

bool isSignedLeaf(const char *leaf) {
  return strcmp(leaf, "inventory") == 0 || strcmp(leaf, "inventory_check") == 0 || strcmp(leaf, "rfid") == 0 ||
         strcmp(leaf, "sensor") == 0 || strcmp(leaf, "status") == 0;
}

bool isLowerHex(const char *value, size_t length) {
  if (value == nullptr || strlen(value) != length) return false;
  for (size_t i = 0; i < length; ++i) {
    const char c = value[i];
    if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
  }
  return true;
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
  secretValid_ = DeviceAuth::hexToBytes(AppConfig::DEVICE_AUTH_SECRET_VALUE, secret_, sizeof(secret_));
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
    // keep_alive only flows on an authenticated session.
    if (authState_ == AuthState::Ok && modeReceived_ && millis()-lastStatusAt_ >= 20000) publishStatus();
    if (authState_ == AuthState::Pending && static_cast<int32_t>(millis() - authDeadline_) >= 0) {
      Serial.println("AUTH_TIMEOUT|");
      startAuth();
    } else if (authState_ == AuthState::Failed && static_cast<int32_t>(millis() - authRetryAt_) >= 0) {
      startAuth();
    } else if (authState_ == AuthState::Ok && static_cast<int32_t>(millis() - authRenewAt_) >= 0) {
      // Renew before the server-side session expires, so no input meets an expired session.
      startAuth();
    }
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
      modeKnown_ = false;
      modeReceived_ = false;
      if (linkHandler_) linkHandler_();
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
  char offlinePayload[192];
  char modeTopic[96];
  char authResultTopic[96];
  authState_ = AuthState::Idle;
  modeKnown_ = false;
      modeReceived_ = false;
  if (linkHandler_) linkHandler_();
  snprintf(connectionId_, sizeof(connectionId_), "%08lX", static_cast<unsigned long>(esp_random()));
  buildTopic(modeTopic, sizeof(modeTopic), "mode");
  snprintf(clientId, sizeof(clientId), "n18-%s", AppConfig::DEVICE_ID_VALUE);
  buildTopic(statusTopic, sizeof(statusTopic), "status");
  buildTopic(commandTopic, sizeof(commandTopic), "command");
  buildTopic(displayTopic, sizeof(displayTopic), "display");
  buildTopic(authResultTopic, sizeof(authResultTopic), "auth_result");
  snprintf(offlinePayload, sizeof(offlinePayload),
           "{\"deviceId\":\"%s\",\"bootId\":\"%s\",\"connectionId\":\"%s\",\"online\":false}",
           AppConfig::DEVICE_ID_VALUE, bootId_, connectionId_);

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
  client_.subscribe(modeTopic, 1);
  client_.subscribe(authResultTopic, 1);
  if (connectedOnce_) ++reconnects_;
  connectedOnce_ = true;
  linkUp_ = true;
  connectedAt_ = millis();
  retryDelayMs_ = 1000;
  Serial.printf("MQTT_OK|reconnects=%lu|\r\n",
                static_cast<unsigned long>(reconnects_));
  // Nothing but `auth` is sent until a verified PASS arrives.
  startAuth();
}

// Sends a fresh auth request: a new nonce, NTP time and an HMAC with the secret.
void MqttLink::startAuth() {
  char macHex[65];
  char payload[256];
  char topic[96];
  const uint32_t ts = static_cast<uint32_t>(time(nullptr));
  snprintf(authNonce_, sizeof(authNonce_), "%08lx%08lx", static_cast<unsigned long>(esp_random()),
           static_cast<unsigned long>(esp_random()));
  if (!secretValid_) {
    // The build flag is 64 characters but not hex: fail closed with a clear reason.
    authState_ = AuthState::Failed;
    authRetryAt_ = millis() + AppConfig::AUTH_FAIL_RETRY_MS;
    Serial.println("AUTH_FAIL|reason=bad-secret|");
    return;
  }
  authState_ = AuthState::Pending;
  authDeadline_ = millis() + AppConfig::AUTH_TIMEOUT_MS;
  if (!DeviceAuth::authMacHex(secret_, AppConfig::DEVICE_ID_VALUE, bootId_, connectionId_, ts, authNonce_, macHex)) {
    Serial.println("AUTH_FAIL|reason=local-mac|");
    return;
  }
  snprintf(payload, sizeof(payload),
           "{\"schema\":1,\"deviceId\":\"%s\",\"bootId\":\"%s\",\"connectionId\":\"%s\",\"ts\":%lu,\"nonce\":\"%s\",\"mac\":\"%s\"}",
           AppConfig::DEVICE_ID_VALUE, bootId_, connectionId_, static_cast<unsigned long>(ts), authNonce_, macHex);
  buildTopic(topic, sizeof(topic), "auth");
  if (client_.publish(topic, payload, false)) Serial.println("TX|auth|");
}

// Accepts only an auth_result for this boot/connection whose MAC verifies with
// the secret, and whose nonce is the pending one. A FAIL without a nonce is
// accepted only as bad-request while Pending or reauth-required while Ok, so a
// replayed or provoked nonce-less FAIL can never lock an authenticated device out.
void MqttLink::receiveAuthResult(JsonDocument &document) {
  const char *id = document["deviceId"] | "";
  const char *boot = document["bootId"] | "";
  const char *conn = document["connectionId"] | "";
  const char *nonce = document["nonce"] | "";
  const char *result = document["result"] | "";
  const char *serverNonce = document["serverNonce"] | "";
  const char *reason = document["reason"] | "";
  const char *mac = document["mac"] | "";
  const bool pass = strcmp(result, "PASS") == 0, fail = strcmp(result, "FAIL") == 0;
  const bool pending = authState_ == AuthState::Pending, nonceless = fail && nonce[0] == '\0';
  const bool reauth = nonceless && authState_ == AuthState::Ok && strcmp(reason, "reauth-required") == 0;
  const bool nonceOk = (pending && strcmp(nonce, authNonce_) == 0) ||
                       (nonceless && pending && strcmp(reason, "bad-request") == 0) || reauth;
  char expected[65];
  if (strcmp(id, AppConfig::DEVICE_ID_VALUE) || strcmp(boot, bootId_) || strcmp(conn, connectionId_) ||
      !nonceOk || !(pass ? isLowerHex(serverNonce, 16) : fail && isDisplayText(reason) && strlen(reason) < 32) ||
      !DeviceAuth::resultMacHex(secret_, id, boot, conn, nonce, result, pass ? serverNonce : reason, expected) ||
      !DeviceAuth::macEquals(mac, expected)) {
    Serial.println("RX_INVALID|topic=auth_result|");
    return;
  }
  if (pass) {
    if (!DeviceAuth::deriveSessionKey(secret_, id, boot, conn, authNonce_, serverNonce, sessionKey_)) return;
    uint32_t lifetimeS = document["expiresInS"] | AppConfig::AUTH_MIN_SESSION_S;
    if (lifetimeS < AppConfig::AUTH_MIN_SESSION_S) lifetimeS = AppConfig::AUTH_MIN_SESSION_S;
    if (lifetimeS > AppConfig::AUTH_MAX_SESSION_S) lifetimeS = AppConfig::AUTH_MAX_SESSION_S;
    authRenewAt_ = millis() + (lifetimeS - AppConfig::AUTH_RENEW_BEFORE_S) * 1000UL;
    authState_ = AuthState::Ok;
    Serial.println("AUTH_OK|");
    publishStatus();
    return;
  }
  if (reauth) {
    // The server lost the session (e.g. Node-RED restarted): authenticate again at once.
    Serial.println("AUTH_REAUTH|");
    modeKnown_ = false;
    startAuth();
    return;
  }
  authState_ = AuthState::Failed;
  modeKnown_ = false;
  authRetryAt_ = millis() + AppConfig::AUTH_FAIL_RETRY_MS;
  Serial.printf("AUTH_FAIL|reason=%s|\r\n", reason);
  if (authFailHandler_) authFailHandler_(reason);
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
    Serial.printf("MODE_SYNC|boot=%s|conn=%s|mode=%s|epoch=%llu|ms=%lu|\r\n", bootId_,connectionId_,mode_,modeEpoch_,static_cast<unsigned long>(millis()));
    Serial.println("TX|status|online=1|");
  }
}

bool MqttLink::publishInventoryCheck(const char *session,const char *const *epcs,size_t count,
                                    uint32_t sequence,uint32_t inputMs) {
  if(!synchronized()||!bulk())return false;
  char payload[1024];
  if(!InventoryCodec::buildCheck(payload,sizeof(payload),AppConfig::DEVICE_ID_VALUE,
      bootId_,connectionId_,modeEpoch_,session,epcs,count,sequence,inputMs,
      static_cast<uint32_t>(time(nullptr))))return false;
  return publishJson("inventory_check",payload,false);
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
  if (strcmp(leaf, "auth_result") == 0) {
    receiveAuthResult(document);
    return;
  }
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
  if (!isSignedLeaf(leaf)) return client_.publish(topic, payload, retained);
  if (authState_ != AuthState::Ok) return false;
  // Static: the loop task is single-threaded, and this keeps 1 KB off its stack.
  static char wire[AppConfig::MQTT_BUFFER_SIZE];
  if (!DeviceAuth::signBody(sessionKey_, payload, wire, sizeof(wire))) {
    Serial.printf("TX_TOO_LARGE|leaf=%s|\r\n", leaf);
    return false;
  }
  return client_.publish(topic, wire, retained);
}

void MqttLink::printInvalid(const char *topic) const {
  const char *leaf = strrchr(topic, '/');
  leaf = leaf == nullptr ? topic : leaf + 1;
  Serial.printf("RX_INVALID|topic=%s|\r\n", leaf);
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
