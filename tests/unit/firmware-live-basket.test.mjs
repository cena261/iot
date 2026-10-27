import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('firmware live monitor resamples selectors every second and stops safely on completion/reset',()=>{
 const dir=mkdtempSync(join(tmpdir(),'n18-monitor-'));
 try{
  writeFileSync(join(dir,'test.cpp'),`#include "inventory_monitor.h"
#include <cassert>
#include <cstdint>
#include <initializer_list>
int main(){InventoryMonitor m;assert(!m.due(9999));m.begin(300);
assert(!m.due(1299));assert(m.due(1300));assert(m.nextSequence()==1);
bool selected[3]={true,true,true};const char *tags[]={"A","B","C"};const char *out[3];
assert(m.sample(selected,tags,3,out)==3);m.published(1300);
assert(!m.due(2299));selected[1]=false;assert(m.due(2300));
assert(m.sample(selected,tags,3,out)==2);assert(out[0]==tags[0]&&out[1]==tags[2]);assert(m.nextSequence()==2);m.published(2300);
m.onDisplay("INVENTORY_ERROR");assert(m.due(3300));m.onDisplay("EMPTY_BASKET");assert(m.due(3300));
for(const char *type:{"CHECKOUT_OK","SESSION_EXPIRED","CART_CLEARED"}){m.begin(0);m.onDisplay(type);assert(!m.due(9999));}
m.begin(0);m.stop();assert(!m.due(9999));m.begin(0);assert(m.nextSequence()==3);
InventoryMonitor wrap;wrap.begin(UINT32_MAX-499);assert(!wrap.due(499));assert(wrap.due(500));
InventoryMonitor full;full.sequence=UINT32_MAX;full.begin(0);assert(full.nextSequence()==0);assert(!full.due(2000));}
`);
  const exe=join(dir,process.platform==='win32'?'test.exe':'test');
  execFileSync('c++',['-std=c++17','-Ifirmware/src',join(dir,'test.cpp'),'-o',exe],{stdio:'pipe'});
  execFileSync(exe,{stdio:'pipe'});
 }finally{rmSync(dir,{recursive:true,force:true});}
});
