import '@fontsource/barlow-condensed/latin-900-italic.css'
import './style.css'
import { get, update } from 'idb-keyval'
import { drivers } from './drivers'
import { tracks, createRace, type Mode, type State } from './sim'
import { View } from './view'
import { Network, hasInvite } from './net'
import { Grid, clock, stalled } from './room'
import { AudioFX } from './audio'
import { RaceAudio, AudioCursor, forPad } from './race-audio'
import { PadAudio } from './pad-audio'
import { Controls, guides, touchDevice, empty } from './controls'
import {
  teamTotal,
  uid,
  modes,
  styles,
  worlds,
  skins,
  unlocked,
  arena,
  series,
  makeCup,
  finishStage,
  award,
  fresh,
  readSave,
  isInt,
  record,
  format,
  validState,
  validateCup,
  type Save,
  type Driver,
  type Cup,
} from './league'
import {
  ic,
  b,
  icon,
  next,
  title,
  back,
  flag,
  homeButton,
  field,
  picker,
  courseTile,
  touchControls,
  help,
  hud,
  updateHud,
  esc,
} from './ui'

declare const __BUILD__: string
declare const __VERSION__: string
const app = document.querySelector<HTMLElement>('#app')!
const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const dialog = document.querySelector<HTMLDialogElement>('#dialog')!
const about = document.querySelector<HTMLDialogElement>('#about')!
const toast = document.querySelector<HTMLElement>('#toast')!
let notice = 0
function say(text: string) {
  toast.textContent = text
  toast.className = 'show'
  clearTimeout(notice)
  notice = window.setTimeout(() => (toast.className = ''), 3800)
}
function modal(content: string) {
  dialog.innerHTML = icon('close', 'X', '關閉') + content
  if (!dialog.open) dialog.showModal()
}
const controls = new Controls(),
  fx = new AudioFX()
type Library = { rev?: string; list: Save[]; current: number; checkpoint?: Cup }
let db: Library = { list: [fresh()], current: 0 }
let profile = db.list[0]
const localFile = (
  window as Window & {
    kartSave?: { read: () => string | null | false; write: (rev: string | null, data: string) => boolean }
  }
).kartSave
let blocked = false
function store() {
  if (blocked) {
    say('自動儲存已停用。請從收藏室匯出備份，再重新載入。')
    return
  }
  db.list[db.current] = profile
  const expected = db.rev
  db.rev = uid()
  const snap = structuredClone(db)
  if (localFile) {
    if (!localFile.write(expected ?? null, JSON.stringify(snap))) {
      blocked = true
      say('存檔寫入失敗。請先匯出備份，再重新開啟。')
    }
    return
  }
  let conflict = false
  return update<Library>('garage-v1', (current) => {
    if (current?.rev !== expected) {
      conflict = true
      return current ?? snap
    }
    return snap
  })
    .then(() => {
      if (conflict) {
        blocked = true
        say('另一個分頁已更新進度。請匯出備份並重新載入。')
      }
    })
    .catch(() => {
      blocked = true
      say('本機無法存檔，請從收藏室匯出備份。')
    })
}
let view: View | undefined
function renderer() {
  try {
    return (view ??= new View(canvas))
  } catch {
    say('無法開啟 WebGL 2，請使用有硬體加速的瀏覽器。')
    return undefined
  }
}
let page = '',
  local: Driver[] = [],
  active = 0,
  track = 0,
  mode: Mode = 'item',
  laps = 3,
  fill = true,
  schedule = 0,
  tour = 0,
  custom: number[] = [],
  career = false
let kind: 'solo' | 'local' | 'host' | 'join' | 'pad' = 'solo'
let network: Network | undefined,
  server = '',
  pending = false,
  padSlot = 0,
  assigned: number[] = [],
  grid = new Grid([])
let cup: Cup | undefined,
  resuming = false,
  game: State | undefined,
  paused = false,
  frame = 0,
  lastHost = 0,
  seq = 0,
  waiting = false,
  showTouch = touchDevice()
let raceAudio = new RaceAudio(),
  cursor = new AudioCursor(),
  audioRound = 0,
  padAudio = new PadAudio(fx)
function audioButton(key: 'sound' | 'music', wide = false) {
  const label = key === 'sound' ? '音效' : '音樂'
  const iconName = key === 'music' ? 'Music' : fx.sound ? 'Volume2' : 'VolumeX'
  return `<button type="button" data-act="${key}" class="${wide ? 'audio-option' : 'icon'}" aria-label="${label}" aria-pressed="${fx[key]}" title="${label}${fx[key] ? '開啟' : '關閉'}">${ic(iconName)}${wide ? label + (fx[key] ? '開' : '關') : ''}</button>`
}
let seatsForSaves: number[] = []
const seatProfile = (i: number) => db.list[seatsForSaves[i]] ?? profile
let committed = false,
  review: Save | undefined
