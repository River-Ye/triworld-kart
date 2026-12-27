// npm run build && node scripts/check-audio.mjs
// A real two-player WebRTC match. Read Web Audio signals inside isolated test
// pages, never the microphone, system output, or the user's Chrome profile.
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { observeAudio } from './audio-probe.mjs'

const check = expect.configure({ timeout: 12000 })
const action = (p, id) => p.locator('[data-act="' + id + '"]').click()
const score = (p) => p.locator('.cam .lap')
const resume = (p) => p.getByRole('button', { name: '繼續比賽' }).click()

async function scan(from, to) {
  const qr = from.locator('.nw-code img')
  await check(qr).toBeVisible()
  const count = Number((await from.locator('.nw-caption').innerText()).match(/\/ (\d+)/)?.[1] || 1)
  const frames = new Set()
  while (frames.size < count) {
    if (frames.size)
      await from.waitForFunction(
        (seen) => !seen.includes(document.querySelector('.nw-code img').src),
        [...frames],
      )
    frames.add(await qr.getAttribute('src'))
  }
  await to.locator('.nw-scanner input').setInputFiles(
    [...frames].map((src, i) => ({
      name: i + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(src.split(',')[1], 'base64'),
    })),
  )
}

const server = await preview({
  configFile: false,
  logLevel: 'error',
  preview: { host: '127.0.0.1', port: 0 },
})
let browser,
  pairing = true,
  errors = 0
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const host = await browser.newPage({ viewport: { width: 1024, height: 640 } })
  const guest = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  })
  const both = (f) => Promise.all([host, guest].map(f))
  await both(async (p) => {
    p.on('pageerror', () => errors++)
    p.setDefaultTimeout(15000)
    await p.addInitScript(observeAudio)
    await p.goto('http://127.0.0.1:' + server.httpServer.address().port + '/')
    await action(p, 'lan')
  })
  await action(host, 'host')
  await action(host, 'courses')
  await host.locator('[data-field="mode"]').selectOption({ label: '計時積分戰' })
  await host.locator('[data-field="fill"]').selectOption({ index: 0 })
  await action(host, 'go')
  await action(host, 'invite')
  await action(guest, 'join')
  await action(guest, 'pick:1')
  await action(guest, 'connect')
  await scan(host, guest)
  await host.getByRole('button', { name: '下一步・讀取回覆碼' }).click()
  await scan(guest, host)
  await check(guest.locator('.lobby .member b')).toHaveText('P2')
  pairing = false
  await action(host, 'start')

  // Start stationary, each carrying one guaranteed projectile. There are no
  // other racers to supply spurious hits or collisions.
  await check(guest.locator('#game')).toBeVisible()
  await action(guest, 'pause')
  await action(guest, 'auto')
  await resume(guest)
  await both(async (p) => {
    await check(p.locator('.cam .item')).toHaveText('流星彈')
    await check(score(p)).toContainText(/1[67]\ds/)
    await check(p.locator('.cam .speed')).toHaveText('0 km/h')
  })
  await host.keyboard.press('Space')
  await check(score(guest)).toHaveText(/^♥♥\s+.*0 分$/)
  await check(guest.locator('.cam .signal')).not.toHaveText('暈眩')
  await guest.locator('[data-press="use"]').tap()
  await both((p) => check(score(p)).toHaveText(/^♥♥\s+.*1 分$/))

  // Leave multiple snapshot intervals to detect repeated sounds for one hit.
  await host.waitForTimeout(850)
  await both(async (p, i) => {
    const { notes, mix } = await p.evaluate(() => window.meter)
    const count = (voice) => notes.filter((n) => n.voice === voice)
    const seat = 'P' + (i + 1)
    for (const [tone, n] of [
      [510, 2],
      [970, 1],
      [625, 1],
      ['music', 1],
      ['effect', 2],
    ]) {
      assert.equal(count(tone).length, n, seat + ' played ' + tone)
      assert.ok(
        count(tone).every((n) => n.peak > 0.001),
        seat + ' audible ' + tone,
      )
    }
    assert.ok(count('music')[0].seconds > 45)
    assert.ok(count('effect').every((n) => Math.abs(n.seconds - 0.72) < 0.03))
    assert.ok(mix.peak > 0.01 && mix.peak < 1)
    console.log(seat, 'countdown, music, launch, two hits, mix peak', mix.peak.toFixed(3))
  })

  // The starting positions face each other. Drive straight through the boxes
  // into a sustained contact, and check that one impact isn't replayed per tick.
  await action(guest, 'pause')
  await action(guest, 'auto')
  await Promise.all([resume(guest), host.keyboard.down('ArrowUp')])
  await both((p) => check(p.locator('.cam .speed')).toHaveText(/^[1-9]\d+ km\/h$/))
  await both((p) =>
    p.waitForFunction(() =>
      window.meter.notes.some(
        (n) => n.voice === 'effect' && Math.abs(n.seconds - 0.26) < 0.03 && n.peak > 0.001,
      ),
    ),
  )
  await host.waitForTimeout(550)
  await action(host, 'pause')
  await check(guest.locator('#toast')).toContainText('房主已暫停')
  await host.waitForTimeout(900)
  await both(async (p, i) => {
    const { notes, mix } = await p.evaluate(() => {
      const data = window.meter
      const playing = data.mix
      data.mix = { peak: 0, samples: 0 }
      return { notes: data.notes, mix: playing }
    })
    const effects = notes.filter((n) => n.voice === 'effect')
    assert.equal(effects.length, 3)
    assert.ok(notes.some((n) => n.voice === 750 && n.peak > 0.001))
    assert.ok(notes.some((n) => n.voice === 'engine' && n.maxHz > 90 && n.peak > 0.004))
    assert.ok(mix.peak < 1)
    console.log('P' + (i + 1), 'pickup, engine, impact, mix peak', mix.peak.toFixed(3))
  })
  await host.waitForTimeout(400)
  await both(async (p) => {
    const mix = await p.evaluate(() => window.meter.mix)
    assert.ok(mix.samples > 0 && mix.peak < 0.0001)
  })
  await resume(host)
  // Resuming must seek to the paused race time on both devices. A menu click
  // or the engine alone should never qualify as music returning.
  const offsets = await both(async (p) => {
    await p.waitForFunction(() => {
      const { notes, mix } = window.meter
      return mix.peak > 0.01 && notes.filter((n) => n.voice === 'music' && n.peak > 0.001).length >= 2
    })
    const notes = await p.evaluate(() => window.meter.notes)
    const loops = notes.filter((n) => n.voice === 'music')
    assert.equal(loops.length, 2)
    assert.ok(loops[1].offset >= 6)
    assert.equal(notes.filter((n) => n.voice === 'effect').length, 3)
    return loops[1].offset
  })
  assert.ok(Math.abs(offsets[0] - offsets[1]) < 0.4)
  assert.equal(errors, 0)
  console.log(
    'PASS • synchronized pause, silence and music resume at',
    offsets.map((n) => n.toFixed(2)).join(' / '),
    's',
  )
} catch (error) {
  if (pairing) throw Error('Audio test could not pair the two browsers')
  throw error
} finally {
  await browser?.close()
  await server.close()
}
