#include "inventory_codec.h"
#include <ArduinoJson.h>
#include <cstring>
namespace InventoryCodec {
bool build(char *out, size_t capacity, const char *deviceId,
           const char *bootId, const char *connectionId, uint64_t epoch,
           const char *sessionId, uint8_t cycle, const char *const *epcs,
           size_t count, uint32_t seq, uint32_t inputMs, uint32_t ts) {
  if (count > 16 || (cycle != 1 && cycle != 2) || capacity == 0) return false;
  JsonDocument doc;
  doc["schema"] = 1; doc["deviceId"] = deviceId;
  doc["bootId"] = bootId; doc["connectionId"] = connectionId;
  doc["modeEpoch"] = epoch; doc["sessionId"] = sessionId;
  doc["cycle"] = cycle; doc["complete"] = cycle == 2;
  doc["source"] = "wokwi-basket"; doc["seq"] = seq;
  doc["ms"] = inputMs; doc["ts"] = ts;
  JsonArray tags = doc["epcs"].to<JsonArray>();
  for (size_t i = 0; i < count; ++i) {
    if (!epcs[i] || strlen(epcs[i]) != 24) return false;
    for (size_t j = 0; j < 24; ++j)
      if (!((epcs[i][j] >= '0' && epcs[i][j] <= '9') ||
            (epcs[i][j] >= 'A' && epcs[i][j] <= 'F'))) return false;
    for (size_t j = 0; j < i; ++j) if (strcmp(epcs[i], epcs[j]) == 0) return false;
    tags.add(epcs[i]);
  }
  const size_t size = measureJson(doc);
  // MQTT fixed header + topic length + packet id, including a conservative bound,
  // plus the 74-byte ,"mac":"…" suffix that signing appends.
  const size_t packet = size + strlen(deviceId) + strlen("smartcheckout//inventory") + 9;
  if (size + 75 > capacity || packet + 74 >= 1024) return false;
  return serializeJson(doc, out, capacity) == size;
}
}
