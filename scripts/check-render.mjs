// node scripts/check-render.mjs [output-directory] [--bench-only]
// One Chrome process, one page at a time. Vite bundles the actual game modules in RAM.
// Timings include one synchronous WebGL readback per frame, so they are relative
// measurements for this machine and browser, not a device FPS or refresh-rate claim.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const args = process.argv.slice(2)
const folder = resolve(args.find((x) => !x.startsWith('--')) ?? 'test-results/render')
const benchOnly = args.includes('--bench-only')
await mkdir(folder, { recursive: true })
const entry = resolve('scripts/__render_probe__.js')
const bundle = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  plugins: [
    {
      name: 'probe',
      load(id) {
        if (id === entry)
          return `
      import {View} from '../src/view'
      import {tracks,createRace,step} from '../src/sim'
      import {drivers} from '../src/drivers'
      import {Vector3} from 'three'
      window.game={View,tracks,createRace,step,drivers,Vector3}
    `
      },
      resolveId(id) {
        if (id === entry) return entry
      },
    },
  ],
  build: { write: false, target: 'es2022', rollupOptions: { input: entry } },
})
const js = bundle.output.find((x) => x.type === 'chunk' && x.isEntry).code
const http = createServer((req, res) => {
  if (req.url === '/probe.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' })
    res.end(js)
  } else if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end(
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas><script type="module" src="/probe.js"></script>',
    )
  } else {
    res.writeHead(204)
    res.end()
  }
})
await new Promise((r) => http.listen(0, '127.0.0.1', r))

