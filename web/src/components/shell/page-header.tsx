import type { ReactNode } from "react";

export function PageHeader({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-fg">{title}</h1>
      {subtitle ? <p className="mt-1 text-sm text-fg-2">{subtitle}</p> : null}
    </header>
  );
}
