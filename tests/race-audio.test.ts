import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRace, step, tracks, type Input } from '../src/sim.ts'
import { AudioCursor, RaceAudio, forPad, type Cue } from '../src/race-audio.ts'

const idle: Input = { gas: false, turn: 0, brake: false, drift: false, use: false, reset: false }
const fire = { ...idle, use: true }
const gas = { ...idle, gas: true }

function fixture(arena = false, count = 3) {
  const drivers = Array.from({ length: count }, (_, id) => ({ id, style: id % 5, ai: false }))
  const s = createRace({ mode: arena ? 'battle' : 'party', track: arena ? 30 : 0, laps: 1, drivers })
  s.time = 1
  const audio = new RaceAudio()
  const events = () => JSON.parse(JSON.stringify(audio.recent(s.frame)))
  const hear = (...seats: number[]) => new AudioCursor().read(events(), s.frame, seats)
  return { s, audio, events, hear }
}

test('every seat hears countdown, only the kart timing its throttle hears start boost', () => {
  const { s, audio, events } = fixture(false, 12)
  s.time = -3
  const first = new AudioCursor(),
    last = new AudioCursor(),
    a: Cue[] = [],
    b: Cue[] = []
  const inputs: Input[] = Array(12).fill(idle)
  for (let i = 0; i < 190; i++) {
    if (i >= 140) inputs[11] = gas
    audio.step(s, inputs)
    a.push(...first.read(events(), s.frame, [0]))
    if (i % 7 === 0) b.push(...last.read(events(), s.frame, [11]))
  }
  assert.deepEqual(a, ['count', 'count', 'go'])
  assert.deepEqual(b, [...a, 'boost'])
})

test('one hit on attacker and victim devices, independent of repeats and skipped snapshots', () => {
  const { s, audio, events, hear } = fixture(true)
  audio.step(s, [fire])
  const packet = events()
  const victim = s.cars[0].target
  assert.ok(victim > 0)
  assert.deepEqual(hear(0), ['use', 'hit'])
  assert.deepEqual(hear(victim), ['hit'])
  assert.deepEqual(hear(3 - victim), [])
  assert.deepEqual(hear(0, victim), ['use', 'hit'])
  const client = new AudioCursor()
  for (let i = 0; i < 12; i++) audio.step(s, [])
  assert.deepEqual(client.read(events(), s.frame, [victim]), ['hit'])
  assert.deepEqual(client.read(packet, 1, [victim]), [])
  assert.deepEqual(client.read(events(), s.frame, [victim]), [])
  audio.step(s, [])
  assert.deepEqual(client.read(events(), s.frame, [victim]), [])
  for (let i = 0; i < 20; i++) audio.step(s, [])
  assert.deepEqual(events(), [])
  assert.deepEqual(new AudioCursor().read(packet, s.frame, [victim]), [])
})

test('AI attack, blocked shot, immunity and shield deployment use distinct cues', () => {
  for (const state of ['hit', 'shield', 'immunity'] as const) {
    const { s, audio, hear } = fixture(true, 2)
    // AI waits for immunity to clear, so a human fires the ineffective shot.
    s.config.drivers[1].ai = state !== 'immunity'
    s.time = 5
    if (state !== 'hit') s.cars[0][state] = 2
    for (let i = 0; i < 13; i++) audio.step(s, [idle, fire])
    assert.equal(s.cars[1].target, 0)
    assert.deepEqual(hear(0), state === 'immunity' ? [] : [state])
  }
  const { s, audio, hear } = fixture(true, 2)
  s.cars[0].item = '能量盾'
  audio.step(s, [fire])
  assert.deepEqual(hear(0), ['use', 'shield'])
  assert.deepEqual(hear(1), [])
})

