import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { DEFAULT_REFRESH_MS, PROJECTION_KEY } from '../shared/protocol.js'
import { BALANCE_ERRORS } from './balance-state.js'
import { useCompactWallet } from './compact-wallet.js'
import { localeTag } from './formatting.js'
import { useStableSlots, useWalletTooltip } from './hooks.js'
import { OVERLAY_GAP, PANEL_WIDTH, VIEWPORT_MARGIN } from './layout.js'
import { deriveBalanceView, deriveSpendView } from './view-model.js'
import { WalletPanel } from './wallet-panel.js'
import { WalletTrigger } from './wallet-trigger.js'

const h = React.createElement

export class SessionWalletBoundary extends React.Component {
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

export function SessionWallet({ t, useProjection, useSession, balanceStore, getLocaleId }) {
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
  const refreshMs = projection && Number.isFinite(projection.refreshMs) ? projection.refreshMs : DEFAULT_REFRESH_MS
  const balanceView = useMemo(() => deriveBalanceView(balance, t, tag), [balance, t, tag])
  const spendView = useMemo(() => deriveSpendView(projection, t, tag), [projection, t, tag])
  const slotWidths = useStableSlots(
    balanceView.known ? balanceView.formattedTotal.length : 0,
    spendView.known ? spendView.displayText.length : 0,
    tag,
  )
  const tooltip = useWalletTooltip({ open, triggerRef, t })
  const compact = useCompactWallet(triggerRef)
  const canRefresh = balance.error !== BALANCE_ERRORS.UNSUPPORTED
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
