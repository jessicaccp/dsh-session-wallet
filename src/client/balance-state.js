import { normalizeWallets } from './formatting.js'

/** Error codes shown by the balance area; keep comparisons typed through this map. */
export const BALANCE_ERRORS = Object.freeze({
  UNSUPPORTED: 'unsupported',
  NETWORK: 'network',
  REMOTE: 'remote',
  BALANCE: 'balance',
  TIMEOUT: 'timeout',
})

export function initialBalanceSnapshot() {
  return {
    status: 'idle',
    topUpWallets: [],
    bonusWallets: [],
    updatedAt: 0,
    error: null,
    refreshing: false,
  }
}

export function sameWalletList(left, right) {
  return left.length === right.length && left.every((wallet, index) => {
    const other = right[index]
    return other !== undefined && wallet.currency === other.currency && Object.is(wallet.amount, other.amount)
  })
}

export function sameBalanceSnapshot(left, right) {
  return left.status === right.status
    && left.updatedAt === right.updatedAt
    && left.error === right.error
    && left.refreshing === right.refreshing
    && sameWalletList(left.topUpWallets, right.topUpWallets)
    && sameWalletList(left.bonusWallets, right.bonusWallets)
}

export function hasRenderableBalance(state) {
  return state.topUpWallets.length > 0 || state.bonusWallets.length > 0
}

/**
 * Pure balance snapshot transition. Transport and timing stay in
 * `balance-store.js`; this module owns only the visible snapshot shape.
 * @param {ReturnType<typeof initialBalanceSnapshot>} state
 * @param {{type:'refreshing'} | {type:'signedOut'} | {type:'success', value:{value:unknown, bonusWallets:unknown}, at:number} | {type:'failure', error:string}} action
 */
export function reduceBalanceSnapshot(state, action) {
  switch (action.type) {
    case 'refreshing':
      return { ...state, refreshing: true }
    case 'signedOut':
      return {
        status: 'signedOut',
        topUpWallets: [],
        bonusWallets: [],
        updatedAt: 0,
        error: null,
        refreshing: false,
      }
    case 'success': {
      const topUpWallets = normalizeWallets(action.value.value)
      const bonusWallets = normalizeWallets(action.value.bonusWallets)
      const hasValue = topUpWallets.length > 0 || bonusWallets.length > 0
      return {
        status: hasValue ? 'ready' : 'empty',
        topUpWallets,
        bonusWallets,
        updatedAt: hasValue ? action.at : 0,
        error: null,
        refreshing: false,
      }
    }
    case 'failure':
      return {
        ...state,
        status: hasRenderableBalance(state) ? 'stale' : 'failed',
        error: action.error,
        refreshing: false,
      }
    default:
      return state
  }
}
