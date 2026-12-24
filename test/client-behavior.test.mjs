import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient } from './support/load-client.mjs'

const client = loadClient()
const {
  createBalanceStore, deriveBalanceView, deriveSpendView, formatEstimatedUsd,
  formatWalletList, isCompactWallet, normalizeWallets, slotFloors,
} = client.__test

const keyTranslate = key => key
const timestamp = Date.parse('2026-12-23T22:00:00.000Z')

function storeContext(getBalance, locale = 'pt') {
  return {
    remote: { account: { getBalance } },
    locale: { getSnapshot: () => ({ active: locale }) },
    get(name) { return name === 'remote' ? this.remote : undefined },
  }
}

test('estimated USD formatting is locale-aware, fixed-width and nonzero for tiny positives', () => {
  assert.equal(formatEstimatedUsd(0, 'en'), '$0.0000')
  assert.equal(formatEstimatedUsd(0, 'pt-BR'), 'US$0,0000')
  assert.equal(formatEstimatedUsd(123_450_000, 'en'), '$0.1235')
  assert.equal(formatEstimatedUsd(123_450_000, 'pt-BR'), 'US$0,1235')
  assert.equal(formatEstimatedUsd(1, 'en'), '$0.0001')
  assert.equal(formatEstimatedUsd(1, 'pt-BR'), 'US$0,0001')
})

test('wallet normalization filters invalid entries and formatting sums by currency', () => {
  const normalized = normalizeWallets([
    { currency: 'USD', balance: '10.20' },
    { currency: 'USD', balance: '0.50' },
    { currency: 'CNY', balance: '5' },
    { currency: 'EUR', balance: '8' },
    { currency: 'USD', balance: 'not-a-number' },
    null,
  ])
  assert.deepEqual(structuredClone(normalized), [
    { currency: 'USD', amount: 10.2 }, { currency: 'USD', amount: 0.5 }, { currency: 'CNY', amount: 5 },
  ])
  assert.equal(formatWalletList(normalized, 'pt-BR'), 'US$10,70 · ¥5,00')
  assert.equal(formatWalletList(normalizeWallets([{ currency: 'USD', balance: '0.005' }]), 'en'), '<$0.01')
  assert.equal(formatWalletList(normalizeWallets([{ currency: 'USD', balance: '-1.23' }]), 'en'), '-$1.23')
  assert.equal(formatWalletList(normalizeWallets([]), 'en'), null)
  assert.deepEqual(structuredClone(normalizeWallets(undefined)), [])
})

test('slot reserves match the formatted prefix width of each locale', () => {
  assert.deepEqual(structuredClone(slotFloors('en')), { balance: 6, spend: 8 })
  assert.deepEqual(structuredClone(slotFloors('pt-BR')), { balance: 8, spend: 10 })
  assert.deepEqual(structuredClone(slotFloors('es-ES')), { balance: 8, spend: 10 })
})

test('the compact wallet breakpoint covers narrow docks while leaving the full dock untouched', () => {
  // Measured in the DSH desktop window: the composer host is 1601px with the
  // sidebar closed and 361px with it open; 620px sits between the two layouts.
  assert.equal(isCompactWallet(759), false)
  assert.equal(isCompactWallet(361), true)
  assert.equal(isCompactWallet(620), false)
  assert.equal(isCompactWallet(619), true)
})

