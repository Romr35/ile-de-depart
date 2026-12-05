// ============================================================
//  La base du survivant : améliorable par niveaux + modèle 3D.
//  Pour ajouter un niveau : ajoute une ligne dans BASE_LEVELS
//  et son modèle dans Base.buildModel().
//  size = taille du bâtiment (en cases).
// ============================================================
const BASE_LEVELS = [
  { name: 'Abri de fortune', cost: null,                    harvestPower: 1, speedBonus: 1.00, size: 1.6 },
  { name: 'Cabane de tôle',  cost: { wood: 10, scrap: 6 },  harvestPower: 1, speedBonus: 1.10, size: 1.9 },
  { name: 'Refuge',          cost: { wood: 25, scrap: 20, stone: 10 }, harvestPower: 2, speedBonus: 1.15, size: 2.3 },
  { name: 'Avant-poste',     cost: { wood: 45, scrap: 40, stone: 20, metal: 10 }, harvestPower: 2, speedBonus: 1.25, size: 2.6 },
  { name: 'Forteresse',      cost: { wood: 80, scrap: 80, stone: 35, metal: 25, gold: 3 }, harvestPower: 3, speedBonus: 1.30, size: 2.9 },
];

const BASE_COLORS = {
  metal: '#6d7378', metalDark: '#4f5458', rust: '#8a4b2a', rustDark: '#6b3820',
  concrete: '#8f8b84', concreteDark: '#6f6b65', wood: '#6e5a42', tarp: '#5d6b4a',
  sandbag: '#a8956b', glow: '#ffb347',
};

