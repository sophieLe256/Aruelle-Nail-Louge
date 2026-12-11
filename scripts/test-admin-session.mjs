import assert from "node:assert/strict";
import test from "node:test";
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
