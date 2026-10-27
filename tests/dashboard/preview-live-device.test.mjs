import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startPreview} from '../../scripts/preview/checkout-server.mjs';
import {liveDevice} from '../helpers/live-device.mjs';
import {EPCS,TEST_SECRET} from '../helpers/bulk-fixtures.mjs';

test('black-box signed test device sends periodic checks and pays through the real customer UI',{timeout:60000},async()=>{
 const preview=await startPreview({port:0,quiet:true,secretHex:TEST_SECRET});
 const before={};let device;
 try{
  assert.match(preview.mqttUrl,/^mqtt:\/\/127\.0\.0\.1:\d+$/);
  await preview.device.stop();
  for(const [key,value] of Object.entries({TEST_STACK_ISOLATED:'1',TEST_MQTT_URL:preview.mqttUrl,TEST_DEVICE_AUTH_SECRET:TEST_SECRET,TEST_BASE_URL:preview.url,DASHBOARD_USER:'preview',DASHBOARD_PASS:'preview'})){
   before[key]=process.env[key];process.env[key]=value;
  }
  device=await liveDevice();await device.basket([EPCS[0]]);
  const order=await device.pay('card');
  assert.equal(order.total,249000);assert.equal(order.payment.method,'card');
  assert.equal(preview.state().orders.length,1);
  assert.equal(preview.state().device.receipt,null,'test helper finishes its receipt before the next case');
 }finally{
  if(device)await device.end();
  for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  await preview.stop();
 }
});
