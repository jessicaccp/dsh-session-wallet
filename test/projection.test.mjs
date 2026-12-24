import test from 'node:test'
import assert from 'node:assert/strict'
import { NANO_PER_USD, normalizeWalletConfig } from '../src/host/pricing.js'
import {
  MAX_UNPRICED_MODELS, createSessionWalletProjection, foldSessionWallet, initSessionWalletState, walletStateVersion,
} from '../src/host/projection.js'

const config = normalizeWalletConfig()
const usd = amount => Math.round(amount * NANO_PER_USD)
const offPeakTime = Date.parse('2026-12-23T22:00:00.000Z')
const peakTime = Date.parse('2026-12-24T02:00:00.000Z')

function messageEvent(turn, step, usage, time = offPeakTime, provider = 'deepseek-account', model = 'deepseek-flash') {
  return {
    type: 'assistant/message', time,
    data: { turn, step, message: { source: { kind: 'model', provider, model } }, usage, stream: [] },
  }
}

function attemptEvent(turn, step, usage, time = offPeakTime) {
  return {
    type: 'assistant/attempt', time,
    data: { turn, step, stream: [{ type: 'chunk', time, chunk: { type: 'usage', usage } }] },
  }
}

function view(state) {
  const definition = createSessionWalletProjection(config)
  return definition.wire.viewSchema.parse(definition.wire.view(state))
}

test('empty state shows zero spend and the configured poll interval', () => {
  assert.deepEqual(view(initSessionWalletState()), {
    refreshMs: 30_000,
    ratesCheckedOn: '2026-12-23',
    estimatedCostNanoUsd: 0,
    pricedAttempts: 0,
    unpricedAttempts: 0,
    unpricedModels: [],
    unpricedModelsTruncated: false,
    uncachedInputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
  })
})

test('unrelated events keep the state reference', () => {
  const initial = initSessionWalletState()
  for (const event of [
    { type: 'turn/start', time: offPeakTime, data: { turn: 1 } },
    { type: 'user/message', time: offPeakTime, data: {} },
    { type: 'tool/result', time: offPeakTime, data: {} },
    { type: 'assistant/message', time: offPeakTime, data: { turn: 1, step: 1, message: { source: { provider: 'deepseek-account', model: 'deepseek-flash' } }, stream: [] } },
  ]) {
    assert.equal(foldSessionWallet(initial, event, config), initial)
  }
})

test('prices an assistant message by its own route and settlement time', () => {
  const usage = { inputTokens: 1_200_000, cacheReadTokens: 800_000, outputTokens: 50_000 }
  const state = foldSessionWallet(initSessionWalletState(), messageEvent(1, 1, usage, offPeakTime), config)
  // 1.2M * 0.15 + 0.8M * 0.003 + 0.05M * 0.6 = 0.18 + 0.0024 + 0.03 = 0.2124 USD
  assert.equal(state.costNanoUsd, usd(0.2124))
  const out = view(state)
  assert.equal(out.estimatedCostNanoUsd, usd(0.2124))
  assert.equal(out.pricedAttempts, 1)
  assert.equal(out.unpricedAttempts, 0)
  assert.equal(out.uncachedInputTokens, 1_200_000)
  assert.equal(out.cacheReadTokens, 800_000)
  assert.equal(out.outputTokens, 50_000)
})

test('accumulates across steps and mixes peak and off-peak rates', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1_000_000 }, offPeakTime), config)
  state = foldSessionWallet(state, messageEvent(1, 2, { inputTokens: 1_000_000 }, peakTime), config)
  state = foldSessionWallet(state, messageEvent(1, 3, { inputTokens: 1_000_000, outputTokens: 1_000_000 }, offPeakTime), config)
  assert.equal(state.costNanoUsd, usd(0.15 + 0.3 + 0.15 + 0.6))
  assert.equal(state.pricedAttempts, 3)
})

