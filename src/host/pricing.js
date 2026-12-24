/**
 * Public DeepSeek API rates and pure pricing helpers.
 *
 * Provider costs are accumulated as integer nanoUSD (1 USD = 1,000,000,000
 * nanoUSD), avoiding floating-point drift while folding a session.
 */

import { DEFAULT_REFRESH_MS, NANO_PER_USD } from '../shared/protocol.js'

export { DEFAULT_REFRESH_MS, NANO_PER_USD }
export const MIN_REFRESH_MS = 5_000
export const MAX_REFRESH_MS = 3_600_000
export const DEFAULT_PROVIDERS = Object.freeze(['deepseek-account', 'deepseek-official'])
export const DEFAULT_PEAK_WINDOWS_UTC = Object.freeze([Object.freeze([1, 4]), Object.freeze([6, 10])])
/** Date the built-in rates were last checked against DeepSeek's published pricing. */
export const DEFAULT_RATES_CHECKED_ON = '2026-12-23'

/** USD per million tokens. */
const RATE_FIELDS = Object.freeze(['cacheHit', 'cacheMiss', 'output'])
/** USD per million tokens times this factor gives nanoUSD per token. */
const NANO_PER_TOKEN_PER_RATE_UNIT = 1_000
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Provider usage field -> normalized accumulator field. */
const TOKEN_BUCKETS = Object.freeze([
  Object.freeze(['inputTokens', 'uncachedInputTokens']),
  Object.freeze(['cacheReadTokens', 'cacheReadTokens']),
  Object.freeze(['cacheWriteTokens', 'cacheWriteTokens']),
  Object.freeze(['outputTokens', 'outputTokens']),
])
export const TOKEN_KEYS = Object.freeze(TOKEN_BUCKETS.map(([, key]) => key))

/** @typedef {Readonly<{cacheHit:number, cacheMiss:number, output:number}>} RateSet */
/** @typedef {Readonly<{peak:RateSet, offPeak:RateSet}>} ModelRates */

/** @type {ModelRates} */
const FLASH = Object.freeze({
  peak: Object.freeze({ cacheHit: 0.006, cacheMiss: 0.3, output: 1.2 }),
  offPeak: Object.freeze({ cacheHit: 0.003, cacheMiss: 0.15, output: 0.6 }),
})
/** @type {ModelRates} */
const V4_PRO = Object.freeze({
  peak: Object.freeze({ cacheHit: 0.044, cacheMiss: 1.32, output: 3.96 }),
  offPeak: Object.freeze({ cacheHit: 0.022, cacheMiss: 0.66, output: 1.98 }),
})

/** @type {Map<string, ModelRates>} */
const BUILTIN_MODELS = new Map([
  ['deepseek-flash', FLASH],
  ['deepseek-v4-flash', FLASH],
  ['deepseek-v4-flash-vision-exp', FLASH],
  ['deepseek-v4-pro', V4_PRO],
])

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * @param {unknown} rates
 * @param {string} label
 * @returns {RateSet}
 */
function normalizeRates(rates, label) {
  if (!isRecord(rates)) throw new TypeError(`${label} must be an object with cacheHit, cacheMiss and output rates`)
  const normalized = Object.fromEntries(RATE_FIELDS.map((field) => {
    const value = rates[field]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new TypeError(`${label}.${field} must be a finite, non-negative number (USD per million tokens)`)
    }
    return [field, value]
  }))
  return Object.freeze({
    cacheHit: normalized.cacheHit,
    cacheMiss: normalized.cacheMiss,
    output: normalized.output,
  })
}

/**
 * @param {RateSet} rates
 * @param {number} factor
 * @returns {RateSet}
 */
function scaleRates(rates, factor) {
  const scaled = Object.fromEntries(RATE_FIELDS.map(field => [field, rates[field] * factor]))
  return Object.freeze({
    cacheHit: scaled.cacheHit,
    cacheMiss: scaled.cacheMiss,
    output: scaled.output,
  })
}

function normalizeRefreshMs(value) {
  const refreshMs = value ?? DEFAULT_REFRESH_MS
  if (typeof refreshMs !== 'number' || !Number.isFinite(refreshMs) || refreshMs < 0) {
    throw new TypeError('session-wallet config.refreshMs must be a non-negative finite number')
  }
  if (refreshMs === 0) return 0
  return Math.min(MAX_REFRESH_MS, Math.max(MIN_REFRESH_MS, Math.round(refreshMs)))
}

function normalizeRatesCheckedOn(value) {
  const date = value ?? DEFAULT_RATES_CHECKED_ON
  if (!isCalendarDate(date)) {
    throw new TypeError('session-wallet config.ratesCheckedOn must be a valid YYYY-MM-DD date')
  }
  return date
}

function normalizeProviders(value) {
  const list = value ?? DEFAULT_PROVIDERS
  if (!Array.isArray(list) || list.some(provider => typeof provider !== 'string' || provider.length === 0)) {
    throw new TypeError('session-wallet config.providers must be an array of non-empty provider ids')
  }
  return new Set(list.map(provider => provider.toLowerCase()))
}

function normalizePeakWindows(value) {
  const list = value ?? DEFAULT_PEAK_WINDOWS_UTC
  if (!Array.isArray(list)) throw new TypeError('session-wallet config.peakWindowsUtc must be an array of [startHour, endHour] pairs')
  return Object.freeze(list.map((window, index) => {
    if (!Array.isArray(window) || window.length !== 2) {
      throw new TypeError(`session-wallet config.peakWindowsUtc[${index}] must be [startHour, endHour]`)
    }
    const [start, end] = window
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > 24 || start >= end) {
      throw new TypeError(`session-wallet config.peakWindowsUtc[${index}] must satisfy 0 <= start < end <= 24`)
    }
    return Object.freeze([start, end])
  }))
}

