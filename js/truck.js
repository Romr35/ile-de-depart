// ============================================================
//  Base mobile : le camion abandonné près de la base.
//
//  - niveau 0 : épave (E pour la réparer) ;
//  - niveau 1 : on peut le conduire (E pour monter / descendre),
//    il écrase les zombies et suit l'équipe en bateau ;
//  - niveau 2 : coffre de bord (18 cases, touche C devant) ;
//  - niveau 3 : couchette (touche B devant : dormir presque comme au lit) ;
//  - niveau 4 : blindage (on ne prend plus de coups en conduisant,
//    il écrase 2,5× plus fort).
//  Améliorer : touche U devant le camion (ressources de l'équipe).
//
//  Coop : l'hôte garde l'état ; celui qui conduit envoie la position
//  (message « truck »), les améliorations passent par l'hôte (« truckUp »).
//  Le coffre de bord est un vrai coffre (chests.js) de zone 'truck'.
// ============================================================
const TRUCK = {
  w: 1.15, l: 2.3,            // largeur, longueur (cases)
  speed: 2.2,                 // × vitesse du joueur
  ramDamage: 12,              // dégâts d'un zombie écrasé (× 2,5 blindé)
  ramArmor: 2.5,
  engineNoise: 8,             // le moteur attire les zombies (cases)
  useRange: 1.2,
  chestId: 'ctruck',
  chestSlots: 18,
  levels: [
    { name: 'Épave de camion',        cost: null },
    { name: 'Camion réparé',          cost: { scrap: 15, metal: 6, wood: 10 }, desc: 'on peut le conduire' },
    { name: 'Coffre de bord',         cost: { scrap: 10, metal: 6 },           desc: '18 cases de rangement (C)' },
    { name: 'Couchette',              cost: { leather: 6, wood: 10, metal: 4 }, desc: 'dormir dedans (B)' },
    { name: 'Blindage',               cost: { metal: 12, scrap: 15 },          desc: 'plus de coups en conduisant, écrase plus fort' },
  ],
};

class Truck {
  constructor(game, data) {
    this.game = game;
    this.zone = 'island';
    this.x = 0; this.y = 0; this.rot = 0;
    this.level = 0;
    this.driver = null;       // id du joueur qui conduit (null : garé)
    this.col = null; this.map = null;
    this.mesh = null;
    this.ramCd = new Map();
    this.noiseT = 0;
    this.sendT = 0;
    if (data && isFinite(data.x)) {
      this.zone = String(data.zone || 'island');
      this.x = +data.x; this.y = +data.y; this.rot = +data.rot || 0;
      this.level = clamp(data.level | 0, 0, TRUCK.levels.length - 1);
    } else this.placeWreck();
    this.build();
    this.refresh();
  }

  serialize() { return { zone: this.zone, x: Math.round(this.x), y: Math.round(this.y), rot: Math.round(this.rot * 100) / 100, level: this.level }; }

  get driving() { return this.driver != null && this.driver === this.game.myId; }

  // Première partie : l'épave est posée à 8-16 cases de la base, sur un endroit libre
  placeWreck() {
    const g = this.game, b = g.base, T = CONFIG.TILE;
    const rnd = mulberry32((g.island.seed || 1) * 7 + 13);
    for (let i = 0; i < 400; i++) {
      const a = rnd() * Math.PI * 2, d = (8 + rnd() * 8) * T;
      const x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d;
      if (this.freeAt(g.island, x, y, 0.3)) { this.x = x; this.y = y; this.rot = rnd() * 0.6 - 0.3; return; }
    }
    this.x = b.x + 6 * T; this.y = b.y + 6 * T;
  }

