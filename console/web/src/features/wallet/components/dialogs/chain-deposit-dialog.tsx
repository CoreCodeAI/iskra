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
import { useMutation, useQuery } from '@tanstack/react-query'
import { ExternalLink, Loader2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatLocalCurrencyAmount } from '@/lib/currency'
import { handleServerError } from '@/lib/handle-server-error'

import {
  checkChainDeposit,
  getChainDepositActivity,
  getChainDepositAddress,
  isApiSuccess,
} from '../../api'
import {
  chainDepositAddressGroups,
  chainDepositTokenUrl,
  shownChainDepositTransfer,
  splitDepositAddress,
  usableChainDepositNetworks,
} from '../../lib/chain-deposit'
import {
  bonusPercent,
  chainBonusTierFor,
  chainBonusTiers,
  coinsForAmount,
  displayUnitsPerCoin,
} from '../../lib/chain-topup'
import { ChainDepositProgress } from './chain-deposit-progress'

// What the server answers to a refused check. The console translates a server
// message by its text, so the texts are named here, in the wallet's own chunk,
// rather than loaded with every core page.
const CHAIN_DEPOSIT_CHECK_REFUSALS = [
  'No deposit address yet. Open the deposit address first.',
  'Checked a moment ago. Try again in a few seconds.',
] as const

// How often the open dialog asks how its transfers are doing.
const ACTIVITY_POLL_MS = 3000

interface ChainDepositDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called when a transfer may have been credited, to refresh the balance */
  onCredited?: () => void
  /** Iskra: the amount picked in the wallet, in the display currency */
  amount?: number
  /** Iskra: the bonus tiers, display amount to fraction */
  bonusTiers?: Record<string, number>
}

/**
 * Iskra (from CoreCode): the customer's own deposit address, the networks and
 * tokens it accepts, and the "I've sent it" button. Whatever arrives is
 * credited, one dollar of balance per USDT or USDC; the amount picked in the
 * wallet only says how many coins to send for it and its bonus.
 */