test('box, refill, multi-target blast, position swap and turbo each reach their seats', () => {
  const { s, audio, hear } = fixture()
  const t = tracks[0]
  const at = t.boxes[0]
  Object.assign(s.cars[1], t.points[at], { at, distance: at })
  audio.step(s, [])
  assert.deepEqual(hear(1, 2), ['pickup'])
  assert.deepEqual(hear(0), [])

  const battle = fixture(true)
  battle.s.cars[0].item = ''
  battle.audio.step(battle.s, [])
  assert.deepEqual(battle.hear(0), ['pickup'])

  const blast = fixture()
  blast.s.cars[0].item = '龍捲風'
  blast.audio.step(blast.s, [fire])
  assert.deepEqual(blast.hear(0, 1, 2), ['use', 'hit'])
  assert.deepEqual(blast.hear(2), ['hit'])

  const swap = fixture(false, 2)
  Object.assign(swap.s.cars[0], t.points[3], { item: '換位器', at: 3, distance: 3 })
  Object.assign(swap.s.cars[1], t.points[7], { at: 7, distance: 7 })
  swap.audio.step(swap.s, [fire])
  assert.deepEqual(swap.hear(1), ['hit'])

  const turbo = fixture()
  turbo.s.cars[0].item = '渦輪瓶'
  turbo.audio.step(turbo.s, [fire])
  assert.deepEqual(turbo.hear(0), ['use', 'boost'])
})

test('sustained kart and wall contacts sound once, separating and colliding again re-arms them', () => {
  for (const wall of [false, true]) {
    const { s, audio, events } = fixture(true)
    const first = new AudioCursor(),
      second = new AudioCursor(),
      third = new AudioCursor()
    const a: Cue[] = [],
      b: Cue[] = [],
      c: Cue[] = []
    for (let i = 0; i < 100; i++) {
      const touch = i < 50 || i >= 90
      Object.assign(s.cars[0], { x: wall && touch ? tracks[30].radius : 0, z: 0, speed: 15 })
      Object.assign(s.cars[1], { x: !wall && touch ? 1 : 20, z: 0 })
      audio.step(s, [])
      a.push(...first.read(events(), s.frame, [0]))
      b.push(...second.read(events(), s.frame, [1]))
      c.push(...third.read(events(), s.frame, [2]))
    }
    assert.deepEqual(a, ['impact', 'impact'])
    assert.deepEqual(b, wall ? [] : a)
    assert.deepEqual(c, [])
  }
  const { s, audio, hear } = fixture()
  Object.assign(s.cars[0], { x: tracks[0].width / 2, z: 0, at: 0, angle: 1.5, speed: 12 })
  audio.step(s, [])
  assert.deepEqual(hear(0), ['impact'])
})

test('malformed, oversized or future sound history cannot play or advance the cursor', () => {
  const cursor = new AudioCursor()
  const event = [10, 'hit', 1]
  for (const bad of [
    null,
    {},
    'hit',
    [null],
    new Array(80).fill(event),
    [[11, 'hit', 1]],
    [[10, 'constructor', 1]],
    [[10, 'hit', 0]],
    [[10, 'hit', -1]],
    [[10, 'hit', 4096]],
    [[10, 'hit', 1.2]],
    [[-1, 'hit', 1]],
    [[10, 'use', 1, 0]],
    [
      [10, 'use', 1],
      ['10', 'hit', 1],
    ],
    [
      [10, 'use', 1],
      [9, 'boost', 1],
    ],
  ]) {
    assert.deepEqual(cursor.read(bad, 10, [0]), [])
  }
  assert.deepEqual(cursor.read([event], Infinity, [0]), [])
  assert.deepEqual(cursor.read([event], 10, [32]), [])
  assert.deepEqual(cursor.read([event], 10, [0]), ['hit'])
})

test('audio telemetry leaves simulation deterministic and bounded under heavy item use', () => {
  const { s, audio } = fixture(true, 12)
  const copy = structuredClone(s)
  const inputs = Array(12).fill(fire)
  for (let frame = 0; frame < 600; frame++) {
    for (const race of [s, copy])
      for (const car of race.cars)
        Object.assign(car, { item: '流星彈', held: false, cooldown: 0, immunity: 0, stun: 0, hp: 3 })
    step(copy, inputs, 1 / 60)
    audio.step(s, inputs)
    assert.ok(JSON.stringify(audio.recent(s.frame)).length < 1300)
  }
  assert.deepEqual(s, copy)
})

