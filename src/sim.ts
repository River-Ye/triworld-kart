// The simulator is shared by local, split-screen and network rooms. All units are metres and seconds.
export type Point = { x: number; z: number }
export type Track = {
  name: string
  world: number
  points: Point[]
  width: number
  radius: number
  pads: number[]
  boxes: number[]
  jumps: number[]
}
export type Input = {
  turn: number
  gas: boolean
  brake: boolean
  drift: boolean
  use: boolean
  reset: boolean
}
export type Mode = 'race' | 'item' | 'party' | 'team' | 'battle' | 'survival' | 'time'
export type Config = {
  track: number
  mode: Mode
  laps: number
  drivers: { id: number; style: number; ai: boolean; skin?: number }[]
}
export type Car = Point & {
  y: number
  angle: number
  speed: number
  lap: number
  hp: number
  score: number
  boost: number
  drift: number
  stun: number
  shield: number
  respawn: number
  finish: number
  item: string
  out: boolean
  at: number
  progress: number
  distance: number
  vertical: number
  steer: number
  slip: number
  immunity: number
  pickup: number
  boxMask: number
  itemAt: number
  lastHit: number
  hitBy: number
  hitWith: string
  jumpLock: number
  padLock: number
  cooldown: number
  held: boolean
  resetHeld: boolean
  gasStart: number
  target: number
  fired: number
  checkpoint: number
  stalled: number
  rescues: number
  best: number
  lapStart: number
}
export type State = {
  config: Config
  leadPace: number | null
  cars: Car[]
  time: number
  done: boolean
  order: number[]
  seed: number
  frame: number
  teamScores: number[]
  remaining?: number
}
type Knot = [number, number]
// Authored corner sequences in metres. Each starts along +Z on a straight at the timing line.
// prettier-ignore
const roads: [string,number,Knot[]][]=[
  ['日月潭晨光',20,[[0,0],[0,90],[38,157],[118,163],[181,112],[224,42],[205,-32],[142,-101],[78,-92],[28,-128],[-6,-102],[0,-62]]],
  ['淡水夕照',19,[[0,0],[0,107],[65,157],[132,133],[181,62],[150,7],[203,-34],[236,-94],[187,-144],[124,-104],[78,-44],[30,-76],[0,-54]]],
  ['鹿港紅磚巷',17,[[0,0],[0,104],[54,148],[104,115],[100,45],[152,27],[180,98],[239,102],[260,35],[196,-10],[207,-90],[113,-106],[75,-60],[11,-105],[-3,-56]]],
  ['墾丁白沙灣',20,[[0,0],[0,84],[48,143],[137,119],[193,167],[271,134],[269,78],[190,58],[156,-7],[206,-73],[174,-130],[83,-119],[0,-75]]],
  ['阿里山雲鐵',17,[[0,0],[0,90],[44,166],[105,161],[102,94],[52,41],[76,7],[150,55],[199,136],[251,120],[239,41],[137,-32],[72,-55],[30,-143],[-10,-117],[0,-65]]],
  ['高雄港潮汐',19,[[0,0],[0,130],[55,158],[107,104],[216,107],[242,69],[201,21],[86,42],[69,4],[166,-27],[252,-63],[230,-118],[149,-112],[67,-140],[0,-81]]],
  ['花東縱谷風',18,[[0,0],[0,77],[-40,151],[4,196],[90,147],[125,54],[192,4],[182,-80],[132,-154],[72,-168],[17,-122],[-41,-73],[0,-45]]],
  ['九份燈籠坡',16,[[0,0],[0,103],[68,147],[180,168],[222,127],[156,97],[77,95],[50,53],[111,26],[193,54],[251,11],[179,-28],[91,-20],[65,-58],[131,-93],[99,-142],[12,-131],[0,-70]]],
  ['太魯閣激流',18,[[0,0],[0,94],[63,158],[147,125],[217,173],[280,94],[221,13],[170,58],[120,81],[72,21],[136,-33],[247,-74],[202,-146],[124,-91],[58,-136],[-11,-105],[0,-61]]],
  ['合歡山巔峰',16,[[0,0],[0,71],[-61,140],[-17,195],[53,143],[104,181],[177,139],[123,63],[47,57],[92,9],[182,30],[237,-21],[170,-67],[76,-41],[38,-89],[86,-161],[15,-168],[-34,-110],[0,-63]]],
  ['浮島初航',21,[[0,0],[0,89],[86,169],[177,153],[247,53],[195,-58],[153,-131],[81,-133],[76,-49],[0,-85],[0,-46]]],
  ['泡泡雲港',19,[[0,0],[0,81],[-42,148],[21,195],[75,133],[137,179],[214,149],[211,62],[136,50],[99,-1],[163,-59],[145,-130],[50,-149],[0,-74]]],
  ['風鈴高架橋',20,[[0,0],[0,115],[47,179],[158,206],[226,128],[147,67],[84,113],[43,80],[84,20],[198,-7],[190,-84],[89,-156],[6,-120],[0,-65]]],
  ['羽翼花園',18,[[0,0],[0,84],[83,129],[142,212],[220,179],[198,97],[139,59],[195,10],[249,-55],[203,-128],[131,-67],[81,-24],[44,-112],[-18,-136],[0,-62]]],
  ['彩虹飛瀑',20,[[0,0],[0,78],[48,126],[128,116],[165,55],[236,82],[297,38],[272,-36],[191,-36],[140,-123],[76,-135],[43,-83],[0,-66]]],
  ['青空風車谷',18,[[0,0],[0,87],[-52,146],[-6,191],[77,154],[121,182],[179,151],[183,71],[251,24],[201,-20],[148,4],[106,-75],[136,-139],[86,-185],[11,-123],[0,-67]]],
  ['翼龍雲巢',18,[[0,0],[0,93],[48,150],[99,125],[136,67],[183,155],[247,161],[286,64],[224,-13],[156,-7],[105,36],[47,22],[97,-34],[188,-87],[129,-145],[49,-149],[0,-90]]],
  ['雲海裂谷',19,[[0,0],[0,103],[80,182],[140,164],[118,99],[43,59],[74,10],[155,52],[228,163],[298,88],[235,-4],[279,-87],[191,-111],[79,-40],[18,-103],[0,-63]]],
  ['極光天梯',18,[[0,0],[0,106],[54,199],[128,209],[232,145],[155,105],[65,120],[88,41],[207,47],[263,-9],[230,-78],[149,-19],[77,-63],[142,-148],[36,-168],[0,-83]]],
  ['天際王城',17,[[0,0],[0,101],[67,187],[162,159],[246,209],[292,154],[198,81],[110,111],[52,54],[121,3],[224,32],[276,-23],[172,-68],[165,-161],[93,-168],[50,-129],[-12,-118],[0,-69]]],
  ['行星快線',21,[[0,0],[0,153],[59,214],[158,206],[240,98],[215,-67],[148,-172],[62,-124],[0,-75]]],
  ['軌道貨運站',20,[[0,0],[0,146],[65,172],[98,78],[207,85],[277,13],[236,-71],[176,-66],[171,11],[87,-5],[82,-135],[17,-166],[0,-88]]],
  ['月背通道',19,[[0,0],[0,105],[54,154],[168,101],[295,146],[331,96],[265,39],[131,24],[91,-38],[208,-124],[128,-169],[22,-143],[0,-70]]],
  ['流星追逐',19,[[0,0],[0,94],[109,191],[222,198],[280,121],[226,57],[102,100],[58,45],[157,-4],[276,-27],[306,-112],[230,-122],[93,-59],[5,-117],[0,-64]]],
  ['星環急送',21,[[0,0],[0,116],[103,218],[225,180],[295,58],[227,-75],[154,-42],[159,54],[107,78],[57,9],[97,-91],[137,-183],[42,-216],[0,-102]]],
  ['電漿峽灣',18,[[0,0],[0,135],[78,165],[142,71],[226,99],[316,55],[319,-26],[272,-88],[214,-14],[119,2],[57,-34],[116,-95],[252,-183],[115,-204],[0,-116]]],
  ['星雲轉運港',19,[[0,0],[0,83],[-43,170],[33,199],[105,148],[236,167],[299,105],[257,31],[168,38],[98,83],[69,21],[148,-16],[244,-130],[158,-174],[89,-97],[11,-142],[0,-71]]],
  ['銀河磁力彎',18,[[0,0],[0,126],[61,214],[183,185],[294,212],[330,104],[268,69],[191,126],[125,77],[233,-10],[241,-115],[151,-106],[94,-59],[63,-157],[11,-151],[0,-74]]],
  ['黑洞引力場',18,[[0,0],[0,78],[43,167],[137,205],[271,160],[238,106],[139,131],[68,86],[121,32],[233,21],[315,-66],[229,-142],[115,-187],[57,-115],[138,-61],[74,-20],[0,-79]]],
  ['星河終點站',17,[[0,0],[0,110],[95,198],[198,158],[318,211],[349,101],[245,57],[106,120],[45,61],[125,10],[263,-4],[309,-92],[202,-154],[146,-57],[85,-87],[62,-186],[-39,-155],[0,-74]]],
]

