import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadClient as loadFactory } from './support/load-client.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readSrc = relative => readFileSync(path.join(root, 'src/client', relative), 'utf8')
const stylesSource = readSrc('styles.js')
const triggerSource = readSrc('wallet-trigger.js')
const uiSource = ['wallet-trigger.js', 'wallet-panel.js', 'session-wallet.js', 'hooks.js', 'plugin.js'].map(readSrc).join('\n')

test('client registers one localized entry in the composer dock', () => {
  const client = loadFactory()
  assert.deepEqual([...client.inject], ['slots', 'locale', 'remote', 'remote.account'])
  let namespace
  let dictionaries
  let entry
  const ctx = {
    effect(effect) { return effect() },
    locale: {
      register(ns, dicts) { namespace = ns; dictionaries = dicts; return () => {} },
      getSnapshot() { return { active: 'pt' } },
    },
    get() { return null },
    slots: {
      inject(key, install) { assert.equal(key, 'conversation.composer.dock'); install() },
      register(options, component) { entry = { options, component }; return () => {} },
    },
  }
  client.apply(ctx)
  assert.equal(namespace, 'sessionWallet')
  assert.deepEqual(Object.keys(dictionaries).sort(), ['en', 'pt'])
  assert.equal(entry.options.name, 'conversation.composer.dock')
  assert.equal(entry.options.id, 'session-wallet')
  assert.equal(entry.options.order, 2)
  assert.equal(entry.options.locale, namespace)
  assert.equal(typeof entry.component, 'function')
})

test('English and Brazilian Portuguese dictionaries have the same keys', () => {
  const client = loadFactory()
  let dictionaries
  client.apply({
    effect(effect) { return effect() },
    locale: { register(_ns, dicts) { dictionaries = dicts; return () => {} }, getSnapshot() { return { active: 'pt' } } },
    get() { return null },
    slots: { inject(_key, install) { install() }, register() { return () => {} } },
  })
  const en = Object.keys(dictionaries.en).sort()
  const pt = Object.keys(dictionaries.pt).sort()
  assert.deepEqual(pt, en)
  assert.equal(en.length, 43)
  // The persistent reading names both values directly; the estimate qualifier is visible.
  assert.equal(dictionaries.pt['balance.label'], 'Saldo')
  assert.equal(dictionaries.pt['spend.label'], 'Gasto')
  assert.equal(dictionaries.pt['spend.sectionTitle'], 'Gasto da sessão')
  assert.equal(dictionaries.pt['spend.tokens'], 'Tokens da estimativa')
  assert.equal(dictionaries.en['spend.label'], 'Spent')
  assert.match(dictionaries.pt['balance.currencyNote'], /conversão cambial/i)
  assert.match(dictionaries.pt['balance.unsupported'], /não oferece a consulta de saldo/i)
  assert.equal(dictionaries.pt['spend.moreModels'], 'outros modelos')
  assert.match(dictionaries.en['spend.ratesChecked'], /\{date\}/)
  assert.match(dictionaries.pt['spend.ratesChecked'], /subagentes\/auxiliares/i)
  assert.ok(dictionaries.pt['spend.note'].length < 60)
})