let portraitFrame = 0
const scene = (name: string, html: string) => {
  cancelAnimationFrame(portraitFrame)
  const preserve = name === page && (name === 'page garage' || name === 'page courses')
  const columns = ['.driver', '.settings', '.roster', '.tracks']
  const offsets = preserve ? columns.map((selector) => app.querySelector(selector)?.scrollTop) : []
  const top = preserve ? app.scrollTop : 0
  page = name
  app.className = name
  app.innerHTML = html
  app.scrollTop = top
  offsets.forEach((offset, i) => {
    if (offset) app.querySelector(columns[i])!.scrollTop = offset
  })
}
const seat = (i: number): Driver => ({
  id: i === 0 ? profile.id : (profile.id + 10 * i + i) % 30,
  style: i ? 0 : profile.style,
  skin: i ? 0 : profile.skin,
  ai: false,
})
const choice = (id: string, items: string[], index: number) => picker(id, items, index)
function stopRace() {
  cancelAnimationFrame(frame)
  frozenFrame = -1
  pauseNotice = 0
  game = undefined
  paused = false
  controls.enabled = false
  controls.clear()
  fx.stop()
  canvas.hidden = true
  dialog.close()
}
function leave() {
  network?.destroy()
  network = undefined
  pending = false
  server = ''
  seq = 0
  assigned = []
  grid = new Grid([])
  lastHost = 0
  padAudio = new PadAudio(fx)
  cup = undefined
  resuming = false
  committed = false
  waiting = false
  controls.stop()
  stopRace()
}
function home() {
  leave()
  scene(
    'home',
    `<div class="tools"><button class="about-trigger" data-act="about" aria-haspopup="dialog">遊戲介紹</button>${audioButton('sound') + audioButton('music') + icon('help', 'HelpCircle', '操作說明') + icon('fullscreen', 'Maximize', '全螢幕')}</div>
 <div class="splash">
 <div class="brand"><h1><span>三界</span>卡丁車</h1><div>${flag} TRIWORLD KART ${flag}</div></div>
 <div class="menus">${homeButton('solo', 'Flag', '單人競速', '1P') + homeButton('local', 'Users', '本機多人', '2–4P') + homeButton('lan', 'Wifi', '區網對戰', '12P') + homeButton('profile', 'Trophy', '職涯收藏', '')}</div>
 </div><footer><span>${ic('Gamepad2')} ${esc(profile.name)}</span><span>${ic('Trophy')} ${profile.wins} 勝</span><small>V${__VERSION__}　${__BUILD__}</small></footer>`,
  )
}
function lan() {
  leave()
  scene(
    'page',
    `${title('區網對戰', 'home')}<div class="panel small">
 <h3>一起上場</h3><p>連上允許裝置互連的同一個 Wi-Fi。手機開房請先載入 HTTPS 網頁，再逐台互掃邀請碼。</p>
 ${next('host', '建立房間')}${b('join', ic('ScanLine') + '加入比賽', 'wide')}${b('pad', ic('Smartphone') + '手機當手把', 'wide')}
 ${resumeOptions()}<p class="hint">Mac App 能在可信任的區網提供離線網址。用手機相機掃一次即可觸控遊玩。區網 HTTP 連線不加密。</p></div>`,
  )
}
function resumeOptions() {
  const c = db.checkpoint
  return (
    (c && validateCup(c) && c.index < c.stages.length
      ? `<div class="resume">${b('resume', '接續第 ' + (c.index + 1) + ' 站 · ' + tracks[c.stages[c.index]].name, 'primary')}${b('exportCup', '匯出賽程')}</div>`
      : '') + b('loadCup', '匯入續跑賽程', 'quiet')
  )
}
function prepare(type: typeof kind) {
  leave()
  kind = type
  seatsForSaves = [db.current, -1, -1, -1]
  controls.pads = [0, 1, 2, 3]
  career = false
  active = 0
  track = 0
  mode = 'item'
  laps = 3
  schedule = tour = 0
  custom = []
  fill = true
  local = Array.from({ length: kind === 'local' ? 2 : 1 }, (_, i) => seat(i))
  garage()
}
function padMenu() {
  leave()
  kind = 'pad'
  padSlot = 0
  local = [seat(0)]
  scene(
    'page',
    title('手機當手把', 'lan') +
      `<div class="panel small"><h3>選擇要控制的席位</h3>${picker('padSlot', ['P1', 'P2', 'P3', 'P4'], padSlot)}<p>請先讓房主選好人數，開啟手把邀請。手機只傳送這個席位的操作。</p>${next('connect', '配對手把')}</div>`,
  )
}
const multi = () => kind !== 'solo' && !career
function garage() {
  const d = local[active],
    a = drivers[d.id]
  const chooseCount = multi()
    ? field(
        '同機人數',
        'count',
        kind === 'local' ? ['2 人', '3 人', '4 人'] : ['1 人', '2 人', '3 人', '4 人'],
        local.length - (kind === 'local' ? 2 : 1),
      )
    : ''
  scene(
    'page garage',
    `${title('選擇車手', kind === 'host' || kind === 'join' ? 'lan' : 'home', chooseCount)}
 <div class="garagemain"><aside class="driver" style="--driver:${a.color}">${
   multi()
     ? choice(
         'seat',
         local.map((_, i) => 'P' + (i + 1)),
         active,
       )
     : ''
 }
 <div class="heroDriver" data-driver="${d.id}">${a.icon}</div>
 <div class="driverName"><small>${worlds[a.world]}　 /　NO. ${String(d.id + 1).padStart(2, '0')}</small><h3>${a.name}</h3></div>
 ${field('駕駛風格', 'style', styles, d.style)}${field(
   '車身外觀',
   'skin',
   skins.map((s, i) => (unlocked(seatProfile(active))[i] ? s : s + '（未解鎖）')),
   d.skin ?? 0,
 )}
 ${local.length > 1 ? b('assign', ic('Gamepad2') + ' 手把 ' + (controls.pads[active] + 1) + ' · ' + (seatsForSaves[active] < 0 ? '訪客' : esc(seatProfile(active).name)), 'binding') : ''}
 <small>${guides[active]}</small></aside><div class="roster">${drivers.map((r, i) => b('pick:' + i, `<span data-driver="${i}">${r.icon}</span><small>${r.name}</small>`, 'tile' + (d.id === i ? ' selected' : ''), r.name)).join('')}</div></div>
 <div class="foot"><span>${ic('Users')} ${local.map((r, i) => 'P' + (i + 1) + ' ' + drivers[r.id].name).join('　')}</span>${next(kind === 'join' ? 'connect' : 'courses', kind === 'join' ? '加入房間' : '選擇賽事')}</div>`,
  )
  const ids = [d.id, ...drivers.map((_, i) => i).filter((i) => i !== d.id)]
  const draw = () => {
    if (page !== 'page garage' || d !== local[active] || !ids.length) return
    const v = renderer()
    if (!v) return
    for (const id of ids.splice(0, 3)) {
      const src = v.portrait(id)
      app
        .querySelectorAll<HTMLElement>('[data-driver="' + id + '"]')
        .forEach((el) => (el.innerHTML = `<img src="${src}" alt="">`))
    }
    if (ids.length) portraitFrame = requestAnimationFrame(draw)
  }
  portraitFrame = requestAnimationFrame(draw)
}
const options = () => Object.keys(modes).filter((m) => kind === 'solo' || m !== 'time') as Mode[]
const rounds = () =>
  schedule === 1 ? series(3)[tour] : schedule === 2 ? series(5)[tour] : schedule === 3 ? custom : [track]