test('balance view derives all visible and accessible states', () => {
  const base = { topUpWallets: [{ currency: 'USD', amount: 10.2 }], bonusWallets: [], refreshing: false }
  const ready = deriveBalanceView({ ...base, status: 'ready', updatedAt: timestamp, error: null }, keyTranslate, 'pt-BR')
  assert.equal(ready.known, true)
  assert.equal(ready.displayText, 'US$10,20')
  assert.equal(ready.ariaValue, 'US$10,20')
  assert.equal(ready.statusMessage, null)
  assert.deepEqual(structuredClone(ready.currencies), ['USD'])
  assert.equal(ready.timeLabel, 'balance.updated')

  const stale = deriveBalanceView({ ...base, status: 'stale', updatedAt: timestamp, error: 'network' }, keyTranslate, 'pt-BR')
  assert.equal(stale.stale, true)
  assert.equal(stale.displayText, 'US$10,20')
  assert.equal(stale.statusMessage, 'balance.stale')
  assert.equal(stale.statusTone, 'warn')
  assert.equal(stale.ariaValue, 'US$10,20, balance.staleShort')

  const idle = deriveBalanceView({ ...base, topUpWallets: [], status: 'idle', updatedAt: 0, error: null }, keyTranslate, 'pt-BR')
  assert.equal(idle.known, false)
  assert.equal(idle.displayText, '…')
  assert.equal(idle.ariaValue, 'balance.loadingShort')
  assert.equal(idle.statusMessage, 'balance.loading')

  const empty = deriveBalanceView({ ...base, topUpWallets: [], status: 'empty', updatedAt: 0, error: null }, keyTranslate, 'pt-BR')
  assert.equal(empty.displayText, '—')
  assert.equal(empty.ariaValue, 'balance.unavailableShort')
  assert.equal(empty.statusMessage, 'balance.empty')

  const signedOut = deriveBalanceView({ ...base, topUpWallets: [], status: 'signedOut', updatedAt: 0, error: null }, keyTranslate, 'pt-BR')
  assert.equal(signedOut.statusMessage, 'balance.signedOut')
  assert.equal(signedOut.ariaValue, 'balance.signedOutShort')
})

test('spend view handles missing projection, priced usage and unpriced lower bounds', () => {
  const loading = deriveSpendView(undefined, keyTranslate, 'en')
  assert.equal(loading.known, false)
  assert.equal(loading.displayText, '…')
  assert.equal(loading.ariaValue, 'spend.loadingShort')
  assert.equal(loading.totalTokens, 0)

  const projection = {
    estimatedCostNanoUsd: 123_450_000,
    pricedAttempts: 2,
    unpricedAttempts: 0,
    unpricedModels: [],
    unpricedModelsTruncated: false,
    ratesCheckedOn: '2026-12-23',
    uncachedInputTokens: 100,
    cacheReadTokens: 200,
    cacheWriteTokens: 0,
    outputTokens: 50,
  }
  const priced = deriveSpendView(projection, keyTranslate, 'en')
  assert.equal(priced.displayText, '~$0.1235')
  assert.equal(priced.totalTokens, 350)
  assert.equal(priced.ariaValue, 'spend.about')

  const partial = deriveSpendView({ ...projection, unpricedAttempts: 1, unpricedModels: ['unknown/unknown', 'other/model'] }, keyTranslate, 'en')
  assert.equal(partial.displayText, '≥$0.1235')
  assert.equal(partial.ariaValue, 'spend.atLeast')
  assert.equal(partial.modelNames, 'spend.unknownModel, other/model')
  assert.equal(partial.rateNote, 'spend.ratesChecked')

  const capped = deriveSpendView({ ...projection, unpricedAttempts: 40, unpricedModels: ['other/model'], unpricedModelsTruncated: true }, keyTranslate, 'en')
  assert.equal(capped.modelNames, 'other/model, spend.moreModels')
  const onlyOther = deriveSpendView({ ...projection, unpricedAttempts: 4, unpricedModels: [], unpricedModelsTruncated: true }, keyTranslate, 'pt')
  assert.equal(onlyOther.modelNames, 'spend.moreModels')
  assert.equal(deriveSpendView(projection, keyTranslate, 'pt').rateNote, 'spend.ratesChecked')
})

