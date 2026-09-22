import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertE2e, parseCapture } from './assert-e2e-log.mjs';

const FIXTURES = new URL('./fixtures/', import.meta.url);
const SERIAL = readFileSync(new URL('sample-serial.log', FIXTURES), 'utf8');

function capture() {
  return parseCapture(readFileSync(new URL('sample-run.jsonl', FIXTURES), 'utf8'));
}

function isScanReply(message, type, rxMs) {
  return message.topic.endsWith('/display') && message.payload.type === type && message.rxMs === rxMs;
}

test('the sample run passes with six paired scans in both latency views', () => {
  const result = assertE2e(capture(), SERIAL);
  assert.deepEqual(result.failures, []);
  assert.equal(result.ok, true);
  assert.equal(result.latencyA.n, 6);
  assert.equal(result.latencyA.max, 400);
  assert.equal(result.latencyB.n, 6);
  assert.equal(result.latencyB.max, 300);
  assert.equal(result.reconnects, 0);
});

test('a checkout total of 29000 fails', () => {
  const run = capture();
  run.find((m) => m.topic.endsWith('/checkout')).payload.total = 29000;
  const result = assertE2e(run, SERIAL);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => f.startsWith('checkout-content')), result.failures.join(','));
});

test('a run without the live LWT after the last device event fails', () => {
  const run = capture().filter((m) => !(m.topic.endsWith('/status') && !m.retain && m.payload.online === false));
  const result = assertE2e(run, SERIAL);
  assert.equal(result.ok, false);
  assert.ok(result.failures.includes('no-terminal-lwt'), result.failures.join(','));
});

test('a scan reply 4500 ms after its rfid exceeds the latency ceiling', () => {
  const run = capture();
  run.find((m) => isScanReply(m, 'PRODUCT_ADDED', 19300)).rxMs = 23500;
  const result = assertE2e(run, SERIAL);
  assert.equal(result.ok, false);
  assert.ok(result.failures.includes('latency-A-max=4500'), result.failures.join(','));
});

test('a TAG_TIMEOUT display is never paired with a scan', () => {
  // The last scan loses its reply: only CART_CLEARED, EMPTY_CART and TAG_TIMEOUT follow.
  const run = capture().filter((m) => !isScanReply(m, 'PRODUCT_ADDED', 19300));
  const result = assertE2e(run, SERIAL);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => f.startsWith('latency-A-unpaired-scan')), result.failures.join(','));
  assert.ok(!result.failures.some((f) => f.startsWith('latency-A-max')), result.failures.join(','));
});

test('a mid-run offline/online pair is reported as a reconnect, not taken as the final LWT', () => {
  const run = capture();
  run.push(
    { rxMs: 11000, topic: 'smartcheckout/checkout01/status', retain: false, payload: { deviceId: 'checkout01', online: false } },
    { rxMs: 11500, topic: 'smartcheckout/checkout01/status', retain: false, payload: { deviceId: 'checkout01', online: true } },
  );
  const result = assertE2e(run.sort((x, y) => x.rxMs - y.rxMs), SERIAL);
  assert.deepEqual(result.failures, []);
  assert.equal(result.reconnects, 1);
});

test('a scan reply delivered a few ms before its rfid on the laptop is not a failure', () => {
  const run = capture();
  const scan = run.find((m) => m.topic.endsWith('/rfid') && m.rxMs === 9000);
  scan.rxMs = run.find((m) => isScanReply(m, 'PRODUCT_ADDED', 9350)).rxMs + 1;
  const result = assertE2e(run.sort((x, y) => x.rxMs - y.rxMs), SERIAL);
  assert.deepEqual(result.failures, []);
});

test('a drop during the final wait is counted from the device serial log', () => {
  const serial = `${SERIAL}MQTT_DOWN|rc=-3|\nTX|status|online=1|\nMQTT_OK|reconnects=1|\n`;
  const result = assertE2e(capture(), serial);
  assert.deepEqual(result.failures, []);
  assert.equal(result.reconnects, 1);
});

test('a run missing a required alert fails', () => {
  const run = capture().filter((m) => !(m.topic.endsWith('/alert') && m.payload.code === 'TAG_TIMEOUT'));
  const result = assertE2e(run, SERIAL);
  assert.ok(result.failures.includes('missing-alert=TAG_TIMEOUT'), result.failures.join(','));
});
