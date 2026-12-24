import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { OVERLAY_GAP, TOOLTIP_HOVER_DELAY_MS, VIEWPORT_MARGIN } from './layout.js'
import { slotFloors } from './view-model.js'

const h = React.createElement

export function useStableSlots(balanceWidth, spendWidth, tag) {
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

export function useWalletTooltip({ open, triggerRef, t }) {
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
