import type { MetadataRoute } from "next";
import { hreflangAlternates, localeUrl, locales } from "@/i18n/config";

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
  return [...home, ...videoDocs];
}
