// ============================================================
//  Lieux à risque / récompense : hôpital, commissariat, supermarché.
//
//  Un bâtiment en ruine (murs, enseigne) posé au même endroit pour
//  une graine donnée, avec des meubles à fouiller (E). Le butin
//  revient chaque jour de survie. Quand on approche, des zombies
//  (les « gardiens ») sont déjà là et restent autour du bâtiment.
//  Visible en couleur sur la mini-carte.
//
//  Coop : l'hôte décide (fouille : « ploot », état : « pl »).
// ============================================================
const PLACES = {
  hospital:    { name: 'Hôpital', icon: '🏥', sign: 'HÔPITAL', color: [235, 70, 70], wall: '#c9c4bc', guards: 10,
                 crate: 'armoire à pharmacie', crates: 5, empty: 0.1,
                 loot: [['antibiotics', 0.55, 1, 2], ['poultice', 0.7, 1, 3], ['antidote', 0.2, 1, 1], ['water', 0.3, 1, 1],
                        ['drawing', 0.15, 1, 1], ['journal', 0.15, 1, 1]] },
  police:      { name: 'Commissariat', icon: '🚓', sign: 'POLICE', color: [70, 120, 235], wall: '#9aa3ad', guards: 8, guardType: 'armored',
                 crate: 'casier', crates: 4, empty: 0.15,
                 loot: [['bullets', 0.85, 6, 18], ['pistol', 0.12, 1, 1], ['shotgun', 0.06, 1, 1], ['rifle', 0.04, 1, 1],
                        ['journal', 0.2, 1, 1]] },
  supermarket: { name: 'Supermarché pillé', icon: '🛒', sign: 'MARCHÉ', color: [235, 200, 70], wall: '#b8a88a', guards: 5,
                 crate: 'rayon', crates: 6, empty: 0.45,
                 loot: [['canned_food', 0.5, 1, 2], ['water', 0.6, 1, 2], ['stew', 0.1, 1, 1], ['bedroll', 0.06, 1, 1],
                        ['drawing', 0.2, 1, 1], ['journal', 0.1, 1, 1]] },
};
const PLACE_REGIONS = { island: ['supermarket'], north: ['police'], quarry: ['police'], city: ['hospital', 'supermarket'] };
const PLACE_SIZE = 7;          // côté en cases
const PLACE_ALERT = 30;        // cases : les gardiens arrivent avant que tu sois là
// Signaux radio (radio de la base, une fois par jour) : un colis laissé par des survivants… ou un piège
const SIGNAL = { trap: 0.4, color: [80, 220, 235], trapDamage: 160, ambush: 5, noise: 20,
  loot: [['canned_food', 2], ['bullets', 15], ['antibiotics', 1], ['water', 2]], res: { metal: 5, scrap: 8 } };

class Places {
  constructor(game) {
    this.game = game;
    this.byRegion = {};        // regionId -> [place]
  }

  key(p) { return `${p.zone}:${p.type}`; }
  loot() { return (this.game.stats.placeLoot = this.game.stats.placeLoot || {}); }
  list() { return this.byRegion[this.game.regionId] || []; }

  // La région devient la région courante : on construit ses lieux (une fois) et on montre les bons
  enter(regionId) {
    const g = this.game;
    if (!this.byRegion[regionId]) this.build(regionId);
    for (const id in this.byRegion) for (const p of this.byRegion[id]) p.group.visible = id === regionId;
    const list = this.byRegion[regionId];
    if (list.length && g.state !== 'title') {
      const names = list.map((p) => `${PLACES[p.type].icon} ${PLACES[p.type].name.toLowerCase()}`).join(' et ');
      setTimeout(() => g.ui.toast(`📍 Il y a ${list.length > 1 ? 'un ' : 'un '}${names} dans la région (en couleur sur la carte) : bon butin… et des zombies.`, '#ffe07a'), 1500);
    }
  }

  build(regionId) {
    const g = this.game, r = g.regions[regionId], w = r && r.world;
    this.byRegion[regionId] = [];
    if (!w) return;
    const rnd = mulberry32((g.island.seed || 1) * 31 + regionId.length * 977 + regionId.charCodeAt(0));
    for (const type of PLACE_REGIONS[regionId] || []) {
      const spot = this.findSpot(w, regionId, rnd);
      if (spot) this.byRegion[regionId].push(this.create(type, regionId, w, spot.tx, spot.ty, rnd));
    }
  }

