import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../../middleware/node-red/data/lib/checkout-core.cjs');

const PRODUCTS = {
  A1B2C3D4: { sku: 'SP001', name: 'Coca Cola', price: 10000 },
  '11223344': { sku: 'SP002', name: 'Oreo', price: 12000 },
  '55667788': { sku: 'SP003', name: 'Milk', price: 8000 },
  AABBCCDD: { sku: 'SP004', name: 'Bread', price: 7000 },
  '04112233445566': { sku: 'SP005', name: 'Water', price: 5000 },
};
const NOW = '2026-09-21T10:00:00+07:00';

function scan(cart, uid, ms) {
  return core.applyScan(cart, uid, PRODUCTS, ms);
}

function totalOf(cart) {
  return core.cartView('test01', cart, NOW).total;
}

function assertDisplay(display) {
  assert.ok(display.line1.length <= 16, `line1 too long: ${display.line1}`);
  assert.ok(display.line2.length <= 16, `line2 too long: ${display.line2}`);
  assert.ok(Number.isInteger(display.holdMs), 'holdMs must be an integer');
  assert.ok(display.holdMs > 0 && display.holdMs <= 10000, `holdMs out of range: ${display.holdMs}`);
}

test('known UID is added with total and a guide-compatible display', () => {
  const { cart, result, product, display, alert } = scan(undefined, 'A1B2C3D4', 1000);
  assert.equal(result, 'ADDED');
  assert.equal(product.sku, 'SP001');
  assert.equal(totalOf(cart), 10000);
  assert.equal(cart.state, 'SCANNING');
  assert.equal(display.type, 'PRODUCT_ADDED');
  assert.equal(display.line1, 'Coca Cola');
  assert.equal(display.line2, 'TOTAL 10,000');
  assert.equal(display.name, 'Coca Cola');
  assert.equal(display.price, 10000);
  assert.equal(display.total, 10000);
  assert.equal(display.holdMs, 10000);
  assert.equal(alert, undefined);
  assertDisplay(display);
});

test('same UID within 2000 ms on the device clock is a duplicate', () => {
  const first = scan(undefined, 'A1B2C3D4', 1000);
  const second = scan(first.cart, 'A1B2C3D4', 1300);
  assert.equal(second.result, 'DUPLICATE');
  assert.equal(totalOf(second.cart), 10000);
  assert.equal(second.alert.code, 'DUPLICATE_SCAN');
  assert.equal(second.display.type, 'DUPLICATE');
  assertDisplay(second.display);
});

test('same UID at or beyond 2000 ms is accepted again', () => {
  const first = scan(undefined, 'A1B2C3D4', 1000);
  const again = scan(first.cart, 'A1B2C3D4', 3200);
  assert.equal(again.result, 'ADDED');
  assert.equal(again.cart.items.SP001.qty, 2);
  assert.equal(totalOf(again.cart), 20000);
});

test('a blocked duplicate does not refresh the timestamp', () => {
  const first = scan(undefined, 'A1B2C3D4', 1000);
  const blocked = scan(first.cart, 'A1B2C3D4', 2500);
  assert.equal(blocked.result, 'DUPLICATE');
  const accepted = scan(blocked.cart, 'A1B2C3D4', 3100);
  assert.equal(accepted.result, 'ADDED');
});

test('unknown UID is rejected without changing the total', () => {
  const first = scan(undefined, 'A1B2C3D4', 1000);
  const unknown = scan(first.cart, 'C0FFEE99', 1100);
  assert.equal(unknown.result, 'UNKNOWN');
  assert.equal(totalOf(unknown.cart), 10000);
  assert.equal(unknown.alert.code, 'UNKNOWN_UID');
  assert.equal(unknown.alert.uid, 'C0FFEE99');
  assert.equal(unknown.display.type, 'UNKNOWN_ITEM');
  assertDisplay(unknown.display);
});

test('guide scenario Coca Cola + Oreo + Milk totals 30,000 VND', () => {
  let cart;
  let ms = 1000;
  for (const uid of ['A1B2C3D4', '11223344', '55667788']) {
    cart = scan(cart, uid, ms).cart;
    ms += 500;
  }
  assert.equal(totalOf(cart), 30000);
  assert.equal(core.cartView('test01', cart, NOW).totalQty, 3);
});

