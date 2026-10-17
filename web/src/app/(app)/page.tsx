import { LineChart } from "@/components/arc/line-chart/line-chart";
import { MetricCard } from "@/components/arc/metric-card/metric-card";
import { NoData, Panel } from "@/components/panel";
import { PageHeader } from "@/components/shell/page-header";
import { formatDayHour, formatHour, formatMoney, todayInVietnam } from "@/lib/format";
import { load } from "@/lib/load";
import { basketStats, checkoutDuration, revenueHourly } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const [revenue, baskets, durations] = await Promise.all([load(() => revenueHourly()), load(() => basketStats()), load(() => checkoutDuration())]);
  const today = baskets.ok ? baskets.data.find((d) => d.day === todayInVietnam()) : undefined;
  const ordersToday = today?.orders ?? 0;
  const revenueToday = Math.round(ordersToday * (today?.avgTotalVnd ?? 0));
  const avgSeconds = durations.ok && durations.data.length ? durations.data.reduce((sum, d) => sum + d.seconds, 0) / durations.data.length : 0;
  return (
    <>
      <PageHeader
        title="Tổng quan"
        subtitle={baskets.ok ? `Hôm nay: ${formatMoney(revenueToday)} từ ${ordersToday} đơn.` : "Không kết nối được cơ sở dữ liệu."}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Doanh thu hôm nay" value={revenueToday} suffix=" đ" context="Theo giờ Việt Nam" />
        <MetricCard label="Số đơn hôm nay" value={ordersToday} context="Đơn thanh toán thành công" />
        <MetricCard label="Số món TB/giỏ" value={Math.round((today?.avgItems ?? 0) * 10) / 10} context="Hôm nay" />
        <MetricCard label="Thời gian thanh toán TB" value={Math.round(avgSeconds * 10) / 10} suffix=" s" context="Từ lần đọc thẻ đầu tới tạo đơn, 50 đơn gần nhất" />
      </div>
      <Panel title="Doanh thu theo giờ (48 giờ)">
        {!revenue.ok || !revenue.data.length ? (
          <NoData failed={!revenue.ok} />
        ) : (
          <LineChart
            label="Doanh thu theo giờ"
            unit="đ"
            categoryLabel="Giờ"
            series={[{ key: "revenue", label: "Doanh thu", area: true }]}
            data={revenue.data.map((p) => ({ key: p.bucket, label: formatDayHour(p.bucket), axisLabel: formatHour(p.bucket), values: { revenue: p.revenueVnd } }))}
          />
        )}
      </Panel>
    </>
  );
}