test('balance store shares inflight reads, normalizes wallets and distinguishes stale from failed', async () => {
  const good = {
    ok: true,
    value: {
      status: 'ready',
      value: [{ currency: 'USD', balance: '10.20' }],
      bonusWallets: [{ currency: 'USD', balance: '1.30' }, { currency: 'EUR', balance: '8' }],
    },
  }
  let calls = 0
  let next = good
  const metadata = []
  const store = createBalanceStore(storeContext(async (clientMetadata) => {
    calls++
    metadata.push(clientMetadata)
    if (next instanceof Error) throw next
    return next
  }))
  let notifications = 0
  const unsubscribe = store.subscribe(() => { notifications++ })

  await Promise.all([store.refresh(), store.refresh()])
  assert.equal(calls, 1)
  assert.equal(metadata[0].locale, 'pt')
  assert.equal(metadata[0].version, 'unknown')
  assert.equal(typeof metadata[0].timezoneOffsetSeconds, 'number')
  assert.equal(store.getSnapshot().status, 'ready')
  assert.deepEqual(structuredClone(store.getSnapshot().topUpWallets), [{ currency: 'USD', amount: 10.2 }])
  assert.deepEqual(structuredClone(store.getSnapshot().bonusWallets), [{ currency: 'USD', amount: 1.3 }])
  assert.ok(store.getSnapshot().updatedAt > 0)
  assert.equal(notifications, 2)

  const lastUpdated = store.getSnapshot().updatedAt
  next = new Error('offline')
  await store.refresh()
  assert.equal(store.getSnapshot().status, 'stale')
  assert.equal(store.getSnapshot().error, 'network')
  assert.equal(store.getSnapshot().updatedAt, lastUpdated)
  assert.equal(store.getSnapshot().topUpWallets.length, 1)

  next = { ok: true, value: null }
  await store.refresh()
  assert.equal(store.getSnapshot().status, 'signedOut')
  assert.deepEqual(structuredClone(store.getSnapshot().topUpWallets), [])
  assert.equal(store.getSnapshot().updatedAt, 0)
  unsubscribe()
  store.dispose()
})

test('empty, failed and unsupported balance reads never claim to show a stale value', async () => {
  let next = { ok: true, value: { status: 'ready', value: [], bonusWallets: [{ currency: 'EUR', balance: '1' }] } }
  const store = createBalanceStore(storeContext(async () => {
    if (next instanceof Error) throw next
    return next
  }))
  await store.refresh()
  assert.equal(store.getSnapshot().status, 'empty')
  assert.equal(store.getSnapshot().updatedAt, 0)
  next = new Error('offline')
  await store.refresh()
  assert.equal(store.getSnapshot().status, 'failed')
  assert.equal(store.getSnapshot().error, 'network')
  store.dispose()

  const unsupported = createBalanceStore({ get: () => undefined, locale: storeContext(async () => null).locale })
  await unsupported.refresh()
  assert.equal(unsupported.getSnapshot().status, 'failed')
  assert.equal(unsupported.getSnapshot().error, 'unsupported')
  unsupported.dispose()
})

test('disposing the balance store suppresses late responses and listeners', async () => {
  let resolve
  const pending = new Promise((done) => { resolve = done })
  const store = createBalanceStore(storeContext(() => pending))
  let notifications = 0
  store.subscribe(() => { notifications++ })
  const request = store.refresh()
  assert.equal(notifications, 1)
  store.dispose()
  resolve({ ok: true, value: { status: 'ready', value: [], bonusWallets: [] } })
  await request
  assert.equal(notifications, 1)
  assert.equal(store.getSnapshot().status, 'idle')
})

function manualClock(start = 1_000_000) {
  const clock = {
    now: start,
    timers: new Map(),
    nextId: 0,
    options: null,
  }
  clock.options = {
    now: () => clock.now,
    setTimeout(callback, delay) {
      const id = ++clock.nextId
      clock.timers.set(id, { callback, delay })
      return id
    },
    clearTimeout(id) { clock.timers.delete(id) },
  }
  return clock
}

const readyBalance = {
  ok: true,
  value: { status: 'ready', value: [{ currency: 'USD', balance: '1' }], bonusWallets: [] },
}

