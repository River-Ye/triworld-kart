// Opt-in check. Use only on a trusted private network. Never log the one-time address.
import { _electron as electron, chromium, expect } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
const tmp = await mkdtemp(join(tmpdir(), 'kart-join-'))
const base = process.argv[2] || 'release/Triworld Kart-darwin-arm64/Triworld Kart.app'
const app = await electron.launch({
  executablePath: resolve(base, 'Contents/MacOS/Triworld Kart'),
  args: ['--user-data-dir=' + tmp],
})
let browser
try {
  const host = await app.firstWindow()
  const action = (p, k) => p.locator('[data-act="' + k + '"]').click()
  for (const k of ['lan', 'host', 'courses', 'go', 'invite']) await action(host, k)
  const direct = host.getByRole('button', { name: /Mac 區網開房/ })
  await expect(direct).toBeEnabled()
  await direct.click()
  const addr = await host.getByLabel('單次邀請網址').inputValue()
  const origin = new URL(addr).origin
  expect(new URL(addr).protocol).toBe('http:')
  browser = await chromium.launch({ channel: 'chrome' })
  const guest = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  })
  // Allow this app's LAN origin alone. No downloaded client or cached assets.
  const requests = []
  await guest.route('**/*', (r) => {
    if (new URL(r.request().url()).origin !== origin) {
      requests.push('external')
      return r.abort()
    }
    return r.continue()
  })
  await guest.goto(addr)
  for (const k of ['join', 'connect']) await action(guest, k)
  await expect(guest.locator('.lobby')).toBeVisible()
  await expect(host.locator('.member')).toHaveCount(2)
  await action(host, 'start')
  for (const p of [host, guest]) await expect(p.locator('.cam')).toHaveCount(1)
  await expect(guest.locator('.speed')).toHaveText(/^[1-9]\d+ km\/h/, { timeout: 25000 })
  await expect(guest.locator('.pos em')).toHaveText('1', { timeout: 20000 })
  await action(host, 'pause')
  await action(host, 'quit')
  expect(requests).toEqual([])
  console.log('PASS • macOS LAN, fresh mobile Chrome context, only local assets, join, race and leave')
} finally {
  await browser?.close()
  await app.close()
  await rm(tmp, { recursive: true, force: true })
}
