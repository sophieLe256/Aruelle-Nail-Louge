import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { adminCookie, checkAdminSession, validAdminKey } from "@/lib/admin-session";

export function adminSecret() {
  const secret = (env as typeof env & { AURELLE_ADMIN_KEY?: string }).AURELLE_ADMIN_KEY;
  return validAdminKey(secret) ? secret : undefined;
}

export async function isAdmin(request: Request) {
  const secret = adminSecret();
  const cookie = request.headers.get("cookie")?.split(";")
    .map((entry) => entry.trim()).find((entry) => entry.startsWith(`${adminCookie}=`));
  return Boolean(secret && cookie && await checkAdminSession(secret, cookie.slice(adminCookie.length + 1)));
}

export function adminResponse(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
