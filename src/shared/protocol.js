/**
 * Values shared by the host and client halves. Keep this module free of Node
 * and browser APIs so both sides can import it.
 */

export const PROJECTION_KEY = 'sessionWallet'
export const NANO_PER_USD = 1_000_000_000
export const DEFAULT_REFRESH_MS = 30_000
export const AUTO_REFRESH_MIN_GAP_MS = 5_000
export const MAX_NETWORK_BACKOFF_MS = 5 * 60_000
export const BALANCE_REQUEST_TIMEOUT_MS = 30_000
export const COMPACT_WALLET_MAX_HOST_WIDTH = 620
export const SUPPORTED_CURRENCIES = Object.freeze(['USD', 'CNY'])
