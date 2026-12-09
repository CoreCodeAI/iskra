/**
 * Models featured in the landing-page price table.
 *
 * `id` must equal the model name configured in New API — live prices are read from New API's
 * public `/api/pricing` endpoint by that name, so only list models New API actually sells in the
 * `default` group. `fallback` is used when New API is unreachable; keep it equal to
 * `deploy/new-api/pricing.json`.
 *
 * `market` is the anchor price of one named Russian competitor for the same model and spec
 * (720p against 720p), VAT included, from 俄罗斯中转站锚点定价表. It is never live: re-check it
 * every two weeks and update `marketCheckedAt`. Leave it out when no competitor sells the same
 * model — the row then shows no saving rather than a comparison against something else.
 */
export type CatalogKind = "llm" | "video";

export type CatalogEntry = {
  id: string;
  label: string;
  vendor: string;
  kind: CatalogKind;
  /** ₽: llm → [input, output] per 1M tokens; video → [per second]. */
  fallback: number[];
  market?: { prices: number[]; source: string };
};

/** Date the `market` anchors were last checked (shown in the footnote). */
export const marketCheckedAt = "2026-12-08";

export const catalog: CatalogEntry[] = [
  { id: "deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash", vendor: "deepseek", kind: "llm", fallback: [16, 64], market: { prices: [26, 100], source: "ProxyAPI" } },
  { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro", vendor: "deepseek", kind: "llm", fallback: [72, 216] },
  { id: "glm-5.3", label: "GLM 5.3", vendor: "zhipu", kind: "llm", fallback: [125, 440] },
  { id: "glm-5.3-flash", label: "GLM 5.3 Flash", vendor: "zhipu", kind: "llm", fallback: [12.5, 44] },
  { id: "MiniMax-M4", label: "MiniMax M4", vendor: "minimax", kind: "llm", fallback: [78, 310], market: { prices: [160, 620], source: "AITunnel" } },
  { id: "MiniMax-M3", label: "MiniMax M3", vendor: "minimax", kind: "llm", fallback: [33, 132] },

  { id: "seedance-2.5-720p", label: "Seedance 2.5 · 720p", vendor: "bytedance", kind: "video", fallback: [24], market: { prices: [50], source: "ProxyAPI" } },
  { id: "seedance-2.5-480p", label: "Seedance 2.5 · 480p", vendor: "bytedance", kind: "video", fallback: [12] },
  { id: "wan-3.0-720p", label: "Wan 3.0 · 720p", vendor: "alibaba", kind: "video", fallback: [9.5], market: { prices: [20], source: "LLMost" } },
  { id: "wan-3.0-480p", label: "Wan 3.0 · 480p", vendor: "alibaba", kind: "video", fallback: [5] },
];

/**
 * Landing-page speed tiers → New API user groups. The Priority switch is shown only when New API
 * has the `prio` group, and its multiplier is `group_ratio[prio] / group_ratio[eco]`.
 */
export const pricingGroups = { eco: "default", prio: "priority" } as const;
