// ============================================================
//  Régions : l'île de départ + d'autres terres où l'on va en bateau
//  (le ponton est sur la côte de chaque région).
//
//  - Bois du Nord : grande forêt vivante et un lac (chasse, pêche)
//  - La Carrière  : roches, filons riches et galeries (mineurs)
//  - Ville morte  : rues, immeubles, voitures… et beaucoup de zombies, la nuit
//
//  Toute l'équipe voyage ensemble (en coop, c'est l'hôte qui part).
//  Chaque région garde ses objets récoltés (sauvegarde : regions).
//
//  Pour ajouter une région : une entrée dans REGIONS avec son générateur
//  (generate(world) remplit world.tiles, elev, objects, props).
// ============================================================
const REGIONS = {
  island: {
    name: "L'île de départ", icon: '🏝️', unlock: 1,
    desc: 'Ta base, les survivants et leurs quêtes.',
    zombies: 50, animals: 16, animalKinds: ['deer', 'deer', 'boar', 'rabbit', 'rabbit'],
  },
  north: {
    name: 'Bois du Nord', icon: '🌲', unlock: 2, size: [130, 100], seed: 101,
    desc: 'Une forêt encore vivante autour d’un lac : idéal pour chasser et pêcher.',
    zombies: 22, animals: 30, animalKinds: ['deer', 'deer', 'boar', 'rabbit', 'rabbit', 'rabbit'],
    water: '#3d5a58', waterGlow: '#0c1c1a',
    mood: { sky: '#7d8a80', fogNear: 16, fogFar: 80, hemiSky: '#c8d4b4', hemiGround: '#2a3324', hemi: 1.3,
      sun: '#ffe0b0', sunI: 2.2, ash: 0.25 },
    generate: (w) => genNorth(w),
  },
  quarry: {
    name: 'La Carrière', icon: '⛏️', unlock: 3, size: [120, 96], seed: 202,
    desc: 'Roches, gros rochers et filons riches (fer, argent, or) : le paradis des mineurs.',
    zombies: 30, animals: 6, animalKinds: ['boar', 'rabbit'],
    mood: { sky: '#a8927a', fogNear: 12, fogFar: 64, hemiSky: '#e0b488', hemiGround: '#3e3428', hemi: 1.35,
      sun: '#ffc080', sunI: 2.4, ash: 0.9 },
    generate: (w) => genQuarry(w),
  },
  city: {
    name: 'Ville morte', icon: '🏙️', unlock: 4, size: [110, 90], seed: 303,
    desc: 'Des rues en ruine pleines de voitures et de zombies. Il y fait nuit. Beaucoup de ferraille et de métal.',
    zombies: 64, animals: 0, animalKinds: [], night: true,
    water: '#1e2a2c', waterGlow: '#050a0c',
    mood: { sky: '#0f131b', fogNear: 7, fogFar: 46, hemiSky: '#56658a', hemiGround: '#0b0b0e', hemi: 0.6,
      sun: '#a8bce8', sunI: 0.55, ash: 0.5 },
    generate: (w) => genCity(w),
  },
};

// Ordre d'affichage dans le menu du bateau
const REGION_ORDER = ['island', 'north', 'quarry', 'city'];

// Crée le monde d'une région (toujours le même pour une même partie : graine de l'île + décalage)
function makeRegionWorld(id, islandSeed) {
  const r = REGIONS[id];
  const w = new World(r.size[0], r.size[1], (islandSeed + r.seed * 7919) >>> 0, id);
  placePier(w, w.w / 2, w.h);   // ponton plutôt au sud
  w.changed.length = 0;
  return w;
}

