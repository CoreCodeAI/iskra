#!/usr/bin/env node
/**
 * Derive deploy/new-api/pricing.json from deploy/new-api/anchor-prices.json.
 *
 *   node scripts/anchor-prices.mjs           # rewrite pricing.json
 *   node scripts/anchor-prices.mjs --check   # fail if it is out of date, write nothing
 *
 * Prices are decided in rubles, against one named group, in anchor-prices.json. New API
 * wants a base price in USD: it charges base × GroupRatio and shows ₽ = USD × RUB_PER_USD.
 * This does that division, so the ruble figure an operator agreed to is the figure a
 * customer in that group sees, and every other group follows from its own ratio.
 *
 * Doing it by hand is how the rate bug of 2026-12-19 happened, where the board was built
 * on an exchange rate of 7.3 while the site displayed 82 and every price read a ninth of
 * its real value. The arithmetic belongs in one place that a test can reach.
 *
 * Ratios come from deploy/new-api/options.json, which is the only place they are set.
 * RUB_PER_USD comes from the environment or deploy/.env, as the apply scripts read it.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");

function loadDotEnv(path) {
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

/** A coefficient, short enough to read and exact enough that the ruble price round-trips. */
export function num(value) {
  const rounded = Number(value.toFixed(8));
  if (!Number.isFinite(rounded)) throw new Error(`not a number: ${value}`);
  return rounded;
}

const TERM = /\b([a-z][a-z0-9_]*)\s*\*\s*(\d+(?:\.\d+)?)/g;
const SECONDS = /u\("seconds"\)\s*\*\s*(\d+(?:\.\d+)?)/g;

// The sizes CoreCode charges half and one-and-a-half for, and the multipliers it uses.
// An image model is sold by the picture, and the picture a customer asks for is named by
// the `size` parameter, which arrives either as a pixel pair or as a shorthand. A size the
// lists do not name — "auto", which most callers send — falls through both and pays the
// base price. Copied from CoreCode's own expression so the two boards charge alike; the
// shape is the contract, the base price is not.
const SMALL_SIZES = [
  "1024x1024", "1024x768", "768x1024", "1024x576", "576x1024",
  "1024x640", "640x1024", "512x512", "256x256", "1k", "1K",
];
const LARGE_SIZES = [
  "3840x2160", "2160x3840", "3840x3840", "4096x4096", "4096x2304",
  "2304x4096", "2560x1440", "1440x2560", "2560x2560", "4k", "4K",
];
const SMALL_MULTIPLIER = 0.5;
const LARGE_MULTIPLIER = 1.5;
// A `g` pattern carries lastIndex across calls, so asking it a yes/no question mid-run
// answers about wherever the previous call stopped. Testing uses its own copy.
const HAS_SECONDS = new RegExp(SECONDS.source);

/** The first coefficient of `name` in an expression, or undefined. */
export function coefficient(expr, name) {
  for (const [, ident, value] of expr.matchAll(TERM)) {
    if (ident === name) return Number(value);
  }
  return undefined;
}

/**
 * Reprice an expression around a new input and output price.
 *
 * Every other coefficient is a fixed multiple of one of those two — a cache read is 0.05 of
 * the input price, a 1h cache write 2, a second tier's input 5 — and is rebuilt from that
 * multiple rather than scaled by a factor. Scaling drifts: the factor on a re-run is 1 only
 * to within the rounding of the value it is applied to, so each run nudged the last digit
 * (2.97441999 → 2.97442 → …) and --check could never pass twice. A multiple of a real price
 * list is a short number, so rounding it is exact and repricing is a fixed point.
 *
 * `newCache` prices the cache read (`cr`) on its own instead, for a model whose anchor names
 * one. The multiple is the thing being overridden: a reseller's cache discount is not a fixed
 * fraction of its input price, and holding it at one sold DeepSeek's cache reads — 94% of its
 * tokens — at a fifth of the anchor while input and output sat at half (2026-12-20). Cache
 * writes keep following the input price, which is what the lists do.
 */
export function scaleExpr(expr, newInput, newOutput, newCache) {
  const p0 = coefficient(expr, "p");
  const c0 = coefficient(expr, "c");
  if (p0 === undefined || c0 === undefined) throw new Error("expression has no p and c");
  return expr.replace(TERM, (whole, ident, value) => {
    if (ident === "cr" && newCache !== undefined) return `cr * ${num(newCache)}`;
    const anchored = ident === "c" ? newOutput : newInput;
    const multiple = Number((Number(value) / (ident === "c" ? c0 : p0)).toFixed(6));
    return `${ident} * ${num(anchored * multiple)}`;
  });
}

/** Set the per-second price of a video expression. */
export function setSeconds(expr, usdPerSecond) {
  return expr.replace(SECONDS, () => `u("seconds") * ${num(usdPerSecond)}`);
}

