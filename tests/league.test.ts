import test from 'node:test'
import assert from 'node:assert/strict'
import {
  series,
  fresh,
  format,
  readSave,
  award,
  finishStage,
  validateCup,
  parseInput,
  validDriver,
  makeCup,
} from '../src/league.ts'
test('圈速四捨五入跨分鐘時正確進位', () => {
  assert.equal(format(0), '—')
  assert.equal(format(59.994), '0:59.99')
  assert.equal(format(59.999), '1:00.00')
  assert.equal(format(119.999), '2:00.00')
})
test('16 盃覆蓋 30 張路線各兩次', () => {
  for (const [n, size] of [
    [10, 3],
    [6, 5],
  ]) {
    const a = series(size)
    assert.equal(a.length, n)
    assert.deepEqual(
      a.flat().sort((a, b) => a - b),
      Array.from({ length: 30 }, (_, i) => i),
    )
    for (const x of a) {
      assert.equal(x.length, size)
      assert.equal(new Set(x.map((i) => (i / 10) | 0)).size, 3)
    }
  }
})
test('合法存檔預覽，拒絕未知欄位、損壞或偽造紀錄', () => {
  const s = fresh()
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  for (const patch of [
    { id: 300 },
    { skin: 12 },
    { time: { '0': -2 } },
    { wins: 100 },
    { version: 9 },
    { token: 1 },
    { races: 1.1 },
    { name: '<img>' },
  ])
    assert.throws(() => readSave(JSON.stringify({ ...s, ...patch })))
  assert.throws(() => readSave(' '.repeat(66000)))
})
test('重複結算防護、斷線時可復原前一站、獎勵只發一次', () => {
  const p = fresh()
  const cup = makeCup([0, 1, 2], 'item', 3, [
    { id: 0, ai: false, style: 0 },
    { id: 1, ai: true, style: 1 },
  ])
  assert.ok(validateCup(cup))
  const next = finishStage(cup, [0, 1], 0)
  assert.equal(next.index, 1)
  assert.equal(next.points[0], 15)
  assert.deepEqual(finishStage(next, [0, 1], 0), next)
  assert.equal(cup.index, 0)
  assert.equal(validateCup({ ...next, index: 500 }), false)
  assert.equal(validateCup({ ...next, points: [1000, 0] }), false)
  const a = award(p, cup, 1, 45, true)
  assert.equal(a.wins, 1)
  assert.equal(a.races, 1)
  assert.deepEqual(award(a, cup, 1, 45, true), a)
})
test('接收指令只允許有效類型與範圍', () => {
  const input = { gas: true, turn: 0, drift: false, use: false, brake: false, reset: false }
  assert.deepEqual(parseInput(input), input)
  assert.equal(parseInput({ ...input, gas: 'true' }), null)
  assert.equal(parseInput({ ...input, turn: Infinity }), null)
  assert.equal(validDriver({ id: -1, style: 0, ai: false }), false)
})

import { teamTotal, validState } from '../src/league.ts'
import { createRace } from '../src/sim.ts'
test('團隊盃總分為該隊所有站的積分總和', () => {
  assert.deepEqual(teamTotal([30, 12, 15, 28]), [45, 40])
})
test('拒絕把超時紀錄和未通過驗證的遠端資料寫入玩家存檔', () => {
  const roster = [{ id: 0, ai: false, style: 0 }]
  const p = fresh(),
    c = makeCup([0], 'time', 1, roster)
  assert.deepEqual(award(p, c, 1, 100000, false).time, {})
  const s = createRace({ track: 0, mode: 'time', laps: 1, drivers: roster })
  assert.equal(validState({ ...s, frame: '7' }, c), false)
  assert.equal(validState({ ...s, teamScores: [] }, c), false)
  assert.equal(validState(s, c), true)
  for (const bad of [
    { hitBy: roster.length },
    { hitWith: '<b>test</b>' },
    { lastHit: '999' },
    { boxMask: 64 },
    { itemAt: Infinity },
  ]) {
    const invalid = structuredClone(s)
    Object.assign(invalid.cars[0], bad)
    assert.equal(validState(invalid, c), false)
  }
})
