// Test production files with Chrome's real pointer events, CSS pixels and DPR emulation.
// Override KART_BUILD to compare an older dist. The preview never listens on the LAN.
import { chromium } from '@playwright/test'
import { observeAudio, checkStartAudio } from './audio-probe.mjs'
import { preview } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const output = resolve(process.env.KART_QA || 'test-results/devices')
mkdirSync(output, { recursive: true })
const sizes = [
  [320, 568, 2],
  [375, 667, 2],
  [390, 844, 3],
  [393, 852, 3],
  [430, 932, 3],
  [360, 740, 3],
  [412, 915, 2.625],
  [384, 854, 2.75],
  [344, 882, 3],
  [712, 800, 2],
  [768, 1024, 2],
  [820, 1180, 2],
  [1024, 1366, 2],
  [600, 960, 2],
]
const profiles = [
  ...sizes.flatMap(([w, h, dpr]) => [
    [w, h, dpr, 1, true],
    [h, w, dpr, 1, true],
  ]),
  [750, 480, 1, 4],
  [1024, 576, 1, 2],
  [1280, 800, 2, 3],
  [1512, 982, 2, 1],
  [1920, 1080, 1, 4],
  [800, 600, 1, 3],
  [960, 540, 1, 4],
  [1440, 900, 1, 2],
  [844, 390, 2, 2, true],
  [820, 1180, 2, 3, true],
  [1024, 768, 2, 4, true],
  [390, 844, 2, 4, true],
]
const quick = process.argv.includes('--quick')
const host = await preview({
  configFile: false,
  logLevel: 'error',
  build: { outDir: resolve(process.env.KART_BUILD || 'dist') },
  preview: { host: '127.0.0.1', port: 0 },
})
const results = []
let browser
function inspect(touch) {
  const issues = []
  const rect = (e) => e.getBoundingClientRect()
  const overlap = (a, b) =>
    Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
    Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1
  const bar = rect(document.querySelector('.gamebar'))
  const keys = [...document.querySelectorAll('[data-press]')]
  if (keys.length !== (touch ? 7 : 0)) issues.push('touch count')
  for (const [i, k] of keys.entries()) {
    const r = rect(k)
    if (
      !k.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ||
      r.left < 0 ||
      r.right > innerWidth + 1 ||
      r.bottom > innerHeight + 1
    )
      issues.push('key ' + k.dataset.press)
    if (keys.slice(i + 1).some((other) => overlap(r, rect(other))))
      issues.push('keys overlap ' + k.dataset.press)
  }
  for (const cam of document.querySelectorAll('.cam:not(.extra)')) {
    const boundary = rect(cam)
    const blocks = [...cam.querySelectorAll('.pos,.lap,.speed,.boost,.route,.item:not(:empty)')]
    for (const [n, el] of blocks.entries()) {
      const r = rect(el)
      if (
        r.left < boundary.left - 1 ||
        r.right > boundary.right + 1 ||
        r.top < boundary.top - 1 ||
        r.bottom > boundary.bottom + 1
      )
        issues.push('clipped ' + el.className)
      if (overlap(r, bar)) issues.push('menu ' + el.className)
      for (const other of blocks.slice(n + 1))
        if (overlap(r, rect(other))) issues.push(el.className + ' / ' + other.className)
      if (keys.some((k) => overlap(r, rect(k)))) issues.push('control / ' + el.className)
    }
  }
  const canvas = document.querySelector('#game')
  const r = rect(canvas)
  if (
    Math.abs(r.width - innerWidth) > 1 ||
    Math.abs(r.height - rect(document.querySelector('.hud')).height) > 1 ||
    !canvas.width ||
    !canvas.height
  )
    issues.push('canvas size')
  return [...new Set(issues)]
}
async function scenario(i, [width, height, deviceScaleFactor, seats, touch = false]) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor,
    isMobile: touch,
    hasTouch: touch,
    serviceWorkers: 'allow',
  })
  const page = await ctx.newPage()
  if (!quick) await page.addInitScript(observeAudio)
  const track = i % 33,
    id = (i * 7 + 29) % 30
  const mode = track >= 30 ? 4 + (track % 2) : seats === 1 && i % 5 === 4 ? 6 : i === 28 ? 3 : i % 4
  const row = { i, width, height, deviceScaleFactor, seats, touch, track, id, mode, issues: [] }
  const pending = page.locator('#app')
  const act = (k) => page.locator('[data-act="' + k + '"]')
  const select = (k, n) => page.locator('[data-field="' + k + '"]').selectOption({ index: n })
  const click = async (k) => {
    const el = act(k)
    await el.evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await (touch ? el.tap() : el.click())
  }
  const layout = async (name) => {
    const extra = await pending.evaluate((e) => e.scrollWidth - e.clientWidth)
    if (extra > 1) row.issues.push(name + ' overflow ' + extra)
  }
  page.on('pageerror', (e) => row.issues.push(e.message))
  page.setDefaultTimeout(5500)
  try {
    await page.goto('http://127.0.0.1:' + host.httpServer.address().port + '/')
    await act('solo').waitFor()
    row.build = await page.locator('footer small').innerText()
    await layout('home')
    await click(seats === 1 ? 'solo' : 'local')
    if (seats > 1) await select('count', seats - 2)
    await select('style', i % 5)
    await page.locator('.roster img').nth(29).waitFor()
    await layout('garage')
    await click('pick:' + id)
    row.driver = await page.locator('.driverName h3').innerText()
    assert.equal(await page.locator('.tile.selected').getAttribute('data-act'), 'pick:' + id)
    if (
      !(await act('pick:' + id).evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }))
    )
      row.issues.push('lost selection')
    await click('courses')
    await select('mode', mode)
    if (track < 30) await click('world:' + Math.floor(track / 10))
    await click('track:' + track)
    await layout('courses')
    row.course = await page.locator('.routeTile.selected strong').innerText()
    assert.equal(await page.locator('.routeTile.selected').getAttribute('data-act'), 'track:' + track)
    await click('go')
    if (seats > 1) await click('start')
    await page.locator('.speed:not(:empty)').first().waitFor()
    assert.equal(await page.locator('.cam:not(.extra)').count(), seats)
    row.issues.push(...(await page.evaluate(inspect, touch)))
    await page.evaluate(() => document.fonts.ready.then(() => {}))
    if (touch) {
      await page.locator('[data-press=right]').tap({ timeout: 2000 })
      await page.setViewportSize({ width: height, height: width })
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      )
      row.issues.push(...(await page.evaluate(inspect, touch)).map((s) => 'rotated ' + s))
      await page.setViewportSize({ width, height })
    }
    for (const key of ['ArrowUp', 'w', 'i', 't'].slice(touch ? 1 : 0, seats)) await page.keyboard.down(key)
    if (!quick) {
      await page.waitForFunction(
        () => [...document.querySelectorAll('.speed')].every((e) => parseInt(e.innerText) > 0),
        null,
        { timeout: 12000 },
      )
      await checkStartAudio(page)
      row.speed = await page.locator('.speed').allInnerTexts()
      row.issues.push(...(await page.evaluate(inspect, touch)).map((s) => 'moving ' + s))
    }
    if (row.issues.length || [0, 1, 7, 19, 24, 28, 30, 31, 37, 39].includes(i))
      await page.screenshot({ path: join(output, i + '-race.png'), scale: 'css' })
    await click('pause')
    await click('music')
    await click('sound')
    await click('quit')
    await act('solo').waitFor()
    row.home = true
  } catch (e) {
    row.issues.push(e.message.split('\n')[0])
    await page.screenshot({ path: join(output, i + '-error.png') }).catch(() => {})
  } finally {
    await ctx.close()
  }
  results.push(row)
  writeFileSync(join(output, 'devices.json'), JSON.stringify(results, null, 2))
  console.log(i, width, height, row.home ? 'home' : 'failed', row.issues.join(', '))
  if (row.issues.length) process.exitCode = 1
}
try {
  browser = await chromium.launch({ channel: 'chrome' })
  for (const [i, p] of profiles.entries()) {
    if (quick && ![0, 1, 4, 7, 16, 19, 24, 28, 29, 30, 31, 32, 33, 36, 37, 38, 39].includes(i)) continue
    if (process.env.KART_CASES && !process.env.KART_CASES.split(',').map(Number).includes(i)) continue
    await scenario(i, p)
  }
} finally {
  await browser?.close()
  await host.close()
}
