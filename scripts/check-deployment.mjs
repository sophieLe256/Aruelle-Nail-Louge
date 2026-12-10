import assert from "node:assert/strict";

const [base, release] = process.argv.slice(2);
if (!base || !release) throw new Error("Provide the site origin and expected release.");
const origin = new URL(base);
if (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1")) {
  throw new Error("Use HTTPS for deployed sites or loopback HTTP for local checks.");
}
if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
  throw new Error("Expected a site origin without credentials, path, query, or fragment.");
}
let failure;
for (let attempt = 0; attempt < 12; attempt++) {
  try {
    const get = (route) => fetch(new URL(route, origin), {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000),
    });
    const response = await get("/api/health");
    assert.equal(response.status, 200, "Worker health");
    const health = await response.json();
    assert.equal(health.ok, true);
    assert.equal(health.database, "ready");
    assert.equal(health.release, release);
    for (const route of ["/", "/booking", "/appointment/manage"]) {
      const page = await get(route);
      assert.equal(page.status, 200, route);
      assert.match(page.headers.get("content-type") ?? "", /text\/html/i, route);
      await page.body?.cancel();
    }
    console.log("Verified release, D1 schema, and public routes.");
    process.exit(0);
  } catch (error) {
    failure = error;
    if (attempt < 11) await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
}
throw new Error("Deployment verification failed.", { cause: failure });