const raceNotes: Record<Mode, string> = {
  item: '開過「？」箱取得道具。按空白鍵或點「道具」使用。',
  race: '沒有攻擊道具。靠切線、甩尾與加速帶取勝。',
  party: '開過「？」箱有機會抽到換位器、龍捲風或磁力場。按空白鍵或點「道具」使用。',
  team: '依席位分成紅藍兩隊，累計全隊名次積分。',
  battle: '三分鐘內爭取最高分。每車三格生命，擊倒後三秒重生。',
  survival: '三格生命，被擊倒即觀戰。最後存活者獲勝。',
  time: '獨自挑戰單場紀錄。不同圈數分開計時。',
}
function courses() {
  const w = tracks[track].world,
    ar = arena(mode),
    free = !ar && mode !== 'time',
    fixed = schedule === 1 || schedule === 2
  const count = schedule === 1 ? 10 : 6
  const tiles = ar ? [30, 31, 32] : Array.from({ length: 10 }, (_, i) => i + w * 10)
  scene(
    'page courses',
    `${title('選擇賽事', 'garage', icon('help', 'HelpCircle', '操作說明'))}
 <div class="coursebody"><div class="settings">
 ${field(
   '比賽規則',
   'mode',
   options().map((m) => modes[m]),
   options().indexOf(mode),
 )}
 <p>${raceNotes[mode]}</p>
 ${free ? field('賽程', 'schedule', ['自由單場', '三站短盃', '五站長盃', '自訂盃賽', ...(kind === 'solo' ? ['職涯挑戰'] : [])], schedule) : ''}
 ${!ar ? field('比賽圈數', 'laps', ['1 圈', '2 圈', '3 圈', '4 圈', '5 圈'], laps - 1) : ''}
 ${kind !== 'solo' ? field('AI 補位', 'fill', ['只限真人', '補至 12 人'], +fill) : ''}
 ${
   fixed
     ? field(
         '選擇盃賽',
         'tour',
         Array.from({ length: count }, (_, i) => '第 ' + (i + 1) + ' 盃'),
         tour,
       )
     : ''
 }
 ${career ? '<p>每個世界選一場挑戰，拿下前三名即可收藏該世界的獎牌。</p>' : ''}
 ${mode === 'time' ? '<p>最佳紀錄　' + format(profile.time[track + '-' + laps]) + '</p>' : ''}
 ${schedule === 3 ? b('undo', '移除最後一站', 'quiet') : ''}
 </div><div class="tracks">
 ${ar ? '' : fixed ? '<h3>賽程路線</h3>' : picker('world', worlds, w)}
 <div class="trackgrid ${ar || fixed ? 'few' : ''}">${(fixed ? rounds() : tiles).map((t) => courseTile(t, !fixed && schedule !== 3 && track === t)).join('')}</div>
 ${
   schedule === 3
     ? `<p>點選賽道依序加入（最多 30 站）　${rounds()
         .map((i) => tracks[i].name)
         .join(' → ')}</p>`
     : ''
 }
 </div></div>
 <div class="foot"><span>${ic('Map')} ${rounds().length} 站　${modes[mode]}</span>${next('go', kind === 'host' || kind === 'local' ? '進入大廳' : '開始比賽')}</div>`,
  )
}
function profilePage() {
  const p = profile
  const medal = ['尚未挑戰', '銅牌', '銀牌', '金牌']
  scene(
    'page',
    `${title('職涯收藏', 'home', next('career', '挑戰職涯'))}
 <div class="panel collection">
 ${field(
   '本機車手',
   'save',
   db.list.map((s, i) => 'P' + (i + 1) + '  ' + esc(s.name)),
   db.current,
 )}
 <div class="stats">${[p.races, p.wins, p.podium, p.cups].map((v, i) => `<div><strong>${v}</strong>${['完成比賽', '單場勝利', '登上頒獎台', '盃賽冠軍'][i]}</div>`).join('')}</div>
 <h3>世界獎牌</h3><div class="medals">${worlds.map((w, i) => `<div class="medal m${p.medals[i]}">${ic('Medal')}${w}<b>${medal[p.medals[i]]}</b></div>`).join('')}</div>
 <h3>成就與外觀</h3>${['完成第一場競賽', '贏得一場比賽', '收集三個世界的職涯獎牌'].map((s, i) => `<p>${unlocked(p)[i + 1] ? '✓' : '○'}　${s}　·　${skins[i + 1]}</p>`).join('')}
 <details><summary>個人計時紀錄　${Object.keys(p.time).length} 筆</summary>${Object.entries(p.time)
   .map(([k, t]) => `<p>${tracks[+k.split('-')[0]].name}　${k.split('-')[1]} 圈　${format(t)}</p>`)
   .join('')}</details>
 <h3>本機進度</h3><div class="row">${b('new', '新增車手') + b('rename', '改名') + b('export', ic('Download') + '匯出備份') + b('import', ic('Upload') + '匯入備份')}</div>
 <p>進度自動儲存在這台裝置。換裝置、換網址或清除資料前，請先匯出備份。</p>${resumeOptions()}</div>`,
  )
}
function download(value: unknown, name: string) {
  const a = document.createElement('a')
  a.download = 'Triworld-' + name + '.json'
  a.href = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' }))
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 15000)
}
function loadFile(asCup: boolean) {
  const file = document.createElement('input')
  file.type = 'file'
  file.accept = '.json,application/json'
  file.onchange = async () => {
    const f = file.files?.[0]
    if (!f) return
    try {
      if (f.size > 65536) throw Error()
      const text = await f.text()
      if (asCup) {
        const c = JSON.parse(text)
        if (!validateCup(c) || c.mode === 'time' || c.index >= c.stages.length || c.drivers[0].ai)
          throw Error()
        if (!confirm('要接續「' + tracks[c.stages[c.index]].name + '」並替換本機續跑賽程嗎？')) return
        db.checkpoint = c
        await store()
        lan()
      } else {
        review = readSave(text)
        modal(
          `<h3>預覽備份</h3><p>${esc(review.name)}　完成 ${review.races} 場，獲勝 ${review.wins} 場，${review.cups} 座獎盃。</p><p>將另存一份，保留目前的進度。</p>${next('accept', '匯入為新車手')}`,
        )
      }
    } catch {
      say('備份不完整、超過 64 KB 或版本不相容。原資料已保留。')
    }
  }
  file.click()
}

