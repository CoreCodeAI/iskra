/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import { convertDetectedLanguage } from './languages'
import en from './locales/en.json'
import fr from './locales/fr.json'
import ja from './locales/ja.json'
import ru from './locales/ru.json'
import vi from './locales/vi.json'
import zhTW from './locales/zh-TW.json'
import zhCN from './locales/zh.json'
import { shownLanguageCookie, siteLanguage } from './site-language'

export const resources = {
  en,
  zhCN,
  fr,
  ru,
  ja,
  vi,
  zhTW,
} as const

// Iskra API modification: show the language of the iskraapi.com page the visitor came from
// (see site-language.ts), ahead of the console's own cached pick, then the browser, then
// Russian. Every language change is written back, so the next page load agrees.
const siteLocaleDetector = {
  name: 'iskraSite',
  lookup(): string | undefined {
    return siteLanguage(document.cookie)
  },
}
// Russian is the default language, not the fallback for a missing string: en.json leaves
// out strings whose key is already the English text, so falling back to Russian would put
// Russian on English pages.
const russianByDefault = {
  name: 'iskraDefault',
  lookup: () => 'ru',
}
const detector = new LanguageDetector()
detector.addDetector(siteLocaleDetector)
detector.addDetector(russianByDefault)

i18n.on('languageChanged', (lng) => {
  const cookie = shownLanguageCookie(lng)
  if (cookie && typeof document !== 'undefined') document.cookie = cookie
})

i18n
  .use(detector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    supportedLngs: ['en', 'zhCN', 'fr', 'ru', 'ja', 'vi', 'zhTW'],
    load: 'currentOnly',
    nsSeparator: false, // Allow literal colons in keys (e.g., URLs, labels)
    debug: import.meta.env.DEV,
    interpolation: {
      escapeValue: false, // not needed for react as it escapes by default
    },
    detection: {
      order: ['iskraSite', 'localStorage', 'navigator', 'iskraDefault'],
      caches: ['localStorage'],
      // Browsers report `zh-CN`/`zh-TW`/`zh`; map them onto our `zhCN`/`zhTW`
      // codes (non-Chinese codes pass through for normal supportedLngs matching).
      convertDetectedLanguage,
    },
  })

export default i18n
