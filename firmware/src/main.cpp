// Smart Checkout edge device (week 5): reads RFID, the Confirm button and the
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
#include "checkout_guidance.h"
#include "inventory_monitor.h"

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
const char *const BASKET_EPCS[] = {
 "E2000017221101441890A001", "E2000017221101441890A002",
 "E2000017221101441890A003", "E2000017221101441890A004",
 "E2000017221101441890A005", "E2000017221101441890A006"
};
bool selected[6] = {};
const char *captured[6] = {};
size_t capturedCount = 0;
char inventorySession[32] = {};
CheckoutGuidance guidance;
InventoryMonitor inventoryMonitor{AppConfig::INVENTORY_CHECK_INTERVAL_MS};
bool cyclePending = false;
uint32_t cycleDueAt = 0;
uint64_t capturedEpoch = 0;
uint64_t lastDisplayRevision = 0;
void cancelInventory() {
  cyclePending = false; inventorySession[0] = 0; guidance.resetBasket();inventoryMonitor.stop();
  responsePending = false; mqttLink.setSession("");
}
void resetMqttGeneration() {cancelInventory();lastDisplayRevision=0;}
void handleMqttMode(const ModeMessage &) { resetMqttGeneration(); }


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
  if (guidance.holdingReceipt(millis())) {
    printPaddedLine(guidance.line1,0);printPaddedLine(guidance.line2,1);return;
  }
  if (mqttLink.bulk() && guidance.ready()) {
    printPaddedLine(guidance.line1, 0);
    printPaddedLine(guidance.line2, 1);
    return;
  }
  printPaddedLine("SMART CHECKOUT", 0);
  printPaddedLine(mqttLink.bulk() ? "PLACE BASKET" : "SCAN ITEM", 1);
}

// Device-side message (offline, no response); returns to READY on its own.
void showLocalMessage(const char *line1, const char *line2, uint32_t holdMs) {
  remoteDisplayActive = false;  // a local screen replaces any remote hold
  localScreenActive = true;
  localScreenResetAt = millis() + holdMs;
  printPaddedLine(line1, 0);
  printPaddedLine(line2, 1);
}

// A verified auth FAIL: the device stays silent until it authenticates again.
void handleAuthFail(const char *) {
  showLocalMessage("AUTH FAILED", "CHECK DEVICE", AppConfig::AUTH_FAIL_RETRY_MS);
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
  if(message.revision <= lastDisplayRevision) return;
  const bool bulk = mqttLink.bulk();
  if (bulk) {
    const bool receiptRelease=guidance.matchesReceiptRelease(message.type,message.sessionId,message.line1,message.line2);
    if (message.modeEpoch != mqttLink.epoch() || (!receiptRelease &&
        (!inventorySession[0] || strcmp(message.sessionId,inventorySession)))) return;
    lastDisplayRevision=message.revision;
    guidance.receive(message.type,message.sessionId,message.line1,message.line2,millis());
    inventoryMonitor.onDisplay(message.type);
    if (strcmp(message.type,"BASKET_READY") == 0) {
      mqttLink.setSession(guidance.session);
    } else if (strcmp(message.type,"CHECKOUT_OK") == 0 ||
               strcmp(message.type,"SESSION_EXPIRED") == 0 ||
               strcmp(message.type,"CART_CLEARED") == 0) {
      inventorySession[0] = 0; mqttLink.setSession("");
    } else if(strcmp(message.type,"INVENTORY_ERROR")==0||strcmp(message.type,"EMPTY_BASKET")==0) {
      mqttLink.setSession(""); // keep monitoring to recover unknown/empty baskets
    }
    // The cycle-1 acknowledgement cannot satisfy the cycle-2 watchdog.
    if (strcmp(message.type,"INVENTORY_START") == 0) return;
  }
  if(!bulk)guidance.receive(message.type,message.sessionId,message.line1,message.line2,millis());
  lastDisplayRevision=message.revision;
  responsePending = false;  // the correlated middleware response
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
  Serial.printf("RX|display|type=%s|line1=%s|line2=%s|session=%s|epoch=%llu|order=%s|revision=%llu|ms=%lu|\r\n",
                message.type, message.line1, message.line2, message.sessionId, message.modeEpoch,message.orderId,message.revision,
                static_cast<unsigned long>(millis()));
}

