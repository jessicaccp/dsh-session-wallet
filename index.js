/**
 * Host half of Session wallet. It registers one read-only projection that
 * turns durable, provider-reported token usage into a USD cost estimate for
 * each session. Wallet balances are read by the Client half through the
 * shipped DeepSeek account Remote; this plugin never handles credentials.
 */

import { normalizeWalletConfig } from './src/host/pricing.js'
import { createSessionWalletProjection } from './src/host/projection.js'

export const name = 'session-wallet'
export const inject = ['sessionProjections']

/**
 * Register the `sessionWallet` fold on this plugin's fiber.
 * @param ctx Host plugin context.
 * @param config optional pricing, provider and balance refresh overrides.
 */
export async function apply(ctx, config = {}) {
  const settings = normalizeWalletConfig(config)
  await ctx.sessionProjections.register(createSessionWalletProjection(settings))
}
