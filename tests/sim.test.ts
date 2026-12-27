import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRace, step, tracks, type Input, type Mode, type State } from '../src/sim'

const idle: Input = { turn: 0, gas: false, brake: false, drift: false, use: false, reset: false }
const go: Input = { ...idle, gas: true }
const make = (mode: Mode = 'race', track = 0, n = 1, ai = false) =>
  createRace({
    track,
    mode,
    laps: 1,
    drivers: Array.from({ length: n }, (_, i) => ({ id: i, style: i % 5, ai })),
  })
function tick(s: State, frames: number, ...inputs: Input[]) {
  for (let i = 0; i < frames; i++) step(s, inputs, 1 / 60)
}

test('three worlds with 30 closed race lines, 3 arenas, equally spaced samples and valid feature indexes', () => {
  assert.equal(tracks.length, 33)
  assert.equal(new Set(tracks.map((t) => t.name)).size, 33)
  const forms = new Set()
  tracks.forEach((t, i) => {
    assert.equal(t.world, i < 30 ? Math.floor(i / 10) : i - 30)
    assert.equal(t.radius > 0, i >= 30)
    assert.ok(t.width >= 14)
    assert.ok(t.pads.length && t.jumps.length && t.boxes.length, t.name)
    for (const a of [...t.pads, ...t.boxes, ...t.jumps]) assert.ok(t.points[a])
    for (const [j, a] of t.points.entries()) {
      const b = t.points[(j + 1) % t.points.length]
      const l = Math.hypot(a.x - b.x, a.z - b.z)
      assert.ok(l >= 2.7 && l <= 3.3, t.name + ' ' + l)
    }
    forms.add(JSON.stringify(t.points))
  })
  assert.equal(forms.size, 33)
})
test('start lights, gas, turning, drift release, reset and braking', () => {
  const s = make('time'),
    c = s.cars[0],
    { x, z } = c
  assert.equal(s.time, -3)
  assert.equal(c.lap, 1)
  tick(s, 179, go)
  assert.deepEqual([c.x, c.z], [x, z])
  tick(s, 80, go)
  assert.ok(c.speed > 8)
  const a = c.angle
  tick(s, 29, { ...go, drift: true, turn: -1 })
  assert.ok(c.angle > a)
  assert.ok(c.drift > 0)
  tick(s, 1, go)
  assert.ok(c.boost > 0)
  tick(s, 1, { ...idle, reset: true })
  assert.ok(c.speed < 1 && !c.drift && !c.boost)
  tick(s, 50, go)
  const before = c.speed
  tick(s, 20, { ...idle, brake: true })
  assert.ok(c.speed < before)
})
test('every circuit is raceable by a full field without skips or teleports', () => {
  for (let t = 0; t < 30; t++) {
    const s = make('race', t, 12, true)
    for (let f = 0; f < 120 * 60 && !s.done; f++) step(s, [], 1 / 60)
    assert.ok(s.done, tracks[t].name + ' ' + s.cars.map((c) => c.at))
    assert.equal(new Set(s.order).size, 12)
    for (const c of s.cars) {
      assert.ok(c.finish > 10 && c.finish < 120, tracks[t].name)
      assert.equal(c.progress, 1)
    }
  }
})
test('all race modes complete multiple laps and freeze after finish', () => {
  for (const mode of ['race', 'item', 'party', 'team', 'time'] as const) {
    const s = make(mode, 7, mode === 'time' ? 1 : 8, true)
    s.config.laps = 3
    for (let i = 0; i < 60 * 300 && !s.done; i++) step(s, [], 1 / 60)
    assert.ok(s.done, mode)
    assert.ok(s.cars.every((c) => c.finish > 30 && c.progress === 1))
    const snapshot = JSON.stringify(s)
    tick(s, 60, go)
    assert.equal(JSON.stringify(s), snapshot)
  }
})
test('timed battle lasts 180 seconds and survival has a single winner', () => {
  for (const mode of ['battle', 'survival'] as const) {
    const s = make(mode, 30, 8, true)
    assert.ok(s.cars.every((c) => c.hp === 3))
    for (let i = 0; i < 60 * 240 && !s.done; i++) step(s, [], 1 / 60)
    assert.ok(s.done, mode)
    assert.ok(s.cars.some((c) => c.score > 0))
    if (mode === 'battle') {
      assert.ok(Math.abs(s.time - 180) < 0.02)
      assert.equal(s.cars[s.order[0]].score, Math.max(...s.cars.map((c) => c.score)))
    } else assert.equal(s.cars.filter((c) => !c.out).length, 1)
  }
})

