import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  const { AURELLE_RELEASE } = env as typeof env & { AURELLE_RELEASE?: string };
  try {
    // Validate the full booking schema without returning or reading guest rows.
    await getDb().select().from(bookings).limit(0).all();
    return NextResponse.json({ ok: true, database: "ready", release: AURELLE_RELEASE ?? "local" }, { headers });
  } catch {
    return NextResponse.json({ ok: false, database: "unavailable" }, { status: 503, headers });
  }
}
