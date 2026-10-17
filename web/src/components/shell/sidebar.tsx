"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink, LayoutDashboard, Package, ReceiptText, Router, TriangleAlert } from "lucide-react";
import { CONTROL_URL, NAV, type NavItem } from "@/components/shell/nav";

const ICONS = { overview: LayoutDashboard, products: Package, orders: ReceiptText, devices: Router, alerts: TriangleAlert } as const;

function NavLinks({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname() ?? "/";
  const isActive = (item: NavItem) => (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href));
  return (
    <>
      {NAV.map((item) => {
        const Icon = ICONS[item.icon];
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={active ? "page" : undefined}
            className={`flex h-9 shrink-0 items-center gap-3 rounded-ctl px-3 text-sm transition-colors ${
              active ? "bg-accent-subtle font-medium text-fg" : "text-fg-2 hover:bg-surface-muted hover:text-fg"
            }`}
          >
            <Icon aria-hidden size={16} />
            <span className={compact ? "whitespace-nowrap" : "truncate"}>{item.label}</span>
          </Link>
        );
      })}
      <a
        href={CONTROL_URL}
        target="_blank"
        rel="noreferrer"
        className="flex h-9 shrink-0 items-center gap-3 rounded-ctl px-3 text-sm text-fg-2 hover:bg-surface-muted hover:text-fg"
      >
        <ExternalLink aria-hidden size={16} />
        <span className={compact ? "whitespace-nowrap" : "truncate"}>Điều khiển quầy (Node-RED)</span>
      </a>
    </>
  );
}

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-surface px-3 py-4 md:flex">
      <p className="px-3 font-heading text-sm font-semibold text-fg">Smart Checkout</p>
      <nav aria-label="Điều hướng chính" className="flex flex-col gap-0.5">
        <NavLinks />
      </nav>
    </aside>
  );
}

export function MobileNav() {
  return (
    <nav aria-label="Điều hướng chính" className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-4 py-2 md:hidden">
      <NavLinks compact />
    </nav>
  );
}
