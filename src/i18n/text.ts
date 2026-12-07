import type { Locale } from "./config";
import { localeInfo } from "./config";

/**
 * SplitText options for languages without spaces between words (Chinese).
 * Words are segmented with Intl.Segmenter and joined by zero-width spaces so that
 * SplitText can find line-break opportunities instead of treating a sentence as one word.
 */
export function splitTextLangVars(locale: Locale) {
  if (locale !== "zh" || typeof Intl === "undefined" || !("Segmenter" in Intl)) return {};
  const segmenter = new Intl.Segmenter(localeInfo[locale].intl, { granularity: "word" });
  return {
    prepareText: (text: string) =>
      Array.from(segmenter.segment(text), (s) => s.segment).join("​"),
    wordDelimiter: { delimiter: /​/, replaceWith: "​" },
  };
}

/** Locale-aware number formatter (prices, counters). */
export function formatNumber(locale: Locale, n: number, opts?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(localeInfo[locale].intl, opts).format(n);
}
