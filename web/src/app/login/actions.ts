"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, SESSION_COOKIE } from "@/lib/session-cookie";

export type LoginState = { error: string | null };

// Same login as the Node-RED Dashboard (DASHBOARD_USER / DASHBOARD_HASH).
export async function login(_state: LoginState, formData: FormData): Promise<LoginState> {
  const user = String(formData.get("user") ?? "");
  const password = String(formData.get("password") ?? "");
  const expectedUser = process.env.DASHBOARD_USER, hash = process.env.DASHBOARD_HASH, secret = process.env.WEB_SESSION_SECRET;
  if (!expectedUser || !hash || !secret || secret.length < 64) {
    console.warn("WEB_CONFIG_MISSING|key=DASHBOARD_USER/DASHBOARD_HASH/WEB_SESSION_SECRET");
    return { error: "Sai tài khoản hoặc mật khẩu" };
  }
  // bcrypt always runs, so response time does not reveal whether the user name exists.
  const passwordOk = await bcrypt.compare(password, hash);
  if (!passwordOk || user !== expectedUser) return { error: "Sai tài khoản hoặc mật khẩu" };
  (await cookies()).set(SESSION_COOKIE, await createSession(secret, user), { httpOnly: true, sameSite: "strict", path: "/" });
  redirect("/");
}