const TAU = 2 * Math.PI
const abs = Math.abs
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const wrap = (i: number, n: number) => ((i % n) + n) % n
const diff = (a: number, b: number) => wrap(a - b + Math.PI, TAU) - Math.PI
const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2
const towards = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z)
const heading = (t: Track, i: number) =>
  towards(t.points[wrap(i - 1, t.points.length)], t.points[(i + 1) % t.points.length])

// Cubic B-spline smoothing followed by arc-length resampling. Network state stores indices, never geometry.
function line(knots: Knot[]): Point[] {
  const curve: Point[] = []
  const lengths = [0]
  for (let i = 0; i < knots.length; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((offset) => knots[wrap(i + offset, knots.length)])
    const coord = (k: number, u: number) =>
      ((1 - u) ** 3 * a[k] +
        (3 * u ** 3 - 6 * u ** 2 + 4) * b[k] +
        (-3 * u ** 3 + 3 * u ** 2 + 3 * u + 1) * c[k] +
        u ** 3 * d[k]) /
      6
    for (let j = 0; j < 64; j++) curve.push({ x: coord(0, j / 64), z: coord(1, j / 64) })
  }
  curve.push(curve[0])
  for (let j = 1; j < curve.length; j++)
    lengths.push(lengths[j - 1] + Math.sqrt(squared(curve[j], curve[j - 1])))
  const length = lengths[lengths.length - 1],
    count = Math.round(length / 3)
  let r = 1
  const result: Point[] = []
  for (let i = 0; i < count; i++) {
    const s = (i * length) / count
    while (lengths[r] < s) r++
    const a = curve[r - 1],
      b = curve[r],
      u = (s - lengths[r - 1]) / (lengths[r] - lengths[r - 1])
    result.push({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u })
  }
  return result
}

