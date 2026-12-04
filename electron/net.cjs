// ============================================================
//  Réseau de la coop (côté Electron).
//  Deux façons de se connecter, utilisables en même temps par l'hôte :
//   - Réseau local / IP : connexion TCP directe (port 47800).
//   - Steam : salon d'amis + paquets P2P (passe par les serveurs
//     relais de Steam, pas besoin d'ouvrir de port).
//  Les messages sont des objets JSON. Chaque joueur distant a un
//  identifiant : "lan:1", "steam:7656119...", ou "host" côté invité.
// ============================================================
const net = require('net');
const os = require('os');

const PORT = Number(process.env.ILE_PORT) || 47800; // ILE_PORT : autre port pour les tests
const MAX_PLAYERS = 4;
const STEAM_TIMEOUT = 15000; // ms sans nouvelles => déconnecté

// Constantes de steamworks.js (écrites en dur car ce sont des "const enum")
const LOBBY_FRIENDS_ONLY = 1;
const SEND_UNRELIABLE = 0;
const SEND_RELIABLE = 2;
const CB_LOBBY_CHAT_UPDATE = 5;
const CB_P2P_SESSION_REQUEST = 6;

class Network {
  // getSteam() renvoie le client Steam (ou null), emit(event) prévient la fenêtre du jeu.
  constructor(getSteam, emit) {
    this.getSteam = getSteam;
    this.emit = emit;
    this.mode = null;
    this.server = null;
    this.sockets = new Map();   // hôte : "lan:N" -> socket
    this.hostSocket = null;     // invité : socket vers l'hôte
    this.lobby = null;
    this.hostSteamId = null;    // invité via Steam : id de l'hôte
    this.steamPeers = new Map(); // id64 (texte) -> dernière activité
    this.nextId = 1;
    this.timers = [];
    this.callbacks = [];
  }

  lanAddresses() {
    const list = [];
    for (const ifaces of Object.values(os.networkInterfaces())) {
      for (const i of ifaces || []) {
        if (i.family === 'IPv4' && !i.internal) list.push(i.address);
      }
    }
    return list;
  }

  // ---------- Hôte ----------
  async host() {
    this.stop();
    this.mode = 'host';

    // Réseau local
    let lanOk = true;
    await new Promise((resolve) => {
      this.server = net.createServer((sock) => this.acceptSocket(sock));
      this.server.on('error', (e) => {
        console.warn('Serveur local impossible :', e.message);
        lanOk = false;
        this.server = null;
        resolve();
      });
      this.server.listen(PORT, '0.0.0.0', resolve);
    });

    // Steam
    let steamLobby = null;
    const steam = this.getSteam();
    if (steam) {
      try {
        this.lobby = await steam.matchmaking.createLobby(LOBBY_FRIENDS_ONLY, MAX_PLAYERS);
        this.lobby.setData('game', 'ile-de-depart');
        steamLobby = String(this.lobby.id);
        this.startSteam();
      } catch (e) {
        console.warn('Salon Steam impossible :', e.message);
      }
    }

    return { port: PORT, addresses: lanOk ? this.lanAddresses() : [], steamLobby };
  }

  acceptSocket(sock) {
    if (this.sockets.size + this.steamPeers.size >= MAX_PLAYERS - 1) {
      sock.end(JSON.stringify({ t: 'full' }) + '\n');
      return;
    }
    const id = 'lan:' + this.nextId++;
    this.sockets.set(id, sock);
    this.frame(sock, (msg) => this.emit({ type: 'message', peer: id, data: msg }));
    sock.on('close', () => {
      if (this.sockets.delete(id)) this.emit({ type: 'disconnected', peer: id });
    });
    sock.on('error', () => {});
    this.emit({ type: 'connected', peer: id });
  }

  // ---------- Invité ----------
  joinLan(address) {
    this.stop();
    this.mode = 'client';
    return new Promise((resolve, reject) => {
      const sock = net.connect({ host: address, port: PORT });
      const timer = setTimeout(() => { sock.destroy(); reject(new Error("pas de réponse de l'hôte")); }, 6000);
      sock.on('connect', () => {
        clearTimeout(timer);
        this.hostSocket = sock;
        resolve(true);
      });
      sock.on('error', (e) => { clearTimeout(timer); reject(new Error(e.code === 'ECONNREFUSED' ? 'aucune partie ouverte à cette adresse' : e.message)); });
      sock.on('close', () => {
        if (this.hostSocket === sock) {
          this.hostSocket = null;
          this.emit({ type: 'disconnected', peer: 'host' });
        }
      });
      this.frame(sock, (msg) => this.emit({ type: 'message', peer: 'host', data: msg }));
    });
  }

  async joinSteam(lobbyId) {
    this.stop();
    const steam = this.getSteam();
    if (!steam) throw new Error('Steam est fermé');
    this.mode = 'client';
    this.lobby = await steam.matchmaking.joinLobby(BigInt(lobbyId));
    this.hostSteamId = String(this.lobby.getOwner().steamId64);
    this.steamPeers.set(this.hostSteamId, Date.now());
    this.startSteam();
    return true;
  }

