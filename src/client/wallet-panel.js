import React from 'react'
import { createPortal } from 'react-dom'
import { integerText } from './formatting.js'
import { RefreshGlyph, SpendGlyph, StaleGlyph, TokensGlyph, WalletGlyph } from './icons.js'

const h = React.createElement

function DetailRows({ rows }) {
  return h('dl', { className: 'dsh-wallet-rows' }, rows.map(([label, value]) => (
    h(React.Fragment, { key: label },
      h('dt', null, label),
      h('dd', null, value),
    )
  )))
}

/**
 * @param {{id:string, icon:any, title:any, value:any, children?:any}} props
 */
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

export function WalletPanel({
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
    id: `${panelId}-balance`, icon: WalletGlyph, title: t('balance.total'), value: balanceView.displayText,
  },
  balanceRows.length > 0 && h(DetailRows, { rows: balanceRows }),
  balanceView.statusMessage !== null && h('div', {
    className: 'dsh-wallet-message', 'data-tone': balanceView.statusTone, role: 'status',
  }, balanceView.statusMessage),
  currencyNote !== null && h('div', { className: 'dsh-wallet-currency-note', role: 'note' }, currencyNote)),

  h(PanelSection, {
    id: `${panelId}-spend`, icon: SpendGlyph, title: t('spend.sectionTitle'), value: spendView.displayText,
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
