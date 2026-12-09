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
import { ArrowRight, Coins } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { TitledCard } from '@/components/ui/titled-card'

// The networks the deposit service watches; the dialog lists the exact tokens
// it answers.
const NETWORKS = [
  { name: 'BNB Smart Chain', tokens: 'USDT, USDC' },
  { name: 'Arbitrum One', tokens: 'USDT, USDC' },
  { name: 'TRON', tokens: 'USDT' },
] as const

interface ChainDepositCardProps {
  onOpen: () => void
}

/**
 * Iskra: the USDT / USDC top-up, apart from the amount form because it takes
 * no amount. It opens the customer's own deposit address.
 */
export function ChainDepositCard(props: ChainDepositCardProps) {
  const { t } = useTranslation()
  return (
    <TitledCard
      title={t('Top up with USDT / USDC')}
      description={t(
        'Your own deposit addresses on BNB Smart Chain, Arbitrum and TRON. Send any amount; it is credited automatically, 1 USD of balance per coin.'
      )}
      icon={<Coins className='size-4' aria-hidden='true' />}
    >
      <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <div className='flex flex-wrap gap-1.5 text-xs'>
          {NETWORKS.map((network) => (
            <span key={network.name} className='rounded-md border px-2 py-1'>
              {network.name} · {network.tokens}
            </span>
          ))}
        </div>
        <Button onClick={props.onOpen} className='shrink-0'>
          {t('Show my deposit address')}
          <ArrowRight className='ml-1 size-4' aria-hidden='true' />
        </Button>
      </div>
    </TitledCard>
  )
}
