import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { drivers } from './drivers'
import { tracks, type State, type Track, type Point } from './sim'

const pi = Math.PI,
  tau = 2 * pi
const { sin, cos } = Math
const ink = '#1b1933',
  cream = '#fff3d4',
  white = '#ffffff',
  gold = '#ffbf25',
  pink = '#ff7d82'
const sides = [-1, 1]
const cube = new T.BoxGeometry()
// RoundedBoxGeometry is unindexed. These parts use solid colour, so shared
// positions and normals can be welded once without retaining UV seams.
const round = mergeVertices(new RoundedBoxGeometry(1, 1, 1, 1, 0.21).deleteAttribute('uv'))
const ball = new T.SphereGeometry(0.5, 12, 9)
const pebble = new T.SphereGeometry(0.5, 8, 6)
const tube = new T.CylinderGeometry(0.5, 0.5, 1, 12)
const point = new T.ConeGeometry(0.5, 1, 9)
const ring = new T.TorusGeometry(0.394, 0.106, 6, 20)
const axis = new T.Vector3(0, 1, 0)
const colorCache = new Map<string, T.Color>()
function tint(code: string) {
  if (!colorCache.has(code)) colorCache.set(code, new T.Color(code))
  return colorCache.get(code)!
}

// Bake the many small, solid-colour pieces into one draw call per model or scenery sector.
class Batch {
  private parts: { geo: T.BufferGeometry; mat: T.Matrix4; color: T.Color }[] = []
  private origin = new T.Matrix4()
  private v = new T.Vector3()
  private q = new T.Quaternion()
  private size = new T.Vector3()
  private rot = new T.Euler()
  place(x = 0, y = 0, z = 0, yaw = 0, s = 1) {
    this.origin.makeRotationY(yaw).scale(this.size.setScalar(s)).setPosition(x, y, z)
  }
  add(
    geo: T.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const mat = new T.Matrix4().compose(
      this.v.set(x, y, z),
      this.q.setFromEuler(this.rot.set(rx, ry, rz, 'YXZ')),
      this.size.set(w, h, d),
    )
    this.parts.push({ geo, color: tint(color), mat: mat.premultiply(this.origin) })
  }
  rod(color: string, x: number, y: number, z: number, x2: number, y2: number, z2: number, width: number) {
    const length = this.v.set(x2 - x, y2 - y, z2 - z).length()
    if (length < 0.001) return
    this.q.setFromUnitVectors(axis, this.v.normalize())
    const mat = new T.Matrix4().compose(
      this.v.set((x + x2) / 2, (y + y2) / 2, (z + z2) / 2),
      this.q,
      this.size.set(width, length, width),
    )
    this.parts.push({ geo: tube, color: tint(color), mat: mat.premultiply(this.origin) })
  }
  bake(lit = true) {
    let count = 0,
      n = 0
    for (const { geo } of this.parts) {
      count += geo.attributes.position.count
      n += geo.index?.count ?? geo.attributes.position.count
    }
    const p = new Float32Array(count * 3),
      normal = lit ? new T.BufferAttribute(new Int16Array(count * 3), 3, true) : undefined
    const rgb = new T.BufferAttribute(new Uint16Array(count * 3), 3, true),
      indices = count > 65535 ? new Uint32Array(n) : new Uint16Array(n)
    const nm = new T.Matrix3(),
      v = this.v
    let base = 0,
      index = 0
    for (const { geo, mat, color } of this.parts) {
      const { position, normal: src } = geo.attributes
      if (normal) nm.getNormalMatrix(mat)
      for (let i = 0; i < position.count; i++) {
        const offs = (base + i) * 3
        v.fromBufferAttribute(position, i).applyMatrix4(mat).toArray(p, offs)
        if (normal) {
          v.fromBufferAttribute(src, i).applyNormalMatrix(nm)
          normal.setXYZ(base + i, v.x, v.y, v.z)
        }
        rgb.setXYZ(base + i, color.r, color.g, color.b)
      }
      const arr = geo.index?.array
      for (let i = 0; i < (arr?.length ?? position.count); i++) indices[index++] = base + (arr ? arr[i] : i)
      base += position.count
    }
    this.parts.length = 0
    this.place()
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(p, 3))
    if (normal) geo.setAttribute('normal', normal)
    geo.setAttribute('color', rgb)
    geo.setIndex(new T.BufferAttribute(indices, 1))
    return geo
  }
}

