const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { start, addresses } = require('../mac/server.cjs')
const WS = require('ws')

async function room(t, onIdle) {
  const root = mkdtempSync(join(__dirname, 'net-temp-'))
  writeFileSync(join(root, 'index.html'), 'game')
  writeFileSync(join(root, '.private.json'), 'test')
  writeFileSync(join(root, 'scripts.js.map'), 'test')
  const events = []
  const host = await start({ address: '127.0.0.1', root, emit: (...args) => events.push(args), onIdle })
  const url = host.invite()
  const origin = new URL(url).origin
  const socket = (from = origin) => new WS(origin.replace(/^http/, 'ws') + '/play', { origin: from })
  async function auth(msg) {
    const ws = socket()
    await once(ws, 'open')
    ws.send(JSON.stringify(msg))
    return ws
  }
  t.after(async () => {
    await host.stop()
    rmSync(root, { recursive: true, force: true })
  })
  return { host, origin, socket, auth, ticket: url.split('#nw=')[1], events }
}
test('cancel closes an idle listener and keeps it active only while a guest is present', async (t) => {
  let idle = 0
  const { host, auth, ticket, events } = await room(t, () => {
    idle++
  })
  const client = await auth({ ticket })
  await once(client, 'message')
  host.cancel()
  assert.equal(idle, 0)
  host.drop(events[0][1])
  assert.equal(idle, 1)
  host.invite()
  host.cancel()
  assert.equal(idle, 2)
})
test('only active private IPv4 interfaces are offered', () => {
  const entries = ['10.1.1.2', '192.168.1.10', '172.31.2.2', '172.32.1.1', '127.0.0.1', '203.0.113.1']
  assert.deepEqual(
    addresses({ en0: entries.map((address) => ({ family: 'IPv4', address, internal: false })) }),
    entries.slice(0, 3),
  )
})
test('room serves client only, denies unknown paths and foreign WebSocket origins', async (t) => {
  const { socket, origin } = await room(t)
  assert.equal(await (await fetch(origin)).text(), 'game')
  for (const path of ['/.private.json', '/scripts.js.map', '/assets/%2e%2e%2fmac/main.cjs']) {
    assert.equal((await fetch(origin + path)).status, 404)
  }
  assert.equal((await fetch(origin, { method: 'POST' })).status, 405)
  const ws = socket('https://example.org')
  assert.match((await new Promise((r) => ws.once('error', r))).message, /403/)
})
test('one use tickets, bidirectional game data, stable ID on reconnect, drop and stop', async (t) => {
  const { host, origin, ticket, auth, events } = await room(t)
  const first = await auth({ ticket })
  const hello = JSON.parse((await once(first, 'message'))[0].toString())
  assert.ok(hello.resume)
  const id = events[0][1]
  assert.deepEqual(events[0].slice(0, 2), ['open', id])
  const replay = await auth({ ticket })
  assert.equal((await once(replay, 'close'))[0], 1008)
  const payload = JSON.stringify({ state: 'a'.repeat(30000) })
  host.send(id, payload)
  assert.equal((await once(first, 'message'))[0].toString(), payload)
  first.send('{"control":1}')
  await new Promise((r) => setTimeout(r, 30))
  assert.deepEqual(events[1], ['message', id, '{"control":1}'])
  first.close()
  await once(first, 'close')
  const second = await auth({ resume: hello.resume })
  await once(second, 'message')
  assert.equal(events.length, 2)
  const ended = once(second, 'close')
  host.drop(id)
  await ended
  assert.deepEqual(events.at(-1).slice(0, 2), ['close', id])
  const rejected = await auth({ resume: hello.resume })
  assert.equal((await once(rejected, 'close'))[0], 1008)
  await host.stop()
  await assert.rejects(fetch(origin))
})
test('new invitation invalidates old one and invalid JSON does not reach the app', async (t) => {
  const { host, ticket, auth, events } = await room(t)
  const next = host.invite().split('#nw=')[1]
  const socket = await auth({ ticket })
  assert.equal((await once(socket, 'close'))[0], 1008)
  const valid = await auth({ ticket: next })
  await once(valid, 'message')
  valid.send('not json')
  assert.equal((await once(valid, 'close'))[0], 1008)
  assert.equal(
    events.some(([kind]) => kind === 'message'),
    false,
  )
})
test('twelve independent seats share the same server and each receive the race state', async (t) => {
  const { host, auth, events } = await room(t)
  const clients = []
  for (let i = 0; i < 12; i++) {
    const ticket = host.invite().split('#nw=')[1]
    const client = await auth({ ticket })
    await once(client, 'message')
    clients.push(client)
  }
  const ids = events.filter(([type]) => type === 'open').map(([, id]) => id)
  assert.equal(new Set(ids).size, 12)
  const state = JSON.stringify({ snapshot: 'a'.repeat(12000) })
  const received = clients.map((client) => once(client, 'message'))
  ids.forEach((id) => host.send(id, state))
  for (const [frame] of await Promise.all(received)) assert.equal(frame.toString(), state)
})
