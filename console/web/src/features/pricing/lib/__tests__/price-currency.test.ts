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
import { expect, it } from 'vitest'

import {
  availablePriceCurrencies,
  defaultPriceCurrency,
  parsePriceCurrency,
  priceMoney,
} from '../price-currency'

const rates = { usdExchangeRate: 82 }

it('shows rubles as rubles, and in USD at the site rate', () => {
  expect(priceMoney('rub', rates).format(3.8)).toBe('₽3.8')
  expect(priceMoney('usd', rates).format(164)).toBe('$2')
  // Four decimals at most, so a cache-read price still shows.
  expect(priceMoney('usd', rates).format(0.23)).toBe('$0.0028')
})

it('offers both currencies, whatever the rates', () => {
  expect(availablePriceCurrencies(rates)).toEqual(['rub', 'usd'])
  expect(availablePriceCurrencies({ usdExchangeRate: 0 })).toEqual([
    'rub',
    'usd',
  ])
})

it('falls back to rubles for a currency it does not offer', () => {
  // @ts-expect-error a stored or URL value from another deployment
  expect(priceMoney('hkd', rates).currency).toBe('rub')
})

it('reads only the currencies it knows from a URL or storage', () => {
  expect(parsePriceCurrency('rub')).toBe('rub')
  expect(parsePriceCurrency('usd')).toBe('usd')
  expect(parsePriceCurrency('RUB')).toBeNull()
  expect(parsePriceCurrency('cny')).toBeNull()
  expect(parsePriceCurrency(undefined)).toBeNull()
})

it('defaults to the ruble a customer is charged in, in every language', () => {
  expect(defaultPriceCurrency()).toBe('rub')
})

it('never divides by zero when the site has no rate', () => {
  expect(Number.isFinite(priceMoney('usd', { usdExchangeRate: 0 }).convert(1))).toBe(
    true
  )
})
