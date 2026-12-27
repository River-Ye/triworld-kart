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
for (const total of [2, 4, 8, 12])
  test(total + ' players: stale and delayed input bursts stay seat-local', () => {
    const grid = new Grid([me])
    for (let i = 1; i < total; i++) grid.take('p' + i, [me])
    for (let seq = 1; seq <= 180; seq++) {
      for (let i = 1; i < total; i++) {
        const x = { turn: i / 12, gas: true, brake: false, drift: false, use: false, reset: false }
        const peer = 'p' + i
        grid.feed(peer, [x], seq, seq * 33)
        grid.feed(peer, [{ ...x, turn: 0 }], seq - 1, seq * 33 + 5)
        grid.feed(peer, [{ ...x, turn: 0 }], seq + 10, NaN)
        assert.equal(grid.at(i, seq * 33 + 10)?.turn, x.turn)
      }
    }
    grid.remove('p1')
    assert.equal(grid.at(1, 180 * 33 + 50), undefined)
    for (let i = 2; i < total; i++) assert.equal(grid.at(i, 180 * 33 + 450), undefined)
  })

test('手機手把和訪客在同一更新間按下及放開道具，保留一次短點與最新方向', () => {
  const grid = new Grid([me])
  grid.take('phone', [], 0)
  grid.take('guest', [me])
  const input = { turn: 0, gas: true, brake: false, drift: false, use: false, reset: false }
  for (const [seat, peer] of ['phone', 'guest'].entries()) {
    grid.feed(peer, [{ ...input, use: true }], 1, 10)
    grid.feed(peer, [{ ...input, turn: 1 }], 2, 43)
    grid.feed(peer, [{ ...input, turn: -1 }], 0, 44)
    assert.deepEqual(grid.at(seat, 50), { ...input, turn: 1, use: true })
    assert.equal(grid.at(seat, 66)?.use, false)
    grid.feed(peer, [{ ...input, use: true }], 3, 90)
    assert.equal(grid.at(seat, 98)?.use, true)
    grid.feed(peer, [{ ...input, use: true }], 4, 110)
    grid.feed(peer, [input], 5, 130)
    assert.equal(grid.at(seat, 140)?.use, false)
    grid.feed(peer, [{ ...input, use: true }], 6, 200)
    grid.feed(peer, [input], 7, 240)
    grid.feed(peer, [input], 8, 455)
    assert.equal(grid.at(seat, 460)?.use, false)
    grid.feed(peer, [{ ...input, use: true }], 9, 500)
    grid.remove(peer)
    assert.equal(grid.at(seat, 510), undefined)
  }
})