test('clearCart empties the cart and resets duplicate timestamps', () => {
  const first = scan(undefined, 'A1B2C3D4', 1000);
  const cleared = core.clearCart(first.cart);
  assert.equal(totalOf(cleared.cart), 0);
  assert.equal(cleared.display.type, 'CART_CLEARED');
  assert.equal(cleared.display.holdMs, 1500);
  assertDisplay(cleared.display);
  const rescan = scan(cleared.cart, 'A1B2C3D4', 1100);
  assert.equal(rescan.result, 'ADDED');
});

test('checkout on an empty cart is rejected with an alert', () => {
  const { cart, result, order, display, alert } = core.applyCheckout(undefined, 'ORD-20260921-0001', NOW);
  assert.equal(result, 'EMPTY');
  assert.equal(order, undefined);
  assert.equal(totalOf(cart), 0);
  assert.equal(alert.code, 'EMPTY_CART');
  assert.equal(display.type, 'EMPTY_CART');
  assert.equal(display.holdMs, 3000);
  assertDisplay(display);
});

test('checkout on a non-empty cart creates an order and resets the cart', () => {
  let cart = scan(undefined, 'A1B2C3D4', 1000).cart;
  cart = scan(cart, '11223344', 1500).cart;
  cart = scan(cart, 'A1B2C3D4', 4000).cart;
  const { cart: after, result, order, display } = core.applyCheckout(cart, 'ORD-20260921-0007', NOW);
  assert.equal(result, 'SUCCESS');
  assert.equal(order.orderId, 'ORD-20260921-0007');
  assert.equal(order.status, 'SUCCESS');
  assert.equal(order.total, 32000);
  assert.equal(order.totalQty, 3);
  assert.equal(order.itemCount, 2);
  assert.deepEqual(order.items.map((item) => [item.sku, item.qty, item.subtotal]), [
    ['SP001', 2, 20000],
    ['SP002', 1, 12000],
  ]);
  assert.equal(order.ts, NOW);
  assert.equal(totalOf(after), 0);
  assert.equal(after.state, 'IDLE');
  assert.deepEqual(after.lastScan, {});
  assert.equal(display.type, 'CHECKOUT_OK');
  assert.equal(display.line2, 'TOTAL 32,000');
  assert.equal(display.holdMs, 3000);
  assertDisplay(display);
});

test('nextOrderId increments within a day and restarts on a new date', () => {
  const first = core.nextOrderId(undefined, '20260921');
  assert.equal(first.orderId, 'ORD-20260921-0001');
  const second = core.nextOrderId(first.seqState, '20260921');
  assert.equal(second.orderId, 'ORD-20260921-0002');
  const nextDay = core.nextOrderId(second.seqState, '20260922');
  assert.equal(nextDay.orderId, 'ORD-20260922-0001');
});

test('validateEvent accepts current correlated legacy device events and disables broker requests', () => {
  const fields={deviceId:'test01',bootId:'89ABCDEF',connectionId:'13579BDF',modeEpoch:0,seq:1,ms:1,ts:1791712800};
  assert.deepEqual(core.validateEvent('smartcheckout/test01/rfid',{...fields,uid:'A1B2C3D4'},['test01']),{ok:true,deviceId:'test01',leaf:'rfid'});
  assert.equal(core.validateEvent('smartcheckout/test01/sensor',{...fields,type:'button',value:'confirm'},['test01']).ok,true);
  assert.equal(core.validateEvent('smartcheckout/test01/request',{deviceId:'test01',action:'clear'},['test01']).ok,false);
  assert.equal(core.validateEvent('smartcheckout/test01/rfid',{...fields,uid:'04112233445566'},['test01']).ok,true);
});

test('validateEvent rejects malformed events', () => {
  const rejects = [
    ['smartcheckout/test01/rfid', null],
    ['smartcheckout/test01/rfid', {}],
    ['smartcheckout/sys/rfid', { uid: 'A1B2C3D4' }],
    ['smartcheckout/__proto__/rfid', { uid: 'A1B2C3D4' }],
    ['smartcheckout/constructor/rfid', { uid: 'A1B2C3D4' }],
    ['smartcheckout/test01/rfid', { uid: 'a1b2c3d4' }],
    ['smartcheckout/test01/rfid', { uid: 'A1B2C3' }],
    ['smartcheckout/test01/rfid', { uid: 'zz' }],
    ['smartcheckout/test01/rfid', { deviceId: 'checkout01', uid: 'A1B2C3D4' }],
    ['smartcheckout/test01/request', { action: 'drop-table' }],
    ['smartcheckout/test01/unknown', { uid: 'A1B2C3D4' }],
  ];
  for (const [topic, payload] of rejects) {
    const result = core.validateEvent(topic, payload);
    assert.equal(result.ok, false, `${topic} ${JSON.stringify(payload)} should be rejected`);
    assert.ok(result.reason, 'a rejection carries a reason');
  }
});

