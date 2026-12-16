import { env } from "cloudflare:workers";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { adminResponse, isAdmin } from "@/lib/admin-server";
import { isSameOriginAdminRequest } from "@/lib/admin-session";
import { EDITABLE_APPOINTMENT_STATUSES, isServiceAction, nextAppointmentStatus, STAFF_CALENDAR_STATUSES } from "@/lib/appointment-status";
import { sendBookingChangeNotice, sendBookingConfirmation, type PreviewEmailConfig } from "@/lib/booking-email";
import { calculateAvailableTimeSlots, getService, hasSlotStarted, isPastBookingDate, isValidTechnician, parseBookingDate, parseTime, salonToday } from "@/lib/booking-rules";
import { insertIfScheduleUnchanged, readSchedule, unchangedSchedule } from "@/lib/booking-schedule-store";
import { createManagementToken, hashManagementToken } from "@/lib/management-token";

export const dynamic = "force-dynamic";
const validCode = (code: unknown): code is string => typeof code === "string" && /^AU-[A-F0-9]{8}$/.test(code);

async function readEditOptions(code: string, date: string) {
  if (!validCode(code) || !parseBookingDate(date) || isPastBookingDate(date)) {
    return adminResponse({ error: "Choose a valid appointment and upcoming date." }, 400);
  }
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.confirmationCode, code)).limit(1);
  if (!booking) return adminResponse({ error: "Appointment not found." }, 404);
  if (!EDITABLE_APPOINTMENT_STATUSES.includes(booking.status) || hasSlotStarted(booking.appointmentDate, booking.appointmentTime)) {
    return adminResponse({ error: "This appointment can no longer be changed." }, 409);
  }
  const snapshot = await readSchedule(date, booking.id);
  return adminResponse({
    availableTimes: calculateAvailableTimeSlots(date, booking.service, booking.technician || "No preference", snapshot)
      .filter((time) => !hasSlotStarted(date, time) && (date !== booking.appointmentDate || time !== booking.appointmentTime)),
    updatedAt: booking.updatedAt,
  });
}

export async function GET(request: Request) {
  if (!await isAdmin(request)) return adminResponse({ error: "Sign in first." }, 401);
  const params = new URL(request.url).searchParams;
  if (params.has("edit")) {
    try {
      return await readEditOptions(params.get("edit") ?? "", params.get("date") ?? "");
    } catch {
      return adminResponse({ error: "Unable to check available times." }, 500);
    }
  }
  const start = params.get("start");
  const end = params.get("end");
  if (start !== null || end !== null) {
    const first = parseBookingDate(start ?? "");
    const last = parseBookingDate(end ?? "");
    if (!first || !last || last < first || last.getTime() - first.getTime() > 6 * 86_400_000) {
      return adminResponse({ error: "Select a valid date range of up to seven days." }, 400);
    }
  }
  try {
    const appointments = await getDb().select({
      confirmationCode: bookings.confirmationCode, service: bookings.service,
      firstName: bookings.firstName, lastName: bookings.lastName, technician: bookings.technician,
      appointmentDate: bookings.appointmentDate, appointmentTime: bookings.appointmentTime,
      status: bookings.status, updatedAt: bookings.updatedAt,
    }).from(bookings).where(and(
      inArray(bookings.status, STAFF_CALENDAR_STATUSES), gte(bookings.appointmentDate, start ?? salonToday()),
      end === null ? undefined : lte(bookings.appointmentDate, end),
    )).orderBy(asc(sql`CASE WHEN ${bookings.status} = 'requested' THEN 0 ELSE 1 END`),
      asc(bookings.appointmentDate), asc(bookings.id)).limit(501);
    return adminResponse({ appointments: appointments.slice(0, 500), limited: appointments.length > 500 });
  } catch {
    return adminResponse({ error: "Unable to load appointments." }, 500);
  }
}

