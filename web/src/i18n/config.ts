/**
 * i18n config — safe to import from server, client and proxy code.
 *
 * URL scheme: the default locale (ru) lives at the root without a prefix (`/`),
 * other locales are prefixed (`/en`, `/zh`). Internally every page is rendered
 * under `app/[lang]`; `src/proxy.ts` rewrites `/` → `/ru` and redirects `/ru` → `/`.
 */
export const locales = ["ru", "en", "zh"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ru";

/** Cookie that remembers an explicit language choice made in the switcher. */
export const LOCALE_COOKIE = "NEXT_LOCALE";

/**
 * Cookie holding the language of the page last shown, written on every page. The console
 * (same origin, other paths) reads it first, so a visitor who follows a link there keeps the
 * language they were reading. The proxy and the language suggestion ignore it.
 */
export const SHOWN_LOCALE_COOKIE = "iskra_lang";

/** Production origin — used for canonical URLs, hreflang, sitemap and structured data. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://iskraapi.com").replace(/\/$/, "");

export const hasLocale = (value: string | undefined | null): value is Locale =>
  !!value && (locales as readonly string[]).includes(value);

type LocaleInfo = {
  /** Name of the language in that language (for the switcher). */
  label: string;
  /** Short code shown in the compact switcher. */
  short: string;
  /** `<html lang>` value (BCP 47). */
  htmlLang: string;
  /** hreflang value used in `<link rel="alternate">` and the sitemap. */
  hreflang: string;
  /** Open Graph locale. */
  ogLocale: string;
  /** Locale used by Intl for numbers and dates. */
  intl: string;
};

export const localeInfo: Record<Locale, LocaleInfo> = {
  ru: { label: "Русский", short: "RU", htmlLang: "ru", hreflang: "ru", ogLocale: "ru_RU", intl: "ru-RU" },
  en: { label: "English", short: "EN", htmlLang: "en", hreflang: "en", ogLocale: "en_US", intl: "en-US" },
  zh: { label: "简体中文", short: "中文", htmlLang: "zh-Hans", hreflang: "zh-Hans", ogLocale: "zh_CN", intl: "zh-CN" },
};

/** Public path of a locale's home page, e.g. `/` for ru, `/en` for en. */
export function localePath(locale: Locale, path = ""): string {
  const base = locale === defaultLocale ? "" : `/${locale}`;
  if (!path || path === "/") return base || "/";
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Absolute URL of a locale's page. */
export const localeUrl = (locale: Locale, path = "") => `${SITE_URL}${localePath(locale, path)}`;

/** hreflang → absolute URL map (incl. x-default) for metadata and sitemap. */
export function hreflangAlternates(path = ""): Record<string, string> {
  const map: Record<string, string> = {};
  for (const l of locales) map[localeInfo[l].hreflang] = localeUrl(l, path);
  map["x-default"] = localeUrl(defaultLocale, path);
  return map;
}

/** Pick the best supported locale from an Accept-Language-like list. */
export function matchLocale(preferred: readonly string[]): Locale | null {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split("-")[0];
    if (hasLocale(base)) return base;
    // Belarusian / Ukrainian / Kazakh speakers usually read Russian
    if (["be", "uk", "kk", "ky", "uz", "tg"].includes(base)) return "ru";
  }
  return null;
}
