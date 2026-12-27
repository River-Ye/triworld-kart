import type { Input } from './sim'
const layouts = [
  ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ShiftRight', 'Space', 'Enter'],
  ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyQ', 'KeyE', 'KeyZ'],
  ['KeyJ', 'KeyL', 'KeyI', 'KeyK', 'KeyU', 'KeyO', 'KeyM'],
  ['KeyF', 'KeyH', 'KeyT', 'KeyG', 'KeyR', 'KeyY', 'KeyV'],
]
export const guides = [
  '← → ↑ ↓　右 Shift / 空白 / Enter',
  'A D W S　Q / E / Z',
  'J L I K　U / O / M',
  'F H T G　R / Y / V',
]
export const empty = (): Input => ({
  turn: 0,
  gas: false,
  brake: false,
  drift: false,
  use: false,
  reset: false,
})
export const touchDevice = () => matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
const drivingKeys = new Set([...layouts.flat(), 'ShiftLeft'])
const motionTTL = 2000
export class Controls {
  keys = new Set<string>()
  pressed = new Map<number, string>()
  enabled = false
  auto = touchDevice()
  tilt = false
  private base = 0
  private raw = 0
  private stamp = -Infinity
  private orientation = 0
  private calibration = 0
  private retryPadsAt = 0
  private focused = true
  private targets = new Map<number, HTMLElement>()
  // A quick item tap can start and finish between physics ticks or input packets.
  private pendingUse = new Map<number, number>()
  private unreadTouches = new Set<number>()
  constructor() {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return
      if (drivingKeys.has(e.code)) {
        e.preventDefault()
        if (!e.repeat && !this.keys.has(e.code)) {
          const seat = layouts.findIndex((row) => row[5] === e.code)
          if (seat >= 0 && (seat < this.count || (this.count === 1 && seat === 1)))
            this.pendingUse.set(this.count === 1 ? 0 : seat, performance.now())
        }
        this.keys.add(e.code)
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => {
      this.focused = false
      this.clear()
    })
    window.addEventListener('focus', () => {
      this.focused = true
    })
    document.addEventListener('visibilitychange', () => this.clear())
    window.addEventListener('pointerdown', (e) => {
      const btn = (e.target as HTMLElement)?.closest?.<HTMLElement>('[data-press]')
      if (!btn || !this.enabled) return
      e.preventDefault()
      try {
        btn.setPointerCapture(e.pointerId)
      } catch {
        return
      }
      this.targets.set(e.pointerId, btn)
      this.pressed.set(e.pointerId, btn.dataset.press!)
      if (btn.dataset.press === 'use') this.unreadTouches.add(e.pointerId)
      btn.classList.add('held')
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      document.addEventListener(type, (e) => {
        const id = (e as PointerEvent).pointerId
        const held = this.targets.get(id)
        if (!held) return
        if (this.unreadTouches.delete(id) && type === 'pointerup') this.pendingUse.set(0, performance.now())
        this.targets.delete(id)
        this.pressed.delete(id)
        for (const target of this.targets.values()) if (target === held) return
        held.classList.remove('held')
      })
  }
  clear() {
    this.pendingUse.clear()
    this.unreadTouches.clear()
    this.keys.clear()
    this.pressed.clear()
    for (const el of this.targets.values()) el.classList.remove('held')
    this.targets.clear()
    this.stamp = -Infinity
  }
  private measure = (e: DeviceOrientationEvent) => {
    if (
      document.hidden ||
      !this.focused ||
      e.gamma == null ||
      e.beta == null ||
      !Number.isFinite(e.gamma) ||
      !Number.isFinite(e.beta)
    ) {
      this.stamp = -Infinity
      return
    }
    const now = performance.now()
    const a = screen.orientation?.angle ?? (window as Window & { orientation?: number }).orientation ?? 0
    const v = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : Math.abs(a) === 180 ? -e.gamma : e.gamma
    if (a !== this.orientation || now - this.stamp > motionTTL) this.base = v
    this.raw = v
    this.orientation = a
    this.stamp = now
  }
  async motion() {
    if (this.tilt) {
      this.stop()
      return '已切回觸控'
    }
    this.stop()
    const token = this.calibration
    try {
      if (!window.isSecureContext || !window.DeviceOrientationEvent) throw Error()
      const permission = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      if (permission.requestPermission && (await permission.requestPermission()) !== 'granted') throw Error()
      if (token !== this.calibration) return '已取消感應校正。'
      window.addEventListener('deviceorientation', this.measure)
      await new Promise((r) => setTimeout(r, 750))
      if (token !== this.calibration) return '已取消感應校正。'
      if (!Number.isFinite(this.stamp)) throw Error()
      this.base = this.raw
      this.tilt = true
      return '已校正。左右傾斜轉向，再按一次關閉。'
    } catch {
      if (token === this.calibration) this.stop()
      return '無法啟用感應，請使用觸控，或從 HTTPS 網頁授權。'
    }
  }
  stop() {
    this.calibration++
    window.removeEventListener('deviceorientation', this.measure)
    this.tilt = false
    this.stamp = -Infinity
  }
  read(i: number): Input {
    if (!this.enabled || !this.focused || document.hidden || !layouts[i]) return empty()
    const row = layouts[i],
      down = (k: number) =>
        this.keys.has(row[k]) || (i === 0 && this.keys.has(layouts[1][k]) && this.count === 1)
    let pad: Gamepad | null | undefined
    if (performance.now() >= this.retryPadsAt) {
      try {
        const devices = navigator.getGamepads?.()
        pad = devices?.[this.pads[i]]
        // Solo mode has no assignment screen. Browsers can leave unplugged slots empty.
        if (this.count === 1 && i === 0 && (!pad || !pad.connected)) pad = devices?.find((d) => d?.connected)
      } catch {
        // Embedded browsers may block getGamepads. Avoid throwing on every frame.
        this.retryPadsAt = performance.now() + 1000
      }
    }
    if (pad?.connected === false) pad = null
    const btn = (k: number) => !!pad?.buttons[k]?.pressed
    const touch = (k: string) => {
      if (i === 0 && this.pressed.size) for (const v of this.pressed.values()) if (v === k) return true
      return false
    }
    const steer =
      (down(1) || touch('right') || btn(15) ? 1 : 0) - (down(0) || touch('left') || btn(14) ? 1 : 0)
    const axis = pad?.axes[0] ?? 0
    const stick = Number.isFinite(axis) ? Math.min(1, Math.max(-1, axis)) : 0
    const gyro =
      i === 0 && this.tilt && performance.now() - this.stamp <= motionTTL
        ? Math.min(1, Math.max(-1, (((this.raw - this.base + 540) % 360) - 180) / 24))
        : 0
    if (i === 0) this.unreadTouches.clear()
    const tap = this.pendingUse.get(i)
    this.pendingUse.delete(i)
    // Expire unsampled taps if a paired phone took control of this seat.
    const useTap = tap !== undefined && performance.now() - tap < 250
    const brake = down(3) || btn(1) || btn(6) || touch('brake')
    return {
      turn: steer || (Math.abs(stick) > 0.13 ? stick : Math.abs(gyro) > 0.08 ? gyro : 0),
      gas: !brake && (down(2) || btn(0) || btn(7) || touch('gas') || (i === 0 && this.auto)),
      brake,
      drift: down(4) || btn(4) || touch('drift') || (i === 0 && this.keys.has('ShiftLeft')),
      use: useTap || down(5) || btn(5) || btn(2) || touch('use'),
      reset: down(6) || btn(3) || touch('reset'),
    }
  }
  count = 1
  pads = [0, 1, 2, 3]
}

// Short procedural effects only. The engine follows the local player's throttle.
export class AudioFX {
  enabled = true
  private ctx?: AudioContext
  private motor?: OscillatorNode
  private gain?: GainNode
  start() {
    if (!this.enabled || !window.AudioContext) return
    const ctx = (this.ctx ??= new AudioContext())
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    if (!this.motor) {
      this.motor = ctx.createOscillator()
      this.motor.type = 'triangle'
      this.gain = ctx.createGain()
      this.gain.gain.value = 0
      this.motor.connect(this.gain).connect(ctx.destination)
      this.motor.start()
    }
  }
  engine(speed = 0) {
    if (!this.ctx || !this.gain || !this.motor) return
    const now = this.ctx.currentTime
    this.motor.frequency.setTargetAtTime(40 + Math.abs(speed) * 3, now, 0.08)
    this.gain.gain.setTargetAtTime(this.enabled && speed ? 0.038 : 0, now, 0.06)
  }
  beep(hz = 570, dur = 0.065) {
    if (!this.enabled || !this.ctx) return
    const c = this.ctx,
      o = c.createOscillator(),
      g = c.createGain()
    o.frequency.value = hz
    o.type = 'sine'
    g.gain.value = 0.082
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur)
    o.connect(g).connect(c.destination)
    o.start()
    o.stop(c.currentTime + dur)
  }
}
