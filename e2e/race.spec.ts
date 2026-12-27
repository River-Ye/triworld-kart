import { test, expect, type Page } from '@playwright/test'

const act = (page: Page, name: string) => page.locator('[data-act="' + name + '"]')
const field = (page: Page, name: string) => page.locator('[data-field="' + name + '"]')
const speed = (page: Page) => page.locator('.cam .speed')
const moving = /^[1-9]\d+ km\/h$/

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(act(page, 'solo')).toBeVisible()
})

test('single driver can pick a circuit, start, accelerate, pause and exit', async ({ page }) => {
  await act(page, 'solo').click()
  await expect(page.locator('[data-act^="pick:"]')).toHaveCount(30)
  await expect(field(page, 'style').locator('option')).toHaveCount(5)
  await act(page, 'pick:29').click()
  await field(page, 'style').selectOption({ index: 2 })
  await act(page, 'courses').click()
  for (const world of [1, 2, 0]) {
    await act(page, 'world:' + world).click()
    await expect(page.locator('[data-act^="track:"]')).toHaveCount(10)
    await expect(act(page, 'track:' + (world * 10 + 9))).toBeVisible()
  }
  await act(page, 'track:0').click()
  await act(page, 'go').click()
  await expect(page.locator('#game')).toBeVisible()
  await expect(speed(page)).toHaveText('0 km/h')
  // The race clock starts after the three lights. Never rely on catching the brief GO flash.
  await expect(page.locator('.cam .lap')).toContainText(/\d+:\d{2}\.\d{2}/)
  await page.keyboard.down('ArrowUp')
  await expect(speed(page)).toHaveText(moving)
  await page.keyboard.up('ArrowUp')
  await page.keyboard.press('Escape')
  await expect(act(page, 'quit')).toBeVisible()
  await act(page, 'quit').click()
  await expect(act(page, 'solo')).toBeVisible()
  await expect(page.locator('#game')).toBeHidden()
})

test('four local players have four independent cameras and simultaneous gas controls', async ({ page }) => {
  await act(page, 'local').click()
  await field(page, 'count').selectOption({ index: 2 })
  await expect(act(page, 'seat:3')).toBeVisible()
  await act(page, 'courses').click()
  await field(page, 'fill').selectOption({ index: 0 })
  await act(page, 'go').click()
  await act(page, 'start').click()
  await expect(page.locator('#game')).toBeVisible()
  const cameras = page.locator('.hud.split4 .cam')
  await expect(cameras).toHaveCount(4)
  for (let i = 0; i < 4; i++) {
    await expect(cameras.nth(i)).toBeVisible()
    await expect(cameras.nth(i).locator('.pos')).toContainText('P' + (i + 1))
  }
  const keys = ['ArrowUp', 'w', 'i', 't']
  for (const key of keys) await page.keyboard.down(key)
  await expect(speed(page)).toHaveText([moving, moving, moving, moving])
  for (const key of keys) await page.keyboard.up(key)
})

test('exported career can be previewed and restored as a second local save', async ({ page }) => {
  await act(page, 'profile').click()
  await expect(field(page, 'save').locator('option')).toHaveCount(1)
  const rename = async (name: string) => {
    await act(page, 'rename').click()
    await page.locator('#newname').fill(name)
    await act(page, 'renameOK').click()
  }
  await rename('藍星')
  const download = page.waitForEvent('download')
  await act(page, 'export').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.json$/)
  await rename('赤星')
  const data = await (await file.createReadStream()).toArray()
  const chooser = page.waitForEvent('filechooser')
  await act(page, 'import').click()
  const pick = await chooser
  await pick.setFiles({
    name: file.suggestedFilename(),
    mimeType: 'application/json',
    buffer: Buffer.concat(data),
  })
  await expect(page.locator('#dialog')).toContainText('預覽備份')
  await expect(page.locator('#dialog')).toContainText('藍星')
  await expect(field(page, 'save').locator('option')).toHaveCount(1)
  await act(page, 'accept').click()
  await expect(field(page, 'save').locator('option')).toHaveCount(2)
  await page.reload()
  await act(page, 'profile').click()
  await expect(field(page, 'save').locator('option')).toHaveText([/赤星/, /藍星/])
})

test.describe('phone touchscreen', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('portrait menus, two simultaneous touch controls, rotation and pause', async ({ page }) => {
    for (const action of ['solo', 'courses', 'go']) await act(page, action).tap()
    await expect(page.locator('#game')).toBeVisible()
    await expect(speed(page)).toHaveText(moving)
    const contact = async (name: string, id: number) => {
      const el = page.locator('[data-press="' + name + '"]')
      await expect(el).toBeInViewport()
      const rect = await el.boundingBox()
      if (!rect) throw new Error('Missing touch target ' + name)
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, id }
    }
    const fingers = [await contact('left', 1), await contact('drift', 2)]
    // Playwright's touchscreen.tap releases immediately. Hold both real touch points for a turn.
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers })
    await expect(page.locator('.touch .held')).toHaveCount(2)
    await expect(page.locator('.cam .boost i')).toHaveAttribute('style', /width:\s*[1-9]\d*%/)
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('.touch .held')).toHaveCount(0)
    await session.detach()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.locator('[data-press="brake"]')).toBeInViewport()
    await act(page, 'pause').tap()
    await expect(act(page, 'quit')).toBeVisible()
  })
})
