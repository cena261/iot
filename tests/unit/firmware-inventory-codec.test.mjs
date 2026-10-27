// Compile and execute the production C++ serializer on the host. Arduino.h is
// reduced to the two standard type headers this serializer actually uses.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
test('firmware C++ inventory serializer: protocol, bounds, duplicate/invalid EPC rejection',()=>{
 const dir=mkdtempSync(join(tmpdir(),'n18-codec-'));
 try{
 writeFileSync(join(dir,'Arduino.h'),'#pragma once\n#include <cstdint>\n#include <cstddef>\n');
 writeFileSync(join(dir,'codec.cpp'),`#include "inventory_codec.h"
#include <cassert>
#include <cstdio>
int main(){char out[1536];const char *tags[]={"E2000017221101441890A001","E2000017221101441890A002"};
auto build=[&](size_t capacity,int cycle,const char *const *epcs,size_t count){return InventoryCodec::build(out,capacity,"checkout01","89ABCDEF","13579BDF",4,"INV-89ABCDEF-00000001",cycle,epcs,count,cycle,1000,1791712800);};
assert(build(sizeof out,1,tags,2));puts(out);assert(build(sizeof out,2,tags,2));puts(out);
assert(!build(1,1,tags,2));assert(!build(0,1,tags,2));assert(!build(sizeof out,0,tags,2));assert(!build(sizeof out,3,tags,2));assert(!build(sizeof out,1,tags,17));
const char *duplicate[]={tags[0],tags[0]};assert(!build(sizeof out,1,duplicate,2));const char *invalid[]={"E2000017221101441890a001"};assert(!build(sizeof out,1,invalid,1));const char *shortTag[]={"ABC"};assert(!build(sizeof out,1,shortTag,1));const char *nullTag[]={nullptr};assert(!build(sizeof out,1,nullTag,1));
assert(build(sizeof out,2,nullptr,0));puts(out);
assert(InventoryCodec::buildCheck(out,sizeof out,"checkout01","89ABCDEF","13579BDF",4,"INV-89ABCDEF-00000001",tags,1,7,7000,1791712800));puts(out);
assert(!InventoryCodec::buildCheck(out,1,"checkout01","89ABCDEF","13579BDF",4,"INV-89ABCDEF-00000001",tags,1,7,7000,1791712800));
assert(!InventoryCodec::buildCheck(out,sizeof out,"checkout01","89ABCDEF","13579BDF",4,"INV-89ABCDEF-00000001",duplicate,2,7,7000,1791712800));}
`);
 execFileSync('c++',['-std=c++17',`-I${dir}`,'-Ifirmware/src','-Ifirmware/.pio/libdeps/esp32dev/ArduinoJson/src',resolve('firmware/src/inventory_codec.cpp'),join(dir,'codec.cpp'),'-o',join(dir,'codec')],{stdio:'pipe'});
 const [first,second,empty,check]=execFileSync(join(dir,'codec'),{encoding:'utf8'}).trim().split('\n').map(JSON.parse);
 assert.equal(first.schema,1);assert.equal(first.complete,false);assert.equal(second.complete,true);assert.equal(second.modeEpoch,4);assert.equal(second.source,'wokwi-basket');assert.equal(second.seq,2);assert.equal(second.epcs.length,2);assert.deepEqual(empty.epcs,[]);
 assert.equal(check.schema,1);assert.equal(check.seq,7);assert.deepEqual(check.epcs,[first.epcs[0]]);assert.equal(check.sessionId,first.sessionId);assert.equal(check.cycle,undefined);assert.equal(check.complete,undefined);assert.equal(check.source,undefined);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