  rectAt(x, y, rot = this.rot, pad = 0) {
    const T = CONFIG.TILE, across = Math.abs(Math.sin(rot)) > 0.7;
    const w = ((across ? TRUCK.l : TRUCK.w) + pad) * T, h = ((across ? TRUCK.w : TRUCK.l) + pad) * T;
    return { x: x - w / 2, y: y - h / 2, w, h };
  }
  freeAt(map, x, y, pad = 0) {
    const r = this.rectAt(x, y, 0, pad), r2 = this.rectAt(x, y, Math.PI / 2, pad);
    if (map.collidesRect(r.x, r.y, r.w, r.h) || map.collidesRect(r2.x, r2.y, r2.w, r2.h)) return false;
    // pas dans l'eau (même peu profonde)
    const T = CONFIG.TILE, k = Math.ceil(TRUCK.l / 2 + pad);
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    for (let yy = ty - k; yy <= ty + k; yy++) {
      for (let xx = tx - k; xx <= tx + k; xx++) {
        const t = map.getTile(xx, yy);
        if (t === TILE.WATER || t === TILE.DEEP_WATER) return false;
      }
    }
    return true;
  }

  // ---------- 3D ----------
  build() {
    if (this.mesh) this.mesh.removeFromParent();
    const g = new THREE.Group(), lv = this.level;
    const mat = (c, r = 0.8, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    const paint = lv === 0 ? mat('#6e3f2a', 0.95, 0.3) : mat('#8a2f24', 0.6, 0.3);
    const dark = mat('#2a2a2a', 0.9, 0.1), glass = mat(lv === 0 ? '#3a4040' : '#9fc6d8', 0.2, 0.4);
    box(1.05, 0.25, 2.2, dark, 0, 0.35, 0);                 // châssis
    box(1.0, 0.7, 0.7, paint, 0, 0.8, 0.7);                 // cabine (avant = +z)
    box(0.9, 0.3, 0.05, glass, 0, 0.95, 1.06);              // pare-brise
    box(1.05, 0.85, 1.35, lv >= 2 ? mat('#5d6b4a', 0.9) : paint, 0, 0.88, -0.38);   // caisse
    if (lv >= 4) {                                           // blindage
      const steel = mat('#7d848c', 0.5, 0.7);
      box(0.06, 0.6, 2.0, steel, 0.56, 0.75, 0); box(0.06, 0.6, 2.0, steel, -0.56, 0.75, 0);
      box(1.1, 0.35, 0.08, steel, 0, 0.45, 1.12);
    }
    if (lv >= 3) box(0.12, 0.35, 0.12, dark, 0.35, 1.45, -0.7);   // tuyau du poêle
    const wheel = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12);
    for (const [x, z] of [[0.5, 0.7], [-0.5, 0.7], [0.5, -0.7], [-0.5, -0.7]]) {
      if (lv === 0 && x > 0 && z < 0) continue;              // l'épave a perdu une roue
      const w = new THREE.Mesh(wheel, dark);
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.24, z); g.add(w);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    if (lv === 0) g.rotation.z = 0.06;
    this.mesh = new THREE.Group();
    this.mesh.add(g);
    this.game.scene.add(this.mesh);
  }

  detach() {
    if (this.map && this.col) {
      const i = this.map.colliders.indexOf(this.col);
      if (i >= 0) this.map.colliders.splice(i, 1);
    }
    this.map = this.col = null;
  }

  // Place le modèle et la collision (pas de collision pendant qu'on conduit)
  refresh() {
    const g = this.game, T = CONFIG.TILE, r = g.regions[this.zone], map = r && r.world;
    this.mesh.visible = !!map && this.zone === g.regionId && !g.inside;
    if (map) {
      this.mesh.position.set(this.x / T, map.heightAt(this.x, this.y), this.y / T);
      this.mesh.rotation.y = this.rot;
    }
    const want = map && this.driver == null ? map : null;
    if (want !== this.map || (want && !this.col)) {
      this.detach();
      if (want) {
        // collision alignée sur la grille (le quart de tour le plus proche)
        const q = Math.round(this.rot / (Math.PI / 2)) * (Math.PI / 2);
        this.col = this.rectAt(this.x, this.y, q, -0.1);
        want.colliders.push(this.col);
        this.map = want;
      }
    }
  }