test('models can change within one session without repricing earlier turns', () => {
  let state = initSessionWalletState()
  const header = (provider, model) => ({
    type: 'request/header', time: offPeakTime, data: { header: { config: { provider, model } }, reason: 'change' },
  })
  state = foldSessionWallet(state, header('deepseek-account', 'deepseek-flash'), config)
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1_000_000 }, offPeakTime), config)
  state = foldSessionWallet(state, header('deepseek-account', 'deepseek-v4-pro'), config)
  state = foldSessionWallet(state, messageEvent(2, 1, { inputTokens: 1_000_000 }, offPeakTime, 'deepseek-account', 'deepseek-v4-pro'), config)
  assert.equal(state.costNanoUsd, usd(0.15 + 0.66))
  assert.equal(state.route.model, 'deepseek-v4-pro')
  // A retry attempt has no source of its own and inherits the latest request header.
  state = foldSessionWallet(state, attemptEvent(2, 2, { outputTokens: 1_000_000 }), config)
  assert.equal(state.pricedAttempts, 3)
  assert.equal(state.costNanoUsd, usd(0.15 + 0.66 + 1.98))
})

test('failed attempts with embedded usage are billed; retry adds rather than replaces', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, {
    type: 'request/header', time: offPeakTime,
    data: { header: { config: { provider: 'deepseek-account', model: 'deepseek-flash' } }, reason: 'initial' },
  }, config)
  const failedUsage = { inputTokens: 1_000_000, outputTokens: 100_000 }
  state = foldSessionWallet(state, attemptEvent(1, 1, failedUsage), config)
  assert.equal(state.costNanoUsd, usd(0.15 + 0.06))
  assert.equal(state.pricedAttempts, 1)
  // A failed attempt with no retry remains counted.
  const beforeRetry = state
  assert.equal(foldSessionWallet(beforeRetry, { type: 'turn/end', time: offPeakTime, data: { turn: 1, reason: { kind: 'error' } } }, config), beforeRetry)

  // With an explicit retry, the previous attempt stays in the totals and the successful one is added.
  state = foldSessionWallet(state, { type: 'llm/retry-started', time: offPeakTime, data: { retryId: 'r', turn: 1, step: 1, retry: 1 } }, config)
  assert.equal(state.last, null)
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1_000_000, outputTokens: 200_000 }, peakTime), config)
  assert.equal(state.pricedAttempts, 2)
  assert.equal(state.costNanoUsd, usd(0.15 + 0.06 + 0.3 + 0.24))

  // retry-started for a different step does not close the active replacement slot.
  const mid = foldSessionWallet(state, messageEvent(2, 1, { inputTokens: 10 }, offPeakTime), config)
  assert.equal(foldSessionWallet(mid, { type: 'llm/retry-started', time: offPeakTime, data: { turn: 1, step: 1, retry: 2 } }, config), mid)
})

test('a later usage sample in the same attempt replaces the earlier sample', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1_000_000, outputTokens: 100_000 }), config)
  const firstCost = usd(0.15 + 0.06)
  assert.equal(state.costNanoUsd, firstCost)
  assert.equal(foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1_000_000, outputTokens: 100_000 }), config), state)

  // A final message in the same turn/step replaces a partial usage sample without double counting.
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1_000_000, outputTokens: 500_000 }), config)
  assert.equal(state.costNanoUsd, usd(0.15 + 0.3))
  assert.equal(state.pricedAttempts, 1)
  assert.equal(state.tokens.outputTokens, 500_000)

  // The same replacement rule applies when the final sample has a different price/model.
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1_000_000, outputTokens: 500_000 }, peakTime, 'deepseek-account', 'deepseek-v4-pro'), config)
  assert.equal(state.costNanoUsd, usd(1.32 + 1.98))
  assert.equal(state.pricedAttempts, 1)
})

test('an explicit message usage wins over an embedded stream sample', () => {
  const event = messageEvent(1, 1, { inputTokens: 1_000_000 }, offPeakTime)
  event.data.stream = [{ type: 'chunk', time: offPeakTime, chunk: { type: 'usage', usage: { inputTokens: 9_000_000 } } }]
  const state = foldSessionWallet(initSessionWalletState(), event, config)
  assert.equal(state.costNanoUsd, usd(0.15))
})

test('unknown rates are excluded and reported instead of guessed', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1000 }, offPeakTime, 'other', 'mystery'), config)
  state = foldSessionWallet(state, messageEvent(1, 2, { inputTokens: 1000 }, offPeakTime), config)
  state = foldSessionWallet(state, messageEvent(1, 3, { inputTokens: 1000 }, offPeakTime, 'deepseek-account', 'brand-new-model'), config)
  const out = view(state)
  assert.equal(out.pricedAttempts, 1)
  assert.equal(out.unpricedAttempts, 2)
  assert.deepEqual(out.unpricedModels, ['other/mystery', 'deepseek-account/brand-new-model'])
  assert.equal(out.estimatedCostNanoUsd, usd(0.00015))
  // Only priced attempts contribute tokens to the displayed estimate breakdown.
  assert.equal(out.uncachedInputTokens, 1000)
})

