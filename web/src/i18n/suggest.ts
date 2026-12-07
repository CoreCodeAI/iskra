import type { Locale } from "./config";

/**
 * "This page is available in your language" prompt. Shown in the *suggested* language,
 * so all three variants ship with the (tiny) client bundle instead of the dictionary.
 */
export const suggestCopy: Record<Locale, { text: string; go: string; stay: string }> = {
  ru: { text: "Эта страница доступна на русском", go: "Перейти", stay: "Нет, спасибо" },
  en: { text: "This page is available in English", go: "Switch", stay: "No thanks" },
  zh: { text: "本页面提供简体中文版", go: "切换", stay: "不用了" },
};
