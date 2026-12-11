const encoder = new TextEncoder();
const ttl = 8 * 60 * 60;
export const adminCookie = "__Host-aurelle-admin";

export function validAdminKey(secret: string | undefined): secret is string {
  return typeof secret === "string" && /^[0-9a-f]{64}$/.test(secret);
}

function signingKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function fromHex(value: string) {
  return Uint8Array.from(value.match(/../g) ?? [], (byte) => parseInt(byte, 16));
}

function toHex(value: ArrayBuffer) {
  return Array.from(new Uint8Array(value), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function matchesAdminKey(secret: string, input: string) {
  if (!validAdminKey(input)) return false;
  const challenge = encoder.encode("aurelle-admin-login-v1");
  const signed = await crypto.subtle.sign("HMAC", await signingKey(input), challenge);
  return crypto.subtle.verify("HMAC", await signingKey(secret), signed, challenge);
}

export async function issueAdminSession(secret: string, now = Math.floor(Date.now() / 1000)) {
  const payload = `${now + ttl}.${crypto.randomUUID()}`;
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode(`session-v1:${payload}`));
  return `${payload}.${toHex(signature)}`;
}

export async function checkAdminSession(secret: string, token: string, now = Math.floor(Date.now() / 1000)) {
  const match = /^(\d{10})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(token);
  if (!match || Number(match[1]) <= now || Number(match[1]) > now + ttl) return false;
  return crypto.subtle.verify("HMAC", await signingKey(secret), fromHex(match[3]), encoder.encode(`session-v1:${match[1]}.${match[2]}`));
}

export function serializeAdminCookie(token: string) {
  return `${adminCookie}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${token ? ttl : 0}`;
}

export function isSameOriginAdminRequest(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
