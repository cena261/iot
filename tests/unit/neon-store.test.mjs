import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createStore, catalogFromRows, rowsFromCatalog, orderUid } = require('../../middleware/node-red/data/lib/neon-store.cjs');
const CATALOG = require('../../middleware/node-red/data/products.json');
const quiet = { info() {}, warn() {} };

// A pool stand-in that records every statement; `failWith` makes connect() fail.
function fakePool({ failWith, delayMs = 0, failConnects = 0 } = {}) {
  const statements = [];
  let connects = 0;
  const client = {
    async query(sql, params) {
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      statements.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  return {
    statements,
    async connect() {
      connects += 1;
      if (failWith || connects <= failConnects) throw Object.assign(new Error('down'), { code: failWith || 'ETIMEDOUT' });
      return client;
    },
    query: client.query,
  };
}

function tempOutbox() {
  const dir = mkdtempSync(join(tmpdir(), 'neon-store-'));
  return { dir, path: join(dir, 'outbox.jsonl') };
}

test('products.json survives a round trip through checkout.products rows', () => {
  assert.deepEqual(catalogFromRows(rowsFromCatalog(CATALOG)), CATALOG);
});

test('without a URL the store is disabled and its reads fail fast', async () => {
  const store = createStore({ url: '', outboxPath: '/nonexistent/outbox.jsonl', log: quiet });
  assert.equal(store.enabled, false);
  store.order({});
  await assert.rejects(store.loadCatalog(), /neon-disabled/);
});

test('an order is written with its items and an event with its fields', async () => {
  const { dir, path } = tempOutbox();
  const pool = fakePool();
  const store = createStore({ pool, outboxPath: path, schema: 'checkout', log: quiet });
  store.order({
    orderId: 'ORD-20261112-0001',
    deviceId: 'checkout01',
    totalQty: 3,
    subtotal: 30000,
    discount: 3000,
    voucherCode: 'GIAM10',
    total: 27000,
    ts: '2026-11-12T05:00:00.000Z',
    items: [{ sku: 'SP001', name: 'Coca Cola', qty: 1, price: 10000 }],
  }, '2026-11-12T05:00:00.000Z');
  store.event({ ts: '2026-11-12T05:00:01.000Z', deviceId: 'checkout01', event: 'ITEM_ADDED', sku: 'SP001' });
  await store.flushNow();
  const inserts = pool.statements.filter((s) => s.sql.startsWith('INSERT'));
  assert.equal(inserts.length, 3);
  assert.match(inserts[0].sql, /^INSERT INTO checkout\.orders/);
  assert.deepEqual(inserts[0].params.slice(1), ['ORD-20261112-0001', 'checkout01', 3, 30000, 3000, 'GIAM10', 27000, '2026-11-12T05:00:00.000Z']);
  assert.match(inserts[1].sql, /^INSERT INTO checkout\.order_items/);
  assert.match(inserts[2].sql, /^INSERT INTO checkout\.events/);
  assert.deepEqual(JSON.parse(inserts[2].params[4]), { sku: 'SP001' });
  assert.equal(store.pending(), 0);
  assert.equal(readFileSync(path, 'utf8'), '');
  await store.close();
  rmSync(dir, { recursive: true });
});

test('records stay in the outbox while Neon is unreachable and reload on restart', async () => {
  const { dir, path } = tempOutbox();
  const down = createStore({ pool: fakePool({ failWith: 'ETIMEDOUT' }), outboxPath: path, log: quiet });
  down.event({ ts: '2026-11-12T05:00:00.000Z', deviceId: 'checkout01', event: 'CART_CLEARED' });
  await down.flushNow();
  assert.equal(down.pending(), 1);
  await down.close();
  assert.ok(existsSync(path));

  const pool = fakePool();
  const up = createStore({ pool, outboxPath: path, log: quiet });
  assert.equal(up.pending(), 1);
  await up.flushNow();
  assert.equal(up.pending(), 0);
  assert.equal(pool.statements.filter((s) => s.sql.startsWith('INSERT INTO checkout.events')).length, 1);
  await up.close();
  rmSync(dir, { recursive: true });
});

test('a schema name that is not a plain identifier is refused', () => {
  const { dir, path } = tempOutbox();
  assert.throws(() => createStore({ pool: fakePool(), outboxPath: path, schema: 'x; DROP', log: quiet }), /invalid schema/);
  rmSync(dir, { recursive: true });
});

const ORDER = {
  orderId: 'ORD-20261112-0002',
  deviceId: 'checkout01',
  totalQty: 1,
  subtotal: 10000,
  discount: 0,
  voucherCode: null,
  total: 10000,
  ts: '2026-11-12T05:10:00.000Z',
  items: [{ sku: 'SP001', name: 'Coca Cola', qty: 1, price: 10000 }],
};

test('flushNow writes a record queued while an earlier flush was failing', async () => {
  // The first flush fails (Neon asleep) after the order is queued; returning that
  // flush alone would leave the order unsent when flushNow() resolves.
  const { dir, path } = tempOutbox();
  const store = createStore({ pool: fakePool({ failConnects: 1 }), outboxPath: path, log: quiet });
  store.event({ ts: ORDER.ts, deviceId: 'checkout01', event: 'CHECKOUT_SUCCESS' });
  const first = store.flushNow();
  store.order(ORDER, ORDER.ts);
  await store.flushNow();
  assert.equal(store.pending(), 0);
  await first;
  await store.close();
  rmSync(dir, { recursive: true });
});

test('the same checkout always gets the same order_uid', () => {
  assert.equal(orderUid(ORDER), orderUid({ ...ORDER }));
  assert.notEqual(orderUid(ORDER), orderUid({ ...ORDER, ts: '2026-11-12T05:11:00.000Z' }));
  assert.match(orderUid(ORDER), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('a full outbox drops events before any order', async () => {
  const { dir, path } = tempOutbox();
  const store = createStore({ pool: fakePool({ failWith: 'ETIMEDOUT' }), outboxPath: path, maxLines: 3, log: quiet });
  store.order(ORDER, ORDER.ts);
  store.event({ ts: ORDER.ts, deviceId: 'checkout01', event: 'A' });
  store.event({ ts: ORDER.ts, deviceId: 'checkout01', event: 'B' });
  store.order({ ...ORDER, orderId: 'ORD-20261112-0003' }, ORDER.ts);
  assert.equal(store.pending(), 3);
  const kept = readFileSync(path, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(kept.map((r) => r.kind), ['order', 'event', 'order']);
  assert.equal(kept[1].data.event, 'B');
  await store.close();
  rmSync(dir, { recursive: true });
});

test('a line cut off by a crash is dropped on reload and cannot swallow the next record', async () => {
  const { dir, path } = tempOutbox();
  writeFileSync(path, `${JSON.stringify({ id: 'x', kind: 'event', at: ORDER.ts, data: { event: 'OK' } })}\n{"id":"half`);
  const store = createStore({ pool: fakePool({ failWith: 'ETIMEDOUT' }), outboxPath: path, log: quiet });
  store.event({ ts: ORDER.ts, deviceId: 'checkout01', event: 'NEXT' });
  const lines = readFileSync(path, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(lines.map((r) => r.data.event), ['OK', 'NEXT']);
  await store.close();
  rmSync(dir, { recursive: true });
});

test('a failed outbox write is logged and never thrown at the caller', async () => {
  const { dir, path } = tempOutbox();
  const warnings = [];
  const store = createStore({ pool: fakePool(), outboxPath: path, log: { info() {}, warn: (w) => warnings.push(w) } });
  rmSync(dir, { recursive: true });
  assert.doesNotThrow(() => store.event({ ts: ORDER.ts, deviceId: 'checkout01', event: 'LOST_DIR' }));
  assert.ok(warnings.some((w) => w.startsWith('NEON_OUTBOX_FAILED')), warnings.join(','));
  assert.equal(store.pending(), 1);
  await store.close().catch(() => {});
});

test('a malformed record is dead-lettered instead of blocking the queue', async () => {
  const { dir, path } = tempOutbox();
  const pool = fakePool();
  const store = createStore({ pool, outboxPath: path, log: quiet });
  store.order({ ...ORDER, items: null }, ORDER.ts);
  store.event({ ts: ORDER.ts, deviceId: 'checkout01', event: 'AFTER' });
  await store.flushNow();
  assert.equal(store.pending(), 0);
  assert.equal(readFileSync(`${path}.dead`, 'utf8').trim().split('\n').length, 1);
  assert.ok(pool.statements.some((st) => st.sql.startsWith('INSERT INTO checkout.events')));
  await store.close();
  rmSync(dir, { recursive: true });
});
