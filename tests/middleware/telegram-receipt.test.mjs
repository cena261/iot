// Black-box test of the main-branch Telegram receipt, using the dedicated test
// device `test01`. Skipped automatically when the Telegram variables are empty,
// because the week-* branches and any checkout of an unconfigured install must
// still succeed (the flow then logs RECEIPT_SKIPPED instead).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { connectTester } from '../helpers/mqtt-client.mjs';

const DEVICE = 'test01';
const BASE = `smartcheckout/${DEVICE}`;
const EVENTS_LOG = 'middleware/node-red/data/logs/events.jsonl';
const CONFIGURED = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

let tester;

async function logLinesSince(offset) {
  const text = await readFile(EVENTS_LOG, 'utf8');
  return text
    .slice(offset)
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function logSize() {
  try {
    return (await readFile(EVENTS_LOG, 'utf8')).length;
  } catch {
    return 0;
  }
}

// The receipt is sent after the checkout event, so poll the log instead of
// guessing a single fixed delay.
async function waitForEvent(offset, predicate, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = (await logLinesSince(offset)).find(predicate);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

async function checkoutOneOrder() {
  const cleared = tester.waitFor(`${BASE}/display`, (p) => p.type === 'CART_CLEARED');
  await tester.publish(`${BASE}/request`, { action: 'clear' });
  await cleared;

  const cart = tester.waitFor(`${BASE}/cart`, (p) => p.total === 10000);
  await tester.publish(`${BASE}/rfid`, { deviceId: DEVICE, uid: 'A1B2C3D4', ms: 1000, seq: 1 });
  await cart;

  const done = tester.waitFor(`${BASE}/checkout`, (p) => p.status === 'SUCCESS');
  await tester.publish(`${BASE}/request`, { action: 'checkout' });
  return done;
}

describe('Telegram receipt (main branch extras)', () => {
  before(async () => {
    tester = await connectTester([`${BASE}/#`]);
  });

  after(async () => {
    await tester.end();
  });

  test('a checkout is logged and the bot token never reaches the event log', { skip: !CONFIGURED && 'TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID not set' }, async () => {
    const offset = await logSize();
    const order = await checkoutOneOrder();

    const sent = await waitForEvent(offset, (e) => e.event === 'RECEIPT_SENT' && e.orderId === order.orderId);
    assert.ok(sent, `no RECEIPT_SENT for ${order.orderId} within 10 s`);

    const text = await readFile(EVENTS_LOG, 'utf8');
    assert.ok(!text.includes('api.telegram.org'), 'event log must not contain the Telegram API URL');
    assert.ok(!/bot\d+:[A-Za-z0-9_-]{20,}/.test(text), 'event log must not contain a bot token');
    assert.ok(!text.includes(process.env.TELEGRAM_BOT_TOKEN), 'event log must not contain the configured token');
  });

  test('checkout still succeeds when Telegram is not configured', { skip: CONFIGURED && 'Telegram is configured in this environment' }, async () => {
    const offset = await logSize();
    const order = await checkoutOneOrder();
    assert.equal(order.total, 10000);

    const skipped = await waitForEvent(offset, (e) => e.event === 'RECEIPT_SKIPPED' && e.orderId === order.orderId);
    assert.ok(skipped, `no RECEIPT_SKIPPED for ${order.orderId} within 10 s`);
    assert.equal(skipped.reason, 'telegram_not_configured');
  });
});