export function isCalendarDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function normalizeHolidays(value) {
  const list = value ?? []
  if (!Array.isArray(list) || !list.every(isCalendarDate)) {
    throw new TypeError('session-wallet config.holidays must be an array of valid YYYY-MM-DD dates')
  }
  return new Set(list)
}

function normalizeModels(value) {
  const overrides = value ?? {}
  if (!isRecord(overrides)) throw new TypeError('session-wallet config.models must be an object keyed by model id')
  const models = new Map(BUILTIN_MODELS)
  for (const [modelId, override] of Object.entries(overrides)) {
    if (modelId.length === 0) throw new TypeError('session-wallet config.models keys must be non-empty model ids')
    if (override === null) {
      models.delete(modelId)
      continue
    }
    if (!isRecord(override) || !isRecord(override.peak)) {
      throw new TypeError(`session-wallet config.models[${JSON.stringify(modelId)}].peak is required and must be an object`)
    }
    const peak = normalizeRates(override.peak, `session-wallet config.models[${JSON.stringify(modelId)}].peak`)
    const offPeak = override.offPeak === undefined
      ? scaleRates(peak, 0.5)
      : normalizeRates(override.offPeak, `session-wallet config.models[${JSON.stringify(modelId)}].offPeak`)
    models.set(modelId, Object.freeze({ peak, offPeak }))
  }
  return models
}

/**
 * Validate plugin config and merge model overrides over the built-in rates.
 * Overrides are USD per million tokens. An override that supplies only
 * `peak` gets an off-peak rate equal to half of peak.
 */
export function normalizeWalletConfig(raw = {}) {
  if (!isRecord(raw)) throw new TypeError('session-wallet config must be an object')
  return Object.freeze({
    refreshMs: normalizeRefreshMs(raw.refreshMs),
    ratesCheckedOn: normalizeRatesCheckedOn(raw.ratesCheckedOn),
    providers: normalizeProviders(raw.providers),
    peakWindowsUtc: normalizePeakWindows(raw.peakWindowsUtc),
    holidays: normalizeHolidays(raw.holidays),
    models: normalizeModels(raw.models),
  })
}

/**
 * Canonical representation of everything in a normalized wallet config that
 * can change a priced sample. refreshMs and ratesCheckedOn are deliberately
 * omitted: polling cadence and the informational review date are not part of
 * the estimate and must not invalidate cached costs. Used to derive a
 * cache-safe projection stateVersion.
 */
export function walletPricingConfigKey(config) {
  const ratesOf = entry => RATE_FIELDS.map(field => entry[field])
  const models = [...config.models]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([modelId, entry]) => [modelId, ratesOf(entry.peak), ratesOf(entry.offPeak)])
  return JSON.stringify({
    providers: [...config.providers].sort(),
    peakWindowsUtc: config.peakWindowsUtc.map(([start, end]) => [start, end]),
    holidays: [...config.holidays].sort(),
    models,
  })
}

/**
 * Whether a timestamp falls in a peak window: 01:00-04:00 or 06:00-10:00 UTC,
 * Monday-Friday, excluding configured holiday dates. Weekends are off-peak.
 */
export function isPeakTime(timeMs, config) {
  if (!Number.isFinite(timeMs)) return false
  const date = new Date(timeMs)
  const weekday = date.getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  if (config.holidays.has(date.toISOString().slice(0, 10))) return false
  const hour = date.getUTCHours()
    + date.getUTCMinutes() / 60
    + date.getUTCSeconds() / 3_600
    + date.getUTCMilliseconds() / 3_600_000
  return config.peakWindowsUtc.some(([start, end]) => hour >= start && hour < end)
}

function tokenCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/** Map a provider usage record to the four non-negative integer accumulators. */
export function normalizeUsage(usage) {
  return Object.fromEntries(TOKEN_BUCKETS.map(([source, target]) => [target, tokenCount(usage?.[source])]))
}

/** Sum the disjoint token buckets of a normalized usage record. */
export function sumUsageTokens(tokens) {
  return TOKEN_KEYS.reduce((total, key) => total + tokens[key], 0)
}

/**
 * Price one provider usage sample. Returns null for a route without a rate or
 * an invalid settlement timestamp.
 *
 * Cache writes have no separate public price and are conservatively treated as
 * cache-miss input.
 */
export function priceUsage(usage, provider, model, timeMs, config) {
  if (!Number.isFinite(timeMs) || typeof provider !== 'string' || typeof model !== 'string') return null
  if (!config.providers.has(provider.toLowerCase())) return null
  const entry = config.models.get(model)
  if (entry === undefined) return null
  const period = isPeakTime(timeMs, config) ? 'peak' : 'offPeak'
  const rates = entry[period]
  const tokens = normalizeUsage(usage)
  const cacheMissRate = rates.cacheMiss
  const costNanoUsd = Math.round((
    tokens.uncachedInputTokens * cacheMissRate
    + tokens.cacheReadTokens * rates.cacheHit
    + tokens.cacheWriteTokens * cacheMissRate
    + tokens.outputTokens * rates.output
  ) * NANO_PER_TOKEN_PER_RATE_UNIT)
  return { costNanoUsd, period, model, tokens }
}
