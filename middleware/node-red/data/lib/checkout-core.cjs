'use strict';

// Pure cart/checkout logic for the Node-RED middleware. Function nodes reach it
// through global.get('checkoutCore'); unit tests load it directly. Every
// function returns new objects and never mutates its inputs, so carts can be
// stored in Node-RED context as plain JSON.

const DUPLICATE_WINDOW_MS = 2000;
const LCD_WIDTH = 16;
const HOLD_MS = {
  PRODUCT_ADDED: 10000, // long hold keeps the running total visible between scans
  DUPLICATE: 3000,
  UNKNOWN_ITEM: 3000,
  EMPTY_CART: 3000,
  CHECKOUT_OK: 3000,
  CART_CLEARED: 1500,
  TAG_TIMEOUT: 3000,
  ITEM_REMOVED: 3000,
  VOUCHER_APPLIED: 10000,
  VOUCHER_REJECTED: 3000,
};
const UID_PATTERN = /^[0-9A-F]{8,14}$/;
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
// Device ids become object keys in Node-RED context, so prototype names are refused.
const RESERVED_DEVICE_IDS = ['sys', '__proto__', 'constructor', 'prototype'];
const TAG_WINDOW_MS = 5000;
const SENSOR_TYPES = ['ir', 'button'];
const REQUEST_ACTIONS = ['clear', 'checkout', 'remove'];
const SKU_PATTERN = /^[A-Za-z0-9_-]{1,16}$/;

function emptyCart() {
  return { items: {}, state: 'IDLE', lastScan: {}, updatedAt: null };
}

function copyCart(cart) {
  if (!cart) return emptyCart();
  return JSON.parse(JSON.stringify(cart));
}

const ORDER_HISTORY_LIMIT = 100;

function groupThousands(n, separator) {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

function formatVnd(n) {
  return `${groupThousands(n, '.')} đ`;
}

function lcdTotal(n) {
  return `TOTAL ${groupThousands(n, ',')}`.slice(0, LCD_WIDTH);
}

// LCD1602 has no Vietnamese glyphs and the device rejects '|' (serial token
// separator), so display text is reduced to printable ASCII without '|'.
function lcdText(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]|\|/g, '')
    .slice(0, LCD_WIDTH);
}

function cartItems(cart) {
  return Object.values(cart.items).map((item) => ({
    sku: item.sku,
    name: item.name,
    qty: item.qty,
    price: item.price,
    subtotal: item.qty * item.price,
  }));
}

// A voucher takes either a percentage or a fixed amount off the subtotal, and
// never more than the subtotal itself.
function discountFor(voucher, subtotal) {
  if (!voucher || subtotal <= 0) return 0;
  const raw = voucher.percent ? Math.round((subtotal * voucher.percent) / 100) : voucher.amount || 0;
  return Math.min(Math.max(raw, 0), subtotal);
}

function cartTotals(cart) {
  const items = cartItems(cart);
  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const voucher = cart.voucher || null;
  const discount = discountFor(voucher, subtotal);
  return {
    items,
    totalQty: items.reduce((sum, item) => sum + item.qty, 0),
    subtotal,
    discount,
    voucher,
    total: subtotal - discount,
  };
}

// Product DB entries without a kind are ordinary products, so an older
// products.json keeps working.
function tagKind(entry) {
  return entry.kind || 'product';
}

function display(type, line1, line2, led, beep, extra) {
  return {
    type,
    line1: lcdText(line1),
    line2: lcdText(line2),
    led,
    beep,
    holdMs: HOLD_MS[type],
    ...extra,
  };
}

// R7: the manager card empties the cart at the counter, so a cashier can start
// over without the dashboard. Duplicate timestamps survive, so holding the card
// on the reader does not clear the next customer's first item.
function applyManagerCard(cart, uid) {
  const next = emptyCart();
  next.lastScan = cart.lastScan;
  return {
    cart: next,
    result: 'MANAGER_CLEAR',
    display: display('CART_CLEARED', 'MANAGER CLEAR', 'SCAN ITEM', 'off', 'ok'),
    alert: { code: 'MANAGER_CLEAR', severity: 'info', uid, message: 'Cart cleared with the manager card' },
  };
}

