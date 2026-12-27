import test from 'node:test'
import assert from 'node:assert/strict'
import { Grid, clock, stalled } from '../src/room.ts'
const me = { id: 0, style: 0, ai: false }
test('手把不占車位，四人加八人，隔離不同席位', () => {
  const g = new Grid(Array(4).fill(me))
  assert.equal(g.take('a', Array(9).fill(me)), null)
  assert.deepEqual(g.take('a', [me, me, me, me]), [4, 5, 6, 7])
  for (let i = 0; i < 4; i++) assert.deepEqual(g.take('m' + i, [me]), [8 + i])
  assert.equal(g.take('z', [me]), null)
  assert.deepEqual(g.take('pad', [], 2), [2])
  assert.equal(g.take('other', [], 2), null)
  assert.equal(g.take('a', [me]), null)
  const x = { turn: 1, gas: true, brake: false, use: false, reset: false, drift: false }
  g.feed('pad', [x], 1, 100)
  assert.equal(g.at(2, 101)?.gas, true)
  assert.equal(g.at(3, 101), undefined)
  assert.equal(g.at(2, 800), undefined)
  g.feed('pad', [x, x], 2, 800)
  assert.equal(g.at(2, 800), undefined)
  g.remove('pad')
  assert.deepEqual(g.take('other', [], 2), [2])
})
test('失聯及恢復以房主最後訊號為準', () => {
  assert.equal(stalled(0, 1400), false)
  assert.equal(stalled(0, 29000), true)
  assert.equal(clock(0, 29000), 1)
  assert.equal(clock(0, 31000), 0)
})
