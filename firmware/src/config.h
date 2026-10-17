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
constexpr uint8_t RFID_SS_PIN = 5;
constexpr uint8_t RFID_RST_PIN = 16;
constexpr uint8_t GREEN_LED_PIN = 25;
constexpr uint8_t RED_LED_PIN = 26;
constexpr uint8_t BUZZER_PIN = 27;
constexpr uint8_t BUZZER_CHANNEL = 0;
constexpr uint8_t CONFIRM_BUTTON_PIN = 32;
constexpr uint8_t IR_SENSOR_PIN = 33;

// tag5 uses input-only GPIO35 with an external 10 kOhm pull-up: in Wokwi, GPIO15
// (strapping/JTAG MTDO) stays driven low after setup, even with a pull-up.
constexpr uint8_t TAG_SELECTOR_PINS[] = {2, 4, 13, 14, 35, 17};
constexpr uint32_t INVENTORY_CYCLE_GAP_MS = 300;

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
