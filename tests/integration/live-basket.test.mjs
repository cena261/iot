import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runtimeHarness,EPCS,UNKNOWN,BOOT,CONNECTION,wires,inventory} from '../helpers/bulk-fixtures.mjs';
const view=out=>out[2].payload;
function click(h,action){const out=h.dispatch({tick:true});return h.ui(action,view(out).tokens[action]);}
function start(h){click(h,'payment_open');click(h,'payment_qr');return click(h,'payment_start');}
function check(h,epcs=EPCS,seq=1,overrides={}){
 const s=h.state();return h.mqtt('inventory_check',{schema:1,deviceId:s.deviceId,bootId:BOOT,connectionId:CONNECTION,modeEpoch:s.modeEpoch,sessionId:s.session?.sessionId,seq,ms:seq*1000,ts:Math.floor(Date.now()/1000),epcs,...overrides});
}

test('stable signed checks preserve revision, start token and the pending attempt',t=>{
 const h=runtimeHarness(t,{autoChecks:false});h.ack();h.basket();click(h,'payment_open');
 const prepared=click(h,'payment_qr'),token=view(prepared).tokens.payment_start,revision=h.state().revision;
 const observation=check(h);assert.equal(view(observation).operations.lastInventoryCheckAt,Date.now());
 assert.equal(h.state().revision,revision);assert.equal(view(observation).tokens.payment_start,token);
 h.ui('payment_start',token);const id=h.state().payment.attemptId;
 t.mock.timers.tick(1000);check(h,EPCS,2);h.dispatch({tick:true});
 t.mock.timers.tick(1000);check(h,EPCS,3);h.dispatch({tick:true});
 t.mock.timers.tick(1000);check(h,EPCS,4);const out=h.dispatch({tick:true});
 assert.equal(out[1].length,1);assert.equal(view(out).customer.receipt.payment.attemptId,id);
 h.dispatch({tick:true});assert.equal(h.g.get('orders').length,1);
});

test('removing an AIRism updates 5 to 4 items and cancels prepared or pending payment',t=>{
 for(const phase of ['PREPARED','PENDING']){
  const h=runtimeHarness(t,{autoChecks:false});h.ack();h.basket();const deadline=h.state().session.readyUntil;
  click(h,'payment_open');let out=click(h,'payment_qr');const token=view(out).tokens.payment_start;
  if(phase==='PENDING')h.ui('payment_start',token);
  out=check(h,EPCS.slice(1));assert.equal(view(out).customer.totalQty,4);
  assert.equal(view(out).customer.total,1746000);assert.equal(h.state().payment,null);
  assert.equal(h.state().session.readyUntil,deadline);
  h.ui('payment_start',token);assert.equal(h.g.get('orders'),undefined);
  t.mock.timers.reset();
 }
});

test('empty and unknown basket checks block payment and automatically recover within the original deadline',t=>{
 const h=runtimeHarness(t,{autoChecks:false});h.ack();h.basket();const deadline=h.state().session.readyUntil,id=h.state().session.sessionId;
 check(h,[],1);assert.equal(h.state().cart.state,'IDLE');assert.equal(h.state().session.sessionId,id);
 assert.equal(view(h.dispatch({tick:true})).customer.canCheckout,false);
 check(h,[...EPCS,UNKNOWN],2);assert.equal(h.state().cart.state,'NEEDS_ATTENTION');
 assert.deepEqual(h.state().cart.items,{});
 const out=check(h,EPCS,3);assert.equal(view(out).customer.total,1995000);
 assert.equal(h.state().session.readyUntil,deadline);assert.equal(h.state().cart.state,'READY_TO_PAY');
});

test('missing basket checks abort payment even while device status remains healthy',t=>{
 const h=runtimeHarness(t,{autoChecks:false});h.ack();h.basket();start(h);
 t.mock.timers.tick(2501);h.ack();const out=h.dispatch({tick:true});
 assert.equal(h.state().cart.state,'ABORTED');assert.equal(h.state().attentionReason,'INVENTORY_STALE');
 assert.equal(view(out).customer.canCheckout,false);assert.equal(h.state().payment,null);
 t.mock.timers.tick(1000);h.dispatch({tick:true});assert.equal(h.g.get('orders'),undefined);
});

