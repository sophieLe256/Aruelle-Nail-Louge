import { and, eq, isNull, ne, notInArray, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { calculateAvailableTimeSlots, getAvailableTimeSlots, isPastBookingDate } from "@/lib/booking-rules";
import { hashManagementToken } from "@/lib/management-token";

const CUSTOMER_EDITABLE_STATUSES = ["requested", "confirmed"];

async function findManagedBooking(code: string, token: string) {
  if (!code || token.length < 32) return null;
  const tokenHash = await hashManagementToken(token);
  const [booking] = await getDb().select().from(bookings).where(and(
    eq(bookings.confirmationCode, code),
    or(eq(bookings.managementTokenHash, tokenHash), eq(bookings.confirmationManagementTokenHash, tokenHash)),
  )).limit(1);
  return booking ?? null;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const booking = await findManagedBooking(
      url.searchParams.get("code")?.trim() || "",
      url.searchParams.get("token") || "",
    );
    if (!booking) return NextResponse.json({ error: "This appointment link is invalid or expired." }, { status: 404 });

    return NextResponse.json({ appointment: publicAppointment(booking) });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to load this appointment." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json() as Record<string, string>;
    const booking = await findManagedBooking(body.confirmationCode?.trim() || "", body.token || "");
    if (!booking) return NextResponse.json({ error: "This appointment link is invalid or expired." }, { status: 404 });
    if (!CUSTOMER_EDITABLE_STATUSES.includes(booking.status)) {
      return NextResponse.json({ error: "This appointment can no longer be changed online." }, { status: 409 });
    }

    const unchanged = and(eq(bookings.id, booking.id), eq(bookings.status, booking.status),
      booking.updatedAt === null ? isNull(bookings.updatedAt) : eq(bookings.updatedAt, booking.updatedAt));

    if (body.action === "cancel") {
      const [saved] = await getDb().update(bookings).set({ status: "cancelled", updatedAt: new Date().toISOString() })
        .where(unchanged).returning();
      if (!saved) return NextResponse.json({ error: "The appointment changed. Refresh and try again." }, { status: 409 });
      return NextResponse.json({ appointment: publicAppointment(saved) });
    }

    if (body.action !== "reschedule") {
      return NextResponse.json({ error: "Please choose cancel or reschedule." }, { status: 400 });
    }
    const appointmentDate = body.appointmentDate?.trim();
    const appointmentTime = body.appointmentTime?.trim();
    if (!appointmentDate || isPastBookingDate(appointmentDate)) {
      return NextResponse.json({ error: "Please choose a future date." }, { status: 400 });
    }
    if (!appointmentTime || !getAvailableTimeSlots(appointmentDate).includes(appointmentTime)) {
      return NextResponse.json({ error: "Please choose a time during salon hours." }, { status: 400 });
    }

    const existingBookings = await getDb()
      .select({ service: bookings.service, appointmentTime: bookings.appointmentTime, technician: bookings.technician })
      .from(bookings)
      .where(and(
        eq(bookings.appointmentDate, appointmentDate),
        ne(bookings.id, booking.id),
        notInArray(bookings.status, ["cancelled", "no-show"]),
      ));
    const availableTimes = calculateAvailableTimeSlots(
      appointmentDate, booking.service, booking.technician || "No preference", existingBookings,
    );
    if (!availableTimes.includes(appointmentTime)) {
      return NextResponse.json({ error: "That time is no longer available. Please choose another." }, { status: 409 });
    }

    const updated = {
      ...booking,
      appointmentDate,
      appointmentTime,
      status: "requested",
      updatedAt: new Date().toISOString(),
    };
    const [saved] = await getDb().update(bookings).set({
      appointmentDate, appointmentTime, status: "requested", updatedAt: updated.updatedAt,
    }).where(unchanged).returning();
    if (!saved) return NextResponse.json({ error: "The appointment changed. Refresh and try again." }, { status: 409 });
    return NextResponse.json({ appointment: publicAppointment(saved) });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to update this appointment." }, { status: 500 });
  }
}

function publicAppointment(booking: typeof bookings.$inferSelect) {
  return {
    confirmationCode: booking.confirmationCode,
    service: booking.service,
    appointmentDate: booking.appointmentDate,
    appointmentTime: booking.appointmentTime,
    technician: booking.technician,
    firstName: booking.firstName,
    status: booking.status,
  };
}
