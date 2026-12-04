// ============================================================
//  Pont sécurisé entre la fenêtre du jeu et Electron.
//  Expose window.desktop, utilisé par js/platform.js et js/net.js.
// ============================================================
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  storageGet: (key) => ipcRenderer.sendSync('storage-get', key),
  storageSet: (key, value) => ipcRenderer.sendSync('storage-set', key, value),
  storageRemove: (key) => ipcRenderer.sendSync('storage-remove', key),
  unlockAchievement: (id) => ipcRenderer.send('achievement', id),
  setFullscreen: (on) => ipcRenderer.send('fullscreen', on),
  quit: () => ipcRenderer.send('quit'),

  // Coop
  net: {
    info: () => ipcRenderer.sendSync('net-info'),
    status: () => ipcRenderer.sendSync('net-status'),
    host: () => ipcRenderer.invoke('net-host'),
    joinLan: (address) => ipcRenderer.invoke('net-join-lan', address),
    joinSteam: (lobby) => ipcRenderer.invoke('net-join-steam', lobby),
    send: (peer, msg, reliable = true) => ipcRenderer.send('net-send', peer, msg, reliable),
    broadcast: (msg, reliable = true) => ipcRenderer.send('net-broadcast', msg, reliable),
    invite: () => ipcRenderer.send('net-invite'),
    stop: () => ipcRenderer.send('net-stop'),
    onEvent: (fn) => ipcRenderer.on('net-event', (e, event) => fn(event)),
  },
});
