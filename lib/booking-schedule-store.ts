import { and, asc, eq, ne, notInArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";

export async function readSchedule(date: string, excludeId?: number) {
  return getDb().select({
    id: bookings.id, service: bookings.service, appointmentTime: bookings.appointmentTime, technician: bookings.technician,
  }).from(bookings).where(and(
    eq(bookings.appointmentDate, date), notInArray(bookings.status, ["cancelled", "no-show"]),
    excludeId === undefined ? undefined : ne(bookings.id, excludeId),
  )).orderBy(asc(bookings.id));
}

export function unchangedSchedule(date: string, snapshot: Awaited<ReturnType<typeof readSchedule>>, excludeId?: number) {
  const expected = JSON.stringify(snapshot.map((row) => [row.id, row.service, row.appointmentTime, row.technician]));
  // Evaluate in the write statement so two requests cannot both commit on the same availability snapshot.
  return sql`(SELECT json_group_array(json_array(id, service, appointment_time, technician))
    FROM (SELECT id, service, appointment_time, technician FROM bookings
      WHERE appointment_date = ${date} AND status NOT IN ('cancelled', 'no-show')
        ${excludeId === undefined ? sql`` : sql`AND id <> ${excludeId}`}
      ORDER BY id)) = ${expected}`;
}

export async function insertIfScheduleUnchanged(
  input: {
    confirmationCode: string; managementTokenHash: string; service: string; appointmentDate: string;
    appointmentTime: string; technician: string; firstName: string; lastName: string;
    email: string; phone: string; notes?: string | null; status: "requested" | "confirmed"; now: string;
  },
  snapshot: Awaited<ReturnType<typeof readSchedule>>,
) {
  const result = await getDb().run(sql`INSERT INTO bookings
    (confirmation_code, management_token_hash, service, appointment_date, appointment_time, technician,
      first_name, last_name, email, phone, notes, status, created_at, updated_at)
    SELECT ${input.confirmationCode}, ${input.managementTokenHash}, ${input.service}, ${input.appointmentDate},
      ${input.appointmentTime}, ${input.technician}, ${input.firstName}, ${input.lastName}, ${input.email},
      ${input.phone}, ${input.notes ?? null}, ${input.status}, ${input.now}, ${input.now}
    WHERE ${unchangedSchedule(input.appointmentDate, snapshot)}`);
  return result.meta.changes === 1;
}
