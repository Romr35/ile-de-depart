// ============================================================
//  Le joueur : déplacement, collisions, inventaire + modèle 3D.
//  (x, y) = position sur la map en pixels (vue de dessus).
// ============================================================
class Player {
  // colors (facultatif) = { jacket, mask } : couleurs du survivant (coop)
  // kind = 'survivor' (défaut) ou 'zombie'
  constructor(x, y, colors, kind, look = null) {
    this.x = x;
    this.y = y;
    this.hitbox = { w: 18, h: 18 };  // zone de collision (vue de dessus)
    this.dir = { x: 0, y: 1 };       // direction regardée
    this.moving = false;
    this.walkT = 0;
    this.swingT = 0;                 // animation de coup
    this.cooldown = 0;
    this.gunCd = 0;                  // délai entre deux tirs
    this.heldT = 0;                  // temps restant avec l'arme en main
    this.aimT = 0;                   // temps restant bras tendus (tir)
    this.inventory = { wood: 0, scrap: 0 };
    this.model = this.buildModel(colors, kind, look);
    this.baseHeld = 'axe';           // objet porté quand on ne fait rien de spécial
  }

  // Objet en main pour un moment : id de GEAR (arme, canne…), ou null pour
  // reprendre l'objet porté (barre d'objets, voir setBaseHeld).
  // time = secondes avant de reprendre l'objet porté, aim = secondes en position de tir.
  setHeld(id, time = 1.5, aim = 0) {
    this.heldT = id ? time : 0;
    this.aimT = aim;
    this.showHeld(id ? heldModelKey(id) : this.baseHeld);
  }

  // Objet porté en temps normal (case choisie de la barre d'objets) : id de GEAR ou null
  setBaseHeld(id) {
    const key = heldModelKey(id);
    if (key === this.baseHeld) return;
    this.baseHeld = key;
    if (this.heldT <= 0) this.showHeld(key);
  }

  showHeld(key) {
    if (this.heldKey === key) return;
    this.heldKey = key;
    if (key && !this.held[key]) {
      this.held[key] = buildHeldModel(key);
      this.hand.add(this.held[key]);
    }
    for (const k in this.held) this.held[k].visible = k === key;
  }

  rectAt(x, y) {
    return { x: x - this.hitbox.w / 2, y: y - this.hitbox.h / 2, w: this.hitbox.w, h: this.hitbox.h };
  }

