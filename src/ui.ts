import {
  createElement,
  Flag,
  FlagTriangleRight,
  Users,
  Wifi,
  Trophy,
  Gamepad2,
  Volume2,
  VolumeX,
  Music,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  HelpCircle,
  Settings,
  Pause,
  Play,
  X,
  Map,
  Check,
  Plus,
  RotateCcw,
  Download,
  Upload,
  Smartphone,
  Medal,
  Maximize,
  Minus,
  Timer,
  Star,
  Zap,
  Home,
  MoveLeft,
  MoveRight,
  Shield,
  ScanLine,
  MousePointer2,
  RefreshCcw,
} from 'lucide'
import { tracks, type State } from './sim'
import { drivers } from './drivers'
import { arena, format, worlds } from './league'
import { guides } from './controls'
const icons = {
  Flag,
  FlagTriangleRight,
  Users,
  Wifi,
  Trophy,
  Gamepad2,
  Volume2,
  VolumeX,
  Music,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  HelpCircle,
  Settings,
  Pause,
  Play,
  X,
  Map,
  Check,
  Plus,
  RotateCcw,
  Download,
  Upload,
  Smartphone,
  Medal,
  Maximize,
  Minus,
  Timer,
  Star,
  Zap,
  Home,
  MoveLeft,
  MoveRight,
  Shield,
  ScanLine,
  MousePointer2,
  RefreshCcw,
}
export type Icon = keyof typeof icons
export const ic = (k: Icon) =>
  createElement(icons[k], { 'aria-hidden': 'true', 'stroke-width': '2.6' }).outerHTML
export const b = (action: string, text: string, cls = '', title = '') =>
  `<button type="button" data-act="${action}" class="${cls}" ${title ? 'aria-label="' + title + '" title="' + title + '"' : ''}>${text}</button>`
export const icon = (a: string, k: Icon, title: string) => b(a, ic(k), 'icon', title)
export const back = (to: string) => icon(to, 'ArrowLeft', '返回')
export const next = (to: string, label: string) => b(to, label + ic('ArrowRight'), 'primary')
export const title = (name: string, from: string, extra = '') =>
  `<div class="bar">${back(from)}<h2>${name}</h2>${extra}</div>`
export const flag = '<i class="checker"></i>'
export const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const picker = (id: string, items: string[], selected: number) =>
  `<div class="segments">${items.map((label, i) => b(id + ':' + i, label, i === selected ? 'on' : '')).join('')}</div>`
