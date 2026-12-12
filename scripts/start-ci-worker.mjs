import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { Log, LogLevel, Miniflare } from "miniflare";

const [configFile, stateDirectory] = process.argv.slice(2);
if (!configFile || !stateDirectory) throw new Error("Provide the built Worker config and local D1 state directory.");
const config = JSON.parse(readFileSync(configFile, "utf8"));
const root = path.dirname(path.resolve(configFile));
const entry = path.resolve(root, config.main);
const modules = new Map([[entry, { type: "ESModule", path: entry }]]);
for (const { type, globs } of config.rules ?? []) {
  for (const file of globSync(globs, { cwd: root, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const modulePath = path.join(file.parentPath, file.name);
    if (!modules.has(modulePath)) modules.set(modulePath, { type, path: modulePath });
  }
}

// Start a single immutable Worker build without Wrangler dev's file watcher
// and restart proxy, which can interrupt in-flight non-idempotent POSTs.
const runtime = new Miniflare({
  host: "127.0.0.1",
  port: 8799,
  log: new Log(LogLevel.INFO),
  name: config.name,
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags,
  modules: [...modules.values()],
  modulesRoot: root,
  bindings: config.vars,
  assets: {
    directory: path.resolve(root, config.assets.directory),
    routerConfig: { has_user_worker: true },
  },
  d1Databases: Object.fromEntries(config.d1_databases.map(({ binding, database_id }) => [binding, database_id])),
  d1Persist: path.resolve(stateDirectory, "v3/d1"), // Same state used by wrangler d1 migrations apply --local.
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => { await runtime.dispose(); });
}
console.log(`CI Worker ready at ${await runtime.ready}`);
