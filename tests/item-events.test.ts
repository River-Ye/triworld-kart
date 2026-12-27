import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRace, step, type ItemObserver } from '../src/sim.ts'

test('AI item telemetry measures actual pickups and effects without changing identical replays', () => {
  const drivers = Array.from({ length: 12 }, (_, i) => ({ id: i, style: i % 5, ai: true }))
  for (const mode of ['item', 'party', 'team', 'battle', 'survival', 'race', 'time'] as const) {
    const track = mode === 'battle' || mode === 'survival' ? 30 : 0
    const config = { mode, track, laps: 1, drivers: mode === 'time' ? drivers.slice(0, 1) : drivers }
    const a = createRace(config),
      b = createRace(config)
    const events = new Map<string, number>()
    const observe: ItemObserver = (kind, i, item, j) => {
      assert.ok(item)
      assert.ok(a.cars[i])
      if (j !== undefined) {
        assert.notEqual(i, j)
        if (mode === 'team') assert.notEqual(i % 2, j % 2)
      }
      events.set(kind, (events.get(kind) ?? 0) + 1)
    }
    for (let n = 0; n < 1500; n++) {
      step(a, [], 1 / 60, undefined, observe)
      step(b, [], 1 / 60)
    }
    assert.deepEqual(a, b)
    if (mode === 'race' || mode === 'time') assert.equal(events.size, 0)
    else {
      assert.ok(events.get('use'), mode)
      assert.ok(events.get('hit'), mode)
      if (track === 0) assert.ok(events.get('box'), mode)
    }
  }
})
