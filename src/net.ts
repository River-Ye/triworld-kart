import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
if (typeof document !== 'undefined') void import('./net.css')

type Callbacks = {
  open: (peer: string) => void
  message: (peer: string, data: unknown) => void
  close: (peer: string) => void
}
type Link = { send: (raw: string) => void; close: () => void }
interface Lan {
  list(): Promise<string[]>
  invite(address: string): Promise<string>
  cancel(): void
  stop(): void
  send(id: string, raw: string): void
  drop(id: string): void
  onEvent(cb: (kind: string, id: string, raw: string) => void): () => void
}
declare global {
  interface Window {
    kartLAN?: Lan
  }
}
const MAX = 65536
const encoder = new TextEncoder()
const allowedSize = (raw: string) =>
  raw.length <= MAX && (raw.length * 3 <= MAX || encoder.encode(raw).length <= MAX)
const sessionKey = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('')
const ticket = () => {
  const key = location.hash.slice(4)
  return location.hash.startsWith('#nw=') && sessionKey.test(key) ? key : undefined
}
export function hasInvite() {
  return location.protocol === 'http:' && !!ticket()
}
function verifySDP(sdp: string) {
  const media = sdp.match(/^m=.*$/gm)
  if (
    sdp.length > 24576 ||
    !sdp.startsWith('v=0') ||
    media?.length !== 1 ||
    !media[0].startsWith('m=application ') ||
    !/^a=candidate:/m.test(sdp) ||
    sdp.split(/\r?\n/).some((line) => {
      if (!line.startsWith('a=candidate:')) return false
      const fields = line.split(/\s+/)
      return fields[6] !== 'typ' || fields[7] !== 'host'
    })
  )
    throw Error('請確認裝置允許區域網路連線，並重新產生配對碼。')
}
type Description = { type: 'offer' | 'answer'; sdp: string }
export function encodeSignal(nonce: string, desc: Description) {
  verifySDP(desc.sdp)
  const original = strToU8(desc.sdp)
  if (original.length > 24576) throw Error('連線資料過大。')
  const bytes = deflateSync(original)
  if (bytes.length > 5000) throw Error('連線資料過大，請關閉多餘的網路介面後重試。')
  const chunks = btoa(String.fromCharCode(...bytes)).match(/.{1,780}/g)!
  return chunks.map((text, i) => ['TK1', nonce, desc.type, i, chunks.length, text].join('.'))
}
export class SignalReader {
  private chunks = new Map<number, string>()
  private total = 0
  get progress() {
    return this.chunks.size + ' / ' + this.total
  }
  constructor(
    private type: Description['type'],
    private nonce?: string,
  ) {}
  read(source: string) {
    const match = /^TK1\.([a-f0-9]{24})\.(offer|answer)\.([0-8])\.([1-9])\.([A-Za-z0-9+/=]{1,780})$/.exec(
      source,
    )
    if (
      !match ||
      match[2] !== this.type ||
      (this.nonce && this.nonce !== match[1]) ||
      +match[3] >= +match[4] ||
      (this.total && this.total !== +match[4])
    )
      throw Error('配對碼不符，請確認這是對方的有效配對碼。')
    this.nonce = match[1]
    this.total = +match[4]
    const previous = this.chunks.get(+match[3])
    if (previous !== undefined && previous !== match[5]) throw Error('配對碼內容不一致，請重新掃描。')
    this.chunks.set(+match[3], match[5])
    if (this.chunks.size < this.total) return
    const encoded = Array.from({ length: this.total }, (_, i) => this.chunks.get(i)).join('')
    const bytes = Uint8Array.from(atob(encoded), (x) => x.charCodeAt(0))
    if (bytes.length > 5000) throw Error('連線資料過大。')
    const original = inflateSync(bytes, { out: new Uint8Array(24577) })
    if (original.length > 24576) throw Error('連線資料過大。')
    const sdp = strFromU8(original)
    verifySDP(sdp)
    return { nonce: this.nonce, description: { type: this.type, sdp } }
  }
}