// Local coordinates: noses face +Z, the eyes sit just above Y = 0.
function sculpt(b: Batch, id: number) {
  const { shape: k, fur: f, accent: a, color } = drivers[id]
  const has = (...species: string[]) => species.includes(k)
  const makes = b.add.bind(b)
  const o = (c: string, x: number, y: number, z: number, w: number, h = w, d = w, r = 0) =>
    makes(ball, c, x, y, z, w, h, d, 0, 0, r)
  const ear = (s: number, c: string, x: number, y: number, w: number, h: number, r = 0) =>
    o(c, s * x, y, -0.03, w, h, 0.26, s * r)
  const horn = (s: number, c: string, x: number, y: number, w: number, h: number, r = 0) =>
    makes(point, c, s * x, y, 0.01, w, h, w, 0, 0, s * r)
  const bird = has('magpie', 'parrot', 'owl')
  const face = has(
    'bear',
    'cat',
    'deer',
    'macaque',
    'pangolin',
    'boar',
    'goat',
    'rabbit',
    'fox',
    'sheep',
    'panda',
    'koala',
    'pup',
    'unicorn',
  )
  o(color, 0, -0.57, 0, 0.79, 0.65, 0.67)
  makes(tube, cream, 0, -0.405, 0, 0.86, 0.13, 0.72)
  if (k === 'robot') {
    makes(round, f, 0, 0, 0, 1.18, 0.95, 0.98)
    makes(round, '#112648', 0, 0.01, 0.45, 1.02, 0.68, 0.16)
    makes(round, a, 0, -0.02, -0.46, 0.79, 0.43, 0.12)
    for (const s of sides) {
      makes(tube, a, s * 0.58, 0, 0, 0.46, 0.2, 0.46, 0, 0, pi / 2)
      o('#61fff2', 0.23 * s, 0.04, 0.53, 0.14, 0.27, 0.06)
      makes(cube, '#34fcd9', 0.17 * s, 0, -0.532, 0.22, 0.09, 0.02)
    }
    makes(tube, ink, 0, 0.56, 0, 0.08, 0.38, 0.08)
    o('#ff435e', 0, 0.78, 0, 0.25)
    return
  }
  o(f, 0, 0, 0, has('shark', 'crab') ? 1.36 : 1.17, has('octopus', 'alien') ? 1.11 : 0.98, 1.04)
  if (face) o(cream, 0, -0.174, 0.409, 0.77, 0.44, 0.31)
  if (k === 'frog' || k === 'shark' || k === 'dino') o(cream, 0, -0.23, 0.23, 1.054, 0.44, 0.605)
  for (const s of sides) {
    if (has('bear', 'panda', 'macaque', 'koala')) {
      const size = k === 'koala' ? 0.58 : k === 'macaque' ? 0.41 : 0.365
      const c = k === 'panda' ? a : f
      const y = k === 'macaque' ? 0.112 : 0.35
      ear(s, c, 0.46, y, size, size)
      o(k === 'bear' ? '#c17767' : pink, s * 0.48, y, 0.08, size * 0.62, size * 0.62, 0.093)
      if (k === 'panda') o(a, s * 0.217, 0.045, 0.422, 0.35, 0.405, 0.177, s * 0.52)
      if (k === 'macaque') o(a, s * 0.18, 0.043, 0.391, 0.553, 0.61, 0.263)
    }
    if (has('fox', 'cat', 'boar', 'owl', 'unicorn')) {
      const h = k === 'fox' ? 0.57 : 0.38
      horn(s, k === 'fox' ? a : f, 0.395, 0.43, 0.44, h, -0.31)
      makes(point, k === 'owl' ? a : pink, s * 0.41, 0.45, 0.119, 0.234, h * 0.6, 0.1, 0, 0, -s * 0.29)
      if (k === 'fox') o(cream, s * 0.345, -0.102, 0.37, 0.48, 0.33, 0.15, s * 0.39)
      if (k === 'boar') makes(point, cream, s * 0.284, -0.08, 0.51, 0.14, 0.266, 0.142, 0, 0, -s * 0.25)
    }
    if (has('cat', 'boar', 'pangolin')) {
      for (let i = 0; i < 3; i++) {
        const z = -0.26 + i * 0.23
        o(a, s * 0.186, 0.423, z, 0.17, 0.092, 0.25, -s * 0.37)
        o(a, s * (0.156 + i * 0.14), 0.13 - i * 0.043, -0.48 + i * 0.075, 0.102, 0.29, 0.087, -s * 0.18)
      }
    }
    if (has('deer', 'goat', 'sheep', 'dragon')) {
      ear(s, f, 0.51, 0.226, 0.434, 0.221, 0.479)
      if (k === 'goat') horn(s, a, 0.252, 0.553, 0.201, 0.46, -0.13)
      if (k === 'sheep') {
        makes(ring, '#f6b756', s * 0.513, 0.25, 0.028, 0.41, 0.435, 0.68)
        o('#955840', s * 0.513, 0.25, 0.027, 0.247, 0.247, 0.136)
      }
      if (k === 'deer' || k === 'dragon') {
        b.rod(a, s * 0.246, 0.279, 0, s * 0.328, 0.735, -0.032, 0.113)
        b.rod(a, s * 0.311, 0.543, -0.014, s * 0.465, 0.69, -0.025, 0.091)
        o(a, s * 0.328, 0.731, -0.032, 0.111)
        for (let i = 0; i < 3; i++)
          o(cream, s * (0.138 + i * 0.128), 0.193 - i * 0.079, -0.478 + i * 0.06, 0.108)
      }
    }
    if (k === 'rabbit') {
      ear(s, f, 0.227, 0.611, 0.325, 0.736, -0.162)
      o(a, s * 0.237, 0.649, 0.096, 0.162, 0.507, 0.049, -s * 0.162)
    }
    if (k === 'elephant') {
      ear(s, f, 0.53, 0.022, 0.676, 0.815, -0.25)
      o(a, s * 0.585, 0.039, 0.09, 0.451, 0.563, 0.12)
    }
    if (k === 'pup') {
      ear(s, a, 0.522, -0.064, 0.351, 0.658, 0.283)
      makes(ring, ink, s * 0.212, 0.354, 0.282, 0.399, 0.327, 0.65, -0.659)
      o('#7fefff', s * 0.212, 0.354, 0.282, 0.299, 0.24, 0.212)
      makes(cube, a, 0, 0.15, -0.443, 0.698, 0.08, 0.062)
    }
    if (k === 'owl') {
      o(cream, s * 0.235, 0.065, 0.394, 0.549, 0.575, 0.183)
      makes(ring, a, s * 0.232, 0.066, 0.493, 0.433, 0.439, 0.39)
      o('#573563', s * 0.229, 0.157, -0.437, 0.231, 0.359, 0.087, -s * 0.405)
    }
    if (k === 'frog') {
      o(f, s * 0.326, 0.358, 0.193, 0.432)
      o(cream, s * 0.326, 0.374, 0.341, 0.345)
      o(a, s * 0.208, 0.167, -0.454, 0.18, 0.131, 0.077)
    }
    if (has('snail', 'bee', 'alien', 'crab')) {
      const c = k === 'bee' ? a : f
      b.rod(c, s * 0.232, 0.298, 0.032, s * 0.356, 0.631, 0.051, 0.085)
      o(k === 'crab' ? cream : k === 'snail' ? f : a, s * 0.356, 0.631, 0.051, k === 'snail' ? 0.281 : 0.195)
      if (k === 'crab') {
        o(f, s * 0.66, 0.279, 0, 0.314, 0.333, 0.232)
        horn(s, f, 0.727, 0.472, 0.18, 0.231, -0.32)
        horn(s, f, 0.596, 0.47, 0.13, 0.247, 0.22)
      }
      if (k === 'bee') {
        o('#c9f6ff', s * 0.42, -0.18, -0.438, 0.54, 0.301, 0.121, s * 0.49)
        for (const y of [0.02, 0.247]) o(a, s * 0.35, y, -0.26, 0.414, 0.107, 0.332)
      }
    }
    if (k === 'axolotl')
      for (let i = -1; i <= 1; i++) {
        o(a, s * 0.575, 0.046 + 0.218 * i, 0, 0.48, 0.17, 0.193, s * i * 0.635)
        o(pink, s * 0.774, 0.046 + 0.269 * i, 0, 0.144)
      }
    if (k === 'shark') horn(s, f, 0.631, -0.042, 0.28, 0.46, -1.25)
    if (k === 'alien') ear(s, f, 0.585, 0, 0.333, 0.133, -0.05)
    if (k === 'octopus' || k === 'squid') {
      for (let i = 0; i < 3; i++)
        o(i === 1 ? a : f, s * (0.417 - i * 0.089), -0.339, 0.208 - 0.315 * i, 0.29, 0.394, 0.236, s * 0.59)
      for (let i = 0; i < 2; i++)
        o(a, s * (0.206 + i * 0.14), 0.196 - i * 0.14, -0.456 + i * 0.063, 0.143, 0.126, 0.102)
    }
    if (bird && k !== 'owl') {
      o(k === 'magpie' ? ink : cream, s * 0.215, 0.01, 0.302, 0.547, 0.582, 0.298)
      o(a, s * 0.146, 0.464, -0.093, 0.24, 0.281, 0.393, -s * 0.5)
      o('#ffcc2d', s * 0.256, 0.02, -0.42, 0.172, 0.125, 0.101)
    }
    if (k === 'snail') continue
    const x = k === 'frog' ? 0.329 : k === 'crab' ? 0.356 : 0.215
    const y = k === 'frog' ? 0.375 : k === 'crab' ? 0.63 : 0.077
    const z = k === 'crab' ? 0.15 : k === 'frog' ? 0.494 : 0.493
    const eye = has('alien', 'owl') ? 0.205 : 0.145
    o(ink, s * x, y, z, eye, eye * 1.32, 0.085, s * -0.085)
    o(white, s * x - 0.021, y + 0.036, z + 0.04, 0.053)
    if (!has('crab', 'shark', 'boar')) o(pink, s * 0.364, -0.099, 0.398, 0.158, 0.085, 0.062)
  }
  if (k === 'pangolin') {
    for (let i = -1; i <= 1; i++)
      for (let j = 0; j < 3; j++) {
        const t = 0.54 * j
        makes(
          round,
          j % 2 ? f : a,
          i * 0.228,
          0.389 * cos(t),
          -0.446 * sin(t) + Math.abs(i) * 0.054,
          0.242,
          0.218,
          0.298,
          -t,
          0,
          -0.3 * i,
        )
      }
  }
  if (k === 'sheep') {
    for (let i = 0; i < 9; i++) o(a, 0.358 * sin((tau * i) / 9), 0.311, 0.308 * cos((tau * i) / 9), 0.393)
    o(a, 0, 0.427, 0, 0.526)
  }
  if (k === 'snail') {
    for (const s of sides) o(ink, s * 0.356, 0.631, 0.177, 0.133, 0.161, 0.083)
    o(a, 0, 0.071, -0.332, 0.928, 0.917, 0.661)
    makes(ring, '#ffa3db', 0, 0.09, -0.637, 0.587, 0.584, 0.525)
    o(cream, 0, 0.09, -0.661, 0.132)
  }
  if (k === 'squid') makes(round, f, 0, 0.314, -0.008, 0.782, 0.782, 0.553, 0, 0, pi / 4)
  if (k === 'shark') makes(point, f, 0, 0.542, -0.168, 0.205, 0.492, 0.465, -0.441)
  if (k === 'unicorn') makes(point, gold, 0, 0.567, 0.224, 0.226, 0.468, 0.219, 0.167)
  if (has('dragon', 'unicorn', 'dino', 'boar')) {
    const colors = k === 'unicorn' ? [pink, '#64eaf9', a, pink] : [a, a, a, a]
    for (let i = 0; i < 4; i++) {
      const t = 0.63 * i
      makes(
        k === 'unicorn' ? pebble : point,
        colors[i],
        0,
        0.465 * cos(t),
        -0.494 * sin(t),
        0.276,
        0.34,
        0.316,
        -t,
      )
    }
  }
  if (k === 'bear') {
    for (const s of sides) b.rod(white, 0, -0.65, 0.334, s * 0.245, -0.485, 0.337, 0.087)
  }
  if (k === 'boar' || k === 'dino') {
    o(k === 'boar' ? a : f, 0, -0.088, 0.542, 0.479, 0.27, 0.233)
    for (const s of sides) o(ink, s * 0.104, -0.093, 0.652, 0.056, 0.094, 0.031)
  } else if (k === 'elephant') {
    b.rod(f, 0, 0.022, 0.527, 0, -0.366, 0.62, 0.194)
    b.rod(f, 0, -0.322, 0.617, 0.108, -0.389, 0.726, 0.185)
  } else if (bird || k === 'pangolin') {
    makes(point, bird ? a : cream, 0, -0.094, 0.583, 0.23, 0.246, 0.228, pi / 2)
  } else if (face) {
    o(
      k === 'rabbit' ? pink : ink,
      0,
      -0.089,
      0.574,
      k === 'koala' ? 0.207 : 0.158,
      k === 'koala' ? 0.278 : 0.109,
      0.095,
    )
  } else if (k === 'octopus') {
    makes(ring, a, 0, -0.104, 0.536, 0.221, 0.241, 0.434)
  } else {
    for (const s of sides) b.rod(ink, 0, -0.142, 0.54, s * 0.074, -0.115, 0.54, 0.026)
  }
}

