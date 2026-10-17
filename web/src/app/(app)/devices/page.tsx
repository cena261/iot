import { LineChart } from "@/components/arc/line-chart/line-chart";
import { MetricCard } from "@/components/arc/metric-card/metric-card";
import { NoData, Panel } from "@/components/panel";
import { PageHeader } from "@/components/shell/page-header";
import { formatDateTime, formatDayHour, formatHour } from "@/lib/format";
import { load } from "@/lib/load";
import { authEvents, deviceHealth } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DevicesPage() {
  const [health, auth] = await Promise.all([load(() => deviceHealth()), load(() => authEvents())]);
  const last = health.ok ? health.data.at(-1) : undefined;
  return (
    <>
      <PageHeader title="Thiết bị" subtitle={last ? `Lần cuối thấy ${last.deviceId}: khung 5 phút từ ${formatDateTime(last.bucket)}.` : "Chưa thấy thiết bị trong 6 giờ qua."} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <MetricCard label="Thời gian chạy" value={Math.round((last?.maxUptimeS ?? 0) / 60)} suffix=" phút" context="Từ lần khởi động gần nhất" />
        <MetricCard label="RSSI trung bình" value={Math.round(last?.avgRssi ?? 0)} suffix=" dBm" context="Khung 5 phút gần nhất" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="RSSI theo thời gian (6 giờ)">
          {!health.ok || !health.data.length ? <NoData failed={!health.ok} /> : (
            <LineChart label="RSSI" unit="dBm" categoryLabel="Thời điểm" series={[{ key: "rssi", label: "RSSI" }]}
              data={health.data.map((p) => ({ key: `${p.deviceId}-${p.bucket}`, label: formatDayHour(p.bucket), axisLabel: formatHour(p.bucket), values: { rssi: p.avgRssi } }))} />
          )}
        </Panel>
        <Panel title="Sự kiện xác thực">
          {!auth.ok || !auth.data.length ? <NoData failed={!auth.ok} /> : (
            <div className="max-h-[360px] overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-fg-3">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-4 font-medium">Thời gian</th>
                    <th className="py-2 pr-4 font-medium">Sự kiện</th>
                    <th className="py-2 font-medium">Lý do</th>
                  </tr>
                </thead>
                <tbody>
                  {auth.data.map((e, index) => (
                    <tr key={`${e.time}-${index}`} className="border-b border-line last:border-0">
                      <td className="num py-2 pr-4 text-fg-2">{formatDateTime(e.time)}</td>
                      <td className={`py-2 pr-4 font-medium ${e.event === "AUTH_FAIL" ? "text-bad" : "text-ok"}`}>{e.event}</td>
                      <td className="py-2 text-fg-2">{e.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
