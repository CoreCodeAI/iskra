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
/**
 * Iskra API: the currency the price board shows. Every figure starts as the
 * rubles a customer pays (₽ per $1 of credit, `Price`, times the credit spent)
 * or the official price converted at the reference rate; a reader picks how it
 * is shown:
 *
 * - RUB (the fallback): rubles as they are, which is what a customer is
 *   charged. Top-up is in rubles and the console displays the balance in them.
 * - USD: rubles ÷ the site's reference rate (`usd_exchange_rate`), so the
 *   official price reads as the vendor's USD list price and every saving keeps
 *   its share.
 *
 * Adapted from CoreCode's board, whose base unit is the yuan; the shape is the
 * same, with the ruble in the yuan's place and no third currency, because
 * Iskra charges in one currency and quotes against one other.
 */
export const PRICE_CURRENCIES = ['rub', 'usd'] as const
export type PriceCurrency = (typeof PRICE_CURRENCIES)[number]

const SYMBOL: Record<PriceCurrency, string> = {
  rub: '₽',
  usd: '$',
}

export const PRICE_CURRENCY_LABEL: Record<PriceCurrency, string> = {
  rub: 'RUB ₽',
  usd: 'USD $',
}

export function parsePriceCurrency(
  value: string | null | undefined
): PriceCurrency | null {
  return PRICE_CURRENCIES.find((code) => code === value) ?? null
}

// The last currency a reader picked, used when the URL names none.
const CURRENCY_KEY = 'iskra:pricing-currency'

export function readStoredPriceCurrency(): PriceCurrency | null {
  try {
    return parsePriceCurrency(localStorage.getItem(CURRENCY_KEY))
  } catch {
    return null
  }
}

export function storePriceCurrency(value: PriceCurrency): void {
  try {
    localStorage.setItem(CURRENCY_KEY, value)
  } catch {
    // Private mode: the URL still carries the choice.
  }
}

export type PriceRates = {
  /** Rubles per US dollar, the site's reference rate. */
  usdExchangeRate: number
}

/**
 * The currency a reader sees before picking one. Iskra sells in Russia and
 * charges in rubles, so the ruble is the default in every language; a reader
 * who wants the vendor's dollar list price switches to it.
 */
export function defaultPriceCurrency(): PriceCurrency {
  return 'rub'
}

/** The currencies the rates allow. Both always apply. */
export function availablePriceCurrencies(_rates: PriceRates): PriceCurrency[] {
  return [...PRICE_CURRENCIES]
}

export type PriceMoney = {
  currency: PriceCurrency
  symbol: string
  /** A ruble amount in the chosen currency. */
  convert: (rubles: number) => number
  /** A ruble amount in the chosen currency, with its symbol. */
  format: (rubles: number) => string
}

/**
 * How to show rubles in `wanted`, or in RUB when the rates cannot give it.
 * At most four decimals, no trailing zeros: "₽45.84", "$0.5588".
 */
export function priceMoney(
  wanted: PriceCurrency,
  rates: PriceRates
): PriceMoney {
  const currency = availablePriceCurrencies(rates).includes(wanted)
    ? wanted
    : defaultPriceCurrency()
  const perRubleBy: Record<PriceCurrency, number> = {
    rub: 1,
    usd: 1 / Math.max(rates.usdExchangeRate, 0.001),
  }
  const perRuble = perRubleBy[currency]
  const convert = (rubles: number) => rubles * perRuble
  return {
    currency,
    symbol: SYMBOL[currency],
    convert,
    format: (rubles) =>
      `${SYMBOL[currency]}${Number(convert(rubles).toFixed(4)).toLocaleString(
        'en-US',
        { maximumFractionDigits: 4 }
      )}`,
  }
}

/** Rubles shown as rubles: the board's view when its caller passes no currency. */
export const RUB_MONEY = priceMoney('rub', { usdExchangeRate: 1 })
