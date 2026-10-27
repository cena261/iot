'use strict';
const MAX_EVENT_BYTES = 1536;
const EPC_PATTERN = /^[0-9A-F]{24}$/;
const HEX = /^[0-9A-F]{8}$/;
const SESSION_ID_PATTERN = /^INV-[0-9A-F]{8}-[0-9A-F]{8}$/;
const COMMAND_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const INGESTION_MODES = ['BULK', 'LEGACY'];
const INVENTORY_STATES = ['IDLE','STABILIZING','READY_TO_PAY','NEEDS_ATTENTION','SCANNING','ABORTED'];
const copy = x => JSON.parse(JSON.stringify(x));
const uint = (x, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x) && x >= 0 && x <= max;
const exact = (x, keys) => x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).every(k => keys.includes(k));
const cart = () => ({items:{},lastScan:{},state:'IDLE',updatedAt:null});
function parseEventPayload(raw) {
  try {
    const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (Buffer.byteLength(text, 'utf8') > MAX_EVENT_BYTES) return {ok:false,reason:'oversize'};
    const payload = JSON.parse(text);
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? {ok:true,payload} : {ok:false,reason:'bad-payload'};
  } catch { return {ok:false,reason:'bad-json'}; }
}
function validateEvent(topic, p, allowedDeviceIds = []) {
  const parts = String(topic).split('/');
  const [,deviceId,leaf] = parts;
  const reject = reason => ({ok:false,reason,deviceId,leaf});
  if(parts.length!==3 || parts[0]!=='smartcheckout') return reject('bad-topic');
  if(!allowedDeviceIds.includes(deviceId)) return reject('unknown-device');
  if(!p || p.deviceId!==deviceId) return reject('device-mismatch');
  const common=['deviceId','bootId','connectionId','modeEpoch','seq','ms','ts'];
  const fields={inventory:[...common,'schema','sessionId','cycle','complete','source','epcs','mac'],inventory_check:[...common,'schema','sessionId','epcs','mac'],rfid:[...common,'uid','mac'],sensor:[...common,'type','value','sessionId','mac'],status:['deviceId','bootId','connectionId','online','mode','modeEpoch','fw','ip','rssi','uptimeS','mac'],auth:['schema','deviceId','bootId','connectionId','ts','nonce','mac']};
  if(!fields[leaf]) return reject('bad-leaf');
  if(!exact(p,fields[leaf])) return reject('unknown-field');
  // A missing mac is left to the runtime, which answers it as unauthenticated.
  if(p.mac!==undefined && (typeof p.mac!=='string' || !/^[0-9a-f]{64}$/.test(p.mac))) return reject('bad-mac-format');
  if(!HEX.test(p.bootId) || !HEX.test(p.connectionId)) return reject('bad-identity');
  // auth has no seq/ms, so it is checked before the clock fields.
  if(leaf==='auth') return p.schema===1 && uint(p.ts) && typeof p.nonce==='string' && /^[0-9a-f]{16}$/.test(p.nonce) && typeof p.mac==='string' ? {ok:true,deviceId,leaf} : reject('bad-request');
  if(leaf==='status') {
    if(p.online===false) return exact(p,['deviceId','bootId','connectionId','online']) ? {ok:true,deviceId,leaf} : reject('bad-lwt');
    if(p.online!==true || !INGESTION_MODES.includes(p.mode) || !uint(p.modeEpoch) || typeof p.fw!=='string' || p.fw.length>32 || typeof p.ip!=='string' || p.ip.length>45 || !Number.isInteger(p.rssi) || p.rssi < -150 || p.rssi>0 || !uint(p.uptimeS,0xffffffff)) return reject('bad-status');
    return {ok:true,deviceId,leaf};
  }
  if(!uint(p.modeEpoch) || !uint(p.seq,0xffffffff) || p.seq===0 || !uint(p.ms,0xffffffff) || !uint(p.ts)) return reject('bad-clock');
  if(leaf==='inventory'||leaf==='inventory_check') {
    if(p.schema!==1 || !SESSION_ID_PATTERN.test(p.sessionId) || (leaf==='inventory'&&(p.source!=='wokwi-basket'||![1,2].includes(p.cycle)||p.complete!==(p.cycle===2)))) return reject('bad-inventory');
    if(!Array.isArray(p.epcs)) return reject('bad-epcs');
    if(p.epcs.length>16) return reject('too-many-epcs');
    if(p.epcs.some(e=>typeof e!=='string'||!EPC_PATTERN.test(e))) return reject('bad-epc');
    if(new Set(p.epcs).size!==p.epcs.length) return reject('duplicate-epc');
    if(leaf==='inventory'&&p.cycle===1 && p.sessionId!==`INV-${p.bootId}-${p.seq.toString(16).toUpperCase().padStart(8,'0')}`) return reject('bad-session-sequence');
    if(p.sessionId.split('-')[1]!==p.bootId) return reject('bad-session-boot');
  } else if(leaf==='rfid') {
    if(typeof p.uid!=='string'||!/^[0-9A-F]{8,14}$/.test(p.uid)) return reject('bad-uid');
  } else if(!((p.type==='button'&&p.value==='confirm')||(p.type==='ir'&&[0,1].includes(p.value))) || (p.sessionId!==undefined && p.sessionId!==null && !SESSION_ID_PATTERN.test(p.sessionId))) return reject('bad-sensor');
  return {ok:true,deviceId,leaf};
}
function emptyDeviceState(deviceId) {
  return {schema:1,deviceId,revision:0,modeEpoch:0,mode:'BULK',bootId:null,connectionId:null,acknowledged:false,online:false,cart:cart(),session:null,lastAcceptedEvent:null,attentionReason:null,processedCheckoutResults:[],updatedAt:null,receipt:null,successUntil:null,payment:null};
}
function unchanged(state,result) { return {state,result}; }
function changed(state,next,result,extra={}) {
  if(!uint(state.revision,Number.MAX_SAFE_INTEGER-2)||!uint(state.modeEpoch,Number.MAX_SAFE_INTEGER-2)||!uint(next.modeEpoch,Number.MAX_SAFE_INTEGER-1)) return unchanged(state,'COUNTER_EXHAUSTED');
  next.revision=state.revision+1;
  return {state:next,baseRevision:state.revision,baseEpoch:state.modeEpoch,result,...extra};
}
function cleared(s,domain='IDLE') {delete s.legacyExpiresAt;delete s.tagDeadline;s.payment=null;s.cart=cart();s.cart.state=domain;s.session=null;s.attentionReason=null;s.receipt=null;s.successUntil=null;}
function feedback(type,line1,line2='PLACE BASKET',led='off',beep='none') {return {type,line1,line2,led,beep,holdMs:3000};}
function acknowledgeDeviceStatus(state,p,{retained=false}={},nowIso) {
  if(retained) return unchanged(state,'RETAINED_STATUS');
  if(!p.online) {
    if(p.bootId!==state.bootId || p.connectionId!==state.connectionId) return unchanged(state,'OLD_CONNECTION');
    if(!state.online&&!state.acknowledged) return unchanged(state,'NOOP');
    return abortDisconnectedSession(state,nowIso);
  }
  if(p.mode!==state.mode||p.modeEpoch!==state.modeEpoch) return unchanged(state,'MODE_MISMATCH');
  if(state.acknowledged&&p.bootId===state.bootId&&p.connectionId===state.connectionId&&state.online) return unchanged(state,'PING');
  const next=copy(state);
  cleared(next);next.bootId=p.bootId;next.connectionId=p.connectionId;next.acknowledged=true;next.online=true;next.lastAcceptedEvent=null;next.updatedAt=nowIso;
  return changed(state,next,'ACKNOWLEDGED',state.bootId&&!state.online?{alert:{code:'DEVICE_ONLINE',severity:'info',message:'Device reconnected'}}:{});
}
function validateInternalAction(p) {
  const common=['action','commandId','expectedRevision','expectedEpoch'];
  const fields={set_mode:[...common,'mode'],restart:[...common,'sessionId'],hard_reset:[...common,'sessionId'],checkout:[...common,'sessionId','bootId','connectionId'],ping:['action','commandId'],beep:['action','commandId']};
  if(!p||!fields[p.action]||!exact(p,fields[p.action])||!COMMAND_ID_PATTERN.test(p.commandId)) return false;
  if(['ping','beep'].includes(p.action)) return true;
  if(!uint(p.expectedRevision)||!uint(p.expectedEpoch)) return false;
  if(p.action==='set_mode') return INGESTION_MODES.includes(p.mode);
  if(p.sessionId!==null&&!SESSION_ID_PATTERN.test(p.sessionId)) return false;
  return p.action!=='checkout'||(HEX.test(p.bootId)&&HEX.test(p.connectionId));
}
function cas(s,p,session=false) { return p.expectedRevision===s.revision&&p.expectedEpoch===s.modeEpoch&&(!session||p.sessionId===(s.session?.sessionId||null)); }
function setIngestionMode(state,p,nowIso) {
  if(!validateInternalAction(p)||!cas(state,p)) return unchanged(state,'CAS_CONFLICT');
  if(p.mode===state.mode) return unchanged(state,'NOOP');
  const next=copy(state);cleared(next);next.mode=p.mode;next.modeEpoch++;next.acknowledged=false;next.updatedAt=nowIso;
  return changed(state,next,'MODE_CHANGED',{epochChange:true});
}
function fingerprint(event) {
  return JSON.stringify(Object.fromEntries(Object.keys(event).sort().map(k=>[k,k==='epcs'?[...event[k]].sort():event[k]])));
}
function classifyDeviceEvent(s,e,fp=fingerprint(e)) {
  if(!s.acknowledged||!s.online) return 'UNSYNCHRONIZED';
  if(e.bootId!==s.bootId||e.connectionId!==s.connectionId||e.modeEpoch!==s.modeEpoch) return 'IDENTITY_MISMATCH';
  const prev=s.lastAcceptedEvent;
  if(prev&&e.seq===prev.seq) return fp===prev.fingerprint?'REPLAY':'CONFLICT';
  if(prev&&e.seq<prev.seq) return 'STALE';
  return 'NEW';
}
function accepted(next,e,nowIso) {next.lastAcceptedEvent={bootId:e.bootId,seq:e.seq,fingerprint:fingerprint(e)};next.updatedAt=nowIso;next.cart.updatedAt=nowIso;}
function applyInventoryCycle(s,e,registry,catalog,nowIso) {
  if(s.mode!=='BULK') return unchanged(s,'INACTIVE_SOURCE');
  const kind=classifyDeviceEvent(s,e);if(kind!=='NEW') return unchanged(s,kind);
  const next=copy(s), signature=[...e.epcs].sort().join(',');
  if(e.cycle===1) {
    cleared(next,'STABILIZING');
    next.session={sessionId:e.sessionId,bootId:e.bootId,connectionId:e.connectionId,modeEpoch:e.modeEpoch,signature,cycle1Seq:e.seq,startedAt:nowIso,stabilizeBy:Date.parse(nowIso)+5000,epcs:[]};
    accepted(next,e,nowIso);
    return changed(s,next,'STABILIZING',{display:feedback('INVENTORY_START','READING BASKET','PLEASE WAIT')});
  }
  const session=s.session;
  let reason=null;
  if(s.cart.state!=='STABILIZING'||!session||session.sessionId!==e.sessionId||session.signature!==signature||e.seq!==session.cycle1Seq+1||Date.parse(nowIso)>session.stabilizeBy) reason='UNSTABLE_INVENTORY';
  const unknown=e.epcs.filter(epc=>!Object.hasOwn(registry,epc)||!Object.hasOwn(catalog,registry[epc]));
  if(!reason&&unknown.length) reason='UNKNOWN_EPC';
  if(reason) {
    cleared(next,'NEEDS_ATTENTION');next.attentionReason=reason;
    next.session={...session,sessionId:e.sessionId,epcs:[...e.epcs],unknownEpcs:unknown,readyUntil:reason==='UNKNOWN_EPC'?Date.parse(nowIso)+120000:undefined};accepted(next,e,nowIso);
    return changed(s,next,reason,{display:reason==='UNKNOWN_EPC'?feedback('INVENTORY_ERROR','CHECK BASKET','REMOVE / RESCAN','red','error'):feedback('SESSION_EXPIRED','BASKET CHANGED','PLACE BASKET','red','error'),alert:{code:reason,severity:'warning',message:'Basket cannot be checked out'}});
  }
  next.cart=cart();
  for(const epc of [...e.epcs].sort()) {const sku=registry[epc],p=catalog[sku];next.cart.items[sku] ||= {sku,name:p.name,price:p.price,qty:0};next.cart.items[sku].qty++;}
  next.cart.state=e.epcs.length?'READY_TO_PAY':'IDLE';next.session={...session,epcs:[...e.epcs].sort(),readySeq:e.seq,readyUntil:Date.parse(nowIso)+120000};
  accepted(next,e,nowIso);
  const total=Object.values(next.cart.items).reduce((a,i)=>a+i.qty*i.price,0);
  return changed(s,next,e.epcs.length?'READY_TO_PAY':'EMPTY_BASKET',{display:e.epcs.length?feedback('BASKET_READY',`TOTAL ${total}`,'CHECK SCREEN'):feedback('EMPTY_BASKET','EMPTY BASKET','SELECT TAGS')});
}
function applyInventoryCheck(s,e,registry,catalog,nowIso) {
  if(s.mode!=='BULK'||!s.online||!s.acknowledged||e.bootId!==s.bootId||e.connectionId!==s.connectionId||e.modeEpoch!==s.modeEpoch||e.sessionId!==s.session?.sessionId||!['READY_TO_PAY','NEEDS_ATTENTION','IDLE'].includes(s.cart.state)||!(s.session.readyUntil>Date.parse(nowIso))) return unchanged(s,'INACTIVE_CHECK');
  const epcs=[...e.epcs].sort(),signature=epcs.join(',');
  if(signature===[...(s.session.epcs||[])].sort().join(',')) return unchanged(s,'INVENTORY_CHECKED');
  const next=copy(s),session={...s.session,signature,epcs,unknownEpcs:epcs.filter(epc=>!Object.hasOwn(registry,epc)||!Object.hasOwn(catalog,registry[epc]))};
  cleared(next);next.session=session;next.updatedAt=nowIso;
  if(session.unknownEpcs.length) {
    next.cart.state='NEEDS_ATTENTION';next.attentionReason='UNKNOWN_EPC';
    return changed(s,next,'BASKET_CHANGED',{display:feedback('INVENTORY_ERROR','CHECK BASKET','REMOVE / RESCAN','red','error'),alert:{code:'UNKNOWN_EPC',severity:'warning',message:'Basket contains an unknown item'}});
  }
  for(const epc of epcs){const sku=registry[epc],p=catalog[sku];next.cart.items[sku]||={sku,name:p.name,price:p.price,qty:0};next.cart.items[sku].qty++;}
  next.cart.state=epcs.length?'READY_TO_PAY':'IDLE';next.cart.updatedAt=nowIso;
  const total=Object.values(next.cart.items).reduce((sum,i)=>sum+i.qty*i.price,0);
  return changed(s,next,'BASKET_CHANGED',{display:epcs.length?feedback('BASKET_READY',`TOTAL ${total}`,'CHECK SCREEN'):feedback('EMPTY_BASKET','EMPTY BASKET','ADD ITEMS')});
}
function abortStaleInventory(s,nowIso) {
  const next=copy(s);cleared(next,'ABORTED');next.attentionReason='INVENTORY_STALE';next.updatedAt=nowIso;
  return changed(s,next,'INVENTORY_STALE',{display:feedback('SESSION_EXPIRED','CHECK READER','PLACE BASKET','red','error'),alert:{code:'INVENTORY_STALE',severity:'warning',message:'Basket checks stopped; place the basket again'}});
}
function applyLegacyScanToState(s,e,products,nowIso,limits={}) {
  if(s.mode!=='LEGACY') return unchanged(s,'INACTIVE_SOURCE');
  const kind=classifyDeviceEvent(s,e);if(kind!=='NEW') return unchanged(s,kind);
  const core=require('./checkout-core.cjs');const out=core.applyScan(s.cart,e.uid,products,e.ms);const next=copy(s);next.cart=out.cart;next.receipt=null;next.successUntil=null;next.legacyExpiresAt=Date.parse(nowIso)+(limits.idleMs||300000);accepted(next,e,nowIso);
  return changed(s,next,out.result,{display:out.display,alert:out.alert});
}
function restartCustomerSession(s,p,nowIso) {
  if(!validateInternalAction(p)||!cas(s,p,true)) return unchanged(s,'CAS_CONFLICT');
  const next=copy(s);cleared(next);next.updatedAt=nowIso;
  return changed(s,next,'RESTARTED',{display:feedback('CART_CLEARED','CART CLEARED')});
}
function hardResetDeviceState(s,p,nowIso) {
  if(!validateInternalAction(p)||!cas(s,p,true)) return unchanged(s,'CAS_CONFLICT');
  const next=copy(s);cleared(next);next.modeEpoch++;next.acknowledged=false;next.lastAcceptedEvent=null;next.updatedAt=nowIso;
  return changed(s,next,'RESET',{epochChange:true});
}
function abortDisconnectedSession(s,nowIso) {
  const next=copy(s);cleared(next,'ABORTED');next.acknowledged=false;next.online=false;next.updatedAt=nowIso;
  return changed(s,next,'DEVICE_OFFLINE',s.online?{alert:{code:'DEVICE_OFFLINE',severity:'warning',message:'Device offline'}}:{});
}
function expireDeviceState(s,nowIso,limits={}) {
  const now=Date.parse(nowIso),state=s.cart.state;
  const expired=state==='STABILIZING'&&s.session&&now>=s.session.stabilizeBy || ['READY_TO_PAY','NEEDS_ATTENTION','IDLE'].includes(state)&&s.session?.readyUntil&&now>=s.session.readyUntil || state==='SCANNING'&&s.cart.updatedAt&&now-Date.parse(s.cart.updatedAt)>=(limits.idleMs||300000);
  if(!expired) return unchanged(s,'NOOP');
  const next=copy(s);cleared(next,'ABORTED');next.attentionReason='SESSION_EXPIRED';next.updatedAt=nowIso;
  return changed(s,next,'SESSION_EXPIRED',{display:feedback('SESSION_EXPIRED','SESSION EXPIRED','PLACE BASKET','red','error'),alert:{code:'SESSION_EXPIRED',severity:'info',message:'Session expired'}});
}
function applyDeviceCheckout(s,p,orderId,nowIso) {
  const internal=p.action==='checkout',core=require('./checkout-core.cjs');
  if(internal&&(!validateInternalAction(p)||!cas(s,p,true))) return unchanged(s,'CAS_CONFLICT');
  const key=s.mode==='BULK'?`${s.deviceId}:${s.modeEpoch}:${p.sessionId}`:internal?`${s.deviceId}:${s.modeEpoch}:${p.commandId}`:`${s.deviceId}:${p.bootId}:${s.modeEpoch}:${p.seq}`;
  const previous=s.processedCheckoutResults.find(r=>r.key===key);
  if(previous) return unchanged(s,'REPLAY');
  if(!s.acknowledged||!s.online||p.bootId!==s.bootId||p.connectionId!==s.connectionId||(!internal&&p.modeEpoch!==s.modeEpoch)) return unchanged(s,'IDENTITY_MISMATCH');
  if(!internal) {const kind=classifyDeviceEvent(s,p);if(kind!=='NEW') return unchanged(s,kind);}
  if(s.mode==='BULK'&&(s.cart.state!=='READY_TO_PAY'||!s.session||p.sessionId!==s.session.sessionId||Date.parse(nowIso)>=s.session.readyUntil||(!internal&&p.seq<=s.session.readySeq))) return unchanged(s,'NOT_READY');
  if(s.mode==='LEGACY'&&(s.cart.state!=='SCANNING'||Object.keys(s.cart.items).length===0)) {
    const next=copy(s),expired=s.cart.state==='ABORTED'&&s.attentionReason==='SESSION_EXPIRED';
    const out=core.applyCheckout(cart(),orderId,nowIso);
    if(!expired) cleared(next);
    if(!internal) accepted(next,p,nowIso);next.updatedAt=nowIso;
    return changed(s,next,expired?'SESSION_EXPIRED':'EMPTY',{display:expired?feedback('SESSION_EXPIRED','SESSION EXPIRED','SCAN AGAIN','red','error'):out.display,alert:expired?undefined:out.alert});
  }
  if(s.mode==='LEGACY'&&(!s.legacyExpiresAt||Date.parse(nowIso)>=s.legacyExpiresAt)) return unchanged(s,'SESSION_EXPIRED');
  if(s.mode==='LEGACY'&&s.cart.state!=='SCANNING') return unchanged(s,'EMPTY');
  const out=core.applyCheckout(s.cart,orderId,nowIso);
  if(out.result!=='SUCCESS') return unchanged(s,out.result);
  const next=copy(s);cleared(next);if(!internal) accepted(next,p,nowIso);next.updatedAt=nowIso;
  const order={...out.order,deviceId:s.deviceId,mode:s.mode,modeEpoch:s.modeEpoch,sessionId:s.session?.sessionId||null};
  next.receipt=order;next.successUntil=Date.parse(nowIso)+5000;
  next.processedCheckoutResults=[{key,orderId,total:order.total,completedAt:nowIso,completedRevision:s.revision+1},...s.processedCheckoutResults].slice(0,100);
  return changed(s,next,'SUCCESS',{order,display:{...out.display,orderId}});
}
function deviceCartView(deviceId,s,nowIso) {return {...require('./checkout-core.cjs').cartView(deviceId,s.cart,nowIso),schema:1,revision:s.revision,mode:s.mode,modeEpoch:s.modeEpoch,bootId:s.bootId,connectionId:s.connectionId,sessionId:s.session?.sessionId||null,canCheckout:canCheckout(s,nowIso)};}
function canCheckout(s,nowIso) {return s.online&&s.acknowledged&&Object.keys(s.cart.items).length>0&&(s.mode==='BULK'?s.cart.state==='READY_TO_PAY'&&s.session?.readyUntil>Date.parse(nowIso):s.cart.state==='SCANNING'&&s.legacyExpiresAt>Date.parse(nowIso));}
function deviceSessionView(deviceId,s,nowIso) {return {schema:1,deviceId,revision:s.revision,modeEpoch:s.modeEpoch,mode:s.mode,bootId:s.bootId,connectionId:s.connectionId,sessionId:s.session?.sessionId||null,state:s.cart.state,acknowledged:s.acknowledged,attentionReason:s.attentionReason,updatedAt:nowIso,epcs:s.session?.epcs||[],unknownEpcs:s.session?.unknownEpcs||[]};}
module.exports={MAX_EVENT_BYTES,EPC_PATTERN,SESSION_ID_PATTERN,COMMAND_ID_PATTERN,INGESTION_MODES,INVENTORY_STATES,parseEventPayload,validateEvent,validateInternalAction,emptyDeviceState,acknowledgeDeviceStatus,setIngestionMode,classifyDeviceEvent,applyInventoryCycle,applyInventoryCheck,abortStaleInventory,applyLegacyScanToState,restartCustomerSession,hardResetDeviceState,abortDisconnectedSession,expireDeviceState,applyDeviceCheckout,deviceCartView,deviceSessionView,canCheckout};
