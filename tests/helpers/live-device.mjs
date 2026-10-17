import {randomBytes} from 'node:crypto';
import {connectTester} from './mqtt-client.mjs';
import {status,inventory,EPCS,DEVICE} from './bulk-fixtures.mjs';
export async function liveDevice(){
 if(process.env.TEST_STACK_ISOLATED!=='1')throw new Error('Requires isolated test stack');
 const client=await connectTester([`smartcheckout/${DEVICE}/#`]);
 const base=`smartcheckout/${DEVICE}`,bootId=randomBytes(4).toString('hex').toUpperCase(),connectionId=randomBytes(4).toString('hex').toUpperCase();
 const mode=await client.waitFor(`${base}/mode`,()=>true,10000,{since:0,includeRetained:true});
 let seq=0,uptime=10;
 const device={client,base,bootId,connectionId,mode,
 async ack(){const waiting=client.waitFor(`${base}/cart`,()=>true);await client.publish(`${base}/status`,status({bootId,connectionId,mode:device.mode.mode,modeEpoch:device.mode.modeEpoch,uptimeS:++uptime}));return waiting;},
 async basket(epcs=EPCS){const start=seq+1,sessionId=`INV-${bootId}-${start.toString(16).toUpperCase().padStart(8,'0')}`;const wait=client.waitFor(`${base}/cart`,p=>p.state==='READY_TO_PAY'||p.state==='NEEDS_ATTENTION'||p.state==='READY');for(const cycle of [1,2]){seq++;await client.publish(`${base}/inventory`,inventory(cycle,{bootId,connectionId,modeEpoch:device.mode.modeEpoch,seq,sessionId,epcs,ms:seq*1000}));}device.sessionId=sessionId;return wait;},
 async confirm(){seq++;const p={deviceId:DEVICE,bootId,connectionId,modeEpoch:device.mode.modeEpoch,sessionId:device.sessionId,type:'button',value:'confirm',seq,ms:seq*1000,ts:1791712800};await client.publish(`${base}/sensor`,p);return p;},end:()=>client.end()};
 try{await device.ack();return device;}catch(error){await client.end();throw error;}
}
