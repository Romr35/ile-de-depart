// ============================================================
//  Rendu 3D du monde : terrain "low-poly", eau toxique animée,
//  et objets (arbres morts, débris, épaves, ruines, rochers, filons,
//  buissons, coffres-forts).
//  Les objets utilisent des "instances" : un seul modèle dessiné
//  des milliers de fois, pour rester rapide.
// ============================================================

// Géométrie déplacée/tournée en une ligne (utilisé par les modèles ci-dessous).
function geo(g, { rx = 0, ry = 0, rz = 0, x = 0, y = 0, z = 0 } = {}) {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  return g.translate(x, y, z);
}

// Modèles des objets : une liste de pièces + la façon de les poser.
// color = couleur fixe, ou tint(r) = couleur variable selon l'objet.
// pose(d, r, ctx) règle rotation/échelle (d = objet 3D temporaire, r = hasard 0..1).
const OBJECT_MODELS = {
  [OBJ.TREE]: {
    parts: [
      { geo: () => geo(new THREE.CylinderGeometry(0.06, 0.12, 1.3, 5), { y: 0.65 }), color: '#3d3229' },
      { geo: () => geo(new THREE.CylinderGeometry(0.025, 0.045, 0.6, 4), { rz: -0.9, x: 0.255, y: 1.036 }), color: '#45382c' },
      { geo: () => geo(new THREE.CylinderGeometry(0.02, 0.04, 0.5, 4), { rz: 0.8, x: -0.199, y: 1.224 }), color: '#45382c' },
      { geo: () => geo(new THREE.CylinderGeometry(0.02, 0.035, 0.4, 4), { rx: 0.9, y: 0.824, z: 0.177 }), color: '#45382c' },
    ],
    pose(d, r) {
      const s = 0.8 + r * 0.5;
      d.rotation.set((r - 0.5) * 0.15, r * 6.28, (r - 0.5) * 0.2); // un peu penchés
      d.scale.set(s, s, s);
    },
  },

  [OBJ.DEBRIS]: {
    parts: [
      { geo: () => new THREE.DodecahedronGeometry(0.3, 0),
        tint: (r, c) => c.setHSL(0.08, 0.06, 0.42 + r * 0.15, THREE.SRGBColorSpace) },
      { geo: () => geo(new THREE.BoxGeometry(0.5, 0.08, 0.3), { rz: 0.4, x: 0.12, y: 0.18, z: 0.05 }), color: '#8c877e' },
      { geo: () => geo(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 4), { rz: 0.6, x: -0.12, y: 0.28 }), color: '#6b3d22' },
    ],
    pose(d, r) {
      d.position.y += 0.08;
      d.rotation.set(0, r * 6.28, 0);
      d.scale.set(1 + r * 0.4, 0.7 + r * 0.3, 1 + r * 0.3);
    },
  },

  [OBJ.WRECK]: {
    parts: [
      { geo: () => geo(new THREE.BoxGeometry(0.95, 0.28, 0.5), { y: 0.24 }),
        tint: (r, c) => {
          const hues = [0.05, 0.56, 0.0, 0.1];             // rouille, bleu passé, rouge, jaune sale
          c.setHSL(hues[Math.floor(r * 4) % 4], 0.35, 0.28 + r * 0.1, THREE.SRGBColorSpace);
        } },
      { geo: () => geo(new THREE.BoxGeometry(0.5, 0.22, 0.46), { x: -0.06, y: 0.49 }), color: '#2b2e2f' },
      { geo: () => geo(new THREE.CylinderGeometry(0.11, 0.11, 0.54, 8), { rx: Math.PI / 2, x: 0.3, y: 0.1 }), color: '#1c1c1c' },
      { geo: () => geo(new THREE.CylinderGeometry(0.11, 0.11, 0.54, 8), { rx: Math.PI / 2, x: -0.3, y: 0.1 }), color: '#1c1c1c' },
    ],
    pose(d, r) {
      // Presque alignée sur l'axe X (pour coller à sa zone de collision), un peu de travers
      d.rotation.set((r - 0.5) * 0.1, (r > 0.5 ? Math.PI : 0) + (r - 0.5) * 0.4, (r - 0.5) * 0.12);
      d.position.y -= 0.04;
    },
  },

  [OBJ.RUIN]: {
    parts: [
      { geo: () => geo(new THREE.BoxGeometry(1, 1, 0.28), { y: 0.5 }),
        tint: (r, c) => c.setHSL(0.09, 0.08, 0.5 + r * 0.12, THREE.SRGBColorSpace) },
      { geo: () => geo(new THREE.BoxGeometry(0.4, 0.3, 0.28), { x: -0.25, y: 1.1 }),
        tint: (r, c) => c.setHSL(0.09, 0.08, 0.46 + r * 0.12, THREE.SRGBColorSpace) },
      { geo: () => geo(new THREE.BoxGeometry(0.22, 0.14, 0.3), { x: 0.3, y: 0.07, z: 0.22 }), color: '#7f7a72' },
    ],
    pose(d, r, ctx) {
      d.rotation.set(0, ctx.vertical ? Math.PI / 2 : 0, (r - 0.5) * 0.08);
      d.scale.set(1, 0.45 + r * 1.1, 1); // hauteurs variées : murs effondrés
    },
  },

  [OBJ.ROCK]: {
    parts: [
      { geo: () => geo(new THREE.DodecahedronGeometry(0.36, 0), { y: 0.2 }),
        tint: (r, c) => c.setHSL(0.07, 0.04, 0.36 + r * 0.12, THREE.SRGBColorSpace) },
      { geo: () => geo(new THREE.DodecahedronGeometry(0.18, 0), { x: 0.28, y: 0.08, z: 0.12 }), color: '#6e6a64' },
    ],
    pose(d, r) {
      d.rotation.set(0, r * 6.28, 0);
      d.scale.set(1 + r * 0.3, 0.75 + r * 0.35, 1 + r * 0.2);
    },
  },

  // Filons : une roche sombre avec des éclats de minerai
  ...Object.fromEntries([
    [OBJ.COPPER, '#e8823c', { emissive: '#4a1c04' }],
    [OBJ.IRON, '#c0652a', { emissive: '#2a1004' }],
    [OBJ.SILVER, '#eef3f8', { emissive: '#3a4652' }],
    [OBJ.GOLD, '#ffd23a', { emissive: '#8a6400' }],
  ].map(([type, ore, opts]) => [type, {
    parts: [
      { geo: () => geo(new THREE.DodecahedronGeometry(0.38, 0), { y: 0.22 }),
        tint: (r, c) => c.setHSL(0.06, 0.05, 0.2 + r * 0.06, THREE.SRGBColorSpace) },
      { geo: () => geo(new THREE.OctahedronGeometry(0.15, 0), { x: 0.2, y: 0.44, z: 0.14 }), color: ore, opts },
      { geo: () => geo(new THREE.OctahedronGeometry(0.12, 0), { x: -0.24, y: 0.32, z: 0.2 }), color: ore, opts },
      { geo: () => geo(new THREE.OctahedronGeometry(0.11, 0), { x: 0.04, y: 0.55, z: -0.2 }), color: ore, opts },
      { geo: () => geo(new THREE.OctahedronGeometry(0.09, 0), { x: 0.3, y: 0.22, z: -0.2 }), color: ore, opts },
    ],
    pose(d, r) {
      d.rotation.set(0, r * 6.28, 0);
      d.scale.set(1 + r * 0.2, 0.9 + r * 0.3, 1 + r * 0.2);
    },
  }])),

  // Buisson : un peu de vert qui survit près de l'eau
  [OBJ.BUSH]: {
    parts: [
      { geo: () => geo(new THREE.IcosahedronGeometry(0.3, 0), { y: 0.26 }),
        tint: (r, c) => c.setHSL(0.24 + r * 0.04, 0.35, 0.26 + r * 0.08, THREE.SRGBColorSpace) },
      { geo: () => geo(new THREE.IcosahedronGeometry(0.2, 0), { x: 0.22, y: 0.2, z: 0.1 }), color: '#4d6b2f' },
      { geo: () => geo(new THREE.IcosahedronGeometry(0.17, 0), { x: -0.2, y: 0.18, z: -0.08 }), color: '#5d7a35' },
    ],
    pose(d, r) {
      const s = 0.85 + r * 0.35;
      d.rotation.set(0, r * 6.28, 0);
      d.scale.set(s, s * (0.8 + r * 0.3), s);
    },
  },

  // Coffre-fort abandonné dans une maison en ruine
  [OBJ.SAFE]: {
    parts: [
      { geo: () => geo(new THREE.BoxGeometry(0.5, 0.55, 0.45), { y: 0.27 }), color: '#4a5058' },
      { geo: () => geo(new THREE.BoxGeometry(0.4, 0.45, 0.03), { y: 0.28, z: 0.235 }), color: '#3d4249' },
      { geo: () => geo(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 10), { rx: Math.PI / 2, y: 0.32, z: 0.255 }), color: '#c9a94a' },
      { geo: () => geo(new THREE.BoxGeometry(0.03, 0.12, 0.04), { x: 0.14, y: 0.28, z: 0.26 }), color: '#9a9fa6' },
    ],
    pose(d, r) {
      d.rotation.set(0, Math.floor(r * 4) * (Math.PI / 2) + (r - 0.5) * 0.4, (r - 0.5) * 0.15);
    },
  },

  // --- Autres régions (modèles Blender ; blocs simples si absents) ---
  [OBJ.PINE]: {
    parts: [
      { geo: () => geo(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 5), { y: 0.25 }), color: '#3d3229' },
      { geo: () => geo(new THREE.ConeGeometry(0.45, 1.1, 7), { y: 0.95 }), color: '#34502c' },
    ],
    pose(d, r) {
      const s = 0.85 + r * 0.45;
      d.rotation.set(0, r * 6.28, 0);
      d.scale.set(s, s * (0.9 + r * 0.25), s);
    },
  },
  [OBJ.CAR]: {
    parts: [
      { geo: () => geo(new THREE.BoxGeometry(1.3, 0.3, 0.58), { y: 0.25 }),
        tint: (r, c) => c.setHSL(r, 0.35, 0.35, THREE.SRGBColorSpace) },
      { geo: () => geo(new THREE.BoxGeometry(0.7, 0.2, 0.52), { y: 0.5 }), color: '#2b2e2f' },
    ],
    pose(d, r) {
      d.rotation.set(0, (r > 0.5 ? Math.PI : 0) + (r - 0.5) * 0.3, 0);
    },
  },
  [OBJ.BARRICADE]: {
    parts: [{ geo: () => geo(new THREE.BoxGeometry(1, 0.7, 0.15), { y: 0.35 }), color: '#7a5a3a' }],
    pose(d, r) { d.rotation.set(0, (r - 0.5) * 0.3, 0); },
  },
  [OBJ.DUMPSTER]: {
    parts: [{ geo: () => geo(new THREE.BoxGeometry(0.8, 0.55, 0.5), { y: 0.3 }),
      tint: (r, c) => c.setHSL(0.35 + r * 0.25, 0.3, 0.3, THREE.SRGBColorSpace) }],
    pose(d, r) { d.rotation.set(0, (r > 0.5 ? Math.PI : 0) + (r - 0.5) * 0.2, 0); },
  },
  [OBJ.BOULDER]: {
    parts: [{ geo: () => geo(new THREE.DodecahedronGeometry(0.5, 0), { y: 0.3 }),
      tint: (r, c) => c.setHSL(0.07, 0.04, 0.38 + r * 0.1, THREE.SRGBColorSpace) }],
    pose(d, r) {
      d.rotation.set(0, r * 6.28, 0);
      d.scale.set(1 + r * 0.2, 0.85 + r * 0.3, 1 + r * 0.15);
    },
  },
  [OBJ.REEDS]: {
    parts: [{ geo: () => geo(new THREE.ConeGeometry(0.2, 0.7, 5), { y: 0.35 }), color: '#7a8a4a' }],
    pose(d, r) { d.rotation.set(0, r * 6.28, 0); d.scale.setScalar(0.8 + r * 0.4); },
  },
  [OBJ.LOG]: {
    parts: [{ geo: () => geo(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 7), { rz: Math.PI / 2, y: 0.11 }), color: '#4a3a2a' }],
    pose(d, r) { d.rotation.set(0, (r > 0.5 ? Math.PI : 0) + (r - 0.5) * 0.4, 0); },
  },
};