// ------------------------------------------------------------
//  Ponton : une case de plage (sans objet) qui touche l'eau,
//  avec au moins 3 cases d'eau devant. La plus proche de (fx, fy).
// ------------------------------------------------------------
function placePier(w, fx, fy, minDist = 0) {
  const water = (x, y) => { const t = w.getTile(x, y); return t === TILE.WATER || t === TILE.DEEP_WATER; };
  let best = null, bd = Infinity;
  for (let y = 2; y < w.h - 2; y++) {
    for (let x = 2; x < w.w - 2; x++) {
      const i = w.idx(x, y);
      if (TILE_INFO[w.tiles[i]].solid || w.objects[i] || w.tileHeight(i) < 0.06) continue;   // pas les pieds dans l'eau
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (!water(x + dx, y + dy) || !water(x + dx * 2, y + dy * 2) || !water(x + dx * 3, y + dy * 3)) continue;
        // côtés libres (on peut s'approcher)
        if (TILE_INFO[w.getTile(x - dx, y - dy)].solid) continue;
        const d = Math.hypot(x - fx, y - fy);
        if (d < minDist) continue;
        if (d < bd) { bd = d; best = { tx: x, ty: y, dx, dy }; }
      }
    }
  }
  if (!best) return null;
  w.pier = best;
  // On dégage un peu autour du ponton
  for (let y = best.ty - 2; y <= best.ty + 2; y++) {
    for (let x = best.tx - 2; x <= best.tx + 2; x++) {
      if (w.inBounds(x, y) && w.objects[w.idx(x, y)]) w.setObject(x, y, OBJ.NONE);
    }
  }
  return best;
}

// Point d'arrivée près du ponton (pixels). k = décalage (joueurs en coop)
function pierSpawn(w, k = 0) {
  const T = CONFIG.TILE, p = w.pier;
  if (!p) return { x: w.w / 2 * T, y: w.h / 2 * T };
  // un peu en retrait de l'eau, décalé sur le côté pour chaque joueur
  const side = { x: -p.dy, y: p.dx };
  return {
    x: (p.tx + 0.5 - p.dx * 0.6 + side.x * k * 0.7) * T,
    y: (p.ty + 0.5 - p.dy * 0.6 + side.y * k * 0.7) * T,
  };
}

// ------------------------------------------------------------
//  Générateurs
// ------------------------------------------------------------
// Remplit tiles/elev/detail avec une fonction (x, y, nx, ny, d) -> [tile, elevation]
function fillTiles(w, fn) {
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      const i = w.idx(x, y);
      const nx = (x / w.w - 0.5) * 2, ny = (y / w.h - 0.5) * 2;
      const [t, e] = fn(x, y, nx, ny, Math.sqrt(nx * nx + ny * ny));
      w.tiles[i] = t;
      w.elev[i] = e;
      w.detail[i] = hash2(x, y, w.seed + 7);
    }
  }
}

const isWaterTile = (t) => t === TILE.WATER || t === TILE.DEEP_WATER;
function nearWater(w, x, y, r = 1) {
  for (let yy = y - r; yy <= y + r; yy++) {
    for (let xx = x - r; xx <= x + r; xx++) if (isWaterTile(w.getTile(xx, yy))) return true;
  }
  return false;
}
function nearTile(w, x, y, t, r = 1) {
  for (let yy = y - r; yy <= y + r; yy++) {
    for (let xx = x - r; xx <= x + r; xx++) if (w.getTile(xx, yy) === t) return true;
  }
  return false;
}

// Bois du Nord : forêt de sapins, prairies et un grand lac
function genNorth(w) {
  const seed = w.seed;
  fillTiles(w, (x, y, nx, ny, d) => {
    const lx = nx - 0.12, ly = ny + 0.12;
    const lake = Math.exp(-(lx * lx + ly * ly * 1.4) / 0.05);
    const e = fbm(x / 28, y / 28, seed, 5) + 0.24 - 0.7 * d * d - lake * 0.5;
    const m = fbm(x / 20, y / 20, seed + 999, 4);
    let t;
    if (e < 0.12) t = TILE.DEEP_WATER;
    else if (e < 0.24) t = TILE.WATER;
    else if (e < 0.27) t = TILE.MEADOW;
    else if (e > 0.82) t = TILE.MOUNTAIN;
    else if (e > 0.72) t = TILE.ROCKY;
    else if (m > 0.44) t = TILE.FOREST;
    else t = TILE.MEADOW;
    return [t, e];
  });
  w.placeRuins(5);   // quelques cabanes de bûcherons effondrées
  for (let y = 1; y < w.h - 1; y++) {
    for (let x = 1; x < w.w - 1; x++) {
      const i = w.idx(x, y);
      if (w.objects[i]) continue;
      const t = w.tiles[i], r = hash2(x, y, seed + 31);
      let o = OBJ.NONE;
      if (t === TILE.FOREST) {
        if (r < 0.34) o = OBJ.PINE;
        else if (r < 0.37) o = OBJ.TREE;
        else if (r < 0.40) o = OBJ.LOG;
        else if (r < 0.44) o = OBJ.BUSH;
      } else if (t === TILE.MEADOW) {
        if (nearWater(w, x, y) && r < 0.22) o = OBJ.REEDS;
        else if (r < 0.035) o = OBJ.PINE;
        else if (r < 0.07) o = OBJ.BUSH;
        else if (r < 0.08) o = OBJ.ROCK;
        else if (r < 0.087) o = OBJ.LOG;
      } else if (t === TILE.ROCKY) {
        if (r < 0.12) o = OBJ.ROCK;
        else if (r < 0.17) o = OBJ.IRON;
      }
      if (o) w.setObject(x, y, o);
      else if ((t === TILE.FOREST || t === TILE.MEADOW) && r > 0.985) {
        w.props.push({ model: 'stump', x: x + 0.5, z: y + 0.5, rot: r * 600 });   // souches (décor)
      }
    }
  }
}

