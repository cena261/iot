import { createRequire } from 'node:module';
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
export function runtimeHarness(t,{seed={},deviceIds=[DEVICE],bootstrap=true,...options}={}) {
 t.mock.timers.enable({apis:['Date'],now:Date.parse(NOW)});
 const g=context(seed),runtime=orchestration.createRuntime({deviceIds,...options});
 const dispatch=m=>runtime.dispatch(m,g);
 const mqtt=(leaf,payload,retain=false)=>dispatch({topic:`smartcheckout/${DEVICE}/${leaf}`,payload:typeof payload==='string'?payload:JSON.stringify(payload),retain});
 dispatch({tick:true});let bootOutput=null;if(bootstrap){dispatch({brokerState:{fill:'green'}});t.mock.timers.tick(2001);bootOutput=dispatch({tick:true});}
 return {g,dispatch,mqtt,bootstrap:bootOutput,state:()=>g.get('deviceStates')[DEVICE],ack(){const s=this.state();return mqtt('status',status({mode:s.mode,modeEpoch:s.modeEpoch,uptimeS:Math.floor((Date.now()-Date.parse(NOW))/1000)}));},basket(epcs=EPCS,startSeq=1){const s=this.state(),sessionId=`INV-${BOOT}-${startSeq.toString(16).toUpperCase().padStart(8,'0')}`;mqtt('inventory',inventory(1,{epcs,modeEpoch:s.modeEpoch,seq:startSeq,sessionId}));t.mock.timers.tick(300);return mqtt('inventory',inventory(2,{epcs,modeEpoch:s.modeEpoch,seq:startSeq+1,sessionId}));},ui(type,token){return dispatch({actionInput:true,payload:{action:type,token}});}};
}
export function wires(out,leaf) {return (out[0]||[]).filter(m=>m.topic.endsWith('/'+leaf)).map(m=>({...m,payload:JSON.parse(m.payload)}));}
