// Run with node --import tsx scripts/matrix.ts <evidence-directory>.
// Two worker processes share no state and split the calendar by track parity.
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { writeFileSync as write, readFileSync as read, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRace, step, tracks, type Mode } from '../src/sim'
import { drivers } from '../src/drivers'
import { styles, points } from '../src/league'

assert.equal(drivers.length, 30)
assert.equal(styles.length, 5)
assert.equal(tracks.filter((t) => !t.radius).length, 30)
assert.equal(tracks.filter((t) => t.radius > 0).length, 3)

const path = resolve(process.argv[2] ?? 'work/qa')
mkdirSync(path, { recursive: true })
const file = (name: string) => resolve(path, name)
const races: Mode[] = ['race', 'item', 'party', 'team']
const arenas: Mode[] = ['battle', 'survival']
type Driver = { id: number; style: number; ai: boolean }
const round = (n: number) => Math.round(n * 1000) / 1000
const modes = (t: number) => (tracks[t].radius ? arenas : [...races, 'time' as Mode])
function run(track: number, mode: Mode, heat: number, grid: Driver[]) {
  const s = createRace({ track, mode, drivers: grid, laps: 3 })
  const arena = !!tracks[track].radius
  const logs = grid.map(() => ({ contacts: 0, maxStall: 0, peak: 0 }))
  const last = new Int32Array(144).fill(-10)
  const onContact = (i: number, j: number) => {
    const pair = i * 12 + j
    if (last[pair] + 1 < s.frame) {
      logs[i].contacts++
      logs[j].contacts++
    }
    last[pair] = s.frame
  }
  const errors = new Set<string>()
  const started = performance.now()
  while (!s.done && s.frame < 450 * 60) {
    step(s, [], 1 / 60, onContact)
    for (let i = 0; i < s.cars.length; i++) {
      const c = s.cars[i],
        l = logs[i]
      l.maxStall = Math.max(c.stalled, l.maxStall)
      l.peak = Math.max(l.peak, c.speed)
      if (
        !Number.isFinite(c.x + c.z + c.y + c.speed + c.angle + c.progress) ||
        c.speed > 45.01 ||
        c.speed < -8.01 ||
        c.y < 0 ||
        c.progress < 0 ||
        c.progress > 1
      )
        errors.add('invalid-motion:' + i)
    }
  }
  const loopMs = round(performance.now() - started)
  if (!s.done) errors.add('timeout')
  if (new Set(s.order).size !== grid.length || s.order.some((j) => !s.cars[j])) errors.add('order')
  if (mode === 'team') {
    const expected = [0, 0]
    s.order.forEach((idx, k) => {
      expected[idx % 2] += points[k]
    })
    if (s.teamScores.some((score, i) => score !== expected[i])) errors.add('team-points')
  }
  if (
    mode === 'battle' &&
    (Math.abs(s.time - 180) > 0.001 || s.cars[s.order[0]].score !== Math.max(...s.cars.map((c) => c.score)))
  )
    errors.add('battle')
  if (
    mode === 'survival' &&
    (s.cars[s.order[0]].out || (s.time < 179.999 && s.cars.filter((c) => !c.out).length !== 1))
  )
    errors.add('survival')
  const cars = s.cars.map((c, i) => {
    const rank = s.order.indexOf(i) + 1
    if (
      !arena &&
      (!c.finish ||
        c.lap !== 3 ||
        c.progress !== 1 ||
        c.finish < (3 * tracks[track].points.length * 2.7) / 45)
    )
      errors.add('finish:' + i)
    if (!arena && rank > 1 && c.finish < s.cars[s.order[rank - 2]].finish) errors.add('finish-order:' + i)
    if (c.rescues || logs[i].maxStall >= 3) errors.add('stall:' + i)
    return {
      slot: i,
      id: grid[i].id,
      style: grid[i].style,
      rank,
      finish: round(c.finish),
      best: round(c.best),
      score: c.score,
      hp: c.hp,
      out: c.out,
      rescues: c.rescues,
      contacts: logs[i].contacts,
      maxStall: round(logs[i].maxStall),
      peak: round(logs[i].peak),
    }
  })
  return { track, mode, heat, seconds: round(s.time), loopMs, frames: s.frame, errors: [...errors], cars }
}
type Heat = ReturnType<typeof run>
function shard(index: number) {
  const data: Heat[] = []
  for (let t = index; t < tracks.length; t += 2) {
    for (const [m, mode] of modes(t).entries()) {
      const count = mode === 'time' ? 1 : 12
      for (let base = 0; base < drivers.length * styles.length; base += count) {
        const heat = base / count
        // Every block of 30 consecutive n visits all drivers. Each new block advances
        // their style. Rotate both the roster and seat order, padding the last grid to 12.
        const grid = Array.from({ length: count }, (_, seat) => {
          const n = base + ((seat + heat + t + m) % count)
          const id = (n + t * 7 + m * 11) % drivers.length
          const style = (Math.floor(n / drivers.length) + id + t + m) % styles.length
          return { id, style, ai: true }
        })
        data.push(run(t, mode, heat, grid))
      }
    }
    console.log('track', t, 'heats', data.length, 'errors', data.filter((h) => h.errors.length).length)
  }
  write(file('part-' + index + '.json'), JSON.stringify(data))
}
if (process.argv[3] !== undefined) {
  assert.ok(process.send, 'Only a forked worker can write a partial result')
  assert.ok(['0', '1'].includes(process.argv[3]))
  shard(Number(process.argv[3]))
} else {
  const start = performance.now()
  const scratch = mkdtempSync(resolve(tmpdir(), 'triworld-qa-'))
  try {
    const pending = await Promise.allSettled(
      [0, 1].map(
        (index) =>
          new Promise<void>((ok, fail) => {
            const child = fork(fileURLToPath(import.meta.url), [scratch, String(index)], {
              execArgv: ['--import', 'tsx'],
            })
            child.once('error', fail)
            child.once('exit', (code) => (code === 0 ? ok() : fail(Error('worker ' + code))))
          }),
      ),
    )
    for (const worker of pending) if (worker.status === 'rejected') throw worker.reason
    summarize(round((performance.now() - start) / 1000), scratch)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

function extremes() {
  const results: { track: number; scenario: string; pass: boolean }[] = []
  for (const [track, t] of tracks.entries()) {
    if (t.radius) continue
    const fresh = () => {
      const s = createRace({ track, mode: 'time', laps: 1, drivers: [{ id: 0, style: 0, ai: false }] })
      s.time = 1
      return s
    }
    const input = { gas: false, brake: false, drift: false, turn: 0, use: false, reset: false }
    const record = (scenario: string, pass: boolean) => results.push({ track, scenario, pass })
    const reverse = fresh(),
      r = reverse.cars[0]
    for (let i = 0; i < 360; i++) step(reverse, [{ ...input, brake: true }], 1 / 60)
    record('reverse-line', r.distance < 0 && r.lap === 1 && !r.finish)
    const reset = fresh(),
      c = reset.cars[0]
    Object.assign(c, t.points[11], { at: 11, distance: 11, checkpoint: 0, speed: 30, boost: 2, y: 1 })
    for (let i = 0; i < 100; i++) step(reset, [{ ...input, reset: true }], 1 / 60)
    record('held-reset', c.distance === 0 && !c.speed && !c.boost && !c.y && !c.finish)
    const jump = fresh(),
      j = jump.cars[0]
    Object.assign(j, t.points[39], { at: 11, distance: 11, checkpoint: 0 })
    step(jump, [], 1 / 60)
    record('skip-checkpoint', j.distance === 0 && j.checkpoint === 0 && j.rescues === 1 && !j.finish)
    const finish = fresh(),
      f = finish.cars[0]
    Object.assign(f, t.points[50], {
      at: t.points.length - 2,
      distance: t.points.length - 2,
      checkpoint: t.points.length - 8,
    })
    step(finish, [], 1 / 60)
    record('skip-finish', !f.finish && !finish.done && f.distance === t.points.length - 8 && f.rescues === 1)
    const spin = fresh(),
      a = spin.cars[0]
    for (let i = 0; i < 600; i++)
      step(spin, [{ ...input, gas: true, drift: true, turn: i % 2 ? 1 : -1 }], 1 / 60)
    record(
      'alternating-lock',
      Number.isFinite(a.x + a.z + a.y + a.speed + a.angle) && !a.finish && a.lap === 1 && a.speed <= 45,
    )
  }
  return results
}
function summarize(wallSeconds: number, scratch: string) {
  const data: Heat[] = [0, 1].flatMap((i) =>
    JSON.parse(read(resolve(scratch, 'part-' + i + '.json'), 'utf8')),
  )
  data.sort((a, b) => a.track - b.track || a.mode.localeCompare(b.mode) || a.heat - b.heat)
  const seen = new Set<string>()
  const rows = [
    'track,mode,heat,slot,id,style,rank,finishSeconds,bestLapSeconds,score,hp,eliminated,rescues,contacts,maxStallSeconds,peakMps,heatSeconds,errors',
  ]
  for (const h of data)
    for (const c of h.cars) {
      seen.add([h.track, h.mode, c.id, c.style].join('/'))
      rows.push(
        [
          h.track,
          h.mode,
          h.heat,
          c.slot,
          c.id,
          c.style,
          c.rank,
          c.finish,
          c.best,
          c.score,
          c.hp,
          c.out,
          c.rescues,
          c.contacts,
          c.maxStall,
          c.peak,
          h.seconds,
          h.errors.join('|'),
        ].join(','),
      )
    }
  const missing: string[] = []
  for (const t of tracks.keys())
    for (const mode of modes(t))
      for (const d of drivers.keys())
        for (const style of styles.keys()) {
          const key = [t, mode, d, style].join('/')
          if (!seen.has(key)) missing.push(key)
        }
  const stress = extremes()
  const failures = data.filter((h) => h.errors.length)
  const stressFailures = stress.filter((h) => !h.pass)
  function stats(list: Heat[]) {
    const times = list.map((h) => h.seconds).sort((a, b) => a - b)
    const cars = list.flatMap((h) => h.cars)
    const slots = Array.from({ length: list[0].cars.length }, (_, i) => {
      const n = list.map((h) => h.cars[i].rank)
      return {
        slot: i,
        wins: n.filter((r) => r === 1).length,
        averageRank: round(n.reduce((a, b) => a + b, 0) / n.length),
      }
    })
    return {
      heats: list.length,
      entries: cars.length,
      unique: new Set(list.flatMap((h) => h.cars.map((c) => [h.track, h.mode, c.id, c.style].join('/'))))
        .size,
      errors: list.filter((h) => h.errors.length).length,
      contactEpisodes: cars.reduce((sum, c) => sum + c.contacts, 0) / 2,
      rescues: cars.reduce((sum, c) => sum + c.rescues, 0),
      maxStallSeconds: Math.max(...cars.map((c) => c.maxStall)),
      peakMps: Math.max(...cars.map((c) => c.peak)),
      durationSeconds: {
        min: times[0],
        median: round((times[Math.floor(times.length / 2)] + times[Math.floor((times.length - 1) / 2)]) / 2),
        p95: times[Math.ceil(times.length * 0.95) - 1],
        max: times[times.length - 1],
      },
      simulatedFrames: list.reduce((sum, h) => sum + h.frames, 0),
      measuredLoopMs: round(list.reduce((sum, h) => sum + h.loopMs, 0)),
      slots,
    }
  }
  const report = {
    wallSeconds,
    heats: data.length,
    entries: rows.length - 1,
    unique: seen.size,
    missing,
    failures: failures.map(({ track, mode, heat, errors }) => ({ track, mode, heat, errors })),
    stressCases: stress.length,
    stressFailures,
    lookup: { drivers: drivers.map((d) => d.name), tracks: tracks.map((t) => t.name), styles },
    races: stats(data.filter((h) => races.includes(h.mode))),
    arenas: stats(data.filter((h) => arenas.includes(h.mode))),
    byMode: Object.fromEntries(
      [...races, ...arenas, 'time'].map((mode) => [mode, stats(data.filter((h) => h.mode === mode))]),
    ),
    conventions: [
      'Zero-based track, driver, style, heat and grid slot; rank starts at 1.',
      'Three laps for races and time trials. Arena finishSeconds records elimination time, zero if still active.',
      'One contact per touching pair until one or more frames apart. maxStallSeconds follows the simulator forward-progress timer.',
      'measuredLoopMs is summed elapsed wall time across workers, not CPU time. No graphics or network included.',
    ],
  }
  write(file('cars.csv'), rows.join('\n') + '\n')
  write(file('stress.json'), JSON.stringify(stress, null, 2) + '\n')
  write(file('summary.json'), JSON.stringify(report, null, 2) + '\n')
  console.log({
    wallSeconds,
    heats: data.length,
    entries: rows.length - 1,
    unique: seen.size,
    missing: missing.length,
    failures: failures.length,
    stress: stress.length,
    stressFailures: stressFailures.length,
  })
  if (missing.length || failures.length || stressFailures.length) process.exitCode = 1
}
