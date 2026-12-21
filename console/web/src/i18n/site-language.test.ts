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
import { describe, expect, test, vi } from 'vitest'

import { shownLanguageCookie, siteLanguage } from './site-language'

describe('siteLanguage', () => {
  test('reads the language last shown on the site', () => {
    expect(siteLanguage('iskra_lang=ru')).toBe('ru')
    expect(siteLanguage('a=1; iskra_lang=zh; b=2')).toBe('zhCN')
    expect(siteLanguage('iskra_lang=zh-TW')).toBe('zhTW')
  })

  test('prefers the page last shown over an older explicit pick', () => {
    // The visitor once picked Chinese, then read the Russian home page.
    expect(siteLanguage('NEXT_LOCALE=zh; iskra_lang=ru')).toBe('ru')
  })

  test('falls back to the explicit pick, then to nothing', () => {
    expect(siteLanguage('NEXT_LOCALE=en')).toBe('en')
    expect(siteLanguage('iskra_lang=de; NEXT_LOCALE=zh')).toBe('zhCN')
    expect(siteLanguage('iskra_lang=toString')).toBeUndefined()
    expect(siteLanguage('')).toBeUndefined()
    expect(siteLanguage('xiskra_lang=en')).toBeUndefined()
  })
})

describe('shownLanguageCookie', () => {
  test('round-trips every interface language through the cookie', () => {
    for (const code of ['ru', 'en', 'zhCN', 'zhTW', 'fr', 'ja', 'vi']) {
      const cookie = shownLanguageCookie(code) ?? ''
      expect(cookie).not.toBe('')
      expect(siteLanguage(cookie.split(';')[0])).toBe(code)
    }
  })

  test('writes the codes the marketing site uses', () => {
    expect(shownLanguageCookie('zhCN')).toMatch(/^iskra_lang=zh; path=\//)
  })

  test('skips a language the console does not serve', () => {
    expect(shownLanguageCookie('de')).toBeUndefined()
  })
})

describe('console start-up language', () => {
  test('follows the Russian home page over a Chinese pick cached earlier', async () => {
    // The reported case: the console once ran in Chinese (cached in localStorage), then the
    // visitor read the Russian home page and followed its Pricing link.
    localStorage.setItem('i18nextLng', 'zhCN')
    document.cookie = 'iskra_lang=ru; path=/'
    // test-setup.ts already initialized the shared instance in English; give config.ts a
    // fresh one so its detector runs as it does in the browser.
    vi.resetModules()
    vi.doMock('i18next', async () => {
      const actual = await vi.importActual<typeof import('i18next')>('i18next')
      return { default: actual.default.createInstance() }
    })
    const { default: i18n } = await import('./config')
    vi.doUnmock('i18next')
    expect(i18n.language).toBe('ru')
    expect(localStorage.getItem('i18nextLng')).toBe('ru')
  })
})