/**
 * The per-image expression for one image model, at a base price in stored units.
 *
 * It is built here rather than scaled from whatever the model carried, because the shape
 * itself is the change: the model used to bill per token, so there is no base to scale.
 * `fixed()` makes the price a per-request one, `image_count` charges each picture in a
 * batch, and the two size tests move the base to the size actually asked for.
 */
export function imageExpr(usdPerImage) {
  const any = (sizes) => sizes.map((s) => `param("size") == "${s}"`).join(" || ");
  return (
    `tier("image", fixed(${num(usdPerImage)})) * image_count` +
    ` * ((${any(SMALL_SIZES)}) ? ${SMALL_MULTIPLIER} : 1)` +
    ` * ((${any(LARGE_SIZES)}) ? ${LARGE_MULTIPLIER} : 1)`
  );
}

/** The fact a task plugin reports for each unit an anchor can be `per`. */
const FACTS = { second: "seconds", image: "image_count", video: "video_count" };

/**
 * The expression for a model a task plugin serves, priced per second, image or video.
 *
 * `rub` is one price, or a price per tier. A tier is named by the values of the facts in `by`
 * ("2K", or "low 2K" for quality and resolution), in that order; its name is also the label
 * the price board shows. The last tier has no condition, so a value the plugin adds later is
 * charged the last price: list the dearest tier last.
 */
export function unitExpr({ per, by = ["resolution"], rub }, perUsd) {
  const fact = FACTS[per];
  if (!fact) throw new Error(`unknown unit: ${per}`);
  const tier = (label, price) => `tier("${label}", u("${fact}") * ${num(price / perUsd)})`;
  if (typeof rub === "number") return tier("base", rub);
  const tiers = Object.entries(rub);
  return tiers.map(([label, price], i) => {
    const values = label.split(" ");
    if (values.length !== by.length) throw new Error(`tier "${label}" does not name ${by.join(" and ")}`);
    if (i === tiers.length - 1) return tier(label, price);
    return `${by.map((name, n) => `u("${name}") == "${values[n]}"`).join(" && ")} ? ${tier(label, price)}`;
  }).join(" : ");
}

/**
 * The pricing.json entry for one model at its anchored ruble price.
 *
 * `perUsd` is what one unit of the stored base costs the customer in rubles: the group's
 * ratio times the exchange rate. Dividing the anchor by it gives the base to store.
 */
