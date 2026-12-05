// ============================================================
//  Coop (jusqu'à 4 joueurs). Désactivée pour l'instant : elle passait
//  par la version PC (Electron), retirée avec Node.js (voir NET_OFFLINE).
//
//  L'HÔTE fait autorité : c'est son monde, sa base et sa sauvegarde.
//  Les INVITÉS reçoivent une copie du monde en arrivant, puis :
//   - chacun déplace son survivant chez lui et envoie sa position ;
//   - quand un invité frappe un objet, l'hôte décide du résultat
//     et le renvoie à tout le monde ;
//   - l'inventaire et la base sont partagés par l'équipe.
//  Un invité ne touche jamais à sa propre sauvegarde solo (seules
//  ses statistiques et ses succès sont gardés).
//
//  Messages (champ "t") :
//   invité -> hôte : hello, pos, hit, up, quest (parler à un PNJ)
//   hôte -> invités : welcome, refuse, join, leave, pl (positions),
//                     hit, rm (objet détruit), inv, base, deny,
//                     quests (avancement des quêtes + évènement)
// ============================================================

// Couleurs des joueurs (veste, foulard) : 0 = hôte
const PLAYER_COLORS = [
  { jacket: '#5b6b3a', mask: '#6e2f25', dot: '#ff4d4d' },
  { jacket: '#38587a', mask: '#c9a227', dot: '#4da6ff' },
  { jacket: '#7a4a2a', mask: '#2f5f4e', dot: '#ffb84d' },
  { jacket: '#5e4a78', mask: '#b5652b', dot: '#c77dff' },
];

// Réseau de la coop : il venait d'Electron (electron/net.cjs), retiré avec
// Node.js. En attendant un autre réseau, NET_OFFLINE répond « indisponible »
// à tout : le jeu tourne en solo et les fonctions de coop échouent proprement.
const NET_OFFLINE_ERROR = 'la coop n’est pas disponible (version PC retirée)';
const NET_OFFLINE = {
  info: () => ({ steam: false, name: null, lobby: null, launch: {} }),
  onEvent() {},
  status: () => ({ mode: 'none', connected: false }),
  send() {},
  broadcast() {},
  stop() {},
  invite() {},
  host: async () => ({ ok: false, error: NET_OFFLINE_ERROR }),
  joinLan: async () => ({ ok: false, error: NET_OFFLINE_ERROR }),
  joinSteam: async () => ({ ok: false, error: NET_OFFLINE_ERROR }),
};

const Net = {
  api: NET_OFFLINE,
  handler: null,       // reçoit les évènements réseau
  idleHandler: null,   // celui utilisé hors coop (invitations Steam)
  info: null,          // { steam, name, lobby, launch }

  init() {
    this.info = this.api.info();
    this.api.onEvent((ev) => { if (this.handler) this.handler(ev); });
  },

  // Pseudo du personnage (voir profile.js), sinon le nom Steam
  get myName() { return Profile.name || (this.info && this.info.name) || 'Survivant'; },

  // Invité : après le rechargement de la page, demande le monde à l'hôte.
  requestWelcome() {
    return new Promise((resolve, reject) => {
      const st = this.api.status();
      if (st.mode !== 'client' || !st.connected) {
        reject(new Error("La connexion avec l'hôte a été perdue."));
        return;
      }
      const timer = setTimeout(() => reject(new Error("L'hôte ne répond pas.")), 10000);
      this.handler = (ev) => {
        const m = ev.data || {};
        if (ev.type === 'message' && m.t === 'welcome') { clearTimeout(timer); resolve(m); }
        else if (ev.type === 'message' && (m.t === 'full' || m.t === 'refuse')) {
          clearTimeout(timer);
          reject(new Error(m.reason || 'La partie est pleine (4 joueurs maximum).'));
        } else if (ev.type === 'disconnected') {
          clearTimeout(timer);
          reject(new Error("La connexion avec l'hôte a été perdue."));
        }
      };
      this.api.send('host', { t: 'hello', name: this.myName, v: CONFIG.VERSION });
    });
  },
};

class CoopSession {
  // role = 'host' ou 'client'
  // opts (hôte) = { info: {addresses, port, steamLobby} } ; (invité) = message "welcome"
  constructor(game, role, opts = {}) {
    this.game = game;
    this.role = role;
    this.isHost = role === 'host';
    this.myId = this.isHost ? 'host' : opts.id;
    this.myColor = this.isHost ? 0 : opts.color;
    this.info = opts.info || null;
    this.peers = new Map();   // id -> joueur distant
    this.sendTimer = 0;
    this.tags = document.getElementById('nametags');

    if (!this.isHost) {
      for (const p of opts.players || []) {
        if (p.id !== this.myId) this.addPeer(p.id, p.name, p.color, p.x, p.y);
      }
    }
    Net.handler = (ev) => this.onEvent(ev);
  }

