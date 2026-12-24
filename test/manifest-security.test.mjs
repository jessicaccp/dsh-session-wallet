import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8')
const manifest = JSON.parse(read('package.json'))

test('package manifest ships every referenced entry point, locale and icon', () => {
  assert.equal(manifest.name, '@local/session-wallet')
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.5')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.deepEqual(manifest.dependencies ?? {}, {})
  assert.equal(manifest.scripts.test, 'node --test test/*.test.mjs')
  assert.match(manifest.scripts.build, /scripts\/build-client\.mjs/)
  assert.match(manifest.scripts.check, /build-client\.mjs --check/)

  for (const entry of ['index.js', 'client.js', 'src', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'README.md', 'LICENSE']) {
    assert.ok(manifest.files.includes(entry), `files is missing ${entry}`)
  }
  for (const [key, target] of Object.entries(manifest.exports)) {
    if (key.includes('*')) continue
    assert.ok(fs.statSync(path.join(root, target)).isFile(), `missing export ${key} -> ${target}`)
  }

  const patch = read(manifest.dsh.bundle.patch)
  assert.match(patch, /id: session-wallet/)
  assert.match(patch, /name: '@local\/session-wallet'/)

  const titles = new Set()
  for (const locale of ['en', 'pt']) {
    const data = JSON.parse(read(`locale/${locale}.json`))
    assert.ok(typeof data.meta.title === 'string' && data.meta.title.length > 0)
    assert.ok(typeof data.meta.description === 'string' && data.meta.description.length > 0)
    titles.add(data.meta.title)
  }
  assert.equal(titles.size, 2)
  assert.match(read(manifest.icon), /^<svg/)
  assert.ok(fs.statSync(path.join(root, manifest.icon)).size <= 256 * 1024)
})

test('plugin code avoids ambient network, storage, credential and dynamic-code APIs', () => {
  const sourceFiles = []
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) sourceFiles.push(full)
    }
  }
  walk(path.join(root, 'src'))

  for (const forbidden of [
    /dangerouslySetInnerHTML/,
    /\binnerHTML\s*=/,
    /\beval\s*\(/,
    /\bnew Function\b/,
    /\bfetch\s*\(/,
    /XMLHttpRequest/,
    /WebSocket/,
    /localStorage/,
    /sessionStorage/,
    /document\.cookie/,
  ]) {
    for (const file of sourceFiles) {
      assert.doesNotMatch(read(path.relative(root, file)), forbidden, `${path.relative(root, file)} uses a forbidden API`)
    }
  }
  const client = read('client.js')
  for (const forbidden of [
    /dangerouslySetInnerHTML/,
    /\binnerHTML\s*=/,
    /\beval\s*\(/,
    /\bnew Function\b/,
    /\bfetch\s*\(/,
    /XMLHttpRequest/,
    /WebSocket/,
    /localStorage/,
    /sessionStorage/,
    /document\.cookie/,
  ]) {
    assert.doesNotMatch(client, forbidden)
  }
  for (const file of ['index.js', 'src/host/pricing.js', 'src/host/projection.js', 'src/shared/protocol.js']) {
    const source = read(file)
    for (const forbidden of [/\bfetch\s*\(/, /node:http/, /node:https/, /node:net/, /child_process/, /\bexec\s*\(/, /\bspawn\s*\(/]) {
      assert.doesNotMatch(source, forbidden, `${file} must not reach ambient network/process APIs`)
    }
  }
})
