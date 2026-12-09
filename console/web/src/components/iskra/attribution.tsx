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
// Iskra API modification: attribution and source notice required by New API's
// AGPLv3 Section 7 additional terms (see NOTICE) and by AGPLv3 Section 13.
import { cn } from '@/lib/utils'

export const ISKRA_SOURCE_URL = 'https://github.com/CoreCodeAI/iskra'
export const NEW_API_URL = 'https://github.com/QuantumNous/new-api'

export function IskraAttribution(props: { className?: string }) {
  const link =
    'hover:text-foreground underline-offset-2 transition-colors hover:underline'
  return (
    <p
      className={cn(
        'text-muted-foreground/70 text-[11px] leading-relaxed',
        props.className
      )}
    >
      Iskra API is based on{' '}
      <a
        href={NEW_API_URL}
        target='_blank'
        rel='noopener noreferrer'
        className={link}
      >
        New API
      </a>
      . Frontend design and development by New API contributors. ·{' '}
      <a
        href={ISKRA_SOURCE_URL}
        target='_blank'
        rel='noopener noreferrer'
        className={link}
      >
        Source code (AGPLv3)
      </a>
    </p>
  )
}