// Give each world a distinct rhythm: more jumps in the sky, more acceleration zones in space.
function circuit([name, width, knots]: [string, number, Knot[]], id: number): Track {
  const points = line(knots),
    world = Math.floor(id / 10),
    n = points.length
  const t: Track = { name, points, world, width, radius: 0, pads: [], boxes: [], jumps: [] }
  const used: number[] = []
  function feature(zone: number[], fraction: number) {
    let best = 0,
      cost = Infinity
    for (let i = 13; i < n - 13; i++) {
      if (used.some((x) => abs(x - i) < 13)) continue
      const turn = abs(diff(heading(t, i + 7), heading(t, i)))
      const score = abs(i - fraction * n) + turn * (zone === t.boxes ? 3 : 20)
      if (score < cost) {
        cost = score
        best = i
      }
    }
    if (best) {
      zone.push(best)
      used.push(best)
    }
  }
  const shift = ((id % 5) - 2) * 0.01
  for (const f of world === 1 ? [0.18, 0.44, 0.71] : [0.34, 0.75]) feature(t.jumps, f + shift)
  for (const f of world === 2 ? [0.14, 0.28, 0.49, 0.68, 0.9] : [0.13, 0.52, 0.88]) feature(t.pads, f - shift)
  for (const f of [0.066, 0.245, 0.39, 0.61, 0.81]) feature(t.boxes, f)
  return t
}
function arena(name: string, world: number): Track {
  const radius = 48 + world * 6
  const points = line(
    Array.from({ length: 16 }, (_, i): Knot => {
      const a = (i * TAU) / 16,
        r = radius * (0.61 + 0.08 * Math.cos((2 + world) * a))
      return [Math.sin(a) * r, Math.cos(a) * r]
    }),
  )
  const ring = (step: number) =>
    Array.from({ length: 4 }, (_, i) => Math.round(((3 * i + step) * points.length) / 12))
  return { name, world, points, width: 16, radius, boxes: ring(0), pads: ring(1), jumps: ring(2) }
}
export const tracks: Track[] = [
  ...roads.map(circuit),
  arena('燈海大埕', 0),
  arena('雲頂舞台', 1),
  arena('星核角鬥場', 2),
]

// Track tangents are immutable. Share them across every kart and every simulation tick.
const frames = tracks.map((t) =>
  t.points.map((_, i) => {
    const angle = heading(t, i)
    return { angle, x: Math.cos(angle), z: -Math.sin(angle) }
  }),
)

const idle: Input = { gas: false, turn: 0, brake: false, drift: false, use: false, reset: false }
const armory = ['流星彈', '脈衝波', '能量盾', '渦輪瓶']
const tricks = ['龍捲風', '換位器', '磁力場']
function rng(s: State) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0
  return s.seed / 4294967296
}
function place(c: Car, t: Track, slot: number, count: number, advance = 0) {
  if (t.radius) {
    const a = (slot * TAU) / count + advance
    c.x = t.radius * 0.81 * Math.sin(a)
    c.z = t.radius * 0.81 * Math.cos(a)
    c.angle = a + Math.PI
  } else {
    c.at = wrap(c.distance, t.points.length)
    c.angle = heading(t, c.at)
    const p = t.points[c.at],
      lane = advance ? 0 : ((slot % 3) - 1) * 4
    c.x = p.x + lane * Math.cos(c.angle)
    c.z = p.z - lane * Math.sin(c.angle)
  }
  c.y = c.vertical = c.boost = c.drift = c.slip = c.speed = c.steer = c.stalled = 0
}

