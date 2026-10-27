import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runtimeHarness,confirm,EPCS,status,BOOT,CONNECTION,rfid,wires} from '../helpers/bulk-fixtures.mjs';
const view=out=>out[2].payload;
function click(h,action){const out=h.dispatch({tick:true});return h.ui(action,view(out).tokens[action]);}
function start(h,method='qr'){click(h,'payment_open');click(h,'payment_'+method);return click(h,'payment_start');}

test('physical Confirm opens payment selection and cannot create an order',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();const press=confirm(h.state());
 const out=h.mqtt('sensor',press);
 assert.equal(view(out).customer.payment?.phase,'METHOD');assert.equal(out[1],null);
 assert.equal(h.g.get('orders'),undefined);assert.equal(h.g.get('orderSeq'),undefined);
 click(h,'payment_card');h.mqtt('sensor',press);assert.equal(h.state().payment.phase,'PREPARED','replayed Confirm cannot start payment');
});
test('QR and card settlement emits one order after three seconds and a fresh basket check, never at selection',t=>{
 for(const method of ['qr','card']){
  // Use one harness per node:test timer context; finish one complete session before the next.
  const h=runtimeHarness(t);h.ack();let out=h.basket();
  assert.equal(view(out).tokens.checkout,undefined);
  out=start(h,method);assert.equal(h.g.get('orders'),undefined);assert.equal(view(out).customer.payment.phase,'PENDING');
  t.mock.timers.tick(2999);out=h.dispatch({tick:true});assert.equal(out[1],null);
  t.mock.timers.tick(1);h.check();out=h.dispatch({tick:true});assert.equal(out[1].length,1);
  assert.equal(view(out).customer.state,'SUCCESS');assert.equal(view(out).customer.receipt.total,1995000);
  assert.equal(view(out).customer.receipt.payment.method,method);
  assert.equal(h.g.get('orders').length,1);assert.equal(h.g.get('orderSeq').n,1);
  h.dispatch({tick:true});assert.equal(h.g.get('orders').length,1);
  t.mock.timers.reset();
 }
});
test('failed payment retries with a new identity and creates no failed order',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();click(h,'sim_failure');start(h);
 const attempt=h.state().payment.attemptId;t.mock.timers.tick(3000);
 let out=h.dispatch({tick:true});assert.equal(view(out).customer.payment.phase,'FAILED');assert.equal(h.g.get('orders'),undefined);
 click(h,'payment_retry');click(h,'payment_card');assert.notEqual(h.state().payment.attemptId,attempt);
 click(h,'payment_start');t.mock.timers.tick(3000);out=h.dispatch({tick:true});
 assert.equal(out[1].length,1);assert.equal(view(out).customer.receipt.payment.method,'card');
});
test('new inventory invalidates pending payment and stale start tokens',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();const out=start(h),old=view(out).tokens;
 h.basket(EPCS.slice(0,1),4);t.mock.timers.tick(3000);h.dispatch({tick:true});
 assert.equal(h.g.get('orders'),undefined);assert.equal(h.state().payment,null);
 h.ui('payment_start',old.payment_start);assert.equal(h.g.get('orders'),undefined);
});
test('offline pending payment cannot settle after reconnect',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();start(h);
 h.mqtt('status',{deviceId:'checkout01',bootId:BOOT,connectionId:CONNECTION,online:false});
 t.mock.timers.tick(3000);h.dispatch({tick:true});h.ack();
 assert.equal(h.g.get('orders'),undefined);assert.equal(h.state().payment,null);
});
test('two tabs and repeated pending actions cannot start or settle twice',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();click(h,'payment_open');
 let out=click(h,'payment_qr');const token=view(out).tokens.payment_start;
 h.ui('payment_start',token);const id=h.state().payment.attemptId;
 h.ui('payment_start',token);assert.equal(h.state().payment.attemptId,id);
 t.mock.timers.tick(3000);h.dispatch({tick:true});h.dispatch({tick:true});
 assert.equal(h.g.get('orders').length,1);assert.equal(Object.keys(h.g.get('receiptAttempts')).length,1);
});
test('successful receipt stays visible through device loss and blocks a new basket until finished',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();start(h);t.mock.timers.tick(3000);
 let out=h.dispatch({tick:true});const id=view(out).customer.receipt.orderId;
 h.basket(EPCS,4);assert.equal(h.g.get('orders').length,1);assert.equal(h.state().receipt.orderId,id);
 out=h.mqtt('status',{deviceId:'checkout01',bootId:BOOT,connectionId:CONNECTION,online:false});
 assert.equal(view(out).customer.state,'SUCCESS');assert.equal(view(out).customer.receipt.orderId,id);
 // The rejected basket helper already advanced the clock by 300 ms.
 t.mock.timers.tick(14699);out=h.dispatch({tick:true});assert.equal(view(out).customer.state,'SUCCESS');
 t.mock.timers.tick(1);out=h.dispatch({tick:true});assert.equal(view(out).customer.receipt,null);
});
test('reloading observes pending state but old checkout action cannot bypass payment',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();let out=start(h);
 const safe=view(out).customer;out=h.dispatch({tick:true});
 assert.equal(view(out).customer.payment.phase,'PENDING');assert.deepEqual(view(out).customer.payment,safe.payment);
 h.ui('checkout',view(out).tokens.payment_cancel);assert.equal(h.g.get('orders'),undefined);
 assert.equal(Object.hasOwn(view(out).customer.payment,'outcome'),false);
});

test('LEGACY Confirm cannot dismiss a successful receipt before finish or expiry',t=>{
 const h=runtimeHarness(t);const ack=h.ack();h.ui('set_mode',view(ack).tokens.set_mode_LEGACY);h.ack();
 h.mqtt('rfid',rfid(h.state()));start(h,'card');t.mock.timers.tick(3000);
 const out=h.dispatch({tick:true}),id=view(out).customer.receipt.orderId;
 const confirmed=h.mqtt('sensor',confirm(h.state(),{seq:2}));
 assert.equal(view(confirmed).customer.state,'SUCCESS');
 assert.equal(view(confirmed).customer.receipt.orderId,id);
 assert.equal(h.g.get('orders').length,1);
});

test('receipt finish and automatic expiry release the LCD using the completed basket identity',t=>{
 for(const finish of ['button','timer']){
  const h=runtimeHarness(t);h.ack();h.basket();const session=h.state().session.sessionId;
  start(h);t.mock.timers.tick(3000);h.dispatch({tick:true});
  let out;if(finish==='button')out=click(h,'payment_finish');
  else {t.mock.timers.tick(15000);out=h.dispatch({tick:true});}
  const release=wires(out,'display').find(w=>w.payload.line2==='PLACE BASKET');
  assert.equal(release?.payload.sessionId,session);
  assert.equal(release?.payload.line1,'THANK YOU');
  t.mock.timers.reset();
 }
});
