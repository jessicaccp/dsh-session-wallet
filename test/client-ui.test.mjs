import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

// Set up DOM globals before importing react-dom/client or browser modules.
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  pretendToBeVisual: true,
  url: 'http://localhost/',
})
const { window } = dom
for (const name of [
  'window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent',
  'KeyboardEvent', 'FocusEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame',
]) {
  Object.defineProperty(globalThis, name, { value: window[name] ?? window, configurable: true, writable: true })
}
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { SessionWallet } = await import('../src/client/session-wallet.js')
const { DICTS } = await import('../src/client/dictionaries.js')
const { initialBalanceSnapshot } = await import('../src/client/balance-state.js')

const snapshot = {
  ...initialBalanceSnapshot(),
  status: 'ready',
  updatedAt: Date.parse('2026-12-23T22:00:00.000Z'),
  topUpWallets: [{ currency: 'USD', amount: 10.2 }],
  error: null,
}
const projection = {
  refreshMs: 30_000,
  ratesCheckedOn: '2026-12-23',
  estimatedCostNanoUsd: 123_450_000,
  pricedAttempts: 2,
  unpricedAttempts: 0,
  unpricedModels: [],
  unpricedModelsTruncated: false,
  uncachedInputTokens: 100,
  cacheReadTokens: 200,
  cacheWriteTokens: 0,
  outputTokens: 50,
}

function translate(key, params = {}) {
  return String(DICTS.pt[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''))
}

function makeStore(value = snapshot) {
  return {
    getSnapshot: () => value,
    subscribe: () => () => {},
    autoRefresh: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    watch: () => () => {},
    dispose() {},
  }
}

/** Mount SessionWallet inside a fake composer host and return its controls. */
async function mountWallet({ hostWidth = 1601, store = makeStore(), resizeObserver } = {}) {
  const host = document.createElement('div')
  host.getBoundingClientRect = () => ({ width: hostWidth, height: 32, top: 0, left: 0, right: hostWidth, bottom: 32 })
  const dock = document.createElement('div')
  dock.setAttribute('data-composer-dock', '')
  host.append(dock)
  document.body.append(host)
  const root = createRoot(dock)
  const previousObserver = globalThis.ResizeObserver
  if (resizeObserver) globalThis.ResizeObserver = resizeObserver
  await act(async () => {
    root.render(React.createElement(SessionWallet, {
      t: translate, useProjection: () => projection, useSession: () => false,
      balanceStore: store, getLocaleId: () => 'pt',
    }))
  })
  return {
    host, dock, root,
    trigger: () => dock.querySelector('.dsh-session-wallet-pill'),
    panel: () => document.querySelector('[data-session-wallet-panel]'),
    async clickTrigger() {
      const trigger = this.trigger()
      assert.ok(trigger)
      await act(async () => { trigger.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
    },
    async pressEscape() {
      await act(async () => {
        document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
    },
    async dispatchOutsidePointerDown() {
      await act(async () => {
        document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }))
      })
    },
    async resizeWindow() {
      await act(async () => { window.dispatchEvent(new window.Event('resize')) })
    },
    async unmount() {
      await act(async () => { root.unmount() })
      host.remove()
      if (previousObserver === undefined) delete globalThis.ResizeObserver
      else globalThis.ResizeObserver = previousObserver
    },
  }
}

test('wallet reading opens the panel, closes by Escape/outside/resize and restores focus', async () => {
  const view = await mountWallet()
  try {
    const trigger = view.trigger()
    assert.ok(trigger)
    assert.match(trigger.getAttribute('aria-label'), /Saldo: US\$10,20/)
    assert.equal(view.panel(), null)

    await view.clickTrigger()
    const panel = view.panel()
    assert.ok(panel)
    assert.equal(panel.getAttribute('role'), 'dialog')
    assert.equal(document.activeElement, panel)
    assert.match(panel.textContent, /Saldo da conta/)
    assert.match(panel.textContent, /Gasto da sessão/)
    assert.match(panel.textContent, /Tokens da estimativa/)

    await view.pressEscape()
    assert.equal(view.panel(), null)
    assert.equal(document.activeElement, trigger)

    await view.clickTrigger()
    assert.ok(view.panel())
    await view.dispatchOutsidePointerDown()
    assert.equal(view.panel(), null)

    await view.clickTrigger()
    assert.ok(view.panel())
    await view.resizeWindow()
    assert.equal(view.panel(), null)
  } finally {
    await view.unmount()
  }
})

test('compact mode follows the composer host width reported by ResizeObserver', async () => {
  const observers = []
  class FakeResizeObserver {
    constructor(callback) {
      this.callback = callback
      this.targets = []
      this.disconnected = false
      observers.push(this)
    }
    observe(target) { this.targets.push(target) }
    disconnect() { this.disconnected = true }
  }
  const view = await mountWallet({ hostWidth: 900, resizeObserver: FakeResizeObserver })
  try {
    const trigger = view.trigger()
    assert.ok(trigger)
    assert.equal(trigger.classList.contains('dsh-session-wallet-pill--compact'), false)
    const observer = observers.find(entry => entry.targets.includes(view.host))
    assert.ok(observer, 'host observer should be registered')

    await act(async () => { observer.callback([{ contentRect: { width: 361 } }]) })
    assert.equal(view.trigger().classList.contains('dsh-session-wallet-pill--compact'), true)

    await act(async () => { observer.callback([{ contentRect: { width: 1601 } }]) })
    assert.equal(view.trigger().classList.contains('dsh-session-wallet-pill--compact'), false)
  } finally {
    await view.unmount()
  }
  assert.equal(observers.every(entry => entry.disconnected), true)
})

test('compact mode falls back to viewport width when ResizeObserver is unavailable', async () => {
  const previousObserver = globalThis.ResizeObserver
  delete globalThis.ResizeObserver
  const previousWidth = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { value: 361, configurable: true, writable: true })
  let view
  try {
    view = await mountWallet()
    assert.equal(view.trigger().classList.contains('dsh-session-wallet-pill--compact'), true)
    Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true, writable: true })
    await view.resizeWindow()
    assert.equal(view.trigger().classList.contains('dsh-session-wallet-pill--compact'), false)
  } finally {
    if (view) await view.unmount()
    window.innerWidth = previousWidth
    if (previousObserver !== undefined) globalThis.ResizeObserver = previousObserver
  }
})
