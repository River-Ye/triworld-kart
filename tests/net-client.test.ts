import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Network } from '../src/net.ts'

// Stub only browser primitives. Exercise the same public Network methods as the game.
const token = '983f779a-bc0c-42aa-864e-2099fe188159'
class Element extends EventTarget {
  textContent = ''
  onclick!: () => Promise<void>
  async play() {}
  append() {}
  close() {}
  remove() {}
  showModal() {}
  setAttribute() {}
  replaceChildren() {}
  getContext() {
    return {}
  }
}
class Wire {
  label = 'kart'
  readyState: string | number = 'open'
  bufferedAmount = 0
  sent: string[] = []
  onmessage!: (e: { data: string }) => void
  onopen!: () => void
  onclose!: (e: { code: number }) => void
  send(raw: string) {
    this.sent.push(raw)
  }
  receive(data: unknown) {
    this.onmessage({ data: JSON.stringify(data) })
  }
  close() {
    this.readyState = 'closed'
  }
}
function simulation(t: TestContext, lan = false) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000 })
  const rtc: RTC[] = [],
    sockets: WS[] = []
  class RTC {
    ondatachannel!: (e: { channel: Wire }) => void
    constructor() {
      rtc.push(this)
    }
    close() {}
  }
  class WS extends Wire {
    static OPEN = 1
    static CLOSED = 3
    constructor() {
      super()
      this.readyState = 1
      sockets.push(this)
    }
  }
  const window = Object.assign(new EventTarget(), {
    RTCPeerConnection: RTC,
    isSecureContext: true,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  })
  const elements: Element[] = []
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    body: new Element(),
    createElement: () => {
      const e = new Element()
      elements.push(e)
      return e
    },
  })
  const navigator = {
    mediaDevices: { getUserMedia: async (_options: unknown) => ({ getTracks: () => [{ stop() {} }] }) },
  }
  const location = {
    host: '127.0.0.1',
    protocol: lan ? 'http:' : 'https:',
    hash: lan ? '#nw=' + token : '',
    pathname: '/',
    search: '',
  }
  const globals = {
    navigator,
    document,
    location,
    window,
    history: { replaceState() {} },
    WebSocket: WS,
    RTCPeerConnection: RTC,
  }
  t.after(() => n.destroy())
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const opened: string[] = [],
    closed: string[] = [],
    messages: unknown[] = []
  const n = new Network({
    open: (id) => opened.push(id),
    close: (id) => closed.push(id),
    message: (_, data) => messages.push(data),
  })
  const connect = async () => {
    await n.join()
    const channel = new Wire()
    rtc.at(-1)!.ondatachannel({ channel })
    channel.onopen()
    return channel
  }
  return { n, opened, closed, messages, sockets, connect, navigator, document, elements, window }
}
test('camera permissions granted after the tab is hidden stop immediately, audio stays disabled', async (t) => {
  const { n, navigator, document, elements } = simulation(t)
  let stopped = 0,
    audio: unknown
  navigator.mediaDevices.getUserMedia = async (options) => {
    audio = (options as { audio: boolean }).audio
    return {
      getTracks: () => [
        {
          stop() {
            stopped++
          },
        },
      ],
    }
  }
  await n.join()
  const request = elements.find((e) => e.textContent === '開啟相機掃碼')!.onclick()
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  await request
  assert.equal(audio, false)
  assert.equal(stopped, 1)
})
test('12 racers share one encoding per state and skip empty broadcasts', async (t) => {
  const { n, connect, opened } = simulation(t)
  const channels: Wire[] = []
  for (let i = 0; i < 11; i++) channels.push(await connect())
  let encoded = 0
  const msg = {
    toJSON() {
      encoded++
      return { state: 'A'.repeat(30000) }
    },
  }
  n.sendMany([], msg)
  n.sendMany(['unknown'], msg)
  assert.equal(encoded, 0)
  channels[3].bufferedAmount = 700000
  n.sendMany(opened, msg)
  assert.equal(encoded, 1)
  assert.deepEqual(
    channels.map((c) => c.sent.length),
    [1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1],
  )
  n.sendMany(opened, { state: '賽'.repeat(24000) })
  assert.equal(channels[0].sent.length, 1)
})
test('RTC accepts transient gaps and paused updates but releases a silent socket', async (t) => {
  const { connect, closed, opened, messages } = simulation(t)
  const wire = await connect()
  for (let i = 0; i < 20; i++) {
    t.mock.timers.tick(2100)
    wire.receive({ k: 'snap', paused: true })
  }
  assert.equal(messages.length, 20)
  t.mock.timers.tick(29000)
  assert.equal(closed.length, 0)
  t.mock.timers.tick(3300)
  assert.deepEqual(closed, opened)
  wire.receive({ k: 'ping' })
  assert.equal(messages.length, 20)
})
test('bursts are limited per connection and a congested peer cannot interrupt other seats', async (t) => {
  const { connect, closed, opened, messages } = simulation(t)
  const a = await connect(),
    b = await connect()
  for (let i = 0; i < 181; i++) a.receive({ k: 'input', seq: i })
  assert.deepEqual(closed, [opened[0]])
  b.receive({ k: 'ping' })
  assert.equal(messages.length, 181)
  b.receive({ invalid: '賽'.repeat(24000) })
  assert.deepEqual(closed, opened)
})
test('LAN resume gates input until authenticated and ignores late frames from the old socket', async (t) => {
  const { n, opened, closed, messages, sockets } = simulation(t, true)
  await n.join()
  const first = sockets[0]
  first.onopen()
  first.receive({ resume: token })
  first.onclose({ code: 1006 })
  t.mock.timers.tick(750)
  const second = sockets[1]
  second.onopen()
  n.send(opened[0], { k: 'input' })
  assert.equal(second.sent.length, 1)
  const request = JSON.parse(second.sent[0])
  assert.equal(request.resume, token)
  assert.match(request.attempt, /^[a-f0-9]{24}$/)
  second.receive({ resume: token })
  first.receive({ k: 'snap', frame: 1 })
  second.receive({ k: 'snap', frame: 2 })
  assert.deepEqual(messages, [{ k: 'snap', frame: 2 }])
  assert.equal(opened.length, 1)
  second.onclose({ code: 1006 })
  t.mock.timers.tick(29999)
  assert.equal(closed.length, 0)
  t.mock.timers.tick(1)
  assert.deepEqual(closed, opened)
})
test('an overlapping route change retries with one attempt, then uses the newly granted credential', async (t) => {
  const { n, opened, closed, sockets } = simulation(t, true)
  await n.join()
  const first = sockets[0]
  first.onopen()
  first.receive({ resume: token })
  first.onclose({ code: 1006 })
  for (let i = 1; i <= 3; i++) {
    t.mock.timers.tick(750)
    sockets[i].onopen()
    assert.equal(sockets[i].sent[0], sockets[1].sent[0])
    if (i < 3) sockets[i].onclose({ code: i === 1 ? 1013 : 1006 })
  }
  const newKey = 'da197b03-be00-495b-a9a8-e9f2537ec2ed'
  sockets[3].receive({ resume: newKey })
  sockets[3].onclose({ code: 1006 })
  t.mock.timers.tick(750)
  sockets[4].onopen()
  const request = JSON.parse(sockets[4].sent[0])
  assert.equal(request.resume, newKey)
  assert.notEqual(request.attempt, JSON.parse(sockets[1].sent[0]).attempt)
  assert.equal(opened.length, 1)
  assert.equal(closed.length, 0)
})
test('unexpected authentication messages never create a peer', async (t) => {
  const { n, sockets, opened } = simulation(t, true)
  await n.join()
  sockets[0].onopen()
  sockets[0].receive({ resume: 'invalid' })
  assert.deepEqual(opened, [])
})
test('returning to Wi-Fi reopens a stale connection even before the browser close callback', async (t) => {
  const { n, sockets, opened, closed, window } = simulation(t, true)
  await n.join()
  const first = sockets[0]
  first.onopen()
  first.receive({ resume: token })
  window.dispatchEvent(new Event('online'))
  t.mock.timers.tick(900)
  assert.equal(sockets.length, 1)
  t.mock.timers.tick(5000)
  window.dispatchEvent(new Event('online'))
  t.mock.timers.tick(750)
  assert.equal(sockets.length, 2)
  const second = sockets[1]
  second.onopen()
  first.onclose({ code: 1000 })
  second.receive({ resume: 'da197b03-be00-495b-a9a8-e9f2537ec2ed' })
  n.send(opened[0], { k: 'input' })
  assert.equal(second.sent.at(-1), '{"k":"input"}')
  assert.equal(closed.length, 0)
  n.destroy()
  window.dispatchEvent(new Event('online'))
  t.mock.timers.tick(30000)
  assert.equal(sockets.length, 2)
})
test('a reconnect attempt whose browser never acknowledges close is retried until the same deadline', async (t) => {
  const { n, sockets, opened, closed } = simulation(t, true)
  await n.join()
  sockets[0].onopen()
  sockets[0].receive({ resume: token })
  sockets[0].onclose({ code: 1006 })
  t.mock.timers.tick(750)
  t.mock.timers.tick(7000)
  t.mock.timers.tick(750)
  assert.equal(sockets.length, 3)
  t.mock.timers.tick(21500)
  assert.deepEqual(closed, opened)
})
