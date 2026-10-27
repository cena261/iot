// MqttLink: the device's network layer. It owns Wi-Fi, the clock (TLS needs a
// correct time), the TLS MQTT session to HiveMQ Cloud, and the JSON contract of
// docs/mqtt-topics.md. main.cpp calls begin()/loop() and the publish helpers,
// and receives commands and display messages through the two callbacks.
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <PubSubClient.h>
#include <WiFiClientSecure.h>

// One rendered screen from the middleware (topic `display`).
struct DisplayMessage {
  char type[24];
  char sessionId[32];
  char orderId[64];
  uint64_t modeEpoch;
  uint64_t revision;
  char line1[17];
  char line2[17];
  char led[8];
  char beep[8];
  uint32_t holdMs;
};

struct ModeMessage { char mode[8]; uint64_t modeEpoch; };

class MqttLink {
 public:
  using CommandHandler = void (*)(const char *command);
  using DisplayHandler = void (*)(const DisplayMessage &message);

  using ModeHandler = void (*)(const ModeMessage &message);
  using LinkHandler = void (*)();
  using AuthFailHandler = void (*)(const char *reason);
  void begin(CommandHandler commandHandler, DisplayHandler displayHandler,
             ModeHandler modeHandler, LinkHandler linkHandler);
  // Inputs are only sent once the session is authenticated (AUTH_OK).
  bool synchronized() const { return linkUp_ && modeKnown_ && authState_ == AuthState::Ok; }
  void onAuthFail(AuthFailHandler handler) { authFailHandler_ = handler; }
  bool bulk() const { return strcmp(mode_, "BULK") == 0; }
  uint64_t epoch() const { return modeEpoch_; }
  const char *bootId() const { return bootId_; }
  const char *connectionId() const { return connectionId_; }
  void setSession(const char *session) { strlcpy(sessionId_, session, sizeof(sessionId_)); }
  bool publishInventory(const char *session, uint8_t cycle, const char *const *epcs,
                        size_t count, uint32_t sequence, uint32_t inputMs);
  bool publishInventoryCheck(const char *session,const char *const *epcs,size_t count,
                             uint32_t sequence,uint32_t inputMs);
  void loop();

  bool publishRfid(const char *uid, uint32_t sequence, uint32_t inputMs);
  bool publishSensor(const char *type, int value, uint32_t sequence,
                     uint32_t inputMs);
  bool publishSensor(const char *type, const char *value, uint32_t sequence,
                     uint32_t inputMs);
  void publishStatus();
  // Returns false (and ignores the request) right after a connect.
  bool dropForTest();

 private:
  static MqttLink *instance_;
  static void receiveThunk(char *topic, byte *payload, unsigned int length);

  enum class AuthState { Idle, Pending, Ok, Failed };

  void receive(char *topic, byte *payload, unsigned int length);
  void receiveAuthResult(JsonDocument &document);
  void startAuth();
  void serviceWifiAndTime();
  void requestTime();
  void attemptConnect();
  void scheduleRetry();
  void buildTopic(char *destination, size_t size, const char *leaf) const;
  bool publishJson(const char *leaf, const char *payload, bool retained);
  void printInvalid(const char *topic) const;

  WiFiClientSecure tlsClient_;
  PubSubClient client_{tlsClient_};
  CommandHandler commandHandler_ = nullptr;
  ModeHandler modeHandler_ = nullptr;
  LinkHandler linkHandler_ = nullptr;
  char bootId_[9] = {};
  char connectionId_[9] = {};
  char mode_[8] = "BULK";
  char sessionId_[32] = {};
  uint64_t modeEpoch_ = 0;
  bool modeKnown_ = false;
  bool modeReceived_ = false;
  DisplayHandler displayHandler_ = nullptr;
  uint32_t nextAttemptAt_ = 0;
  uint32_t retryDelayMs_ = 1000;
  uint32_t reconnects_ = 0;
  uint32_t connectedAt_ = 0;
  uint32_t lastStatusAt_ = 0;
  uint32_t lastWifiRetryAt_ = 0;
  uint32_t lastNtpRequestAt_ = 0;
  static constexpr uint32_t NTP_RETRY_MS = 10000;
  bool wifiReady_ = false;
  bool timeReady_ = false;
  bool connectedOnce_ = false;
  bool dropRequested_ = false;
  bool linkUp_ = false;
  AuthFailHandler authFailHandler_ = nullptr;
  AuthState authState_ = AuthState::Idle;
  char authNonce_[17] = {};
  uint8_t secret_[32] = {};
  uint8_t sessionKey_[32] = {};
  uint32_t authDeadline_ = 0;
  uint32_t authRetryAt_ = 0;
  uint32_t authRenewAt_ = 0;
  bool secretValid_ = false;
};
