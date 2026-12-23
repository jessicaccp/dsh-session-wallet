window.__ModuleLoader__.load({
  id: '@local/session-wallet',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement
    const {
      useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore,
    } = React

    const NS = 'sessionWallet'
    const DEFAULT_REFRESH_MS = 30_000
    const CLIENT_VERSION = (typeof process !== 'undefined' && process.env && process.env.DSH_CLIENT_VERSION) || '0.3.0-rc.5'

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
        'spend.note': 'Local estimate based on DeepSeek’s published API rates, including peak and off-peak pricing. It is not an official invoice.',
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
        'spend.note': 'Estimativa local pelas tarifas públicas da API DeepSeek, com preço de pico e fora de pico. Não é a fatura oficial.',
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
.dsh-wallet-title .dsh-wallet-icon {
  color: var(--dsw-alias-brand-primary);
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
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsh-wallet-sep {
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

    function localeTag(id) {
      const base = String(id || 'en').toLowerCase()
      if (base === 'pt' || base.startsWith('pt-')) return 'pt-BR'
      if (base === 'zh' || base.startsWith('zh-')) return 'zh-CN'
      if (base === 'ja' || base.startsWith('ja-')) return 'ja-JP'
      if (base === 'es' || base.startsWith('es-')) return 'es-ES'
      if (base === 'fr' || base.startsWith('fr-')) return 'fr-FR'
      if (base === 'de' || base.startsWith('de-')) return 'de-DE'
      if (base === 'ru' || base.startsWith('ru-')) return 'ru-RU'
      return base || 'en'
    }

    function numberText(value, minimumFractionDigits, maximumFractionDigits, tag) {
      try {
        return new Intl.NumberFormat(tag, { minimumFractionDigits, maximumFractionDigits }).format(value)
      } catch {
        return Number(value).toFixed(maximumFractionDigits)
      }
    }

    function integerText(value, tag) {
      try {
        return new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(value)
      } catch {
        return String(value)
      }
    }

    function timeText(timestamp, tag) {
      try {
        return new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(timestamp))
      } catch {
        return new Date(timestamp).toLocaleTimeString()
      }
    }

    function walletSymbol(currency, tag) {
      if (currency === 'CNY') return '¥'
      return tag.toLowerCase().startsWith('en') ? '$' : 'US$'
    }

    function formatWalletAmount(currency, value, tag) {
      const symbol = walletSymbol(currency, tag)
      if (value === 0) return symbol + numberText(0, 2, 2, tag)
      if (value < 0) {
        const magnitude = Math.abs(value)
        if (magnitude < 0.01) return '-' + symbol + numberText(0.01, 2, 2, tag)
        return '-' + symbol + numberText(magnitude, 2, 2, tag)
      }
      if (value < 0.01) return '<' + symbol + numberText(0.01, 2, 2, tag)
      return symbol + numberText(value, 2, 2, tag)
    }

    function formatWalletList(wallets, tag) {
      if (!Array.isArray(wallets)) return null
      const sums = new Map()
      for (const wallet of wallets) {
        if (!wallet || (wallet.currency !== 'USD' && wallet.currency !== 'CNY')) continue
        const amount = Number(wallet.balance)
        if (!Number.isFinite(amount)) continue
        sums.set(wallet.currency, (sums.get(wallet.currency) || 0) + amount)
      }
      if (sums.size === 0) return null
      return [...sums.entries()].map(([currency, value]) => formatWalletAmount(currency, value, tag)).join(' · ')
    }

    function formatEstimatedUsd(nanos, tag) {
      const value = nanos / 1_000_000_000
      const symbol = tag.toLowerCase().startsWith('en') ? '$' : 'US$'
      // Four fixed decimal places keep the reading's glyph width stable while
      // the estimate grows. A positive sub-resolution amount shows one unit
      // of the last displayed place instead of collapsing to zero.
      const shown = Number.isFinite(value) && value > 0 && value < 0.00005 ? 0.0001 : value
      const safe = Number.isFinite(shown) && shown > 0 ? shown : 0
      return symbol + numberText(safe, 4, 4, tag)
    }

    function createBalanceStore(ctx) {
      let state = {
        status: 'idle',
        topUpWallets: [],
        bonusWallets: [],
        hasBalance: false,
        updatedAt: 0,
        error: null,
        refreshing: false,
      }
      const listeners = new Set()
      let inflight = null
      let disposed = false

      function publish(patch) {
        if (disposed) return
        state = { ...state, ...patch }
        for (const listener of listeners) listener()
      }

      function refresh() {
        if (disposed) return Promise.resolve()
        if (inflight !== null) return inflight
        const remote = typeof ctx.get === 'function' ? ctx.get('remote') : ctx.remote
        const account = remote && remote.account
        if (!account || typeof account.getBalance !== 'function') {
          publish({ status: state.hasBalance ? 'stale' : 'failed', error: 'unsupported', refreshing: false })
          return Promise.resolve()
        }
        const snapshot = ctx.locale.getSnapshot()
        const metadata = {
          version: CLIENT_VERSION,
          locale: snapshot.active || 'en',
          timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
        }
        publish({ refreshing: true })
        let request
        request = (async () => {
          try {
            const result = await account.getBalance(metadata)
            if (disposed) return
            if (!result || result.ok !== true) {
              publish({ status: state.hasBalance ? 'stale' : 'failed', error: 'remote', refreshing: false })
              return
            }
            const value = result.value
            if (value === null) {
              publish({
                status: 'signedOut', topUpWallets: [], bonusWallets: [], hasBalance: false,
                updatedAt: 0, error: null, refreshing: false,
              })
              return
            }
            if (value.status === 'ready') {
              publish({
                status: 'ready',
                topUpWallets: Array.isArray(value.value) ? value.value : [],
                bonusWallets: Array.isArray(value.bonusWallets) ? value.bonusWallets : [],
                hasBalance: true,
                updatedAt: Date.now(),
                error: null,
                refreshing: false,
              })
            } else {
              publish({ status: state.hasBalance ? 'stale' : 'failed', error: 'balance', refreshing: false })
            }
          } catch {
            if (!disposed) publish({ status: state.hasBalance ? 'stale' : 'failed', error: 'network', refreshing: false })
          }
        })().finally(() => {
          if (inflight === request) inflight = null
        })
        inflight = request
        return request
      }

      function dispose() {
        disposed = true
        inflight = null
        listeners.clear()
      }

      return {
        getSnapshot: () => state,
        subscribe(listener) {
          if (disposed) return () => {}
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        refresh,
        dispose,
      }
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

    function SessionWallet({ t, useProjection, useSession, balanceStore, getLocaleId }) {
      const projection = useProjection('sessionWallet')
      const running = typeof useSession === 'function' ? useSession(snapshot => snapshot.running) : false
      const balance = useSyncExternalStore(balanceStore.subscribe, balanceStore.getSnapshot, balanceStore.getSnapshot)
      const [open, setOpen] = useState(false)
      const [position, setPosition] = useState(null)
      const triggerRef = useRef(null)
      const panelRef = useRef(null)
      const tooltipRef = useRef(null)
      const tooltipTimer = useRef(null)
      const [tooltipAnchor, setTooltipAnchor] = useState(null)
      const [tooltipPlacement, setTooltipPlacement] = useState(null)
      const panelId = 'dsh-wallet-panel-' + React.useId().replace(/[^\w-]/g, '')
      const panelMounted = open && position !== null
      const tag = localeTag(getLocaleId())
      const refreshMs = projection && Number.isFinite(projection.refreshMs) ? projection.refreshMs : DEFAULT_REFRESH_MS
      // Reserve each numeric slot for the widest value already rendered in
      // this mount, starting from a slot wide enough for a typical loaded
      // balance/cost so the cold-load placeholder cannot collapse the dock.
      const balanceSlotRef = useRef(tag.startsWith('pt') ? 8 : 6)
      const spendSlotRef = useRef(tag.startsWith('pt') ? 10 : 8)

      useEffect(() => {
        void balanceStore.refresh()
      }, [balanceStore])

      useEffect(() => {
        void balanceStore.refresh()
      }, [balanceStore, running])

      useEffect(() => {
        if (!(refreshMs > 0)) return undefined
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible') void balanceStore.refresh()
        }, refreshMs)
        return () => clearInterval(timer)
      }, [balanceStore, refreshMs])

      useEffect(() => {
        const onVisibility = () => {
          if (document.visibilityState === 'visible') void balanceStore.refresh()
        }
        document.addEventListener('visibilitychange', onVisibility)
        return () => document.removeEventListener('visibilitychange', onVisibility)
      }, [balanceStore])

      const placePanel = useCallback(() => {
        const element = triggerRef.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        const margin = 12
        const width = Math.min(348, window.innerWidth - margin * 2)
        const centered = rect.left + rect.width / 2 - width / 2
        const left = Math.max(margin, Math.min(window.innerWidth - margin - width, centered))
        setPosition({
          left,
          bottom: Math.max(margin, window.innerHeight - rect.top + 8),
          width,
          maxHeight: Math.max(120, rect.top - margin - 8),
        })
      }, [])

      useLayoutEffect(() => {
        if (open) placePanel()
      }, [open, placePanel])

      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          if (triggerRef.current && triggerRef.current.contains(event.target)) return
          if (panelRef.current && panelRef.current.contains(event.target)) return
          setOpen(false)
        }
        const onClick = (event) => {
          if (triggerRef.current && triggerRef.current.contains(event.target)) return
          if (panelRef.current && panelRef.current.contains(event.target)) return
          setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          setOpen(false)
          if (triggerRef.current) triggerRef.current.focus()
        }
        const onResize = () => setOpen(false)
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('click', onClick, true)
        document.addEventListener('keydown', onKeyDown)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('click', onClick, true)
          document.removeEventListener('keydown', onKeyDown)
          window.removeEventListener('resize', onResize)
        }
      }, [open])

      useEffect(() => {
        if (panelMounted && panelRef.current) panelRef.current.focus({ preventScroll: true })
      }, [panelMounted])

      useEffect(() => () => {
        if (tooltipTimer.current !== null) clearTimeout(tooltipTimer.current)
      }, [])

      useLayoutEffect(() => {
        if (tooltipAnchor === null || tooltipRef.current === null) return
        const bubble = tooltipRef.current
        const width = bubble.offsetWidth
        const height = bubble.offsetHeight
        const margin = 12
        const center = tooltipAnchor.left + tooltipAnchor.width / 2
        const left = Math.min(window.innerWidth - margin - width / 2, Math.max(margin + width / 2, center))
        const above = tooltipAnchor.top - 8
        if (above - height >= margin) {
          setTooltipPlacement({ left, top: above, side: 'top' })
        } else {
          setTooltipPlacement({ left, top: tooltipAnchor.bottom + 8, side: 'bottom' })
        }
      }, [tooltipAnchor])

      const topUp = formatWalletList(balance.topUpWallets, tag)
      const bonus = formatWalletList(balance.bonusWallets, tag)
      const available = formatWalletList([...balance.topUpWallets, ...balance.bonusWallets], tag)
      const balanceKnown = available !== null
      if (balanceKnown) balanceSlotRef.current = Math.max(balanceSlotRef.current, available.length)
      const balanceStale = balance.status === 'stale' && balanceKnown
      const balanceLoading = balance.status === 'idle' || (balance.refreshing && !balanceKnown)
      const balanceShown = balanceKnown ? available : balanceLoading ? '…' : '—'
      const balanceAriaValue = balanceKnown
        ? (balanceStale ? `${available}, ${t('balance.staleShort')}` : available)
        : balanceLoading
          ? t('balance.loadingShort')
          : balance.status === 'signedOut'
            ? t('balance.signedOutShort')
            : balance.error === 'unsupported'
              ? t('balance.unsupportedShort')
              : t('balance.failedShort')

      const balanceCurrencies = [...new Set(
        [...balance.topUpWallets, ...balance.bonusWallets]
          .filter(wallet => wallet && (wallet.currency === 'USD' || wallet.currency === 'CNY'))
          .map(wallet => wallet.currency),
      )]
      const canRefresh = balance.error !== 'unsupported'

      const spendKnown = projection !== undefined
      const costNanos = spendKnown ? projection.estimatedCostNanos : 0
      const unpricedAttempts = spendKnown ? projection.unpricedAttempts : 0
      const unpricedModels = spendKnown ? projection.unpricedModels : []
      const pricedAttempts = spendKnown ? projection.pricedAttempts : 0
      const tokens = spendKnown ? {
        uncachedInputTokens: projection.uncachedInputTokens,
        cacheReadTokens: projection.cacheReadTokens,
        cacheWriteTokens: projection.cacheWriteTokens,
        outputTokens: projection.outputTokens,
      } : { uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 }
      const totalTokens = tokens.uncachedInputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens + tokens.outputTokens
      const costNumber = formatEstimatedUsd(costNanos, tag)
      const costPrefix = unpricedAttempts > 0 ? '≥' : '~'
      const spendShown = spendKnown ? costPrefix + costNumber : '…'
      if (spendKnown) spendSlotRef.current = Math.max(spendSlotRef.current, spendShown.length)
      const spendAriaValue = spendKnown
        ? t(unpricedAttempts > 0 ? 'spend.atLeast' : 'spend.about', { value: costNumber })
        : t('spend.loadingShort')
      const summary = t('aria.summary', {
        balance: `${t('balance.label')}: ${balanceAriaValue}`,
        spend: spendAriaValue,
        open: t('aria.open'),
      })

      let statusMessage = null
      let statusTone = 'neutral'
      if (balance.status === 'idle') {
        statusMessage = t('balance.loading')
      } else if (balance.status === 'signedOut') {
        statusMessage = t('balance.signedOut')
      } else if (balance.status === 'stale') {
        statusMessage = balance.error === 'unsupported' ? t('balance.unsupported') : t('balance.stale')
        statusTone = 'warn'
      } else if (balance.error === 'unsupported') {
        statusMessage = t('balance.unsupported')
        statusTone = 'warn'
      } else if (balance.status === 'failed') {
        statusMessage = t('balance.failed')
        statusTone = 'error'
      }

      const modelNames = unpricedModels.map(name => {
        if (name === 'unknown/unknown') return t('spend.unknownModel')
        return name.split('/').map(part => part === 'unknown' ? t('spend.unknownModel') : part).join('/')
      }).join(', ')

      let timeLabel = null
      if (balanceKnown && balance.updatedAt > 0) {
        const time = timeText(balance.updatedAt, tag)
        timeLabel = t(balance.status === 'stale' ? 'balance.lastKnown' : 'balance.updated', { time })
      }
      const currencyNote = balanceKnown && spendKnown && balanceCurrencies.some(currency => currency !== 'USD')
        ? t('balance.currencyNote', { currencies: balanceCurrencies.join(', ') })
        : null

      const dismissTooltip = () => {
        if (tooltipTimer.current !== null) {
          clearTimeout(tooltipTimer.current)
          tooltipTimer.current = null
        }
        setTooltipAnchor(null)
        setTooltipPlacement(null)
      }

      const scheduleTooltip = delay => {
        if (open) return
        if (tooltipTimer.current !== null) clearTimeout(tooltipTimer.current)
        const show = () => {
          tooltipTimer.current = null
          if (triggerRef.current === null) return
          setTooltipPlacement(null)
          setTooltipAnchor(triggerRef.current.getBoundingClientRect())
        }
        if (delay > 0) tooltipTimer.current = setTimeout(show, delay)
        else show()
      }

      const pill = h('button', {
        type: 'button',
        ref: triggerRef,
        className: 'dsh-session-wallet-pill',
        'data-session-wallet': '',
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        'aria-controls': panelId,
        'aria-label': summary,
        onPointerEnter: event => { if (event.pointerType !== 'touch') scheduleTooltip(200) },
        onPointerLeave: dismissTooltip,
        onPointerDown: event => {
          if (event.pointerType === 'touch' || event.button === 0) dismissTooltip()
        },
        onFocus: event => {
          if (event.currentTarget.matches(':focus-visible')) scheduleTooltip(0)
        },
        onBlur: dismissTooltip,
        onClick: () => {
          dismissTooltip()
          setOpen(value => !value)
        },
      },
      h(WalletGlyph, { className: 'dsh-wallet-icon' }),
      h('span', { className: 'dsh-wallet-reading dsh-wallet-reading--balance' },
        h('span', { className: 'dsh-wallet-label' }, t('balance.label')),
        h('span', {
          className: 'dsh-wallet-value',
          style: { minWidth: `${balanceSlotRef.current}ch` },
        }, balanceShown),
        balanceStale && h(StaleGlyph, { className: 'dsh-wallet-stale-mark' }),
      ),
      h('span', { className: 'dsh-wallet-sep', 'aria-hidden': true }, '·'),
      h('span', { className: 'dsh-wallet-reading' },
        h('span', { className: 'dsh-wallet-label' }, t('spend.label')),
        h('span', {
          className: 'dsh-wallet-value',
          style: { minWidth: `${spendSlotRef.current}ch` },
        }, spendShown),
      ))

      let tooltip = null
      if (tooltipAnchor !== null && !open) {
        const placement = tooltipPlacement
        tooltip = createPortal(h('span', {
          ref: tooltipRef,
          className: 'dsh-wallet-tooltip',
          role: 'tooltip',
          'data-side': placement === null ? 'top' : placement.side,
          'data-session-wallet-tooltip': '',
          style: placement === null
            ? {
                left: `${tooltipAnchor.left + tooltipAnchor.width / 2}px`,
                top: `${tooltipAnchor.top - 8}px`,
              }
            : { left: `${placement.left}px`, top: `${placement.top}px` },
        }, h('span', { className: 'dsh-wallet-tooltip-label' }, t('aria.open'))), document.body)
      }

      let panel = null
      if (panelMounted) {
        const balanceTitleId = panelId + '-balance'
        const spendTitleId = panelId + '-spend'
        const tokensTitleId = panelId + '-tokens'
        const tokenUnit = t('spend.tokenUnit')
        const tokenValue = value => `${integerText(value, tag)} ${tokenUnit}`
        panel = createPortal(h('div', {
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
        h('section', { className: 'dsh-wallet-section', 'aria-labelledby': balanceTitleId },
          h('div', { className: 'dsh-wallet-header' },
            h('span', { className: 'dsh-wallet-title', id: balanceTitleId },
              h(WalletGlyph, { className: 'dsh-wallet-icon' }),
              t('balance.total'),
            ),
            h('span', { className: 'dsh-wallet-title-value' }, balanceShown),
          ),
          h('div', { className: 'dsh-wallet-rule', 'aria-hidden': true }),
          (topUp !== null || bonus !== null) && h('dl', { className: 'dsh-wallet-rows' },
            topUp !== null && h(React.Fragment, null,
              h('dt', null, t('balance.recharge')),
              h('dd', null, topUp),
            ),
            bonus !== null && h(React.Fragment, null,
              h('dt', null, t('balance.bonus')),
              h('dd', null, bonus),
            ),
          ),
          statusMessage !== null && h('div', { className: 'dsh-wallet-message', 'data-tone': statusTone, role: 'status' }, statusMessage),
          currencyNote !== null && h('div', { className: 'dsh-wallet-currency-note', role: 'note' }, currencyNote),
        ),
        h('section', { className: 'dsh-wallet-section', 'aria-labelledby': spendTitleId },
          h('div', { className: 'dsh-wallet-header' },
            h('span', { className: 'dsh-wallet-title', id: spendTitleId },
              h(SpendGlyph, { className: 'dsh-wallet-icon' }),
              t('spend.sectionTitle'),
            ),
            h('span', { className: 'dsh-wallet-title-value' }, spendShown),
          ),
          h('div', { className: 'dsh-wallet-rule', 'aria-hidden': true }),
          unpricedAttempts > 0 && h('div', { className: 'dsh-wallet-warning', role: 'note' },
            h(StaleGlyph, { className: 'dsh-wallet-warning-icon' }),
            h('div', null,
              h('strong', null, t('spend.unpricedTitle')),
              h('span', null, t('spend.unpriced', { models: modelNames })),
            ),
          ),
          spendKnown && pricedAttempts === 0 && unpricedAttempts === 0 && h('div', { className: 'dsh-wallet-empty' }, t('spend.noUsage')),
        ),
        totalTokens > 0 && h('section', { className: 'dsh-wallet-section', 'aria-labelledby': tokensTitleId },
          h('div', { className: 'dsh-wallet-header' },
            h('span', { className: 'dsh-wallet-title', id: tokensTitleId },
              h(TokensGlyph, { className: 'dsh-wallet-icon' }),
              t('spend.tokens'),
            ),
            h('span', { className: 'dsh-wallet-title-value' }, tokenValue(totalTokens)),
          ),
          h('div', { className: 'dsh-wallet-rule', 'aria-hidden': true }),
          h('dl', { className: 'dsh-wallet-rows' },
            h('dt', null, t('spend.input')),
            h('dd', null, tokenValue(tokens.uncachedInputTokens)),
            tokens.cacheReadTokens > 0 && h(React.Fragment, null,
              h('dt', null, t('spend.cacheRead')),
              h('dd', null, tokenValue(tokens.cacheReadTokens)),
            ),
            tokens.cacheWriteTokens > 0 && h(React.Fragment, null,
              h('dt', null, t('spend.cacheWrite')),
              h('dd', null, tokenValue(tokens.cacheWriteTokens)),
            ),
            h('dt', null, t('spend.output')),
            h('dd', null, tokenValue(tokens.outputTokens)),
          ),
        ),
        h('p', { className: 'dsh-wallet-note' }, t('spend.note')),
        (timeLabel !== null || canRefresh) && h('div', { className: 'dsh-wallet-footer' },
          timeLabel !== null ? h('span', null, timeLabel) : h('span', { 'aria-hidden': true }),
          canRefresh && h('button', {
            type: 'button',
            className: 'dsh-wallet-refresh',
            'data-refresh-balance': '',
            'data-refreshing': balance.refreshing ? 'true' : 'false',
            disabled: balance.refreshing,
            onClick: () => { void balanceStore.refresh() },
          }, h(RefreshGlyph), balance.refreshing ? t('refreshing') : t('refresh')),
        )), document.body)
      }

      return h(React.Fragment, null, h('style', { 'data-session-wallet-style': '' }, CSS), pill, tooltip, panel)
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.account'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTS), 'session-wallet: dictionaries')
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
