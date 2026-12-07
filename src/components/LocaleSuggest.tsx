"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { LOCALE_COOKIE, localeInfo, localePath, matchLocale, type Locale } from "@/i18n/config";
import { suggestCopy } from "@/i18n/suggest";
import { rememberLocale } from "./LanguageSwitcher";

/**
 * SEO-safe language detection: we never auto-redirect first-time visitors (crawlers must see
 * every version), we just offer the browser's language once. Any answer is remembered.
 */
export default function LocaleSuggest() {
  const { locale } = useI18n();
  const [target, setTarget] = useState<Locale | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (document.cookie.split("; ").some((c) => c.startsWith(`${LOCALE_COOKIE}=`))) return;
    const best = matchLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
    if (!best || best === locale) return;
    const id = window.setTimeout(() => {
      setTarget(best);
      requestAnimationFrame(() => setShown(true));
    }, 2600);
    return () => window.clearTimeout(id);
  }, [locale]);

  if (!target) return null;
  const t = suggestCopy[target];

  return (
    <div
      role="dialog"
      aria-live="polite"
      lang={localeInfo[target].htmlLang}
      className={`fixed bottom-4 left-4 right-4 z-[70] flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-bg/85 p-3 pl-4 shadow-[0_24px_80px_-20px_rgb(0_0_0/0.9)] backdrop-blur-xl transition-all duration-700 ease-out-expo sm:right-auto sm:max-w-[440px] ${
        shown ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
      }`}
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-spark shadow-[0_0_10px_#ff7a1a]" />
      <span className="flex-1 text-[14px] text-ink">{t.text}</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            rememberLocale(locale);
            setShown(false);
            window.setTimeout(() => setTarget(null), 600);
          }}
          className="rounded-full px-3 py-2 text-[13px] text-muted transition-colors hover:text-ink"
        >
          {t.stay}
        </button>
        <a
          href={localePath(target) + window.location.hash}
          hrefLang={localeInfo[target].hreflang}
          onClick={() => rememberLocale(target)}
          className="btn-spark rounded-full px-4 py-2 text-[13px] font-semibold"
        >
          {t.go}
        </a>
      </div>
    </div>
  );
}
