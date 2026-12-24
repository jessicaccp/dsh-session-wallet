/**
 * `sessionWallet` projection: a pure fold over durable provider-usage records.
 *
 * The DSH agent loop settles attempts sequentially within a session. Like the
 * shipped token meter, the fold keeps one active replacement slot per
 * turn/step: a later sample for that attempt replaces the earlier one, while
 * an explicit retry boundary closes the slot and preserves the failed
 * attempt's cost. Every billable attempt is priced by its own route and the
 * public rate in effect at settlement time.
 */

import { createHash } from 'node:crypto'

import {
  TOKEN_KEYS, isCalendarDate, normalizeUsage, priceUsage, sumUsageTokens, walletPricingConfigKey,
} from './pricing.js'

export const PROJECTION_KEY = 'sessionWallet'
/** Bump when the persisted state shape or its fold semantics change. */
export const STATE_SCHEMA_VERSION = 5
/** Distinct unpriced routes named in state; further routes share one counter. */
export const MAX_UNPRICED_MODELS = 32
/** Bound for the content-addressed wire-view cache in one projection definition. */
const VIEW_CACHE_LIMIT = 64

/**
 * The checkpoint cache only compares `stateVersion` when it decides whether a
 * stored state is usable. A constant version would let a cached cost computed
 * with old rates, windows, holidays or providers survive a config change, so
 * the version is derived from the schema and the effective pricing config.
 * The 52-bit digest stays a non-negative safe integer, as the registry
 * requires. `refreshMs` and `ratesCheckedOn` are not part of the key: neither
 * affects cost.
 */
export function walletStateVersion(config) {
  const digest = createHash('sha256')
    .update(`session-wallet/projection-state\u0000${STATE_SCHEMA_VERSION}\u0000${walletPricingConfigKey(config)}`)
    .digest('hex')
  return Number.parseInt(digest.slice(0, 13), 16)
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeInteger(value) {
  // Cost totals can legitimately outgrow MAX_SAFE_INTEGER in a huge session.
  // They remain integers and keep far more precision than the four displayed
  // decimals; refusing them would stop the fold instead of degrading quietly.
  return Number.isInteger(value) && value >= 0
}

function isTokenTotals(value) {
  return isRecord(value) && TOKEN_KEYS.every(key => isNonNegativeInteger(value[key]))
}

/** State for an empty session; plain JSON so the registry can checkpoint it. */
export function initSessionWalletState() {
  return {
    costNanoUsd: 0,
    pricedAttempts: 0,
    unpricedAttemptsByLabel: {},
    unpricedOtherAttempts: 0,
    tokens: normalizeUsage(null),
    last: null,
    route: null,
  }
}

function routeOf(provider, model) {
  if (typeof provider !== 'string' || provider.length === 0) return null
  return { provider, model: typeof model === 'string' ? model : '' }
}

function sameRoute(left, right) {
  if (left === right) return true
  return left !== null && right !== null && left.provider === right.provider && left.model === right.model
}

function sameTokenTotals(left, right) {
  return TOKEN_KEYS.every(key => left[key] === right[key])
}

function isActiveAttempt(contribution, turn, step) {
  return contribution !== null && contribution.turn === turn && contribution.step === step
}

function lastUsageChunk(stream) {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index--) {
    const record = stream[index]
    if (record?.type === 'chunk' && record.chunk?.type === 'usage' && isRecord(record.chunk.usage)) {
      return record.chunk.usage
    }
  }
  return undefined
}

function usageSample(event) {
  if (event.type === 'assistant/message') {
    if (isRecord(event.data?.usage)) return event.data.usage
    return lastUsageChunk(event.data?.stream)
  }
  if (event.type === 'assistant/attempt') return lastUsageChunk(event.data?.stream)
  return undefined
}

function contributionOf(state, event, sample, config) {
  const turn = event.data?.turn
  const step = event.data?.step
  const source = event.type === 'assistant/message' ? event.data?.message?.source : undefined
  const route = source === undefined ? state.route : routeOf(source?.provider, source?.model)
  const priced = priceUsage(sample, route?.provider ?? '', route?.model ?? '', event.time, config)
  const tokens = priced?.tokens ?? normalizeUsage(sample)
  const hasReportedTokens = sumUsageTokens(tokens) > 0
  return {
    turn,
    step,
    priced: priced !== null,
    costNanoUsd: priced?.costNanoUsd ?? 0,
    period: priced?.period ?? null,
    model: priced?.model ?? null,
    label: priced === null && hasReportedTokens
      ? encodeUnpricedLabel(route?.provider || 'unknown', route?.model || 'unknown')
      : null,
    tokens,
  }
}

