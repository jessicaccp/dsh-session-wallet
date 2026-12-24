import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const url = new URL('../../client.js', import.meta.url)
export const clientSource = fs.readFileSync(url, 'utf8')

/** Load the browser module in a VM with inert React stubs and return its exported face. */
export function loadClient(globals = {}) {
  let loaded
  const sandbox = {
    setTimeout: globals.setTimeout ?? setTimeout,
    clearTimeout: globals.clearTimeout ?? clearTimeout,
    ...globals,
    window: { __ModuleLoader__: { load(module) { loaded = module } } },
  }
  vm.createContext(sandbox)
  vm.runInContext(clientSource, sandbox)
  assert.equal(loaded.id, '@local/session-wallet')
  const fakeReact = { createElement() {}, Fragment: {}, Component: class {}, useId() { return ':r0:' } }
  return loaded.factory(name => name === 'react' ? fakeReact : { createPortal() {} })
}