test('automatic balance reads are throttled, stay quiet, and manual reads bypass the throttle', async () => {
  const clock = manualClock()
  let calls = 0
  let notifications = 0
  const store = createBalanceStore(storeContext(async () => {
    calls++
    return readyBalance
  }), clock.options)
  store.subscribe(() => { notifications++ })

  await store.autoRefresh()
  assert.equal(calls, 1)
  assert.equal(notifications, 1)
  assert.equal(store.getSnapshot().status, 'ready')

  await store.autoRefresh()
  assert.equal(calls, 1)
  clock.now += 4_999
  await store.autoRefresh()
  assert.equal(calls, 1)
  clock.now += 1
  await store.autoRefresh()
  assert.equal(calls, 2)

  await store.refresh()
  assert.equal(calls, 3)
  assert.equal(store.getSnapshot().refreshing, false)
  clock.now += 4_999
  await store.autoRefresh()
  assert.equal(calls, 3)
  clock.now += 1
  await store.autoRefresh()
  assert.equal(calls, 4)
  store.dispose()
})

test('failed automatic reads back off exponentially and a success resets the backoff', async () => {
  const clock = manualClock()
  let calls = 0
  let failing = true
  const store = createBalanceStore(storeContext(async () => {
    calls++
    if (failing) throw new Error('offline')
    return readyBalance
  }), clock.options)

  await store.autoRefresh()
  assert.equal(calls, 1)
  assert.equal(store.getSnapshot().error, 'network')

  clock.now += 5_000
  await store.autoRefresh()
  assert.equal(calls, 1)
  clock.now += 25_000
  await store.autoRefresh()
  assert.equal(calls, 2)
  assert.equal(store.getSnapshot().error, 'network')

  clock.now += 30_000
  await store.autoRefresh()
  assert.equal(calls, 2)
  clock.now += 30_000
  await store.autoRefresh()
  assert.equal(calls, 3)
  assert.equal(store.getSnapshot().error, 'network')

  failing = false
  clock.now += 120_000
  await store.autoRefresh()
  assert.equal(calls, 4)
  assert.equal(store.getSnapshot().status, 'ready')

  clock.now += 4_999
  await store.autoRefresh()
  assert.equal(calls, 4)
  clock.now += 1
  await store.autoRefresh()
  assert.equal(calls, 5)
  store.dispose()
})

test('automatic reads stop retrying an unsupported lookup and unchanged results do not notify', async () => {
  const clock = manualClock()
  let remoteGets = 0
  const unsupported = createBalanceStore({
    get() { remoteGets++; return undefined },
    locale: { getSnapshot: () => ({ active: 'en' }) },
  }, clock.options)
  await unsupported.autoRefresh()
  assert.equal(unsupported.getSnapshot().error, 'unsupported')
  await unsupported.autoRefresh()
  assert.equal(remoteGets, 1)
  await unsupported.refresh()
  assert.equal(remoteGets, 2)
  unsupported.dispose()

  let notifications = 0
  const signedOut = createBalanceStore(storeContext(async () => ({ ok: true, value: null })), clock.options)
  signedOut.subscribe(() => { notifications++ })
  await signedOut.refresh()
  assert.equal(notifications, 2)
  const snapshot = signedOut.getSnapshot()
  clock.now += 5_000
  await signedOut.autoRefresh()
  assert.equal(notifications, 2)
  assert.equal(signedOut.getSnapshot(), snapshot)
  assert.equal(snapshot.status, 'signedOut')
  signedOut.dispose()
})

test('mounted wallets share one visible-only periodic timer', async () => {
  const clock = manualClock()
  let calls = 0
  const store = createBalanceStore(storeContext(async () => {
    calls++
    return { ok: true, value: null }
  }), clock.options)
  let visible = true
  const stopA = store.watch(30_000, () => visible)
  const stopB = store.watch(30_000, () => visible)
  assert.equal(clock.timers.size, 1)
  assert.equal([...clock.timers.values()][0].delay, 30_000)

  async function tick() {
    const [id, timer] = clock.timers.entries().next().value
    clock.timers.delete(id)
    timer.callback()
    await new Promise(resolve => setImmediate(resolve))
  }

  await tick()
  assert.equal(calls, 1)
  assert.equal(clock.timers.size, 1)
  clock.now += 30_000
  visible = false
  await tick()
  assert.equal(calls, 1)
  visible = true
  clock.now += 30_000
  await tick()
  assert.equal(calls, 2)

  const stopZero = store.watch(0, () => true)
  assert.equal(clock.timers.size, 1)
  stopA()
  stopB()
  assert.equal(clock.timers.size, 0)
  stopZero()
  store.dispose()
})

