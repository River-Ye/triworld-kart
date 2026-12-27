// Smoke-test the actual production bundle in temporary iOS Simulator Safari instances.
// Safari receives a same-origin QA page; neither the probe nor its results are part of dist.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
const root = resolve(process.env.KART_BUILD || 'dist')
const out = resolve(process.env.KART_QA || 'test-results/ios')
mkdirSync(out, { recursive: true })
const profiles = [
  ['SE', 'iPhone-SE-3rd-generation', '17-0', 0],
  ['Phone15', 'iPhone-15-Pro', '17-0', 14],
  ['Air', 'iPad-Air-5th-generation', '17-0', 29],
  ['Pro', 'iPhone-16-Pro', '26-5', 14],
  ['iPad', 'iPad-Pro-11-inch-M4-8GB', '27-3', 29],
]
const sim = (...args) =>
  execFileSync('xcrun', ['simctl', ...args], {
    encoding: 'utf8',
    timeout: args[0] === 'bootstatus' ? 420000 : 120000,
  }).trim()
const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  png: 'image/png',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
}
const entry = readFileSync(join(root, 'index.html'), 'utf8')
const files = new Map(
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(
      (e) =>
        e.isFile() &&
        /^[a-zA-Z0-9_-]+\.(js|css|woff2|svg|png|wav|mp3)$/.test(e.name) &&
        (e.parentPath === root || e.parentPath === join(root, 'assets')),
    )
    .map((e) => {
      const path = join(e.parentPath, e.name)
      return [path.slice(root.length), path]
    }),
)
async function probe(id, endpoint) {
  const result = { id, errors: [], width: innerWidth, height: innerHeight, dpr: devicePixelRatio }
  const find = (q) => document.querySelector(q)
  const button = (k) => find('[data-act="' + k + '"]')
  const click = (k) => button(k).click()
  window.addEventListener('error', (e) => result.errors.push(e.message))
  const until = async (fn, step) => {
    const t = performance.now()
    while (!fn()) {
      if (performance.now() - t > 25000) throw Error(step)
      await new Promise((r) => setTimeout(r, 80))
    }
  }
  try {
    await until(() => button('solo'), 'home')
    result.build = find('footer small').textContent
    result.touch = navigator.maxTouchPoints
    // Synthetic clicks cannot unlock Safari audio. Verify real decoding of
    // the bundled assets separately from the gesture-based Chrome tests.
    const decoded = (result.decoded = [])
    const decode = AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData = async function (...args) {
      const clip = await decode.apply(this, args)
      decoded.push(Number(clip.duration.toFixed(2)))
      return clip
    }
    click('solo')
    await until(() => find('.roster img') || find('#toast').innerText.includes('WebGL'), 'portraits')
    result.roster = document.querySelectorAll('.tile').length
    click('pick:' + id)
    if (find('.tile.selected')?.dataset.act !== 'pick:' + id) throw Error('driver selection')
    result.driver = find('.driverName h3').innerText
    click('courses')
    click('world:' + Math.floor(id / 10))
    click('track:' + id)
    if (find('.routeTile.selected')?.dataset.act !== 'track:' + id) throw Error('track selection')
    result.track = find('.routeTile.selected strong').innerText
    click('go')
    await until(() => find('.speed') && parseInt(find('.speed').innerText) > 0, 'driving')
    await until(() => decoded.length === 4, 'audio decode')
    decoded.sort((a, b) => a - b)
    if (![0.26, 0.57, 0.72, 53.33].every((s, i) => Math.abs(decoded[i] - s) < 0.09))
      throw Error('audio duration')
    result.speed = find('.speed').innerText
    result.keys = [...document.querySelectorAll('[data-press]')].map((k) => {
      const r = k.getBoundingClientRect()
      return k.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })
    const canvas = find('#game')
    result.pixels = [canvas.width, canvas.height]
    result.ok =
      result.keys.length === 7 &&
      result.keys.every(Boolean) &&
      result.roster === 30 &&
      !result.errors.length &&
      canvas.width > 0 &&
      canvas.height > 0
  } catch (e) {
    result.ok = false
    result.errors.push(String(e), find('#toast')?.innerText)
  }
  await fetch(endpoint, { method: 'POST', body: JSON.stringify(result) })
}
async function check([name, model, runtime, index]) {
  const token = randomUUID()
  const endpoint = '/result-' + token
  let done,
    loaded = false
  const ready = new Promise((resolve) => (done = resolve))
  const server = createServer((req, res) => {
    const host = '127.0.0.1:' + server.address().port
    if (req.headers.host !== host) {
      res.writeHead(403)
      res.end()
      return
    }
    if (
      req.method === 'POST' &&
      req.url === endpoint &&
      req.headers.origin === 'http://' + host &&
      Number(req.headers['content-length']) < 10000
    ) {
      let raw = ''
      req.on('data', (chunk) => (raw += chunk))
      req.on('end', () => {
        res.end('OK')
        try {
          done(JSON.parse(raw))
        } catch {
          done({ ok: false, errors: ['Invalid report'] })
        }
      })
      return
    }
    if (req.method === 'GET' && req.url === '/' + token) {
      loaded = true
      res.writeHead(200, { 'content-type': types.html })
      res.end(
        entry.replace(
          '</body>',
          '<script>(' + probe.toString() + ')(' + index + ',"' + endpoint + '")</script></body>',
        ),
      )
      return
    }
    const path = files.get(req.url)
    if (!path || req.method !== 'GET') {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, { 'content-type': types[path.split('.').pop()] ?? 'text/plain' })
    res.end(readFileSync(path))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let device, timer
  try {
    device = sim(
      'create',
      'Triworld-QA-' + token,
      'com.apple.CoreSimulator.SimDeviceType.' + model,
      'com.apple.CoreSimulator.SimRuntime.iOS-' + runtime,
    )
    if (!/^[0-9a-f-]{36}$/i.test(device)) throw Error('Simulator creation failed')
    sim('bootstatus', device, '-b')
    // On a fresh simulator, Safari can ignore a URL while setting up its first tab.
    sim('launch', device, 'com.apple.mobilesafari')
    await new Promise((resolve) => setTimeout(resolve, 3000))
    const url = 'http://127.0.0.1:' + server.address().port + '/' + token
    for (let attempt = 0; attempt < 3 && !loaded; attempt++) {
      try {
        sim('openurl', device, url)
      } catch (error) {
        if (attempt === 2) throw error
      }
      for (let i = 0; i < 50 && !loaded; i++) await new Promise((resolve) => setTimeout(resolve, 250))
    }
    console.log(name, loaded ? 'Safari loaded' : 'Safari did not open the page')
    const report = await Promise.race([
      ready,
      new Promise((r) => {
        timer = setTimeout(() => r({ ok: false, errors: ['Safari timeout'] }), 90000)
      }),
    ])
    sim('io', device, 'screenshot', join(out, name + '.png'))
    const ok =
      report?.ok === true &&
      report.id === index &&
      report.roster === 30 &&
      Array.isArray(report.keys) &&
      report.keys.length === 7 &&
      report.keys.every((v) => v === true) &&
      parseInt(report.speed) > 0 &&
      report.errors?.length === 0
    const data = { ...report, name, model, runtime, ok }
    writeFileSync(join(out, name + '.json'), JSON.stringify(data, null, 2))
    console.log(JSON.stringify(data))
    if (!ok) process.exitCode = 1
  } finally {
    clearTimeout(timer)
    server.close()
    server.closeAllConnections()
    if (device && /^[0-9a-f-]{36}$/i.test(device)) {
      try {
        sim('shutdown', device)
      } finally {
        sim('delete', device)
      }
    }
  }
}
const names = process.argv.length === 2 ? ['SE', 'Phone15', 'Air'] : process.argv.slice(2)
const selected = profiles.filter(([name]) => names.includes(name))
if (!selected.length || selected.length !== new Set(names).size)
  throw Error('Choose SE, Phone15, Air, Pro or iPad')
for (const p of selected)
  try {
    await check(p)
  } catch (e) {
    console.error(p[0], e.message)
    process.exitCode = 1
  }
