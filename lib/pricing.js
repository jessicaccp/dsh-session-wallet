/**
 * Public DeepSeek API rates and the pure functions that apply them to durable
 * token-usage samples. Amounts are integer nanoUSD (1 USD = 1,000,000,000
 * nanoUSD) so a session fold never accumulates floating-point drift.
 */

export const NANO_PER_USD = 1_000_000_000
/** USD per million tokens times 1,000 gives nanoUSD per token. */
const NANO_PER_TOKEN_PER_RATE_UNIT = 1_000

/** Official DeepSeek rates in USD per million tokens. Source: see README. */
const FLASH = Object.freeze({
  peak: Object.freeze({ cacheHit: 0.006, cacheMiss: 0.3, output: 1.2 }),
  offPeak: Object.freeze({ cacheHit: 0.003, cacheMiss: 0.15, output: 0.6 }),
})
const V4_PRO = Object.freeze({
  peak: Object.freeze({ cacheHit: 0.044, cacheMiss: 1.32, output: 3.96 }),
  offPeak: Object.freeze({ cacheHit: 0.022, cacheMiss: 0.66, output: 1.98 }),
})

const BUILTIN_MODELS = new Map([
  ['deepseek-flash', FLASH],
  ['deepseek-v4-flash', FLASH],
  ['deepseek-v4-flash-vision-exp', FLASH],
  ['deepseek-v4-pro', V4_PRO],
])

export const DEFAULT_PROVIDERS = Object.freeze(['deepseek-account', 'deepseek-official'])
export const DEFAULT_PEAK_WINDOWS_UTC = Object.freeze([Object.freeze([1, 4]), Object.freeze([6, 10])])
export const DEFAULT_REFRESH_MS = 30_000
export const MAX_REFRESH_MS = 3_600_000
export const MIN_REFRESH_MS = 5_000

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeRates(rates, label) {
  if (!isRecord(rates)) throw new TypeError(`${label} must be an object with cacheHit, cacheMiss and output rates`)
  const normalized = {}
  for (const field of ['cacheHit', 'cacheMiss', 'output']) {
    const value = rates[field]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new TypeError(`${label}.${field} must be a finite, non-negative number (USD per million tokens)`)
    }
    normalized[field] = value
  }
  return Object.freeze(normalized)
}

function halfRates(rates) {
  return Object.freeze({
    cacheHit: rates.cacheHit / 2,
    cacheMiss: rates.cacheMiss / 2,
    output: rates.output / 2,
  })
}

/**
 * Validate plugin config and merge model overrides over the built-in rates.
 * Overrides are USD per million tokens. An override that supplies only
 * `peak` gets an off-peak rate equal to half of peak.
 */
export function normalizeWalletConfig(raw = {}) {
  if (!isRecord(raw)) throw new TypeError('session-wallet config must be an object')

  let refreshMs = raw.refreshMs ?? DEFAULT_REFRESH_MS
  if (typeof refreshMs !== 'number' || !Number.isFinite(refreshMs) || refreshMs < 0) {
    throw new TypeError('session-wallet config.refreshMs must be a non-negative finite number')
  }
  refreshMs = refreshMs === 0 ? 0 : Math.min(MAX_REFRESH_MS, Math.max(MIN_REFRESH_MS, Math.round(refreshMs)))

  const providerList = raw.providers ?? DEFAULT_PROVIDERS
  if (!Array.isArray(providerList) || providerList.some(provider => typeof provider !== 'string' || provider.length === 0)) {
    throw new TypeError('session-wallet config.providers must be an array of non-empty provider ids')
  }
  const providers = new Set(providerList.map(provider => provider.toLowerCase()))

  const windowList = raw.peakWindowsUtc ?? DEFAULT_PEAK_WINDOWS_UTC
  if (!Array.isArray(windowList)) throw new TypeError('session-wallet config.peakWindowsUtc must be an array of [startHour, endHour] pairs')
  const peakWindowsUtc = windowList.map((window, index) => {
    if (!Array.isArray(window) || window.length !== 2) {
      throw new TypeError(`session-wallet config.peakWindowsUtc[${index}] must be [startHour, endHour]`)
    }
    const [start, end] = window
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > 24 || start >= end) {
      throw new TypeError(`session-wallet config.peakWindowsUtc[${index}] must satisfy 0 <= start < end <= 24`)
    }
    return Object.freeze([start, end])
  })

  const holidayList = raw.holidays ?? []
  if (!Array.isArray(holidayList) || holidayList.some(day => typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day))) {
    throw new TypeError('session-wallet config.holidays must be an array of YYYY-MM-DD dates')
  }

  const rawModels = raw.models ?? {}
  if (!isRecord(rawModels)) throw new TypeError('session-wallet config.models must be an object keyed by model id')
  const models = new Map(BUILTIN_MODELS)
  for (const [modelId, override] of Object.entries(rawModels)) {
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
      ? halfRates(peak)
      : normalizeRates(override.offPeak, `session-wallet config.models[${JSON.stringify(modelId)}].offPeak`)
    models.set(modelId, Object.freeze({ peak, offPeak }))
  }

  return Object.freeze({
    refreshMs,
    providers,
    peakWindowsUtc: Object.freeze(peakWindowsUtc),
    holidays: new Set(holidayList),
    models,
  })
}

/**
 * Whether a provider usage record falls in an official peak window.
 * Peak hours are 01:00-04:00 and 06:00-10:00 UTC, Monday-Friday, excluding
 * configured holiday dates. Weekends are always off-peak.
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

/** Turn the provider token buckets into non-negative integer counts. */
export function normalizeUsage(usage) {
  const count = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
  return {
    uncachedInputTokens: count(usage?.inputTokens),
    cacheReadTokens: count(usage?.cacheReadTokens),
    cacheWriteTokens: count(usage?.cacheWriteTokens),
    outputTokens: count(usage?.outputTokens),
  }
}

/**
 * Price one provider usage sample. Returns null for a route without a rate.
 * Cache writes have no separate public price and are conservatively treated
 * as cache-miss input.
 */
export function priceUsage(usage, provider, model, timeMs, config) {
  if (typeof provider !== 'string' || typeof model !== 'string') return null
  if (!config.providers.has(provider.toLowerCase())) return null
  const entry = config.models.get(model)
  if (entry === undefined) return null
  const period = isPeakTime(timeMs, config) ? 'peak' : 'offPeak'
  const rates = entry[period]
  const tokens = normalizeUsage(usage)
  const inputRate = rates.cacheMiss
  const costNanos = Math.round((
    tokens.uncachedInputTokens * inputRate
    + tokens.cacheReadTokens * rates.cacheHit
    + tokens.cacheWriteTokens * inputRate
    + tokens.outputTokens * rates.output
  ) * NANO_PER_TOKEN_PER_RATE_UNIT)
  return { costNanos, period, model, tokens }
}