test('zero-token unpriced attempts do not raise a misleading rate warning', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 0, outputTokens: 0 }, offPeakTime, 'other', 'mystery'), config)
  const out = view(state)
  assert.equal(out.unpricedAttempts, 0)
  assert.deepEqual(out.unpricedModels, [])
  assert.equal(out.estimatedCostNanoUsd, 0)
})

test('replacing an unpriced sample with a priced one removes the warning count', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1000 }, offPeakTime, 'other', 'mystery'), config)
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1000 }, offPeakTime), config)
  const out = view(state)
  assert.equal(out.unpricedAttempts, 0)
  assert.equal(out.pricedAttempts, 1)
  assert.deepEqual(out.unpricedModels, [])
  assert.equal(out.uncachedInputTokens, 1000)
  assert.equal(out.estimatedCostNanoUsd, usd(0.00015))
})

test('checkpoint validators accept live state and reject malformed rows', () => {
  const definition = createSessionWalletProjection(config)
  const state = foldSessionWallet(initSessionWalletState(), messageEvent(1, 1, { inputTokens: 10 }), config)
  assert.equal(definition.stateSchema.parse(structuredClone(state)).costNanoUsd, state.costNanoUsd)
  assert.throws(() => definition.stateSchema.parse({ ...state, costNanoUsd: -1 }), /invalid/)
  assert.throws(() => definition.stateSchema.parse(null), /invalid/)
  assert.equal(definition.wire.viewSchema.parse(definition.wire.view(state)).estimatedCostNanoUsd, state.costNanoUsd)
  assert.throws(() => definition.wire.viewSchema.parse({ estimatedCostNanoUsd: 'free' }), /invalid/)
  assert.equal(definition.key, 'sessionWallet')
  assert.equal(definition.wire.summary, false)
  assert.equal(definition.stateVersion, walletStateVersion(config))
  assert.ok(Number.isSafeInteger(definition.stateVersion) && definition.stateVersion >= 0)
})

test('checkpoint state version tracks effective pricing config but not refresh cadence', () => {
  const base = createSessionWalletProjection(config).stateVersion
  assert.equal(createSessionWalletProjection(normalizeWalletConfig()).stateVersion, base)
  assert.equal(createSessionWalletProjection(normalizeWalletConfig({ refreshMs: 60_000 })).stateVersion, base)
  assert.equal(createSessionWalletProjection(normalizeWalletConfig({ refreshMs: 0 })).stateVersion, base)

  const changedConfigs = [
    { holidays: ['2026-12-24'] },
    { peakWindowsUtc: [[2, 5]] },
    { providers: ['deepseek-account'] },
    { models: { 'deepseek-flash': { peak: { cacheHit: 0.006, cacheMiss: 0.31, output: 1.2 } } } },
    { models: { 'deepseek-flash': null } },
  ]
  for (const raw of changedConfigs) {
    const version = createSessionWalletProjection(normalizeWalletConfig(raw)).stateVersion
    assert.notEqual(version, base)
    assert.ok(Number.isSafeInteger(version) && version >= 0)
  }
})

test('wire view keeps identity when a state change leaves every visible value equal', () => {
  const definition = createSessionWalletProjection(config)
  let state = foldSessionWallet(initSessionWalletState(), messageEvent(1, 1, { inputTokens: 10 }), config)
  const initial = definition.wire.view(state)
  assert.equal(definition.wire.view(state), initial)

  const routeChanged = foldSessionWallet(state, {
    type: 'request/header', time: offPeakTime,
    data: { header: { config: { provider: 'deepseek-account', model: 'deepseek-v4-pro' } }, reason: 'change' },
  }, config)
  assert.notEqual(routeChanged, state)
  assert.equal(definition.wire.view(routeChanged), initial)

  const retried = foldSessionWallet(routeChanged, {
    type: 'llm/retry-started', time: offPeakTime, data: { retryId: 'r', turn: 1, step: 1, retry: 1 },
  }, config)
  assert.equal(retried.last, null)
  assert.equal(definition.wire.view(retried), initial)

  const changed = foldSessionWallet(retried, messageEvent(2, 1, { inputTokens: 20 }), config)
  assert.notEqual(definition.wire.view(changed), initial)
})

