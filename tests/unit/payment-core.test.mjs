import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {ready,later} from '../helpers/bulk-fixtures.mjs';
const require=createRequire(import.meta.url);
const {transitionPayment,advancePayment,paymentView}=require('../../middleware/node-red/data/lib/payment-core.cjs');
const AT=1000;
const prepared=(method='qr')=>transitionPayment(transitionPayment(ready(),'payment_open',later(AT)).state,'payment_'+method,later(AT),{attemptId:'ATTEMPT-0001'}).state;
const pending=(outcome='success')=>transitionPayment(prepared(),'payment_start',later(AT),{outcome}).state;

test('opening and preparing a payment keeps the basket and never approves an order',()=>{
 const original=ready(),snapshot=JSON.stringify(original);
 const opened=transitionPayment(original,'payment_open',later(AT));
 assert.equal(opened.state.payment.phase,'METHOD');
 assert.equal(opened.state.revision,original.revision+1);
 const qr=prepared();
 assert.equal(qr.payment.phase,'PREPARED');assert.equal(qr.payment.snapshot.total,1995000);
 assert.equal(qr.payment.snapshot.totalQty,5);assert.equal(qr.payment.method,'qr');
 assert.equal(paymentView(qr,later(AT)).qrText,'N18-DEMO:ATTEMPT-0001');
 assert.equal(JSON.stringify(original),snapshot);assert.equal(opened.settle,undefined);
});
test('only a pending simulation resolves successfully after three seconds',()=>{
 const s=pending();assert.equal(s.payment.phase,'PENDING');
 assert.equal(advancePayment(s,later(3999)).settle,undefined);
 const approved=advancePayment(s,later(4000));assert.equal(approved.settle,true);
 assert.equal(approved.payment.method,'qr');assert.equal(approved.payment.snapshot.total,1995000);
 assert.equal(transitionPayment(s,'payment_start',later(1200)).state,s);
});
test('failed simulation offers a fresh attempt while preserving all items',()=>{
 const failed=advancePayment(pending('failure'),later(4000));
 assert.equal(failed.result,'PAYMENT_FAILED');assert.equal(failed.settle,undefined);
 assert.equal(failed.state.payment.phase,'FAILED');assert.equal(Object.keys(failed.state.cart.items).length,4);
 const retry=transitionPayment(failed.state,'payment_retry',later(4100));
 const selected=transitionPayment(retry.state,'payment_card',later(4200),{attemptId:'ATTEMPT-0002'});
 assert.equal(selected.state.payment.attemptId,'ATTEMPT-0002');assert.equal(selected.state.payment.method,'card');
 assert.equal(selected.state.payment.phase,'PREPARED');
});
test('timeout expires at thirty seconds without approving payment',()=>{
 const s=pending('timeout');
 assert.equal(advancePayment(s,later(30999)).settle,undefined);
 const expired=advancePayment(s,later(31000));
 assert.equal(expired.result,'PAYMENT_EXPIRED');assert.equal(expired.state.payment.phase,'EXPIRED');
 assert.equal(expired.settle,undefined);
});
test('attempt expiry is capped by basket expiry and expiry wins over success',()=>{
 let s=ready();const at=s.session.readyUntil-1000;
 const iso=n=>new Date(n).toISOString();
 s=transitionPayment(s,'payment_open',iso(at)).state;
 s=transitionPayment(s,'payment_card',iso(at),{attemptId:'ATTEMPT-0003'}).state;
 s=transitionPayment(s,'payment_start',iso(at),{outcome:'success'}).state;
 assert.equal(s.payment.expiresAt,s.session.readyUntil);
 assert.equal(advancePayment(s,iso(at+3000)).settle,undefined);
});
test('changed items, identity, mode, session or offline status invalidate settlement',()=>{
 for(const alter of [s=>{s.cart.items['AIRISM-TEE'].qty++},s=>{s.bootId='12345678'},s=>{s.connectionId='87654321'},s=>{s.modeEpoch++},s=>{s.session.sessionId='INV-89ABCDEF-00000009'},s=>{s.online=false}]){
  const s=pending();alter(s);const result=advancePayment(s,later(4000));
  assert.equal(result.settle,undefined);assert.equal(result.result,'PAYMENT_CANCELLED');
 }
});
test('cancelled payment cannot settle later and does not erase the cart',()=>{
 const s=pending();const cancelled=transitionPayment(s,'payment_cancel',later(1500));
 assert.equal(cancelled.state.payment,null);assert.equal(Object.keys(cancelled.state.cart.items).length,4);
 assert.equal(advancePayment(cancelled.state,later(4000)).settle,undefined);
});
test('customer projection never reveals simulator result or technical snapshot',()=>{
 const projection=paymentView(pending('failure'),later(2000));
 assert.equal(projection.phase,'PENDING');assert.equal(projection.method,'qr');
 for(const key of ['outcome','snapshot','fingerprint','bootId','connectionId','modeEpoch'])assert.equal(Object.hasOwn(projection,key),false);
});
test('invalid transitions and unready baskets cannot begin payment',()=>{
 const s=ready();s.online=false;
 assert.equal(transitionPayment(s,'payment_open',later(AT)).state,s);
 const opened=transitionPayment(ready(),'payment_open',later(AT)).state;
 assert.equal(transitionPayment(opened,'payment_qr',later(AT),{attemptId:'bad|id'}).state,opened);
 assert.equal(transitionPayment(opened,'payment_start',later(AT)).state,opened);
 assert.equal(transitionPayment(opened,'checkout',later(AT)).state,opened);
});
