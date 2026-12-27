// node --import tsx scripts/check-rivals.ts [evidence-directory]
// Slot 0 uses only the public Input interface. All other slots use the production AI.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRace, step, tracks, type Input, type ItemObserver } from '../src/sim'

const roads = ['item', 'party', 'team'] as const
const arenas = ['battle', 'survival'] as const
type Rule = (typeof roads)[number] | (typeof arenas)[number]

const counts = () => ({
  aiBoxes: 0,
  playerBoxes: 0,
  aiSameBox: 0,
  playerSameBox: 0,
  aiRevisit: 0,
  playerRevisit: 0,
  aiRefills: 0,
  playerRefills: 0,
  aiUses: 0,
  playerUses: 0,
  aiToAI: 0,
  aiToPlayer: 0,
  playerToAI: 0,
  blockedByPlayer: 0,
  blockedByAI: 0,
  immune: 0,
  swaps: 0,
  friendlyHits: 0,
  illegalTargets: 0,
  rescues: 0,
})
const ratio = (frames: number, total: number) => (total ? frames / total : 0)
const percent = (fraction: number) => Math.round(fraction * 10000) / 100

function race(track: number, mode: Rule) {
  const drivers = Array.from({ length: 12 }, (_, i) => ({
    id: (track + 7 * i) % 30,
    style: i % 5,
    ai: i !== 0,
  }))
  const s = createRace({ track, mode, drivers, laps: 1 })
  const arena = tracks[track].radius > 0
  const stats = counts()
  const seen = drivers.map(() => new Set<number>())
  const occupied: (number | undefined)[] = drivers.map(() => undefined)
  const observe: ItemObserver = (kind, source, item, target) => {
    assert.ok(item && drivers[source])
    const actorAI = drivers[source].ai
    if (kind === 'box') {
      stats[actorAI ? 'aiBoxes' : 'playerBoxes']++
      if (!arena) {
        const box = tracks[track].boxes.find((k) => Math.abs(s.cars[source].at - k) <= 1)
        assert.ok(box !== undefined)
        if (occupied[source] === box) stats[actorAI ? 'aiSameBox' : 'playerSameBox']++
        else if (seen[source].has(box)) stats[actorAI ? 'aiRevisit' : 'playerRevisit']++
        seen[source].add(box)
        occupied[source] = box
      }
    }
    if (kind === 'refill') stats[actorAI ? 'aiRefills' : 'playerRefills']++
    if (kind === 'use') stats[actorAI ? 'aiUses' : 'playerUses']++
    if (kind !== 'hit' && kind !== 'blocked' && kind !== 'immune' && kind !== 'swap') return
    assert.ok(target !== undefined && s.cars[target])
    const victim = s.cars[target]
    const ally = mode === 'team' && source % 2 === target % 2
    if (ally && kind === 'hit') stats.friendlyHits++
    if (ally || source === target || victim.finish || victim.out || victim.respawn) stats.illegalTargets++
    if (kind === 'hit') stats[!actorAI ? 'playerToAI' : target === 0 ? 'aiToPlayer' : 'aiToAI']++
    if (kind === 'blocked') stats[target === 0 ? 'blockedByPlayer' : 'blockedByAI']++
    if (kind === 'immune') stats.immune++
    if (kind === 'swap') stats.swaps++
  }
  const active = drivers.map(() => 0),
    stunned = drivers.map(() => 0)
  const input: Input = { turn: 0, gas: true, brake: false, drift: false, use: false, reset: false }
  const inputs = [input]
  // Player never reads opponents, inventory or positions to decide when to press.
  while (!s.done && s.frame < 60 * 190) {
    input.use = s.frame % 60 === 0
    step(s, inputs, 1 / 60, undefined, observe)
    if (s.time <= 0) continue
    for (const [i, c] of s.cars.entries()) {
      const box = occupied[i]
      if (box !== undefined && Math.abs(c.at - box) > 1) occupied[i] = undefined
      if (c.out || c.finish || c.respawn) continue
      active[i]++
      if (c.stun > 0) stunned[i]++
    }
  }
  stats.rescues = s.cars.reduce((v, c) => v + c.rescues, 0)
  const p = s.cars[0]
  return {
    track,
    name: tracks[track].name,
    mode,
    arena,
    timeout: !s.done,
    finished: !arena && p.finish > 0,
    seconds: Math.round(s.time * 1000) / 1000,
    rank: s.order.indexOf(0) + 1,
    playerStunPct: percent(ratio(stunned[0], active[0])),
    stats,
    active,
    stunned,
  }
}

type Run = ReturnType<typeof race>
function summary(rows: Run[]) {
  const stats = counts()
  let playerActive = 0,
    aiActive = 0,
    playerStun = 0,
    aiStun = 0,
    worstPlayer = 0,
    worstAI = 0
  for (const r of rows) {
    for (const key of Object.keys(stats) as (keyof typeof stats)[]) stats[key] += r.stats[key]
    playerActive += r.active[0]
    playerStun += r.stunned[0]
    worstPlayer = Math.max(worstPlayer, r.playerStunPct)
    for (let i = 1; i < r.active.length; i++) {
      aiActive += r.active[i]
      aiStun += r.stunned[i]
      worstAI = Math.max(worstAI, percent(ratio(r.stunned[i], r.active[i])))
    }
  }
  return {
    heats: rows.length,
    playerFinishes: rows.filter((r) => r.finished).length,
    timeout: rows.filter((r) => r.timeout).length,
    playerMeanStunPct: percent(ratio(playerStun, playerActive)),
    playerMaxStunPct: worstPlayer,
    aiMeanStunPct: percent(ratio(aiStun, aiActive)),
    aiMaxStunPct: worstAI,
    ...stats,
  }
}
const results: Run[] = []
for (const [track, t] of tracks.entries())
  for (const mode of t.radius ? arenas : roads) results.push(race(track, mode))
const overall = summary(results)
const racing = summary(results.filter((r) => !r.arena))
const arena = summary(results.filter((r) => r.arena))
const byMode = Object.fromEntries(
  [...roads, ...arenas].map((mode) => [mode, summary(results.filter((r) => r.mode === mode))]),
)
const out = resolve(process.argv[2] ?? 'test-results/rivals')
mkdirSync(out, { recursive: true })
writeFileSync(
  resolve(out, 'rivals.json'),
  JSON.stringify(
    {
      method: [
        'Fixed 60 Hz. One non-AI driver with gas held, neutral steering and an item press every 60 frames. Eleven bots.',
        'Each road race ends when the non-AI driver finishes one lap. Arena matches follow the normal match timer or last survivor. Timeout at 190 s including countdown.',
        'AI-to-AI, AI-to-player and player-to-AI count damaging hit events by victim. Shield blocks, immunity and swaps are separate.',
        'Roads only. SameBox counts another pickup while continuously within one route marker of the same row at 60 Hz. Revisit counts another pickup after leaving that range.',
        'Stun percentage counts active post-step samples with stun > 0. Excludes countdown, respawn, finished and eliminated drivers. Mean pools all active frames. Max is one driver in one match.',
      ],
      overall,
      racing,
      arena,
      byMode,
      results,
    },
    null,
    2,
  ) + '\n',
)
console.log(JSON.stringify({ overall, racing, arena }))
assert.equal(racing.heats, 90)
assert.equal(arena.heats, 6)
assert.equal(racing.playerFinishes, 90)
assert.equal(overall.timeout + overall.friendlyHits + overall.illegalTargets, 0)
for (const group of [racing, arena]) {
  assert.ok(group.aiBoxes && group.aiUses && group.aiToAI && group.aiToPlayer && group.playerToAI)
}
