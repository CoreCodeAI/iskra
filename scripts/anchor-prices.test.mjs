import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyAnchors, coefficient, imageExpr, priceModel, scaleExpr, setSeconds, unitExpr } from "./anchor-prices.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));

const RATIOS = { "渠道满血Claude(可外接)": 2.05, "WAN3.0": 1, GPT: 0.7, "DeepSeek": 0.7 };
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
  const next = priceModel("seedance-2.5-720p-fixed", { perCall: 11 }, { ModelPrice: 0.9 }, RUB);
  assert.ok(Math.abs(next.ModelPrice * RUB - 11) < 1e-6);
  assert.equal(next["billing_setting.billing_expr"], undefined);
});

test("a per-second model stored as a ModelPrice becomes a per-second expression", () => {
  // The price board lists a ModelPrice under "per request". Until 2026-12-24 four per-second
  // models were stored that way, and a 5-second video at 55 ₽ was listed at 11 ₽.
  const next = priceModel("seedance-2.5-480p", { perSecond: 11 }, { ModelPrice: 0.9 }, RUB);
  assert.deepEqual(next, {
    "billing_setting.billing_mode": "tiered_expr",
    "billing_setting.billing_expr": 'tier("base", u("seconds") * 0.13414634)',
  });
  assert.deepEqual(priceModel("seedance-2.5-480p", { perSecond: 11 }, next, RUB), next);
});

