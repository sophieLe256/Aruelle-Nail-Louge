import assert from "node:assert/strict";

const origin = "http://127.0.0.1:8799";
const accessKey = process.env.AURELLE_ADMIN_KEY;
assert.match(accessKey ?? "", /^[0-9a-f]{64}$/, "Local test key required");
let cookie;

async function api(path, status, { method = "GET", body, staff = false, source = origin } = {}) {
  const headers = { origin: source };
  if (staff && cookie) headers.cookie = cookie;
  if (body) headers["content-type"] = "application/json";
  const response = await fetch(new URL(path, origin), {
    method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(8_000),
  });
  assert.equal(response.status, status, `${method} ${path.split("?")[0]}`);
  return response;
}

const admin = "/api/admin/bookings";
const session = "/api/admin/session";
await api("/admin", 200);
await api(admin, 401);
await api(admin, 401, { method: "PATCH", body: {} });
await api(session, 403, { method: "POST", body: { accessKey }, source: "https://other.example.com" });
const login = await api(session, 200, { method: "POST", body: { accessKey } });
const setCookie = login.headers.get("set-cookie");
assert.match(setCookie ?? "", /Secure; HttpOnly; SameSite=Strict/);
cookie = setCookie.split(";")[0];

const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000).toISOString().slice(0, 10);
const service = "Builder Gel — $58";
const availability = await api(`/api/availability?${new URLSearchParams({ date, service, technician: "Mia" })}`, 200);
const { availableTimes } = await availability.json();
assert.ok(availableTimes.length >= 2);
const created = await api("/api/bookings", 201, { method: "POST", body: {
  appointmentDate: date, appointmentTime: availableTimes[0], service, technician: "Mia",
  firstName: "Synthetic", lastName: "Guest", email: "guest@example.com", phone: "5551234567",
} });
const { confirmationCode, manageUrl } = await created.json();
const manage = "/api/bookings/manage" + new URL(manageUrl, origin).search;
const token = new URL(manageUrl, origin).searchParams.get("token");
const { appointments } = await (await api(admin, 200, { staff: true })).json();
const pending = appointments.find((entry) => entry.confirmationCode === confirmationCode);
assert.equal(pending.status, "requested");
assert.equal(pending.email, undefined);
assert.equal(pending.confirmationManagementTokenHash, undefined);
const approval = { confirmationCode, updatedAt: pending.updatedAt };
const [first, second] = await Promise.all([
  fetch(origin + admin, { method: "PATCH", headers: { origin, cookie, "content-type": "application/json" }, body: JSON.stringify(approval) }),
  fetch(origin + admin, { method: "PATCH", headers: { origin, cookie, "content-type": "application/json" }, body: JSON.stringify(approval) }),
]);
assert.ok([first.status, second.status].every((status) => [200, 409].includes(status)));
const results = await Promise.all([first.json(), second.json()]);
assert.equal(results.filter((result) => result.emailAccepted === false).length, 1);
const repeated = await api(admin, 200, { method: "PATCH", staff: true, body: approval });
assert.equal((await repeated.json()).alreadyConfirmed, true);
const original = await api(manage, 200);
assert.equal((await original.json()).appointment.status, "confirmed");

const confirmedRow = (await (await api(admin, 200, { staff: true })).json()).appointments.find(
  (entry) => entry.confirmationCode === confirmationCode,
);
await api(admin, 200, { method: "PATCH", staff: true, body: {
  confirmationCode, updatedAt: confirmedRow.updatedAt, action: "reschedule",
  appointmentDate: date, appointmentTime: availableTimes[1],
} });
const guestAfterStaffEdit = (await (await api(manage, 200)).json()).appointment;
assert.equal(guestAfterStaffEdit.status, "confirmed");
assert.equal(guestAfterStaffEdit.appointmentTime, availableTimes[1]);

await api("/api/bookings/manage", 200, { method: "PATCH", body: {
  confirmationCode, token, action: "reschedule", appointmentDate: date, appointmentTime: availableTimes[0],
} });
await api(admin, 409, { method: "PATCH", staff: true, body: approval });
assert.equal((await (await api(manage, 200)).json()).appointment.status, "requested");
await api("/api/bookings/manage", 200, { method: "PATCH", body: { confirmationCode, token, action: "cancel" } });
await api(admin, 409, { method: "PATCH", staff: true, body: approval });
const phoneBooking = {
  service, appointmentDate: date, appointmentTime: availableTimes[1], technician: "Mia",
  firstName: "Phone", lastName: "Guest", phone: "5551234567",
};
await api(admin, 401, { method: "POST", body: phoneBooking });
await api(admin, 403, { method: "POST", staff: true, body: phoneBooking, source: "https://other.example.com" });
const race = await Promise.all([
  fetch(origin + admin, { method: "POST", headers: { origin, cookie, "content-type": "application/json" },
    body: JSON.stringify(phoneBooking) }),
  fetch(origin + "/api/bookings", { method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ ...phoneBooking, email: "guest@example.com" }) }),
]);
for (const [index, response] of race.entries()) {
  if (![201, 409].includes(response.status)) {
    const message = await response.text();
    console.error(`${index === 0 ? "Staff phone" : "Public web"} booking: ${response.status} ${message.slice(0, 300)}`);
  }
}
assert.deepEqual(race.map((response) => response.status).sort(), [201, 409], "One booking wins the same slot");
const day = `${admin}?start=${date}&end=${date}`;
const afterRace = await (await api(day, 200, { staff: true })).json();
assert.equal(afterRace.appointments.filter((entry) =>
  entry.technician === phoneBooking.technician && entry.appointmentTime === phoneBooking.appointmentTime,
).length, 1, "Only one appointment was persisted for the contested slot");
const phoneSaved = await api(admin, 201, { method: "POST", staff: true, body: { ...phoneBooking, technician: "Nina" } });
const phoneResult = await phoneSaved.json();
assert.equal(phoneResult.emailAccepted, false);
const phoneRow = (await (await api(day, 200, { staff: true })).json()).appointments.find(
  (entry) => entry.confirmationCode === phoneResult.confirmationCode,
);
assert.equal(phoneRow?.status, "confirmed");
assert.equal(phoneRow?.technician, "Nina");
await api(admin + "?start=2026-02-30&end=2026-03-03", 400, { staff: true });
const afterPhone = await api(`/api/availability?${new URLSearchParams({ date, service, technician: "Nina" })}`, 200);
assert.ok(!(await afterPhone.json()).availableTimes.includes(phoneBooking.appointmentTime));
const editQuery = `${admin}?${new URLSearchParams({ edit: phoneResult.confirmationCode, date })}`;
await api(editQuery, 401);
const options = await (await api(editQuery, 200, { staff: true })).json();
assert.equal(options.updatedAt, phoneRow.updatedAt);
assert.ok(options.availableTimes.includes(availableTimes[0]), "The appointment does not block its own reschedule options");
assert.ok(!options.availableTimes.includes(phoneBooking.appointmentTime), "Do not offer the unchanged appointment time");