  findSpot(w, regionId, rnd) {
    const g = this.game, S = PLACE_SIZE, T = CONFIG.TILE;
    for (let i = 0; i < 600; i++) {
      const tx = 4 + Math.floor(rnd() * (w.w - S - 8)), ty = 4 + Math.floor(rnd() * (w.h - S - 8));
      let ok = true;
      for (let y = ty - 1; y <= ty + S && ok; y++) {
        for (let x = tx - 1; x <= tx + S && ok; x++) {
          const t = w.getTile(x, y);
          if (TILE_INFO[t].solid || t === TILE.WATER || t === TILE.DEEP_WATER) ok = false;
        }
      }
      if (!ok) continue;
      const cx = (tx + S / 2) * T, cy = (ty + S / 2) * T;
      if (w.pier && Math.hypot(cx - (w.pier.tx + 0.5) * T, cy - (w.pier.ty + 0.5) * T) < 16 * T) continue;
      if (regionId === 'island' && Math.hypot(cx - g.base.x, cy - g.base.y) < 22 * T) continue;
      if (regionId === 'island' && g.npcs.some((n) => Math.hypot(cx - n.x, cy - n.y) < 10 * T)) continue;
      if ((this.byRegion[regionId] || []).some((p) => Math.hypot(cx - p.x, cy - p.y) < 14 * T)) continue;
      return { tx, ty };
    }
    return null;
  }

