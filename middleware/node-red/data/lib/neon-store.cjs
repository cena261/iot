'use strict';

// Neon PostgreSQL access for the middleware. Writes (orders, event log) are
// appended to a durable JSONL outbox first and flushed in batches by a timer,
// so checkout keeps working while Neon is asleep or unreachable. Reads (Product
// DB, recent orders, today's revenue) are plain queries; their callers fall back
// to products.json and the Node-RED context when a read fails.
// Records hold only order and log fields; never put a credential into them,
// because they are stored permanently.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA_PATTERN = /^[a-z_][a-z0-9_]{0,30}$/;

// The same checkout always maps to the same order_uid, so a replayed checkout
// message cannot insert a second order (a restart that reuses an order id still
// differs by its timestamp).
function orderUid(order) {
  const hex = crypto.createHash('sha256').update(`${order.deviceId}|${order.orderId}|${order.ts}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function toPgUrl(url) {
  // pg treats sslmode=require as verify-full and warns; spell it out instead.
  return url.replace('sslmode=require', 'sslmode=verify-full');
}

// Rows from checkout.products, shaped like products.json (keyed by UID).
function catalogFromRows(rows) {
  const catalog = {};
  for (const row of rows) {
    if (row.kind === 'product') {
      catalog[row.uid] = { kind: 'product', sku: row.sku, name: row.name, price: row.price_vnd };
    } else if (row.kind === 'manager') {
      catalog[row.uid] = { kind: 'manager', name: row.name };
    } else if (row.kind === 'voucher') {
      catalog[row.uid] = row.discount_percent
        ? { kind: 'voucher', code: row.code, name: row.name, percent: row.discount_percent }
        : { kind: 'voucher', code: row.code, name: row.name, amount: row.discount_vnd };
    }
  }
  return catalog;
}

// products.json entries as checkout.products rows (used to seed the table).
function rowsFromCatalog(catalog) {
  return Object.entries(catalog).map(([uid, entry]) => ({
    uid,
    kind: entry.kind || 'product',
    sku: entry.sku ?? null,
    code: entry.code ?? null,
    name: entry.name,
    price_vnd: entry.price ?? null,
    discount_percent: entry.percent ?? null,
    discount_vnd: entry.amount ?? null,
  }));
}

function disabledStore(log) {
  log.info('NEON_DISABLED');
  const unavailable = async () => {
    throw new Error('neon-disabled');
  };
  return {
    enabled: false,
    order() {},
    event() {},
    loadCatalog: unavailable,
    recentOrders: unavailable,
    revenueToday: unavailable,
    async flushNow() {},
    async close() {},
    pending: () => 0,
  };
}

function createStore({
  url,
  outboxPath,
  schema = 'checkout',
  flushMs = 2000,
  maxBackoffMs = 60000,
  maxLines = 10000,
  log = console,
  pool: injectedPool,
} = {}) {
  if (!url && !injectedPool) return disabledStore(log);
  if (!SCHEMA_PATTERN.test(schema)) throw new Error('invalid schema name');
  const t = (table) => `${schema}.${table}`;

  let queue = [];
  let pool = injectedPool || null;
  let flushing = null;
  let delay = flushMs;
  let nextAttemptAt = 0;
  let readyLogged = false;

  function rewrite() {
    const tmp = `${outboxPath}.tmp`;
    fs.writeFileSync(tmp, queue.map((record) => `${JSON.stringify(record)}\n`).join(''));
    fs.renameSync(tmp, outboxPath);
  }

  // Startup: reload records a previous process persisted but never flushed, then
  // rewrite the file so a line cut off by a crash cannot swallow the next record.
  // An unwritable outbox only costs durability; it must not stop Node-RED.
  try {
    fs.mkdirSync(path.dirname(outboxPath), { recursive: true });
    if (fs.existsSync(outboxPath)) {
      for (const line of fs.readFileSync(outboxPath, 'utf8').split('\n')) {
        try {
          const record = JSON.parse(line);
          if (record && typeof record.id === 'string' && Object.hasOwn(INSERTS, record.kind)) queue.push(record);
        } catch {
          // skip malformed or partial lines
        }
      }
      trim();
      rewrite();
    }
  } catch (e) {
    log.warn(`NEON_OUTBOX_FAILED|code=${e.code || e.name}`);
  }

  // When the outbox is full, events go first: an order is never dropped while an
  // event is still queued.
  function trim() {
    let excess = queue.length - maxLines;
    if (excess <= 0) return;
    const dropped = excess;
    queue = queue.filter((record) => !(excess > 0 && record.kind === 'event' && excess-- > 0));
    if (queue.length > maxLines) queue = queue.slice(queue.length - maxLines);
    log.warn(`NEON_DROPPED|count=${dropped}`);
  }

  // Never throws: a failed disk write must not stop the log line, the Telegram
  // receipt or the dashboard update that called it. The record stays in memory.
  function enqueue(kind, data, at) {
    const record = { id: kind === 'order' ? orderUid(data) : crypto.randomUUID(), kind, at, data };
    queue.push(record);
    try {
      if (queue.length > maxLines) {
        trim();
        rewrite();
      } else {
        fs.appendFileSync(outboxPath, `${JSON.stringify(record)}\n`);
      }
    } catch (e) {
      log.warn(`NEON_OUTBOX_FAILED|code=${e.code || e.name}`);
    }
  }

  function getPool() {
    if (!pool) {
      const { Pool } = require('pg');
      // query_timeout and keepAlive stop a connection that died silently (laptop
      // asleep, Wi-Fi switch) from hanging every later flush.
      pool = new Pool({
        connectionString: toPgUrl(url),
        max: 2,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 30000,
        query_timeout: 15000,
        keepAlive: true,
      });
      // Without this listener an idle connection dropped by Neon crashes Node-RED.
      pool.on('error', (e) => log.warn(`NEON_RETRY|reason=${e.code || e.name}`));
    }
    return pool;
  }

  async function flushBatch() {
    const batch = queue.slice(0, 200);
    const flushed = new Set(batch);
    const dead = [];
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      for (const record of batch) {
        await client.query('SAVEPOINT r');
        try {
          await INSERTS[record.kind](client, record, t);
          await client.query('RELEASE SAVEPOINT r');
        } catch (e) {
          // Bad data (22xxx), a constraint violation (23xxx) or a malformed record
          // (TypeError) never succeeds on retry.
          if (!/^2[23]/.test(e.code || '') && !(e instanceof TypeError)) throw e;
          await client.query('ROLLBACK TO SAVEPOINT r');
          dead.push({ record, code: e.code });
        }
      }
      await client.query('COMMIT');
      client.release();
    } catch (e) {
      client.release(e);
      throw e;
    }
    // Remove by identity: overflow may have dropped records during the flush.
    queue = queue.filter((record) => !flushed.has(record));
    for (const { record, code } of dead) {
      log.warn(`NEON_DEADLETTER|kind=${record.kind}|code=${code}`);
      try {
        fs.appendFileSync(`${outboxPath}.dead`, `${JSON.stringify(record)}\n`);
      } catch (e) {
        log.warn(`NEON_OUTBOX_FAILED|code=${e.code || e.name}`);
      }
    }
    try {
      rewrite();
    } catch (e) {
      log.warn(`NEON_OUTBOX_FAILED|code=${e.code || e.name}`);
    }
    return queue.length > 0;
  }

  async function flush() {
    if (!queue.length) return;
    try {
      // Keep going while records remain, so flushNow() covers a backlog of more than one batch.
      while (await flushBatch());
      delay = flushMs;
      nextAttemptAt = 0;
      if (!readyLogged) {
        readyLogged = true;
        log.info('NEON_READY');
      }
    } catch (e) {
      // Connection or timeout: keep the records and back off. Never log the URL or rows.
      delay = Math.min(delay * 2, maxBackoffMs);
      nextAttemptAt = Date.now() + delay;
      log.warn(`NEON_RETRY|reason=${e.code || e.name}`);
    }
  }

  function run() {
    if (!flushing) flushing = flush().finally(() => { flushing = null; });
    return flushing;
  }

  // A flush already running may have started before the caller's record was
  // queued, so flushNow() waits for it and then flushes again.
  function flushNow() {
    return flushing ? flushing.then(run) : run();
  }

  const timer = setInterval(() => {
    if (Date.now() >= nextAttemptAt) run();
  }, flushMs);
  timer.unref();

  return {
    enabled: true,
    order: (order, at) => enqueue('order', order, at),
    event: (line, at) => enqueue('event', line, at),
    async loadCatalog() {
      const { rows } = await getPool().query(
        `SELECT uid, kind, sku, code, name, price_vnd, discount_percent, discount_vnd FROM ${t('products')} WHERE active ORDER BY uid`,
      );
      return catalogFromRows(rows);
    },
    // Newest first, in the shape core.orderRow() expects.
    async recentOrders(deviceId, limit = 10) {
      const { rows } = await getPool().query(
        `SELECT order_id, created_at, total_qty, total_vnd FROM ${t('orders')} WHERE device_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [deviceId, limit],
      );
      return rows.map((row) => ({
        orderId: row.order_id,
        ts: new Date(row.created_at).toISOString(),
        totalQty: row.total_qty,
        total: row.total_vnd,
      }));
    },
    // "Today" is the calendar day in Vietnam, as in core.revenueToday().
    async revenueToday(deviceId, nowIso) {
      const { rows } = await getPool().query(
        `SELECT count(*)::int AS count, coalesce(sum(total_vnd), 0)::bigint AS total FROM ${t('orders')}
         WHERE device_id = $1
           AND (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ($2::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`,
        [deviceId, nowIso],
      );
      return { count: rows[0].count, total: Number(rows[0].total) };
    },
    flushNow,
    async close() {
      clearInterval(timer);
      await flushNow();
      if (pool && !injectedPool) await pool.end();
    },
    pending: () => queue.length,
  };
}

// One parameterised insert per record kind; values are never interpolated.
const INSERTS = {
  async order(client, record, t) {
    const o = record.data;
    await client.query(
      `INSERT INTO ${t('orders')} (order_uid, order_id, device_id, total_qty, subtotal_vnd, discount_vnd, voucher_code, total_vnd, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (order_uid) DO NOTHING`,
      [record.id, o.orderId, o.deviceId, o.totalQty, o.subtotal ?? o.total, o.discount ?? 0, o.voucherCode ?? null, o.total, o.ts],
    );
    for (const item of o.items) {
      await client.query(
        `INSERT INTO ${t('order_items')} (order_uid, sku, name, qty, unit_price_vnd) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [record.id, item.sku, item.name, item.qty, item.price],
      );
    }
  },
  async event(client, record, t) {
    const { ts, deviceId, event, ...fields } = record.data;
    await client.query(
      `INSERT INTO ${t('events')} (event_id, time, device_id, event, detail) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [record.id, ts || record.at, deviceId, event, JSON.stringify(fields)],
    );
  },
};

module.exports = { createStore, catalogFromRows, rowsFromCatalog, toPgUrl, orderUid };
