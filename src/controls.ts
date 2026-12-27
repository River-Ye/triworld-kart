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
  constructor() {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return
      if (layouts.some((row) => row.includes(e.code))) {
        e.preventDefault()
        this.keys.add(e.code)
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.clear())
    document.addEventListener('visibilitychange', () => {
      this.clear()
      this.stamp = -Infinity
      this.raw = this.base
    })
    window.addEventListener('pointerdown', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-press]')
      if (!btn || !this.enabled) return
      e.preventDefault()
      btn.setPointerCapture(e.pointerId)
      this.pressed.set(e.pointerId, btn.dataset.press!)
      btn.classList.add('held')
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      document.addEventListener(type, (e) => {
        this.pressed.delete((e as PointerEvent).pointerId)
        ;(e.target as HTMLElement).closest?.('[data-press]')?.classList.remove('held')
      })
  }
  clear() {
    this.keys.clear()
    this.pressed.clear()
    document.querySelectorAll('.held').forEach((el) => el.classList.remove('held'))
  }
  private measure = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null || !Number.isFinite(e.gamma) || !Number.isFinite(e.beta)) return
    const a = screen.orientation?.angle ?? (window as Window & { orientation?: number }).orientation ?? 0
    const v = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : Math.abs(a) === 180 ? -e.gamma : e.gamma
    if (a !== this.orientation || !Number.isFinite(this.stamp)) this.base = v
    this.raw = v
    this.orientation = a
    this.stamp = performance.now()
  }
  async motion() {
    if (this.tilt) {
      this.stop()
      return '已切回觸控'
    }
    try {
      if (!window.isSecureContext || !window.DeviceOrientationEvent) throw Error()
      const permission = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      if (permission.requestPermission && (await permission.requestPermission()) !== 'granted') throw Error()
      window.addEventListener('deviceorientation', this.measure)
      await new Promise((r) => setTimeout(r, 750))
      if (!Number.isFinite(this.stamp)) throw Error()
      this.base = this.raw
      this.tilt = true
      return '已校正。左右傾斜轉向，再按一次關閉。'
    } catch {
      this.stop()
      return '無法啟用感應，請使用觸控，或從 HTTPS 網頁授權。'
    }
  }
  stop() {
    window.removeEventListener('deviceorientation', this.measure)
    this.tilt = false
    this.stamp = -Infinity
  }
  read(i: number): Input {
    const row = layouts[i],
      down = (k: number) =>
        this.keys.has(row[k]) || (i === 0 && this.keys.has(layouts[1][k]) && this.count === 1)
    const pad = navigator.getGamepads?.()[this.pads[i]]
    const btn = (k: number) => !!pad?.buttons[k]?.pressed
    const touch = (k: string) => i === 0 && [...this.pressed.values()].includes(k)
    const steer =
      (down(1) || touch('right') || btn(15) ? 1 : 0) - (down(0) || touch('left') || btn(14) ? 1 : 0)
    const stick = pad?.axes[0] ?? 0
    const gyro =
      i === 0 && this.tilt && Number.isFinite(this.stamp)
        ? Math.min(1, Math.max(-1, (this.raw - this.base) / 24))
        : 0
    const brake = down(3) || btn(1) || btn(6) || touch('brake')
    return {
      turn: steer || (Math.abs(stick) > 0.13 ? stick : Math.abs(gyro) > 0.08 ? gyro : 0),
      gas: !brake && (down(2) || btn(0) || btn(7) || touch('gas') || (i === 0 && this.auto)),
      brake,
      drift: down(4) || btn(4) || touch('drift') || (i === 0 && this.keys.has('ShiftLeft')),
      use: down(5) || btn(5) || btn(2) || touch('use'),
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