const blockedTime = options.availableTimes.at(-1);
assert.ok(blockedTime && blockedTime !== availableTimes[0]);
await api(admin, 201, { method: "POST", staff: true, body: {
  ...phoneBooking, technician: "Nina", appointmentTime: blockedTime,
} });
const edit = { confirmationCode: phoneResult.confirmationCode, updatedAt: phoneRow.updatedAt };
const move = { ...edit, action: "reschedule", appointmentDate: date, appointmentTime: availableTimes[0] };
const cancel = { ...edit, action: "cancel" };
await api(admin, 401, { method: "PATCH", body: cancel });
await api(admin, 403, { method: "PATCH", staff: true, body: move, source: "https://other.example.com" });
await api(admin, 409, { method: "PATCH", staff: true, body: { ...move, appointmentTime: blockedTime } });
const staffMoved = await api(admin, 200, { method: "PATCH", staff: true, body: move });
assert.equal((await staffMoved.json()).emailAccepted, false);
await api(admin, 409, { method: "PATCH", staff: true, body: cancel });
const rescheduled = (await (await api(day, 200, { staff: true })).json()).appointments.find(
  (entry) => entry.confirmationCode === phoneResult.confirmationCode,
);
assert.equal(rescheduled?.status, "confirmed");
assert.equal(rescheduled?.appointmentTime, move.appointmentTime);
assert.equal(rescheduled?.technician, "Nina");
const ninaAvailability = `/api/availability?${new URLSearchParams({ date, service, technician: "Nina" })}`;
assert.ok(!(await (await api(ninaAvailability, 200)).json()).availableTimes.includes(move.appointmentTime));
const staffCancelled = await api(admin, 200, { method: "PATCH", staff: true, body: { ...cancel, updatedAt: rescheduled.updatedAt } });
assert.equal((await staffCancelled.json()).emailAccepted, false);
assert.ok((await (await api(ninaAvailability, 200)).json()).availableTimes.includes(move.appointmentTime));
assert.ok(!(await (await api(day, 200, { staff: true })).json()).appointments.some(
  (entry) => entry.confirmationCode === phoneResult.confirmationCode,
));
await api(editQuery, 409, { staff: true });

const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const todayList = `${admin}?start=${today}&end=${today}`;
const visit = await (await api("/api/bookings", 201, { method: "POST", body: {
  ...phoneBooking, appointmentDate: today, appointmentTime: "11:00 AM", email: "guest@example.com",
} })).json();
const readVisit = async () => (await (await api(todayList, 200, { staff: true })).json()).appointments.find(
  row => row.confirmationCode === visit.confirmationCode,
);
const changeVisit = (action, row, expected = 200, staff = true) => api(admin, expected, {
  method: "PATCH", staff, body: { action, confirmationCode: visit.confirmationCode, updatedAt: row.updatedAt },
});
await changeVisit("confirm", await readVisit());
const confirmedVisit = await readVisit();
await changeVisit("check-in", confirmedVisit, 401, false);
await changeVisit("start-service", confirmedVisit, 409);
await changeVisit("check-in", confirmedVisit);
const arrivedVisit = await readVisit();
assert.equal(arrivedVisit.status, "checked-in");
await changeVisit("start-service", confirmedVisit, 409);
await changeVisit("no-show", arrivedVisit, 409);
await changeVisit("start-service", arrivedVisit);
const serviceVisit = await readVisit();
assert.equal(serviceVisit.status, "in-service");
const visitParams = new URL(visit.manageUrl, origin).searchParams;
await api("/api/bookings/manage", 409, { method: "PATCH", body: {
  action: "cancel", confirmationCode: visit.confirmationCode, token: visitParams.get("token"),
} });
await changeVisit("complete", serviceVisit);
assert.equal((await readVisit()).status, "completed");
assert.equal((await (await api("/api/bookings/manage?" + visitParams, 200)).json()).appointment.status, "completed");
await changeVisit("complete", await readVisit(), 409);

await api(session, 200, { method: "DELETE", staff: true });
console.log("Verified staff authorization, approvals, guest links, calendar filtering, phone booking, slot protection, rescheduling, cancellation, and service statuses.");
