'use strict';
// Device registry backed by the Neon devices table. Only an explicit
// enabled=false row blocks a device. Neon is queried only while a device was
// active in the last 10 minutes, so idle compute can stay asleep; when the
// database is unreachable the last known map applies, so auth never waits on it.
const ACTIVE_WINDOW_MS = 600000;

function createRegistry({url, refreshMs = 600000, log = console} = {}) {
  if (!url) return {isDisabled: () => false, touch() {}, async close() {}};
  let disabled = new Set(), lastTouch = 0, pool = null, timer = null;

  function getPool() {
    if (!pool) {
      const {Pool} = require('pg');
      pool = new Pool({connectionString: require('./db-writer.cjs').toPgUrl(url), max: 1, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000});
      // Without this listener an idle connection dropped by Neon crashes Node-RED.
      pool.on('error', e => log.warn(`DEVICE_REGISTRY_RETRY|reason=${e.code || e.name}`));
    }
    return pool;
  }

  async function refresh() {
    try {
      const {rows} = await getPool().query('SELECT device_id, enabled FROM devices');
      disabled = new Set(rows.filter(r => r.enabled === false).map(r => r.device_id));
    } catch (e) {
      log.warn(`DEVICE_REGISTRY_RETRY|reason=${e.code || e.name}`);
    }
  }

  refresh();
  timer = setInterval(() => { if (Date.now() - lastTouch < ACTIVE_WINDOW_MS) refresh(); }, refreshMs);
  timer.unref();

  return {
    isDisabled: deviceId => disabled.has(deviceId),
    touch() { lastTouch = Date.now(); },
    async close() {
      clearInterval(timer);
      if (pool) await pool.end();
    },
  };
}

module.exports = {createRegistry};