  // ---------- Steam : réception des paquets ----------
  startSteam() {
    const steam = this.getSteam();
    this.callbacks.push(steam.callback.register(CB_P2P_SESSION_REQUEST, ({ remote }) => {
      const id = String(remote);
      const allowed = this.mode === 'host'
        ? this.lobby && this.lobby.getMembers().some((m) => String(m.steamId64) === id)
        : id === this.hostSteamId;
      if (allowed) steam.networking.acceptP2PSession(remote);
    }));
    this.callbacks.push(steam.callback.register(CB_LOBBY_CHAT_UPDATE, (e) => {
      if (e.member_state_change === 0) return; // 0 = arrivée
      this.dropSteamPeer(String(e.user_changed));
    }));

    this.timers.push(setInterval(() => {
      let size;
      while ((size = steam.networking.isP2PPacketAvailable()) > 0) {
        const packet = steam.networking.readP2PPacket(size);
        const id = String(packet.steamId.steamId64);
        let msg;
        try { msg = JSON.parse(packet.data.toString('utf8')); } catch { continue; }
        if (this.mode === 'host') {
          if (!this.steamPeers.has(id)) {
            this.steamPeers.set(id, Date.now());
            this.emit({ type: 'connected', peer: 'steam:' + id });
          }
          this.steamPeers.set(id, Date.now());
          this.emit({ type: 'message', peer: 'steam:' + id, data: msg });
        } else if (id === this.hostSteamId) {
          this.steamPeers.set(id, Date.now());
          this.emit({ type: 'message', peer: 'host', data: msg });
        }
      }
    }, 8));

    // Joueurs silencieux trop longtemps => déconnectés
    this.timers.push(setInterval(() => {
      const now = Date.now();
      for (const [id, last] of this.steamPeers) {
        if (now - last > STEAM_TIMEOUT) this.dropSteamPeer(id);
      }
    }, 1000));
  }

  dropSteamPeer(id) {
    if (!this.steamPeers.delete(id)) return;
    if (this.mode === 'host') this.emit({ type: 'disconnected', peer: 'steam:' + id });
    else if (id === this.hostSteamId) this.emit({ type: 'disconnected', peer: 'host' });
  }

  // ---------- Envoi ----------
  send(peer, msg, reliable = true) {
    const text = JSON.stringify(msg);
    if (peer === 'host') {
      if (this.hostSocket) this.hostSocket.write(text + '\n');
      else if (this.hostSteamId) this.sendSteam(this.hostSteamId, text, reliable);
    } else if (peer.startsWith('lan:')) {
      const sock = this.sockets.get(peer);
      if (sock) sock.write(text + '\n');
    } else if (peer.startsWith('steam:')) {
      this.sendSteam(peer.slice(6), text, reliable);
    }
  }

  broadcast(msg, reliable = true) {
    const text = JSON.stringify(msg);
    for (const sock of this.sockets.values()) sock.write(text + '\n');
    for (const id of this.steamPeers.keys()) this.sendSteam(id, text, reliable);
  }

  sendSteam(id, text, reliable) {
    const steam = this.getSteam();
    if (!steam) return;
    const data = Buffer.from(text, 'utf8');
    // Les paquets non fiables sont limités à 1200 octets
    const type = reliable || data.length > 1200 ? SEND_RELIABLE : SEND_UNRELIABLE;
    try { steam.networking.sendP2PPacket(BigInt(id), type, data); } catch (e) { /* joueur parti */ }
  }

  openInvite() {
    const steam = this.getSteam();
    if (steam && this.lobby) steam.overlay.activateInviteDialog(this.lobby.id);
  }

  // Découpe un flux TCP en messages JSON (un par ligne).
  frame(sock, onMessage) {
    sock.setNoDelay(true);
    sock.setEncoding('utf8');
    let buffer = '';
    sock.on('data', (chunk) => {
      buffer += chunk;
      let n;
      while ((n = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, n);
        buffer = buffer.slice(n + 1);
        if (!line) continue;
        try { onMessage(JSON.parse(line)); } catch (e) { console.warn('Message illisible'); }
      }
    });
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    for (const c of this.callbacks) { try { c.disconnect(); } catch { /* rien */ } }
    for (const s of this.sockets.values()) s.destroy();
    if (this.hostSocket) { const s = this.hostSocket; this.hostSocket = null; s.destroy(); }
    if (this.server) this.server.close();
    if (this.lobby) { try { this.lobby.leave(); } catch { /* rien */ } }
    this.mode = null;
    this.server = null;
    this.sockets.clear();
    this.lobby = null;
    this.hostSteamId = null;
    this.steamPeers.clear();
    this.timers = [];
    this.callbacks = [];
  }
}

module.exports = { Network, PORT };
