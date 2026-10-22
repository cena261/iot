import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('firmware keeps the basket identity and latest payment guidance until final success or abort',()=>{
 const dir=mkdtempSync(join(tmpdir(),'n18-guidance-'));
 try{
  writeFileSync(join(dir,'test.cpp'),`#include "checkout_guidance.h"
#include <cassert>
#include <cstring>
#include <initializer_list>
int main(){CheckoutGuidance g;
g.receive("BASKET_READY","INV-12345678-00000001","TOTAL 1995000","CHECK SCREEN");
assert(g.ready());assert(!strcmp(g.session,"INV-12345678-00000001"));
g.receive("INFO",g.session,"SELECT PAYMENT","ON SCREEN");
assert(g.ready());assert(!strcmp(g.line1,"SELECT PAYMENT"));
g.receive("INFO",g.session,"PROCESSING","PLEASE WAIT");
assert(g.ready());assert(!strcmp(g.line2,"PLEASE WAIT"));
g.receive("INFO",g.session,"PAYMENT FAILED","TRY AGAIN");assert(g.ready());
g.receive("CHECKOUT_OK",g.session,"PAYMENT OK","TAKE YOUR ITEMS");assert(!g.ready());
g.receive("INFO","old-session","PROCESSING","PLEASE WAIT");assert(!g.ready());
for(const char *type:{"CART_CLEARED","INVENTORY_ERROR","EMPTY_BASKET","SESSION_EXPIRED"}){
g.receive("BASKET_READY","basket","TOTAL 99","CHECK SCREEN");assert(g.ready());g.receive(type,"basket",""," ");assert(!g.ready());}
g.receive("BASKET_READY","basket","TOTAL 99","CHECK SCREEN");g.reset();assert(!g.ready());}
`);
  const exe=join(dir,process.platform==='win32'?'test.exe':'test');
  execFileSync('c++',['-std=c++17','-Ifirmware/src',join(dir,'test.cpp'),'-o',exe],{stdio:'pipe'});
  execFileSync(exe,{stdio:'pipe'});
 }finally{rmSync(dir,{recursive:true,force:true});}
});
