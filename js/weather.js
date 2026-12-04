// ============================================================
//  Météo dynamique : temps calme, brouillard, pluie, neige.
//
//  - brouillard : on voit moins loin, les zombies aussi (sightMul) ;
//  - pluie : le bruit porte moitié moins loin (noiseMul), les
//    récupérateurs d'eau et le potager vont 3× plus vite (rainMul) ;
//  - neige : tu laisses des traces de pas, et les zombies qui
//    tombent dessus les suivent.
//  L'hôte (ou le joueur seul) tire le temps au sort et l'envoie aux
//  invités (message « weather »).
// ============================================================
const WEATHER = {
  types: {
    clear: { name: 'Temps calme', icon: '🌤️' },
    fog:   { name: 'Brouillard', icon: '🌫️', fog: 0.32, sight: 0.6, sky: '#8b8a86',
             msg: '🌫️ Le brouillard tombe : on voit mal… les zombies aussi.' },
    rain:  { name: 'Pluie', icon: '🌧️', fog: 0.7, noise: 0.5, rain: 3, sky: '#5d5f63',
             msg: '🌧️ Il pleut : le bruit porte moins loin, l’eau et le potager vont plus vite.' },
    snow:  { name: 'Neige', icon: '❄️', fog: 0.65, tracks: true, sky: '#d4d8dc', skyMix: 0.85,
             msg: '❄️ Il neige : tu laisses des traces de pas… et les zombies les suivent.' },
  },
  // chances (sur la somme) selon la région
  odds: {
    island: { clear: 4, fog: 2, rain: 3, snow: 1 },
    north:  { clear: 3, fog: 2, rain: 2, snow: 3 },
    quarry: { clear: 4, fog: 1, rain: 2, snow: 1 },
    city:   { clear: 3, fog: 3, rain: 3, snow: 1 },
  },
  minTime: 90, maxTime: 200,     // durée d'un temps (secondes)
  blend: 6,                      // secondes pour passer d'un temps à l'autre
  drops: 2600,
  track: { every: 0.55, life: 45, max: 160, follow: 6, look: 1.0 },   // traces dans la neige (cases)
};

