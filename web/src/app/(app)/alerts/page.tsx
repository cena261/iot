import { BarChart } from "@/components/arc/bar-chart/bar-chart";
import { NoData, Panel } from "@/components/panel";
import { PageHeader } from "@/components/shell/page-header";
import { formatDateTime, formatDayHour, formatHour } from "@/lib/format";
import { load } from "@/lib/load";
import { unknownEpc } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function AlertsPage() {
  const reads = await load(() => unknownEpc());
  const empty = !reads.ok || !reads.data.length;
  return (
    <>
      <PageHeader title="Cảnh báo" subtitle="Thẻ EPC không có trong hệ thống, theo giờ (48 giờ)." />
      <div className="grid gap-4">
        <Panel title="EPC lạ theo giờ">
          {empty ? <NoData failed={!reads.ok} /> : (
            <BarChart label="EPC lạ" period="48 giờ" unit="lần đọc" valueLabel="EPC lạ" categoryLabel="Giờ"
              data={reads.data.map((r) => ({ key: `${r.deviceId}-${r.bucket}`, label: formatDayHour(r.bucket), axisLabel: formatHour(r.bucket), value: r.unknownReads }))} />
          )}
        </Panel>
        <Panel title="Sự kiện gần nhất">
          {empty ? <NoData failed={!reads.ok} /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="text-fg-3">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-4 font-medium">Khung giờ</th>
                    <th className="py-2 pr-4 font-medium">Thiết bị</th>
                    <th className="py-2 pr-4 text-right font-medium">EPC lạ</th>
                    <th className="py-2 text-right font-medium">Tổng lượt đọc</th>
                  </tr>
                </thead>
                <tbody>
                  {[...reads.data].reverse().map((r) => (
                    <tr key={`${r.deviceId}-${r.bucket}`} className="border-b border-line last:border-0">
                      <td className="num py-2 pr-4 text-fg-2">{formatDateTime(r.bucket)}</td>
                      <td className="py-2 pr-4">{r.deviceId}</td>
                      <td className={`num py-2 pr-4 text-right ${r.unknownReads ? "font-medium text-bad" : ""}`}>{r.unknownReads}</td>
                      <td className="num py-2 text-right">{r.totalReads}</td>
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
