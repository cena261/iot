import "server-only";
import { db } from "./db";

// Every query reads one analysis view (db/migrations/002_views.sql) with $n
// parameters; pg returns bigint/numeric as strings, so values go through Number().
async function rows<T>(sql: string, params: unknown[], map: (row: Record<string, unknown>) => T): Promise<T[]> {
  const result = await db().query(sql, params);
  return result.rows.map(map);
}
const num = (value: unknown) => Number(value ?? 0);
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));

export type RevenuePoint = { bucket: string; orders: number; revenueVnd: number; items: number };
export function revenueHourly(hours = 48) {
  return rows<RevenuePoint>(
    "SELECT bucket, orders, revenue_vnd, items FROM v_revenue_hourly WHERE bucket >= now() - make_interval(hours => $1) ORDER BY bucket",
    [hours],
    (r) => ({ bucket: iso(r.bucket), orders: num(r.orders), revenueVnd: num(r.revenue_vnd), items: num(r.items) }),
  );
}

export type ProductTotal = { sku: string; name: string; qty: number; revenueVnd: number };
export function topProducts(limit = 10) {
  return rows<ProductTotal>(
    "SELECT sku, name, qty, revenue_vnd FROM v_top_products ORDER BY qty DESC, sku LIMIT $1",
    [limit],
    (r) => ({ sku: String(r.sku), name: String(r.name), qty: num(r.qty), revenueVnd: num(r.revenue_vnd) }),
  );
}

export type BasketDay = { day: string; orders: number; avgItems: number; avgLines: number; avgTotalVnd: number };
export function basketStats(days = 14) {
  return rows<BasketDay>(
    "SELECT day::text AS day, orders, avg_items, avg_lines, avg_total_vnd FROM v_basket_stats WHERE day > (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - $1::int ORDER BY day",
    [days],
    (r) => ({ day: String(r.day), orders: num(r.orders), avgItems: num(r.avg_items), avgLines: num(r.avg_lines), avgTotalVnd: num(r.avg_total_vnd) }),
  );
}

export type CheckoutDuration = { orderId: string; seconds: number };
export function checkoutDuration(limit = 50) {
  return rows<CheckoutDuration>(
    "SELECT d.order_id, d.seconds FROM v_checkout_duration d JOIN orders o USING (order_uid) ORDER BY o.created_at DESC LIMIT $1",
    [limit],
    (r) => ({ orderId: String(r.order_id), seconds: num(r.seconds) }),
  );
}

export type HealthPoint = { bucket: string; deviceId: string; avgRssi: number; maxUptimeS: number; beats: number };
export function deviceHealth(hours = 6) {
  return rows<HealthPoint>(
    "SELECT bucket, device_id, avg_rssi, max_uptime_s, beats FROM v_device_health WHERE bucket >= now() - make_interval(hours => $1) ORDER BY bucket",
    [hours],
    (r) => ({ bucket: iso(r.bucket), deviceId: String(r.device_id), avgRssi: num(r.avg_rssi), maxUptimeS: num(r.max_uptime_s), beats: num(r.beats) }),
  );
}

export type UnknownEpcPoint = { bucket: string; deviceId: string; unknownReads: number; totalReads: number };
export function unknownEpc(hours = 48) {
  return rows<UnknownEpcPoint>(
    "SELECT bucket, device_id, unknown_reads, total_reads FROM v_unknown_epc WHERE bucket >= now() - make_interval(hours => $1) ORDER BY bucket",
    [hours],
    (r) => ({ bucket: iso(r.bucket), deviceId: String(r.device_id), unknownReads: num(r.unknown_reads), totalReads: num(r.total_reads) }),
  );
}

export type AuthEvent = { time: string; deviceId: string; event: string; reason: string | null };
export function authEvents(limit = 50) {
  return rows<AuthEvent>(
    "SELECT time, device_id, event, reason FROM v_auth_events ORDER BY time DESC LIMIT $1",
    [limit],
    (r) => ({ time: iso(r.time), deviceId: String(r.device_id), event: String(r.event), reason: r.reason == null ? null : String(r.reason) }),
  );
}

export type OrderLine = { sku: string; name: string; qty: number; unitPriceVnd: number };
export type RecentOrder = { orderId: string; createdAt: string; totalQty: number; totalVnd: number; items: OrderLine[] };
export function recentOrders(limit = 50) {
  return rows<RecentOrder>(
    `SELECT o.order_id, o.created_at, o.total_qty, o.total_vnd,
            COALESCE(json_agg(json_build_object('sku', i.sku, 'name', i.name, 'qty', i.qty, 'unitPriceVnd', i.unit_price_vnd) ORDER BY i.sku)
                     FILTER (WHERE i.sku IS NOT NULL), '[]') AS items
       FROM orders o LEFT JOIN order_items i ON i.order_uid = o.order_uid
      GROUP BY o.order_uid ORDER BY o.created_at DESC LIMIT $1`,
    [limit],
    (r) => ({ orderId: String(r.order_id), createdAt: iso(r.created_at), totalQty: num(r.total_qty), totalVnd: num(r.total_vnd), items: r.items as OrderLine[] }),
  );
}
