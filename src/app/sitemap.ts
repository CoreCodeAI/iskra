import type { MetadataRoute } from "next";
import { hreflangAlternates, localeUrl, locales } from "@/i18n/config";

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = hreflangAlternates();
  return locales.map((l) => ({
    url: localeUrl(l),
    changeFrequency: "weekly",
    priority: l === "ru" ? 1 : 0.9,
    alternates: { languages },
  }));
}
