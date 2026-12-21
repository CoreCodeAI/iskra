/*
Copyright (C) 2026 Iskra API contributors (modifications of New API by QuantumNous)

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

*/
// Iskra API addition: the console and the marketing site (web/) share iskraapi.com, so the
// console shows the language of the page the visitor came from.
//
// - `iskra_lang` holds the language last shown on iskraapi.com. Every site page writes its
//   own locale (ru | en | zh); the console writes its language on every change, including the
//   ones the site does not have (fr | ja | vi | zh-TW).
// - `NEXT_LOCALE` is the site's explicit pick, read when `iskra_lang` is absent.

export const SHOWN_LANGUAGE_COOKIE = 'iskra_lang'
export const SITE_CHOICE_COOKIE = 'NEXT_LOCALE'

const COOKIE_TO_INTERFACE: Record<string, string> = {
  ru: 'ru',
  en: 'en',
  zh: 'zhCN',
  'zh-TW': 'zhTW',
  fr: 'fr',
  ja: 'ja',
  vi: 'vi',
}

const INTERFACE_TO_COOKIE: Record<string, string> = Object.fromEntries(
  Object.entries(COOKIE_TO_INTERFACE).map(([cookie, code]) => [code, cookie])
)

function readCookie(cookies: string, name: string): string | undefined {
  for (const part of cookies.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim()
    }
  }
  return undefined
}

/** The interface language the site asks for, or undefined when it names none we serve. */
export function siteLanguage(cookies: string): string | undefined {
  for (const name of [SHOWN_LANGUAGE_COOKIE, SITE_CHOICE_COOKIE]) {
    const value = readCookie(cookies, name)
    if (value && Object.hasOwn(COOKIE_TO_INTERFACE, value)) {
      return COOKIE_TO_INTERFACE[value]
    }
  }
  return undefined
}

/** The `iskra_lang` cookie for an interface language, or undefined for one we do not serve. */
export function shownLanguageCookie(code: string): string | undefined {
  if (!Object.hasOwn(INTERFACE_TO_COOKIE, code)) return undefined
  return `${SHOWN_LANGUAGE_COOKIE}=${INTERFACE_TO_COOKIE[code]}; path=/; max-age=31536000; samesite=lax`
}
