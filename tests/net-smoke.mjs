// Optional browser smoke test: CHROME_CHANNEL=chrome node tests/net-smoke.mjs
import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const result = await build({
  configFile: false,
  build: { write: false, lib: { entry: 'src/net.ts', formats: ['es'], fileName: 'net' } },
})
const files = new Map(result[0].output.map((asset) => ['/' + asset.fileName, asset.code ?? asset.source]))
const server = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(
      '<link rel="stylesheet" href="/net.css"><script type="module">import {Network} from "/net.js";window.net=new Network({open(id){window.peer=id},message(id,data){window.received=data},close(id){window.disconnected=id}})</script>',
    )
  } else if (files.has(req.url)) {
    res.setHeader('Content-Type', req.url.endsWith('css') ? 'text/css' : 'text/javascript')
    res.end(files.get(req.url))
  } else {
    res.writeHead(404).end()
  }
})
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const pages = []
async function scan(from, to) {
  const qr = from.locator('.nw-code img')
  await qr.waitFor()
  const count = Number((await from.locator('.nw-caption').innerText()).match(/\/ (\d+)/)?.[1] || 1)
  const urls = new Set()
  for (let i = 0; i < count; i++) {
    if (i)
      await from.waitForFunction(
        (seen) => !seen.includes(document.querySelector('.nw-code img').src),
        [...urls],
      )
    urls.add(await qr.getAttribute('src'))
  }
  await to
    .locator('.nw-scanner input')
    .setInputFiles(
      [...urls].map((src, i) => ({
        name: i + '.png',
        mimeType: 'image/png',
        buffer: Buffer.from(src.split(',')[1], 'base64'),
      })),
    )
}
try {
  for (let i = 0; i < 2; i++) {
    const tab = await browser.newPage({ viewport: { width: 390, height: 844 } })
    tab.setDefaultTimeout(12000)
    tab.on('pageerror', (err) => console.error(err.message))
    await tab.goto(url)
    pages.push(tab)
  }
  const [host, guest] = pages
  await host.evaluate(() => window.net.invite())
  await guest.evaluate(() => window.net.join())
  await scan(host, guest)
  await host.getByText('下一步・讀取回覆碼').click()
  await scan(guest, host)
  await Promise.all(pages.map((tab) => tab.waitForFunction(() => !!window.peer)))
  for (const [from, to] of [
    [host, guest],
    [guest, host],
  ]) {
    await from.evaluate(() => window.net.send(window.peer, { snapshot: 'X'.repeat(30000) }))
    await to.waitForFunction(() => window.received?.snapshot.length === 30000)
    assert.equal(await to.locator('.nw-layer').count(), 0)
  }
  await guest.evaluate(() => window.net.destroy())
  await host.waitForFunction(() => window.disconnected === window.peer)
  console.log('QR, WebRTC, 30 KB bidirectional messages and disconnect passed.')
} catch (error) {
  for (const tab of pages) console.error(await tab.locator('body').innerText())
  throw error
} finally {
  await browser.close()
  server.close()
}