test('money formatting for LCD and dashboard', () => {
  assert.equal(core.lcdTotal(30000), 'TOTAL 30,000');
  assert.equal(core.lcdTotal(0), 'TOTAL 0');
  assert.ok(core.lcdTotal(9999999).length <= 16);
  assert.equal(core.formatVnd(30000), '30.000 đ');
  assert.equal(core.formatVnd(1234567), '1.234.567 đ');
});

test('cartView lists items with subtotals and totals', () => {
  const cart = scan(undefined, 'A1B2C3D4', 1000).cart;
  const view = core.cartView('test01', cart, NOW);
  assert.deepEqual(view, {
    deviceId: 'test01',
    items: [{ sku: 'SP001', name: 'Coca Cola', qty: 1, price: 10000, subtotal: 10000 }],
    totalQty: 1,
    total: 10000,
    state: 'SCANNING',
    updatedAt: NOW,
  });
  assert.deepEqual(core.cartView('test01', undefined, NOW).items, []);
});

test('logLine puts timestamp, device and event first', () => {
  assert.deepEqual(core.logLine('test01', 'ITEM_ADDED', { sku: 'SP001', total: 10000 }, NOW), {
    ts: NOW,
    deviceId: 'test01',
    event: 'ITEM_ADDED',
    sku: 'SP001',
    total: 10000,
  });
});

test('applyScan does not mutate the input cart', () => {
  const first = scan(undefined, 'A1B2C3D4', 1000);
  const snapshot = JSON.stringify(first.cart);
  scan(first.cart, '11223344', 1200);
  assert.equal(JSON.stringify(first.cart), snapshot);
});

test('dashboardRows formats the cart table in Vietnamese', () => {
  let cart = scan(undefined, 'A1B2C3D4', 1000).cart;
  cart = scan(cart, 'A1B2C3D4', 4000).cart;
  assert.deepEqual(core.dashboardRows(core.cartView('checkout01', cart, NOW)), [
    { 'Sản phẩm': 'Coca Cola', SL: 2, 'Đơn giá': '10.000 đ', 'Thành tiền': '20.000 đ' },
  ]);
  assert.deepEqual(core.dashboardRows(core.cartView('checkout01', undefined, NOW)), []);
});

function guideOrder() {
  let cart;
  let ms = 1000;
  for (const uid of ['A1B2C3D4', '11223344', '55667788']) {
    cart = scan(cart, uid, ms).cart;
    ms += 500;
  }
  // 13:05:09 UTC is 20:05:09 in Vietnam.
  return core.applyCheckout(cart, 'ORD-20260921-0003', '2026-09-21T13:05:09.000Z').order;
}

test('orderRow summarises a checkout in Vietnam time', () => {
  assert.deepEqual(core.orderRow(guideOrder()), {
    'Mã': 'ORD-20260921-0003',
    'Giờ': '20:05:09',
    SL: 3,
    'Tổng': '30.000 đ',
  });
});

test('receiptLines renders the simulated receipt', () => {
  const lines = core.receiptLines(guideOrder());
  assert.ok(lines.includes('Mã đơn: ORD-20260921-0003'), lines.join('\n'));
  assert.ok(lines.includes('Coca Cola x1 10.000 đ'));
  assert.ok(lines.includes('Oreo x1 12.000 đ'));
  assert.ok(lines.includes('Milk x1 8.000 đ'));
  assert.ok(lines.includes('TỔNG 30.000 đ'));
});

test('vnTime shows Vietnam local time', () => {
  assert.equal(core.vnTime('2026-09-21T17:30:00.000Z'), '00:30:00');
});

