// Live test against the Neon database in NEON_DATABASE_URL. It builds the real
// schema under a throwaway name and drops it afterwards, so the checkout tables
// used by the demo are never written to.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { setupDatabase } from '../../db/setup.mjs';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { createStore, toPgUrl } = require('../../middleware/node-red/data/lib/neon-store.cjs');
const CATALOG = require('../../middleware/node-red/data/products.json');

const SCHEMA = `checkout_test_${process.pid}`;
const url = process.env.NEON_DATABASE_URL;
const quiet = { info() {}, warn() {} };
let client;
let dir;

before(async () => {
  assert.ok(url, 'NEON_DATABASE_URL missing in .env');
  client = new Client({ connectionString: toPgUrl(url) });
  await client.connect();
  dir = mkdtempSync(join(tmpdir(), 'neon-live-'));
});

after(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await client.end();
  rmSync(dir, { recursive: true, force: true });
});

test('setup is idempotent and keeps a price edited in the database', async () => {
  assert.equal((await setupDatabase(client, { schema: SCHEMA })).seeded, Object.keys(CATALOG).length);
  await client.query(`UPDATE ${SCHEMA}.products SET price_vnd = 11000 WHERE sku = 'SP001'`);
  assert.equal((await setupDatabase(client, { schema: SCHEMA })).seeded, 0);
  const store = createStore({ url, schema: SCHEMA, outboxPath: join(dir, 'a.jsonl'), log: quiet });
  const catalog = await store.loadCatalog();
  assert.equal(catalog.A1B2C3D4.price, 11000);
  assert.deepEqual(catalog['04112233445566'], { kind: 'voucher', code: 'GIAM10', name: 'Giam 10%', percent: 10 });
  assert.deepEqual(catalog.AABBCCDD, { kind: 'manager', name: 'Manager card' });
  await store.close();
});

test('a checkout lands as one order with its items and shows up in the dashboard reads', async () => {
  const store = createStore({ url, schema: SCHEMA, outboxPath: join(dir, 'b.jsonl'), log: quiet });
  const ts = new Date().toISOString();
  store.order({
    orderId: 'ORD-TEST-0001',
    deviceId: 'test01',
    totalQty: 3,
    subtotal: 30000,
    discount: 3000,
    voucherCode: 'GIAM10',
    total: 27000,
    ts,
    items: [
      { sku: 'SP001', name: 'Coca Cola', qty: 1, price: 10000 },
      { sku: 'SP002', name: 'Oreo', qty: 1, price: 12000 },
      { sku: 'SP003', name: 'Milk', qty: 1, price: 8000 },
    ],
  }, ts);
  store.event({ ts, deviceId: 'test01', event: 'CHECKOUT_SUCCESS', orderId: 'ORD-TEST-0001' });
  await store.flushNow();
  assert.equal(store.pending(), 0);

  const orders = await client.query(`SELECT order_uid, total_vnd, discount_vnd, voucher_code FROM ${SCHEMA}.orders`);
  assert.equal(orders.rowCount, 1);
  assert.deepEqual([orders.rows[0].total_vnd, orders.rows[0].discount_vnd, orders.rows[0].voucher_code], [27000, 3000, 'GIAM10']);
  const items = await client.query(`SELECT sum(qty * unit_price_vnd)::int AS subtotal FROM ${SCHEMA}.order_items WHERE order_uid = $1`, [orders.rows[0].order_uid]);
  assert.equal(items.rows[0].subtotal, 30000);
  const events = await client.query(`SELECT detail FROM ${SCHEMA}.events WHERE event = 'CHECKOUT_SUCCESS'`);
  assert.deepEqual(events.rows[0].detail, { orderId: 'ORD-TEST-0001' });

  assert.deepEqual((await store.recentOrders('test01')).map((o) => [o.orderId, o.total, o.totalQty]), [['ORD-TEST-0001', 27000, 3]]);
  assert.deepEqual(await store.revenueToday('test01', ts), { count: 1, total: 27000 });
  assert.deepEqual(await store.revenueToday('test01', '2000-01-01T00:00:00.000Z'), { count: 0, total: 0 });
  await store.close();
});
