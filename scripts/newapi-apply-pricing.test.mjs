import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, previewLine } from "./newapi-apply-pricing.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const RUB = 82;

// What the operator reads is the only check between a generated board and a live one, so a
// preview that rounds, mislabels or silently omits a figure is how a wrong price gets
// approved.

test("a per-token model shows its input and output in rubles", () => {
  assert.equal(describe({ ModelRatio: 2.5, CompletionRatio: 4 }, RUB), "410 / 1640 ₽ per 1M");
});

test("a per-call model shows the one price it charges", () => {
  assert.equal(describe({ ModelPrice: 2.92682927 }, RUB), "240 ₽ per call/second");
});

test("an image model shows the three sizes, not its 900-character expression", () => {
  const expr =
    'tier("image", fixed(0.15365854)) * image_count' +
    ' * ((param("size") == "1024x1024" || param("size") == "1K") ? 0.5 : 1)' +
    ' * ((param("size") == "3840x2160" || param("size") == "4K") ? 1.5 : 1)';
  assert.equal(
    describe({ "billing_setting.billing_expr": expr }, RUB),
    "1K 6.30 / 2K 12.6 / 4K 18.9 ₽ per image"
  );
});

test("the preview reads the size multipliers rather than assuming CoreCode's", () => {
  const expr =
    'tier("image", fixed(0.1)) * image_count' +
    ' * ((param("size") == "1K") ? 0.25 : 1) * ((param("size") == "4K") ? 4 : 1)';
  assert.equal(describe({ "billing_setting.billing_expr": expr }, RUB), "1K 2.05 / 2K 8.20 / 4K 32.8 ₽ per image");
});

test("a per-second model still falls through to its expression", () => {
  // There is no per-second preview yet, and inventing one here would hide that.
  const expr = 'tier("base", u("seconds") * 0.05207317)';
  assert.match(describe({ "billing_setting.billing_expr": expr }, RUB), /^expr \(USD\/1M × 82\): tier\("base"/);
});

test("every model in the shipped board previews as something an operator can price", () => {
  // The failure this catches is a new shape landing in pricing.json and printing as a raw
  // expression nobody reads, which is what image models did until 2026-12-20.
  const models = read("deploy/new-api/pricing.json").models;
  for (const [name, p] of Object.entries(models)) {
    const text = describe(p, RUB);
    if (!text.startsWith("expr (")) {
      assert.match(text, /₽/, `${name}: ${text}`);
      continue;
    }
    // A raw expression is tolerated only for the token and per-second shapes, which carry
    // their rubles in coefficients an operator can read off directly.
    assert.match(text, /\b(p|u\("seconds"\))\s*\*/, `${name} previews as an unreadable expression: ${text}`);
  }
});

test("the preview is read at the group's ratio, not at the bare base", () => {
  // A stored base is multiplied by the group ratio before the exchange rate. Previewing at
  // the bare rate overstated every model in a discounted group: DeepSeek at 0.7 read 18.6 ₽
  // where the customer pays 13, and 35 of the 55 anchored models were in such a group.
  const p = { ModelRatio: 0.11324042, CompletionRatio: 3.84615385, CacheRatio: 0.05 };
  assert.equal(describe(p, 82), "18.6 / 71.4 ₽ per 1M, cache read 0.93");
  assert.equal(describe(p, 0.7 * 82), "13.0 / 50.0 ₽ per 1M, cache read 0.65");
});

test("every anchored model previews as the rubles its anchor names", () => {
  // Ties the operator's approval line to the decision file through the same function the
  // script prints with, so a caller that passes the wrong rate fails here too: asserting on
  // describe() alone missed exactly that, because the bug was never in describe().
  const board = {
    models: read("deploy/new-api/pricing.json").models,
    anchors: read("deploy/new-api/anchor-prices.json").models,
    ratios: read("deploy/new-api/options.json").GroupRatio,
    rub: RUB,
  };
  let checked = 0;
  for (const [name, a] of Object.entries(board.anchors)) {
    const text = previewLine(name, board);
    const want = a.perCall ?? a.perSecond ?? a.perImage ?? a.in;
    if (want === undefined || / expr \(/.test(text)) continue;
    // A per-image preview is labelled by size ("1K 6.30 / 2K 12.6"), so read the 2K figure
    // the anchor names rather than the first number, which is part of a label.
    const shown = a.perImage !== undefined
      ? Number(text.match(/2K (\d+(?:\.\d+)?)/)[1])
      : Number(text.match(/\s(\d+(?:\.\d+)?)\s/)[1]);
    assert.ok(
      Math.abs(shown - want) / want < 0.01,
      `${name}: previews ${shown} \u20bd, anchored at ${want} (${text})`
    );
    checked++;
  }
  assert.ok(checked > 20, `only ${checked} models were actually checked`);
});

test("an unanchored model is previewed at ratio 1 and labelled as such", () => {
  const board = { models: { x: { ModelPrice: 1 } }, anchors: {}, ratios: {}, rub: 82 };
  assert.match(previewLine("x", board), /82\.0 \u20bd per call\/second\s+\(unanchored, at ratio 1\)/);
});
