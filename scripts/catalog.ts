import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRace, step, tracks, type Track, type Point } from '../src/sim'
import { drivers } from '../src/drivers'
import { worlds, modes, styles } from '../src/league'

const roads = tracks.filter((t) => !t.radius)
const rules = ['race', 'item', 'party', 'team'] as const
const pad = (n: number) => String(n).padStart(2, '0')
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const length = (t: Track) =>
  t.points.reduce((sum, p, i) => sum + dist(p, t.points[(i + 1) % t.points.length]), 0)
assert.equal(roads.length, 30)
assert.equal(new Set(roads.map((t) => t.name)).size, 30)
assert.equal(new Set(drivers.map((d) => d.name)).size, 30)
assert.equal(drivers.length, 30)
for (const w of worlds.keys()) {
  assert.equal(roads.filter((t) => t.world === w).length, 10)
  assert.equal(drivers.filter((d) => d.world === w).length, 10)
}

// Compare normalized distances across each closed curve, independent of heading, position and scale.
const samples = 64
const shapes = roads.map((t) => {
  const path = t.points
  const perimeter = length(t)
  const landmarks = Array.from({ length: samples }, (_, i) => path[Math.round((i * path.length) / samples)])
  return landmarks.map((a) => landmarks.map((b) => dist(a, b) / perimeter))
})
let closest = Infinity
for (let i = 1; i < roads.length; i++)
  for (let j = 0; j < i; j++) {
    for (const dir of [1, -1])
      for (let phase = 0; phase < samples; phase++) {
        const idx = (k: number) => (phase + dir * k + samples) % samples
        let total = 0
        for (let a = 0; a < samples; a++)
          for (let b = 0; b < samples; b++) {
            total += (shapes[i][a][b] - shapes[j][idx(a)][idx(b)]) ** 2
          }
        closest = Math.min(closest, Math.sqrt(total) / samples)
      }
  }
assert.ok(closest > 0.005, 'Two routes have nearly identical shapes')
const roster = Array.from({ length: 12 }, (_, id) => ({ id, style: id % styles.length, ai: true }))
const rows = roads.map((t) => {
  const runs = rules.map((mode) => {
    const s = createRace({ track: tracks.indexOf(t), mode, laps: 3, drivers: roster })
    for (let tick = 0; tick < 60 * 450 && !s.done; tick++) step(s, [], 1 / 60)
    assert.ok(
      s.done && s.cars.length === 12 && s.cars.every((c) => c.finish > 0 && c.lap === 3 && c.progress === 1),
      t.name + ' ' + mode,
    )
    return {
      last: Math.max(...s.cars.map((c) => c.finish)),
      rescues: s.cars.reduce((sum, c) => sum + c.rescues, 0),
    }
  })
  return { t, runs, meters: Math.round(length(t)) }
})
const runs = rows.flatMap((row) => row.runs)
const rescues = runs.reduce((sum, r) => sum + r.rescues, 0)
const accent = ['#46E9C1', '#72C3FF', '#D2A1FF']
const text = (x: number, y: number, size: number, label: string, fill = '#FFF', weight = 700) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}">${label}</text>`
const tile = (t: Track, i: number) => {
  const tint = accent[t.world]
  const xs = t.points.map((p) => -p.x),
    ys = t.points.map((p) => -p.z)
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys)
  const k = Math.min(185 / (x1 - x0), 126 / (y1 - y0))
  const map = t.points.map((_, j) => [125 + (xs[j] - (x0 + x1) / 2) * k, 86 + (ys[j] - (y0 + y1) / 2) * k])
  const path = 'M' + map.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' ') + 'Z'
  const [x, y] = map[0],
    angle = (Math.atan2(map[1][1] - y, map[1][0] - x) * 180) / Math.PI
  const road = (width: number, color: string) =>
    `<use href="#line${i}" fill="none" stroke="${color}" stroke-width="${width}"/>`
  return `<g transform="translate(${44 + (i % 5) * 266} ${227 + Math.floor(i / 10) * 539 + Math.floor((i % 10) / 5) * 222})">
  <rect width="250" height="206" rx="19" fill="#152947" stroke="#2C4564"/>
  <rect x="12" y="12" width="226" height="146" rx="12" fill="url(#grid)"/>
  <defs><path id="line${i}" d="${path}"/></defs>
  ${road(12, '#071428')}${road(7, tint)}${road(2, '#EEF9FF')}
  <path d="M12 0 -7 -8 -4 0 -7 8Z" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)})" fill="#FFCE46" stroke="#05162F" stroke-width="2"/>
  ${text(14, 189, 19, pad(i + 1), tint)}${text(46, 189, 19, t.name)}${text(184, 188, 14, rows[i].meters + ' m', '#B4C6E3', 500)}
  </g>`
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1807" viewBox="0 0 1400 1807" font-family="Arial, PingFang TC, Noto Sans CJK TC, sans-serif" stroke-linejoin="round">
<title>三界卡丁車全賽道圖鑑</title>
<defs>
<linearGradient id="bg" x2="0.85" y2="1"><stop stop-color="#102347"/><stop offset="1" stop-color="#080E22"/></linearGradient>
<pattern id="grid" patternUnits="userSpaceOnUse" width="15" height="15"><circle cx="2" cy="2" r="1" fill="#415777"/></pattern>
</defs>
<rect width="1400" height="1807" fill="url(#bg)"/>
${text(44, 50, 19, 'TRIWORLD  /  KART     +     CIRCUIT ATLAS', '#FFCE46', 800)}
${text(42, 117, 54, '三界卡丁車　賽道圖鑑')}
${text(934, 110, 22, '➤  起點與行進方向　　m  單圈長度', '#FFCE46')}
${worlds
  .map(
    (w, i) => `<g transform="translate(44 ${193 + i * 539})">
<rect width="8" height="29" y="-25" fill="${accent[i]}"/>
${text(22, 0, 30, w, accent[i])}${text(208, -2, 17, 'WORLD   ' + pad(i + 1), '#9FAFCA')}<path stroke="#385170" d="M365 -9H1312"/></g>`,
  )
  .join('\n')}
