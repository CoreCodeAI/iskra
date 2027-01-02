import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPriceGroups, formatRub } from "../web/src/lib/price-list.ts";
import { PRICING_TITLE, withStaticPrices } from "../web/src/lib/pricing-page.ts";

// Eleven models of the console's /api/pricing on 2026-12-30 and two priced on 2027-01-02, one for
// each way of billing.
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
  assert.deepEqual(
    rows("综合视频", "veo-3.1-lite").map((r) => [r.unit, r.variant, formatRub(r.rub)]),
    [["video", "720p", "19,2 ₽"], ["video", "1080p", "30,71 ₽"], ["video", "4k", "102,37 ₽"]]
  );
  assert.deepEqual(rows("综合生图", "grok-imagine-image-2.0").map((r) => [r.unit, r.variant, formatRub(r.rub)])[1], ["image", "low 2K", "6,48 ₽"]);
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

const SHELL = `<!doctype html><html lang="ru"><head>
<title>Искра API</title>
<meta name="title" content="Искра API" />
<meta
  name="description"
  content="Личный кабинет"
/></head><body>
  <div id="root" translate="no" class="notranslate"></div>
</body></html>`;
const prices = { groups, rubPerUsd: 82, readAt: "2026-12-30T12:00:00Z" };

test("the shell gets the prices next to an untouched, empty root", () => {
  const html = withStaticPrices(SHELL, prices, "https://iskraapi.com/pricing");
  assert.equal(html.match(/<title>/g).length, 1);
  assert.equal(html.match(/name="description"/g).length, 1);
  assert.ok(html.includes(`<title>${PRICING_TITLE}</title>`));
  assert.ok(html.includes('<link rel="canonical" href="https://iskraapi.com/pricing" />'));
  assert.equal(html.match(/<h1>/g).length, 1);
  // The console starts only when its root is empty.
  assert.ok(html.includes('<div id="root" translate="no" class="notranslate"></div>'));
  assert.ok(html.indexOf("</main>") < html.indexOf('<div id="root"'));
  assert.match(html, /<code>veo-3\.1-lite<\/code> <span>720p<\/span><\/th><td data-label="Цена за видео">/);
  assert.ok(html.includes("<span>низкое качество, 2K</span>"));
  assert.match(html, /<code>deepseek-v4-pro<\/code><\/th><td data-label="Ввод">110 ₽<\/td><td data-label="Ввод из кэша">9 ₽<\/td><td data-label="Вывод">220 ₽<\/td>/);
});

test("a page that is not the console's shell, or already has the prices, is left as it is", () => {
  assert.equal(withStaticPrices("<p>502</p>", prices, "u"), "<p>502</p>");
  const once = withStaticPrices(SHELL, prices, "u");
  assert.equal(withStaticPrices(once, prices, "u"), once);
});
