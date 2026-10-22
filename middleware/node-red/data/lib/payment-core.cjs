'use strict';

// Payment simulation is server-owned. Selecting a method only prepares an attempt;
// only the runtime's trusted tick may settle it into an order.
const inventory = require('./inventory-core.cjs');
const checkout = require('./checkout-core.cjs');
const copy = value => JSON.parse(JSON.stringify(value));
const OUTCOMES = ['success', 'failure', 'timeout'];
const CUSTOMER_ACTIONS = ['payment_open','payment_qr','payment_card','payment_start','payment_cancel','payment_retry','payment_finish'];
const OPERATOR_ACTIONS = ['sim_success','sim_failure','sim_timeout'];
const qrCache = new Map();

function demoQr(text) {
  if(qrCache.has(text)) return qrCache.get(text);
  const matrix=require('qrcode').create(text,{errorCorrectionLevel:'M'}).modules;
  const cells=[];
  for(let y=0;y<matrix.size;y++) for(let x=0;x<matrix.size;x++) if(matrix.get(y,x)) cells.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z');
  const value={qrSize:matrix.size+8,qrPath:cells.join('')};
  if(qrCache.size>=16) qrCache.delete(qrCache.keys().next().value);
  qrCache.set(text,value);return value;
}

function snapshot(state) {
  const view = checkout.cartView(state.deviceId, state.cart, state.updatedAt);
  return {
    deviceId: state.deviceId, bootId: state.bootId, connectionId: state.connectionId,
    mode: state.mode, modeEpoch: state.modeEpoch, sessionId: state.session?.sessionId || null,
    items: view.items.sort((a,b) => a.sku.localeCompare(b.sku)),
    total: view.total, totalQty: view.totalQty,
  };
}
function validSnapshot(state) {
  return state.payment?.fingerprint === JSON.stringify(snapshot(state));
}
function change(state, next, result, line1, line2) {
  if (!Number.isSafeInteger(state.revision) || state.revision >= Number.MAX_SAFE_INTEGER-1) return {state,result:'COUNTER_EXHAUSTED'};
  next.revision = state.revision + 1;
  return {
    state: next, baseRevision: state.revision, baseEpoch: state.modeEpoch, result,
    display: {type:'INFO',line1,line2,led:result==='PAYMENT_FAILED'?'red':'off',beep:result==='PAYMENT_FAILED'?'error':'none',holdMs:3000},
  };
}
function transitionPayment(state, action, nowIso, options = {}) {
  const noop = {state,result:'PAYMENT_NOT_READY'};
  const now = Date.parse(nowIso);
  if (!Number.isFinite(now)) return noop;
  if (action === 'payment_finish' && state.receipt) {
    const next=copy(state);next.receipt=null;next.successUntil=null;next.payment=null;
    return change(state,next,'PAYMENT_FINISHED','THANK YOU','PLACE BASKET');
  }
  if (!inventory.canCheckout(state,nowIso)) return noop;
  const phase=state.payment?.phase;
  const next=copy(state);
  if (action==='payment_open' && !phase) {
    next.payment={phase:'METHOD'};
    return change(state,next,'PAYMENT_OPENED','SELECT PAYMENT','ON SCREEN');
  }
  if (action==='payment_cancel' && phase) {
    next.payment=null;
    return change(state,next,'PAYMENT_CANCELLED','CHECK BASKET','CHECK SCREEN');
  }
  if (action==='payment_retry' && ['FAILED','EXPIRED'].includes(phase)) {
    next.payment={phase:'METHOD'};
    return change(state,next,'PAYMENT_RETRY','SELECT PAYMENT','ON SCREEN');
  }
  if (['payment_qr','payment_card'].includes(action) && ['METHOD','PREPARED'].includes(phase)) {
    if (typeof options.attemptId!=='string' || !/^[A-Za-z0-9_-]{8,64}$/.test(options.attemptId)) return noop;
    const frozen=snapshot(state);
    next.payment={phase:'PREPARED',method:action==='payment_qr'?'qr':'card',
      attemptId:options.attemptId,snapshot:frozen,fingerprint:JSON.stringify(frozen),
      preparedAt:now,expiresAt:state.mode==='BULK'?state.session.readyUntil:state.legacyExpiresAt};
    return change(state,next,'PAYMENT_PREPARED','READY TO PAY','CHECK SCREEN');
  }
  if (action==='payment_start' && phase==='PREPARED' && validSnapshot(state)) {
    const outcome=options.outcome || 'success';
    if (!OUTCOMES.includes(outcome)) return noop;
    next.payment={...next.payment,phase:'PENDING',outcome,startedAt:now,
      resolveAt:now+3000,expiresAt:Math.min(now+30000,next.payment.expiresAt)};
    return change(state,next,'PAYMENT_STARTED','PROCESSING','PLEASE WAIT');
  }
  return noop;
}
function advancePayment(state, nowIso) {
  const p=state.payment,now=Date.parse(nowIso),noop={state,result:'NOOP'};
  if (!p || p.phase!=='PENDING' || !Number.isFinite(now)) return noop;
  if (now>=p.expiresAt) {
    const next=copy(state);next.payment.phase='EXPIRED';
    return change(state,next,'PAYMENT_EXPIRED','PAYMENT TIMEOUT','TRY AGAIN');
  }
  if (!inventory.canCheckout(state,nowIso) || !validSnapshot(state)) {
    const next=copy(state);next.payment=null;
    return change(state,next,'PAYMENT_CANCELLED','CHECK BASKET','CHECK SCREEN');
  }
  if (p.outcome==='timeout' || now<p.resolveAt) return noop;
  if (p.outcome==='failure') {
    const next=copy(state);next.payment.phase='FAILED';
    return change(state,next,'PAYMENT_FAILED','PAYMENT FAILED','TRY AGAIN');
  }
  return {state,result:'PAYMENT_APPROVED',settle:true,payment:copy(p)};
}
function paymentView(state) {
  const p=state.payment;
  if (!p) return null;
  const qrText=p.method==='qr'&&p.attemptId?'N18-DEMO:'+p.attemptId:null;
  return {phase:p.phase,method:p.method||null,qrText,...(qrText?demoQr(qrText):{}),
    total:p.snapshot?.total||0,totalQty:p.snapshot?.totalQty||0,startedAt:p.startedAt||null,expiresAt:p.expiresAt||null};
}
function invalidatePayment(state) {
  if (!state.payment) return state;
  const next=copy(state);next.payment=null;return next;
}
module.exports={transitionPayment,advancePayment,paymentView,invalidatePayment,CUSTOMER_ACTIONS,OPERATOR_ACTIONS};
