#!/usr/bin/env node
/**
 * Apply deploy/new-api/pricing.json to a running New API through PATCH /api/option/model_pricing.
 * Each listed model's pricing is replaced as a whole and validated by New API (expressions are
 * compiled and smoke-tested), so re-running is idempotent. Models not in the file are untouched.
 *
 *   node scripts/newapi-apply-pricing.mjs            # apply
 *   node scripts/newapi-apply-pricing.mjs --dry-run  # print the ₽ prices, send nothing
 *
 * Reads NEWAPI_URL and NEWAPI_ADMIN_TOKEN (access token with option:read + option:write) and
 * RUB_PER_USD (for the ₽ preview) from the environment or deploy/.env.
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
const rub = Number(env.RUB_PER_USD ?? 82);
const { models } = JSON.parse(readFileSync(join(root, "deploy/new-api/pricing.json"), "utf8"));
const names = Object.keys(models);

const fmt = (n) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));
function describe(p) {
  if (p.ModelPrice !== undefined) return `${fmt(p.ModelPrice * rub)} ₽ per call/second`;
  if (p.ModelRatio !== undefined) {
    const input = p.ModelRatio * 2 * rub;
    const output = input * (p.CompletionRatio ?? 1);
    const cache = p.CacheRatio !== undefined ? `, cache read ${fmt(input * p.CacheRatio)}` : "";
    return `${fmt(input)} / ${fmt(output)} ₽ per 1M${cache}`;
  }
  return `expr (USD/1M × ${rub}): ${p["billing_setting.billing_expr"]}`;
}

if (dryRun) {
  for (const name of names) console.log(`${name.padEnd(26)} ${describe(models[name])}`);
  process.exit(0);
}

const base = (env.NEWAPI_URL ?? "").replace(/\/+$/, "");
const token = env.NEWAPI_ADMIN_TOKEN;
if (!base || !token) {
  console.error("Set NEWAPI_URL and NEWAPI_ADMIN_TOKEN (deploy/.env or environment).");
  process.exit(1);
}
const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

async function api(method, path, body) {
  const res = await fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(`${method} ${path}: HTTP ${res.status} ${json.message ?? ""}`);
  return json.data;
}

const query = names.map((n) => `model=${encodeURIComponent(n)}`).join("&");
const snapshot = await api("GET", `/api/option/model_pricing?${query}`);
const versions = new Map(snapshot.entries.map((e) => [e.model_name, e.version]));
const changes = names.map((name) => ({
  model_name: name,
  expected_version: versions.get(name) ?? snapshot.empty_version,
  pricing: models[name],
}));

await api("PATCH", "/api/option/model_pricing", { changes });
for (const name of names) console.log(`✓ ${name.padEnd(26)} ${describe(models[name])}`);

const issues = await api("GET", "/api/option/model_pricing/issues").catch((e) => {
  console.error(e.message);
  return [];
});
if (issues?.length) {
  console.log(`\n${issues.length} pricing issue(s) reported by New API:`);
  for (const issue of issues) console.log(`  - ${JSON.stringify(issue)}`);
} else {
  console.log("\nNew API reports no pricing issues.");
}
