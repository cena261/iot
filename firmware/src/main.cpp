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
constexpr uint32_t DUPLICATE_WINDOW_MS = 2000;
constexpr uint32_t BUTTON_DEBOUNCE_MS = 50;
constexpr uint32_t CHECKOUT_VIEW_MS = 1500;
constexpr uint8_t MAX_CART_ITEMS = 5;
constexpr uint8_t MAX_UID_STAMPS = 8;
constexpr size_t MAX_UID_LENGTH = 14;

struct Product {
  const char *uid;
  const char *sku;
  const char *name;
  uint32_t priceVnd;
};

struct CartItem {
  const Product *product;
  uint16_t quantity;
};

struct UidStamp {
  char uid[MAX_UID_LENGTH + 1];
  uint32_t processedAt;
  bool used;
};

const Product PRODUCTS[] = {
    {"A1B2C3D4", "SP001", "Coca Cola", 10000},
    {"11223344", "SP002", "Oreo", 12000},
    {"55667788", "SP003", "Milk", 8000},
    {"AABBCCDD", "SP004", "Bread", 7000},
    {"04112233445566", "SP005", "Water", 5000},
};

MFRC522 rfid(RFID_SS_PIN, RFID_RST_PIN);
LiquidCrystal_I2C lcd(0x27, 16, 2);
MqttLink mqttLink;
CartItem cart[MAX_CART_ITEMS] = {};
UidStamp uidStamps[MAX_UID_STAMPS] = {};
uint8_t cartRows = 0;
uint16_t totalQuantity = 0;
uint32_t cartTotalVnd = 0;
uint32_t feedbackEndsAt = 0;
uint32_t buzzerEndsAt = 0;
uint32_t checkoutResetAt = 0;
bool feedbackActive = false;
bool buzzerActive = false;
bool checkoutPending = false;
bool remoteDisplayActive = false;
uint32_t remoteDisplayResetAt = 0;
uint32_t inputSequence = 0;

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
  printPaddedLine("SMART CHECKOUT", 0);
  printPaddedLine("SCAN ITEM", 1);
}

void showItemAdded(const Product &product, uint16_t quantity) {
  remoteDisplayActive = false;  // a local screen replaces any remote hold
  char summary[17];
  snprintf(summary, sizeof(summary), "Q%u T%lu", quantity,
           static_cast<unsigned long>(cartTotalVnd));
  printPaddedLine(product.name, 0);
  printPaddedLine(summary, 1);
}

void showError(const char *message) {
  remoteDisplayActive = false;  // a local screen replaces any remote hold
  char summary[17];
  snprintf(summary, sizeof(summary), "TOTAL %lu",
           static_cast<unsigned long>(cartTotalVnd));
  printPaddedLine(message, 0);
  printPaddedLine(summary, 1);
}

void showCheckout(uint32_t total, uint16_t quantity) {
  remoteDisplayActive = false;  // a local screen replaces any remote hold
  char summary[17];
  snprintf(summary, sizeof(summary), "Q%u T%lu", quantity,
           static_cast<unsigned long>(total));
  printPaddedLine("CHECKOUT OK", 0);
  printPaddedLine(summary, 1);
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
  feedbackActive = (green || red) && message.holdMs > 0;
  feedbackEndsAt = millis() + message.holdMs;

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
  Serial.printf("RX|command|cmd=%s|\n", command);
}

void handleMqttDisplay(const DisplayMessage &message) {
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
  Serial.printf("RX|display|type=%s|line1=%s|line2=%s|ms=%lu|\n",
                message.type, message.line1, message.line2,
                static_cast<unsigned long>(millis()));
}

