import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Controls, empty } from '../src/controls.ts'

// Independent browser-shaped objects for each case. No browser or real permissions required.
function device(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 5000 })
  const win = Object.assign(new EventTarget(), {
    isSecureContext: true,
    DeviceOrientationEvent: { requestPermission: async () => 'granted' },
  })
  const doc = Object.assign(new EventTarget(), { hidden: false, querySelectorAll: () => [] })
  const orientation = { angle: 0 }
  const pads: (null | ReturnType<typeof pad>)[] = []
  const nav = { maxTouchPoints: 0, getGamepads: () => pads }
  const injected = {
    window: win,
    document: doc,
    matchMedia: () => ({ matches: false }),
    navigator: nav,
    screen: { orientation },
    DeviceOrientationEvent: win.DeviceOrientationEvent,
    performance: { now: () => Date.now() },
  }
  for (const [key, value] of Object.entries(injected)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const c = new Controls()
  c.enabled = true
  const send = (type: string, props = {}, surface: EventTarget = win) => {
    const e = new Event(type, { cancelable: true })
    for (const [name, value] of Object.entries(props)) Object.defineProperty(e, name, { value })
    surface.dispatchEvent(e)
  }
  const motion = (gamma: number, beta = 0) => send('deviceorientation', { gamma, beta })
  const calibrate = async () => {
    const result = c.motion()
    await Promise.resolve()
    motion(0)
    t.mock.timers.tick(750)
    await result
    assert.ok(c.tilt)
  }
  return { c, send, win, doc, nav, orientation, pads, motion, calibrate }
}
function pad(axis: number, button: number) {
  return {
    connected: true,
    axes: [axis],
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === button })),
  }
}
test('four keyboard seats, alternate shift, modifier isolation, blur and hidden state', (t) => {
  const { c, send, doc } = device(t)
  c.count = 4
  for (const code of ['ArrowUp', 'KeyW', 'KeyI', 'KeyT', 'ShiftLeft']) send('keydown', { code })
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => c.read(i).gas),
    [true, true, true, true],
  )
  assert.equal(c.read(0).drift, true)
  send('keydown', { code: 'KeyS', metaKey: true })
  assert.equal(c.read(1).brake, false)
  send('blur')
  assert.deepEqual(c.read(0), empty())
  send('focus')
  send('keydown', { code: 'KeyT' })
  doc.hidden = true
  send('visibilitychange', {}, doc)
  c.auto = true
  assert.deepEqual(c.read(0), empty())
  assert.deepEqual(c.read(3), empty())
})
test('hot plug, remapping, disconnected snapshots, invalid axes, browser permission denial', (t) => {
  const { c, nav, pads, send } = device(t)
  c.count = 2
  c.pads = [1, 0, 2, 3]
  pads.push(pad(0.02, 7), pad(0.8, 2))
  assert.equal(c.read(0).use, true)
  assert.equal(c.read(1).turn, 0)
  assert.equal(c.read(1).gas, true)
  pads[1]!.connected = false
  assert.deepEqual(c.read(0), empty())
  pads[1] = null
  assert.deepEqual(c.read(0), empty())
  pads[1] = pad(-1.24, 1)
  assert.equal(c.read(0).turn, -1)
  pads[1]!.axes[0] = Infinity
  assert.equal(c.read(0).turn, 0)
  nav.getGamepads = () => {
    throw new DOMException('denied', 'SecurityError')
  }
  send('keydown', { code: 'ArrowRight' })
  assert.equal(c.read(0).turn, 1)
})
test('multi-touch: two fingers on one target, brake override, cancel and pointer capture loss', (t) => {
  const { c, send, doc } = device(t)
  function button(press: string) {
    const held = new Set<string>()
    return {
      held,
      closest() {
        return this
      },
      dataset: { press },
      setPointerCapture() {},
      classList: { add: (name: string) => held.add(name), remove: (name: string) => held.delete(name) },
    }
  }
  const gas = button('gas'),
    left = button('left'),
    brake = button('brake')
  for (const [i, target] of [gas, gas, left, brake].entries()) send('pointerdown', { target, pointerId: i })
  assert.deepEqual(c.read(0), { ...empty(), brake: true, turn: -1 })
  send('pointerup', { target: gas, pointerId: 0 }, doc)
  assert.ok(gas.held.has('held'))
  send('pointercancel', { target: brake, pointerId: 3 }, doc)
  assert.ok(c.read(0).gas)
  send('lostpointercapture', { target: left, pointerId: 2 }, doc)
  send('pointerup', { target: gas, pointerId: 1 }, doc)
  assert.deepEqual(c.read(0), empty())
})
test('tilt follows portrait, both landscape rotations and invalid or stale readings', async (t) => {
  const { c, motion, orientation, calibrate, send } = device(t)
  await calibrate()
  motion(12)
  assert.equal(c.read(0).turn, 0.5)
  for (const angle of [90, 270, -90, 180, 0]) {
    orientation.angle = angle
    motion(10, 10)
    assert.equal(c.read(0).turn, 0)
    motion(22, 22)
    assert.equal(c.read(0).turn, [0, 90].includes(angle) ? 0.5 : -0.5)
  }
  motion(NaN)
  assert.equal(c.read(0).turn, 0)
  motion(0)
  motion(18)
  t.mock.timers.tick(3000)
  assert.equal(c.read(0).turn, 0)
  motion(5)
  assert.equal(c.read(0).turn, 0)
  motion(17)
  send('blur')
  assert.equal(c.read(0).turn, 0)
})
test('denied permission, no sensor and permission completing after leaving a room', async (t) => {
  const { c, win, motion } = device(t)
  win.DeviceOrientationEvent.requestPermission = async () => 'denied'
  assert.match(await c.motion(), /無法/)
  win.DeviceOrientationEvent.requestPermission = async () => 'granted'
  const noReading = c.motion()
  await Promise.resolve()
  t.mock.timers.tick(751)
  assert.match(await noReading, /無法/)
  const pending = c.motion()
  c.stop()
  await Promise.resolve()
  motion(6)
  t.mock.timers.tick(751)
  await pending
  assert.equal(c.tilt, false)
})
test('a lone player can use a controller in a sparse list without stealing another seat', (t) => {
  const { c, pads, nav } = device(t)
  pads.push(null, null, pad(-0.3, 0))
  assert.equal(c.read(0).turn, -0.3)
  c.count = 3
  assert.equal(c.read(0).turn, 0)
  assert.equal(c.read(2).turn, -0.3)
  let calls = 0
  nav.getGamepads = () => {
    calls++
    throw new DOMException('blocked', 'SecurityError')
  }
  for (let i = 0; i < 60; i++) c.read(0)
  assert.equal(calls, 1)
  t.mock.timers.tick(1100)
  c.read(0)
  assert.equal(calls, 2)
})
test('landscape pitch crosses the signed angle boundary without snapping the wheel', async (t) => {
  const { c, motion, orientation, calibrate } = device(t)
  await calibrate()
  orientation.angle = 90
  motion(0, 177)
  motion(0, -177)
  assert.equal(c.read(0).turn, 0.25)
})

