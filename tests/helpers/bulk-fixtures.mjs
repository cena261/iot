import { createRequire } from 'node:module';
import {authRequest,sessionKeyFrom,signPayload} from './device-signer.mjs';
const require=createRequire(import.meta.url);
export const core=require('../../middleware/node-red/data/lib/checkout-core.cjs');
export const orchestration=require('../../middleware/node-red/data/lib/bulk-orchestration.cjs');
export const catalog=require('../../middleware/node-red/data/catalog.json');
export const registry=require('../../middleware/node-red/data/tag-registry.json');
export const products=require('../../middleware/node-red/data/products.json');
export const DEVICE='checkout01',BOOT='89ABCDEF',CONNECTION='13579BDF';
export const NOW='2026-10-11T10:00:00.000Z';
export const EPCS=Object.keys(registry).sort();
export const UNKNOWN='E2000017221101441890A006';
export const TEST_SECRET='5e1f0c2a9b8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f';
export const later=ms=>new Date(Date.parse(NOW)+ms).toISOString();
export function status(overrides={}) {return {deviceId:DEVICE,bootId:BOOT,connectionId:CONNECTION,online:true,mode:'BULK',modeEpoch:0,fw:'bulk-v1',ip:'192.0.2.1',rssi:-50,uptimeS:10,...overrides};}
export function inventory(cycle=1,overrides={}) {return {schema:1,deviceId:DEVICE,bootId:BOOT,connectionId:CONNECTION,modeEpoch:0,sessionId:`INV-${BOOT}-00000001`,cycle,seq:cycle,ms:1000+(cycle-1)*300,ts:1791712800,complete:cycle===2,source:'wokwi-basket',epcs:[...EPCS],...overrides};}
export function acknowledged(overrides={}) {const s=core.emptyDeviceState(DEVICE);return {...core.acknowledgeDeviceStatus(s,status(),{},NOW).state,...overrides};}
export function ready(epcs=EPCS) {const s=acknowledged();return core.applyInventoryCycle(core.applyInventoryCycle(s,inventory(1,{epcs}),registry,catalog,NOW).state,inventory(2,{epcs}),registry,catalog,later(300)).state;}
export function confirm(s,overrides={}) {return {deviceId:s.deviceId,bootId:s.bootId,connectionId:s.connectionId,modeEpoch:s.modeEpoch,type:'button',value:'confirm',seq:3,ms:1500,ts:1791712800,sessionId:s.session?.sessionId||null,...overrides};}
export function action(s,type,extra={}) {const p={action:type,commandId:'COMMAND-00000001',expectedRevision:s.revision,expectedEpoch:s.modeEpoch};if(type==='set_mode')p.mode='LEGACY';else p.sessionId=s.session?.sessionId||null;if(type==='checkout'){p.bootId=s.bootId;p.connectionId=s.connectionId;}return {...p,...extra};}
export function legacy() {const s=acknowledged();const changed=core.setIngestionMode(s,action(s,'set_mode'),NOW).state;return core.acknowledgeDeviceStatus(changed,status({mode:'LEGACY',modeEpoch:changed.modeEpoch}),{},NOW).state;}
export function rfid(s,overrides={}) {return {deviceId:s.deviceId,bootId:s.bootId,connectionId:s.connectionId,modeEpoch:s.modeEpoch,seq:1,ms:1000,ts:1791712800,uid:'A1B2C3D4',...overrides};}
export function context(seed={}) {const values=new Map(Object.entries(structuredClone(seed)));return {get(key,store){return values.get(store?`${store}:${key}`:key)},set(key,value,store){values.set(store?`${store}:${key}`:key,value)},values};}
export function runtimeHarness(t,{seed={},deviceIds=[DEVICE],bootstrap=true,autoChecks=true,...options}={}) {
 t.mock.timers.enable({apis:['Date','setInterval'],now:Date.parse(NOW)});
 const g=context(seed),runtime=orchestration.createRuntime({deviceIds,auth:{secretHex:TEST_SECRET,registry:{isDisabled:()=>false,touch(){}}},...options});
 const dispatch=m=>runtime.dispatch(m,g);
 const raw=(leaf,text,retain=false)=>dispatch({topic:`smartcheckout/${DEVICE}/${leaf}`,payload:text,retain});
 // Signed leaves authenticate on first use of each boot/connection pair, like the
 // firmware; the runtime keeps one session per device, so a pair change re-authenticates.
 let session=null;
 const sessionFor=p=>{
  const pair=`${p.bootId}|${p.connectionId}`;
  if(session?.pair===pair) return session.key;
  const req=authRequest({deviceId:DEVICE,bootId:p.bootId,connectionId:p.connectionId,secretHex:TEST_SECRET,ts:Math.floor(Date.now()/1000)});
  const result=wires(raw('auth',JSON.stringify(req.payload)),'auth_result').find(w=>w.payload.nonce===req.nonce&&w.payload.result==='PASS');
  if(!result) return null;
  session={pair,key:sessionKeyFrom(TEST_SECRET,req,result.payload)};
  return session.key;
 };
 const mqtt=(leaf,payload,retain=false,{unsigned=false}={})=>{
  if(typeof payload==='string') return raw(leaf,payload,retain);
  const signed=!unsigned&&(['inventory','inventory_check','rfid','sensor'].includes(leaf)||leaf==='status'&&payload.online===true);
  const key=signed&&sessionFor(payload);
  return raw(leaf,key?signPayload(key,payload):JSON.stringify(payload),retain);
 };
 dispatch({tick:true});let bootOutput=null;if(bootstrap){dispatch({brokerState:{fill:'green'}});t.mock.timers.tick(2001);bootOutput=dispatch({tick:true});}
 let selected=EPCS,checkSeq=0;
 const harness={g,dispatch,mqtt,bootstrap:bootOutput,state:()=>g.get('deviceStates')[DEVICE],ack(){const s=this.state();return mqtt('status',status({mode:s.mode,modeEpoch:s.modeEpoch,uptimeS:Math.floor((Date.now()-Date.parse(NOW))/1000)}));},basket(epcs=EPCS,startSeq=1){selected=epcs;const s=this.state(),sessionId=`INV-${BOOT}-${startSeq.toString(16).toUpperCase().padStart(8,'0')}`;mqtt('inventory',inventory(1,{epcs,modeEpoch:s.modeEpoch,seq:startSeq,sessionId}));t.mock.timers.tick(300);return mqtt('inventory',inventory(2,{epcs,modeEpoch:s.modeEpoch,seq:startSeq+1,sessionId}));},ui(type,token){return dispatch({actionInput:true,payload:{action:type,token}});}};
 harness.check=()=>{const s=harness.state();return mqtt('inventory_check',{schema:1,deviceId:DEVICE,bootId:s.bootId,connectionId:s.connectionId,modeEpoch:s.modeEpoch,sessionId:s.session?.sessionId,seq:++checkSeq,ms:checkSeq*1000,ts:Math.floor(Date.now()/1000),epcs:selected});};
 if(autoChecks)setInterval(()=>{const s=harness.state();if(s.mode==='BULK'&&s.online&&s.acknowledged&&s.session?.readyUntil>Date.now())harness.check();},1000);
 return harness;
}
export function wires(out,leaf) {return (out[0]||[]).filter(m=>m.topic.endsWith('/'+leaf)).map(m=>({...m,payload:JSON.parse(m.payload)}));}
export function settlePayment(h,t,method='qr') {
 for(const action of ['payment_open','payment_'+method,'payment_start']) {
  const out=h.dispatch({tick:true});h.ui(action,out[2].payload.tokens[action]);
 }
 t.mock.timers.tick(3000);return h.dispatch({tick:true});
}
