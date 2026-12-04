// ============================================================
//  Défenses posées dehors : barricades, pièges, barils.
//  Fabriquées à l'atelier, posées avec R (ou clic droit) en les
//  tenant en main, comme les coffres.
//
//  - barricades : bloquent tout le monde ; les zombies bloqués
//    tapent dessus (elles s'usent) ; E devant = réparer ;
//  - fosse à pieux : blesse et ralentit les zombies qui passent
//    dessus (5 fois, puis à réparer) ;
//  - fil à canettes : prévient quand un zombie le traverse ;
//  - baril explosif : E = allumer la mèche (3 s), ou il saute
//    quand un zombie tape dessus ;
//  - récupérateur d'eau : se remplit tout seul (plus vite sous la
//    pluie : game.rainMul) ; E = prendre une bouteille d'eau ;
//  - potager : E = planter (2 feuilles + 1 eau), puis récolter.
//  Pour ces deux-là, hp = eau stockée / étape du potager (0 vide,
//  1 pousse, 2 mûr) et t = minuterie.
//
//  En coop, c'est l'hôte qui décide (pièges, dégâts, explosions) :
//  les invités lui envoient « bplace » (poser) et « buse » (E).
// ============================================================
const BUILD_TYPES = {
  barricade:       { name: 'Barricade en bois', icon: '🛡️', hp: 400, w: 1.3, d: 0.35, solid: true,
                     repair: { wood: 2 }, repairHp: 120 },
  barricade_metal: { name: 'Barricade en tôle', icon: '🚧', hp: 1000, w: 1.3, d: 0.35, solid: true,
                     repair: { metal: 1, scrap: 1 }, repairHp: 250 },
  spike_pit:       { name: 'Fosse à pieux', icon: '🪤', hp: 5, w: 0.9, d: 0.9, solid: false, trap: 'spikes',
                     repair: { wood: 3 }, repairHp: 5 },
  can_alarm:       { name: 'Fil à canettes', icon: '🥫', hp: 1, w: 1.6, d: 0.3, solid: false, trap: 'alarm' },
  barrel:          { name: 'Baril explosif', icon: '🛢️', hp: 1, w: 0.55, d: 0.55, solid: true, trap: 'boom' },
  lure:            { name: 'Leurre sonore', icon: '📢', hp: 30, w: 0.4, d: 0.4, solid: false, trap: 'lure' },   // hp = secondes
  rain_barrel:     { name: 'Récupérateur d’eau', icon: '🪣', hp: 8, start: 0, w: 0.6, d: 0.6, solid: true, kind: 'water',
                     fill: 75 },     // secondes par bouteille (sans pluie)
  garden:          { name: 'Potager', icon: '🌱', hp: 2, start: 0, w: 1.1, d: 1.1, solid: false, kind: 'garden',
                     grow: 300, seeds: { leaves: 2 }, crop: [2, 4] },
};
const BUILD = {
  useRange: 1.0,          // E à moins d'une case du bord
  zombieHit: 8,           // dégâts d'un coup de zombie sur une barricade (× force du jour)
  spikeDamage: 0.45,      // part des PV max d'un zombie enlevée par la fosse
  spikeSlow: 2.5,         // secondes de ralentissement
  alarmCooldown: 20,
  fuse: 3,                // secondes de mèche
  boomRadius: 3.2,        // cases
  boomZombie: 90,         // dégâts au centre
  boomPlayer: 220,
  boomBuild: 250,
  boomNoise: 22,
};

class Builds {
  constructor(game) {
    this.game = game;
    this.list = new Map();   // id -> { id, type, zone, x, y, rot, hp, mesh, col, map, cd, fuseT }
    this.nextId = 1;
  }

  // ---------- Création / suppression ----------
  rectAt(type, x, y, rot) {
    const B = BUILD_TYPES[type], T = CONFIG.TILE;
    const across = Math.abs(Math.sin(rot || 0)) > 0.7;   // tournée d'un quart de tour
    const w = (across ? B.d : B.w) * T, h = (across ? B.w : B.d) * T;
    return { x: x - w / 2, y: y - h / 2, w, h };
  }

