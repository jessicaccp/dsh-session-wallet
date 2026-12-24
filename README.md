# dsh-session-wallet

A **DeepSeek Harness** plugin that shows your DeepSeek account balance and the current session's estimated spend below the composer.

Requires Harness `^0.3.0-rc.5` (Web or Desktop) and the shipped DeepSeek account client service enabled. The client half injects that service, so disabling it prevents the wallet from mounting. Being signed out is supported: the balance shows a sign-in message while the session spend estimate keeps working.

## Installation

```powershell
git clone https://github.com/jessicaccp/dsh-session-wallet.git
```

In Harness, open **Plugins → Add plugin** and select the cloned folder. The local package is named `@local/session-wallet` and is not published to npm.

The interface follows the active Harness locale and includes English and Brazilian Portuguese strings.

## Usage

The reading appears alongside the native statistics:

`Balance $9.77 · Spent ~$0.5201`

- **Balance:** top-up + bonus in the connected account, in its original currency.
- **Spent:** estimated USD cost of this session's usage. `~` means about; `≥` means at least, when some calls have no configured rate.

Click the reading to open a panel with **Account balance**, **Session spend**, and **Tokens in estimate**. It shows the last refresh time, the date the default rates were checked, offers **Refresh**, and warns about unpriced models or different currencies. `Esc` or clicking outside closes it.

Balance is read when the session opens, when a run starts or finishes, when the window regains focus or becomes visible, at most every 30 seconds while the page is visible, and manually. Automatic triggers share a 5-second minimum gap, and failed network reads back off exponentially up to 5 minutes. Unsupported balance lookups are not retried automatically. If a refresh fails, the last known value stays visible with an outdated warning.

Numbers use tabular figures and reserved widths so the bar does not shift during normal use. When the dock becomes narrow (for example while the right sidebar is open), the reading switches to the balance value only and ellipsizes that value if needed; open the panel for spend and the full breakdown.

## Calculation

Balance comes from `getBalance`, the account service already provided by Harness. The plugin does not access credentials or make its own network requests.

Spend uses provider-reported tokens from each completed model response, including retries. Default rates are in **USD per 1 million tokens**, checked on 2026-12-23:

| Model | Period | Cache hit | Cache miss | Output |
|---|---|---|---|---|
| `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp` | Peak | 0.006 | 0.30 | 1.20 |
| same | Off-peak | 0.003 | 0.15 | 0.60 |
| `deepseek-v4-pro` | Peak | 0.044 | 1.32 | 3.96 |
| same | Off-peak | 0.022 | 0.66 | 1.98 |

Default peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday through Friday. Weekends are off-peak. Cache writes are billed as cache misses. Default routes are `deepseek-account` and `deepseek-official`.

The value is a **local estimate**, not an official invoice. Rates are not updated automatically; the review date of the default rates is shown in the panel. Auxiliary calls outside the log, subagent sessions, discounts, and taxes may not be included. Spend is always shown in USD, without currency conversion.

Unpriced routes are named individually up to 32 distinct models. Further routes are grouped as “other models” in the warning, while every unpriced attempt still counts toward the `≥` lower-bound indicator.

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

## Development

No runtime dependencies or build step. Tests cover rates, projection and retries, config-aware checkpoint versions, stable wire views, bounded unpriced model reporting, balance formatting and state derivation, the balance store's throttling/backoff/timer behavior, and the client registration/theme contract:

```powershell
npm test
```

## License

Released under the [MIT License](LICENSE).