test('unpriced model names are capped while every unpriced attempt stays counted', () => {
  const definition = createSessionWalletProjection(config)
  const overflow = 8
  const total = MAX_UNPRICED_MODELS + overflow
  let state = initSessionWalletState()
  for (let index = 0; index < total; index++) {
    state = foldSessionWallet(state, messageEvent(1, index + 1, { inputTokens: 10 }, offPeakTime, 'other', `model-${index}`), config)
  }
  assert.equal(Object.keys(state.unpricedAttemptsByLabel).length, MAX_UNPRICED_MODELS)
  assert.equal(state.unpricedOtherAttempts, overflow)
  const out = view(state)
  assert.equal(out.unpricedAttempts, total)
  assert.equal(out.unpricedModels.length, MAX_UNPRICED_MODELS)
  assert.equal(out.unpricedModelsTruncated, true)

  // Replacing the latest overflow attempt decrements only the overflow count.
  state = foldSessionWallet(state, messageEvent(1, total, { inputTokens: 10 }, offPeakTime), config)
  assert.equal(state.unpricedOtherAttempts, overflow - 1)
  const replaced = view(state)
  assert.equal(replaced.unpricedAttempts, total - 1)
  assert.equal(replaced.unpricedModelsTruncated, true)
  assert.throws(() => definition.stateSchema.parse({ ...state, unpricedOtherAttempts: -1 }), /invalid/)
})

test('unpriced route keys stay distinct when a provider or model id contains a slash', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 10 }, offPeakTime, 'a/b', 'c'), config)
  state = foldSessionWallet(state, messageEvent(2, 1, { inputTokens: 10 }, offPeakTime, 'a', 'b/c'), config)
  assert.equal(Object.keys(state.unpricedAttemptsByLabel).length, 2)
  const out = view(state)
  assert.equal(out.unpricedAttempts, 2)
  assert.deepEqual(out.unpricedModels, ['a/b/c'])
})

test('usage events without a valid turn and step are ignored instead of corrupting the fold', () => {
  const initial = initSessionWalletState()
  const badEvents = [
    {
      type: 'assistant/message', time: offPeakTime,
      data: { usage: { inputTokens: 10 }, message: { source: { provider: 'deepseek-account', model: 'deepseek-flash' } }, stream: [] },
    },
    {
      type: 'assistant/message', time: offPeakTime,
      data: { turn: -1, step: 0, usage: { inputTokens: 10 }, message: { source: { provider: 'deepseek-account', model: 'deepseek-flash' } }, stream: [] },
    },
    {
      type: 'assistant/attempt', time: offPeakTime,
      data: { turn: 0, step: 1.5, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 10 } } }] },
    },
  ]
  for (const event of badEvents) assert.equal(foldSessionWallet(initial, event, config), initial)
})

test('random malformed event streams never escape the projection schemas', () => {
  let seed = 123456789
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const pick = values => values[Math.floor(random() * values.length)]
  const counts = [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 1, 1.5, 1e9, Number.MAX_SAFE_INTEGER, 1e300]
  const routes = ['deepseek-account', 'deepseek-official', 'other', undefined, null, '']
  const models = ['deepseek-flash', 'deepseek-v4-pro', 'unknown-model', undefined, null, '']
  const definition = createSessionWalletProjection(config)
  let state = initSessionWalletState()
  for (let index = 0; index < 2_000; index++) {
    const type = pick(['assistant/message', 'assistant/attempt', 'request/header', 'llm/retry-started', 'turn/start', 'tool/result'])
    const usage = {
      inputTokens: pick(counts), cacheReadTokens: pick(counts),
      cacheWriteTokens: pick(counts), outputTokens: pick(counts),
    }
    const data = {
      turn: pick([0, 1, 2, undefined, null, -1, 1.5]),
      step: pick([0, 1, undefined, null, -1, 1.5]),
    }
    if (type === 'assistant/message') {
      data.usage = random() < 0.2 ? pick([null, undefined, 'x', []]) : usage
      data.message = { source: random() < 0.1 ? undefined : { provider: pick(routes), model: pick(models) } }
      data.stream = random() < 0.3 ? [{ type: 'chunk', chunk: { type: 'usage', usage } }] : []
    }
    if (type === 'assistant/attempt') {
      data.stream = random() < 0.3 ? pick([null, undefined, 'x']) : [{ type: 'chunk', chunk: { type: 'usage', usage } }]
    }
    if (type === 'request/header') {
      data.header = random() < 0.2 ? undefined : { config: { provider: pick(routes), model: pick(models) } }
    }
    const event = {
      type,
      time: pick([offPeakTime, undefined, null, Number.NaN, 'x']),
      data: random() < 0.1 ? undefined : data,
    }
    state = foldSessionWallet(state, event, config)
    definition.stateSchema.parse(state)
    definition.wire.viewSchema.parse(definition.wire.view(state))
  }
  assert.ok(Number.isInteger(state.costNanoUsd) && state.costNanoUsd >= 0)
})

