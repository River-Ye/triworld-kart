import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clientBuild } from '../scripts/client-build.mjs'

test('LAN build identity works in archives and across checkout styles', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'kart-version-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (name, text) => writeFileSync(join(root, name), text)
  mkdirSync(join(root, 'src'))
  write('package.json', '{}')
  write('package-lock.json', '{}')
  write('src/net.ts', 'let wire = 2\n')
  const id = clientBuild(root)
  assert.match(id, /^[a-f0-9]{8}$/)
  write('src/net.ts', 'let wire = 2\r\n')
  write('README.md', 'new docs')
  write('.git', 'a different checkout')
  assert.equal(clientBuild(root), id)
  write('src/net.ts', 'let wire = 3\n')
  assert.notEqual(clientBuild(root), id)
  write('src/net.ts', 'let wire = 2\n')
  write('package-lock.json', '{"lockfileVersion":3}')
  assert.notEqual(clientBuild(root), id)
})
