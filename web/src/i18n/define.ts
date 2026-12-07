import type { Locale } from "./config";

/**
 * Declare one section's messages. Russian is the source of truth: its shape becomes the
 * type every other locale must match exactly, so a missing or extra key fails `tsc`.
 */
export function defineMessages<T>(ru: T, rest: Record<Exclude<Locale, "ru">, NoInfer<T>>): Record<Locale, T> {
  return { ru, ...rest };
}