let invitation = 'race',
  destination = -1,
  disconnectAt = 0
const clients = () => [...grid.members].filter(([, m]) => !m.pad)
function tell(data: unknown) {
  network?.sendMany(
    clients().map(([peer]) => peer),
    data,
  )
}
function initNet() {
  if (network) return network
  grid = new Grid(local)
  network = new Network({
    open: (peer) => {
      if (pending) {
        server = peer
        pending = false
        lastHost = performance.now()
        network?.send(peer, {
          k: 'hello',
          version: __BUILD__,
          drivers: kind === 'pad' ? [] : local,
          pad: kind === 'pad' ? padSlot : null,
        })
      } else
        setTimeout(() => {
          if (!grid.members.has(peer) && server !== peer) network?.drop(peer)
        }, 10000)
    },
    close: (peer) => {
      if (peer === server) {
        if (!game && page !== 'page result') lost()
        return
      }
      grid.remove(peer)
      if (!cup) grid.compact()
      if (page === 'page lobby') lobby()
      if (
        game &&
        !committed &&
        !server &&
        cup &&
        cup.drivers.some(
          (d, i) => !d.ai && i >= local.length && !clients().some(([, m]) => m.seats.includes(i)),
        )
      ) {
        tell({ k: 'regroup' })
        stopRace()
        resuming = true
        kind = 'host'
        lobby()
        say('玩家離線。重新邀請後重跑本站，保留前站積分。')
      }
    },
    message: receive,
  })
  return network
}
function reject(peer: string, text: string) {
  network?.send(peer, { k: 'error', text })
  setTimeout(() => network?.drop(peer), 600)
}
function receive(peer: string, msg: unknown) {
  if (!record(msg)) return
  if (peer === server) {
    receiveHost(msg)
    return
  }
  if (msg.k === 'hello' && !grid.members.has(peer)) {
    if (msg.version !== __BUILD__) return reject(peer, '版本不符。請更新至相同遊戲版本。')
    const pad = msg.pad === null ? undefined : msg.pad
    if (
      (pad !== undefined && !isInt(pad, 3)) ||
      page !== 'page lobby' ||
      (pad === undefined ? invitation !== 'race' || !!server || kind !== 'host' : invitation !== 'pad' + pad)
    )
      return reject(peer, '請確認邀請類型、席位和房間狀態。')
    let restore: number[] | undefined
    if (resuming && cup && pad === undefined && Array.isArray(msg.drivers)) {
      const index = destination
      if (index < local.length || msg.drivers.length + index > cup.drivers.length)
        return reject(peer, '續跑席位不足，請房主重新分配。')
      restore = msg.drivers.map((_, i) => index + i)
      if (restore.some((id) => cup!.drivers[id].ai)) return reject(peer, '續跑席位與原本玩家數不符。')
    }
    const seats = grid.take(peer, msg.drivers, pad as number | undefined, restore)
    if (!seats) return reject(peer, '房間已滿或席位無法使用。')
    invitation = 'closed'
    network?.send(peer, { k: 'accepted', seats })
    lobby()
    return
  }
  const member = grid.members.get(peer)
  if (!member) return
  if (msg.k === 'input') grid.feed(peer, msg.inputs, msg.seq, performance.now())
  if (msg.k === 'ready' && !member.pad && game?.done && msg.key === cup?.key && msg.round === cup?.index)
    acknowledged.add(peer)
}
function receiveHost(m: Record<string, unknown>) {
  const now = performance.now()
  if (m.k === 'error' && typeof m.text === 'string') {
    const text = m.text.slice(0, 80)
    lan()
    say(text)
    return
  }
  if (
    m.k === 'accepted' &&
    !assigned.length &&
    !game &&
    Array.isArray(m.seats) &&
    new Set(m.seats).size === local.length &&
    m.seats.length === local.length &&
    m.seats.every((i) => isInt(i, 11))
  ) {
    lastHost = now
    assigned = m.seats
    if (kind === 'pad') {
      padScreen()
      return
    }
    lobby()
    return
  }
  if (!assigned.length) return
  if (m.k === 'ping' && (!game || committed)) {
    lastHost = now
    if (kind === 'pad' && m.idle === true) fx.stop()
    return
  }
  if (m.k === 'regroup' && game) {
    stopRace()
    cup = undefined
    committed = false
    lastHost = now
    lobby()
    return
  }
  if (kind === 'pad') {
    if (padAudio.receive(m)) lastHost = now
    return
  }
  if (
    m.k === 'lobby' &&
    !game &&
    page === 'page lobby' &&
    Array.isArray(m.seats) &&
    new Set(m.seats).size === local.length &&
    m.seats.length === local.length &&
    m.seats.every((i) => isInt(i, 11))
  ) {
    assigned = m.seats
    lastHost = now
    if (page === 'page lobby') lobby()
    return
  }
  if ((m.k === 'start' || m.k === 'snap') && validateCup(m.cup) && m.cup.index < m.cup.stages.length) {
    const c = m.cup
    if (
      c.mode === 'time' ||
      assigned.some((i) => i >= c.drivers.length || c.drivers[i].ai) ||
      !validState(m.s, c)
    )
      return
    if (
      game &&
      cup?.key === c.key &&
      cup.index === c.index &&
      (m.s.frame < game.frame || (m.s.frame === game.frame && !m.s.done && m.paused !== true && !paused))
    )
      return
    if (game && !committed && (cup?.key !== c.key || cup.index !== c.index)) return
    if (!game || cup?.key !== c.key || cup?.index !== c.index) {
      if (cup?.key === c.key && c.index < cup.index) return
      cup = c
      startView(m.s)
    }
    lastHost = now
    game = m.s
    if (!paused && m.paused === true) fx.stop()
    paused = m.paused === true
    const cues = cursor.read(m.audio, game.frame, assigned)
    if (!paused) fx.cues(cues)
    forwardAudio(game, m.audio, m.commit === true && game.done)
    if (game.done) {
      network?.send(server, { k: 'ready', key: c.key, round: c.index })
      if (m.commit === true && !committed) results()
    }
  }
}
function padScreen() {
  controls.enabled = true
  controls.count = 1
  scene(
    'pad',
    `<div class="bar">${back('quit')}<h2>P${padSlot + 1} · 手機手把</h2>${icon('tilt', 'Smartphone', '感應轉向') + b('auto', controls.auto ? '自動油門 ✓' : '手動油門')}</div><div class="center"><strong>${ic('Gamepad2')} 已連線</strong><div class="pad-audio">${audioButton('sound') + audioButton('music')}</div></div>${touchControls()}`,
  )
}
function localInputs() {
  const now = performance.now()
  return local.map((_, i) => grid.at(i, now) ?? controls.read(i))
}
function lobby() {
  const guest = !!server,
    restored = resuming && cup
  if (!guest) for (const [id, m] of clients()) network?.send(id, { k: 'lobby', seats: m.seats })
  const occupied = grid.members
  const options = restored
    ? cup!.drivers
        .map((d, i) =>
          !d.ai && i >= local.length && ![...occupied.values()].some((m) => m.seats.includes(i)) ? i : -1,
        )
        .filter((i) => i >= 0)
    : []
  if (!options.includes(destination)) destination = options[0] ?? -1
  const list = restored ? cup!.drivers : grid.drivers
  scene(
    'page lobby',
    title(guest ? '已加入房間' : '賽前大廳', 'quit', icon('help', 'HelpCircle', '操作說明')) +
      `<div class="panel small">
 <h3>${guest ? '等待房主開始比賽' : restored ? '接續第 ' + (cup!.index + 1) + ' 站' : modes[mode] + '　·　' + rounds().length + ' 站'}</h3>
 ${list
   .map((d, i) => {
     if (d.ai) return ''
     const member = [...occupied.values()].find((m) => m.seats.includes(i))
     const label = i < local.length ? (member ? '手機手把已連線' : '本機') : member ? '已連線' : '等候中'
     return `<div class="member"><b>P${(guest ? assigned[i] : i) + 1}</b> ${drivers[d.id].icon} ${drivers[d.id].name}<span>${label}</span>${i < local.length && !member ? b('padInvite:' + i, '配對本機手把 P' + (i + 1)) : ''}</div>`
   })
   .join('')}
 ${restored && options.length ? `<label class="field">下一組起始席位<select data-field="restore">${options.map((i) => `<option value="${i}" ${i === destination ? 'selected' : ''}>P${i + 1}</option>`).join('')}</select></label>` : ''}
 ${!guest && kind === 'host' ? b('invite', ic('Plus') + '邀請玩家', 'wide') : ''}
 ${guest ? '<p>請保持這個畫面，開始時會自動進入賽道。</p>' : next('start', '開始比賽')}
 <p class="hint">配對手把時，手機請選「手機當手把」和相同 P 編號。每次邀請一台裝置。</p>
 </div>`,
  )
}
function go() {
  if (!rounds().length) {
    say('請先加入至少一條賽道。')
    return
  }
  profile.id = local[0].id
  profile.style = local[0].style
  profile.skin = local[0].skin ?? 0
  store()
  grid = new Grid(local)
  if (kind === 'solo') start()
  else {
    initNet()
    lobby()
  }
}
function start() {
  if (!renderer()) return
  if (!cup) {
    const roster = grid.drivers.slice()
    if (fill && mode !== 'time')
      for (let i = 0; roster.length < 12; i++) {
        const id = (i * 7 + track + 1) % 30
        if (!roster.some((d) => d.id === id)) roster.push({ id, style: i % 5, ai: true })
      }
    if (roster.length === 1 && mode !== 'time') {
      say('請邀請朋友或開啟 AI 補位。')
      return
    }
    cup = makeCup(rounds().slice(), mode, laps, roster)
  }
  if (resuming) {
    const open = cup.drivers.some(
      (d, i) => !d.ai && i >= local.length && !clients().some(([, m]) => m.seats.includes(i)),
    )
    if (open) {
      say('請先讓所有真人席位加入，或改用新的賽程。')
      return
    }
  }
  assigned = local.map((_, i) => i)
  const race = createRace({
    track: cup.stages[cup.index],
    mode: cup.mode,
    laps: cup.laps,
    drivers: cup.drivers,
  })
  // Only the host draws the race seed. Peers receive it in the authoritative snapshot.
  race.seed = crypto.getRandomValues(new Uint32Array(1))[0]
  startView(race)
  broadcast()
}
let accumulated = 0,
  prev = 0,
  doneAt = 0,
  lastPaint = 0