function el<K extends keyof HTMLElementTagNameMap>(name: K, text = '', cls = '') {
  const node = document.createElement(name)
  node.textContent = text
  if (cls) node.className = 'nw-' + cls
  return node
}
function button(text: string, click: () => void, cls = 'action') {
  const b = el('button', text, cls)
  b.type = 'button'
  b.onclick = click
  return b
}
function afterICE(pc: RTCPeerConnection) {
  return new Promise<void>((resolve, reject) => {
    function done() {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange', done)
        resolve()
      }
    }
    const timer = window.setTimeout(() => reject(Error('找不到區網位址，請確認 Wi-Fi 及區網權限。')), 12000)
    pc.addEventListener('icegatheringstatechange', done)
    done()
  })
}
class Panel {
  private root = el('dialog', '', 'layer')
  private body = el('div', '', 'sheet')
  private cleanup = new Set<() => void>()
  status = el('div', '', 'notice')
  alive = true
  constructor() {
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.status.setAttribute('role', 'status')
    this.root.append(this.body)
    ;(document.fullscreenElement || document.body).append(this.root)
    this.root.showModal()
    this.root.addEventListener('cancel', () => this.close())
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.close()
      }
    }
    document.addEventListener('keydown', esc, true)
    this.onClose(() => document.removeEventListener('keydown', esc, true))
    for (const kind of ['click', 'pointerdown', 'pointerup', 'keydown'])
      this.root.addEventListener(kind, (e) => e.stopPropagation())
  }
  onClose(fn: () => void) {
    if (this.alive) this.cleanup.add(fn)
    else fn()
  }
  close() {
    if (!this.alive) return
    this.alive = false
    this.root.close()
    this.root.remove()
    this.cleanup.forEach((fn) => fn())
    this.cleanup.clear()
  }
  show(title: string, caption: string, ...content: HTMLElement[]) {
    if (!this.alive) return
    this.root.setAttribute('aria-label', title)
    this.status.textContent = ''
    const heading = el('div', '', 'head')
    const back = button('✕', () => this.close(), 'back')
    back.setAttribute('aria-label', '關閉配對')
    heading.append(el('h2', title), back)
    this.body.replaceChildren(heading, el('p', caption), ...content, this.status)
    this.body.scrollTop = 0
  }
  error(e: unknown) {
    this.status.textContent =
      e instanceof Error && e.name === 'Error' ? e.message : '配對失敗，請確認連線與權限後重新邀請。'
  }
  async qr(frames: string[]) {
    const box = el('div', '', 'code')
    const meta = el('div', '', 'caption')
    const urls = await Promise.all(
      frames.map((frame) => QRCode.toDataURL(frame, { width: 700, margin: 4, errorCorrectionLevel: 'M' })),
    )
    const img = el('img')
    img.alt = '遊戲配對 QR Code'
    img.draggable = false
    let index = 0
    const draw = () => {
      img.src = urls[index]
      meta.textContent =
        urls.length > 1 ? '輪播 ' + (index + 1) + ' / ' + urls.length + '　請保持鏡頭穩定' : ''
      index = (index + 1) % urls.length
    }
    draw()
    if (urls.length > 1) {
      const loop = setInterval(draw, 1200)
      this.onClose(() => clearInterval(loop))
    }
    box.append(img, meta)
    return box
  }
  scan(reader: SignalReader, received: (s: NonNullable<ReturnType<SignalReader['read']>>) => Promise<void>) {
    const box = el('div', '', 'scanner')
    const video = el('video')
    video.muted = true
    video.autoplay = true
    video.playsInline = true
    video.hidden = true
    const canvas = el('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    let camera: MediaStream | undefined,
      tick = 0,
      completed = false
    const halt = () => {
      clearTimeout(tick)
      camera?.getTracks().forEach((track) => track.stop())
      camera = undefined
      video.srcObject = null
      video.hidden = true
    }
    this.onClose(halt)
    const background = () => {
      if (document.hidden) halt()
    }
    document.addEventListener('visibilitychange', background)
    this.onClose(() => document.removeEventListener('visibilitychange', background))
    const read = (src: CanvasImageSource, w: number, h: number) => {
      if (!w || !h || completed || !this.alive) return
      const ratio = Math.min(1, 1400 / Math.max(w, h))
      canvas.width = Math.floor(w * ratio)
      canvas.height = Math.floor(h * ratio)
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height)
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const qr = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
      if (!qr) return false
      try {
        const answer = reader.read(qr.data)
        if (answer) {
          completed = true
          halt()
          box.remove()
          this.status.textContent = '配對中…'
          void received(answer).catch((e) => this.error(e))
        } else this.status.textContent = '已讀取 ' + reader.progress + '，請繼續掃描。'
      } catch (e) {
        this.error(e)
      }
      return true
    }
    const scan = button('開啟相機掃碼', async () => {
      halt()
      scan.disabled = true
      try {
        camera = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        })
        if (!this.alive || completed || document.hidden) {
          halt()
          return
        }
        video.hidden = false
        video.srcObject = camera
        await video.play()
        const capture = () => {
          if (!camera || completed) return
          if (video.readyState >= 2) read(video, video.videoWidth, video.videoHeight)
          if (!completed) tick = window.setTimeout(capture, 190)
        }
        capture()
      } catch {
        halt()
        this.status.textContent = '無法使用相機，請開放權限或改用 QR 截圖。'
      } finally {
        scan.disabled = false
      }
    })
    const input = el('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp'
    input.hidden = true
    input.multiple = true
    input.onchange = async () => {
      for (const file of Array.from(input.files || []).slice(0, 9)) {
        if (completed || !this.alive) break
        try {
          if (file.size > 12000000) throw Error()
          const image = await createImageBitmap(file)
          try {
            if (!read(image, image.width, image.height))
              this.status.textContent = '無法辨識，請使用清楚的 QR 截圖。'
          } finally {
            image.close()
          }
        } catch {
          this.status.textContent = '請選用小於 12 MB 的配對碼圖片。'
        }
      }
      input.value = ''
    }
    box.append(
      scan,
      button('讀取 QR 截圖', () => input.click(), 'secondary'),
      input,
      video,
    )
    return box
  }
}

