-- Smart Checkout database on Neon PostgreSQL. Every table lives in the
-- `checkout` schema so the project never touches other tables in the same
-- database. The file is idempotent: db/setup.mjs (npm run db:setup) runs it on every setup.

CREATE SCHEMA IF NOT EXISTS checkout;

-- Product DB: one row per RFID card. A card is a product, the manager card that
-- clears the cart, or a voucher (a percentage or a fixed amount off).
CREATE TABLE IF NOT EXISTS checkout.products (
  uid              text PRIMARY KEY CHECK (uid ~ '^[0-9A-F]{8,14}$'),
  kind             text NOT NULL CHECK (kind IN ('product', 'manager', 'voucher')),
  sku              text UNIQUE,
  code             text UNIQUE,
  name             text NOT NULL,
  price_vnd        integer CHECK (price_vnd >= 0),
  discount_percent integer CHECK (discount_percent BETWEEN 1 AND 100),
  discount_vnd     integer CHECK (discount_vnd > 0),
  active           boolean NOT NULL DEFAULT true,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'product' OR (sku IS NOT NULL AND price_vnd IS NOT NULL)),
  CHECK (kind <> 'voucher' OR (code IS NOT NULL AND (discount_percent IS NOT NULL) <> (discount_vnd IS NOT NULL)))
);

-- order_uid is the outbox record id, so a retried write cannot duplicate an order.
CREATE TABLE IF NOT EXISTS checkout.orders (
  order_uid    uuid PRIMARY KEY,
  order_id     text NOT NULL,
  device_id    text NOT NULL,
  total_qty    integer NOT NULL CHECK (total_qty > 0),
  subtotal_vnd integer NOT NULL CHECK (subtotal_vnd >= 0),
  discount_vnd integer NOT NULL DEFAULT 0 CHECK (discount_vnd >= 0),
  voucher_code text,
  total_vnd    integer NOT NULL CHECK (total_vnd >= 0),
  created_at   timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_device_time ON checkout.orders (device_id, created_at DESC);

CREATE TABLE IF NOT EXISTS checkout.order_items (
  order_uid      uuid NOT NULL REFERENCES checkout.orders (order_uid) ON DELETE CASCADE,
  sku            text NOT NULL,
  name           text NOT NULL,
  qty            integer NOT NULL CHECK (qty > 0),
  unit_price_vnd integer NOT NULL CHECK (unit_price_vnd >= 0),
  PRIMARY KEY (order_uid, sku)
);

-- Same lines as /data/logs/events.jsonl: scans, alerts, checkouts, commands.
CREATE TABLE IF NOT EXISTS checkout.events (
  event_id  uuid PRIMARY KEY,
  time      timestamptz NOT NULL,
  device_id text NOT NULL,
  event     text NOT NULL,
  detail    jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS events_time ON checkout.events (time DESC);
