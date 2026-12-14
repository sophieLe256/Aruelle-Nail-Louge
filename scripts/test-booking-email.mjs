import assert from "node:assert/strict";
import test from "node:test";
import { sendBookingChangeNotice, sendBookingConfirmation, sendBookingRequestReceipt } from "../lib/booking-email.ts";

const config = {
  AURELLE_BOOKING_EMAIL_ORIGIN: "https://preview.example.com",
  BOOKING_EMAIL_TEST_RECIPIENT: "test@example.com",
  RESEND_API_KEY: "fake-key",
};
const booking = {
  email: "test@example.com",
  confirmationCode: "AU-EXAMPLE",
  service: "Builder Gel",
  appointmentDate: "2026-12-19",
  appointmentTime: "12:30 PM",
  technician: "Linh",
  manageUrl: "/appointment/manage?code=AU-EXAMPLE&token=test-token",
};

test("sends a request receipt with the trusted private link to the allowed inbox", async () => {
  let calls = 0;
  const accepted = await sendBookingRequestReceipt(config, booking, async (url, options) => {
    calls++;
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(options.headers.Authorization, "Bearer fake-key");
    assert.equal(options.headers["Idempotency-Key"], "booking-request/AU-EXAMPLE");
    const message = JSON.parse(options.body);
    assert.deepEqual(message.to, ["test@example.com"]);
    assert.match(message.text, /not confirmed yet/);
    assert.ok(message.text.includes(config.AURELLE_BOOKING_EMAIL_ORIGIN + booking.manageUrl));
    return new Response("{}", { status: 200 });
  });
  assert.equal(calls, 1);
  assert.equal(accepted, true);
});

test("does not send without preview config or to a different email", async () => {
  let calls = 0;
  const send = async () => { calls++; return new Response(); };
  assert.equal(await sendBookingRequestReceipt({}, booking, send), false);
  assert.equal(await sendBookingRequestReceipt({ ...config, AURELLE_BOOKING_EMAIL_ORIGIN: undefined }, booking, send), false);
  assert.equal(await sendBookingRequestReceipt(config, { ...booking, email: "guest@example.com" }, send), false);
  assert.equal(await sendBookingRequestReceipt(config, { ...booking, manageUrl: "https://other.example.com" + booking.manageUrl }, send), false);
  assert.equal(calls, 0);
});

test("reports provider rejection and transport failures without throwing", async () => {
  assert.equal(await sendBookingRequestReceipt(config, booking, async () => new Response(null, { status: 403 })), false);
  assert.equal(await sendBookingRequestReceipt(config, booking, async () => { throw new Error("timeout"); }), false);
});

test("confirmation has a private CTA and escapes untrusted details", async () => {
  let calls = 0;
  const accepted = await sendBookingConfirmation(config, { ...booking, service: "Gel <test>" }, "revision-1", async (url, options) => {
    calls++;
    assert.equal(options.headers["Idempotency-Key"], "booking-confirmed/AU-EXAMPLE/revision-1");
    const message = JSON.parse(options.body);
    assert.match(message.subject, /^Appointment confirmed/);
    assert.match(message.html, /Manage appointment/);
    assert.match(message.html, /Gel &lt;test&gt;/);
    assert.match(message.html, /code=AU-EXAMPLE&amp;token=test-token/);
    return new Response(null, { status: 200 });
  });
  assert.equal(accepted, true);
  assert.equal(calls, 1);
});

test("reschedule notices show both times and distinguish confirmed from pending", async () => {
  const change = { ...booking, action: "reschedule", previousDate: "2026-12-18", previousTime: "10:00 AM", revision: "r1" };
  for (const status of ["confirmed", "requested"]) {
    const accepted = await sendBookingChangeNotice(config, { ...change, status, service: "Gel <test>" }, async (_, options) => {
      const message = JSON.parse(options.body);
      assert.equal(options.headers["Idempotency-Key"], "booking-reschedule/AU-EXAMPLE/r1");
      assert.match(message.subject, /^Appointment rescheduled/);
      assert.match(message.text, /Previous time: 2026-12-18 at 10:00 AM/);
      assert.match(message.text, /New time: 2026-12-19 at 12:30 PM/);
      assert.match(message.text, status === "confirmed" ? /remains confirmed/ : /not confirmed yet/);
      assert.match(message.html, /Gel &lt;test&gt;/);
      assert.doesNotMatch(message.text + message.html, /test-token/);
      return new Response();
    });
    assert.equal(accepted, true);
  }
});

test("cancellation notices omit private links and only send to the configured inbox", async () => {
  const change = { ...booking, action: "cancel", revision: "r2" };
  let calls = 0;
  const send = async (_, options) => {
    calls++;
    const message = JSON.parse(options.body);
    assert.deepEqual(message.to, ["test@example.com"]);
    assert.equal(options.headers["Idempotency-Key"], "booking-cancel/AU-EXAMPLE/r2");
    assert.match(message.subject, /^Appointment cancelled/);
    assert.match(message.text, /Cancelled time: 2026-12-19 at 12:30 PM/);
    assert.doesNotMatch(message.text + message.html, /test-token/);
    return new Response();
  };
  assert.equal(await sendBookingChangeNotice({}, change, send), false);
  assert.equal(await sendBookingChangeNotice({ ...config, AURELLE_BOOKING_EMAIL_ORIGIN: "http://preview.example.com" }, change, send), false);
  assert.equal(await sendBookingChangeNotice(config, { ...change, email: "" }, send), false);
  assert.equal(await sendBookingChangeNotice(config, { ...change, email: "guest@example.com" }, send), false);
  assert.equal(await sendBookingChangeNotice(config, change, send), true);
  assert.equal(calls, 1);
  assert.equal(await sendBookingChangeNotice(config, change, async () => { throw new Error("timeout"); }), false);
});
