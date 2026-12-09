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
// Iskra API modification: brand mark shared by the console header, sidebar and auth pages.
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

/** The spark mark + "ИСКРА·API" wordmark, identical to the marketing site's logo. */
export function IskraLogo(props: {
  className?: string
  showWordmark?: boolean
}) {
  const { i18n } = useTranslation()
  const word = i18n.language?.startsWith('ru') ? 'ИСКРА' : 'ISKRA'
  return (
    <span className={cn('inline-flex items-center gap-2.5', props.className)}>
      <svg viewBox='0 0 32 32' className='size-7 shrink-0' aria-hidden='true'>
        <defs>
          <radialGradient id='iskra-core' cx='50%' cy='50%' r='50%'>
            <stop offset='0%' stopColor='#fff6e6' />
            <stop offset='35%' stopColor='#ffc061' />
            <stop offset='100%' stopColor='#ff3d2e' stopOpacity='0' />
          </radialGradient>
          <linearGradient id='iskra-ray' x1='0' x2='1'>
            <stop offset='0%' stopColor='#ff7a1a' stopOpacity='0' />
            <stop offset='50%' stopColor='#ffc061' />
            <stop offset='100%' stopColor='#ff7a1a' stopOpacity='0' />
          </linearGradient>
        </defs>
        <circle cx='16' cy='16' r='11' fill='url(#iskra-core)' />
        <path
          d='M16 2 L17.4 14.6 L30 16 L17.4 17.4 L16 30 L14.6 17.4 L2 16 L14.6 14.6 Z'
          fill='#fff3df'
        />
        <rect x='0' y='15.4' width='32' height='1.2' fill='url(#iskra-ray)' />
      </svg>
      {props.showWordmark !== false && (
        <span className='font-display text-[15px] font-medium tracking-[0.18em] whitespace-nowrap'>
          {word}
          <span className='text-spark-2'>·</span>API
        </span>
      )}
    </span>
  )
}
