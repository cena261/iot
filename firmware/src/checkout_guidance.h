#pragma once
#include <cstring>
#include <cstdint>

// The display hold expires after a few seconds, but the basket and payment
// instructions remain valid until the server reports completion or an abort.
struct CheckoutGuidance {
  char session[32] = {};
  char line1[17] = {};
  char line2[17] = {};
  char receiptSession[32] = {};
  bool receiptActive = false;
  uint32_t receiptUntil = 0;
  bool ready() const { return session[0] != '\0'; }
  void reset() { session[0] = line1[0] = line2[0] = receiptSession[0] = '\0'; receiptActive=false; }
  void resetBasket() { session[0]='\0'; if(!receiptActive)line1[0]=line2[0]='\0'; }
  bool holdingReceipt(uint32_t now) const { return receiptActive && static_cast<int32_t>(now-receiptUntil)<0; }
  bool expireReceipt(uint32_t now) {
    if(!receiptActive || holdingReceipt(now))return false;
    reset(); return true;
  }
  bool matchesReceiptRelease(const char *type,const char *id,const char *first,const char *second) const {
    return receiptActive && !std::strcmp(type,"INFO") && !std::strcmp(id,receiptSession) &&
      !std::strcmp(first,"THANK YOU") && !std::strcmp(second,"PLACE BASKET");
  }
  void receive(const char *type, const char *currentSession,
               const char *first, const char *second, uint32_t now=0) {
    if(matchesReceiptRelease(type,currentSession,first,second)){reset();return;}
    if(!std::strcmp(type,"CHECKOUT_OK")) {
      std::strncpy(receiptSession,currentSession,sizeof(receiptSession)-1);
      receiptSession[sizeof(receiptSession)-1]='\0';
      session[0]='\0';receiptActive=true;receiptUntil=now+15000;
      std::strcpy(line1,"PAYMENT OK");std::strcpy(line2,"TAKE YOUR ITEMS");return;
    }
    if (!std::strcmp(type, "BASKET_READY")) {
      receiptActive=false;receiptSession[0]='\0';
      std::strncpy(session, currentSession, sizeof(session)-1);
      session[sizeof(session)-1] = '\0';
    } else if (!std::strcmp(type,"INVENTORY_ERROR") ||
               !std::strcmp(type,"EMPTY_BASKET") || !std::strcmp(type,"SESSION_EXPIRED") ||
               !std::strcmp(type,"CART_CLEARED")) {
      reset(); return;
    } else if (std::strcmp(type,"INFO") || !ready()) return;
    std::strncpy(line1, first, sizeof(line1)-1); line1[sizeof(line1)-1] = '\0';
    std::strncpy(line2, second, sizeof(line2)-1); line2[sizeof(line2)-1] = '\0';
  }
};
