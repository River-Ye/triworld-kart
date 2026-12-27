// Paired schedules for the real 60 Hz simulator. No renderer, AI overrides or time acceleration.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRace, step, tracks, type ItemObserver, type Mode } from '../src/sim'

const dir = resolve(process.argv[2] ?? 'test-results/balance')
const repeats = Number(process.argv[3] ?? 6)
const start = Number(process.argv[4] ?? 0)
assert.ok(Number.isInteger(repeats) && repeats >= 1 && repeats <= 100)
assert.ok(Number.isSafeInteger(start) && start >= 0 && start < 10000)
mkdirSync(dir, { recursive: true })
const roadModes: Mode[] = ['item', 'party', 'team']
const arenaModes: Mode[] = ['battle', 'survival']
const round = (v: number) => Math.round(v * 10000) / 10000
const pct = (n: number, total: number) => round((100 * n) / Math.max(1, total))
const itemStats = () => ({
  box: 0,
  refill: 0,
  use: 0,
  hit: 0,
  blocked: 0,
  immune: 0,
  swap: 0,
  boost: 0,
  shield: 0,
  hitUses: 0,
  effectUses: 0,
  maxHits: 0,
})
function stats() {
  return {
    heats: 0,
    box: 0,
    refill: 0,
    uses: 0,
    hits: 0,
    blocked: 0,
    immune: 0,
    swaps: 0,
    rapidHits: 0,
    active: 0,
    stunned: 0,
    firstHit: [] as number[],
    duration: [] as number[],
    perKartStun: [] as number[],
    rankChange: [] as number[],
    deficit: [] as number[],
    slotWins: Array<number>(12).fill(0),
    red: 0,
    blue: 0,
    ties: 0,
    items: {} as Record<string, ReturnType<typeof itemStats>>,
  }
}
// Scramble the schedule so nearby track IDs and repeat indices do not cluster the first draw.
function heatSeed(track: number, heat: number) {
  let x = 71303 + track + heat * tracks.length
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad)
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
  return (x ^ (x >>> 15)) >>> 0
}
const data: Record<string, ReturnType<typeof stats>> = {}
const log = [
  'track,mode,heat,seed,seconds,box,refill,uses,hits,blocked,immune,swaps,rapidHits,stunPct,winnerSlot,winnerDriver,leaderMargin',
]
const sample = ['track,mode,frame,actor,item,event,target']
const cases = new Set<string>()
for (let track = 0; track < tracks.length; track++) {
  for (const mode of tracks[track].radius ? arenaModes : roadModes) {
    const total = (data[mode] ??= stats())
    for (let heat = start; heat < start + repeats; heat++) {
      const drivers = Array.from({ length: 12 }, (_, i) => ({
        id: (i + track * 7 + heat * 11) % 30,
        style: (i + track + heat) % 5,
        ai: true,
      }))
      const s = createRace({ track, mode, laps: 3, drivers })
      const seed = (s.seed = heatSeed(track, heat))
      const initial = [
        total.box,
        total.refill,
        total.uses,
        total.hits,
        total.blocked,
        total.immune,
        total.swaps,
        total.rapidHits,
      ]
      const karts = drivers.map(() => ({ active: 0, stunned: 0, last: -Infinity }))
      let firstHit = 0,
        lead: number[] = []
      let lastItem: ReturnType<typeof itemStats> | undefined
      let hitCount = 0,
        useful = false
      const close = () => {
        if (!lastItem) return
        lastItem.maxHits = Math.max(lastItem.maxHits, hitCount)
        if (hitCount) lastItem.hitUses++
        if (useful) lastItem.effectUses++
      }
      const observer: ItemObserver = (kind, i, name, j) => {
        const info = (total.items[name] ??= itemStats())
        info[kind]++
        if (heat === start && (track === 0 || track === 30) && s.time <= 12)
          sample.push([track, mode, s.frame, i, name, kind, j ?? ''].join(','))
        if (j !== undefined) {
          assert.ok(s.cars[j] && i !== j)
          if (mode === 'team') assert.notEqual(i % 2, j % 2, 'friendly fire')
        }
        if (kind === 'box' || kind === 'refill') {
          total[kind]++
          return
        }
        if (kind === 'use') {
          close()
          total.uses++
          lastItem = info
          useful = false
          hitCount = 0
          return
        }
        if (kind !== 'immune') useful = true
        if (kind === 'hit') {
          firstHit ||= s.time
          total.hits++
          hitCount++
          if (s.frame - karts[j!].last <= 150) total.rapidHits++
          karts[j!].last = s.frame
        } else if (kind === 'blocked' || kind === 'immune') total[kind]++
        else if (kind === 'swap') total.swaps++
      }
      const arena = !!tracks[track].radius
      while (!s.done && s.frame < 27000) {
        step(s, [], 1 / 60, undefined, observer)
        if (s.time <= 0) continue
        for (let i = 0; i < 12; i++) {
          const c = s.cars[i]
          if (c.finish || c.out || c.respawn) continue
          karts[i].active++
          if (c.stun > 0) karts[i].stunned++
        }
        if (!arena && !lead.length && s.cars[s.order[0]].lap >= 2) lead = s.order.slice()
      }
      close()
      assert.ok(
        s.done &&
          s.cars.every((c) => !c.rescues && Number.isFinite(c.x + c.z + c.speed) && (arena || c.finish > 0)),
        JSON.stringify({ track, mode, heat }),
      )
      assert.ok(firstHit > 0)
      assert.equal(new Set(s.order).size, 12)
      total.heats++
      total.firstHit.push(firstHit)
      total.duration.push(s.time)
      total.slotWins[s.order[0]]++
      if (mode === 'team') {
        const [red, blue] = s.teamScores
        if (red === blue) total.ties++
        else if (red > blue) total.red++
        else total.blue++
      }
      let active = 0,
        stunned = 0
      for (const [i, v] of karts.entries()) {
        active += v.active
        stunned += v.stunned
        total.perKartStun.push(pct(v.stunned, v.active))
        if (!arena) total.rankChange.push(Math.abs(lead.indexOf(i) - s.order.indexOf(i)))
        cases.add([mode, track, drivers[i].id, drivers[i].style].join('/'))
      }
      total.active += active
      total.stunned += stunned
      const margin = arena ? 0 : s.cars[s.order[1]].finish - s.cars[s.order[0]].finish
      if (!arena) total.deficit.push(margin)
      const current = [
        total.box,
        total.refill,
        total.uses,
        total.hits,
        total.blocked,
        total.immune,
        total.swaps,
        total.rapidHits,
      ]
      log.push(
        [
          track,
          mode,
          heat,
          seed,
          round(s.time),
          ...current.map((v, i) => v - initial[i]),
          pct(stunned, active),
          s.order[0],
          drivers[s.order[0]].id,
          round(margin),
        ].join(','),
      )
    }
  }
}
function describe(values: number[]) {
  if (!values.length) return
  values.sort((a, b) => a - b)
  return {
    min: round(values[0]),
    median: round((values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2),
    mean: round(values.reduce((a, b) => a + b, 0) / values.length),
    p95: round(values[Math.ceil(values.length * 0.95) - 1]),
    max: round(values[values.length - 1]),
  }
}
const summary = {
  start,
  repeats,
  heats: log.length - 1,
  entries: (log.length - 1) * 12,
  modeTrackDriverStyle: cases.size,
  modes: {} as Record<string, unknown>,
}
for (const [mode, x] of Object.entries(data)) {
  const { firstHit, duration, perKartStun, rankChange, deficit, items, ...totals } = x
  const details = Object.fromEntries(
    Object.entries(items).map(([name, item]) => [
      name,
      {
        ...item,
        hitPct: pct(item.hitUses, item.use),
        hitsPerUse: round(item.hit / item.use),
        noEffectPct: pct(item.use - item.effectUses, item.use),
      },
    ]),
  )
  summary.modes[mode] = {
    ...totals,
    stunPct: pct(x.stunned, x.active),
    rapidHitPct: pct(x.rapidHits, x.hits),
    firstHit: describe(firstHit),
    duration: describe(duration),
    perKartStun: describe(perKartStun),
    rankChange: describe(rankChange),
    leaderMargin: describe(deficit),
    items: details,
  }
  console.log(
    mode,
    x.heats,
    'uses',
    x.uses,
    'hits',
    x.hits,
    'immune',
    x.immune,
    'stun%',
    pct(x.stunned, x.active),
    'repeat%',
    pct(x.rapidHits, x.hits),
  )
}
assert.equal(summary.heats, repeats * 96)
writeFileSync(resolve(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
writeFileSync(resolve(dir, 'heats.csv'), log.join('\n') + '\n')
writeFileSync(resolve(dir, 'opening.csv'), sample.join('\n') + '\n')
