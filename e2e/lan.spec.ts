import { test, expect, type Page } from '@playwright/test'
import { observeAudio, checkStartAudio } from '../scripts/audio-probe.mjs'

const act = (p: Page, id: string) => p.locator('[data-act="' + id + '"]')
const rank = (p: Page) => p.locator('.cam .pos em')
const lap = (p: Page) => p.locator('.cam .lap')
const speed = (p: Page) => p.locator('.cam .speed')
const moving = /^[1-9]\d+ km\/h$/

// Upload the original lossless PNGs through the same file chooser as QR screenshots.
// Multiple frames rotate on devices with long descriptions.
async function scan(sender: Page, receiver: Page) {
  const qr = sender.locator('.nw-code img')
  await expect(qr).toBeVisible()
  const count = Number((await sender.locator('.nw-caption').innerText()).match(/\/ (\d+)/)?.[1] || 1)
  const frames = new Set<string>()
  while (frames.size < count) {
    if (frames.size)
      await sender.waitForFunction(
        (seen) => !seen.includes(document.querySelector<HTMLImageElement>('.nw-code img')!.src),
        [...frames],
      )
    const src = await qr.getAttribute('src')
    if (!src?.startsWith('data:image/png;base64,')) throw Error('Missing pairing PNG')
    frames.add(src)
  }
  const chooser = receiver.waitForEvent('filechooser')
  await receiver.getByRole('button', { name: '讀取 QR 截圖' }).click()
  await (
    await chooser
  ).setFiles(
    [...frames].map((src, i) => ({
      name: 'qr-' + i + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(src.split(',')[1], 'base64'),
    })),
  )
}
async function pair(host: Page, guest: Page) {
  await act(guest, 'connect').click()
  await scan(host, guest)
  await host.getByRole('button', { name: '下一步・讀取回覆碼' }).click()
  await scan(guest, host)
  for (const page of [host, guest]) await expect(page.locator('.nw-layer')).toHaveCount(0)
}
async function openRoom(host: Page, guest: Page, withAI: boolean) {
  expect(host.context()).not.toBe(guest.context())
  await Promise.all(
    [host, guest].map(async (page) => {
      await page.goto('/')
      await act(page, 'lan').click()
    }),
  )
  await act(host, 'host').click()
  await act(host, 'courses').click()
  if (!withAI) await host.locator('[data-field="fill"]').selectOption({ index: 0 })
  await act(host, 'go').click()
  await expect(act(host, 'start')).toBeVisible()
}

test('two independent browsers pair, a guest overtakes and host pause synchronizes both race clocks', async ({
  page: host,
  browser,
}) => {
  const guest = await browser.newPage({ viewport: { width: 1024, height: 680 } })
  const errors: string[] = []
  for (const p of [host, guest]) p.on('pageerror', (e) => errors.push(e.message))
  try {
    await openRoom(host, guest, false)
    await act(host, 'invite').click()
    await act(guest, 'join').click()
    await act(guest, 'pick:1').click()
    await pair(host, guest)
    await expect(host.locator('.lobby .member')).toHaveCount(2)
    await expect(host.locator('.lobby .member').nth(1)).toContainText('已連線')
    await expect(guest.locator('.lobby .member')).toContainText('P2')
    await act(host, 'start').click()
    for (const p of [guest, host]) {
      await expect(p.locator('#game')).toBeVisible()
      await expect(lap(p)).toContainText(/\d+:\d{2}\.\d{2}/)
      await expect(speed(p)).toHaveText('0 km/h')
    }
    await expect(rank(host)).toHaveText('1')
    await expect(rank(guest)).toHaveText('2')
    await guest.keyboard.down('ArrowUp')
    await expect(speed(guest)).toHaveText(moving)
    await expect(rank(guest)).toHaveText('1')
    await expect(rank(host)).toHaveText('2')
    await guest.keyboard.up('ArrowUp')
    await act(host, 'pause').click()
    await expect(guest.locator('#toast')).toContainText('房主已暫停')
    const frozen = await lap(host).innerText()
    await expect(lap(guest)).toHaveText(frozen)
    // Sample over several network updates to prove the pause reached both clocks.
    await host.waitForTimeout(400)
    for (const p of [host, guest]) await expect(lap(p)).toHaveText(frozen)
    await host.getByRole('button', { name: '繼續比賽' }).click()
    for (const p of [host, guest]) await expect(lap(p)).not.toHaveText(frozen)
    // A quick use press and release can both occur within one 33 ms send interval.
    await guest.keyboard.down('ArrowUp')
    const slot = guest.locator('.cam .item')
    await expect(slot).toHaveText(/^(能量盾|渦輪瓶|流星彈|脈衝波)$/)
    await guest.keyboard.up('ArrowUp')
    await guest.keyboard.press('Space')
    await expect(slot).toHaveText(/^(護盾生效)?$/, { timeout: 3000 })
    await expect(host.locator('.cam .item')).toHaveText('')
    expect(errors).toEqual([])
  } finally {
    await guest.close()
  }
})

test('a paired mobile controller can drive P1 on the host using held touchscreen gas', async ({
  page: host,
  browser,
}) => {
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 844, height: 390 },
  })
  try {
    await phone.addInitScript(observeAudio)
    await openRoom(host, phone, true)
    await act(host, 'padInvite:0').click()
    await act(phone, 'pad').tap()
    await pair(host, phone)
    await expect(host.locator('.lobby .member')).toContainText('手機手把已連線')
    await expect(phone.locator('#app.pad')).toContainText('P1')
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      await phone.setViewportSize(viewport)
      const keys = phone.locator('[data-press]')
      await expect(keys).toHaveCount(7)
      expect(
        await keys.evaluateAll((buttons) =>
          buttons.every((b, i) => {
            const r = b.getBoundingClientRect()
            return (
              r.width >= 44 &&
              r.height >= 44 &&
              b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) &&
              buttons.slice(i + 1).every((k) => {
                const o = k.getBoundingClientRect()
                return o.right <= r.left || o.left >= r.right || o.bottom <= r.top || o.top >= r.bottom
              })
            )
          }),
        ),
      ).toBe(true)
    }
    await act(phone, 'auto').tap()
    await expect(act(phone, 'auto')).toHaveText('手動油門')
    await act(host, 'start').click()
    await expect(lap(host)).toContainText(/\d+:\d{2}\.\d{2}/)
    await expect(speed(host)).toHaveText('0 km/h')
    await checkStartAudio(phone)
    const button = phone.locator('[data-press="gas"]')
    await expect(button).toBeInViewport()
    const box = await button.boundingBox()
    if (!box) throw Error('No gas pedal')
    const session = await phone.context().newCDPSession(phone)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }],
    })
    await expect(button).toHaveClass(/held/)
    await expect(speed(host)).toHaveText(moving)
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await session.detach()
    await expect(button).not.toHaveClass(/held/)
  } finally {
    await phone.close()
  }
})