export function createRace(config: Config): State {
  const t = tracks[config.track]
  const cars = config.drivers.map((_, i) => {
    const start = -1 - 2 * Math.floor(i / 3)
    const c: Car = {
      x: 0,
      y: 0,
      z: 0,
      angle: 0,
      speed: 0,
      lap: 1,
      hp: 3,
      score: 0,
      boost: 0,
      drift: 0,
      stun: 0,
      shield: 0,
      respawn: 0,
      finish: 0,
      item: t.radius ? '流星彈' : '',
      out: false,
      at: 0,
      progress: 0,
      distance: start,
      vertical: 0,
      steer: 0,
      slip: 0,
      immunity: 0,
      pickup: 0,
      boxMask: 0,
      itemAt: 0,
      lastHit: -10,
      hitBy: -1,
      hitWith: '',
      jumpLock: 0,
      padLock: 0,
      cooldown: 0,
      held: false,
      resetHeld: false,
      gasStart: -1,
      target: -1,
      fired: 0,
      checkpoint: start,
      stalled: 0,
      rescues: 0,
      best: 0,
      lapStart: 0,
    }
    place(c, t, i, config.drivers.length)
    return c
  })
  return {
    config,
    leadPace: t.radius || config.mode === 'time' ? null : fastestBot(config),
    cars,
    time: -3,
    done: false,
    order: cars.map((_, i) => i),
    frame: 0,
    seed: 71303 + config.track,
    teamScores: [0, 0],
  }
}

const styles = [
  // free speed, acceleration, steering, drift
  [31, 14, 1.68, 1],
  [34, 11, 1.56, 1],
  [29, 18, 1.74, 1],
  [30, 14, 2.02, 1],
  [30, 13, 1.72, 1.35],
]
function validTarget(s: State, i: number, j: number) {
  const c = s.cars[j]
  return i !== j && !c.finish && !c.respawn && !c.out && !(s.config.mode === 'team' && i % 2 === j % 2)
}
function seek(s: State, i: number, arena: boolean): number {
  const a = s.cars[i]
  let best = -1,
    cost = Infinity
  for (let j = 0; j < s.cars.length; j++) {
    if (!validTarget(s, i, j)) continue
    const b = s.cars[j]
    const d = arena ? squared(a, b) : b.distance - a.distance
    if (d >= 0 && d < cost) {
      cost = d
      best = j
    }
  }
  return best
}

// Optional local measurement only. Never part of a save, network snapshot or RNG sequence.
export type ItemObserver = (
  kind: 'box' | 'refill' | 'use' | 'hit' | 'blocked' | 'immune' | 'swap' | 'boost' | 'shield',
  source: number,
  item: string,
  target?: number,
) => void

const blasts = {
  脈衝波: { radius: 23, limit: 2, stun: 0.52 },
  龍捲風: { radius: 36, limit: 3, stun: 0.72 },
  磁力場: { radius: 26, limit: 2, stun: 0.38 },
}
function blastFor(item: string) {
  return item === '脈衝波' || item === '龍捲風' || item === '磁力場' ? blasts[item] : undefined
}

function inRange(s: State, i: number, j: number, radius: number) {
  return validTarget(s, i, j) && !s.cars[j].immunity && squared(s.cars[i], s.cars[j]) <= radius * radius
}
function canSwap(c: Car, b: Car) {
  const gap = b.distance - c.distance
  return c.lap === b.lap && c.distance >= 0 && gap > 0 && gap <= 12
}

// Keep the same target rules as the player. Spread decisions over time, not by controller type.
function shouldUse(s: State, c: Car, i: number, arena: boolean) {
  if (!c.item || c.held || c.cooldown || c.stun || (s.frame + i * 7 + s.config.track) % 13) return false
  const age = s.time - c.itemAt
  const phase = (s.seed + i * 7) % 12
  if (age < (arena ? 0.45 : 0.26) + phase * 0.025) return false
  if (arena && s.time < 1.2 + phase * 0.17) return false
  if (c.item === '能量盾') return c.shield < 0.45 || age > 1.9
  if (c.item === '渦輪瓶') return c.boost < 0.3 || age > 1.6
  const blast = blastFor(c.item)
  if (blast) {
    if (age > (arena ? 3 : 1.65)) return true // Use the fallback boost if isolated.
    return s.cars.some((_, j) => inRange(s, i, j, blast.radius))
  }
  const j = seek(s, i, arena)
  if (j < 0) return !arena && age > 1.65
  const rival = s.cars[j]
  // Wait a short reaction interval after protection drops instead of hitting on the first free tick.
  if (rival.immunity || s.time - rival.lastHit < 2.4) return false
  return c.item !== '換位器' || canSwap(c, rival) || age > 1.65
}