test("only a per-call anchor is stored as a ModelPrice", () => {
  const anchors = read("deploy/new-api/anchor-prices.json").models;
  const priced = read("deploy/new-api/pricing.json").models;
  for (const [name, anchor] of Object.entries(anchors)) {
    assert.equal("ModelPrice" in priced[name], anchor.perCall !== undefined, name);
  }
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
    if (anchor.per !== undefined) {
      const tiers = typeof anchor.rub === "number" ? { base: anchor.rub } : anchor.rub;
      const got = [...expr.matchAll(/tier\("([^"]+)", u\("\w+"\) \* ([\d.]+)\)/g)];
      assert.deepEqual(got.map((m) => m[1]), Object.keys(tiers), name);
      for (const [, label, usd] of got) {
        assert.ok(Math.abs(usd * perUsd - tiers[label]) < 0.01, `${name} ${label}: ${usd * perUsd} ₽, anchored at ${tiers[label]}`);
      }
      continue;
    }
    if (anchor.perImage !== undefined) {
      const got = Number(expr.match(/fixed\((\d+(?:\.\d+)?)\)/)[1]) * perUsd;
      assert.ok(Math.abs(got - anchor.perImage) < 0.01, `${name}: ${got} ₽, anchored at ${anchor.perImage}`);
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
    if (anchor.cache !== undefined) {
      const cache = p.CacheRatio !== undefined
        ? input * p.CacheRatio
        : coefficient(expr, "cr") * perUsd;
      assert.ok(Math.abs(cache - anchor.cache) < 0.01, `${name} cache: ${cache} ₽, anchored at ${anchor.cache}`);
    }
  }
});

test("a price per image, video or second reads the fact the plugin reports", () => {
  assert.equal(unitExpr({ per: "image", rub: 8.2 }, 82), 'tier("base", u("image_count") * 0.1)');
  assert.equal(unitExpr({ per: "second", rub: 8.2 }, 41), 'tier("base", u("seconds") * 0.2)');
  assert.equal(
    unitExpr({ per: "video", rub: { "720p": 8.2, "1080p": 16.4, "4k": 82 } }, 82),
    'u("resolution") == "720p" ? tier("720p", u("video_count") * 0.1)' +
      ' : u("resolution") == "1080p" ? tier("1080p", u("video_count") * 0.2)' +
      ' : tier("4k", u("video_count") * 1)'
  );
  assert.equal(
    unitExpr({ per: "image", by: ["quality", "resolution"], rub: { "low 1K": 4.1, "medium 2K": 8.2 } }, 82),
    'u("quality") == "low" && u("resolution") == "1K" ? tier("low 1K", u("image_count") * 0.05)' +
      ' : tier("medium 2K", u("image_count") * 0.1)'
  );
});

test("a unit or a tier the expression cannot name is refused", () => {
  assert.throws(() => unitExpr({ per: "minute", rub: 1 }, 82), /unknown unit/);
  assert.throws(() => unitExpr({ per: "image", rub: { "low 1K": 1, "1K": 2 } }, 82), /does not name resolution/);
});

test("the last tier is the dearest, because it also takes a value nobody named", () => {
  const anchors = read("deploy/new-api/anchor-prices.json").models;
  for (const [name, { rub }] of Object.entries(anchors)) {
    if (typeof rub !== "object") continue;
    const prices = Object.values(rub);
    assert.equal(prices.at(-1), Math.max(...prices), name);
  }
});

test("a unit price replaces whatever the model carried, and is a fixed point", () => {
  const anchor = { per: "image", rub: 1.73 };
  const once = priceModel("grok-imagine-image", anchor, { ModelPrice: 0.05 }, 82);
  assert.deepEqual(Object.keys(once).sort(), ["billing_setting.billing_expr", "billing_setting.billing_mode"]);
  assert.deepEqual(priceModel("grok-imagine-image", anchor, once, 82), once);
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
    // An anchor holds one price per second; Kling's changes with resolution, sound and references.
    "kling-3.0": "priced by tier",
    "kling-3.0-omni": "priced by tier",
    "kling-3.0-turbo": "priced by tier",
    "kling-4.0": "priced by tier",
    "kling-4.5-preview": "priced by tier",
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

test("a group named as Claude Code only is restricted to Claude Code", () => {
  // The restriction is a separate option; without it any client could use the group.
  const options = read("deploy/new-api/options.json");
  const named = Object.keys(options.GroupRatio).filter((group) => /仅限\s*CC/.test(group));
  assert.deepEqual([...options["claude_code_client_setting.groups"]].sort(), named.sort());
});

// CoreCode's own gpt-image expression, read out of its production options on 2026-12-20
// (`billing_setting.billing_expr`, identical for all five models). Iskra bills image models
// the same way, so its expression must differ from this one in the base price and nothing
// else: a size CoreCode halves and Iskra does not would charge two customers of the same
// upstream differently for the same picture.
const CORECODE_IMAGE_EXPR =
  'tier("image", fixed(0.32)) * image_count' +
  ' * ((param("size") == "1024x1024" || param("size") == "1024x768" || param("size") == "768x1024"' +
  ' || param("size") == "1024x576" || param("size") == "576x1024" || param("size") == "1024x640"' +
  ' || param("size") == "640x1024" || param("size") == "512x512" || param("size") == "256x256"' +
  ' || param("size") == "1k" || param("size") == "1K") ? 0.5 : 1)' +
  ' * ((param("size") == "3840x2160" || param("size") == "2160x3840" || param("size") == "3840x3840"' +
  ' || param("size") == "4096x4096" || param("size") == "4096x2304" || param("size") == "2304x4096"' +
  ' || param("size") == "2560x1440" || param("size") == "1440x2560" || param("size") == "2560x2560"' +
  ' || param("size") == "4k" || param("size") == "4K") ? 1.5 : 1)';

const withoutBase = (expr) => expr.replace(/fixed\([0-9.]+\)/, "fixed(B)");

test("an image model is billed by the picture, in the shape CoreCode uses", () => {
  assert.equal(withoutBase(imageExpr(0.32)), withoutBase(CORECODE_IMAGE_EXPR));
  assert.equal(imageExpr(0.32), CORECODE_IMAGE_EXPR, "and at the same base, the same expression");
});

test("every shipped image model matches CoreCode's shape apart from its base", () => {
  const anchors = read("deploy/new-api/anchor-prices.json").models;
  const priced = read("deploy/new-api/pricing.json").models;
  const imaged = Object.entries(anchors).filter(([, a]) => a.perImage !== undefined);
  assert.ok(imaged.length > 0, "no model is anchored per image; this test would prove nothing");
  for (const [name] of imaged) {
    assert.equal(priced[name]["billing_setting.billing_mode"], "tiered_expr", name);
    assert.equal(withoutBase(priced[name]["billing_setting.billing_expr"]), withoutBase(CORECODE_IMAGE_EXPR), name);
  }
});

test("a per-image anchor is the price of one 2K image, halved at 1K and 1.5x at 4K", () => {
  // 12.6 ₽ for a 2K picture in a group priced at its own ratio: the expression stores the
  // base in credit units, and the multipliers are read back as the rubles each size costs.
  const next = priceModel("gpt-image-2", { perImage: 12.6 }, {}, 82);
  const base = Number(next["billing_setting.billing_expr"].match(/fixed\(([0-9.]+)\)/)[1]);
  assert.ok(Math.abs(base * 82 - 12.6) < 0.01, `2K: ${base * 82} ₽`);
  assert.ok(Math.abs(base * 0.5 * 82 - 6.3) < 0.01, `1K: ${base * 0.5 * 82} ₽`);
  assert.ok(Math.abs(base * 1.5 * 82 - 18.9) < 0.01, `4K: ${base * 1.5 * 82} ₽`);
});

test("switching a model to per-image drops the per-token ratios it carried", () => {
  // The five gpt-image models billed `p * 5 + c * 30` through ModelRatio-shaped siblings.
  // Leaving a ModelRatio behind would have the board quote a per-token price for a model
  // that charges per picture, and whatever reads the plain fields would believe it.
  const next = priceModel(
    "gpt-image-2",
    { perImage: 12.6 },
    { ModelRatio: 2.5, CompletionRatio: 6, "billing_setting.billing_expr": 'tier("standard", p * 5 + c * 30)' },
    82
  );
  assert.equal(next.ModelRatio, undefined);
  assert.equal(next.CompletionRatio, undefined);
  assert.match(next["billing_setting.billing_expr"], /^tier\("image", fixed\(/);
});

test("repricing an image model is a fixed point", () => {
  const once = priceModel("gpt-image-2", { perImage: 12.6 }, {}, 82);
  const twice = priceModel("gpt-image-2", { perImage: 12.6 }, once, 82);
  assert.deepEqual(twice, once);
});

test("a cache anchor prices the cache read on its own, not as a multiple of input", () => {
  // DeepSeek's traffic is 94-97.5% cache reads. Holding the cache at a fixed fraction of
  // the input price sold them at a fifth of the anchor while input and output sat at half.
  const next = priceModel(
    "deepseek-v4-pro",
    { in: 110, cache: 9, out: 220 },
    { ModelRatio: 0.44, CompletionRatio: 3, CacheRatio: 0.033333 },
    0.7 * 82
  );
  const input = next.ModelRatio * 2 * 0.7 * 82;
  assert.ok(Math.abs(input - 110) < 0.01, `input ${input}`);
  assert.ok(Math.abs(input * next.CacheRatio - 9) < 0.01, `cache ${input * next.CacheRatio}`);
  assert.ok(Math.abs(input * next.CompletionRatio - 220) < 0.01, `output ${input * next.CompletionRatio}`);
});

test("without a cache anchor the cache read stays a multiple of the input price", () => {
  // Most lists do price a cache read as a fixed fraction, so the old behaviour is the
  // default and only a model that names `cache` departs from it.
  const next = priceModel(
    "some-model",
    { in: 110, out: 220 },
    { ModelRatio: 0.44, CompletionRatio: 3, CacheRatio: 0.033333 },
    0.7 * 82
  );
  assert.equal(next.CacheRatio, 0.033333);
});

test("a cache anchor moves the cr term of an expression, leaving cache writes on input", () => {
  const expr = 'tier("standard", p * 4 + cr * 0.2 + cc * 5 + c * 20)';
  // Input halves, output quarters, cache is named outright at 0.1.
  assert.equal(
    scaleExpr(expr, 2, 5, 0.1),
    'tier("standard", p * 2 + cr * 0.1 + cc * 2.5 + c * 5)'
  );
  // cc still follows the input price: it went 5 -> 2.5 with p, not with cr.
});

test("repricing with a cache anchor is a fixed point", () => {
  const once = scaleExpr('tier("standard", p * 4 + cr * 0.2 + cc * 5 + c * 20)', 2, 5, 0.1);
  assert.equal(scaleExpr(once, 2, 5, 0.1), once);
});

test("a cache anchor with nowhere to land is refused", () => {
  // Silently dropping it would bill a cache read at a price nobody chose, on a model whose
  // anchor says otherwise.
  assert.throws(
    () => priceModel("no-cache-field", { in: 110, cache: 9, out: 220 }, { ModelRatio: 0.44, CompletionRatio: 3 }, 57.4),
    /needs a CacheRatio or a cr term/
  );
});

test("every DeepSeek model is anchored on all three rates", () => {
  // The gap this closes: input and output were anchored and the cache rate was not, so it
  // drifted to a fifth of the anchor while nothing failed.
  const anchors = read("deploy/new-api/anchor-prices.json").models;
  const deepseek = Object.entries(anchors).filter(([n]) => n.startsWith("deepseek-"));
  assert.ok(deepseek.length >= 3, "expected the three DeepSeek models to be anchored");
  for (const [name, a] of deepseek) {
    assert.ok(a.cache !== undefined, `${name} has no cache anchor; its cache rate would drift`);
    assert.ok(a.cache < a.in, `${name}: a cache read must be cheaper than fresh input`);
  }
});

test("a tiered model reprices to itself, though its coefficients are rounded", () => {
  const expr =
    'len <= 512000 ? tier("standard", p * 2.1 + c * 8.4 + cr * 0.42)' +
    ' : tier("long_context", p * 4.2 + c * 16.8 + cr * 0.84)';
  const anchor = { in: 23.1, out: 92.4 };
  const once = priceModel("minimax-m3", anchor, { "billing_setting.billing_expr": expr }, 0.7 * 82);
  assert.deepEqual(priceModel("minimax-m3", anchor, once, 0.7 * 82), once);
  // Input and output moving apart is still refused.
  assert.throws(() => priceModel("minimax-m3", { in: 23.1, out: 92.5 }, once, 0.7 * 82), /anchor each tier/);
});
