import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const url = 'https://kart.riverye.com/'
test('the public game has one HTTPS identity, readable text and local assets', () => {
  const html = read('index.html')
  assert.equal(html.match(/rel="canonical"/g)?.length, 1)
  assert.ok(html.includes('rel="canonical" href="' + url + '"'))
  assert.ok(html.includes('property="og:url" content="' + url + '"'))
  assert.match(html, /<title>三界卡丁車.*3D.*<\/title>/)
  assert.match(html, /<h1>三界卡丁車/)
  assert.match(html, /30 條.*賽道/)
  assert.doesNotMatch(html, /noindex|nofollow|<base\b/i)
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])
  const game = data['@graph'].find((node: { '@type': string }) => node['@type'] === 'VideoGame')
  assert.equal(game.url, url)
  assert.equal(game.image, url + 'cover.png')
  assert.equal(game.name, '三界卡丁車')
  assert.equal(game.inLanguage, 'zh-Hant')
  assert.ok(read('public/cover.png').length > 0)
})
test('Google can crawl the game and discover its sitemap without invitation or session URLs', () => {
  const robots = read('public/robots.txt')
  assert.match(robots, /^User-agent: \*\nAllow: \/$/m)
  assert.ok(robots.includes('Sitemap: ' + url + 'sitemap.xml'))
  assert.doesNotMatch(robots, /disallow:/i)
  const xml = read('public/sitemap.xml')
  assert.deepEqual(
    [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]),
    [url, url + 'race-guide.html'],
  )
})

test('the racing guide works without JavaScript and links to the playable game', () => {
  const home = read('index.html')
  const guide = read('public/race-guide.html')
  const canonical = url + 'race-guide.html'
  assert.ok(home.includes('href="./race-guide.html"'))
  assert.ok(guide.includes('href="./"'))
  assert.ok(guide.includes('rel="canonical" href="' + canonical + '"'))
  assert.ok(guide.includes('property="og:url" content="' + canonical + '"'))
  assert.doesNotMatch(guide, /noindex|nofollow|<script(?! type="application\/ld\+json")/i)
  const data = JSON.parse(guide.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])
  assert.equal(data.url, canonical)
  assert.equal(data.about.url, url)
  assert.match(guide, /<h1>.*攻略.*<\/h1>/)
  assert.match(guide, /AI 補位/)
  assert.match(guide, /甩尾/)
})