export const field = (name: string, id: string, options: string[], sel: number) =>
  `<label class="field">${name}<select data-field="${id}">${options.map((v, i) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${v}</option>`).join('')}</select>${ic('ChevronDown')}</label>`
export const homeButton = (a: string, k: Icon, t: string, sub: string) =>
  b(a, `<span>${ic(k)}<strong>${t}</strong><small>${sub}</small>${ic('ChevronRight')}</span>`, 'menu')
const routes = new globalThis.Map<number, string>()
export function courseSvg(n: number, mini = false) {
  const key = mini ? ~n : n
  const cached = routes.get(key)
  if (cached) return cached
  const t = tracks[n],
    xs = t.points.map((p) => -p.x),
    ys = t.points.map((p) => -p.z)
  const minX = Math.min(...xs),
    minY = Math.min(...ys)
  const w = Math.max(...xs) - minX,
    h = Math.max(...ys) - minY
  const path = xs.map((x, i) => x.toFixed(1) + ',' + ys[i].toFixed(1)).join(' ')
  const px = Math.max(w, h) / 20
  const svg = `<svg class="route" viewBox="${minX - px} ${minY - px} ${w + px * 2} ${h + px * 2}" fill="none"><g stroke-linecap="round" stroke-linejoin="round"><polygon points="${path}" stroke="#071932" stroke-width="${px * 1.55}"/><polygon points="${path}" stroke="white" stroke-width="${px * 0.88}"/></g>${t.radius ? '' : `<circle cx="${xs[0]}" cy="${ys[0]}" fill="#ff5b31" stroke="white" stroke-width="${px * 0.16}" r="${px * 0.88}"/>`}${mini ? '<g class="pins"></g>' : ''}</svg>`
  routes.set(key, svg)
  return svg
}
export const courseTile = (id: number, active: boolean) =>
  b(
    'track:' + id,
    `<span>${String(id + 1).padStart(2, '0')}</span>${courseSvg(id)}<strong>${tracks[id].name}</strong>`,
    'routeTile w' + tracks[id].world + (active ? ' selected' : ''),
  )
export const help = `<h3>駕駛指南</h3>
<p>起跑後依路標過彎。入彎按住甩尾並轉向，蓄力後放開可加速。經過補給箱後可使用道具。迷路時按重置回到路線。</p>
<p>AI 也會撿道具攻擊對手。中招後，名次下方會短暫顯示攻擊來源和道具。閃爍的保護罩代表暫時免疫，等它消失再出手。團隊競賽不會打到隊友。</p>
<h4>鍵盤　方向、油門、煞車　｜　甩尾 / 道具 / 重置</h4>
${guides.map((g, i) => `<p><b>P${i + 1}</b>　${g}</p>`).join('')}
<p>單人亦可用 WASD。Esc 暫停，連線時由房主控制。</p>
<h4>遊戲手把</h4><p>依瀏覽器手把編號綁定 P1–P4。多人時可點選角頁的手把按鈕調整編號與存檔。左搖桿控制方向，A 或 RT 加速，B 或 LT 煞車，LB 甩尾，RB 或 X 使用道具，Y 重置。</p>
<h4>手機</h4><p>預設自動油門。按住左右箭頭轉向，可同時甩尾或放道具。啟用感應時先握穩手機，保持直行姿勢約一秒。建議橫向遊玩。</p>
<h4>一起玩</h4><p>同一個可信的 Wi-Fi 內，房主每次邀請一台裝置。Mac 可從 App 顯示網址 QR 碼給手機直接掃描，純手機則先各自開啟 HTTPS 遊戲頁，再互掃邀請與回覆。手把模式只控制一個本機席位。</p>`
export function touchControls() {
  return `<div class="touch"><div><button data-press="left" aria-label="左轉">${ic('ChevronLeft')}</button><button data-press="right" aria-label="右轉">${ic('ChevronRight')}</button></div>
 <div><button data-press="reset" aria-label="重置">${ic('RotateCcw')}</button><button data-press="brake">煞車</button><button data-press="gas">油門</button><button data-press="drift">甩尾</button><button data-press="use">道具</button></div></div>`
}
export function hud(s: State, seats: number[], touch: boolean) {
  const multi = seats.length > 1
  return `<div class="hud split${seats.length}">${seats
    .map(
      (seat, i) => `<section class="cam">
 <div class="pos"><em></em><small> / ${s.cars.length}</small><div>${multi ? 'P' + (i + 1) + ' · ' : ''}${drivers[s.config.drivers[seat].id].name}</div></div>
 <div class="lap"></div><div class="item"></div><div class="speed"></div>
 <div class="boost"><i></i></div><strong class="signal"></strong>
 ${!multi && !arena(s.config.mode) ? courseSvg(s.config.track, true) : ''}</section>`,
    )
    .join('')}
 ${seats.length === 3 ? `<section class="cam extra">${courseSvg(s.config.track, true)}<b>${tracks[s.config.track].name}</b></section>` : ''}</div>
 <div class="gamebar">${icon('pause', 'Pause', '比賽選單')}${touch ? icon('tilt', 'Smartphone', '感應轉向') : ''}</div>
 ${touch ? touchControls() : ''}`
}
// Seats and roster are fixed for the lifetime of a race HUD.
const markers = new WeakMap<Element, SVGCircleElement[]>()
function updateMap(group: Element, s: State, seats: number[]) {
  let nodes = markers.get(group)
  if (!nodes) {
    nodes = s.cars.map((_, i) => {
      const player = seats.includes(i)
      const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      pin.setAttribute('r', player ? '12' : '6')
      pin.setAttribute('fill', player ? '#ffe239' : '#ff7040')
      pin.setAttribute('stroke', '#102245')
      pin.setAttribute('stroke-width', '3')
      group.append(pin)
      return pin
    })
    for (const i of seats) group.append(nodes[i])
    markers.set(group, nodes)
  }
  for (let i = 0; i < nodes.length; i++) {
    nodes[i].setAttribute('cx', String(-s.cars[i].x))
    nodes[i].setAttribute('cy', String(-s.cars[i].z))
  }
}
export function updateHud(s: State, seats: number[]) {
  const isBattle = arena(s.config.mode)
  document.querySelectorAll<HTMLElement>('.cam:not(.extra)').forEach((el, i) => {
    const k = seats[i],
      c = s.cars[k]
    const set = (key: string, x: string) => {
      const e = el.querySelector(key)!
      if (e.textContent !== x) e.textContent = x
    }
    set('em', String(s.order.indexOf(k) + 1))
    set(
      '.lap',
      isBattle
        ? '♥'.repeat(Math.min(3, Math.max(c.hp | 0, 0))) +
            '　' +
            (s.config.mode === 'battle'
              ? Math.max(0, Math.ceil(180 - s.time)) + 's · ' + c.score + ' 分'
              : '生存戰')
        : (s.config.mode === 'team' ? (k % 2 ? '藍隊 ' : '紅隊 ') : '') +
            'LAP ' +
            Math.min(c.lap, s.config.laps) +
            ' / ' +
            s.config.laps +
            '　' +
            (s.remaining != null ? '倒數 ' + Math.ceil(s.remaining) : format(Math.max(0, s.time))),
    )
    const source = s.config.drivers[c.hitBy]
    const struck = !!source && s.time - c.lastHit < 1.65 && (!c.finish || c.out)
    const multi = seats.length > 1
    const who = struck ? (source.ai ? 'AI' : '玩家') + (multi ? '' : ' ' + drivers[source.id].name) : ''
    const tag = el.querySelector<HTMLElement>('.pos div')!
    if (tag.classList.contains('struck') !== struck) tag.classList.toggle('struck', struck)
    set(
      '.pos div',
      (multi ? 'P' + (i + 1) + ' · ' : '') +
        (struck ? who + ' › ' + c.hitWith : drivers[s.config.drivers[k].id].name),
    )
    set('.item', c.item || (c.shield > 0 ? '護盾生效' : ''))
    set('.speed', Math.round(Math.abs(c.speed) * 3.6) + ' km/h')
    el.querySelector<HTMLElement>('.boost i')!.style.width = (c.boost ? 100 : Math.round(c.drift * 100)) + '%'
    set(
      '.signal',
      s.time < 0
        ? String(Math.ceil(-s.time))
        : s.time < 0.7
          ? 'GO!'
          : c.out
            ? '觀戰中'
            : c.respawn > 0
              ? '重生 ' + Math.ceil(c.respawn)
              : c.finish
                ? '完賽！'
                : c.stun > 0
                  ? '暈眩'
                  : c.boost > 0
                    ? 'BOOST!'
                    : '',
    )
  })
  const pins = document.querySelector('.pins')
  if (pins) updateMap(pins, s, seats)
}