  // move = direction voulue {x, y} (longueur 0 ou 1), calculée selon la caméra.
  update(dt, move, world, speedBonus = 1) {
    this.moving = move.x !== 0 || move.y !== 0;
    if (this.moving) {
      this.dir = { x: move.x, y: move.y };
      const speed = CONFIG.PLAYER_SPEED * speedBonus;
      this.moveAxis(world, move.x * speed * dt, 0);
      this.moveAxis(world, 0, move.y * speed * dt);
      this.walkT += dt;
    } else {
      this.walkT = 0;
    }

    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.gunCd > 0) this.gunCd -= dt;
    if (this.swingT > 0) this.swingT -= dt;
  }

  // Déplace sur un axe ; si bloqué, avance pixel par pixel jusqu'au mur.
  moveAxis(world, mx, my) {
    const T = CONFIG.TILE, ox = world.ox || 0, oy = world.oy || 0;
    const free = this.noclip   // mode dev : on traverse tout, sans sortir de la carte
      ? (x, y) => x > ox + T && y > oy + T && x < ox + (world.w - 1) * T && y < oy + (world.h - 1) * T
      : (x, y) => {
        const r = this.rectAt(x, y);
        return !world.collidesRect(r.x, r.y, r.w, r.h);
      };
    if (free(this.x + mx, this.y + my)) {
      this.x += mx;
      this.y += my;
      return;
    }
    const steps = Math.ceil(Math.abs(mx) + Math.abs(my));
    const sx = Math.sign(mx), sy = Math.sign(my);
    for (let i = 0; i < steps; i++) {
      if (!free(this.x + sx, this.y + sy)) break;
      this.x += sx;
      this.y += sy;
    }
  }

  lookAt(x, y) {
    const dx = x - this.x, dy = y - this.y;
    const len = Math.hypot(dx, dy) || 1;
    this.dir = { x: dx / len, y: dy / len };
  }

  swing() {
    this.swingT = 0.2;
  }

  // Saut (Espace) : seulement visuel, la carte reste vue de dessus pour les collisions
  jump() {
    if (this.jumpY > 0 || this.jumpV > 0) return false;
    this.jumpV = 4.2;
    return true;
  }

  // ---------- Modèle 3D ----------
  // kind = 'survivor' (PNJ), 'soldier' (joueurs) ou 'zombie'.
  // Modèle Blender si chargé, sinon survivant en blocs.
  // look (zombies) : ancienne vie ou type, voir ZOMBIE_LOOKS.looks.
  buildModel(colors = {}, kind = 'survivor', look = null) {
    if (kind === 'zombie') {
      const v = ZOMBIE_LOOKS;
      const own = ((look && v.looks[look]) || []).filter((n) => Models.has(n));
      const list = own.length ? own : v.models.some((n) => Models.has(n)) ? v.models.filter((n) => Models.has(n)) : v.fallback;
      const name = list[Math.floor(Math.random() * list.length)];
      const pick = (a) => a[Math.floor(Math.random() * a.length)];
      if (Models.has(name)) return this.buildGlbModel(name, { zskin: pick(v.skin), cloth: pick(v.cloth), cloth2: pick(v.cloth2) }, true);
    } else if (kind === 'soldier' && Models.has('soldier')) {
      // Soldat tactique : en coop, le brassard et l'écusson prennent la couleur du joueur
      return this.buildGlbModel('soldier', colors && colors.dot ? { band: colors.dot } : {}, false);
    } else if (Models.has('survivor')) {
      return this.buildGlbModel('survivor', colors, false);
    }
    return this.buildBlockModel(colors, kind === 'zombie');
  }

  buildGlbModel(name, colors, zombie) {
    const g = new THREE.Group();
    const m = Models.recolor(Models.clone(name), colors);
    m.scale.setScalar(HUMAN_SCALE);
    g.add(m);
    const node = (n) => m.getObjectByName(n);
    this.legL = node('legL');
    this.legR = node('legR');
    this.body = node('body');
    this.armL = node('armL');
    this.armR = node('armR');
    this.hatNode = node('hat') || this.body;
    this.hand = node('hand');
    if (!this.hand) {
      this.hand = new THREE.Group();
      this.hand.position.set(0, -0.01, -0.48);
      this.armR.add(this.hand);
    }
    // Squelette complet (soldat Hunyuan) : genoux, coudes, buste et tête en plus
    const names = ['shinL', 'shinR', 'foreL', 'foreR', 'chest', 'head'];
    if (!zombie && names.every((n) => node(n))) {
      this.rig = {};
      for (const n of names) this.rig[n] = node(n);
      this.gait = { phase: 0, weight: 0, idle: Math.random() * 10, swing: 0, aim: 0 };
    }
    this.held = {};
    if (!zombie) {
      this.held.axe = buildHeldModel('axe');
      this.heldKey = 'axe';
      this.hand.add(this.held.axe);
    }
    g.scale.setScalar(0.9);
    return g;
  }

  // Survivant en blocs (si les modèles Blender manquent)
  buildBlockModel(colors = {}, zombie = false) {
    if (zombie) colors = ZOMBIE.colors;
    const g = new THREE.Group();
    const C = {
      pants: '#3b3a33', boots: '#2a221b', jacket: '#5b6b3a', belt: '#4a3a26',
      skin: '#d9b08c', hair: '#2e2a26', mask: '#6e2f25', bag: '#6b5638',
      ...colors,
    };

    // Jambes (pivot à la hanche)
    const leg = (x) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.38, 0);
      pivot.add(box(0.13, 0.3, 0.14, C.pants, 0, -0.15, 0));
      pivot.add(box(0.15, 0.1, 0.18, C.boots, 0, -0.33, 0.02));
      g.add(pivot);
      return pivot;
    };
    this.legL = leg(-0.1);
    this.legR = leg(0.1);

    // Corps
    this.body = new THREE.Group();
    g.add(this.body);
    this.body.add(box(0.42, 0.42, 0.26, C.jacket, 0, 0.59, 0));
    this.body.add(box(0.44, 0.06, 0.28, C.belt, 0, 0.42, 0));
    this.body.add(box(0.06, 0.44, 0.27, C.belt, -0.1, 0.6, 0.005));  // sangle
    this.body.add(box(0.32, 0.36, 0.14, C.bag, 0, 0.62, -0.2));       // sac à dos
    this.body.add(box(0.26, 0.1, 0.16, '#55452e', 0, 0.84, -0.2));    // couverture roulée
    this.body.add(box(0.32, 0.32, 0.32, C.skin, 0, 0.96, 0));         // tête
    this.body.add(box(0.34, 0.1, 0.34, C.hair, 0, 1.13, 0));          // cheveux
    this.body.add(box(0.34, 0.2, 0.08, C.hair, 0, 1.02, -0.14));
    this.body.add(box(0.33, 0.13, 0.04, C.mask, 0, 0.89, 0.165));     // foulard
    this.body.add(box(0.05, 0.06, 0.02, '#1b1b1b', -0.07, 1.0, 0.165)); // yeux
    this.body.add(box(0.05, 0.06, 0.02, '#1b1b1b', 0.07, 1.0, 0.165));

    // Bras (pivot à l'épaule)
    const arm = (x) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.76, 0);
      pivot.add(box(0.11, 0.3, 0.12, C.jacket, 0, -0.12, 0));
      pivot.add(box(0.11, 0.1, 0.11, '#3a3630', 0, -0.31, 0)); // gants
      this.body.add(pivot);
      return pivot;
    };
    this.armL = arm(-0.27);
    this.armR = arm(0.27);
    this.hatNode = this.body;

    // Main droite : hache (ou arme, voir setHeld)
    this.hand = new THREE.Group();
    this.armR.add(this.hand);
    this.held = { axe: buildHeldModel('axe') };
    this.heldKey = 'axe';
    this.hand.add(this.held.axe);

    g.scale.setScalar(0.9);
    return g;
  }

  // Met le modèle 3D à jour (position, orientation, animation).
  syncModel(world, dt) {
    const T = CONFIG.TILE;
    const m = this.model;
    // Saut : hauteur au-dessus du sol (jumpY), vitesse verticale (jumpV)
    if (this.jumpV || this.jumpY) {
      this.jumpY = (this.jumpY || 0) + this.jumpV * dt;
      this.jumpV -= 13 * dt;
      if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; }
    }
    m.position.set(this.x / T, world.heightAt(this.x, this.y) + (this.jumpY || 0), this.y / T);
    // Dans la planque, meubles et murs sont plus grands que dehors : le personnage aussi
    const zone = typeof Interior !== 'undefined' && world instanceof Interior ? INTERIOR.humanScale : 1;
    if (this.zoneScale !== zone) {
      this.zoneScale = zone;
      m.scale.setScalar(0.9 * zone);
    }
    const targetYaw = Math.atan2(this.dir.x, this.dir.y);
    m.rotation.y = angleLerp(m.rotation.y, targetYaw, 1 - Math.exp(-15 * dt));

    if (this.rig) {
      this.animateRig(dt);
    } else {
      const s = this.moving ? Math.sin(this.walkT * 12) : 0;
      this.legL.rotation.x = s * 0.7;
      this.legR.rotation.x = -s * 0.7;
      this.armL.rotation.x = -s * 0.6;
      this.armR.rotation.x = s * 0.6;
      this.body.position.y = this.moving ? Math.abs(s) * 0.04 : 0;

      if (this.swingT > 0) {
        const k = this.swingT / 0.2;          // 1 -> 0
        this.armR.rotation.x = -0.4 - 2.2 * k; // bras levé puis abaissé
      }
    }

    // Arme en main / position de tir
    if (this.heldT > 0) {
      this.heldT -= dt;
      if (this.heldT <= 0) this.setHeld(null);
    }
    if (this.aimT > 0) {
      this.aimT -= dt;
      if (!this.rig) {
        const recoil = Math.max(0, this.aimT - 0.45) * 1.5;   // petit recul juste après le tir
        this.armR.rotation.x = -1.5 - recoil;
        this.armL.rotation.x = -1.3 - recoil;
      }
    }
  }

  // Animation du soldat à squelette complet. Chaque os vise une pose calculée
  // (repos qui respire, course, coup de hache, visée) puis la rejoint en douceur :
  // pas d'à-coup quand on s'arrête, qu'on frappe ou qu'on range l'arme.
  // Angles en radians ; rotation.x > 0 = vers l'arrière, < 0 = vers l'avant.
  animateRig(dt) {
    dt = Math.min(dt, 0.1);
    const r = this.rig, G = this.gait;
    const ease = (cur, target, rate) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
    G.weight = ease(G.weight, this.moving ? 1 : 0, 9);   // 0 = arrêté, 1 = en course
    if (this.moving) G.phase += dt * 13;                    // ~2 foulées par seconde
    G.idle += dt;
    const w = G.weight, i = 1 - w;
    const sp = Math.sin(G.phase), cp = Math.cos(G.phase);
    const breath = Math.sin(G.idle * 1.9);

    // --- Pose de base : course mélangée au repos ---
    const P = {
      legL: [0.75 * sp * w, 0, -0.02 * i],      // z : jambes un peu écartées au repos
      legR: [-0.75 * sp * w, 0, 0.02 * i],
      // genou plié quand la jambe revient vers l'avant (phase de vol), un peu au repos
      shinL: [w * (0.2 + 1.1 * Math.max(0, -cp) ** 1.5) + 0.06 * i, 0, 0],
      shinR: [w * (0.2 + 1.1 * Math.max(0, cp) ** 1.5) + 0.06 * i, 0, 0],
      // bras en balancier opposé aux jambes, coudes pliés pour courir
      armL: [-0.55 * sp * w + 0.03 * breath * i, 0, -0.06 * w - 0.03 * i],
      armR: [0.55 * sp * w + 0.03 * breath * i, 0, 0.06 * w + 0.03 * i],
      foreL: [-w * (0.95 + 0.45 * Math.max(0, sp)) - 0.12 * i, 0, 0],
      foreR: [-w * (0.95 + 0.45 * Math.max(0, -sp)) - 0.12 * i, 0, 0],
      // buste penché en avant, épaules qui tournent contre les hanches ; respiration au repos
      chest: [0.16 * w + 0.025 * breath * i, 0.16 * sp * w, 0.03 * cp * w],
      // la tête reste dans l'axe ; au repos elle regarde un peu autour
      head: [-0.1 * w, -0.13 * sp * w + 0.18 * Math.sin(G.idle * 0.37) * i, 0],
    };
    let bob = Math.abs(sp) * 0.035 * w;

    // --- Coup de hache (swingT : 0,2 -> 0) : bras levé, buste armé, puis frappe ---
    G.swing = this.swingT > 0 ? 1 - this.swingT / 0.2 : 0;
    if (this.swingT > 0) {
      const e = G.swing * G.swing;                    // la frappe accélère
      P.armR = [-0.35 - 2.3 * (1 - e), 0, 0.1];
      P.foreR = [-1.0 * (1 - e) - 0.15, 0, 0];
      P.chest = [P.chest[0] + 0.22 * e, 0.3 * (1 - e) - 0.25 * e, 0];
      P.head[1] = -P.chest[1] * 0.6;
      P.armL = [-0.35, 0, -0.15];
      P.foreL = [-0.7, 0, 0];
    }

    // --- Visée (aimT) : bras tendus, main gauche en soutien, recul au tir ---
    if (this.aimT > 0) {
      const recoil = Math.max(0, this.aimT - 0.45) * 1.5;
      P.armR = [-1.5 - recoil, 0, -0.12];
      P.foreR = [0, 0, 0];
      P.armL = [-1.3 - recoil, 0, 0.38];
      P.foreL = [-0.35, 0, 0];
      P.chest = [0.06 * w - 0.25 * recoil, 0.18, 0];
      P.head = [0, -0.16, 0];
    }

    // --- Chaque os rejoint sa pose ---
    const fast = this.swingT > 0 || this.aimT > 0 ? 40 : 18;
    const bones = { legL: this.legL, legR: this.legR, armL: this.armL, armR: this.armR, ...r };
    for (const n in P) {
      const b = bones[n], t = P[n];
      const k = n.startsWith('leg') || n.startsWith('shin') ? 24 : fast;
      b.rotation.x = ease(b.rotation.x, t[0], k);
      b.rotation.y = ease(b.rotation.y, t[1], k);
      b.rotation.z = ease(b.rotation.z, t[2], k);
    }
    this.body.position.y = ease(this.body.position.y, bob, 24);
  }
}

