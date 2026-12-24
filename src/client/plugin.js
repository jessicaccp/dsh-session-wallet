import React from 'react'
import { createBalanceStore } from './balance-store.js'
import { isCompactWallet } from './compact-wallet.js'
import { DICTS, NS } from './dictionaries.js'
import { formatEstimatedUsd, formatWalletList, normalizeWallets } from './formatting.js'
import { SessionWallet, SessionWalletBoundary } from './session-wallet.js'
import { installWalletStyles } from './styles.js'
import { deriveBalanceView, deriveSpendView, slotFloors } from './view-model.js'

const h = React.createElement

/**
 * Client half of Session wallet. The host owns the durable spend fold and the
 * existing DeepSeek account Remote owns balance reads; this side only renders
 * the reading/panel and keeps one shared balance store per activation.
 */
const walletPlugin = {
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

export default walletPlugin
