import { env } from "cloudflare:workers";
import { and, eq, notInArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import {
  calculateAvailableTimeSlots,
  getAvailableTimeSlots,
  getService,
  isPastBookingDate,
  isValidTechnician,
} from "@/lib/booking-rules";
import { createManagementToken, hashManagementToken } from "@/lib/management-token";
import { sendBookingRequestReceipt } from "@/lib/booking-email";

import { FIRST_VISIT_OFFER } from "@/lib/first-visit-offer";

const REQUIRED_FIELDS = [
  "service", "appointmentDate", "appointmentTime", "firstName", "lastName", "email", "phone",
] as const;

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, string>;
    const technician = body.technician?.trim() || "No preference";
    const validationError = validateBookingRequest(body, technician);
    if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

    const existingBookings = await getDb()
      .select({ service: bookings.service, appointmentTime: bookings.appointmentTime, technician: bookings.technician })
      .from(bookings)
      .where(and(
        eq(bookings.appointmentDate, body.appointmentDate),
        notInArray(bookings.status, ["cancelled", "no-show"]),
      ));

    const availableTimes = calculateAvailableTimeSlots(
      body.appointmentDate, body.service, technician, existingBookings,
    );
    if (!availableTimes.includes(body.appointmentTime)) {
      return NextResponse.json(
        { error: "That time is no longer available. Please choose another time." },
        { status: 409 },
      );
    }

    const confirmationCode = `AU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const managementToken = createManagementToken();
    const managementTokenHash = await hashManagementToken(managementToken);
    const manageUrl = `/appointment/manage?code=${encodeURIComponent(confirmationCode)}&token=${encodeURIComponent(managementToken)}`;
    const email = body.email.trim().toLowerCase();
    const now = new Date().toISOString();

    await getDb().insert(bookings).values({
      confirmationCode,
      managementTokenHash,
      service: body.service,
      appointmentDate: body.appointmentDate,
      appointmentTime: body.appointmentTime,
      technician,
      firstName: body.firstName.trim(),
      lastName: body.lastName.trim(),
      email,
      phone: body.phone.trim(),
      notes: [
        body.offer === FIRST_VISIT_OFFER.code ? FIRST_VISIT_OFFER.bookingNote : "",
        body.notes?.trim(),
      ].filter(Boolean).join("\n") || null,
      createdAt: now,
      updatedAt: now,
    });

    const receiptAccepted = await sendBookingRequestReceipt(env as typeof env & {
      AURELLE_BOOKING_EMAIL_ORIGIN?: string;
      BOOKING_EMAIL_TEST_RECIPIENT?: string;
      RESEND_API_KEY?: string;
    }, {
      email, confirmationCode, manageUrl, technician,
      service: body.service,
      appointmentDate: body.appointmentDate,
      appointmentTime: body.appointmentTime,
    });

    return NextResponse.json({ confirmationCode, manageUrl, receiptAccepted }, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "We could not save your request. Please try again." }, { status: 500 });
  }
}

export function validateBookingRequest(body: Record<string, string>, technician: string) {
  for (const key of REQUIRED_FIELDS) {
    if (!body[key]?.trim()) return `Please complete ${key}.`;
  }
  if (!/^\S+@\S+\.\S+$/.test(body.email)) return "Please enter a valid email.";
  if (!getService(body.service)) return "Please select a valid service.";
  if (!isValidTechnician(technician)) return "Please select a valid technician.";
  if (isPastBookingDate(body.appointmentDate)) return "Please select a future appointment date.";
  if (!getAvailableTimeSlots(body.appointmentDate).includes(body.appointmentTime)) {
    return "Please select a time during salon hours.";
  }
  return null;
}
