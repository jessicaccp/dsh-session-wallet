/**
 * Locate the element whose width represents the space available to the
 * composer dock. The dock itself is content-sized, so measuring it would feed
 * our own compact decision back into the measurement.
 */
export function composerHost(trigger) {
  if (!trigger || typeof trigger.closest !== 'function') return null
  const dock = trigger.closest('[data-composer-dock]') ?? trigger.parentElement
  return dock?.parentElement ?? dock ?? null
}

/** Observe the composer host width; returns a cleanup function or undefined. */
export function observeComposerHostWidth(trigger, onWidth) {
  const host = composerHost(trigger)
  if (!host || typeof ResizeObserver !== 'function') return undefined
  onWidth(host.getBoundingClientRect().width)
  const observer = new ResizeObserver((entries) => {
    const entry = entries[entries.length - 1]
    if (entry !== undefined) onWidth(entry.contentRect.width)
  })
  observer.observe(host)
  return () => { observer.disconnect() }
}
