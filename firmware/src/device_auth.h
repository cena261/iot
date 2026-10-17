// Device authentication helpers (docs/decisions/device-auth.md). Everything
// except hmacSha256 is plain C++ so the host test can compare it byte for byte
// with middleware/node-red/data/lib/device-auth.cjs.
#pragma once

#include <cstddef>
#include <cstdint>

namespace DeviceAuth {
// Implemented with mbedTLS on the device (device_auth_mbedtls.cpp).
bool hmacSha256(const uint8_t *key, size_t keyLen, const uint8_t *msg, size_t msgLen, uint8_t out[32]);

bool hexToBytes(const char *hex, uint8_t *out, size_t outLen);
void bytesToHex(const uint8_t *in, size_t len, char *out);
// Constant-time comparison of two 64-character MAC strings.
bool macEquals(const char *a, const char *b);
bool authMacHex(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId,
                uint32_t ts, const char *nonce, char out[65]);
bool resultMacHex(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId,
                  const char *nonce, const char *result, const char *tail, char out[65]);
bool deriveSessionKey(const uint8_t *secret, const char *deviceId, const char *bootId, const char *connectionId,
                      const char *nonce, const char *serverNonce, uint8_t key[32]);
// wire = body without its final '}' + ,"mac":"<hex>"} where the MAC covers the
// body with "mac":"". Fails when body does not end with '}' or wireCap < strlen(body) + 75.
bool signBody(const uint8_t key[32], const char *body, char *wire, size_t wireCap);
}  // namespace DeviceAuth
