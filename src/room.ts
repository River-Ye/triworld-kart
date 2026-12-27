import { isInt, parseInput, validDriver, type Driver } from './league'
import type { Input } from './sim'
export const clock = (last: number, now: number) => Math.max(0, Math.ceil(30 - (now - last) / 1000))
export const stalled = (last: number, now: number) => now - last > 1800
export class Grid {
  members = new Map<string, { seats: number[]; pad: boolean; last: number }>()
  values = new Map<number, { t: number; x: Input; useAt?: number }>()
  drivers: Driver[]
  constructor(public local: Driver[]) {
    this.drivers = local.slice()
  }
  take(peer: string, choices: unknown, pad?: number, restore?: number[]) {
    if (this.members.has(peer) || !Array.isArray(choices)) return null
    const taken = [...this.members.values()].flatMap((m) => m.seats)
    let seats: number[]
    if (pad !== undefined) {
      if (!isInt(pad, this.local.length - 1) || choices.length || taken.includes(pad)) return null
      seats = [pad]
    } else {
      if (!isInt(choices.length, 4, 1) || !choices.every((d) => validDriver(d) && !d.ai)) return null
      const ids = restore ?? choices.map((_, i) => this.drivers.length + i)
      if (
        ids.length !== choices.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !isInt(id, 11, this.local.length) || taken.includes(id))
      )
        return null
      seats = ids
      seats.forEach((s, i) => (this.drivers[s] = choices[i]))
    }
    this.members.set(peer, { seats, pad: pad !== undefined, last: -1 })
    return seats
  }
  feed(peer: string, inputs: unknown, seq: unknown, time: number) {
    const m = this.members.get(peer)
    if (
      !m ||
      !Number.isFinite(time) ||
      time < 0 ||
      !isInt(seq, Number.MAX_SAFE_INTEGER) ||
      seq <= m.last ||
      !Array.isArray(inputs) ||
      inputs.length !== m.seats.length
    )
      return
    // Validate every seat before updating any of them, including sparse arrays.
    const checked: Input[] = []
    for (let i = 0; i < inputs.length; i++) {
      const input = parseInput(inputs[i])
      if (!input) return
      checked.push(input)
    }
    m.last = seq
    for (let i = 0; i < m.seats.length; i++) {
      const seat = m.seats[i],
        x = checked[i],
        previous = this.values.get(seat)
      // Preserve one rising edge if a release arrives before the host simulates a tick.
      const useAt = x.use && !previous?.x.use ? time : previous?.useAt
      this.values.set(seat, { x, t: time, useAt })
    }
  }
  at(id: number, now: number) {
    const v = this.values.get(id)
    if (!v || now - v.t >= 450) return undefined
    const tap = v.useAt
    v.useAt = undefined
    if (!v.x.use && tap !== undefined && now - tap < 250) return { ...v.x, use: true }
    return v.x
  }
  remove(peer: string) {
    const m = this.members.get(peer)
    if (!m) return
    for (const id of m.seats) this.values.delete(id)
    this.members.delete(peer)
  }
  // Compact departed guests only before a race. During a cup seat numbers are immutable.
  compact() {
    const d = this.local.slice()
    this.members.forEach((m) => {
      if (!m.pad) m.seats = m.seats.map((i) => d.push(this.drivers[i]) - 1)
    })
    this.values.clear()
    this.drivers = d
  }
}
