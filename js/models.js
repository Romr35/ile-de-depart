// ============================================================
//  Modèles 3D et textures faits avec Blender (voir blender/ et
//  "npm run models"). Ils sont chargés une fois au démarrage.
//  Si un modèle manque, le jeu garde ses anciens modèles en blocs.
//
//  - Models.clone(nom)           : copie d'un modèle (personnage, base…)
//  - Models.recolor(obj, colors) : change les couleurs "teintables"
//      (matériau c_jacket -> colors.jacket, z_cloth -> colors.cloth…)
//  - Models.parts(nom)           : pièces {geometry, material, tint}
//      pour les objets dessinés des milliers de fois (instances)
// ============================================================
const HY_GLOW = 0.35;   // lueur propre des textures Hunyuan3D (0 = aucune)

const Models = {
  ready: false,
  defs: {},      // matériaux du manifeste (blender/materials.py)
  mats: {},      // nom -> matériau Three.js partagé
  tex: {},       // nom -> texture
  scenes: {},    // nom -> modèle d'origine (ne pas modifier)
  partCache: {},

  async load(progress) {
    try {
      const man = await (await fetch('assets/models/manifest.json')).json();
      this.defs = man.materials;
      const texNames = new Set(Object.values(man.materials).map((d) => d.tex).filter(Boolean));
      // Relief (normal map) et brillance (roughness map) : des données, pas des couleurs
      const dataTex = new Set(Object.values(man.materials).flatMap((d) => [d.normal, d.rtex]).filter(Boolean));
      for (const t of dataTex) texNames.add(t);
      for (const t of TERRAIN_TEXTURES) for (const n of [t, `sol_${t}`, `sol_${t}_n`, `sol_${t}_r`]) texNames.add(n);   // sols réalistes (blender/sol.py)
      // Textures peintes sur un modèle (soldat Hunyuan3D) : UV du glTF, pas de répétition
      const atlas = new Set(Object.values(man.materials).filter((d) => d.atlas).flatMap((d) => [d.tex, d.normal, d.rtex]));
      const loader = new THREE.TextureLoader();
      await Promise.all([...texNames].map((n) => new Promise((done) => {
        // Textures peintes par Hunyuan3D (hy_*) en JPEG : 5 à 10 fois plus légères
        const ext = n.startsWith('hy_') && !dataTex.has(n) ? 'jpg' : 'png';
        loader.load(`assets/textures/${n}.${ext}`, (t) => {
          if (atlas.has(n)) {
            t.flipY = false;
            t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
          } else {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
          }
          t.colorSpace = dataTex.has(n) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
          t.anisotropy = 4;
          this.tex[n] = t;
          done();
        }, undefined, () => done());
      })));
      for (const [name, d] of Object.entries(man.materials)) this.mats[name] = this.makeMaterial(name, d);

      const gltf = new GLTFLoader();
      let n = 0;
      await Promise.all(man.models.map(async (name) => {
        try {
          const g = await gltf.loadAsync(`assets/models/${name}.glb`);
          this.prepare(g.scene);
          this.scenes[name] = g.scene;
        } catch (e) {
          console.warn('Modèle 3D illisible :', name, e);
        }
        if (progress) progress(`Chargement des modèles 3D… ${++n} / ${man.models.length}`);
      }));
      this.ready = true;
    } catch (e) {
      console.warn('Modèles 3D non chargés (les anciens modèles sont utilisés) :', e);
    }
  },

  makeMaterial(name, d) {
    const m = new THREE.MeshStandardMaterial({
      color: d.color || '#ffffff',
      roughness: d.rough != null ? d.rough : 0.8,
      metalness: d.metal || 0,
      map: d.tex ? this.tex[d.tex] || null : null,
      normalMap: d.normal ? this.tex[d.normal] || null : null,
      roughnessMap: d.rtex ? this.tex[d.rtex] || null : null,
    });
    if (d.glow) {
      m.emissive = new THREE.Color(d.glow);
      m.emissiveIntensity = 1;
    }
    // Modèles Hunyuan3D : leur texture brille un peu d'elle-même. Sinon la lumière orange
    // de l'île les rend bruns et sombres (gris et vert virent à la boue), et les ombres
    // déjà peintes dans la texture s'ajoutent à celles du jeu. Réglée par région (setHyGlow).
    if (name.startsWith('hy_') && m.map) {
      m.emissive = new THREE.Color('#ffffff');
      m.emissiveMap = m.map;
      m.emissiveIntensity = HY_GLOW;
    }
    m.name = name;
    m.userData.tint = !!d.tint;
    return m;
  },

  // Lueur des modèles Hunyuan3D selon la lumière de la région (faible la nuit)
  setHyGlow(hemi) {
    const k = HY_GLOW * Math.min(1, hemi / ATMOSPHERE.hemiIntensity) ** 2;
    for (const [n, m] of Object.entries(this.mats)) if (n.startsWith('hy_') && m.emissiveMap) m.emissiveIntensity = k;
  },

  // Remplace les matériaux du fichier par les matériaux partagés, active les ombres.
  prepare(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => this.mats[m.name] || m;
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      o.castShadow = true;
      o.receiveShadow = true;
    });
  },

  has(name) { return !!this.scenes[name]; },

  clone(name) {
    const src = this.scenes[name];
    if (!src) return null;
    const copy = src.clone(true);
    // Personnage habillé sur un squelette : la copie doit suivre ses propres os
    let skinned = false;
    src.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
    if (!skinned) return copy;
    const pairs = new Map();          // nœud d'origine -> nœud copié
    const walk = (a, b) => {
      pairs.set(a, b);
      a.children.forEach((c, i) => walk(c, b.children[i]));
    };
    walk(src, copy);
    for (const [a, b] of pairs) {
      if (!a.isSkinnedMesh) continue;
      const bones = a.skeleton.bones.map((bone) => pairs.get(bone));
      b.bind(new THREE.Skeleton(bones, a.skeleton.boneInverses.map((m) => m.clone())), a.bindMatrix.clone());
    }
    return copy;
  },

  // colors : { jacket: '#…', skin: '#…', … } — clé = nom du matériau sans "c_" (z_ -> sans "z_")
  recolor(root, colors) {
    if (!colors) return root;
    root.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const n = o.material.name || '';
      const key = n.startsWith('c_') ? n.slice(2) : n === 'z_skin' ? 'zskin' : n.startsWith('z_') ? n.slice(2)
        : n.startsWith('zr_') ? n.slice(3) : n;   // zr_ : zombies réalistes (zr_zskin, zr_cloth…)
      if (colors[key]) {
        o.material = o.material.clone();
        o.material.color.set(colors[key]);
      }
    });
    return root;
  },

  // Pièces d'un modèle, à plat (une géométrie par matériau), pour les InstancedMesh.
  parts(name) {
    if (this.partCache[name]) return this.partCache[name];
    const src = this.scenes[name];
    if (!src) return null;
    src.updateMatrixWorld(true);
    const byMat = new Map();
    src.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      const list = byMat.get(o.material) || [];
      list.push(g.index ? g.toNonIndexed() : g);
      byMat.set(o.material, list);
    });
    const parts = [];
    for (const [material, geos] of byMat) {
      parts.push({ geometry: mergeGeometries(geos), material, tint: !!material.userData.tint });
    }
    return (this.partCache[name] = parts);
  },
};

// Textures du sol (dans l'ordre des couches du terrain, voir terrain.js)
const TERRAIN_TEXTURES = ['ash', 'deadgrass', 'forest', 'gravel', 'rock', 'snow', 'mud', 'grass', 'asphalt', 'concrete'];

// Fusionne des géométries non indexées (position, normal, uv)
function mergeGeometries(geos) {
  let count = 0;
  for (const g of geos) count += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const arr = new Float32Array(count * size);
    let off = 0;
    for (const g of geos) {
      const a = g.attributes[name];
      if (a) arr.set(a.array.subarray(0, a.count * size), off);
      off += g.attributes.position.count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  return out;
}
