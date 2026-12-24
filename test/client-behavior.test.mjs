import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient } from './support/load-client.mjs'

const client = loadClient()
const {
  createBalanceStore, deriveBalanceView, deriveSpendView, formatEstimatedUsd,
  formatWalletList, normalizeWallets, slotFloors,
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

test('balance view derives all visible and accessible states', () => {
  const base = { topUpWallets: [{ currency: 'USD', amount: 10.2 }], bonusWallets: [], refreshing: false }
  const ready = deriveBalanceView({ ...base, status: 'ready', updatedAt: timestamp, error: null }, keyTranslate, 'pt-BR')
  assert.equal(ready.known, true)
  assert.equal(ready.shown, 'US$10,20')
  assert.equal(ready.ariaValue, 'US$10,20')
  assert.equal(ready.statusMessage, null)
  assert.deepEqual(structuredClone(ready.currencies), ['USD'])
  assert.equal(ready.timeLabel, 'balance.updated')

  const stale = deriveBalanceView({ ...base, status: 'stale', updatedAt: timestamp, error: 'network' }, keyTranslate, 'pt-BR')
  assert.equal(stale.stale, true)
  assert.equal(stale.shown, 'US$10,20')
  assert.equal(stale.statusMessage, 'balance.stale')
  assert.equal(stale.statusTone, 'warn')
  assert.equal(stale.ariaValue, 'US$10,20, balance.staleShort')

  const idle = deriveBalanceView({ ...base, topUpWallets: [], status: 'idle', updatedAt: 0, error: null }, keyTranslate, 'pt-BR')
  assert.equal(idle.known, false)
  assert.equal(idle.shown, '…')
  assert.equal(idle.ariaValue, 'balance.loadingShort')
  assert.equal(idle.statusMessage, 'balance.loading')

  const empty = deriveBalanceView({ ...base, topUpWallets: [], status: 'empty', updatedAt: 0, error: null }, keyTranslate, 'pt-BR')
  assert.equal(empty.shown, '—')
  assert.equal(empty.ariaValue, 'balance.unavailableShort')
  assert.equal(empty.statusMessage, 'balance.empty')

  const signedOut = deriveBalanceView({ ...base, topUpWallets: [], status: 'signedOut', updatedAt: 0, error: null }, keyTranslate, 'pt-BR')
  assert.equal(signedOut.statusMessage, 'balance.signedOut')
  assert.equal(signedOut.ariaValue, 'balance.signedOutShort')
})

test('spend view handles missing projection, priced usage and unpriced lower bounds', () => {
  const loading = deriveSpendView(undefined, keyTranslate, 'en')
  assert.equal(loading.known, false)
  assert.equal(loading.shown, '…')
  assert.equal(loading.ariaValue, 'spend.loadingShort')
  assert.equal(loading.totalTokens, 0)

  const projection = {
    estimatedCostNanos: 123_450_000,
    pricedAttempts: 2,
    unpricedAttempts: 0,
    unpricedModels: [],
    uncachedInputTokens: 100,
    cacheReadTokens: 200,
    cacheWriteTokens: 0,
    outputTokens: 50,
  }
  const priced = deriveSpendView(projection, keyTranslate, 'en')
  assert.equal(priced.shown, '~$0.1235')
  assert.equal(priced.totalTokens, 350)
  assert.equal(priced.ariaValue, 'spend.about')

  const partial = deriveSpendView({ ...projection, unpricedAttempts: 1, unpricedModels: ['unknown/unknown', 'other/model'] }, keyTranslate, 'en')
  assert.equal(partial.shown, '≥$0.1235')
  assert.equal(partial.ariaValue, 'spend.atLeast')
  assert.equal(partial.modelNames, 'spend.unknownModel, other/model')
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
