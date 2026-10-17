-- Analysis views read by the web app. Day boundaries use Vietnam time; time
-- buckets use server time. Callers apply ORDER BY.

CREATE VIEW v_revenue_hourly AS
SELECT time_bucket('1 hour', o.created_at) AS bucket,
       count(*)::bigint                    AS orders,
       sum(o.total_vnd)::bigint            AS revenue_vnd,
       sum(o.total_qty)::bigint            AS items
FROM orders o
GROUP BY 1;

CREATE VIEW v_top_products AS
SELECT i.sku,
       i.name,
       sum(i.qty)::bigint                    AS qty,
       sum(i.qty * i.unit_price_vnd)::bigint AS revenue_vnd
FROM order_items i
GROUP BY i.sku, i.name;

CREATE VIEW v_basket_stats AS
WITH per_order AS (
  SELECT o.order_uid,
         (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,
         o.total_qty,
         o.total_vnd,
         (SELECT count(*) FROM order_items i WHERE i.order_uid = o.order_uid) AS lines
  FROM orders o
)
SELECT day,
       count(*)::bigint            AS orders,
       avg(total_qty)::numeric     AS avg_items,
       avg(lines)::numeric         AS avg_lines,
       avg(total_vnd)::numeric     AS avg_total_vnd
FROM per_order
GROUP BY day;

CREATE VIEW v_checkout_duration AS
SELECT o.order_uid,
       o.order_id,
       extract(epoch FROM o.created_at - r.first_read)::numeric AS seconds
FROM orders o
JOIN LATERAL (
  SELECT min(t.time) AS first_read
  FROM tag_reads t
  WHERE t.session_id = o.session_id AND t.device_id = o.device_id
) r ON r.first_read IS NOT NULL;

CREATE VIEW v_device_health AS
SELECT time_bucket('5 minutes', h.time) AS bucket,
       h.device_id,
       avg(h.rssi)::numeric             AS avg_rssi,
       max(h.uptime_s)::integer         AS max_uptime_s,
       count(*)::bigint                 AS beats
FROM device_heartbeat h
GROUP BY 1, 2;

CREATE VIEW v_unknown_epc AS
SELECT time_bucket('1 hour', t.time)            AS bucket,
       t.device_id,
       count(*) FILTER (WHERE NOT t.known)::bigint AS unknown_reads,
       count(*)::bigint                         AS total_reads
FROM tag_reads t
GROUP BY 1, 2;

CREATE VIEW v_auth_events AS
SELECT e.time,
       e.device_id,
       e.event,
       e.detail->>'reason' AS reason
FROM device_events e
WHERE e.event IN ('AUTH_PASS', 'AUTH_FAIL');
