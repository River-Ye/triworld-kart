import assert from 'node:assert/strict'
import test from 'node:test'
import { createRace, step, tracks } from '../src/sim'

const grid = Array.from({ length: 12 }, (_, id) => ({ id, style: 1, ai: true }))

test('red and blue AI racers in corresponding grid slots get the same AI throttle and brake thresholds', () => {
  // Put each red/blue pair abreast at the same checkpoint with no items,
  // collisions or boosts. Compare actual velocity changes, not finishing rank.
  for (const [track, t] of tracks.entries()) {
    if (t.radius) continue
    const p = t.points[0],
      next = t.points[1]
    const angle = Math.atan2(next.x - p.x, next.z - p.z)
    const profiles = new Set<string>()
    for (let i = 0; i < grid.length; i += 2) {
      const speeds: number[] = []
      for (const time of [1, 13]) {
        for (let speed = 15; speed <= 37; speed++) {
          const s = createRace({ track, mode: 'team', laps: 3, drivers: grid })
          s.time = time
          for (const c of s.cars) c.finish = time
          for (const side of [-1, 1]) {
            const c = s.cars[side < 0 ? i : i + 1]
            Object.assign(c, {
              x: p.x + 2 * side * Math.cos(angle),
              z: p.z - 2 * side * Math.sin(angle),
              angle,
              at: 0,
              distance: 0,
              checkpoint: 0,
              speed,
              finish: 0,
            })
          }
          step(s, [], 1 / 60)
          const red = s.cars[i].speed,
            blue = s.cars[i + 1].speed
          assert.equal(red, blue, t.name + ' pair ' + i / 2 + ' time ' + time + ' speed ' + speed)
          speeds.push(red)
        }
      }
      profiles.add(speeds.join(','))
    }
    assert.ok(profiles.size > 1, t.name + ' should retain different speeds within a team')
  }
})
