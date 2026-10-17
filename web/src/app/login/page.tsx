"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";

const initial: LoginState = { error: null };

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, initial);
  return (
    <main id="main" className="grid min-h-dvh place-items-center p-6">
      <form action={action} className="flex w-full max-w-sm flex-col gap-4 rounded-pnl border border-line bg-surface p-6">
        <div>
          <h1 className="font-heading text-xl font-semibold text-fg">Smart Checkout — Phân tích</h1>
          <p className="mt-1 text-sm text-fg-2">Đăng nhập bằng tài khoản dashboard Node-RED.</p>
        </div>
        <label className="flex flex-col gap-1 text-sm text-fg-2">
          Tài khoản
          <input name="user" autoComplete="username" required className="h-10 rounded-ctl border border-line bg-bg px-3 text-fg" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-fg-2">
          Mật khẩu
          <input name="password" type="password" autoComplete="current-password" required className="h-10 rounded-ctl border border-line bg-bg px-3 text-fg" />
        </label>
        {state.error ? <p role="alert" className="text-sm text-bad">{state.error}</p> : null}
        <button type="submit" disabled={pending} className="h-10 rounded-ctl bg-accent font-medium text-on-accent disabled:opacity-60">
          {pending ? "Đang đăng nhập…" : "Đăng nhập"}
        </button>
      </form>
    </main>
  );
}
