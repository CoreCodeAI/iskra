#!/usr/bin/env node
/**
 * Apply deploy/new-api/options.json to a running New API through its admin API.
 * Idempotent — run after the first install and after every New API upgrade.
 *
 *   node scripts/newapi-apply-options.mjs            # apply
 *   node scripts/newapi-apply-options.mjs --dry-run  # print what would be sent
 *
 * Reads NEWAPI_URL and NEWAPI_ADMIN_TOKEN (root user's access token with option:write scope)
 * plus any ${VAR} used in options.json from the environment or deploy/.env.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");

function loadDotEnv(path) {
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

const env = { ...loadDotEnv(join(root, "deploy/.env")), ...process.env };

function substitute(text) {
  return text.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => {
    if (!env[name]) throw new Error(`options.json needs ${name} (set it in deploy/.env)`);
    return env[name];
  });
}

const raw = JSON.parse(readFileSync(join(root, "deploy/new-api/options.json"), "utf8"));
delete raw.$comment;

/** New API stores every option as a string; objects are JSON-encoded. */
const options = Object.entries(raw).map(([key, value]) => [
  key,
  substitute(typeof value === "string" ? value : JSON.stringify(value)),
]);

if (dryRun) {
  for (const [key, value] of options) console.log(`${key} = ${value}`);
  process.exit(0);
}

const base = (env.NEWAPI_URL ?? "").replace(/\/+$/, "");
const token = env.NEWAPI_ADMIN_TOKEN;
if (!base || !token) {
  console.error("Set NEWAPI_URL and NEWAPI_ADMIN_TOKEN (deploy/.env or environment).");
  process.exit(1);
}

let failed = 0;
for (const [key, value] of options) {
  const res = await fetch(`${base}/api/option/`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ key, value }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok && body.success !== false) {
    console.log(`✓ ${key}`);
  } else {
    failed++;
    console.error(`✗ ${key}: HTTP ${res.status} ${body.message ?? ""}`);
  }
}

const status = await fetch(`${base}/api/status`).then((r) => r.json()).catch(() => null);
if (status?.data) {
  const d = status.data;
  console.log(`\nNew API ${d.version} · ${d.system_name} · currency ${d.custom_currency_symbol} @ ${d.custom_currency_exchange_rate}`);
}
process.exit(failed ? 1 : 0);