// La Carrière : collines rocheuses, falaises, filons et galeries de mine
function genQuarry(w) {
  const seed = w.seed;
  fillTiles(w, (x, y, nx, ny, d) => {
    const e = fbm(x / 24, y / 24, seed, 5) + 0.34 - 0.78 * d * d;
    const ridge = Math.abs(fbm(x / 12, y / 12, seed + 5, 3) - 0.5) * 2;
    const m = fbm(x / 20, y / 20, seed + 999, 4);
    let t;
    if (e < 0.12) t = TILE.DEEP_WATER;
    else if (e < 0.24) t = TILE.WATER;
    else if (e < 0.28) t = TILE.SAND;
    else if (e > 0.74 && ridge < 0.3) t = TILE.MOUNTAIN;
    else if (e > 0.46) t = TILE.ROCKY;
    else if (m > 0.6) t = TILE.FOREST;
    else t = TILE.GRASS;
    return [t, Math.min(e, 0.86)];
  });
  let gold = 0;
  for (let y = 1; y < w.h - 1; y++) {
    for (let x = 1; x < w.w - 1; x++) {
      const i = w.idx(x, y);
      const t = w.tiles[i], r = hash2(x, y, seed + 31);
      let o = OBJ.NONE;
      if (t === TILE.ROCKY) {
        const cliff = nearTile(w, x, y, TILE.MOUNTAIN);
        if (cliff && r < 0.07) o = OBJ.GOLD;
        else if (r < 0.09) o = OBJ.ROCK;
        else if (r < 0.15) o = OBJ.COPPER;
        else if (r < 0.21) o = OBJ.IRON;
        else if (r < 0.26) o = OBJ.SILVER;
        else if (r < 0.31) o = OBJ.BOULDER;
        else if (r < 0.34) o = OBJ.DEBRIS;
      } else if (t === TILE.GRASS) {
        if (r < 0.03) o = OBJ.ROCK;
        else if (r < 0.05) o = OBJ.BOULDER;
        else if (r < 0.07) o = OBJ.TREE;
        else if (r < 0.08) o = OBJ.DEBRIS;
        else if (r < 0.085) o = OBJ.WRECK;
      } else if (t === TILE.FOREST) {
        if (r < 0.3) o = OBJ.TREE;
      } else if (t === TILE.SAND) {
        if (r < 0.03) o = OBJ.BOULDER;
      }
      if (o === OBJ.GOLD) gold++;
      if (o) w.setObject(x, y, o);
    }
  }
  // Galeries : entrée au pied d'une falaise (la roche au nord), chariots devant
  const rng = mulberry32(seed + 77);
  let mines = 0;
  for (let tries = 0; tries < 3000 && mines < 6; tries++) {
    const x = 3 + Math.floor(rng() * (w.w - 6)), y = 3 + Math.floor(rng() * (w.h - 6));
    const ok = [0, 1].every((k) => w.getTile(x + k, y) === TILE.ROCKY && w.getTile(x + k, y - 1) === TILE.MOUNTAIN
      && w.getTile(x + k, y + 1) === TILE.ROCKY);
    if (!ok || w.props.some((p) => Math.hypot(p.x - x, p.z - y) < 8)) continue;
    for (const k of [0, 1]) for (const dy of [0, 1]) w.setObject(x + k, y + dy, OBJ.NONE);
    w.props.push({ model: 'mine_entrance', x: x + 1, z: y + 0.5, rot: 0 });
    w.colliders.push({ x: x * CONFIG.TILE, y: y * CONFIG.TILE, w: 2 * CONFIG.TILE, h: 0.45 * CONFIG.TILE });
    // Chariot + tas de filons devant l'entrée
    w.props.push({ model: 'minecart', x: x + 1, z: y + 1.6, rot: Math.PI / 2 });
    w.colliders.push({ x: (x + 0.75) * CONFIG.TILE, y: (y + 1.2) * CONFIG.TILE, w: 0.5 * CONFIG.TILE, h: 0.8 * CONFIG.TILE });
    for (const [dx, dy, o] of [[-1, 1, OBJ.IRON], [2, 1, OBJ.SILVER], [-1, 2, OBJ.COPPER], [2, 2, OBJ.GOLD]]) {
      if (w.getTile(x + dx, y + dy) === TILE.ROCKY && !w.getObject(x + dx, y + dy)) { w.setObject(x + dx, y + dy, o); if (o === OBJ.GOLD) gold++; }
    }
    mines++;
  }
  // Toujours de l'or à trouver
  for (let tries = 0; gold < 16 && tries < 5000; tries++) {
    const x = 2 + Math.floor(rng() * (w.w - 4)), y = 2 + Math.floor(rng() * (w.h - 4));
    if (w.getTile(x, y) !== TILE.ROCKY || w.getObject(x, y)) continue;
    w.setObject(x, y, OBJ.GOLD);
    gold++;
  }
}

