import type { MetadataRoute } from "next";
import { DEEPSEEK_PATH } from "@/content/deepseek-docs";
import { hreflangAlternates, localeUrl, locales, SITE_URL } from "@/i18n/config";

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = hreflangAlternates();
  const home = locales.map((l) => ({
    url: localeUrl(l),
    changeFrequency: "weekly" as const,
    priority: l === "ru" ? 1 : 0.9,
    alternates: { languages },
  }));
  const videoLanguages = hreflangAlternates("/docs/video");
  const videoDocs = locales.map((l) => ({
    url: localeUrl(l, "/docs/video"),
    changeFrequency: "weekly" as const,
    priority: 0.7,
    alternates: { languages: videoLanguages },
  }));
  // The console's price board: one URL that follows the reader's language, so no alternates.
  const pricing = { url: `${SITE_URL}/pricing`, changeFrequency: "daily" as const, priority: 0.8 };
  // Written in Russian only, so it has no alternates either.
  const deepseek = { url: localeUrl("ru", DEEPSEEK_PATH), changeFrequency: "weekly" as const, priority: 0.8 };
  return [...home, pricing, deepseek, ...videoDocs];
}
