import { and, eq, notInArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import {
  getAvailableTimeSlots,
  getBookingInterval,
  getService,
  intervalsOverlap,
  isPastBookingDate,
} from "@/lib/booking-rules";

const REQUIRED_FIELDS = [
  "service",
  "appointmentDate",
  "appointmentTime",
  "firstName",
  "lastName",
  "email",
  "phone",
] as const;

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, string>;
    const validationError = validateRequest(body);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const technician = body.technician?.trim() || "No preference";
    const requestedInterval = getBookingInterval(body.service, body.appointmentTime)!;

    if (technician !== "No preference") {
      const existingBookings = await getDb()
        .select({ service: bookings.service, appointmentTime: bookings.appointmentTime })
        .from(bookings)
        .where(and(
          eq(bookings.appointmentDate, body.appointmentDate),
          eq(bookings.technician, technician),
          notInArray(bookings.status, ["cancelled", "no-show"]),
        ));

      const hasConflict = existingBookings.some((booking) => {
        const existingInterval = getBookingInterval(booking.service, booking.appointmentTime);
        return existingInterval && intervalsOverlap(requestedInterval, existingInterval);
      });

      if (hasConflict) {
        return NextResponse.json(
          { error: `${technician} is unavailable at that time. Please choose another time or technician.` },
          { status: 409 },
        );
      }
    }

    const code = `AU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await getDb().insert(bookings).values({
      confirmationCode: code,
      service: body.service,
      appointmentDate: body.appointmentDate,
      appointmentTime: body.appointmentTime,
      technician,
      firstName: body.firstName.trim(),
      lastName: body.lastName.trim(),
      email: body.email.trim().toLowerCase(),
      phone: body.phone.trim(),
      notes: body.notes?.trim() || null,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ confirmationCode: code }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "We could not save your request. Please try again." },
      { status: 500 },
    );
  }
}

function validateRequest(body: Record<string, string>) {
  for (const key of REQUIRED_FIELDS) {
    if (!body[key]?.trim()) return `Please complete ${key}.`;
  }

  if (!/^\S+@\S+\.\S+$/.test(body.email)) return "Please enter a valid email.";
  if (!getService(body.service)) return "Please select a valid service.";
  if (isPastBookingDate(body.appointmentDate)) return "Please select a future appointment date.";

  const validTimes = getAvailableTimeSlots(body.appointmentDate);
  if (!validTimes.some((time) => time === body.appointmentTime)) {
    return "Please select a time during salon hours.";
  }

  return null;
}