  // ---------- Utilisation ----------
  near() {
    const g = this.game, p = g.player, T = CONFIG.TILE;
    if (g.inside || this.zone !== g.regionId || this.driver != null) return false;
    const r = this.rectAt(this.x, this.y, Math.round(this.rot / (Math.PI / 2)) * (Math.PI / 2));
    const d = Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h)));
    return d < TRUCK.useRange * T;
  }

  costText(cost) {
    return Object.entries(cost).map(([k, n]) => `${n} ${RESOURCES[k].icon}`).join(' ');
  }
  canPay(cost) {
    const inv = this.game.player.inventory;
    return Object.keys(cost).every((k) => (inv[k] || 0) >= cost[k]);
  }
  get next() { return TRUCK.levels[this.level + 1] || null; }

  prompt() {
    const n = this.next;
    if (this.level === 0) return [`[E] Réparer le camion abandonné 🚚 (${this.costText(n.cost)})`, this.canPay(n.cost) ? '#9ff59f' : '#ffc27a'];
    const parts = ['[E] Monter 🚚'];
    if (this.level >= 2) parts.push('[C] Coffre de bord');
    if (this.level >= 3) parts.push('[B] Dormir');
    if (n) parts.push(`[U] ${n.name} (${this.costText(n.cost)})`);
    return [parts.join(' · '), '#ffe07a'];
  }

  // Touches devant le camion garé (E est géré par Game.updateOutside)
  keys(input) {
    const g = this.game;
    if (input.wasKey('u') && this.level > 0) this.requestUpgrade();
    if (input.wasKey('c') && this.level >= 2) g.openInventory(this.chest());
    if (input.wasKey('b') && this.level >= 3) g.sleepInTruck();
  }

  chest() {
    const c = this.game.chests;
    return c.list.get(TRUCK.chestId) || c.create({ id: TRUCK.chestId, zone: 'truck', x: 0, y: 0 });
  }

  requestUpgrade() {
    const g = this.game, n = this.next;
    if (!n) return;
    if (!this.canPay(n.cost)) {
      Sound.play('deny');
      g.ui.toast(`Il manque des ressources : ${this.costText(n.cost)}`, '#ff9c9c');
      return;
    }
    if (g.isClient) Net.api.send('host', { t: 'truckUp', level: this.level });
    else this.upgrade(this.level);
  }

  // Hôte ou solo
  upgrade(from) {
    const g = this.game, n = this.next, inv = g.player.inventory;
    if (!n || from !== this.level || !this.canPay(n.cost)) return;
    for (const k in n.cost) inv[k] -= n.cost[k];
    this.level++;
    if (this.level === 2) this.chest();
    this.build();
    this.refresh();
    this.sync(true);
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    this.onUpgraded();
    g.onGearChanged();
    Save.save(g);
  }

  onUpgraded() {
    const g = this.game, lv = TRUCK.levels[this.level];
    Sound.play('upgrade');
    g.effects.burst(g.to3D(this.x, this.y, 1.2), '#ffe07a', 30);
    g.ui.toast(this.level === 1 ? '🚚 Le camion démarre ! [E] pour monter, ZQSD pour conduire.'
      : `🚚 ${lv.name} : ${lv.desc}`, '#9ff59f');
  }

  // ---------- Conduire ----------
  enter() {
    const g = this.game;
    if (this.level < 1 || this.driver != null) return;
    this.driver = g.myId;
    this.savedHitbox = { ...g.player.hitbox };
    const T = CONFIG.TILE;
    g.player.hitbox = { w: TRUCK.w * 0.85 * T, h: TRUCK.w * 0.85 * T };
    g.player.x = this.x; g.player.y = this.y;
    g.player.model.visible = false;
    this.refresh();
    this.sync(true);
    Sound.play('door');
    g.ui.toast('🚚 ZQSD pour conduire · [E] pour descendre', '#c9d2dd');
  }

  // Descendre : à côté du camion, là où il y a de la place
  exit() {
    const g = this.game, p = g.player, T = CONFIG.TILE;
    if (!this.driving) return;
    this.driver = null;
    if (this.savedHitbox) p.hitbox = this.savedHitbox;
    this.refresh();
    const sx = Math.cos(this.rot), sz = -Math.sin(this.rot);   // côté gauche du camion
    for (const d of [1.0, -1.0, 1.6, -1.6, 2.2, -2.2]) {
      const x = this.x + sx * d * T, y = this.y + sz * d * T, r = p.rectAt(x, y);
      if (!g.map.collidesRect(r.x, r.y, r.w, r.h)) { p.x = x; p.y = y; break; }
    }
    g.unstuckPlayer();
    p.model.visible = true;
    g.fp.applyBody();
    this.sync(true);
    Sound.play('door');
  }

  // Chaque image, pour le conducteur local (après le déplacement du joueur)
  drive(dt, moving) {
    const g = this.game, p = g.player, T = CONFIG.TILE;
    this.x = p.x; this.y = p.y;
    if (moving) {
      const target = Math.atan2(p.dir.x, p.dir.y);
      let d = target - this.rot;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.rot += d * Math.min(1, dt * 6);
      // Moteur : ça s'entend
      this.noiseT -= dt;
      if (this.noiseT <= 0) { this.noiseT = 2.5; g.makeNoise(this.x, this.y, TRUCK.engineNoise); }
      // On écrase les zombies devant
      const dmg = TRUCK.ramDamage * (this.level >= 4 ? TRUCK.ramArmor : 1);
      for (const z of g.horde.zombies) {
        if (!z.alive) continue;
        if (Math.hypot(z.x - this.x, z.y - this.y) > TRUCK.l * 0.55 * T) continue;
        const t = this.ramCd.get(z.id) || 0;
        if (g.time < t) continue;
        this.ramCd.set(z.id, g.time + 0.6);
        Sound.play('zhit');
        g.hitZombie(z, dmg, false, null);
      }
    }
    p.model.visible = false;
    this.refresh();
    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT = 0.1; this.sync(false); }
  }

  // ---------- Coop ----------
  sync(full) {
    const g = this.game;
    if (!g.coop) return;
    const m = { t: 'truck', s: { ...this.serialize(), driver: this.driver } };
    if (g.isClient) Net.api.send('host', m);
    else Net.api.broadcast(m);
  }

  // Reçu (de l'hôte, ou par l'hôte d'un invité qui conduit)
  apply(s, fromPeer) {
    const g = this.game;
    if (!s || !isFinite(s.x)) return;
    if (this.driving && s.driver !== g.myId) return;   // c'est moi qui conduis
    if (fromPeer && this.driver != null && this.driver !== fromPeer && this.driver !== s.driver) return;
    this.zone = String(s.zone); this.x = +s.x; this.y = +s.y; this.rot = +s.rot || 0;
    this.driver = s.driver == null ? null : s.driver;
    if (!fromPeer && (s.level | 0) !== this.level) {
      const up = (s.level | 0) > this.level;
      this.level = clamp(s.level | 0, 0, TRUCK.levels.length - 1);
      this.build();
      if (up) this.onUpgraded();
    }
    this.refresh();
  }

  // Voyage en bateau : le camion réparé suit l'équipe (garé près du ponton)
  onTravel(regionId, spawn) {
    const g = this.game, T = CONFIG.TILE;
    if (this.driving) this.exit();
    if (this.level < 1 || g.isClient) { this.refresh(); return; }
    const map = g.regions[regionId].world;
    for (let rad = 2; rad <= 16; rad += 0.5) {
      let done = false;
      for (let a = 0; a < 16; a++) {
        const x = spawn.x + Math.cos(a / 16 * Math.PI * 2) * rad * T, y = spawn.y + Math.sin(a / 16 * Math.PI * 2) * rad * T;
        if (this.freeAt(map, x, y, 0.3)) { this.zone = regionId; this.x = x; this.y = y; done = true; break; }
      }
      if (done) break;
    }
    this.driver = null;
    this.refresh();
    this.sync(true);
  }
}
