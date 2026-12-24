import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_RATES_CHECKED_ON, NANO_PER_USD, isPeakTime, normalizeWalletConfig, priceUsage, walletPricingConfigKey,
} from '../src/host/pricing.js'

const config = normalizeWalletConfig()
const usd = amount => Math.round(amount * NANO_PER_USD)

test('normalizes without configuration and keeps defaults', () => {
  assert.equal(config.refreshMs, 30_000)
  assert.equal(config.providers.has('deepseek-account'), true)
  assert.equal(config.providers.has('deepseek-official'), true)
  assert.equal(config.providers.has('other'), false)
  assert.equal(config.peakWindowsUtc.length, 2)
  assert.equal(config.holidays.size, 0)
})

test('known peak windows are [start, end) UTC on weekdays', () => {
  // 2026-12-23 is a Wednesday; 2026-12-26 is a Saturday.
  assert.equal(isPeakTime(Date.parse('2026-12-23T00:59:59.999Z'), config), false)
  assert.equal(isPeakTime(Date.parse('2026-12-23T01:00:00.000Z'), config), true)
  assert.equal(isPeakTime(Date.parse('2026-12-23T03:59:59.999Z'), config), true)
  assert.equal(isPeakTime(Date.parse('2026-12-23T04:00:00.000Z'), config), false)
  assert.equal(isPeakTime(Date.parse('2026-12-23T06:00:00.000Z'), config), true)
  assert.equal(isPeakTime(Date.parse('2026-12-23T09:59:59.999Z'), config), true)
  assert.equal(isPeakTime(Date.parse('2026-12-23T10:00:00.000Z'), config), false)
  assert.equal(isPeakTime(Date.parse('2026-12-26T02:00:00.000Z'), config), false)
})

test('configured holidays are off-peak', () => {
  const withHoliday = normalizeWalletConfig({ holidays: ['2026-12-24'] })
  assert.equal(isPeakTime(Date.parse('2026-12-24T02:00:00.000Z'), withHoliday), false)
  assert.equal(isPeakTime(Date.parse('2026-12-25T02:00:00.000Z'), withHoliday), true)
})

test('deepseek-flash off-peak prices every token bucket', () => {
  const priced = priceUsage(
    { inputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000, outputTokens: 1_000_000 },
    'deepseek-account', 'deepseek-flash', Date.parse('2026-12-23T22:00:00.000Z'), config,
  )
  assert.equal(priced.period, 'offPeak')
  assert.equal(priced.model, 'deepseek-flash')
  // 0.15 uncached + 0.003 cache hit + 0.15 cache write + 0.60 output
  assert.equal(priced.costNanoUsd, usd(0.903))
  assert.deepEqual(priced.tokens, {
    uncachedInputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000, outputTokens: 1_000_000,
  })
})

test('peak and off-peak rates double as documented for both models', () => {
  const peak = Date.parse('2026-12-24T02:00:00.000Z')
  const offPeak = Date.parse('2026-12-24T04:00:00.000Z')
  const usage = { inputTokens: 1_000_000, cacheReadTokens: 1_000_000, outputTokens: 1_000_000 }
  const flashPeak = priceUsage(usage, 'deepseek-account', 'deepseek-flash', peak, config)
  const flashOff = priceUsage(usage, 'deepseek-official', 'deepseek-flash', offPeak, config)
  assert.equal(flashPeak.period, 'peak')
  assert.equal(flashPeak.costNanoUsd, usd(0.006 + 0.3 + 1.2))
  assert.equal(flashOff.costNanoUsd, usd(0.003 + 0.15 + 0.6))
  assert.equal(flashOff.costNanoUsd * 2, flashPeak.costNanoUsd)

  const proPeak = priceUsage(usage, 'deepseek-account', 'deepseek-v4-pro', peak, config)
  const proOff = priceUsage(usage, 'deepseek-account', 'deepseek-v4-pro', offPeak, config)
  assert.equal(proPeak.costNanoUsd, usd(0.044 + 1.32 + 3.96))
  assert.equal(proOff.costNanoUsd, usd(0.022 + 0.66 + 1.98))
  assert.equal(proOff.costNanoUsd * 2, proPeak.costNanoUsd)
})

test('retired Flash aliases bill at the Flash rate', () => {
  const at = Date.parse('2026-12-23T22:00:00.000Z')
  const usage = { inputTokens: 1234, outputTokens: 5678 }
  const reference = priceUsage(usage, 'deepseek-account', 'deepseek-flash', at, config)
  for (const alias of ['deepseek-v4-flash', 'deepseek-v4-flash-vision-exp']) {
    assert.deepEqual(priceUsage(usage, 'deepseek-account', alias, at, config).costNanoUsd, reference.costNanoUsd)
  }
})

test('unknown models and other providers stay unpriced', () => {
  const at = Date.parse('2026-12-23T22:00:00.000Z')
  const usage = { inputTokens: 100, outputTokens: 10 }
  assert.equal(priceUsage(usage, 'deepseek-account', 'some-other-model', at, config), null)
  assert.equal(priceUsage(usage, 'openrouter', 'deepseek-flash', at, config), null)
  assert.equal(priceUsage(usage, undefined, 'deepseek-flash', at, config), null)
})

