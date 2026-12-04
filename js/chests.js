// ============================================================
//  Coffres : fabriqués à l'atelier, posés dans le monde avec R
//  (ou clic droit) en les tenant en main, ouverts avec E.
//  Chaque coffre a 27 cases. Un coffre vide se ramasse depuis
//  sa fenêtre (bouton « Ramasser le coffre »).
//
//  zone d'un coffre : 'interior' (dans la base) ou l'id de la
//  région (voir regions.js) ; (x, y) en pixels comme le joueur.
//  En coop, c'est l'hôte qui garde les coffres : les invités lui
//  envoient leurs changements (voir net.js : place, unplace, invop).
// ============================================================
const CHEST = {
  slots: 27,
  size: 0.62,       // côté de la zone de collision (en cases)
  useRange: 1.0,    // distance pour l'ouvrir (en cases, depuis le bord)
};

class Chests {
  constructor(game) {
    this.game = game;
    this.list = new Map();   // id -> { id, zone, x, y, rot, slots, mesh, col, map }
    this.nextId = 1;
  }

  // ---------- Cartes et zones ----------
  zoneHere() { return this.game.inside ? 'interior' : this.game.regionId; }
  scaleOf(zone) { return zone === 'interior' ? INTERIOR.humanScale : 1; }
  mapOf(zone) {
    const g = this.game;
    if (zone === 'interior') return g.interior;
    const r = g.regions[zone];
    return r ? r.world : null;
  }
  rectAt(x, y, zone) {
    const s = CHEST.size * CONFIG.TILE * this.scaleOf(zone);
    return { x: x - s / 2, y: y - s / 2, w: s, h: s };
  }

  // ---------- Création / suppression ----------
  // data = { id?, zone, x, y, rot, s? (cases sauvegardées) }
  create(data) {
    const id = data.id || `c${this.nextId++}`;
    const n = parseInt(String(id).slice(1), 10);
    if (n >= this.nextId) this.nextId = n + 1;
    const old = this.list.get(id);
    if (old) this.remove(id);
    const c = { id, zone: String(data.zone), x: +data.x || 0, y: +data.y || 0, rot: +data.rot || 0,
      slots: new Slots(CHEST.slots), mesh: null, col: null, map: null };
    c.slots.load(data.s);
    this.list.set(id, c);
    this.refresh();
    return c;
  }

  remove(id) {
    const c = this.list.get(id);
    if (!c) return null;
    if (c.mesh) c.mesh.removeFromParent();
    this.detach(c);
    this.list.delete(id);
    const inv = this.game.inventory;
    if (inv && inv.chest === c) this.game.closeInventory();
    return c;
  }

  // Coffre reçu de l'hôte (nouveau ou contenu changé)
  upsert(data) {
    const c = this.list.get(data.id);
    if (!c) { this.create(data); return; }
    c.slots.load(data.s);
    if (c.x !== data.x || c.y !== data.y) {
      c.x = data.x;
      c.y = data.y;
      c.rot = data.rot || 0;
      this.detach(c);
      this.refresh();
    }
    const inv = this.game.inventory;
    if (inv && inv.chest === c) inv.render(true);
  }

  serializeOne(c) {
    return { id: c.id, zone: c.zone, x: Math.round(c.x), y: Math.round(c.y),
      rot: Math.round(c.rot * 100) / 100, s: c.slots.serialize() };
  }
  serialize() { return [...this.list.values()].map((c) => this.serializeOne(c)); }

  load(arr) {
    for (const id of [...this.list.keys()]) this.remove(id);
    for (const d of Array.isArray(arr) ? arr : []) if (d && d.zone) this.create(d);
    this.fixAll();
  }