class Weather {
  constructor(game) {
    this.game = game;
    this.type = 'clear';
    this.k = 0;                 // 0 → 1 : le temps actuel s'installe
    this.t = 60 + Math.random() * 60;
    this.tracks = [];           // { x, y, t, rot }
    this.lastTrack = null;
    this.base = { near: ATMOSPHERE.fogNear, far: ATMOSPHERE.fogFar, sky: new THREE.Color(ATMOSPHERE.sky) };

    // Pluie / neige : des points autour de la caméra
    const n = WEATHER.drops, pos = new Float32Array(n * 3);
    this.size = { x: 40, y: 22, z: 40 };
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * this.size.x;
      pos[i * 3 + 1] = Math.random() * this.size.y;
      pos[i * 3 + 2] = (Math.random() - 0.5) * this.size.z;
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // flocon rond (petite texture dessinée)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const cx = cv.getContext('2d'), grad = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = grad;
    cx.fillRect(0, 0, 32, 32);
    this.mat = new THREE.PointsMaterial({ color: '#b8c4d0', size: 0.07, transparent: true, opacity: 0, depthWrite: false,
      map: new THREE.CanvasTexture(cv) });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    game.scene.add(this.points);
    // Pluie : des traits (deux sommets par goutte, le bas suit le haut)
    const lp = new Float32Array(n * 6);
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: '#c8d4e0', transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    game.scene.add(this.rain);

    // Traces de pas
    const T = WEATHER.track;
    this.trackMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.01, 0.26),
      new THREE.MeshStandardMaterial({ color: '#6d6a66', roughness: 1, transparent: true, opacity: 0.75 }), T.max);
    this.trackMesh.count = 0;
    this.trackMesh.frustumCulled = false;
    game.scene.add(this.trackMesh);
    this.dummy = new THREE.Object3D();
  }

  get info() { return WEATHER.types[this.type]; }
  // Effets en cours (fondus pendant le changement de temps)
  mul(key, def = 1) { const v = this.info[key]; return v == null ? def : def + (v - def) * this.k; }

  // applyMood vient de régler la brume de la région : c'est la base
  onMood() {
    const f = this.game.scene.fog;
    this.base = { near: f.near, far: f.far, sky: f.color.clone() };
    this.clearTracks();
  }

  set(type, t) {
    if (!WEATHER.types[type]) return;
    const changed = type !== this.type;
    this.type = type;
    this.t = t || WEATHER.minTime;
    if (changed) {
      this.k = 0;
      const g = this.game;
      if (this.info.msg && g.state !== 'title') g.ui.toast(this.info.msg, '#c9d2dd');
      if (type !== 'snow') this.clearTracks();
    }
  }

  // Hôte ou solo : temps suivant
  roll() {
    const odds = WEATHER.odds[this.game.regionId] || WEATHER.odds.island;
    let type = 'clear';
    if (this.type === 'clear') {   // après un temps calme : tirage ; sinon on revient au calme
      const sum = Object.values(odds).reduce((a, b) => a + b, 0);
      let r = Math.random() * sum;
      for (const k in odds) { r -= odds[k]; if (r <= 0) { type = k; break; } }
    }
    const t = WEATHER.minTime + Math.random() * (WEATHER.maxTime - WEATHER.minTime);
    this.set(type, t);
    this.broadcast();
  }

  broadcast() {
    const g = this.game;
    if (g.coop && g.coop.isHost) Net.api.broadcast({ t: 'weather', w: this.type, d: Math.round(this.t) });
  }

  update(dt) {
    const g = this.game, scene = g.scene, f = scene.fog;
    if (!g.isClient && g.state !== 'title') {
      this.t -= dt;
      if (this.t <= 0) this.roll();
    }
    this.k = Math.min(1, this.k + dt / WEATHER.blend);
    const info = this.info;

    // Brume et ciel
    const fogK = this.mul('fog');
    f.near = this.base.near * (0.5 + 0.5 * fogK);
    f.far = this.base.far * fogK;
    if (info.sky) {
      const c = this.base.sky.clone().lerp(new THREE.Color(info.sky), (info.skyMix || 0.6) * this.k);
      f.color.copy(c);
      if (scene.background && scene.background.isColor) scene.background.copy(c);
    } else {
      f.color.copy(this.base.sky);
      if (scene.background && scene.background.isColor) scene.background.copy(this.base.sky);
    }
    // Effets sur le jeu
    g.noiseMul = this.mul('noise');
    g.sightMul = this.mul('sight');
    g.rainMul = this.type === 'rain' ? 1 + (info.rain - 1) * this.k : 1;

    // Pluie / neige
    const wet = this.type === 'rain' || this.type === 'snow';
    const snow = this.type === 'snow';
    this.points.visible = wet && snow && !g.inside;
    this.rain.visible = wet && !snow && !g.inside;
    if (wet && !g.inside) {
      this.mat.color.set('#f4f6f8');
      this.mat.size = 0.28;
      this.mat.opacity = 0.95 * this.k;
      this.rainMat.opacity = 0.55 * this.k;
      this.moveDrops(dt, g.rig.target, g.time, snow);
      if (!snow) this.copyRain();
    }
    this.updateTracks(dt);
  }

  moveDrops(dt, c, time, snow) {
    const a = this.geo.attributes.position.array, { x: sx, y: sy, z: sz } = this.size;
    for (let i = 0; i < a.length; i += 3) {
      if (snow) {
        a[i] += Math.sin(time * 0.8 + i) * 0.5 * dt;
        a[i + 1] -= (1.2 + (i % 7) * 0.12) * dt;
        a[i + 2] += Math.cos(time * 0.6 + i) * 0.4 * dt;
      } else {
        a[i] += 2.5 * dt;
        a[i + 1] -= (16 + (i % 5)) * dt;
      }
      const dx = a[i] - c.x, dz = a[i + 2] - c.z;
      if (dx > sx / 2) a[i] -= sx; else if (dx < -sx / 2) a[i] += sx;
      if (dz > sz / 2) a[i + 2] -= sz; else if (dz < -sz / 2) a[i + 2] += sz;
      if (a[i + 1] < c.y - 2) a[i + 1] += sy;
      else if (a[i + 1] > c.y - 2 + sy) a[i + 1] -= sy;
    }
    this.geo.attributes.position.needsUpdate = true;
  }

  // Les traits de pluie suivent les points (invisibles) : haut = point, bas = un peu plus loin
  copyRain() {
    const a = this.geo.attributes.position.array, l = this.rainGeo.attributes.position.array;
    for (let i = 0, j = 0; i < a.length; i += 3, j += 6) {
      l[j] = a[i]; l[j + 1] = a[i + 1]; l[j + 2] = a[i + 2];
      l[j + 3] = a[i] - 0.1; l[j + 4] = a[i + 1] - 0.65; l[j + 5] = a[i + 2];
    }
    this.rainGeo.attributes.position.needsUpdate = true;
  }

  // ---------- Traces dans la neige ----------
  clearTracks() {
    this.tracks.length = 0;
    this.lastTrack = null;
    this.trackMesh.count = 0;
  }

  updateTracks(dt) {
    const g = this.game, p = g.player, T = CONFIG.TILE, W = WEATHER.track;
    let dirty = false;
    // nouvelles traces (dehors, en marchant, quand il neige)
    if (this.type === 'snow' && this.k > 0.3 && g.state === 'playing' && !g.inside && p.moving
        && !(g.truck && g.truck.driving)) {
      const l = this.lastTrack;
      if (!l || Math.hypot(p.x - l.x, p.y - l.y) > W.every * T) {
        const side = this.tracks.length % 2 ? 1 : -1;
        const rot = Math.atan2(p.dir.x, p.dir.y);
        this.lastTrack = { x: p.x, y: p.y };
        this.tracks.push({ x: p.x + Math.cos(rot) * side * 4, y: p.y - Math.sin(rot) * side * 4, t: g.time, rot });
        if (this.tracks.length > W.max) this.tracks.shift();
        dirty = true;
      }
    }
    // les vieilles traces s'effacent
    while (this.tracks.length && g.time - this.tracks[0].t > W.life) { this.tracks.shift(); dirty = true; }
    if (!dirty) return;
    const map = g.world, d = this.dummy;
    this.tracks.forEach((tr, i) => {
      d.position.set(tr.x / T, map.heightAt(tr.x, tr.y) + 0.02, tr.y / T);
      d.rotation.set(0, tr.rot, 0);
      d.updateMatrix();
      this.trackMesh.setMatrixAt(i, d.matrix);
    });
    this.trackMesh.count = this.tracks.length;
    this.trackMesh.instanceMatrix.needsUpdate = true;
  }

  // Un zombie tombe sur des traces fraîches : où aller (un peu plus loin sur la piste), ou null
  trackTarget(x, y) {
    const T = CONFIG.TILE, W = WEATHER.track, list = this.tracks;
    if (!list.length) return null;
    for (let i = list.length - 1; i >= 0; i--) {
      const tr = list[i];
      if (Math.hypot(tr.x - x, tr.y - y) < W.look * T) {
        const next = list[Math.min(list.length - 1, i + W.follow)];
        return next === tr ? null : next;
      }
    }
    return null;
  }
}
