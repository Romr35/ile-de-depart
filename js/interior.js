// ============================================================
//  L'intérieur de la base : une petite map à part, avec sa propre
//  scène 3D. On y entre par la porte de la base (à partir de la
//  Cabane de tôle) et le plan grandit avec chaque amélioration.
//
//  Plans (INTERIOR_PLANS) : une ligne = une rangée de cases.
//    #  mur              o  mur avec fenêtre      .  sol
//    D  porte (sortie), toujours sur la rangée du bas
//    u  tapis (on marche dessus)
//    b  lit : dormir (PV au maximum)
//    n  lit d'infirmerie : soigne aussi l'infection
//    w  établi : ouvre l'atelier        p  table des plans : améliorer la base
//    r  radio : messages des survivants k  râtelier : tes armes y sont exposées
//    s  poêle    l  lampe    t  table et chaises    h  étagère
//    c  caisses  a  armoire  g  générateur          f  bac de culture
//  Des lettres identiques côte à côte forment un seul meuble
//  ("bb" = un lit de 2 cases). Il faut que ce soit un rectangle.
//  Les petits objets posés par terre changent d'une île à l'autre.
// ============================================================
const INTERIOR_PLANS = {
  2: [ // Cabane de tôle
    '##o###o##',
    '#bb.hh.c#',
    '#......l#',
    '#s..u..r#',
    '#w..u...#',
    '#w.....p#',
    '####D####',
  ],
  3: [ // Refuge : une chambre et un atelier
    '##o####o####',
    '#bb.#hh..tt#',
    '#...#....tt#',
    '#bb.......r#',
    '#l..#......#',
    '#####..uu..o',
    '#ww.s..uu.p#',
    '#cc.......k#',
    '#####D######',
  ],
  4: [ // Avant-poste : dortoir, salle commune, atelier
    '##o####o####o##',
    '#bb.bb.#hhh.gg#',
    '#......#......#',
    '#bb.bb.....tt.o',
    '#..l...#...tt.#',
    '####.###......#',
    '#ww....uuu...r#',
    '#cc....uuu...p#',
    '#s.l........kk#',
    '#######D#######',
  ],
  5: [ // Forteresse : dortoir, infirmerie, armurerie, grande salle
    '##o####o###o####o#',
    '#bb.bb.#nn.#hhh.g#',
    '#......#...#.....#',
    '#bb.bb.#nn.#..kk.o',
    '#l....l#..l#.....#',
    '###.####.###.....#',
    '#ff..............#',
    '#ff...uuuu...tt.r#',
    'o.....uuuu...tt.p#',
    '#ww.............a#',
    '#ww.s.cc.....cc.a#',
    '########D#########',
  ],
};

const INTERIOR = {
  origin: { x: -120, y: -120 }, // en cases : l'intérieur est rangé loin de l'île
  wallHeight: 1.7,
  wallLow: 0.2,           // murs côté caméra baissés (vue en coupe), en fraction de la hauteur
  cameraDistance: 8,
  cameraMax: 14,
  cameraPitch: 1.0,
  humanScale: 1.5,       // personnages plus grands dedans : à l'échelle des meubles et des murs
  useRange: 0.9,          // distance pour utiliser un meuble (en cases)
};

// Meubles : nom affiché et action (touche E)
const FURNITURE = {
  b: { name: 'Lit', use: 'sleep' },
  n: { name: 'Lit d’infirmerie', use: 'infirmary' },
  w: { name: 'Établi', use: 'workbench' },
  p: { name: 'Table des plans', use: 'plans' },
  r: { name: 'Radio', use: 'radio' },
  k: { name: 'Râtelier' },
  s: { name: 'Poêle' },
  l: { name: 'Lampe' },
  t: { name: 'Table' },
  h: { name: 'Étagère' },
  c: { name: 'Caisses' },
  a: { name: 'Armoire' },
  g: { name: 'Générateur' },
  f: { name: 'Bac de culture' },
  u: { name: 'Tapis', walk: true },
};

// Ce que dit la radio (un message à chaque fois)
const RADIO_MESSAGES = [
  '« … ici Victor. J’achète l’or au prix fort, passez au marché… »',
  '« … les morts-vivants n’approchent pas des feux de camp. Restez près des campements… »',
  '« … une Forteresse a son infirmerie : plus besoin du docteur pour l’infection… »',
  '« … les épaves de voitures cachent du métal. Démontez-les… »',
  '« … quelqu’un a vu des filons d’or au pied des montagnes… »',
  '« … ne sortez jamais sans munitions. Je répète : jamais… »',
  '« … *grésillements* … »',
  '« … le Refuge tient bon. Nous sommes toujours là. Fin de transmission. »',
];

const INTERIOR_COLORS = {
  wood: '#6e5338', woodDark: '#4a3a28', woodLight: '#8a6a45',
  metal: '#6d7378', metalDark: '#3d3f42', fabric: '#5d6b4a', mattress: '#8d8575',
  sheet: '#d9d2c0', glow: '#ffc27a',
};