test('all humans across the line end the race, and an idle opponent gets at most 45 s', () => {
  const single = make('race', 0, 2)
  single.config.drivers[1].ai = true
  single.cars[0].finish = 1
  single.time = 1
  tick(single, 1)
  assert.ok(single.done)

  const room = make('race', 0, 2)
  room.time = 30
  room.cars[0].finish = 30
  tick(room, 1)
  assert.equal(Math.ceil(room.remaining!), 45)
  tick(room, 45 * 60 - 2)
  assert.ok(!room.done)
  tick(room, 1)
  assert.ok(room.done)
  assert.equal(room.cars[1].finish, 0)
})
test('arena tie breakers keep idle sessions finite', () => {
  const s = make('survival', 31, 3)
  s.cars[1].score = 1
  s.cars[2].hp = 2
  s.cars[2].score = 3
  tick(s, 183 * 60)
  assert.ok(s.done)
  assert.equal(s.order[0], 1)
})
test('arena hits, shield, knocked-out driver and respawn delay', () => {
  const s = make('battle', 30, 2)
  const [a, b] = s.cars
  s.time = 2
  b.shield = 5
  tick(s, 1, { ...idle, use: true })
  assert.equal(b.shield, 0)
  assert.equal(a.score, 0)
  assert.equal(b.hp, 3)
  for (let n = 0; n < 3; n++) {
    tick(s, 120)
    a.item = '流星彈'
    tick(s, 1, { ...idle, use: true })
    assert.equal(b.hp, 2 - n)
    assert.equal(a.score, n + 1)
  }
  tick(s, 179)
  assert.ok(b.respawn > 0)
  tick(s, 1)
  assert.equal(b.hp, 3)
  assert.equal(b.respawn, 0)
})
test('race pads, launch jump and landing boosts, crates and team protection', () => {
  const s = make('team', 0, 3)
  const [a, b, c] = s.cars
  s.time = 1
  const t = tracks[0]
  function to(at: number) {
    Object.assign(a, t.points[at], { at, distance: at, speed: 10 })
    a.angle = Math.atan2(t.points[at + 1].x - a.x, t.points[at + 1].z - a.z)
  }
  to(t.pads[0])
  tick(s, 1)
  assert.ok(a.boost > 0)
  to(t.jumps[0])
  a.boost = 0
  tick(s, 3, go)
  assert.ok(a.y > 0)
  tick(s, 50, { ...go, drift: true })
  assert.ok(!a.y && a.boost > 0)
  to(t.boxes[0])
  tick(s, 1)
  assert.ok(a.item)
  a.item = '脈衝波'
  Object.assign(b, { x: a.x + 3, z: a.z, at: a.at, distance: a.distance })
  Object.assign(c, { x: a.x - 3, z: a.z, at: a.at, distance: a.distance })
  tick(s, 1, { ...idle, use: true })
  assert.ok(b.stun > 0)
  assert.equal(c.stun, 0)
  assert.equal(s.teamScores[0] + s.teamScores[1], 37)
})
test('automatic rescue and reverse driving cannot manufacture a completed lap', () => {
  const s = make()
  const c = s.cars[0]
  s.time = 1
  c.x += 200
  tick(s, 1)
  assert.equal(c.rescues, 1)
  tick(s, 160, { ...idle, brake: true })
  assert.ok(c.distance < 0)
  tick(s, 250, go)
  assert.equal(c.finish, 0)
  assert.equal(c.lap, 1)
})
test('all 30 drivers and every skin share the same physics for each style', () => {
  const signatures = new Set<string>()
  for (let style = 0; style < 5; style++) {
    let reference = ''
    for (let id = 0; id < 30; id++) {
      const s = createRace({
        mode: 'time',
        track: 0,
        laps: 1,
        drivers: [{ id, style, ai: false, skin: id % 4 }],
      })
      tick(s, 180 + 123, go)
      tick(s, 24, { ...go, turn: 1, drift: true })
      const sample = JSON.stringify(s.cars[0])
      if (id === 0) reference = sample
      else assert.equal(sample, reference)
      signatures.add(sample)
    }
  }
  assert.equal(signatures.size, 5)
})
test('start boost rewards correctly timed acceleration', () => {
  const start = make('time')
  tick(start, 140)
  tick(start, 41, go)
  assert.ok(start.cars[0].boost > 1)
  const early = make('time')
  tick(early, 181, go)
  assert.equal(early.cars[0].boost, 0)
})
test('plain JSON snapshots preserve a full twelve-kart party simulation', () => {
  const s = make('party', 21, 12, true)
  tick(s, 620)
  const copy = JSON.parse(JSON.stringify(s))
  tick(s, 610)
  tick(copy, 610)
  assert.deepEqual(copy, s)
})
