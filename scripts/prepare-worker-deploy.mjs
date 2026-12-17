import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [mode] = process.argv.slice(2);
if (!["local", "remote"].includes(mode)) throw new Error("Expected local or remote mode.");
const root = path.resolve("dist/server");
const config = JSON.parse(readFileSync(path.join(root, "wrangler.json"), "utf8"));
const { AURELLE_WORKER_NAME: name, AURELLE_D1_NAME: database_name, AURELLE_D1_ID: database_id, AURELLE_RELEASE: release } = process.env;

if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(name ?? "")) throw new Error("Invalid Worker name.");
if (!/^[a-zA-Z0-9_-]{1,64}$/.test(database_name ?? "")) throw new Error("Invalid D1 name.");
if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(database_id ?? "")) throw new Error("Invalid D1 ID.");
if (mode === "remote" && (!/^[0-9a-f]{40}$/i.test(release ?? "") || database_id === "00000000-0000-4000-8000-000000000000")) {
  throw new Error("Remote deployment needs a real D1 ID and commit SHA.");
}
if (typeof config.main !== "string" || !existsSync(path.resolve(root, config.main))) {
  throw new Error("The built Worker entry is missing. Run npm run build first.");
}
if (config.d1_databases?.length !== 1 || config.d1_databases[0].binding !== "DB") {
  throw new Error("The built Worker needs exactly one D1 binding named DB.");
}

config.name = name;
config.workers_dev = true;
config.preview_urls = false;
config.vars = { ...config.vars, AURELLE_RELEASE: release ?? "local" };
delete config.vars.AURELLE_ADMIN_KEY;
if (mode === "local" && /^[0-9a-f]{64}$/.test(process.env.AURELLE_ADMIN_KEY ?? "")) {
  // Ephemeral CI credential; remote Workers get their key only from a Cloudflare Secret.
  config.vars.AURELLE_ADMIN_KEY = process.env.AURELLE_ADMIN_KEY;
}
delete config.vars.AURELLE_BOOKING_EMAIL_ORIGIN;
delete config.vars.AURELLE_REMINDERS_ENABLED;
config.triggers = { ...config.triggers, crons: [] };
if (mode === "remote" && process.env.AURELLE_DEPLOY_TARGET === "preview") {
  config.vars.AURELLE_BOOKING_EMAIL_ORIGIN = new URL(process.env.AURELLE_BASE_URL).origin;
  config.vars.AURELLE_REMINDERS_ENABLED = "true";
  config.triggers.crons = ["*/15 * * * *"];
}
config.d1_databases = [{ binding: "DB", database_name, database_id, migrations_dir: "../../drizzle" }];
writeFileSync(path.join(root, "wrangler.deploy.json"), JSON.stringify(config, null, 2) + "\n");