function hit(
  s: State,
  source: number,
  j: number,
  amount: number,
  arena: boolean,
  item: string,
  observe?: ItemObserver,
) {
  const c = s.cars[j]
  if (c.out || c.respawn || c.finish) return
  if (c.immunity) {
    observe?.('immune', source, item, j)
    return
  }
  if (c.shield > 0) {
    c.shield = 0
    c.immunity = 0.85
    observe?.('blocked', source, item, j)
    return
  }
  c.lastHit = s.time
  c.hitBy = source
  c.hitWith = item
  c.stun = amount
  observe?.('hit', source, item, j)
  c.speed *= item === '流星彈' ? 0.52 : 0.66
  c.immunity = arena ? 2 : 2.1
  c.drift = c.boost = 0
  if (!arena) return
  s.cars[source].score++
  if (--c.hp > 0) return
  c.item = ''
  c.speed = 0
  if (s.config.mode === 'battle') c.respawn = 3
  else {
    c.out = true
    c.finish = s.time
  }
}

function fire(s: State, i: number, t: Track, observe?: ItemObserver) {
  const c = s.cars[i],
    item = c.item,
    arena = t.radius > 0
  if (!item || c.cooldown > 0 || c.stun > 0) return
  c.item = ''
  observe?.('use', i, item)
  if (arena) c.pickup = 5.5
  c.cooldown = 0.45
  c.fired = 0.32
  c.target = -1
  if (item === '能量盾') {
    c.shield = 5
    observe?.('shield', i, item)
    return
  }
  if (item === '渦輪瓶') {
    c.boost = Math.max(c.boost, 1.95)
    observe?.('boost', i, item)
    if (s.config.mode === 'team') {
      for (let j = i % 2; j < s.cars.length; j += 2) s.cars[j].boost = Math.max(0.7, s.cars[j].boost)
    }
    return
  }
  const blast = blastFor(item)
  if (blast) {
    const targets: number[] = []
    for (let j = 0; j < s.cars.length; j++) if (inRange(s, i, j, blast.radius)) targets.push(j)
    targets.sort((a, b) => squared(c, s.cars[a]) - squared(c, s.cars[b]))
    c.target = targets[0] ?? -1
    for (const j of targets.slice(0, blast.limit)) hit(s, i, j, blast.stun, arena, item, observe)
    if (item === '磁力場' || c.target < 0) {
      c.boost = Math.max(c.boost, 0.82)
      observe?.('boost', i, item)
    }
    return
  }

  const j = seek(s, i, arena)
  if (j < 0) {
    c.shield = Math.max(c.shield, 3)
    observe?.('shield', i, item)
    return
  }
  c.target = j
  const b = s.cars[j]
  if (item === '換位器') {
    // Exchange the racing line with the next car. Keep both in the current lap.
    if (canSwap(c, b)) {
      if (b.shield || b.immunity) {
        hit(s, i, j, 0, false, item, observe)
        return
      }
      const keys = ['x', 'z', 'angle', 'distance', 'at', 'checkpoint', 'progress'] as const
      for (const k of keys) {
        const v = c[k]
        c[k] = b[k]
        b[k] = v
      }
      c.immunity = Math.max(c.immunity, 0.8)
      b.immunity = 0.8
      observe?.('swap', i, item, j)
    } else {
      c.target = -1
      c.boost = Math.max(c.boost, 1.1)
      observe?.('boost', i, item)
    }
    return
  }
  hit(s, i, j, arena ? 0.66 : 0.75, arena, item, observe)
}

// Each red/blue pair shares one of six base profiles, preserving the solo pace range and mean.
const teamPaces = [0, 7, 2, 9, 4, 11]
function botPace({ mode, track }: Config, i: number) {
  if (mode === 'team') return teamPaces[(Math.floor(i / 2) + track) % teamPaces.length]
  return mode === 'time' ? 0 : (i * 7 + track * 5) % 12
}

// Pick the lowest pace number on the starting grid, never the current race leader.
// A human may occupy the fastest slot. Matching red/blue bots share the upgrade.
function fastestBot(config: Config) {
  let best: number | null = null
  for (const [i, driver] of config.drivers.entries()) {
    if (!driver.ai) continue
    const pace = botPace(config, i)
    if (best === null || pace < best) best = pace
  }
  return best
}