test('plugin styling uses theme variables rather than literal colors', () => {
  const cssStart = stylesSource.indexOf('export const CSS = `') + 'export const CSS = `'.length
  const css = stylesSource.slice(cssStart, stylesSource.indexOf('\n`\n', cssStart))
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(css, /rgba?\(|hsla?\(/)
  for (const token of [
    '--dsw-alias-interactive-bg-hover', '--dsw-alias-label-primary',
    '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary', '--dsw-alias-separator-primary',
    '--dsw-alias-border-l1', '--dsw-alias-border-l2',
    '--dsw-alias-state-warn-primary', '--dsw-alias-state-error-primary',
    '--dsw-specific-menu', '--dsw-menu-backdrop-filter', '--dsw-elevation-prominent',
    '--dsw-radius-sm', '--dsw-radius-lg',
    '--dsw-alias-tooltip-bg', '--dsw-alias-tooltip-label',
  ]) {
    assert.ok(css.includes(`var(${token}`), `missing theme token ${token}`)
  }
  assert.match(css, /@media \(max-width: 820px\)/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(css, /\.dsh-session-wallet-pill--compact \.dsh-wallet-label \{ display: none; \}/)
  assert.match(css, /\.dsh-session-wallet-pill--compact \.dsh-wallet-reading--spend \{ display: none; \}/)
  assert.match(triggerSource, /className: 'dsh-wallet-reading dsh-wallet-reading--spend'/)
  // The balance label/value pair uses the same 4px gap as the spend pair.
  assert.match(css, /\.dsh-wallet-reading \{\s*display: inline-flex;\s*align-items: center;\s*gap: 4px;/)
  assert.doesNotMatch(css, /\.dsh-wallet-reading--balance \{ gap: 1px; \}/)

  // The resting reading matches the shipped composer statistics: no border,
  // no surface, inherited tertiary text/icon, compact pill reset and no chevron.
  const resting = css.slice(css.indexOf('.dsh-session-wallet-pill {'), css.indexOf('.dsh-session-wallet-pill:hover'))
  assert.match(resting, /border: none;/)
  assert.match(resting, /background: transparent;/)
  assert.match(resting, /color: var\(--dsw-alias-label-tertiary\);/)
  assert.match(resting, /border-radius: var\(--dsw-radius-sm\);/)
  assert.match(resting, /padding: 1px 8px;/)
  assert.doesNotMatch(css, /dsh-wallet-chevron|data-running/)
  assert.match(css, /\.dsh-wallet-value \{\s*display: inline-block;\s*text-align: right;/)
  // Both changing numbers render inside a reserved ch-width flexible slot that
  // can ellipsize when the composer is narrow.
  assert.equal((triggerSource.match(/style: \{ flexBasis: `\$\{slotWidths\.(?:balance|spend)\}ch` \}/g) ?? []).length, 2)
  assert.doesNotMatch(triggerSource, /style: \{ minWidth: `\$\{slotWidths\./)
  assert.equal((css.match(/\.dsh-wallet-title \.dsh-wallet-icon \{/g) ?? []).length, 1)
  const separator = css.slice(css.indexOf('.dsh-wallet-sep {'), css.indexOf('.dsh-wallet-stale-mark'))
  assert.match(separator, /margin: 0;/)

  // Hover/keyboard-focus feedback uses the shipped tooltip bubble's surface and type scale,
  // while the trigger relies on that bubble instead of a native title attribute.
  const tooltip = css.slice(css.indexOf('.dsh-wallet-tooltip {'), css.indexOf('.dsh-session-wallet-panel {'))
  assert.match(tooltip, /padding: 3px 7px;/)
  assert.match(tooltip, /border-radius: var\(--dsw-radius-sm\);/)
  assert.match(tooltip, /background: var\(--dsw-alias-tooltip-bg\);/)
  assert.match(tooltip, /color: var\(--dsw-alias-tooltip-label\);/)
  assert.match(tooltip, /font-size: 13px;/)
  assert.match(tooltip, /line-height: 20px;/)
  assert.match(tooltip, /pointer-events: none;/)
  assert.doesNotMatch(uiSource, /\btitle:\s*summary/)

  // The open panel follows the shipped statistics/token dialogs.
  const panel = css.slice(css.indexOf('.dsh-session-wallet-panel {'), css.indexOf('.dsh-wallet-section + .dsh-wallet-section'))
  assert.match(panel, /padding: 16px;/)
  assert.match(panel, /border: 0;/)
  assert.match(panel, /border-radius: var\(--dsw-radius-lg\);/)
  assert.match(panel, /background: var\(--dsw-specific-menu\);/)
  assert.match(panel, /backdrop-filter: var\(--dsw-menu-backdrop-filter\);/)
  assert.match(panel, /box-shadow: var\(--dsw-elevation-prominent\);/)
  assert.match(panel, /font-size: 12px;/)
  assert.match(panel, /line-height: 18px;/)
  const rows = css.slice(css.indexOf('.dsh-wallet-rows {'), css.indexOf('.dsh-wallet-currency-note {'))
  assert.match(rows, /grid-template-columns: minmax\(76px, auto\) minmax\(0, 1fr\);/)
  assert.match(rows, /gap: 6px 16px;/)
  assert.match(rows, /color: var\(--dsw-alias-label-tertiary\);/)
  assert.doesNotMatch(css, /dsh-wallet-close|dsh-wallet-big-value|dsh-wallet-tokens-title|dsh-wallet-section-label/)
})

test('plugin activation shares one stylesheet and removes it on unload', () => {
  const appended = []
  const style = {
    attributes: {},
    removed: false,
    textContent: '',
    setAttribute(name, value) { this.attributes[name] = value },
    remove() { this.removed = true },
  }
  const document = {
    head: { append(node) { appended.push(node) } },
    createElement(tag) {
      assert.equal(tag, 'style')
      return style
    },
  }
  const client = loadFactory({ document })
  const disposers = []
  client.apply({
    effect(effect) {
      const dispose = effect()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    locale: { register() { return () => {} }, getSnapshot() { return { active: 'en' } } },
    get() { return null },
    slots: { inject(_key, install) { install() }, register() { return () => {} } },
  })
  assert.equal(appended.length, 1)
  assert.equal(style.attributes['data-session-wallet-style'], '')
  assert.match(style.textContent, /\.dsh-session-wallet-pill/)
  for (const dispose of disposers.reverse()) dispose()
  assert.equal(style.removed, true)
})
