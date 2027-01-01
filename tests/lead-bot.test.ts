import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRace, step, tracks, type Mode, type State } from '../src/sim'

function setup(mode: Mode, humans: number, track = 0) {
  const drivers = Array.from({ length: 12 }, (_, id) => ({ id, ai: id >= humans, style: 1 }))
  return createRace({ mode, track, laps: 1, drivers })
}

// Inactive cars still collide unless they're also off the track for a respawn.
function isolate(s: State, slot: number) {
  s.cars.forEach((car, i) => {
    if (i !== slot) Object.assign(car, { out: true, respawn: 1 })
  })
}

test('only the fastest participating CPU profile gets the improved driving line', () => {
  // Circuit 0: pace 0 belongs to P1, pace 1 to slot 7, pace 2 to slot 2.
  for (const mode of ['race', 'item', 'party'] as const) {
    assert.equal(setup(mode, 0).leadPace, 0)
    assert.equal(setup(mode, 1).leadPace, 1)
    assert.equal(setup(mode, 8).leadPace, 3)
    assert.equal(setup(mode, 12).leadPace, null)
    assert.equal(setup(mode, 1, 1).leadPace, 0)
  }
})

test('team pairs share their pace even if a human takes one of the two seats', () => {
  assert.equal(setup('team', 1).leadPace, 0)
  assert.equal(setup('team', 2).leadPace, 2)
})

test('arena and time-trial controls have no featured CPU', () => {
  assert.equal(setup('time', 0).leadPace, null)
  assert.equal(setup('battle', 1, 30).leadPace, null)
  assert.equal(setup('survival', 1, 31).leadPace, null)
})

test('only the best CPU drifts early and holds a turbo through the hairpin', () => {
  // Slot 7 normally coasts through this bend. P1 taking pace 0 promotes it.
  function decide(humans: number, at: number, age = 1) {
    const s = setup('item', humans)
    const c = s.cars[7]
    const p = tracks[0].points[at],
      next = tracks[0].points[at + 1]
    s.time = age
    s.frame = 2 // slot 7 checks items on tick 3
    isolate(s, 7)
    Object.assign(c, p, {
      distance: at,
      at,
      angle: Math.atan2(next.x - p.x, next.z - p.z),
      speed: 25,
      item: '渦輪瓶',
    })
    step(s, [], 1 / 60)
    return c
  }
  const regular = decide(0, 220)
  assert.equal(regular.item, '')
  assert.equal(regular.drift, 0)
  const best = decide(1, 220)
  assert.equal(best.item, '渦輪瓶')
  assert.ok(best.drift > 0)
  assert.equal(decide(1, 0).item, '')
  assert.equal(decide(1, 220, 1.5).item, '')
})

test('the promoted CPU is faster over a full lap and other profiles drive as before', () => {
  function lap(humans: number, slot: number) {
    const s = setup('race', humans)
    // Keep the starting profiles but remove traffic for an identical clear track.
    isolate(s, slot)
    const c = s.cars[slot]
    while (!c.finish && !s.done && s.time < 90) step(s, [], 1 / 60)
    assert.ok(c.finish > 0)
    assert.equal(c.rescues, 0)
    return c
  }
  const ratio = lap(1, 7).finish / lap(0, 7).finish
  assert.ok(ratio < 1 && ratio > 0.94, 'lap time ratio: ' + ratio)
  assert.deepEqual(lap(1, 2), lap(0, 2))
})