function bot(s: State, t: Track, c: Car, i: number): Input {
  if (t.radius) {
    const j = seek(s, i, true)
    const p = j < 0 ? t.points[0] : s.cars[j]
    const a = diff(towards(c, p), c.angle)
    const turn = clamp(-a * 1.8, -1, 1)
    const use = shouldUse(s, c, i, true)
    return { ...idle, turn, gas: c.speed < 14 || abs(a) < 0.9, use }
  }
  const n = t.points.length
  const ahead = wrap(c.at + 4 + Math.round(Math.max(0, c.speed) * 0.075), n)
  const road = frames[s.config.track]
  const h = road[ahead],
    p = t.points[ahead]
  const pace = botPace(s.config, i)
  const lead = pace === s.leadPace
  const bend = abs(diff(h.angle, road[c.at].angle))
  const lane =
    (((i % 3) - 1) * 3.45 + 0.64 * Math.sin(i * 2 + s.time * 0.6)) *
    clamp(1 - bend * (lead ? 0.95 : 0.76), 0.36, 1)
  const a = diff(Math.atan2(p.x + h.x * lane - c.x, p.z + h.z * lane - c.z), c.angle)
  const turn = clamp(-a * 3.4, -1, 1)
  // Rotate the pacing and cornering personalities by circuit, independently of the driver's artwork.
  const phase = s.config.mode === 'team' ? Math.floor(i / 2) : i
  // Carry a little more speed through gentle bends, drift earlier and save turbo for the exit.
  const target = 31 - pace * 0.62 - Math.min(16, bend * 14) + (lead ? clamp(1.2 - bend, 0, 0.9) : 0)
  const max = target + 2 * Math.sin(phase + s.time * 0.23)
  const gas = c.speed < max || c.boost > 0
  const saveTurbo = lead && c.item === '渦輪瓶' && bend > 0.45 && s.time - c.itemAt < 1.4
  return {
    turn,
    gas,
    brake: !gas && c.speed > max + 4,
    drift: abs(a) > (lead ? 0.21 : 0.28) && abs(a) < 1.2 && (lead || pace % 3 !== 1),
    use: !saveTurbo && shouldUse(s, c, i, false),
    reset: false,
  }
}

function drive(c: Car, style: number, input: Input, roadAngle: number | undefined, dt: number) {
  const [top, accel, handling, charge] = styles[style] ?? styles[0]
  const desired = clamp(input.turn || 0, -1, 1)
  const activeDrift = input.drift && c.speed > 7 && abs(desired) > 0.14 && c.stun <= 0
  if (activeDrift) {
    c.drift = Math.min(1, c.drift + dt * charge * (0.6 + abs(desired) * 0.28))
  } else if (c.drift > 0) {
    if (c.drift >= 0.27) c.boost = Math.max(c.boost, 0.24 + c.drift * 1.02 * charge)
    c.drift = 0
  }
  const throttle = c.stun > 0 ? 0 : input.brake ? -1 : input.gas ? 1 : 0
  const speedLimit = top + (c.boost ? 11 : 0)
  if (throttle < 0) c.speed = Math.max(-8, c.speed - (c.speed > 0 ? 30 : 9) * dt)
  else if ((c.boost || throttle > 0) && !c.stun) {
    if (c.speed > speedLimit) c.speed = Math.max(speedLimit, c.speed - 13 * dt)
    else c.speed = Math.min(speedLimit, c.speed + dt * (c.boost ? 34 : accel))
  } else c.speed -= clamp(c.speed, -dt * 7, dt * 7)
  const grip = clamp(abs(c.speed) / 7, 0, 1)
  c.steer += (desired - c.steer) * Math.min(1, dt * 11)
  c.angle -=
    c.steer * grip * Math.sign(c.speed) * handling * (activeDrift ? 1.38 : 1) * (c.stun ? 0.2 : 1) * dt
  if (roadAngle !== undefined && c.speed > 0 && !c.stun) {
    const offset = diff(roadAngle, c.angle)
    // Gentle alignment lets go on deliberate wrong-way turns.
    if (abs(offset) < 1.46) c.angle += offset * (1.7 - abs(c.steer)) * dt * grip
  }
  c.slip += ((activeDrift ? -c.steer * 0.25 : 0) - c.slip) * Math.min(1, dt * 10)
  c.x += Math.sin(c.angle - c.slip) * c.speed * dt
  c.z += Math.cos(c.angle - c.slip) * c.speed * dt
  if (c.y > 0 || c.vertical > 0) {
    c.vertical -= 20 * dt
    c.y = Math.max(0, c.y + c.vertical * dt)
    if (!c.y) {
      c.vertical = 0
      if (input.drift) c.boost = Math.max(c.boost, 0.93)
    }
  }
}