class Interior {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0d0a08');
    this.root = null;
    this.level = 0;
    this.w = 0;
    this.h = 0;
    this.ox = INTERIOR.origin.x * CONFIG.TILE;   // coin haut-gauche (pixels)
    this.oy = INTERIOR.origin.y * CONFIG.TILE;
    this.radioIndex = 0;
    this.items = [];
    this.walls = [];
    this.flickers = [];
    this.blinkers = [];
    this.racks = [];
    this.colliders = [];   // rectangles solides en plus (coffres posés, voir chests.js)
  }

  static hasPlan(level) { return !!INTERIOR_PLANS[level]; }

  // Construit l'intérieur s'il ne correspond plus au niveau de la base.
  ensure(level) {
    if (this.level !== level && Interior.hasPlan(level)) this.build(level);
  }

  // ---------- Map logique (mêmes fonctions que World) ----------
  cell(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return '#';
    return this.grid[ty][tx];
  }

  heightAt() { return 0; }

  collidesRect(x, y, w, h) {
    const T = CONFIG.TILE;
    const x0 = Math.floor((x - this.ox) / T), x1 = Math.floor((x + w - 0.01 - this.ox) / T);
    const y0 = Math.floor((y - this.oy) / T), y1 = Math.floor((y + h - 0.01 - this.oy) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h || this.solid[ty * this.w + tx]) return true;
      }
    }
    for (const c of this.colliders) if (rectsOverlap(x, y, w, h, c.x, c.y, c.w, c.h)) return true;
    return false;
  }

  // Point d'arrivée : la case juste devant la porte (pixels)
  get entry() {
    const T = CONFIG.TILE;
    return { x: this.ox + (this.door.x + 0.5) * T, y: this.oy + (this.door.y - 0.5) * T };
  }

  // Une position (pixels) est-elle dans la zone de l'intérieur ?
  containsPx(px, py) {
    const T = CONFIG.TILE;
    return px > this.ox - 4 * T && px < this.ox + 40 * T && py > this.oy - 4 * T && py < this.oy + 40 * T;
  }

  // Même chose pour un point 3D (en cases)
  contains3(v) { return this.containsPx(v.x * CONFIG.TILE, v.z * CONFIG.TILE); }

  // Meuble utilisable le plus proche (ou null)
  nearest(px, py) {
    let best = null, bestD = INTERIOR.useRange * CONFIG.TILE;
    for (const it of this.items) {
      const r = it.rect;
      const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
      const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  nextRadioMessage() {
    const m = RADIO_MESSAGES[this.radioIndex % RADIO_MESSAGES.length];
    this.radioIndex++;
    return m;
  }

  // ---------- Construction ----------
  build(level) {
    const plan = INTERIOR_PLANS[level];
    const T = CONFIG.TILE;
    this.level = level;
    this.h = plan.length;
    this.w = plan[0].length;
    for (const row of plan) {
      if (row.length !== this.w) console.warn(`Plan de l'intérieur (niveau ${level}) : rangées de longueurs différentes`, plan);
    }
    this.grid = plan.map((row) => row.split(''));
    this.solid = new Uint8Array(this.w * this.h);
    this.items = [];
    this.walls = [];      // murs baissés quand ils cachent le joueur
    this.flickers = [];   // lumières de feu
    this.blinkers = [];   // petits voyants
    this.racks = [];

    if (this.root) {
      this.scene.remove(this.root);
      this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      if (this.floorMat) { this.floorMat.map.dispose(); this.floorMat.dispose(); }
    }
    this.root = new THREE.Group();
    this.root.position.set(INTERIOR.origin.x, 0, INTERIOR.origin.y);
    this.scene.add(this.root);

    const rnd = mulberry32((this.game.world.seed ^ (level * 7919)) >>> 0);
    this.door = null;
    for (let x = 0; x < this.w; x++) if (this.grid[this.h - 1][x] === 'D') this.door = { x, y: this.h - 1 };
    if (!this.door) throw new Error(`Plan de l'intérieur (niveau ${level}) : pas de porte "D" sur la rangée du bas`);

    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = this.grid[y][x];
        this.solid[y * this.w + x] = c === '.' || (FURNITURE[c] && FURNITURE[c].walk) ? 0 : 1;
      }
    }

    this.buildFloor(level, rnd);
    this.buildWalls(level);
    this.buildDoor();
    this.buildFurniture(rnd);
    this.buildClutter(level, rnd);
    this.buildLights();

    const d = this.door;
    this.items.push({
      use: 'exit', name: 'Porte',
      rect: { x: this.ox + d.x * T, y: this.oy + d.y * T, w: T, h: T },
    });
  }

  buildFloor(level, rnd) {
    const P = 32, W = this.w * P, H = this.h * P;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const tint = (hex, v) => {
      const n = parseInt(hex.slice(1), 16);
      const ch = (s) => clamp(((n >> s) & 255) + v, 0, 255);
      return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
    };

    if (level <= 2) {
      // Plancher en planches
      const base = '#6b5236', ph = 8;
      for (let y = 0; y < H; y += ph) {
        let x = -Math.floor(rnd() * 40);
        while (x < W) {
          const len = 28 + Math.floor(rnd() * 52);
          g.fillStyle = tint(base, Math.floor(rnd() * 24) - 12);
          g.fillRect(x, y, len, ph - 1);
          g.fillStyle = '#3b2c1e';
          g.fillRect(x + len - 1, y, 1, ph);
          x += len;
        }
        g.fillStyle = '#3b2c1e';
        g.fillRect(0, y + ph - 1, W, 1);
      }
    } else {
      // Dalles de béton fissurées
      const base = level >= 5 ? '#7c776e' : '#77716a';
      for (let ty = 0; ty < this.h; ty++) {
        for (let tx = 0; tx < this.w; tx++) {
          g.fillStyle = tint(base, Math.floor(rnd() * 16) - 8);
          g.fillRect(tx * P, ty * P, P, P);
        }
      }
      g.fillStyle = '#5c574f';
      for (let x = 0; x <= W; x += P) g.fillRect(x - 1, 0, 2, H);
      for (let y = 0; y <= H; y += P) g.fillRect(0, y - 1, W, 2);
      for (let i = 0; i < this.w * this.h * 0.25; i++) {
        g.fillStyle = 'rgba(40, 30, 20, 0.16)';
        g.beginPath();
        g.arc(rnd() * W, rnd() * H, 4 + rnd() * 12, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = 'rgba(30, 25, 20, 0.5)';
      g.lineWidth = 1;
      for (let i = 0; i < this.w * this.h * 0.08; i++) {
        let x = rnd() * W, y = rnd() * H;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 18; y += (rnd() - 0.5) * 18; g.lineTo(x, y); }
        g.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.floorMat = new THREE.MeshLambertMaterial({ map: tex });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(this.w, this.h).rotateX(-Math.PI / 2), this.floorMat);
    floor.position.set(this.w / 2, 0, this.h / 2);
    floor.receiveShadow = true;
    this.root.add(floor);
  }

  // Murs : une boîte par suite de "#" sur une rangée, une par fenêtre.
  buildWalls(level) {
    const H = INTERIOR.wallHeight;
    const side = level <= 2 ? '#686d70' : '#857f76';
    const top = '#26211d';
    const mats = [mat(side), mat(side), mat(top), mat(side), mat(side), mat(side)];
    const glow = new THREE.MeshBasicMaterial({ color: '#f0a25c' });

    const addWall = (x0, x1, y) => {
      const len = x1 - x0 + 1;
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, H, 1).translate(0, H / 2, 0), mats);
      m.position.set(x0 + len / 2, 0, y + 0.5);
      m.castShadow = true;
      m.receiveShadow = true;
      this.root.add(m);
      this.walls.push({ obj: m, x: x0 + len / 2, z: y + 0.5, pane: null });
      return m;
    };

    for (let y = 0; y < this.h; y++) {
      let x = 0;
      while (x < this.w) {
        const c = this.grid[y][x];
        if (c === '#') {
          let x1 = x;
          while (x1 + 1 < this.w && this.grid[y][x1 + 1] === '#') x1++;
          addWall(x, x1, y);
          x = x1 + 1;
        } else if (c === 'o') {
          const m = addWall(x, x, y);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.42, 1.04), glow);
          pane.position.y = H * 0.62;
          m.add(pane);
          this.walls[this.walls.length - 1].pane = pane;
          x++;
        } else x++;
      }
    }
  }

  // Porte : encadrement + lumière orangée du dehors
  buildDoor() {
    const H = INTERIOR.wallHeight, C = INTERIOR_COLORS, d = this.door;
    const g = new THREE.Group();
    g.position.set(d.x + 0.5, 0, d.y + 0.5);
    for (const sx of [-1, 1]) g.add(box(0.14, H, 1, '#3d3a36', sx * 0.43, H / 2, 0));
    g.add(box(1, H - 1.3, 1, '#3d3a36', 0, 1.3 + (H - 1.3) / 2, 0));
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 1.3),
      new THREE.MeshBasicMaterial({ color: '#f2a65e', side: THREE.DoubleSide }));
    outside.position.set(0, 0.65, 0.1);
    g.add(outside);
    // Battant ouvert vers l'intérieur, presque contre le mur
    const leaf = new THREE.Group();
    leaf.position.set(-0.36, 0, -0.53);
    leaf.rotation.y = 2.7;
    leaf.add(box(0.72, 1.25, 0.05, C.metal, 0.36, 0.63, 0));
    leaf.add(box(0.08, 0.05, 0.08, C.metalDark, 0.62, 0.62, 0.05));
    g.add(leaf);
    // Flaque de lumière sur le sol
    const spill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 1.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffb46b', transparent: true, opacity: 0.22, depthWrite: false }),
    );
    spill.position.set(0, 0.012, -1.15);
    g.add(spill);
    const light = new THREE.PointLight('#ff9e50', 3, 6, 1.4);
    light.position.set(0, 1.1, 0.2);
    g.add(light);
    this.root.add(g);
    this.walls.push({ obj: g, x: d.x + 0.5, z: d.y + 0.5, pane: null });
  }

  // Regroupe les lettres identiques en meubles, puis construit chaque meuble.
  buildFurniture(rnd) {
    const T = CONFIG.TILE;
    const seen = new Uint8Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = this.grid[y][x];
        if (!FURNITURE[c] || seen[y * this.w + x]) continue;
        // Remplissage : toutes les cases voisines avec la même lettre
        let x0 = x, x1 = x, y0 = y, y1 = y, count = 0;
        const stack = [[x, y]];
        seen[y * this.w + x] = 1;
        while (stack.length) {
          const [cx, cy] = stack.pop();
          count++;
          x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
          for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
            if (this.cell(nx, ny) === c && !seen[ny * this.w + nx]) {
              seen[ny * this.w + nx] = 1;
              stack.push([nx, ny]);
            }
          }
        }
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
        if (count !== bw * bh) console.warn(`Meuble "${c}" qui n'est pas un rectangle en (${x}, ${y})`);

        const angle = this.facing(x0, y0, x1, y1);
        const turned = Math.abs(Math.sin(angle)) > 0.5;
        const lw = turned ? bh : bw, ld = turned ? bw : bh;   // taille dans le repère du meuble
        const g = new THREE.Group();
        g.position.set(x0 + bw / 2, 0, y0 + bh / 2);
        g.rotation.y = angle;
        const piece = { type: c, x0, y0, bw, bh };
        FURNITURE_MODELS[c].call(this, g, lw, ld, rnd, piece);
        this.root.add(g);

        const f = FURNITURE[c];
        if (f.use) {
          this.items.push({
            use: f.use, name: f.name,
            rect: { x: this.ox + x0 * T, y: this.oy + y0 * T, w: bw * T, h: bh * T },
          });
        }
      }
    }
  }

  // Orientation d'un meuble : dos au mur le plus proche (0 = tourné vers le bas de la map).
  facing(x0, y0, x1, y1) {
    const wall = (x, y) => '#oD'.includes(this.cell(x, y));
    let n = 0, s = 0, e = 0, w = 0;
    for (let x = x0; x <= x1; x++) { if (wall(x, y0 - 1)) n++; if (wall(x, y1 + 1)) s++; }
    for (let y = y0; y <= y1; y++) { if (wall(x0 - 1, y)) w++; if (wall(x1 + 1, y)) e++; }
    const best = Math.max(n, s, e, w);
    if (best === 0 || n === best) return 0;
    if (w === best) return Math.PI / 2;
    if (e === best) return -Math.PI / 2;
    return Math.PI;
  }

  // Petits objets par terre (différents selon l'île)
  buildClutter(level, rnd) {
    const d = this.door;
    const free = [];
    for (let y = 1; y < this.h - 1; y++) {
      for (let x = 1; x < this.w - 1; x++) {
        if (this.grid[y][x] !== '.') continue;
        if (x === d.x && y >= d.y - 2) continue;   // passage devant la porte
        free.push([x, y]);
      }
    }
    const kinds = ['can', 'can', 'bottle', 'paper', 'bucket', 'tire', 'books'];
    const count = Math.min(free.length, 3 + level * 2);
    for (let i = 0; i < count; i++) {
      const k = Math.floor(rnd() * free.length);
      const [x, y] = free.splice(k, 1)[0];
      const g = new THREE.Group();
      g.position.set(x + 0.2 + rnd() * 0.6, 0, y + 0.2 + rnd() * 0.6);
      g.rotation.y = rnd() * Math.PI * 2;
      const kind = kinds[Math.floor(rnd() * kinds.length)];
      if (kind === 'can') {
        const lying = rnd() < 0.5;
        const m = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 8), mat('#9aa0a6'), 0, lying ? 0.06 : 0.07, 0);
        if (lying) m.rotation.z = Math.PI / 2;
        g.add(m);
      } else if (kind === 'bottle') {
        g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.22, 8), mat('#3f6b3a'), 0, 0.11, 0));
        g.add(mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.08, 6), mat('#3f6b3a'), 0, 0.26, 0));
      } else if (kind === 'paper') {
        g.add(box(0.26, 0.01, 0.2, '#d8d0bc', 0, 0.006, 0));
        g.add(box(0.2, 0.01, 0.16, '#c9bfa8', 0.08, 0.012, 0.06));
      } else if (kind === 'bucket') {
        g.add(mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.26, 10), mat('#5d6b6f'), 0, 0.13, 0));
      } else if (kind === 'tire') {
        g.add(mesh(new THREE.TorusGeometry(0.2, 0.08, 6, 12).rotateX(Math.PI / 2), mat('#2a2724'), 0, 0.08, 0));
      } else {
        for (let b = 0; b < 3; b++) {
          g.add(box(0.24, 0.05, 0.17, ['#7a2f25', '#3e4a6b', '#6b5a2a'][b], 0, 0.025 + b * 0.05, 0));
          g.children[g.children.length - 1].rotation.y = (rnd() - 0.5) * 0.6;
        }
      }
      this.root.add(g);
    }
  }

  buildLights() {
    this.root.add(new THREE.HemisphereLight('#ffd9ae', '#3a2a20', 0.85));
    const key = new THREE.DirectionalLight('#ffe2bd', 1.1);
    key.position.set(this.w * 0.5 + 4, 12, this.h * 0.5 + 6);
    key.target.position.set(this.w * 0.5, 0, this.h * 0.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const r = Math.max(this.w, this.h) * 0.75;
    Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 40 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.root.add(key, key.target);

    // Ampoules au plafond, une par zone de 6 cases environ
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffe6b0' });
    const nx = Math.max(1, Math.round(this.w / 6)), nz = Math.max(1, Math.round(this.h / 6));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = Math.floor(((i + 0.5) * this.w) / nx), z = Math.floor(((j + 0.5) * this.h) / nz);
        if (this.cell(x, z) === '#') continue;
        const light = new THREE.PointLight('#ffd19a', 3.5, 9, 1.3);
        light.position.set(x + 0.5, 2.3, z + 0.5);
        this.root.add(light);
        this.root.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), bulbMat, x + 0.5, 2.3, z + 0.5));
      }
    }
  }

  // Expose les armes qu'on a sur soi sur les râteliers.
  refreshRack(gear) {
    const ids = [...gear.owned].filter((id) => GEAR[id] && (GEAR[id].slot === 'melee' || GEAR[id].slot === 'gun'));
    for (const rack of this.racks) {
      rack.group.clear();
      const n = Math.min(ids.length, Math.floor(rack.width / 0.28));
      for (let i = 0; i < n; i++) {
        const id = ids[i];
        const m = buildHeldModel(id);
        m.position.set(-rack.width / 2 + (i + 0.5) * (rack.width / n), 0.22, 0);
        const gun = GEAR[id].slot === 'gun', glb = Models.has(id);
        m.rotation.set(gun ? Math.PI : glb ? -Math.PI / 2 : 0, 0, 0.12);   // canon / lame vers le haut
        m.scale.setScalar(glb ? 1 : 1.5);
        m.traverse((o) => { o.castShadow = true; });
        rack.group.add(m);
      }
    }
  }

  // ---------- Chaque image ----------
  // focus = position 3D du joueur, cam = position de la caméra
  update(dt, time, focus, cam) {
    if (!this.root) return;
    const ox = INTERIOR.origin.x, oz = INTERIOR.origin.y;
    let vx = cam.x - focus.x, vz = cam.z - focus.z;
    const len = Math.hypot(vx, vz) || 1;
    vx /= len; vz /= len;
    const k = 1 - Math.exp(-10 * dt);
    for (const w of this.walls) {
      // Mur entre la caméra et le joueur : on le baisse
      const proj = (w.x + ox - focus.x) * vx + (w.z + oz - focus.z) * vz;
      const target = proj > 0.35 ? INTERIOR.wallLow : 1;
      w.obj.scale.y += (target - w.obj.scale.y) * k;
      if (w.pane) w.pane.visible = w.obj.scale.y > 0.7;
    }
    for (const f of this.flickers) {
      f.light.intensity = f.base * (1 + Math.sin(time * 17 + f.seed) * 0.12 + Math.sin(time * 5.3 + f.seed) * 0.08);
      if (f.flame) f.flame.scale.y = 1 + Math.sin(time * 21 + f.seed) * 0.15;
    }
    for (const b of this.blinkers) b.visible = Math.sin(time * b.userData.speed + b.userData.seed) > 0;
  }
}