  get playerCount() { return this.peers.size + 1; }

  // Adresses à donner aux amis (réseau local d'abord)
  get addressText() {
    const list = (this.info && this.info.addresses) || [];
    const rank = (a) => (a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : 2);
    return [...list].sort((a, b) => rank(a) - rank(b)).join('  ·  ');
  }

  // ---------- Joueurs distants ----------
  addPeer(id, name, color, x, y) {
    const avatar = new Player(x, y, PLAYER_COLORS[color] || PLAYER_COLORS[1], 'soldier');
    // Dehors ou dans la base : l'intérieur est une scène à part (voir interior.js)
    this.game.sceneFor(x, y).add(avatar.model);
    const tag = document.createElement('div');
    tag.className = 'nametag';
    tag.textContent = name;
    tag.style.borderColor = (PLAYER_COLORS[color] || PLAYER_COLORS[1]).dot;
    this.tags.appendChild(tag);
    const peer = { id, name, color, avatar, tx: x, ty: y, tag, inside: this.game.interior.containsPx(x, y) };
    this.peers.set(id, peer);
    avatar.syncModel(this.game.mapFor(x, y), 1);
    this.refreshMenu();
    return peer;
  }

  refreshMenu() {
    const menu = this.game.menu;
    if (menu && menu.current === 'pause') menu.refreshPause();
  }

  removePeer(id) {
    const p = this.peers.get(id);
    if (!p) return null;
    p.avatar.model.removeFromParent();
    p.tag.remove();
    this.peers.delete(id);
    this.refreshMenu();
    return p;
  }

  nameOf(id) {
    if (id === this.myId) return 'toi';
    const p = this.peers.get(id);
    return p ? p.name : 'un joueur';
  }

  // Liste complète des joueurs (pour l'hôte)
  playerList() {
    const me = this.game.player;
    const list = [{ id: 'host', name: Net.myName, color: 0, x: me.x, y: me.y }];
    for (const p of this.peers.values()) list.push({ id: p.id, name: p.name, color: p.color, x: p.tx, y: p.ty });
    return list;
  }

  // ---------- Réception ----------
  onEvent(ev) {
    if (ev.type === 'steam-join') {
      this.game.ui.toast('Quitte d’abord la partie en cours pour rejoindre un ami.', '#ff9c9c');
      return;
    }
    if (this.isHost) this.onHostEvent(ev);
    else this.onClientEvent(ev);
  }

