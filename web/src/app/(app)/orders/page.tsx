import { NoData, Panel } from "@/components/panel";
import { PageHeader } from "@/components/shell/page-header";
import { formatDateTime, formatMoney } from "@/lib/format";
import { load } from "@/lib/load";
import { recentOrders } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const orders = await load(() => recentOrders());
  return (
    <>
      <PageHeader title="Đơn hàng" subtitle="50 đơn gần nhất, thời gian theo giờ Việt Nam." />
      <Panel title="Danh sách đơn">
        {!orders.ok || !orders.data.length ? <NoData failed={!orders.ok} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-fg-3">
                <tr className="border-b border-line">
                  <th className="py-2 pr-4 font-medium">Mã đơn</th>
                  <th className="py-2 pr-4 font-medium">Thời gian</th>
                  <th className="py-2 pr-4 text-right font-medium">Số món</th>
                  <th className="py-2 pr-4 text-right font-medium">Tổng tiền</th>
                  <th className="py-2 font-medium">Chi tiết dòng hàng</th>
                </tr>
              </thead>
              <tbody>
                {orders.data.map((o) => (
                  <tr key={`${o.orderId}-${o.createdAt}`} className="border-b border-line align-top last:border-0">
                    <td className="py-2 pr-4 font-medium text-fg">{o.orderId}</td>
                    <td className="num py-2 pr-4 text-fg-2">{formatDateTime(o.createdAt)}</td>
                    <td className="num py-2 pr-4 text-right">{o.totalQty}</td>
                    <td className="num py-2 pr-4 text-right">{formatMoney(o.totalVnd)}</td>
                    <td className="py-2 text-fg-2">
                      <ul>{o.items.map((i) => <li key={i.sku}>{i.qty} × {i.name} ({formatMoney(i.unitPriceVnd)})</li>)}</ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