/**
 * Encode the two route parts separately before joining them with `/`.
 * `encodeURIComponent` escapes a literal slash inside a provider or model id,
 * so `a/b` + `c` and `a` + `b/c` no longer share one warning key.
 */
function encodeUnpricedLabel(provider, model) {
  return `${encodeURIComponent(provider)}/${encodeURIComponent(model)}`
}

function decodeUnpricedLabel(label) {
  const separator = label.indexOf('/')
  if (separator === -1) return label
  try {
    return `${decodeURIComponent(label.slice(0, separator))}/${decodeURIComponent(label.slice(separator + 1))}`
  } catch {
    return label
  }
}

function sameContribution(left, right) {
  return left.priced === right.priced
    && left.costNanoUsd === right.costNanoUsd
    && left.period === right.period
    && left.model === right.model
    && left.label === right.label
    && sameTokenTotals(left.tokens, right.tokens)
}

/**
 * Add (direction 1) or remove (direction -1) one contribution from a mutable
 * aggregate draft. Unpriced attempts are counted by route label so removing
 * one never leaves a stale model warning behind. Only the first
 * MAX_UNPRICED_MODELS distinct labels are named; the rest share one counter
 * so a session with many unknown routes cannot grow its state without bound.
 */
function adjustAggregate(aggregate, contribution, direction) {
  if (contribution.priced) {
    aggregate.costNanoUsd += direction * contribution.costNanoUsd
    aggregate.pricedAttempts += direction
    for (const key of TOKEN_KEYS) aggregate.tokens[key] += direction * contribution.tokens[key]
    return
  }
  const { label } = contribution
  if (label === null) return
  const existing = aggregate.unpricedAttemptsByLabel[label]
  if (direction > 0) {
    if (existing !== undefined) aggregate.unpricedAttemptsByLabel[label] = existing + 1
    else if (Object.keys(aggregate.unpricedAttemptsByLabel).length < MAX_UNPRICED_MODELS) {
      aggregate.unpricedAttemptsByLabel[label] = 1
    } else aggregate.unpricedOtherAttempts += 1
    return
  }
  if (existing !== undefined) {
    if (existing === 1) delete aggregate.unpricedAttemptsByLabel[label]
    else aggregate.unpricedAttemptsByLabel[label] = existing - 1
  } else if (aggregate.unpricedOtherAttempts > 0) {
    aggregate.unpricedOtherAttempts -= 1
  }
}

/**
 * Pure transition. Unrelated events return the very same state reference.
 * @param state current fold state.
 * @param event durable session event.
 * @param config normalized wallet config.
 */
export function foldSessionWallet(state, event, config) {
  if (event?.type === 'request/header') {
    const nextRoute = routeOf(event.data?.header?.config?.provider, event.data?.header?.config?.model)
    return sameRoute(state.route, nextRoute) ? state : { ...state, route: nextRoute }
  }
  if (event?.type === 'llm/retry-started') {
    return isActiveAttempt(state.last, event.data?.turn, event.data?.step)
      ? { ...state, last: null }
      : state
  }
  if (event?.type !== 'assistant/message' && event?.type !== 'assistant/attempt') return state
  const sample = usageSample(event)
  if (sample === undefined) return state
  if (!isNonNegativeInteger(event.data?.turn) || !isNonNegativeInteger(event.data?.step)) return state

  const contribution = contributionOf(state, event, sample, config)
  const { turn, step } = contribution
  const previous = isActiveAttempt(state.last, turn, step) ? state.last : null
  if (previous !== null && sameContribution(previous, contribution)) return state

  const aggregate = {
    costNanoUsd: state.costNanoUsd,
    pricedAttempts: state.pricedAttempts,
    unpricedAttemptsByLabel: { ...state.unpricedAttemptsByLabel },
    unpricedOtherAttempts: state.unpricedOtherAttempts,
    tokens: { ...state.tokens },
  }
  if (previous !== null) adjustAggregate(aggregate, previous, -1)
  adjustAggregate(aggregate, contribution, 1)
  return { ...state, ...aggregate, last: contribution }
}

function validRoute(value) {
  return value === null || (isRecord(value)
    && typeof value.provider === 'string' && value.provider.length > 0
    && typeof value.model === 'string')
}

function validContribution(value) {
  if (value === null) return true
  if (!isRecord(value) || !isNonNegativeInteger(value.turn) || !isNonNegativeInteger(value.step)
    || typeof value.priced !== 'boolean' || !isNonNegativeInteger(value.costNanoUsd)
    || !isTokenTotals(value.tokens)) {
    return false
  }
  if (value.priced) {
    return value.costNanoUsd >= 0 && (value.period === 'peak' || value.period === 'offPeak')
      && typeof value.model === 'string' && value.model.length > 0 && value.label === null
  }
  const reportedTokens = sumUsageTokens(value.tokens)
  return value.costNanoUsd === 0 && value.period === null && value.model === null
    && (value.label === null
      ? reportedTokens === 0
      : typeof value.label === 'string' && value.label.length > 0 && reportedTokens > 0)
}