// Ville morte : un quadrillage de rues, des immeubles, un parc par-ci par-là
function genCity(w) {
  const seed = w.seed, B = 10;            // un pâté de maisons = 10 cases (rue de 2 + trottoirs)
  fillTiles(w, (x, y, nx, ny) => {
    const sq = Math.pow(Math.pow(Math.abs(nx), 4) + Math.pow(Math.abs(ny), 4), 0.25);   // île presque carrée
    const coast = 0.56 - Math.max(0, sq - 0.72) * 3.2 + (fbm(x / 14, y / 14, seed, 3) - 0.5) * 0.12;
    if (coast < 0.12) return [TILE.DEEP_WATER, coast];
    if (coast < 0.24) return [TILE.WATER, coast];
    if (coast < 0.3) return [TILE.SAND, coast];
    const e = 0.36 + (fbm(x / 30, y / 30, seed + 3, 2) - 0.5) * 0.03;    // ville presque plate
    const bx = x % B, by = y % B;
    if (bx < 2 || by < 2) return [TILE.ASPHALT, e];
    if (bx === 2 || bx === B - 1 || by === 2 || by === B - 1) return [TILE.PAVEMENT, e];
    return [TILE.PAVEMENT, e];
  });
  const T = CONFIG.TILE;
  const landBlock = (x0, y0, n) => {   // toutes les cases du carré n x n sont en ville ?
    for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) {
      const t = w.getTile(x, y);
      if (t !== TILE.PAVEMENT && t !== TILE.ASPHALT && t !== TILE.MEADOW) return false;
    }
    return true;
  };
  const building = (model, x0, y0, n) => {
    if (!landBlock(x0 - 1, y0 - 1, n + 2)) return;
    w.props.push({ model, x: x0 + n / 2, z: y0 + n / 2, rot: Math.floor(hash2(x0, y0, seed) * 4) * (Math.PI / 2) });
    const m = 0.06 * T;
    w.colliders.push({ x: x0 * T + m, y: y0 * T + m, w: n * T - 2 * m, h: n * T - 2 * m });
    for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) w.taken.add(w.idx(x, y));
  };
  w.taken = new Set();   // cases occupées par un immeuble (pas d'objet dessus)
  // Pâtés de maisons : intérieur de 6 x 6 cases (de 3 à 8)
  for (let by = 0; by * B < w.h; by++) {
    for (let bx = 0; bx * B < w.w; bx++) {
      const x0 = bx * B + 3, y0 = by * B + 3;
      if (!landBlock(x0, y0, 6)) continue;
      const r = hash2(bx, by, seed + 11);
      if (r < 0.16) {
        // Parc : herbe, arbres morts, kiosque
        for (let y = y0 - 1; y < y0 + 7; y++) for (let x = x0 - 1; x < x0 + 7; x++) w.tiles[w.idx(x, y)] = TILE.MEADOW;
        w.props.push({ model: 'gazebo', x: x0 + 3, z: y0 + 3, rot: 0 });
        w.colliders.push({ x: (x0 + 2.2) * T, y: (y0 + 2.2) * T, w: 1.6 * T, h: 1.6 * T });
        for (let y = y0 + 2; y < y0 + 4; y++) for (let x = x0 + 2; x < x0 + 4; x++) w.taken.add(w.idx(x, y));
      } else if (r < 0.55) {
        building('building_l', x0, y0, 3);
        building('building_s', x0 + 4, y0, 2);
        building('building_s', x0 + 4, y0 + 4, 2);
        if (r < 0.35) building('building_s', x0, y0 + 4, 2);
      } else {
        building('building_s', x0, y0, 2);
        building('building_s', x0 + 4, y0, 2);
        building('building_l', x0 + 3, y0 + 3, 3);
        if (r > 0.8) building('building_s', x0, y0 + 4, 2);
      }
      // Lampadaire au coin du trottoir
      w.props.push({ model: 'lamp_post', x: x0 - 0.7, z: y0 - 0.7, rot: Math.PI * 0.75 });
    }
  }
  // Objets : voitures et barricades dans les rues, bennes et débris sur les trottoirs
  for (let y = 1; y < w.h - 1; y++) {
    for (let x = 1; x < w.w - 1; x++) {
      const i = w.idx(x, y);
      if (w.taken.has(i) || w.objects[i]) continue;
      const t = w.tiles[i], r = hash2(x, y, seed + 31);
      let o = OBJ.NONE;
      if (t === TILE.ASPHALT) {
        const crossing = x % B < 2 && y % B < 2;
        if (crossing && r < 0.12) o = OBJ.BARRICADE;
        else if (!crossing && r < 0.05) o = OBJ.CAR;
        else if (!crossing && r < 0.065) o = OBJ.WRECK;
        else if (r < 0.08) o = OBJ.DEBRIS;
        else if (r > 0.985) w.props.push({ model: 'cone', x: x + 0.5, z: y + 0.5, rot: r * 100 });
      } else if (t === TILE.PAVEMENT) {
        if (r < 0.035) o = OBJ.DUMPSTER;
        else if (r < 0.09) o = OBJ.DEBRIS;
        else if (r < 0.1) o = OBJ.SAFE;
      } else if (t === TILE.MEADOW) {
        if (r < 0.12) o = OBJ.TREE;
        else if (r < 0.2) o = OBJ.BUSH;
      } else if (t === TILE.SAND) {
        if (r < 0.02) o = OBJ.WRECK;
        else if (r < 0.04) o = OBJ.DEBRIS;
      }
      if (o) w.setObject(x, y, o);
    }
  }
}