// Seat colours and stencilled numbers remain visible even in an all-bear race.
const paint = [
  '#ff4e3a',
  '#14baff',
  '#ffb405',
  '#56cf65',
  '#ba6cec',
  '#fc66bc',
  '#8be414',
  '#12cdbd',
  '#ed8245',
  '#6169fc',
  '#da386a',
  '#f2efe4',
]
const tyres = '#25243a'
function kartBody(id: number, seat: number, skin: number) {
  const b = new Batch(),
    add = b.add.bind(b)
  const main = skin === 1 ? '#06dcc4' : skin === 2 ? gold : skin === 3 ? '#8843ed' : drivers[id].color
  const stripe = skin === 1 ? '#fd66ae' : skin === 2 ? '#922156' : skin === 3 ? '#7ffffb' : paint[seat % 12]
  add(round, ink, 0, 0.365, 0, 1.64, 0.388, 2.58)
  add(round, main, 0, 0.577, 0.028, 1.67, 0.532, 2.51)
  add(round, stripe, 0, 0.76, 0.704, 0.72, 0.419, 1.174, 0.147)
  add(round, cream, 0, 0.79, 0.75, 0.198, 0.404, 1.128, 0.147)
  add(round, ink, 0, 0.897, -0.362, 0.98, 0.786, 0.643, -0.221)
  add(round, main, 0, 0.828, -0.563, 1.094, 0.707, 0.358, -0.221)
  add(ring, ink, 0, 1.029, 0.565, 0.601, 0.593, 0.613, 0.356)
  add(round, ink, 0, 0.526, -1.172, 1.786, 0.368, 0.383)
  add(round, stripe, 0, 0.571, -1.291, 0.927, 0.436, 0.184)
  add(round, cream, 0, 0.906, -1.02, 1.77, 0.125, 0.433, 0.12)
  add(round, main, 0, 0.97, -1.02, 1.807, 0.108, 0.454, 0.12)
  for (const s of sides) {
    add(round, main, s * 0.703, 0.67, -0.115, 0.559, 0.368, 0.864)
    add(round, cream, s * 0.875, 0.528, 0.005, 0.241, 0.103, 0.763)
    add(round, stripe, s * 0.867, 1, -1.03, 0.093, 0.3, 0.535, 0.137)
    add(round, '#ff2454', s * 0.616, 0.61, -1.363, 0.326, 0.132, 0.06)
    add(round, '#ffe5ae', s * 0.621, 0.637, 1.226, 0.285, 0.153, 0.125)
    add(tube, '#8b9eba', s * 0.486, 0.355, -1.338, 0.319, 0.34, 0.319, pi / 2)
    add(tube, ink, s * 0.486, 0.355, -1.49, 0.237, 0.08, 0.237, pi / 2)
    add(tube, '#ff6a34', s * 0.486, 0.355, -1.53, 0.132, 0.035, 0.132, pi / 2)
    b.rod(main, s * 0.29, 0.993, -0.075, s * 0.339, 1.041, 0.465, 0.236)
    add(pebble, cream, s * 0.322, 1.07, 0.472, 0.24, 0.243, 0.271)
    for (const front of sides) {
      const z = front * 0.797
      add(tube, tyres, s * 0.884, 0.407, z, 0.804, 0.437, 0.804, 0, 0, pi / 2)
      add(tube, ink, s * 1.069, 0.407, z, 0.679, 0.106, 0.679, 0, 0, pi / 2)
      add(tube, '#b6d0e4', s * 1.127, 0.407, z, 0.527, 0.06, 0.527, 0, 0, pi / 2)
      add(tube, stripe, s * 1.16, 0.407, z, 0.399, 0.066, 0.399, 0, 0, pi / 2)
      add(tube, white, s * 1.189, 0.407, z, 0.178, 0.065, 0.178, 0, 0, pi / 2)
    }
  }
  if (skin === 1) {
    for (let i = -3; i <= 3; i++) add(cube, stripe, i * 0.209, 1.031, -1.02, 0.095, 0.015, 0.36, 0.12, -0.28)
  } else if (skin === 2) {
    add(tube, gold, 0, 2.14, -0.21, 0.695, 0.194, 0.675)
    for (let j = 0; j < 5; j++)
      add(
        point,
        gold,
        0.25 * sin((tau * j) / 5),
        2.29,
        -0.21 + 0.25 * cos((tau * j) / 5),
        0.168,
        0.218,
        0.168,
      )
  }
  return b.bake()
}

function tail(sparks: boolean) {
  const b = new Batch()
  for (const s of sides) {
    if (sparks) {
      for (let i = 0; i < 9; i++) {
        const x = s * (0.907 + 0.047 * i),
          z = -0.86 - 0.303 * i
        b.rod(
          i % 2 ? '#39f4ff' : '#d4faff',
          x,
          0.078,
          z,
          x + 0.132 * s,
          0.09 + (i % 4) * 0.046,
          z - 0.518,
          0.044,
        )
      }
    } else {
      b.add(point, '#ff5724', s * 0.485, 0.359, -2.23, 0.365, 1.632, 0.365, -pi / 2)
      b.add(point, '#ffff62', s * 0.485, 0.397, -2, 0.362, 1.09, 0.359, -pi / 2)
      b.add(point, white, s * 0.485, 0.458, -1.81, 0.315, 0.721, 0.289, -pi / 2)
    }
  }
  return b.bake(false)
}

function starburst() {
  const b = new Batch()
  for (let i = 0; i < 5; i++) {
    const x = sin((tau * i) / 5),
      z = cos((tau * i) / 5)
    for (const r of [pi / 4, -pi / 4])
      b.add(pebble, i % 2 ? white : gold, x, 0.162 * sin(15 * i), z, 0.353, 0.094, 0.11, 0, 0, r)
  }
  return b.bake(false)
}