${roads.map(tile).join('\n')}
${text(44, 1778, 18, '各圖按路線外框個別縮放，公尺數依遊戲中心線估算。', '#9FB3D5', 500)}
</svg>\n`
const md = [
  '# 三界卡丁車賽道與車手圖鑑',
  '',
  '[開啟全尺寸賽道圖](./circuits.svg)',
  '',
  '![三個世界的 30 條競速賽道，黃色箭頭標記起跑位置與方向](./circuits.svg)',
  '',
  '## 車手名冊',
  '',
  '車手可跨世界出賽。每位車手都能選擇' + styles.join('、') + '五種駕駛風格。',
  '',
  '| ' + worlds.join(' | ') + ' |',
  '|---|---|---|',
  ...Array.from(
    { length: 10 },
    (_, i) =>
      '| ' +
      worlds
        .map((_, w) => {
          const d = drivers.filter((d) => d.world === w)[i]
          return pad(drivers.indexOf(d) + 1) + '　' + d.name
        })
        .join(' | ') +
      ' |',
  ),
  '',
  '## 固定陣容的 AI 完賽紀錄',
  '',
  `共 ${runs.length} 場，${runs.length * 12} 車次全部跑完三圈，合計自動救援 ${rescues} 次。各規則欄列出最後一輛車過線的模擬秒數，排除起跑倒數。救援欄加總該賽道四場的全部車輛。`,
  '',
  '| 編號 | 世界 | 賽道 | 單圈長度（公尺） | ' + rules.map((m) => modes[m]).join(' | ') + ' | 救援次數 |',
  '|---:|---|---|---:|---:|---:|---:|---:|---:|',
  ...rows.map(
    ({ t, runs, meters }, i) =>
      '| ' +
      [
        pad(i + 1),
        worlds[t.world],
        t.name,
        meters,
        ...runs.map((r) => r.last.toFixed(2)),
        runs.reduce((sum, r) => sum + r.rescues, 0),
      ].join(' | ') +
      ' |',
  ),
  '',
  '另有三座自由攻防競技場，分別為' +
    tracks
      .filter((t) => t.radius > 0)
      .map((t) => t.name)
      .join('、') +
    '。競技場沒有圈數，另行計算。',
  '',
  '## 驗證方式',
  '',
  `每條中心線等距取近似 64 點，將點對距離除以單圈長度。逐對比較 435 組賽道，遍歷 64 個起點及正反兩個方向。最接近的一組距離矩陣均方根差為 ${closest.toFixed(5)}，高於重複路線警戒值 0.005。這項檢查可找出平移、旋轉、縮放或鏡像後近似的路線。`,
  '',
  '每場由名冊 01 至 12 號 AI 車手出賽，依序輪用五種風格，遊戲每秒推進 60 次。僅執行賽車模擬，未測量畫面幀率、真人操作或區域網路延遲。',
  '',
  '在專案根目錄安裝依賴後，執行下列指令即可重新驗證並產生圖鑑。',
  '',
  '```sh',
  'node --import tsx scripts/catalog.ts',
  '```',
  '',
  '## 全車手輪替測試',
  '',
  '另可執行下列指令，讓 30 名車手以五種風格輪替上場，覆蓋 18,000 種競速組合、900 種競技場組合及 4,500 種個人計時組合。競速與競技場每場 12 輛，最後一組補滿 12 個席位，因此部分組合會重跑。個人計時每場僅一輛。競速與計時均跑三圈。',
  '',
  '```sh',
  'node --import tsx scripts/matrix.ts ./work/qa',
  '```',
  '',
  '結果寫入指令最後指定的目錄。檢查失敗或組合缺漏時，程式會回傳非零結束碼。',
  '',
  '| 檔案 | 內容 |',
  '|---|---|',
  '| `summary.json` | 組合數、缺漏和異常清單、各規則耗時與起跑席位名次 |',
  '| `cars.csv` | 每車的單圈最佳時間、完賽或淘汰時間、名次、得分、救援、碰撞與停滯紀錄。賽道、車手、風格與席位編號從 0 起算，名次從 1 起算。 |',
  '| `stress.json` | 逐條賽道檢查倒車、持續重置、跨檢查點、越界過線及左右極限轉向 |',
  '',
  '同一對車連續接觸視為一次碰撞。停滯計時只累計有油門、未暈眩卻沒有沿賽道前進的時間。競技場不計路線進度。',
  '',
].join('\n')
const docs = new URL('../docs/', import.meta.url)
await mkdir(docs, { recursive: true })
await writeFile(new URL('catalog.md', docs), md)
await writeFile(new URL('circuits.svg', docs), svg)
console.log({ races: runs.length, drivers: drivers.length, closest, rescues })
