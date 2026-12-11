import { env } from "cloudflare:workers";
import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { adminResponse, isAdmin } from "@/lib/admin-server";
import { isSameOriginAdminRequest } from "@/lib/admin-session";
import { sendBookingConfirmation, type PreviewEmailConfig } from "@/lib/booking-email";
import { isPastBookingDate, salonToday } from "@/lib/booking-rules";
import { createManagementToken, hashManagementToken } from "@/lib/management-token";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!await isAdmin(request)) return adminResponse({ error: "Sign in first." }, 401);
  try {
    const appointments = await getDb().select({
      confirmationCode: bookings.confirmationCode, service: bookings.service,
      firstName: bookings.firstName, lastName: bookings.lastName, technician: bookings.technician,
      appointmentDate: bookings.appointmentDate, appointmentTime: bookings.appointmentTime,
      status: bookings.status, updatedAt: bookings.updatedAt,
    }).from(bookings).where(and(
      inArray(bookings.status, ["requested", "confirmed"]), gte(bookings.appointmentDate, salonToday()),
    )).orderBy(asc(sql`CASE WHEN ${bookings.status} = 'requested' THEN 0 ELSE 1 END`),
      asc(bookings.appointmentDate), asc(bookings.id)).limit(101);
    return adminResponse({ appointments: appointments.slice(0, 100), limited: appointments.length > 100 });
  } catch {
    return adminResponse({ error: "Unable to load appointments." }, 500);
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginAdminRequest(request)) return adminResponse({ error: "Forbidden." }, 403);
  if (!await isAdmin(request)) return adminResponse({ error: "Sign in first." }, 401);

  const body = await request.json().catch(() => null) as { confirmationCode?: unknown; updatedAt?: unknown } | null;
  if (typeof body?.confirmationCode !== "string" || !/^AU-[A-F0-9]{8}$/.test(body.confirmationCode) ||
      (body.updatedAt !== null &&
        (typeof body.updatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(body.updatedAt)))) {
    return adminResponse({ error: "Invalid appointment." }, 400);
  }

  try {
    const db = getDb();
    const [booking] = await db.select().from(bookings)
      .where(eq(bookings.confirmationCode, body.confirmationCode)).limit(1);
    if (!booking) return adminResponse({ error: "Appointment not found." }, 404);
    if (booking.status === "confirmed") return adminResponse({ alreadyConfirmed: true });
    if (booking.status !== "requested" || booking.updatedAt !== body.updatedAt || isPastBookingDate(booking.appointmentDate)) {
      return adminResponse({ error: "This request changed or is in the past. Refresh the list." }, 409);
    }
    const token = createManagementToken();
    const revision = new Date().toISOString();
    const [confirmed] = await db.update(bookings).set({
      status: "confirmed",
      updatedAt: revision,
      confirmationManagementTokenHash: await hashManagementToken(token),
    }).where(and(eq(bookings.id, booking.id), eq(bookings.status, "requested"),
      body.updatedAt === null ? isNull(bookings.updatedAt) : eq(bookings.updatedAt, body.updatedAt))).returning();
    if (!confirmed) return adminResponse({ error: "This request changed. Refresh the list." }, 409);

    const manageUrl = `/appointment/manage?code=${encodeURIComponent(confirmed.confirmationCode)}&token=${encodeURIComponent(token)}`;
    const emailAccepted = await sendBookingConfirmation(env as typeof env & PreviewEmailConfig, {
      ...confirmed, technician: confirmed.technician || "No preference", manageUrl,
    }, revision);
    return adminResponse({ emailAccepted });
  } catch {
    return adminResponse({ error: "Unable to confirm the appointment. Refresh to check its status." }, 500);
  }
}
