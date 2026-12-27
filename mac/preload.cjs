const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('kartSave', {
  read: () => ipcRenderer.sendSync('save:load'),
  write: (rev, raw) => ipcRenderer.sendSync('save:write', rev, raw),
})
contextBridge.exposeInMainWorld('kartLAN', {
  list: () => ipcRenderer.invoke('lan:list'),
  invite: (address) => ipcRenderer.invoke('lan:invite', address),
  send: (id, raw) => ipcRenderer.send('lan:send', id, raw),
  drop: (id) => ipcRenderer.send('lan:drop', id),
  cancel: () => ipcRenderer.send('lan:cancel'),
  stop: () => ipcRenderer.send('lan:stop'),
  onEvent: (fn) => {
    const onMessage = (_event, kind, id, raw) => fn(kind, id, raw)
    ipcRenderer.on('lan:event', onMessage)
    return () => ipcRenderer.removeListener('lan:event', onMessage)
  },
})