test('findAbandoned returns only SCANNING carts idle for at least the timeout', () => {
  const now = Date.parse('2026-09-21T10:10:00.000Z');
  const carts = {
    old: { items: {}, state: 'SCANNING', lastScan: {}, updatedAt: '2026-09-21T10:04:00.000Z' },
    fresh: { items: {}, state: 'SCANNING', lastScan: {}, updatedAt: '2026-09-21T10:08:00.000Z' },
    idle: { items: {}, state: 'IDLE', lastScan: {}, updatedAt: '2026-09-21T09:00:00.000Z' },
    exact: { items: {}, state: 'SCANNING', lastScan: {}, updatedAt: '2026-09-21T10:05:00.000Z' },
    noTime: { items: {}, state: 'SCANNING', lastScan: {}, updatedAt: null },
  };
  assert.deepEqual(core.findAbandoned(carts, now, 300000).sort(), ['exact', 'old']);
  assert.deepEqual(core.findAbandoned(undefined, now, 300000), []);
});

test('deviceStatusEvent follows the offline/online truth table', () => {
  const cases = [
    [true, { online: false }, false, 'DEVICE_OFFLINE'],
    [undefined, { online: false }, false, 'DEVICE_OFFLINE'],
    [false, { online: false }, false, null],
    [false, { online: true }, false, 'DEVICE_ONLINE'],
    [true, { online: true }, false, null],
    [undefined, { online: true }, false, null],
    [true, { online: false }, true, null],
    [false, { online: true }, true, null],
    [undefined, { online: false }, true, null],
  ];
  for (const [prev, status, retained, expected] of cases) {
    assert.equal(core.deviceStatusEvent(prev, status, retained), expected, JSON.stringify([prev, status, retained]));
  }
});

test('tagTimeoutDisplay fits the LCD and uses the TAG_TIMEOUT type', () => {
  const display = core.tagTimeoutDisplay();
  assert.equal(display.type, 'TAG_TIMEOUT');
  assert.equal(display.line1, 'TAG NOT FOUND');
  assert.equal(display.line2, 'SCAN AGAIN');
  assertDisplay(display);
});

test('tagReadRecently finds a tag accepted up to 5 s before the IR edge', () => {
  const cart = scan(undefined, 'A1B2C3D4', 10000).cart;
  assert.equal(core.tagReadRecently(cart, 10800), true);
  assert.equal(core.tagReadRecently(cart, 15000), false);
  assert.equal(core.tagReadRecently(cart, 9000), false);
  assert.equal(core.tagReadRecently(undefined, 10800), false);
  assert.equal(core.tagReadRecently(cart, undefined), false);
});

test('isValidDeviceId accepts normal ids and refuses reserved names', () => {
  assert.equal(core.isValidDeviceId('checkout01'), true);
  for (const id of ['sys', '__proto__', 'constructor', 'prototype', '', 'a/b', 'x'.repeat(33)]) {
    assert.equal(core.isValidDeviceId(id), false, id);
  }
});

test('scanClockRestarted detects a device whose millis() may have restarted', () => {
  const online = { online: true, uptimeS: 11 };
  assert.equal(core.scanClockRestarted(undefined, undefined, online), true, 'first seen');
  assert.equal(core.scanClockRestarted(true, 40, online), true, 'uptime went down');
  // Two boots can report the same uptime at connect; coming back after offline is enough.
  assert.equal(core.scanClockRestarted(false, 11, online), true, 'back online after offline');
  assert.equal(core.scanClockRestarted(true, 11, { online: true, uptimeS: 30 }), false, 'ping while online');
  assert.equal(core.scanClockRestarted(true, 11, { online: false }), false, 'going offline');
});

test('formatReceipt renders the Telegram receipt for the guide order', () => {
  const text = core.formatReceipt(guideOrder());
  assert.match(text, /Smart Checkout N18/);
  assert.match(text, /ORD-20260921-0003/);
  assert.ok(text.includes('Coca Cola x1'), text);
  assert.ok(text.includes('Oreo x1'), text);
  assert.ok(text.includes('Milk x1'), text);
  assert.ok(text.includes('30.000 đ'), text);
  assert.ok(text.includes('20:05:09'), text);
});

