'use strict';
// Asynchronous Neon writer. Every record is appended to a durable JSONL outbox
// before it is queued, then flushed in batches by a timer. Callers never await
// the database, so checkout keeps working while Neon is asleep or unreachable.
// Records hold only runtime log fields and device telemetry; never put a
// credential, MAC or key into them, because they are stored permanently.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function toPgUrl(url) {
  // pg treats sslmode=require as verify-full and warns; spell it out instead.
  return url.replace('sslmode=require', 'sslmode=verify-full');
}

function createWriter({url, outboxPath, flushMs = 2000, maxBackoffMs = Number(process.env.DB_WRITER_MAX_BACKOFF_MS) || 60000, maxLines = 10000, log = console} = {}) {
  if (!url) {
    log.info('DB_WRITER_DISABLED');
    return {order() {}, tagReads() {}, statusBeat() {}, deviceEvent() {}, async flushNow() {}, async close() {}, pending: () => 0};
  }
  fs.mkdirSync(path.dirname(outboxPath), {recursive: true});
  let queue = [], pool = null, flushing = null, delay = flushMs, nextAttemptAt = 0, readyLogged = false;

  // Startup: reload records a previous process persisted but never flushed.
  if (fs.existsSync(outboxPath)) {
    for (const line of fs.readFileSync(outboxPath, 'utf8').split('\n')) {
      try {
        const r = JSON.parse(line);
        if (r && typeof r.id === 'string' && Object.hasOwn(INSERTS, r.kind)) queue.push(r);
      } catch { /* skip malformed or partial lines */ }
    }
  }

  function rewrite() {
    const tmp = outboxPath + '.tmp';
    fs.writeFileSync(tmp, queue.map(r => JSON.stringify(r) + '\n').join(''));
    fs.renameSync(tmp, outboxPath);
  }

  function enqueue(kind, data, at) {
    const record = {id: crypto.randomUUID(), kind, at, data};
    fs.appendFileSync(outboxPath, JSON.stringify(record) + '\n');
    queue.push(record);
    if (queue.length > maxLines) {
      const dropped = queue.length - maxLines;
      queue = queue.slice(dropped);
      rewrite();
      log.warn(`DB_WRITER_DROPPED|count=${dropped}`);
    }
  }

  function getPool() {
    if (!pool) {
      const {Pool} = require('pg');
      pool = new Pool({connectionString: toPgUrl(url), max: 2, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000});
      // Without this listener an idle connection dropped by Neon crashes Node-RED.
      pool.on('error', e => log.warn(`DB_WRITER_RETRY|reason=${e.code || e.name}`));
    }
    return pool;
  }

  async function flushBatch() {
    const batch = queue.slice(0, 200), flushed = new Set(batch), dead = [];
    const c = await getPool().connect();
    try {
      await c.query('BEGIN');
      for (const r of batch) {
        await c.query('SAVEPOINT r');
        try {
          await INSERTS[r.kind](c, r, log);
          await c.query('RELEASE SAVEPOINT r');
        } catch (e) {
          // Bad data (22xxx) or a constraint violation (23xxx) never succeeds on retry.
          if (!/^2[23]/.test(e.code || '')) throw e;
          await c.query('ROLLBACK TO SAVEPOINT r');
          dead.push({r, code: e.code});
        }
      }
      await c.query('COMMIT');
      c.release();
    } catch (e) {
      c.release(e);
      throw e;
    }
    for (const {r, code} of dead) {
      fs.appendFileSync(outboxPath + '.dead', JSON.stringify(r) + '\n');
      log.warn(`DB_WRITER_DEADLETTER|kind=${r.kind}|code=${code}`);
    }
    // Remove by identity: overflow may have dropped records during the flush.
    queue = queue.filter(r => !flushed.has(r));
    rewrite();
  }

  async function flush() {
    if (!queue.length) return;
    try {
      await flushBatch();
      delay = flushMs;
      nextAttemptAt = 0;
      if (!readyLogged) { readyLogged = true; log.info('DB_WRITER_READY'); }
    } catch (e) {
      // Connection or timeout: keep the records and back off. Never log the URL or rows.
      delay = Math.min(delay * 2, maxBackoffMs);
      nextAttemptAt = Date.now() + delay;
      log.warn(`DB_WRITER_RETRY|reason=${e.code || e.name}`);
    }
  }

  function run() {
    if (!flushing) flushing = flush().finally(() => { flushing = null; });
    return flushing;
  }

  const timer = setInterval(() => { if (Date.now() >= nextAttemptAt) run(); }, flushMs);
  timer.unref();

  return {
    order: (order, at) => enqueue('order', order, at),
    tagReads: (event, at) => enqueue('tag_reads', event, at),
    statusBeat: (status, at) => enqueue('heartbeat', status, at),
    deviceEvent: (entry, at) => enqueue('event', entry, at),
    flushNow: run,
    async close() {
      clearInterval(timer);
      await run();
      if (pool) await pool.end();
    },
    pending: () => queue.length,
  };
}

// One parameterised insert set per record kind; values are never interpolated.
const INSERTS = {
  async order(c, r, log) {
    const o = r.data;
    // Orders reference devices; register an unseeded device instead of dead-lettering it.
    await c.query('INSERT INTO devices (device_id) VALUES ($1) ON CONFLICT DO NOTHING', [o.deviceId]);
    const res = await c.query(
      'INSERT INTO orders (order_uid, order_id, device_id, session_id, mode, total_qty, total_vnd, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (order_uid) DO NOTHING RETURNING order_uid',
      [r.id, o.orderId, o.deviceId, o.sessionId ?? null, o.mode, o.totalQty, o.total, o.ts]);
    if (!res.rowCount) log.warn(`DB_WRITER_ORDER_CONFLICT|order_id=${o.orderId}`);
    for (const i of o.items) {
      await c.query('INSERT INTO order_items (order_uid, sku, name, qty, unit_price_vnd) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
        [r.id, i.sku, i.name, i.qty, i.price]);
    }
  },
  async tag_reads(c, r) {
    const d = r.data;
    for (const {epc, known} of d.epcs) {
      await c.query('INSERT INTO tag_reads (time, device_ts, device_id, session_id, cycle, epc, known) VALUES ($1, to_timestamp($2), $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING',
        [r.at, d.ts, d.deviceId, d.sessionId, d.cycle, epc, known]);
    }
  },
  async heartbeat(c, r) {
    const d = r.data;
    await c.query('INSERT INTO device_heartbeat (time, device_id, boot_id, connection_id, rssi, uptime_s, fw) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING',
      [r.at, d.deviceId, d.bootId, d.connectionId, d.rssi, d.uptimeS, d.fw]);
  },
  async event(c, r) {
    const d = r.data;
    await c.query('INSERT INTO device_events (time, event_id, device_id, event, detail) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
      [r.at, r.id, d.deviceId, d.event, JSON.stringify(d.fields || {})]);
  },
};

module.exports = {createWriter, toPgUrl};
