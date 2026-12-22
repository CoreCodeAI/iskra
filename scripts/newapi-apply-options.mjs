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
// Every "$..." key is a note to the reader, not an option. They are stripped by
// prefix rather than by name so adding one cannot create a junk option.
for (const key of Object.keys(raw)) if (key.startsWith("$")) delete raw[key];

/** New API stores every option as a string; objects are JSON-encoded. */
const options = Object.entries(raw).map(([key, value]) => [
  key,
  substitute(typeof value === "string" ? value : JSON.stringify(value)),
]);

// Credits from a deposit scale by Price / USDExchangeRate in corecode-app, so a
// ruble rate written to one and not the other changes what every deposit buys.
const byKey = Object.fromEntries(options);
if (byKey.Price !== byKey.USDExchangeRate) {
  console.error(`Price (${byKey.Price}) and USDExchangeRate (${byKey.USDExchangeRate}) must be equal; nothing was applied.`);
  process.exit(1);
}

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

/**
 * Compare a value with what New API stored. A JSON option is compared parsed,
 * because New API re-serializes it with its own key order and spacing.
 */
function sameValue(sent, stored) {
  if (sent === stored) return true;
  try {
    return JSON.stringify(sortDeep(JSON.parse(sent))) === JSON.stringify(sortDeep(JSON.parse(stored)));
  } catch {
    return false;
  }
}

function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortDeep(value[k])]));
  }
  return value;
}

/** Every option as New API now holds it, for the read-back below. */
async function readOptions() {
  const res = await fetch(`${base}/api/option/`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) return null;
  return Object.fromEntries((body.data ?? []).map((o) => [o.key, o.value]));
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

// New API saves UserUsableGroups, GroupRatio and friends without validating
// them, so a PUT that answered success:false can still have changed the live
// value -- and a PUT that answered success can have stored something else.
// Read every option back and compare it with what this file asked for.
const stored = await readOptions();
if (!stored) {
  console.error("\n✗ could not read the options back; verify them by hand");
  failed++;
} else {
  for (const [key, value] of options) {
    // A write-only option (a secret) is not returned; nothing to compare.
    if (!(key in stored)) continue;
    if (!sameValue(value, stored[key])) {
      failed++;
      console.error(`\n✗ ${key} reads back different`);
      console.error(`    sent:   ${value.slice(0, 200)}`);
      console.error(`    stored: ${String(stored[key]).slice(0, 200)}`);
    }
  }
  if (!failed) console.log("\nRead back: every option matches the file.");
}

const status = await fetch(`${base}/api/status`).then((r) => r.json()).catch(() => null);
if (status?.data) {
  const d = status.data;
  console.log(`\nNew API ${d.version} · ${d.system_name} · currency ${d.custom_currency_symbol} @ ${d.custom_currency_exchange_rate}`);
}
process.exit(failed ? 1 : 0);