// R8: one voucher per cart, and only once the cart holds at least one item.
// `cart` is applyScan's private copy, so it is updated in place.
function applyVoucher(cart, uid, voucher) {
  const { items, total } = cartTotals(cart);
  const reason = items.length === 0 ? 'EMPTY_CART' : cart.voucher ? 'ONE_PER_CART' : null;
  if (reason) {
    return {
      cart,
      result: 'VOUCHER_REJECTED',
      reason,
      display: display('VOUCHER_REJECTED', 'VOUCHER REJECTED', reason === 'EMPTY_CART' ? 'SCAN ITEM FIRST' : 'ONE PER CART', 'red', 'error'),
      alert: {
        code: 'VOUCHER_REJECTED',
        severity: 'warning',
        uid,
        message: reason === 'EMPTY_CART' ? 'Voucher rejected: cart is empty' : 'Voucher rejected: one voucher per cart',
      },
    };
  }
  cart.voucher = { uid, code: voucher.code, name: voucher.name, percent: voucher.percent || 0, amount: voucher.amount || 0 };
  const after = cartTotals(cart);
  return {
    cart,
    result: 'VOUCHER_APPLIED',
    display: display('VOUCHER_APPLIED', `VOUCHER -${groupThousands(after.discount, ',')}`, lcdTotal(after.total), 'green', 'ok', {
      code: voucher.code,
      discount: after.discount,
      total: after.total,
    }),
  };
}

// R1 + R2: a scan either adds an item, is ignored as a duplicate (same UID
// within 2 s on the device clock) or is rejected as an unknown tag. Manager and
// voucher cards (R7, R8) pass the same duplicate rule first.
function applyScan(cart, uid, products, eventMs) {
  const next = copyCart(cart);
  const last = next.lastScan[uid];
  const elapsed = eventMs - last;
  // A negative gap means the device clock restarted, so it is not a duplicate.
  if (last !== undefined && elapsed >= 0 && elapsed < DUPLICATE_WINDOW_MS) {
    const { total } = cartTotals(next);
    return {
      cart: next,
      result: 'DUPLICATE',
      display: display('DUPLICATE', 'DUPLICATE', lcdTotal(total), 'red', 'error'),
      alert: { code: 'DUPLICATE_SCAN', severity: 'info', uid, message: 'Duplicate scan ignored' },
    };
  }
  next.lastScan[uid] = eventMs;

  const entry = products[uid];
  if (entry && tagKind(entry) === 'manager') return applyManagerCard(next, uid);
  if (entry && tagKind(entry) === 'voucher') return applyVoucher(next, uid, entry);
  const product = entry && tagKind(entry) === 'product' ? entry : null;
  if (!product) {
    const { total } = cartTotals(next);
    return {
      cart: next,
      result: 'UNKNOWN',
      display: display('UNKNOWN_ITEM', 'UNKNOWN ITEM', lcdTotal(total), 'red', 'error'),
      alert: { code: 'UNKNOWN_UID', severity: 'warning', uid, message: 'Unknown product' },
    };
  }

  const line = next.items[product.sku] || { sku: product.sku, name: product.name, price: product.price, qty: 0 };
  line.qty += 1;
  next.items[product.sku] = line;
  next.state = 'SCANNING';
  const { total } = cartTotals(next);
  return {
    cart: next,
    result: 'ADDED',
    product: { uid, sku: product.sku, name: product.name, price: product.price },
    display: display('PRODUCT_ADDED', product.name, lcdTotal(total), 'green', 'ok', {
      name: product.name,
      price: product.price,
      total,
    }),
  };
}

// R9: the dashboard takes one unit of a product back out of the cart. The
// voucher goes with the last item, because a voucher needs a non-empty cart.
function removeItem(cart, sku) {
  const next = copyCart(cart);
  // sku comes from the dashboard, so only the cart's own keys count.
  const line = Object.hasOwn(next.items, sku) ? next.items[sku] : null;
  if (!line) {
    return {
      cart: next,
      result: 'NOT_IN_CART',
      alert: { code: 'NOT_IN_CART', severity: 'info', sku, message: 'Item to remove is not in the cart' },
    };
  }
  line.qty -= 1;
  if (line.qty === 0) delete next.items[sku];
  if (Object.keys(next.items).length === 0) {
    delete next.voucher;
    next.state = 'IDLE';
  }
  const { total } = cartTotals(next);
  return {
    cart: next,
    result: 'REMOVED',
    removed: { sku, name: line.name },
    display: display('ITEM_REMOVED', `REMOVED ${line.name}`, lcdTotal(total), 'off', 'ok', { total }),
  };
}

