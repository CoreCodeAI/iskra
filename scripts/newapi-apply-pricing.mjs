#!/usr/bin/env node
/**
 * Apply deploy/new-api/pricing.json to a running New API through PATCH /api/option/model_pricing.
 * Each listed model's pricing is replaced as a whole and validated by New API (expressions are
 * compiled and smoke-tested), so re-running is idempotent. Models not in the file are untouched.
 * Then write OfficialPriceMarkup from deploy/new-api/official-prices.json, so the price board
 * compares each price with the vendor's list price rather than with our own stored base.
 *
 *   node scripts/newapi-apply-pricing.mjs            # apply
 *   node scripts/newapi-apply-pricing.mjs --dry-run  # print the ₽ prices, send nothing
 *   node scripts/newapi-apply-pricing.mjs --only seedance-2.5-480p,wan-3.0-480p
 *                                                    # these models, and no OfficialPriceMarkup
 *
 * Reads NEWAPI_URL and NEWAPI_ADMIN_TOKEN (access token with option:read + option:write) and
 * RUB_PER_USD (for the ₽ preview) from the environment or deploy/.env.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { coefficient } from "./anchor-prices.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadDotEnv(path) {
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

const fmt = (n) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));

/** One model's price in rubles, as an operator reads it before approving the apply. */
export function describe(p, rub) {
  if (p.ModelPrice !== undefined) return `${fmt(p.ModelPrice * rub)} ₽ per call`;
  if (p.ModelRatio !== undefined) {
    const input = p.ModelRatio * 2 * rub;
    const output = input * (p.CompletionRatio ?? 1);
    const cache = p.CacheRatio !== undefined ? `, cache read ${fmt(input * p.CacheRatio)}` : "";
    return `${fmt(input)} / ${fmt(output)} ₽ per 1M${cache}`;
  }
  const expr = p["billing_setting.billing_expr"] ?? "";
  // An image model's expression is the one place where printing it whole is useless: it names
  // two dozen sizes and runs past 900 characters, while the figures the operator is approving
  // are the three sizes' prices. Read those back out of it instead.
  const image = expr.match(/^tier\("image", fixed\(([0-9.]+)\)\) \* image_count\b/);
  if (image) {
    const base = Number(image[1]) * rub;
    const [small, large] = [...expr.matchAll(/\? ([0-9.]+) : 1\)/g)].map((m) => Number(m[1]));
    const sizes = [["1K", small], ["2K", 1], ["4K", large]].filter(([, m]) => m !== undefined);
    return sizes.map(([label, m]) => `${label} ${fmt(base * m)}`).join(" / ") + " ₽ per image";
  }
  // A task model is charged per second, image or video. One sold at several resolutions names
  // each tier, and each is a price to approve.
  const tiers = [...expr.matchAll(/tier\("([^"]+)", u\("(seconds|image_count|video_count)"\) \* ([0-9.]+)\)/g)];
  if (tiers.length && tiers.length === expr.match(/tier\(/g).length && tiers.every((t) => t[2] === tiers[0][2])) {
    const unit = { seconds: "second", image_count: "image", video_count: "video" }[tiers[0][2]];
    const price = ([, label, , usd]) => `${tiers.length > 1 ? `${label} ` : ""}${fmt(Number(usd) * rub)}`;
    return `${tiers.map(price).join(" / ")} ₽ per ${unit}`;
  }
  return `expr (USD/1M × ${rub}): ${expr}`;
}

/**
 * New API's OfficialPriceMarkup: how far each stored base sits from the vendor's list price.
 *
 * The board shows base ÷ markup as the official price, with one markup for input and output.
 * Where the two differ the larger is kept, so neither figure is ever shown above the
 * vendor's real price and no saving is overstated.
 */
export function officialMarkups(models, { models: official, cnyPerUsd }) {
  const markups = {};
  for (const [name, { usd, cny }] of Object.entries(official)) {
    const p = models[name];
    if (!p) throw new Error(`${name}: has an official price but is absent from pricing.json`);
    const [listIn, listOut] = usd ?? cny.map((price) => price / cnyPerUsd);
    const expr = p["billing_setting.billing_expr"];
    const input = expr ? coefficient(expr, "p") : p.ModelRatio * 2;
    const output = expr ? coefficient(expr, "c") : input * p.CompletionRatio;
    const markup = Math.max(input / listIn, output / listOut);
    // Rounded up, for the same reason the larger one is kept.
    markups[name] = Math.ceil(markup * 1e6 - 1e-3) / 1e6;
    if (!Number.isFinite(markups[name])) throw new Error(`${name}: no price per token to compare`);
  }
  return markups;
}

/**
 * One model's approval line: its price, in the group its anchor was decided against.
 *
 * A stored base is multiplied by the customer's group ratio before the exchange rate, so the
 * base alone is the price only in a group at 1. Reading it at the bare rate overstated every
 * model in a discounted group — DeepSeek sells at 0.7, where a base previewing as 18.6 ₽
 * actually charges 13, and 35 of the 55 anchored models were in such a group (2026-12-20).
 * A model with no anchor has no group to read, and is shown at 1, said so.
 */
export function previewLine(name, { models, anchors, ratios, rub }) {
  const group = anchors[name]?.group;
  const ratio = group === undefined ? 1 : ratios[group];
  if (ratio === undefined) throw new Error(`${name}: group ${group} has no ratio`);
  const where = group === undefined ? "(unanchored, at ratio 1)" : `${group} ${ratio}x`;
  return `${name.padEnd(26)} ${describe(models[name], ratio * rub).padEnd(46)} ${where}`;
}

/**
 * What a run writes: every model and the official prices, or only the models `--only` names.
 *
 * OfficialPriceMarkup is one option holding every model's figure, so a partial run leaves it
 * alone. An unknown flag or model throws: a mistyped `--only` must not apply the whole file.
 */
export function plan(argv, models) {
  const { values } = parseArgs({
    args: argv,
    options: { "dry-run": { type: "boolean", default: false }, only: { type: "string" } },
  });
  const dryRun = values["dry-run"];
  if (values.only === undefined) return { names: Object.keys(models), markups: true, dryRun };
  const names = [...new Set(values.only.split(",").map((name) => name.trim()).filter(Boolean))];
  if (!names.length) throw new Error("--only names no model");
  const unknown = names.filter((name) => !Object.hasOwn(models, name));
  if (unknown.length) throw new Error(`--only: not in pricing.json: ${unknown.join(", ")}`);
  return { names, markups: false, dryRun };
}

// Only when run: importing this file for `describe` must not read deploy/.env or PATCH a
// running deployment.
if (import.meta.url === `file://${process.argv[1]}`) {
  const env = { ...loadDotEnv(join(root, "deploy/.env")), ...process.env };
  const rub = Number(env.RUB_PER_USD ?? 82);
  const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
  const { models } = read("deploy/new-api/pricing.json");
  let run;
  try {
    run = plan(process.argv.slice(2), models);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  const { names } = run;
  const board = {
    models,
    anchors: read("deploy/new-api/anchor-prices.json").models,
    ratios: read("deploy/new-api/options.json").GroupRatio,
    rub,
  };
  const line = (name) => previewLine(name, board);
  const markups = run.markups && officialMarkups(models, read("deploy/new-api/official-prices.json"));

  if (run.dryRun) {
    for (const name of names) console.log(line(name));
    console.log(`\nOfficialPriceMarkup ${markups ? `= ${JSON.stringify(markups)}` : "is left as it is"}`);
    process.exit(0);
  }

  const base = (env.NEWAPI_URL ?? "").replace(/\/+$/, "");
  const token = env.NEWAPI_ADMIN_TOKEN;
  if (!base || !token) {
    console.error("Set NEWAPI_URL and NEWAPI_ADMIN_TOKEN (deploy/.env or environment).");
    process.exit(1);
  }
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  const api = async (method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(`${method} ${path}: HTTP ${res.status} ${json.message ?? ""}`);
    return json.data;
  };

  const query = names.map((n) => `model=${encodeURIComponent(n)}`).join("&");
  const snapshot = await api("GET", `/api/option/model_pricing?${query}`);
  const versions = new Map(snapshot.entries.map((e) => [e.model_name, e.version]));
  const changes = names.map((name) => ({
    model_name: name,
    expected_version: versions.get(name) ?? snapshot.empty_version,
    pricing: models[name],
  }));

  await api("PATCH", "/api/option/model_pricing", { changes });
  for (const name of names) console.log(`✓ ${line(name)}`);

  if (markups) {
    await api("PUT", "/api/option/", { key: "OfficialPriceMarkup", value: JSON.stringify(markups) });
    const stored = (await api("GET", "/api/option/")).find((o) => o.key === "OfficialPriceMarkup");
    const live = JSON.parse(stored?.value || "{}");
    const off = Object.keys({ ...markups, ...live }).filter((name) => live[name] !== markups[name]);
    if (off.length) throw new Error(`OfficialPriceMarkup reads back different for ${off.join(", ")}`);
    console.log(`✓ OfficialPriceMarkup for ${Object.keys(markups).length} models`);
  } else {
    console.log("OfficialPriceMarkup is left as it is");
  }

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
}
