import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drivers } from '../src/drivers'

test('the roster has ten distinct silhouettes per world and starts with the Taiwan black bear', () => {
  assert.equal(drivers.length, 30)
  assert.equal(drivers[0].name, '台灣黑熊')
  assert.equal(new Set(drivers.map((d) => d.name)).size, 30)
  assert.equal(new Set(drivers.map((d) => d.shape)).size, 30)
  for (let i = 0; i < drivers.length; i++) {
    const d = drivers[i]
    assert.equal(d.world, Math.floor(i / 10))
    assert.match(d.name, /[\u4e00-\u9fff]/)
    assert.ok(d.icon.length > 0)
    for (const c of [d.color, d.fur, d.accent]) assert.match(c, /^#[0-9a-f]{6}$/i)
  }
})