class Base {
  constructor(world, tx, ty) {
    const T = CONFIG.TILE;
    this.world = world;
    this.tx = tx;
    this.ty = ty;
    this.x = (tx + 0.5) * T;   // centre du bâtiment (pixels)
    this.y = (ty + 0.5) * T;
    this.level = 1;
    this.popT = 0;             // petite animation après amélioration
    this.collider = { x: 0, y: 0, w: 0, h: 0 };
    world.colliders.push(this.collider);

    // 3D
    this.group = new THREE.Group();
    this.group.position.set(this.x / T, world.heightAt(this.x, this.y), this.y / T);
    this.building = null;
    this.zone = new THREE.Mesh(
      new THREE.RingGeometry(CONFIG.BASE_ZONE_RADIUS - 0.08, CONFIG.BASE_ZONE_RADIUS, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.zone.position.y = 0.06;
    this.group.add(this.zone);

    this.setLevel(1);
  }

  get data() { return BASE_LEVELS[this.level - 1]; }
  get next() { return BASE_LEVELS[this.level] || null; }

  updateCollider() {
    const s = this.data.size * CONFIG.TILE;
    Object.assign(this.collider, { x: this.x - s / 2, y: this.y - s / 2, w: s, h: s });
  }

  setLevel(level) {
    this.level = clamp(level, 1, BASE_LEVELS.length);
    this.updateCollider();
    this.buildModel();
  }

  canAfford(inv) {
    const cost = this.next && this.next.cost;
    if (!cost) return false;
    return Object.keys(cost).every((k) => (inv[k] || 0) >= cost[k]);
  }

  // Renvoie 'ok', 'max' ou 'poor'
  tryUpgrade(inv) {
    if (!this.next) return 'max';
    if (!this.canAfford(inv)) return 'poor';
    const cost = this.next.cost;
    for (const k of Object.keys(cost)) inv[k] -= cost[k];
    this.setLevel(this.level + 1);
    this.popT = 0.5;
    return 'ok';
  }

  // away = on est dans une autre région (la base est restée sur l'île)
  isNear(px, py) {
    if (this.away) return false;
    return Math.hypot(px - this.x, py - this.y) < CONFIG.BASE_ZONE_RADIUS * CONFIG.TILE;
  }

  // La porte est sur la face avant (vers le bas de la map). On peut entrer
  // dès que le niveau a un plan d'intérieur (voir js/interior.js).
  get hasDoor() { return Interior.hasPlan(this.level); }
  get doorPos() { return { x: this.x, y: this.y + (this.data.size / 2) * CONFIG.TILE }; }

  isAtDoor(px, py) {
    if (!this.hasDoor || this.away) return false;
    const T = CONFIG.TILE, d = this.doorPos;
    return Math.abs(px - d.x) < 0.8 * T && py > d.y && py < d.y + 1.4 * T;
  }

  update(dt, time, playerNear) {
    if (this.popT > 0) this.popT -= dt;
    const pop = this.popT > 0 ? 1 + Math.sin((this.popT / 0.5) * Math.PI) * 0.12 : 1;
    this.building.scale.setScalar(pop);

    this.zone.material.color.set(playerNear ? '#ffb347' : '#ffffff');
    this.zone.material.opacity = playerNear ? 0.6 + Math.sin(time * 4) * 0.2 : 0.25;

    if (this.flag) this.flag.rotation.y = Math.sin(time * 5) * 0.35;
    if (this.fire) {
      const f = 1 + Math.sin(time * 20) * 0.12 + Math.sin(time * 7) * 0.08;
      this.fire.flame.scale.set(1, f, 1);
      this.fire.light.intensity = 3 + Math.sin(time * 15) * 0.6 + Math.sin(time * 4.3) * 0.4;
    }
    if (this.searchlight) this.searchlight.rotation.y = time * 0.5;
  }

  // ---------- Modèles 3D ----------
  buildModel() {
    if (this.building) this.group.remove(this.building);
    this.building = new THREE.Group();
    this.group.add(this.building);
    this.flag = null;
    this.fire = null;
    this.searchlight = null;

    if (Models.has('base_' + this.level)) this.buildGlb();
    else if (this.level === 1) this.buildCamp();
    else this.buildShelter();
  }

  // Modèle Blender du niveau (assets/models/base_N.glb) + pièces animées (feu, drapeau, projecteur)
  buildGlb() {
    const L = this.level, S = this.data.size, D = S * 0.8;
    const wallH = L === 2 ? 0.95 : 1.2;
    const model = Models.clone('base_' + L);
    const top = L >= 5 ? Base.highestPoint(model) : null;
    this.building.add(model);
    if (L === 1) this.addBarrelFire(1.3, 0.6);
    if (L >= 3) this.addBarrelFire(-S / 2 - 0.5, D / 2 + 0.6);
    if (L >= 5) this.addTowerTop(top ? top.y : wallH + 1.7, top ? top.x : 0, top ? top.z : 0);
  }

  // Point le plus haut d'un modèle pas encore placé (le haut de la tour), dans son repère
  static highestPoint(model) {
    model.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let best = null;
    model.traverse((o) => {
      const pos = o.isMesh && o.geometry.attributes.position;
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (!best || v.y > best.y) best = v.clone();
      }
    });
    return best;
  }

  // Feu dans un baril (abri et refuge)
  addBarrelFire(x, z) {
    const C = BASE_COLORS;
    const fire = new THREE.Group();
    fire.position.set(x, 0, z);
    if (Models.has('barrel')) {
      fire.add(Models.clone('barrel'));
    } else {
      fire.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 10), mat(C.rust), 0, 0.3, 0));
      fire.add(mesh(new THREE.TorusGeometry(0.22, 0.02, 4, 12).rotateX(Math.PI / 2), mat(C.rustDark), 0, 0.45, 0));
    }
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.45, 6).translate(0, 0.22, 0),
      new THREE.MeshBasicMaterial({ color: '#ff8a2a' }),
    );
    flame.position.y = 0.6;
    fire.add(flame);
    const light = new THREE.PointLight('#ff8a3a', 3, 7, 1.4);
    light.position.y = 1;
    fire.add(light);
    this.building.add(fire);
    this.fire = { flame, light };
  }

  buildCamp() {
    const b = this.building, C = BASE_COLORS;
    // Bâche tendue sur deux poteaux
    for (const x of [-0.7, 0.7]) b.add(box(0.06, 1.1, 0.06, C.wood, x, 0.55, -0.45));
    const tarp = box(1.6, 0.04, 1.2, C.tarp, 0, 0.72, 0);
    tarp.rotation.x = 0.55;
    b.add(tarp);
    b.add(box(0.5, 0.3, 0.4, C.wood, -0.4, 0.15, -0.25));        // caisse
    b.add(box(0.7, 0.08, 0.4, '#4b4a3f', 0.25, 0.04, -0.1));      // couchage
    this.addBarrelFire(1.3, 0.6);
  }

  buildShelter() {
    const b = this.building, C = BASE_COLORS;
    const L = this.level;
    const S = this.data.size;
    const D = S * 0.8;
    const wallH = L === 2 ? 0.95 : 1.2;

    // --- Murs ---
    if (L === 2) {
      // Tôle ondulée rouillée
      b.add(box(S, wallH, D, C.metal, 0, wallH / 2, 0));
      for (let k = 0; k < 9; k++) {
        const x = -S / 2 + 0.1 + (k * (S - 0.2)) / 8;
        b.add(box(0.05, wallH, 0.02, k % 3 === 0 ? C.rust : C.metalDark, x, wallH / 2, D / 2 + 0.01));
      }
      b.add(box(0.5, 0.35, 0.02, C.rust, -S * 0.25, 0.35, D / 2 + 0.02)); // plaque rouillée
    } else {
      b.add(box(S, 0.6, D, C.concrete, 0, 0.3, 0));
      b.add(box(S * 0.97, wallH - 0.6, D * 0.97, C.metal, 0, 0.6 + (wallH - 0.6) / 2, 0));
      b.add(box(S * 0.3, 0.25, 0.02, C.concreteDark, S * 0.25, 0.2, D / 2 + 0.01)); // fissure / réparation
    }

    // --- Toit ---
    if (L === 2) {
      const roof = box(S + 0.25, 0.06, D + 0.3, C.rust, 0, wallH + 0.1, 0);
      roof.rotation.z = 0.12;
      b.add(roof);
    } else {
      b.add(box(S + 0.1, 0.12, D + 0.1, C.concreteDark, 0, wallH + 0.06, 0));
      // Parapet
      b.add(box(S + 0.1, 0.18, 0.08, C.concrete, 0, wallH + 0.21, D / 2 + 0.01));
      b.add(box(S + 0.1, 0.18, 0.08, C.concrete, 0, wallH + 0.21, -D / 2 - 0.01));
      // Cheminée en tuyau
      b.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8), mat(C.metalDark), S * 0.3, wallH + 0.4, -D * 0.2));
    }

    // --- Porte ---
    b.add(box(0.34, 0.6, 0.04, L === 2 ? C.wood : C.metalDark, 0, 0.3, D / 2 + 0.02));
    // Petite lampe au-dessus : on peut entrer
    b.add(mesh(new THREE.BoxGeometry(0.12, 0.06, 0.07), mat('#ffcf7a', { emissive: C.glow, emissiveIntensity: 1 }), 0, 0.68, D / 2 + 0.05));

    // --- Fenêtres éclairées et sacs de sable (Refuge et plus) ---
    if (L >= 3) {
      const glow = mat('#ffcf7a', { emissive: C.glow, emissiveIntensity: 0.9 });
      for (const sx of [-1, 1]) {
        b.add(mesh(new THREE.BoxGeometry(0.26, 0.14, 0.04), glow, sx * S * 0.3, 0.85, D / 2 + 0.01));
        b.add(box(0.32, 0.03, 0.05, C.metalDark, sx * S * 0.3, 0.94, D / 2 + 0.03)); // planches
      }
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          b.add(box(0.32, 0.14, 0.2, C.sandbag, sx * (S / 2 - 0.15 - k * 0.3), 0.07, D / 2 + 0.35));
          if (k < 2) b.add(box(0.32, 0.14, 0.2, C.sandbag, sx * (S / 2 - 0.3 - k * 0.3), 0.21, D / 2 + 0.35));
        }
      }
      this.addBarrelFire(-S / 2 - 0.5, D / 2 + 0.6);
    }

    // --- Tours de guet en échafaudage aux 4 coins (Avant-poste et plus) ---
    if (L >= 4) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const t = new THREE.Group();
          t.position.set(sx * (S / 2 + 0.1), 0, sz * (D / 2 + 0.1));
          for (const lx of [-0.22, 0.22]) {
            for (const lz of [-0.22, 0.22]) t.add(box(0.05, 1.9, 0.05, C.metalDark, lx, 0.95, lz));
          }
          t.add(box(0.6, 0.06, 0.6, C.wood, 0, 1.9, 0));
          t.add(box(0.6, 0.22, 0.04, C.metal, 0, 2.04, 0.28));
          t.add(box(0.6, 0.22, 0.04, C.metal, 0, 2.04, -0.28));
          const roof = box(0.7, 0.04, 0.7, C.rust, 0, 2.45, 0);
          roof.rotation.z = 0.15;
          t.add(roof);
          for (const lx of [-0.25, 0.25]) t.add(box(0.03, 0.45, 0.03, C.metalDark, lx, 2.2, 0.25));
          b.add(t);
        }
      }
    }

    // --- Grande tour + projecteur + drapeau (Forteresse) ---
    if (L >= 5) {
      const towerH = wallH + 1.7;
      b.add(box(0.8, towerH, 0.8, C.concrete, 0, towerH / 2, 0));
      b.add(box(0.95, 0.14, 0.95, C.concreteDark, 0, towerH + 0.07, 0));
      this.addTowerTop(towerH);
    }
  }

  // Projecteur qui balaie les environs + drapeau en lambeaux, en haut de la grande tour
  addTowerTop(towerH, x = 0, z = 0) {
    const b = this.building, C = BASE_COLORS;
    {
      // Projecteur qui balaie les environs
      const sl = new THREE.Group();
      sl.position.set(x, towerH + 0.3, z);
      sl.add(mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.3, 10).rotateX(Math.PI / 2), mat(C.metalDark), 0, 0, 0.1));
      sl.add(mesh(new THREE.CircleGeometry(0.13, 12), new THREE.MeshBasicMaterial({ color: '#fff6d0' }), 0, 0, 0.26));
      const spot = new THREE.SpotLight('#fff3c4', 40, 30, 0.22, 0.5, 1.2);
      spot.position.set(0, 0, 0.25);
      spot.target.position.set(0, -3, 9);
      sl.add(spot, spot.target);
      b.add(sl);
      this.searchlight = sl;

      // Drapeau en lambeaux
      b.add(box(0.04, 1, 0.04, '#3b2a1a', x + 0.35, towerH + 0.6, z + 0.35));
      const flag = new THREE.Group();
      flag.position.set(x + 0.35, towerH + 0.95, z + 0.35);
      const cloth = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 0.28).translate(0.25, 0, 0),
        new THREE.MeshLambertMaterial({ color: '#7a1f1a', side: THREE.DoubleSide }),
      );
      cloth.castShadow = true;
      flag.add(cloth);
      b.add(flag);
      this.flag = flag;
    }
  }
}
