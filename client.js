window.__ModuleLoader__.load({
  id: '@local/session-wallet',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement
    const {
      useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
    } = React

    const NS = 'sessionWallet'
    const PROJECTION_KEY = 'sessionWallet'
    const FALLBACK_REFRESH_MS = 30_000
    const NANO_PER_USD = 1_000_000_000
    const COST_FRACTION_DIGITS = 4
    const SMALLEST_POSITIVE_COST = 10 ** -COST_FRACTION_DIGITS
    const SUPPORTED_CURRENCIES = new Set(['USD', 'CNY'])
    const VIEWPORT_MARGIN = 12
    const OVERLAY_GAP = 8
    const PANEL_WIDTH = 348
    const TOOLTIP_HOVER_DELAY_MS = 200
    const AUTO_REFRESH_MIN_GAP_MS = 5_000
    const MAX_NETWORK_BACKOFF_MS = 5 * 60_000
    // DSH injects the running build version into client modules. Outside a DSH
    // client build, send an honest placeholder instead of a stale release.
    const CLIENT_VERSION = (typeof process !== 'undefined' && process.env && process.env.DSH_CLIENT_VERSION) || 'unknown'

    const DICTS = {
      en: {
        'balance.label': 'Balance',
        'spend.label': 'Spent',
        'title': 'Balance and session spend',
        'refresh': 'Refresh',
        'refreshing': 'Refreshing…',
        'balance.total': 'Account balance',
        'balance.recharge': 'Top-up',
        'balance.bonus': 'Bonus',
        'balance.loading': 'Loading balance…',
        'balance.empty': 'The account returned no balance to display.',
        'balance.signedOut': 'Sign in to your DeepSeek account in Settings to see your balance.',
        'balance.failed': 'Could not read the balance right now. Try again.',
        'balance.stale': 'The refresh failed. Showing the last known balance.',
        'balance.updated': 'Updated at {time}',
        'balance.lastKnown': 'Last known balance from {time}',
        'balance.unavailableShort': 'unavailable',
        'balance.loadingShort': 'loading',
        'balance.staleShort': 'outdated',
        'balance.signedOutShort': 'not signed in',
        'balance.failedShort': 'balance request failed',
        'balance.unsupportedShort': 'balance lookup not supported',
        'balance.unsupported': 'This environment does not provide the DeepSeek account balance lookup.',
        'balance.currencyNote': 'Different currencies: balance in {currencies}; estimate in USD. No exchange-rate conversion is applied.',
        'spend.loadingShort': 'loading',
        'spend.sectionTitle': 'Session spend',
        'spend.note': 'Local estimate based on DeepSeek’s published API rates, including peak and off-peak pricing. Subagent sessions and auxiliary calls may not be included. It is not an official invoice.',
        'spend.tokens': 'Tokens in estimate',
        'spend.tokenUnit': 'tok',
        'spend.input': 'Input · cache miss',
        'spend.cacheRead': 'Input · cache hit',
        'spend.cacheWrite': 'Cache write',
        'spend.output': 'Output',
        'spend.noUsage': 'No billable model calls have been recorded in this session yet.',
        'spend.unpricedTitle': 'Some calls are not included',
        'spend.unpriced': 'No rate is configured for {models}. The estimate is a lower bound.',
        'spend.unknownModel': 'unknown model',
        'spend.moreModels': 'other models',
        'spend.ratesChecked': 'Default rates checked on {date}.',
        'spend.about': 'about {value}',
        'spend.atLeast': 'at least {value}',
        'aria.open': 'Open details',
        'aria.summary': '{balance}. Spent in this session: {spend}. {open}',
        'error.unavailable': 'Session wallet is unavailable.',
      },
      pt: {
        'balance.label': 'Saldo',
        'spend.label': 'Gasto',
        'title': 'Saldo e gasto da sessão',
        'refresh': 'Atualizar',
        'refreshing': 'Atualizando…',
        'balance.total': 'Saldo da conta',
        'balance.recharge': 'Recarga',
        'balance.bonus': 'Bônus',
        'balance.loading': 'Carregando saldo…',
        'balance.empty': 'A conta não retornou nenhum saldo para exibir.',
        'balance.signedOut': 'Entre na sua conta DeepSeek nas Configurações para ver o saldo.',
        'balance.failed': 'Não foi possível ler o saldo agora. Tente novamente.',
        'balance.stale': 'A atualização falhou. Mostrando o último saldo conhecido.',
        'balance.updated': 'Atualizado às {time}',
        'balance.lastKnown': 'Último saldo conhecido às {time}',
        'balance.unavailableShort': 'indisponível',
        'balance.loadingShort': 'carregando',
        'balance.staleShort': 'desatualizado',
        'balance.signedOutShort': 'sem conta conectada',
        'balance.failedShort': 'falha ao consultar o saldo',
        'balance.unsupportedShort': 'consulta de saldo indisponível',
        'balance.unsupported': 'Este ambiente não oferece a consulta de saldo da conta DeepSeek.',
        'balance.currencyNote': 'Moedas diferentes: saldo em {currencies}; estimativa em US$. Não há conversão cambial.',
        'spend.loadingShort': 'carregando',
        'spend.sectionTitle': 'Gasto da sessão',
        'spend.note': 'Estimativa local pelas tarifas públicas da API DeepSeek, com preço de pico e fora de pico. Sessões de subagentes e chamadas auxiliares podem não estar incluídas. Não é a fatura oficial.',
        'spend.tokens': 'Tokens da estimativa',
        'spend.tokenUnit': 'tok',
        'spend.input': 'Entrada sem cache',
        'spend.cacheRead': 'Entrada em cache',
        'spend.cacheWrite': 'Gravação de cache',
        'spend.output': 'Saída',
        'spend.noUsage': 'Nenhuma chamada de modelo faturável foi registrada nesta sessão ainda.',
        'spend.unpricedTitle': 'Algumas chamadas estão fora da estimativa',
        'spend.unpriced': 'Não há tarifa configurada para {models}. A estimativa é um limite inferior.',
        'spend.unknownModel': 'modelo desconhecido',
        'spend.moreModels': 'outros modelos',
        'spend.ratesChecked': 'Tarifas padrão conferidas em {date}.',
        'spend.about': 'aproximadamente {value}',
        'spend.atLeast': 'pelo menos {value}',
        'aria.open': 'Abrir detalhes',
        'aria.summary': '{balance}. Gasto nesta sessão: {spend}. {open}',
        'error.unavailable': 'A carteira da sessão está indisponível.',
      },
    }

    const CSS = `
.dsh-session-wallet-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  max-width: 100%;
  padding: 1px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  font-variant-numeric: tabular-nums;
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.dsh-session-wallet-pill:hover {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-secondary);
}
.dsh-session-wallet-pill:focus-visible,
.dsh-session-wallet-panel button:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-session-wallet-pill[aria-expanded="true"] {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-secondary);
}
.dsh-wallet-icon {
  width: 14px;
  height: 14px;
  flex: none;
  color: currentColor;
}
.dsh-wallet-reading {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.dsh-wallet-reading--balance { gap: 1px; }
.dsh-wallet-label,
.dsh-wallet-value {
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
}
.dsh-wallet-value {
  display: inline-block;
  text-align: right;
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsh-wallet-label { flex: none; }
.dsh-session-wallet-pill--compact { flex: 0 0 auto; min-width: 0; }
.dsh-session-wallet-pill--compact .dsh-wallet-label { display: none; }
.dsh-session-wallet-pill--compact .dsh-wallet-reading--spend { display: none; }
.dsh-wallet-sep {
  flex: none;
  color: var(--dsw-alias-separator-primary);
  margin: 0;
}
.dsh-wallet-stale-mark {
  width: 12px;
  height: 12px;
  flex: none;
  color: var(--dsw-alias-state-warn-primary);
}
@media (max-width: 820px) {
  .dsh-session-wallet-pill .dsh-wallet-label { display: none; }
}
.dsh-wallet-tooltip {
  display: inline-flex;
  align-items: safe center;
  gap: 8px;
  position: fixed;
  z-index: 1100;
  width: max-content;
  box-sizing: border-box;
  max-width: min(50vw, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  overflow: auto;
  padding: 3px 7px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-tooltip-bg);
  color: var(--dsw-alias-tooltip-label);
  font-size: 13px;
  line-height: 20px;
  white-space: pre-line;
  overflow-wrap: break-word;
  pointer-events: none;
  animation: dsh-wallet-tooltip-in 150ms var(--ds-ease-in-out, ease);
}
.dsh-wallet-tooltip[data-side="top"] { transform: translate(-50%, -100%); }
.dsh-wallet-tooltip[data-side="bottom"] { transform: translate(-50%, 0); }
.dsh-wallet-tooltip-label { min-width: 0; }
.dsh-session-wallet-panel {
  position: fixed;
  z-index: 1100;
  box-sizing: border-box;
  padding: 16px;
  border: 0;
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-specific-menu);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-secondary);
  font-family: inherit;
  font-size: 12px;
  line-height: 18px;
  text-align: start;
  overflow-y: auto;
  overscroll-behavior: contain;
  --dsh-scrollbar-thumb: var(--dsw-alias-border-l2);
  outline: none;
}
.dsh-wallet-section + .dsh-wallet-section { margin-top: 16px; }
.dsh-wallet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.dsh-wallet-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: inherit;
}
.dsh-wallet-title .dsh-wallet-icon {
  width: 14px;
  height: 14px;
  flex: none;
  color: currentColor;
}
.dsh-wallet-title-value {
  flex: none;
  color: inherit;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.dsh-wallet-rule {
  margin-bottom: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-wallet-rows {
  display: grid;
  grid-template-columns: minmax(76px, auto) minmax(0, 1fr);
  gap: 6px 16px;
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-wallet-rows dt,
.dsh-wallet-rows dd {
  min-width: 0;
  margin: 0;
}
.dsh-wallet-rows dd {
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  text-align: right;
  overflow-wrap: anywhere;
}
.dsh-wallet-currency-note {
  margin-top: 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
}
.dsh-wallet-message {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-wallet-message[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.dsh-wallet-message[data-tone="warn"] {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.dsh-wallet-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 14px;
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
  font-variant-numeric: tabular-nums;
}
.dsh-wallet-refresh {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  padding: 1px 6px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  line-height: inherit;
  cursor: pointer;
}
.dsh-wallet-refresh:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
}
.dsh-wallet-refresh:disabled { opacity: 0.65; cursor: default; }
.dsh-wallet-refresh svg { width: 12px; height: 12px; flex: none; }
.dsh-wallet-refresh[data-refreshing="true"] svg { animation: dsh-wallet-spin 900ms linear infinite; }
.dsh-wallet-warning {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
  overflow-wrap: anywhere;
}
.dsh-wallet-warning-icon {
  width: 14px;
  height: 14px;
  flex: none;
  margin-top: 1.5px;
  color: var(--dsw-alias-state-warn-primary);
}
.dsh-wallet-warning strong {
  display: block;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.dsh-wallet-note {
  margin: 14px 0 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
}
.dsh-wallet-empty {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
}
@keyframes dsh-wallet-spin { to { transform: rotate(360deg); } }
@keyframes dsh-wallet-tooltip-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .dsh-session-wallet-pill { transition: none; }
  .dsh-wallet-refresh[data-refreshing="true"] svg { animation: none; }
  .dsh-wallet-tooltip { animation: none; }
}
`

    /**
     * Install the stylesheet once per plugin activation instead of rendering a
     * <style> element inside every mounted wallet. The plugin effect removes it
     * on unload; outside the browser (contract tests) this is a no-op.
     */
    function installWalletStyles() {
      if (typeof document === 'undefined' || !document.head) return () => {}
      const style = document.createElement('style')
      style.setAttribute('data-session-wallet-style', '')
      style.textContent = CSS
      document.head.append(style)
      return () => { style.remove() }
    }

    function WalletGlyph({ className }) {
      return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 1.75, y: 3.75, width: 12.5, height: 9.5, rx: 2.25, stroke: 'currentColor', strokeWidth: 1.35 }),
        h('path', { d: 'M1.9 6.4h8.6', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', opacity: 0.55 }),
        h('circle', { cx: 11.2, cy: 9.35, r: 1.05, fill: 'currentColor' }),
      )
    }

    function RefreshGlyph() {
      return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M13.2 7.2A5.3 5.3 0 1 0 12 11.7', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round' }),
        h('path', { d: 'M13.3 3.4v3.9H9.4', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    function SpendGlyph({ className }) {
      return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 6.1, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M8 4.35v7.3', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
        h('path', { d: 'M10.05 6.15c-.25-.65-.95-1.05-2-1.05-1.15 0-1.95.55-1.95 1.4 0 2.05 4.15.9 4.15 2.95 0 .9-.85 1.5-2.2 1.5-1.15 0-1.95-.4-2.25-1.15', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
      )
    }

    function TokensGlyph({ className }) {
      return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('ellipse', { cx: 8, cy: 3.8, rx: 5.25, ry: 2.2, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M2.75 3.8v4.15c0 1.22 2.35 2.2 5.25 2.2s5.25-.98 5.25-2.2V3.8', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
        h('path', { d: 'M2.75 7.95v4.15c0 1.22 2.35 2.2 5.25 2.2s5.25-.98 5.25-2.2V7.95', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
      )
    }

    function StaleGlyph({ className }) {
      return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M7.13 2.72a1 1 0 0 1 1.74 0l5.35 9.28a1 1 0 0 1-.87 1.5H2.65a1 1 0 0 1-.87-1.5l5.35-9.28Z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }),
        h('path', { d: 'M8 6.1v3.2', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 11.35, r: 0.8, fill: 'currentColor' }),
      )
    }

    const INTL_LOCALES = Object.freeze({
      en: 'en', pt: 'pt-BR', zh: 'zh-CN', ja: 'ja-JP', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ru: 'ru-RU',
    })

    function localeTag(id) {
      const base = String(id || 'en').toLowerCase()
      const primary = base.split('-')[0]
      return INTL_LOCALES[base] ?? INTL_LOCALES[primary] ?? (base || 'en')
    }

    function isEnglishLocale(tag) {
      return tag.toLowerCase().startsWith('en')
    }

    const numberFormatCache = new Map()
    const dateTimeFormatCache = new Map()

    function cachedIntlFormat(cache, key, create) {
      if (!cache.has(key)) {
        try {
          cache.set(key, create())
        } catch {
          cache.set(key, null)
        }
      }
      return cache.get(key)
    }

    function numberFormatter(tag, minimumFractionDigits, maximumFractionDigits) {
      return cachedIntlFormat(
        numberFormatCache,
        `${tag}\u0000${minimumFractionDigits}\u0000${maximumFractionDigits}`,
        () => new Intl.NumberFormat(tag, { minimumFractionDigits, maximumFractionDigits }),
      )
    }

    function numberText(value, minimumFractionDigits, maximumFractionDigits, tag) {
      const formatter = numberFormatter(tag, minimumFractionDigits, maximumFractionDigits)
      return formatter === null ? Number(value).toFixed(maximumFractionDigits) : formatter.format(value)
    }

    function integerText(value, tag) {
      const formatter = numberFormatter(tag, 0, 0)
      return formatter === null ? String(value) : formatter.format(value)
    }

    function timeText(timestamp, tag) {
      const formatter = cachedIntlFormat(
        dateTimeFormatCache,
        tag,
        () => new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      )
      return formatter === null
        ? new Date(timestamp).toLocaleTimeString()
        : formatter.format(new Date(timestamp))
    }

    function formatWalletAmount(currency, value, tag) {
      const symbol = currency === 'CNY' ? '¥' : isEnglishLocale(tag) ? '$' : 'US$'
      if (value === 0) return symbol + numberText(0, 2, 2, tag)
      if (value < 0) {
        const magnitude = Math.abs(value)
        if (magnitude < 0.01) return '-' + symbol + numberText(0.01, 2, 2, tag)
        return '-' + symbol + numberText(magnitude, 2, 2, tag)
      }
      if (value < 0.01) return '<' + symbol + numberText(0.01, 2, 2, tag)
      return symbol + numberText(value, 2, 2, tag)
    }

    function normalizeWallets(wallets) {
      if (!Array.isArray(wallets)) return []
      return wallets.flatMap((wallet) => {
        if (!wallet || !SUPPORTED_CURRENCIES.has(wallet.currency)) return []
        // The account contract sends decimal strings (scientific notation is
        // allowed). Reject null, booleans and empty strings instead of coercing
        // them to a misleading zero balance.
        if (typeof wallet.balance !== 'string' || wallet.balance.trim() === '') return []
        const amount = Number(wallet.balance)
        return Number.isFinite(amount) ? [{ currency: wallet.currency, amount }] : []
      })
    }

    function formatWalletList(wallets, tag) {
      if (wallets.length === 0) return null
      const sums = new Map()
      for (const wallet of wallets) {
        sums.set(wallet.currency, (sums.get(wallet.currency) ?? 0) + wallet.amount)
      }
      return [...sums.entries()].map(([currency, value]) => formatWalletAmount(currency, value, tag)).join(' · ')
    }

    function formatEstimatedUsd(nanos, tag) {
      const value = nanos / NANO_PER_USD
      const symbol = isEnglishLocale(tag) ? '$' : 'US$'
      // Fixed decimals keep the reading's glyph width stable while the estimate
      // grows. A positive sub-resolution amount shows the smallest displayable
      // increment instead of collapsing to zero.
      const shown = Number.isFinite(value) && value > 0 && value < SMALLEST_POSITIVE_COST / 2
        ? SMALLEST_POSITIVE_COST
        : value
      const safe = Number.isFinite(shown) && shown > 0 ? shown : 0
      return symbol + numberText(safe, COST_FRACTION_DIGITS, COST_FRACTION_DIGITS, tag)
    }

    function createBalanceStore(ctx, options = {}) {
      const now = options.now ?? (() => Date.now())
      const scheduleTimeout = options.setTimeout ?? ((callback, delay) => setTimeout(callback, delay))
      const cancelTimeout = options.clearTimeout ?? (id => clearTimeout(id))

      let state = {
        status: 'idle',
        topUpWallets: [],
        bonusWallets: [],
        updatedAt: 0,
        error: null,
        refreshing: false,
      }
      const listeners = new Set()
      const watchers = new Map()
      let inflight = null
      let disposed = false
      let failureStreak = 0
      let retryAt = 0
      let lastAttemptAt = -Infinity
      let pollTimer = null

      function sameWalletList(left, right) {
        return left.length === right.length && left.every((wallet, index) => {
          const other = right[index]
          return other !== undefined && wallet.currency === other.currency && Object.is(wallet.amount, other.amount)
        })
      }

      function sameSnapshot(left, right) {
        return left.status === right.status
          && left.updatedAt === right.updatedAt
          && left.error === right.error
          && left.refreshing === right.refreshing
          && sameWalletList(left.topUpWallets, right.topUpWallets)
          && sameWalletList(left.bonusWallets, right.bonusWallets)
      }

      function publish(patch) {
        if (disposed) return
        const next = { ...state, ...patch }
        if (sameSnapshot(state, next)) return
        state = next
        for (const listener of listeners) listener()
      }

      function hasRenderableBalance() {
        return state.topUpWallets.length > 0 || state.bonusWallets.length > 0
      }

      function pollIntervalMs() {
        let interval = 0
        for (const watcher of watchers.values()) {
          if (watcher.refreshMs > 0 && (interval === 0 || watcher.refreshMs < interval)) interval = watcher.refreshMs
        }
        return interval
      }

      function retryDelayMs() {
        const base = pollIntervalMs() || FALLBACK_REFRESH_MS
        const cap = Math.max(base, MAX_NETWORK_BACKOFF_MS)
        return Math.min(cap, base * 2 ** Math.min(failureStreak - 1, 10))
      }

      function noteSuccess() {
        failureStreak = 0
        retryAt = 0
      }

      function fail(error) {
        if (error === 'unsupported') {
          failureStreak = 0
          retryAt = 0
        } else {
          failureStreak += 1
          retryAt = now() + retryDelayMs()
        }
        publish({ status: hasRenderableBalance() ? 'stale' : 'failed', error, refreshing: false })
      }

      function publishSignedOut() {
        noteSuccess()
        publish({
          status: 'signedOut', topUpWallets: [], bonusWallets: [], updatedAt: 0, error: null, refreshing: false,
        })
      }

      function publishBalance(value) {
        noteSuccess()
        const topUpWallets = normalizeWallets(value.value)
        const bonusWallets = normalizeWallets(value.bonusWallets)
        const hasValue = topUpWallets.length > 0 || bonusWallets.length > 0
        publish({
          status: hasValue ? 'ready' : 'empty',
          topUpWallets,
          bonusWallets,
          updatedAt: hasValue ? now() : 0,
          error: null,
          refreshing: false,
        })
      }

      /**
       * Share one timer between every mounted wallet. `isActive` keeps the
       * "periodic reads only while the page is visible" rule without making
       * the store depend on the DOM. A zero refreshMs disables only the
       * periodic tick; event-driven and manual reads still work.
       */
      function watch(refreshMs, isActive = () => true) {
        if (disposed) return () => {}
        const token = Symbol('session-wallet-poll')
        watchers.set(token, {
          refreshMs: Number.isFinite(refreshMs) && refreshMs > 0 ? refreshMs : 0,
          isActive,
        })
        armPollTimer()
        return () => {
          if (watchers.delete(token)) armPollTimer()
        }
      }

      function armPollTimer() {
        if (pollTimer !== null) {
          cancelTimeout(pollTimer)
          pollTimer = null
        }
        if (disposed) return
        const interval = pollIntervalMs()
        if (interval === 0) return
        pollTimer = scheduleTimeout(() => {
          pollTimer = null
          if (disposed) return
          let active = false
          for (const watcher of watchers.values()) {
            if (watcher.isActive()) {
              active = true
              break
            }
          }
          if (active) void autoRefresh()
          armPollTimer()
        }, interval)
      }

      function accountRemote() {
        const remote = typeof ctx.get === 'function' ? ctx.get('remote') : ctx.remote
        return remote && remote.account
      }

      function request(account, manual) {
        // getBalance is a direct account Remote operation and exposes no
        // AbortSignal (only its streams do). Disposal therefore ignores a late
        // response instead of cancelling the HTTP request; at most one is in
        // flight and no plugin resource stays referenced after it settles.
        if (manual) publish({ refreshing: true })
        lastAttemptAt = now()
        const snapshot = ctx.locale.getSnapshot()
        const metadata = {
          version: CLIENT_VERSION,
          locale: snapshot.active || 'en',
          timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
        }
        let pending
        pending = (async () => {
          try {
            const result = await account.getBalance(metadata)
            if (disposed) return
            if (!result || result.ok !== true) {
              fail('remote')
              return
            }
            const value = result.value
            if (value === null) {
              publishSignedOut()
              return
            }
            if (value.status === 'ready') publishBalance(value)
            else fail('balance')
          } catch {
            if (!disposed) fail('network')
          }
        })().finally(() => {
          if (inflight === pending) inflight = null
        })
        inflight = pending
        return pending
      }

      function begin(manual) {
        const account = accountRemote()
        if (!account || typeof account.getBalance !== 'function') {
          fail('unsupported')
          return Promise.resolve()
        }
        return request(account, manual)
      }

      /**
       * Manual read: always attempts, exposes the in-flight `refreshing` flag
       * for the spinner, and joins an automatic read instead of duplicating it.
       */
      function refresh() {
        if (disposed) return Promise.resolve()
        if (inflight !== null) {
          publish({ refreshing: true })
          return inflight
        }
        return begin(true)
      }

      /**
       * Automatic read: stays quiet (no `refreshing` publish) and joins an
       * in-flight read. Attempts inside the minimum gap or the exponential
       * backoff after a failure are skipped; an unsupported host is never
       * probed automatically again.
       */
      function autoRefresh() {
        if (disposed || inflight !== null) return inflight ?? Promise.resolve()
        if (state.error === 'unsupported') return Promise.resolve()
        const current = now()
        if (current < retryAt || current - lastAttemptAt < AUTO_REFRESH_MIN_GAP_MS) return Promise.resolve()
        return begin(false)
      }

      function dispose() {
        disposed = true
        if (pollTimer !== null) {
          cancelTimeout(pollTimer)
          pollTimer = null
        }
        watchers.clear()
        listeners.clear()
        inflight = null
      }

      return {
        getSnapshot: () => state,
        subscribe(listener) {
          if (disposed) return () => {}
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        refresh,
        autoRefresh,
        watch,
        dispose,
      }
    }

    const ZERO_TOKENS = Object.freeze({
      uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0,
    })

    function deriveBalanceView(balance, t, tag) {
      const allWallets = [...balance.topUpWallets, ...balance.bonusWallets]
      const topUp = formatWalletList(balance.topUpWallets, tag)
      const bonus = formatWalletList(balance.bonusWallets, tag)
      const available = formatWalletList(allWallets, tag)
      const known = available !== null
      const stale = balance.status === 'stale' && known
      const loading = balance.status === 'idle' || (balance.refreshing && !known)
      const shown = known ? available : loading ? '…' : '—'
      const currencies = [...new Set(allWallets.map(wallet => wallet.currency))]

      let ariaValue
      if (known) ariaValue = stale ? `${available}, ${t('balance.staleShort')}` : available
      else if (loading) ariaValue = t('balance.loadingShort')
      else if (balance.status === 'signedOut') ariaValue = t('balance.signedOutShort')
      else if (balance.status === 'empty') ariaValue = t('balance.unavailableShort')
      else ariaValue = balance.error === 'unsupported' ? t('balance.unsupportedShort') : t('balance.failedShort')

      let statusMessage = null
      let statusTone = 'neutral'
      if (balance.status === 'idle') statusMessage = t('balance.loading')
      else if (balance.status === 'signedOut') statusMessage = t('balance.signedOut')
      else if (balance.status === 'empty') statusMessage = t('balance.empty')
      else if (balance.status === 'stale') {
        statusMessage = balance.error === 'unsupported' ? t('balance.unsupported') : t('balance.stale')
        statusTone = 'warn'
      } else if (balance.error === 'unsupported') {
        statusMessage = t('balance.unsupported')
        statusTone = 'warn'
      } else if (balance.status === 'failed') {
        statusMessage = t('balance.failed')
        statusTone = 'error'
      }

      const timeLabel = known && balance.updatedAt > 0
        ? t(balance.status === 'stale' ? 'balance.lastKnown' : 'balance.updated', {
            time: timeText(balance.updatedAt, tag),
          })
        : null

      return { topUp, bonus, available, known, stale, shown, currencies, ariaValue, statusMessage, statusTone, timeLabel }
    }

    function formatModelName(name, t) {
      return name === 'unknown/unknown'
        ? t('spend.unknownModel')
        : name.split('/').map(part => part === 'unknown' ? t('spend.unknownModel') : part).join('/')
    }

    function deriveSpendView(projection, t, tag) {
      const known = projection !== undefined
      const tokens = known ? {
        uncachedInputTokens: projection.uncachedInputTokens,
        cacheReadTokens: projection.cacheReadTokens,
        cacheWriteTokens: projection.cacheWriteTokens,
        outputTokens: projection.outputTokens,
      } : ZERO_TOKENS
      const totalTokens = tokens.uncachedInputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens + tokens.outputTokens
      const costNanos = known ? projection.estimatedCostNanos : 0
      const unpricedAttempts = known ? projection.unpricedAttempts : 0
      const pricedAttempts = known ? projection.pricedAttempts : 0
      const costNumber = formatEstimatedUsd(costNanos, tag)
      const costPrefix = unpricedAttempts > 0 ? '≥' : '~'
      const shown = known ? costPrefix + costNumber : '…'
      const ariaValue = known
        ? t(unpricedAttempts > 0 ? 'spend.atLeast' : 'spend.about', { value: costNumber })
        : t('spend.loadingShort')
      const modelLabels = known ? projection.unpricedModels.map(name => formatModelName(name, t)) : []
      if (known && projection.unpricedModelsTruncated) modelLabels.push(t('spend.moreModels'))
      const modelNames = modelLabels.join(', ')
      const rateNote = known && typeof projection.ratesCheckedOn === 'string'
        ? t('spend.ratesChecked', { date: projection.ratesCheckedOn })
        : null
      return {
        known, tokens, totalTokens, shown, ariaValue, unpricedAttempts, pricedAttempts, modelNames, rateNote,
      }
    }

    function slotFloors(tag) {
      return isEnglishLocale(tag) ? { balance: 6, spend: 8 } : { balance: 8, spend: 10 }
    }

    const COMPACT_WALLET_MAX_HOST_WIDTH = 620

    /**
     * The dock shares its width with the native readings and the ContextMeter.
     * A viewport media query is not enough: opening the right sidebar shrinks
     * the conversation while the window stays wide. Watch the composer host
     * (the dock's parent) and switch to a compact reading (just the balance
     * value) before the two readings have to compete for the same space. If
     * even that is too wide, the value itself ellipsizes.
     */
    function isCompactWallet(hostWidth) {
      return hostWidth < COMPACT_WALLET_MAX_HOST_WIDTH
    }

    function useCompactWallet(triggerRef) {
      const [compact, setCompact] = useState(false)
      useLayoutEffect(() => {
        const dock = triggerRef.current?.closest('[data-composer-dock]') ?? triggerRef.current?.parentElement
        if (!dock || typeof ResizeObserver !== 'function') return undefined
        const host = dock.parentElement ?? dock
        const update = (width) => setCompact(isCompactWallet(width))
        update(host.getBoundingClientRect().width)
        const observer = new ResizeObserver((entries) => {
          const entry = entries[entries.length - 1]
          if (entry !== undefined) update(entry.contentRect.width)
        })
        observer.observe(host)
        return () => { observer.disconnect() }
      }, [triggerRef])
      return compact
    }

    function useStableSlots(balanceWidth, spendWidth, tag) {
      const floors = slotFloors(tag)
      // Seed with the first reading so mounting does not need a second render
      // merely to reserve the width already displayed on the first pass.
      const [widest, setWidest] = useState(() => ({ balance: balanceWidth, spend: spendWidth }))
      useLayoutEffect(() => {
        setWidest((previous) => {
          const next = {
            balance: Math.max(previous.balance, balanceWidth),
            spend: Math.max(previous.spend, spendWidth),
          }
          return next.balance === previous.balance && next.spend === previous.spend ? previous : next
        })
      }, [balanceWidth, spendWidth])
      return {
        balance: Math.max(floors.balance, widest.balance),
        spend: Math.max(floors.spend, widest.spend),
      }
    }

    function useWalletTooltip({ open, triggerRef, t }) {
      const tooltipRef = useRef(null)
      const timerRef = useRef(null)
      const [anchor, setAnchor] = useState(null)
      const [placement, setPlacement] = useState(null)

      const dismiss = useCallback(() => {
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current)
          timerRef.current = null
        }
        setAnchor(null)
        setPlacement(null)
      }, [])

      useEffect(() => () => {
        if (timerRef.current !== null) clearTimeout(timerRef.current)
      }, [])

      useEffect(() => {
        if (open) dismiss()
      }, [open, dismiss])

      const schedule = useCallback((delay) => {
        if (open) return
        if (timerRef.current !== null) clearTimeout(timerRef.current)
        const show = () => {
          timerRef.current = null
          if (triggerRef.current !== null) {
            setPlacement(null)
            setAnchor(triggerRef.current.getBoundingClientRect())
          }
        }
        if (delay > 0) timerRef.current = setTimeout(show, delay)
        else show()
      }, [open, triggerRef])

      useLayoutEffect(() => {
        if (anchor === null || tooltipRef.current === null) return
        const bubble = tooltipRef.current
        const width = bubble.offsetWidth
        const height = bubble.offsetHeight
        const center = anchor.left + anchor.width / 2
        const left = Math.min(
          window.innerWidth - VIEWPORT_MARGIN - width / 2,
          Math.max(VIEWPORT_MARGIN + width / 2, center),
        )
        const above = anchor.top - OVERLAY_GAP
        setPlacement(above - height >= VIEWPORT_MARGIN
          ? { left, top: above, side: 'top' }
          : { left, top: anchor.bottom + OVERLAY_GAP, side: 'bottom' })
      }, [anchor])

      let tooltip = null
      if (anchor !== null && !open) {
        const style = placement === null
          ? { left: `${anchor.left + anchor.width / 2}px`, top: `${anchor.top - OVERLAY_GAP}px` }
          : { left: `${placement.left}px`, top: `${placement.top}px` }
        tooltip = createPortal(h('span', {
          ref: tooltipRef,
          className: 'dsh-wallet-tooltip',
          role: 'tooltip',
          'data-side': placement === null ? 'top' : placement.side,
          'data-session-wallet-tooltip': '',
          style,
        }, h('span', { className: 'dsh-wallet-tooltip-label' }, t('aria.open'))), document.body)
      }

      const handlers = {
        onPointerEnter: event => { if (event.pointerType !== 'touch') schedule(TOOLTIP_HOVER_DELAY_MS) },
        onPointerLeave: dismiss,
        onPointerDown: event => {
          if (event.pointerType === 'touch' || event.button === 0) dismiss()
        },
        onFocus: event => {
          if (event.currentTarget.matches(':focus-visible')) schedule(0)
        },
        onBlur: dismiss,
      }
      return { tooltip, handlers, dismiss }
    }

    class SessionWalletBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error) {
        if (typeof console !== 'undefined') console.error('[session-wallet] render failed', error)
      }

      render() {
        if (this.state.error === null) return this.props.children
        return h('span', {
          'data-session-wallet-error': '',
          role: 'status',
          style: {
            color: 'var(--dsw-alias-state-error-primary)',
            fontSize: '12px',
            lineHeight: '20px',
          },
        }, this.props.t('error.unavailable'))
      }
    }

    function WalletTrigger({
      triggerRef, panelId, open, summary, t, balanceView, spendView, slotWidths, tooltip, compact, onActivate,
    }) {
      return h('button', {
        type: 'button',
        ref: triggerRef,
        className: `dsh-session-wallet-pill${compact ? ' dsh-session-wallet-pill--compact' : ''}`,
        'data-session-wallet': '',
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        'aria-controls': panelId,
        'aria-label': summary,
        ...tooltip.handlers,
        onClick: () => {
          tooltip.dismiss()
          onActivate()
        },
      },
      h(WalletGlyph, { className: 'dsh-wallet-icon' }),
      h('span', { className: 'dsh-wallet-reading dsh-wallet-reading--balance' },
        h('span', { className: 'dsh-wallet-label' }, t('balance.label')),
        h('span', {
          className: 'dsh-wallet-value',
          style: { flexBasis: `${slotWidths.balance}ch` },
        }, balanceView.shown),
        balanceView.stale && h(StaleGlyph, { className: 'dsh-wallet-stale-mark' }),
      ),
      h('span', { className: 'dsh-wallet-reading dsh-wallet-reading--spend' },
        h('span', { className: 'dsh-wallet-sep', 'aria-hidden': true }, '·'),
        h('span', { className: 'dsh-wallet-label' }, t('spend.label')),
        h('span', {
          className: 'dsh-wallet-value',
          style: { flexBasis: `${slotWidths.spend}ch` },
        }, spendView.shown),
      ))
    }

    function DetailRows({ rows }) {
      return h('dl', { className: 'dsh-wallet-rows' }, rows.map(([label, value]) => (
        h(React.Fragment, { key: label },
          h('dt', null, label),
          h('dd', null, value),
        )
      )))
    }

    function PanelSection({ id, icon, title, value, children }) {
      return h('section', { className: 'dsh-wallet-section', 'aria-labelledby': id },
        h('div', { className: 'dsh-wallet-header' },
          h('span', { className: 'dsh-wallet-title', id },
            h(icon, { className: 'dsh-wallet-icon' }),
            title,
          ),
          h('span', { className: 'dsh-wallet-title-value' }, value),
        ),
        h('div', { className: 'dsh-wallet-rule', 'aria-hidden': true }),
        children,
      )
    }

    function WalletPanel({
      t, tag, panelId, panelRef, position, balanceView, spendView, refreshing, canRefresh, currencyNote, onRefresh,
    }) {
      const tokenUnit = t('spend.tokenUnit')
      const tokenValue = value => `${integerText(value, tag)} ${tokenUnit}`
      const balanceRows = [
        ...(balanceView.topUp === null ? [] : [[t('balance.recharge'), balanceView.topUp]]),
        ...(balanceView.bonus === null ? [] : [[t('balance.bonus'), balanceView.bonus]]),
      ]
      const tokenRows = [
        [t('spend.input'), tokenValue(spendView.tokens.uncachedInputTokens)],
        ...(spendView.tokens.cacheReadTokens > 0
          ? [[t('spend.cacheRead'), tokenValue(spendView.tokens.cacheReadTokens)]]
          : []),
        ...(spendView.tokens.cacheWriteTokens > 0
          ? [[t('spend.cacheWrite'), tokenValue(spendView.tokens.cacheWriteTokens)]]
          : []),
        [t('spend.output'), tokenValue(spendView.tokens.outputTokens)],
      ]

      return createPortal(h('div', {
        id: panelId,
        ref: panelRef,
        className: 'dsh-session-wallet-panel',
        role: 'dialog',
        'aria-label': t('title'),
        'data-session-wallet-panel': '',
        tabIndex: -1,
        style: {
          left: `${position.left}px`,
          bottom: `${position.bottom}px`,
          width: `${position.width}px`,
          maxHeight: `${position.maxHeight}px`,
        },
      },
      h(PanelSection, {
        id: `${panelId}-balance`, icon: WalletGlyph, title: t('balance.total'), value: balanceView.shown,
      },
      balanceRows.length > 0 && h(DetailRows, { rows: balanceRows }),
      balanceView.statusMessage !== null && h('div', {
        className: 'dsh-wallet-message', 'data-tone': balanceView.statusTone, role: 'status',
      }, balanceView.statusMessage),
      currencyNote !== null && h('div', { className: 'dsh-wallet-currency-note', role: 'note' }, currencyNote)),

      h(PanelSection, {
        id: `${panelId}-spend`, icon: SpendGlyph, title: t('spend.sectionTitle'), value: spendView.shown,
      },
      spendView.unpricedAttempts > 0 && h('div', { className: 'dsh-wallet-warning', role: 'note' },
        h(StaleGlyph, { className: 'dsh-wallet-warning-icon' }),
        h('div', null,
          h('strong', null, t('spend.unpricedTitle')),
          h('span', null, t('spend.unpriced', { models: spendView.modelNames })),
        ),
      ),
      spendView.known && spendView.pricedAttempts === 0 && spendView.unpricedAttempts === 0
        && h('div', { className: 'dsh-wallet-empty' }, t('spend.noUsage'))),

      spendView.totalTokens > 0 && h(PanelSection, {
        id: `${panelId}-tokens`, icon: TokensGlyph, title: t('spend.tokens'), value: tokenValue(spendView.totalTokens),
      }, h(DetailRows, { rows: tokenRows })),

      h('p', { className: 'dsh-wallet-note' },
        spendView.rateNote === null ? t('spend.note') : `${t('spend.note')} ${spendView.rateNote}`),
      (balanceView.timeLabel !== null || canRefresh) && h('div', { className: 'dsh-wallet-footer' },
        balanceView.timeLabel !== null
          ? h('span', null, balanceView.timeLabel)
          : h('span', { 'aria-hidden': true }),
        canRefresh && h('button', {
          type: 'button',
          className: 'dsh-wallet-refresh',
          'data-refresh-balance': '',
          'data-refreshing': refreshing ? 'true' : 'false',
          disabled: refreshing,
          onClick: onRefresh,
        }, h(RefreshGlyph), refreshing ? t('refreshing') : t('refresh')),
      )), document.body)
    }

    function SessionWallet({ t, useProjection, useSession, balanceStore, getLocaleId }) {
      const projection = useProjection(PROJECTION_KEY)
      const running = typeof useSession === 'function' ? useSession(snapshot => snapshot.running) : false
      const balance = useSyncExternalStore(balanceStore.subscribe, balanceStore.getSnapshot, balanceStore.getSnapshot)
      const [open, setOpen] = useState(false)
      const [position, setPosition] = useState(null)
      const triggerRef = useRef(null)
      const panelRef = useRef(null)
      const panelId = 'dsh-wallet-panel-' + React.useId().replace(/[^\w-]/g, '')
      const panelMounted = open && position !== null
      const tag = localeTag(getLocaleId())
      const refreshMs = projection && Number.isFinite(projection.refreshMs) ? projection.refreshMs : FALLBACK_REFRESH_MS
      const balanceView = useMemo(() => deriveBalanceView(balance, t, tag), [balance, t, tag])
      const spendView = useMemo(() => deriveSpendView(projection, t, tag), [projection, t, tag])
      const slotWidths = useStableSlots(
        balanceView.known ? balanceView.available.length : 0,
        spendView.known ? spendView.shown.length : 0,
        tag,
      )
      const tooltip = useWalletTooltip({ open, triggerRef, t })
      const compact = useCompactWallet(triggerRef)
      const canRefresh = balance.error !== 'unsupported'
      const currencyNote = balanceView.known && spendView.known
        && balanceView.currencies.some(currency => currency !== 'USD')
        ? t('balance.currencyNote', { currencies: balanceView.currencies.join(', ') })
        : null
      const summary = t('aria.summary', {
        balance: `${t('balance.label')}: ${balanceView.ariaValue}`,
        spend: spendView.ariaValue,
        open: t('aria.open'),
      })

      // Mount and each idle/running transition are automatic refresh triggers;
      // the store shares in-flight reads and applies the automatic throttle.
      useEffect(() => {
        void balanceStore.autoRefresh()
      }, [balanceStore, running])

      // One timer per balance store, shared by every mounted wallet. The store
      // keeps periodic reads paused while the page is hidden.
      useEffect(
        () => balanceStore.watch(refreshMs, () => document.visibilityState === 'visible'),
        [balanceStore, refreshMs],
      )

      useEffect(() => {
        const onWake = () => {
          if (document.visibilityState === 'visible') void balanceStore.autoRefresh()
        }
        document.addEventListener('visibilitychange', onWake)
        window.addEventListener('focus', onWake)
        return () => {
          document.removeEventListener('visibilitychange', onWake)
          window.removeEventListener('focus', onWake)
        }
      }, [balanceStore])

      const placePanel = useCallback(() => {
        const element = triggerRef.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        const width = Math.min(PANEL_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2)
        const centered = rect.left + rect.width / 2 - width / 2
        const left = Math.max(VIEWPORT_MARGIN, Math.min(window.innerWidth - VIEWPORT_MARGIN - width, centered))
        setPosition({
          left,
          bottom: Math.max(VIEWPORT_MARGIN, window.innerHeight - rect.top + OVERLAY_GAP),
          width,
          maxHeight: Math.max(120, rect.top - VIEWPORT_MARGIN - OVERLAY_GAP),
        })
      }, [])

      useLayoutEffect(() => {
        if (open) placePanel()
      }, [open, placePanel])

      useEffect(() => {
        if (!open) return undefined
        const closeIfOutside = (event) => {
          if (triggerRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return
          setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          setOpen(false)
          triggerRef.current?.focus()
        }
        const onResize = () => {
          if (panelRef.current?.contains(document.activeElement)) triggerRef.current?.focus()
          setOpen(false)
        }
        document.addEventListener('pointerdown', closeIfOutside, true)
        document.addEventListener('click', closeIfOutside, true)
        document.addEventListener('keydown', onKeyDown)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('pointerdown', closeIfOutside, true)
          document.removeEventListener('click', closeIfOutside, true)
          document.removeEventListener('keydown', onKeyDown)
          window.removeEventListener('resize', onResize)
        }
      }, [open])

      useEffect(() => {
        if (panelMounted) panelRef.current?.focus({ preventScroll: true })
      }, [panelMounted])

      return h(React.Fragment, null,
        h(WalletTrigger, {
          triggerRef,
          panelId,
          open,
          summary,
          t,
          balanceView,
          spendView,
          slotWidths,
          tooltip,
          compact,
          onActivate: () => setOpen(value => !value),
        }),
        tooltip.tooltip,
        panelMounted && h(WalletPanel, {
          t,
          tag,
          panelId,
          panelRef,
          position,
          balanceView,
          spendView,
          refreshing: balance.refreshing,
          canRefresh,
          currencyNote,
          onRefresh: () => { void balanceStore.refresh() },
        }),
      )
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.account'],
      /** Pure helpers exposed only for the Node contract tests; not used by the module loader. */
      __test: Object.freeze({
        createBalanceStore,
        deriveBalanceView,
        deriveSpendView,
        formatEstimatedUsd,
        formatWalletList,
        isCompactWallet,
        normalizeWallets,
        slotFloors,
      }),
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTS), 'session-wallet: dictionaries')
        ctx.effect(installWalletStyles, 'session-wallet: styles')
        const balanceStore = createBalanceStore(ctx)
        ctx.effect(() => () => { balanceStore.dispose() }, 'session-wallet: balance reads')
        function SessionWalletEntry(props) {
          return h(SessionWalletBoundary, { t: props.t },
            h(SessionWallet, {
              ...props,
              balanceStore,
              getLocaleId: () => ctx.locale.getSnapshot().active,
            }),
          )
        }
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'session-wallet',
          order: 2,
          locale: NS,
        }, SessionWalletEntry))
      },
    }
  },
})
