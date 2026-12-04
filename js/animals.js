// ============================================================
//  Animaux (métier de chasseur) : cerfs, sangliers, lapins.
//  Ils errent dans les forêts et la terre morte, et fuient quand
//  un survivant approche. [E] pour les frapper (arme de corps à corps).
//  Viande et cuir vont dans l'inventaire d'équipe.
//  En coop, chaque joueur voit ses propres animaux (pas synchronisés).
//  Animaux infectés (cerfs et sangliers, de plus en plus avec les
//  jours) : verdâtres, ils ne fuient pas, ils chargent et mordent
//  (risque d'infection). Leur viande est perdue, seul le cuir reste.
// ============================================================
const ANIMALS = {
  // hp, vitesse (pixels/s) en errant / en fuite, distance de fuite (cases), butin
  deer:   { name: 'Cerf',     hp: 6, wander: 24, flee: 150, fear: 5.5, meat: 3, leather: 2, size: 1.0 },
  boar:   { name: 'Sanglier', hp: 9, wander: 20, flee: 120, fear: 3.5, meat: 4, leather: 2, size: 1.0 },
  rabbit: { name: 'Lapin',    hp: 2, wander: 30, flee: 175, fear: 3.0, meat: 1, leather: 1, size: 1.0 },
};
const ANIMAL_COUNT = 16;        // animaux sur la map
const ANIMAL_RESPAWN = 40;      // secondes avant qu'un animal tué soit remplacé
const ANIMAL_INFECT = {
  chance: 0.12, perDay: 0.03, max: 0.4,   // part d'animaux infectés (augmente chaque jour)
  sight: 8,          // cases : il te repère et charge
  speed: 0.7,        // × vitesse de fuite
  bite: 45, infect: 0.15, cooldown: 1.3,
  tint: '#6f9a3a',
};

class Animal {
  constructor(kind) {
    this.kind = kind;
    this.info = ANIMALS[kind];
    this.x = 0; this.y = 0;
    this.alive = false;
    this.hp = this.info.hp;
    this.dir = { x: 0, y: 1 };
    this.moveT = 0;
    this.walkT = 0;
    this.speed = 0;
    this.dying = 0;
    this.pulse = 0;
    this.model = this.buildModel();
    this.model.visible = false;
    this.infected = false;
    this.biteT = 0;
  }

  get name() { return this.infected ? `${this.info.name} infecté` : this.info.name; }

