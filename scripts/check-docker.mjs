// Run after npm run build and docker compose up --build --wait.
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const origin = `http://127.0.0.1:${process.env.KART_PORT || 8313}`
const get = (path) => fetch(`${origin}/${path}`, { redirect: 'error', signal: AbortSignal.timeout(10000) })
const entries = await readdir('dist', { recursive: true, withFileTypes: true })
const files = entries.filter((entry) => entry.isFile())
assert.ok(files.some((e) => e.name === 'sw.js'))
for (const entry of files) {
  const local = join(entry.parentPath, entry.name)
  const path = local.replaceAll('\\', '/').slice('dist/'.length)
  const response = await get(path === 'index.html' ? '' : path)
  assert.equal(response.status, 200, path)
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(await readFile(local)), path)
  const mime = response.headers.get('content-type') ?? ''
  if (path.endsWith('.js')) assert.match(mime, /javascript/, path)
  if (/\.(wav|mp3)$/.test(path)) assert.match(mime, /^audio\//, path)
  if (path === 'sw.js' || path === 'index.html')
    assert.match(response.headers.get('cache-control') ?? '', /no-cache/, path)
}
for (const path of ['missing.js', 'package.json', 'src/main.ts']) {
  assert.equal((await get(path)).status, 404, path)
}
console.log(`Docker matched all ${files.length} site files, including offline assets and audio.`)
