import React from 'react'
import { StaleGlyph, WalletGlyph } from './icons.js'

const h = React.createElement

export function WalletTrigger({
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
    }, balanceView.displayText),
    balanceView.stale && h(StaleGlyph, { className: 'dsh-wallet-stale-mark' }),
  ),
  h('span', { className: 'dsh-wallet-reading dsh-wallet-reading--spend' },
    h('span', { className: 'dsh-wallet-sep', 'aria-hidden': true }, '·'),
    h('span', { className: 'dsh-wallet-label' }, t('spend.label')),
    h('span', {
      className: 'dsh-wallet-value',
      style: { flexBasis: `${slotWidths.spend}ch` },
    }, spendView.displayText),
  ))
}