// ------------------------------------------------------------
//  Modèles 3D des objets tenus en main (dans le repère du bras droit).
//  Outils et armes de mêlée : manche vers l'avant (comme la hache).
//  Armes à feu : canon dans l'axe du bras (vers l'avant quand on vise).
// ------------------------------------------------------------
// Taille des personnages Blender (ils sont modélisés à 1,6 de haut)
const HUMAN_SCALE = 0.74;

// Apparences des zombies Blender (modèle + couleurs au hasard)
const ZOMBIE_LOOKS = {
  // Zombies réalistes (humain MPFB, blender/zombie_mpfb.py) ; anciens modèles si absents
  models: ['zombie_r1', 'zombie_r2', 'zombie_r3', 'zombie_r4'],
  fallback: ['zombie_a', 'zombie_b', 'zombie_c', 'zombie_d'],
  // Modèles propres à un type (ZOMBIE_TYPES) ou à une ancienne vie (ZOMBIE_LIVES)
  looks: {
    runner: ['zombie_run1', 'zombie_run2'],
    bloater: ['zombie_fat1', 'zombie_fat2'],
    screamer: ['zombie_scream1', 'zombie_scream2'],
    police: ['zombie_police'],
    soldier: ['zombie_soldier'],
    postman: ['zombie_postman'],
    doctor: ['zombie_doctor'],
    cook: ['zombie_cook'],
    worker: ['zombie_worker'],
    lumberjack: ['zombie_lumberjack'],
  },
  skin: ['#c9cfc0', '#b9b2a6', '#aebc9e', '#d2c4b2', '#9fae98'],
  // Hauts : jamais beige ou brun (sous la lumière du soir, on croirait la peau)
  cloth: ['#3d4f6b', '#4a4f5a', '#3e4a3a', '#5a2f2f', '#2f3f4f', '#6b6440', '#2b2b30', '#58606b'],
  cloth2: ['#3a3a44', '#2e2a26', '#45403a', '#3a3328'],
};

