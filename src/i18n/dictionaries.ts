import messages from "./messages";
import type { Locale } from "./config";
import type { Dictionary } from "./types";

/** Assemble one locale's dictionary (server side; pass the result to <I18nProvider>). */
export function getDictionary(locale: Locale): Dictionary {
  const out = {} as Record<string, unknown>;
  for (const [key, section] of Object.entries(messages)) {
    out[key] = (section as Record<Locale, unknown>)[locale];
  }
  return out as Dictionary;
}
