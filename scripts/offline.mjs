// Precache the precise subpath build, including paired-play UI, fonts and artwork.
import { readdir, writeFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const assets = (await readdir('dist', { recursive: true, withFileTypes: true }))
  // The PNG is for social previews only. The game and guide share the lossless WebP.
  .filter(
    (entry) => entry.isFile() && !['sw.js', 'robots.txt', 'sitemap.xml', 'cover.png'].includes(entry.name),
  )
  .map((entry) => join(entry.parentPath, entry.name).replaceAll('\\', '/').slice(5))
  .sort()
const hash = createHash('sha256')
for (const name of assets) hash.update(name).update(await readFile('dist/' + name))
const version = hash.digest('hex').slice(0, 16)
await writeFile(
  'dist/sw.js',
  `
const base = self.registration.scope
const prefix = 'tk/' + base + '/'
const cache = prefix + '${version}'
const files = ${JSON.stringify(assets)}.map(name=>new URL(name,base).href)
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cache)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return
 const url=new URL(e.request.url)
 if(!url.href.startsWith(base))return
 const name=url.origin+url.pathname
 const key=name===base?base+'index.html':name
 if(!files.includes(key))return
 e.respondWith(caches.open(cache).then(async c=>(await c.match(key))||fetch(e.request)))
})
`,
)
console.log('Offline cache', version, assets.length, 'assets')