export function ChainDepositDialog(props: ChainDepositDialogProps) {
  const { t } = useTranslation()
  const onCredited = props.onCredited

  const addressQuery = useQuery({
    queryKey: ['chain-deposit-address'],
    enabled: props.open,
    retry: false,
    staleTime: Infinity,
    // The failure is shown by handleServerError below and in the dialog.
    meta: { errorToast: false },
    queryFn: async () => {
      const response = await getChainDepositAddress()
      if (!isApiSuccess(response) || !response.data?.address) {
        handleServerError(response, t('Failed to get the deposit address'))
        throw new Error('no deposit address')
      }
      return response.data
    },
  })

  const check = useMutation({
    mutationFn: async () => {
      const response = await checkChainDeposit()
      if (!isApiSuccess(response)) {
        const refusal = CHAIN_DEPOSIT_CHECK_REFUSALS.find(
          (text) => text === response.data
        )
        handleServerError(
          response,
          refusal ? t(refusal) : t('Failed to check the deposit')
        )
        return false
      }
      return true
    },
    onSuccess: (checked) => {
      if (!checked) return
      toast.success(
        t('Checked. Your balance updates once the transfer is credited.')
      )
      onCredited?.()
    },
  })

  const address = addressQuery.data

  const rate = displayUnitsPerCoin()
  const amount = props.amount && props.amount > 0 ? props.amount : 0
  const amountTier = chainBonusTierFor(
    chainBonusTiers(props.bonusTiers),
    amount
  )

  // While open, the dialog follows the transfers the service has seen.
  const activityQuery = useQuery({
    queryKey: ['chain-deposit-activity'],
    enabled: props.open && !!address,
    retry: false,
    refetchInterval: ACTIVITY_POLL_MS,
    meta: { errorToast: false },
    queryFn: async () => {
      const response = await getChainDepositActivity()
      if (!isApiSuccess(response) || !response.data) {
        throw new Error('no activity')
      }
      return response.data.transfers
    },
  })
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    if (activityQuery.dataUpdatedAt) setNow(activityQuery.dataUpdatedAt / 1000)
  }, [activityQuery.dataUpdatedAt])
  const transfer = shownChainDepositTransfer(activityQuery.data, now)

  // A transfer turning credited refreshes the balance once.
  const credited = useRef<Set<string> | null>(null)
  useEffect(() => {
    const data = activityQuery.data
    if (!data) return
    const done = data
      .filter((item) => item.stage === 'credited')
      .map((item) => `${item.network}:${item.tx_hash}`)
    const seen = credited.current
    credited.current = new Set(done)
    if (seen && done.some((key) => !seen.has(key))) onCredited?.()
  }, [activityQuery.data, onCredited])

  const networks = usableChainDepositNetworks(address?.networks)
  // The EVM address, and TRON's own when the service offers TRON.
  const groups = chainDepositAddressGroups(address)
  const [selected, setSelected] = useState('evm')
  const group = groups.find((item) => item.key === selected) ?? groups[0]
  const isTron = !!group && group.key !== 'evm'
  const offersTron = groups.length > 1
  const addressParts = group ? splitDepositAddress(group.address) : null

  let warning = t(
    'Send only on BNB Smart Chain (BEP-20) or Arbitrum One. Other networks, TRON (TRC-20) included, are not supported.'
  )
  if (isTron) {
    warning = t(
      'Send only USDT on TRON (TRC-20) to this address. Other networks and tokens are not supported.'
    )
  } else if (offersTron) {
    warning = t(
      'Send only on BNB Smart Chain (BEP-20) or Arbitrum One to this address. For TRON (TRC-20), use the TRON address.'
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Top up with USDT / USDC')}
      description={t(
        'Send USDT or USDC to your own deposit address. No amount is needed: whatever arrives is credited.'
      )}
      contentClassName='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-[520px]'
      contentHeight='auto'
      bodyClassName='space-y-4'
      footerClassName='grid grid-cols-2 gap-2 sm:flex'
      footer={
        <>
          <Button variant='outline' onClick={() => props.onOpenChange(false)}>
            {t('Close')}
          </Button>
          <Button
            onClick={() => check.mutate()}
            disabled={!address || check.isPending}
          >
            {check.isPending && (
              <Loader2 className='mr-2 h-4 w-4 animate-spin' />
            )}
            {t("I've sent it")}
          </Button>
        </>
      }
    >
      {addressQuery.isPending && (
        <div className='flex items-center justify-center py-10'>
          <Loader2 className='h-5 w-5 animate-spin' />
        </div>
      )}

      {addressQuery.isError && (
        <div className='space-y-3 py-4'>
          <Alert variant='destructive'>
            <AlertDescription>
              {t('Failed to get the deposit address')}
            </AlertDescription>
          </Alert>
          <Button variant='outline' onClick={() => addressQuery.refetch()}>
            {t('Retry')}
          </Button>
        </div>
      )}

      {address && group && (
        <div className='space-y-4 py-2'>
          {transfer && (
            <ChainDepositProgress transfer={transfer} networks={networks} />
          )}

          {amount > 0 && (
            <div className='rounded-lg border px-3 py-2.5 text-sm'>
              <div className='font-medium'>
                {t('Send {{coins}} USDT or USDC to get {{amount}}', {
                  coins: coinsForAmount(amount, rate),
                  amount: formatLocalCurrencyAmount(amount),
                })}
              </div>
              {amountTier && (
                <div className='mt-0.5 text-xs text-green-600'>
                  {t('Plus a {{percent}}% bonus: {{bonus}}', {
                    percent: bonusPercent(amountTier.rate),
                    bonus: formatLocalCurrencyAmount(amount * amountTier.rate),
                  })}
                </div>
              )}
            </div>
          )}

          {offersTron && (
            <Tabs value={group.key} onValueChange={setSelected}>
              <TabsList className='w-full'>
                {groups.map((item) => (
                  <TabsTrigger key={item.key} value={item.key}>
                    {item.key === 'evm' ? 'BSC · Arbitrum' : 'TRON'}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}

          <div className='flex flex-col items-center gap-3'>
            <div className='rounded-lg bg-white p-3'>
              <QRCodeSVG value={group.address} size={160} />
            </div>
            <code className='bg-muted w-full rounded-md px-3 py-2 text-center font-mono text-sm break-all sm:text-base'>
              <span className='text-primary font-semibold'>
                {addressParts?.head}
              </span>
              <span className='text-muted-foreground'>
                {addressParts?.middle}
              </span>
              <span className='text-primary font-semibold'>
                {addressParts?.tail}
              </span>
            </code>
            <CopyButton
              value={group.address}
              variant='outline'
              size='sm'
              tooltip={t('Copy address')}
              aria-label={t('Copy address')}
            >
              {t('Copy address')}
            </CopyButton>
          </div>

          <Alert variant='destructive'>
            <AlertDescription>
              <ul className='list-inside list-disc space-y-1'>
                <li>{warning}</li>
                <li>
                  {t(
                    'Send only the tokens listed below. Tokens on other chains are not credited automatically.'
                  )}
                </li>
              </ul>
            </AlertDescription>
          </Alert>

          <div className='divide-y rounded-lg border text-sm'>
            {group.networks.map((network) => (
              <div
                key={network.network}
                className='flex items-center justify-between gap-2 px-3 py-2'
              >
                <span className='font-medium'>{network.name}</span>
                <span className='flex flex-wrap justify-end gap-1.5'>
                  {network.tokens.map((token) => {
                    const url = chainDepositTokenUrl(
                      network.chain_id,
                      token.contract
                    )
                    if (!url) {
                      return (
                        <span
                          key={token.contract}
                          className='text-muted-foreground text-xs'
                        >
                          {token.symbol}
                        </span>
                      )
                    }
                    const label = t(
                      'View the {{symbol}} contract on the block explorer',
                      { symbol: token.symbol }
                    )
                    return (
                      <a
                        key={token.contract}
                        href={url}
                        target='_blank'
                        rel='noopener noreferrer'
                        title={label}
                        aria-label={label}
                        className='hover:bg-muted inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors'
                      >
                        {token.symbol}
                        <ExternalLink className='h-3 w-3' aria-hidden />
                      </a>
                    )
                  })}
                </span>
              </div>
            ))}
          </div>

          <ul className='text-muted-foreground list-inside list-disc space-y-1 text-xs'>
            <li>
              {t(
                'Any amount of at least 1 coin is credited, {{amount}} per USDT or USDC. A smaller amount waits until your deposits add up to 1 coin.',
                { amount: formatLocalCurrencyAmount(rate) }
              )}
            </li>
            <li>
              {t(
                'What arrives is counted: when withdrawing from an exchange, add its fee on top.'
              )}
            </li>
            <li>
              {t(
                'The bonus is read on each credit: transfers credited apart do not add up to a higher tier.'
              )}
            </li>
            <li>
              {isTron
                ? t(
                    'TRON transfers do not appear in this window. They are usually credited within two minutes of reaching the chain. If not, press the button below.'
                  )
                : t(
                    'Your transfer appears at the top of this window within seconds of reaching the chain and is usually credited within a minute. If it does not appear, press the button below.'
                  )}
            </li>
          </ul>
        </div>
      )}
    </Dialog>
  )
}
