// Device authentication against the real Node-RED, broker and test database.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {connectTester} from '../helpers/mqtt-client.mjs';
import {liveDevice} from '../helpers/live-device.mjs';
import {dbQuery} from '../helpers/isolated-stack.mjs';
import {DEVICE,inventory} from '../helpers/bulk-fixtures.mjs';
import {authRequest,deviceAuth,signPayload} from '../helpers/device-signer.mjs';
const BASE=`smartcheckout/${DEVICE}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const secret=()=>process.env.TEST_DEVICE_AUTH_SECRET;
const id=()=>randomBytes(4).toString('hex').toUpperCase();
const nowS=()=>Math.floor(Date.now()/1000);
async function withClient(fn){const client=await connectTester([`${BASE}/#`]);try{return await fn(client);}finally{await client.end();}}
// Publishes an auth request and resolves with the auth_result that answers it.
async function authenticate(client,{secretHex=secret(),ts=nowS(),bootId=id(),connectionId=id()}={}){
 const req=authRequest({deviceId:DEVICE,bootId,connectionId,secretHex,ts});
 const answer=client.waitFor(`${BASE}/auth_result`,p=>p.nonce===req.nonce);
 await client.publish(`${BASE}/auth`,req.payload);
 return {req,result:await answer};
}
async function pollCount(sql,timeoutMs=15000){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){const v=dbQuery(sql);if(v!==''&&v!=='0')return Number(v);await sleep(500);}
 return 0;
}
test('PASS lets a signed checkout through and the auth_result MAC verifies',async()=>{
 const d=await liveDevice();
 try{
  await d.basket();
  const done=d.client.waitFor(`${d.base}/checkout`,p=>p.status==='SUCCESS');
  await d.confirm();
  assert.equal((await done).total,1995000);
 }finally{await d.end();}
 await withClient(async client=>{
  const {result}=await authenticate(client);
  assert.equal(result.result,'PASS');
  assert.match(result.serverNonce,/^[0-9a-f]{16}$/);
  const {mac,...fields}=result;
  assert.equal(mac,deviceAuth.resultMac(secret(),fields));
 });
});
test('wrong secret, replayed nonce, stale ts and malformed body each FAIL with their reason',async()=>{
 await withClient(async client=>{
  assert.equal((await authenticate(client,{secretHex:'ab'.repeat(32)})).result.reason,'bad-mac');
  const {req}=await authenticate(client);
  const replay=client.waitFor(`${BASE}/auth_result`,p=>p.nonce===req.nonce&&p.result==='FAIL');
  await client.publish(`${BASE}/auth`,req.payload);
  assert.equal((await replay).reason,'replayed-nonce');
  assert.equal((await authenticate(client,{ts:nowS()-120})).result.reason,'stale-ts');
  const bad=client.waitFor(`${BASE}/auth_result`,p=>p.nonce===''&&p.reason==='bad-request');
  await client.publish(`${BASE}/auth`,{schema:1,deviceId:DEVICE,bootId:id(),connectionId:id(),ts:nowS(),nonce:'not-hex',mac:'0'.repeat(64)});
  const answer=await bad;
  const {mac,...fields}=answer;
  assert.equal(mac,deviceAuth.resultMac(secret(),fields));
 });
});
test('a signed uplink with one changed byte is rejected and changes no cart',async()=>{
 const d=await liveDevice();
 try{
  const p=inventory(1,{bootId:d.bootId,connectionId:d.connectionId,modeEpoch:d.mode.modeEpoch,seq:1,sessionId:`INV-${d.bootId}-00000001`,ms:1000});
  // ms stays a valid value, so only the MAC can catch the change.
  const tampered=signPayload(d.key,p).replace('"ms":1000','"ms":1001');
  assert.notEqual(tampered,signPayload(d.key,p));
  await d.client.publishRaw(`${d.base}/inventory`,tampered);
  assert.equal(await d.client.expectNone(`${d.base}/cart`,()=>true,3000),true);
 }finally{await d.end();}
});
test('an unsigned uplink is unauthenticated and triggers reauth-required',async()=>{
 await withClient(async client=>{
  const bootId=id(),connectionId=id();
  const reauth=client.waitFor(`${BASE}/auth_result`,p=>p.reason==='reauth-required'&&p.bootId===bootId);
  await client.publish(`${BASE}/inventory`,inventory(1,{bootId,connectionId,seq:1,sessionId:`INV-${bootId}-00000001`}));
  const answer=await reauth;
  assert.equal(answer.nonce,'');
  const {mac,...fields}=answer;
  assert.equal(mac,deviceAuth.resultMac(secret(),fields));
  assert.equal(await client.expectNone(`${BASE}/cart`,()=>true,1000),true);
 });
});
test('a device disabled in the registry fails auth with device-disabled',{timeout:60000},async()=>{
 try{
  dbQuery(`UPDATE devices SET enabled=false WHERE device_id='${DEVICE}'`);
  await withClient(async client=>{
   await authenticate(client); // touches the registry so the next refresh queries the database
   await sleep(2500);
   assert.equal((await authenticate(client)).result.reason,'device-disabled');
  });
 }finally{
  // This stack is shared with the other system test files: always re-enable.
  dbQuery(`UPDATE devices SET enabled=true WHERE device_id='${DEVICE}'`);
  await sleep(2500);
 }
 await withClient(async client=>assert.equal((await authenticate(client)).result.result,'PASS'));
});
test('AUTH_PASS and AUTH_FAIL events reach the database',{timeout:60000},async()=>{
 assert.ok(await pollCount("select count(*) from v_auth_events where event='AUTH_PASS'")>=1);
 assert.ok(await pollCount("select count(*) from v_auth_events where event='AUTH_FAIL' and reason='bad-mac'")>=1);
});