// ------------------------------------------------------------
//  Menu du bateau (au ponton, touche E)
// ------------------------------------------------------------
class TravelScreen {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('travel-screen');
    this.list = document.getElementById('travel-list');
    this.list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-region]');
      if (!btn || btn.disabled) return;
      Sound.play('click');
      game.travel(btn.dataset.region);
    });
  }

  render() {
    const g = this.game;
    this.list.innerHTML = REGION_ORDER.map((id) => {
      const r = REGIONS[id];
      const here = g.regionId === id;
      const locked = g.base.level < r.unlock;
      const visited = id === 'island' || g.stats['visit_' + id];
      const status = here ? 'Tu es ici'
        : locked ? `🔒 Base niveau ${r.unlock} (${BASE_LEVELS[r.unlock - 1].name})`
        : visited ? 'Déjà visitée' : 'Jamais visitée';
      const action = here ? '' : `<button class="small" data-region="${id}" ${locked ? 'disabled' : ''}>${locked ? '🔒' : 'Partir'}</button>`;
      return `<div class="recipe${locked ? ' locked' : ''}${here ? ' here' : ''}"><div class="card-icon">${r.icon}</div>
        <div class="recipe-text"><b>${r.name}</b><span>${r.desc}</span><span>${status}</span></div>${action}</div>`;
    }).join('');
    document.getElementById('travel-note').textContent = g.isClient
      ? 'En coop, toute l’équipe part ensemble : ta demande est envoyée à l’hôte.'
      : g.coop ? 'Toute l’équipe part avec toi.' : '';
  }
}
