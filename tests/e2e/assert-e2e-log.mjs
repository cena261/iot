// Checks one end-to-end run from its MQTT capture (JSONL, one
// {rxMs, topic, retain, payload} per line) and the device serial log.
// Usage: node tests/e2e/assert-e2e-log.mjs <mqtt.jsonl> <serial.log>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const LATENCY_CEILING_MS = 4000;
// Displays that answer a scan. CART_CLEARED answers one only for the manager
// card; TAG_TIMEOUT, ITEM_REMOVED, EMPTY_CART, etc. never do.
const SCAN_REPLY_TYPES = new Set(['PRODUCT_ADDED', 'DUPLICATE', 'UNKNOWN_ITEM', 'VOUCHER_APPLIED', 'VOUCHER_REJECTED']);
const MANAGER_LINE = 'MANAGER CLEAR';
const REQUIRED_ALERTS = ['DUPLICATE_SCAN', 'UNKNOWN_UID', 'MANAGER_CLEAR', 'TAG_TIMEOUT', 'EMPTY_CART'];
// Outcomes that only the voucher, the "-1" request and the held Confirm produce.
const REQUIRED_DISPLAYS = ['VOUCHER_APPLIED', 'ITEM_REMOVED'];

function isScanReply(type, line1) {
  return SCAN_REPLY_TYPES.has(type) || (type === 'CART_CLEARED' && line1 === MANAGER_LINE);
}
const DEVICE_EVENTS = new Set(['rfid', 'sensor']);

function leafOf(topic) {
  const parts = topic.split('/');
  return parts.length === 3 ? parts[2] : null;
}

function stats(values) {
  const sorted = [...values].sort((x, y) => x - y);
  return {
    n: sorted.length,
    p50: sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null,
    max: sorted.length ? sorted[sorted.length - 1] : null,
  };
}

export function parseCapture(text) {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line))
    .sort((x, y) => x.rxMs - y.rxMs);
}

// Wokwi's serial log can join several records on one line, so records are
// found by pattern and ordered by their position in the text.
export function parseSerial(text) {
  const events = [];
  for (const m of text.matchAll(/TX\|rfid\|uid=([0-9A-F]+)\|seq=(\d+)\|ms=(\d+)\|/g)) {
    events.push({ at: m.index, kind: 'rfid', ms: Number(m[3]) });
  }
  for (const m of text.matchAll(/RX\|display\|type=([A-Z_]+)\|line1=([^|]*)\|line2=[^|]*\|ms=(\d+)\|/g)) {
    events.push({ at: m.index, kind: 'display', type: m[1], line1: m[2], ms: Number(m[3]) });
  }
  for (const m of text.matchAll(/MQTT_OK\|reconnects=(\d+)\|/g)) {
    events.push({ at: m.index, kind: 'mqtt-ok', reconnects: Number(m[1]) });
  }
  return events.sort((x, y) => x.at - y.at);
}

// The device and Node-RED handle scans one at a time and in order, so the
// k-th scan reply answers the k-th scan. On the laptop (A) the scan and its
// reply come from two publishers, so the broker may deliver them in either
// order within a few ms: A is clamped at 0. On the device clock (B) a reply
// can never precede its scan.
function pairScans(scans, replies, label, failures, { clampAtZero = false } = {}) {
  const latencies = [];
  let negative = false;
  scans.forEach((scanMs, index) => {
    if (index >= replies.length) {
      failures.push(`latency-${label}-unpaired-scan=${index + 1}`);
      return;
    }
    const latency = replies[index] - scanMs;
    if (latency < 0) negative = true;
    latencies.push(clampAtZero ? Math.max(0, latency) : latency);
  });
  if (scans.length === 0) failures.push(`latency-${label}-no-scans`);
  if (replies.length > scans.length) failures.push(`latency-${label}-extra-replies=${replies.length - scans.length}`);
  if (negative && !clampAtZero) failures.push(`latency-${label}-reply-before-scan`);
  const summary = stats(latencies);
  if (summary.max !== null && summary.max > LATENCY_CEILING_MS) failures.push(`latency-${label}-max=${summary.max}`);
  return summary;
}

