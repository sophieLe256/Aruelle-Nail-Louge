import { NextResponse } from "next/server";
import {
  adminResponse, adminSecret, isAdmin,
} from "@/lib/admin-server";
import {
  isSameOriginAdminRequest, issueAdminSession, matchesAdminKey, serializeAdminCookie,
} from "@/lib/admin-session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!adminSecret()) return adminResponse({ error: "Admin access is not configured." }, 503);
  return adminResponse({ authenticated: await isAdmin(request) });
}

export async function POST(request: Request) {
  if (!isSameOriginAdminRequest(request)) return adminResponse({ error: "Forbidden." }, 403);
  const secret = adminSecret();
  if (!secret) return adminResponse({ error: "Admin access is not configured." }, 503);
  const body = await request.json().catch(() => null) as { accessKey?: unknown } | null;
  if (typeof body?.accessKey !== "string" || !await matchesAdminKey(secret, body.accessKey.trim())) {
    return adminResponse({ error: "Incorrect access key." }, 401);
  }
  return NextResponse.json({ authenticated: true }, { headers: {
    "Cache-Control": "no-store",
    "Set-Cookie": serializeAdminCookie(await issueAdminSession(secret)),
  } });
}

export async function DELETE(request: Request) {
  if (!isSameOriginAdminRequest(request)) return adminResponse({ error: "Forbidden." }, 403);
  return NextResponse.json({ authenticated: false }, { headers: {
    "Cache-Control": "no-store",
    "Set-Cookie": serializeAdminCookie(""),
  } });
}
