import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRace, step, tracks, type Mode } from '../src/sim'

const fire = { turn: 0, gas: false, brake: false, drift: false, use: true, reset: false }
function grid(at: number[], mode: Mode = 'party') {
  const s = createRace({
    track: 0,
    laps: 3,
    mode,
    drivers: at.map((_, i) => ({ id: i, ai: false, style: 0 })),
  })
  s.time = 1
  at.forEach((k, i) => Object.assign(s.cars[i], tracks[0].points[k], { at: k, distance: k }))
  return s
}

test('area weapons affect only the closest two or three vulnerable rivals and respect shields', () => {
  for (const [item, limit] of [
    ['脈衝波', 2],
    ['龍捲風', 3],
    ['磁力場', 2],
  ] as const) {
    const s = grid([3, 9, 8, 7, 6, 5, 4])
    s.cars[0].item = item
    s.cars[6].immunity = 1
    s.cars[5].shield = 4
    const effects: number[] = []
    step(s, [fire], 1 / 60, undefined, (kind, _i, _item, j) => {
      if (kind === 'blocked' || kind === 'hit') effects.push(j!)
    })
    assert.deepEqual(effects, [5, 4, 3].slice(0, limit), item)
    assert.equal(s.cars[5].stun, 0)
    assert.equal(s.cars[5].shield, 0)
    assert.equal(s.cars[5].hitBy, -1)
    assert.equal(s.cars[4].hitBy, 0)
    assert.equal(s.cars[4].hitWith, item)
    assert.equal(s.cars[4].lastHit, s.time)
    assert.ok(s.cars[5].immunity >= 0.7)
    assert.equal(s.cars[6].stun, 0)
    assert.equal(s.cars[0].target, 5)
  }
})

test('a short swap must advance the driver, stay in the same lap and preserve longer protection', () => {
  for (const [at, lap, allowed] of [
    [3, 1, false],
    [8, 1, true],
    [16, 1, false],
    [8, 2, false],
  ] as const) {
    const s = grid([3, at])
    s.cars[0].item = '換位器'
    s.cars[0].immunity = 1.8
    s.cars[1].lap = lap
    let swapped = false
    step(s, [fire], 1 / 60, undefined, (k) => {
      if (k === 'swap') swapped = true
    })
    assert.equal(swapped, allowed)
    assert.ok(s.cars[0].immunity > 1.7)
    if (allowed) assert.equal(s.cars[0].distance, at)
    else assert.equal(s.cars[0].target, -1)
  }
})

test('a kart may use each row once per lap, including after a revisit or a lap change', () => {
  const t = tracks[0],
    s = grid([t.boxes[0], 0])
  const c = s.cars[0]
  let picks = 0
  function visit(row: number, lap = 1) {
    const at = t.boxes[row]
    for (let tick = 0; tick < 145; tick++) {
      Object.assign(c, t.points[at], { at, lap, distance: at + t.points.length * (lap - 1), speed: 0 })
      step(s, tick % 2 ? [fire] : [], 1 / 60, undefined, (k) => {
        if (k === 'box') picks++
      })
    }
  }
  visit(0)
  assert.equal(picks, 1)
  visit(1)
  visit(0)
  assert.equal(picks, 2)
  Object.assign(c, t.points[0], { at: 0, distance: t.points.length, speed: 0 })
  step(s, [], 1 / 60)
  assert.equal(c.lap, 2)
  visit(0, 2)
  assert.equal(picks, 3)
})

test('AI waits out invulnerability instead of spending ammunition on an immune target', () => {
  const s = grid([3, 5], 'item')
  s.config.drivers[0].ai = true
  s.cars[0].item = '流星彈'
  s.cars[1].immunity = 0.95
  s.frame = 88
  for (let tick = 0; tick < 80; tick++) {
    for (const [i, at] of [3, 5].entries())
      Object.assign(s.cars[i], tracks[0].points[at], { at, distance: at, speed: 0 })
    step(s, [], 1 / 60)
    if (tick < 55) assert.ok(s.cars[0].item)
  }
  assert.equal(s.cars[0].item, '')
  assert.ok(s.cars[1].stun > 0)
})

test('moving across the edge of an arena crate cannot bypass the refill timer', () => {
  const t = tracks[30]
  const s = createRace({
    track: 30,
    mode: 'battle',
    laps: 1,
    drivers: [0, 1].map((id) => ({ id, style: 0, ai: false })),
  })
  s.time = 1
  const c = s.cars[0]
  c.item = ''
  const p = t.points[t.boxes[0]]
  let boxes = 0,
    refills = 0
  function park(dist: number, frames: number) {
    for (let n = 0; n < frames; n++) {
      Object.assign(c, { x: p.x, z: p.z - dist, speed: 0 })
      step(s, c.item ? [fire] : [], 1 / 60, undefined, (k) => {
        if (k === 'box') boxes++
        if (k === 'refill') refills++
      })
    }
  }
  park(4.9, 30)
  park(5.1, 30)
  park(4.9, 30)
  assert.equal(boxes, 1)
  park(4.9, 300)
  assert.equal(refills, 1)
  park(12, 45)
  park(4.9, 1)
  assert.equal(boxes, 2)
})
