import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyAnchors, coefficient, priceModel, scaleExpr, setSeconds } from "./anchor-prices.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));

const RATIOS = { "渠道满血Claude(可外接)": 2.05, "WAN3.0": 1, GPT: 0.7, "DeepSeek（官Key）": 0.7 };
const RUB = 82;

test("a coefficient is read by its own name, not by a prefix of it", () => {
  const expr = 'tier("standard", p * 4 + cr * 0.2 + cc * 5 + cc1h * 8 + c * 20)';
  assert.equal(coefficient(expr, "p"), 4);
  assert.equal(coefficient(expr, "c"), 20, "c must not read cr's 0.2");
  assert.equal(coefficient(expr, "cc1h"), 8);
  assert.equal(coefficient(expr, "img"), undefined);
});

test("output moves on its own and the cache terms follow the input", () => {
  const expr = 'tier("standard", p * 4 + cr * 0.2 + cc * 5 + cc1h * 8 + c * 20)';
  // Input halves, output quarters: the cache terms track the input, not the output.
  assert.equal(
    scaleExpr(expr, 2, 5),
    'tier("standard", p * 2 + cr * 0.1 + cc * 2.5 + cc1h * 4 + c * 5)'
  );
});

test("repricing is a fixed point, so --check can pass twice", () => {
  // Rebuilding by scaling drifted in the last digit on every run (2.97441999 → 2.97442),
  // which left pricing.json permanently out of date with the file it is generated from.
  const once = scaleExpr('tier("standard", p * 2 + cr * 0.1 + cc * 2.5 + cc1h * 4 + c * 10)', 250 / 168.1, 1250 / 168.1);
  const twice = scaleExpr(once, 250 / 168.1, 1250 / 168.1);
  assert.equal(twice, once);
  assert.equal(scaleExpr(twice, 250 / 168.1, 1250 / 168.1), once);
});

test("a second tier keeps its multiple of the first", () => {
  const expr = 'len <= 100000 ? tier("0_100k", p * 0.1 + c * 0.5) : tier("100k_plus", p * 0.5 + c * 2.5)';
  const out = scaleExpr(expr, 0.0892326, 0.446163);
  // The 100k_plus tier charges 5× the base tier, before and after.
  assert.match(out, /tier\("100k_plus", p \* 0\.446163 \+ c \* 2\.230815\)/);
  assert.equal(scaleExpr(out, 0.0892326, 0.446163), out, "and it stays put on a re-run");
});

test("a per-second price replaces only the seconds coefficient", () => {
  assert.equal(
    setSeconds('tier("base", u("seconds") * 0.36)', 0.0520732),
    'tier("base", u("seconds") * 0.0520732)'
  );
});

test("the seconds test does not go stale across calls", () => {
  // A `g` regex asked `.test` twice in a row answers the second from where the first
  // stopped. Two per-second models in one run is the ordinary case, so it must hold.
  const expr = 'tier("base", u("seconds") * 0.36)';
  const once = priceModel("a", { perSecond: 4.27 }, { "billing_setting.billing_expr": expr }, 82);
  const twice = priceModel("b", { perSecond: 4.27 }, { "billing_setting.billing_expr": expr }, 82);
  assert.deepEqual(once, twice);
});

test("a repriced Claude model charges the anchored rubles in its own group", () => {
  const current = {
    "billing_setting.billing_mode": "tiered_expr",
    "billing_setting.billing_expr": 'tier("standard", p * 4 + cr * 0.2 + cc * 5 + cc1h * 8 + c * 20)',
  };
  const perUsd = 2.05 * RUB;
  const next = priceModel("claude-opus-5-5", { in: 434, out: 2170 }, current, perUsd);
  const expr = next["billing_setting.billing_expr"];
  assert.ok(Math.abs(coefficient(expr, "p") * perUsd - 434) < 0.01);
  assert.ok(Math.abs(coefficient(expr, "c") * perUsd - 2170) < 0.01);
  // Anthropic's cache multiples survive: read 0.05× input, 5m write 1.25×, 1h write 2×.
  assert.ok(Math.abs(coefficient(expr, "cr") / coefficient(expr, "p") - 0.05) < 1e-9);
  assert.ok(Math.abs(coefficient(expr, "cc") / coefficient(expr, "p") - 1.25) < 1e-9);
  assert.ok(Math.abs(coefficient(expr, "cc1h") / coefficient(expr, "p") - 2) < 1e-9);
});

