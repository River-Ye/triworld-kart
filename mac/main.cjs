const { app, BrowserWindow, ipcMain, session } = require('electron')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { start, addresses } = require('./server.cjs')
const root = join(__dirname, '..', 'dist')
const index = join(root, 'index.html')
const page = pathToFileURL(index).href
let win,
  room,
  starting,
  generation = 0
function trusted(contents) {
  return (
    win && !win.isDestroyed() && contents === win.webContents && contents?.getURL().split('#')[0] === page
  )
}
function allowed(event) {
  return trusted(event.sender) && event.senderFrame === event.sender.mainFrame
}
const storage = require('./library.cjs').library(app.getPath('userData'))
ipcMain.on('save:load', (event) => {
  try {
    event.returnValue = allowed(event) ? storage.read() : false
  } catch {
    event.returnValue = false
  }
})
ipcMain.on('save:write', (event, rev, raw) => {
  event.returnValue = allowed(event) && storage.write(rev, raw)
})
function close() {
  generation++
  const old = room
  room = undefined
  starting = undefined
  void old?.stop()
}
ipcMain.handle('lan:list', (event) => (allowed(event) ? addresses() : []))
ipcMain.handle('lan:invite', async (event, address) => {
  if (!allowed(event) || !addresses().includes(address)) throw new Error('請連上同一個 Wi-Fi')
  if (room && room.address !== address) throw new Error('已開房，請使用相同的網路')
  if (!room) {
    const when = generation
    const emit = (...args) => {
      if (generation === when && win && !win.isDestroyed()) win.webContents.send('lan:event', ...args)
    }
    if (!starting)
      starting = start({
        address,
        root,
        emit,
        onIdle: () => {
          if (when === generation) close()
        },
      })
    let current
    try {
      current = await starting
    } finally {
      if (when === generation) starting = undefined
    }
    if (when !== generation) {
      await current.stop()
      throw new Error('房間已關閉')
    }
    room = current
  }
  return room.invite()
})
ipcMain.on('lan:send', (event, id, raw) => {
  if (allowed(event)) room?.send(id, raw)
})
ipcMain.on('lan:drop', (event, id) => {
  if (allowed(event)) room?.drop(id)
})
ipcMain.on('lan:cancel', (event) => {
  if (!allowed(event)) return
  if (starting) close()
  else room?.cancel()
})
ipcMain.on('lan:stop', (event) => {
  if (allowed(event)) close()
})
function open() {
  win = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 750,
    minHeight: 480,
    show: false,
    backgroundColor: '#0b152a',
    title: '三界卡丁車',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('render-process-gone', close)
  win.webContents.on('did-start-navigation', (_event, _url, inPlace, main) => {
    if (main && !inPlace) close()
  })
  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => {
    close()
    win = undefined
  })
  void win.loadFile(index)
}
app.whenReady().then(() => {
  const ses = session.defaultSession
  ses.setPermissionCheckHandler((wc, permission, _origin, details) => {
    if (!trusted(wc)) return false
    return permission === 'fullscreen' || (permission === 'media' && details.mediaType !== 'audio')
  })
  ses.setPermissionRequestHandler((wc, permission, reply, details) => {
    const video =
      permission === 'media' && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video'
    reply(Boolean(trusted(wc) && (video || permission === 'fullscreen')))
  })
  open()
  app.on('activate', () => {
    if (!win) open()
  })
})
app.on('before-quit', close)
app.on('window-all-closed', () => app.quit())
