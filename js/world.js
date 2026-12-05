// ============================================================
//  Le monde (logique) : génération de l'île, relief, cases,
//  objets (arbres, rochers) et collisions.
//  Le dessin 3D est dans terrain.js.
//
//  Unités : la logique compte en "pixels" (1 case = CONFIG.TILE),
//  la 3D compte en cases (1 case = 1 unité). Pour passer de l'un
//  à l'autre : diviser / multiplier par CONFIG.TILE.
// ============================================================

// --- Types de cases -----------------------------------------
const TILE = {
  DEEP_WATER: 0,
  WATER: 1,
  SAND: 2,
  GRASS: 3,
  FOREST: 4,
  ROCKY: 5,
  MOUNTAIN: 6,
  ASPHALT: 7,     // autres régions (voir regions.js)
  PAVEMENT: 8,
  MEADOW: 9,
};

// Pour ajouter un type de case : ajoute-le dans TILE puis ici.
// Monde post-apocalyptique : eau toxique, cendres, terre morte, gravats.
const TILE_INFO = {
  [TILE.DEEP_WATER]: { name: 'Eau toxique profonde', color: [52, 60, 38],   tex: 'mud', solid: true },
  [TILE.WATER]:      { name: 'Eau toxique',          color: [77, 90, 44],   tex: 'mud', solid: true },
  [TILE.SAND]:       { name: 'Plage de cendres',     color: [150, 144, 132], tex: 'ash', solid: false },
  [TILE.GRASS]:      { name: 'Terre morte',          color: [128, 112, 74], tex: 'deadgrass', solid: false },
  [TILE.FOREST]:     { name: 'Forêt morte',          color: [98, 84, 60],   tex: 'forest', solid: false },
  [TILE.ROCKY]:      { name: 'Gravats',              color: [120, 116, 108], tex: 'gravel', solid: false },
  [TILE.MOUNTAIN]:   { name: 'Montagne',             color: [84, 78, 72],   tex: 'rock', solid: true },
  [TILE.ASPHALT]:    { name: 'Route',                color: [58, 58, 62],   tex: 'asphalt', solid: false },
  [TILE.PAVEMENT]:   { name: 'Trottoir',             color: [140, 136, 128], tex: 'concrete', solid: false },
  [TILE.MEADOW]:     { name: 'Herbe',                color: [92, 110, 58],  tex: 'grass', solid: false },
};

// --- Objets posés sur les cases ------------------------------
// Les numéros ne doivent jamais changer (ils sont dans les sauvegardes et la coop).
const OBJ = {
  NONE: 0, TREE: 1, DEBRIS: 2, WRECK: 3, RUIN: 4,
  ROCK: 5, IRON: 6, SILVER: 7, GOLD: 8, BUSH: 9, SAFE: 10,
  // Autres régions (voir regions.js)
  PINE: 11, CAR: 12, BARRICADE: 13, DUMPSTER: 14, BOULDER: 15, REEDS: 16, LOG: 17,
  COPPER: 18,   // filon de cuivre (paliers d'outils, voir HARVEST_TIER dans gear.js)
};

