/**
 * Models featured in the landing-page price table.
 *
 * `id` must equal the model name configured in New API — live prices are read from New API's
 * public `/api/pricing` endpoint by that name. `fallback` is used when New API is unreachable
 * or the model uses a billing plugin whose price can't be shown as a single number.
 * `market` is marketing data (public prices elsewhere, converted to ₽) and is never live.
 *
 * NOTE: fallback/market values are illustrative — replace with real tariffs before launch.
 */
export type CatalogKind = "llm" | "video";

export type CatalogEntry = {
  id: string;
  label: string;
  vendor: string;
  kind: CatalogKind;
  /** ₽: llm → [input, output] per 1M tokens; video → [per second]. */
  fallback: number[];
  market: number[];
  /** Video billed per call in New API: how many seconds one call covers (price ÷ seconds). */
  videoSeconds?: number;
};

export const catalog: CatalogEntry[] = [
  { id: "deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash", vendor: "deepseek", kind: "llm", fallback: [7, 28], market: [25, 100] },
  { id: "glm-5.4", label: "GLM 5.4", vendor: "zhipu", kind: "llm", fallback: [48, 150], market: [116, 365] },
  { id: "minimax-m4", label: "MiniMax M4", vendor: "minimax", kind: "llm", fallback: [34, 130], market: [66, 257] },
  { id: "qwen-3.8-max", label: "Qwen 3.8 Max", vendor: "alibaba", kind: "llm", fallback: [68, 205], market: [166, 498] },
  { id: "kimi-k3.1-pro", label: "Kimi K3.1 Pro", vendor: "moonshot", kind: "llm", fallback: [68, 335], market: [166, 830] },

  { id: "seedance-2.5-720p", label: "Seedance 2.5 · 720p", vendor: "bytedance", kind: "video", fallback: [16], market: [39], videoSeconds: 5 },
  { id: "seedance-2.5-flash-480p", label: "Seedance 2.5 Flash · 480p", vendor: "bytedance", kind: "video", fallback: [7], market: [11], videoSeconds: 5 },
  { id: "kling-3.0-pro-720p", label: "Kling 3.0 Pro · 720p", vendor: "kuaishou", kind: "video", fallback: [9], market: [11.6], videoSeconds: 5 },
  { id: "hailuo-h3-max-768p", label: "Hailuo H3 Max · 768p", vendor: "minimax", kind: "video", fallback: [3.2], market: [4.2], videoSeconds: 6 },
  { id: "wan-3.0-720p", label: "Wan 3.0 · 720p", vendor: "alibaba", kind: "video", fallback: [3], market: [4.2], videoSeconds: 5 },
];

/**
 * Landing-page speed tiers → New API user groups. The priority multiplier shown on the site is
 * `group_ratio[prio] / group_ratio[eco]` from New API (fallback below when not configured).
 */
export const pricingGroups = { eco: "default", prio: "priority" } as const;
export const FALLBACK_PRIORITY_MULTIPLIER = 1.5;
