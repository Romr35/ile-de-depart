// ============================================================
//  Version PC (Electron) : ouvre la fenêtre du jeu, gère les
//  sauvegardes en fichiers et la connexion à Steam.
// ============================================================
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { Network } = require('./net.cjs');

// ⚠️ Remplace 480 par l'App ID de TON jeu (donné par Steamworks).
//    480 = "Spacewar", le jeu de test officiel de Valve.
const STEAM_APP_ID = 480;

// Tests : ILE_USER_DATA=<dossier> permet de lancer deux jeux avec des
// sauvegardes séparées sur le même PC (hôte + invité).
if (process.env.ILE_USER_DATA) app.setPath('userData', process.env.ILE_USER_DATA);

// --- Steam (facultatif : le jeu marche aussi sans Steam) ---------
let steam = null;
try {
  const steamworks = require('steamworks.js');
  steamworks.electronEnableSteamOverlay(); // overlay Maj+Tab
  steam = steamworks.init(STEAM_APP_ID);
  console.log('Steam connecté :', steam.localplayer.getName());
} catch (e) {
  console.warn('Steam non disponible (normal si Steam est fermé) :', e.message);
}

// --- Sauvegardes : %APPDATA%/<nom du jeu>/saves/*.json -----------
const saveDir = () => path.join(app.getPath('userData'), 'saves');
const saveFile = (key) => path.join(saveDir(), String(key).replace(/[^a-z0-9_-]/gi, '_') + '.json');

ipcMain.on('storage-get', (e, key) => {
  try { e.returnValue = fs.readFileSync(saveFile(key), 'utf8'); } catch { e.returnValue = null; }
});
ipcMain.on('storage-set', (e, key, value) => {
  try {
    fs.mkdirSync(saveDir(), { recursive: true });
    const file = saveFile(key);
    fs.writeFileSync(file + '.tmp', value, 'utf8');   // écriture sûre :
    fs.renameSync(file + '.tmp', file);               // jamais de fichier à moitié écrit
    e.returnValue = true;
  } catch (err) {
    console.error('Sauvegarde impossible :', err);
    e.returnValue = false;
  }
});
ipcMain.on('storage-remove', (e, key) => {
  try { fs.rmSync(saveFile(key), { force: true }); } catch { /* rien */ }
  e.returnValue = true;
});

// --- Succès Steam -------------------------------------------------
ipcMain.on('achievement', (e, id) => {
  if (!steam) return;
  try { steam.achievement.activate(id); } catch (err) { console.warn('Succès refusé :', id, err.message); }
});

// --- Coop (voir electron/net.cjs) ----------------------------------
let win = null;
const network = new Network(() => steam, (event) => {
  if (win && !win.isDestroyed()) win.webContents.send('net-event', event);
});

// Invitation Steam : "+connect_lobby <id>" quand le jeu est lancé depuis
// une invitation, ou évènement quand le jeu est déjà ouvert.
let pendingLobby = null;
const argLobby = process.argv.indexOf('+connect_lobby');
if (argLobby >= 0) pendingLobby = process.argv[argLobby + 1] || null;
if (steam) {
  steam.callback.register(8 /* GameLobbyJoinRequested */, (e) => {
    const lobby = String(e.lobby_steam_id);
    if (win && !win.isDestroyed()) win.webContents.send('net-event', { type: 'steam-join', lobby });
  });
}

// Options de test : --coop-host ou --coop-join=127.0.0.1
const argValue = (name) => {
  const a = process.argv.find((x) => x === name || x.startsWith(name + '='));
  return a ? (a.split('=')[1] || true) : null;
};
let launchCoop = { host: !!argValue('--coop-host'), join: argValue('--coop-join') };

ipcMain.on('net-info', (e) => {
  e.returnValue = {
    steam: !!steam,
    name: steam ? steam.localplayer.getName() : null,
    lobby: pendingLobby,
    launch: launchCoop,
  };
  pendingLobby = null;                       // une seule fois
  launchCoop = { host: false, join: null };
});
ipcMain.on('net-status', (e) => {
  e.returnValue = { mode: network.mode, connected: !!(network.hostSocket || network.hostSteamId) };
});
const reply = (fn) => async (e, ...args) => {
  try { return { ok: true, value: await fn(...args) }; } catch (err) { return { ok: false, error: err.message }; }
};
ipcMain.handle('net-host', reply(() => network.host()));
ipcMain.handle('net-join-lan', reply((address) => network.joinLan(address)));
ipcMain.handle('net-join-steam', reply((lobby) => network.joinSteam(lobby)));
ipcMain.on('net-send', (e, peer, msg, reliable) => network.send(peer, msg, reliable));
ipcMain.on('net-broadcast', (e, msg, reliable) => network.broadcast(msg, reliable));
ipcMain.on('net-invite', () => network.openInvite());
ipcMain.on('net-stop', () => network.stop());

// --- Fenêtre ------------------------------------------------------
ipcMain.on('fullscreen', (e, on) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) w.setFullScreen(!!on);
});
ipcMain.on('quit', () => app.quit());

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#9a7a5c',
    title: 'Île de départ',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // en coop, la partie continue même si la fenêtre n'est pas au premier plan
    },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, '..', 'index.html'));

  // F12 ouvre les outils de développement (uniquement hors version publiée)
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.key === 'F12' && input.type === 'keyDown') win.webContents.toggleDevTools();
    });
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { network.stop(); app.quit(); });
