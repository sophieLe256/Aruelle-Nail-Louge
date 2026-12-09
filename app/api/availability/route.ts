import { and, eq, notInArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import {
  calculateAvailableTimeSlots,
  getAvailableTechniciansForTime,
  getService,
  isPastBookingDate,
  isValidTechnician,
} from "@/lib/booking-rules";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const appointmentDate = searchParams.get("date")?.trim() || "";
    const service = searchParams.get("service")?.trim() || "";
    const technician = searchParams.get("technician")?.trim() || "No preference";

    if (!appointmentDate || !service) {
      return NextResponse.json({ error: "Date and service are required." }, { status: 400 });
    }
    if (!getService(service)) {
      return NextResponse.json({ error: "Please select a valid service." }, { status: 400 });
    }
    if (!isValidTechnician(technician)) {
      return NextResponse.json({ error: "Please select a valid technician." }, { status: 400 });
    }
    if (isPastBookingDate(appointmentDate)) {
      return NextResponse.json({ error: "Please select a future appointment date." }, { status: 400 });
    }

    const existingBookings = await getDb()
      .select({
        service: bookings.service,
        appointmentTime: bookings.appointmentTime,
        technician: bookings.technician,
      })
      .from(bookings)
      .where(and(
        eq(bookings.appointmentDate, appointmentDate),
        notInArray(bookings.status, ["cancelled", "no-show"]),
      ));

    const availableTimes = calculateAvailableTimeSlots(
      appointmentDate,
      service,
      technician,
      existingBookings,
    );
    const availableTechniciansByTime = Object.fromEntries(
      availableTimes.map((time) => [
        time,
        getAvailableTechniciansForTime(service, time, existingBookings),
      ]),
    );

    return NextResponse.json({
      date: appointmentDate,
      service,
      technician,
      availableTimes,
      availableTechniciansByTime,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "We could not load available times. Please try again." },
      { status: 500 },
    );
  }
}