test('pad forwarding strips other seats and rejects invalid histories without touching the shared packet', () => {
  const events = [
    [18, 'impact', 2049],
    [19, 'pickup', 1],
    [20, 'hit', 2050],
  ]
  const packet = forPad(events, 20, 11)
  assert.deepEqual(packet, [
    [18, 'impact', 1],
    [20, 'hit', 1],
  ])
  const pad = new AudioCursor()
  assert.deepEqual(pad.read(packet, 20, [0]), ['impact', 'hit'])
  assert.deepEqual(pad.read(packet, 21, [0]), [])
  assert.deepEqual(forPad(events, 20, 0), [
    [18, 'impact', 1],
    [19, 'pickup', 1],
  ])
  assert.deepEqual(forPad(events, 20, 32), [])
  assert.deepEqual(forPad(events, 20, -1), [])
  assert.deepEqual(forPad(events, 19, 1), [])
  assert.deepEqual(forPad(events, Infinity, 0), [])
  assert.deepEqual(forPad([...events, [20, 'bogus', 1]], 20, 11), [])
})

test('coalescing follows event time across skipped packets and batches simultaneous sounds', () => {
  const cursor = new AudioCursor()
  const history = [
    [1, 'impact', 1],
    [15, 'impact', 1],
    [16, 'impact', 1],
    [31, 'impact', 1],
  ]
  assert.deepEqual(cursor.read(history.slice(0, 1), 6, [0]), ['impact'])
  assert.deepEqual(cursor.read(history.slice(0, 2), 15, [0]), [])
  assert.deepEqual(cursor.read(history.slice(0, 3), 18, [0]), ['impact'])
  assert.deepEqual(new AudioCursor().read(history, 31, [0]), ['impact'])
})

test('every driver on every course hears the same cue sequence locally, over LAN and via a pad', () => {
  for (let shift = 0; shift < 30; shift += 12) {
    const drivers = Array.from({ length: 12 }, (_, i) => ({
      id: (shift + i) % 30,
      style: (shift + i) % 5,
      ai: true,
    }))
    for (const [track, t] of tracks.entries()) {
      const s = createRace({ drivers, track, mode: t.radius ? 'battle' : 'party', laps: 1 })
      const audio = new RaceAudio()
      const listeners = drivers.map((_, i) => ({
        seats: [i],
        local: new AudioCursor(),
        remote: new AudioCursor(),
        pad: new AudioCursor(),
        localCues: [] as Cue[],
        remoteCues: [] as Cue[],
        padCues: [] as Cue[],
      }))
      for (let i = 0; i < 15000 && !s.done; i++) {
        audio.step(s, [])
        const events = audio.recent(s.frame)
        for (const l of listeners) l.localCues.push(...l.local.read(events, s.frame, l.seats))
        // Drop every fifth 20 Hz snapshot. Deliver the others twice.
        if (!s.done && (i % 3 !== 0 || i % 15 === 0)) continue
        const packet = JSON.parse(JSON.stringify(events))
        for (const l of listeners) {
          for (let delivery = 0; delivery < 2; delivery++)
            l.remoteCues.push(...l.remote.read(packet, s.frame, l.seats))
          l.padCues.push(...l.pad.read(forPad(packet, s.frame, l.seats[0]), s.frame, [0]))
        }
      }
      assert.ok(s.done, t.name)
      for (const l of listeners) {
        assert.deepEqual(l.remoteCues, l.localCues, t.name + ' LAN seat ' + l.seats[0])
        assert.deepEqual(l.padCues, l.localCues, t.name + ' pad seat ' + l.seats[0])
      }
    }
  }
})
