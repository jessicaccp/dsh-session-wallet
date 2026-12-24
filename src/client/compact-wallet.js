import { useLayoutEffect, useState } from 'react'
import { COMPACT_WALLET_MAX_HOST_WIDTH } from '../shared/protocol.js'
import { observeComposerHostWidth, observeViewportWidth } from './composer-host.js'

/**
 * Below this width the dock shows only the wallet icon and the balance value.
 * Measured host widths in DSH desktop are ~1601px closed and ~361px with the
 * right sidebar open; the threshold sits between the two layouts.
 */
export function isCompactWallet(hostWidth) {
  return hostWidth < COMPACT_WALLET_MAX_HOST_WIDTH
}

export function useCompactWallet(triggerRef) {
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const update = width => setCompact(isCompactWallet(width))
    return observeComposerHostWidth(triggerRef.current, update) ?? observeViewportWidth(update)
  }, [triggerRef])
  return compact
}
