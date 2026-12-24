import { NANO_PER_USD, SUPPORTED_CURRENCIES as SUPPORTED_CURRENCY_CODES } from '../shared/protocol.js'

const SUPPORTED_CURRENCIES = new Set(SUPPORTED_CURRENCY_CODES)
const COST_FRACTION_DIGITS = 4
const SMALLEST_POSITIVE_COST = 10 ** -COST_FRACTION_DIGITS

const INTL_LOCALES = Object.freeze({
  en: 'en', pt: 'pt-BR', zh: 'zh-CN', ja: 'ja-JP', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ru: 'ru-RU',
})

export function localeTag(id) {
  const base = String(id || 'en').toLowerCase()
  const primary = base.split('-')[0]
  return INTL_LOCALES[base] ?? INTL_LOCALES[primary] ?? (base || 'en')
}

export function isEnglishLocale(tag) {
  return tag.toLowerCase().startsWith('en')
}

const numberFormatCache = new Map()
const dateTimeFormatCache = new Map()

export function cachedIntlFormat(cache, key, create) {
  if (!cache.has(key)) {
    try {
      cache.set(key, create())
    } catch {
      cache.set(key, null)
    }
  }
  return cache.get(key)
}

export function numberFormatter(tag, minimumFractionDigits, maximumFractionDigits) {
  return cachedIntlFormat(
    numberFormatCache,
    `${tag}\u0000${minimumFractionDigits}\u0000${maximumFractionDigits}`,
    () => new Intl.NumberFormat(tag, { minimumFractionDigits, maximumFractionDigits }),
  )
}

export function numberText(value, minimumFractionDigits, maximumFractionDigits, tag) {
  const formatter = numberFormatter(tag, minimumFractionDigits, maximumFractionDigits)
  return formatter === null ? Number(value).toFixed(maximumFractionDigits) : formatter.format(value)
}

export function integerText(value, tag) {
  const formatter = numberFormatter(tag, 0, 0)
  return formatter === null ? String(value) : formatter.format(value)
}

export function timeText(timestamp, tag) {
  const formatter = cachedIntlFormat(
    dateTimeFormatCache,
    tag,
    () => new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  )
  return formatter === null
    ? new Date(timestamp).toLocaleTimeString()
    : formatter.format(new Date(timestamp))
}

export function formatWalletAmount(currency, value, tag) {
  const symbol = currency === 'CNY' ? '¥' : isEnglishLocale(tag) ? '$' : 'US$'
  if (value === 0) return symbol + numberText(0, 2, 2, tag)
  if (value < 0) {
    const magnitude = Math.abs(value)
    if (magnitude < 0.01) return '-' + symbol + numberText(0.01, 2, 2, tag)
    return '-' + symbol + numberText(magnitude, 2, 2, tag)
  }
  if (value < 0.01) return '<' + symbol + numberText(0.01, 2, 2, tag)
  return symbol + numberText(value, 2, 2, tag)
}

export function normalizeWallets(wallets) {
  if (!Array.isArray(wallets)) return []
  return wallets.flatMap((wallet) => {
    if (!wallet || !SUPPORTED_CURRENCIES.has(wallet.currency)) return []
    // The account contract sends decimal strings (scientific notation is
    // allowed). Reject null, booleans and empty strings instead of coercing
    // them to a misleading zero balance.
    if (typeof wallet.balance !== 'string' || wallet.balance.trim() === '') return []
    const amount = Number(wallet.balance)
    return Number.isFinite(amount) ? [{ currency: wallet.currency, amount }] : []
  })
}

export function formatWalletList(wallets, tag) {
  if (wallets.length === 0) return null
  const sums = new Map()
  for (const wallet of wallets) {
    sums.set(wallet.currency, (sums.get(wallet.currency) ?? 0) + wallet.amount)
  }
  return [...sums.entries()].map(([currency, value]) => formatWalletAmount(currency, value, tag)).join(' · ')
}

export function formatEstimatedUsd(nanos, tag) {
  const value = nanos / NANO_PER_USD
  const symbol = isEnglishLocale(tag) ? '$' : 'US$'
  // Fixed decimals keep the reading's glyph width stable while the estimate
  // grows. A positive sub-resolution amount shows the smallest displayable
  // increment instead of collapsing to zero.
  const displayText = Number.isFinite(value) && value > 0 && value < SMALLEST_POSITIVE_COST / 2
    ? SMALLEST_POSITIVE_COST
    : value
  const safe = Number.isFinite(displayText) && displayText > 0 ? displayText : 0
  return symbol + numberText(safe, COST_FRACTION_DIGITS, COST_FRACTION_DIGITS, tag)
}