// R3: checkout validation. An empty cart is refused; otherwise the order is
// returned and the cart reset.
function applyCheckout(cart, orderId, nowIso) {
  const current = copyCart(cart);
  const { items, totalQty, subtotal, discount, voucher, total } = cartTotals(current);
  if (items.length === 0) {
    return {
      cart: current,
      result: 'EMPTY',
      display: display('EMPTY_CART', 'EMPTY CART', 'SCAN ITEM FIRST', 'red', 'error'),
      alert: { code: 'EMPTY_CART', severity: 'warning', message: 'Checkout rejected: cart is empty' },
    };
  }
  return {
    cart: emptyCart(),
    result: 'SUCCESS',
    order: {
      orderId,
      items,
      itemCount: items.length,
      totalQty,
      subtotal,
      discount,
      voucherCode: voucher ? voucher.code : null,
      total,
      status: 'SUCCESS',
      ts: nowIso,
    },
    display: display('CHECKOUT_OK', 'CHECKOUT OK', lcdTotal(total), 'green', 'ok', { total }),
  };
}

function clearCart() {
  return {
    cart: emptyCart(),
    display: display('CART_CLEARED', 'CART CLEARED', 'SCAN ITEM', 'off', 'none'),
  };
}

function isValidDeviceId(deviceId) {
  return typeof deviceId === 'string' && DEVICE_ID_PATTERN.test(deviceId) && !RESERVED_DEVICE_IDS.includes(deviceId);
}

// R4: true when the device accepted a tag within 5 s before this IR edge
// (device clock), i.e. the item was already scanned before it broke the beam.
function tagReadRecently(cart, irMs) {
  if (!cart || !Number.isInteger(irMs)) return false;
  return Object.values(cart.lastScan || {}).some((scanMs) => irMs - scanMs >= 0 && irMs - scanMs < TAG_WINDOW_MS);
}

// The duplicate rule compares device millis(), which restarts when the device
// reboots. A reboot cannot be told apart from a network reconnect (both come
// back online with a small uptime), so old scan timestamps are dropped when the
// device is new to this Node-RED run, its uptime went down, or it comes back
// after being offline.
function scanClockRestarted(prevOnline, prevUptimeS, status) {
  if (status.online !== true) return false;
  if (prevOnline === false || prevUptimeS === undefined) return true;
  return Number.isInteger(status.uptimeS) && status.uptimeS < prevUptimeS;
}

function tagTimeoutDisplay() {
  return display('TAG_TIMEOUT', 'TAG NOT FOUND', 'SCAN AGAIN', 'red', 'error');
}

// R6: device ids whose cart is SCANNING with no activity for timeoutMs.
function findAbandoned(carts, nowMs, timeoutMs) {
  return Object.entries(carts || {})
    .filter(([, cart]) => cart && cart.state === 'SCANNING' && cart.updatedAt)
    .filter(([, cart]) => nowMs - Date.parse(cart.updatedAt) >= timeoutMs)
    .map(([deviceId]) => deviceId);
}

// R5: alert-worthy change of a device status. Retained messages (replayed when
// Node-RED reconnects) only update state; a first-ever online is not a recovery.
function deviceStatusEvent(prevOnline, status, retained) {
  if (retained) return null;
  if (status.online === false && prevOnline !== false) return 'DEVICE_OFFLINE';
  if (status.online === true && prevOnline === false) return 'DEVICE_ONLINE';
  return null;
}

function cartView(deviceId, cart, nowIso) {
  const current = cart || emptyCart();
  const { items, totalQty, subtotal, discount, voucher, total } = cartTotals(current);
  return {
    deviceId,
    items,
    totalQty,
    subtotal,
    discount,
    voucher: voucher ? { code: voucher.code, name: voucher.name } : null,
    total,
    state: current.state,
    updatedAt: nowIso,
  };
}

function nextOrderId(seqState, dateYmd) {
  const n = seqState && seqState.date === dateYmd ? seqState.n + 1 : 1;
  return {
    seqState: { date: dateYmd, n },
    orderId: `ORD-${dateYmd}-${String(n).padStart(4, '0')}`,
  };
}

function reject(reason, deviceId, leaf) {
  return { ok: false, deviceId, leaf, reason };
}

// Every message from the broker passes through here before any rule runs.
function validateEvent(topic, payload) {
  const parts = String(topic).split('/');
  if (parts.length !== 3 || parts[0] !== 'smartcheckout') return reject('bad-topic');
  const [, deviceId, leaf] = parts;
  if (!isValidDeviceId(deviceId)) return reject('bad-device', deviceId, leaf);
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length === 0) {
    return reject('empty-payload', deviceId, leaf);
  }
  if (payload.deviceId !== undefined && payload.deviceId !== deviceId) return reject('device-mismatch', deviceId, leaf);

  if (leaf === 'request' && payload.action === 'remove' && (typeof payload.sku !== 'string' || !SKU_PATTERN.test(payload.sku))) {
    return reject('bad-sku', deviceId, leaf);
  }
  if (leaf === 'rfid') {
    if (typeof payload.uid !== 'string' || !UID_PATTERN.test(payload.uid)) return reject('bad-uid', deviceId, leaf);
  } else if (leaf === 'sensor') {
    if (!SENSOR_TYPES.includes(payload.type)) return reject('bad-sensor', deviceId, leaf);
  } else if (leaf === 'request') {
    if (!REQUEST_ACTIONS.includes(payload.action)) return reject('bad-action', deviceId, leaf);
  } else {
    return reject('bad-leaf', deviceId, leaf);
  }
  return { ok: true, deviceId, leaf };
}