test('rate overrides merge, default off-peak to half, and null removes a model', () => {
  const overridden = normalizeWalletConfig({
    providers: ['My-Gateway'],
    peakWindowsUtc: [],
    models: {
      'my-model': { peak: { cacheHit: 1, cacheMiss: 2, output: 3 } },
      'deepseek-v4-pro': { peak: { cacheHit: 0.1, cacheMiss: 0.2, output: 0.4 }, offPeak: { cacheHit: 0.01, cacheMiss: 0.02, output: 0.04 } },
      'deepseek-flash': null,
    },
  })
  const at = Date.parse('2026-12-24T02:00:00.000Z')
  assert.equal(overridden.providers.has('my-gateway'), true)
  assert.equal(isPeakTime(at, overridden), false)
  // No peak windows means the defaulted off-peak rate applies: half of (2 + 3) USD.
  assert.equal(priceUsage({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, 'my-gateway', 'my-model', at, overridden).costNanoUsd, usd(2.5))
  assert.equal(priceUsage({ cacheReadTokens: 1_000_000, outputTokens: 1_000_000 }, 'my-gateway', 'deepseek-v4-pro', at, overridden).costNanoUsd, usd(0.05))
  assert.equal(priceUsage({ inputTokens: 10 }, 'deepseek-account', 'deepseek-flash', at, overridden), null)
})

test('refresh interval is clamped while zero disables polling', () => {
  assert.equal(normalizeWalletConfig({ refreshMs: 0 }).refreshMs, 0)
  assert.equal(normalizeWalletConfig({ refreshMs: 100 }).refreshMs, 5_000)
  assert.equal(normalizeWalletConfig({ refreshMs: 99_999_999 }).refreshMs, 3_600_000)
  assert.throws(() => normalizeWalletConfig({ refreshMs: -1 }), /refreshMs/)
})

test('bad rate configuration fails loudly rather than pricing incorrectly', () => {
  assert.throws(() => normalizeWalletConfig({ models: { x: { peak: { cacheHit: -1, cacheMiss: 1, output: 1 } } } }), /cacheHit/)
  assert.throws(() => normalizeWalletConfig({ models: { x: { offPeak: { cacheHit: 1, cacheMiss: 1, output: 1 } } } }), /peak is required/)
  assert.throws(() => normalizeWalletConfig({ peakWindowsUtc: [[4, 1]] }), /start < end/)
  assert.throws(() => normalizeWalletConfig({ holidays: ['tomorrow'] }), /YYYY-MM-DD/)
})

test('holiday overrides must be real calendar dates', () => {
  assert.doesNotThrow(() => normalizeWalletConfig({ holidays: ['2028-02-29'] }))
  for (const invalid of ['2026-02-30', '2026-13-01', '2026-00-10', '2026-04-31']) {
    assert.throws(() => normalizeWalletConfig({ holidays: [invalid] }), /valid YYYY-MM-DD dates/)
  }
})

test('invalid settlement timestamps stay unpriced instead of silently using off-peak', () => {
  const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 }
  for (const invalid of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, '2026-12-23T22:00:00.000Z']) {
    assert.equal(priceUsage(usage, 'deepseek-account', 'deepseek-flash', invalid, config), null)
  }
})

test('pricing config key is canonical and excludes refresh cadence', () => {
  assert.equal(walletPricingConfigKey(config), walletPricingConfigKey(normalizeWalletConfig({ refreshMs: 5_000 })))
  assert.equal(
    walletPricingConfigKey(normalizeWalletConfig({ holidays: ['2026-12-25', '2026-12-24'] })),
    walletPricingConfigKey(normalizeWalletConfig({ holidays: ['2026-12-24', '2026-12-25'] })),
  )
  const rates = { cacheHit: 1, cacheMiss: 2, output: 3 }
  assert.equal(
    walletPricingConfigKey(normalizeWalletConfig({ models: { alpha: { peak: rates }, beta: { peak: rates } } })),
    walletPricingConfigKey(normalizeWalletConfig({ models: { beta: { peak: rates }, alpha: { peak: rates } } })),
  )
  assert.notEqual(
    walletPricingConfigKey(normalizeWalletConfig({ models: { alpha: { peak: rates } } })),
    walletPricingConfigKey(normalizeWalletConfig({ models: { alpha: { peak: { ...rates, output: 4 } } } })),
  )
})

test('rates review date is validated, exposed in config, and excluded from the pricing key', () => {
  assert.equal(config.ratesCheckedOn, DEFAULT_RATES_CHECKED_ON)
  assert.equal(normalizeWalletConfig({ ratesCheckedOn: '2028-02-29' }).ratesCheckedOn, '2028-02-29')
  assert.throws(() => normalizeWalletConfig({ ratesCheckedOn: '2026-02-30' }), /ratesCheckedOn/)
  assert.equal(
    walletPricingConfigKey(normalizeWalletConfig({ ratesCheckedOn: '2028-02-29' })),
    walletPricingConfigKey(config),
  )
})