test('balance metadata uses the DSH client version injected at runtime', async () => {
  const versioned = loadClient({ process: { env: { DSH_CLIENT_VERSION: '9.9.9-test' } } })
  let seen
  const store = versioned.__test.createBalanceStore(storeContext(async (metadata) => {
    seen = metadata
    return { ok: true, value: null }
  }))
  await store.refresh()
  assert.equal(seen.version, '9.9.9-test')
  store.dispose()
})

test('wallet normalization rejects empty or non-string balances and keeps decimal notation', () => {
  const normalized = normalizeWallets([
    { currency: 'USD', balance: '' },
    { currency: 'USD', balance: '   ' },
    { currency: 'USD', balance: null },
    { currency: 'USD', balance: true },
    { currency: 'USD', balance: {} },
    { currency: 'USD', balance: '0E-16' },
    { currency: 'USD', balance: '1e2' },
    { currency: 'USD', balance: 'NaN' },
    { currency: 'usd', balance: '1' },
  ])
  assert.deepEqual(structuredClone(normalized), [
    { currency: 'USD', amount: 0 }, { currency: 'USD', amount: 100 },
  ])
})

test('balance view distinguishes failed, loading and unsupported states', () => {
  const base = { topUpWallets: [], bonusWallets: [], updatedAt: 0, refreshing: false }
  const network = deriveBalanceView({ ...base, status: 'failed', error: 'network' }, keyTranslate, 'en')
  assert.equal(network.displayText, '—')
  assert.equal(network.statusTone, 'error')
  assert.equal(network.statusMessage, 'balance.failed')
  assert.equal(network.ariaValue, 'balance.failedShort')
  assert.equal(network.timeLabel, null)

  const retrying = deriveBalanceView({ ...base, status: 'failed', error: 'network', refreshing: true }, keyTranslate, 'en')
  assert.equal(retrying.displayText, '…')
  assert.equal(retrying.known, false)

  const unsupported = deriveBalanceView({ ...base, status: 'failed', error: 'unsupported' }, keyTranslate, 'pt')
  assert.equal(unsupported.statusTone, 'warn')
  assert.equal(unsupported.statusMessage, 'balance.unsupported')
  assert.equal(unsupported.ariaValue, 'balance.unsupportedShort')

  const staleUnsupported = deriveBalanceView({
    ...base, status: 'stale', error: 'unsupported', updatedAt: timestamp,
    topUpWallets: [{ currency: 'USD', amount: 3 }],
  }, keyTranslate, 'en')
  assert.equal(staleUnsupported.stale, true)
  assert.equal(staleUnsupported.statusMessage, 'balance.unsupported')
  assert.equal(staleUnsupported.displayText, '$3.00')
})

test('balance store rejects malformed or logical failure responses without throwing', async () => {
  const clock = manualClock()
  let reply = { ok: false }
  const store = createBalanceStore(storeContext(async () => reply), clock.options)

  await store.autoRefresh()
  assert.equal(store.getSnapshot().status, 'failed')
  assert.equal(store.getSnapshot().error, 'remote')

  clock.now += 30_000
  reply = { ok: true, value: { status: 'ready', value: null, bonusWallets: null } }
  await store.autoRefresh()
  assert.equal(store.getSnapshot().status, 'empty')

  clock.now += 30_000
  reply = { ok: true, value: { status: 'failed' } }
  await store.autoRefresh()
  assert.equal(store.getSnapshot().error, 'balance')

  clock.now += 30_000
  reply = { ok: true, value: undefined }
  await store.autoRefresh()
  assert.equal(store.getSnapshot().status, 'failed')
  assert.equal(store.getSnapshot().error, 'network')
  store.dispose()
})

