/**
 * `sessionWallet` projection: a pure fold over durable provider-usage records.
 * It prices each billable attempt by its own route and the public DeepSeek
 * rate in effect at settlement, mirroring the token meter's replacement rules
 * for samples inside one attempt and for explicit retries.
 */

import { normalizeUsage, priceUsage } from './pricing.js'

export const PROJECTION_KEY = 'sessionWallet'
export const STATE_VERSION = 1

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function zeroTokens() {
  return { uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 }
}

/** State for an empty session; kept JSON-only for checkpointing. */
export function initSessionWalletState() {
  return {
    costNanos: 0,
    pricedAttempts: 0,
    unpricedAttempts: 0,
    unpricedModels: [],
    tokens: zeroTokens(),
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

function sameTokens(left, right) {
  return left.uncachedInputTokens === right.uncachedInputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
    && left.outputTokens === right.outputTokens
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

function sameContribution(left, right) {
  return left.priced === right.priced
    && left.costNanos === right.costNanos
    && left.period === right.period
    && left.model === right.model
    && left.label === right.label
    && sameTokens(left.tokens, right.tokens)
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
    return state.last !== null
      && state.last.turn === event.data?.turn
      && state.last.step === event.data?.step
      ? { ...state, last: null }
      : state
  }
  if (event?.type !== 'assistant/message' && event?.type !== 'assistant/attempt') return state
  const sample = usageSample(event)
  if (sample === undefined) return state

  const turn = event.data?.turn
  const step = event.data?.step
  const source = event.type === 'assistant/message' ? event.data?.message?.source : undefined
  const route = source === undefined ? state.route : routeOf(source?.provider, source?.model)
  const provider = route?.provider ?? ''
  const model = route?.model ?? ''
  const priced = priceUsage(sample, provider, model, event.time, config)
  const tokens = priced?.tokens ?? normalizeUsage(sample)
  const countedTokens = tokens.uncachedInputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens + tokens.outputTokens
  const contribution = {
    turn,
    step,
    priced: priced !== null,
    costNanos: priced?.costNanos ?? 0,
    period: priced?.period ?? null,
    model: priced?.model ?? null,
    label: priced === null && countedTokens > 0 ? `${route?.provider || 'unknown'}/${route?.model || 'unknown'}` : null,
    tokens,
  }

  const previous = state.last !== null && state.last.turn === turn && state.last.step === step ? state.last : null
  if (previous !== null && sameContribution(previous, contribution)) return state

  let costNanos = state.costNanos
  let pricedAttempts = state.pricedAttempts
  let unpricedAttempts = state.unpricedAttempts
  const totals = { ...state.tokens }
  const unpricedModels = [...state.unpricedModels]

  if (previous !== null) {
    if (previous.priced) {
      costNanos -= previous.costNanos
      pricedAttempts -= 1
      for (const key of Object.keys(totals)) totals[key] -= previous.tokens[key]
    } else if (previous.label !== null) {
      unpricedAttempts -= 1
    }
  }
  if (contribution.priced) {
    costNanos += contribution.costNanos
    pricedAttempts += 1
    for (const key of Object.keys(totals)) totals[key] += contribution.tokens[key]
  } else if (contribution.label !== null) {
    unpricedAttempts += 1
    if (!unpricedModels.includes(contribution.label)) unpricedModels.push(contribution.label)
  }

  return {
    ...state,
    costNanos,
    pricedAttempts,
    unpricedAttempts,
    unpricedModels,
    tokens: totals,
    last: contribution,
  }
}

function validState(value) {
  if (!isRecord(value) || !Number.isSafeInteger(value.costNanos) || value.costNanos < 0) return false
  if (!Number.isSafeInteger(value.pricedAttempts) || value.pricedAttempts < 0) return false
  if (!Number.isSafeInteger(value.unpricedAttempts) || value.unpricedAttempts < 0) return false
  if (!Array.isArray(value.unpricedModels) || value.unpricedModels.some(model => typeof model !== 'string')) return false
  if (!isRecord(value.tokens) || Object.keys(zeroTokens()).some(key => !Number.isSafeInteger(value.tokens[key]) || value.tokens[key] < 0)) return false
  if (!(value.last === null || isRecord(value.last))) return false
  if (!(value.route === null || isRecord(value.route))) return false
  return true
}

const stateSchema = Object.freeze({
  parse(value) {
    if (!validState(value)) throw new TypeError('sessionWallet projection state is invalid')
    return value
  },
})

const viewSchema = Object.freeze({
  parse(value) {
    if (!isRecord(value) || !Number.isSafeInteger(value.estimatedCostNanos) || value.estimatedCostNanos < 0) {
      throw new TypeError('sessionWallet projection view is invalid')
    }
    return value
  },
})

/** Build the definition registered on the host projection registry. */
export function createSessionWalletProjection(config) {
  return {
    key: PROJECTION_KEY,
    stateVersion: STATE_VERSION,
    stateSchema,
    init: initSessionWalletState,
    apply: (state, event) => foldSessionWallet(state, event, config),
    wire: {
      viewSchema,
      view: state => ({
        refreshMs: config.refreshMs,
        estimatedCostNanos: state.costNanos,
        pricedAttempts: state.pricedAttempts,
        unpricedAttempts: state.unpricedAttempts,
        unpricedModels: state.unpricedAttempts > 0 ? state.unpricedModels.slice() : [],
        uncachedInputTokens: state.tokens.uncachedInputTokens,
        cacheReadTokens: state.tokens.cacheReadTokens,
        cacheWriteTokens: state.tokens.cacheWriteTokens,
        outputTokens: state.tokens.outputTokens,
      }),
      summary: false,
    },
  }
}