  onHostEvent(ev) {
    const { game } = this;
    if (ev.type === 'disconnected') {
      const p = this.removePeer(ev.peer);
      if (p) {
        game.ui.toast(`👋 ${p.name} a quitté la partie`, '#c9d2dd');
        Net.api.broadcast({ t: 'leave', id: p.id });
      }
      return;
    }
    if (ev.type !== 'message') return;
    const m = ev.data, peer = this.peers.get(ev.peer);

    switch (m.t) {
      case 'hello': {
        if (peer) {
          // L'invité a rechargé son jeu : on le fait repartir de zéro
          this.removePeer(ev.peer);
          Net.api.broadcast({ t: 'leave', id: ev.peer });
        }
        if (m.v !== CONFIG.VERSION) {
          Net.api.send(ev.peer, { t: 'refuse', reason: `Versions différentes (hôte ${CONFIG.VERSION}, toi ${m.v}). Mettez le jeu à jour.` });
          return;
        }
        if (this.peers.size >= 3) { Net.api.send(ev.peer, { t: 'full' }); return; }
        this.welcome(ev.peer, m.name);
        break;
      }
      case 'pos':
        if (peer) this.setTarget(peer, m);
        break;
      case 'hit':
        if (peer && game.world.objects[m.i] === m.type) {
          // bonus de l'équipement de l'invité (limités par sécurité)
          game.resolveHit(m.i, ev.peer, { p: clamp(m.p || 0, 0, 14), l: clamp(m.l || 0, 0, 2), lb: clamp(m.lb || 0, 0, 0.3) });
        }
        break;
      case 'up':
        if (peer) game.upgradeBase(ev.peer);
        break;
      case 'noise':
        if (peer && isFinite(m.x) && isFinite(m.y)) game.horde.noise(m.x, m.y, clamp(+m.r || 0, 0, 20));
        break;
      case 'quest':
        if (peer && NPC_BY_ID[m.npc]) game.questAction(m.npc, ev.peer);
        break;
      case 'craft':
        if (peer) game.craftForPeer(ev.peer, m.item);
        break;
      case 'place':    // un invité pose un coffre
        if (peer) game.chests.placeForPeer(m);
        break;
      case 'bplace':   // un invité pose une défense
        if (peer) game.builds.placeForPeer(m);
        break;
      case 'buse':     // un invité répare une barricade / allume un baril
        if (peer) game.builds.useForPeer(m.id, ev.peer);
        break;
      case 'truck':    // un invité conduit le camion (ou en descend)
        if (peer && m.s) { game.truck.apply(m.s, ev.peer); Net.api.broadcast(m); }
        break;
      case 'crewJoin': // un invité recrute le survivant qui attend (voir shared.js)
        if (peer) game.survivors.recruit(ev.peer);
        break;
      case 'fact':     // un invité a fait un choix avec un émissaire de faction
        if (peer) game.factions.remote(ev.peer, m.i | 0);
        break;
      case 'buy':      // un invité achète un butin rare chez Victor
        if (peer && typeof m.k === 'string') game.buyLoot(m.k, ev.peer);
        break;
      case 'tame':     // un invité apprivoise le chien errant
        if (peer) game.dog.tame(ev.peer);
        break;
      case 'ploot':    // un invité fouille un meuble (hôpital, commissariat…)
        if (peer && typeof m.k === 'string') game.places.doSearch(m.k, m.i | 0, ev.peer);
        break;
      case 'truckUp':  // un invité répare / améliore le camion
        if (peer) game.truck.upgrade(m.level | 0);
        break;
      case 'unplace':  // un invité ramasse un coffre vide
        if (peer) game.chests.pickupForPeer(m.id, ev.peer);
        break;
      case 'invop':    // un invité a rangé / pris dans un coffre (ou jeté des ressources)
        if (peer) game.chests.applyPeerEdit(m);
        break;
      case 'travelReq':   // un invité au ponton veut partir : toute l'équipe part
        if (peer && game.canTravel(m.r)) {
          game.ui.toast(`⛵ ${this.nameOf(ev.peer)} prend le bateau…`, '#bfe3f0');
          game.travel(m.r);
        }
        break;
      case 'give':   // un invité a pêché ou chassé : ressources pour l'inventaire d'équipe
        if (peer && ['fish', 'meat', 'leather'].includes(m.res)) game.addTeamRes(m.res, clamp(m.n | 0, 1, 6));
        break;
      case 'zhit':   // un invité frappe un zombie
        // dégâts limités par sécurité, arme vérifiée
        if (peer) game.resolveZombieHit(m.id, ev.peer, clamp(m.d || 1, 1, 10), !!m.g, GEAR[m.w] ? m.w : null);
        break;
    }
  }

  welcome(peerId, rawName) {
    const { game } = this;
    const used = new Set([0, ...[...this.peers.values()].map((p) => p.color)]);
    const color = [1, 2, 3].find((c) => !used.has(c)) || 1;

    // Nom unique
    const names = new Set([Net.myName, ...[...this.peers.values()].map((p) => p.name)]);
    let name = String(rawName || 'Survivant').slice(0, 24);
    for (let n = 2; names.has(name); n++) name = `${String(rawName).slice(0, 20)} ${n}`;

    // Point d'apparition près de la base (ou au ponton si l'équipe est dans une autre région)
    const T = CONFIG.TILE;
    const spawn = game.onIsland
      ? { x: game.base.x + (color - 2) * T * 0.9, y: game.base.y + (game.base.data.size / 2 + 0.9) * T }
      : pierSpawn(game.world, [0, 1, -1, 2][color]);

    const w = game.island, hp = [];
    for (let i = 0; i < w.objects.length; i++) {
      const o = w.objects[i];
      if (o && w.objectHp[i] < OBJ_INFO[o].hp) hp.push([i, w.objectHp[i]]);
    }

    this.addPeer(peerId, name, color, spawn.x, spawn.y);
    Net.api.send(peerId, {
      t: 'welcome', id: peerId, name, color, spawn,
      seed: w.seed, removed: [...w.removed], hp,
      level: game.base.level, base: { tx: game.base.tx, ty: game.base.ty }, inv: { ...game.player.inventory },
      chests: game.chests.serialize(),
      builds: game.builds.serialize(),
      truck: { ...game.truck.serialize(), driver: game.truck.driver },
      weather: { w: game.weather.type, d: Math.round(game.weather.t) },
      quests: game.quests.serialize(),
      players: this.playerList(),
      region: game.regionId,
      ...(game.onIsland ? {} : (({ removed, hp }) => ({ rremoved: removed, rhp: hp }))(game.regionData(game.regionId))),
    });
    Net.api.broadcast({ t: 'join', id: peerId, name, color, x: spawn.x, y: spawn.y });
    game.ui.toast(`👋 ${name} a rejoint la partie`, '#9ff59f');
    Sound.play('collect');
  }

