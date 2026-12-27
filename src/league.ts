import type { Config, Input, Mode, State } from './sim'

export type Driver = Config['drivers'][number]
export const modes: Record<Mode, string> = {
  item: '經典道具賽',
  race: '技術競速',
  party: '瘋狂派對',
  team: '團隊競賽',
  battle: '計時積分戰',
  survival: '生存淘汰戰',
  time: '個人計時',
}
export const arena = (m: Mode) => m === 'battle' || m === 'survival'
export const worlds = ['台灣環島', '天空群島', '星際快遞']
export const styles = ['均衡', '極速', '加速', '靈活', '甩尾']
export const skins = ['原廠車身', '限定塗裝', '冠軍造型', '星光特效']
export function series(n: number) {
  const remaining = [0, 10, 20]
  return Array.from({ length: 30 / n }, (_, i) => {
    const order = n === 3 ? [0, 1, 2] : [0, 1, 2, 0, 1]
    return order.map((w) => remaining[(w + i) % 3]++)
  })
}
export function teamTotal(scores: number[]) {
  const total = [0, 0]
  scores.forEach((v, i) => (total[i % 2] += v))
  return total
}
export const points = [15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
export const isInt = (n: unknown, max: number, min = 0): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
export const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)
function numeric(v: unknown, limit: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit
}
export function validDriver(d: unknown): d is Driver {
  return (
    record(d) &&
    isInt(d.id, 29) &&
    isInt(d.style, 4) &&
    typeof d.ai === 'boolean' &&
    (d.skin === undefined || isInt(d.skin, 3)) &&
    Object.keys(d).every((k) => ['id', 'style', 'skin', 'ai'].includes(k))
  )
}
export function parseInput(v: unknown): Input | null {
  if (!record(v) || !numeric(v.turn, 1)) return null
  const { turn, gas, brake, drift, use, reset } = v
  if (
    typeof gas !== 'boolean' ||
    typeof brake !== 'boolean' ||
    typeof drift !== 'boolean' ||
    typeof use !== 'boolean' ||
    typeof reset !== 'boolean'
  )
    return null
  return { turn, gas, brake, drift, use, reset }
}
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('')
export type Cup = {
  key: string
  stages: number[]
  index: number
  mode: Mode
  laps: number
  drivers: Driver[]
  points: number[]
}
export function makeCup(stages: number[], mode: Mode, laps: number, drivers: Driver[]): Cup {
  return { key: uid(), stages, index: 0, mode, laps, drivers, points: drivers.map(() => 0) }
}
export function validateCup(c: unknown): c is Cup {
  if (
    !record(c) ||
    typeof c.key !== 'string' ||
    !/^[a-f0-9]{24}$/.test(c.key) ||
    typeof c.mode !== 'string' ||
    !Object.hasOwn(modes, c.mode) ||
    !isInt(c.laps, 5, 1)
  )
    return false
  const { stages, index, points, drivers } = c
  return (
    Object.keys(c).length === 7 &&
    Array.isArray(stages) &&
    isInt(stages.length, 30, 1) &&
    isInt(index, stages.length) &&
    stages.every((t) => (arena(c.mode as Mode) ? isInt(t, 32, 30) : isInt(t, 29))) &&
    Array.isArray(drivers) &&
    isInt(drivers.length, 12, 1) &&
    drivers.every(validDriver) &&
    Array.isArray(points) &&
    points.length === drivers.length &&
    points.every((p) => isInt(p, index * 15))
  )
}
export function finishStage(c: Cup, order: number[], round: number): Cup {
  if (
    c.index !== round ||
    round >= c.stages.length ||
    order.length !== c.points.length ||
    new Set(order).size !== order.length ||
    !order.every((i) => isInt(i, order.length - 1))
  )
    return c
  return { ...c, index: round + 1, points: c.points.map((p, i) => p + points[order.indexOf(i)]) }
}
export function validState(v: unknown, c: Cup): v is State {
  if (
    !record(v) ||
    !record(v.config) ||
    v.config.track !== c.stages[c.index] ||
    v.config.mode !== c.mode ||
    v.config.laps !== c.laps ||
    JSON.stringify(v.config.drivers) !== JSON.stringify(c.drivers)
  )
    return false
  const n = c.drivers.length
  return (
    isInt(v.frame, 5200000) &&
    numeric(v.time, 86400) &&
    typeof v.done === 'boolean' &&
    Array.isArray(v.order) &&
    v.order.length === n &&
    new Set(v.order).size === n &&
    v.order.every((i) => isInt(i, n - 1)) &&
    Array.isArray(v.teamScores) &&
    v.teamScores.length === 2 &&
    v.teamScores.every((t) => numeric(t, 99999)) &&
    Array.isArray(v.cars) &&
    v.cars.length === n &&
    v.cars.every(
      (car) =>
        record(car) &&
        typeof car.item === 'string' &&
        car.item.length <= 24 &&
        isInt(car.hitBy, n - 1, -1) &&
        typeof car.hitWith === 'string' &&
        ['', '流星彈', '脈衝波', '龍捲風', '磁力場'].includes(car.hitWith) &&
        numeric(car.lastHit, 86400) &&
        isInt(car.boxMask, 31) &&
        numeric(car.itemAt, 86400) &&
        typeof car.out === 'boolean' &&
        [
          'x',
          'y',
          'z',
          'angle',
          'speed',
          'lap',
          'hp',
          'score',
          'boost',
          'drift',
          'stun',
          'shield',
          'respawn',
          'finish',
          'at',
          'progress',
        ].every((k) => numeric(car[k], 1000000)) &&
        Object.values(car).every((x) => typeof x === 'boolean' || typeof x === 'string' || numeric(x, 1e10)),
    )
  )
}