export class Network {
  private links = new Map<string, Link>()
  private lan = window.kartLAN
  private panel?: Panel
  private off?: () => void
  private address = ''
  private destroyed = false
  constructor(private callbacks: Callbacks) {}
  private dialog() {
    this.panel?.close()
    this.panel = new Panel()
    return this.panel
  }
  private attach(id: string, link: Link) {
    if (this.destroyed) {
      link.close()
      return
    }
    this.links.set(id, link)
    this.callbacks.open(id)
  }
  private deliver(id: string, raw: string) {
    if (!this.links.has(id) || typeof raw !== 'string' || !allowedSize(raw)) return false
    let value
    try {
      value = JSON.parse(raw)
    } catch {
      return false
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    this.callbacks.message(id, value)
    return true
  }
  private end(id: string) {
    if (this.links.delete(id) && !this.destroyed) this.callbacks.close(id)
  }
  send(id: string, data: unknown) {
    const link = this.links.get(id)
    if (!link) return
    const raw = JSON.stringify(data)
    if (raw && allowedSize(raw)) this.write(id, link, raw)
  }
  sendMany(ids: Iterable<string>, data: unknown) {
    let raw: string | undefined
    for (const id of ids) {
      const link = this.links.get(id)
      if (!link) continue
      if (raw === undefined) {
        raw = JSON.stringify(data)
        if (!raw || !allowedSize(raw)) return
      }
      this.write(id, link, raw)
    }
  }
  private write(id: string, link: Link, raw: string) {
    try {
      link.send(raw)
    } catch {
      this.drop(id)
    }
  }
  drop(id: string) {
    const link = this.links.get(id)
    if (link) {
      this.end(id)
      link.close()
    }
  }
  destroy() {
    this.destroyed = true
    this.panel?.close()
    this.off?.()
    for (const link of this.links.values()) link.close()
    this.links.clear()
    if (this.off) this.lan?.stop()
  }
  async invite() {
    if (this.destroyed) return
    const dlg = this.dialog()
    if (!this.lan) {
      await this.webrtc(dlg, true)
      return
    }
    const selector = el('select')
    selector.setAttribute('aria-label', '分享遊戲的區網位址')
    const direct = button(
      'Mac 區網開房・單次掃碼',
      () => void this.openLAN(dlg, selector.value).catch((e) => dlg.error(e)),
    )
    direct.disabled = true
    dlg.show(
      '邀請玩家',
      '連上相同的 Wi-Fi。離線觸控可選 Mac 開房，使用感應轉向請選雙向掃碼。',
      selector,
      direct,
      button('雙向掃碼配對', () => void this.webrtc(dlg, true), 'secondary'),
    )
    try {
      const ips = this.address ? [this.address] : await this.lan.list()
      for (const ip of ips) selector.append(new Option(ip, ip))
      if (ips.length === 0) {
        selector.hidden = true
        direct.textContent = '請先連上私人 Wi-Fi'
      } else direct.disabled = false
    } catch (e) {
      dlg.error(e)
    }
  }
  async join() {
    if (this.destroyed) return
    const dlg = this.dialog()
    if (hasInvite()) {
      this.connectLAN(dlg)
      return
    }
    await this.webrtc(dlg, false)
  }
  private async openLAN(dlg: Panel, address: string) {
    const lan = this.lan!
    dlg.show('Mac 開房', '正在產生單次邀請…')
    if (!this.off)
      this.off = lan.onEvent((kind, id, raw) => {
        if (kind === 'open') {
          this.panel?.close()
          this.attach(id, { send: (msg) => lan.send(id, msg), close: () => lan.drop(id) })
        } else if (kind === 'message') this.deliver(id, raw)
        else if (kind === 'close') this.end(id)
      })
    dlg.onClose(() => lan.cancel())
    const url = await lan.invite(address)
    if (!dlg.alive) return
    this.address = address
    const link = el('input')
    link.readOnly = true
    link.value = url
    link.setAttribute('aria-label', '單次邀請網址')
    link.onclick = () => link.select()
    dlg.show(
      '掃碼加入 Mac',
      '用手機相機掃碼開啟。每人一碼，3 分鐘有效。僅限信任的 Wi-Fi，區網傳輸未加密。',
      await dlg.qr([url]),
      link,
    )
    const timer = setTimeout(() => dlg.show('邀請已到期', '請關閉視窗，再邀請一次。'), 180000)
    dlg.onClose(() => clearTimeout(timer))
  }
  private connectLAN(dlg: Panel) {
    const id = uid(),
      key = ticket()
    let resume = '',
      attempt = '',
      expiry = 0,
      authTimer = 0,
      lastReceived = 0,
      authenticated: WebSocket | undefined,
      retry = 0,
      ws: WebSocket | undefined,
      active = true,
      opened = false
    const cancel = () => {
      active = false
      clearTimeout(retry)
      clearTimeout(expiry)
      clearTimeout(authTimer)
      window.removeEventListener('online', routeChanged)
      ws?.close(1000)
    }
    dlg.onClose(() => {
      if (!opened) cancel()
    })
    dlg.show('正在加入房間', '請與 Mac 保持同一個 Wi-Fi 連線。')
    const disconnected = (current: WebSocket, code: number) => {
      if (!active || current !== ws) return
      clearTimeout(authTimer)
      ws = authenticated = undefined
      if (!opened) {
        dlg.show('無法加入', '邀請已失效或房間無法連線，請向房主索取新的 QR Code。')
        return
      }
      if ([1000, 1008, 1009].includes(code)) {
        cancel()
        this.end(id)
        return
      }
      if (!expiry) {
        attempt = uid()
        expiry = window.setTimeout(() => {
          cancel()
          this.end(id)
        }, 30000)
      }
      // 1013 means the old route still appears live. Retry within one deadline.
      retry = window.setTimeout(dial, 750)
    }
    const replaceStale = (current: WebSocket) => {
      // Don't wait for a TCP close event on a route the phone just lost.
      disconnected(current, 4001)
      if (current.readyState !== WebSocket.CLOSED) current.close(4001)
    }
    const routeChanged = () => {
      if (authenticated && Date.now() - lastReceived > 1800) replaceStale(authenticated)
    }
    const dial = () => {
      if (!active) return
      const current = new WebSocket('ws://' + location.host + '/play')
      ws = current
      authTimer = window.setTimeout(() => replaceStale(current), 7000)
      current.onopen = () => {
        if (active && current === ws)
          current.send(JSON.stringify(resume ? { resume, attempt } : { ticket: key }))
      }
      current.onmessage = (e) => {
        if (!active || current !== ws) return
        if (authenticated === current) {
          if (this.deliver(id, e.data)) lastReceived = Date.now()
          return
        }
        if (typeof e.data !== 'string' || e.data.length > 256) return
        let packet
        try {
          packet = JSON.parse(e.data)
        } catch {
          return
        }
        if (typeof packet?.resume !== 'string' || !sessionKey.test(packet.resume)) return
        clearTimeout(authTimer)
        clearTimeout(expiry)
        resume = packet.resume
        attempt = ''
        authenticated = current
        lastReceived = Date.now()
        expiry = 0
        if (!opened) {
          opened = true
          dlg.close()
          window.addEventListener('online', routeChanged)
          history.replaceState(null, '', location.pathname + location.search)
          this.attach(id, {
            send: (raw) => {
              if (authenticated?.readyState === WebSocket.OPEN && authenticated.bufferedAmount < 524288)
                authenticated.send(raw)
            },
            close: cancel,
          })
        }
      }
      current.onclose = (e) => disconnected(current, e.code)
    }
    dial()
  }
  private async webrtc(dlg: Panel, host: boolean) {
    if (!window.isSecureContext || !window.RTCPeerConnection) {
      dlg.show('請開啟安全網頁', '雙向配對需要 HTTPS 遊戲網頁或 Mac App。請另用 Mac 區網邀請加入觸控模式。')
      return
    }
    const pc = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' })
    const nonce = uid(),
      id = uid()
    let opened = false,
      idle = 0,
      lastPacket = 0
    const timeout = setTimeout(() => {
      if (!opened && dlg.alive) {
        dlg.close()
        this.dialog().show('邀請已到期', '請重新配對。')
      }
    }, 180000)
    dlg.onClose(() => {
      clearTimeout(timeout)
      if (!opened) pc.close()
    })
    const failed = () => {
      clearInterval(idle)
      pc.close()
      if (opened) this.end(id)
      else if (dlg.alive) {
        dlg.close()
        this.dialog().show('連線中斷', '請確認 Wi-Fi 允許裝置互連後重新配對。')
      }
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') failed()
    }
    let bound = false
    const bind = (channel: RTCDataChannel) => {
      if (channel.label !== 'kart' || bound) {
        channel.close()
        return
      }
      bound = true
      channel.onopen = () => {
        if (opened || !dlg.alive) {
          channel.close()
          return
        }
        opened = true
        dlg.close()
        // Regular lobby pings and paused snapshots count as activity.
        lastPacket = Date.now()
        idle = window.setInterval(() => {
          if (Date.now() - lastPacket >= 30000) failed()
        }, 2000)
        this.attach(id, {
          send: (raw) => {
            if (channel.readyState === 'open' && channel.bufferedAmount < 524288) channel.send(raw)
          },
          close: () => {
            clearInterval(idle)
            channel.close()
            pc.close()
          },
        })
      }
      let epoch = Date.now(),
        count = 0
      channel.onmessage = (e) => {
        if (Date.now() - epoch >= 1000) {
          epoch = Date.now()
          count = 0
        }
        if (typeof e.data !== 'string' || !allowedSize(e.data) || ++count > 180) {
          failed()
          return
        }
        if (this.deliver(id, e.data)) lastPacket = Date.now()
      }
      channel.onclose = failed
      channel.onerror = failed
    }
    async function makeCode(secret: string) {
      await afterICE(pc)
      const desc = pc.localDescription!
      return dlg.qr(encodeSignal(secret, { type: host ? 'offer' : 'answer', sdp: desc.sdp }))
    }
    try {
      if (host) {
        dlg.show('雙向配對', '正在建立邀請碼…')
        bind(pc.createDataChannel('kart'))
        await pc.setLocalDescription(await pc.createOffer())
        const qr = await makeCode(nonce)
        dlg.show(
          '1 / 2　顯示邀請碼',
          '請對方從遊戲內「加入」掃描。收到回覆碼後，點下方繼續。',
          qr,
          button('下一步・讀取回覆碼', () =>
            dlg.show(
              '2 / 2　掃描回覆碼',
              '請掃描對方手機上的回覆碼。',
              dlg.scan(new SignalReader('answer', nonce), async (signal) => {
                await pc.setRemoteDescription(signal.description)
              }),
            ),
          ),
        )
      } else {
        pc.ondatachannel = (e) => bind(e.channel)
        dlg.show(
          '1 / 2　掃描邀請碼',
          '與房主連上同一個 Wi-Fi，掃描遊戲內顯示的邀請碼。',
          dlg.scan(new SignalReader('offer'), async (signal) => {
            await pc.setRemoteDescription(signal.description)
            await pc.setLocalDescription(await pc.createAnswer())
            const qr = await makeCode(signal.nonce)
            dlg.show('2 / 2　等待房主掃碼', '將回覆碼給房主掃描，請保持此畫面，連線成功會自動關閉。', qr)
          }),
        )
      }
    } catch (e) {
      dlg.error(e)
    }
  }
}