void updateRemoteDisplay() {
  if (!remoteDisplayActive ||
      static_cast<int32_t>(millis() - remoteDisplayResetAt) < 0) {
    return;
  }
  remoteDisplayActive = false;
  showReady();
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

const Product *findProduct(const char *uid) {
  for (const Product &product : PRODUCTS) {
    if (strcmp(product.uid, uid) == 0) {
      return &product;
    }
  }
  return nullptr;
}

bool isDuplicate(const char *uid, uint32_t now) {
  int8_t freeIndex = -1;
  uint8_t oldestIndex = 0;
  uint32_t oldestAge = 0;
  for (uint8_t index = 0; index < MAX_UID_STAMPS; ++index) {
    UidStamp &stamp = uidStamps[index];
    if (!stamp.used) {
      if (freeIndex < 0) freeIndex = index;
      continue;
    }
    if (strcmp(stamp.uid, uid) == 0) {
      if (now - stamp.processedAt < DUPLICATE_WINDOW_MS) return true;
      stamp.processedAt = now;
      return false;
    }
    const uint32_t age = now - stamp.processedAt;
    if (age >= oldestAge) {
      oldestAge = age;
      oldestIndex = index;
    }
  }
  const uint8_t target = freeIndex >= 0 ? static_cast<uint8_t>(freeIndex)
                                        : oldestIndex;
  strncpy(uidStamps[target].uid, uid, MAX_UID_LENGTH);
  uidStamps[target].uid[MAX_UID_LENGTH] = '\0';
  uidStamps[target].processedAt = now;
  uidStamps[target].used = true;
  return false;
}

uint16_t addProduct(const Product &product) {
  for (uint8_t index = 0; index < cartRows; ++index) {
    if (cart[index].product == &product) {
      ++cart[index].quantity;
      ++totalQuantity;
      cartTotalVnd += product.priceVnd;
      return cart[index].quantity;
    }
  }
  if (cartRows >= MAX_CART_ITEMS) return 0;
  cart[cartRows] = {&product, 1};
  ++cartRows;
  ++totalQuantity;
  cartTotalVnd += product.priceVnd;
  return 1;
}

void clearCart() {
  memset(cart, 0, sizeof(cart));
  memset(uidStamps, 0, sizeof(uidStamps));
  cartRows = 0;
  totalQuantity = 0;
  cartTotalVnd = 0;
}

void handleUid(const char *uid) {
  if (isDuplicate(uid, millis())) {
    showError("DUPLICATE");
    setFeedback(false, 700);
    Serial.printf("DUPLICATE_IGNORED|uid=%s|total=%lu\n", uid,
                  static_cast<unsigned long>(cartTotalVnd));
    return;
  }
  const Product *product = findProduct(uid);
  if (product == nullptr) {
    showError("UNKNOWN UID");
    setFeedback(false, 900);
    Serial.printf("UNKNOWN_UID|uid=%s|total=%lu\n", uid,
                  static_cast<unsigned long>(cartTotalVnd));
    return;
  }
  const uint16_t rowQuantity = addProduct(*product);
  if (rowQuantity == 0) {
    showError("CART FULL");
    setFeedback(false, 900);
    return;
  }
  showItemAdded(*product, rowQuantity);
  setFeedback(true, 700);
  Serial.printf("ITEM_ADDED|uid=%s|sku=%s|qty=%u|total=%lu\n", uid,
                product->sku, rowQuantity,
                static_cast<unsigned long>(cartTotalVnd));
}

bool readConfirmPress() {
  static bool rawState = HIGH;
  static bool stableState = HIGH;
  static bool pressArmed = false;
  static uint32_t changedAt = 0;
  const bool currentState = digitalRead(CONFIRM_BUTTON_PIN);
  if (currentState != rawState) {
    rawState = currentState;
    changedAt = millis();
  }
  if (stableState != rawState && millis() - changedAt >= BUTTON_DEBOUNCE_MS) {
    stableState = rawState;
    if (stableState == LOW) {
      pressArmed = true;
    } else if (pressArmed) {
      pressArmed = false;
      return true;
    }
  }
  return false;
}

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
  Serial.printf("TX|sensor|type=ir|value=%d|seq=%lu|ms=%lu|\n", value,
                static_cast<unsigned long>(sequence),
                static_cast<unsigned long>(inputMs));
}

void publishConfirm() {
  const uint32_t inputMs = millis();
  const uint32_t sequence = inputSequence + 1;
  if (!mqttLink.publishSensor("button", "confirm", sequence, inputMs)) return;
  inputSequence = sequence;
  Serial.printf(
      "TX|sensor|type=button|value=confirm|seq=%lu|ms=%lu|\n",
      static_cast<unsigned long>(sequence),
      static_cast<unsigned long>(inputMs));
}

void handleCheckout() {
  if (cartRows == 0) {
    showError("EMPTY CART");
    setFeedback(false, 900);
    Serial.println("EMPTY_CART|total=0");
    return;
  }
  const uint32_t confirmedTotal = cartTotalVnd;
  const uint16_t confirmedQuantity = totalQuantity;
  const uint8_t confirmedRows = cartRows;
  showCheckout(confirmedTotal, confirmedQuantity);
  setFeedback(true, CHECKOUT_VIEW_MS);
  checkoutResetAt = millis() + CHECKOUT_VIEW_MS;
  checkoutPending = true;
  Serial.printf(
      "CHECKOUT_CONFIRMED|total=%lu|totalQty=%u|distinctItems=%u\n",
      static_cast<unsigned long>(confirmedTotal), confirmedQuantity,
      confirmedRows);
  Serial.println("CHECKOUT_VIEW_READY");
}

void updateCheckout() {
  if (!checkoutPending || static_cast<int32_t>(millis() - checkoutResetAt) < 0)
    return;
  clearCart();
  checkoutPending = false;
  showReady();
  Serial.println("CART_RESET|total=0|totalQty=0|distinctItems=0");
}

void readRfid() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  char uid[MAX_UID_LENGTH + 1];
  normalizeUid(rfid.uid, uid, sizeof(uid));
  canonicalizeWokwiUid(uid, sizeof(uid));
  const uint32_t inputMs = millis();
  const uint32_t sequence = inputSequence + 1;
  if (mqttLink.publishRfid(uid, sequence, inputMs)) {
    inputSequence = sequence;
    Serial.printf("TX|rfid|uid=%s|seq=%lu|ms=%lu|\n", uid,
                  static_cast<unsigned long>(sequence),
                  static_cast<unsigned long>(inputMs));
  }
  handleUid(uid);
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
  updateCheckout();
  updateRemoteDisplay();
  if (checkoutPending) return;
  readRfid();
  int irValue = 0;
  if (readIrChange(irValue)) publishIrChange(irValue);
  if (readConfirmPress()) {
    publishConfirm();
    handleCheckout();
  }
}
