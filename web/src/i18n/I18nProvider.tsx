"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { SHOWN_LOCALE_COOKIE, type Locale } from "./config";
import type { Dictionary } from "./types";

type I18nValue = { locale: Locale; dict: Dictionary };

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ locale, dict, children }: I18nValue & { children: ReactNode }) {
  useEffect(() => {
    document.cookie = `${SHOWN_LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  }, [locale]);
  return <I18nContext.Provider value={{ locale, dict }}>{children}</I18nContext.Provider>;
}

/** Current locale + its dictionary. Only the active locale's messages reach the client. */
export function useI18n(): I18nValue {
  const v = useContext(I18nContext);
  if (!v) throw new Error("useI18n must be used inside <I18nProvider>");
  return v;
}