// Modèle Blender de chaque type d'objet (assets/models/<nom>.glb)
const OBJ_GLB = {
  [OBJ.TREE]: 'tree', [OBJ.DEBRIS]: 'debris', [OBJ.WRECK]: 'wreck', [OBJ.RUIN]: 'ruin',
  [OBJ.ROCK]: 'rock', [OBJ.COPPER]: 'ore_copper', [OBJ.IRON]: 'ore_iron', [OBJ.SILVER]: 'ore_silver', [OBJ.GOLD]: 'ore_gold',
  [OBJ.BUSH]: 'bush', [OBJ.SAFE]: 'safe',
  [OBJ.PINE]: 'pine', [OBJ.CAR]: 'car', [OBJ.BARRICADE]: 'barricade', [OBJ.DUMPSTER]: 'dumpster',
  [OBJ.BOULDER]: 'boulder', [OBJ.REEDS]: 'reeds', [OBJ.LOG]: 'log',
};
// Teinte des matériaux "teintables" (multipliée par la texture)
const tintShade = (r, c) => c.setScalar(0.78 + r * 0.4);
const OBJ_TINT = {
  [OBJ.WRECK]: (r, c) => {
    const hues = [0.05, 0.56, 0.0, 0.1, 0.33];           // rouille, bleu passé, rouge, jaune sale, vert
    c.setHSL(hues[Math.floor(r * 5) % 5], 0.4, 0.42 + r * 0.12, THREE.SRGBColorSpace);
  },
  [OBJ.CAR]: (r, c) => {
    const hues = [0.0, 0.58, 0.1, 0.33, 0.75, 0.08];      // rouge, bleu, jaune, vert, violet, orange
    c.setHSL(hues[Math.floor(r * 6) % 6], r > 0.8 ? 0.05 : 0.45, 0.35 + r * 0.2, THREE.SRGBColorSpace);
  },
  [OBJ.DUMPSTER]: (r, c) => c.setHSL(r > 0.5 ? 0.38 : 0.6, 0.35, 0.4, THREE.SRGBColorSpace),
  [OBJ.PINE]: (r, c) => c.setHSL(0.28 + r * 0.06, 0.3, 0.6 + r * 0.25, THREE.SRGBColorSpace),
  [OBJ.BUSH]: (r, c) => c.setHSL(0.2 + r * 0.08, 0.35, 0.7 + r * 0.2, THREE.SRGBColorSpace),
};
// Copie blanche d'un matériau teintable (la couleur vient de chaque instance)
function tinted(m) {
  const t = m.clone();
  t.color.set('#ffffff');
  return t;
}