function validState(value) {
  if (!isRecord(value) || !isNonNegativeInteger(value.costNanoUsd)
    || !isNonNegativeInteger(value.pricedAttempts) || !isTokenTotals(value.tokens)
    || !isRecord(value.unpricedAttemptsByLabel) || !isNonNegativeInteger(value.unpricedOtherAttempts)
    || !validContribution(value.last) || !validRoute(value.route)) {
    return false
  }
  const entries = Object.entries(value.unpricedAttemptsByLabel)
  return entries.length <= MAX_UNPRICED_MODELS && entries.every(([label, count]) => (
    label.length > 0 && isNonNegativeInteger(count) && count > 0
  ))
}

function validView(value) {
  if (!isRecord(value) || !isNonNegativeInteger(value.refreshMs)
    || !isCalendarDate(value.ratesCheckedOn)
    || !isNonNegativeInteger(value.estimatedCostNanoUsd) || !isNonNegativeInteger(value.pricedAttempts)
    || !isNonNegativeInteger(value.unpricedAttempts) || !Array.isArray(value.unpricedModels)
    || typeof value.unpricedModelsTruncated !== 'boolean'
    || value.unpricedModels.some(model => typeof model !== 'string' || model.length === 0)) {
    return false
  }
  if (value.unpricedModels.length > MAX_UNPRICED_MODELS) return false
  if (value.unpricedAttempts === 0 && (value.unpricedModels.length > 0 || value.unpricedModelsTruncated)) return false
  if (value.unpricedAttempts > 0 && value.unpricedModels.length === 0 && !value.unpricedModelsTruncated) return false
  if (new Set(value.unpricedModels).size !== value.unpricedModels.length) return false
  return TOKEN_KEYS.every(key => isNonNegativeInteger(value[key]))
}

const stateSchema = Object.freeze({
  parse(value) {
    if (!validState(value)) throw new TypeError('sessionWallet projection state is invalid')
    return value
  },
})

const viewSchema = Object.freeze({
  parse(value) {
    if (!validView(value)) throw new TypeError('sessionWallet projection view is invalid')
    return value
  },
})

/** Build the definition registered on the host projection registry. */
export function createSessionWalletProjection(config) {
  const viewCache = new Map()

  /**
   * The registry publishes a change only when the wire view's identity
   * changes. Reuse one frozen object for equal visible content so internal
   * state changes (route switches, clearing a `last` slot on retry) do not
   * wake subscribed clients. The cache is content-addressed and bounded.
   */
  function view(state) {
    const labels = Object.keys(state.unpricedAttemptsByLabel)
    const unpricedModels = [...new Set(labels.map(decodeUnpricedLabel))]
    const unpricedAttempts = labels.reduce((total, label) => total + state.unpricedAttemptsByLabel[label], 0)
      + state.unpricedOtherAttempts
    const cacheKey = JSON.stringify([
      config.refreshMs, config.ratesCheckedOn, state.costNanoUsd, state.pricedAttempts,
      unpricedAttempts, unpricedModels, state.unpricedOtherAttempts,
      state.tokens.uncachedInputTokens, state.tokens.cacheReadTokens,
      state.tokens.cacheWriteTokens, state.tokens.outputTokens,
    ])
    const cached = viewCache.get(cacheKey)
    if (cached !== undefined) return cached
    const created = Object.freeze({
      refreshMs: config.refreshMs,
      ratesCheckedOn: config.ratesCheckedOn,
      estimatedCostNanoUsd: state.costNanoUsd,
      pricedAttempts: state.pricedAttempts,
      unpricedAttempts,
      unpricedModels: Object.freeze(unpricedModels),
      unpricedModelsTruncated: state.unpricedOtherAttempts > 0,
      uncachedInputTokens: state.tokens.uncachedInputTokens,
      cacheReadTokens: state.tokens.cacheReadTokens,
      cacheWriteTokens: state.tokens.cacheWriteTokens,
      outputTokens: state.tokens.outputTokens,
    })
    viewCache.set(cacheKey, created)
    if (viewCache.size > VIEW_CACHE_LIMIT) viewCache.delete(viewCache.keys().next().value)
    return created
  }

  return {
    key: PROJECTION_KEY,
    stateVersion: walletStateVersion(config),
    stateSchema,
    init: initSessionWalletState,
    apply: (state, event) => foldSessionWallet(state, event, config),
    wire: {
      viewSchema,
      view,
      summary: false,
    },
  }
}