test('manual refresh bypasses automatic backoff and a success resets it', async () => {
  const clock = manualClock()
  let calls = 0
  let failing = true
  const store = createBalanceStore(storeContext(async () => {
    calls++
    if (failing) throw new Error('offline')
    return readyBalance
  }), clock.options)

  await store.autoRefresh()
  assert.equal(calls, 1)
  assert.equal(store.getSnapshot().error, 'network')
  clock.now += 1_000
  await store.refresh()
  assert.equal(calls, 2)
  failing = false
  clock.now += 1_000
  await store.refresh()
  assert.equal(calls, 3)
  assert.equal(store.getSnapshot().status, 'ready')
  clock.now += 5_000
  await store.autoRefresh()
  assert.equal(calls, 4)
  store.dispose()
})

test('manual refresh joins an in-flight automatic read without another request', async () => {
  const clock = manualClock()
  let calls = 0
  let resolve
  const pending = new Promise(done => { resolve = done })
  const store = createBalanceStore(storeContext(() => { calls++; return pending }), clock.options)
  let notifications = 0
  store.subscribe(() => { notifications++ })

  const automatic = store.autoRefresh()
  assert.equal(calls, 1)
  assert.equal(notifications, 0)
  const manual = store.refresh()
  assert.equal(manual, automatic)
  assert.equal(store.getSnapshot().refreshing, true)
  assert.equal(notifications, 1)
  resolve({ ok: true, value: null })
  await Promise.all([automatic, manual])
  assert.equal(calls, 1)
  assert.equal(store.getSnapshot().refreshing, false)
  assert.equal(store.getSnapshot().status, 'signedOut')
  assert.equal(notifications, 2)
  store.dispose()
})

test('a hung balance read times out, ignores a late response and allows manual recovery', async () => {
  const clock = manualClock()
  let calls = 0
  let resolveFirst
  const first = new Promise(resolve => { resolveFirst = resolve })
  const store = createBalanceStore(storeContext(() => {
    calls++
    return calls === 1 ? first : Promise.resolve(readyBalance)
  }), clock.options)
  let notifications = 0
  store.subscribe(() => { notifications++ })

  const timed = store.refresh()
  assert.equal(calls, 1)
  assert.equal(notifications, 1)
  assert.equal(clock.timers.size, 1)
  const [timerId, timer] = clock.timers.entries().next().value
  assert.equal(timer.delay, 30_000)
  clock.timers.delete(timerId)
  timer.callback()
  await timed

  assert.equal(store.getSnapshot().status, 'failed')
  assert.equal(store.getSnapshot().error, 'timeout')
  assert.equal(store.getSnapshot().refreshing, false)
  assert.equal(notifications, 2)

  await store.refresh()
  assert.equal(calls, 2)
  assert.equal(store.getSnapshot().status, 'ready')
  const settled = store.getSnapshot()

  resolveFirst({ ok: true, value: { status: 'ready', value: [{ currency: 'USD', balance: '99' }], bonusWallets: [] } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(store.getSnapshot(), settled)
  assert.equal(store.getSnapshot().topUpWallets[0].amount, 1)
  store.dispose()
})

test('dispose clears the timeout timer of a pending balance read', () => {
  const clock = manualClock()
  const store = createBalanceStore(storeContext(() => new Promise(() => {})), clock.options)
  void store.refresh()
  assert.equal(clock.timers.size, 1)
  store.dispose()
  assert.equal(clock.timers.size, 0)
})

test('disposing the balance store clears its shared periodic timer', () => {
  const clock = manualClock()
  const store = createBalanceStore(storeContext(async () => ({ ok: true, value: null })), clock.options)
  store.watch(30_000, () => true)
  assert.equal(clock.timers.size, 1)
  store.dispose()
  assert.equal(clock.timers.size, 0)
})
