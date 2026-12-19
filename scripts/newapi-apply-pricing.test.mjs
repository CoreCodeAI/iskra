import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe } from "./newapi-apply-pricing.mjs";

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