  create(data) {
    if (!BUILD_TYPES[data.type]) return null;
    const id = data.id || `b${this.nextId++}`;
    const n = parseInt(String(id).slice(1), 10);
    if (n >= this.nextId) this.nextId = n + 1;
    if (this.list.has(id)) this.remove(id);
    const B = BUILD_TYPES[data.type];
    const b = { id, type: data.type, zone: String(data.zone), x: +data.x || 0, y: +data.y || 0, rot: +data.rot || 0,
      hp: data.hp == null ? (B.start != null ? B.start : B.hp) : clamp(+data.hp, 0, B.hp), t: +data.t || 0,
      mesh: null, col: null, map: null, cd: 0, fuseT: 0 };
    this.list.set(id, b);
    this.refresh();
    return b;
  }

  remove(id) {
    const b = this.list.get(id);
    if (!b) return null;
    if (b.mesh) b.mesh.removeFromParent();
    this.detach(b);
    this.list.delete(id);
    return b;
  }

  serializeOne(b) {
    return { id: b.id, type: b.type, zone: b.zone, x: Math.round(b.x), y: Math.round(b.y),
      rot: Math.round(b.rot * 100) / 100, hp: Math.round(b.hp), t: Math.round(b.t || 0), f: b.fuseT > 0 ? 1 : 0 };
  }
  serialize() { return [...this.list.values()].map((b) => this.serializeOne(b)); }

  load(arr) {
    for (const id of [...this.list.keys()]) this.remove(id);
    for (const d of Array.isArray(arr) ? arr : []) if (d && d.zone && d.type) this.create(d);
  }

  // Reçu de l'hôte
  upsert(d) {
    const b = this.list.get(d.id);
    if (!b) { const nb = this.create(d); if (nb && d.f) nb.fuseT = BUILD.fuse; return; }
    b.hp = d.hp;
    b.t = d.t || 0;
    if (d.f && b.fuseT <= 0) b.fuseT = BUILD.fuse;
    this.paint(b);
  }

