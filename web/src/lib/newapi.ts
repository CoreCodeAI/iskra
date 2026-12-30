import "server-only";
import { cacheLife } from "next/cache";
import { CONSOLE_URL } from "@/config/site";
import { buildPriceGroups, type PriceGroup, type PricingResponse } from "@/lib/price-list";

/** New API inside the stack. Unset in a build and in local development. */
export const NEWAPI_INTERNAL_URL = process.env.NEWAPI_INTERNAL_URL?.replace(/\/+$/, "");

/**
 * Where prices are read. A build has no console beside it but renders pages that show prices, so
 * it reads the public one, which keeps running until the new image replaces the old.
 */
const PRICES_URL = NEWAPI_INTERNAL_URL ?? CONSOLE_URL;

export type PriceList = {
  groups: PriceGroup[];
  /** Rubles of balance one USDT or USDC buys, which is also the rate the prices use. */
  rubPerUsd: number;
  /** When the prices were read, ISO 8601. */
  readAt: string;
};

async function read<T>(path: string): Promise<T> {
  const res = await fetch(`${PRICES_URL}${path}`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  const body = (await res.json()) as T & { success?: boolean };
  if (body.success !== true) throw new Error(`${path} answered without success`);
  return body;
}

/** The prices the console sells at now, re-read every five minutes; null while it cannot say. */
export async function getPriceList(): Promise<PriceList | null> {
  "use cache";
  try {
    const [pricing, status] = await Promise.all([
      read<PricingResponse>("/api/pricing"),
      read<{ data: { price: number; usd_exchange_rate: number } }>("/api/status"),
    ]);
    const { price, usd_exchange_rate: reference } = status.data;
    // A customer is charged at `price`; the board shows both, and they are kept equal.
    if (!(price > 0) || price !== reference) throw new Error("the ruble rates of /api/status disagree");
    cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
    return { groups: buildPriceGroups(pricing, price), rubPerUsd: price, readAt: new Date().toISOString() };
  } catch (error) {
    console.error("prices were not read:", error);
    cacheLife({ stale: 60, revalidate: 60, expire: 3600 });
    return null;
  }
}