// hitbox = zone solide, relative au coin haut-gauche de la case (en pixels).
// sound = bruit quand on frappe (audio.js), stat = compteur dans game.stats.
// drop/min/max = ressource donnée ; extra = ressource bonus { res, chance, min, max }.
const OBJ_INFO = {
  [OBJ.TREE]:   { name: 'Arbre mort',       hp: 3, drop: 'wood',  min: 2, max: 4,
                  hitbox: { x: 10, y: 10, w: 12, h: 12 }, minimap: [62, 50, 38],
                  particle: '#5a4632', sound: 'chop', stat: 'trees' },
  [OBJ.DEBRIS]: { name: 'Tas de débris',    hp: 3, drop: 'scrap', min: 1, max: 3,
                  hitbox: { x: 5, y: 5, w: 22, h: 22 }, minimap: [160, 156, 148],
                  particle: '#9a958c', sound: 'rock', stat: 'debris' },
  [OBJ.WRECK]:  { name: 'Épave de voiture', hp: 6, drop: 'scrap', min: 4, max: 7,
                  extra: { res: 'metal', chance: 0.5, min: 1, max: 2 },
                  hitbox: { x: 1, y: 8, w: 30, h: 16 }, minimap: [150, 80, 45],
                  particle: '#8a4b2a', sound: 'metal', stat: 'wrecks' },
  [OBJ.RUIN]:   { name: 'Mur en ruine',     hp: 5, drop: 'scrap', min: 2, max: 3,
                  extra: { res: 'stone', chance: 0.5, min: 1, max: 2 },
                  hitbox: { x: 0, y: 0, w: 32, h: 32 }, minimap: [185, 178, 168],
                  particle: '#a39d92', sound: 'rock', stat: 'ruins' },
  [OBJ.ROCK]:   { name: 'Rocher',           hp: 4, drop: 'stone', min: 2, max: 4,
                  hitbox: { x: 5, y: 6, w: 22, h: 20 }, minimap: [112, 110, 106],
                  particle: '#8d8880', sound: 'rock', stat: 'rocks' },
  [OBJ.COPPER]: { name: 'Filon de cuivre',  hp: 5, drop: 'copper', min: 2, max: 4,
                  hitbox: { x: 4, y: 5, w: 24, h: 22 }, minimap: [214, 120, 72],
                  particle: '#d9773e', sound: 'ore', stat: 'copperVeins' },
  [OBJ.IRON]:   { name: 'Filon de fer',     hp: 6, drop: 'metal', min: 2, max: 3,
                  hitbox: { x: 4, y: 5, w: 24, h: 22 }, minimap: [150, 92, 60],
                  particle: '#9c5a36', sound: 'ore', stat: 'ironVeins' },
  [OBJ.SILVER]: { name: 'Filon d’argent',   hp: 8, drop: 'silver', min: 1, max: 3,
                  hitbox: { x: 4, y: 5, w: 24, h: 22 }, minimap: [205, 215, 228],
                  particle: '#d8e0e8', sound: 'ore', stat: 'silverVeins' },
  [OBJ.GOLD]:   { name: 'Filon d’or',       hp: 10, drop: 'gold', min: 1, max: 2,
                  extra: { res: 'silver', chance: 0.3, min: 1, max: 1 },
                  hitbox: { x: 4, y: 5, w: 24, h: 22 }, minimap: [255, 205, 60],
                  particle: '#ffd34d', sound: 'ore', stat: 'goldVeins' },
  [OBJ.BUSH]:   { name: 'Buisson',          hp: 2, drop: 'leaves', min: 2, max: 4,
                  hitbox: { x: 7, y: 7, w: 18, h: 18 }, minimap: [96, 140, 60],
                  particle: '#6f9a45', sound: 'leaf', stat: 'bushes' },
  [OBJ.SAFE]:   { name: 'Coffre-fort',      hp: 9, drop: 'silver', min: 2, max: 4,
                  extra: { res: 'gold', chance: 0.5, min: 1, max: 2 },
                  hitbox: { x: 6, y: 6, w: 20, h: 20 }, minimap: [70, 80, 95],
                  particle: '#5a626c', sound: 'metal', stat: 'safes' },
  [OBJ.PINE]:   { name: 'Sapin',            hp: 4, drop: 'wood',  min: 3, max: 5,
                  extra: { res: 'leaves', chance: 0.4, min: 1, max: 2 },
                  hitbox: { x: 10, y: 10, w: 12, h: 12 }, minimap: [46, 70, 40],
                  particle: '#3f5a2c', sound: 'chop', stat: 'pines' },
  [OBJ.CAR]:    { name: 'Voiture abandonnée', hp: 7, drop: 'scrap', min: 4, max: 8,
                  extra: { res: 'metal', chance: 0.7, min: 1, max: 3 },
                  hitbox: { x: 1, y: 8, w: 30, h: 16 }, minimap: [120, 70, 60],
                  particle: '#7a3a2e', sound: 'metal', stat: 'cars' },
  [OBJ.BARRICADE]: { name: 'Barricade',     hp: 4, drop: 'wood',  min: 2, max: 3,
                  extra: { res: 'scrap', chance: 0.6, min: 1, max: 2 },
                  hitbox: { x: 0, y: 10, w: 32, h: 12 }, minimap: [130, 100, 60],
                  particle: '#8a6a45', sound: 'chop', stat: 'barricades' },
  [OBJ.DUMPSTER]: { name: 'Benne à ordures', hp: 5, drop: 'scrap', min: 3, max: 5,
                  extra: { res: 'metal', chance: 0.3, min: 1, max: 1 },
                  hitbox: { x: 3, y: 8, w: 26, h: 16 }, minimap: [60, 90, 70],
                  particle: '#3e5a48', sound: 'metal', stat: 'dumpsters' },
  [OBJ.BOULDER]:{ name: 'Gros rocher',      hp: 7, drop: 'stone', min: 4, max: 7,
                  extra: { res: 'metal', chance: 0.25, min: 1, max: 1 },
                  hitbox: { x: 2, y: 3, w: 28, h: 26 }, minimap: [100, 98, 94],
                  particle: '#8d8880', sound: 'rock', stat: 'boulders' },
  [OBJ.REEDS]:  { name: 'Roseaux',          hp: 1, drop: 'leaves', min: 2, max: 3,
                  hitbox: { x: 10, y: 10, w: 12, h: 12 }, minimap: [110, 130, 70],
                  particle: '#8fae5a', sound: 'leaf', stat: 'reeds' },
  [OBJ.LOG]:    { name: 'Tronc couché',     hp: 3, drop: 'wood',  min: 3, max: 4,
                  hitbox: { x: 2, y: 10, w: 28, h: 12 }, minimap: [90, 70, 50],
                  particle: '#5a4632', sound: 'chop', stat: 'logs' },
};