test('formatReceipt escapes HTML so a product name cannot inject markup', () => {
  const order = {
    orderId: 'ORD-20260921-0004',
    items: [{ sku: 'SP009', name: '<b>Trà</b> & Sữa', qty: 2, price: 5000, subtotal: 10000 }],
    itemCount: 1,
    totalQty: 2,
    total: 10000,
    status: 'SUCCESS',
    ts: '2026-09-21T13:05:09.000Z',
  };
  const text = core.formatReceipt(order);
  assert.ok(text.includes('&lt;b&gt;Trà&lt;/b&gt; &amp; Sữa'), text);
  assert.ok(!text.includes('<b>Trà</b>'), 'raw markup must not survive');
});

test('appendOrder keeps at most the 100 newest orders', () => {
  let orders = [];
  for (let i = 1; i <= 105; i += 1) {
    orders = core.appendOrder(orders, { orderId: `ORD-20260921-${String(i).padStart(4, '0')}`, total: i, ts: '2026-09-21T13:05:09.000Z' });
  }
  assert.equal(orders.length, 100);
  assert.equal(orders[0].orderId, 'ORD-20260921-0105', 'newest first');
  assert.equal(orders[99].orderId, 'ORD-20260921-0006', 'oldest kept');
});

test('appendOrder tolerates a missing history', () => {
  const orders = core.appendOrder(undefined, { orderId: 'ORD-20260921-0001', total: 1000, ts: '2026-09-21T13:05:09.000Z' });
  assert.equal(orders.length, 1);
});

test('revenueToday counts only orders from the same Vietnam day', () => {
  const orders = [
    { orderId: 'a', total: 30000, ts: '2026-09-21T13:05:09.000Z' },
    { orderId: 'b', total: 12000, ts: '2026-09-21T01:00:00.000Z' },
    // 17:30 UTC on the 20th is already 00:30 on the 21st in Vietnam.
    { orderId: 'c', total: 5000, ts: '2026-09-20T17:30:00.000Z' },
    // 16:59 UTC on the 21st is still the 21st (23:59) in Vietnam.
    { orderId: 'd', total: 1000, ts: '2026-09-21T16:59:00.000Z' },
    // 17:00 UTC on the 21st is already the 22nd in Vietnam.
    { orderId: 'e', total: 7000, ts: '2026-09-21T17:00:00.000Z' },
  ];
  const now = '2026-09-21T13:05:09.000Z';
  assert.deepEqual(core.revenueToday(orders, now), { count: 4, total: 48000 });
});

test('revenueToday returns zeros for an empty history', () => {
  assert.deepEqual(core.revenueToday([], '2026-09-21T13:05:09.000Z'), { count: 0, total: 0 });
  assert.deepEqual(core.revenueToday(undefined, '2026-09-21T13:05:09.000Z'), { count: 0, total: 0 });
});

test('formatReceipt escapes the quantity as well as the name', () => {
  const order = {
    orderId: 'ORD-20260922-0005',
    items: [{ sku: 'SP010', name: 'Nước', qty: '1 <a href="http://evil">bấm vào đây</a>', price: 5000, subtotal: 5000 }],
    itemCount: 1,
    totalQty: 1,
    total: 5000,
    status: 'SUCCESS',
    ts: '2026-09-21T13:05:09.000Z',
  };
  const text = core.formatReceipt(order);
  assert.ok(!text.includes('<a href'), 'a crafted quantity must not inject a link');
  assert.ok(text.includes('&lt;a href='), text);
});

test('redactSecrets removes a Telegram token whatever its shape', () => {
  const wellFormed = 'RequestError: connect ECONNREFUSED https://api.telegram.org/bot123456:AA-bb_CC/sendMessage';
  const redacted = core.redactSecrets(wellFormed);
  assert.ok(!redacted.includes('123456:AA-bb_CC'), redacted);
  assert.ok(!redacted.includes('api.telegram.org'), redacted);

  // A mistyped token in .env has no colon, so a token-shaped rule alone would miss it.
  const malformed = 'Error: getaddrinfo ENOTFOUND https://api.telegram.org/botWRONGTOKENVALUE/sendMessage';
  const redacted2 = core.redactSecrets(malformed);
  assert.ok(!redacted2.includes('WRONGTOKENVALUE'), redacted2);
});

test('redactSecrets leaves ordinary text alone', () => {
  assert.equal(core.redactSecrets('Bad Request: chat not found'), 'Bad Request: chat not found');
  assert.equal(core.redactSecrets(404), '404');
});
