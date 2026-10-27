'use strict';
const core = require('./checkout-core.cjs');
const payment = require('./payment-core.cjs');
const deviceAuth = require('./device-auth.cjs');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
function validateCatalog(catalog,registry,products) {
  if(!catalog||!registry||!products||Object.keys(catalog).length!==4||Object.keys(registry).length!==5) throw new Error('Invalid catalog structure');
  for(const [sku,p] of Object.entries(catalog)) if(!/^[A-Z0-9_-]{1,40}$/.test(sku)||!p||Object.keys(p).sort().join(',')!=='name,price'||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||!Number.isSafeInteger(p.price)||p.price<=0||p.price>100000000) throw new Error('Invalid trusted product');
  for(const [epc,sku] of Object.entries(registry)) if(!core.EPC_PATTERN.test(epc)||!Object.hasOwn(catalog,sku)) throw new Error('Invalid tag registry');
  for(const [uid,p] of Object.entries(products)) if(!/^[0-9A-F]{8,14}$/.test(uid)||!p||typeof p.name!=='string'||typeof p.sku!=='string'||!Number.isSafeInteger(p.price)||p.price<=0) throw new Error('Invalid legacy product');
  const targets=Object.values(registry);
  if(new Set(targets).size!==4||Object.keys(catalog).some(sku=>!targets.includes(sku))||Object.keys(catalog).map(sku=>targets.filter(x=>x===sku).length).sort().join(',')!=='1,1,1,2') throw new Error('Invalid garment multiplicities');
  return true;
}
function commitTransition(states,transition) {
  const next=transition.state,current=states[next.deviceId];
  if(transition.baseRevision===undefined||!Number.isSafeInteger(next.revision)||next.revision<0||next.revision>Number.MAX_SAFE_INTEGER-1||!Number.isSafeInteger(next.modeEpoch)||next.modeEpoch<0||next.modeEpoch>Number.MAX_SAFE_INTEGER-1) return false;
  if(!current||current.deviceId!==next.deviceId||current.revision!==transition.baseRevision||current.modeEpoch!==transition.baseEpoch) return false;
  if(transition.bootstrapRebase) {
    if(next.revision!==Math.max(current.revision,transition.floorRevision)+1||next.modeEpoch!==Math.max(current.modeEpoch,transition.floorEpoch)+1||next.acknowledged||Object.keys(next.cart.items).length) return false;
  } else if(next.revision!==current.revision+1||next.modeEpoch!==current.modeEpoch+(transition.epochChange===true?1:0)) return false;
  states[next.deviceId]=next;return true;
}
function createRuntime(options={}) {
  const configured=(options.deviceIds||[process.env.DEVICE_ID||'checkout01']).filter(core.isValidDeviceId).slice(0,16);
  if(!configured.length) throw new Error('No configured device');
  const allowed=[...new Set(configured)], demo=allowed[0];
  const dir=options.dataDir||path.resolve(__dirname,'..');
  let catalog,registry,products,catalogReady=false;
  try {
    catalog=JSON.parse(fs.readFileSync(path.join(dir,'catalog.json'),'utf8'));
    registry=JSON.parse(fs.readFileSync(path.join(dir,'tag-registry.json'),'utf8'));
    products=JSON.parse(fs.readFileSync(path.join(dir,'products.json'),'utf8'));
    validateCatalog(catalog,registry,products);catalogReady=true;
  } catch { /* Fail closed; no partial catalog is ever used. */ }
  let initialized=false,ready=false,brokerConnected=false,bootstrapped=false,started=Date.now(),floors={},tokens=new Map(),activeBundle=null;
  const lastSeen={},statusDiagnostics={};
  const basketChecks=new Map();
  const basketKey=s=>[s.bootId,s.connectionId,s.modeEpoch,s.session?.sessionId].join('|');
  const persist=options.persist||{order(){},tagReads(){},statusBeat(){},deviceEvent(){}};
  const lastUptime={}; // deviceId -> {bootId, connectionId, uptimeS}
  const authOptions=options.auth||{};
  if(typeof authOptions.secretHex!=='string'||!/^[0-9a-f]{64}$/.test(authOptions.secretHex)||!authOptions.registry) throw new Error('auth secret required');
  const secretHex=authOptions.secretHex,deviceRegistry=authOptions.registry;
  const authSessions=new Map(),seenNonces=new Map(),failSentAt=new Map(); // sessions live in memory: a restart forces re-auth
  const SIGNED_LEAVES=['inventory','inventory_check','rfid','sensor'],SESSION_TTL_S=86400,FAIL_REPLY_GAP_MS=5000;
  const holdMs=15000;
  const limits={idleMs:Math.min(86400,Math.max(30,Number(process.env.CART_IDLE_TIMEOUT_S)||300))*1000};
  const tokenTtl=120000;
  const clone=x=>JSON.parse(JSON.stringify(x));
  function log(deviceId,event,fields={}) {return {deviceId,event,fields};}
  // auth_result is MAC'd with the shared secret so the device can reject a forged answer.
  // Only well-formed identities are ever signed: '|' in a field would make the MAC text ambiguous.
  const ID8=/^[0-9A-F]{8}$/;
  function authResult(deviceId,p,fields) {
    if(!ID8.test(p?.bootId)||!ID8.test(p?.connectionId)) return null;
    const r={schema:1,deviceId,bootId:p.bootId,connectionId:p.connectionId,nonce:'',...fields};
    return wire(deviceId,'auth_result',{...r,mac:deviceAuth.resultMac(secretHex,r)});
  }
  // Every FAIL answer is limited to one per 5 s per device/boot/connection, so a
  // flood costs neither broker messages nor a burst of answers; stale keys are pruned.
  function failReply(deviceId,p,fields) {
    const now=Date.now(),key=`${deviceId}|${p?.bootId}|${p?.connectionId}`;
    for(const [k,at] of failSentAt) if(now-at>=FAIL_REPLY_GAP_MS) failSentAt.delete(k);
    if(failSentAt.has(key)) return null;
    const reply=authResult(deviceId,p,{result:'FAIL',...fields});
    if(reply) failSentAt.set(key,now);
    return reply;
  }
  function handleAuth(deviceId,p,check,retained,mqtt,logs) {
    if(retained) {logs.push(log(deviceId,'REJECTED',{reason:'retained'}));return;}
    if(!check.ok) {
      const reply=failReply(deviceId,p,{reason:'bad-request'});if(reply) mqtt.push(reply);
      logs.push(log(deviceId,'AUTH_FAIL',{reason:'bad-request'}));return;
    }
    deviceRegistry.touch(deviceId);
    const result=deviceAuth.checkAuthRequest(p,{secretHex,allowed,isDisabled:id=>deviceRegistry.isDisabled(id),nowS:Math.floor(Date.now()/1000),seen:seenNonces});
    if(!result.ok) {
      const reply=failReply(deviceId,p,{nonce:p.nonce,reason:result.reason});if(reply) mqtt.push(reply);
      logs.push(log(deviceId,'AUTH_FAIL',{reason:result.reason}));return;
    }
    const serverNonce=deviceAuth.newNonce();
    authSessions.set(deviceId,{bootId:p.bootId,connectionId:p.connectionId,key:deviceAuth.deriveSessionKey(secretHex,p,serverNonce),expiresAt:Date.now()+SESSION_TTL_S*1000});
    mqtt.push(authResult(deviceId,p,{nonce:p.nonce,result:'PASS',serverNonce,expiresInS:SESSION_TTL_S}));
    logs.push(log(deviceId,'AUTH_PASS',{bootId:p.bootId,connectionId:p.connectionId}));
  }
  // Signed leaves need a live session for this boot/connection and a MAC over the original wire text.
  function uplinkAuthorized(deviceId,leaf,p,raw,mqtt,logs) {
    if(!SIGNED_LEAVES.includes(leaf)&&!(leaf==='status'&&p.online===true)) return true;
    const session=authSessions.get(deviceId),text=Buffer.isBuffer(raw)?raw.toString('utf8'):raw;
    let reason=null;
    if(!session||session.bootId!==p.bootId||session.connectionId!==p.connectionId||session.expiresAt<=Date.now()) reason='unauthenticated';
    else if(typeof text!=='string'||!deviceAuth.verifyUplink(session.key,text).ok) reason='bad-mac';
    if(!reason) {deviceRegistry.touch(deviceId);return true;}
    logs.push(log(deviceId,'REJECTED',{reason}));
    if(reason==='unauthenticated') {const reply=failReply(deviceId,p,{reason:'reauth-required'});if(reply) mqtt.push(reply);}
    return false;
  }
  function wire(deviceId,leaf,payload,retain=false) {return {topic:`smartcheckout/${deviceId}/${leaf}`,payload:JSON.stringify(payload),retain,qos:1};}
  function projections(s,now) {
    return [wire(s.deviceId,'mode',{schema:1,deviceId:s.deviceId,mode:s.mode,modeEpoch:s.modeEpoch,revision:s.revision},true),wire(s.deviceId,'session',core.deviceSessionView(s.deviceId,s,now),true),wire(s.deviceId,'cart',core.deviceCartView(s.deviceId,s,now),true)];
  }
  function startup(g,now) {
    const persisted=g.get('deviceStates')||{},states={};
    for(const deviceId of allowed) {
      const old=persisted[deviceId];
      if(old&&(old.revision>=Number.MAX_SAFE_INTEGER-2||old.modeEpoch>=Number.MAX_SAFE_INTEGER-2)) catalogReady=false;
      // Persisted authority is accepted only with a recognized complete schema.
      const valid=old?.schema===1&&old.deviceId===deviceId&&Number.isSafeInteger(old.revision)&&old.revision>=0&&Number.isSafeInteger(old.modeEpoch)&&old.modeEpoch>=0&&core.INGESTION_MODES.includes(old.mode)&&Array.isArray(old.processedCheckoutResults)&&old.cart&&core.INVENTORY_STATES.includes(old.cart.state);
      const s=core.emptyDeviceState(deviceId);
      if(valid) {s.revision=old.revision;s.modeEpoch=old.modeEpoch;s.mode=old.mode;s.processedCheckoutResults=old.processedCheckoutResults.filter(r=>r&&typeof r.key==='string'&&typeof r.orderId==='string'&&Number.isSafeInteger(r.total)&&r.total>=0).slice(0,100);}
      s.updatedAt=now;states[deviceId]=s;
      floors[deviceId]={revision:s.revision,modeEpoch:s.modeEpoch};
    }
    g.set('deviceStates',states);g.set('carts',undefined);initialized=true;started=Date.now();
    return states;
  }
  function presentation(s,now) {
    if(s.receipt&&s.successUntil>Date.parse(now)) return 'SUCCESS';
    if(!ready||!catalogReady) return 'SYSTEM_LOADING';
    if(!s.online) return 'DEVICE_OFFLINE';
    if(!s.acknowledged) return 'MODE_SYNCING';
    return s.cart.state;
  }
  function bundle(g,s,now) {
    const view=core.deviceCartView(s.deviceId,s,now),state=presentation(s,now);
    const currentKey=JSON.stringify([s.revision,state,s.modeEpoch,s.session?.sessionId,s.bootId,s.connectionId]);
    // Reuse valid tokens; rebuild presence/history/revenue on every dispatch.
    const reuse=activeBundle?.key===currentKey&&activeBundle.until>Date.now()+2000;
    const issued=reuse?activeBundle.payload.tokens:{};
    const actions=['restart','set_mode_BULK','set_mode_LEGACY','hard_reset','ping','beep',...payment.OPERATOR_ACTIONS];
    if(state==='SUCCESS') actions.push('payment_finish');
    else if(core.canCheckout(s,now)&&ready) {
      const phase=s.payment?.phase;
      if(!phase) actions.push('payment_open');
      if(['METHOD','PREPARED'].includes(phase)) actions.push('payment_qr','payment_card');
      if(phase==='PREPARED') actions.push('payment_start');
      if(['FAILED','EXPIRED'].includes(phase)) actions.push('payment_retry');
      if(phase) actions.push('payment_cancel');
    }
    if(!reuse) for(const [token,value] of tokens) if(value.deviceId===s.deviceId) tokens.delete(token);
    for(const action of reuse?[]:actions) {
      if((!ready||!catalogReady)&&action!=='payment_finish') continue;
      const token=crypto.randomBytes(16).toString('hex');
      tokens.set(token,{action:action.startsWith('set_mode_')?'set_mode':action,targetMode:action.startsWith('set_mode_')?action.slice(9):null,deviceId:s.deviceId,revision:s.revision,epoch:s.modeEpoch,sessionId:s.session?.sessionId||null,bootId:s.bootId,connectionId:s.connectionId,expires:Date.now()+tokenTtl});
      issued[action]=token;
    }
    for(const [token,value] of tokens) if(value.expires<Date.now()) tokens.delete(token);
    const deviceTokens=[...tokens].filter(([,v])=>v.deviceId===s.deviceId);
    for(const [token] of deviceTokens.slice(0,Math.max(0,deviceTokens.length-20))) tokens.delete(token);
    const orders=(g.get('orders')||[]).filter(o=>o.deviceId===s.deviceId);
    const showItems=!['SYSTEM_LOADING','DEVICE_OFFLINE','MODE_SYNCING'].includes(state);
    const customer={deviceId:s.deviceId,state,mode:s.mode,items:showItems?view.items:[],total:showItems?view.total:0,totalQty:showItems?view.totalQty:0,canCheckout:view.canCheckout&&ready,canRestart:ready&&state!=='SUCCESS',attentionReason:s.attentionReason,receipt:state==='SUCCESS'?s.receipt:null,payment:payment.paymentView(s,now),successUntil:state==='SUCCESS'?s.successUntil:null};
    const operations={firmware:statusDiagnostics[s.deviceId]?.fw||null,modeAcknowledged:s.acknowledged,tagCount:s.session?.epcs?.length||0,expiresAt:s.session?.readyUntil?new Date(s.session.readyUntil).toISOString():null,lastSeen:lastSeen[s.deviceId]?new Date(lastSeen[s.deviceId]).toISOString():null,health:{MQTT:brokerConnected?'Connected':'Offline',Catalog:catalogReady?'Ready':'Unavailable',Device:s.online?'Online':'Offline'},...core.deviceSessionView(s.deviceId,s,now),state,domainState:s.cart.state,online:s.online,ready:catalogReady&&ready,canCheckout:view.canCheckout,revision:s.revision,items:view.items,total:view.total,totalQty:view.totalQty,revenue:core.revenueToday(orders,now),orders:orders.slice(0,10),alerts:(g.get('bulkAlerts')||[]).filter(a=>a.deviceId===s.deviceId).slice(0,10),history:(g.get('history','memory')||{})[s.deviceId]||[],lastAcceptedSeq:s.lastAcceptedEvent?.seq||null,readyUntil:s.session?.readyUntil||null};
    operations.nextSimulationOutcome=s.nextSimulationOutcome||'success';
    customer.connected=ready&&s.online&&s.acknowledged;
    operations.lastInventoryCheckAt=basketChecks.get(s.deviceId)?.checkedAt||null;
    const payload={customer,operations,tokens:issued};
    activeBundle={key:currentKey,until:reuse?activeBundle.until:Date.now()+tokenTtl,payload};return payload;
  }
  function authorize(payload,s) {
    if(!payload||typeof payload!=='object'||Array.isArray(payload)) return null;
    const allowedKeys=['action','token'];
    if(Buffer.byteLength(JSON.stringify(payload),'utf8')>256||Object.keys(payload).length!==2||typeof payload.action!=='string'||!/^[0-9a-f]{32}$/.test(payload.token)) return null;
    if(Object.keys(payload).some(k=>!allowedKeys.includes(k))||typeof payload.token!=='string') return null;
    const token=tokens.get(payload.token);tokens.delete(payload.token); // consume before validation/dispatch
    if(!token||token.action!==payload.action||token.expires<Date.now()||token.deviceId!==s.deviceId||token.revision!==s.revision||token.epoch!==s.modeEpoch||token.sessionId!==(s.session?.sessionId||null)||token.bootId!==s.bootId||token.connectionId!==s.connectionId) return null;
    const commandId=`UI-${crypto.randomBytes(12).toString('hex')}`;
    if([...payment.CUSTOMER_ACTIONS,...payment.OPERATOR_ACTIONS].includes(payload.action)) return {action:payload.action,commandId};
    if(['ping','beep'].includes(payload.action)) return {action:payload.action,commandId};
    const command={action:payload.action,commandId,expectedRevision:token.revision,expectedEpoch:token.epoch};
    if(payload.action==='set_mode') command.mode=token.targetMode;
    else command.sessionId=token.sessionId;
    if(payload.action==='checkout') {command.bootId=token.bootId;command.connectionId=token.connectionId;}
    return core.validateInternalAction(command)?command:null;
  }
  function dispatch(msg,g) {
    const now=new Date().toISOString(),mqtt=[],orders=[],logs=[],expiredNow=new Set();
    let states=initialized?(g.get('deviceStates')||{}):startup(g,now);
    function apply(t) {
      // Reload canonical map at commit rather than trusting producer snapshots.
      const latest=g.get('deviceStates')||{};
      const previous=latest[t.state.deviceId];
      if(previous?.receipt&&previous.successUntil>Date.parse(now)&&['DEVICE_OFFLINE','ACKNOWLEDGED'].includes(t.result)) {
        t.state.receipt=previous.receipt;t.state.successUntil=previous.successUntil;
      }
      if(!commitTransition(latest,t)) return false;
      states=latest;g.set('deviceStates',latest);activeBundle=null;
      if(t.state.mode==='BULK'&&t.state.online&&t.state.acknowledged&&t.state.session?.readyUntil) {
        const key=basketKey(t.state);
        if(basketChecks.get(t.state.deviceId)?.key!==key)basketChecks.set(t.state.deviceId,{key,checkedAt:Date.parse(now),seq:0,fingerprint:null});
      }else basketChecks.delete(t.state.deviceId);
      const s=t.state;mqtt.push(...projections(s,now));
      if(t.display) {
        const previousSession=t.previousSession||null;
        mqtt.push(wire(s.deviceId,'display',{...t.display,line1:String(t.display.line1).slice(0,16),line2:String(t.display.line2).slice(0,16),bootId:s.bootId,connectionId:s.connectionId,modeEpoch:s.modeEpoch,sessionId:s.session?.sessionId||previousSession,revision:s.revision}));
      }
      if(t.alert) {
        mqtt.push(wire(s.deviceId,'alert',{...t.alert,deviceId:s.deviceId,ts:now}));
        g.set('bulkAlerts',[{...t.alert,deviceId:s.deviceId,ts:now},...(g.get('bulkAlerts')||[])].slice(0,100));
      }
      logs.push(log(s.deviceId,t.result,{revision:s.revision,modeEpoch:s.modeEpoch,sessionId:s.session?.sessionId||null}));
      if(previous?.payment&&!s.payment&&!t.order&&!['PAYMENT_CANCELLED','PAYMENT_FINISHED'].includes(t.result)) logs.push(log(s.deviceId,'PAYMENT_CANCELLED',{attemptId:previous.payment.attemptId||null,reason:t.result}));
      if(t.order) {
        if(t.orderSeq) g.set('orderSeq',t.orderSeq);
        const history=g.get('orders')||[];
        if(!history.some(o=>o.orderId===t.order.orderId)) {
          g.set('orders',core.appendOrder(history,t.order));
          persist.order(t.order,now);
          // Claim before emitting. The documented async filesystem crash window remains.
          const claims=g.get('receiptAttempts')||{};
          if(!claims[t.order.orderId]) {
            claims[t.order.orderId]={at:now};
            const entries=Object.entries(claims).slice(-100);g.set('receiptAttempts',Object.fromEntries(entries));
            orders.push({payload:t.order,deviceId:s.deviceId});
          }
          mqtt.push(wire(s.deviceId,'checkout',t.order));
        }
      }
      return true;
    }
    function paymentAction(s,action) {
      const t=payment.transitionPayment(s,action,now,{attemptId:crypto.randomUUID(),outcome:s.nextSimulationOutcome||'success'});
      if(action==='payment_finish')t.previousSession=s.receipt?.sessionId||null;
      if(t.baseRevision!==undefined&&t.state.payment?.phase==='PENDING'&&s.payment?.phase!=='PENDING') delete t.state.nextSimulationOutcome;
      return t;
    }
    function settle(s,attempt) {
      const seq=core.nextOrderId(g.get('orderSeq'),new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now)).replaceAll('-',''));
      const p={action:'checkout',commandId:'PAY-'+attempt.attemptId,expectedRevision:s.revision,expectedEpoch:s.modeEpoch,sessionId:s.session?.sessionId||null,bootId:s.bootId,connectionId:s.connectionId};
      const t=core.applyDeviceCheckout(s,p,seq.orderId,now);
      if(t.order) {
        t.order.payment={mode:'simulation',method:attempt.method,attemptId:attempt.attemptId,status:'succeeded',completedAt:now};
        t.state.receipt=t.order;t.orderSeq=seq.seqState;t.state.successUntil=Date.parse(now)+holdMs;t.previousSession=s.session?.sessionId||null;
        if(apply(t)) logs.push(log(s.deviceId,'PAYMENT_SUCCEEDED',{orderId:t.order.orderId,method:attempt.method,attemptId:attempt.attemptId}));
      }
    }
    if(ready) for(const deviceId of allowed) {const s=states[deviceId],t=core.expireDeviceState(s,now,limits);t.previousSession=s.session?.sessionId||null;if(t.baseRevision!==undefined&&apply(t)) expiredNow.add(deviceId);}
    if(ready&&(msg.tick===true||msg.actionInput===true))for(const deviceId of allowed){
      const s=states[deviceId],watch=basketChecks.get(deviceId);
      if(watch&&watch.key===basketKey(s)&&Date.parse(now)-watch.checkedAt>2500){
        const t=core.abortStaleInventory(s,now);t.previousSession=s.session?.sessionId||null;apply(t);
      }
    }
    if(msg.brokerState) {
      const connected=msg.brokerState.fill==='green';
      if(connected&&!brokerConnected) {started=Date.now();activeBundle=null;}
      if(!connected&&brokerConnected) {
        ready=false;tokens.clear();activeBundle=null;
        for(const deviceId of allowed) {
          const s=states[deviceId];if(s.online||s.acknowledged) apply(core.abortDisconnectedSession(s,now));
        }
      }
      brokerConnected=connected;
      if(connected&&bootstrapped) {
        ready=true;
        for(const deviceId of allowed) mqtt.push(...projections(states[deviceId],now),wire(deviceId,'command',{cmd:'ping'}));
      }
    }
    if(typeof msg.topic==='string' &&msg.topic.startsWith('smartcheckout/')) {
      const parts=msg.topic.split('/'),deviceId=parts[1],leaf=parts[2];
      if(parts.length!==3||!allowed.includes(deviceId)) return [null,null,null,null];
      const parsed=core.parseEventPayload(msg.payload);
      if(!parsed.ok) logs.push(log(deviceId,'REJECTED',{reason:parsed.reason}));
      else if(['mode','session','cart'].includes(leaf)) {
        const p=parsed.payload;
        if(!ready&&msg.retain===true&&(p.revision>=Number.MAX_SAFE_INTEGER-2||p.modeEpoch>=Number.MAX_SAFE_INTEGER-2)) catalogReady=false;
        if(!ready&&msg.retain===true&&p.schema===1&&p.deviceId===deviceId&&Number.isSafeInteger(p.revision)&&p.revision>=0&&p.revision<Number.MAX_SAFE_INTEGER&&Number.isSafeInteger(p.modeEpoch)&&p.modeEpoch>=0&&p.modeEpoch<Number.MAX_SAFE_INTEGER) {
          floors[deviceId].revision=Math.max(floors[deviceId].revision,p.revision);floors[deviceId].modeEpoch=Math.max(floors[deviceId].modeEpoch,p.modeEpoch);
        }
      } else if(ready&&catalogReady) {
        const p=parsed.payload,check=core.validateEvent(msg.topic,p,allowed),s=states[deviceId];
        if(leaf==='auth') handleAuth(deviceId,p,check,msg.retain===true,mqtt,logs);
        else if(!check.ok||msg.retain&&!(leaf==='status'&&p.online===false)) logs.push(log(deviceId,'REJECTED',{reason:check.reason||'retained'}));
        else if(!uplinkAuthorized(deviceId,leaf,p,msg.payload,mqtt,logs)) { /* rejected and logged */ }
        else {
          let t;
          if(leaf==='status') {
            if(p.online===true&&!msg.retain&&p.mode===s.mode&&p.modeEpoch===s.modeEpoch) {
              // keep_alive: only a newer uptime on the same boot/connection counts, so a replayed beat cannot fake presence.
              const prev=lastUptime[deviceId];
              const fresh=!prev||prev.bootId!==p.bootId||prev.connectionId!==p.connectionId||p.uptimeS>prev.uptimeS;
              if(fresh) {lastUptime[deviceId]={bootId:p.bootId,connectionId:p.connectionId,uptimeS:p.uptimeS};lastSeen[deviceId]=Date.now();statusDiagnostics[deviceId]={fw:p.fw,bootId:p.bootId,connectionId:p.connectionId};persist.statusBeat(p,now);}
              else logs.push(log(deviceId,'REJECTED',{reason:'stale-status'}));
            }
            t=core.acknowledgeDeviceStatus(s,p,{retained:msg.retain===true&&p.online!==false},now);
            if(p.online===true&&t.result==='MODE_MISMATCH') mqtt.push(...projections(s,now),wire(deviceId,'command',{cmd:'ping'}));
          } else if((['inventory','inventory_check','rfid'].includes(leaf)||leaf==='sensor')&&s.receipt&&s.successUntil>Date.parse(now)) logs.push(log(deviceId,'BASKET_BLOCKED',{reason:'receipt-visible'}));
          else if(leaf==='inventory_check') {
            const watch=basketChecks.get(deviceId),fingerprint=JSON.stringify(Object.fromEntries(Object.keys(p).sort().map(k=>[k,k==='epcs'?[...p[k]].sort():p[k]])));
            if(!watch||watch.key!==basketKey(s)||p.seq<=watch.seq)logs.push(log(deviceId,'CHECK_REJECTED',{reason:!watch?'inactive':p.seq===watch.seq&&fingerprint===watch.fingerprint?'replay':'stale-or-conflicting'}));
            else {
              t=core.applyInventoryCheck(s,p,registry,catalog,now);
              if(['INVENTORY_CHECKED','BASKET_CHANGED'].includes(t.result))basketChecks.set(deviceId,{key:watch.key,checkedAt:Date.parse(now),seq:p.seq,fingerprint});
            }
          }
          else if(leaf==='inventory') t=core.applyInventoryCycle(s,p,registry,catalog,now);
          else if(leaf==='rfid') {t=core.applyLegacyScanToState(s,p,products,now,limits);if(t.baseRevision!==undefined){delete t.state.tagDeadline;t.state.payment=null;}}
          else if(leaf==='sensor'&&p.type==='button') {
            const kind=core.classifyDeviceEvent(s,p);
            if(kind!=='NEW') t={state:s,result:kind};
            else if(s.mode==='BULK'&&p.sessionId!==s.session?.sessionId) t={state:s,result:'NOT_READY'};
            else if(!core.canCheckout(s,now)) t=core.applyDeviceCheckout(s,p,undefined,now);
            else {
              const action=!s.payment?'payment_open':s.payment.phase==='PREPARED'?'payment_start':null;
              t=action?paymentAction(s,action):{state:clone(s),baseRevision:s.revision,baseEpoch:s.modeEpoch,result:'PAYMENT_WAITING',display:{type:'INFO',line1:s.payment.phase==='PENDING'?'PROCESSING':'SELECT PAYMENT',line2:'CHECK SCREEN',led:'off',beep:'none',holdMs:3000}};
              if(t.baseRevision!==undefined){t.state.revision=s.revision+1;t.state.lastAcceptedEvent={bootId:p.bootId,seq:p.seq,fingerprint:JSON.stringify(Object.fromEntries(Object.keys(p).sort().map(k=>[k,p[k]])))};}
            }
          } else if(leaf==='sensor'&&s.mode==='LEGACY') {
            const kind=core.classifyDeviceEvent(s,p);
            if(kind==='NEW') {
              const next=clone(s);next.revision++;next.lastAcceptedEvent={bootId:p.bootId,seq:p.seq,fingerprint:JSON.stringify(Object.fromEntries(Object.keys(p).sort().map(k=>[k,p[k]])))};
              if(p.value===1&&!core.tagReadRecently(s.cart,p.ms)) next.tagDeadline=Date.now()+5000;
              t={state:next,baseRevision:s.revision,baseEpoch:s.modeEpoch,result:'SENSOR'};
            }
          }
          if(t) {
            t.previousSession=s.session?.sessionId||p.sessionId||null;
            if(t.baseRevision!==undefined) {
              // Only committed cycles are persisted; replays and stale cycles never reach the database.
              if(apply(t)&&leaf==='inventory') persist.tagReads({deviceId,sessionId:p.sessionId,cycle:p.cycle,ts:p.ts,epcs:p.epcs.map(epc=>({epc,known:Object.hasOwn(registry,epc)}))},now);
            } else if(!['PING','REPLAY','NOOP','INVENTORY_CHECKED'].includes(t.result)) logs.push(log(deviceId,'REJECTED',{reason:t.result}));
          }
        }
      }
    } else if(msg.actionInput===true&&catalogReady&&(ready||msg.payload?.action==='payment_finish')) {
      const s=states[demo],p=authorize(msg.payload,s);
      activeBundle=null;
      if(!p) logs.push(log(demo,'ACTION_REJECTED',{reason:'invalid-or-stale-token'}));
      else if(['ping','beep'].includes(p.action)) mqtt.push(wire(demo,'command',{cmd:p.action}));
      else {
        let t;
        if(payment.CUSTOMER_ACTIONS.includes(p.action)) t=paymentAction(s,p.action);
        else if(payment.OPERATOR_ACTIONS.includes(p.action)) {
          const next=clone(s);next.nextSimulationOutcome=p.action.slice(4);next.revision++;
          t={state:next,baseRevision:s.revision,baseEpoch:s.modeEpoch,result:'SIMULATION_CONFIGURED'};
        }
        else if(p.action==='set_mode') t=core.setIngestionMode(s,p,now);
        else if(p.action==='hard_reset') t=core.hardResetDeviceState(s,p,now);
        else if(p.action==='restart') t=core.restartCustomerSession(s,p,now);
        if(t) {t.previousSession=t.previousSession||s.session?.sessionId||null;if(t.baseRevision!==undefined) apply(t);}
      }
    }
    if(msg.tick===true) {
      if(!ready&&!bootstrapped&&brokerConnected&&catalogReady&&Date.now()-started>=2000) {
        for(const deviceId of allowed) {
          const s=states[deviceId],next=core.emptyDeviceState(deviceId),floor=floors[deviceId];
          next.mode=s.mode;next.revision=Math.max(s.revision,floor.revision)+1;next.modeEpoch=Math.max(s.modeEpoch,floor.modeEpoch)+1;next.processedCheckoutResults=s.processedCheckoutResults;next.updatedAt=now;
          apply({state:next,baseRevision:s.revision,baseEpoch:s.modeEpoch,floorRevision:floor.revision,floorEpoch:floor.modeEpoch,bootstrapRebase:true,result:'BOOTSTRAP_REBASE'});
          mqtt.push(wire(deviceId,'command',{cmd:'ping'}));
        }
        ready=true;bootstrapped=true;activeBundle=null;
      }
      if(ready) for(const deviceId of allowed) {
        if(states[deviceId].online&&lastSeen[deviceId]&&Date.now()-lastSeen[deviceId]>45000) apply(core.abortDisconnectedSession(states[deviceId],now));
        const s=states[deviceId],t=core.expireDeviceState(s,now,limits);t.previousSession=s.session?.sessionId||null;
        if(t.baseRevision!==undefined) apply(t);
        const current=states[deviceId];
        if(current.mode==='LEGACY'&&current.tagDeadline&&Date.now()>current.tagDeadline) {
          const next=clone(current);delete next.tagDeadline;next.revision++;
          apply({state:next,baseRevision:current.revision,baseEpoch:current.modeEpoch,result:'TAG_TIMEOUT',display:core.tagTimeoutDisplay(),alert:{code:'TAG_TIMEOUT',severity:'warning',message:'Tag not found'}});
        }
      }
      for(const deviceId of allowed) {
        const s=states[deviceId];
        if(s.receipt&&s.successUntil<=Date.parse(now)) {apply(paymentAction(s,'payment_finish'));continue;}
        if(!ready||!catalogReady) continue;
        const result=payment.advancePayment(s,now);
        if(result.settle) {
          const checked=basketChecks.get(deviceId);
          if(s.mode!=='BULK'||checked?.key===basketKey(s)&&checked.checkedAt>=result.payment.resolveAt)settle(s,result.payment);
        }
        else if(result.baseRevision!==undefined) apply(result);
      }
    }
    for(const entry of logs) persist.deviceEvent(entry,now);
    return [mqtt.length?mqtt:null,orders.length?orders:null,{payload:bundle(g,states[demo],now)},logs.length?logs:null];
  }
  return {dispatch};
}
module.exports={validateCatalog,commitTransition,createRuntime};
