import { BarChart } from "@/components/arc/bar-chart/bar-chart";
import { DonutChart } from "@/components/arc/donut-chart/donut-chart";
import { NoData, Panel } from "@/components/panel";
import { PageHeader } from "@/components/shell/page-header";
import { load } from "@/lib/load";
import { topProducts } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const products = await load(() => topProducts());
  const empty = !products.ok || !products.data.length;
  return (
    <>
      <PageHeader title="Sản phẩm" subtitle="Số lượng bán và tỷ trọng doanh thu theo SKU, toàn thời gian." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Số lượng bán theo SKU">
          {empty ? <NoData failed={!products.ok} /> : (
            <BarChart label="Số lượng bán" period="Toàn thời gian" unit="chiếc" valueLabel="Đã bán" categoryLabel="Sản phẩm"
              data={products.data.map((p) => ({ key: p.sku, label: p.name, axisLabel: p.sku, value: p.qty }))} />
          )}
        </Panel>
        <Panel title="Tỷ trọng doanh thu">
          {empty ? <NoData failed={!products.ok} /> : (
            <DonutChart label="Tỷ trọng doanh thu" unit="đ" totalLabel="Doanh thu"
              data={products.data.map((p) => ({ key: p.sku, label: p.name, value: p.revenueVnd }))} />
          )}
        </Panel>
      </div>
    </>
  );
}