export function assertE2e(capture, serialText) {
  const failures = [];
  const live = capture.filter((m) => !m.retain);
  const onLeaf = (leaf) => live.filter((m) => leafOf(m.topic) === leaf);

  const checkouts = onLeaf('checkout');
  if (checkouts.length !== 1) {
    failures.push(`checkout-count=${checkouts.length}`);
  } else {
    // Guide cart (30,000 VND) with the 10% voucher: 27,000 VND.
    const order = checkouts[0].payload;
    const skus = new Set((order.items || []).map((item) => item.sku));
    if (order.subtotal !== 30000 || order.discount !== 3000 || order.voucherCode !== 'GIAM10' || order.total !== 27000
      || order.totalQty !== 3 || order.itemCount !== 3 || skus.size !== 3 || order.status !== 'SUCCESS') {
      failures.push(`checkout-content total=${order.total} discount=${order.discount} totalQty=${order.totalQty} itemCount=${order.itemCount} skus=${skus.size}`);
    }
  }

  const codes = new Set(onLeaf('alert').map((m) => m.payload.code));
  for (const code of REQUIRED_ALERTS) {
    if (!codes.has(code)) failures.push(`missing-alert=${code}`);
  }
  const displayTypes = new Set(onLeaf('display').map((m) => m.payload.type));
  for (const type of REQUIRED_DISPLAYS) {
    if (!displayTypes.has(type)) failures.push(`missing-display=${type}`);
  }
  if (!onLeaf('sensor').some((m) => m.payload.type === 'button' && m.payload.value === 'clear')) {
    failures.push('missing-held-confirm');
  }

  // A live online status during the run, and the live LWT after the last device
  // event. Earlier live offline/online pairs are broker drops that recovered.
  const statuses = onLeaf('status');
  if (!statuses.some((m) => m.payload.online === true)) failures.push('no-live-online-status');
  const deviceEvents = live.filter((m) => DEVICE_EVENTS.has(leafOf(m.topic)));
  const lastDeviceMs = deviceEvents.length ? deviceEvents[deviceEvents.length - 1].rxMs : -Infinity;
  const lastStatus = statuses[statuses.length - 1];
  if (!lastStatus || lastStatus.payload.online !== false || lastStatus.rxMs < lastDeviceMs) {
    failures.push('no-terminal-lwt');
  }
  // Reconnects: the device's own counter (it also sees a drop during the final
  // wait), or live offline statuses seen between this run's first online status
  // and the last device event, whichever is larger.
  const firstOnlineMs = (statuses.find((m) => m.payload.online === true) || { rxMs: Infinity }).rxMs;
  const midRunOfflines = statuses.filter(
    (m) => m.payload.online === false && m.rxMs > firstOnlineMs && m.rxMs < lastDeviceMs,
  ).length;

  // A: broker + middleware as seen from the laptop (receive times of the
  // device's rfid and of the reply display). B: device round trip (device clock).
  const latencyA = pairScans(
    onLeaf('rfid').map((m) => m.rxMs),
    onLeaf('display').filter((m) => isScanReply(m.payload.type, m.payload.line1)).map((m) => m.rxMs),
    'A',
    failures,
    { clampAtZero: true },
  );
  const serial = parseSerial(serialText);
  const deviceReconnects = Math.max(0, ...serial.filter((e) => e.kind === 'mqtt-ok').map((e) => e.reconnects));
  const reconnects = Math.max(deviceReconnects, midRunOfflines);
  const latencyB = pairScans(
    serial.filter((e) => e.kind === 'rfid').map((e) => e.ms),
    serial.filter((e) => e.kind === 'display' && isScanReply(e.type, e.line1)).map((e) => e.ms),
    'B',
    failures,
  );

  return { ok: failures.length === 0, failures, latencyA, latencyB, reconnects };
}

function line(label, summary) {
  return `${label}|n=${summary.n}|p50=${summary.p50}|max=${summary.max}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [capturePath, serialPath] = process.argv.slice(2);
  if (!capturePath || !serialPath) {
    console.error('usage: node tests/e2e/assert-e2e-log.mjs <mqtt.jsonl> <serial.log>');
    process.exit(2);
  }
  const result = assertE2e(parseCapture(readFileSync(capturePath, 'utf8')), readFileSync(serialPath, 'utf8'));
  console.log(line('LATENCY_A', result.latencyA));
  console.log(line('LATENCY_B', result.latencyB));
  console.log(`RECONNECTS|n=${result.reconnects}`);
  if (result.ok) {
    console.log('E2E_ASSERT_OK');
  } else {
    console.log(`E2E_ASSERT_FAIL|${result.failures.join(',')}`);
    process.exit(1);
  }
}