test('replay, conflicting, out-of-order, retained, unsigned or wrong-session checks cannot refresh freshness',t=>{
 for(const kind of ['replay','conflict','stale','retained','unsigned','badmac','session','boot','connection','epoch']){
  const h=runtimeHarness(t,{autoChecks:false});h.ack();h.basket();start(h);check(h,EPCS,5);
  t.mock.timers.tick(2000);
  const extra=kind==='session'?{sessionId:'INV-89ABCDEF-00000099'}:kind==='boot'?{bootId:'12345678'}:kind==='connection'?{connectionId:'ABCDEF12'}:kind==='epoch'?{modeEpoch:h.state().modeEpoch+1}:{};
  if(kind==='retained'||kind==='unsigned'||kind==='badmac'){
   const s=h.state(),p={schema:1,deviceId:s.deviceId,bootId:BOOT,connectionId:CONNECTION,modeEpoch:s.modeEpoch,sessionId:s.session.sessionId,seq:6,ms:6000,ts:Math.floor(Date.now()/1000),epcs:EPCS};
   h.mqtt('inventory_check',kind==='badmac'?JSON.stringify({...p,mac:'0'.repeat(64)}):p,kind==='retained',{unsigned:kind==='unsigned'});
  }else check(h,kind==='conflict'?EPCS.slice(1):EPCS,kind==='stale'?4:kind==='replay'||kind==='conflict'?5:6,extra);
  t.mock.timers.tick(501);h.dispatch({tick:true});
  assert.equal(h.state().cart.state,'ABORTED',kind);assert.equal(h.g.get('orders'),undefined,kind);
  t.mock.timers.reset();
 }
});

test('settlement waits for a basket observation received at or after resolve time',t=>{
 const h=runtimeHarness(t,{autoChecks:false});h.ack();h.basket();start(h);
 t.mock.timers.tick(2000);check(h,EPCS,1);t.mock.timers.tick(1000);
 let out=h.dispatch({tick:true});assert.equal(out[1],null);assert.equal(h.state().payment.phase,'PENDING');
 check(h,EPCS,2);out=h.dispatch({tick:true});assert.equal(out[1].length,1);
 const receipt=h.state().receipt;check(h,[],3);assert.equal(h.state().receipt.orderId,receipt.orderId);
 assert.equal(h.g.get('orders').length,1);
});

test('initial unknown inventory can recover via periodic checks without another Place Basket',t=>{
 const h=runtimeHarness(t,{autoChecks:false});h.ack();h.basket([...EPCS,UNKNOWN]);
 const out=check(h,EPCS);assert.equal(view(out).customer.total,1995000);
 assert.equal(h.state().cart.state,'READY_TO_PAY');
});

test('stable checks never extend the 120-second basket deadline',t=>{
 const h=runtimeHarness(t);h.ack();h.basket();const deadline=h.state().session.readyUntil;
 t.mock.timers.tick(120000);h.ack();h.dispatch({tick:true});
 assert.equal(h.state().cart.state,'ABORTED');assert.equal(h.state().attentionReason,'SESSION_EXPIRED');
 assert.ok(Date.now()>=deadline);assert.equal(h.g.get('orders'),undefined);
});

test('an unstable initial pair stops firmware monitoring and cannot be healed by a check',t=>{
 const h=runtimeHarness(t,{autoChecks:false});h.ack();const epoch=h.state().modeEpoch;
 h.mqtt('inventory',inventory(1,{modeEpoch:epoch}));t.mock.timers.tick(300);
 const out=h.mqtt('inventory',inventory(2,{modeEpoch:epoch,epcs:EPCS.slice(1)}));
 assert.equal(wires(out,'display')[0].payload.type,'SESSION_EXPIRED');
 check(h,EPCS,1);assert.equal(h.state().cart.state,'NEEDS_ATTENTION');
 assert.equal(view(h.dispatch({tick:true})).customer.canCheckout,false);
});