  // ---------- 3D et collisions ----------
  buildMesh(c) {
    let m;
    if (Models.has('chest')) {
      m = Models.clone('chest');
    } else {   // sans les modèles Blender : une simple caisse
      m = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.9 });
      const lid = new THREE.MeshStandardMaterial({ color: '#5a4128', roughness: 0.9 });
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.3, 0.44), wood);
      a.position.y = 0.15;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.13, 0.46), lid);
      b.position.y = 0.36;
      m.add(a, b);
    }
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const g = new THREE.Group();
    g.add(m);
    g.scale.setScalar(this.scaleOf(c.zone));
    return g;
  }

  detach(c) {
    if (c.map && c.col) {
      const i = c.map.colliders.indexOf(c.col);
      if (i >= 0) c.map.colliders.splice(i, 1);
    }
    c.map = null;
    c.col = null;
  }

  // Met les coffres dans la bonne scène et sur la bonne carte (après un voyage, un chargement…)
  refresh() {
    const g = this.game, T = CONFIG.TILE;
    for (const c of this.list.values()) {
      const map = this.mapOf(c.zone);
      if (!map) { if (c.mesh) c.mesh.visible = false; continue; }
      if (!c.mesh) {
        c.mesh = this.buildMesh(c);
        (c.zone === 'interior' ? g.interior.scene : g.scene).add(c.mesh);
      }
      c.mesh.visible = c.zone === 'interior' || c.zone === g.regionId;
      c.mesh.position.set(c.x / T, map.heightAt(c.x, c.y), c.y / T);
      c.mesh.rotation.y = c.rot;
      if (c.map !== map) {
        this.detach(c);
        c.col = this.rectAt(c.x, c.y, c.zone);
        map.colliders.push(c.col);
        c.map = map;
      }
    }
  }

  // Le décor a changé (base agrandie) : un coffre pris dans un mur est déplacé à côté.
  fixAll() {
    this.refresh();
    const T = CONFIG.TILE;
    for (const c of this.list.values()) {
      const map = c.map;
      if (!map) continue;
      this.detach(c);
      const free = (x, y) => {
        const r = this.rectAt(x, y, c.zone);
        return !map.collidesRect(r.x, r.y, r.w, r.h);
      };
      if (!free(c.x, c.y)) {
        search: for (let rad = 0.5; rad <= 6; rad += 0.5) {
          for (let a = 0; a < 16; a++) {
            const x = c.x + Math.cos(a / 16 * Math.PI * 2) * rad * T, y = c.y + Math.sin(a / 16 * Math.PI * 2) * rad * T;
            if (free(x, y)) { c.x = x; c.y = y; break search; }
          }
        }
      }
    }
    this.refresh();
  }

  // ---------- Utilisation ----------
  // Coffre à portée du joueur local (ou null)
  nearest(px, py) {
    const zone = this.zoneHere(), T = CONFIG.TILE;
    let best = null, bestD = CHEST.useRange * T * this.scaleOf(zone);
    for (const c of this.list.values()) {
      if (c.zone !== zone) continue;
      const r = this.rectAt(c.x, c.y, zone);
      const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
      const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  // Où poser un coffre devant le joueur local : { zone, x, y, rot } ou null s'il n'y a pas la place
  spotInFront() {
    const g = this.game, p = g.player, T = CONFIG.TILE, map = g.map, zone = this.zoneHere();
    const sc = this.scaleOf(zone);
    const x = p.x + p.dir.x * T * 0.95 * sc, y = p.y + p.dir.y * T * 0.95 * sc;
    const r = this.rectAt(x, y, zone);
    if (map.collidesRect(r.x, r.y, r.w, r.h)) return null;
    const pr = p.rectAt(p.x, p.y);
    if (rectsOverlap(r.x, r.y, r.w, r.h, pr.x, pr.y, pr.w, pr.h)) return null;
    if (g.coop) {
      for (const q of g.coop.peers.values()) {
        const qr = p.rectAt(q.tx, q.ty);
        if (rectsOverlap(r.x, r.y, r.w, r.h, qr.x, qr.y, qr.w, qr.h)) return null;
      }
    }
    // Pas devant une porte
    const door = zone === 'interior' ? g.interior.entry : g.onIsland ? g.base.doorPos : null;
    if (door && Math.hypot(door.x - x, door.y - y) < T * 1.4 * sc) return null;
    if (zone !== 'interior' && g.nearPier()) return null;
    return { zone, x: Math.round(x), y: Math.round(y), rot: Math.round(Math.atan2(p.x - x, p.y - y) * 100) / 100 };
  }

  // ---------- Coop ----------
  // Hôte : envoie l'état d'un coffre à tout le monde
  broadcast(c) {
    if (this.game.coop && this.game.coop.isHost) Net.api.broadcast({ t: 'chest', c: this.serializeOne(c) });
  }

  // Après un changement dans l'écran d'inventaire : prévenir l'équipe.
  // c = coffre changé (ou null), d = ressources d'équipe gagnées / perdues (ou null)
  syncEdit(c, d) {
    const g = this.game;
    if (!g.coop) return;
    if (g.isClient) {
      Net.api.send('host', { t: 'invop', d, c: c ? this.serializeOne(c) : null });
      return;
    }
    if (c) this.broadcast(c);
    if (d) Net.api.broadcast({ t: 'inv', inv: { ...g.player.inventory } });
  }

  // Hôte : un invité a changé un coffre et/ou les ressources d'équipe
  applyPeerEdit(m) {
    const g = this.game, inv = g.player.inventory;
    if (m.d && typeof m.d === 'object') {
      for (const k in m.d) if (RESOURCES[k]) inv[k] = Math.max(0, inv[k] + clamp(m.d[k] | 0, -5000, 5000));
      Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    }
    if (m.c && this.list.has(m.c.id)) {
      const c = this.list.get(m.c.id);
      c.slots.load(m.c.s);
      this.broadcast(c);
      if (g.inventory.chest === c) g.inventory.render(true);
    }
  }

  // Hôte : un invité pose un coffre
  placeForPeer(m) {
    if (!m || typeof m.zone !== 'string' || !isFinite(m.x) || !isFinite(m.y)) return;
    const c = this.create({ zone: m.zone, x: m.x, y: m.y, rot: m.rot });
    this.broadcast(c);
  }

  // Hôte : un invité ramasse un coffre vide
  pickupForPeer(id, peer) {
    const c = this.list.get(id);
    if (!c || !c.slots.isEmpty()) return;
    this.remove(id);
    Net.api.broadcast({ t: 'chestRm', id });
    Net.api.send(peer, { t: 'item', id: 'chest', n: 1 });
  }
}