  onClientEvent(ev) {
    const { game } = this;
    if (ev.type === 'disconnected') {
      game.leaveCoop("L'hôte a fermé la partie.");
      return;
    }
    if (ev.type !== 'message') return;
    const m = ev.data;

    switch (m.t) {
      case 'join':
        if (m.id !== this.myId && !this.peers.has(m.id)) {
          this.addPeer(m.id, m.name, m.color, m.x, m.y);
          game.ui.toast(`👋 ${m.name} a rejoint la partie`, '#9ff59f');
        }
        break;
      case 'leave': {
        const p = this.removePeer(m.id);
        if (p) game.ui.toast(`👋 ${p.name} a quitté la partie`, '#c9d2dd');
        break;
      }
      case 'pl':
        for (const [id, x, y, dx, dy, moving] of m.p) {
          const p = this.peers.get(id);
          if (p) this.setTarget(p, { x, y, dx, dy, m: moving });
        }
        break;
      case 'hit':
      case 'rm':
        game.applyHitResult(m);
        break;
      case 'inv':
        Object.assign(game.player.inventory, m.inv);
        break;
      case 'base':
        if (m.level > game.base.level) {
          game.base.setLevel(m.level);
          game.base.popT = 0.5;
          game.onBaseUpgraded(m.by);
        }
        break;
      case 'quests':
        game.quests.load(m.s);
        if (m.ev) game.onQuestEvent(m.ev);
        game.dialog.render();
        break;
      case 'crafted':
        if (GEAR[m.item]) game.onCrafted(m.item);
        break;
      case 'chest':    // un coffre posé ou son contenu a changé
        if (m.c) game.chests.upsert(m.c);
        break;
      case 'chestRm':
        game.chests.remove(m.id);
        break;
      case 'build':    // défense posée ou abîmée
        if (m.b) game.builds.upsert(m.b);
        break;
      case 'buildRm':  // défense détruite (ou baril qui saute)
        if (m.boom) game.builds.boomFx(m.x, m.y, m.zone);
        game.builds.remove(m.id);
        break;
      case 'alarm':
        game.builds.alarm(game.builds.list.get(m.id));
        break;
      case 'truck':
        game.truck.apply(m.s, null);
        break;
      case 'weather':
        game.weather.set(m.w, +m.d || 60);
        break;
      case 'mig':      // horde migratoire (position pour la carte)
        game.migView = m.on ? { x: +m.x || 0, y: +m.y || 0, n: m.n | 0 } : null;
        break;
      case 'pl':       // un meuble a été fouillé
        if (typeof m.k === 'string') game.places.mark(m.k, m.i | 0, m.d | 0);
        break;
      case 'boomHurt':
        game.hurtPlayer(clamp(m.d | 0, 0, 400));
        break;
      case 'ws':       // état partagé : équipe, émissaire, chien, évacuation… (voir shared.js)
        game.shared.apply(m.s);
        break;
      case 'fx':       // effet personnel décidé par l'hôte (coup, soin, note)
        game.shared.fx(m);
        break;
      case 'toast':    // message d'équipe de l'hôte (assaut…)
        game.ui.toast(String(m.text || '').slice(0, 200), typeof m.color === 'string' ? m.color : '#fff');
        break;
      case 'item':     // l'hôte nous rend un objet (coffre ramassé)
        if (ITEMS[m.id]) {
          game.gear.give(m.id, clamp(m.n | 0, 1, 64));
          Sound.play('collect');
          game.ui.toast(`${ITEMS[m.id].icon} ${ITEMS[m.id].name} ramassé`, '#ffe07a');
          game.onGearChanged();
        }
        break;
      case 'travel':   // l'hôte emmène l'équipe dans une autre région
        if (REGIONS[m.r]) game.travelTo(m.r, { removed: m.removed, hp: m.hp, force: true });
        break;
      case 'zb':     // positions des zombies
        game.horde.applySnapshot(m.z);
        break;
      case 'zhurt':
      case 'zdie':
        game.applyZombieResult(m);
        break;
      case 'deny':
        Sound.play('deny');
        game.ui.toast('Pas assez de ressources…', '#ff9c9c');
        break;
    }
  }

