import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "./lib/session-cookie";

// Every page except /login needs a valid session cookie.
export async function proxy(request: NextRequest) {
  const user = await verifySession(process.env.WEB_SESSION_SECRET, request.cookies.get(SESSION_COOKIE)?.value);
  if (user) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!login(?:/|$)|_next/).*)"],
};