const acknowledged = new Set<string>()
function forwardAudio(s: State, audio: unknown, done: boolean) {
  // Pads can belong to the host or a guest's local split screen.
  for (const [peer, m] of grid.members) {
    if (!m.pad) continue
    const seat = assigned[m.seats[0]]
    if (!s.cars[seat]) continue
    network?.send(peer, {
      k: 'audio',
      round: audioRound,
      frame: s.frame,
      speed: Math.min(80, Math.round(Math.abs(s.cars[seat].speed))),
      paused,
      done,
      audio: forPad(audio, s.frame, seat),
    })
  }
}
function broadcast() {
  if (!game || !cup || server) return
  const audio = raceAudio.recent(game.frame)
  tell({ k: 'snap', s: game, cup, paused, commit: committed, audio })
  forwardAudio(game, audio, committed)
}
function preserve(c: Cup) {
  if (c.stages.length <= 1) return
  if (c.index >= c.stages.length) {
    if (db.checkpoint?.key === c.key) delete db.checkpoint
  } else db.checkpoint = c
}
function startView(s: State) {
  stopRace()
  if (!renderer()) return
  game = s
  raceAudio = new RaceAudio()
  cursor = new AudioCursor()
  audioRound++
  committed = false
  doneAt = 0
  acknowledged.clear()
  waiting = false
  disconnectAt = 0
  canvas.hidden = false
  controls.count = local.length
  controls.enabled = true
  scene('playing', hud(s, assigned, showTouch))
  preserve(cup!)
  if (cup!.stages.length > 1) void store()
  accumulated = 0
  prev = performance.now()
  frame = requestAnimationFrame(loop)
}
function lost() {
  const keep = db.checkpoint
  lan()
  say(keep ? '連線中斷，已保留站次。請重新配對並續跑。' : '已失去連線，請重新開房配對。')
}
function observe(t: number) {
  if (!server || !lastHost) return false
  if (!clock(lastHost, t)) {
    lost()
    return true
  }
  const stale = stalled(lastHost, t)
  if (stale) {
    if (!waiting) fx.stop()
    waiting = true
    say('等待房主重新連線　' + clock(lastHost, t) + ' 秒')
  } else if (waiting) {
    waiting = false
    toast.className = ''
  }
  return stale
}
// Keep the network clock alive during a pause, but reuse the frozen WebGL frame.
let frozenFrame = -1
let pauseNotice = 0
window.addEventListener('resize', () => (frozenFrame = -1))
function loop(t: number) {
  if (!game || page !== 'playing') return
  frame = requestAnimationFrame(loop)
  const delta = Math.min(0.15, (t - prev) / 1000)
  prev = t
  if (server && observe(t)) return
  const s = game
  if (!server && !paused && !s.done) {
    accumulated += delta
    // On high-refresh displays a render frame can contain zero simulation steps.
    if (accumulated >= 1 / 60) {
      const inputs = localInputs()
      for (let i = local.length; i < s.cars.length; i++) inputs.push(grid.at(i, t) ?? empty())
      while (accumulated >= 1 / 60) {
        raceAudio.step(s, inputs)
        accumulated -= 1 / 60
      }
      fx.cues(cursor.read(raceAudio.recent(s.frame), s.frame, assigned))
    }
  }
  if (!server && s.done && !committed) {
    if (!doneAt) doneAt = t
    if (clients().every(([peer]) => acknowledged.has(peer))) {
      results()
      broadcast()
      return
    }
    if (t - doneAt > 30000) {
      lost()
      return
    }
  }
  if (paused && server && (!pauseNotice || t - pauseNotice > 3000)) {
    say('房主已暫停比賽')
    pauseNotice = t
  } else if (!paused && pauseNotice) {
    if (toast.textContent === '房主已暫停比賽') toast.className = ''
    pauseNotice = 0
  }
  if (paused && frozenFrame === s.frame) return
  frozenFrame = paused ? s.frame : -1
  const cameras = assigned.map((i) => (s.cars[i].out ? (s.order.find((j) => !s.cars[j].out) ?? i) : i))
  view!.render(s, cameras)
  if (paused || t - lastPaint > 55) {
    lastPaint = t
    updateHud(s, assigned)
    if (!paused && !s.done) fx.drive(s.frame, Math.max(...assigned.map((i) => Math.abs(s.cars[i].speed))))
    else if (s.done) fx.coast()
    if (s.done && !committed) say('正在確認各裝置的成績…')
  }
}
async function results() {
  if (!cup || !game || committed) return
  committed = true
  controls.enabled = false
  fx.coast()
  fx.beep(950, 0.35)
  dialog.close()
  cancelAnimationFrame(frame)
  const s = game,
    c = cup,
    after = finishStage(c, s.order, c.index),
    k = assigned[0],
    rank = s.order.indexOf(k) + 1
  const done = after.index === c.stages.length
  const sorted = s.order.slice().sort((a, b) => after.points[b] - after.points[a])
  const team = s.config.mode === 'team',
    totals = teamTotal(after.points)
  const stageWon = s.teamScores[k % 2] > s.teamScores[1 - (k % 2)]
  const overallWon = totals[k % 2] > totals[1 - (k % 2)]
  const old = unlocked(profile)
  if (s.config.mode !== 'time' || s.cars[k].finish > 0)
    profile = award(
      profile,
      c,
      team ? (stageWon ? 1 : 4) : rank,
      s.cars[k].finish,
      career,
      team ? overallWon : sorted[0] === k,
    )
  assigned.forEach((j, i) => {
    const slot = seatsForSaves[i]
    if (!i || !(slot >= 0) || slot === db.current) return
    const d = c.drivers[j],
      me = { ...db.list[slot], id: d.id, style: d.style, skin: d.skin ?? 0 }
    db.list[slot] = award(
      me,
      c,
      team ? (s.teamScores[j % 2] > s.teamScores[1 - (j % 2)] ? 1 : 4) : s.order.indexOf(j) + 1,
      s.cars[j].finish,
      false,
      team ? totals[j % 2] > totals[1 - (j % 2)] : sorted[0] === j,
    )
  })
  const rewards = unlocked(profile)
    .map((v, i) => (v && !old[i] ? skins[i] : ''))
    .filter(Boolean)
  preserve(after)
  // Commit progress before the results screen offers restart, export or exit.
  await store()
  if (cup !== c || !committed) return
  const cols = done && c.stages.length > 1 ? sorted : s.order
  const winner = team
    ? totals[0] === totals[1]
      ? '兩隊平手'
      : totals[0] > totals[1]
        ? '紅隊獲勝'
        : '藍隊獲勝'
    : s.config.mode === 'time'
      ? '計時完成'
      : done && c.stages.length > 1
        ? '盃賽總排名'
        : '第 ' + rank + ' 名'
  scene(
    'page result',
    `<div class="panel small"><h3>${ic('Trophy')} ${winner}</h3>
 <p>${tracks[c.stages[c.index]].name}　·　${c.index + 1} / ${c.stages.length} 站　${team ? '總分 ' + totals.join(' 比 ') : ''}</p>
 ${career ? '<p>本場挑戰' + (rank <= 3 ? '成功！已收藏獎牌' : '未達成，進入前三名可獲獎牌') + '。下一個目標　' + worlds[profile.medals.findIndex((m) => !m) === -1 ? (tracks[c.stages[c.index]].world + 1) % 3 : profile.medals.findIndex((m) => !m)] + '</p>' : ''}
 ${rewards.length ? '<p>已解鎖　' + rewards.join('、') + '</p>' : ''}
 ${cols.map((j, i) => `<div class="member ${assigned.includes(j) ? 'mine' : ''}"><b>${i + 1}</b> ${drivers[c.drivers[j].id].name} ${team ? (j % 2 ? '藍' : '紅') : ''} <span>${arena(c.mode) ? s.cars[j].score + ' 分' : format(s.cars[j].finish)} ${c.stages.length > 1 ? ' · ' + after.points[j] + ' pt' : ''}</span></div>`).join('')}
 ${server ? '<p>等候房主開始下一場。</p>' : next('continue', done ? '再賽一次' : '前往下一站')}
 ${b('quit', '回主選單', 'wide')}</div>`,
  )
}
function pause() {
  if (!game || page !== 'playing' || committed) return
  if (!server) {
    paused = true
    fx.stop()
  }
  controls.enabled = false
  controls.clear()
  modal(`<h3>${server ? '比賽進行中' : '已暫停'}</h3><p>${tracks[game.config.track].name}　${modes[game.config.mode]}</p>
 ${next('close', '繼續比賽')}<div class="audio-row">${audioButton('sound', true) + audioButton('music', true)}</div>${b('auto', controls.auto ? '關閉自動油門' : '啟用自動油門', 'wide') + b('touch', showTouch ? '隱藏觸控鍵' : '顯示觸控鍵', 'wide') + b('quit', '回主選單', 'wide')}`)
}
function closeModal() {
  dialog.close()
  if (page === 'playing') {
    if (!server) paused = false
    controls.enabled = true
    prev = performance.now()
  }
}
setInterval(() => {
  const now = performance.now()
  if (!network) return
  if (server && page !== 'playing' && observe(now)) return
  if (server && assigned.length)
    network.send(server, {
      k: 'input',
      seq: ++seq,
      inputs: controls.enabled ? localInputs() : local.map(empty),
    })
  if (now - disconnectAt > 500) {
    disconnectAt = now
    if (!game || committed) for (const p of grid.members.keys()) network.send(p, { k: 'ping', idle: !game })
  }
}, 33)
setInterval(() => {
  if (network && !server && game && !document.hidden && (!committed || performance.now() - doneAt < 3000))
    broadcast()
}, 50)

