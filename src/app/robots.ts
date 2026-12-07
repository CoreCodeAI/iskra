import type { MetadataRoute } from "next";
import { SITE_URL } from "@/i18n/config";

// Search engines and AI assistants are explicitly welcome: being quotable by answer engines
// (ChatGPT, Claude, Perplexity, YandexGPT/Alice, Gemini) is part of the GEO strategy.
const aiBots = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "YandexAdditional",
  "YandexAdditionalBot",
  "Bytespider",
  "Baiduspider",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/" },
      { userAgent: aiBots, allow: "/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
