// Black-box tests of the Node-RED middleware over HiveMQ Cloud, using the
// dedicated test device `test01` so the demo device cart is never touched.
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { connectTester } from '../helpers/mqtt-client.mjs';

const DEVICE = 'test01';
const BASE = `smartcheckout/${DEVICE}`;
const SYS_TOPIC = 'smartcheckout/sys/middleware/status';
let tester;

function scan(uid, ms) {
  return tester.publish(`${BASE}/rfid`, { deviceId: DEVICE, uid, ms, seq: ms });
}

function byType(type) {
  return (payload) => payload.type === type;
}

describe('Node-RED middleware (device test01)', () => {
  before(async () => {
    tester = await connectTester([`${BASE}/#`, SYS_TOPIC]);
  });

  after(async () => {
    // Only the cart is retained; display and alert must never be.
    const retainedLive = tester.messages.filter(
      (m) => m.retain && (m.topic === `${BASE}/display` || m.topic === `${BASE}/alert`),
    );
    await tester.end();
    assert.deepEqual(retainedLive, [], 'display/alert must not be retained');
  });

  beforeEach(async () => {
    const cleared = tester.waitFor(`${BASE}/display`, byType('CART_CLEARED'));
    await tester.publish(`${BASE}/request`, { action: 'clear' });
    await cleared;
  });

  test('known UID adds the product and publishes the cart', async () => {
    const shown = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    const cart = tester.waitFor(`${BASE}/cart`, (p) => p.total === 10000);
    await scan('A1B2C3D4', 1000);
    const display = await shown;
    assert.equal(display.line1, 'Coca Cola');
    assert.equal(display.line2, 'TOTAL 10,000');
    assert.equal((await cart).items[0].sku, 'SP001');
  });

  test('same UID 300 ms later on the device clock is a duplicate', async () => {
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 1000);
    await added;
    const duplicate = tester.waitFor(`${BASE}/display`, byType('DUPLICATE'));
    const alert = tester.waitFor(`${BASE}/alert`, (p) => p.code === 'DUPLICATE_SCAN');
    await scan('A1B2C3D4', 1300);
    await duplicate;
    assert.equal((await alert).uid, 'A1B2C3D4');
  });

  test('same UID 2300 ms later is accepted again (qty 2)', async () => {
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 1000);
    await added;
    const cart = tester.waitFor(`${BASE}/cart`, (p) => p.totalQty === 2);
    await scan('A1B2C3D4', 3300);
    const payload = await cart;
    assert.equal(payload.items[0].qty, 2);
    assert.equal(payload.total, 20000);
  });

  test('unknown UID is rejected with an alert', async () => {
    const shown = tester.waitFor(`${BASE}/display`, byType('UNKNOWN_ITEM'));
    const alert = tester.waitFor(`${BASE}/alert`, (p) => p.code === 'UNKNOWN_UID');
    await scan('C0FFEE99', 1000);
    await shown;
    assert.equal((await alert).uid, 'C0FFEE99');
  });

  test('guide scenario totals 30,000 VND', async () => {
    const cart = tester.waitFor(`${BASE}/cart`, (p) => p.total === 30000, 12000);
    await scan('A1B2C3D4', 1000);
    await scan('11223344', 1500);
    await scan('55667788', 2000);
    assert.equal((await cart).totalQty, 3);
  });

  test('Confirm on a non-empty cart creates an order and resets the cart', async () => {
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 1000);
    await added;
    const checkout = tester.waitFor(`${BASE}/checkout`, (p) => p.status === 'SUCCESS');
    const emptied = tester.waitFor(`${BASE}/cart`, (p) => p.totalQty === 0);
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'button', value: 'confirm', ms: 1500, seq: 2 });
    const order = await checkout;
    assert.match(order.orderId, /^ORD-\d{8}-\d{4}$/);
    assert.equal(order.total, 10000);
    await emptied;
  });

  test('Confirm on an empty cart is rejected with an alert', async () => {
    const shown = tester.waitFor(`${BASE}/display`, byType('EMPTY_CART'));
    const alert = tester.waitFor(`${BASE}/alert`, (p) => p.code === 'EMPTY_CART');
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'button', value: 'confirm', ms: 1000, seq: 1 });
    await shown;
    await alert;
  });

  test('the 10% voucher card brings the guide cart down to 27,000 VND', async () => {
    const full = tester.waitFor(`${BASE}/cart`, (p) => p.total === 30000, 12000);
    await scan('A1B2C3D4', 1000);
    await scan('11223344', 1500);
    await scan('55667788', 2000);
    await full;
    const shown = tester.waitFor(`${BASE}/display`, byType('VOUCHER_APPLIED'));
    const cart = tester.waitFor(`${BASE}/cart`, (p) => p.total === 27000);
    await scan('04112233445566', 2500);
    assert.equal((await shown).line2, 'TOTAL 27,000');
    const payload = await cart;
    assert.deepEqual([payload.subtotal, payload.discount, payload.voucher.code], [30000, 3000, 'GIAM10']);
    const checkout = tester.waitFor(`${BASE}/checkout`, (p) => p.status === 'SUCCESS');
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'button', value: 'confirm', ms: 3000, seq: 5 });
    const order = await checkout;
    assert.deepEqual([order.subtotal, order.discount, order.voucherCode, order.total], [30000, 3000, 'GIAM10', 27000]);
  });

  test('a voucher on an empty cart is rejected with an alert', async () => {
    const shown = tester.waitFor(`${BASE}/display`, byType('VOUCHER_REJECTED'));
    const alert = tester.waitFor(`${BASE}/alert`, (p) => p.code === 'VOUCHER_REJECTED');
    await scan('04112233445566', 1000);
    assert.equal((await shown).line2, 'SCAN ITEM FIRST');
    await alert;
  });

  test('the manager card clears the cart with an alert', async () => {
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 1000);
    await added;
    const shown = tester.waitFor(`${BASE}/display`, (p) => p.type === 'CART_CLEARED' && p.line1 === 'MANAGER CLEAR');
    const alert = tester.waitFor(`${BASE}/alert`, (p) => p.code === 'MANAGER_CLEAR');
    const emptied = tester.waitFor(`${BASE}/cart`, (p) => p.totalQty === 0);
    await scan('AABBCCDD', 1500);
    await shown;
    await alert;
    await emptied;
  });

  test('a remove request takes one unit back out of the cart', async () => {
    const two = tester.waitFor(`${BASE}/cart`, (p) => p.totalQty === 2);
    await scan('A1B2C3D4', 1000);
    await scan('11223344', 1500);
    await two;
    const shown = tester.waitFor(`${BASE}/display`, byType('ITEM_REMOVED'));
    const cart = tester.waitFor(`${BASE}/cart`, (p) => p.totalQty === 1);
    await tester.publish(`${BASE}/request`, { action: 'remove', sku: 'SP001' });
    assert.equal((await shown).line2, 'TOTAL 12,000');
    assert.equal((await cart).items[0].sku, 'SP002');
  });

  test('a remove request without a valid sku is rejected', async () => {
    await tester.publish(`${BASE}/request`, { action: 'remove', sku: '__proto__!' });
    assert.equal(await tester.expectNone(`${BASE}/display`), true);
  });

  test('holding Confirm at the counter clears the cart', async () => {
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 1000);
    await added;
    const cleared = tester.waitFor(`${BASE}/display`, byType('CART_CLEARED'));
    const emptied = tester.waitFor(`${BASE}/cart`, (p) => p.totalQty === 0);
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'button', value: 'clear', ms: 3000, seq: 2 });
    await cleared;
    await emptied;
  });

  test('a device reboot resets its duplicate timestamps', async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 1500));
    await tester.publish(`${BASE}/status`, { deviceId: DEVICE, online: true, uptimeS: 100 });
    await pause();
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 5000);
    await added;
    // Uptime going down means millis() restarted, so 5500 is a new scan, not a repeat.
    await tester.publish(`${BASE}/status`, { deviceId: DEVICE, online: true, uptimeS: 2 });
    await pause();
    const again = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 5500);
    await again;
  });

  test('IR without a tag read raises TAG_TIMEOUT (R4)', async () => {
    // The tag window is 5 s plus a 5 s network margin, so the timeout lands at about 10 s.
    const shown = tester.waitFor(`${BASE}/display`, byType('TAG_TIMEOUT'), 13000);
    const alert = tester.waitFor(`${BASE}/alert`, (p) => p.code === 'TAG_TIMEOUT', 13000);
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'ir', value: 1, ms: 1000, seq: 1 });
    await shown;
    await alert;
  });

  test('a tag read soon after IR cancels the timeout (R4)', async () => {
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'ir', value: 1, ms: 1000, seq: 1 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 2000);
    await added;
    assert.equal(await tester.expectNone(`${BASE}/display`, byType('TAG_TIMEOUT'), 12000), true);
  });

  test('a tag read just before IR does not start the timeout (R4)', async () => {
    const added = tester.waitFor(`${BASE}/display`, byType('PRODUCT_ADDED'));
    await scan('A1B2C3D4', 20000);
    await added;
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'ir', value: 1, ms: 20500, seq: 2 });
    assert.equal(await tester.expectNone(`${BASE}/display`, byType('TAG_TIMEOUT'), 12000), true);
  });

  test('checkout after IR cancels the timeout (R4)', async () => {
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'ir', value: 1, ms: 30000, seq: 1 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const rejected = tester.waitFor(`${BASE}/display`, byType('EMPTY_CART'));
    await tester.publish(`${BASE}/sensor`, { deviceId: DEVICE, type: 'button', value: 'confirm', ms: 31000, seq: 2 });
    await rejected;
    assert.equal(await tester.expectNone(`${BASE}/display`, byType('TAG_TIMEOUT'), 12000), true);
  });

  test('a live offline status raises DEVICE_OFFLINE (R5)', async () => {
    await tester.publish(`${BASE}/status`, { deviceId: DEVICE, online: true, uptimeS: 500 });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const alert = tester.waitFor(`${BASE}/alert`, (p) => p.code === 'DEVICE_OFFLINE', 5000);
    await tester.publish(`${BASE}/status`, { deviceId: DEVICE, online: false });
    await alert;
  });

  test('an invalid UID produces no display', async () => {
    await scan('zz', 1000);
    assert.equal(await tester.expectNone(`${BASE}/display`), true);
  });

  test('retained sys status names this middleware instance', async () => {
    const status = await tester.waitFor(SYS_TOPIC, (p) => p.online === true, 8000, { since: 0, includeRetained: true });
    assert.equal(status.instance, process.env.NODE_RED_INSTANCE);
  });
});
