import { isInt } from './league'
import { step, type State, type Input, type ItemObserver } from './sim'

// All devices use the host's 60 Hz race clock. Windows are in simulation frames.
const spacing = { count: 30, go: 30, pickup: 6, use: 6, boost: 10, impact: 15, hit: 7, shield: 7 }
export type Cue = keyof typeof spacing
type Event = [frame: number, cue: Cue, seats: number]
const maxEvents = 48,
  maxAge = 30,
  allSeats = (1 << 12) - 1

/** Host or local race only. No sound state is stored in the simulation or save. */
export class RaceAudio {
  private events: Event[] = []
  private lastTouch = new Int32Array(12 * 12).fill(-60)
  private boost = new Float64Array(12)
  private race!: State

  private emit(cue: Cue, seats: number) {
    const frame = this.race.frame
    // One area attack may hit several seats, including multiple players on one device.
    for (let i = this.events.length - 1; i >= 0 && this.events[i][0] === frame; i--) {
      if (this.events[i][1] === cue) {
        this.events[i][2] |= seats
        return
      }
    }
    if (this.events.length >= maxEvents) this.events.shift()
    this.events.push([frame, cue, seats])
  }

  private item: ItemObserver = (kind, i, _item, j) => {
    const seats = (1 << i) | (j === undefined ? 0 : 1 << j)
    if (kind === 'box' || kind === 'refill') this.emit('pickup', seats)
    if (kind === 'use') this.emit('use', seats)
    if (kind === 'hit' || kind === 'swap') this.emit('hit', seats)
    if (kind === 'shield' || kind === 'blocked') this.emit('shield', seats)
  }

  // Simulation contacts are ordered pairs. Diagonal entries represent the track boundary.
  private contact = (a: number, b = a) => {
    const { frame, cars } = this.race
    const key = a * 12 + b
    const separated = frame - this.lastTouch[key] > 9
    this.lastTouch[key] = frame
    if (separated && Math.max(Math.abs(cars[a].speed), Math.abs(cars[b].speed)) >= 2)
      this.emit('impact', (1 << a) | (1 << b))
  }

  step(s: State, inputs: Input[]) {
    this.race = s
    const tick = Math.ceil(-s.time - 1e-8)
    for (let i = 0; i < s.cars.length; i++) this.boost[i] = s.cars[i].boost
    step(s, inputs, 1 / 60, this.contact, this.item, this.contact)
    if (tick > 0 && Math.ceil(-s.time - 1e-8) !== tick) this.emit(tick === 1 ? 'go' : 'count', allSeats)
    for (let i = 0; i < s.cars.length; i++) {
      const car = s.cars[i]
      if (car.boost > this.boost[i]) this.emit('boost', 1 << i)
    }
  }

  recent(frame: number): unknown {
    while (this.events.length && this.events[0][0] < frame - maxAge) this.events.shift()
    return this.events.slice()
  }
}

export function validHistory(events: unknown, frame: number): events is Event[] {
  if (!isInt(frame, 5200000) || !Array.isArray(events) || events.length > maxEvents) return false
  let prev = Math.max(1, frame - maxAge)
  for (const e of events) {
    if (
      !Array.isArray(e) ||
      e.length !== 3 ||
      !isInt(e[0], frame, prev) ||
      typeof e[1] !== 'string' ||
      !Object.hasOwn(spacing, e[1]) ||
      !isInt(e[2], allSeats, 1)
    )
      return false
    prev = e[0]
  }
  return true
}

/** A phone controller only receives the sounds of its own kart, always as seat zero. */
export function forPad(events: unknown, frame: number, seat: number): unknown {
  if (!isInt(seat, 11) || !validHistory(events, frame)) return []
  const result: Event[] = []
  for (const [at, cue, seats] of events) {
    if (seats & (1 << seat)) result.push([at, cue, 1])
  }
  return result
}

/** One per listening device and race. A snapshot covers all events through its frame. */
export class AudioCursor {
  private frame = -1
  private played = new Map<Cue, number>()
  read(events: unknown, frame: number, seats: number[]): Cue[] {
    if (!validHistory(events, frame) || frame <= this.frame) return []
    let mask = 0
    for (const seat of seats) {
      if (!isInt(seat, 11)) return []
      mask |= 1 << seat
    }
    const result: Cue[] = []
    for (const [at, cue, forSeats] of events) {
      if (at <= this.frame || !(mask & forSeats)) continue
      // Packet loss shifts delivery time. Apply spacing at the host event frame instead.
      if (at - (this.played.get(cue) ?? -60) < spacing[cue]) continue
      this.played.set(cue, at)
      if (!result.includes(cue)) result.push(cue)
    }
    this.frame = frame
    return result
  }
}