// Returns the LCD to the ready screen when a remote or local message expires.
void updateScreens() {
  if(guidance.expireReceipt(millis()))showReady();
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

// Debounced Confirm button: one event per press-and-release cycle.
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

// Debounced IR input (a push button stands in for the IR sensor, see
// docs/decisions/connectivity-spike.md). Reports both edges.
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

uint32_t nextInputSequence() {
  if (inputSequence == UINT32_MAX) {
    showLocalMessage("RESTART DEVICE","SEQ EXHAUSTED",3000);
    Serial.println("INPUT_REJECTED|reason=sequence-exhausted|"); return 0;
  }
  return inputSequence+1;
}
void publishIrChange(int value) {
  const uint32_t inputMs = millis();
  const uint32_t sequence = nextInputSequence();
  if(sequence==0) return;
  if (!mqttLink.publishSensor("ir", value, sequence, inputMs)) return;
  inputSequence = sequence;
  Serial.printf("TX|sensor|type=ir|value=%d|seq=%lu|ms=%lu|\r\n", value,
                static_cast<unsigned long>(sequence),
                static_cast<unsigned long>(inputMs));
}

void publishConfirm() {
  if(guidance.holdingReceipt(millis())) {showLocalMessage("PAYMENT OK","TAKE YOUR ITEMS",1000);return;}
  if (!mqttLink.synchronized()) { rejectOffline("CONFIRM"); return; }
  if (mqttLink.bulk() && !guidance.ready()) {
    Serial.println("CONFIRM_REJECTED|reason=no-ready-session|");
    showLocalMessage("PLACE BASKET", "FIRST", 2000);
    return;
  }
  const uint32_t inputMs = millis();
  const uint32_t sequence = nextInputSequence();
  if(sequence==0) return;
  if (!mqttLink.publishSensor("button", "confirm", sequence, inputMs)) {
    rejectOffline("CONFIRM");
    return;
  }
  inputSequence = sequence;
  expectResponse("button");
  // Confirm opens/starts payment; keep the basket identity until final success.
  Serial.printf(
      "TX|sensor|type=button|value=confirm|seq=%lu|ms=%lu|\r\n",
      static_cast<unsigned long>(sequence),
      static_cast<unsigned long>(inputMs));
}

// Reads a tag, normalises the UID and publishes it. The middleware decides
// what the scan means; the device only shows the answer.
void readRfid() {
  if(guidance.holdingReceipt(millis()))return;
  if (mqttLink.bulk()) return;
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  if (!mqttLink.synchronized()) {
    rejectOffline("SCAN");rfid.PICC_HaltA();rfid.PCD_StopCrypto1();return;
  }
  char uid[MAX_UID_LENGTH + 1];
  normalizeUid(rfid.uid, uid, sizeof(uid));
  canonicalizeWokwiUid(uid, sizeof(uid));
  const uint32_t inputMs = millis();
  const uint32_t sequence = nextInputSequence();
  if(sequence==0) {rfid.PICC_HaltA();rfid.PCD_StopCrypto1();return;}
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

bool selectorRaw[6] = {};
uint32_t selectorChangedAt[6] = {};

// The basket starts as whatever the switches already show at power-on.
void initSelectors() {
  for (size_t i=0;i<6;++i) {
    selectorRaw[i]=digitalRead(AppConfig::TAG_SELECTOR_PINS[i])==LOW;
    selected[i]=selectorRaw[i];
  }
}

// A switch in the ON position (pin pulled to GND) means the item is in the basket.
void readSelectors() {
  for (size_t i=0;i<6;++i) {
    bool current=digitalRead(AppConfig::TAG_SELECTOR_PINS[i])==LOW;
    if(current!=selectorRaw[i]) {selectorRaw[i]=current;selectorChangedAt[i]=millis();}
    if(selectorRaw[i]==selected[i] || millis()-selectorChangedAt[i]<BUTTON_DEBOUNCE_MS) continue;
    selected[i]=selectorRaw[i];size_t count=0;
    for(bool member:selected) if(member) ++count;
    Serial.printf("SELECTOR|tag=%u|selected=%u|count=%u|\r\n",unsigned(i+1),unsigned(selected[i]),unsigned(count));
    char line1[17],line2[17];
    snprintf(line1,sizeof(line1),"TAG %u %s",unsigned(i+1),selected[i]?"ON":"OFF");
    snprintf(line2,sizeof(line2),"SELECTED %u",unsigned(count));
    showLocalMessage(line1,line2,1500);
  }
}
void startInventorySession() {
  if(guidance.holdingReceipt(millis())) {showLocalMessage("PAYMENT OK","TAKE YOUR ITEMS",1000);return;}
  cancelInventory();
  if (!mqttLink.synchronized()) { rejectOffline("BASKET"); return; }
  if(inputSequence>=UINT32_MAX-1) {showLocalMessage("RESTART DEVICE","SEQ EXHAUSTED",3000);return;}
  uint32_t sequence=nextInputSequence();
  if(sequence==0) return;
  snprintf(inventorySession,sizeof(inventorySession),"INV-%s-%08lX",mqttLink.bootId(),static_cast<unsigned long>(sequence));
  capturedCount=0;
  capturedCount=InventoryMonitor::sample(selected,BASKET_EPCS,6,captured);
  capturedEpoch=mqttLink.epoch();
  if(!mqttLink.publishInventory(inventorySession,1,captured,capturedCount,sequence,millis())) {
    cancelInventory();rejectOffline("BASKET");return;
  }
  inputSequence=sequence;cyclePending=true;cycleDueAt=millis()+AppConfig::INVENTORY_CYCLE_GAP_MS;
  Serial.printf("TX|inventory|session=%s|conn=%s|cycle=1|count=%u|seq=%lu|ms=%lu|\r\n",inventorySession,mqttLink.connectionId(),unsigned(capturedCount),static_cast<unsigned long>(sequence),static_cast<unsigned long>(millis()));
  showLocalMessage("READING BASKET","PLEASE WAIT",1000);
}
void updateInventorySession() {
  if(!cyclePending || static_cast<int32_t>(millis()-cycleDueAt)<0) return;
  cyclePending=false;
  capturedCount=InventoryMonitor::sample(selected,BASKET_EPCS,6,captured);
  uint32_t sequence=nextInputSequence();
  if(sequence==0) {cancelInventory();return;}
  if(!mqttLink.synchronized() || capturedEpoch!=mqttLink.epoch() || sequence==0 ||
     !mqttLink.publishInventory(inventorySession,2,captured,capturedCount,sequence,millis())) {
    cancelInventory();rejectOffline("BASKET");return;
  }
  inputSequence=sequence;expectResponse("inventory");inventoryMonitor.begin(millis());
  Serial.printf("TX|inventory|session=%s|conn=%s|cycle=2|count=%u|seq=%lu|ms=%lu|\r\n",inventorySession,mqttLink.connectionId(),unsigned(capturedCount),static_cast<unsigned long>(sequence),static_cast<unsigned long>(millis()));
}
void updateBasketChecks() {
  if(!inventoryMonitor.due(millis()))return;
  const uint32_t checkSeq=inventoryMonitor.nextSequence();if(!checkSeq)return;
  const char *current[6];const size_t count=InventoryMonitor::sample(selected,BASKET_EPCS,6,current);
  if(!mqttLink.synchronized()||!mqttLink.bulk()||!inventorySession[0]||
     !mqttLink.publishInventoryCheck(inventorySession,current,count,checkSeq,millis())) {
    cancelInventory();rejectOffline("BASKET CHECK");return;
  }
  inventoryMonitor.published(millis());
  Serial.printf("TX|inventory_check|session=%s|count=%u|seq=%lu|ms=%lu|\r\n",inventorySession,unsigned(count),static_cast<unsigned long>(checkSeq),static_cast<unsigned long>(millis()));
}
}  // namespace

void setup() {
  Serial.begin(115200);
  SPI.begin(AppConfig::RFID_SCK_PIN, AppConfig::RFID_MISO_PIN, AppConfig::RFID_MOSI_PIN, RFID_SS_PIN);
  Wire.begin(AppConfig::LCD_SDA_PIN, AppConfig::LCD_SCL_PIN);
  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(RED_LED_PIN, OUTPUT);
  pinMode(CONFIRM_BUTTON_PIN, INPUT_PULLUP);
  pinMode(IR_SENSOR_PIN, INPUT_PULLUP);
  for(uint8_t pin:AppConfig::TAG_SELECTOR_PINS) pinMode(pin,INPUT_PULLUP);
  initSelectors();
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
  mqttLink.onAuthFail(handleAuthFail);
  mqttLink.begin(handleMqttCommand, handleMqttDisplay, handleMqttMode, resetMqttGeneration);
}

void loop() {
  mqttLink.loop();
  updateFeedback();
  updateScreens();
  updateResponseTimer();
  readSelectors();
  updateInventorySession();
  updateBasketChecks();
  readRfid();
  int irValue = 0;
  if (readIrChange(irValue)) {
    if (mqttLink.bulk()) { if(irValue==1) startInventorySession(); }
    else if(mqttLink.synchronized()) publishIrChange(irValue);
  }
  if (readConfirmPress()) publishConfirm();
  // Yield between scans so Wokwi can advance idle time instead of busy-spinning.
  delay(10);
}
