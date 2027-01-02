/**
 * Ruble prices computed from the console's public `/api/pricing`, the data its own price board
 * reads. Nothing here is typed in by hand: a price is the model's base price in dollars, times
 * the group's ratio, times the site's rubles per dollar of balance.
 *
 * A model bills either by ratios (`model_ratio` is half the dollars per million input tokens) or
 * by a billing expression. Only the expression shapes the site sells with are read; any other
 * yields no price, so a page can leave the model out but never misquote it.
 */

export type PricingModel = {
  model_name: string;
  /** 0 bills by tokens or by `billing_expr`, 1 bills `model_price` dollars per request. */
  quota_type: number;
  model_ratio: number;
  model_price: number;
  completion_ratio: number;
  cache_ratio?: number;
  create_cache_ratio?: number;
  enable_groups: string[];
  billing_mode?: string;
  billing_expr?: string;
};

export type PricingResponse = {
  success: boolean;
  data: PricingModel[];
  group_ratio: Record<string, number>;
  usable_group: Record<string, string>;
};

/** Rubles per million tokens. A missing key means the model has no such price. */
export type TokenPrice = { input: number; output: number; cacheRead?: number; cacheWrite?: number };

export type PriceRow =
  /** `upTo` and `above` are the context length, in tokens, the price applies to. */
  | { model: string; unit: "tokens"; price: TokenPrice; upTo?: number; above?: number }
  /** `variant` is the plugin's own label, such as "1080p audio"; empty when there is one price. */
  | { model: string; unit: "second"; rub: number; variant: string }
  | { model: string; unit: "image"; rub: number; variant: string }
  | { model: string; unit: "video"; rub: number; variant: string }
  | { model: string; unit: "request"; rub: number };

export type PriceGroup = { name: string; description: string; rows: PriceRow[] };

const NUMBER = String.raw`\d+(?:\.\d+)?`;
/** What a task plugin counts, and the unit a price of it is for. */
const FACT_UNITS = { seconds: "second", image_count: "image", video_count: "video" } as const;
const FACT = Object.keys(FACT_UNITS).join("|");
const TIER = new RegExp(String.raw`^tier\("([^"]*)", ([^()]*(?:u\("(?:${FACT})"\)[^()]*)?)\)$`);

type Tier = { condition: string; label: string; body: string };

/** Splits `cond ? tier(…) : cond ? tier(…) : tier(…)`; null when it is anything else. */
function readTiers(expr: string): Tier[] | null {
  const parts = expr.split(" : ");
  const tiers: Tier[] = [];
  for (const [i, part] of parts.entries()) {
    const [condition, tier] = part.includes(" ? ") ? part.split(" ? ") : ["", part];
    const m = TIER.exec(tier);
    if (!m || (condition === "") !== (i === parts.length - 1)) return null;
    tiers.push({ condition, label: m[1], body: m[2] });
  }
  return tiers;
}

/** Reads `p * 2 + c * 10 + cr * 0.1` into dollars per million of each variable. */
function readTokenBody(body: string): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const term of body.split(" + ")) {
    const m = new RegExp(`^([a-z0-9]+) \\* (${NUMBER})$`).exec(term);
    if (!m) return null;
    out[m[1]] = Number(m[2]);
  }
  return "p" in out && "c" in out ? out : null;
}

const IMAGE = new RegExp(String.raw`^tier\("[^"]*", fixed\((${NUMBER})\)\) \* image_count((?: \* \([^?]+ \? ${NUMBER} : 1\))*)$`);
const IMAGE_SIZES = ["1K", "2K", "4K"];

function rowsOf(model: PricingModel, rub: (usd: number) => number): PriceRow[] {
  const name = model.model_name;
  if (model.billing_mode !== "tiered_expr" || !model.billing_expr) {
    if (model.quota_type === 1) return [{ model: name, unit: "request", rub: rub(model.model_price) }];
    const input = model.model_ratio * 2;
    const price: TokenPrice = { input: rub(input), output: rub(input * model.completion_ratio) };
    if (model.cache_ratio != null) price.cacheRead = rub(input * model.cache_ratio);
    if (model.create_cache_ratio != null) price.cacheWrite = rub(input * model.create_cache_ratio);
    return [{ model: name, unit: "tokens", price }];
  }

  const image = IMAGE.exec(model.billing_expr);
  if (image) {
    const rules = [...image[2].matchAll(new RegExp(String.raw`\(([^?]+) \? (${NUMBER}) : 1\)`, "g"))];
    return IMAGE_SIZES.map((size) => {
      const factor = rules.reduce((f, [, when, x]) => (when.includes(`param("size") == "${size}"`) ? f * Number(x) : f), 1);
      return { model: name, unit: "image", rub: rub(Number(image[1]) * factor), variant: size };
    });
  }

  const tiers = readTiers(model.billing_expr);
  if (!tiers) return [];

  const counted = tiers.map((t) => new RegExp(`^u\\("(${FACT})"\\) \\* (${NUMBER})$`).exec(t.body));
  if (counted.every((m) => m !== null && m[1] === counted[0]![1])) {
    const unit = FACT_UNITS[counted[0]![1] as keyof typeof FACT_UNITS];
    return tiers.map((t, i) => ({
      model: name,
      unit,
      rub: rub(Number(counted[i]![2])),
      variant: tiers.length === 1 ? "" : t.label,
    }));
  }

  const rows: PriceRow[] = [];
  let above: number | undefined;
  for (const t of tiers) {
    const body = readTokenBody(t.body);
    const limit = t.condition === "" ? null : /^len <= (\d+)$/.exec(t.condition);
    if (!body || (t.condition !== "" && !limit)) return [];
    const price: TokenPrice = { input: rub(body.p), output: rub(body.c) };
    if ("cr" in body) price.cacheRead = rub(body.cr);
    if ("cc" in body) price.cacheWrite = rub(body.cc);
    const upTo = limit ? Number(limit[1]) : undefined;
    rows.push({ model: name, unit: "tokens", price, ...(upTo && { upTo }), ...(above && { above }) });
    above = upTo;
  }
  return rows;
}

/** The groups a customer can pick, each with the ruble prices of the models it serves. */
export function buildPriceGroups(pricing: PricingResponse, rubPerUsd: number): PriceGroup[] {
  const groups: PriceGroup[] = [];
  for (const [name, description] of Object.entries(pricing.usable_group)) {
    const ratio = pricing.group_ratio[name];
    // `auto` serves every model at the ratio of the group it lands on.
    if (name === "auto" || typeof ratio !== "number") continue;
    const rows = pricing.data
      .filter((m) => m.enable_groups.includes(name))
      .sort((a, b) => a.model_name.localeCompare(b.model_name, "en", { numeric: true }))
      .flatMap((m) => rowsOf(m, (usd) => usd * ratio * rubPerUsd));
    if (rows.length > 0) groups.push({ name, description, rows });
  }
  return groups;
}

/** At most four decimals, as the console's price board rounds: `13`, `0,65`. */
export function formatRub(value: number): string {
  return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 }).format(Number(value.toFixed(4)))} ₽`;
}
