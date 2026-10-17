CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE products (
  sku        text PRIMARY KEY,
  name       text NOT NULL,
  price_vnd  integer NOT NULL CHECK (price_vnd >= 0)
);
CREATE TABLE rfid_tags (
  epc  char(24) PRIMARY KEY CHECK (epc ~ '^[0-9A-F]{24}$'),
  sku  text NOT NULL REFERENCES products(sku)
);
CREATE TABLE devices (
  device_id   text PRIMARY KEY,
  location    text,
  enabled     boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE orders (
  order_uid   uuid PRIMARY KEY,
  order_id    text NOT NULL,
  device_id   text NOT NULL REFERENCES devices(device_id),
  session_id  text,
  mode        text NOT NULL,
  total_qty   integer NOT NULL,
  total_vnd   integer NOT NULL,
  created_at  timestamptz NOT NULL,
  UNIQUE (order_id, created_at)
);
CREATE TABLE order_items (
  order_uid       uuid NOT NULL REFERENCES orders(order_uid) ON DELETE CASCADE,
  sku             text NOT NULL,
  name            text NOT NULL,
  qty             integer NOT NULL CHECK (qty > 0),
  unit_price_vnd  integer NOT NULL,
  PRIMARY KEY (order_uid, sku)
);
CREATE TABLE tag_reads (
  time        timestamptz NOT NULL,          -- server receive time
  device_ts   timestamptz NOT NULL,          -- device NTP time, informational only
  device_id   text NOT NULL,
  session_id  text NOT NULL,
  cycle       smallint NOT NULL,
  epc         char(24) NOT NULL,
  known       boolean NOT NULL,
  UNIQUE (device_id, session_id, cycle, epc, time)
);
SELECT create_hypertable('tag_reads', 'time', chunk_time_interval => interval '7 days');
CREATE TABLE device_heartbeat (
  time           timestamptz NOT NULL,
  device_id      text NOT NULL,
  boot_id        text NOT NULL,
  connection_id  text NOT NULL,
  rssi           smallint NOT NULL,
  uptime_s       integer NOT NULL,
  fw             text NOT NULL,
  PRIMARY KEY (device_id, time)
);
SELECT create_hypertable('device_heartbeat', 'time', chunk_time_interval => interval '7 days');
CREATE TABLE device_events (
  time        timestamptz NOT NULL,
  event_id    uuid NOT NULL,
  device_id   text NOT NULL,
  event       text NOT NULL,
  detail      jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (event_id, time)
);
SELECT create_hypertable('device_events', 'time', chunk_time_interval => interval '7 days');
CREATE INDEX ON device_events (device_id, event, time DESC);
CREATE INDEX ON orders (created_at DESC);