export function fresh() {
  return {
    version: 1,
    name: '車手 1',
    id: 0,
    style: 0,
    skin: 0,
    races: 0,
    wins: 0,
    podium: 0,
    cups: 0,
    time: {} as Record<string, number>,
    medals: [0, 0, 0],
    claims: [] as string[],
  }
}
export type Save = ReturnType<typeof fresh>
export const unlocked = (p: Save) => [true, p.races >= 1, p.wins >= 1, p.medals.every((m) => m > 0)]
export function readSave(raw: string): Save {
  const invalid = () => {
    throw new Error('無法讀取這份備份。請確認檔案完整，且格式與版本相符。')
  }
  if (raw.length > 65536) invalid()
  let p: Save
  try {
    p = JSON.parse(raw)
  } catch {
    return invalid()
  }
  if (
    !p ||
    typeof p !== 'object' ||
    p.version !== 1 ||
    Object.keys(p).sort().join() !== Object.keys(fresh()).sort().join() ||
    typeof p.name !== 'string' ||
    !/^[-\p{L}\p{N} _]{1,16}$/u.test(p.name) ||
    !p.name.trim() ||
    !isInt(p.id, 29) ||
    !isInt(p.style, 4) ||
    !isInt(p.skin, 3) ||
    !isInt(p.races, 1e7) ||
    !isInt(p.wins, p.races) ||
    !isInt(p.podium, p.races, p.wins) ||
    !isInt(p.cups, p.races) ||
    !Array.isArray(p.medals) ||
    p.medals.length !== 3 ||
    !p.medals.every((m) => isInt(m, 3)) ||
    !unlocked(p)[p.skin] ||
    !record(p.time) ||
    !Object.entries(p.time).every(
      ([k, t]) => /^([0-9]|[12]\d)-[1-5]$/.test(k) && numeric(t, 86400) && t > 0,
    ) ||
    !Array.isArray(p.claims) ||
    p.claims.length > 128 ||
    !p.claims.every((x) => typeof x === 'string' && /^[a-f0-9]{24}-\d{1,2}$/.test(x))
  )
    invalid()
  return p
}
export function award(
  p: Save,
  c: Cup,
  rank: number,
  seconds: number,
  career: boolean,
  champion = false,
): Save {
  const key = c.key + '-' + c.index
  if (p.claims.includes(key)) return p
  const q = structuredClone(p),
    t = c.stages[c.index]
  q.claims = [...q.claims.slice(-127), key]
  if (c.mode === 'time') {
    const id = t + '-' + c.laps
    if (seconds > 0 && seconds <= 86400 && seconds < (q.time[id] ?? Infinity)) q.time[id] = seconds
    return q
  }
  q.races++
  if (rank <= 3) q.podium++
  if (rank === 1) q.wins++
  if (career && rank <= 3) q.medals[Math.floor(t / 10)] = Math.max(q.medals[Math.floor(t / 10)], 4 - rank)
  if (champion && c.stages.length > 1 && c.index === c.stages.length - 1) q.cups++
  return q
}
export function format(sec: number) {
  if (!(sec > 0)) return '—'
  const ticks = Math.round(sec * 100)
  return Math.floor(ticks / 6000) + ':' + ((ticks % 6000) / 100).toFixed(2).padStart(5, '0')
}