// Toutes les textures du sol dans deux "tableaux de textures" (faits une fois) :
//  - color : la couleur de chaque sol (couche k = TERRAIN_TEXTURES[k])
//  - data  : RVB = relief (normale vue du dessus), A = rugosité (0 = mouillé/brillant, 1 = mat)
// Sols réalistes faits dans Blender (blender/sol.py → sol_X.png, sol_X_n.png, sol_X_r.png) ;
// s'ils manquent, on reprend les anciennes textures (sans relief).
function terrainLayers() {
  if (Models.terrainArray !== undefined) return Models.terrainArray;
  Models.terrainArray = null;
  if (!Models.ready) return null;
  try {
    const N = TERRAIN_TEXTURES.length, S = 1024, PX = S * S * 4;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const read = (img) => { ctx.clearRect(0, 0, S, S); ctx.drawImage(img, 0, 0, S, S); return ctx.getImageData(0, 0, S, S).data; };
    const color = new Uint8Array(PX * N), data = new Uint8Array(PX * N);
    TERRAIN_TEXTURES.forEach((name, k) => {
      const t = Models.tex['sol_' + name] || Models.tex[name];
      if (!t || !t.image) throw new Error('texture manquante : ' + name);
      color.set(read(t.image), k * PX);
      const n = Models.tex[`sol_${name}_n`], r = Models.tex[`sol_${name}_r`];
      const nd = n && n.image ? read(n.image) : null;
      const rd = r && r.image ? read(r.image) : null;
      for (let p = 0, o = k * PX; p < PX; p += 4, o += 4) {
        data[o] = nd ? nd[p] : 128;
        data[o + 1] = nd ? nd[p + 1] : 128;
        data[o + 2] = nd ? nd[p + 2] : 255;
        data[o + 3] = rd ? rd[p] : 235;
      }
    });
    const arr = (buf, srgb) => {
      const a = new THREE.DataArrayTexture(buf, S, S, N);
      a.wrapS = a.wrapT = THREE.RepeatWrapping;
      a.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      a.minFilter = THREE.LinearMipmapLinearFilter;
      a.magFilter = THREE.LinearFilter;
      a.generateMipmaps = true;
      a.anisotropy = 8;
      a.needsUpdate = true;
      return a;
    };
    Models.terrainArray = { color: arr(color, true), data: arr(data, false) };
  } catch (e) {
    console.warn('Textures du sol non utilisées :', e);
  }
  return Models.terrainArray;
}