function pickups(s: State, t: Track, c: Car, i: number, observe?: ItemObserver) {
  const arena = !!t.radius
  const zoneIndex = (zones: number[], r: number) =>
    zones.findIndex((k) =>
      arena
        ? squared(c, t.points[k]) <= r * r
        : abs(c.at - k) <= 1 && squared(c, t.points[k]) <= (t.width * 0.41) ** 2 + 5,
    )
  const on = (zones: number[], r: number) => zoneIndex(zones, r) >= 0
  if (!c.padLock && on(t.pads, 4)) {
    c.boost = Math.max(c.boost, 1.1)
    c.padLock = 1.4
  }
  if (!c.jumpLock && !c.y && c.speed > 6 && on(t.jumps, 4)) {
    c.vertical = 8.4
    c.jumpLock = 1.25
  }
  // Each bit belongs to the driver, not the position exchanged by a swap.
  // Require a clear exit beyond the 5 m collection radius to prevent edge farming in arenas.
  if (s.config.mode === 'race' || s.config.mode === 'time') return
  if (arena && c.boxMask && !on(t.boxes, 10)) c.boxMask = 0
  if (c.item || c.cooldown || (!arena && c.pickup)) return
  const index = zoneIndex(t.boxes, 5)
  const bit = index < 0 ? 0 : 1 << index
  const crate = bit && !(c.boxMask & bit)
  if (!crate && (!arena || c.pickup > 0)) return
  c.boxMask |= bit
  c.itemAt = s.time

  const roll = rng(s)
  if (arena) c.item = roll < 0.61 ? '流星彈' : roll < 0.8 ? '脈衝波' : '能量盾'
  else if (s.config.mode === 'party' && roll < 0.45) c.item = tricks[Math.floor(rng(s) * tricks.length)]
  else c.item = armory[Math.floor(rng(s) * armory.length)]
  observe?.(crate ? 'box' : 'refill', i, c.item)
  c.pickup = arena ? 3.1 : 1.1
}

function wallsAndTiming(
  s: State,
  t: Track,
  c: Car,
  i: number,
  dt: number,
  input: Input,
  wall?: (i: number) => void,
) {
  const n = t.points.length
  if (t.radius) {
    const d = Math.hypot(c.x, c.z)
    if (d > t.radius - 1) {
      wall?.(i)
      c.x *= (t.radius - 1) / d
      c.z *= (t.radius - 1) / d
      c.speed *= 0.89
      const inward = Math.atan2(-c.x, -c.z)
      c.angle += diff(inward, c.angle) * 0.16
    }
    return
  }
  // Unwrapped progress using a local search prevents shortcuts and reversing over the line.
  let closest = squared(c, t.points[c.at]),
    delta = 0
  // Reject impossible positions before searching around the old checkpoint. Updating
  // lap or checkpoint state before rescue would award distance for a teleport.
  if (closest > t.width ** 2) {
    c.distance = c.checkpoint
    place(c, t, i, s.cars.length, 1)
    c.rescues++
    c.progress = clamp(c.distance / (s.config.laps * n), 0, 1)
    return
  }
  for (let k = -4; k <= 4; k++) {
    const idx = c.at + k
    const d = squared(c, t.points[idx < 0 ? idx + n : idx >= n ? idx - n : idx])
    if (d < closest) {
      closest = d
      delta = k
    }
  }
  c.at = wrap(c.at + delta, n)
  c.distance += delta
  const p = t.points[c.at]
  const { angle: h, x, z } = frames[s.config.track][c.at]
  const side = (c.x - p.x) * x + (c.z - p.z) * z
  const edge = t.width / 2 - 1
  if (abs(side) > edge) {
    wall?.(i)
    const over = side - Math.sign(side) * edge
    c.x -= x * over
    c.z -= z * over
    // Ricochet on a head-on crash; keep rolling when grazing a barrier.
    c.speed *= abs(diff(h, c.angle)) > 0.7 ? 0.86 : 0.984
    c.angle += diff(h, c.angle) * 0.16
  }
  if (delta > 0) {
    const lapStart = (c.lap - 1) * n
    c.checkpoint = Math.max(c.checkpoint, lapStart + Math.floor((c.distance - lapStart) / 12) * 12)
    c.stalled = 0
  } else if (input.gas && !c.stun) c.stalled += dt
  else c.stalled = 0
  if (c.stalled > 3) {
    c.distance = c.checkpoint
    place(c, t, i, s.cars.length, 1)
    c.rescues++
  }
  c.progress = clamp(c.distance / (s.config.laps * n), 0, 1)
  if (c.distance >= n * c.lap) {
    const lapTime = s.time - c.lapStart
    c.best = Math.min(c.best || Infinity, lapTime)
    c.lapStart = s.time
    c.checkpoint = c.distance
    if (c.lap >= s.config.laps) {
      c.finish = s.time
      c.speed = 0
    } else {
      c.lap++
      c.boxMask = 0
    }
  }
}
function collide(a: Car, b: Car) {
  if (a.finish || b.finish || a.respawn || b.respawn || abs(a.y - b.y) > 1.15) return
  const dx = a.x - b.x,
    dz = a.z - b.z
  const d2 = dx * dx + dz * dz
  if (d2 >= 2.3 ** 2) return
  const d = Math.sqrt(d2)
  const force = (2.3 - d) / 2
  const x = d ? (force * dx) / d : force,
    z = d ? (force * dz) / d : 0
  a.x += x
  a.z += z
  b.x -= x
  b.z -= z
  if (d < 2.04) {
    a.speed *= 0.96
    b.speed *= 0.96
  }
  return true
}

