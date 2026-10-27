#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>

// Independent check stream: periodic observations do not consume button/cycle seq.
struct InventoryMonitor {
  explicit InventoryMonitor(uint32_t intervalMs=1000):period(intervalMs){}
  uint32_t sequence=0;
  uint32_t nextAt=0;
  uint32_t period;
  bool active=false;
  void begin(uint32_t now){active=true;nextAt=now+period;}
  void stop(){active=false;}
  bool due(uint32_t now) const {return active&&sequence<UINT32_MAX&&static_cast<int32_t>(now-nextAt)>=0;}
  uint32_t nextSequence(){if(sequence==UINT32_MAX){stop();return 0;}return sequence+1;}
  void published(uint32_t now){++sequence;nextAt=now+period;}
  void onDisplay(const char *type){
    if(!std::strcmp(type,"CHECKOUT_OK")||!std::strcmp(type,"SESSION_EXPIRED")||!std::strcmp(type,"CART_CLEARED"))stop();
  }
  static size_t sample(const bool *selected,const char *const *tags,size_t count,const char **out){
    size_t n=0;for(size_t i=0;i<count;++i)if(selected[i])out[n++]=tags[i];return n;
  }
};
