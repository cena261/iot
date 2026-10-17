#include "device_auth.h"

#include <cstdio>
#include <cstring>

namespace DeviceAuth {
namespace {
constexpr size_t SECRET_LEN = 32;

int hexValue(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

bool macOfText(const uint8_t *key, size_t keyLen, const char *text, uint8_t out[32]) {
  return hmacSha256(key, keyLen, reinterpret_cast<const uint8_t *>(text), strlen(text), out);
}

bool macHexOfText(const uint8_t *secret, const char *text, char out[65]) {
  uint8_t mac[32];
  if (!macOfText(secret, SECRET_LEN, text, mac)) return false;
  bytesToHex(mac, sizeof(mac), out);
  return true;
}
}  // namespace

bool hexToBytes(const char *hex, uint8_t *out, size_t outLen) {
  if (hex == nullptr || strlen(hex) != outLen * 2) return false;
  for (size_t i = 0; i < outLen; ++i) {
    const int high = hexValue(hex[2 * i]), low = hexValue(hex[2 * i + 1]);
    if (high < 0 || low < 0) return false;
    out[i] = static_cast<uint8_t>(high * 16 + low);
  }
  return true;
}

void bytesToHex(const uint8_t *in, size_t len, char *out) {
  static const char DIGITS[] = "0123456789abcdef";
  for (size_t i = 0; i < len; ++i) {
    out[2 * i] = DIGITS[in[i] >> 4];
    out[2 * i + 1] = DIGITS[in[i] & 0x0f];
  }
  out[2 * len] = '\0';
}

bool macEquals(const char *a, const char *b) {
  if (a == nullptr || b == nullptr || strlen(a) != 64 || strlen(b) != 64) return false;
  uint8_t diff = 0;
  for (size_t i = 0; i < 64; ++i) diff |= static_cast<uint8_t>(a[i] ^ b[i]);
  return diff == 0;
}

bool authMacHex(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId,
                uint32_t ts, const char *nonce, char out[65]) {
  char text[192];
  const int n = snprintf(text, sizeof(text), "auth|%s|%s|%s|%lu|%s", deviceId, bootId, connectionId,
                         static_cast<unsigned long>(ts), nonce);
  return n > 0 && static_cast<size_t>(n) < sizeof(text) && macHexOfText(secret, text, out);
}

bool resultMacHex(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId,
                  const char *nonce, const char *result, const char *tail, char out[65]) {
  char text[192];
  const int n = snprintf(text, sizeof(text), "result|%s|%s|%s|%s|%s|%s", deviceId, bootId, connectionId, nonce,
                         result, tail);
  return n > 0 && static_cast<size_t>(n) < sizeof(text) && macHexOfText(secret, text, out);
}

bool deriveSessionKey(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId,
                      const char *nonce, const char *serverNonce, uint8_t key[32]) {
  char text[192];
  const int n = snprintf(text, sizeof(text), "session|%s|%s|%s|%s|%s", deviceId, bootId, connectionId, nonce,
                         serverNonce);
  return n > 0 && static_cast<size_t>(n) < sizeof(text) && macOfText(secret, SECRET_LEN, text, key);
}

bool signBody(const uint8_t key[32], const char *body, char *wire, size_t wireCap) {
  static const char EMPTY_MAC[] = ",\"mac\":\"\"}";
  const size_t len = body == nullptr ? 0 : strlen(body);
  if (len == 0 || body[len - 1] != '}' || wire == nullptr || wireCap < len + 75) return false;
  // The canonical text is built in the wire buffer first, then overwritten.
  memcpy(wire, body, len - 1);
  memcpy(wire + len - 1, EMPTY_MAC, sizeof(EMPTY_MAC));
  uint8_t mac[32];
  if (!macOfText(key, 32, wire, mac)) return false;
  char macHex[65];
  bytesToHex(mac, sizeof(mac), macHex);
  snprintf(wire + len - 1, wireCap - (len - 1), ",\"mac\":\"%s\"}", macHex);
  return true;
}
}  // namespace DeviceAuth