// ------------------------------------------------------------
//  Modèles 3D des meubles. Repère du meuble : centre au sol,
//  w = largeur (x), d = profondeur (z), l'avant regarde +z
//  (le dos est contre le mur).
// ------------------------------------------------------------
const FURNITURE_MODELS = {
  // Lit (le long du côté le plus long)
  b(g, w, d) {
    const C = INTERIOR_COLORS;
    const inner = new THREE.Group();
    const along = w >= d, L = along ? w : d, S = along ? d : w;
    if (!along) inner.rotation.y = Math.PI / 2;
    inner.add(box(L - 0.12, 0.22, S - 0.2, C.woodDark, 0, 0.11, 0));
    inner.add(box(L - 0.2, 0.12, S - 0.28, C.mattress, 0, 0.28, 0));
    inner.add(box(0.3, 0.08, S - 0.4, C.sheet, -L / 2 + 0.3, 0.38, 0));
    inner.add(box(L * 0.58, 0.06, S - 0.22, C.fabric, L * 0.13, 0.36, 0));
    inner.add(box(0.06, 0.45, S - 0.2, C.woodDark, -L / 2 + 0.09, 0.22, 0));
    g.add(inner);
  },

  // Lit d'infirmerie (métal blanc, perfusion)
  n(g, w, d) {
    const inner = new THREE.Group();
    const along = w >= d, L = along ? w : d, S = along ? d : w;
    if (!along) inner.rotation.y = Math.PI / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) inner.add(box(0.05, 0.32, 0.05, '#b9c2c7', sx * (L / 2 - 0.12), 0.16, sz * (S / 2 - 0.14)));
    }
    inner.add(box(L - 0.2, 0.06, S - 0.24, '#9aa3a8', 0, 0.32, 0));
    inner.add(box(L - 0.26, 0.1, S - 0.3, '#e6e9ea', 0, 0.4, 0));
    inner.add(box(0.28, 0.07, S - 0.42, '#ffffff', -L / 2 + 0.3, 0.48, 0));
    inner.add(box(L * 0.55, 0.05, S - 0.26, '#6b8fae', L * 0.12, 0.47, 0));
    inner.add(box(0.05, 0.55, S - 0.24, '#b9c2c7', -L / 2 + 0.1, 0.45, 0));
    // Perfusion
    inner.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 6), mat('#c9d0d4'), -L / 2 + 0.25, 0.65, S / 2 - 0.05));
    inner.add(box(0.12, 0.18, 0.05, '#bfe3ff', -L / 2 + 0.25, 1.2, S / 2 - 0.05));
    // Croix rouge sur la tête de lit
    inner.add(box(0.03, 0.2, 0.06, '#c0392b', -L / 2 + 0.06, 0.55, 0));
    inner.add(box(0.03, 0.06, 0.2, '#c0392b', -L / 2 + 0.06, 0.55, 0));
    g.add(inner);
  },

  // Établi avec panneau à outils
  w(g, w, d) {
    const C = INTERIOR_COLORS;
    const top = 0.62;
    g.add(box(w - 0.08, 0.07, d - 0.25, C.wood, 0, top, 0.02));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) g.add(box(0.07, top, 0.07, C.woodDark, sx * (w / 2 - 0.1), top / 2, sz * (d / 2 - 0.2) + 0.02));
    }
    g.add(box(w - 0.2, 0.04, d - 0.35, C.woodDark, 0, 0.18, 0.02));
    g.add(box(w - 0.1, 0.75, 0.05, '#5e4a34', 0, 1.05, -d / 2 + 0.08));
    // Outils accrochés
    g.add(box(0.05, 0.3, 0.03, '#8a8f93', -w / 2 + 0.25, 1.1, -d / 2 + 0.12));
    g.add(box(0.2, 0.05, 0.03, '#8a8f93', -w / 2 + 0.25, 1.25, -d / 2 + 0.12));
    g.add(box(0.32, 0.12, 0.02, '#b0b4b8', 0, 1.15, -d / 2 + 0.12));
    g.add(box(0.04, 0.26, 0.03, '#5e4630', w / 2 - 0.3, 1.05, -d / 2 + 0.12));
    g.add(box(0.14, 0.06, 0.04, '#55595c', w / 2 - 0.3, 1.2, -d / 2 + 0.12));
    // Étau, pièces, boîte à outils
    g.add(box(0.18, 0.12, 0.14, '#3d5a7a', w / 2 - 0.22, top + 0.1, 0.1));
    g.add(box(0.3, 0.12, 0.16, '#a8432a', -w / 2 + 0.3, top + 0.1, 0.05));
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), mat('#7d8186'), 0, top + 0.06, 0.12));
  },

  // Table des plans (plans de la base + maquette)
  p(g, w, d) {
    const C = INTERIOR_COLORS;
    const top = 0.66;
    g.add(box(w - 0.12, 0.06, d - 0.18, C.woodLight, 0, top, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) g.add(box(0.06, top, 0.06, C.woodDark, sx * (w / 2 - 0.12), top / 2, sz * (d / 2 - 0.15)));
    }
    g.add(box(w - 0.3, 0.012, d - 0.34, '#2f5f9e', 0, top + 0.036, 0));
    for (let i = 0; i < 3; i++) g.add(box(w - 0.42, 0.014, 0.012, '#cfe3ff', 0, top + 0.04, -0.15 + i * 0.15));
    g.add(box(0.012, 0.014, d - 0.46, '#cfe3ff', -0.1, top + 0.04, 0));
    // Maquette de la base
    g.add(box(0.2, 0.1, 0.16, '#8f8b84', 0.12, top + 0.09, -0.05));
    g.add(box(0.24, 0.02, 0.2, '#6f6b65', 0.12, top + 0.15, -0.05));
    // Lampe de bureau
    g.add(box(0.03, 0.3, 0.03, '#3a3630', -w / 2 + 0.2, top + 0.15, -d / 2 + 0.2));
    g.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff0c8' }), -w / 2 + 0.2, top + 0.3, -d / 2 + 0.25));
    const light = new THREE.PointLight('#ffe0a8', 1.2, 2.5, 1.5);
    light.position.set(-w / 2 + 0.2, top + 0.35, -d / 2 + 0.3);
    g.add(light);
  },

  // Radio sur une caisse, voyant qui clignote
  r(g, w, d) {
    g.add(box(w - 0.35, 0.5, d - 0.4, '#5a4632', 0, 0.25, 0));
    g.add(box(0.44, 0.25, 0.24, '#3a3f35', 0, 0.62, 0));
    g.add(box(0.36, 0.14, 0.02, '#23261f', -0.02, 0.62, 0.125));
    const dial = box(0.08, 0.08, 0.02, '#7dff8a', 0.15, 0.62, 0.13);
    dial.material = new THREE.MeshBasicMaterial({ color: '#7dff8a' });
    dial.userData = { speed: 3, seed: 1 };
    this.blinkers.push(dial);
    g.add(dial);
    g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.6, 4), mat('#aab1b7'), 0.18, 1.0, -0.05));
  },

  // Râtelier : tes armes fabriquées y sont accrochées (voir refreshRack)
  k(g, w, d) {
    const C = INTERIOR_COLORS;
    g.add(box(w - 0.1, 1.2, 0.06, '#5e4a34', 0, 0.7, -d / 2 + 0.1));
    g.add(box(w - 0.1, 0.12, 0.3, C.woodDark, 0, 0.06, -d / 2 + 0.22));
    for (const y of [0.45, 1.1]) g.add(box(w - 0.12, 0.05, 0.08, C.metalDark, 0, y, -d / 2 + 0.17));
    const weapons = new THREE.Group();
    weapons.position.set(0, 0, -d / 2 + 0.24);
    g.add(weapons);
    this.racks.push({ group: weapons, width: w - 0.3 });
    if (this.game.gear) this.refreshRack(this.game.gear);
  },

  // Poêle à bois avec son tuyau
  s(g, w, d, rnd) {
    g.add(mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.62, 12), mat('#3a3430'), 0, 0.31, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 8), mat('#4a4440'), 0, 1.55, -0.05));
    const flame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.02).translate(0, 0.07, 0), new THREE.MeshBasicMaterial({ color: '#ff8a2a' }));
    flame.position.set(0, 0.22, 0.29);
    g.add(flame);
    const light = new THREE.PointLight('#ff8a3a', 2.4, 5, 1.4);
    light.position.set(0, 0.45, 0.45);
    g.add(light);
    this.flickers.push({ light, flame, base: 2.4, seed: rnd() * 10 });
    // Petit tas de bûches
    for (let i = 0; i < 3; i++) {
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.36, 6).rotateZ(Math.PI / 2), mat('#5e4630'), 0.38, 0.05 + (i === 2 ? 0.09 : 0), 0.12 - (i % 2) * 0.11 - (i === 2 ? 0.05 : 0)));
    }
  },

  // Lampe sur pied
  l(g) {
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.04, 10), mat('#2e2a26'), 0, 0.02, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.25, 6), mat('#3a3630'), 0, 0.64, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.1, 0.22, 0.22, 10, 1, true), mat('#b0763a', { side: THREE.DoubleSide }), 0, 1.3, 0));
    g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff0c8' }), 0, 1.22, 0));
    const light = new THREE.PointLight('#ffc98a', 3.5, 7, 1.4);
    light.position.set(0, 1.15, 0);
    g.add(light);
  },

  // Table et chaises
  t(g, w, d) {
    const C = INTERIOR_COLORS;
    const tw = Math.max(0.7, w - 0.7), td = Math.max(0.6, d - 0.7), top = 0.6;
    g.add(box(tw, 0.06, td, C.wood, 0, top, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) g.add(box(0.06, top, 0.06, C.woodDark, sx * (tw / 2 - 0.08), top / 2, sz * (td / 2 - 0.08)));
    }
    const chair = (x, z, rot) => {
      const c = new THREE.Group();
      c.position.set(x, 0, z);
      c.rotation.y = rot;
      c.add(box(0.3, 0.05, 0.3, C.woodLight, 0, 0.36, 0));
      c.add(box(0.26, 0.34, 0.26, C.woodDark, 0, 0.17, 0));
      c.add(box(0.3, 0.36, 0.05, C.woodLight, 0, 0.56, -0.13));
      g.add(c);
    };
    if (w >= 2) { chair(-tw / 2 - 0.12, 0, Math.PI / 2); chair(tw / 2 + 0.12, 0, -Math.PI / 2); }
    if (d >= 2) { chair(0, -td / 2 - 0.12, 0); chair(0, td / 2 + 0.12, Math.PI); }
    // Gobelets et bougie
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.1, 8), mat('#8a8f93'), 0.2, top + 0.08, 0.1));
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.1, 8), mat('#6b4a2e'), -0.15, top + 0.08, -0.12));
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6), mat('#e8dcc0'), 0, top + 0.09, 0));
    g.add(mesh(new THREE.SphereGeometry(0.025, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffb347' }), 0, top + 0.17, 0));
  },

  // Étagère avec des conserves
  h(g, w, d, rnd) {
    const C = INTERIOR_COLORS;
    const z = -d / 2 + 0.24;
    for (const sx of [-1, 1]) g.add(box(0.05, 1.5, 0.4, C.woodDark, sx * (w / 2 - 0.08), 0.75, z));
    const colors = ['#9aa0a6', '#b5652b', '#3f6b3a', '#c9a227', '#7a2f25', '#d8d0bc'];
    for (const y of [0.08, 0.5, 0.92, 1.34]) {
      g.add(box(w - 0.12, 0.04, 0.4, C.wood, 0, y, z));
      if (y > 1.3) continue;
      let x = -w / 2 + 0.2;
      while (x < w / 2 - 0.2) {
        if (rnd() < 0.75) {
          const c = colors[Math.floor(rnd() * colors.length)];
          if (rnd() < 0.6) g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 8), mat(c), x, y + 0.085, z + (rnd() - 0.5) * 0.15));
          else g.add(box(0.14, 0.18, 0.12, c, x, y + 0.11, z));
        }
        x += 0.14 + rnd() * 0.08;
      }
    }
  },

  // Caisses empilées
  c(g, w, d, rnd) {
    for (let i = 0; i < Math.round(w * d * 1.5); i++) {
      const s = 0.38 + rnd() * 0.18;
      const x = (rnd() - 0.5) * (w - s - 0.1), z = (rnd() - 0.5) * (d - s - 0.1);
      const metal = rnd() < 0.3;
      const y = i >= w * d ? s * 1.5 : s / 2;
      const m = box(s, s, s, metal ? '#4f5a4a' : '#7a5f3e', x, y, z);
      m.rotation.y = (rnd() - 0.5) * 0.4;
      g.add(m);
      if (!metal) m.add(box(s + 0.01, 0.05, s + 0.01, '#5a4630', 0, 0, 0));
    }
  },

  // Armoire
  a(g, w, d) {
    const C = INTERIOR_COLORS;
    const dd = Math.min(0.6, d - 0.3), z = -d / 2 + dd / 2 + 0.06;
    g.add(box(w - 0.15, 1.6, dd, C.woodDark, 0, 0.8, z));
    g.add(box(0.02, 1.4, 0.02, '#2e241a', 0, 0.82, z + dd / 2 + 0.005));
    for (const sx of [-1, 1]) g.add(box(0.04, 0.12, 0.04, '#c9a94a', sx * 0.08, 0.85, z + dd / 2 + 0.02));
  },

  // Générateur (voyant rouge)
  g(g, w, d) {
    g.add(box(w - 0.25, 0.5, d - 0.4, '#8a7a2a', 0, 0.3, 0));
    g.add(box(w - 0.15, 0.06, d - 0.3, '#3d3f42', 0, 0.03, 0));
    g.add(box(w - 0.3, 0.06, d - 0.45, '#3d3f42', 0, 0.58, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), mat('#4a4440'), w / 2 - 0.25, 0.8, -0.1));
    g.add(box(0.18, 0.22, 0.12, '#b03a2e', -w / 2 + 0.2, 0.11, d / 2 - 0.12));   // bidon d'essence
    const led = box(0.05, 0.05, 0.02, '#ff3b30', 0.1, 0.42, d / 2 - 0.19);
    led.material = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
    led.userData = { speed: 5, seed: 2 };
    this.blinkers.push(led);
    g.add(led);
  },

  // Bac de culture : les dernières plantes saines
  f(g, w, d, rnd) {
    g.add(box(w - 0.15, 0.35, d - 0.15, '#5a4632', 0, 0.175, 0));
    g.add(box(w - 0.25, 0.02, d - 0.25, '#3b2a1c', 0, 0.36, 0));
    const greens = ['#5d8a3a', '#7aa84a', '#4b7a34'];
    for (let i = 0; i < Math.round(w * d * 3); i++) {
      const h = 0.15 + rnd() * 0.3;
      const x = (rnd() - 0.5) * (w - 0.4), z = (rnd() - 0.5) * (d - 0.4);
      g.add(mesh(new THREE.ConeGeometry(0.07 + rnd() * 0.05, h, 5), mat(greens[Math.floor(rnd() * 3)]), x, 0.37 + h / 2, z));
    }
    // Lampe de culture
    for (const sx of [-1, 1]) g.add(box(0.04, 1.1, 0.04, '#3d3f42', sx * (w / 2 - 0.15), 0.55, 0));
    g.add(mesh(new THREE.BoxGeometry(w - 0.3, 0.04, 0.12), new THREE.MeshBasicMaterial({ color: '#e7b6ff' }), 0, 1.08, 0));
    const light = new THREE.PointLight('#e2a8ff', 1.5, 3, 1.5);
    light.position.set(0, 0.95, 0);
    g.add(light);
  },

  // Tapis
  u(g, w, d, rnd) {
    const colors = ['#7a2f25', '#3e4a6b', '#6b5a2a'];
    const c = colors[Math.floor(rnd() * colors.length)];
    const outer = box(w - 0.1, 0.02, d - 0.1, c, 0, 0.011, 0);
    outer.castShadow = false;
    g.add(outer);
    const inner = box(w - 0.4, 0.022, d - 0.4, '#c9a86a', 0, 0.012, 0);
    inner.castShadow = false;
    g.add(inner);
    const core = box(w - 0.55, 0.024, d - 0.55, c, 0, 0.013, 0);
    core.castShadow = false;
    g.add(core);
  },
};
