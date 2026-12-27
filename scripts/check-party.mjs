// Run after building dist: node scripts/check-party.mjs [4|1] [--lobby|--ranks]
// The local server only delivers dist. Every match uses the real game and WebRTC.
// No traces, screenshots, invite URLs or SDP are saved.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { cpus } from 'node:os'
import { chromium, expect } from '@playwright/test'
import { start } from '../mac/server.cjs'
import { observeAudio, checkStartAudio } from './audio-probe.mjs'

const phone = { viewport: { width: 390, height: 720 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }
const act = (p, name) => p.locator('[data-act="' + name + '"]')
const action = (p, name) => act(p, name).click()
const seats = Array.from({ length: 12 }, (_, i) => i + 1)
const lobbyOnly = process.argv.includes('--lobby')
const ranksOnly = process.argv.includes('--ranks')
function sample() {
  const times = cpus().map((c) => c.times)
  return [
    times.reduce((n, t) => n + t.idle, 0),
    times.reduce((n, t) => n + Object.values(t).reduce((a, b) => a + b, 0), 0),
  ]
}
const layouts = process.argv.includes('4') ? [4] : process.argv.includes('1') ? [1] : [4, 1]
const check = expect.configure({ timeout: 17000 })

async function transfer(src, dst) {
  const img = src.locator('.nw-code img')
  await check(img).toBeVisible()
  const n = Number((await src.locator('.nw-caption').innerText()).match(/\/ (\d+)/)?.[1] || 1)
  const frames = new Set()
  while (frames.size < n) {
    if (frames.size)
      await src.waitForFunction(
        (seen) => !seen.includes(document.querySelector('.nw-code img').src),
        [...frames],
      )
    frames.add(await img.getAttribute('src'))
  }
  await dst.locator('.nw-scanner input').setInputFiles(
    [...frames].map((data, i) => ({
      name: i + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(data.split(',')[1], 'base64'),
    })),
  )
}
async function match(local, url) {
  const label = local === 4 ? '4 local + 8 mobile' : '12 mobile'
  const browser = await chromium.launch({ channel: 'chrome' })
  const pages = []
  let failure = '',
    phase = 'launch'
  function abort(reason) {
    if (!failure) {
      failure = reason
      void browser.close()
    }
  }
  let previous = sample(),
    full = 0
  const watch = setInterval(() => {
    const cpu = sample()
    full = (cpu[0] - previous[0]) / (cpu[1] - previous[1]) < 0.04 ? full + 1 : 0
    previous = cpu
    if (full >= 2) abort('CPU pressure')
    if (process.platform === 'darwin') {
      const level = Number(
        execFileSync('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], { encoding: 'utf8' }),
      )
      if (level > 1) abort('memory pressure')
    }
  }, 1500)
  const timer = setTimeout(() => abort('time limit'), 100000)
  async function tab(mobile) {
    const p = await browser.newPage(mobile ? phone : { viewport: { width: 960, height: 540 } })
    pages.push(p)
    await p.addInitScript(observeAudio)
    // Limit frame requests only during racing. Preserve real input/update timers
    // and WebRTC. This is a functional test, not a performance benchmark.
    await p.addInitScript(
      (delay) => {
        const raf = window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame = (fn) =>
          document.querySelector('#app.playing')
            ? raf(() => setTimeout(() => fn(performance.now()), delay))
            : raf(fn)
      },
      pages.length === 1 ? 110 : 450,
    )
    p.setDefaultTimeout(17000)
    p.on('pageerror', () => abort('page error'))
    p.on('crash', () => abort('renderer crash'))
    p.on('console', (e) => {
      if (/too many active WebGL|context lost/i.test(e.text())) abort('WebGL pressure')
    })
    await p.goto(url)
    await action(p, 'lan')
    return p
  }
  try {
    const host = await tab(local === 1)
    await action(host, 'host')
    if (local > 1) await host.locator('[data-field="count"]').selectOption({ index: local - 1 })
    await action(host, 'courses')
    await host.locator('[data-field="fill"]').selectOption({ index: 0 })
    await action(host, 'go')
    for (let i = local + 1; i <= 12; i++) {
      phase = 'pair P' + i
      const p = await tab(true)
      await action(p, 'join')
      await action(p, 'connect')
      await action(host, 'invite')
      await transfer(host, p)
      await host.getByRole('button', { name: '下一步・讀取回覆碼' }).click()
      await transfer(p, host)
      await check(p.locator('.lobby .member b')).toHaveText('P' + i)
      await check(host.locator('.lobby .member')).toHaveCount(i)
      console.log(label, 'joined', i)
    }
    phase = 'lobby'
    await check(host.locator('.lobby .member b')).toHaveText(seats.map((i) => 'P' + i))
    await check(host.locator('.lobby .member span')).toHaveText(
      seats.map((i) => (i <= local ? '本機' : '已連線')),
    )
    if (lobbyOnly) return
    phase = 'start'
    await action(host, 'start')
    await Promise.all(
      pages.map(async (p, i) => {
        await check(p.locator('#game')).toBeVisible()
        await check(p.locator('.cam .pos small')).toHaveText(Array(i === 0 ? local : 1).fill('/ 12'))
        await check(p.locator('.cam .lap').first()).toContainText(/\d+:\d{2}\.\d{2}/)
        await checkStartAudio(p)
        if (i || local === 1) await check(p.locator('.cam .speed')).toHaveText(/^[1-9]\d* km\/h$/)
      }),
    )
    console.log(label, 'all racing, music, countdown and mobile acceleration verified')
    if (!ranksOnly) return
    phase = 'pause and ranks'
    await action(host, 'pause')
    await check(host.locator('#dialog')).toBeVisible()
    await Promise.all(pages.slice(1).map((p) => check(p.locator('#toast')).toContainText('房主已暫停')))
    const frozen = await host.locator('.cam .lap').first().innerText()
    await Promise.all(pages.map((p) => check(p.locator('.cam .lap').first()).toHaveText(frozen)))
    const ranks = (await Promise.all(pages.map((p) => p.locator('.cam .pos em').allInnerTexts())))
      .flat()
      .map(Number)
    assert.deepEqual(
      ranks.slice().sort((a, b) => a - b),
      seats,
    )
    console.log(label, 'synchronized', frozen, 'ranks', ranks.join(','))
    phase = 'resume'
    await host.getByRole('button', { name: '繼續比賽' }).click()
    await Promise.all(pages.map((p) => check(p.locator('.cam .lap').first()).not.toHaveText(frozen)))
    console.log(label, 'all resumed')
  } catch (e) {
    // Keep signaling data out of Playwright diagnostic logs.
    throw Error(
      label +
        ' stopped during ' +
        phase +
        ': ' +
        (failure || e.name + ' ' + e.stack?.match(/check-party\.mjs:\d+:\d+/)?.[0]),
    )
  } finally {
    clearInterval(watch)
    clearTimeout(timer)
    await browser.close()
  }
}

const server = await start({
  address: '127.0.0.1',
  root: join(import.meta.dirname, '../dist'),
  emit: () => {},
})
try {
  const url = new URL(server.invite()).origin
  server.cancel()
  for (const local of layouts) await match(local, url)
} finally {
  await server.stop()
}
