import { getDictionary } from "./dictionaries";
import { localeInfo, localeUrl, locales, SITE_URL, type Locale } from "./config";
import { API_BASE_URL, CONSOLE_URL } from "@/config/site";

/**
 * llms.txt (https://llmstxt.org) — a plain-markdown brief for AI answer engines.
 * Generated from the same dictionaries as the site, so it never drifts from the page copy.
 * Prices are deliberately left out until real tariffs are published.
 */

const catalog = [
  ["ByteDance", "Seedance 2.5, Seedance 2.5 Flash, Seedance 2.0, Seedream 5.0", "bytedance"],
  ["DeepSeek", "DeepSeek V4.1 Flash, DeepSeek V4 Pro", "deepseek"],
  ["Zhipu", "GLM 5.4, GLM 5.3 Flash", "zhipu"],
  ["Moonshot", "Kimi K3.1 Pro, Kimi K3", "moonshot"],
  ["MiniMax", "MiniMax M4, MiniMax M3.1 Flash, Hailuo H3", "minimax"],
  ["Alibaba", "Qwen 3.8 Max, Qwen 4 Max, Wan 3.0", "alibaba"],
] as const;

function section(locale: Locale, full: boolean) {
  const d = getDictionary(locale);
  const out: string[] = [];
  out.push(`## ${localeInfo[locale].label} — ${localeUrl(locale)}`, "");
  out.push(`${d.meta.title}`, "", d.meta.summary, "");
  if (!full) return out.join("\n");

  out.push(`### ${d.models.eyebrow}`, "");
  for (const [vendor, models, id] of catalog) {
    const v = d.models.vendors[id];
    out.push(`- **${vendor}** (${v.tag}): ${models}. ${v.desc}`);
  }
  out.push("", `### API`, "", d.api.sub, "");
  out.push(`- Base URL: \`${API_BASE_URL}\` (OpenAI-compatible; Anthropic \`/v1/messages\` and Gemini formats also accepted)`);
  out.push(`- Video: \`POST ${API_BASE_URL}/videos\`, poll \`GET ${API_BASE_URL}/videos/{id}\`, download \`GET ${API_BASE_URL}/videos/{id}/content\`; guide: ${localeUrl(locale, "/docs/video")}`);
  out.push(`- Console (sign-up, API keys, balance): ${CONSOLE_URL}`, "");
  out.push(`### ${d.faq.eyebrow}`, "");
  for (const f of d.faq.items) out.push(`**${f.q}**`, f.a, "");
  return out.join("\n");
}

export function buildLlmsTxt(full: boolean): string {
  const en = getDictionary("en");
  const head = [
    `# Iskra API (Искра API)`,
    "",
    `> ${en.meta.summary}`,
    "",
    "- Languages: " + locales.map((l) => `[${localeInfo[l].label}](${localeUrl(l)})`).join(" · "),
    `- Sitemap: ${SITE_URL}/sitemap.xml`,
    full ? "" : `- Full version: ${SITE_URL}/llms-full.txt`,
    "",
  ];
  return [...head, ...locales.map((l) => section(l, full))].join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}