  // ---------- 3D et collisions ----------
  buildMesh(b) {
    const g = new THREE.Group();
    const mat = (c, r = 0.9, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    switch (b.type) {
      case 'barricade': {
        const wood = mat('#7a5a3a'), dark = mat('#5a4128');
        box(0.1, 1.0, 0.1, dark, -0.55, 0.5, 0); box(0.1, 1.0, 0.1, dark, 0.55, 0.5, 0);
        [0.25, 0.55, 0.85].forEach((y, i) => { box(1.3, 0.18, 0.07, wood, 0, y, 0.06).rotation.z = (i - 1) * 0.06; });
        box(1.35, 0.12, 0.06, dark, 0, 0.55, -0.05).rotation.z = 0.55;   // planche en travers
        break;
      }
      case 'barricade_metal': {
        const sheet = mat('#8a8f96', 0.6, 0.5), rust = mat('#8a5a3a', 0.8, 0.3);
        box(0.1, 1.15, 0.1, rust, -0.6, 0.57, 0); box(0.1, 1.15, 0.1, rust, 0.6, 0.57, 0);
        box(1.25, 1.0, 0.05, sheet, 0, 0.55, 0.05);
        box(1.25, 0.1, 0.07, rust, 0, 0.3, 0.08); box(1.25, 0.1, 0.07, rust, 0, 0.85, 0.08);
        break;
      }
      case 'spike_pit': {
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.42, 0.04, 16), mat('#2a2118'));
        hole.position.y = 0.02; g.add(hole);
        const spike = mat('#c9b48a');
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * Math.PI * 2, r = i ? 0.25 : 0;
          const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.35, 6), spike);
          c.position.set(Math.cos(a) * r, 0.17, Math.sin(a) * r);
          c.rotation.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4);
          c.userData.spike = true;
          g.add(c);
        }
        break;
      }
      case 'can_alarm': {
        const post = mat('#5a4128'), can = mat('#b9c2c9', 0.4, 0.6);
        box(0.06, 0.45, 0.06, post, -0.8, 0.22, 0); box(0.06, 0.45, 0.06, post, 0.8, 0.22, 0);
        box(1.6, 0.012, 0.012, mat('#d8d2c0'), 0, 0.38, 0);
        for (const x of [-0.35, 0, 0.35]) {
          const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 8), can);
          c.position.set(x, 0.3, 0); g.add(c);
        }
        break;
      }
      case 'lure': {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 14), mat('#c23a2a', 0.5, 0.4));
        body.rotation.x = Math.PI / 2; body.position.y = 0.2; g.add(body);
        for (const x of [-0.1, 0.1]) {
          const bell = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat('#d8c060', 0.4, 0.7));
          bell.position.set(x, 0.33, 0); g.add(bell);
        }
        box(0.04, 0.08, 0.04, mat('#2a2a2a'), -0.1, 0.08, 0); box(0.04, 0.08, 0.04, mat('#2a2a2a'), 0.1, 0.08, 0);
        break;
      }
      case 'rain_barrel': {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.7, 14, 1, true), mat('#3d6e8f', 0.6, 0.2));
        body.material.side = THREE.DoubleSide;
        body.position.y = 0.35; g.add(body);
        const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14), mat('#2c4f66'));
        bottom.position.y = 0.02; g.add(bottom);
        const water = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 14), mat('#6fb7e0', 0.15, 0.1));
        water.userData.water = true; g.add(water);
        box(0.7, 0.03, 0.06, mat('#5a4128'), 0, 0.72, 0);   // gouttière
        break;
      }
      case 'garden': {
        box(1.1, 0.12, 1.1, mat('#5a4128'), 0, 0.06, 0);
        box(1.0, 0.05, 1.0, mat('#3a2c1e', 1), 0, 0.13, 0);
        const leaf = mat('#5f9a3a'), carrot = mat('#e07a2a');
        for (let i = 0; i < 6; i++) {
          const x = -0.3 + (i % 3) * 0.3, z = i < 3 ? -0.22 : 0.22;
          const p = new THREE.Group();
          p.position.set(x, 0.15, z);
          const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 6), leaf);
          c.position.y = 0.15; p.add(c);
          const r = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), carrot);
          r.rotation.x = Math.PI; r.position.y = 0.02; r.userData.ripe = true; p.add(r);
          p.userData.plant = true;
          g.add(p);
        }
        break;
      }
      case 'barrel': {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.75, 14), mat('#b8322a', 0.6, 0.3));
        body.position.y = 0.375; g.add(body);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.1, 14), mat('#e8c23a', 0.6, 0.3));
        band.position.y = 0.45; g.add(band);
        break;
      }
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  // Usure visible : penche et assombrit (barricades), pieux couchés (fosse cassée)
  paint(b) {
    if (!b.mesh) return;
    const B = BUILD_TYPES[b.type], k = b.hp / B.hp;
    if (b.type === 'rain_barrel') {
      b.mesh.traverse((o) => { if (o.userData.water) { o.visible = b.hp > 0; o.position.y = 0.05 + 0.62 * k; } });
    } else if (b.type === 'garden') {
      const s = b.hp === 0 ? 0 : b.hp === 2 ? 1 : 0.2 + 0.8 * Math.min(1, (b.t || 0) / B.grow);
      b.mesh.traverse((o) => {
        if (o.userData.plant) { o.visible = s > 0; o.scale.setScalar(Math.max(0.01, s)); }
        if (o.userData.ripe) o.visible = b.hp === 2;
      });
    } else if (b.type === 'spike_pit') {
      b.mesh.traverse((o) => { if (o.userData.spike) o.visible = b.hp > 0; });
    } else if (B.solid && b.type !== 'barrel') {
      b.mesh.children.forEach((o, i) => { o.rotation.x = (1 - k) * 0.25 * (i % 2 ? 1 : -1); });
    }
  }

  detach(b) {
    if (b.map && b.col) {
      const i = b.map.colliders.indexOf(b.col);
      if (i >= 0) b.map.colliders.splice(i, 1);
    }
    b.map = null;
    b.col = null;
  }

  mapOf(zone) { const r = this.game.regions[zone]; return r ? r.world : null; }

  refresh() {
    const g = this.game, T = CONFIG.TILE;
    for (const b of this.list.values()) {
      const map = this.mapOf(b.zone);
      if (!map) { if (b.mesh) b.mesh.visible = false; continue; }
      if (!b.mesh) {
        b.mesh = this.buildMesh(b);
        g.scene.add(b.mesh);
        this.paint(b);
      }
      b.mesh.visible = b.zone === g.regionId;
      b.mesh.position.set(b.x / T, map.heightAt(b.x, b.y), b.y / T);
      b.mesh.rotation.y = b.rot;
      if (BUILD_TYPES[b.type].solid && b.map !== map) {
        this.detach(b);
        b.col = this.rectAt(b.type, b.x, b.y, b.rot);
        map.colliders.push(b.col);
        b.map = map;
      }
    }
  }

  // ---------- Poser ----------
  // Devant le joueur, en travers de son regard (barricades alignées sur la grille : 0 ou 90°)
  spotInFront(type) {
    const g = this.game, p = g.player, T = CONFIG.TILE, map = g.map;
    if (g.inside) return null;
    const B = BUILD_TYPES[type];
    const dist = (B.d / 2 + 0.6) * T;
    const x = p.x + p.dir.x * dist, y = p.y + p.dir.y * dist;
    // barricade : perpendiculaire au regard
    const rot = Math.abs(p.dir.x) > Math.abs(p.dir.y) ? Math.PI / 2 : 0;
    const r = this.rectAt(type, x, y, rot);
    if (map.collidesRect(r.x, r.y, r.w, r.h)) return null;
    const pr = p.rectAt(p.x, p.y);
    if (rectsOverlap(r.x, r.y, r.w, r.h, pr.x, pr.y, pr.w, pr.h)) return null;
    for (const o of this.list.values()) {
      if (o.zone !== g.regionId) continue;
      const or = this.rectAt(o.type, o.x, o.y, o.rot);
      if (rectsOverlap(r.x, r.y, r.w, r.h, or.x, or.y, or.w, or.h)) return null;
    }
    const door = g.onIsland ? g.base.doorPos : null;
    if (door && Math.hypot(door.x - x, door.y - y) < T * 1.6) return null;
    if (g.nearPier()) return null;
    return { type, zone: g.regionId, x: Math.round(x), y: Math.round(y), rot };
  }

  // ---------- Utiliser (E) ----------
  nearest(px, py) {
    const zone = this.game.regionId, T = CONFIG.TILE;
    if (this.game.inside) return null;
    let best = null, bestD = BUILD.useRange * T;
    for (const b of this.list.values()) {
      if (b.zone !== zone) continue;
      const r = this.rectAt(b.type, b.x, b.y, b.rot);
      const d = Math.hypot(Math.max(r.x - px, 0, px - (r.x + r.w)), Math.max(r.y - py, 0, py - (r.y + r.h)));
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  // Ce que fait E (texte de l'invite) ou null
  useText(b) {
    const B = BUILD_TYPES[b.type];
    if (b.type === 'barrel') return b.fuseT > 0 ? `${B.icon} La mèche brûle… éloigne-toi !` : `[E] Allumer la mèche du ${B.name.toLowerCase()} (3 s) ${B.icon}`;
    if (b.type === 'can_alarm') return `${B.icon} ${B.name} : tinte quand un zombie passe`;
    if (b.type === 'lure') return `${B.icon} Le leurre sonne encore ${Math.ceil(b.hp)} s : éloigne-toi !`;
    if (B.kind === 'water') return b.hp >= 1 ? `[E] Prendre de l’eau 💧 (${b.hp}/${B.hp})`
      : `${B.icon} ${B.name} vide : il se remplit tout seul (plus vite sous la pluie)`;
    if (B.kind === 'garden') {
      if (b.hp === 2) return '[E] Récolter les légumes 🥕';
      if (b.hp === 1) return `🌱 Ça pousse… ${Math.min(99, Math.floor(100 * (b.t || 0) / B.grow))} %`;
      return '[E] Planter (2 feuilles + 1 bouteille d’eau 💧)';
    }
    const cost = Object.entries(B.repair).map(([k, n]) => `${n} ${RESOURCES[k].name.toLowerCase()}`).join(' + ');
    const state = b.type === 'spike_pit' ? `${b.hp}/${B.hp} pièges` : `${Math.ceil(b.hp)}/${B.hp}`;
    if (b.hp >= B.hp) return `${B.icon} ${B.name} (${state})`;
    return `[E] Réparer : ${B.name} (${state}) · ${cost}`;
  }

  // Joueur local : E devant une défense
  use(b) {
    const g = this.game, B = BUILD_TYPES[b.type];
    if (b.type === 'barrel') {
      if (b.fuseT > 0) return;
      Sound.play('click');
      if (g.isClient) Net.api.send('host', { t: 'buse', id: b.id });
      else this.light(b);
      return;
    }
    if (B.kind === 'water') {
      if (b.hp < 1) return;
      Sound.play('collect');
      if (g.isClient) Net.api.send('host', { t: 'buse', id: b.id });
      else this.takeWater(b, null);
      return;
    }
    if (B.kind === 'garden') {
      if (b.hp === 1) return;
      if (b.hp === 0) {
        const inv = g.player.inventory;
        if (!g.gear.has('water') || Object.keys(B.seeds).some((k) => (inv[k] || 0) < B.seeds[k])) {
          Sound.play('deny');
          g.ui.toast('Il faut 2 feuilles et 1 bouteille d’eau 💧 (récupérateur d’eau)', '#ff9c9c');
          return;
        }
        g.gear.take('water', 1);
        g.onGearChanged();
        Sound.play('leaf');
      } else Sound.play('collect');
      if (g.isClient) Net.api.send('host', { t: 'buse', id: b.id });
      else if (b.hp === 0) this.plant(b);
      else this.harvest(b, null);
      return;
    }
    if (!B.repair || b.hp >= B.hp) return;
    const inv = g.player.inventory;
    if (Object.keys(B.repair).some((k) => (inv[k] || 0) < B.repair[k])) {
      Sound.play('deny');
      g.ui.toast('Pas assez de ressources pour réparer', '#ff9c9c');
      return;
    }
    Sound.play(b.type === 'barricade_metal' ? 'metal' : 'chop');
    if (g.isClient) Net.api.send('host', { t: 'buse', id: b.id });
    else this.repair(b);
  }

  // Hôte ou solo
  repair(b) {
    const g = this.game, B = BUILD_TYPES[b.type], inv = g.player.inventory;
    if (!B.repair || b.hp >= B.hp) return;
    if (Object.keys(B.repair).some((k) => (inv[k] || 0) < B.repair[k])) return;
    for (const k in B.repair) inv[k] -= B.repair[k];
    b.hp = Math.min(B.hp, b.hp + B.repairHp);
    this.paint(b);
    g.effects.burst(g.to3D(b.x, b.y, 0.6), '#c9a46a', 10);
    this.broadcast(b);
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    g.onGearChanged();
  }

  // Hôte ou solo. peer = invité qui reçoit l'objet (null : le joueur local)
  giveItem(peer, id, n) {
    const g = this.game;
    if (peer) { Net.api.send(peer, { t: 'item', id, n }); return; }
    g.gear.give(id, n);
    g.ui.toast(`${ITEMS[id].icon} +${n} ${ITEMS[id].name}`, '#9fd8ff');
    g.onGearChanged();
  }

  takeWater(b, peer) {
    if (b.hp < 1) return;
    b.hp--;
    this.paint(b);
    this.broadcast(b);
    this.giveItem(peer, 'water', 1);
  }

  plant(b) {
    const g = this.game, B = BUILD_TYPES[b.type], inv = g.player.inventory;
    if (b.hp !== 0 || Object.keys(B.seeds).some((k) => (inv[k] || 0) < B.seeds[k])) return;
    for (const k in B.seeds) inv[k] -= B.seeds[k];
    b.hp = 1;
    b.t = 0;
    this.paint(b);
    this.broadcast(b);
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    g.onGearChanged();
  }

  harvest(b, peer) {
    const B = BUILD_TYPES[b.type];
    if (b.hp !== 2) return;
    b.hp = 0;
    b.t = 0;
    this.paint(b);
    this.broadcast(b);
    this.giveItem(peer, 'vegetables', randInt(B.crop[0], B.crop[1]));
  }

  light(b) {
    if (b.fuseT > 0) return;
    b.fuseT = BUILD.fuse;
    this.broadcast(b);
    if (this.near(b, 14)) this.game.ui.toast('🔥 Mèche allumée : éloigne-toi !', '#ffb07a');
  }

  near(b, cases) {
    const p = this.game.player;
    return b.zone === this.game.regionId && !this.game.inside && Math.hypot(p.x - b.x, p.y - b.y) < cases * CONFIG.TILE;
  }

  // ---------- Dégâts (hôte ou solo) ----------
  // Défense solide qui bloque un zombie en (x, y) (ou null)
  blockerNear(x, y, range) {
    const zone = this.game.regionId;
    let best = null, bestD = range;
    for (const b of this.list.values()) {
      const B = BUILD_TYPES[b.type];
      if (b.zone !== zone || !B.solid || !(B.repair || B.trap === 'boom')) continue;   // pas le récupérateur d'eau
      const r = this.rectAt(b.type, b.x, b.y, b.rot);
      const d = Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.h)));
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  damage(b, amount) {
    if (!this.list.has(b.id)) return;
    if (b.type === 'barrel') { this.explode(b); return; }
    b.hp = Math.max(0, b.hp - amount);
    if (this.near(b, 12)) Sound.play(b.type === 'barricade_metal' ? 'metal' : 'chop');
    if (b.hp <= 0) this.destroy(b);
    else { this.paint(b); this.broadcast(b); }
  }

  destroy(b) {
    const g = this.game, B = BUILD_TYPES[b.type];
    g.effects.burst(g.to3D(b.x, b.y, 0.6), '#7a5a3a', 24);
    if (this.near(b, 30)) g.ui.toast(`💥 ${B.icon} ${B.name} détruite !`, '#ff9c8c');
    this.remove(b.id);
    if (g.coop) Net.api.broadcast({ t: 'buildRm', id: b.id, boom: 0 });
  }

  explode(b) {
    const g = this.game, T = CONFIG.TILE, R = BUILD.boomRadius * T;
    if (!this.list.has(b.id)) return;
    this.remove(b.id);
    this.boomFx(b.x, b.y, b.zone);
    if (g.coop) Net.api.broadcast({ t: 'buildRm', id: b.id, boom: 1, x: b.x, y: b.y, zone: b.zone });
    if (b.zone !== g.regionId) return;
    for (const z of g.horde.zombies) {
      if (!z.alive) continue;
      const d = Math.hypot(z.x - b.x, z.y - b.y);
      if (d < R) g.resolveZombieHit(z.id, g.myId, Math.round(BUILD.boomZombie * (1 - 0.6 * d / R)));
    }
    if (g.coop) {
      for (const [pid, q] of g.coop.peers) {
        const d = Math.hypot(q.tx - b.x, q.ty - b.y);
        if (d < R) Net.api.send(pid, { t: 'boomHurt', d: Math.round(BUILD.boomPlayer * (1 - 0.6 * d / R)) });
      }
    }
    for (const o of [...this.list.values()]) {   // réaction en chaîne
      if (o.zone !== b.zone || Math.hypot(o.x - b.x, o.y - b.y) >= R) continue;
      if (o.type === 'barrel') this.explode(o);
      else this.damage(o, BUILD.boomBuild);
    }
    g.makeNoise(b.x, b.y, BUILD.boomNoise);
  }

  // Tout le monde : flash, son, et dégâts au joueur local
  boomFx(x, y, zone) {
    const g = this.game, T = CONFIG.TILE, R = BUILD.boomRadius * T;
    if (zone !== g.regionId || g.inside) return;
    g.effects.burst(g.to3D(x, y, 0.8), '#ffb347', 40);
    g.effects.burst(g.to3D(x, y, 1.2), '#5a5048', 24);
    const d = Math.hypot(g.player.x - x, g.player.y - y);
    if (d < 25 * T) Sound.play('shotgun');
    if (d < R && !g.isClient) g.hurtPlayer(Math.round(BUILD.boomPlayer * (1 - 0.6 * d / R)));
    if (d < 6 * T) g.rig.shake && g.rig.shake(0.4);
  }

  // ---------- Pièges (hôte ou solo, chaque image) ----------
  update(dt) {
    const g = this.game, T = CONFIG.TILE;
    for (const b of this.list.values()) {
      if (b.fuseT > 0) {   // tout le monde voit la mèche ; l'hôte fait exploser
        b.fuseT -= dt;
        if (b.mesh && b.mesh.visible && Math.random() < dt * 20) g.effects.burst(g.to3D(b.x, b.y, 0.85), '#ffd27a', 2);
        if (b.fuseT <= 0 && !g.isClient) { this.explode(b); continue; }
      }
      const B = BUILD_TYPES[b.type], rain = g.rainMul || 1;
      // Eau et potager : minuteries (l'hôte décide ; les invités n'avancent que l'affichage)
      if (B.kind === 'water' && b.hp < B.hp) {
        b.t += dt * rain;
        if (b.t >= B.fill && !g.isClient) { b.t = 0; b.hp++; this.paint(b); this.broadcast(b); }
      } else if (B.kind === 'garden' && b.hp === 1) {
        b.t += dt * rain;
        if (b.mesh && b.mesh.visible) this.paint(b);
        if (b.t >= B.grow && !g.isClient) {
          b.hp = 2; b.t = 0;
          this.paint(b);
          this.broadcast(b);
          if (b.zone === g.regionId) g.teamToast('🥕 Les légumes du potager sont mûrs !', '#9ff59f');
        }
      }
      if (g.isClient || b.zone !== g.regionId) continue;
      if (b.cd > 0) b.cd -= dt;
      // Leurre : sonne toutes les 2 s, attire les zombies et la horde migratoire, puis se casse
      if (B.trap === 'lure') {
        b.hp -= dt;
        const mig = g.horde.mig;
        if (mig && mig.zone === b.zone) mig.lure = { x: b.x, y: b.y };
        if (b.cd <= 0) {
          b.cd = 2;
          g.makeNoise(b.x, b.y, 25);
          if (this.near(b, 20)) Sound.play('metal');
        }
        if (b.hp <= 0) {
          if (mig && mig.lure && mig.lure.x === b.x && mig.lure.y === b.y) mig.lure = null;
          this.remove(b.id);
          if (g.coop) Net.api.broadcast({ t: 'buildRm', id: b.id, boom: 0 });
        }
        continue;
      }
      if (!B.trap || B.trap === 'boom') continue;
      for (const z of g.horde.zombies) {
        if (!z.alive) continue;
        if (B.trap === 'spikes') {
          if (b.hp <= 0 || (z.trapCd || 0) > 0) continue;
          if (Math.hypot(z.x - b.x, z.y - b.y) > 0.45 * T) continue;
          z.trapCd = 1.5;
          z.slowT = BUILD.spikeSlow;
          b.hp--;
          this.paint(b);
          this.broadcast(b);
          if (this.near(b, 14)) Sound.play('zhit');
          g.resolveZombieHit(z.id, g.myId, Math.max(1, Math.round((z.maxHp || ZOMBIE.hp) * BUILD.spikeDamage)));
          if (b.hp <= 0 && this.near(b, 30)) g.ui.toast('🪤 Une fosse à pieux est cassée : E devant pour la réparer', '#ffc27a');
        } else if (B.trap === 'alarm' && b.cd <= 0) {
          const r = this.rectAt(b.type, b.x, b.y, b.rot);
          if (z.x < r.x - 0.2 * T || z.x > r.x + r.w + 0.2 * T || z.y < r.y - 0.2 * T || z.y > r.y + r.h + 0.2 * T) continue;
          b.cd = BUILD.alarmCooldown;
          this.alarm(b);
          if (g.coop) Net.api.broadcast({ t: 'alarm', id: b.id });
          break;
        }
      }
    }
    for (const z of g.horde.zombies) if (z.trapCd > 0) z.trapCd -= dt;
  }

  // Tout le monde : les canettes tintent
  alarm(b) {
    const g = this.game, T = CONFIG.TILE;
    if (!b || b.zone !== g.regionId) return;
    const dx = b.x - g.player.x, dy = b.y - g.player.y, d = Math.round(Math.hypot(dx, dy) / T);
    const dirs = ['à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest', 'au nord', 'au nord-est'];
    const where = d < 3 ? 'tout près' : `à ${d} cases ${dirs[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8]}`;
    Sound.play('metal');
    g.ui.toast(`🥫 Les canettes tintent ${where} : un zombie arrive !`, '#ffc27a');
  }

  broadcast(b) {
    if (this.game.coop && this.game.coop.isHost) Net.api.broadcast({ t: 'build', b: this.serializeOne(b) });
  }

  // Hôte : messages des invités
  placeForPeer(m) {
    if (!m || !BUILD_TYPES[m.type] || typeof m.zone !== 'string' || !isFinite(m.x) || !isFinite(m.y)) return;
    const b = this.create({ type: m.type, zone: m.zone, x: m.x, y: m.y, rot: m.rot });
    if (b) this.broadcast(b);
  }
  useForPeer(id, peer) {
    const b = this.list.get(id), B = b && BUILD_TYPES[b.type];
    if (!b) return;
    if (b.type === 'barrel') this.light(b);
    else if (B.kind === 'water') this.takeWater(b, peer);
    else if (B.kind === 'garden') { if (b.hp === 0) this.plant(b); else this.harvest(b, peer); }
    else this.repair(b);
  }
}
