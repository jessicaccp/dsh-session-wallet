/**
 * Share one timer between every mounted wallet. `isActive` keeps the
 * "periodic reads only while the page is visible" rule without making the
 * store depend on the DOM. A zero refreshMs disables only the periodic tick;
 * event-driven and manual reads still work.
 *
 * @param {{
 *   scheduleTimeout: (callback: () => void, delay: number) => unknown,
 *   cancelTimeout: (id: unknown) => void,
 *   onTick: () => void,
 * }} deps
 */
export function createBalanceScheduler({ scheduleTimeout, cancelTimeout, onTick }) {
  const watchers = new Map()
  let timer = null
  let disposed = false

  function pollIntervalMs() {
    let interval = 0
    for (const watcher of watchers.values()) {
      if (watcher.refreshMs > 0 && (interval === 0 || watcher.refreshMs < interval)) interval = watcher.refreshMs
    }
    return interval
  }

  function arm() {
    if (timer !== null) {
      cancelTimeout(timer)
      timer = null
    }
    if (disposed) return
    const interval = pollIntervalMs()
    if (interval === 0) return
    timer = scheduleTimeout(() => {
      timer = null
      if (disposed) return
      let active = false
      for (const watcher of watchers.values()) {
        if (watcher.isActive()) {
          active = true
          break
        }
      }
      if (active) onTick()
      arm()
    }, interval)
  }

  function watch(refreshMs, isActive = () => true) {
    if (disposed) return () => {}
    const token = Symbol('session-wallet-poll')
    watchers.set(token, {
      refreshMs: Number.isFinite(refreshMs) && refreshMs > 0 ? refreshMs : 0,
      isActive,
    })
    arm()
    return () => {
      if (watchers.delete(token)) arm()
    }
  }

  function dispose() {
    disposed = true
    if (timer !== null) {
      cancelTimeout(timer)
      timer = null
    }
    watchers.clear()
  }

  return { watch, dispose, pollIntervalMs }
}