const podium = [15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
function standings(s: State) {
  const { mode } = s.config
  const { cars, order } = s
  if (mode === 'battle') {
    order.sort((i, j) => cars[j].score - cars[i].score || cars[j].hp - cars[i].hp)
    s.done = s.time >= 180 - 1e-8
  } else if (mode === 'survival') {
    order.sort((i, j) => {
      const a = cars[i],
        b = cars[j]
      return (
        Number(a.out) - Number(b.out) ||
        b.finish - a.finish ||
        b.hp - a.hp ||
        b.score - a.score ||
        a.x * a.x + a.z * a.z - (b.x * b.x + b.z * b.z)
      )
    })
    s.done = cars.filter((c) => !c.out).length <= 1 || s.time >= 180 - 1e-8
  } else {
    order.sort((i, j) => {
      const a = cars[i],
        b = cars[j]
      return (a.finish || Infinity) - (b.finish || Infinity) || b.distance - a.distance
    })
    let first = Infinity,
      waiting = false
    for (let i = 0; i < cars.length; i++) {
      if (s.config.drivers[i].ai) continue
      if (cars[i].finish) first = Math.min(first, cars[i].finish)
      else waiting = true
    }
    if (first < Infinity) {
      const left = first + 45 - s.time
      s.remaining = left < 1e-8 ? 0 : left
      s.done = !waiting || !s.remaining
    } else s.done = cars.every((c) => c.finish > 0)
    if (mode === 'team') {
      s.teamScores.fill(0)
      order.forEach((idx, rank) => {
        cars[idx].score = podium[rank] ?? 0
        s.teamScores[idx % 2] += cars[idx].score
      })
    }
  }
}

const tickTimer = (seconds: number, dt: number) => (seconds - dt < 1e-9 ? 0 : seconds - dt)

/** Run one fixed simulation tick. Missing controls mean coast, never repeat the last steering command. */
export function step(
  s: State,
  inputs: Input[],
  dt: number,
  contact?: (a: number, b: number) => void,
  observe?: ItemObserver,
  wall?: (i: number) => void,
): void {
  if (s.done) return
  s.frame++
  s.time += dt
  const t = tracks[s.config.track]
  if (s.time < 1e-9) {
    if (abs(s.time) < 1e-9) s.time = 0
    s.cars.forEach((c, i) => {
      if (!inputs[i]?.gas) c.gasStart = -1
      else if (c.gasStart < 0) c.gasStart = -s.time + 1
      if (!s.time && c.gasStart > 1.25 && c.gasStart <= 2.01) c.boost = 1.35
    })
    return
  }
  for (let i = 0; i < s.cars.length; i++) {
    const c = s.cars[i]
    if (c.finish || c.out) continue
    const wasOut = c.respawn > 0
    // Most timers are inactive. Avoid dynamic property lookups and writes on the hot path.
    if (c.stun) c.stun = tickTimer(c.stun, dt)
    if (c.shield) c.shield = tickTimer(c.shield, dt)
    if (c.boost) c.boost = tickTimer(c.boost, dt)
    if (c.cooldown) c.cooldown = tickTimer(c.cooldown, dt)
    if (c.fired) c.fired = tickTimer(c.fired, dt)
    if (c.immunity) c.immunity = tickTimer(c.immunity, dt)
    if (c.pickup) c.pickup = tickTimer(c.pickup, dt)
    if (c.padLock) c.padLock = tickTimer(c.padLock, dt)
    if (c.jumpLock) c.jumpLock = tickTimer(c.jumpLock, dt)
    if (c.respawn) c.respawn = tickTimer(c.respawn, dt)
    if (c.respawn) continue
    if (wasOut) {
      place(c, t, i, s.cars.length, s.time)
      c.item = '流星彈'
      c.itemAt = s.time
      c.hp = 3
      c.immunity = 1.6
    }
  }
  // All clocks advance before any attack. Rotate first action to break simultaneous inputs fairly.
  for (let offset = 0; offset < s.cars.length; offset++) {
    const i = (offset + s.frame) % s.cars.length
    const c = s.cars[i]
    if (c.finish || c.out || c.respawn) continue
    const driver = s.config.drivers[i]
    const input = driver.ai ? bot(s, t, c, i) : (inputs[i] ?? idle)
    const reset = input.reset && !c.resetHeld
    c.resetHeld = input.reset
    if (reset && !t.radius) {
      c.distance = c.checkpoint
      c.progress = clamp(c.distance / (s.config.laps * t.points.length), 0, 1)
      place(c, t, i, s.cars.length, 1)
      continue
    }
    if (input.use && !c.held) {
      fire(s, i, t, observe)
    }
    c.held = input.use
    drive(c, driver.style, input, t.radius ? undefined : frames[s.config.track][c.at].angle, dt)
    wallsAndTiming(s, t, c, i, dt, input, wall)
    pickups(s, t, c, i, observe)
  }
  for (let i = 0; i < s.cars.length; i++)
    for (let j = 0; j < i; j++) if (collide(s.cars[i], s.cars[j])) contact?.(i, j)
  standings(s)
}
