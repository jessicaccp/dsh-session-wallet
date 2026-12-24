import {
  AUTO_REFRESH_MIN_GAP_MS, BALANCE_REQUEST_TIMEOUT_MS, DEFAULT_REFRESH_MS, MAX_NETWORK_BACKOFF_MS,
} from '../shared/protocol.js'
import { createBalanceScheduler } from './balance-scheduler.js'
import {
  BALANCE_ERRORS, initialBalanceSnapshot, reduceBalanceSnapshot, sameBalanceSnapshot,
} from './balance-state.js'
import { accountRemote, balanceMetadata } from './balance-transport.js'

export function createBalanceStore(ctx, options = {}) {
  const now = options.now ?? (() => Date.now())
  const scheduleTimeout = options.setTimeout ?? ((callback, delay) => setTimeout(callback, delay))
  const cancelTimeout = options.clearTimeout ?? (id => clearTimeout(id))
  const requestTimeoutMs = options.requestTimeoutMs ?? BALANCE_REQUEST_TIMEOUT_MS

  let state = initialBalanceSnapshot()
  const listeners = new Set()
  let inflight = null
  let disposed = false
  let failureStreak = 0
  let retryAt = 0
  let lastAttemptAt = -Infinity
  let activeAttempt = null

  function commit(next) {
    if (disposed || sameBalanceSnapshot(state, next)) return
    state = next
    for (const listener of listeners) listener()
  }

  function retryDelayMs() {
    const base = scheduler.pollIntervalMs() || DEFAULT_REFRESH_MS
    const cap = Math.max(base, MAX_NETWORK_BACKOFF_MS)
    return Math.min(cap, base * 2 ** Math.min(failureStreak - 1, 10))
  }

  function noteSuccess() {
    failureStreak = 0
    retryAt = 0
  }

  function fail(error) {
    if (error === BALANCE_ERRORS.UNSUPPORTED) {
      failureStreak = 0
      retryAt = 0
    } else {
      failureStreak += 1
      retryAt = now() + retryDelayMs()
    }
    commit(reduceBalanceSnapshot(state, { type: 'failure', error }))
  }

  function publishSignedOut() {
    noteSuccess()
    commit(reduceBalanceSnapshot(state, { type: 'signedOut' }))
  }

  function publishBalance(value) {
    noteSuccess()
    commit(reduceBalanceSnapshot(state, { type: 'success', value, at: now() }))
  }

  const scheduler = createBalanceScheduler({
    scheduleTimeout,
    cancelTimeout,
    onTick: () => { void autoRefresh() },
  })

  function watch(refreshMs, isActive = () => true) {
    return scheduler.watch(refreshMs, isActive)
  }

  function request(account, manual) {
    // getBalance is a direct account Remote operation and exposes no
    // AbortSignal (only its streams do). A timed-out or disposed read ignores
    // late responses instead of cancelling the HTTP request. Only one logical
    // attempt is tracked at a time; an abandoned call may still finish in the
    // background, and its late result is ignored.
    if (manual) commit(reduceBalanceSnapshot(state, { type: 'refreshing' }))
    lastAttemptAt = now()
    const metadata = balanceMetadata(ctx)
    const attempt = { active: true, timeoutId: null, cancel: null }

    let resolveTimeout
    const timeout = new Promise(resolve => { resolveTimeout = resolve })
    attempt.cancel = () => {
      attempt.active = false
      if (attempt.timeoutId !== null) {
        cancelTimeout(attempt.timeoutId)
        attempt.timeoutId = null
      }
      resolveTimeout()
    }
    attempt.timeoutId = scheduleTimeout(() => {
      if (!attempt.active) return
      attempt.active = false
      attempt.timeoutId = null
      if (!disposed) fail(BALANCE_ERRORS.TIMEOUT)
      resolveTimeout()
    }, requestTimeoutMs)

    const read = (async () => {
      let result
      try {
        result = await account.getBalance(metadata)
      } catch {
        if (disposed || !attempt.active) return
        attempt.active = false
        fail(BALANCE_ERRORS.NETWORK)
        return
      }
      if (disposed || !attempt.active) return
      attempt.active = false
      try {
        if (!result || result.ok !== true) {
          fail(BALANCE_ERRORS.REMOTE)
          return
        }
        const value = result.value
        if (value === null) publishSignedOut()
        else if (value.status === 'ready') publishBalance(value)
        else fail(BALANCE_ERRORS.BALANCE)
      } catch {
        if (!disposed) fail(BALANCE_ERRORS.NETWORK)
      }
    })()

    let pending
    pending = Promise.race([read, timeout]).finally(() => {
      if (attempt.timeoutId !== null) {
        cancelTimeout(attempt.timeoutId)
        attempt.timeoutId = null
      }
      if (activeAttempt === attempt) activeAttempt = null
      if (inflight === pending) inflight = null
    })
    activeAttempt = attempt
    inflight = pending
    return pending
  }

  function begin(manual) {
    const account = accountRemote(ctx)
    if (!account || typeof account.getBalance !== 'function') {
      fail(BALANCE_ERRORS.UNSUPPORTED)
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
      commit(reduceBalanceSnapshot(state, { type: 'refreshing' }))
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
    if (state.error === BALANCE_ERRORS.UNSUPPORTED) return Promise.resolve()
    const current = now()
    if (current < retryAt || current - lastAttemptAt < AUTO_REFRESH_MIN_GAP_MS) return Promise.resolve()
    return begin(false)
  }

  function dispose() {
    disposed = true
    scheduler.dispose()
    listeners.clear()
    if (activeAttempt !== null) activeAttempt.cancel()
    activeAttempt = null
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
