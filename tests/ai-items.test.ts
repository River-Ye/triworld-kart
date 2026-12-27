import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRace, step, tracks, type Input, type Mode } from '../src/sim'

const drive: Input = { gas: true, brake: false, turn: 0, drift: false, use: false, reset: false }
const race = (mode: Mode, track: number, bots: boolean[]) =>
  createRace({
    mode,
    track,
    laps: 1,
    drivers: bots.map((ai, i) => ({ id: (i + track) % 30, ai, style: i % 5 })),
  })

test('AI racers collect crates unaided and hit both rivals and the non-AI driver', () => {
  // P1 only accelerates. Every attack therefore comes from an AI, even during a multi-target blast.
  const bots = Array.from({ length: 12 }, (_, i) => i !== 0)
  let playerHits = 0
  for (const mode of ['item', 'party', 'team'] as const) {
    for (const track of [0, 10, 20]) {
      const s = race(mode, track, bots)
      const collected = new Set<number>()
      const used = new Set<number>()
      let rivalHits = 0
      assert.ok(s.cars.every((c) => !c.item))
      while (!s.done && s.time < 150) {
        const held = s.cars.map((c) => c.item)
        const stunned = s.cars.map((c) => c.stun > 0)
        step(s, [drive], 1 / 60)
        for (const [i, c] of s.cars.entries()) {
          // A later swap in the same tick can move a car away from the crate before we observe it.
          if (!held[i] && c.item && tracks[track].boxes.some((index) => Math.abs(index - c.at) <= 1))
            collected.add(i)
          if (held[i] && !c.item) {
            assert.ok(c.fired > 0 && bots[i])
            if (collected.has(i)) used.add(i)
          }
          if (c.stun > 0 && !stunned[i]) {
            if (bots[i]) rivalHits++
            else playerHits++
          }
        }
      }
      const label = mode + ' / ' + tracks[track].name
      assert.equal(used.size, 11, label)
      assert.ok(rivalHits > 0, label)
    }
  }
  assert.ok(playerHits > 0)
})

test('AI targeting is independent of controller type, and teammates are safe from shots and blasts', () => {
  // Keep a close car and a second car ahead of the shooter, both before the first crate.
  // Preserve actual AI decisions and item timers while holding positions constant between ticks.
  for (const nearerIsAI of [true, false]) {
    for (const mode of ['item', 'team'] as const) {
      for (const weapon of ['流星彈', '脈衝波']) {
        const s = race(mode, 0, [true, !nearerIsAI, nearerIsAI])
        const [shooter, far, near] = s.cars
        shooter.item = weapon
        s.time = 3
        while (shooter.item && s.time < 12) {
          for (const [i, at] of [1, 5, 3].entries()) {
            Object.assign(s.cars[i], tracks[0].points[at], { at, distance: at, speed: 0 })
          }
          step(s, [], 1 / 60)
        }
        assert.equal(shooter.item, '')
        assert.equal(shooter.stun, 0)
        assert.equal(near.stun > 0, mode !== 'team')
        assert.equal(far.stun > 0, mode === 'team' || weapon === '脈衝波')
      }
    }
  }
})

test('AI time trials and technical races pass crate locations without getting or firing items', () => {
  for (const mode of ['time', 'race'] as const) {
    const s = race(mode, 0, mode === 'time' ? [true] : [true, true, true])
    while (!s.done && s.time < 120) {
      step(s, [], 1 / 60)
      assert.ok(s.cars.every((c) => !c.item && !c.fired && !c.stun))
    }
    assert.ok(s.done)
  }
})

test('arena AI can fire again after its starting ammunition is spent, without player input', () => {
  for (const mode of ['battle', 'survival'] as const) {
    for (const track of [30, 31, 32]) {
      const s = race(mode, track, Array(8).fill(true))
      const fired = Array(8).fill(0)
      while (!s.done && s.time < 60) {
        const held = s.cars.map((c) => c.item)
        step(s, [], 1 / 60)
        s.cars.forEach((c, i) => {
          if (held[i] && !c.item && c.fired > 0) fired[i]++
        })
        if (fired.some((n) => n > 1) && s.cars.some((c) => c.score > 0)) break
      }
      assert.ok(
        fired.some((n) => n > 1),
        tracks[track].name,
      )
      assert.ok(s.cars.some((c) => c.score > 0))
    }
  }
})

test('holding use through an arena refill does not spend the second item', () => {
  const s = race('battle', 30, [false, false])
  const [c] = s.cars
  const fire = { ...drive, gas: false, use: true }
  s.time = 1
  step(s, [fire], 1 / 60)
  assert.equal(c.item, '')
  while (!c.item && s.time < 15) step(s, [fire], 1 / 60)
  const refill = c.item
  assert.ok(refill)
  for (let i = 0; i < 60; i++) step(s, [fire], 1 / 60)
  assert.equal(c.item, refill)
  assert.equal(c.fired, 0)
  step(s, [], 1 / 60)
  step(s, [fire], 1 / 60)
  assert.equal(c.item, '')
  assert.ok(c.fired > 0)
})

test('pressing use again with empty hands does not delay an arena refill', () => {
  const s = race('battle', 30, [false, false])
  const [c] = s.cars
  const fire = { ...drive, gas: false, use: true }
  s.time = 1
  step(s, [fire], 1 / 60)
  step(s, [], 1 / 60)
  assert.equal(c.item, '')
  const remaining = c.pickup
  assert.ok(remaining > 0)
  step(s, [fire], 1 / 60)
  assert.ok(c.pickup < remaining)
})
