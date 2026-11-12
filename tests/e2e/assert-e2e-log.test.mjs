import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertE2e, parseCapture } from './assert-e2e-log.mjs';

// A real passing run of scripts/e2e.sh, with receive times shifted to start at 1000 ms.
const FIXTURES = new URL('./fixtures/', import.meta.url);
const SERIAL = readFileSync(new URL('sample-serial.log', FIXTURES), 'utf8');

function capture() {
  return parseCapture(readFileSync(new URL('sample-run.jsonl', FIXTURES), 'utf8'));
}

function live(run, leaf) {
  return run.filter((m) => !m.retain && m.topic.endsWith(`/${leaf}`));
}

// The last scan of the run (Milk, just before Confirm is held) and its reply.
function lastScanAndReply(run) {
  const scan = live(run, 'rfid').at(-1);
  const reply = live(run, 'display').find((m) => m.rxMs > scan.rxMs && m.payload.type === 'PRODUCT_ADDED');
  return { scan, reply };
}

test('the sample run passes with ten paired scans in both latency views', () => {
  const result = assertE2e(capture(), SERIAL);
  assert.deepEqual(result.failures, []);
  assert.equal(result.ok, true);
  assert.equal(result.latencyA.n, 10);
  assert.equal(result.latencyA.max, 278);
  assert.equal(result.latencyB.n, 10);
  assert.equal(result.latencyB.max, 510);
  assert.equal(result.reconnects, 0);
});

test('a checkout without the voucher discount fails', () => {
  const run = capture();
  const order = live(run, 'checkout')[0].payload;
  order.discount = 0;
  order.total = 30000;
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
  const { scan, reply } = lastScanAndReply(run);
  reply.rxMs = scan.rxMs + 4500;
  const result = assertE2e(run, SERIAL);
  assert.equal(result.ok, false);
  assert.ok(result.failures.includes('latency-A-max=4500'), result.failures.join(','));
});

test('displays that do not answer a scan are never paired with one', () => {
  // The last scan loses its reply: only CART_CLEARED (held Confirm) and TAG_TIMEOUT follow.
  const run = capture();
  const { reply } = lastScanAndReply(run);
  const result = assertE2e(run.filter((m) => m !== reply), SERIAL);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => f.startsWith('latency-A-unpaired-scan')), result.failures.join(','));
  assert.ok(!result.failures.some((f) => f.startsWith('latency-A-max')), result.failures.join(','));
});

test('the manager card reply counts as a scan reply, a held-Confirm clear does not', () => {
  const run = capture();
  const clears = live(run, 'display').filter((m) => m.payload.type === 'CART_CLEARED');
  assert.deepEqual(clears.map((m) => m.payload.line1).slice(-2), ['MANAGER CLEAR', 'CART CLEARED']);
  assert.equal(assertE2e(run, SERIAL).latencyA.n, live(run, 'rfid').length);
});

test('a mid-run offline/online pair is reported as a reconnect, not taken as the final LWT', () => {
  const run = capture();
  const at = live(run, 'rfid')[2].rxMs;
  run.push(
    { rxMs: at + 100, topic: 'smartcheckout/checkout01/status', retain: false, payload: { deviceId: 'checkout01', online: false } },
    { rxMs: at + 200, topic: 'smartcheckout/checkout01/status', retain: false, payload: { deviceId: 'checkout01', online: true } },
  );
  const result = assertE2e(run.sort((x, y) => x.rxMs - y.rxMs), SERIAL);
  assert.deepEqual(result.failures, []);
  assert.equal(result.reconnects, 1);
});

test('a scan reply delivered a few ms before its rfid on the laptop is not a failure', () => {
  const run = capture();
  const scan = live(run, 'rfid')[0];
  const reply = live(run, 'display').find((m) => m.rxMs > scan.rxMs && m.payload.type === 'PRODUCT_ADDED');
  scan.rxMs = reply.rxMs + 1;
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
  const run = capture().filter((m) => !(m.topic.endsWith('/alert') && m.payload.code === 'MANAGER_CLEAR'));
  const result = assertE2e(run, SERIAL);
  assert.ok(result.failures.includes('missing-alert=MANAGER_CLEAR'), result.failures.join(','));
});

test('a run without the remove request or the held Confirm fails', () => {
  const run = capture().filter((m) => !(m.topic.endsWith('/display') && m.payload.type === 'ITEM_REMOVED'))
    .filter((m) => !(m.topic.endsWith('/sensor') && m.payload.value === 'clear'));
  const result = assertE2e(run, SERIAL);
  assert.ok(result.failures.includes('missing-display=ITEM_REMOVED'), result.failures.join(','));
  assert.ok(result.failures.includes('missing-held-confirm'), result.failures.join(','));
});
