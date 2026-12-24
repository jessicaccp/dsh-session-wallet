// DSH injects the running build version into client modules. Outside a DSH
// client build, send an honest placeholder instead of a stale release.
export const CLIENT_VERSION = (typeof process !== 'undefined' && process.env && process.env.DSH_CLIENT_VERSION) || 'unknown'

/** Resolve the account Remote lazily so a missing service fails as unsupported. */
export function accountRemote(ctx) {
  const remote = typeof ctx.get === 'function' ? ctx.get('remote') : ctx.remote
  return remote && remote.account
}

/** Client metadata sent to the existing account service with a balance read. */
export function balanceMetadata(ctx) {
  const snapshot = ctx.locale.getSnapshot()
  return {
    version: CLIENT_VERSION,
    locale: snapshot.active || 'en',
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  }
}
