import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveDevice} from '../helpers/live-device.mjs';
import {EPCS,UNKNOWN} from '../helpers/bulk-fixtures.mjs';
test('real MQTT: five EPCs aggregate, Confirm opens payment without creating an order',async()=>{
 const d=await liveDevice();try{
 const cart=await d.basket();assert.equal(cart.totalQty,5);assert.equal(cart.total,1995000);assert.equal(cart.items.length,4);
 const opened=d.client.waitFor(`${d.base}/display`,p=>p.type==='INFO'&&p.line1==='SELECT PAYMENT');const confirmed=await d.confirm();await opened;
 assert.equal(await d.client.expectNone(`${d.base}/checkout`,()=>true,500),true);
 await d.client.publishRaw(`${d.base}/sensor`,confirmed.wire);assert.equal(await d.client.expectNone(`${d.base}/checkout`,()=>true,500),true);
 }finally{await d.end();}
});
test('real MQTT: unknown EPC blocks whole basket and forged request cannot checkout',async()=>{
 const d=await liveDevice();try{const cart=await d.basket([EPCS[0],UNKNOWN]);assert.equal(cart.total,0);assert.deepEqual(cart.items,[]);
 await d.client.publish(`${d.base}/request`,{action:'checkout'});await d.confirm();assert.equal(await d.client.expectNone(`${d.base}/checkout`,p=>p.status==='SUCCESS',500),true);
 }finally{await d.end();}
});