  // Teinte verdâtre des animaux infectés (matériaux clonés une fois)
  paint() {
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.userData.mat0) { o.userData.mat0 = o.material; o.userData.matI = o.material.clone(); }
      const mI = o.userData.matI;
      if (this.infected && mI.color) { mI.color.copy(o.userData.mat0.color).lerp(new THREE.Color(ANIMAL_INFECT.tint), 0.55); if (mI.emissive) mI.emissive.set('#142408'); }
      o.material = this.infected ? mI : o.userData.mat0;
    });
  }

  buildModel() {
    const g = new THREE.Group();
    const m = Models.clone(this.kind);
    if (m) {
      g.add(m);
      this.legs = ['legFL', 'legFR', 'legBL', 'legBR'].map((n) => m.getObjectByName(n)).filter(Boolean);
      this.head = m.getObjectByName('head');
    } else {
      const s = this.kind === 'rabbit' ? 0.4 : this.kind === 'boar' ? 0.8 : 1;
      g.add(box(0.3 * s, 0.3 * s, 0.7 * s, '#7a5a3a', 0, 0.45 * s, 0));
      this.legs = [];
    }
    return g;
  }

  spawn(x, y, infected = false) {
    this.x = x; this.y = y;
    this.alive = true;
    this.infected = infected && this.kind !== 'rabbit';
    this.biteT = 0;
    this.paint();
    this.hp = this.info.hp;
    this.dying = 0;
    this.model.visible = true;
    this.model.rotation.set(0, Math.random() * 6.28, 0);
  }

  rect(x, y) { return { x: x - 7, y: y - 7, w: 14, h: 14 }; }

  update(dt, world, players) {
    if (this.dying > 0) {
      this.dying -= dt;
      this.model.rotation.z = Math.min(1, (1 - this.dying) * 3) * (Math.PI / 2);
      if (this.dying <= 0) this.model.visible = false;
      return;
    }
    if (!this.alive) return;
    const T = CONFIG.TILE;
    // Le survivant le plus proche fait peur
    let near = null, nd = Infinity;
    for (const p of players) {
      const d = Math.hypot(p.x - this.x, p.y - this.y);
      if (d < nd) { nd = d; near = p; }
    }
    if (this.infected) {
      // Infecté : il charge le survivant le plus proche
      if (this.biteT > 0) this.biteT -= dt;
      if (near && nd < ANIMAL_INFECT.sight * T) {
        const len = nd || 1;
        this.dir = { x: (near.x - this.x) / len, y: (near.y - this.y) / len };
        this.speed = nd < T * 0.8 ? 0 : this.info.flee * ANIMAL_INFECT.speed;
        this.moveT = 0.3;
      } else {
        this.moveT -= dt;
        if (this.moveT <= 0) {
          const a = Math.random() * 6.28;
          this.dir = { x: Math.cos(a), y: Math.sin(a) };
          this.speed = this.info.wander * 0.7;
          this.moveT = 2 + Math.random() * 3;
        }
      }
    } else if (near && nd < this.info.fear * T) {
      const len = nd || 1;
      this.dir = { x: (this.x - near.x) / len, y: (this.y - near.y) / len };
      this.speed = this.info.flee;
      this.moveT = 0.6;
    } else {
      this.moveT -= dt;
      if (this.moveT <= 0) {
        const a = Math.random() * 6.28;
        this.dir = { x: Math.cos(a), y: Math.sin(a) };
        this.speed = Math.random() < 0.45 ? 0 : this.info.wander;   // parfois il broute
        this.moveT = 1.5 + Math.random() * 3;
      }
    }
    if (this.speed > 0) {
      const nx = this.x + this.dir.x * this.speed * dt, ny = this.y + this.dir.y * this.speed * dt;
      const r = this.rect(nx, ny);
      if (!world.collidesRect(r.x, r.y, r.w, r.h)) { this.x = nx; this.y = ny; this.walkT += dt; }
      else this.moveT = 0;   // bloqué : change de direction
    }
    // 3D
    const m = this.model;
    m.position.set(this.x / T, world.heightAt(this.x, this.y), this.y / T);
    if (this.infected && this.speed === 0 && near) m.rotation.y = angleLerp(m.rotation.y, Math.atan2(this.dir.x, this.dir.y), 1 - Math.exp(-10 * dt));
    if (this.speed > 0) m.rotation.y = angleLerp(m.rotation.y, Math.atan2(this.dir.x, this.dir.y), 1 - Math.exp(-10 * dt));
    const k = this.speed > 0 ? Math.sin(this.walkT * (this.speed > 60 ? 18 : 9)) * (this.speed > 60 ? 0.7 : 0.4) : 0;
    this.legs.forEach((l, i) => { l.rotation.x = (i === 0 || i === 3 ? k : -k); });
    if (this.head) this.head.rotation.x = this.speed === 0 ? 0.5 + Math.sin(this.walkT + this.x) * 0.1 : 0;
    const s = this.pulse > 0 ? 1 + this.pulse : 1;
    m.scale.setScalar(s);
    if (this.pulse > 0) this.pulse -= dt;
  }
}

class Herd {
  constructor(game) {
    this.game = game;
    this.animals = [];
    this.reset();
  }

  // Animaux de la région actuelle (nombre et espèces dans REGIONS)
  reset() {
    const g = this.game, r = REGIONS[g.regionId] || {};
    for (const a of this.animals) a.model.removeFromParent();
    const kinds = r.animalKinds || ['deer', 'boar', 'rabbit'];
    const n = r.animals != null ? r.animals : ANIMAL_COUNT;
    this.animals = [];
    for (let i = 0; i < n && kinds.length; i++) {
      const a = new Animal(kinds[i % kinds.length]);
      a.respawnT = i * 0.2;   // apparition échelonnée
      g.scene.add(a.model);
      this.animals.push(a);
    }
  }

