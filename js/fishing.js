// ============================================================
//  Pêche (métier de pêcheur) : avec une canne à pêche équipée,
//  au bord de l'eau, [E] lance la ligne. On attend que ça morde
//  (le bouchon plonge), puis [E] tout de suite pour ferrer le poisson.
// ============================================================
const FISHING = {
  reach: 1.6,          // distance max (cases) entre le joueur et l'eau
  wait: [3.5, 8],      // secondes avant que ça morde (avant bonus)
  biteWindow: 1.1,     // secondes pour ferrer quand ça mord
};

class Fishing {
  constructor(game) {
    this.game = game;
    this.state = null;     // null | 'wait' | 'bite'
    this.t = 0;
    this.spot = null;      // point d'eau visé {x, y} (pixels)
    this.bobber = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#e8402a', emissive: '#5a1008' }),
    );
    this.bobber.visible = false;
    game.scene.add(this.bobber);
  }

  // Canne à pêche tenue en main (barre d'objets)
  rod() { return this.game.gear.heldOf('rod'); }

  // Point d'eau devant / à côté du joueur (ou null)
  findWater() {
    const g = this.game, p = g.player, T = CONFIG.TILE, w = g.world;
    if (!this.rod()) return null;
    let best = null, bestD = Infinity;
    const R = Math.ceil(FISHING.reach);
    const px = p.x / T, py = p.y / T;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const tx = Math.floor(px) + dx, ty = Math.floor(py) + dy;
        const t = w.getTile(tx, ty);
        if (t !== TILE.WATER && t !== TILE.DEEP_WATER) continue;
        const d = Math.hypot(tx + 0.5 - px, ty + 0.5 - py);
        // on préfère l'eau dans la direction regardée
        const facing = (tx + 0.5 - px) * p.dir.x + (ty + 0.5 - py) * p.dir.y;
        const score = d - facing * 0.3;
        if (d <= FISHING.reach + 0.5 && score < bestD) { bestD = score; best = { x: (tx + 0.5) * T, y: (ty + 0.5) * T }; }
      }
    }
    return best;
  }

  get active() { return this.state !== null; }

  start(spot) {
    const g = this.game;
    this.spot = spot;
    this.state = 'wait';
    this.t = this.waitTime();
    g.player.lookAt(spot.x, spot.y);
    g.player.setHeld('fishing_rod', 9999);
    g.player.swing();
    Sound.play('step');
    this.bobber.visible = true;
  }

  waitTime() {
    const g = this.game, rod = GEAR[this.rod()];
    const speed = g.jobs.biteSpeed() * (1 + ((rod && rod.bonus.bite) || 0));
    return lerp(FISHING.wait[0], FISHING.wait[1], Math.random()) / speed;
  }

  stop() {
    this.state = null;
    this.bobber.visible = false;
    if (this.game.player.heldKey === 'fishing_rod') this.game.player.setHeld(null);
  }

  // [E] pendant la pêche
  action() {
    const g = this.game;
    if (this.state === 'bite') {
      const n = 1 + (Math.random() < g.jobs.doubleFishChance() ? 1 : 0);
      g.giveRes('fish', n, this.spot.x, this.spot.y);
      g.stats.fish = (g.stats.fish || 0) + n;
      g.jobXp('fish', this.spot.x, this.spot.y);
      this.treasure();
      g.wearHeld();
      g.player.swing();
      Achievements.check(g);
      this.stop();
    } else {
      g.ui.toast('Trop tôt : le poisson s’est enfui…', '#c9d2dd');
      this.stop();
    }
  }

  // Paliers de canne : la canne en cuivre remonte parfois une caisse, celle en argent un trésor
  treasure() {
    const g = this.game, tier = tierOf(this.rod()), s = this.spot;
    const bonus = g.jobs.mul('treasure') - 1;
    if (tier >= 3 && Math.random() < 0.12 + bonus) {
      const gold = Math.random() < 0.35, n = gold ? 1 : 1 + Math.floor(Math.random() * 2);
      g.giveRes(gold ? 'gold' : 'silver', n, s.x, s.y);
      g.ui.toast(`💎 Un coffret rouillé au bout du fil : +${n} ${RESOURCES[gold ? 'gold' : 'silver'].icon} !`, '#ffd34d');
    } else if (tier >= 2 && Math.random() < 0.2 + bonus) {
      const copper = Math.random() < 0.5, n = copper ? 1 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 3);
      g.giveRes(copper ? 'copper' : 'scrap', n, s.x, s.y);
      g.ui.toast(`📦 Une caisse engloutie remonte avec le poisson : +${n} ${RESOURCES[copper ? 'copper' : 'scrap'].icon}`, '#e0874a');
    }
  }

  update(dt, time) {
    if (!this.state) return;
    const g = this.game, p = g.player;
    // On bouge, on entre dans la base, on retire la canne : la ligne est remontée
    if (p.moving || g.inside || !this.rod()) { this.stop(); return; }
    this.t -= dt;
    if (this.state === 'wait' && this.t <= 0) {
      this.state = 'bite';
      this.t = FISHING.biteWindow;
      Sound.play('collect');
      g.effects.burst(g.to3D(this.spot.x, this.spot.y, 0), '#bfe3f0', 8);
    } else if (this.state === 'bite' && this.t <= 0) {
      this.state = 'wait';          // raté : ça remordra plus tard
      this.t = this.waitTime();
    }
    const pos = g.to3D(this.spot.x, this.spot.y, 0);
    pos.y = this.state === 'bite' ? -0.06 + Math.sin(time * 30) * 0.04 : Math.sin(time * 3) * 0.02;
    this.bobber.position.copy(pos);
  }

  prompt() {
    if (this.state === 'bite') return ['[E] Ça mord ! Ferre vite !', '#9ff59f'];
    if (this.state === 'wait') return ['🎣 Attends que ça morde…   (bouger = remonter la ligne)', '#bfe3f0'];
    return null;
  }
}