test("a cheaper group pays its own ratio, not the anchored one", () => {
  const current = {
    "billing_setting.billing_expr": 'tier("standard", p * 4 + c * 20)',
  };
  const next = priceModel("claude-opus-5-5", { in: 434, out: 2170 }, current, 2.05 * RUB);
  const base = coefficient(next["billing_setting.billing_expr"], "p");
  // Claude Cursor is 1.8 against the anchored 2.05, so it pays 1.8/2.05 of 434 ₽.
  assert.ok(Math.abs(base * 1.8 * RUB - 434 * (1.8 / 2.05)) < 0.01);
  // Claude(AWS Quick) at 0.33 is the cheapest group that serves it.
  assert.ok(Math.abs(base * 0.33 * RUB - 434 * (0.33 / 2.05)) < 0.01);
});

test("a ModelRatio model is priced through New API's $2 unit", () => {
  const next = priceModel(
    "deepseek-v4.1-flash",
    { in: 11.2, out: 44.8 },
    { ModelRatio: 1, CompletionRatio: 1, CacheRatio: 0.02 },
    0.7 * RUB
  );
  assert.ok(Math.abs(next.ModelRatio * 2 * 0.7 * RUB - 11.2) < 1e-6);
  assert.equal(next.CompletionRatio, 4);
  assert.equal(next.CacheRatio, 0.02, "a cache multiple of the input price is not repriced");
});

test("a model carrying both shapes prices the expression that bills, and the ratio with it", () => {
  // claude-fable-5-2 shipped at ModelRatio 6 ($12 per 1M) beside an expression charging $8.
  // Under tiered_expr the expression bills, so pricing only the ratio would move nothing.
  const next = priceModel(
    "claude-fable-5-2",
    { in: 868, out: 4340 },
    {
      ModelRatio: 6,
      CompletionRatio: 5,
      "billing_setting.billing_mode": "tiered_expr",
      "billing_setting.billing_expr": 'tier("base", p * 8 + c * 40 + cr * 0.2)',
    },
    2.05 * RUB
  );
  const perUsd = 2.05 * RUB;
  const expr = next["billing_setting.billing_expr"];
  assert.ok(Math.abs(coefficient(expr, "p") * perUsd - 868) < 0.01, "the expression moved");
  assert.ok(Math.abs(coefficient(expr, "c") * perUsd - 4340) < 0.01);
  // Both shapes now say the same price, so whichever a reader trusts gives one answer.
  assert.ok(Math.abs(next.ModelRatio * 2 * perUsd - 868) < 0.01);
  assert.ok(Math.abs(next.ModelRatio * 2 * next.CompletionRatio * perUsd - 4340) < 0.01);
});

test("a per-call model keeps its shape", () => {
  const next = priceModel("seedance-2.5-480p", { perCall: 11 }, { ModelPrice: 0.9 }, RUB);
  assert.ok(Math.abs(next.ModelPrice * RUB - 11) < 1e-6);
  assert.equal(next["billing_setting.billing_expr"], undefined);
});

test("a multi-tier model whose input and output move apart is refused", () => {
  const current = {
    "billing_setting.billing_expr":
      'len <= 100000 ? tier("0_100k", p * 1 + c * 5) : tier("100k_plus", p * 2 + c * 10)',
  };
  // The anchor prices only the first tier; nothing says what the second should become.
  assert.throws(
    () => priceModel("m", { in: 100, out: 400 }, current, RUB),
    /tiers/
  );
  // Moving together scales every tier by the one factor, which is well defined.
  const ok = priceModel("m", { in: 41, out: 205 }, current, RUB);
  assert.match(ok["billing_setting.billing_expr"], /tier\("100k_plus", p \* 1 \+ c \* 5\)/);
});

test("an anchor naming an unknown group or model is refused", () => {
  assert.throws(
    () => applyAnchors({ anchors: { a: { group: "nope", in: 1, out: 1 } }, ratios: {}, models: { a: {} }, rubPerUsd: RUB }),
    /no ratio/
  );
  assert.throws(
    () => applyAnchors({ anchors: { gone: { group: "GPT", in: 1, out: 1 } }, ratios: RATIOS, models: {}, rubPerUsd: RUB }),
    /absent from pricing.json/
  );
});

