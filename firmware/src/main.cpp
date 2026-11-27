// Smart Checkout edge device: reads RFID, the Confirm button and the
// IR input, publishes them over MQTT, and renders what the Node-RED middleware
// sends back on `display`. Product lookup, cart, duplicate filtering and
// checkout live in the middleware.
#include <Arduino.h>
#include <LiquidCrystal_I2C.h>
#include <MFRC522.h>
#include <SPI.h>
#include <Wire.h>

#include <cstring>

#include "config.h"
#include "mqtt_link.h"

namespace {
constexpr uint8_t RFID_SS_PIN = AppConfig::RFID_SS_PIN;
constexpr uint8_t RFID_RST_PIN = AppConfig::RFID_RST_PIN;
constexpr uint8_t GREEN_LED_PIN = AppConfig::GREEN_LED_PIN;
constexpr uint8_t RED_LED_PIN = AppConfig::RED_LED_PIN;
constexpr uint8_t BUZZER_PIN = AppConfig::BUZZER_PIN;
constexpr uint8_t BUZZER_CHANNEL = AppConfig::BUZZER_CHANNEL;
constexpr uint8_t CONFIRM_BUTTON_PIN = AppConfig::CONFIRM_BUTTON_PIN;
constexpr uint8_t IR_SENSOR_PIN = AppConfig::IR_SENSOR_PIN;
constexpr uint32_t BUTTON_DEBOUNCE_MS = 50;
// Holding Confirm this long clears the cart instead of checking out.
constexpr uint32_t CONFIRM_HOLD_MS = 1500;
constexpr uint32_t OFFLINE_FEEDBACK_MS = 900;
// The LCD text may hold for up to 10 s, but the LED only flashes, as in week 3.
constexpr uint32_t REMOTE_LED_MAX_MS = 1000;
// E1: no display from the middleware this long after an input means it is down
// (longer than the 4000 ms end-to-end latency ceiling).
constexpr uint32_t RESPONSE_TIMEOUT_MS = 6000;
constexpr uint32_t LOCAL_MESSAGE_HOLD_MS = 3000;
constexpr size_t MAX_UID_LENGTH = 14;

MFRC522 rfid(RFID_SS_PIN, RFID_RST_PIN);
LiquidCrystal_I2C lcd(0x27, 16, 2);
MqttLink mqttLink;
uint32_t feedbackEndsAt = 0;
uint32_t buzzerEndsAt = 0;
bool feedbackActive = false;
bool buzzerActive = false;
bool remoteDisplayActive = false;
uint32_t remoteDisplayResetAt = 0;
bool localScreenActive = false;
uint32_t localScreenResetAt = 0;
uint32_t inputSequence = 0;
bool responsePending = false;
uint32_t responseDeadline = 0;
const char *responseAfter = "";

void printPaddedLine(const char *text, uint8_t row) {
  lcd.setCursor(0, row);
  uint8_t written = 0;
  while (text[written] != '\0' && written < 16) {
    lcd.print(text[written++]);
  }
  while (written++ < 16) {
    lcd.print(' ');
  }
}

void showReady() {
  remoteDisplayActive = false;  // a local screen replaces any remote hold
  localScreenActive = false;
  printPaddedLine("SMART CHECKOUT", 0);
  printPaddedLine("SCAN ITEM", 1);
}

// Device-side message (offline, no response); returns to READY on its own.
void showLocalMessage(const char *line1, const char *line2, uint32_t holdMs) {
  remoteDisplayActive = false;  // a local screen replaces any remote hold
  localScreenActive = true;
  localScreenResetAt = millis() + holdMs;
  printPaddedLine(line1, 0);
  printPaddedLine(line2, 1);
}

void setFeedback(bool success, uint32_t durationMs) {
  digitalWrite(GREEN_LED_PIN, success ? HIGH : LOW);
  digitalWrite(RED_LED_PIN, success ? LOW : HIGH);
  ledcWriteTone(BUZZER_CHANNEL, success ? 1600 : 450);
  buzzerEndsAt = millis() + (success ? 120 : 280);
  buzzerActive = true;
  feedbackEndsAt = millis() + durationMs;
  feedbackActive = true;
}

void updateFeedback() {
  if (buzzerActive && static_cast<int32_t>(millis() - buzzerEndsAt) >= 0) {
    ledcWriteTone(BUZZER_CHANNEL, 0);
    buzzerActive = false;
  }
  if (feedbackActive && static_cast<int32_t>(millis() - feedbackEndsAt) >= 0) {
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(RED_LED_PIN, LOW);
    feedbackActive = false;
  }
}

void applyRemoteFeedback(const DisplayMessage &message) {
  const bool green = strcmp(message.led, "green") == 0;
  const bool red = strcmp(message.led, "red") == 0;
  digitalWrite(GREEN_LED_PIN, green ? HIGH : LOW);
  digitalWrite(RED_LED_PIN, red ? HIGH : LOW);
  const uint32_t ledMs =
      message.holdMs < REMOTE_LED_MAX_MS ? message.holdMs : REMOTE_LED_MAX_MS;
  feedbackActive = (green || red) && ledMs > 0;
  feedbackEndsAt = millis() + ledMs;

  const bool beepOk = strcmp(message.beep, "ok") == 0;
  const bool beepError = strcmp(message.beep, "error") == 0;
  if (beepOk || beepError) {
    ledcWriteTone(BUZZER_CHANNEL, beepOk ? 1600 : 450);
    buzzerEndsAt = millis() + (beepOk ? 120 : 280);
    buzzerActive = true;
  } else {
    ledcWriteTone(BUZZER_CHANNEL, 0);
    buzzerActive = false;
  }
}

void handleMqttCommand(const char *command) {
  if (strcmp(command, "ping") == 0) {
    mqttLink.publishStatus();
  } else if (strcmp(command, "beep") == 0) {
    setFeedback(true, 300);
  } else if (strcmp(command, "reconnect") == 0 && mqttLink.dropForTest()) {
    // Accepted: the link drops and reconnects on the next loop.
  } else {
    Serial.println("RX_INVALID|topic=command|");
    return;
  }
  Serial.printf("RX|command|cmd=%s|\r\n", command);
}

void handleMqttDisplay(const DisplayMessage &message) {
  responsePending = false;  // the middleware answered
  localScreenActive = false;
  printPaddedLine(message.line1, 0);
  printPaddedLine(message.line2, 1);
  applyRemoteFeedback(message);
  remoteDisplayActive = message.holdMs > 0;
  remoteDisplayResetAt = millis() + message.holdMs;
  if (!remoteDisplayActive) {
    showReady();
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(RED_LED_PIN, LOW);
    ledcWriteTone(BUZZER_CHANNEL, 0);
    feedbackActive = false;
    buzzerActive = false;
  }
  Serial.printf("RX|display|type=%s|line1=%s|line2=%s|ms=%lu|\r\n",
                message.type, message.line1, message.line2,
                static_cast<unsigned long>(millis()));
}

// Returns the LCD to the ready screen when a remote or local message expires.
void updateScreens() {
  if (remoteDisplayActive &&
      static_cast<int32_t>(millis() - remoteDisplayResetAt) >= 0) {
    showReady();
  }
  if (localScreenActive &&
      static_cast<int32_t>(millis() - localScreenResetAt) >= 0) {
    showReady();
  }
}

// E1: waits for the middleware's display after an rfid or button publish.
void expectResponse(const char *after) {
  responsePending = true;
  responseAfter = after;
  responseDeadline = millis() + RESPONSE_TIMEOUT_MS;
}

void updateResponseTimer() {
  if (!responsePending || static_cast<int32_t>(millis() - responseDeadline) < 0) {
    return;
  }
  responsePending = false;
  showLocalMessage("NO RESPONSE", "CHECK SERVER", LOCAL_MESSAGE_HOLD_MS);
  setFeedback(false, OFFLINE_FEEDBACK_MS);
  Serial.printf("NO_RESPONSE|after=%s|\r\n", responseAfter);
}

// Inputs are never queued while offline; the customer retries once linked.
void rejectOffline(const char *input) {
  showLocalMessage("OFFLINE", "PLEASE WAIT", OFFLINE_FEEDBACK_MS);
  setFeedback(false, OFFLINE_FEEDBACK_MS);
  Serial.printf("%s_REJECTED|reason=offline|\r\n", input);
}

void canonicalizeWokwiUid(char *uid, size_t uidSize) {
  static constexpr char TRUNCATED_NFC_PRESET[] = "04112233";
  static constexpr char CANONICAL_NFC_PRESET[] = "04112233445566";
  if (strcmp(uid, TRUNCATED_NFC_PRESET) == 0 &&
      uidSize >= sizeof(CANONICAL_NFC_PRESET)) {
    strcpy(uid, CANONICAL_NFC_PRESET);
  }
}

void normalizeUid(const MFRC522::Uid &rawUid, char *destination,
                  size_t destinationSize) {
  static constexpr char UID_HEX_DIGITS[] = "0123456789ABCDEF";
  size_t output = 0;
  for (byte index = 0; index < rawUid.size && output + 2 < destinationSize;
       ++index) {
    destination[output++] =
        UID_HEX_DIGITS[(rawUid.uidByte[index] >> 4) & 0x0F];
    destination[output++] = UID_HEX_DIGITS[rawUid.uidByte[index] & 0x0F];
  }
  destination[output] = '\0';
}

enum class ConfirmAction { None, Checkout, Clear };

// Debounced Confirm button: a short press-and-release checks out; holding it
// for 1.5 s clears the cart as soon as the time is reached, and the release
// that follows is ignored.
ConfirmAction readConfirmButton() {
  static bool rawState = HIGH;
  static bool stableState = HIGH;
  static bool pressArmed = false;
  static uint32_t changedAt = 0;
  static uint32_t pressedAt = 0;
  const bool currentState = digitalRead(CONFIRM_BUTTON_PIN);
  if (currentState != rawState) {
    rawState = currentState;
    changedAt = millis();
  }
  if (stableState != rawState && millis() - changedAt >= BUTTON_DEBOUNCE_MS) {
    stableState = rawState;
    if (stableState == LOW) {
      pressArmed = true;
      pressedAt = millis();
    } else if (pressArmed) {
      pressArmed = false;
      return ConfirmAction::Checkout;
    }
  }
  if (pressArmed && stableState == LOW && millis() - pressedAt >= CONFIRM_HOLD_MS) {
    pressArmed = false;
    return ConfirmAction::Clear;
  }
  return ConfirmAction::None;
}

// Debounced IR input (a push button stands in for the IR sensor, because
// Wokwi has no IR break-beam part). Reports both edges.
bool readIrChange(int &value) {
  static bool rawState = HIGH;
  static bool stableState = HIGH;
  static uint32_t changedAt = 0;
  const bool currentState = digitalRead(IR_SENSOR_PIN);
  if (currentState != rawState) {
    rawState = currentState;
    changedAt = millis();
  }
  if (stableState == rawState || millis() - changedAt < BUTTON_DEBOUNCE_MS) {
    return false;
  }
  stableState = rawState;
  value = stableState == LOW ? 1 : 0;
  return true;
}

void publishIrChange(int value) {
  const uint32_t inputMs = millis();
  const uint32_t sequence = inputSequence + 1;
  if (!mqttLink.publishSensor("ir", value, sequence, inputMs)) return;
  inputSequence = sequence;
  Serial.printf("TX|sensor|type=ir|value=%d|seq=%lu|ms=%lu|\r\n", value,
                static_cast<unsigned long>(sequence),
                static_cast<unsigned long>(inputMs));
}

// value is "confirm" (checkout) or "clear" (Confirm held down).
void publishButton(const char *value) {
  const uint32_t inputMs = millis();
  const uint32_t sequence = inputSequence + 1;
  if (!mqttLink.publishSensor("button", value, sequence, inputMs)) {
    rejectOffline(strcmp(value, "clear") == 0 ? "CLEAR" : "CONFIRM");
    return;
  }
  inputSequence = sequence;
  expectResponse("button");
  Serial.printf(
      "TX|sensor|type=button|value=%s|seq=%lu|ms=%lu|\r\n", value,
      static_cast<unsigned long>(sequence),
      static_cast<unsigned long>(inputMs));
}

// Reads a tag, normalises the UID and publishes it. The middleware decides
// what the scan means; the device only shows the answer.
void readRfid() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  char uid[MAX_UID_LENGTH + 1];
  normalizeUid(rfid.uid, uid, sizeof(uid));
  canonicalizeWokwiUid(uid, sizeof(uid));
  const uint32_t inputMs = millis();
  const uint32_t sequence = inputSequence + 1;
  if (mqttLink.publishRfid(uid, sequence, inputMs)) {
    inputSequence = sequence;
    expectResponse("rfid");
    Serial.printf("TX|rfid|uid=%s|seq=%lu|ms=%lu|\r\n", uid,
                  static_cast<unsigned long>(sequence),
                  static_cast<unsigned long>(inputMs));
  } else {
    rejectOffline("SCAN");
  }
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}
}  // namespace