test('道具短按在兩次取樣間完成，仍會送出一次，四人席位與單人替代鍵分開', (t) => {
  const { c, send } = device(t)
  c.count = 4
  for (const [seat, code] of ['Space', 'KeyE', 'KeyO', 'KeyY'].entries()) {
    send('keydown', { code })
    send('keyup', { code })
    t.mock.timers.tick(34)
    for (const i of [3, 2, 1, 0]) assert.equal(c.read(i).use, seat === i)
    assert.equal(c.read(seat).use, false)
  }
  c.count = 1
  send('keydown', { code: 'KeyE' })
  send('keyup', { code: 'KeyE' })
  assert.equal(c.read(0).use, true)
  assert.equal(c.read(0).use, false)
  send('keydown', { code: 'Space' })
  assert.equal(c.read(0).use, true)
  send('keyup', { code: 'Space' })
  assert.equal(c.read(0).use, false)
})
test('觸控道具短點只觸發一次，取消、失焦及已取樣的長按不會重播', (t) => {
  const { c, send, doc } = device(t)
  const target = {
    closest() {
      return this
    },
    dataset: { press: 'use' },
    setPointerCapture() {},
    classList: { add() {}, remove() {} },
  }
  const touch = (end: string) => {
    send('pointerdown', { pointerId: 7, target })
    send(end, { pointerId: 7, target }, doc)
    send('lostpointercapture', { pointerId: 7, target }, doc)
  }
  touch('pointerup')
  t.mock.timers.tick(34)
  assert.equal(c.read(1).use, false)
  assert.equal(c.read(0).use, true)
  assert.equal(c.read(0).use, false)
  for (const end of ['pointercancel', 'lostpointercapture']) {
    touch(end)
    assert.equal(c.read(0).use, false)
  }
  touch('pointerup')
  t.mock.timers.tick(251)
  assert.equal(c.read(0).use, false)
  touch('pointerup')
  send('blur')
  send('focus')
  assert.equal(c.read(0).use, false)
  send('pointerdown', { pointerId: 7, target })
  assert.equal(c.read(0).use, true)
  assert.equal(c.read(0).use, true)
  send('pointerup', { pointerId: 7, target }, doc)
  assert.equal(c.read(0).use, false)
})
