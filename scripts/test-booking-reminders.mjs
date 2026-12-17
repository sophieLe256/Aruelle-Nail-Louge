import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { reminderSlotInstant, runBookingReminders } from "../lib/booking-reminders.ts";
import { sendBookingReminder } from "../lib/booking-email.ts";

const recipient = "guest@example.com";
const date = "2026-12-19";
const now = Date.parse("2026-12-18T18:00:00Z");

function database(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0000_natural_wendigo", "0003_booking_reminders"]) {
    sqlite.exec(readFileSync(new URL(`../drizzle/${migration}.sql`, import.meta.url), "utf8"));
  }
  const db = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return { bind(...p) { return {
        all: async () => ({ results: stmt.all(...p) }),
        first: async () => stmt.get(...p) ?? null,
        run: async () => stmt.run(...p),
      }; } };
    },
  };
  const add = (code, status = "confirmed", time = "12:00 PM", email = recipient) =>
    sqlite.prepare(`INSERT INTO bookings
      (confirmation_code, status, appointment_date, appointment_time, email, service, first_name, last_name, phone, created_at)
      VALUES (?, ?, ?, ?, ?, 'Gel Manicure', 'Test', 'Guest', '5551234567', '2026-12-01')`).run(code, status, date, time, email);
  return { sqlite, db, add };
}

test("converts salon time in winter, summer, and after the DST change", () => {
  assert.equal(reminderSlotInstant(date, "12:00 PM"), Date.parse("2026-12-19T18:00:00Z"));
  assert.equal(reminderSlotInstant("2026-07-01", "5:00 PM"), Date.parse("2026-07-01T22:00:00Z"));
  assert.equal(reminderSlotInstant("2026-03-08", "11:00 AM"), Date.parse("2026-03-08T16:00:00Z"));
  assert.equal(reminderSlotInstant("2026-02-30", "12:00 PM"), null);
});

test("only confirmed, due test bookings send; reruns skip saved deliveries and moved slots get their own reminder", async t => {
  const { sqlite, db, add } = database(t);
  add("due");
  add("cancelled", "cancelled");
  add("pending", "requested");
  add("other-inbox", "confirmed", "12:00 PM", "another@example.com");
  add("moved", "confirmed", "2:00 PM");
  const sent = [];
  const send = async booking => { sent.push([booking.confirmationCode, booking.appointmentTime]); return true; };
  assert.equal(await runBookingReminders(db, now, recipient, send), 1);
  assert.equal(await runBookingReminders(db, now + 15 * 60_000, recipient, send), 0);
  sqlite.exec("UPDATE bookings SET appointment_time = '2:00 PM' WHERE confirmation_code = 'due'");
  assert.equal(await runBookingReminders(db, now + 2 * 3_600_000, recipient, send), 2);
  assert.equal(await runBookingReminders(db, now + 2 * 3_600_000, recipient, send), 0);
  assert.deepEqual(sent, [["due", "12:00 PM"], ["due", "2:00 PM"], ["moved", "2:00 PM"]]);
});

test("rechecks the saved slot immediately before sending and retries an unaccepted email", async t => {
  const { sqlite, db, add } = database(t);
  add("first"); add("changed"); add("cancelled-during-run");
  assert.equal(await runBookingReminders(db, now, recipient, async booking => {
    assert.equal(booking.confirmationCode, "first");
    sqlite.exec("UPDATE bookings SET appointment_time = '2:00 PM' WHERE confirmation_code = 'changed'");
    sqlite.exec("UPDATE bookings SET status = 'cancelled' WHERE confirmation_code = 'cancelled-during-run'");
    return false;
  }), 0);
  assert.equal(await runBookingReminders(db, now + 15 * 60_000, recipient, async booking => {
    assert.equal(booking.confirmationCode, "first");
    return true;
  }), 1);
});

test("preview reminder uses a stable Resend key and does not send to any other inbox", async () => {
  const config = { AURELLE_BOOKING_EMAIL_ORIGIN: "https://preview.example.com", RESEND_API_KEY: "fake", BOOKING_EMAIL_TEST_RECIPIENT: recipient };
  const booking = { confirmationCode: "AU-EXAMPLE", appointmentDate: date, appointmentTime: "12:00 PM", email: recipient, service: "Gel Manicure" };
  let calls = 0;
  const send = async (_, options) => {
    calls++;
    assert.equal(options.headers["Idempotency-Key"], `booking-reminder/AU-EXAMPLE/${date}/12:00 PM`);
    const message = JSON.parse(options.body);
    assert.deepEqual(message.to, [recipient]);
    assert.match(message.subject, /Appointment reminder/);
    assert.match(message.text, /12:00 PM \(salon local time\)/);
    return new Response();
  };
  assert.equal(await sendBookingReminder(config, booking, send), true);
  assert.equal(await sendBookingReminder(config, { ...booking, email: "outside@example.com" }, send), false);
  assert.equal(calls, 1);
});
