import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRace, step, tracks } from '../src/sim'
const drivers = [0, 1].map((id) => ({ id, style: 0, ai: false }))
test('teleporting across the validation radius must not move a checkpoint forward', () => {
  const s = createRace({ mode: 'race', laps: 1, track: 0, drivers })
  s.time = 1
  const c = s.cars[0]
  Object.assign(c, tracks[0].points[39], { at: 11, distance: 11, checkpoint: 0 })
  step(s, [], 1 / 60)
  assert.equal(c.rescues, 1)
  assert.equal(c.checkpoint, 0)
  assert.equal(c.distance, 0)
})
test('collision diagnostics only observe overlap and never change the outcome', () => {
  const s = createRace({ mode: 'race', laps: 1, track: 0, drivers })
  s.time = 1
  s.cars[1].x = s.cars[0].x
  s.cars[1].z = s.cars[0].z
  const copy = structuredClone(s)
  let hits = 0
  step(s, [], 1 / 60, () => hits++)
  step(copy, [], 1 / 60)
  assert.equal(hits, 1)
  assert.deepEqual(s, copy)
})
test('the fastest CPU driver changes across the calendar when all use the same style', () => {
  const ranks = Array(12).fill(0),
    winners = new Set<number>()
  const grid = Array.from({ length: 12 }, (_, i) => ({ id: i, style: 0, ai: true }))
  for (let track = 0; track < 30; track++) {
    const s = createRace({ track, mode: 'race', laps: 1, drivers: grid })
    while (!s.done && s.time < 160) step(s, [], 1 / 60)
    assert.ok(s.done)
    winners.add(s.order[0])
    s.order.forEach((slot, rank) => {
      ranks[slot] += rank + 1
    })
  }
  // Starting at the front is an advantage, but no slot should be locked into the podium or the bottom three.
  const averages = ranks.map((n) => +(n / 30).toFixed(2))
  assert.ok(
    averages.every((rank) => rank > 3 && rank < 10) && winners.size >= 6,
    JSON.stringify({ averages, winners: [...winners] }),
  )
})
test('an extreme shortcut near the finish does not count a lap or change the rescue position', () => {
  for (const [track, t] of tracks.entries()) {
    if (t.radius) continue
    const s = createRace({ track, mode: 'time', laps: 1, drivers: drivers.slice(0, 1) })
    s.time = 30
    const n = t.points.length,
      c = s.cars[0]
    Object.assign(c, t.points[50], { at: n - 2, distance: n - 2, checkpoint: n - 8 })
    step(s, [], 1 / 60)
    assert.equal(c.distance, n - 8, t.name)
    assert.equal(c.rescues, 1, t.name)
    assert.ok(!c.finish && !s.done, t.name)
  }
})
