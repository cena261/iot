// Exercise the actual firmware publisher with a recording MQTT transport.
// Only platform classes and the platform HMAC primitive are substituted. Method
// bodies come verbatim from mqtt_link.cpp, not from a separate test publisher.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

test('actual firmware basket-check publishing appends the session MAC and refuses unauthenticated/failed signing',()=>{
 const dir=mkdtempSync(join(tmpdir(),'n18-publish-'));
 try{
  const source=readFileSync('firmware/src/mqtt_link.cpp','utf8');
  function definition(name){
   const start=source.indexOf('bool '+name+'(');
   const end=source.indexOf('\n}',start);
   assert.ok(start>=0&&end>start,'Production publisher definition exists: '+name);
   return source.slice(start,end+2);
  }
  writeFileSync(join(dir,'Arduino.h'),'#pragma once\n#include <cstdint>\n#include <cstddef>\n');
  writeFileSync(join(dir,'test.cpp'),`#include <cstdint>
#include <cstddef>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <cassert>
#include <string>
#include "inventory_codec.h"
#include "device_auth.h"
namespace AppConfig {constexpr size_t MQTT_BUFFER_SIZE=1024;constexpr const char *DEVICE_ID_VALUE="checkout01";}
struct {template<class... T>void printf(const char *format,T... args){std::printf(format,args...);}} Serial;
int signingCalls=0;bool signingOk=true;
namespace DeviceAuth {
bool hmacSha256(const uint8_t *,size_t,const uint8_t *,size_t,uint8_t out[32]){
 ++signingCalls;if(!signingOk)return false;std::memset(out,0x42,32);return true;
}}
struct Transport {
 bool online=true;int sent=0;std::string topic,body;
 bool connected(){return online;}
 bool publish(const char *name,const char *payload,bool){++sent;topic=name;body=payload;return true;}
};
class MqttLink {public:
 enum class AuthState {Idle,Ok};AuthState authState_=AuthState::Ok;
 Transport client_;uint8_t sessionKey_[32]={};char bootId_[9]="89ABCDEF",connectionId_[9]="13579BDF";uint64_t modeEpoch_=4;
 bool synchronized() const{return true;}bool bulk() const{return true;}
 void buildTopic(char *out,size_t cap,const char *leaf)const{std::snprintf(out,cap,"smartcheckout/%s/%s",AppConfig::DEVICE_ID_VALUE,leaf);}
 bool publishJson(const char *,const char *,bool);
 bool publishInventoryCheck(const char *,const char *const *,size_t,uint32_t,uint32_t);
};
${definition('isSignedLeaf')}
${definition('MqttLink::publishJson')}
${definition('MqttLink::publishInventoryCheck')}
int main(){MqttLink link;const char *tags[]={"E2000017221101441890A001"};
 assert(link.publishInventoryCheck("INV-89ABCDEF-00000001",tags,1,1,1000));
 assert(signingCalls==1);assert(link.client_.topic=="smartcheckout/checkout01/inventory_check");
 assert(link.client_.body.find(",\\"mac\\":\\"")!=std::string::npos);puts(link.client_.body.c_str());
 link.authState_=MqttLink::AuthState::Idle;assert(!link.publishInventoryCheck("INV-89ABCDEF-00000001",tags,1,2,2000));assert(link.client_.sent==1);
 link.authState_=MqttLink::AuthState::Ok;signingOk=false;assert(!link.publishInventoryCheck("INV-89ABCDEF-00000001",tags,1,3,3000));assert(link.client_.sent==1);
 link.client_.online=false;assert(!link.publishInventoryCheck("INV-89ABCDEF-00000001",tags,1,4,4000));assert(link.client_.sent==1);
}
`);
  const exe=join(dir,process.platform==='win32'?'test.exe':'test');
  execFileSync('c++',['-std=c++17',`-I${dir}`,'-Ifirmware/src','-Ifirmware/.pio/libdeps/esp32dev/ArduinoJson/src',resolve('firmware/src/inventory_codec.cpp'),resolve('firmware/src/device_auth.cpp'),join(dir,'test.cpp'),'-o',exe],{stdio:'pipe'});
  const output=execFileSync(exe,{encoding:'utf8'}),wire=JSON.parse(output.split('\n')[0]);
  assert.equal(wire.mac,'42'.repeat(32));assert.equal(wire.seq,1);assert.equal(wire.schema,1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