void setup() {
  Serial.begin(115200);
  SPI.begin();
  Wire.begin();
  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(RED_LED_PIN, OUTPUT);
  pinMode(CONFIRM_BUTTON_PIN, INPUT_PULLUP);
  pinMode(IR_SENSOR_PIN, INPUT_PULLUP);
  digitalWrite(GREEN_LED_PIN, LOW);
  digitalWrite(RED_LED_PIN, LOW);
  ledcSetup(BUZZER_CHANNEL, 1000, 8);
  ledcAttachPin(BUZZER_PIN, BUZZER_CHANNEL);
  ledcWriteTone(BUZZER_CHANNEL, 0);
  rfid.PCD_Init();
  lcd.init();
  lcd.backlight();
  showReady();
  Serial.println("READY");
  mqttLink.begin(handleMqttCommand, handleMqttDisplay);
}

void loop() {
  mqttLink.loop();
  updateFeedback();
  updateScreens();
  updateResponseTimer();
  readRfid();
  int irValue = 0;
  if (readIrChange(irValue)) publishIrChange(irValue);
  const ConfirmAction confirm = readConfirmButton();
  if (confirm == ConfirmAction::Checkout) publishButton("confirm");
  if (confirm == ConfirmAction::Clear) publishButton("clear");
  // Yield between polls: a busy loop makes the Wokwi simulation run far slower
  // than real time, and the broker then drops the device for missed keepalives.
  delay(10);
}
