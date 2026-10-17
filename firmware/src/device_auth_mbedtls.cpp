// Device-side HMAC-SHA256 through mbedTLS, which Arduino-ESP32 already ships.
#include <mbedtls/md.h>

#include "device_auth.h"

namespace DeviceAuth {
bool hmacSha256(const uint8_t *key, size_t keyLen, const uint8_t *msg, size_t msgLen, uint8_t out[32]) {
  const mbedtls_md_info_t *info = mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  return info != nullptr && mbedtls_md_hmac(info, key, keyLen, msg, msgLen, out) == 0;
}
}  // namespace DeviceAuth
