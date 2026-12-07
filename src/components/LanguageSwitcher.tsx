"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { LOCALE_COOKIE, localeInfo, localePath, locales, type Locale } from "@/i18n/config";

/** Remember an explicit choice so `/` sends the visitor to their language next time. */
export function rememberLocale(l: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Compact language menu. Every option is a real `<a hreflang>` link, so crawlers can
 * discover all language versions from any page.
 */
export default function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { locale, dict } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${dict.common.language}: ${localeInfo[locale].label}`}
        className="flex h-10 items-center gap-1.5 rounded-full border border-line px-3 font-mono text-[12px] text-muted transition-colors hover:border-white/25 hover:text-ink"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
        </svg>
        {localeInfo[locale].short}
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute right-0 top-full mt-2 min-w-[160px] overflow-hidden rounded-2xl border border-line bg-bg/95 p-1.5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.8)] backdrop-blur-xl"
        >
          {locales.map((l) => (
            <li key={l} role="none">
              <a
                role="menuitem"
                href={localePath(l)}
                hrefLang={localeInfo[l].hreflang}
                lang={localeInfo[l].htmlLang}
                aria-current={l === locale ? "true" : undefined}
                onClick={(e) => {
                  rememberLocale(l);
                  if (l === locale) {
                    e.preventDefault();
                    setOpen(false);
                    return;
                  }
                  // keep the visitor on the same section after switching
                  if (window.location.hash) {
                    e.preventDefault();
                    window.location.assign(localePath(l) + window.location.hash);
                  }
                }}
                className={`flex items-center justify-between gap-4 rounded-xl px-3.5 py-2.5 text-[14px] transition-colors hover:bg-white/[0.06] ${
                  l === locale ? "text-ink" : "text-muted"
                }`}
              >
                {localeInfo[l].label}
                {l === locale && <span className="h-1.5 w-1.5 rounded-full bg-spark" />}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
