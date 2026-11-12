// Creates the checkout schema on Neon and seeds the Product DB from
// middleware/node-red/data/products.json. Safe to run again: tables are created
// only when missing, and existing cards are left as they are, so a price edited
// in Neon survives a re-run. Usage: npm run db:setup
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { rowsFromCatalog, toPgUrl } = require('../middleware/node-red/data/lib/neon-store.cjs');

const SCHEMA_SQL = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const CATALOG = JSON.parse(readFileSync(new URL('../middleware/node-red/data/products.json', import.meta.url), 'utf8'));

// Tests run the same schema under another name, so the live tables stay untouched.
export function schemaSql(schema = 'checkout') {
  if (!/^[a-z_][a-z0-9_]{0,30}$/.test(schema)) throw new Error('invalid schema name');
  return SCHEMA_SQL.replace(/\bcheckout\b(?=[.;\s])/g, schema);
}

// One transaction: a failure (e.g. a card moved to another UID but kept its sku)
// leaves the database as it was instead of half seeded.
export async function setupDatabase(client, options = {}) {
  await client.query('BEGIN');
  try {
    const result = await seed(client, options);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function seed(client, { schema = 'checkout', catalog = CATALOG }) {
  await client.query(schemaSql(schema));
  let seeded = 0;
  const existing = await client.query(`SELECT uid, kind FROM ${schema}.products`);
  const kinds = new Map(existing.rows.map((row) => [row.uid, row.kind]));
  for (const row of rowsFromCatalog(catalog)) {
    // An existing card is never overwritten, so a card whose kind changed in
    // products.json (e.g. a product turned into a voucher) needs a manual update.
    if (kinds.has(row.uid) && kinds.get(row.uid) !== row.kind) {
      console.warn(`DB_SETUP_KIND_MISMATCH|uid=${row.uid}|db=${kinds.get(row.uid)}|file=${row.kind}|`);
    }
    const result = await client.query(
      `INSERT INTO ${schema}.products (uid, kind, sku, code, name, price_vnd, discount_percent, discount_vnd)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (uid) DO NOTHING`,
      [row.uid, row.kind, row.sku, row.code, row.name, row.price_vnd, row.discount_percent, row.discount_vnd],
    );
    seeded += result.rowCount;
  }
  return { seeded };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.NEON_DATABASE_URL;
  if (!url) {
    console.error('NEON_DATABASE_URL missing in .env');
    process.exit(1);
  }
  const { Client } = require('pg');
  const client = new Client({ connectionString: toPgUrl(url) });
  try {
    await client.connect();
    const { seeded } = await setupDatabase(client);
    console.log(`DB_SETUP_OK|seeded=${seeded}|`);
  } catch (error) {
    // Never print the URL: report only the error code.
    console.error(`DB_SETUP_FAILED|reason=${error.code || error.name}|`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
