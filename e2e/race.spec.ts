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
  const pins = page.locator('.pins circle')
  await expect(pins).toHaveCount(12)
  const marker = await pins.last().elementHandle()
  if (!marker) throw Error('Missing player pin')
  const position = await marker.evaluate((e) => e.getAttribute('cx') + ',' + e.getAttribute('cy'))
  await expect
    .poll(() => marker.evaluate((e) => e.getAttribute('cx') + ',' + e.getAttribute('cy')))
    .not.toBe(position)
  expect(await marker.evaluate((e) => e.isConnected)).toBe(true)
  await page.keyboard.up('ArrowUp')
  await page.keyboard.press('Escape')
  await expect(act(page, 'quit')).toBeVisible()
  await page.setViewportSize({ width: 860, height: 520 })
  await expect
    .poll(() =>
      page.locator('#game').evaluate((el) => {
        const canvas = el as HTMLCanvasElement
        return canvas.width / canvas.height
      }),
    )
    .toBeCloseTo(860 / 520, 2)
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
  test('small screens retain the chosen driver and expose world tabs in landscape', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await act(page, 'solo').tap()
    await page.locator('.roster img').nth(29).waitFor()
    const last = act(page, 'pick:29')
    await last.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await last.tap()
    await expect(last).toBeInViewport()
    await act(page, 'courses').tap()
    await page.setViewportSize({ width: 568, height: 320 })
    await act(page, 'world:2').tap()
    await act(page, 'track:29').tap()
    await expect(act(page, 'track:29')).toHaveClass(/selected/)
    await act(page, 'go').tap()
    await expect(page.locator('.cam .pos div')).toBeVisible()
  })
  test('tap the item button once after driving through a crate', async ({ page }) => {
    // Two local drivers without AI keep the pickup free of incoming stuns.
    await page.setViewportSize({ width: 844, height: 390 })
    await act(page, 'local').tap()
    await act(page, 'courses').tap()
    await field(page, 'fill').selectOption({ index: 0 })
    await act(page, 'go').tap()
    await act(page, 'start').tap()
    const slot = page.locator('.cam .item').first()
    await expect(slot).toHaveText(/^(能量盾|渦輪瓶|流星彈|脈衝波)$/)
    const held = await slot.textContent()
    await page.locator('[data-press="use"]').tap()
    await expect(slot).toHaveText(held === '能量盾' ? '護盾生效' : /^(護盾生效)?$/, { timeout: 3000 })
    await expect(page.locator('.cam .item').nth(1)).toHaveText('')
  })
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

test('a split-screen hit shows its source and item, then restores the driver label', async ({ page }) => {
  await act(page, 'local').click()
  await act(page, 'courses').click()
  await field(page, 'mode').selectOption({ label: '計時積分戰' })
  await field(page, 'fill').selectOption({ index: 0 })
  await act(page, 'go').click()
  await act(page, 'start').click()
  const p1 = page.locator('.cam').first()
  const p2 = page.locator('.cam').nth(1)
  const label = p2.locator('.pos div')
  await expect(p1.locator('.lap')).toContainText(/1[0-7]\ds/)
  const original = await label.innerText()
  await page.keyboard.press('Space')
  await expect(label).toHaveText('P2 · 玩家 › 流星彈')
  await expect(p2.locator('.lap')).toHaveText(/^♥♥\s/)
  await expect(label).toHaveText(original)
  await expect(p1.locator('.lap')).toContainText('1 分')
})

test('the public overview is readable on phones and leaves the race menu usable', async ({ page }) => {
  const about = page.getByRole('button', { name: '遊戲介紹', exact: true })
  for (const [width, height] of [
    [1280, 800],
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [960, 540],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(about).toBeInViewport()
    const tip = page.getByRole('link', { name: /雙人分割畫面教學/ })
    await expect(tip).toBeInViewport({ ratio: 1 })
    await tip.click({ trial: true })
    const collisions = await page.locator('.about-trigger,.race-tip').evaluateAll((triggers) =>
      triggers.flatMap((trigger) => {
        const a = trigger.getBoundingClientRect()
        return [...document.querySelectorAll('.brand,.tools .icon,.menu,.race-tip,footer')]
          .filter((el) => {
            if (el === trigger) return false
            const b = el.getBoundingClientRect()
            return (
              Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
              Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
            )
          })
          .map((el) => el.className)
      }),
    )
    expect(collisions, width + ' × ' + height).toEqual([])
    await about.click()
    await expect(page.getByRole('article')).toContainText('日月潭晨光')
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('button', { name: '關閉遊戲介紹' })).toBeFocused()
    await page.getByRole('button', { name: '回到主選單', exact: true }).click()
    await expect(page.getByRole('article')).toBeHidden()
  }
  await act(page, 'solo').click()
  await expect(about).toBeHidden()
  await expect(page.locator('.race-tip')).toBeHidden()
})

test('the main menu links directly to shared-keyboard controls', async ({ page }) => {
  await page.getByRole('link', { name: /雙人分割畫面教學/ }).click()
  await expect(page).toHaveURL(/race-guide\.html#players$/)
  await expect(page.locator('#players')).toBeInViewport()
  await expect(page.getByRole('table')).toContainText('兩人共用鍵盤的按鍵')
})

test('the overview links to a mobile racing guide with a way back to the main menu', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.getByRole('button', { name: '遊戲介紹', exact: true }).click()
  await page.getByRole('link', { name: /甩尾與雙人對戰攻略/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('攻略')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('link', { name: '雙人對戰', exact: true }).click()
  await expect(page.locator('#players')).toBeInViewport()
  await page.getByRole('link', { name: '開始玩三界卡丁車' }).click()
  await expect(act(page, 'solo')).toBeVisible()
})
