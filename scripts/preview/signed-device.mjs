import mqtt from 'mqtt';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const auth=require('../../middleware/node-red/data/lib/device-auth.cjs');
const registry=require('../../middleware/node-red/data/tag-registry.json');
export async function createPreviewDevice(url,secretHex) {
 const deviceId='checkout01',base='smartcheckout/'+deviceId;
 const bootId=randomBytes(4).toString('hex').toUpperCase(),connectionId=randomBytes(4).toString('hex').toUpperCase();
 const client=mqtt.connect(url,{clientId:'n18-preview-device-'+bootId,reconnectPeriod:0});
 const messages=[];let key,mode,seq=0,checkSeq=0,sessionId=null,online=true,uptime=10,heartbeat,checkTimer,monitoring=false,placing=false,stopped=false;
 let selected=Object.keys(registry);
 client.on('message',(topic,raw)=>{
  try{
   const payload=JSON.parse(raw.toString());messages.push({topic,payload});
   if(topic===base+'/mode'){const changed=!mode||mode.modeEpoch!==payload.modeEpoch;mode=payload;if(changed){monitoring=false;sessionId=null;}if(key&&online&&changed)void ack().catch(()=>{});}
   if(topic===base+'/display'&&payload.sessionId===sessionId&&['CHECKOUT_OK','CART_CLEARED','SESSION_EXPIRED'].includes(payload.type)){monitoring=false;sessionId=null;}
   if(topic===base+'/command'&&payload.cmd==='ping'&&key&&online)void ack().catch(()=>{});
  }catch{}
 });
 function waitFor(leaf,predicate=()=>true,{from=messages.length,timeout=15000}={}) {
  return new Promise((resolve,reject)=>{
   const started=Date.now();
   const timer=setInterval(()=>{
    const found=messages.slice(from).find(m=>m.topic===base+'/'+leaf&&predicate(m.payload));
    if(found){clearInterval(timer);resolve(found.payload);}
    else if(Date.now()-started>timeout){clearInterval(timer);reject(new Error('Preview device waiting for '+leaf));}
   },25);
  });
 }
 await new Promise((resolve,reject)=>{client.once('connect',resolve);client.once('error',reject)});
 await client.subscribeAsync(base+'/#',{qos:1});
 await waitFor('mode',()=>true,{from:0});
 const p={schema:1,deviceId,bootId,connectionId,ts:Math.floor(Date.now()/1000),nonce:auth.newNonce()};
 p.mac=auth.authMac(secretHex,p);
 const authenticated=waitFor('auth_result',r=>r.nonce===p.nonce&&r.result==='PASS');
 await client.publishAsync(base+'/auth',JSON.stringify(p),{qos:1});
 const result=await authenticated;key=auth.deriveSessionKey(secretHex,p,result.serverNonce);
 const send=(leaf,payload)=>client.publishAsync(base+'/'+leaf,auth.signBody(key,JSON.stringify(payload)),{qos:1});
 async function ack() {
  if(!online)return;
  return send('status',{deviceId,bootId,connectionId,online:true,mode:mode.mode,modeEpoch:mode.modeEpoch,fw:'preview-signed',ip:'127.0.0.1',rssi:-42,uptimeS:++uptime});
 }
 const device={
  async basket(unknown=false){
   if(placing)throw new Error('A basket is already being read');
   if(!online)await device.connect();
   if(mode.mode!=='BULK')throw new Error('Switch the preview to BULK before placing a basket');
   placing=true;monitoring=false;
   try{
   const start=seq+1;sessionId='INV-'+bootId+'-'+start.toString(16).toUpperCase().padStart(8,'0');
   selected=unknown?[...Object.keys(registry),'E2000017221101441890A006']:Object.keys(registry);
   for(const cycle of [1,2]){
    seq++;
    await send('inventory',{schema:1,deviceId,bootId,connectionId,modeEpoch:mode.modeEpoch,sessionId,cycle,seq,ms:seq*1000,ts:Math.floor(Date.now()/1000),complete:cycle===2,source:'wokwi-basket',epcs:[...selected]});
    if(cycle===1)await new Promise(resolve=>setTimeout(resolve,550));
   }
   monitoring=true;
   }finally{placing=false;}
  },
  async confirm(){seq++;await send('sensor',{deviceId,bootId,connectionId,modeEpoch:mode.modeEpoch,sessionId,type:'button',value:'confirm',seq,ms:seq*1000,ts:Math.floor(Date.now()/1000)});},
  async disconnect(){online=false;monitoring=false;sessionId=null;await client.publishAsync(base+'/status',JSON.stringify({deviceId,bootId,connectionId,online:false}),{qos:1});},
  async connect(){online=true;await ack();},
  async execute(action){if(action==='basket')return device.basket();if(action==='unknown')return device.basket(true);if(action==='remove_one'){selected=selected.slice(1);return;}if(action==='restore'){selected=Object.keys(registry);return;}if(action==='empty'){selected=[];return;}if(['confirm','disconnect','connect'].includes(action))return device[action]();},
  async stop(){if(stopped)return;stopped=true;clearInterval(heartbeat);clearInterval(checkTimer);await client.endAsync();},
 };
 await ack();heartbeat=setInterval(()=>void ack().catch(()=>{}),10000);heartbeat.unref();
 checkTimer=setInterval(()=>{
  if(!monitoring||!online||!sessionId||mode.mode!=='BULK')return;
  void send('inventory_check',{schema:1,deviceId,bootId,connectionId,modeEpoch:mode.modeEpoch,sessionId,seq:++checkSeq,ms:checkSeq*1000,ts:Math.floor(Date.now()/1000),epcs:[...selected]}).catch(()=>{monitoring=false;});
 },1000);checkTimer.unref();
 return device;
}