// Dashboard helpers (Vietnamese labels, money as 30.000 đ, time in Vietnam).
const VN_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const VN_DATE = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function vnTime(value) {
  return VN_TIME.format(new Date(value));
}

function orderRow(order) {
  return {
    'Mã': order.orderId,
    'Giờ': vnTime(order.ts),
    SL: order.totalQty,
    'Tổng': formatVnd(order.total),
  };
}

function receiptLines(order) {
  const at = new Date(order.ts);
  return [
    'SMART CHECKOUT - HÓA ĐƠN MÔ PHỎNG',
    `Mã đơn: ${order.orderId}`,
    `Thời gian: ${VN_DATE.format(at)} ${VN_TIME.format(at)}`,
    ...order.items.map((item) => `${item.name} x${item.qty} ${formatVnd(item.subtotal)}`),
    ...(order.discount > 0
      ? [`Tạm tính ${formatVnd(order.subtotal)}`, `Voucher ${order.voucherCode} -${formatVnd(order.discount)}`]
      : []),
    `TỔNG ${formatVnd(order.total)}`,
  ];
}

// Telegram receipt. parse_mode is HTML, so any text coming
// from the Product DB is escaped before it reaches the message.
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Error text from the HTTP node can quote the request URL, which carries the bot
// token. The path rule catches a mistyped token too, which a token-shaped
// pattern alone would miss.
function redactSecrets(value) {
  return String(value)
    .replace(/\/bot[^/\s]+\//g, '/bot<redacted>/')
    .replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot<redacted>')
    .replace(/api\.telegram\.org/g, '<telegram-api>');
}

function formatReceipt(order) {
  const at = new Date(order.ts);
  const lines = [
    '<b>Smart Checkout N18</b>',
    `Mã đơn: ${escapeHtml(order.orderId)}`,
    `Thời gian: ${VN_DATE.format(at)} ${VN_TIME.format(at)}`,
    '',
    ...order.items.map((item) => `${escapeHtml(item.name)} x${escapeHtml(item.qty)} — ${formatVnd(item.subtotal)}`),
    '',
    ...(order.discount > 0
      ? [`Tạm tính: ${formatVnd(order.subtotal)}`, `Voucher ${escapeHtml(order.voucherCode)}: -${formatVnd(order.discount)}`]
      : []),
    `<b>TỔNG: ${formatVnd(order.total)}</b>`,
    'Cảm ơn quý khách!',
  ];
  return lines.join('\n');
}

// Order history kept newest-first and capped, so the context store cannot grow
// without bound between demos.
function appendOrder(orders, order) {
  return [order, ...(Array.isArray(orders) ? orders : [])].slice(0, ORDER_HISTORY_LIMIT);
}

// "Today" is the calendar day in Vietnam, not UTC: an order at 00:30 local is
// still today even though UTC is still on the previous date.
function revenueToday(orders, nowIso) {
  const today = VN_DATE.format(new Date(nowIso));
  return (Array.isArray(orders) ? orders : []).reduce(
    (acc, order) => (VN_DATE.format(new Date(order.ts)) === today
      ? { count: acc.count + 1, total: acc.total + order.total }
      : acc),
    { count: 0, total: 0 },
  );
}

function logLine(deviceId, event, fields, nowIso) {
  return { ts: nowIso, deviceId, event, ...fields };
}

module.exports = {
  DUPLICATE_WINDOW_MS,
  applyScan,
  applyCheckout,
  removeItem,
  discountFor,
  clearCart,
  cartView,
  isValidDeviceId,
  scanClockRestarted,
  tagReadRecently,
  tagTimeoutDisplay,
  findAbandoned,
  deviceStatusEvent,
  nextOrderId,
  formatVnd,
  lcdTotal,
  validateEvent,
  logLine,
  vnTime,
  orderRow,
  receiptLines,
  formatReceipt,
  redactSecrets,
  appendOrder,
  revenueToday,
  ORDER_HISTORY_LIMIT,
};