export function priceModel(name, anchor, current, perUsd) {
  const next = structuredClone(current);

  if (anchor.per !== undefined) {
    // The whole price is the expression; anything else the model carried would contradict it.
    return {
      "billing_setting.billing_mode": "tiered_expr",
      "billing_setting.billing_expr": unitExpr(anchor, perUsd),
    };
  }

  if (anchor.perImage !== undefined) {
    next["billing_setting.billing_mode"] = "tiered_expr";
    next["billing_setting.billing_expr"] = imageExpr(anchor.perImage / perUsd);
    // A per-token model carries ratios that would answer anything reading the plain fields
    // while the expression bills. An image sold by the picture has no per-token price to
    // report, so they go rather than sit there contradicting the expression.
    delete next.ModelRatio;
    delete next.CompletionRatio;
    return next;
  }

  if (anchor.perCall !== undefined) {
    next.ModelPrice = num(anchor.perCall / perUsd);
    return next;
  }

  if (anchor.perSecond !== undefined) {
    // Always the expression, never a ModelPrice. New API multiplies a ModelPrice by the
    // seconds a video plugin reports, so either shape charges the same, but /api/pricing
    // calls a ModelPrice per-request and the price board then lists the price of one second
    // as the price of a whole video (2026-12-24).
    const usd = anchor.perSecond / perUsd;
    const expr = next["billing_setting.billing_expr"];
    if (expr && !HAS_SECONDS.test(expr)) {
      throw new Error(`${name}: a per-second anchor cannot land in an expression without u("seconds")`);
    }
    delete next.ModelPrice;
    next["billing_setting.billing_mode"] = "tiered_expr";
    next["billing_setting.billing_expr"] = expr ? setSeconds(expr, usd) : `tier("base", u("seconds") * ${num(usd)})`;
    return next;
  }

  if (anchor.in === undefined || anchor.out === undefined) {
    throw new Error(`${name}: a token anchor needs both in and out`);
  }

  // ModelRatio 1 is $2 per 1M input tokens; output is a multiple of input. A model can
  // carry both shapes, and then the expression is the one that bills (billing_mode is
  // tiered_expr) while the ratios answer whatever reads the plain fields. They are written
  // together so the two cannot drift: claude-fable-5-2 shipped at ModelRatio 6, which is
  // $12 per 1M, beside an expression charging $8.
  //
  // CacheRatio is a fraction of ModelRatio, not a price, so it is the anchored cache price
  // over the anchored input price. A model that carries no cache field and no `cr` term has
  // nowhere to put a cache anchor, and is refused below rather than billed at a price nobody
  // asked for.
  const expr = next["billing_setting.billing_expr"];
  if (anchor.cache !== undefined && next.CacheRatio === undefined && coefficient(expr ?? "", "cr") === undefined) {
    throw new Error(`${name}: a cache anchor needs a CacheRatio or a cr term to land in`);
  }
  if (next.ModelRatio !== undefined) {
    next.ModelRatio = num(anchor.in / perUsd / 2);
    next.CompletionRatio = num(anchor.out / anchor.in);
    if (anchor.cache !== undefined && next.CacheRatio !== undefined) {
      next.CacheRatio = num(anchor.cache / anchor.in);
    }
  }

  if (!expr) {
    if (next.ModelRatio !== undefined) return next;
    throw new Error(`${name}: no ModelRatio and no expression to price`);
  }
  const p = coefficient(expr, "p");
  const c = coefficient(expr, "c");
  if (p === undefined || c === undefined) {
    throw new Error(`${name}: its expression has no p and c to anchor against`);
  }
  const newInput = anchor.in / perUsd;
  const newOutput = anchor.out / perUsd;
  // Only the first tier is anchored. Where input and output move by different amounts there
  // is no answer for a second tier that is not a guess, so refuse rather than invent one.
  // num() keeps eight decimals, so on a re-run the two factors differ by that rounding alone
  // (1.1e-8 for minimax-m3); the tolerance sits above it and far below any real difference.
  const tiers = (expr.match(/tier\(/g) || []).length;
  const inFactor = newInput / p;
  const outFactor = newOutput / c;
  if (tiers > 1 && Math.abs(inFactor / outFactor - 1) > 1e-6) {
    throw new Error(
      `${name}: ${tiers} tiers, but input scales by ${inFactor} and output by ${outFactor}; ` +
      `anchor each tier or price them apart`
    );
  }
  next["billing_setting.billing_expr"] = scaleExpr(
    expr,
    newInput,
    newOutput,
    anchor.cache === undefined ? undefined : anchor.cache / perUsd
  );
  return next;
}

/** Every anchored model repriced, plus the rubles each one now costs, for the report. */
export function applyAnchors({ anchors, ratios, models, rubPerUsd }) {
  const priced = structuredClone(models);
  const report = [];
  for (const [name, anchor] of Object.entries(anchors)) {
    const current = priced[name];
    if (!current) throw new Error(`${name}: anchored but absent from pricing.json`);
    const ratio = ratios[anchor.group];
    if (ratio === undefined) throw new Error(`${name}: group ${anchor.group} has no ratio`);
    const perUsd = ratio * rubPerUsd;
    priced[name] = priceModel(name, anchor, current, perUsd);
    report.push({
      name,
      group: anchor.group,
      changed: JSON.stringify(priced[name]) !== JSON.stringify(current),
      rub: anchor.per !== undefined
        ? `${Object.values(typeof anchor.rub === "number" ? [anchor.rub] : anchor.rub).join(" / ")}`
        : anchor.perCall ?? anchor.perSecond ?? anchor.perImage ?? `${anchor.in} / ${anchor.out}`,
    });
  }
  return { priced, report };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const env = { ...loadDotEnv(join(root, "deploy/.env")), ...process.env };
  const rubPerUsd = Number(env.RUB_PER_USD ?? 82);
  const pricingPath = join(root, "deploy/new-api/pricing.json");
  const anchorFile = JSON.parse(readFileSync(join(root, "deploy/new-api/anchor-prices.json"), "utf8"));
  const options = JSON.parse(readFileSync(join(root, "deploy/new-api/options.json"), "utf8"));
  const pricing = JSON.parse(readFileSync(pricingPath, "utf8"));

  const { priced, report } = applyAnchors({
    anchors: anchorFile.models,
    ratios: options.GroupRatio,
    models: pricing.models,
    rubPerUsd,
  });

  const next = JSON.stringify({ ...pricing, models: priced }, null, 2) + "\n";
  const changed = report.filter((r) => r.changed);

  if (check) {
    if (next !== readFileSync(pricingPath, "utf8")) {
      console.error(
        `deploy/new-api/pricing.json is out of date with anchor-prices.json ` +
        `(${changed.length} model(s) differ). Run: node scripts/anchor-prices.mjs`
      );
      process.exit(1);
    }
    console.log(`pricing.json matches all ${report.length} anchored model(s) at ${rubPerUsd} ₽/$.`);
    process.exit(0);
  }

  writeFileSync(pricingPath, next);
  for (const r of report) {
    console.log(`${r.changed ? "~" : " "} ${r.name.padEnd(24)} ${String(r.rub).padStart(14)} ₽  ${r.group}`);
  }
  console.log(`\n${changed.length} of ${report.length} anchored model(s) repriced at ${rubPerUsd} ₽/$.`);
}
