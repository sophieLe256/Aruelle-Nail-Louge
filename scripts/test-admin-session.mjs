import assert from "node:assert/strict";
import test from "node:test";
import { nextAppointmentStatus } from "../lib/appointment-status.ts";
import {
  checkAdminSession, isSameOriginAdminRequest, issueAdminSession, matchesAdminKey, serializeAdminCookie,
} from "../lib/admin-session.ts";

const secret = "e".repeat(64);
const different = "f".repeat(64);
const now = 1_790_000_000;

test("only the configured key can authenticate", async () => {
  assert.equal(await matchesAdminKey(secret, secret), true);
  assert.equal(await matchesAdminKey(secret, different), false);
  assert.equal(await matchesAdminKey(secret, "short"), false);
});

test("sessions expire and reject altered signatures and rotated keys", async () => {
  const token = await issueAdminSession(secret, now);
  assert.equal(await checkAdminSession(secret, token, now), true);
  assert.equal(await checkAdminSession(secret, token, now + 28_800), false);
  assert.equal(await checkAdminSession(different, token, now), false);
  assert.equal(await checkAdminSession(secret, token.slice(0, -1) + (token.endsWith("a") ? "b" : "a"), now), false);
  assert.match(serializeAdminCookie(token), /Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.match(serializeAdminCookie(""), /Max-Age=0$/);
});

test("mutations reject absent and cross-origin requests", () => {
  const url = "https://preview.example.com/api/admin/bookings";
  assert.equal(isSameOriginAdminRequest(new Request(url)), false);
  assert.equal(isSameOriginAdminRequest(new Request(url, { headers: { origin: "https://other.example.com" } })), false);
  assert.equal(isSameOriginAdminRequest(new Request(url, { headers: { origin: "https://preview.example.com" } })), true);
});
test("staff visit actions enforce ordering and timing", () => {
  const today = { appointmentToday: true, slotStarted: false };
  assert.equal(nextAppointmentStatus("requested", "check-in", today), null);
  assert.equal(nextAppointmentStatus("confirmed", "check-in", { ...today, appointmentToday: false }), null);
  assert.equal(nextAppointmentStatus("confirmed", "check-in", today), "checked-in");
  assert.equal(nextAppointmentStatus("checked-in", "complete", today), null);
  assert.equal(nextAppointmentStatus("checked-in", "start-service", today), "in-service");
  assert.equal(nextAppointmentStatus("in-service", "complete", today), "completed");
  assert.equal(nextAppointmentStatus("completed", "complete", today), null);
  assert.equal(nextAppointmentStatus("confirmed", "no-show", today), null);
  assert.equal(nextAppointmentStatus("confirmed", "no-show", { ...today, slotStarted: true }), "no-show");
  assert.equal(nextAppointmentStatus("checked-in", "no-show", { ...today, slotStarted: true }), null);
});
