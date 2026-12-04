// ============================================================
//  Chien compagnon : il détecte les zombies.
//
//  - Parfois, un chien errant rôde dans une région (marron sur la
//    carte). E devant lui avec 1 viande : il te suit pour de bon.
//  - Il te suit partout (même en voyage) et grogne quand un zombie
//    approche (à moins de 12 cases), en disant de quel côté : très
//    utile la nuit ou dans le brouillard.
//  Hôte ou solo (stats.dog est enregistré avec la partie).
// ============================================================
const DOG = {
  chance: 0.35,        // chance qu'un chien errant soit dans une région
  cost: { meat: 1 },
  follow: 1.8,         // cases derrière toi
  speed: 165,          // pixels/s quand il te rattrape
  sense: 12,           // cases : il sent les zombies
  again: 25,           // secondes avant de re-signaler le même zombie
  names: ['Rex', 'Pirate', 'Moka', 'Filou', 'Tango', 'Nala', 'Biscuit', 'Lune'],
};
const DIRS8 = ['à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest', 'au nord', 'au nord-est'];

class Dog {
  constructor(game) {
    this.game = game;
    this.model = this.buildModel();
    this.model.visible = false;
    game.scene.add(this.model);
    this.x = 0; this.y = 0;
    this.stray = null;       // { zone } : chien errant pas encore apprivoisé
    this.walkT = 0; this.moving = false;
    this.dir = { x: 0, y: 1 }; this.wanderT = 0;
    this.scanT = 1;
    this.seen = new Map();   // id de zombie -> temps du dernier grognement
    this.barkT = 0;
    if (this.owned) this.placeNearPlayer();
  }

  get owned() { return this.game.stats.dog || null; }

