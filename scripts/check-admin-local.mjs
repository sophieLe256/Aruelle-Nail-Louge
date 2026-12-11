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

await api("/api/bookings/manage", 200, { method: "PATCH", body: {
  confirmationCode, token, action: "reschedule", appointmentDate: date, appointmentTime: availableTimes[1],
} });
await api(admin, 409, { method: "PATCH", staff: true, body: approval });
assert.equal((await (await api(manage, 200)).json()).appointment.status, "requested");
await api("/api/bookings/manage", 200, { method: "PATCH", body: { confirmationCode, token, action: "cancel" } });
await api(admin, 409, { method: "PATCH", staff: true, body: approval });
await api(session, 200, { method: "DELETE", staff: true });
console.log("Verified local staff login, authorization, one approval under concurrency, and unchanged guest access.");
