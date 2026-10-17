'use strict';
// Device authentication (docs/decisions/device-auth.md). The device and Node-RED
// share secret S; each side derives a per-connection session key K locally, so
// no key ever crosses the broker. Every MAC comparison is constant-time.
const crypto = require('node:crypto');

const HEX16 = /^[0-9a-f]{16}$/, HEX64 = /^[0-9a-f]{64}$/, ID8 = /^[0-9A-F]{8}$/;
const AUTH_FIELDS = ['schema', 'deviceId', 'bootId', 'connectionId', 'ts', 'nonce', 'mac'];
const MAX_SKEW_S = 60, NONCE_TTL_MS = 600000;
// ',"mac":"' + 64 hex + '"}' closes every signed payload.
const MAC_TAIL = /,"mac":"([0-9a-f]{64})"\}$/, MAC_TAIL_LENGTH = 74;

const keyBuffer = key => (Buffer.isBuffer(key) ? key : Buffer.from(key, 'hex'));
const hmac = (key, text) => crypto.createHmac('sha256', keyBuffer(key)).update(text, 'utf8').digest();
const hmacHex = (key, text) => hmac(key, text).toString('hex');
const sameHex = (hex, expected) => HEX64.test(hex) && crypto.timingSafeEqual(Buffer.from(hex, 'hex'), expected);

function authMac(secretHex, p) {
  return hmacHex(secretHex, `auth|${p.deviceId}|${p.bootId}|${p.connectionId}|${p.ts}|${p.nonce}`);
}

function resultMac(secretHex, r) {
  const tail = r.result === 'PASS' ? r.serverNonce : r.reason;
  return hmacHex(secretHex, `result|${r.deviceId}|${r.bootId}|${r.connectionId}|${r.nonce}|${r.result}|${tail}`);
}

function deriveSessionKey(secretHex, p, serverNonce) {
  return hmac(secretHex, `session|${p.deviceId}|${p.bootId}|${p.connectionId}|${p.nonce}|${serverNonce}`);
}

// body is the unsigned JSON text ending with '}'; the MAC covers it with "mac":"".
function signBody(keyBuf, bodyText) {
  const open = bodyText.slice(0, -1);
  return `${open},"mac":"${hmacHex(keyBuf, `${open},"mac":""}`)}"}`;
}

// Works on the original wire text; parsed JSON is never re-serialised.
function canonicalOf(rawText) {
  const m = typeof rawText === 'string' && MAC_TAIL.exec(rawText);
  if (!m) return {ok: false, reason: 'bad-mac-position'};
  return {ok: true, canonical: `${rawText.slice(0, -MAC_TAIL_LENGTH)},"mac":""}`, mac: m[1]};
}

function verifyUplink(keyBuf, rawText) {
  const c = canonicalOf(rawText);
  if (!c.ok) return {ok: false, reason: c.reason};
  return sameHex(c.mac, hmac(keyBuf, c.canonical)) ? {ok: true} : {ok: false, reason: 'bad-mac'};
}

// seen: Map(nonce -> expiryMs), pruned on every call. A nonce is remembered only
// once its MAC verifies, so a forged request cannot burn a genuine nonce.
function checkAuthRequest(p, {secretHex, allowed, isDisabled, nowS, seen}) {
  const nowMs = nowS * 1000;
  for (const [nonce, expiry] of seen) if (expiry <= nowMs) seen.delete(nonce);
  const keys = p && typeof p === 'object' ? Object.keys(p) : [];
  const wellFormed = keys.length === AUTH_FIELDS.length && AUTH_FIELDS.every(k => keys.includes(k)) &&
    p.schema === 1 && typeof p.deviceId === 'string' && ID8.test(p.bootId) && ID8.test(p.connectionId) &&
    Number.isSafeInteger(p.ts) && p.ts >= 0 && HEX16.test(p.nonce) && HEX64.test(p.mac);
  if (!wellFormed) return {ok: false, reason: 'bad-request'};
  if (!allowed.includes(p.deviceId)) return {ok: false, reason: 'unknown-device'};
  if (isDisabled(p.deviceId)) return {ok: false, reason: 'device-disabled'};
  if (Math.abs(p.ts - nowS) > MAX_SKEW_S) return {ok: false, reason: 'stale-ts'};
  if (seen.has(p.nonce)) return {ok: false, reason: 'replayed-nonce'};
  if (!sameHex(p.mac, hmac(secretHex, `auth|${p.deviceId}|${p.bootId}|${p.connectionId}|${p.ts}|${p.nonce}`))) return {ok: false, reason: 'bad-mac'};
  seen.set(p.nonce, nowMs + NONCE_TTL_MS);
  return {ok: true};
}

const newNonce = () => crypto.randomBytes(8).toString('hex');

module.exports = {hmacHex, authMac, resultMac, deriveSessionKey, signBody, canonicalOf, verifyUplink, checkAuthRequest, newNonce};
