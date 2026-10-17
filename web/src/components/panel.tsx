import type { ReactNode } from "react";
import { EmptyState } from "@/components/arc/empty-state/empty-state";

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-pnl border border-line bg-surface p-4 sm:p-5">
      <h2 className="mb-4 font-heading text-base font-semibold text-fg">{title}</h2>
      {children}
    </section>
  );
}

// Shown instead of a chart or table: never a stack trace.
export function NoData({ failed = false }: { failed?: boolean }) {
  return failed ? (
    <EmptyState title="Không kết nối được cơ sở dữ liệu" description="Neon có thể đang khởi động lại. Tải lại trang sau vài giây." />
  ) : (
    <EmptyState title="Chưa có dữ liệu" description="Dữ liệu sẽ xuất hiện sau lượt thanh toán đầu tiên." />
  );
}