  create(type, zone, w, tx, ty, rnd) {
    const g = this.game, P = PLACES[type], S = PLACE_SIZE, T = CONFIG.TILE;
    const p = { type, zone, tx, ty, x: (tx + S / 2) * T, y: (ty + S / 2) * T, cols: [], crates: [], group: new THREE.Group(), tiles: new Set(), alertDay: 0 };
    const wallMat = new THREE.MeshStandardMaterial({ color: P.wall, roughness: 0.95 });
    const floorMat = new THREE.MeshStandardMaterial({ color: '#6e6a64', roughness: 1 });
    const h0 = w.heightAt(p.x, p.y);
    // On dégage le terrain (arbres, débris) sous le bâtiment
    const view = g.regions[zone] && g.regions[zone].view;
    for (let y = ty; y < ty + S; y++) {
      for (let x = tx; x < tx + S; x++) {
        const i = w.idx(x, y);
        if (!w.objects[i]) continue;
        if (view) w.removeObject(x, y);
        else { w.objects[i] = OBJ.NONE; w.objectHp[i] = 0; w.removed.add(i); }
      }
    }
    // Sol
    const floor = new THREE.Mesh(new THREE.BoxGeometry(S, 0.06, S), floorMat);
    floor.position.set(tx + S / 2, h0 + 0.03, ty + S / 2);
    floor.receiveShadow = true;
    p.group.add(floor);
    // Murs (une porte au sud, des trous par endroits)
    for (let i = 0; i < S; i++) {
      for (const [x, y] of [[tx + i, ty], [tx + i, ty + S - 1], [tx, ty + i], [tx + S - 1, ty + i]]) {
        p.tiles.add(w.idx(x, y));
        const door = y === ty + S - 1 && (x === tx + 3 || x === tx + 4) ;
        if (door || rnd() < 0.15) continue;
        const hh = 1.1 + rnd() * 0.6;
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, hh, 1), wallMat);
        m.position.set(x + 0.5, w.heightAt((x + 0.5) * T, (y + 0.5) * T) + hh / 2, y + 0.5);
        m.castShadow = m.receiveShadow = true;
        p.group.add(m);
        const col = { x: x * T, y: y * T, w: T, h: T };
        w.colliders.push(col);
        p.cols.push(col);
      }
    }
    // Enseigne au-dessus de la porte
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#1e1c1a'; cx.fillRect(0, 0, 256, 64);
    cx.fillStyle = `rgb(${P.color.join(',')})`;
    cx.font = 'bold 38px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText(P.sign, 128, 34);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv) }));
    sign.position.set(tx + S / 2, h0 + 2.1, ty + S - 0.45);
    p.group.add(sign);
    const post = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 0.1), wallMat);
    post.position.set(tx + S / 2, h0 + 1.78, ty + S - 0.5);
    p.group.add(post);
    // Meubles à fouiller, contre les murs intérieurs
    const spots = [];
    for (let i = 1; i < S - 1; i++) { spots.push([tx + i, ty + 1]); spots.push([tx + 1, ty + i]); spots.push([tx + S - 2, ty + i]); }
    const crateMat = new THREE.MeshStandardMaterial({ color: type === 'hospital' ? '#e8e4dc' : type === 'police' ? '#5d6670' : '#8a6a44', roughness: 0.8 });
    for (let k = 0; k < P.crates && spots.length; k++) {
      const [x, y] = spots.splice(Math.floor(rnd() * spots.length), 1)[0];
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.5), crateMat);
      m.position.set(x + 0.5, w.heightAt((x + 0.5) * T, (y + 0.5) * T) + 0.45, y + 0.5);
      m.castShadow = true;
      p.group.add(m);
      p.crates.push({ i: k, x: (x + 0.5) * T, y: (y + 0.5) * T, mesh: m });
    }
    g.scene.add(p.group);
    if (g.ui && g.regionId === zone) g.ui.buildMinimap();
    return p;
  }

  // Couleur de la case i sur la mini-carte (ou null)
  tileColor(i) {
    for (const p of this.list()) if (p.tiles.has(i)) return PLACES[p.type].color;
    const s = this.signal(), w = this.game.world;
    if (s && s.zone === this.game.regionId) {
      const T = CONFIG.TILE, x = i % w.w, y = Math.floor(i / w.w);
      if (Math.abs(x - Math.floor(s.x / T)) <= 1 && Math.abs(y - Math.floor(s.y / T)) <= 1) return SIGNAL.color;
    }
    return null;
  }

  // ---------- Signaux radio ----------
  signal() { return this.game.stats.signal || null; }

  // Radio de la base : texte à afficher (ou null : message ordinaire)
  radio() {
    const g = this.game, day = g.horde.day, s = this.signal();
    if (s) return `📻 Le signal se répète : « …${this.where(s)}… » (en bleu clair sur la carte)`;
    if ((g.stats.signalDay || 0) >= day) return null;
    const n = this.newSignal();
    if (!n) return null;
    return n.trap
      ? `📻 Une voix calme : « Ici des amis. On a des vivres et des médicaments pour vous, ${this.where(n)}. Venez seuls, et venez vite. »`
      : `📻 Une voix fatiguée : « …si quelqu’un entend… on a laissé un colis ${this.where(n)}… on ne peut pas tout porter… bonne chance… »`;
  }

  where(s) {
    const g = this.game, r = g.regions[s.zone], w = r.world, T = CONFIG.TILE;
    const dx = s.x / T - w.w / 2, dy = s.y / T - w.h / 2;
    const dirs = ['à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest', 'au nord', 'au nord-est'];
    const dir = Math.hypot(dx, dy) < w.w * 0.15 ? 'au centre' : dirs[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
    return `${dir} de ${s.zone === 'island' ? 'l’île' : REGIONS[s.zone].name}`;
  }

  newSignal() {
    const g = this.game, T = CONFIG.TILE;
    const zones = REGION_ORDER.filter((id) => id === 'island' || g.stats['visit_' + id]);
    const zone = zones[Math.floor(Math.random() * zones.length)];
    if (!g.regions[zone]) g.regions[zone] = { world: makeRegionWorld(zone, g.island.seed), view: null };
    const w = g.regions[zone].world;
    for (let k = 0; k < 400; k++) {
      const tx = 4 + Math.floor(Math.random() * (w.w - 8)), ty = 4 + Math.floor(Math.random() * (w.h - 8));
      const t = w.getTile(tx, ty), i = w.idx(tx, ty);
      if (TILE_INFO[t].solid || t === TILE.WATER || t === TILE.DEEP_WATER || w.objects[i]) continue;
      const x = (tx + 0.5) * T, y = (ty + 0.5) * T;
      if (w.pier && Math.hypot(x - (w.pier.tx + 0.5) * T, y - (w.pier.ty + 0.5) * T) < 12 * T) continue;
      if (zone === 'island' && Math.hypot(x - g.base.x, y - g.base.y) < 15 * T) continue;
      g.stats.signal = { zone, x, y, trap: Math.random() < SIGNAL.trap };
      g.stats.signalDay = g.horde.day;
      if (zone === g.regionId) g.ui.buildMinimap();
      return g.stats.signal;
    }
    return null;
  }

  // Colis du signal : modèle 3D quand on est dans la bonne région
  updateSignal() {
    const g = this.game, s = this.signal(), T = CONFIG.TILE;
    const show = !!s && s.zone === g.regionId && !g.inside;
    if (show && !this.sigMesh) {
      const m = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.5), new THREE.MeshStandardMaterial({ color: '#4f6b3a', roughness: 0.9 }));
      box.position.y = 0.22;
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 6), new THREE.MeshStandardMaterial({ color: '#2a2a2a' }));
      ant.position.set(0.25, 0.9, 0);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff4040' }));
      led.position.set(0.25, 1.47, 0);
      m.add(box, ant, led);
      m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.sigMesh = m;
      this.sigLed = led;
      g.scene.add(m);
    }
    if (this.sigMesh) {
      this.sigMesh.visible = show;
      if (show) {
        this.sigMesh.position.set(s.x / T, g.world.heightAt(s.x, s.y), s.y / T);
        this.sigLed.visible = Math.sin(g.time * 6) > 0;
      }
    }
  }

  openSignal() {
    const g = this.game, s = this.signal(), T = CONFIG.TILE;
    if (!s) return;
    g.stats.signal = null;
    g.ui.buildMinimap();
    if (s.trap) {
      Sound.play('shotgun');
      g.effects.burst(g.to3D(s.x, s.y, 0.8), '#ffb347', 40);
      g.hurtPlayer(SIGNAL.trapDamage);
      g.makeNoise(s.x, s.y, SIGNAL.noise);
      // les « pillards » : des zombies en armure arrivent de tous les côtés
      if (!g.isClient) {
        const h = g.horde;
        const list = h.zombies.filter((z) => z.alive && z.id < h.active && !z.target && !z.home && !z.siege)
          .sort((a, b) => (b.type === 'armored') - (a.type === 'armored')).slice(0, SIGNAL.ambush);
        list.forEach((z, k) => {
          const a = k / list.length * Math.PI * 2;
          const x = s.x + Math.cos(a) * 7 * T, y = s.y + Math.sin(a) * 7 * T, r = z.body.rectAt(x, y);
          if (!g.world.collidesRect(r.x, r.y, r.w, r.h)) { z.body.x = z.tx = x; z.body.y = z.ty = y; }
          z.noise = { x: s.x, y: s.y, t: 15 };
        });
      }
      g.ui.toast('💥 C’était un piège de pillards ! Le colis a explosé… et ils arrivent.', '#ff9c8c');
      return;
    }
    Sound.play('collect');
    for (const [id, n] of SIGNAL.loot) g.gear.give(id, n);
    for (const k in SIGNAL.res) g.addTeamRes ? g.addTeamRes(k, SIGNAL.res[k]) : null;
    g.ui.toast('🤝 Des survivants ont laissé ce colis : conserves, balles, antibiotiques, eau, métal et ferraille !', '#9ff59f');
    g.onGearChanged();
  }

  // ---------- Fouiller ----------
  lootedToday(p, i) {
    const l = this.loot()[this.key(p)];
    return !!(l && l[i] >= this.game.horde.day);
  }

  nearest(px, py) {
    if (this.game.inside) return null;
    const s = this.signal();
    if (s && s.zone === this.game.regionId && Math.hypot(s.x - px, s.y - py) < CONFIG.TILE * 1.2) return { sig: true };
    let best = null, bestD = CONFIG.TILE * 1.0;
    for (const p of this.list()) {
      for (const c of p.crates) {
        const d = Math.hypot(c.x - px, c.y - py);
        if (d < bestD) { bestD = d; best = { p, c }; }
      }
    }
    return best;
  }

  prompt(n) {
    if (n.sig) return ['[E] Ouvrir le colis du signal radio 📦📻', '#7fe0ea'];
    const P = PLACES[n.p.type];
    return this.lootedToday(n.p, n.c.i) ? [`🔍 ${P.crate} déjà fouillé (le butin revient demain)`, '#c9d2dd']
      : [`[E] Fouiller : ${P.crate} (${P.name})`, '#ffe07a'];
  }

  search(n) {
    const g = this.game;
    if (n.sig) { this.openSignal(); return; }
    if (this.lootedToday(n.p, n.c.i)) return;
    Sound.play('metal');
    if (g.isClient) {
      this.mark(this.key(n.p), n.c.i, g.horde.day);
      Net.api.send('host', { t: 'ploot', k: this.key(n.p), i: n.c.i });
    } else this.doSearch(this.key(n.p), n.c.i, null);
  }

  mark(k, i, day) {
    const l = this.loot();
    (l[k] = l[k] || [])[i] = day;
  }

  // Hôte ou solo. peer = invité qui fouille (null : le joueur local)
  doSearch(k, i, peer) {
    const g = this.game, [zone, type] = k.split(':'), P = PLACES[type];
    if (!P) return;
    const p = (this.byRegion[zone] || []).find((q) => q.type === type);
    if (!p || !p.crates[i] || this.lootedToday(p, i)) return;
    this.mark(k, i, g.horde.day);
    if (g.coop) Net.api.broadcast({ t: 'pl', k, i, d: g.horde.day });
    const got = [];
    if (Math.random() >= P.empty) {
      for (const [id, chance, a, b] of P.loot) if (Math.random() < chance) got.push([id, randInt(a, b)]);
    }
    if (!got.length) {
      if (peer) Net.api.send(peer, { t: 'toast', text: '🕸️ Déjà pillé… il ne reste rien.', color: '#c9d2dd' });
      else g.ui.toast('🕸️ Déjà pillé… il ne reste rien.', '#c9d2dd');
      return;
    }
    for (const [id, n] of got) {
      if (peer) Net.api.send(peer, { t: 'item', id, n });
      else g.gear.give(id, n);
    }
    if (!peer) {
      Sound.play('collect');
      g.ui.toast(`🔍 Trouvé : ${got.map(([id, n]) => `${n} ${ITEMS[id].icon} ${ITEMS[id].name}`).join(', ')}`, '#9ff59f');
      g.onGearChanged();
    }
  }

  // ---------- Gardiens (hôte ou solo) ----------
  update(dt) {
    const g = this.game, T = CONFIG.TILE, h = g.horde;
    this.updateSignal();
    if (g.isClient || g.state !== 'playing' || !h.authority) return;
    const players = h.players();
    for (const p of this.list()) {
      if (p.alertDay === h.day) continue;
      if (!players.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < PLACE_ALERT * T)) continue;
      p.alertDay = h.day;
      const P = PLACES[p.type];
      // des zombies loin des joueurs viennent garder le lieu
      const free = h.zombies.filter((z) => z.alive && z.id < h.active && !z.target && !z.siege && !z.home
        && !players.some((q) => Math.hypot(q.x - z.x, q.y - z.y) < 22 * T));
      free.sort((a, b) => (b.type === P.guardType) - (a.type === P.guardType));
      let n = 0;
      for (const z of free.slice(0, P.guards)) {
        for (let k = 0; k < 20; k++) {
          const x = (p.tx + 1.5 + Math.random() * (PLACE_SIZE - 3)) * T, y = (p.ty + 1.5 + Math.random() * (PLACE_SIZE - 3)) * T;
          const r = z.body.rectAt(x, y);
          if (g.world.collidesRect(r.x, r.y, r.w, r.h)) continue;
          z.body.x = z.tx = x; z.body.y = z.ty = y;
          z.home = { x: p.x, y: p.y, r: 3 * T };
          z.noise = null;
          if (z.group) { z.group.members = z.group.members.filter((m) => m !== z); z.group.alive = Math.max(0, z.group.alive - 1); z.group = null; }
          n++;
          break;
        }
      }
    }
  }
}
