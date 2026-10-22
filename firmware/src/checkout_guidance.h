#pragma once
#include <cstring>

// The display hold expires after a few seconds, but the basket and payment
// instructions remain valid until the server reports completion or an abort.
struct CheckoutGuidance {
  char session[32] = {};
  char line1[17] = {};
  char line2[17] = {};
  bool ready() const { return session[0] != '\0'; }
  void reset() { session[0] = line1[0] = line2[0] = '\0'; }
  void receive(const char *type, const char *currentSession,
               const char *first, const char *second) {
    if (!std::strcmp(type, "BASKET_READY")) {
      std::strncpy(session, currentSession, sizeof(session)-1);
      session[sizeof(session)-1] = '\0';
    } else if (!std::strcmp(type,"CHECKOUT_OK") || !std::strcmp(type,"INVENTORY_ERROR") ||
               !std::strcmp(type,"EMPTY_BASKET") || !std::strcmp(type,"SESSION_EXPIRED") ||
               !std::strcmp(type,"CART_CLEARED")) {
      reset(); return;
    } else if (std::strcmp(type,"INFO") || !ready()) return;
    std::strncpy(line1, first, sizeof(line1)-1); line1[sizeof(line1)-1] = '\0';
    std::strncpy(line2, second, sizeof(line2)-1); line2[sizeof(line2)-1] = '\0';
  }
};
