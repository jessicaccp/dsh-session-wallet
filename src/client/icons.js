import React from 'react'

const h = React.createElement

export function WalletGlyph({ className }) {
  return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
    h('rect', { x: 1.75, y: 3.75, width: 12.5, height: 9.5, rx: 2.25, stroke: 'currentColor', strokeWidth: 1.35 }),
    h('path', { d: 'M1.9 6.4h8.6', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', opacity: 0.55 }),
    h('circle', { cx: 11.2, cy: 9.35, r: 1.05, fill: 'currentColor' }),
  )
}

export function RefreshGlyph() {
  return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
    h('path', { d: 'M13.2 7.2A5.3 5.3 0 1 0 12 11.7', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round' }),
    h('path', { d: 'M13.3 3.4v3.9H9.4', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round', strokeLinejoin: 'round' }),
  )
}

export function SpendGlyph({ className }) {
  return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
    h('circle', { cx: 8, cy: 8, r: 6.1, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('path', { d: 'M8 4.35v7.3', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
    h('path', { d: 'M10.05 6.15c-.25-.65-.95-1.05-2-1.05-1.15 0-1.95.55-1.95 1.4 0 2.05 4.15.9 4.15 2.95 0 .9-.85 1.5-2.2 1.5-1.15 0-1.95-.4-2.25-1.15', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
  )
}

export function TokensGlyph({ className }) {
  return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
    h('ellipse', { cx: 8, cy: 3.8, rx: 5.25, ry: 2.2, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('path', { d: 'M2.75 3.8v4.15c0 1.22 2.35 2.2 5.25 2.2s5.25-.98 5.25-2.2V3.8', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
    h('path', { d: 'M2.75 7.95v4.15c0 1.22 2.35 2.2 5.25 2.2s5.25-.98 5.25-2.2V7.95', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
  )
}

export function StaleGlyph({ className }) {
  return h('svg', { className, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
    h('path', { d: 'M7.13 2.72a1 1 0 0 1 1.74 0l5.35 9.28a1 1 0 0 1-.87 1.5H2.65a1 1 0 0 1-.87-1.5l5.35-9.28Z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }),
    h('path', { d: 'M8 6.1v3.2', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
    h('circle', { cx: 8, cy: 11.35, r: 0.8, fill: 'currentColor' }),
  )
}
