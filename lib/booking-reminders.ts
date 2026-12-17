const HOUR = 60 * 60 * 1000;
const salonClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function localParts(instant: number) {
  return Object.fromEntries(salonClock.formatToParts(instant).map(({ type, value }) => [type, value]));
}

function localDate(instant: number) {
  const { year, month, day } = localParts(instant);
  return `${year}-${month}-${day}`;
}

// Slots are during the day and therefore don't fall in the ambiguous DST transition hour.
export function reminderSlotInstant(date: string, time: string): number | null {
  const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(time);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !match || +match[1] < 1 || +match[1] > 12 || +match[2] > 59) return null;
  const hour = String((+match[1] % 12) + (match[3] === "PM" ? 12 : 0)).padStart(2, "0");
  const wall = `${date}T${hour}:${match[2]}`;
  const nominal = Date.parse(`${wall}:00Z`);
  if (!Number.isFinite(nominal)) return null;
  const partsAt = (instant: number) => {
    const { year, month, day, hour, minute } = localParts(instant);
    return `${year}-${month}-${day}T${hour}:${minute}`;
  };
  const offset = Date.parse(`${partsAt(nominal + 8 * HOUR)}:00Z`) - (nominal + 8 * HOUR);
  const candidate = nominal - offset;
  return partsAt(candidate) === wall ? candidate : null;
}

type ReminderBooking = {
  id: number;
  confirmationCode: string;
  email: string;
  service: string;
  appointmentDate: string;
  appointmentTime: string;
};

const notDelivered = `NOT EXISTS (
  SELECT 1 FROM booking_reminder_deliveries d
  WHERE d.booking_id = b.id AND d.appointment_date = b.appointment_date AND d.appointment_time = b.appointment_time
)`;

export async function runBookingReminders(
  db: D1Database, now: number, testRecipient: string, send: (booking: ReminderBooking) => Promise<boolean>,
) {
  const recipient = testRecipient.trim().toLowerCase();
  if (!recipient || !Number.isFinite(now)) return 0;
  const opens = now + 23 * HOUR, closes = now + 24 * HOUR;
  const { results } = await db.prepare(`SELECT b.id, b.confirmation_code AS confirmationCode, b.email, b.service,
    b.appointment_date AS appointmentDate, b.appointment_time AS appointmentTime
    FROM bookings b WHERE b.status = 'confirmed' AND lower(trim(b.email)) = ?
    AND b.appointment_date BETWEEN ? AND ? AND ${notDelivered}
    ORDER BY b.appointment_date, b.id`).bind(recipient, localDate(opens), localDate(closes)).all<ReminderBooking>();

  let accepted = 0;
  for (const booking of results) {
    const slot = reminderSlotInstant(booking.appointmentDate, booking.appointmentTime);
    if (slot === null || slot <= opens || slot > closes) continue;
    // Re-read immediately before handing off to the provider; never send a known stale slot.
    const stillDue = await db.prepare(`SELECT 1 FROM bookings b
      WHERE b.id = ? AND b.status = 'confirmed' AND lower(trim(b.email)) = ?
      AND b.appointment_date = ? AND b.appointment_time = ? AND b.service = ? AND ${notDelivered}`)
      .bind(booking.id, recipient, booking.appointmentDate, booking.appointmentTime, booking.service).first();
    if (!stillDue || !await send(booking)) continue;
    // Stable provider keys cover overlapping workers or a crash before the receipt is stored.
    await db.prepare(`INSERT INTO booking_reminder_deliveries
      (booking_id, appointment_date, appointment_time, accepted_at) VALUES (?, ?, ?, ?)
      ON CONFLICT (booking_id, appointment_date, appointment_time) DO NOTHING`)
      .bind(booking.id, booking.appointmentDate, booking.appointmentTime, new Date(now).toISOString()).run();
    accepted++;
  }
  return accepted;
}
