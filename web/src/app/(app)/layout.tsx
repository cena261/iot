import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MobileNav, Sidebar } from "@/components/shell/sidebar";
import { SESSION_COOKIE, verifySession } from "@/lib/session-cookie";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Checked again next to the data, so the proxy is not the only gate.
  const user = await verifySession(process.env.WEB_SESSION_SECRET, (await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) redirect("/login");
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav />
        <main id="main" className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