function buildHeldModel(key) {
  // Modèle Blender : poignée à l'origine, déjà orienté pour la main
  if (Models.has(key)) {
    const g = new THREE.Group();
    g.add(Models.clone(key));
    return g;
  }
  const g = new THREE.Group();
  const melee = (parts) => {
    g.position.set(0, -0.32, 0.05);
    g.rotation.x = Math.PI / 2;
    for (const p of parts) g.add(box(...p));
  };
  const gun = (len, color, extra = []) => {
    g.position.set(0, -0.32, 0);
    g.add(box(0.05, len, 0.055, color, 0, -len / 2 + 0.04, 0.02));   // canon
    g.add(box(0.045, 0.07, 0.11, '#3b3026', 0, 0.03, -0.04));       // poignée
    for (const p of extra) g.add(box(...p));
  };
  switch (key) {
    case 'axe':
      melee([[0.04, 0.45, 0.04, '#5e4630', 0, 0.15, 0], [0.03, 0.12, 0.16, '#8a8f93', 0, 0.33, 0.07],
        [0.045, 0.08, 0.05, '#3a3630', 0, 0.0, 0]]);
      break;
    case 'knife':
      melee([[0.04, 0.12, 0.045, '#3a2a1a', 0, 0.03, 0], [0.02, 0.22, 0.05, '#c3c9cf', 0, 0.2, 0]]);
      break;
    case 'pipe':
      melee([[0.055, 0.62, 0.055, '#7d8186', 0, 0.2, 0], [0.07, 0.05, 0.07, '#5a5e63', 0, 0.5, 0]]);
      break;
    case 'bat':
      melee([[0.05, 0.22, 0.05, '#5e4630', 0, 0.02, 0], [0.085, 0.4, 0.085, '#8a6a45', 0, 0.32, 0],
        [0.12, 0.025, 0.03, '#a0a6ac', 0, 0.38, 0], [0.03, 0.025, 0.12, '#a0a6ac', 0, 0.26, 0]]);
      break;
    case 'machete':
      melee([[0.045, 0.14, 0.045, '#2a2420', 0, 0.02, 0], [0.02, 0.46, 0.085, '#aab1b7', 0, 0.32, 0.02]]);
      break;
    case 'silver_blade':
      melee([[0.045, 0.14, 0.045, '#3a2a1a', 0, 0.02, 0], [0.14, 0.03, 0.05, '#c9a94a', 0, 0.1, 0],
        [0.022, 0.5, 0.07, '#e4ebf2', 0, 0.36, 0]]);
      break;
    case 'pistol':
      gun(0.24, '#2b2b2b');
      break;
    case 'shotgun':
      gun(0.58, '#3a3a3a', [[0.065, 0.2, 0.08, '#6b4a2e', 0, 0.12, 0], [0.06, 0.12, 0.05, '#6b4a2e', 0, -0.22, -0.02]]);
      break;
    case 'rifle':
      gun(0.72, '#2f3a2a', [[0.06, 0.24, 0.08, '#5a4128', 0, 0.14, 0], [0.04, 0.14, 0.045, '#111', 0, -0.12, 0.08]]);
      break;
  }
  return g;
}