// Morceau de shader du sol : chaque point mélange les sols des 4 cases autour de lui,
// avec une frontière irrégulière (bruit), puis applique couleur, relief et brillance.
const TERRAIN_GLSL = `
uniform highp sampler2DArray tColor;
uniform highp sampler2DArray tData;
uniform highp sampler2D tTiles;
uniform vec2 tSize;
varying vec2 vTPos;
vec4 gData;
float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), f.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
uniform vec2 tHardL;
bool tHard(float L) { return L == tHardL.x || L == tHardL.y; }
float tLayer(vec2 c) { return floor(texture2D(tTiles, (clamp(c, vec2(0.0), tSize - 1.0) + 0.5) / tSize).r * 255.0 + 0.5); }
void tSample(float L, vec2 uv, float w, inout vec3 col, inout vec4 dat) {
  if (w <= 0.0) return;
  col += texture(tColor, vec3(uv, L)).rgb * w;
  dat += texture(tData, vec3(uv, L)) * w;
}
`;

class WorldView {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.group = new THREE.Group();      // tout le décor de cette région (caché quand on voyage)
    scene.add(this.group);
    this.dummy = new THREE.Object3D();
    this.lastShake = -1;

    this.buildTerrain();
    this.buildWater();
    this.buildObjects();
    this.buildProps();