export async function POST(request: Request) {
  if (!isSameOriginAdminRequest(request)) return adminResponse({ error: "Forbidden." }, 403);
  if (!await isAdmin(request)) return adminResponse({ error: "Sign in first." }, 401);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const read = (key: string) => typeof body?.[key] === "string" ? body[key].trim() : "";
  const service = read("service"), appointmentDate = read("appointmentDate"), appointmentTime = read("appointmentTime");
  const technician = read("technician"), firstName = read("firstName"), lastName = read("lastName");
  const phone = read("phone"), email = read("email").toLowerCase();
  if (!getService(service) || !parseBookingDate(appointmentDate) || hasSlotStarted(appointmentDate, appointmentTime) ||
      !isValidTechnician(technician) || technician === "No preference") {
    return adminResponse({ error: "Choose a service, a technician and an upcoming time." }, 400);
  }
  if (!firstName || !lastName || firstName.length > 80 || lastName.length > 80 ||
      !/^[+\d(). -]{7,32}$/.test(phone) || phone.replace(/\D/g, "").length < 7 ||
      (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))) {
    return adminResponse({ error: "Enter the guest’s name and a valid phone number. Email is optional." }, 400);
  }
  try {
    const snapshot = await readSchedule(appointmentDate);
    if (!calculateAvailableTimeSlots(appointmentDate, service, technician, snapshot).includes(appointmentTime)) {
      return adminResponse({ error: "That time is no longer available. Choose another time." }, 409);
    }
    const token = createManagementToken();
    const confirmationCode = `AU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    const booking = { confirmationCode, service, appointmentDate, appointmentTime, technician, firstName, lastName, email, phone, now };
    if (!await insertIfScheduleUnchanged({
      ...booking, managementTokenHash: await hashManagementToken(token), status: "confirmed", notes: "Booked by staff by phone.",
    }, snapshot)) {
      return adminResponse({ error: "Availability changed. Choose a time again." }, 409);
    }
    const emailAccepted = !!email && await sendBookingConfirmation(env as typeof env & PreviewEmailConfig, {
      ...booking, manageUrl: `/appointment/manage?code=${encodeURIComponent(confirmationCode)}&token=${encodeURIComponent(token)}`,
    }, now);
    return adminResponse({ confirmationCode, emailAccepted }, 201);
  } catch {
    return adminResponse({ error: "Unable to save the appointment. Refresh before trying again." }, 500);
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginAdminRequest(request)) return adminResponse({ error: "Forbidden." }, 403);
  if (!await isAdmin(request)) return adminResponse({ error: "Sign in first." }, 401);

  const body = await request.json().catch(() => null) as {
    confirmationCode?: unknown; updatedAt?: unknown; action?: unknown; appointmentDate?: unknown; appointmentTime?: unknown;
  } | null;
  if (!body || !validCode(body.confirmationCode) ||
      (body.updatedAt !== null &&
        (typeof body.updatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(body.updatedAt)))) {
    return adminResponse({ error: "Invalid appointment." }, 400);
  }
  const action = body.action ?? "confirm";
  const serviceAction = isServiceAction(action);
  if (!serviceAction && action !== "confirm" && action !== "cancel" && action !== "reschedule") {
    return adminResponse({ error: "Invalid appointment action." }, 400);
  }

  try {
    const db = getDb();
    const [booking] = await db.select().from(bookings)
      .where(eq(bookings.confirmationCode, body.confirmationCode)).limit(1);
    if (!booking) return adminResponse({ error: "Appointment not found." }, 404);
    if (serviceAction) {
      const status = nextAppointmentStatus(booking.status, action, {
        appointmentToday: booking.appointmentDate === salonToday(),
        slotStarted: hasSlotStarted(booking.appointmentDate, booking.appointmentTime),
      });
      if (!status || booking.updatedAt !== body.updatedAt) {
        return adminResponse({ error: "This status change is no longer available. Refresh the list." }, 409);
      }
      const updatedAt = new Date(Math.max(Date.now(), (Date.parse(booking.updatedAt ?? "") || 0) + 1)).toISOString();
      const [saved] = await db.update(bookings).set({ status, updatedAt }).where(and(
        eq(bookings.id, booking.id), eq(bookings.status, booking.status),
        booking.updatedAt === null ? isNull(bookings.updatedAt) : eq(bookings.updatedAt, booking.updatedAt),
      )).returning({ status: bookings.status });
      return saved ? adminResponse(saved) : adminResponse({ error: "The appointment changed. Refresh the list." }, 409);
    }
    if (action !== "confirm") {
      if (!EDITABLE_APPOINTMENT_STATUSES.includes(booking.status) || booking.updatedAt !== body.updatedAt ||
          hasSlotStarted(booking.appointmentDate, booking.appointmentTime)) {
        return adminResponse({ error: "This appointment changed or already started. Refresh the list." }, 409);
      }
      const unchanged = and(eq(bookings.id, booking.id), eq(bookings.status, booking.status),
        booking.updatedAt === null ? isNull(bookings.updatedAt) : eq(bookings.updatedAt, booking.updatedAt));
      const updatedAt = new Date(Math.max(Date.now(), (Date.parse(booking.updatedAt ?? "") || 0) + 1)).toISOString();
      const notice = { ...booking, technician: booking.technician || "No preference", revision: updatedAt };
      const emailConfig = env as typeof env & PreviewEmailConfig;
      const changed = () => adminResponse({ error: "This appointment or the available times changed. Refresh and try again." }, 409);
      if (action === "cancel") {
        const [saved] = await db.update(bookings).set({ status: "cancelled", updatedAt })
          .where(unchanged).returning({ confirmationCode: bookings.confirmationCode });
        if (!saved) return changed();
        const emailAccepted = await sendBookingChangeNotice(emailConfig, { ...notice, action });
        return adminResponse({ status: "cancelled", emailAccepted });
      }
      const { appointmentDate, appointmentTime } = body;
      if (typeof appointmentDate !== "string" || !parseBookingDate(appointmentDate) ||
          typeof appointmentTime !== "string" || parseTime(appointmentTime) === null ||
          hasSlotStarted(appointmentDate, appointmentTime) ||
          (appointmentDate === booking.appointmentDate && appointmentTime === booking.appointmentTime)) {
        return adminResponse({ error: "Choose a different upcoming date or time." }, 400);
      }
      const snapshot = await readSchedule(appointmentDate, booking.id);
      if (!calculateAvailableTimeSlots(appointmentDate, booking.service, booking.technician || "No preference", snapshot)
        .includes(appointmentTime)) {
        return adminResponse({ error: "That time is no longer available. Choose another time." }, 409);
      }
      const [saved] = await db.update(bookings).set({ appointmentDate, appointmentTime, updatedAt })
        .where(and(unchanged, unchangedSchedule(appointmentDate, snapshot, booking.id)))
        .returning({ confirmationCode: bookings.confirmationCode });
      if (!saved) return changed();
      const emailAccepted = await sendBookingChangeNotice(emailConfig, {
        ...notice, action, appointmentDate, appointmentTime,
        previousDate: booking.appointmentDate, previousTime: booking.appointmentTime,
      });
      return adminResponse({ status: booking.status, emailAccepted });
    }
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
    return adminResponse({ error: "Unable to update the appointment. Refresh to check its status." }, 500);
  }
}
