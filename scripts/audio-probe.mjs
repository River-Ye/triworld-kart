// Add passive taps, without replacing the original sources, gains or output.
export function observeAudio() {
  const state = (window.meter = { notes: [], mix: { peak: 0, samples: 0 } })
  const downstream = new WeakMap()
  const connect = AudioNode.prototype.connect
  function monitor(node, read, lifetime) {
    const a = node.context.createAnalyser()
    a.fftSize = 4096
    const samples = new Float32Array(a.fftSize)
    connect.call(node, a)
    const sample = () => {
      a.getFloatTimeDomainData(samples)
      let peak = 0
      for (const x of samples) peak = Math.max(peak, Math.abs(x))
      read(peak)
    }
    const id = setInterval(sample, 25)
    lifetime?.addEventListener(
      'ended',
      () => {
        sample()
        clearInterval(id)
        try {
          node.disconnect(a)
        } catch (e) {
          if (e.name !== 'InvalidAccessError') throw e // already disconnected by the game
        }
      },
      { once: true },
    )
  }
  AudioNode.prototype.connect = function (target, ...args) {
    const result = connect.call(this, target, ...args)
    downstream.set(this, target)
    if (target instanceof AudioDestinationNode) {
      monitor(this, (peak) => {
        state.mix.peak = Math.max(peak, state.mix.peak)
        state.mix.samples++
      })
    }
    return result
  }
  for (const proto of [OscillatorNode.prototype, AudioBufferSourceNode.prototype]) {
    const start = proto.start
    proto.start = function (...args) {
      const result = start.apply(this, args)
      const voice =
        this instanceof OscillatorNode
          ? this.type === 'triangle'
            ? 'engine'
            : Math.round(this.frequency.value)
          : this.loop
            ? 'music'
            : 'effect'
      const note = { voice, peak: 0, maxHz: 0, seconds: this.buffer?.duration }
      if (voice === 'music') note.offset = args[1] ?? 0
      state.notes.push(note)
      const output = downstream.get(this)
      monitor(
        output instanceof GainNode ? output : this,
        (peak) => {
          note.peak = Math.max(peak, note.peak)
          if (voice === 'engine' && peak > 0.002) note.maxHz = Math.max(note.maxHz, this.frequency.value)
        },
        this,
      )
      return result
    }
  }
}

export async function checkStartAudio(page) {
  await page.waitForFunction(
    () =>
      ['music', 510, 970].every((voice) =>
        window.meter.notes.some((n) => n.voice === voice && n.peak > 0.001),
      ) &&
      window.meter.mix.peak > 0.01 &&
      window.meter.mix.peak < 1,
    null,
    { timeout: 9000 },
  )
}
