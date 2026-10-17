// Compiles the firmware auth helpers on the host (HMAC from CommonCrypto) and
// checks they produce exactly what the Node-RED auth library expects.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const auth=createRequire(import.meta.url)('../../middleware/node-red/data/lib/device-auth.cjs');
const SECRET='00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
const P={deviceId:'checkout01',bootId:'89ABCDEF',connectionId:'13579BDF',ts:1791712800,nonce:'0123456789abcdef'};
const SERVER_NONCE='fedcba9876543210';
const BODY='{"deviceId":"checkout01","seq":7,"epcs":["E2000017221101441890A001"]}';
test('firmware C++ auth helpers match device-auth.cjs byte for byte',t=>{
 if(process.platform!=='darwin'){t.skip('CommonCrypto requires macOS');return;}
 const dir=mkdtempSync(join(tmpdir(),'n18-auth-'));
 try{
  writeFileSync(join(dir,'main.cpp'),`#include "device_auth.h"
#include <CommonCrypto/CommonHMAC.h>
#include <cassert>
#include <cstdio>
#include <cstring>
namespace DeviceAuth {
bool hmacSha256(const uint8_t *key,size_t keyLen,const uint8_t *msg,size_t msgLen,uint8_t out[32]){CCHmac(kCCHmacAlgSHA256,key,keyLen,msg,msgLen,out);return true;}
}
int main(){
 uint8_t secret[32],key[32];char hex[65],wire[256];
 assert(DeviceAuth::hexToBytes("${SECRET}",secret,32));
 assert(DeviceAuth::authMacHex(secret,"${P.deviceId}","${P.bootId}","${P.connectionId}",${P.ts}u,"${P.nonce}",hex));puts(hex);
 assert(DeviceAuth::resultMacHex(secret,"${P.deviceId}","${P.bootId}","${P.connectionId}","${P.nonce}","PASS","${SERVER_NONCE}",hex));puts(hex);
 assert(DeviceAuth::resultMacHex(secret,"${P.deviceId}","${P.bootId}","${P.connectionId}","","FAIL","reauth-required",hex));puts(hex);
 assert(DeviceAuth::deriveSessionKey(secret,"${P.deviceId}","${P.bootId}","${P.connectionId}","${P.nonce}","${SERVER_NONCE}",key));DeviceAuth::bytesToHex(key,32,hex);puts(hex);
 const char *body=${JSON.stringify(BODY)};
 assert(DeviceAuth::signBody(key,body,wire,sizeof wire));puts(wire);
 assert(!DeviceAuth::signBody(key,body,wire,strlen(body)+74));
 assert(!DeviceAuth::signBody(key,"{\\"a\\":1",wire,sizeof wire));
 assert(DeviceAuth::macEquals(hex,hex));
}
`);
  execFileSync('c++',['-std=c++17','-Ifirmware/src',resolve('firmware/src/device_auth.cpp'),join(dir,'main.cpp'),'-o',join(dir,'auth')],{stdio:'pipe'});
  const [authMac,passMac,failMac,sessionKey,wire]=execFileSync(join(dir,'auth'),{encoding:'utf8'}).trim().split('\n');
  assert.equal(authMac,auth.authMac(SECRET,P));
  assert.equal(passMac,auth.resultMac(SECRET,{...P,result:'PASS',serverNonce:SERVER_NONCE}));
  assert.equal(failMac,auth.resultMac(SECRET,{...P,nonce:'',result:'FAIL',reason:'reauth-required'}));
  const key=auth.deriveSessionKey(SECRET,P,SERVER_NONCE);
  assert.equal(sessionKey,key.toString('hex'));
  assert.equal(wire,auth.signBody(key,BODY));
  assert.deepEqual(auth.verifyUplink(key,wire),{ok:true});
 }finally{rmSync(dir,{recursive:true,force:true});}
});
