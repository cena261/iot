// Prints idempotent seed SQL for products, RFID tags and the configured device.
// Usage: node scripts/db-seed.mjs | scripts/db.sh psql
import { readFileSync } from 'node:fs';

const dataDir = new URL('../middleware/node-red/data/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('catalog.json', dataDir), 'utf8'));
const registry = JSON.parse(readFileSync(new URL('tag-registry.json', dataDir), 'utf8'));
const deviceId = process.env.DEVICE_ID || 'checkout01';

const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const int = (n) => {
  if (!Number.isSafeInteger(n)) throw new Error(`not an integer: ${n}`);
  return String(n);
};

const lines = [];
for (const [sku, { name, price }] of Object.entries(catalog)) {
  lines.push(`INSERT INTO products (sku, name, price_vnd) VALUES (${q(sku)}, ${q(name)}, ${int(price)}) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, price_vnd = EXCLUDED.price_vnd;`);
}
for (const [epc, sku] of Object.entries(registry)) {
  lines.push(`INSERT INTO rfid_tags (epc, sku) VALUES (${q(epc)}, ${q(sku)}) ON CONFLICT (epc) DO UPDATE SET sku = EXCLUDED.sku;`);
}
lines.push(`INSERT INTO devices (device_id) VALUES (${q(deviceId)}) ON CONFLICT DO NOTHING;`);
process.stdout.write(lines.join('\n') + '\n');