test("the shipped files agree: every anchor lands on its ruble price", () => {
  const anchors = read("deploy/new-api/anchor-prices.json").models;
  const ratios = read("deploy/new-api/options.json").GroupRatio;
  const { priced } = applyAnchors({
    anchors,
    ratios,
    models: read("deploy/new-api/pricing.json").models,
    rubPerUsd: RUB,
  });

  for (const [name, anchor] of Object.entries(anchors)) {
    const perUsd = ratios[anchor.group] * RUB;
    const p = priced[name];
    const expr = p["billing_setting.billing_expr"];
    if (anchor.perSecond !== undefined || anchor.perCall !== undefined) {
      const want = anchor.perCall ?? anchor.perSecond;
      const got = p.ModelPrice !== undefined
        ? p.ModelPrice * perUsd
        : Number(expr.match(/u\("seconds"\)\s*\*\s*(\d+(?:\.\d+)?)/)[1]) * perUsd;
      assert.ok(Math.abs(got - want) < 0.01, `${name}: ${got} ₽, anchored at ${want}`);
      continue;
    }
    const input = p.ModelRatio !== undefined
      ? p.ModelRatio * 2 * perUsd
      : coefficient(expr, "p") * perUsd;
    const output = p.ModelRatio !== undefined
      ? p.ModelRatio * 2 * p.CompletionRatio * perUsd
      : coefficient(expr, "c") * perUsd;
    assert.ok(Math.abs(input - anchor.in) < 0.01, `${name} input: ${input} ₽, anchored at ${anchor.in}`);
    assert.ok(Math.abs(output - anchor.out) < 0.01, `${name} output: ${output} ₽, anchored at ${anchor.out}`);
  }
});

test("a per-call price is stored whole, not multiplied by a duration", () => {
  // A '-fixed' model charges its ModelPrice once however long the clip is, because its
  // upstream does too. Treating it per second would divide the price by the duration.
  const next = priceModel("seedance-2.5-720p-fixed", { perCall: 240 }, { ModelPrice: 1 }, 82);
  assert.ok(Math.abs(next.ModelPrice * 82 - 240) < 1e-6);
});

test("every model in pricing.json is anchored, or is a listed exception", () => {
  // Guards the gap this file exists to close: a model priced by hand drifts from the rubles
  // it was agreed at, and one with no price at all bills at New API's default ratio of 37.5.
  // Adding a model means anchoring it or saying here why it cannot be.
  const UNANCHORED = {
    // Priced, but no Iskra channel serves them, so they have no group to be priced against.
    "claude-haiku-4-5": "not served",
    "claude-opus-4-5": "not served",
    "claude-sonnet-4-5": "not served",
    "gemini-3.8-flash": "not served",
    "grok-imagine-image": "not served",
  };
  const anchors = read("deploy/new-api/anchor-prices.json").models;
  const priced = read("deploy/new-api/pricing.json").models;
  for (const name of Object.keys(priced)) {
    assert.ok(
      name in anchors || name in UNANCHORED,
      `${name} is priced but not anchored; anchor it or list it here with a reason`
    );
  }
  for (const name of Object.keys(UNANCHORED)) {
    assert.ok(name in priced, `${name} is listed as an exception but is not in pricing.json`);
    assert.ok(!(name in anchors), `${name} is anchored now; drop it from the exception list`);
  }
});

test("every currency rate comes from the one variable, none is hardcoded", () => {
  // Price settles top-ups, USDExchangeRate is what the price board divides by, and the display
  // rate is what a customer reads. They are the same number of rubles per dollar, so they are
  // written from one variable. Pinning one of them to a literal silently reprices the board:
  // a Price of 90 beside a board built at 82 bills 10% over what the page shows.
  const options = read("deploy/new-api/options.json");
  for (const key of ["Price", "USDExchangeRate", "general_setting.custom_currency_exchange_rate"]) {
    assert.equal(options[key], "${RUB_PER_USD}", `${key} must come from RUB_PER_USD, not a literal`);
  }
});

test("every anchored group is one New API offers", () => {
  const anchors = read("deploy/new-api/anchor-prices.json").models;
  const options = read("deploy/new-api/options.json");
  for (const [name, anchor] of Object.entries(anchors)) {
    assert.ok(anchor.group in options.GroupRatio, `${name}: ${anchor.group} has no ratio`);
    assert.ok(anchor.group in options.UserUsableGroups, `${name}: ${anchor.group} is not on sale`);
  }
});
