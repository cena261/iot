// MqttLink: the device's network layer. It owns Wi-Fi, the clock (TLS needs a
// correct time), the TLS MQTT session to HiveMQ Cloud, and the JSON contract of
// docs/mqtt-topics.md. main.cpp calls begin()/loop() and the publish helpers,
// and receives commands and display messages through the two callbacks.
#pragma once

#include <Arduino.h>
#include <PubSubClient.h>
#include <WiFiClientSecure.h>

// One rendered screen from the middleware (topic `display`).
struct DisplayMessage {
  char type[20];
  char line1[17];
  char line2[17];
  char led[8];
  char beep[8];
  uint32_t holdMs;
};

class MqttLink {
 public:
  using CommandHandler = void (*)(const char *command);
  using DisplayHandler = void (*)(const DisplayMessage &message);

  void begin(CommandHandler commandHandler, DisplayHandler displayHandler);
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

  void receive(char *topic, byte *payload, unsigned int length);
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
  DisplayHandler displayHandler_ = nullptr;
  uint32_t nextAttemptAt_ = 0;
  uint32_t retryDelayMs_ = 1000;
  uint32_t reconnects_ = 0;
  uint32_t connectedAt_ = 0;
  uint32_t lastWifiRetryAt_ = 0;
  uint32_t lastNtpRequestAt_ = 0;
  static constexpr uint32_t NTP_RETRY_MS = 10000;
  bool wifiReady_ = false;
  bool timeReady_ = false;
  bool connectedOnce_ = false;
  bool dropRequested_ = false;
  bool linkUp_ = false;
};
