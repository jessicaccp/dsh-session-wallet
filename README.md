# dsh-session-wallet

A **DeepSeek Harness** plugin that shows your DeepSeek account balance and the current session's estimated spend below the composer.

Requires Harness `^0.3.0-rc.5` (Web or Desktop) and the shipped DeepSeek account client service enabled. The client half injects that service, so disabling it prevents the wallet from mounting. Being signed out is supported: the balance shows a sign-in message while the session spend estimate keeps working.

## Installation

```powershell
git clone https://github.com/jessicaccp/dsh-session-wallet.git
```

In Harness, open **Plugins → Add plugin** and select the cloned folder. The local package is named `@local/session-wallet` and is not published to npm.

The interface follows the active Harness locale. It ships English and Brazilian Portuguese dictionaries; other built-in locales fall back to English.

## Usage

The reading appears alongside the native statistics:

`Balance $9.77 · Spent ~$0.5201`

- **Balance:** top-up + bonus in the connected account, in its original currency (the account API currently returns USD or CNY). When both currencies are present, each total is shown separately and the panel notes that spend stays in USD without conversion.
- **Spent:** estimated USD cost of this session's usage. `~` means about; `≥` means at least, when some calls have no configured rate.

Click the reading to open a panel with **Account balance**, **Session spend**, and **Tokens in estimate**. It shows the last refresh time, the configured rate review date (`ratesCheckedOn`), offers **Refresh**, and warns about unpriced models or different currencies. `Esc` or clicking outside closes it.

Balance is read when the session opens, when a run starts or finishes, when the window regains focus or becomes visible, at most every `refreshMs` (30 seconds by default) while the page is visible, and manually. Automatic triggers share a 5-second minimum gap, and failed reads back off exponentially up to 5 minutes (or `refreshMs` when that is larger). A read that does not settle within 30 seconds is treated as a timeout: its in-flight slot is released, the failure follows the normal backoff path, and a late response is ignored. The account Remote call has no AbortSignal and may finish in the background. Unsupported balance lookups are not retried automatically. If a refresh fails, the last known value stays visible with an outdated warning.

Numbers use tabular figures and reserved widths so the reading stays stable during normal use. The layout follows the available composer width, not just the window width: below 620 px (for example while the right sidebar is open) the pill shows only the wallet icon and the total balance value, dropping the labels and the spend reading; if that value still does not fit, it is truncated with an ellipsis. The full reading returns when more space is available, and the panel always shows the complete breakdown.

## Calculation

Balance comes from `getBalance`, the account service already provided by Harness. The plugin never reads credentials or makes its own network requests; the account service owns the request.

Spend uses provider-reported tokens from each completed model response, including retries. Default rates are in **USD per 1 million tokens**, checked on 2026-12-23:

| Model | Period | Cache hit | Cache miss | Output |
|---|---|---|---|---|
| `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp` | Peak | 0.006 | 0.30 | 1.20 |
| same | Off-peak | 0.003 | 0.15 | 0.60 |
| `deepseek-v4-pro` | Peak | 0.044 | 1.32 | 3.96 |
| same | Off-peak | 0.022 | 0.66 | 1.98 |

Default peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday through Friday. Weekends are off-peak. Cache writes are billed as cache misses. Default routes are `deepseek-account` and `deepseek-official`.

The value is a **local estimate**, not an official invoice. Rates are not updated automatically; the configured review date (`ratesCheckedOn`) is shown in the panel. Auxiliary calls outside the log, subagent sessions, discounts, and taxes may not be included. Spend is always shown in USD, without currency conversion.

Unpriced routes are named individually up to 32 distinct models. Further routes are grouped as “other models” in the warning, while every unpriced attempt still counts toward the `≥` lower-bound indicator. Provider and model ids are keyed separately in the warning state, so a slash inside a custom id cannot merge two distinct routes.

## Configuration

Defaults work without changes. To adjust rates, schedules, or refresh interval, edit the `session-wallet` row in the profile patch and reapply the plugin:

```yaml
- id: session-wallet
  name: '@local/session-wallet'
  config:
    refreshMs: 30000                 # 0 disables periodic polling
    ratesCheckedOn: '2026-12-23'     # date shown in the panel; update after reviewing rates
    providers: [deepseek-account, deepseek-official]
    peakWindowsUtc: [[1, 4], [6, 10]]
    holidays: ['2027-01-01']         # UTC dates treated as off-peak
    models:
      my-model:                      # merged over defaults; null removes an entry
        peak: { cacheHit: 0.006, cacheMiss: 0.3, output: 1.2 }
        offPeak: { cacheHit: 0.003, cacheMiss: 0.15, output: 0.6 }
```

Changing a pricing option (`providers`, `peakWindowsUtc`, `holidays`, or `models`) also invalidates the cached spend state automatically, so sessions are recomputed with the new rates instead of keeping costs from the previous configuration. `refreshMs` and `ratesCheckedOn` are informational only and do not invalidate cached costs.

`refreshMs` is clamped to 5,000–3,600,000 ms; `0` disables only the periodic timer, while focus, run-change, and manual reads still work. Configuration is validated when the plugin activates: `providers`, `peakWindowsUtc`, `holidays`, `models`, and `ratesCheckedOn` must be well-formed. A model override requires `peak`; when `offPeak` is omitted it defaults to half of peak, and `null` removes a model from the defaults. Invalid values fail activation with a descriptive error instead of producing a wrong estimate.

## Development

The plugin has no runtime dependencies. Its source is layered:

- `src/host/pricing.js` — pure rates, schedules and config normalization.
- `src/host/projection.js` — durable session fold, validation, and wire view.
- `src/shared/protocol.js` — constants shared by the host and client.
- `src/client/` — browser modules: balance state/scheduler/transport/store, formatting and view models, locale/styles/layout, React hooks and components, and the plugin entry.
- `index.js` is the host entry; `client.js` is a generated bundle built from `src/client` and committed. Do not edit `client.js` by hand.

Development uses Node.js 24 and dev-only tooling (esbuild, TypeScript, oxlint, and jsdom with React for component tests). Install and check:

```powershell
npm ci
npm run check
```

`npm run check` runs lint, the TypeScript checkJs pass, verifies that `client.js` matches the source, and runs the tests. After editing `src/client`, run `npm run build` first. The GitHub Actions workflow runs the same check on every push and pull request, or manually through workflow dispatch.

Tests cover rates, projection and retries, config-aware checkpoint versions, stable wire views, bounded unpriced model reporting, route-key collisions, malformed-event fuzzing, balance formatting and state derivation, the balance snapshot reducer/scheduler/transport, the store's throttling/backoff/timeout/late-response behavior, rendered DOM interactions (panel, focus, Escape, outside click, resize), the responsive compact breakpoint with ResizeObserver and its viewport fallback, and the client registration/theme/manifest/security contract.

## License

Released under the [MIT License](LICENSE).
