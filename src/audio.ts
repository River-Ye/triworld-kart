import type { Cue } from './race-audio'

const samples = {
  impact: new URL('./audio/impact.wav', import.meta.url),
  hit: new URL('./audio/hit.wav', import.meta.url),
  shield: new URL('./audio/shield.wav', import.meta.url),
  music: new URL('./audio/overdrive.mp3', import.meta.url),
}
type Clip = keyof typeof samples
type Setting = 'sound' | 'music'
const tones = { count: [510, 0.2], go: [970, 0.2], pickup: [750, 0.1], use: [625, 0.11], boost: [345, 0.2] }

function enabled(name: Setting) {
  try {
    return localStorage.getItem('kart.' + name) !== 'off'
  } catch {
    return true
  }
}

// XHR also reads bundled file: URLs in the sandboxed Mac renderer.
function load(url: URL): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('GET', url)
    request.responseType = 'arraybuffer'
    request.onload = () => {
      if (
        (request.status === 200 || (url.protocol === 'file:' && request.status === 0)) &&
        request.response?.byteLength
      )
        resolve(request.response)
      else reject()
    }
    request.onerror = request.onabort = request.ontimeout = () => reject()
    request.timeout = 20000
    request.send()
  })
}

class Mixer {
  private ctx = new AudioContext({ latencyHint: 'interactive' })
  private output = this.ctx.createGain()
  private motor = this.ctx.createOscillator()
  private throttle = this.ctx.createGain()
  private voices = new Set<AudioScheduledSourceNode>()
  private clips: Partial<Record<Clip, AudioBuffer>> = {}
  private loop?: { source: AudioBufferSourceNode; gain: GainNode }
  private duck = this.ctx.createGain()
  constructor() {
    const ctx = this.ctx
    this.output.connect(ctx.destination)
    this.duck.connect(this.output)
    this.motor.type = 'triangle'
    this.throttle.gain.value = 0
    this.motor.connect(this.throttle).connect(this.output)
    this.motor.start()
    for (const name of Object.keys(samples) as Clip[]) {
      void load(samples[name])
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => {
          this.clips[name] = buffer
        })
        .catch(() => console.warn('無法載入遊戲音訊', name))
    }
  }
  resume() {
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
  }
  engine(speed: number) {
    const now = this.ctx.currentTime
    this.motor.frequency.setTargetAtTime(40 + Math.min(80, Math.abs(speed)) * 3, now, 0.06)
    this.throttle.gain.setTargetAtTime(speed ? 0.038 : 0, now, speed ? 0.06 : 0.012)
  }
  music(frame: number | undefined) {
    const ctx = this.ctx,
      now = ctx.currentTime,
      buffer = this.clips.music
    if (frame === undefined) {
      if (this.loop) {
        this.loop.gain.gain.setTargetAtTime(0, now, 0.015)
        this.loop.source.stop(now + 0.1)
        this.loop = undefined
      }
    } else if (!this.loop && buffer) {
      const source = ctx.createBufferSource(),
        gain = ctx.createGain()
      source.buffer = buffer
      source.loop = true
      gain.gain.value = 0
      gain.gain.setTargetAtTime(0.145, now, 0.09)
      source.connect(gain).connect(this.duck)
      // Late downloads, unmute and resuming all join the current race beat.
      source.start(now, (frame / 60) % buffer.duration)
      this.loop = { source, gain }
    }
  }
  private play(source: AudioScheduledSourceNode, level: number, duration?: number) {
    if (this.voices.size >= 10 || this.ctx.state !== 'running') return
    const gain = this.ctx.createGain(),
      now = this.ctx.currentTime
    gain.gain.value = level
    if (duration) gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    this.voices.add(source)
    source.onended = () => this.voices.delete(source)
    source.connect(gain).connect(this.output)
    source.start()
    if (duration) source.stop(now + duration)
  }
  beep(hz: number, duration: number) {
    const tone = this.ctx.createOscillator()
    tone.frequency.value = hz
    this.play(tone, 0.082, duration)
  }
  cue(cue: Cue) {
    if (cue === 'hit' || cue === 'shield' || cue === 'impact') {
      const buffer = this.clips[cue]
      if (!buffer) return this.beep(cue === 'hit' ? 235 : cue === 'shield' ? 1200 : 100, 0.18)
      const source = this.ctx.createBufferSource()
      source.buffer = buffer
      this.play(source, cue === 'shield' ? 0.82 : cue === 'hit' ? 0.33 : 0.3)
      const now = this.ctx.currentTime
      this.duck.gain.cancelScheduledValues(now)
      this.duck.gain.setTargetAtTime(0.48, now, 0.008)
      this.duck.gain.setTargetAtTime(1, now + 0.13, 0.1)
    } else {
      const [hz, duration] = tones[cue]
      this.beep(hz, duration)
    }
  }
  hush() {
    this.engine(0)
    for (const voice of this.voices) voice.stop()
    this.voices.clear()
  }
}

// Create and resume audio only in response to a local gesture. A remote race
// message cannot start an AudioContext or change another player's preferences.
export class AudioFX {
  sound = enabled('sound')
  music = enabled('music')
  private mixer?: Mixer
  start() {
    if (!window.AudioContext || document.hidden) return
    try {
      this.mixer ??= new Mixer()
      this.mixer.resume()
    } catch {
      /* Audio availability never gates race controls. */
    }
  }
  toggle(name: Setting) {
    this[name] = !this[name]
    if (!this.sound) this.mixer?.hush()
    if (!this.music) this.mixer?.music(undefined)
    try {
      localStorage.setItem('kart.' + name, this[name] ? 'on' : 'off')
    } catch {
      /* Session only. */
    }
  }
  beep(hz: number, duration: number) {
    if (this.sound && !document.hidden) this.mixer?.beep(hz, duration)
  }
  cues(events: Cue[]) {
    if (this.sound && !document.hidden) for (const cue of events) this.mixer?.cue(cue)
  }
  drive(frame: number, speed: number) {
    if (document.hidden) return
    this.mixer?.engine(this.sound ? speed : 0)
    this.mixer?.music(this.music ? frame : undefined)
  }
  // Leave short effects (including the final hit in survival) ringing out.
  coast() {
    this.mixer?.engine(0)
    this.mixer?.music(undefined)
  }
  stop() {
    this.mixer?.music(undefined)
    this.mixer?.hush()
  }
}