// --- Ressources ------------------------------------------------
// Pour ajouter une ressource : une ligne ici, puis un objet qui la donne (drop / extra).
const RESOURCES = {
  wood:   { name: 'Bois',      icon: '🪵', color: '#c49a6c' },
  scrap:  { name: 'Ferraille', icon: '🔩', color: '#d0a47a' },
  stone:  { name: 'Pierre',    icon: '🪨', color: '#c4beb4' },
  copper: { name: 'Cuivre',    icon: '🟠', color: '#e0874a' },
  metal:  { name: 'Métal',     icon: '⛓️', color: '#a9bdd2' },
  leaves: { name: 'Feuilles',  icon: '🍃', color: '#8fd16a' },
  silver: { name: 'Argent',    icon: '🥈', color: '#e4ebf2' },
  gold:   { name: 'Or',        icon: '🪙', color: '#ffd34d' },
  meat:    { name: 'Viande',    icon: '🥩', color: '#e07a6a' },   // chasse
  leather: { name: 'Cuir',      icon: '🟫', color: '#b07a4a' },   // chasse
  fish:    { name: 'Poisson',   icon: '🐟', color: '#8fc8e8' },   // pêche
  // Butins rares (voir LOOT dans gear.js) : un par métier, demandés à chaque palier d'outil
  sap:       { name: 'Sève',               icon: '🍯', color: '#e8b04a', loot: true },   // arbres
  whetstone: { name: 'Pierre à aiguiser',  icon: '🔷', color: '#8fb8e8', loot: true },   // rochers, filons
  grease:    { name: 'Graisse',            icon: '🧈', color: '#f0dc8a', loot: true },   // animaux
  teeth:     { name: 'Dents',              icon: '🦷', color: '#f4f0e6', loot: true },   // zombies
  plates:    { name: 'Plaques renforcées', icon: '🔰', color: '#9fd0a0', loot: true },   // épaves
};
// Icônes 3D faites dans Blender (blender/icons.py -> assets/icons/<ressource>.png)
for (const k in RESOURCES) RESOURCES[k].img = `<img class="ricon" src="assets/icons/${k}.png" alt="${RESOURCES[k].icon}" draggable="false">`;

// Hauteur 3D (en cases) à partir de l'altitude du bruit (0..1).
function heightFromElevation(e) {
  let h = (e - 0.265) * 8;
  if (e > 0.7) h += (e - 0.7) * 14;  // collines
  if (e > 0.8) h += (e - 0.8) * 30;  // montagnes
  return Math.max(h, -2.5);
}