  // Case libre de forêt / terre morte, loin des joueurs et de la base
  findSpot() {
    const g = this.game, w = g.world, T = CONFIG.TILE;
    for (let tries = 0; tries < 60; tries++) {
      const tx = Math.floor(Math.random() * w.w), ty = Math.floor(Math.random() * w.h);
      const t = w.getTile(tx, ty);
      if (t !== TILE.FOREST && t !== TILE.GRASS && t !== TILE.MEADOW) continue;
      if (w.getObject(tx, ty)) continue;
      const x = (tx + 0.5) * T, y = (ty + 0.5) * T;
      if (Math.hypot(x - g.player.x, y - g.player.y) < 14 * T) continue;
      if (g.regionId === 'island' && Math.hypot(x - g.base.x, y - g.base.y) < 10 * T) continue;
      return { x, y };
    }
    return null;
  }

  update(dt) {
    const g = this.game;
    const players = [g.player, ...(g.coop ? [...g.coop.peers.values()].map((q) => ({ x: q.tx, y: q.ty })) : [])];
    for (const a of this.animals) {
      if (!a.alive && a.dying <= 0) {
        a.respawnT -= dt;
        if (a.respawnT <= 0) {
          const s = this.findSpot();
          const I = ANIMAL_INFECT, p = Math.min(I.max, I.chance + I.perDay * (g.horde.day - 1));
          if (s) a.spawn(s.x, s.y, Math.random() < p);
          else a.respawnT = 5;
        }
      }
      a.update(dt, g.world, players);
      if (a.infected && a.alive) this.bite(a);
    }
  }

  // Morsure d'un animal infecté (joueur local)
  bite(a) {
    const g = this.game, I = ANIMAL_INFECT, p = g.player;
    if (a.biteT > 0 || g.inside || g.truck.driving || g.state !== 'playing') return;
    if (Math.hypot(a.x - p.x, a.y - p.y) > CONFIG.TILE * 0.9) return;
    a.biteT = I.cooldown;
    g.hurtPlayer(I.bite);
    if (!g.health.infected && Math.random() < I.infect) {
      g.health.infected = true;
      Sound.play('infect');
      g.ui.toast(`🦠 Le ${a.name.toLowerCase()} t’a mordu : tu es infecté ! (antibiotiques, Henri, ou la Secte…)`, '#b8f07a');
    }
  }

  nearest(x, y, range) {
    let best = null, bd = range;
    for (const a of this.animals) {
      if (!a.alive) continue;
      const d = Math.hypot(a.x - x, a.y - y);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  // Le joueur local frappe un animal
  hit(a, dmg) {
    const g = this.game;
    a.hp -= dmg;
    a.pulse = 0.15;
    g.effects.burst(g.to3D(a.x, a.y, 0.5), '#7a2a1e', 6);
    if (a.hp > 0) return;
    a.alive = false;
    a.dying = 1;
    a.respawnT = ANIMAL_RESPAWN;
    const y = g.jobs.huntYield();
    const leather = Math.max(1, Math.round(a.info.leather * y));
    if (a.infected) {   // viande contaminée : seul le cuir est récupérable
      g.giveRes('leather', leather, a.x, a.y);
      g.ui.toast('🦠 Viande contaminée, immangeable. Tu ne gardes que le cuir.', '#b8f07a');
    } else {
      g.giveRes('meat', Math.max(1, Math.round(a.info.meat * y)), a.x, a.y);
      setTimeout(() => g.giveRes('leather', leather, a.x, a.y - CONFIG.TILE * 0.6), 250);
      if (Math.random() < LOOT.animal + g.jobs.lootBonus('grease')) setTimeout(() => {
        g.giveRes('grease', 1, a.x, a.y - CONFIG.TILE * 1.2);
        g.ui.toast(`✨ Butin rare : ${RESOURCES.grease.icon} Graisse !`, RESOURCES.grease.color);
      }, 500);
    }
    g.stats.animals = (g.stats.animals || 0) + 1;
    g.jobXp(a.kind, a.x, a.y);
    Achievements.check(g);
  }
}