function setup() {
  const { View, createRace, tracks, drivers, Vector3, step } = window.game
  const canvas = document.querySelector('canvas')
  const view = new View(canvas)
  const { renderer, scene } = view
  const gl = renderer.getContext()
  const info = renderer.info
  info.autoReset = false
  function verify(condition, name) {
    if (!condition) throw Error(name)
  }
  function grid(track, mode = tracks[track].radius ? 'battle' : 'item', same = false) {
    return createRace({
      track,
      mode,
      laps: 3,
      drivers: Array.from({ length: 12 }, (_, i) => ({
        id: same ? 0 : (track + 7 * i) % 30,
        style: i % 5,
        skin: i % 4,
        ai: true,
      })),
    })
  }
  function stats() {
    const arrays = new Set()
    scene.traverse((o) => {
      if (!o.geometry) return
      for (const attr of Object.values(o.geometry.attributes)) arrays.add(attr.array)
      if (o.geometry.index) arrays.add(o.geometry.index.array)
      if (o.instanceMatrix) arrays.add(o.instanceMatrix.array)
    })
    return {
      ...info.memory,
      programs: info.programs.length,
      geometryBytes: [...arrays].reduce((n, a) => n + a.byteLength, 0),
    }
  }
  const pixel = new Uint8Array(4)
  function draw(state, seats) {
    info.reset()
    view.render(state, seats)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    verify(!gl.isContextLost() && gl.getError() === gl.NO_ERROR, 'WebGL error')
  }
  function bench({ count, phase }) {
    const seats = [0, 4, 8, 11].slice(0, count)
    const state = grid(0)
    if (phase === 'moving') for (let i = 0; i < 420; i++) step(state, [], 1 / 60)
    const frames = []
    for (let j = 0; j < 35; j++) {
      // Same starting pack and geometry at each repeat, with animation enabled.
      step(state, [], 1 / 60)
      const start = performance.now()
      draw(state, seats)
      const ms = performance.now() - start
      if (j >= 4)
        frames.push({
          ms,
          draws: info.render.calls,
          triangles: info.render.triangles,
          w: canvas.width,
          h: canvas.height,
        })
    }
    verify(new Set(frames.map((f) => f.w + 'x' + f.h)).size === 1, 'resolution changed mid-benchmark')
    const samples = frames.map((f) => f.ms).sort((a, b) => a - b)
    return { phase, count, ...frames[0], ...stats(), median: samples[15], p94: samples[28], samples }
  }
  function portraits() {
    const data = new Set()
    const copy = document.createElement('canvas')
    copy.width = 224 * 6
    copy.height = 224 * 5
    const g = copy.getContext('2d', { willReadFrequently: true })
    return Promise.all(
      drivers.map(async (_, i) => {
        const url = view.portrait(i)
        verify(url === view.portrait(i), 'portrait cache ' + i)
        data.add(url)
        const image = new Image()
        image.src = url
        await image.decode()
        const x = (i % 6) * 224,
          y = Math.floor(i / 6) * 224
        g.drawImage(image, x, y)
        const rgba = g.getImageData(x, y, 224, 224).data
        let area = 0
        for (let j = 3; j < rgba.length; j += 4) area += +(rgba[j] > 125)
        verify(area > 4500 && area < 46000, 'portrait alpha ' + i)
      }),
    ).then(() => {
      verify(data.size === 30, 'duplicate portrait')
      return copy.toDataURL()
    })
  }
  function check(track, count, stress, save) {
    const state = grid(track, stress ? 'survival' : undefined, stress)
    const seats = [0, 4, 8, 11].slice(0, count)
    if (stress) {
      // All the same driver, eliminations, a respawn, projectiles, spinning and jumping.
      Object.assign(state.cars[0], {
        y: 1.7,
        vertical: 2,
        speed: 46,
        boost: 1,
        slip: 0.24,
        steer: -1,
        shield: 1,
      })
      Object.assign(state.cars[4], { drift: 1, fired: 0.15, target: 8, stun: 0.5 })
      state.cars[2].out = true
      state.cars[5].respawn = 2
      seats[2] = 0 // eliminated player spectating the same leader
    } else if (count !== 1) {
      for (let j = 0; j < 270; j++) step(state, [], 1 / 60)
    }
    const cameras = []
    scene.onBeforeRender = (_r, _s, camera) => {
      const target = seats[cameras.length]
      const model = view.fleet.models[target]
      const car = state.cars[target]
      const center = new Vector3().setFromMatrixPosition(model.car.matrixWorld)
      verify(
        model.car.visible && model.driver.visible && Math.hypot(center.x - car.x, center.z - car.z) < 0.001,
        'target model missing or stale',
      )
      verify(view.fleet.treads.count >= 2 && view.fleet.shadows.count >= 1, 'lost car instances')
      const pos = new Vector3(car.x, car.y + 1, car.z).project(camera)
      verify(Math.abs(pos.x) < 0.1 && Math.abs(pos.y) < 0.88 && Math.abs(pos.z) < 1, 'car outside camera')
      cameras.push([pos.x, pos.y, pos.z, camera.aspect])
    }
    draw(state, seats)
    scene.onBeforeRender = () => {}
    verify(cameras.length === count, 'camera count')
    const w = canvas.width,
      h = canvas.height
    const pixels = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    const columns = count > 1 ? 2 : 1,
      rows = count > 2 ? 2 : 1
    const colors = seats.map((_, j) => {
      const unique = new Set()
      for (let i = 1; i < 45; i++)
        for (let k = 1; k < 45; k++) {
          const x = Math.floor((((j % columns) + i / 45) * w) / columns)
          const y = Math.floor(((rows - 1 - Math.floor(j / columns) + k / 45) * h) / rows)
          const a = (x + y * w) * 4
          if (pixels[a + 3] > 127) unique.add((pixels[a] << 16) | (pixels[a + 1] << 8) | pixels[a + 2])
        }
      verify(unique.size > 45, 'empty quadrant ' + track + ' / ' + j)
      return unique.size
    })
    return {
      track,
      count,
      w,
      h,
      cameras,
      colors,
      drivers: seats.map((i) => state.config.drivers[i].id),
      draws: info.render.calls,
      triangles: info.render.triangles,
      ...stats(),
      image: save ? canvas.toDataURL() : undefined,
    }
  }
  async function sustainedLoad() {
    // Keep the same real canvas and camera. Pace consecutive frames below
    // 28 Hz to exercise the adaptive budget without faking the clock.
    const state = grid(0)
    const before = canvas.width
    const intervals = []
    for (let i = 0; i < 24; i++) {
      const start = performance.now()
      await new Promise((resolve) => setTimeout(resolve, 45))
      step(state, [], 1 / 60)
      draw(state, [0])
      intervals.push(performance.now() - start)
    }
    return { before, after: canvas.width, intervals }
  }
  window.qa = {
    sustainedLoad,
    bench,
    check,
    portraits,
    dispose: () => {
      view.dispose()
      return { ...info.memory }
    },
  }
  return {
    tracks: tracks.length,
    drivers: drivers.length,
    mobile: view.mobile,
    dpr: devicePixelRatio,
    webgl: gl.getParameter(gl.VERSION),
  }
}
let browser
const report = { errors: [], benchmarks: [], devices: [] }
async function saveImage(name, data) {
  await writeFile(resolve(folder, name + '.png'), Buffer.from(data.split(',')[1], 'base64'))
}
async function exercise(mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 }
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: mobile,
    isMobile: mobile,
  })
  page.on('pageerror', (e) => report.errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text())
  })
  await page.goto('http://127.0.0.1:' + http.address().port)
  const device = await page.evaluate(setup)
  assert.equal(device.mobile, mobile)
  assert.equal(device.tracks, 33)
  assert.equal(device.drivers, 30)
  device.frames = []
  report.devices.push(device)
  if (!mobile) {
    for (const phase of ['grid', 'moving'])
      for (const count of [1, 2, 4]) {
        const metric = await page.evaluate((n) => window.qa.bench(n), { count, phase })
        report.benchmarks.push(metric)
        console.log(
          phase,
          count,
          metric.draws,
          metric.triangles,
          metric.geometryBytes,
          metric.median,
          metric.p94,
        )
      }
    console.log('Timed samples complete.')
    if (!benchOnly) await saveImage('portraits', await page.evaluate(() => window.qa.portraits()))
  }
  if (!benchOnly) {
    const seen = new Set()
    async function check(t, n, suffix, save, stress = false) {
      const row = await page.evaluate((args) => window.qa.check(...args), [t, n, stress, save])
      if (save) await saveImage(t + '-' + suffix, row.image)
      delete row.image
      row.drivers.forEach((d) => seen.add(d))
      device.frames.push(row)
      return row
    }
    for (let t = 0; t < 33; t++) {
      if (mobile) {
        for (const portrait of [true, false]) {
          await page.setViewportSize(portrait ? viewport : { width: 844, height: 390 })
          await check(t, 1, portrait ? 'portrait' : 'landscape', [0, 1, 10, 11, 20, 21, 30, 31].includes(t))
        }
      } else {
        for (const n of [1, 2, 3, 4]) await check(t, n, n + 'p', [0, 10, 20, 30].includes(t))
      }
    }
    assert.equal(seen.size, 30)
    if (mobile) {
      // Every call changes either the track or the viewport. None of those
      // transient costs should be counted as slow steady-state race frames.
      const sizes = new Set(device.frames.map((f) => [f.w, f.h].sort((a, b) => a - b).join('x')))
      assert.equal(sizes.size, 1, 'lost resolution during rotation: ' + [...sizes].join(', '))
    }
    if (!mobile) await check(32, 4, 'effects', true, true)
    else await page.setViewportSize(viewport)
    const first = device.frames[0]
    const repeated = await check(0, 1, 'repeat', false)
    for (const k of ['geometries', 'textures', 'programs', 'geometryBytes'])
      assert.ok(repeated[k] <= first[k] + 1, 'resource growth after course changes: ' + k)
  }
  if (mobile && !benchOnly) {
    device.adaptation = await page.evaluate(() => window.qa.sustainedLoad())
    assert.ok(
      device.adaptation.after < device.adaptation.before,
      'sustained slow frames should adapt resolution',
    )
  }
  device.afterDispose = await page.evaluate(() => window.qa.dispose())
  assert.equal(device.afterDispose.textures, 0)
  assert.ok(device.afterDispose.geometries <= 1, 'unexpected geometry after disposal')
  console.log(
    mobile ? 'Phone emulation' : 'Desktop',
    device.frames.length,
    'frames checked.',
    device.afterDispose,
  )
  await page.close()
}
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
  report.browser = browser.version()
  await exercise(false)
  if (!benchOnly) await exercise(true)
  assert.deepEqual(report.errors, [])
} finally {
  await browser?.close()
  http.close()
  await writeFile(resolve(folder, 'report.json'), JSON.stringify(report, null, 2))
}
