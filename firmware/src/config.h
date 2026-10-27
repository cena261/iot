// Pins, timings and build-time credentials for the Smart Checkout device.
// MQTT_HOST/USER/PASS/DEVICE_ID come from the .env through platformio.ini
// build flags, so no credential is stored in the repository.
#pragma once

#include <Arduino.h>

#ifndef MQTT_HOST
#define MQTT_HOST ""
#endif

#ifndef MQTT_USER
#define MQTT_USER ""
#endif

#ifndef MQTT_PASS
#define MQTT_PASS ""
#endif

#ifndef DEVICE_ID
#define DEVICE_ID ""
#endif

#ifndef DEVICE_AUTH_SECRET
#define DEVICE_AUTH_SECRET ""
#endif

static_assert(sizeof(MQTT_HOST) > 1, "HIVEMQ_HOST must not be empty");
static_assert(sizeof(MQTT_USER) > 1, "HIVEMQ_DEVICE_USER must not be empty");
static_assert(sizeof(MQTT_PASS) > 1, "HIVEMQ_DEVICE_PASS must not be empty");
static_assert(sizeof(DEVICE_AUTH_SECRET) == 65, "DEVICE_AUTH_SECRET must be 64 hex chars");

namespace AppConfig {
// Pins follow the board edge order so every Wokwi wire runs straight: the
// MFRC522 pin column lines up with GPIO21/19/18/5 and the basket DIP switch
// with GPIO32/33/25/26/27/14. SPI and I2C are routed through the GPIO matrix.
constexpr uint8_t RFID_SS_PIN = 21;
constexpr uint8_t RFID_SCK_PIN = 19;
constexpr uint8_t RFID_MOSI_PIN = 18;
constexpr uint8_t RFID_MISO_PIN = 5;
// RST is tied to 3.3 V; the MFRC522 library then resets the chip in software.
constexpr uint8_t RFID_RST_PIN = UINT8_MAX;
constexpr uint8_t LCD_SDA_PIN = 23;
constexpr uint8_t LCD_SCL_PIN = 22;
constexpr uint8_t GREEN_LED_PIN = 16;
constexpr uint8_t RED_LED_PIN = 4;
constexpr uint8_t BUZZER_PIN = 2;
constexpr uint8_t BUZZER_CHANNEL = 0;
constexpr uint8_t CONFIRM_BUTTON_PIN = 17;
constexpr uint8_t IR_SENSOR_PIN = 13;

// Basket DIP switch: switch n ON (pin pulled to GND) = item n is in the basket.
// GPIO15 is avoided: in Wokwi it stays driven low after setup, even with a pull-up.
constexpr uint8_t TAG_SELECTOR_PINS[] = {32, 33, 25, 26, 27, 14};
constexpr uint32_t INVENTORY_CYCLE_GAP_MS = 300;
constexpr uint32_t INVENTORY_CHECK_INTERVAL_MS = 1000;

constexpr uint16_t MQTT_PORT = 8883;
constexpr uint16_t MQTT_BUFFER_SIZE = 1024;
constexpr uint16_t MQTT_KEEPALIVE_SECONDS = 15;
// Bounds on one blocking connect attempt (TCP connect, TLS handshake, CONNACK).
constexpr uint32_t TCP_CONNECT_TIMEOUT_S = 5;
constexpr uint32_t TLS_HANDSHAKE_TIMEOUT_S = 10;
constexpr uint16_t MQTT_SOCKET_TIMEOUT_S = 5;
// A reconnect command this soon after connecting is ignored, so a retained
// command cannot trap the device in a reconnect loop.
constexpr uint32_t RECONNECT_COMMAND_GUARD_MS = 3000;
constexpr uint32_t WIFI_RETRY_MS = 5000;
constexpr const char *MQTT_HOST_VALUE = MQTT_HOST;
constexpr const char *MQTT_USER_VALUE = MQTT_USER;
constexpr const char *MQTT_PASS_VALUE = MQTT_PASS;
constexpr const char *DEVICE_ID_VALUE =
    DEVICE_ID[0] == '\0' ? "checkout01" : DEVICE_ID;
constexpr const char *FW_VERSION = "bulk-v1";
constexpr const char *DEVICE_AUTH_SECRET_VALUE = DEVICE_AUTH_SECRET;
// A sent auth request with no verified answer is retried with a new nonce.
constexpr uint32_t AUTH_TIMEOUT_MS = 5000;
constexpr uint32_t AUTH_FAIL_RETRY_MS = 10000;
// Session lifetime accepted from a PASS, and how early the device renews it.
constexpr uint32_t AUTH_MIN_SESSION_S = 120;
constexpr uint32_t AUTH_MAX_SESSION_S = 86400;
constexpr uint32_t AUTH_RENEW_BEFORE_S = 60;
}  // namespace AppConfig
