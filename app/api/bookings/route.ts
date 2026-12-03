import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, string>;
    const required = ["service", "appointmentDate", "appointmentTime", "firstName", "lastName", "email", "phone"];
    for (const key of required) {
      if (!body[key]?.trim()) return NextResponse.json({ error: `Please complete ${key}.` }, { status: 400 });
    }
    if (!/^\S+@\S+\.\S+$/.test(body.email)) {
      return NextResponse.json({ error: "Please enter a valid email." }, { status: 400 });
    }
    const code = `AU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await getDb().insert(bookings).values({
      confirmationCode: code, service: body.service, appointmentDate: body.appointmentDate,
      appointmentTime: body.appointmentTime, technician: body.technician || "No preference",
      firstName: body.firstName, lastName: body.lastName, email: body.email, phone: body.phone,
      notes: body.notes || null, createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ confirmationCode: code }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "We could not save your request. Please try again." }, { status: 500 });
  }
}