  setTarget(peer, m) {
    peer.tx = m.x;
    peer.ty = m.y;
    peer.avatar.moving = !!m.m;
    if (m.dx || m.dy) peer.avatar.dir = { x: m.dx, y: m.dy };
  }

  // ---------- Envoi ----------
  // Un objet frappé par un joueur distant : son survivant fait le geste.
  peerSwing(id, x, y, weaponId = null) {
    const p = this.peers.get(id);
    if (!p) return;
    p.avatar.lookAt(x, y);
    p.avatar.setHeld(weaponId);
    p.avatar.swing();
  }

  // Un joueur distant tire sur un zombie : il vise, trait de la balle, bruit.
  peerShoot(id, z, weaponId, near) {
    const p = this.peers.get(id);
    if (!p) return;
    const a = p.avatar, game = this.game;
    a.lookAt(z.x, z.y);
    a.setHeld(weaponId, 1.6, 0.55);
    game.effects.tracer(game.muzzle(a), game.to3D(z.x, z.y, 0.7));
    if (near) Sound.play(weaponId === 'shotgun' ? 'shotgun' : 'shot');
  }

  peerDistance(x, y) {
    const me = this.game.player;
    return Math.hypot(x - me.x, y - me.y) / CONFIG.TILE;
  }

  // Résultat d'une action de l'hôte : envoyé à tout le monde
  broadcastResult(msg) {
    Net.api.broadcast(msg);
    Net.api.broadcast({ t: 'inv', inv: { ...this.game.player.inventory } });
  }

  // ---------- Chaque image ----------
  update(dt) {
    const { game } = this;
    const me = game.player;
    const r = (v) => Math.round(v * 10) / 10;

    this.sendTimer -= dt;
    if (this.sendTimer <= 0) {
      if (this.isHost) {
        this.sendTimer = 0.1;
        if (this.peers.size) {
          const p = [['host', r(me.x), r(me.y), r(me.dir.x), r(me.dir.y), me.moving ? 1 : 0]];
          for (const q of this.peers.values()) {
            p.push([q.id, r(q.tx), r(q.ty), r(q.avatar.dir.x), r(q.avatar.dir.y), q.avatar.moving ? 1 : 0]);
          }
          Net.api.broadcast({ t: 'pl', p }, false);
          Net.api.broadcast({ t: 'zb', z: game.horde.snapshot() }, false);
        }
      } else {
        this.sendTimer = 0.08;
        const moving = game.state === 'playing' && me.moving;
        Net.api.send('host', { t: 'pos', x: r(me.x), y: r(me.y), dx: r(me.dir.x), dy: r(me.dir.y), m: moving ? 1 : 0 }, false);
      }
    }

    // Mouvement fluide des autres joueurs
    const k = 1 - Math.exp(-12 * dt);
    const cam = game.rig.camera;
    const v = new THREE.Vector3();
    for (const p of this.peers.values()) {
      const a = p.avatar;
      // Il entre dans la base ou en sort : on change son survivant de scène
      const inside = game.interior.containsPx(p.tx, p.ty);
      if (inside !== p.inside) {
        p.inside = inside;
        game.sceneFor(p.tx, p.ty).add(a.model);
        a.x = p.tx;
        a.y = p.ty;
      }
      if (Math.hypot(p.tx - a.x, p.ty - a.y) > CONFIG.TILE * 5) { a.x = p.tx; a.y = p.ty; }
      else { a.x += (p.tx - a.x) * k; a.y += (p.ty - a.y) * k; }
      if (a.moving) a.walkT += dt; else a.walkT = 0;
      if (a.swingT > 0) a.swingT -= dt;
      a.syncModel(inside ? game.interior : game.world, dt);

      // Nom au-dessus de la tête (seulement s'il est au même endroit que nous)
      v.copy(a.model.position);
      v.y += 1.35;
      v.project(cam);
      const visible = v.z < 1 && game.state === 'playing' && inside === game.inside;
      p.tag.classList.toggle('hidden', !visible);
      if (visible) {
        p.tag.style.left = ((v.x + 1) / 2) * window.innerWidth + 'px';
        p.tag.style.top = ((1 - v.y) / 2) * window.innerHeight + 'px';
      }
    }
  }

  stop() {
    for (const id of [...this.peers.keys()]) this.removePeer(id);
    Net.api.stop();
    Net.handler = Net.idleHandler;
  }
}
