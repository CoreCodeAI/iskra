import "server-only";
import { cacheLife } from "next/cache";
import { catalog, pricingGroups, type CatalogEntry } from "@/config/catalog";

/**
 * Read-only bridge to New API's *public* endpoints (`/api/status`, `/api/pricing`).
 * Only documented, unauthenticated endpoints are used, so New API upgrades don't break the site;
 * anything unexpected falls back to the static catalog.
 */

/** Internal URL of New API, e.g. http://new-api:3000 inside docker compose. Unset → fallback. */
const NEWAPI_INTERNAL_URL = process.env.NEWAPI_INTERNAL_URL?.replace(/\/+$/, "");

/** ₽ per 1 USD used when New API isn't configured to display a custom ₽ currency. */
const FALLBACK_RUB_PER_USD = Number(process.env.RUB_PER_USD ?? 82);

/** New API: model ratio 1 = $0.002 / 1K tokens = $2 / 1M tokens. */
const USD_PER_1M_AT_RATIO_1 = 2;

type NewApiStatus = {
  quota_display_type?: string;
  custom_currency_symbol?: string;
  custom_currency_exchange_rate?: number;
};

type NewApiPricingItem = {
  model_name: string;
  quota_type: number; // 0 = per token (ratios), 1 = per call (model_price, USD)
  model_ratio: number;
  model_price: number;
  completion_ratio: number;
  billing_mode?: string;
  billing_expr?: string;
};

type NewApiPricing = {
  data: NewApiPricingItem[];
  group_ratio?: Record<string, number>;
};

export type PriceRow = {
  id: string;
  label: string;
  vendor: string;
  /** ₽, economy tier. llm: [in, out] per 1M tokens; video: [per second]. */
  ours: number[];
  /** Named Russian competitor's price for the same model and spec, when there is one. */
  market?: { prices: number[]; source: string };
  live: boolean;
};

export type PriceTable = {
  llm: PriceRow[];
  video: PriceRow[];
  /** Priority ÷ economy group ratio; null when New API has no priority group (switch hidden). */
  priorityMultiplier: number | null;
  /** true when at least one price came from New API. */
  live: boolean;
};

async function getJson<T>(path: string): Promise<T | null> {
  if (!NEWAPI_INTERNAL_URL) return null;
  try {
    const res = await fetch(`${NEWAPI_INTERNAL_URL}${path}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { success?: boolean; data?: unknown };
    if (body.success === false) return null;
    return body as T;
  } catch {
    return null;
  }
}

function rubPerUsd(status: NewApiStatus | null): number {
  const rate = status?.custom_currency_exchange_rate;
  if (status?.quota_display_type === "CUSTOM" && status.custom_currency_symbol?.includes("₽") && rate && rate > 0) {
    return rate;
  }
  return FALLBACK_RUB_PER_USD;
}

function livePrice(entry: CatalogEntry, item: NewApiPricingItem | undefined, groupRatio: number, rate: number) {
  // Billing plugins / expressions can't be reduced to one number — keep the curated value.
  if (!item || item.billing_mode || item.billing_expr) return null;
  if (entry.kind === "llm" && item.quota_type === 0 && item.model_ratio > 0) {
    const input = item.model_ratio * USD_PER_1M_AT_RATIO_1 * groupRatio * rate;
    return [input, input * (item.completion_ratio || 1)];
  }
  // Video task plugins bill ModelPrice per second of the requested duration.
  if (entry.kind === "video" && item.quota_type === 1 && item.model_price > 0) {
    return [item.model_price * groupRatio * rate];
  }
  return null;
}

/** Landing price table — live from New API, cached and refreshed in the background. */
export async function getPriceTable(): Promise<PriceTable> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 86400 });

  const [status, pricing] = await Promise.all([
    getJson<{ data: NewApiStatus }>("/api/status"),
    getJson<NewApiPricing>("/api/pricing"),
  ]);
  const rate = rubPerUsd(status?.data ?? null);
  const groups = pricing?.group_ratio ?? {};
  const eco = groups[pricingGroups.eco] ?? 1;
  const prio = groups[pricingGroups.prio];
  const byName = new Map((pricing?.data ?? []).map((m) => [m.model_name, m]));

  const toRow = (entry: CatalogEntry): PriceRow => {
    const live = livePrice(entry, byName.get(entry.id), eco, rate);
    return {
      id: entry.id,
      label: entry.label,
      vendor: entry.vendor,
      ours: live ?? entry.fallback,
      market: entry.market,
      live: !!live,
    };
  };
  const llm = catalog.filter((e) => e.kind === "llm").map(toRow);
  const video = catalog.filter((e) => e.kind === "video").map(toRow);

  return {
    llm,
    video,
    priorityMultiplier: prio && eco > 0 ? prio / eco : null,
    live: [...llm, ...video].some((r) => r.live),
  };
}
