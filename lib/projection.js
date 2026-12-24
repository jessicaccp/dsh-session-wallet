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
  TOKEN_KEYS, normalizeUsage, priceUsage, sumUsageTokens, walletPricingConfigKey,
} from './pricing.js'

export const PROJECTION_KEY = 'sessionWallet'
/** Bump when the persisted state shape or its fold semantics change. */
export const STATE_SCHEMA_VERSION = 3

/**
 * The checkpoint cache only compares `stateVersion` when it decides whether a
 * stored state is usable. A constant version would let a cached cost computed
 * with old rates, windows, holidays or providers survive a config change, so
 * the version is derived from the schema and the effective pricing config.
 * The 52-bit digest stays a non-negative safe integer, as the registry
 * requires. `refreshMs` is not part of the key: it never affects cost.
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
  return Number.isSafeInteger(value) && value >= 0
}

function isTokenTotals(value) {
  return isRecord(value) && TOKEN_KEYS.every(key => isNonNegativeInteger(value[key]))
}

/** State for an empty session; plain JSON so the registry can checkpoint it. */
export function initSessionWalletState() {
  return {
    costNanos: 0,
    pricedAttempts: 0,
    unpricedByModel: {},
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
    costNanos: priced?.costNanos ?? 0,
    period: priced?.period ?? null,
    model: priced?.model ?? null,
    label: priced === null && hasReportedTokens ? `${route?.provider || 'unknown'}/${route?.model || 'unknown'}` : null,
    tokens,
  }
}

function sameContribution(left, right) {
  return left.priced === right.priced
    && left.costNanos === right.costNanos
    && left.period === right.period
    && left.model === right.model
    && left.label === right.label
    && sameTokenTotals(left.tokens, right.tokens)
}

/**
 * Add (direction 1) or remove (direction -1) one contribution from a mutable
 * aggregate draft. Unpriced attempts are counted by route label so removing
 * one never leaves a stale model warning behind.
 */
function adjustAggregate(aggregate, contribution, direction) {
  if (contribution.priced) {
    aggregate.costNanos += direction * contribution.costNanos
    aggregate.pricedAttempts += direction
    for (const key of TOKEN_KEYS) aggregate.tokens[key] += direction * contribution.tokens[key]
    return
  }
  const { label } = contribution
  if (label === null) return
  const count = (aggregate.unpricedByModel[label] ?? 0) + direction
  if (count > 0) aggregate.unpricedByModel[label] = count
  else delete aggregate.unpricedByModel[label]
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

  const contribution = contributionOf(state, event, sample, config)
  const { turn, step } = contribution
  const previous = isActiveAttempt(state.last, turn, step) ? state.last : null
  if (previous !== null && sameContribution(previous, contribution)) return state

  const aggregate = {
    costNanos: state.costNanos,
    pricedAttempts: state.pricedAttempts,
    unpricedByModel: { ...state.unpricedByModel },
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
    || typeof value.priced !== 'boolean' || !isNonNegativeInteger(value.costNanos)
    || !isTokenTotals(value.tokens)) {
    return false
  }
  if (value.priced) {
    return value.costNanos >= 0 && (value.period === 'peak' || value.period === 'offPeak')
      && typeof value.model === 'string' && value.model.length > 0 && value.label === null
  }
  const reportedTokens = sumUsageTokens(value.tokens)
  return value.costNanos === 0 && value.period === null && value.model === null
    && (value.label === null
      ? reportedTokens === 0
      : typeof value.label === 'string' && value.label.length > 0 && reportedTokens > 0)
}

function validState(value) {
  if (!isRecord(value) || !isNonNegativeInteger(value.costNanos)
    || !isNonNegativeInteger(value.pricedAttempts) || !isTokenTotals(value.tokens)
    || !isRecord(value.unpricedByModel) || !validContribution(value.last) || !validRoute(value.route)) {
    return false
  }
  return Object.entries(value.unpricedByModel).every(([label, count]) => (
    label.length > 0 && isNonNegativeInteger(count) && count > 0
  ))
}

function validView(value) {
  if (!isRecord(value) || !isNonNegativeInteger(value.refreshMs)
    || !isNonNegativeInteger(value.estimatedCostNanos) || !isNonNegativeInteger(value.pricedAttempts)
    || !isNonNegativeInteger(value.unpricedAttempts) || !Array.isArray(value.unpricedModels)
    || value.unpricedModels.some(model => typeof model !== 'string' || model.length === 0)) {
    return false
  }
  if ((value.unpricedAttempts === 0) !== (value.unpricedModels.length === 0)) return false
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
  return {
    key: PROJECTION_KEY,
    stateVersion: walletStateVersion(config),
    stateSchema,
    init: initSessionWalletState,
    apply: (state, event) => foldSessionWallet(state, event, config),
    wire: {
      viewSchema,
      view: (state) => {
        const unpricedModels = Object.keys(state.unpricedByModel)
        const unpricedAttempts = unpricedModels.reduce((total, label) => total + state.unpricedByModel[label], 0)
        return {
          refreshMs: config.refreshMs,
          estimatedCostNanos: state.costNanos,
          pricedAttempts: state.pricedAttempts,
          unpricedAttempts,
          unpricedModels,
          uncachedInputTokens: state.tokens.uncachedInputTokens,
          cacheReadTokens: state.tokens.cacheReadTokens,
          cacheWriteTokens: state.tokens.cacheWriteTokens,
          outputTokens: state.tokens.outputTokens,
        }
      },
      summary: false,
    },
  }
}