  buildModel() {
    const g = new THREE.Group(), fur = '#8a5a32', dark = '#4a3020';
    const body = box(0.32, 0.3, 0.75, fur, 0, 0.45, 0);
    const head = box(0.28, 0.26, 0.3, fur, 0, 0.66, -0.45);
    const snout = box(0.16, 0.12, 0.16, dark, 0, 0.6, -0.65);
    const e1 = box(0.07, 0.14, 0.06, dark, -0.1, 0.84, -0.42), e2 = box(0.07, 0.14, 0.06, dark, 0.1, 0.84, -0.42);
    const tail = box(0.07, 0.07, 0.3, fur, 0, 0.6, 0.48);
    tail.rotation.x = -0.6;
    const legs = [[-0.11, -0.27], [0.11, -0.27], [-0.11, 0.27], [0.11, 0.27]].map(([x, z]) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.32, z);
      pivot.add(box(0.08, 0.32, 0.08, dark, 0, -0.16, 0));
      return pivot;
    });
    g.add(body, head, snout, e1, e2, tail, ...legs);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.legs = legs; this.tail = tail; this.head = head;
    return g;
  }

  placeNearPlayer() {
    const p = this.game.player, T = CONFIG.TILE;
    this.x = p.x + T; this.y = p.y + T;
  }

  // ---------- Régions ----------
  onRegion(id) {
    const g = this.game;
    this.stray = null;
    if (this.owned) { this.placeNearPlayer(); return; }
    if (g.isClient || Math.random() > DOG.chance || (id === 'island' && g.horde.day < 2)) { this.model.visible = false; return; }
    const w = g.world, T = CONFIG.TILE;
    for (let k = 0; k < 300; k++) {
      const tx = 6 + Math.floor(Math.random() * (w.w - 12)), ty = 6 + Math.floor(Math.random() * (w.h - 12));
      const x = (tx + 0.5) * T, y = (ty + 0.5) * T, t = w.getTile(tx, ty);
      if (TILE_INFO[t].solid || t === TILE.WATER || t === TILE.DEEP_WATER || w.objects[w.idx(tx, ty)]) continue;
      if (Math.hypot(x - g.player.x, y - g.player.y) < 12 * T) continue;
      this.x = x; this.y = y;
      this.stray = { zone: id };
      g.ui.buildMinimap();
      setTimeout(() => g.ui.toast('🐕 Des aboiements au loin : un chien errant rôde dans la région (marron sur la carte).', '#e8c89a'), 6000);
      return;
    }
  }

  tileColor(i) {
    const s = this.stray, g = this.game, w = g.world, T = CONFIG.TILE;
    if (!s || s.zone !== g.regionId) return null;
    const x = i % w.w, y = Math.floor(i / w.w);
    return Math.abs(x - Math.floor(this.x / T)) <= 1 && Math.abs(y - Math.floor(this.y / T)) <= 1 ? [190, 130, 70] : null;
  }

  near(px, py) {
    return !!this.stray && this.stray.zone === this.game.regionId && !this.game.inside
      && Math.hypot(this.x - px, this.y - py) < CONFIG.TILE * 1.4;
  }

  prompt() { return [`[E] Apprivoiser le chien errant (${Choice.costText(DOG.cost)}) : il sentira les zombies pour toi`, '#e8c89a']; }

  // Invité : chien errant envoyé par l'hôte (voir shared.js)
  setRemote(st) {
    if (st && st.zone === this.game.regionId && isFinite(st.x) && isFinite(st.y)) { this.stray = { zone: st.zone }; this.x = +st.x; this.y = +st.y; }
    else this.stray = null;
  }

  tame(peer = null) {
    const g = this.game;
    if (g.isClient) { Net.api.send('host', { t: 'tame' }); return; }   // l'hôte décide
    if (peer) { if (!this.stray || !Shared.payFor(g, peer, DOG.cost)) return; }
    else if (!Choice.has(g, DOG.cost)) {
      Sound.play('deny');
      g.ui.toast('🐕 Il te regarde, la queue basse… Il lui faudrait 1 viande pour te faire confiance.', '#ff9c9c');
      return;
    }
    if (!peer) Choice.pay(g, DOG.cost);
    const name = DOG.names[Math.floor(Math.random() * DOG.names.length)];
    g.stats.dog = { name };
    this.stray = null;
    g.ui.buildMinimap();
    Sound.play('bark');
    g.teamToast(`🐕 ${name} dévore la viande et rejoint l’équipe ! Il grognera quand un zombie approche.`, '#9ff59f');
    Save.save(g);
  }

  // ---------- Chaque image ----------
  update(dt) {
    const g = this.game, T = CONFIG.TILE, p = g.player, w = g.world;
    const show = (this.owned || (this.stray && this.stray.zone === g.regionId)) && g.state !== 'title'
      && !g.inside && !(this.owned && g.truck.driving);
    this.model.visible = !!show;
    if (!show) return;
    let speed = 0;
    if (this.owned) {
      const d = Math.hypot(p.x - this.x, p.y - this.y);
      if (d > 25 * T) { this.placeNearPlayer(); return; }
      if (d > DOG.follow * T) {
        this.dir = { x: (p.x - this.x) / d, y: (p.y - this.y) / d };
        speed = d > 5 * T ? DOG.speed * 1.4 : DOG.speed;
      }
    } else {
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        const a = Math.random() * 6.28;
        this.dir = { x: Math.cos(a), y: Math.sin(a) };
        this.wanderT = 1.5 + Math.random() * 3;
        this.wanderSpeed = Math.random() < 0.5 ? 0 : 40;
      }
      speed = this.wanderSpeed || 0;
    }
    if (speed > 0) {
      const nx = this.x + this.dir.x * speed * dt, ny = this.y + this.dir.y * speed * dt;
      if (!w.collidesRect(nx - 6, ny - 6, 12, 12) || this.owned) { this.x = nx; this.y = ny; this.walkT += dt; }
      else this.wanderT = 0;
    }
    this.moving = speed > 0;
    // 3D
    const m = this.model;
    m.position.set(this.x / T, w.heightAt(this.x, this.y), this.y / T);
    m.rotation.y = angleLerp(m.rotation.y, Math.atan2(-this.dir.x, -this.dir.y), 1 - Math.exp(-10 * dt));
    const k = this.moving ? Math.sin(this.walkT * 16) * 0.7 : 0;
    this.legs.forEach((l, i) => { l.rotation.x = (i === 0 || i === 3 ? k : -k); });
    this.tail.rotation.y = Math.sin(g.time * (this.owned ? 12 : 5)) * 0.5;
    if (this.barkT > 0) { this.barkT -= dt; m.position.y += Math.abs(Math.sin(this.barkT * 18)) * 0.12; }
    // Il sent les zombies
    if (!this.owned) return;   // en coop, chacun voit le chien à ses côtés (il grogne pour chacun)
    this.scanT -= dt;
    if (this.scanT > 0) return;
    this.scanT = 1;
    let best = null, bd = DOG.sense * T;
    for (const z of g.horde.zombies) {
      if (!z.alive) continue;
      const d = Math.hypot(z.x - p.x, z.y - p.y);
      if (d < bd && g.time - (this.seen.get(z.id) || -999) > DOG.again) { bd = d; best = z; }
    }
    if (!best) return;
    for (const z of g.horde.zombies) if (z.alive && Math.hypot(z.x - p.x, z.y - p.y) < DOG.sense * T) this.seen.set(z.id, g.time);
    const a = Math.atan2(best.y - p.y, best.x - p.x), side = DIRS8[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
    this.dir = { x: (best.x - this.x) / (Math.hypot(best.x - this.x, best.y - this.y) || 1), y: (best.y - this.y) / (Math.hypot(best.x - this.x, best.y - this.y) || 1) };
    this.barkT = 0.6;
    Sound.play('bark');
    g.ui.toast(`🐕 ${this.owned.name} grogne : zombie ${side}, à ${Math.round(bd / T)} cases !`, '#e8c89a');
  }

  hudLine() { return this.owned ? `🐕 ${this.owned.name}` : ''; }
}
