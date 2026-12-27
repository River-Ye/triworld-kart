// One room, on a single trusted LAN interface. Never serve app data or source.
const http = require('node:http')
const { networkInterfaces } = require('node:os')
const { randomUUID } = require('node:crypto')
const { extname, join } = require('node:path')
const { createReadStream, stat } = require('node:fs')
const { WebSocketServer, WebSocket } = require('ws')

function addresses(interfaces = networkInterfaces()) {
  const list = Object.entries(interfaces).filter(([name]) => !/^utun|^bridge|^vmnet|^vnic/.test(name))
  return [
    ...new Set(
      list
        .flatMap(([, values]) => values || [])
        .filter(
          (v) =>
            !v.internal &&
            v.family === 'IPv4' &&
            /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v.address),
        )
        .map((v) => v.address),
    ),
  ]
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
}
function serve(root, req, res) {
  const reject = (code) => {
    res.writeHead(code)
    res.end()
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return reject(405)
  let name
  try {
    name = decodeURIComponent(req.url.split('?')[0])
  } catch {
    return reject(400)
  }
  if (name === '/') name = '/index.html'
  if (
    !name.startsWith('/') ||
    name.includes('\\') ||
    name.includes('\0') ||
    name.split('/').some((segment) => segment.startsWith('.'))
  )
    return reject(404)
  const type = types[extname(name).toLowerCase()]
  if (!type) return reject(404)
  const file = join(root, name)
  stat(file, (error, info) => {
    if (error || !info.isFile()) return reject(404)
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=()',
    })
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(file)
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  })
}
async function start({ address, root, emit, onIdle }) {
  let authority,
    ticket = '',
    expires = 0,
    stopped = false
  const sessions = new Map()
  function checkIdle() {
    if (!stopped && sessions.size === 0 && (!ticket || Date.now() >= expires)) onIdle?.()
  }
  const web = http.createServer((req, res) => {
    if (req.headers.host !== authority) {
      res.writeHead(403)
      res.end()
      return
    }
    serve(root, req, res)
  })
  web.maxConnections = 96
  const hub = new WebSocketServer({ noServer: true, maxPayload: 65536, perMessageDeflate: false })
  web.on('upgrade', (req, conn, head) => {
    const reject = () => conn.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    if (
      stopped ||
      req.url !== '/play' ||
      req.headers.host !== authority ||
      req.headers.origin !== 'http://' + authority ||
      hub.clients.size >= 40
    )
      return reject()
    hub.handleUpgrade(req, conn, head, accept)
  })
  function drop(id) {
    const session = sessions.get(id)
    if (!session) return
    sessions.delete(id)
    clearTimeout(session.timer)
    session.socket?.close(1000, 'leave')
    if (!stopped) emit('close', id)
    checkIdle()
  }
  function accept(socket) {
    let player,
      last = Date.now(),
      count = 0
    const timeout = setTimeout(() => socket.close(1008), 5000)
    socket.alive = true
    socket.on('pong', () => {
      socket.alive = true
    })
    socket.on('error', () => socket.terminate())
    socket.on('close', (code) => {
      clearTimeout(timeout)
      if (player?.socket !== socket || !sessions.has(player.id)) return
      player.socket = null
      if (code === 1000 || code === 1008 || code === 1009) return drop(player.id)
      player.until = Date.now() + 30000
      player.timer = setTimeout(() => drop(player.id), 30000)
    })
    socket.on('message', (bytes, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (Date.now() - last > 1000) {
        last = Date.now()
        count = 0
      }
      if (binary || ++count > 180 || (!player && bytes.length > 256)) return socket.close(1008)
      const raw = bytes.toString()
      let value
      try {
        value = JSON.parse(raw)
      } catch {
        return socket.close(1008)
      }
      if (player) {
        if (player.socket === socket) {
          // The browser only forwards controls after it receives the new credential.
          player.pending = undefined
          emit('message', player.id, raw)
        }
        return
      }
      if (value?.resume) {
        const { resume, attempt } = value
        if (
          typeof resume !== 'string' ||
          (attempt !== undefined && (typeof attempt !== 'string' || !/^[a-f0-9]{24}$/.test(attempt)))
        )
          return socket.close(1008)
        const now = Date.now()
        const candidate = [...sessions.values()].find(
          (s) =>
            s.resume === resume ||
            (s.pending?.key === resume && s.pending.attempt === attempt && now < s.pending.until),
        )
        if (!candidate) return socket.close(1008)
        // A roaming phone may reconnect before the old transport misses a ping.
        // Never displace it. The browser retries 1013 within the original window.
        if (candidate.socket) return socket.close(1013)
        if (now >= candidate.until) return socket.close(1008)
        player = candidate
        clearTimeout(player.timer)
        // If the reply is lost, only this exact in-flight request may retry.
        // An unconfirmed retry cannot extend the old key's original deadline.
        if (resume === player.resume)
          player.pending = attempt ? { key: resume, attempt, until: player.until } : undefined
        player.resume = randomUUID()
        player.socket = socket
      } else {
        if (!ticket || value?.ticket !== ticket || Date.now() >= expires || sessions.size >= 16)
          return socket.close(1008)
        ticket = ''
        player = { id: randomUUID(), resume: randomUUID(), socket }
        sessions.set(player.id, player)
      }
      clearTimeout(timeout)
      socket.send(JSON.stringify({ resume: player.resume }))
      if (!value?.resume) emit('open', player.id)
    })
  }
  await new Promise((resolve, reject) => {
    web.once('error', reject)
    web.listen(0, address, () => {
      authority = address + ':' + web.address().port
      resolve()
    })
  })
  const beat = setInterval(() => {
    checkIdle()
    for (const ws of hub.clients) {
      if (!ws.alive) {
        ws.terminate()
        continue
      }
      ws.alive = false
      if (ws.readyState === WebSocket.OPEN) ws.ping()
    }
  }, 4000)
  return {
    address,
    invite: () => {
      ticket = randomUUID()
      expires = Date.now() + 180000
      return 'http://' + authority + '/#nw=' + ticket
    },
    cancel: () => {
      ticket = ''
      checkIdle()
    },
    send: (id, raw) => {
      const ws = sessions.get(id)?.socket
      if (
        ws?.readyState === WebSocket.OPEN &&
        ws.bufferedAmount < 524288 &&
        typeof raw === 'string' &&
        Buffer.byteLength(raw) <= 65536
      )
        ws.send(raw)
    },
    drop,
    async stop() {
      if (stopped) return
      stopped = true
      clearInterval(beat)
      for (const player of sessions.values()) clearTimeout(player.timer)
      sessions.clear()
      for (const ws of hub.clients) ws.terminate()
      hub.close()
      await new Promise((resolve) => {
        web.close(resolve)
        web.closeAllConnections()
      })
    },
  }
}
module.exports = { start, addresses }
