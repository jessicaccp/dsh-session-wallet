import { BALANCE_ERRORS } from './balance-state.js'
import { formatEstimatedUsd, formatWalletList, isEnglishLocale, timeText } from './formatting.js'

const ZERO_TOKENS = Object.freeze({
  uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0,
})

export function deriveBalanceView(balance, t, tag) {
  const allWallets = [...balance.topUpWallets, ...balance.bonusWallets]
  const topUp = formatWalletList(balance.topUpWallets, tag)
  const bonus = formatWalletList(balance.bonusWallets, tag)
  const formattedTotal = formatWalletList(allWallets, tag)
  const known = formattedTotal !== null
  const stale = balance.status === 'stale' && known
  const loading = balance.status === 'idle' || (balance.refreshing && !known)
  const displayText = known ? formattedTotal : loading ? '…' : '—'
  const currencies = [...new Set(allWallets.map(wallet => wallet.currency))]

  let ariaValue
  if (known) ariaValue = stale ? `${formattedTotal}, ${t('balance.staleShort')}` : formattedTotal
  else if (loading) ariaValue = t('balance.loadingShort')
  else if (balance.status === 'signedOut') ariaValue = t('balance.signedOutShort')
  else if (balance.status === 'empty') ariaValue = t('balance.unavailableShort')
  else ariaValue = balance.error === BALANCE_ERRORS.UNSUPPORTED ? t('balance.unsupportedShort') : t('balance.failedShort')

  let statusMessage = null
  let statusTone = 'neutral'
  if (balance.status === 'idle') statusMessage = t('balance.loading')
  else if (balance.status === 'signedOut') statusMessage = t('balance.signedOut')
  else if (balance.status === 'empty') statusMessage = t('balance.empty')
  else if (balance.status === 'stale') {
    statusMessage = balance.error === BALANCE_ERRORS.UNSUPPORTED ? t('balance.unsupported') : t('balance.stale')
    statusTone = 'warn'
  } else if (balance.error === BALANCE_ERRORS.UNSUPPORTED) {
    statusMessage = t('balance.unsupported')
    statusTone = 'warn'
  } else if (balance.status === 'failed') {
    statusMessage = t('balance.failed')
    statusTone = 'error'
  }

  const timeLabel = known && balance.updatedAt > 0
    ? t(balance.status === 'stale' ? 'balance.lastKnown' : 'balance.updated', {
        time: timeText(balance.updatedAt, tag),
      })
    : null

  return { topUp, bonus, formattedTotal, known, stale, displayText, currencies, ariaValue, statusMessage, statusTone, timeLabel }
}

export function formatModelName(name, t) {
  return name === 'unknown/unknown'
    ? t('spend.unknownModel')
    : name.split('/').map(part => part === 'unknown' ? t('spend.unknownModel') : part).join('/')
}

export function deriveSpendView(projection, t, tag) {
  const known = projection !== undefined
  const tokens = known ? {
    uncachedInputTokens: projection.uncachedInputTokens,
    cacheReadTokens: projection.cacheReadTokens,
    cacheWriteTokens: projection.cacheWriteTokens,
    outputTokens: projection.outputTokens,
  } : ZERO_TOKENS
  const totalTokens = tokens.uncachedInputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens + tokens.outputTokens
  const costNanoUsd = known ? projection.estimatedCostNanoUsd : 0
  const unpricedAttempts = known ? projection.unpricedAttempts : 0
  const pricedAttempts = known ? projection.pricedAttempts : 0
  const costNumber = formatEstimatedUsd(costNanoUsd, tag)
  const costPrefix = unpricedAttempts > 0 ? '≥' : '~'
  const displayText = known ? costPrefix + costNumber : '…'
  const ariaValue = known
    ? t(unpricedAttempts > 0 ? 'spend.atLeast' : 'spend.about', { value: costNumber })
    : t('spend.loadingShort')
  const modelLabels = known ? projection.unpricedModels.map(name => formatModelName(name, t)) : []
  if (known && projection.unpricedModelsTruncated) modelLabels.push(t('spend.moreModels'))
  const modelNames = modelLabels.join(', ')
  const rateNote = known && typeof projection.ratesCheckedOn === 'string'
    ? t('spend.ratesChecked', { date: projection.ratesCheckedOn })
    : null
  return {
    known, tokens, totalTokens, displayText, ariaValue, unpricedAttempts, pricedAttempts, modelNames, rateNote,
  }
}

export function slotFloors(tag) {
  return isEnglishLocale(tag) ? { balance: 6, spend: 8 } : { balance: 8, spend: 10 }
}
