#pragma once
#include <Arduino.h>
namespace InventoryCodec {
bool build(char *out, size_t capacity, const char *deviceId,
           const char *bootId, const char *connectionId, uint64_t epoch,
           const char *sessionId, uint8_t cycle, const char *const *epcs,
           size_t count, uint32_t seq, uint32_t inputMs, uint32_t ts);
bool buildCheck(char *out, size_t capacity, const char *deviceId,
                const char *bootId, const char *connectionId, uint64_t epoch,
                const char *sessionId, const char *const *epcs,
                size_t count, uint32_t seq, uint32_t inputMs, uint32_t ts);
}
