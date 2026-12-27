import type { AudioFX } from './audio'
import { AudioCursor, validHistory } from './race-audio'
import { isInt } from './league'

// Controller-only phones have no game state. Accept the one assigned kart's
// speed and bounded cue history, never paths or user-supplied audio.
export class PadAudio {
  private round = 0
  private frame = -1
  private ended = false
  private cursor = new AudioCursor()
  constructor(private fx: Pick<AudioFX, 'drive' | 'cues' | 'stop' | 'coast' | 'beep'>) {}
  receive(m: Record<string, unknown>) {
    if (
      m.k !== 'audio' ||
      !isInt(m.round, Number.MAX_SAFE_INTEGER, 1) ||
      m.round < this.round ||
      !isInt(m.frame, 5200000) ||
      !isInt(m.speed, 80) ||
      !validHistory(m.audio, m.frame) ||
      typeof m.paused !== 'boolean' ||
      typeof m.done !== 'boolean'
    )
      return false
    if (m.round !== this.round) {
      this.cursor = new AudioCursor()
      this.round = m.round
      this.frame = -1
      this.ended = false
    }
    if (this.ended || m.frame < this.frame) return false
    this.frame = m.frame
    const cues = this.cursor.read(m.audio, m.frame, [0])
    if (m.paused && !m.done) this.fx.stop()
    else {
      this.fx.cues(cues)
      if (m.done) {
        this.ended = true
        this.fx.coast()
        this.fx.beep(950, 0.35)
      } else this.fx.drive(m.frame, m.speed)
    }
    return true
  }
}