function canvasMap(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function numberTag(seat: number, team: boolean) {
  return canvasMap(160, 108, (g) => {
    g.fillStyle = ink
    g.beginPath()
    g.roundRect(0, 0, 160, 108, 29)
    g.fill()
    g.fillStyle = team ? (seat % 2 ? '#208eff' : '#fa304b') : paint[seat % 12]
    g.beginPath()
    g.roundRect(8, 8, 144, 92, 23)
    g.fill()
    g.fillStyle = team ? white : ink
    g.font = 'italic 1000 86px Arial, sans-serif'
    g.textAlign = 'center'
    g.fillText(String(seat + 1), 76, 85)
  })
}

function signMap(text: string, color: string) {
  return canvasMap(1024, 128, (g) => {
    g.fillStyle = ink
    g.fillRect(0, 0, 1024, 128)
    g.textAlign = 'center'
    g.fillStyle = white
    g.font = 'italic 1000 85px Arial, sans-serif'
    g.fillText(text, 512, 95, 675)
    for (const s of [0, 1])
      for (let x = 0; x < 4; x++)
        for (let y = 0; y < 4; y++) {
          g.fillStyle = (x + y) % 2 ? color : white
          g.fillRect(8 + x * 28 + 896 * s, 8 + y * 28, 28, 28)
        }
  })
}

function boxMap() {
  return canvasMap(128, 128, (g) => {
    const grad = g.createLinearGradient(0, 0, 70, 128)
    grad.addColorStop(0, '#ffe762')
    grad.addColorStop(0.57, '#ff921e')
    grad.addColorStop(1, '#ff4b47')
    g.fillStyle = ink
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = grad
    g.beginPath()
    g.roundRect(5, 5, 118, 118, 18)
    g.fill()
    g.fillStyle = white
    g.textAlign = 'center'
    g.font = 'italic 1000 110px Arial, sans-serif'
    g.strokeStyle = ink
    g.lineWidth = 10
    g.lineJoin = 'round'
    g.strokeText('?', 60, 104)
    g.fillText('?', 60, 104)
  })
}

type Theme = {
  sky: string
  haze: string
  road: string
  side: string
  grass: string
  rail: string
  trim: string
  hill: string
  canopy: string
  sun: string
}
const themes: Theme[] = [
  {
    sky: '#2599ed',
    haze: '#bdeaff',
    road: '#636580',
    side: '#404963',
    grass: '#91d94e',
    rail: '#ff4934',
    trim: '#ffffeb',
    hill: '#33a59a',
    canopy: '#36ba68',
    sun: '#fff096',
  },
  {
    sky: '#547bff',
    haze: '#f2ddff',
    road: '#8f81b7',
    side: '#574689',
    grass: '#7befbd',
    rail: '#8551eb',
    trim: '#fff0a5',
    hill: '#7584ed',
    canopy: '#f290cc',
    sun: '#fffcd4',
  },
  {
    sky: '#0b1348',
    haze: '#7156bd',
    road: '#3c3c68',
    side: '#20244e',
    grass: '#515390',
    rail: '#10d9ff',
    trim: '#f66bf6',
    hill: '#422783',
    canopy: '#22fbff',
    sun: '#a3fcff',
  },
]
function themeFor(index: number, world: number): Theme {
  const t = { ...themes[world] }
  if (index === 1 || index === 7)
    Object.assign(t, { sky: '#9970d6', haze: '#ffc276', road: '#765673', hill: '#925594', canopy: '#ff8677' })
  if (index === 3 || index === 5)
    Object.assign(t, { grass: '#ffe1a1', hill: '#3dbbbb', canopy: '#6ed455', sky: '#198efa' })
  if (index === 4 || index === 8 || index === 9)
    Object.assign(t, { grass: '#5ac38c', hill: '#32778c', canopy: '#24866f', sky: '#477ee6' })
  if (index === 14 || index === 18)
    Object.assign(t, { sky: '#765cd6', haze: '#ffcbc2', grass: '#8fdfff', hill: '#bf7cca' })
  if (world === 2) {
    t.rail = ['#2cf4f8', '#fe8656', '#a2fb45', '#fb6fd5'][index % 4]
    t.haze = ['#7856be', '#385c98', '#ad475f', '#5b529a'][index % 4]
  }
  return t
}

// Screen-space outline maintains its weight as a kart recedes.
function outlineMaterial() {
  return new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: `
      void main(){
        vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
        vec3 n = normalMatrix * normal;
        p.xy += n.xy * projectionMatrix[1][1] * clamp(p.w*0.0013,0.0015,0.028);
        p.z += 0.00012;
        gl_Position=p;
      }`,
    fragmentShader: `
      void main(){
        gl_FragColor=vec4(0.011,0.009,0.035,1.);
        #include <colorspace_fragment>
      }`,
  })
}
function skyMaterial(t: Theme, night: boolean) {
  return new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: tint(t.sky) },
      haze: { value: tint(t.haze) },
      sun: { value: tint(t.sun) },
      night: { value: +night },
    },
    vertexShader: `
      varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}
    `,
    fragmentShader: `
      varying vec3 dir;
      uniform vec3 top,haze,sun;
      uniform float night;
      void main(){
        vec3 d=normalize(dir);
        vec3 c=mix(haze,top,smoothstep(-0.08,0.54,d.y));
        float dist = distance(d,normalize(vec3(-0.44,0.31,1.)));
        c+=sun*(0.6*(1.-smoothstep(0.073,0.075,dist))+0.36*exp(-6.5*dist));
        if(night>.5){
          vec3 cell = floor(d*112.);
          float chance = fract(sin(dot(cell,vec3(13.1,72.12,75.76)))*952.28);
          float dotSize=length(fract(d*112.)-.5);
          c+=vec3(smoothstep(.949,.997,chance)*(1.-smoothstep(.11,.32,dotSize)));
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })
}

function lighting(scene: T.Scene) {
  scene.add(new T.HemisphereLight('#fff8e9', '#c9c3e1', 1.92))
  const sun = new T.DirectionalLight('#fff1e3', 2.08)
  sun.position.set(-44, 72, 22)
  scene.add(sun)
  const fill = new T.DirectionalLight('#c5deff', 0.68)
  fill.position.set(22, 12, -31)
  scene.add(fill)
}
function seeded(seed: number) {
  let x = seed
  return () => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296
}

function sample(points: Point[], i: number) {
  const n = points.length
  const p = points[(i + n) % n],
    f = points[(i + 1 + n) % n],
    r = points[(i - 1 + n) % n]
  return { ...p, yaw: Math.atan2(f.x - r.x, f.z - r.z) }
}
function offset(p: { x: number; z: number; yaw: number }, w: number) {
  return { x: p.x + w * cos(p.yaw), z: p.z - w * sin(p.yaw) }
}

// The road follows the exact resampled physics centreline. A shared edge per
// sample prevents seams at steep hairpins, including the last-to-first joint.
function ribbon(t: Track, theme: Theme) {
  const half = t.width / 2
  const pts = t.points.map((_, i) => sample(t.points, i))
  const apron = t.world === 0 ? 5.5 : 2.35
  const corners = [
    -half - apron,
    -half - 1,
    -half,
    -half + 0.21,
    -half + 1.15,
    -half + 1.31,
    -half + 1.47,
    -half + 1.65,
    -half + 2.55,
    -half * 0.53,
    -0.092,
    0.092,
    half * 0.53,
    half - 2.55,
    half - 1.65,
    half - 1.47,
    half - 1.31,
    half - 1.15,
    half - 0.21,
    half,
    half + 1,
    half + apron,
  ]
  const heights = [
    -0.34, 0.04, 0.034, 0.083, 0.083, 0.033, 0.027, 0, 0, 0, 0, 0, 0, 0, 0, 0.027, 0.033, 0.083, 0.083, 0.034,
    0.04, -0.34,
  ]
  const pavement = tint(theme.road),
    side = tint(theme.side)
  const c = new T.Color()
  const lane = (col: number, i: number) => {
    if (col === 10) return i % 4 < 2 ? c.copy(tint(cream)).multiplyScalar(0.75) : pavement
    if (col > 10) col = 20 - col
    if (col === 0) return tint(theme.grass)
    if (col === 1) return side
    if (col === 2 || col === 4) return tint(ink)
    if (col === 3) return tint(i % 4 < 2 ? theme.rail : theme.trim)
    if (col === 6) return tint(white)
    if (col === 5 || col === 7) return side
    if (col === 8) return c.copy(pavement).multiplyScalar(0.86)
    return pavement
  }
  // The road is unlit. Store four vertices per coloured patch and omit
  // unused normals rather than building temporary triangle/normal arrays.
  const patches = pts.length * (corners.length - 1)
  const positions = new T.BufferAttribute(new Float32Array(patches * 12), 3)
  const colors = new T.BufferAttribute(new Uint16Array(patches * 12), 3, true)
  const indices = patches * 4 > 65535 ? new Uint32Array(patches * 6) : new Uint16Array(patches * 6)
  let vertexIndex = 0,
    index = 0
  const vertex = (i: number, j: number, color: T.Color) => {
    const p = offset(pts[i], corners[j])
    positions.setXYZ(vertexIndex, p.x, heights[j], p.z)
    colors.setXYZ(vertexIndex++, color.r, color.g, color.b)
  }
  for (let i = 0; i < pts.length; i++) {
    const next = (i + 1) % pts.length
    for (let j = 0; j < corners.length - 1; j++) {
      const col = lane(j, i)
      const first = vertexIndex
      vertex(i, j, col)
      vertex(next, j, col)
      vertex(i, j + 1, col)
      vertex(next, j + 1, col)
      indices[index++] = first
      indices[index++] = first + 1
      indices[index++] = first + 2
      indices[index++] = first + 1
      indices[index++] = first + 3
      indices[index++] = first + 2
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', positions)
  geo.setAttribute('color', colors)
  geo.setIndex(new T.BufferAttribute(indices, 1))
  return geo
}

function trackside(b: Batch, t: Track, i: number, theme: Theme) {
  const p = sample(t.points, i),
    q = sample(t.points, i + 1)
  const add = b.add.bind(b)
  for (const s of sides) {
    const a = offset(p, s * (t.width / 2 + 0.39)),
      d = offset(q, s * (t.width / 2 + 0.39))
    const len = Math.hypot(d.x - a.x, d.z - a.z)
    const yaw = Math.atan2(d.x - a.x, d.z - a.z)
    b.place((a.x + d.x) / 2, 0, (a.z + d.z) / 2, yaw)
    const accent = i % 8 < 4 ? theme.trim : theme.rail
    add(cube, theme.side, 0, 0.421, 0, 0.582, 0.853, len + 0.135)
    add(cube, accent, 0, 0.602, 0, 0.609, 0.355, len + 0.143)
    if (t.world !== 0) add(cube, theme.trim, 0, 0.916, 0, 0.57, 0.141, len + 0.139)
    if (i % 4 === 0) add(cube, ink, 0, 0.54, -len / 2, 0.7, 1.08, 0.28)
    if (i % 6 === 0 && i > 1) {
      const turn = sin(sample(t.points, i + 4).yaw - sample(t.points, i - 4).yaw)
      if (turn * s < -0.343) {
        // Looking along +Z, +X projects to screen left.
        b.place(a.x, 0, a.z, p.yaw - s * 0.43)
        add(cube, ink, 0, 1.71, 0, 0.214, 2.2, 0.247)
        add(round, ink, 0, 2.37, 0, 4.671, 1.983, 0.276)
        add(cube, '#ffcf22', 0, 2.37, -0.135, 4.4, 1.76, 0.056)
        for (let k = -1; k <= 1; k++)
          for (const u of sides)
            add(cube, ink, k * 1.246, 2.37 + 0.346 * u, -0.19, 1.091, 0.37, 0.062, 0, 0, s * u * 0.783)
      } else if (i % 18 === 0) {
        b.place(a.x, 0, a.z, p.yaw)
        add(tube, ink, 0, 2.59, 0, 0.141, 5.26, 0.141)
        add(ball, gold, 0, 5.263, 0, 0.273, 0.266, 0.27)
        add(cube, theme.rail, s * 0.615, 3.503, 0, 1.21, 3.17, 0.103)
        add(cube, theme.trim, s * 0.615, 4.62, -0.063, 1.217, 0.492, 0.119, 0, 0, 0.19 * s)
        add(cube, theme.trim, s * 0.615, 2.786, -0.061, 1.217, 0.242, 0.118, 0, 0, 0.19 * s)
      }
    }
  }
  b.place(p.x, 0, p.z, p.yaw)
  if (i % 6 === 0) {
    for (const s of sides)
      add(cube, theme.trim, (t.width / 2 - 2.06) * s, 0.044, 0, 0.395, 0.023, 1.964, 0, s * 0.17)
  }
}

function startLine(b: Batch, t: Track, theme: Theme, scene: T.Scene) {
  const p = sample(t.points, 0)
  const add = b.add.bind(b)
  b.place(p.x, 0, p.z, p.yaw)
  const w = t.width
  for (let i = 0; i < 22; i++)
    for (let j = -1; j <= 1; j++) {
      add(
        cube,
        (i + j) % 2 === 0 ? white : ink,
        ((i - 10.5) * (w - 2)) / 22,
        0.041,
        j * 0.646,
        (w - 2) / 22,
        0.051,
        0.646,
      )
    }
  for (const s of sides) {
    const x = s * (w / 2 + 0.49)
    add(round, theme.rail, x, 3.66, 0, 1.311, 7.753, 1.811)
    add(round, theme.trim, x, 1.248, 0, 1.674, 2.73, 2.232)
    add(round, ink, x, 6.794, 0, 1.548, 1.217, 2.035)
    add(cube, theme.side, x - s * 0.982, 6.334, 0, 3.241, 0.543, 1.03, 0, 0, -s * 0.727)
    add(tube, gold, x, 8.93, 0, 0.174, 3.94, 0.174)
    add(cube, theme.rail, x + s * 1.47, 10.488, 0, 2.88, 1.32, 0.132, 0, s * 0.24)
    add(cube, theme.trim, x + s * 1.47, 10.354, -0.091, 2.88, 0.23, 0.134, 0, s * 0.24)
    for (let j = 0; j < 3; j++)
      add(ball, [theme.rail, gold, '#5de455'][j], x, 4.4 - j * 0.804, -0.96, 0.621, 0.621, 0.295)
  }
  add(round, theme.rail, 0, 7.773, 0, w + 2.324, 2.109, 1.337)
  add(cube, theme.trim, 0, 6.731, 0, w + 0.845, 0.236, 1.081)
  const sign = new T.Mesh(
    new T.PlaneGeometry(13.58, 1.712),
    new T.MeshBasicMaterial({ map: signMap('TRIWORLD   /   KART', theme.rail) }),
  )
  sign.position.set(p.x - 0.682 * sin(p.yaw), 7.768, p.z - 0.682 * cos(p.yaw))
  sign.rotation.y = p.yaw + pi
  scene.add(sign)
  for (let row = 0; row < 4; row++) {
    const r = sample(t.points, -1 - 2 * row)
    b.place(r.x, 0.026, r.z, r.yaw)
    for (const x of [-4, 0, 4]) {
      add(cube, cream, x, 0, 1.583, 2.738, 0.036, 0.179)
      for (const s of sides) add(cube, cream, x + s * 1.319, 0, 1.244, 0.135, 0.038, 0.833)
    }
  }
}

function boostStrip(b: Batch, p: Point, yaw: number, width: number, jump: boolean) {
  b.place(p.x, 0, p.z, yaw)
  const add = b.add.bind(b)
  const tilt = jump ? -0.083 : 0
  const y = jump ? 0.257 : 0.078
  add(cube, ink, 0, y, 0, width, 0.099, 4.56, tilt)
  add(cube, jump ? '#eb512b' : '#00abad', 0, y + 0.069, 0, width - 0.136, 0.066, 4.335, tilt)
  for (const s of sides) {
    add(cube, jump ? '#ffd824' : '#64ffed', s * (width / 2 - 0.327), y + 0.136, 0, 0.332, 0.053, 4.206, tilt)
  }
  const rows = Math.max(2, Math.floor(width / 3.55))
  for (let j = 0; j < rows; j++) {
    const x = (j - (rows - 1) / 2) * 3.254
    for (let i = -1; i <= 1; i++)
      for (const s of sides) {
        add(
          cube,
          jump ? '#fff899' : '#c8fff9',
          x + s * 0.659,
          y + 0.159 - i * 1.331 * tilt,
          i * 1.331,
          1.569,
          0.068,
          0.463,
          tilt,
          s * 0.478,
        )
      }
  }
}

function mountains(b: Batch, t: Track, theme: Theme, rand: () => number) {
  const mid = t.radius ? 0 : 115
  const r = t.radius ? 128 : 307
  for (let i = 0; i < 33; i++) {
    const a = (i * tau) / 33
    const h = 31 + rand() * 76
    const w = 66 + rand() * 83
    b.place(mid + r * sin(a), -11, r * cos(a), a)
    if (t.world === 0) {
      b.add(point, i % 2 === 0 ? theme.hill : '#2c8399', 0, 0, 0, w, h * 2, w)
      b.add(point, '#eafaff', 0, h * 0.772, 0, w * 0.236, h * 0.465, w * 0.236)
      b.add(pebble, '#197f7e', 16, -3, -25, w * 0.72, h * 0.917, w * 0.665)
    } else if (t.world === 1) {
      b.add(point, theme.hill, 0, h * 0.21, 0, w * 0.397, h * 0.587, w * 0.371, pi)
      b.add(pebble, theme.grass, 0, h * 0.488, 0, w * 0.423, 12, w * 0.378)
    } else {
      b.add(
        pebble,
        i % 2 === 0 ? theme.hill : '#7759ae',
        0,
        h * 0.13,
        0,
        w * 0.29,
        h * 0.55,
        w * 0.392,
        rand(),
        a,
      )
    }
  }
}
function cloudsAndPlanets(b: Batch, t: Track, theme: Theme, rand: () => number) {
  const r = t.radius ? 107 : 206,
    mid = t.radius ? 0 : 119
  for (let i = 0; i < 22; i++) {
    const a = (tau * i) / 22
    const h = 18 + rand() * 48
    b.place(mid + r * sin(a), h, r * cos(a), a, rand() * 0.7 + 0.65)
    if (t.world !== 2) {
      for (let j = -2; j < 3; j++)
        b.add(pebble, white, j * 7, -Math.abs(j) * 1.155, rand() * 7, 22, 19 - 4 * Math.abs(j), 17)
    } else if (i % 4 === 0) {
      const palette = ['#ff7960', '#64fbef', '#ffe98b', '#c2a4ff', '#f194e4', '#38a2ee']
      const size = 26 + rand() * 37
      b.add(ball, palette[i / 4], 0, 0, 0, size, size, size)
      b.add(
        ring,
        i % 8 === 0 ? gold : theme.rail,
        0,
        0,
        0,
        size * 2.1,
        size * 2.1,
        size * 0.13,
        pi / 2 + 0.249,
        0.45,
        0.24,
      )
    } else {
      for (let j = -1; j <= 1; j++) b.add(pebble, '#8b78b1', j * 9, j * 14, rand() * 7, 6, 7, 10, j * 0.22, a)
    }
  }
}

function landmark(b: Batch, id: number, choice: number, t: Theme) {
  const add = b.add.bind(b)
  const sea = id === 3 || id === 5,
    lantern = id === 7 || id === 2 || id === 30
  if (id < 10 || id === 30) {
    if ((choice === 0 && !sea) || (choice === 1 && lantern)) {
      // Tiered tiled pavilion with circular lanterns.
      add(cube, '#c94b3d', 0, 3, 0, 4.525, 6, 4.281)
      for (let i = 0; i < 3; i++) {
        const r = 1 - i * 0.105
        add(cube, cream, 0, 3 + i * 2.42, 0, 5 * r, 1.885, 5 * r)
        add(cube, '#293d54', 0, 3 + i * 2.42, 0, 5.06 * r, 1.136, 5.06 * r)
        for (const s of sides)
          for (const side of sides)
            add(tube, '#e54c3d', s * 2.47 * r, 3 + i * 2.42, side * 2.47 * r, 0.41, 2.46, 0.41)
        add(cube, '#104758', 0, 4.018 + i * 2.42, 0, 7.078 * r, 0.371, 7.078 * r)
        add(cube, '#237175', 0, 4.451 + i * 2.42, 0, 5.687 * r, 0.535, 5.687 * r)
      }
      add(point, gold, 0, 10.911, 0, 0.558, 2.74, 0.558)
      for (const s of sides) add(pebble, '#ff392e', s * 2.866, 3.279, -3, 1.019, 1.279, 1.028)
    } else if (sea) {
      // A tiny lighthouse or a fan palm.
      if (choice === 0) {
        for (let i = 0; i < 5; i++)
          add(tube, i % 2 === 0 ? white : '#f34335', 0, i * 1.86, 0, 3.08, 1.86, 3.08)
        add(tube, ink, 0, 8.583, 0, 4, 0.626, 4)
        add(tube, '#fff7ac', 0, 9.64, 0, 2.398, 1.81, 2.398)
        add(point, '#f03b40', 0, 11.309, 0, 3.898, 1.643, 3.898)
      } else {
        add(tube, '#ce7952', 0, 3.067, 0, 0.693, 7.16, 0.693, 0, 0, 0.098)
        for (let j = 0; j < 7; j++) {
          const a = (tau * j) / 7
          add(
            pebble,
            j % 2 === 0 ? t.canopy : '#14b881',
            -0.38 + 2 * sin(a),
            6.669,
            2 * cos(a),
            1.873,
            0.717,
            5.493,
            -0.225,
            a,
          )
        }
      }
    } else if (lantern) {
      add(tube, ink, 0, 2.91, 0, 0.277, 6.072, 0.277)
      add(cube, '#c8403b', 0, 5.941, 0, 4.233, 0.31, 0.347)
      for (const s of sides) {
        add(tube, gold, s * 1.47, 4.595, 0, 0.603, 2.546, 0.603)
        add(ball, '#ff4d32', s * 1.47, 4.662, 0, 1.739, 2.165, 1.739)
      }
    } else {
      add(tube, '#855443', 0, 1.433, 0, 0.714, 4.277, 0.714)
      if (id === 4 || id === 8 || id === 9 || choice === 2) {
        for (let i = 0; i < 3; i++)
          add(point, [t.canopy, '#28a871', '#76d757'][i], 0, 2.822 + i * 1.42, 0, 5.123 - i, 4.12, 5.123 - i)
      } else {
        add(pebble, t.canopy, 0, 4.627, 0, 4.861, 5.471, 4.732)
        add(pebble, '#74da44', -1.836, 3.664, 0, 2.98, 3.306, 2.925)
        add(pebble, '#4cbe4b', 1.668, 3.662, 0.202, 3.183, 3.455, 3.255)
      }
    }
    add(pebble, t.grass, 0, -0.26, 0, 9.55, 1.426, 9.55)
    for (const s of sides) add(pebble, '#4eaf4a', s * 1.916, 0.387, -1.776, 2.83, 1.65, 2.579)
  } else if (id < 20 || id === 31) {
    if (choice === 0 || (id === 15 && choice === 1)) {
      add(tube, cream, 0, 3, 0, 2.71, 8.79, 2.71)
      add(point, '#ed5f54', 0, 8.196, 0, 3.88, 2.562, 3.88)
      for (let j = 0; j < 4; j++) {
        const a = pi * 0.5 * j + id * 0.16
        add(cube, white, 2.067 * sin(a), 6.897 + 2.067 * cos(a), -1.749, 0.784, 4.481, 0.213, 0, 0, -a)
        add(cube, t.rail, 3.586 * sin(a), 6.897 + 3.586 * cos(a), -1.827, 0.852, 0.943, 0.351, 0, 0, -a)
      }
      add(ball, gold, 0, 6.897, -1.979, 0.87, 0.879, 0.814)
    } else if (choice === 1) {
      add(tube, white, 0, 3.035, 0, 3.859, 7.277, 3.859)
      add(tube, t.rail, 0, 5.68, 0, 4.135, 0.838, 4.135)
      add(point, t.rail, 0, 8.585, 0, 4.96, 4.795, 4.96)
      add(tube, gold, 0, 11.312, 0, 0.193, 2.307, 0.193)
      add(cube, '#ff4687', 0.916, 11.727, 0, 1.797, 1.042, 0.122)
      for (const s of sides) add(round, themeDark, s * 1.219, 4.097, -1.472, 0.596, 1.494, 0.676)
    } else {
      const c = choice === 3 ? '#66d4ff' : t.canopy
      add(tube, '#a37b8b', 0, 1.762, 0, 0.633, 4.361, 0.633)
      for (let i = -1; i <= 1; i++)
        add(pebble, c, 1.624 * i, 4.155 - 1.37 * Math.abs(i), 0, 4.227, 4.851, 4.494)
      for (const s of sides) add(pebble, white, s * 2.391, 0.466, -1.222, 3.748, 1.821, 3.567)
    }
    add(pebble, t.grass, 0, -0.37, 0, 10.674, 2.186, 10.674)
    add(point, t.hill, 0, -3.941, 0, 9.797, 8.266, 9.797, pi)
  } else {
    if (choice === 0) {
      add(tube, '#dae8ff', 0, 4.713, 0, 3.281, 7.717, 3.281)
      add(point, t.rail, 0, 10.406, 0, 3.605, 3.792, 3.605)
      add(tube, t.side, 0, 3.484, 0, 3.397, 1.269, 3.397)
      add(ring, '#43437c', 0, 6.46, -1.597, 2.257, 2.257, 1.278)
      add(ball, '#48e5ff', 0, 6.46, -1.589, 1.992, 1.91, 0.61)
      for (const s of sides) add(round, t.rail, 1.718 * s, 1.788, 0, 1.231, 3.903, 1.306, 0, 0, 0.437 * s)
    } else if (choice === 1) {
      add(tube, t.side, 0, 3.034, 0, 1.21, 7.666, 1.21)
      add(ring, t.trim, 0, 7.481, 0, 5.555, 5.555, 3.141, -0.111)
      add(ring, t.rail, 0, 7.481, 0, 3.289, 3.289, 1.815, -0.111)
      add(ball, white, 0, 7.481, 0, 1.44, 1.44, 1.44)
    } else {
      for (let i = -1; i <= 1; i++) {
        const h = 6.32 - Math.abs(i) * 2
        add(cube, t.hill, i * 1.646, h * 0.41, 0, 1.561, h, 2)
        add(cube, t.rail, i * 1.646, h * 0.875, 0, 1.599, 0.236, 2.035)
        add(point, t.trim, i * 1.646, h * 1.03, 0, 1.294, 2.114, 1.294)
      }
    }
    add(tube, t.rail, 0, -0.675, 0, 8, 1.433, 8)
    add(tube, t.side, 0, -1.286, 0, 8.491, 2.498, 8.491)
  }
}
const themeDark = '#464470'

function clearTree(root: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>()
  root.traverse((m) => {
    if (m instanceof T.Mesh || m instanceof T.Sprite) {
      if (m instanceof T.Mesh) geometries.add(m.geometry)
      if (m instanceof T.InstancedMesh) m.dispose()
      if (Array.isArray(m.material)) m.material.forEach((mat) => materials.add(mat))
      else materials.add(m.material)
    }
  })
  geometries.forEach((g) => g.dispose())
  materials.forEach((m) => {
    if ('map' in m && m.map instanceof T.Texture) m.map.dispose()
    m.dispose()
  })
  root.clear()
}

function arenaFloor(b: Batch, t: Track, theme: Theme, scene: T.Scene) {
  const floor = new T.Mesh(
    new T.CylinderGeometry(t.radius + 1, t.radius + 1, 0.43, 96),
    new T.MeshBasicMaterial({ color: theme.road }),
  )
  floor.position.y = -0.217
  scene.add(floor)
  for (let j = 0; j < 72; j++) {
    const a = (tau * j) / 72,
      r = t.radius
    b.place((r + 0.56) * sin(a), 0, (r + 0.56) * cos(a), a)
    b.add(cube, theme.side, 0, 0.76, 0, (r * tau) / 72 + 0.17, 1.69, 1.043)
    b.add(cube, j % 4 < 2 ? theme.trim : theme.rail, 0, 1.333, 0, (r * tau) / 72 + 0.21, 0.478, 1.07)
    if (j % 3 === 0) {
      b.add(tube, theme.rail, 0, 2.016, 0, 0.495, 4.141, 0.485)
      b.add(ball, cream, 0, 4.16, 0, 1.12, 1.12, 1.12)
    }
    b.place(0, 0.012, 0, a)
    if (j % 3 === 0) b.add(cube, theme.side, 0, 0, r * 0.506, 0.24, 0.016, r * 0.933)
    for (const distance of [0.12, 0.31, 0.55, 0.863, 0.946]) {
      b.add(
        cube,
        distance === 0.946 ? theme.rail : theme.side,
        0,
        0.001,
        r * distance,
        (r * distance * tau) / 72 + 0.036,
        0.027,
        0.373,
      )
    }
  }
  b.place()
  for (let j = 0; j < 5; j++) {
    b.place(0, 0.04, 0, (tau * j) / 5)
    b.add(cube, theme.trim, 0, 0, 2.678, 0.77, 0.035, 3.861)
  }
}

function course(scene: T.Scene, t: Track, id: number, theme: Theme, boxes: boolean) {
  const roadMat = new T.MeshBasicMaterial({ vertexColors: true })
  const matte = new T.MeshLambertMaterial({ vertexColors: true })
  const b = new Batch()
  const emit = (material: T.Material = matte) => scene.add(new T.Mesh(b.bake(material !== roadMat), material))
  const rand = seeded(568 + id)
  const sky = new T.Mesh(new T.SphereGeometry(566, 48, 26), skyMaterial(theme, t.world === 2))
  // A far-depth sky drawn after opaque objects avoids shading pixels hidden by the track.
  sky.renderOrder = 10
  scene.add(sky)
  scene.fog = new T.Fog(theme.haze, 59, t.world === 2 ? 536 : 404)
  const water = new T.Mesh(
    new T.PlaneGeometry(1224, 1224),
    new T.MeshBasicMaterial({ color: t.world === 0 ? '#4bbccc' : t.world === 1 ? '#bba1ef' : '#282049' }),
  )
  water.rotation.x = -pi / 2
  water.position.y = t.world === 0 ? -1.05 : -16
  scene.add(water)
  mountains(b, t, theme, rand)
  cloudsAndPlanets(b, t, theme, rand)
  if (t.world === 0) {
    for (let i = 0; i < 225; i++) {
      b.place(rand() * 494 - 145, -1, rand() * 444 - 206, rand() * 0.15)
      b.add(cube, '#97f3ec', 0, 0, 0, rand() * 8 + 1, 0.035, 0.417)
    }
  }
  emit()

  if (t.radius) {
    arenaFloor(b, t, theme, scene)
    emit(roadMat)
  } else {
    scene.add(new T.Mesh(ribbon(t, theme), roadMat))
    startLine(b, t, theme, scene)
    emit()
    for (let i = 0; i < t.points.length; i++) {
      trackside(b, t, i, theme)
      if (i % 28 === 27 || i === t.points.length - 1) emit()
    }
  }

  // Keep clear of neighbouring strips of road as well as this bend.
  const count = t.radius ? 39 : Math.ceil(t.points.length / 3)
  for (let i = 0; i < count; i++) {
    const rotation = (i * tau) / count
    const p = t.radius ? { x: 0, z: 0, yaw: rotation } : sample(t.points, 3 * i)
    const d = t.radius ? t.radius + 9 : t.width / 2 + 6
    const s = t.radius ? 1 : i % 2 === 0 ? 1 : -1
    const spot = offset(p, s * (d + rand() * 10))
    const room = t.width / 2 + 6
    if (!t.radius && t.points.some((r) => (r.x - spot.x) ** 2 + (r.z - spot.z) ** 2 < room ** 2)) continue
    const choice = Math.floor(rand() * 5)
    b.place(spot.x, -0.22, spot.z, p.yaw - s * 0.48, 0.811 + rand() * 0.67)
    landmark(b, id, choice, theme)
    if (i % 9 === 8) emit()
  }
  if (t.world === 1) {
    for (let i = 0; i < 14; i++) {
      const p = sample(t.points, Math.floor((i * t.points.length) / 14))
      const spot = offset(p, (i % 2 === 0 ? 1 : -1) * (29 + rand() * 30))
      const c = paint[i % 12]
      b.place(spot.x, 12 + rand() * 15, spot.z, p.yaw, 1 + rand())
      b.add(ball, c, 0, 4.6, 0, 5.496, 6.058, 5.479)
      b.add(tube, cream, 0, 4.48, 0, 5.56, 1.046, 5.56)
      b.add(round, '#ab5e41', 0, 0.49, 0, 1.774, 1.012, 1.678)
      for (const s of sides) b.rod(ink, s * 0.719, 0.84, 0, s * 1.189, 2.127, 0, 0.094)
    }
  }
  emit()

  const w = t.radius ? 7.649 : t.width * 0.82
  for (const j of [...t.pads, ...t.jumps]) {
    const p = sample(t.points, j)
    boostStrip(b, p, p.yaw, w, t.jumps.includes(j))
  }
  emit(roadMat)
  const locations: Point[] = []
  if (boxes) {
    for (const i of t.boxes) {
      const p = sample(t.points, i)
      const count = t.radius ? 1 : 5
      b.place(p.x, 0.086, p.z, p.yaw)
      for (let j = 0; j < count; j++) {
        const x = t.radius ? 0 : (j - 2) * w * 0.2
        locations.push(offset(p, x))
        b.add(tube, theme.side, x, 0, 0, 1.578, 0.044, 1.578)
        b.add(tube, gold, x, 0.018, 0, 1.348, 0.04, 1.348)
      }
    }
  }
  emit(roadMat)
  const crates = new T.InstancedMesh(
    new T.BoxGeometry(1.188, 1.188, 1.188),
    new T.MeshBasicMaterial({ map: boxMap() }),
    Math.max(locations.length, 1),
  )
  crates.count = locations.length
  crates.frustumCulled = false
  scene.add(crates)
  return { sky, locations, crates }
}

function outline(geo: T.BufferGeometry, mat: T.Material, line: T.Material) {
  const view = new T.Mesh(geo, mat)
  view.add(new T.Mesh(geo, line))
  return view
}

function assembleCars(scene: T.Scene, s: State) {
  const mat = new T.MeshPhongMaterial({ vertexColors: true, shininess: 26, specular: 0x292433 })
  const outlineMat = outlineMaterial()
  const flatMat = new T.MeshBasicMaterial({ vertexColors: true })
  const flames = tail(false),
    sparks = tail(true),
    stars = starburst()
  const shield = new T.SphereGeometry(1.656, 18, 12)
  const shieldMat = new T.MeshPhongMaterial({
    color: '#53e4ff',
    shininess: 75,
    transparent: true,
    opacity: 0.248,
    depthWrite: false,
    specular: '#97ffff',
  })
  const shotMat = new T.MeshBasicMaterial({ color: '#f94d29' })
  const shadowMap = canvasMap(96, 96, (g) => {
    const fade = g.createRadialGradient(48, 48, 4, 48, 48, 48)
    fade.addColorStop(0, 'rgba(25,12,50,.72)')
    fade.addColorStop(0.66, 'rgba(25,12,50,.41)')
    fade.addColorStop(1, 'rgba(25,12,50,0)')
    g.fillStyle = fade
    g.fillRect(0, 0, 96, 96)
  })
  const shadowMat = new T.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false })
  const shadowPlane = new T.PlaneGeometry(3.49, 4.29)
  const shotGeo = new T.SphereGeometry(0.417, 12, 8)
  const plateGeo = new T.PlaneGeometry(0.717, 0.42)
  // Treads are paired by axle. Rotating the axle leaves the baked rims in place.
  const treadParts = new Batch()
  for (const side of sides)
    for (let i = 0; i < 10; i++) {
      const a = (tau * i) / 10
      treadParts.add(cube, '#414257', 0.884 * side, 0.405 * cos(a), 0.405 * sin(a), 0.398, 0.012, 0.052, a)
      if (i % 2 === 0)
        treadParts.add(cube, cream, 1.195 * side, 0.164 * cos(a), 0.164 * sin(a), 0.015, 0.146, 0.053, a)
    }
  const treadGeo = treadParts.bake()
  const heads = new Map<number, T.BufferGeometry>()
  // Two draw calls for all visible tyre treads and ground shadows in one
  // camera. Each viewport repacks its own instances after visibility checks.
  const shadows = new T.InstancedMesh(shadowPlane, shadowMat, s.cars.length)
  const treads = new T.InstancedMesh(treadGeo, mat, s.cars.length * 2)
  for (const group of [shadows, treads]) {
    group.frustumCulled = false
    group.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(group)
  }
  const models = s.config.drivers.map(({ id, skin }, seat) => {
    const car = new T.Group()
    const chassis = outline(kartBody(id, seat, skin ?? 0), mat, outlineMat)
    const plate = new T.Mesh(
      plateGeo,
      new T.MeshBasicMaterial({ map: numberTag(seat, s.config.mode === 'team') }),
    )
    plate.position.set(0, 0.584, -1.415)
    plate.rotation.set(-0.192, pi, 0, 'YXZ')
    chassis.add(plate)
    if (!heads.has(id)) {
      const b = new Batch()
      sculpt(b, id)
      heads.set(id, b.bake())
    }
    const driver = outline(heads.get(id)!, mat, outlineMat)
    driver.position.set(0, 1.606, -0.113)
    const flame = new T.Mesh(flames, flatMat)
    const drift = new T.Mesh(sparks, flatMat)
    const bubble = new T.Mesh(shield, shieldMat)
    bubble.position.y = 1.046
    const dizzy = new T.Mesh(stars, flatMat)
    dizzy.position.y = 2.392
    const shot = new T.Mesh(shotGeo, shotMat)
    car.matrixAutoUpdate = false
    car.add(chassis, driver, flame, drift, bubble, dizzy)
    const tag = new T.Sprite(
      new T.SpriteMaterial({
        map: plate.material.map,
        transparent: true,
        depthWrite: false,
      }),
    )
    scene.add(car, shot, tag)
    return {
      car,
      chassis,
      driver,
      flame,
      drift,
      bubble,
      dizzy,
      shot,
      tag,
      skin,
      wheelAngle: 0,
      lastTime: s.time,
    }
  })
  return { models, treads, shadows }
}

function updateCar(s: State, i: number, r: ReturnType<typeof assembleCars>['models'][number]) {
  const c = s.cars[i],
    t = s.time
  const { car, driver, flame, drift, bubble, dizzy, shot, tag } = r
  r.wheelAngle += (c.speed * Math.min(0.1, Math.max(0, t - r.lastTime))) / 0.407
  r.lastTime = t
  car.visible = !c.out && !c.respawn
  tag.visible = car.visible
  if (!car.visible) {
    shot.visible = false
    return
  }
  const spin = c.stun ? Math.min(1, c.stun / 0.6) * tau : 0
  car.position.set(c.x, c.y + 0.045, c.z)
  car.rotation.set(-c.vertical * 0.026, c.angle + spin, c.steer * (0.041 + c.drift * 0.069), 'YXZ')
  car.updateMatrix()
  driver.rotation.z = c.steer * 0.127
  driver.rotation.y = -c.steer * 0.402
  driver.position.y = 1.616 + 0.014 * sin(15 * t + i)
  flame.visible = c.boost > 0
  flame.scale.z = 1 + 0.13 * sin(t * 50)
  drift.visible = c.drift > 0 && c.y < 0.1
  drift.scale.z = 0.73 + 0.356 * c.drift + 0.13 * cos(t * 42)
  bubble.visible = c.shield > 0 || (c.immunity > 0 && !c.stun && sin(t * 23) > 0)
  dizzy.visible = !!c.stun || r.skin === 3
  dizzy.rotation.y = t * 5
  dizzy.position.y = c.stun ? 2.364 : 0.783
  dizzy.scale.setScalar(c.stun ? 0.721 : 1.422)
  tag.position.set(c.x, c.y + 2.91, c.z)
  shot.visible = !!c.fired && !!s.cars[c.target]
  if (shot.visible) {
    const target = s.cars[c.target]
    const u = Math.max(0, Math.min(1, 1 - c.fired / 0.32))
    shot.position.set(
      c.x + (target.x - c.x) * u,
      1.38 + sin(pi * u) * 1.484 + c.y * (1 - u) + target.y * u,
      c.z + (target.z - c.z) * u,
    )
  }
}

export class View {
  private renderer: T.WebGLRenderer
  private scene = new T.Scene()
  private cam = new T.PerspectiveCamera(58, 1, 0.163, 640)
  private road?: ReturnType<typeof course>
  private fleet?: ReturnType<typeof assembleCars>
  private groundPlane = new T.Matrix4().makeRotationX(-pi / 2)
  private frustum = new T.Frustum()
  private bounds = new T.Sphere(new T.Vector3(), 2.8)
  private stamp = ''
  private frameMat = new T.Matrix4()
  private portraits = new Map<number, string>()
  private labelPositions = Array.from({ length: 12 }, () => new T.Vector3())
  private last = 0
  private layout = ''
  private slow = 0
  private quick = 0
  private scale = 1
  private readonly mobile = matchMedia('(pointer: coarse)').matches

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(0x15182c, 1)
    this.renderer.autoClear = false
    // The four cameras share one set of world transforms. Only the sky and
    // player labels depend on the camera; refresh them inside the viewport loop.
    this.scene.matrixWorldAutoUpdate = false
  }

  // Use a private render target, so generating a menu thumbnail cannot
  // overwrite a player's viewport or force a second WebGL context.
  portrait(id: number): string {
    const previous = this.portraits.get(id)
    if (previous) return previous
    const size = 224
    const r = this.renderer
    const scene = new T.Scene()
    const b = new Batch()
    sculpt(b, id)
    const model = outline(
      b.bake(),
      new T.MeshPhongMaterial({ vertexColors: true, shininess: 31 }),
      outlineMaterial(),
    )
    model.rotation.y = 0.24
    scene.add(model)
    lighting(scene)
    const camera = new T.OrthographicCamera(-1.005, 1.005, 1.037, -0.973, 0.1, 11)
    camera.position.set(0, 0.548, 4)
    camera.lookAt(0, 0, 0)
    const output = new T.WebGLRenderTarget(size, size, { samples: 4 })
    output.texture.colorSpace = T.SRGBColorSpace
    const pixels = new Uint8Array(size * size * 4)
    try {
      r.setRenderTarget(output)
      r.setClearColor(0, 0)
      r.clear()
      r.render(scene, camera)
      r.readRenderTargetPixels(output, 0, 0, size, size, pixels)
    } finally {
      r.setRenderTarget(null)
      r.setClearColor(0x15182c, 1)
      output.dispose()
      clearTree(scene)
    }
    const c = document.createElement('canvas')
    c.width = c.height = size
    const g = c.getContext('2d')!
    const img = g.createImageData(size, size)
    for (let y = 0; y < size; y++) {
      const row = (size - 1 - y) * size * 4
      img.data.set(pixels.subarray(row, row + size * 4), y * size * 4)
    }
    g.putImageData(img, 0, 0)
    const url = c.toDataURL('image/png')
    this.portraits.set(id, url)
    return url
  }

  // Pixel budget adapts independently of physics and locks to gradual
  // changes, so a single slow load doesn't keep resizing the framebuffer.
  private resize(n: number) {
    const w = this.canvas.clientWidth || innerWidth
    const h = this.canvas.clientHeight || innerHeight
    const now = performance.now(),
      dt = now - this.last
    const layout = w + 'x' + h + ':' + n
    this.last = now
    // Rotation, course creation and split-screen changes are one-off work.
    // Keep the chosen scale, but only count comparable race frames.
    if (this.layout !== layout) {
      this.layout = layout
      this.slow = this.quick = 0
    } else if (dt > 35 && dt < 160) {
      this.slow++
      this.quick = 0
    } else if (dt < 20) {
      this.quick++
      this.slow = Math.max(0, this.slow - 1)
    }
    if (this.slow > 19 && this.scale > 0.62) {
      this.scale = Math.max(0.62, this.scale - 0.12)
      this.slow = this.quick = 0
    }
    if (this.quick > 240 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.08)
      this.quick = this.slow = 0
    }
    const budget = (this.mobile ? 1170000 : 2750000) * (n > 1 ? 0.84 : 1)
    const ratio =
      Math.min(devicePixelRatio || 1, Math.sqrt(budget / (w * h)), this.mobile ? 1.67 : 2) * this.scale
    const width = Math.max(1, Math.round(w * ratio)),
      height = Math.max(1, Math.round(h * ratio))
    if (this.canvas.width !== width || this.canvas.height !== height)
      this.renderer.setSize(width, height, false)
    return { width, height }
  }

  render(s: State, seats: number[]): void {
    if (!seats.length || !s.cars.length) return
    const { track, mode, drivers: players } = s.config
    const stamp = track + ':' + mode + ':' + players.map((d) => d.id + '.' + (d.skin ?? 0)).join(',')
    const t = tracks[track]
    if (this.stamp !== stamp || !this.road || !this.fleet) {
      clearTree(this.scene)
      lighting(this.scene)
      this.road = course(this.scene, t, track, themeFor(track, t.world), mode !== 'race' && mode !== 'time')
      this.fleet = assembleCars(this.scene, s)
      this.scene.updateMatrixWorld(true)
      this.layout = ''
      this.stamp = stamp
    }
    const r = this.renderer
    const { width, height } = this.resize(seats.length)
    const { locations, crates, sky } = this.road
    locations.forEach((p, i) => {
      const a = i * 0.427 + s.time * 1.451
      this.frameMat.makeRotationY(a).setPosition(p.x, 1.171 + sin(a * 2) * 0.152, p.z)
      crates.setMatrixAt(i, this.frameMat)
    })
    crates.instanceMatrix.needsUpdate = true
    const { models, treads, shadows } = this.fleet
    models.forEach((model, i) => {
      updateCar(s, i, model)
      if (model.car.visible) model.car.updateMatrixWorld()
      if (model.shot.visible) model.shot.updateMatrixWorld()
    })
    const cols = seats.length > 1 ? 2 : 1,
      rows = seats.length > 2 ? 2 : 1
    r.setScissorTest(false)
    r.clear()
    r.setScissorTest(true)
    for (let view = 0; view < seats.length; view++) {
      const ix = seats[view],
        c = s.cars[ix]
      if (!c) continue
      const x = Math.floor(((view % cols) * width) / cols),
        y = Math.floor(((rows - 1 - Math.floor(view / cols)) * height) / rows)
      const w = Math.floor(width / cols) - (cols > 1 ? 1 : 0),
        h = Math.floor(height / rows) - (rows > 1 ? 1 : 0)
      if (w <= 0 || h <= 0) continue
      r.setScissor(x, y, w, h)
      r.setViewport(x, y, w, h)
      const camera = this.cam
      const a = c.angle - c.slip
      const speed = Math.min(1, Math.abs(c.speed) / 41)
      const distance = (w / h < 1 ? 9.505 : 8.62) + speed * 0.24
      const lift = c.y * 0.6
      camera.position.set(c.x - sin(a) * distance, 5.176 + lift, c.z - cos(a) * distance)
      camera.lookAt(c.x + sin(a) * 11, 1.013 + c.y * 0.139, c.z + cos(a) * 11)
      camera.aspect = w / h
      camera.fov = (w / h < 1 ? 67 : w / h > 1.97 ? 54 : 57) + speed * 3.7 + (c.boost ? 3 : 0)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      sky.position.copy(camera.position)
      sky.updateMatrixWorld()
      this.frustum.setFromProjectionMatrix(
        this.frameMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
      treads.count = shadows.count = 0
      for (let j = 0; j < models.length; j++) {
        const m = models[j]
        const d = camera.position.distanceTo(m.car.position)
        const dx = m.car.position.x - c.x,
          dz = m.car.position.z - c.z
        const ahead = dx * sin(a) + dz * cos(a),
          side = Math.abs(dx * cos(a) - dz * sin(a))
        // Don't let a pursuing kart pass through the camera and hide the driver.
        m.car.visible =
          !s.cars[j].out &&
          !s.cars[j].respawn &&
          !(ix !== j && ahead < -0.71 && side < 1.84 && ahead > -distance)
        m.tag.visible = m.car.visible && ix !== j && d < 58 && ahead > -0.46
        if (m.car.visible) {
          const racer = s.cars[j]
          this.bounds.radius = 2.8
          this.bounds.center.set(racer.x, 0, racer.z)
          if (this.frustum.intersectsSphere(this.bounds)) {
            this.frameMat
              .makeRotationY(racer.angle)
              .multiply(this.groundPlane)
              .setPosition(racer.x, 0.126, racer.z)
            shadows.setMatrixAt(shadows.count++, this.frameMat)
          }
          this.bounds.center.copy(m.car.position)
          // The wheel tread extends at most 1.8m from the car origin.
          this.bounds.radius = 1.8
          if (d < 26 && this.frustum.intersectsSphere(this.bounds)) {
            for (const side of sides) {
              this.frameMat
                .makeRotationX(m.wheelAngle)
                .setPosition(0, 0.407, side * 0.797)
                .premultiply(m.car.matrix)
              treads.setMatrixAt(treads.count++, this.frameMat)
            }
          }
        }
        const size = Math.min(2.81, Math.max(0.916, d * 0.065))
        m.tag.scale.set(size, size * 0.675, 1)
        // The nearest visible number wins when a pack bunches into a turn.
        if (m.tag.visible) {
          m.tag.updateMatrixWorld()
          const p = this.labelPositions[j].copy(m.tag.position).project(camera)
          for (let k = 0; k < j; k++) {
            const q = this.labelPositions[k]
            const other = models[k].tag
            if (other.visible && Math.abs(q.x - p.x) * camera.aspect < 0.148 && Math.abs(q.y - p.y) < 0.107) {
              if (q.z < p.z) {
                m.tag.visible = false
                break
              }
              other.visible = false
            }
          }
        }
        m.driver.visible = m.car.visible && d < 104
        m.driver.children[0].visible = m.chassis.children[0].visible = d < 33
      }
      treads.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true
      r.render(this.scene, camera)
    }
    r.setScissorTest(false)
    r.setViewport(0, 0, width, height)
  }

  dispose() {
    clearTree(this.scene)
    this.fleet = undefined
    this.road = undefined
    this.renderer.dispose()
    this.portraits.clear()
  }
}