    world.onObjectRemoved.push((i) => this.hideObject(i));
  }

  // ---------- Terrain ----------
  buildTerrain() {
    const w = this.world;
    const W = w.w, H = w.h, W1 = W + 1;
    const pos = new Float32Array(W * H * 6 * 3);
    const col = new Float32Array(W * H * 6 * 3);
    const nrm = new Float32Array(W * H * 6 * 3);
    const tiles = new Uint8Array(W * H * 4);       // sol de chaque case (pour le mélange dans le shader)
    const c = new THREE.Color();
    const layers = terrainLayers(); // textures du sol (Blender), ou null = couleurs simples
    // Normales lisses : pente calculée aux coins avec les coins voisins
    const ch = (x, z) => w.corner[Math.min(H, Math.max(0, z)) * W1 + Math.min(W, Math.max(0, x))];
    const cn = new Float32Array(W1 * (H + 1) * 3);
    for (let z = 0; z <= H; z++) {
      for (let x = 0; x <= W; x++) {
        const nx = (ch(x - 1, z) - ch(x + 1, z)) / 2, nz = (ch(x, z - 1) - ch(x, z + 1)) / 2;
        const l = Math.hypot(nx, 1, nz), k = (z * W1 + x) * 3;
        cn[k] = nx / l; cn[k + 1] = 1 / l; cn[k + 2] = nz / l;
      }
    }
    let p = 0;

    for (let z = 0; z < H; z++) {
      for (let x = 0; x < W; x++) {
        const i = z * W + x;
        const t = w.tiles[i];
        const ha = w.corner[z * W1 + x], hb = w.corner[z * W1 + x + 1];
        const hc = w.corner[(z + 1) * W1 + x], hd = w.corner[(z + 1) * W1 + x + 1];

        const peak = t === TILE.MOUNTAIN && w.tileHeight(i) > 8;
        let [r, g, b] = TILE_INFO[t].color;
        if (peak) [r, g, b] = [172, 166, 158]; // sommets couverts de cendres
        const s = 0.9 + w.detail[i] * 0.2;
        if (layers) c.setScalar(1);             // la variation vient du shader (sinon on verrait les cases)
        else c.setRGB((r * s) / 255, (g * s) / 255, (b * s) / 255, THREE.SRGBColorSpace);
        tiles[i * 4] = Math.max(0, TERRAIN_TEXTURES.indexOf(peak ? 'snow' : TILE_INFO[t].tex || 'ash'));

        // 2 triangles par case (même découpage que World.heightAt)
        const verts = [
          x, ha, z,   x, hc, z + 1,   x + 1, hb, z,
          x + 1, hb, z,   x, hc, z + 1,   x + 1, hd, z + 1,
        ];
        for (let k = 0; k < 18; k += 3) {
          pos[p] = verts[k]; pos[p + 1] = verts[k + 1]; pos[p + 2] = verts[k + 2];
          col[p] = c.r; col[p + 1] = c.g; col[p + 2] = c.b;
          const q = (verts[k + 2] * W1 + verts[k]) * 3;
          nrm[p] = cn[q]; nrm[p + 1] = cn[q + 1]; nrm[p + 2] = cn[q + 2];
          p += 3;
        }
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    let material;
    if (layers) {
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      const tileTex = new THREE.DataTexture(tiles, W, H, THREE.RGBAFormat);
      tileTex.magFilter = tileTex.minFilter = THREE.NearestFilter;
      tileTex.needsUpdate = true;
      this.tileTex = tileTex;
      material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
      // Chaque point du sol mélange les textures des 4 cases autour (frontières irrégulières),
      // avec le relief (normal map) et la brillance (flaques de boue, neige) des sols Blender.
      material.onBeforeCompile = (sh) => {
        sh.uniforms.tColor = { value: layers.color };
        sh.uniforms.tData = { value: layers.data };
        sh.uniforms.tTiles = { value: tileTex };
        sh.uniforms.tSize = { value: new THREE.Vector2(W, H) };
        sh.uniforms.tHardL = { value: new THREE.Vector2(TERRAIN_TEXTURES.indexOf('asphalt'), TERRAIN_TEXTURES.indexOf('concrete')) };
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vTPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTPos = position.xz;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\n' + TERRAIN_GLSL)
          .replace('#include <map_fragment>', `
            {
              vec2 q = vTPos - 0.5, i0 = floor(q), f = fract(q);
              // frontière irrégulière entre deux sols (nulle au centre des cases, pour rester continue)
              vec2 j = vec2(tNoise(vTPos * 1.7) - 0.5 + (tNoise(vTPos * 4.3 + 17.0) - 0.5) * 0.5,
                            tNoise(vTPos * 1.7 + 41.0) - 0.5 + (tNoise(vTPos * 4.3 + 71.0) - 0.5) * 0.5);
              float L00 = tLayer(i0), L10 = tLayer(i0 + vec2(1.0, 0.0)), L01 = tLayer(i0 + vec2(0.0, 1.0)), L11 = tLayer(i0 + vec2(1.0, 1.0));
              vec2 b = smoothstep(0.15, 0.85, clamp(f + j * 1.1 * f * (1.0 - f) * 4.0, 0.0, 1.0));
              // route et trottoir : bord droit (comme une bordure), pas de frontière irrégulière
              if (tHard(L00) || tHard(L10) || tHard(L01) || tHard(L11)) b = smoothstep(0.46, 0.54, f);
              float w00 = (1.0 - b.x) * (1.0 - b.y), w10 = b.x * (1.0 - b.y), w01 = (1.0 - b.x) * b.y, w11 = b.x * b.y;
              if (L10 == L00) { w00 += w10; w10 = 0.0; }
              if (L01 == L00) { w00 += w01; w01 = 0.0; } else if (L01 == L10) { w10 += w01; w01 = 0.0; }
              if (L11 == L00) { w00 += w11; w11 = 0.0; } else if (L11 == L10) { w10 += w11; w11 = 0.0; } else if (L11 == L01) { w01 += w11; w11 = 0.0; }
              vec2 uv = vTPos * 0.25, gx = dFdx(uv), gy = dFdy(uv);
              vec3 tc = vec3(0.0);
              vec4 td = vec4(0.0);
              if (w00 > 0.0) { tc += textureGrad(tColor, vec3(uv, L00), gx, gy).rgb * w00; td += textureGrad(tData, vec3(uv, L00), gx, gy) * w00; }
              if (w10 > 0.0) { tc += textureGrad(tColor, vec3(uv, L10), gx, gy).rgb * w10; td += textureGrad(tData, vec3(uv, L10), gx, gy) * w10; }
              if (w01 > 0.0) { tc += textureGrad(tColor, vec3(uv, L01), gx, gy).rgb * w01; td += textureGrad(tData, vec3(uv, L01), gx, gy) * w01; }
              if (w11 > 0.0) { tc += textureGrad(tColor, vec3(uv, L11), gx, gy).rgb * w11; td += textureGrad(tData, vec3(uv, L11), gx, gy) * w11; }
              // grandes taches claires/sombres : la répétition de la texture se voit moins
              float macro = 0.86 + 0.18 * tNoise(vTPos * 0.11) + 0.1 * tNoise(vTPos * 0.37 + 9.0);
              diffuseColor.rgb *= tc * macro;
              gData = td;
            }`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(gData.a, 0.05, 1.0);')
          .replace('#include <normal_fragment_maps>', `
            {
              vec3 tn = gData.rgb * 2.0 - 1.0;
              vec3 Ng = normalize((vec4(normal, 0.0) * viewMatrix).xyz);    // vue -> monde
              vec3 T = normalize(vec3(1.0, 0.0, 0.0) - Ng * Ng.x);
              vec3 B = cross(T, Ng);
              // relief fait vu du dessus dans Blender : x = droite, y = haut de l'image (= -z ici), z = vers le ciel
              vec3 nw = normalize(T * tn.x + Ng * max(tn.z, 0.05) - B * tn.y);
              normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
            }`);
      };
    } else {
      g.computeVertexNormals();
      material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    }
    this.terrain = new THREE.Mesh(g, material);
    this.terrain.receiveShadow = true;
    this.group.add(this.terrain);
  }

  // ---------- Eau toxique ----------
  buildWater() {
    const W = this.world.w, H = this.world.h;
    const g = new THREE.PlaneGeometry(W + 160, H + 160, 70, 55);
    g.rotateX(-Math.PI / 2);
    g.translate(W / 2, 0, H / 2);
    this.waterGeo = g;
    const look = REGIONS[this.world.kind] || {};   // l'eau change de couleur selon la région
    this.water = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: look.water || '#56632d', emissive: look.waterGlow || '#1f2a08', transparent: true, opacity: 0.86,
      roughness: 0.25, metalness: 0.2, flatShading: true,
    }));
    this.water.receiveShadow = true;
    this.group.add(this.water);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 400, H + 400),
      new THREE.MeshLambertMaterial({ color: '#26261a' }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, -2.6, H / 2);
    this.group.add(floor);
  }

  // ---------- Décors de plusieurs cases (immeubles, kiosque...) + ponton du bateau ----------
  buildProps() {
    const w = this.world, T = CONFIG.TILE;
    const list = [...w.props];
    if (w.pier) {
      // Le ponton part du bord de la case de plage, vers l'eau
      const p = w.pier;
      const x = p.tx + 0.5 + p.dx * 0.45, z = p.ty + 0.5 + p.dy * 0.45;
      list.push({ model: 'pier', x, z, rot: Math.atan2(p.dx, p.dy), y: Math.max(w.heightAt(x * T, z * T) - 0.05, -0.04) });
    }
    for (const p of list) {
      const m = Models.clone(p.model) || box(p.size || 1, 1, p.size || 1, '#77736c', 0, 0.5, 0);
      m.position.set(p.x, p.y != null ? p.y : w.heightAt(p.x * T, p.z * T), p.z);
      m.rotation.y = p.rot || 0;
      if (p.scale) m.scale.setScalar(p.scale);
      this.group.add(m);
    }
  }

  // ---------- Objets ----------
  buildObjects() {
    const w = this.world;
    const counts = {};
    for (const o of w.objects) if (o) counts[o] = (counts[o] || 0) + 1;

    // Une InstancedMesh par pièce de chaque modèle.
    // Les modèles Blender (assets/models) remplacent les anciens blocs quand ils sont chargés.
    this.meshes = {};
    this.partsOf = {};
    for (const type of Object.keys(OBJECT_MODELS)) {
      const model = OBJECT_MODELS[type];
      const glb = OBJ_GLB[type] && Models.parts(OBJ_GLB[type]);
      const parts = glb
        ? glb.map((p) => ({ mesh: p.geometry, material: p.material, tint: p.tint ? (OBJ_TINT[type] || tintShade) : null }))
        : model.parts.map((p) => ({ mesh: p.geo(), tint: p.tint, color: p.color, opts: p.opts }));
      this.partsOf[type] = parts;
      this.meshes[type] = parts.map((part) => {
        const material = part.material
          ? part.tint ? tinted(part.material) : part.material
          : part.tint
            ? new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
            : mat(part.color, { flatShading: true, ...(part.opts || {}) });
        const m = new THREE.InstancedMesh(part.mesh, material, Math.max(1, counts[type] || 0));
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.count = 0;
        this.group.add(m);
        return m;
      });
    }

    this.instanceOf = new Int32Array(w.w * w.h).fill(-1);
    this.instanceType = new Uint8Array(w.w * w.h);
    this.vertical = new Uint8Array(w.w * w.h); // orientation des murs en ruine
    const c = new THREE.Color();

    for (let i = 0; i < w.objects.length; i++) {
      const o = w.objects[i];
      if (!o || !OBJECT_MODELS[o]) continue;
      const parts = this.meshes[o];
      const id = parts[0].count;
      this.instanceOf[i] = id;
      this.instanceType[i] = o;
      if (o === OBJ.RUIN) this.vertical[i] = this.ruinIsVertical(i) ? 1 : 0;

      this.partsOf[o].forEach((part, k) => {
        if (part.tint) {
          part.tint(w.detail[i], c);
          parts[k].setColorAt(id, c);
        }
        parts[k].count = id + 1;
      });
      this.placeObject(i, 0);
    }
  }

  // Un mur est "vertical" (le long de Z) s'il a des murs au-dessus/en dessous mais pas à côté.
  ruinIsVertical(i) {
    const w = this.world;
    const x = i % w.w, y = Math.floor(i / w.w);
    const h = w.getObject(x - 1, y) === OBJ.RUIN || w.getObject(x + 1, y) === OBJ.RUIN;
    const v = w.getObject(x, y - 1) === OBJ.RUIN || w.getObject(x, y + 1) === OBJ.RUIN;
    return v && !h;
  }

  // Positionne l'objet de la case i (offset = tremblement).
  placeObject(i, offset) {
    const w = this.world, T = CONFIG.TILE;
    const id = this.instanceOf[i];
    if (id < 0) return;
    const type = this.instanceType[i];
    const x = i % w.w, z = Math.floor(i / w.w);
    const d = this.dummy;
    d.position.set(x + 0.5 + offset, w.heightAt((x + 0.5) * T, (z + 0.5) * T), z + 0.5);
    d.rotation.set(0, 0, 0);
    d.scale.set(1, 1, 1);
    OBJECT_MODELS[type].pose(d, w.detail[i], { vertical: this.vertical[i] === 1 });
    d.updateMatrix();
    for (const m of this.meshes[type]) {
      m.setMatrixAt(id, d.matrix);
      m.instanceMatrix.needsUpdate = true;
    }
  }

  // Cache un objet récolté (échelle 0).
  hideObject(i) {
    const id = this.instanceOf[i];
    if (id < 0) return;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const m of this.meshes[this.instanceType[i]]) {
      m.setMatrixAt(id, zero);
      m.instanceMatrix.needsUpdate = true;
    }
    this.instanceOf[i] = -1;
  }

  update(dt, time) {
    // Vagues lentes et lourdes
    const pos = this.waterGeo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = pos.getZ(k);
      pos.setY(k, Math.sin(x * 0.35 + time * 0.8) * 0.05 + Math.cos(z * 0.3 + time * 0.7) * 0.05 - 0.08);
    }
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();

    // Tremblement de l'objet frappé
    const s = this.world.shake;
    if (s.t > 0 && this.instanceOf[s.index] >= 0) {
      this.placeObject(s.index, Math.sin(s.t * 60) * 0.05);
      this.lastShake = s.index;
    } else if (this.lastShake >= 0) {
      this.placeObject(this.lastShake, 0);
      this.lastShake = -1;
    }
  }
}
