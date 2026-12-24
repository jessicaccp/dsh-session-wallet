import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BALANCE_ERRORS, initialBalanceSnapshot, reduceBalanceSnapshot, sameBalanceSnapshot,
} from '../src/client/balance-state.js'
import { createBalanceScheduler } from '../src/client/balance-scheduler.js'
import { accountRemote, balanceMetadata } from '../src/client/balance-transport.js'
import { composerHost, observeComposerHostWidth, observeViewportWidth } from '../src/client/composer-host.js'

test('the balance snapshot reducer keeps ready, empty, signed-out and failure transitions pure', () => {
  const idle = initialBalanceSnapshot()
  assert.equal(Object.is(reduceBalanceSnapshot(idle, { type: 'refreshing' }), idle), false)
  assert.equal(reduceBalanceSnapshot(idle, { type: 'refreshing' }).refreshing, true)

  const ready = reduceBalanceSnapshot(idle, {
    type: 'success', at: 1234, value: { value: [{ currency: 'USD', balance: '1.5' }], bonusWallets: [] },
  })
  assert.equal(ready.status, 'ready')
  assert.deepEqual(structuredClone(ready.topUpWallets), [{ currency: 'USD', amount: 1.5 }])
  assert.equal(ready.updatedAt, 1234)
  assert.equal(sameBalanceSnapshot(ready, { ...ready }), true)
  assert.equal(sameBalanceSnapshot(ready, { ...ready, updatedAt: 1 }), false)

  const empty = reduceBalanceSnapshot(ready, { type: 'success', at: 1234, value: { value: null, bonusWallets: null } })
  assert.equal(empty.status, 'empty')
  assert.equal(empty.updatedAt, 0)
  assert.equal(reduceBalanceSnapshot(ready, { type: 'signedOut' }).status, 'signedOut')
  assert.equal(reduceBalanceSnapshot(ready, { type: 'failure', error: BALANCE_ERRORS.NETWORK }).status, 'stale')
  assert.equal(reduceBalanceSnapshot(idle, { type: 'failure', error: BALANCE_ERRORS.NETWORK }).status, 'failed')
})

test('the scheduler shares one timer and cleans it up on dispose', () => {
  const timers = new Map()
  let nextId = 0
  const schedule = (callback, delay) => {
    const id = ++nextId
    timers.set(id, { callback, delay })
    return id
  }
  const cancel = id => { timers.delete(id) }
  let ticks = 0
  const scheduler = createBalanceScheduler({
    scheduleTimeout: schedule,
    cancelTimeout: cancel,
    onTick: () => { ticks += 1 },
  })
  const stop = scheduler.watch(30_000, () => true)
  assert.equal(scheduler.pollIntervalMs(), 30_000)
  assert.equal(timers.size, 1)
  const [id, timer] = timers.entries().next().value
  timers.delete(id)
  timer.callback()
  assert.equal(ticks, 1)
  assert.equal(timers.size, 1)
  scheduler.dispose()
  assert.equal(timers.size, 0)
  stop()
})

test('the balance transport lazily resolves the account Remote and builds metadata', () => {
  const account = { getBalance: async () => null }
  const ctx = {
    remote: { account },
    locale: { getSnapshot: () => ({ active: 'pt-BR' }) },
  }
  assert.equal(accountRemote(ctx), account)
  assert.equal(accountRemote({ get: () => undefined }), undefined)
  const metadata = balanceMetadata(ctx)
  assert.equal(metadata.locale, 'pt-BR')
  assert.equal(typeof metadata.timezoneOffsetSeconds, 'number')
  assert.equal(typeof metadata.version, 'string')
})

test('the composer host adapter falls back safely when the DSH dock does not exist', () => {
  const host = { parentElement: null }
  const dock = { parentElement: host }
  const trigger = { closest: selector => selector === '[data-composer-dock]' ? dock : null }
  assert.equal(composerHost(trigger), host)
  assert.equal(composerHost(null), null)
  assert.equal(composerHost({ closest: () => null, parentElement: null }), null)
})

test('the composer adapter reports unavailable ResizeObserver and viewport fallback settles it', () => {
  const host = { parentElement: null }
  const trigger = { closest: () => ({ parentElement: host }) }
  assert.equal(observeComposerHostWidth(trigger, () => {}), undefined)

  const originalWindow = globalThis.window
  const listeners = new Map()
  globalThis.window = {
    innerWidth: 800,
    addEventListener(type, listener) { listeners.set(type, listener) },
    removeEventListener(type, listener) {
      if (listeners.get(type) === listener) listeners.delete(type)
    },
  }
  try {
    const widths = []
    const stop = observeViewportWidth(width => widths.push(width))
    assert.deepEqual(widths, [800])
    globalThis.window.innerWidth = 360
    listeners.get('resize')()
    assert.deepEqual(widths, [800, 360])
    stop()
    assert.equal(listeners.size, 0)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})
