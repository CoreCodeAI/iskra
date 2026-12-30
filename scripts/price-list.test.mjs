import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPriceGroups, formatRub } from "../web/src/lib/price-list.ts";

// Eleven models of the console's /api/pricing on 2026-12-30, one for each way of billing.
const pricing = JSON.parse(readFileSync(new URL("./fixtures/api-pricing.json", import.meta.url), "utf8"));
const groups = buildPriceGroups(pricing, 82);
const rows = (group, model) => groups.find((g) => g.name === group).rows.filter((r) => r.model === model);
const rounded = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Number(v.toFixed(4))]));

test("a model billed by ratios costs what anchor-prices.json decided", () => {
  const { models } = JSON.parse(readFileSync(new URL("../deploy/new-api/anchor-prices.json", import.meta.url), "utf8"));
  for (const model of ["deepseek-flash", "deepseek-v4.1-flash", "deepseek-v4-pro"]) {
    const [row, ...more] = rows("DeepSeek", model);
    assert.equal(more.length, 0);
    const { in: input, out: output, cache: cacheRead } = models[model];
    assert.deepEqual(rounded(row.price), { input, output, cacheRead });
  }
});

test("the same model costs its group's ratio", () => {
  const [a] = rows("Claude(AWS Quick)", "claude-haiku-5-5");
  const [b] = rows("渠道满血Claude(可外接)", "claude-haiku-5-5");
  assert.ok(Math.abs(b.price.input / a.price.input - 2.05 / 0.33) < 1e-9);
});

test("an expression that prices by context length gives one row per range", () => {
  const [short, long] = rows("GPT", "gpt-6.1-sol");
  assert.deepEqual([short.upTo, short.above, long.upTo, long.above], [272000, undefined, undefined, 272000]);
  assert.deepEqual(rounded(short.price), { input: 114.8, output: 574, cacheRead: 5.74, cacheWrite: 143.5 });
  assert.deepEqual(rounded(long.price), { input: 229.6, output: 861, cacheRead: 11.48, cacheWrite: 287 });
});

test("video, images and fixed prices keep their own units", () => {
  assert.deepEqual(rows("Seedance视频", "seedance-2.5-480p").map((r) => [r.unit, formatRub(r.rub), r.variant]), [["second", "11 ₽", ""]]);
  assert.deepEqual(rows("Seedance视频", "seedance-2.5-720p-fixed").map((r) => [r.unit, formatRub(r.rub)]), [["request", "240 ₽"]]);
  assert.deepEqual(rows("GPT生图1-4K", "gpt-image-2").map((r) => [r.variant, formatRub(r.rub)]), [["1K", "6,3 ₽"], ["2K", "12,6 ₽"], ["4K", "18,9 ₽"]]);
  assert.equal(rows("Kling", "kling-4.0").length, 6);
});

test("an expression of another shape gives no price instead of a wrong one", () => {
  const odd = (billing_expr) => ({
    ...pricing,
    data: [{ model_name: "x", quota_type: 0, model_ratio: 37.5, model_price: 0, completion_ratio: 1, enable_groups: ["GPT"], billing_mode: "tiered_expr", billing_expr }],
  });
  for (const expr of [
    'tier("a", p * 2 + c * 10) * 2',
    'tier("a", p * 2 + c * 10 + 5)',
    'hour < 8 ? tier("a", p * 1 + c * 5) : tier("b", p * 2 + c * 10)',
    'tier("a", max(p, 1) * 2 + c * 10)',
  ]) assert.deepEqual(buildPriceGroups(odd(expr), 82), [], expr);
});

test("`auto` is not listed as a group of its own", () => {
  assert.ok("auto" in pricing.usable_group);
  assert.equal(groups.find((g) => g.name === "auto"), undefined);
});
