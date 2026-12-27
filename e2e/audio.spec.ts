import { test, expect } from '@playwright/test'
declare global {
  interface Window {
    testAudio: AudioContext
  }
}
test.use({ hasTouch: true, viewport: { width: 844, height: 390 } })

test('offline race keeps independent sound settings through pause and reload', async ({ page, context }) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) document.body.dataset.musicLength = String(this.buffer?.duration)
      return start.apply(this, args)
    }
  })
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  const button = (name: string) => page.locator(`[data-act="${name}"]:visible`)
  await expect(button('music')).toHaveAttribute('aria-pressed', 'true', { timeout: 3000 })
  await button('sound').click()
  for (const key of ['solo', 'courses', 'go']) await button(key).click()
  await expect
    .poll(async () => Number(await page.locator('body').getAttribute('data-music-length')))
    .toBeGreaterThan(50)
  await button('pause').click()
  await expect(button('sound')).toHaveAttribute('aria-pressed', 'false')
  await button('music').click()
  await button('sound').click()
  await page.getByRole('button', { name: '繼續比賽' }).click()
  await expect(page.locator('#game')).toBeVisible()
  await button('pause').click()
  await button('quit').click()
  await page.reload()
  await expect(button('sound')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('music')).toHaveAttribute('aria-pressed', 'false')
})

test('racing remains playable without Web Audio', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'AudioContext', { value: undefined }))
  await page.goto('/')
  for (const key of ['solo', 'courses', 'go', 'pause', 'quit'])
    await page.locator(`[data-act="${key}"]`).click()
  await expect(page.locator('[data-act="solo"]')).toBeVisible()
})

test('touch controls and driving keys restore interrupted playback', async ({ page }) => {
  await page.addInitScript(() => {
    const create = AudioContext.prototype.createOscillator
    AudioContext.prototype.createOscillator = function () {
      window.testAudio = this
      return create.call(this)
    }
  })
  await page.goto('/')
  for (const key of ['solo', 'courses', 'go']) await page.locator(`[data-act="${key}"]`).click()
  const suspend = () => page.evaluate(() => window.testAudio.suspend())
  const state = () => page.evaluate(() => window.testAudio.state)
  await suspend()
  await page.keyboard.press('ArrowUp')
  await expect.poll(state, { timeout: 2000 }).toBe('running')
  await suspend()
  await page.locator('[data-press="gas"]').tap()
  await expect.poll(state, { timeout: 2000 }).toBe('running')
})
