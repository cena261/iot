// Persistence through the Node-RED DB writer into the stack's TimescaleDB, and
// checkout availability while that database is down.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {liveDevice} from '../helpers/live-device.mjs';
import {dbQuery} from '../helpers/isolated-stack.mjs';
import {waitForDb} from '../helpers/test-db.mjs';
const docker=args=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sqlText=s=>`'${String(s).replaceAll("'","''")}'`;
const deadLetter=()=>join(dirname(dirname(process.env.TEST_EVENTS_LOG)),'outbox','db-outbox.jsonl.dead');
async function pollRow(sql,timeoutMs){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){try{const v=dbQuery(sql);if(v!==''&&v!=='0')return true;}catch{}await sleep(500);}
 return false;
}
async function checkout(d){
 await d.basket();
 const done=d.client.waitFor(`${d.base}/checkout`,p=>p.status==='SUCCESS',5000);
 await d.confirm();
 return done;
}
test('persists a checkout with its items, tag reads, status beat and events',{timeout:60000},async()=>{
 const successBefore=Number(dbQuery("select count(*) from device_events where event='SUCCESS'"));
 const d=await liveDevice();
 try{
  const order=await checkout(d),id=sqlText(order.orderId),session=sqlText(d.sessionId);
  assert.equal(await pollRow(`select count(*) from orders where order_id=${id}`,15000),true);
  assert.equal(dbQuery(`select total_vnd from orders where order_id=${id}`),'1995000');
  assert.equal(dbQuery(`select sum(i.qty) from order_items i join orders o using (order_uid) where o.order_id=${id}`),'5');
  assert.equal(await pollRow(`select count(*) from tag_reads where session_id=${session} having count(*)=10`,15000),true);
  assert.ok(Number(dbQuery(`select count(*) from device_heartbeat where boot_id=${sqlText(d.bootId)}`))>=1);
  assert.equal(await pollRow(`select count(*) from device_events where event='SUCCESS' having count(*)>${successBefore}`,15000),true);
  assert.equal(existsSync(deadLetter()),false);
 }finally{await d.end();}
});
test('checkout keeps working while the database is down and the order lands after recovery',{timeout:120000},async()=>{
 const db=process.env.TEST_DB_CONTAINER,app=process.env.TEST_APP_CONTAINER;
 const d=await liveDevice();
 let stopped=false;
 try{
  docker(['stop','-t','30',db]);stopped=true;
  // checkout() waits at most 5 s for the MQTT checkout message: it must not wait on the database.
  const order=await checkout(d);
  assert.equal(docker(['inspect','-f','{{.State.Running}}',app]),'true');
  docker(['start',db]);stopped=false;
  await waitForDb(db);
  assert.equal(await pollRow(`select count(*) from orders where order_id=${sqlText(order.orderId)}`,60000),true);
 }finally{
  // The stack is shared with later test files: never leave the database stopped.
  if(stopped){docker(['start',db]);await waitForDb(db);}
  await d.end();
 }
});