test('removing one unpriced sample drops only its model from the warning', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 1000 }, offPeakTime, 'other', 'model-b'), config)
  state = foldSessionWallet(state, messageEvent(1, 2, { inputTokens: 1000 }, offPeakTime, 'other', 'model-a'), config)
  state = foldSessionWallet(state, messageEvent(1, 2, { inputTokens: 1000 }, offPeakTime), config)
  let out = view(state)
  assert.equal(out.unpricedAttempts, 1)
  assert.deepEqual(out.unpricedModels, ['other/model-b'])

  // Adding another unpriced route must not resurrect the removed model-a.
  state = foldSessionWallet(state, messageEvent(1, 3, { inputTokens: 1000 }, offPeakTime, 'other', 'model-c'), config)
  out = view(state)
  assert.equal(out.unpricedAttempts, 2)
  assert.deepEqual(out.unpricedModels, ['other/model-b', 'other/model-c'])
  assert.deepEqual(state.unpricedAttemptsByLabel, { 'other/model-b': 1, 'other/model-c': 1 })
})

test('identical unpriced attempts on different steps accumulate counts', () => {
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 10 }, offPeakTime, 'other', 'model-a'), config)
  state = foldSessionWallet(state, messageEvent(1, 2, { inputTokens: 20 }, offPeakTime, 'other', 'model-a'), config)
  assert.deepEqual(state.unpricedAttemptsByLabel, { 'other/model-a': 2 })
  // Replacing the second attempt removes only one occurrence.
  state = foldSessionWallet(state, messageEvent(1, 2, { inputTokens: 20 }, offPeakTime), config)
  assert.deepEqual(state.unpricedAttemptsByLabel, { 'other/model-a': 1 })
  const out = view(state)
  assert.equal(out.unpricedAttempts, 1)
  assert.deepEqual(out.unpricedModels, ['other/model-a'])
})

test('checkpoint validation rejects partial active samples and incomplete views', () => {
  const definition = createSessionWalletProjection(config)
  let state = initSessionWalletState()
  state = foldSessionWallet(state, messageEvent(1, 1, { inputTokens: 10 }), config)
  const partialLast = { ...state, last: { turn: 1, step: 1, priced: false, label: 'other/model-a' } }
  assert.throws(() => definition.stateSchema.parse(partialLast), /invalid/)
  assert.throws(() => definition.stateSchema.parse({ ...state, route: { provider: '', model: 'x' } }), /invalid/)
  assert.throws(() => definition.stateSchema.parse({ ...state, tokens: { uncachedInputTokens: 1 } }), /invalid/)
  assert.throws(() => definition.stateSchema.parse({ ...state, unpricedAttemptsByLabel: { 'other/a': 0 } }), /invalid/)
  assert.throws(() => definition.stateSchema.parse({ ...state, last: { ...state.last, priced: true, period: null } }), /invalid/)
  assert.throws(() => definition.wire.viewSchema.parse({ estimatedCostNanoUsd: 0 }), /invalid/)
  assert.throws(() => definition.wire.viewSchema.parse({ ...definition.wire.view(state), unpricedAttempts: 1, unpricedModels: [] }), /invalid/)
  assert.throws(() => definition.wire.viewSchema.parse({ ...definition.wire.view(state), ratesCheckedOn: '2026-02-30' }), /invalid/)
  assert.throws(() => definition.wire.viewSchema.parse({ ...definition.wire.view(state), unpricedModelsTruncated: 'yes' }), /invalid/)
  assert.throws(() => definition.stateSchema.parse({ ...state, unpricedOtherAttempts: undefined }), /invalid/)
  assert.doesNotThrow(() => definition.stateSchema.parse(structuredClone(state)))
})