async function action(key: string) {
  const [a, value] = key.split(':'),
    i = Number(value)
  switch (a) {
    case 'solo':
    case 'local':
    case 'host':
    case 'join':
      prepare(a)
      break
    case 'home':
    case 'quit':
      home()
      break
    case 'lan':
      lan()
      break
    case 'pad':
      padMenu()
      break
    case 'padSlot':
      padSlot = i
      app.querySelectorAll('.segments button').forEach((e, n) => e.classList.toggle('on', n === i))
      break
    case 'connect':
      pending = true
      await initNet().join()
      break
    case 'padInvite':
      invitation = 'pad' + i
      await initNet().invite()
      break
    case 'invite':
      invitation = 'race'
      await initNet().invite()
      break
    case 'profile':
      profilePage()
      break
    case 'new': {
      const p = fresh()
      p.name = '車手 ' + (db.list.length + 1)
      db.current = db.list.push(p) - 1
      profile = p
      await store()
      profilePage()
      break
    }
    case 'rename':
      modal(
        `<h3>變更名稱</h3><input id="newname" maxlength="16" value="${esc(profile.name)}">${next('renameOK', '儲存')}`,
      )
      break
    case 'renameOK': {
      const value = dialog.querySelector('input')!.value.trim()
      if (!/^[-\p{L}\p{N} _]{1,16}$/u.test(value)) {
        say('請使用中英文字母、數字、空格或短橫線。')
        return
      }
      profile.name = value
      await store()
      dialog.close()
      profilePage()
      break
    }
    case 'export':
      download(profile, 'save')
      break
    case 'exportCup':
      download(db.checkpoint, 'cup')
      break
    case 'loadCup':
      loadFile(true)
      break
    case 'import':
      loadFile(false)
      break
    case 'accept':
      if (review) {
        db.current = db.list.push(review) - 1
        profile = review
        review = undefined
        await store()
        dialog.close()
        profilePage()
      }
      break
    case 'resume': {
      const c = db.checkpoint
      if (!c || !validateCup(c)) return
      modal(
        `<h3>接續比賽</h3><p>請依原本的席位分配重新邀請。房主控制前幾席？</p>${c.drivers
          .slice(0, 4)
          .map((d, n) => (d.ai ? '' : b('restore:' + (n + 1), n + 1 + ' 人同機', 'wide')))
          .join('')}`,
      )
      break
    }
    case 'restore': {
      const c = db.checkpoint
      if (!c || !validateCup(c)) return
      leave()
      kind = 'host'
      seatsForSaves = [db.current, -1, -1, -1]
      cup = c
      local = c.drivers.slice(0, i)
      career = false
      resuming = true
      mode = c.mode
      track = c.stages[c.index]
      initNet()
      lobby()
      break
    }
    case 'career':
      prepare('solo')
      schedule = 4
      career = true
      track =
        Math.max(
          0,
          profile.medals.findIndex((m) => !m),
        ) * 10
      break
    case 'garage':
      garage()
      break
    case 'assign': {
      const saves =
        active === 0
          ? '<p>主車手　' + esc(profile.name) + '</p>'
          : field(
              '本機存檔',
              'bindSave',
              ['訪客（不存檔）', ...db.list.map((p) => esc(p.name))],
              seatsForSaves[active] + 1,
            )
      modal(
        `<h3>P${active + 1} 操作與存檔</h3>${field(
          '手把編號',
          'bindGamepad',
          [1, 2, 3, 4].map((n) => '手把 ' + n),
          controls.pads[active],
        )}${saves}<p>選擇已使用的手把會交換編號。第一次使用可到職涯收藏新增車手。</p>${next('assignedOK', '確認')}`,
      )
      break
    }
    case 'assignedOK': {
      const ix = Number(dialog.querySelector<HTMLSelectElement>('[data-field=bindGamepad]')!.value)
      const other = controls.pads.indexOf(ix)
      controls.pads[other] = controls.pads[active]
      controls.pads[active] = ix
      const save = dialog.querySelector<HTMLSelectElement>('[data-field=bindSave]')
      if (save) {
        const n = Number(save.value) - 1
        if (n >= 0 && seatsForSaves.some((v, k) => k !== active && k < local.length && n === v)) {
          alert('這個存檔已經綁定其他席位。')
          return
        }
        seatsForSaves[active] = n
        if (n >= 0) {
          const p = db.list[n]
          local[active] = { id: p.id, style: p.style, skin: p.skin, ai: false }
        }
      }
      dialog.close()
      garage()
      break
    }
    case 'pick':
      local[active].id = i
      garage()
      break
    case 'seat':
      active = i
      garage()
      break
    case 'courses':
      courses()
      break
    case 'world':
      track = i * 10
      courses()
      break
    case 'track':
      if (schedule === 3) {
        if (custom.length < 30) custom.push(i)
        else say('自訂賽程最多 30 站。')
      } else if (schedule !== 1 && schedule !== 2) track = i
      courses()
      break
    case 'undo':
      custom.pop()
      courses()
      break
    case 'go':
      go()
      break
    case 'start':
      start()
      break
    case 'continue':
      if (cup && game) {
        const c = finishStage(cup, game.order, cup.index)
        cup = c.index < c.stages.length ? c : makeCup(c.stages, c.mode, c.laps, c.drivers)
        const missing = cup.drivers.some(
          (d, j) => !d.ai && j >= local.length && !clients().some(([, m]) => m.seats.includes(j)),
        )
        if (missing) {
          tell({ k: 'regroup' })
          stopRace()
          committed = false
          resuming = true
          kind = 'host'
          lobby()
          say('請重新邀請缺席的玩家。')
        } else start()
      }
      break
    case 'pause':
      pause()
      break
    case 'about':
      about.showModal()
      break
    case 'help':
      modal(help)
      break
    case 'auto':
      controls.auto = !controls.auto
      if (page === 'pad') padScreen()
      else pause()
      break
    case 'touch':
      showTouch = !showTouch
      frozenFrame = -1
      if (game) app.innerHTML = hud(game, assigned, showTouch)
      pause()
      break
    case 'tilt':
      say(await controls.motion())
      break
    case 'close':
      closeModal()
      break
    case 'sound':
    case 'music': {
      fx.toggle(a)
      const active = document.activeElement
      for (const button of document.querySelectorAll<HTMLButtonElement>(`button[data-act="${a}"]`)) {
        const wrapper = document.createElement('div')
        wrapper.innerHTML = audioButton(a, button.classList.contains('audio-option'))
        const updated = wrapper.firstElementChild as HTMLButtonElement
        button.replaceWith(updated)
        if (active === button) updated.focus({ preventScroll: true })
      }
      break
    }
    case 'fullscreen':
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
      else say('請使用瀏覽器的全螢幕模式，或加入主畫面。')
      break
  }
}
document.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLButtonElement>('button[data-act]')
  if (!el) return
  const key = el.dataset.act!
  fx.start()
  void action(key).catch((err) => {
    console.error(err)
    say('操作未完成，請重試。')
  })
  if (key !== 'sound' && key !== 'music') fx.beep(425, 0.055)
})
// On mobile, a system interruption may suspend audio without leaving the race.
function resumeRaceAudio() {
  if (controls.enabled) fx.start()
}
window.addEventListener('keydown', resumeRaceAudio)
window.addEventListener('pointerup', resumeRaceAudio)
document.addEventListener('change', async (e) => {
  const el = e.target as HTMLSelectElement,
    v = Number(el.value)
  if (!el.dataset.field) return
  switch (el.dataset.field) {
    case 'count': {
      const n = v + (kind === 'local' ? 2 : 1)
      for (let i = n; i < 4; i++) seatsForSaves[i] = -1
      local = Array.from({ length: n }, (_, i) => local[i] ?? seat(i))
      active = Math.min(active, n - 1)
      garage()
      return
    }
    case 'style':
      local[active].style = v
      garage()
      return
    case 'bindGamepad':
    case 'bindSave':
      return
    case 'skin':
      if (unlocked(seatProfile(active))[v]) local[active].skin = v
      else say('在職涯收藏中查看解鎖條件。')
      garage()
      return
    case 'restore':
      destination = v
      return
    case 'save':
      db.current = v
      profile = db.list[v]
      await store()
      profilePage()
      return
    case 'mode':
      mode = options()[v]
      track = arena(mode) ? 30 + tracks[track].world : track % 30
      if (arena(mode) || mode === 'time') {
        schedule = 0
        career = false
      }
      break
    case 'fill':
      fill = !!v
      break
    case 'laps':
      laps = v + 1
      break
    case 'schedule':
      tour = 0
      schedule = v
      career = v === 4
      break
    case 'tour':
      tour = v
      break
  }
  courses()
})
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  closeModal()
})
window.addEventListener('keydown', (e) => {
  if (
    dialog.open ||
    about.open ||
    e.repeat ||
    document.querySelector('.nw-layer[open]') ||
    e.defaultPrevented
  )
    return
  if (e.key === 'Escape' && page === 'playing') {
    e.preventDefault()
    pause()
  }
  if (page === 'home' && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault()
    const items = Array.from(app.querySelectorAll<HTMLButtonElement>('.menu'))
    const n = items.findIndex((b) => b === document.activeElement)
    items[(n + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus()
  }
})
let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    fx.stop()
    hiddenAt = Date.now()
    if (!server && game && !network) pause()
  } else if (
    page === 'playing' &&
    network &&
    hiddenAt &&
    Date.now() - hiddenAt >= 30000 &&
    (!server || performance.now() - lastHost >= 30000)
  ) {
    lost()
  }
})
window.addEventListener('pagehide', () => {
  fx.stop()
  network?.destroy()
})
async function boot() {
  try {
    const file = localFile?.read()
    if (file === false) throw Error('Mac local save unavailable')
    const saved: Library | undefined = localFile
      ? file
        ? JSON.parse(file)
        : undefined
      : await get<Library>('garage-v1')
    if (saved && isInt(saved.current, saved.list.length - 1)) {
      const list = saved.list.map((p) => {
        try {
          return readSave(JSON.stringify(p))
        } catch {
          blocked = true
          say('部分車手資料無法讀取，已保留原檔。請另行匯出。')
          return fresh()
        }
      })
      db = {
        rev: saved.rev,
        list,
        current: saved.current,
        checkpoint: validateCup(saved.checkpoint) ? saved.checkpoint : undefined,
      }
      profile = db.list[db.current]
    }
  } catch {
    blocked = true
    say('無法開啟本機存檔，請確認瀏覽器儲存權限。')
  }
  if (hasInvite()) lan()
  else home()
}
void boot()

if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  ['http:', 'https:'].includes(location.protocol) &&
  window.isSecureContext
) {
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      if (reg.waiting) say('新版本已下載，關閉所有遊戲分頁後重新開啟即可更新。')
      else if (!navigator.serviceWorker.controller)
        void navigator.serviceWorker.ready.then(() => say('離線資源就緒'))
    })
    .catch(() => say('瀏覽器未允許離線快取。仍可在目前頁面遊玩。'))
}