class World {
  // kind = 'island' (l'île de départ) ou une région de REGIONS (regions.js)
  constructor(w, h, seed, kind = 'island') {
    this.w = w;
    this.h = h;
    this.seed = seed;
    this.kind = kind;
    this.props = [];                        // décors de plusieurs cases (immeubles...) : { model, x, y, rot }
    this.pier = null;                       // ponton du bateau : { tx, ty, dx, dy }
    this.tiles = new Uint8Array(w * h);
    this.elev = new Float32Array(w * h);             // altitude (0..1) par case
    this.corner = new Float32Array((w + 1) * (h + 1)); // hauteur 3D aux coins des cases
    this.objects = new Uint8Array(w * h);
    this.objectHp = new Uint8Array(w * h);
    this.detail = new Float32Array(w * h);  // valeur aléatoire fixe par case (variations)
    this.removed = new Set();               // objets récoltés (pour la sauvegarde)
    this.changed = [];                      // cases modifiées (pour la mini-carte)
    this.onObjectRemoved = [];              // fonctions appelées quand un objet disparaît
    this.colliders = [];                    // rectangles solides en plus (bâtiments...)
    this.shake = { index: -1, t: 0 };       // objet qui tremble quand on le frappe
    this.generate();
  }

  idx(x, y) { return y * this.w + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  getTile(x, y) { return this.inBounds(x, y) ? this.tiles[this.idx(x, y)] : TILE.DEEP_WATER; }
  getObject(x, y) { return this.inBounds(x, y) ? this.objects[this.idx(x, y)] : OBJ.NONE; }
  tileHeight(i) { return heightFromElevation(this.elev[i]); }

  // ---------- Génération ----------
  generate() {
    const { w, h, seed } = this;
    if (this.kind !== 'island') {           // autre région : son propre générateur
      REGIONS[this.kind].generate(this);
      this.computeCorners();
      return;
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = this.idx(x, y);
        // Distance au centre : 0 au milieu, 1 au bord => forme d'île.
        const nx = (x / w - 0.5) * 2;
        const ny = (y / h - 0.5) * 2;
        const d = Math.sqrt(nx * nx + ny * ny);

        const elevation = fbm(x / 30, y / 30, seed, 5) + 0.2 - 0.72 * d * d;
        const moisture = fbm(x / 22, y / 22, seed + 999, 4);

        let t;
        if (elevation < 0.12) t = TILE.DEEP_WATER;
        else if (elevation < 0.24) t = TILE.WATER;
        else if (elevation < 0.29) t = TILE.SAND;
        else if (elevation > 0.80) t = TILE.MOUNTAIN;
        else if (elevation > 0.70) t = TILE.ROCKY;
        else if (moisture > 0.54) t = TILE.FOREST;
        else t = TILE.GRASS;

        this.tiles[i] = t;
        this.elev[i] = elevation;
        this.detail[i] = hash2(x, y, seed + 7);
      }
    }

    // Objets
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = this.tiles[this.idx(x, y)];
        const r = hash2(x, y, seed + 31);
        let o = OBJ.NONE;
        if (t === TILE.FOREST && r < 0.38) o = OBJ.TREE;
        else if (t === TILE.GRASS && r < 0.03) o = OBJ.TREE;
        else if (t === TILE.GRASS && r < 0.045) o = OBJ.DEBRIS;
        else if (t === TILE.GRASS && r < 0.05) o = OBJ.WRECK;
        else if (t === TILE.ROCKY && r < 0.2) o = OBJ.DEBRIS;
        else if (t === TILE.SAND && r < 0.012) o = OBJ.WRECK;   // épaves échouées
        else if (t === TILE.SAND && r < 0.025) o = OBJ.DEBRIS;
        this.setObject(x, y, o);
      }
    }

    this.placeRuins();
    this.placeResources();
    this.computeCorners();
  }

  // Rochers, filons, buissons et coffres-forts.
  // Posés seulement sur des cases vides, avec leur propre hasard : les objets
  // d'avant ne bougent pas (les anciennes sauvegardes restent valables).
  placeResources() {
    const { w, h, seed } = this;
    const near = (x, y, r, test) => {
      for (let yy = y - r; yy <= y + r; yy++) {
        for (let xx = x - r; xx <= x + r; xx++) {
          if ((xx !== x || yy !== y) && this.inBounds(xx, yy) && test(xx, yy)) return true;
        }
      }
      return false;
    };
    const tileIs = (t) => (xx, yy) => this.tiles[this.idx(xx, yy)] === t;
    const isWater = (xx, yy) => this.tiles[this.idx(xx, yy)] === TILE.WATER;
    const countRuins = (x, y) => {
      let n = 0;
      for (let yy = y - 1; yy <= y + 1; yy++) {
        for (let xx = x - 1; xx <= x + 1; xx++) if (this.getObject(xx, yy) === OBJ.RUIN) n++;
      }
      return n;
    };

    let gold = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = this.idx(x, y);
        if (this.objects[i]) continue;
        const t = this.tiles[i];
        const r = hash2(x, y, seed + 4242);
        let o = OBJ.NONE;
        if (t === TILE.ROCKY) {
          const mountain = near(x, y, 1, tileIs(TILE.MOUNTAIN));
          if (mountain && r < 0.06) o = OBJ.GOLD;
          else if (r < 0.09) o = OBJ.ROCK;
          else if (r < 0.14) o = OBJ.COPPER;
          else if (r < 0.19) o = OBJ.IRON;
          else if (r < 0.215) o = OBJ.SILVER;
        } else if (t === TILE.GRASS) {
          if (r < 0.01) o = OBJ.ROCK;
          else if (r < 0.1 && near(x, y, 2, isWater)) o = OBJ.BUSH;   // la vie revient près de l'eau
          else if (r < 0.11 && countRuins(x, y) >= 3) o = OBJ.SAFE;   // coffre dans une maison en ruine
          else if (r < 0.4 && countRuins(x, y) >= 4) o = OBJ.SAFE;
        } else if (t === TILE.FOREST) {
          if (r < 0.025) o = OBJ.BUSH;
        } else if (t === TILE.SAND) {
          if (r < 0.03 && near(x, y, 1, isWater)) o = OBJ.BUSH;
        }
        if (o === OBJ.GOLD) gold++;
        if (o) this.setObject(x, y, o);
      }
    }

    // Toujours un peu d'or, même sur une île sans montagne
    const rng = mulberry32(seed + 8888);
    for (let tries = 0; gold < 8 && tries < 4000; tries++) {
      const x = 2 + Math.floor(rng() * (w - 4)), y = 2 + Math.floor(rng() * (h - 4));
      const i = this.idx(x, y);
      if (this.objects[i] || this.tiles[i] !== TILE.ROCKY) continue;
      this.setObject(x, y, OBJ.GOLD);
      gold++;
    }
  }

  // Ruines de maisons : des murs effondrés en rectangle, avec des trous.
  placeRuins(max = 30) {
    const rng = mulberry32(this.seed + 555);
    let placed = 0;
    for (let attempt = 0; attempt < 800 && placed < max; attempt++) {
      const rw = 3 + Math.floor(rng() * 3), rh = 3 + Math.floor(rng() * 2);
      const x0 = 2 + Math.floor(rng() * (this.w - rw - 4));
      const y0 = 2 + Math.floor(rng() * (this.h - rh - 4));

      let ok = true;
      for (let y = y0; y < y0 + rh && ok; y++) {
        for (let x = x0; x < x0 + rw; x++) {
          const t = this.tiles[this.idx(x, y)];
          if (TILE_INFO[t].solid || t === TILE.SAND || this.objects[this.idx(x, y)] === OBJ.RUIN) { ok = false; break; }
        }
      }
      if (!ok) continue;

      for (let y = y0; y < y0 + rh; y++) {
        for (let x = x0; x < x0 + rw; x++) {
          const edge = x === x0 || y === y0 || x === x0 + rw - 1 || y === y0 + rh - 1;
          let o = OBJ.NONE;
          if (edge && rng() < 0.72) o = OBJ.RUIN;
          else if (!edge && rng() < 0.3) o = OBJ.DEBRIS;
          this.setObject(x, y, o);
        }
      }
      placed++;
    }
  }

  // Hauteur de chaque coin = moyenne des cases qui le touchent (relief lisse).
  computeCorners() {
    const W1 = this.w + 1;
    for (let cy = 0; cy <= this.h; cy++) {
      for (let cx = 0; cx <= this.w; cx++) {
        let sum = 0, n = 0;
        for (let y = cy - 1; y <= cy; y++) {
          for (let x = cx - 1; x <= cx; x++) {
            if (!this.inBounds(x, y)) continue;
            sum += this.tileHeight(this.idx(x, y));
            n++;
          }
        }
        this.corner[cy * W1 + cx] = sum / n;
      }
    }
  }

  // Hauteur exacte du sol 3D à une position (en pixels).
  heightAt(px, py) {
    const u = px / CONFIG.TILE, v = py / CONFIG.TILE;
    const x = clamp(Math.floor(u), 0, this.w - 1);
    const z = clamp(Math.floor(v), 0, this.h - 1);
    const fx = clamp(u - x, 0, 1), fz = clamp(v - z, 0, 1);
    const W1 = this.w + 1, c = this.corner;
    const ha = c[z * W1 + x], hb = c[z * W1 + x + 1];
    const hc = c[(z + 1) * W1 + x], hd = c[(z + 1) * W1 + x + 1];
    // Même découpage en triangles que le maillage du terrain.
    if (fx + fz <= 1) return ha + (hb - ha) * fx + (hc - ha) * fz;
    return hd + (hc - hd) * (1 - fx) + (hb - hd) * (1 - fz);
  }

  setObject(x, y, o) {
    const i = this.idx(x, y);
    this.objects[i] = o;
    this.objectHp[i] = o ? OBJ_INFO[o].hp : 0;
  }

  setTile(x, y, t) {
    if (!this.inBounds(x, y)) return;
    this.tiles[this.idx(x, y)] = t;
    this.changed.push(this.idx(x, y));
  }

  // Dégage et aplanit un cercle d'herbe (pour la base).
  clearArea(cx, cy, radius) {
    const flat = clamp(this.elev[this.idx(cx, cy)], 0.36, 0.6);
    for (let y = cy - radius - 2; y <= cy + radius + 2; y++) {
      for (let x = cx - radius - 2; x <= cx + radius + 2; x++) {
        if (!this.inBounds(x, y)) continue;
        const i = this.idx(x, y);
        const d = Math.hypot(x - cx, y - cy);
        if (d <= radius) {
          const k = clamp((d - (radius - 2)) / 2, 0, 1); // plat au centre, fondu au bord
          this.elev[i] = clamp(lerp(flat, this.elev[i], k), 0.3, 0.69);
          this.setTile(x, y, TILE.GRASS);
          this.setObject(x, y, OBJ.NONE);
        } else if (d <= radius + 1.5 && TILE_INFO[this.tiles[i]].solid) {
          this.elev[i] = clamp(this.elev[i], 0.3, 0.69);
          this.setTile(x, y, TILE.SAND); // évite d'être enfermé
        }
      }
    }
    this.computeCorners();
  }

  removeObject(x, y) {
    const i = this.idx(x, y);
    this.objects[i] = OBJ.NONE;
    this.objectHp[i] = 0;
    this.removed.add(i);
    this.changed.push(i);
    for (const fn of this.onObjectRemoved) fn(i);
  }

  // Ré-applique les objets récoltés d'une sauvegarde.
  applyRemoved(list) {
    for (const i of list) {
      this.objects[i] = OBJ.NONE;
      this.objectHp[i] = 0;
      this.removed.add(i);
    }
  }

  // ---------- Collisions (vue de dessus, en pixels) ----------
  isSolidTile(tx, ty) {
    return TILE_INFO[this.getTile(tx, ty)].solid;
  }

  collidesRect(x, y, w, h) {
    const T = CONFIG.TILE;
    const x0 = Math.floor(x / T), x1 = Math.floor((x + w - 0.001) / T);
    const y0 = Math.floor(y / T), y1 = Math.floor((y + h - 0.001) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.isSolidTile(tx, ty)) return true;
        const o = this.getObject(tx, ty);
        if (o) {
          const hb = OBJ_INFO[o].hitbox;
          if (rectsOverlap(x, y, w, h, tx * T + hb.x, ty * T + hb.y, hb.w, hb.h)) return true;
        }
      }
    }
    for (const c of this.colliders) {
      if (rectsOverlap(x, y, w, h, c.x, c.y, c.w, c.h)) return true;
    }
    return false;
  }

  update(dt) {
    if (this.shake.t > 0) this.shake.t -= dt;
  }
}
