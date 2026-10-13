import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {liveDevice} from '../helpers/live-device.mjs';
import {EPCS} from '../helpers/bulk-fixtures.mjs';
test('real flow: winning order logs one skipped receipt without exposing Telegram URL',async()=>{
 const d=await liveDevice();try{await d.basket([EPCS[0]]);const done=d.client.waitFor(`${d.base}/checkout`,p=>p.status==='SUCCESS');await d.confirm();const order=await done;
 let text='',entries=[];for(let i=0;i<30;i++){text=await readFile(process.env.TEST_EVENTS_LOG,'utf8');entries=text.split('\n').filter(Boolean).map(JSON.parse).filter(e=>e.event==='RECEIPT_SKIPPED'&&e.orderId===order.orderId);if(entries.length)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal(entries.length,1);assert.equal(entries[0].reason,'not_configured');assert.ok(!text.includes('api.telegram.org'));assert.ok(!/bot\d+:[A-Za-z0-9_-]{20,}/.test(text));
 }finally{await d.end();}
});
