export const CSS = `
.dsh-session-wallet-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  max-width: 100%;
  padding: 1px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  font-variant-numeric: tabular-nums;
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.dsh-session-wallet-pill:hover {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-secondary);
}
.dsh-session-wallet-pill:focus-visible,
.dsh-session-wallet-panel button:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-session-wallet-pill[aria-expanded="true"] {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-secondary);
}
.dsh-wallet-icon {
  width: 14px;
  height: 14px;
  flex: none;
  color: currentColor;
}
.dsh-wallet-reading {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.dsh-wallet-label,
.dsh-wallet-value {
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
}
.dsh-wallet-value {
  display: inline-block;
  text-align: right;
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsh-wallet-label { flex: none; }
.dsh-session-wallet-pill--compact { flex: 0 0 auto; min-width: 0; }
.dsh-session-wallet-pill--compact .dsh-wallet-label { display: none; }
.dsh-session-wallet-pill--compact .dsh-wallet-reading--spend { display: none; }
.dsh-wallet-sep {
  flex: none;
  color: var(--dsw-alias-separator-primary);
  margin: 0;
}
.dsh-wallet-stale-mark {
  width: 12px;
  height: 12px;
  flex: none;
  color: var(--dsw-alias-state-warn-primary);
}
@media (max-width: 820px) {
  .dsh-session-wallet-pill .dsh-wallet-label { display: none; }
}
.dsh-wallet-tooltip {
  display: inline-flex;
  align-items: safe center;
  gap: 8px;
  position: fixed;
  z-index: 1100;
  width: max-content;
  box-sizing: border-box;
  max-width: min(50vw, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  overflow: auto;
  padding: 3px 7px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-tooltip-bg);
  color: var(--dsw-alias-tooltip-label);
  font-size: 13px;
  line-height: 20px;
  white-space: pre-line;
  overflow-wrap: break-word;
  pointer-events: none;
  animation: dsh-wallet-tooltip-in 150ms var(--ds-ease-in-out, ease);
}
.dsh-wallet-tooltip[data-side="top"] { transform: translate(-50%, -100%); }
.dsh-wallet-tooltip[data-side="bottom"] { transform: translate(-50%, 0); }
.dsh-wallet-tooltip-label { min-width: 0; }
.dsh-session-wallet-panel {
  position: fixed;
  z-index: 1100;
  box-sizing: border-box;
  padding: 16px;
  border: 0;
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-specific-menu);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-secondary);
  font-family: inherit;
  font-size: 12px;
  line-height: 18px;
  text-align: start;
  overflow-y: auto;
  overscroll-behavior: contain;
  --dsh-scrollbar-thumb: var(--dsw-alias-border-l2);
  outline: none;
}
.dsh-wallet-section + .dsh-wallet-section { margin-top: 16px; }
.dsh-wallet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.dsh-wallet-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: inherit;
}
.dsh-wallet-title .dsh-wallet-icon {
  width: 14px;
  height: 14px;
  flex: none;
  color: currentColor;
}
.dsh-wallet-title-value {
  flex: none;
  color: inherit;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.dsh-wallet-rule {
  margin-bottom: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-wallet-rows {
  display: grid;
  grid-template-columns: minmax(76px, auto) minmax(0, 1fr);
  gap: 6px 16px;
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-wallet-rows dt,
.dsh-wallet-rows dd {
  min-width: 0;
  margin: 0;
}
.dsh-wallet-rows dd {
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  text-align: right;
  overflow-wrap: anywhere;
}
.dsh-wallet-currency-note {
  margin-top: 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
}
.dsh-wallet-message {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-wallet-message[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.dsh-wallet-message[data-tone="warn"] {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.dsh-wallet-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 14px;
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
  font-variant-numeric: tabular-nums;
}
.dsh-wallet-refresh {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  padding: 1px 6px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  line-height: inherit;
  cursor: pointer;
}
.dsh-wallet-refresh:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
}
.dsh-wallet-refresh:disabled { opacity: 0.65; cursor: default; }
.dsh-wallet-refresh svg { width: 12px; height: 12px; flex: none; }
.dsh-wallet-refresh[data-refreshing="true"] svg { animation: dsh-wallet-spin 900ms linear infinite; }
.dsh-wallet-warning {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
  overflow-wrap: anywhere;
}
.dsh-wallet-warning-icon {
  width: 14px;
  height: 14px;
  flex: none;
  margin-top: 1.5px;
  color: var(--dsw-alias-state-warn-primary);
}
.dsh-wallet-warning strong {
  display: block;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.dsh-wallet-note {
  margin: 14px 0 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
}
.dsh-wallet-empty {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
}
@keyframes dsh-wallet-spin { to { transform: rotate(360deg); } }
@keyframes dsh-wallet-tooltip-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .dsh-session-wallet-pill { transition: none; }
  .dsh-wallet-refresh[data-refreshing="true"] svg { animation: none; }
  .dsh-wallet-tooltip { animation: none; }
}
`

/**
 * Install the stylesheet once per plugin activation instead of rendering a
 * <style> element inside every mounted wallet. The plugin effect removes it
 * on unload; outside the browser (contract tests) this is a no-op.
 */
export function installWalletStyles() {
  if (typeof document === 'undefined' || !document.head) return () => {}
  const style = document.createElement('style')
  style.setAttribute('data-session-wallet-style', '')
  style.textContent = CSS
  document.head.append(style)
  return () => { style.remove() }
}
