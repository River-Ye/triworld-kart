import { _electron as electron, expect } from '@playwright/test'
import { observeAudio, checkStartAudio } from './audio-probe.mjs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const base = process.argv[2] || 'release/Triworld Kart-darwin-arm64/Triworld Kart.app'
const executablePath = resolve(base, 'Contents/MacOS/Triworld Kart')
const tmp = await mkdtemp(join(tmpdir(), 'tk-offline-'))
const app = await electron.launch({
  executablePath,
  args: ['--user-data-dir=' + tmp, '--host-resolver-rules=MAP * ~NOTFOUND'],
})
const external = [],
  errors = []
try {
  const ctx = app.context()
  await ctx.setOffline(true)
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url())) external.push(new URL(r.url()).origin)
  })
  const page = await app.firstWindow()
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript(observeAudio)
  await page.reload()
  const click = async (k) => page.locator('[data-act="' + k + '"]').click()
  await expect(page.locator('.brand')).toBeVisible()
  console.log('Mac file entry', new URL(page.url()).protocol, await page.locator('footer small').innerText())
  await click('local')
  await page.locator('[data-field="count"]').selectOption('2')
  await click('courses')
  await click('world:2')
  await click('track:29')
  await click('go')
  await click('start')
  await expect(page.locator('.cam')).toHaveCount(4)
  for (const k of ['ArrowUp', 'KeyW', 'KeyI', 'KeyT']) await page.keyboard.down(k)
  for (const el of await page.locator('.cam .speed').all())
    await expect(el).toHaveText(/^[1-9]\d+ km\/h/, { timeout: 25000 })
  await checkStartAudio(page)
  await page.keyboard.press('Escape')
  await click('quit')
  await click('profile')
  await click('new')
  await page.reload()
  await click('profile')
  await expect(page.locator('[data-field="save"] option')).toHaveCount(2)
  expect(external).toEqual([])
  expect(errors).toEqual([])
  console.log(
    'PASS • bundled assets, music, countdown, four local drivers, keyboard acceleration, local save, offline reload',
  )
} finally {
  await app.close()
  await rm(tmp, { recursive: true, force: true })
}
