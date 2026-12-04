// ============================================================
//  Choix de l'emplacement de la base, au début d'une nouvelle partie.
//
//  Vue de haut sur l'île : la base « fantôme » suit la souris
//  (verte = possible, rouge = impossible). Clic pour choisir,
//  puis « Construire ici » (ou Entrée / E).
//  Le jeu se recharge alors avec la base à cet endroit : la zone
//  est dégagée et le ponton du bateau est placé au plus près.
//  L'emplacement est gardé dans la sauvegarde (save.base) et
//  envoyé aux invités en coop (message welcome).
// ============================================================
const BASE_PICK = {
  key: 'base-pick',     // sessionStorage : emplacement choisi, lu au rechargement
  npcGap: 6,            // cases libres en plus entre la zone de la base et un campement
  maxMountain: 0.25,    // part de montagne tolérée dans la zone dégagée
};

// Problème qui empêche de poser la base sur la case (tx, ty), ou '' si c'est possible.
function baseSpotProblem(world, npcSpots, tx, ty) {
  const R = CONFIG.BASE_CLEAR_RADIUS;
  if (!world.inBounds(tx - R - 2, ty - R - 2) || !world.inBounds(tx + R + 2, ty + R + 2)) return 'Trop près du bord de la carte';
  let water = 0, mountain = 0, n = 0;
  for (let y = ty - R; y <= ty + R; y++) {
    for (let x = tx - R; x <= tx + R; x++) {
      if (Math.hypot(x - tx, y - ty) > R) continue;
      const t = world.getTile(x, y);
      n++;
      if (t === TILE.WATER || t === TILE.DEEP_WATER) water++;
      else if (t === TILE.MOUNTAIN) mountain++;
    }
  }
  if (water) return 'Trop près de l’eau';
  if (world.getTile(tx, ty) === TILE.MOUNTAIN || mountain > n * BASE_PICK.maxMountain) return 'Trop de montagne ici';
  for (let k = 0; k < npcSpots.length; k++) {
    const s = npcSpots[k];
    if (Math.hypot(s.tx - tx, s.ty - ty) < R + BASE_PICK.npcGap) return `Trop près du campement de ${NPCS[k].name}`;
  }
  return '';
}

// Emplacement choisi juste avant le rechargement (ou null). Il n'est lu qu'une fois.
function takeBasePick() {
  const raw = sessionStorage.getItem(BASE_PICK.key);
  sessionStorage.removeItem(BASE_PICK.key);
  try {
    const p = JSON.parse(raw || 'null');
    return p && Number.isInteger(p.tx) && Number.isInteger(p.ty) ? p : null;
  } catch (e) {
    return null;
  }
}

class BasePicker {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.el = document.getElementById('base-pick');
    this.msgEl = this.el.querySelector('.bp-msg');
    this.okBtn = this.el.querySelector('[data-pick="ok"]');
    this.focus = new THREE.Vector3();
    this.spot = null;          // { tx, ty, problem }
    this.locked = false;       // emplacement cliqué, en attente de confirmation
    this.thenHost = false;     // « Héberger » cliqué avant d'avoir une base
    this.ray = new THREE.Raycaster();
    this.ghost = null;

    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !this.active) return;
      b.blur();
      Sound.play('click');
      if (b.dataset.pick === 'ok') this.confirm();
      else if (b.dataset.pick === 'center') this.goCenter();
      else if (b.dataset.pick === 'back') this.cancel();
    });

    // Clic sur la mini-carte : la vue va à cet endroit
    game.ui.minimap.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      const mm = game.ui.minimap, r = mm.getBoundingClientRect();
      const pad = (r.width - mm.width) / 2, s = CONFIG.MINIMAP_SCALE;
      const cx = (e.clientX - r.left - pad) * mm.width / (r.width - 2 * pad);
      const cy = (e.clientY - r.top - pad) * mm.height / (r.height - 2 * pad);
      this.focus.x = clamp(cx / s, 0, game.world.w);
      this.focus.z = clamp(cy / s, 0, game.world.h);
      this.locked = false;
      this.render();
    });
  }

  // ---------- Début / fin ----------
  start(thenHost = false) {
    const g = this.game, rig = g.rig;
    this.active = true;
    this.thenHost = thenHost;
    this.locked = false;
    g.state = 'choosing';
    g.menu.hideAll();
    g.ui.setInGame(false);
    this.el.classList.remove('hidden');
    g.ui.minimap.classList.remove('hidden');
    g.ui.minimap.classList.add('pick-click');
    g.player.model.visible = false;
    if (!this.ghost) this.ghost = this.buildGhost();
    g.scene.add(this.ghost.group);
    this.focus.set(g.world.w / 2, 0, g.world.h / 2);
    rig.maxDistance = 60;
    rig.distance = 34;
    rig.pitch = 1.05;
    rig.yaw = 0;
    rig.snap(this.focusPoint(), g.world);
    this.setSpot(Math.floor(g.world.w / 2), Math.floor(g.world.h / 2));
    this.render();
  }

  stop() {
    const g = this.game;
    this.active = false;
    this.el.classList.add('hidden');
    g.ui.minimap.classList.remove('pick-click');
    g.ui.minimap.classList.add('hidden');
    g.player.model.visible = true;
    if (this.ghost) this.ghost.group.removeFromParent();
    g.rig.maxDistance = null;
  }

  cancel() {
    this.stop();
    this.game.enterTitle();
  }

  goCenter() {
    const w = this.game.world;
    this.focus.x = w.w / 2;
    this.focus.z = w.h / 2;
    this.setSpot(Math.floor(w.w / 2), Math.floor(w.h / 2));
    this.locked = !this.spot.problem;
    this.render();
  }

  // On recharge le jeu avec la base à cet endroit (le monde est recréé autour d'elle).
  confirm() {
    const g = this.game, s = this.spot;
    if (!this.locked || !s || s.problem) return;
    this.active = false;
    Sound.play('upgrade');
    g.ui.fade(true, 0.5);
    sessionStorage.setItem(BASE_PICK.key, JSON.stringify({ seed: g.world.seed, tx: s.tx, ty: s.ty, host: this.thenHost }));
    sessionStorage.setItem('autostart', '1');
    g.skipSave = true;
    setTimeout(() => location.reload(), 550);
  }

  // ---------- Chaque image ----------
  update(dt) {
    if (!this.active) return;
    const g = this.game, input = g.input, rig = g.rig, w = g.world;

    // Déplacer la vue : ZQSD / flèches (le sens suit la rotation de la caméra)
    let up = 0, right = 0;
    if (input.isDown('KeyW', 'ArrowUp')) up += 1;
    if (input.isDown('KeyS', 'ArrowDown')) up -= 1;
    if (input.isDown('KeyD', 'ArrowRight')) right += 1;
    if (input.isDown('KeyA', 'ArrowLeft')) right -= 1;
    if (up || right) {
      const f = rig.forward, r = rig.right, sp = rig.distance * 0.9 * dt;
      this.focus.x = clamp(this.focus.x + (f.x * up + r.x * right) * sp, 0, w.w);
      this.focus.z = clamp(this.focus.z + (f.y * up + r.y * right) * sp, 0, w.h);
    }
    // Molette : zoom (même quand elle sert aussi à la barre d'objets)
    if (input.scroll) rig.distance = clamp(rig.distance * (1 + input.scroll * 0.001), CONFIG.CAMERA_MIN, rig.maxDistance);
    rig.update(dt, this.focusPoint(), input, w);   // glisser : tourner la vue

    const hit = this.groundAt(input.mouseX, input.mouseY);
    if (input.leftClicks && hit) {
      this.setSpot(Math.floor(hit.x), Math.floor(hit.z));
      if (this.spot.problem) { this.locked = false; Sound.play('deny'); }
      else { this.locked = true; Sound.play('click'); }
      this.render();
    } else if (!this.locked && hit) {
      const tx = Math.floor(hit.x), ty = Math.floor(hit.z);
      if (!this.spot || tx !== this.spot.tx || ty !== this.spot.ty) { this.setSpot(tx, ty); this.render(); }
    }
    if (this.locked && input.wasPressed('Enter', 'NumpadEnter', 'KeyE')) this.confirm();

    // Animation du fantôme
    if (this.ghost) {
      const k = this.locked ? 1 : 0.75 + Math.sin(g.time * 4) * 0.15;
      this.ghost.disc.material.opacity = 0.22 * k;
      this.ghost.ring.material.opacity = 0.9 * k;
    }
    this.drawMap();
  }

  focusPoint() {
    const T = CONFIG.TILE;
    return new THREE.Vector3(this.focus.x, Math.max(0, this.game.world.heightAt(this.focus.x * T, this.focus.z * T)), this.focus.z);
  }

  // Point du sol sous la souris (coordonnées 3D, 1 unité = 1 case), ou null
  groundAt(mx, my) {
    if (mx == null) return null;
    const g = this.game, T = CONFIG.TILE, w = g.world;
    this.ray.setFromCamera(new THREE.Vector2((mx / window.innerWidth) * 2 - 1, -(my / window.innerHeight) * 2 + 1), g.rig.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    const below = (t) => o.y + d.y * t <= Math.max(0, w.heightAt((o.x + d.x * t) * T, (o.z + d.z * t) * T));
    let a = 0, b = -1;
    for (let t = 0.5; t < 300; t += 0.5) { if (below(t)) { b = t; break; } a = t; }
    if (b < 0) return null;
    for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; }
    const x = o.x + d.x * b, z = o.z + d.z * b;
    if (x < 0 || z < 0 || x >= w.w || z >= w.h) return null;
    return { x, z };
  }

  setSpot(tx, ty) {
    const g = this.game, T = CONFIG.TILE;
    this.spot = { tx, ty, problem: baseSpotProblem(g.world, g.npcSpots, tx, ty) };
    if (!this.ghost) return;
    const x = (tx + 0.5) * T, y = (ty + 0.5) * T;
    this.ghost.group.position.set(x / T, Math.max(0, g.world.heightAt(x, y)) + 0.05, y / T);
    const color = this.spot.problem ? '#ff5a4a' : '#6dff7a';
    this.ghost.ring.material.color.set(color);
    this.ghost.disc.material.color.set(color);
    this.ghost.house.visible = !this.spot.problem;
  }

  // ---------- Affichage ----------
  buildGhost() {
    const R = CONFIG.BASE_CLEAR_RADIUS;
    const group = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false }),
    );
    disc.position.y = 0.25;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(R - 0.18, R, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }),
    );
    ring.position.y = 0.3;
    disc.renderOrder = ring.renderOrder = 5;
    // L'abri de départ en transparence
    let house;
    if (Models.has('base_1')) {
      house = Models.clone('base_1');
    } else {
      house = new THREE.Group();
      house.add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 1.2), new THREE.MeshStandardMaterial({ color: '#5d6b4a' })));
      house.children[0].position.y = 0.4;
    }
    house.traverse((o) => {
      if (!o.isMesh) return;
      o.material = [].concat(o.material).map((m) => {
        const c = m.clone();
        c.transparent = true;
        c.opacity = 0.6;
        return c;
      });
      if (o.material.length === 1) o.material = o.material[0];
    });
    group.add(disc, ring, house);
    return { group, disc, ring, house };
  }

  render() {
    const s = this.spot;
    let html;
    if (this.locked && s && !s.problem) html = '✔ Emplacement choisi. Construire ta base ici ?';
    else if (s && s.problem) html = `<span class="bad">✖ ${s.problem}</span>`;
    else html = 'Clique sur un endroit vert pour le choisir.';
    this.msgEl.innerHTML = html;
    this.okBtn.disabled = !(this.locked && s && !s.problem);
  }

  // Mini-carte : l'île, les campements, la vue et l'emplacement visé
  drawMap() {
    const g = this.game, ui = g.ui, ctx = ui.mapCtx, w = g.world, s = CONFIG.MINIMAP_SCALE, T = CONFIG.TILE;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ui.mm, 0, 0, w.w * s, w.h * s);
    for (const npc of g.npcs) {
      const nx = (npc.x / T) * s, ny = (npc.y / T) * s;
      ctx.fillStyle = '#d8dde3';
      ctx.beginPath();
      ctx.moveTo(nx, ny - 5); ctx.lineTo(nx + 4, ny); ctx.lineTo(nx, ny + 5); ctx.lineTo(nx - 4, ny);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.focus.x * s - 6, this.focus.z * s - 6, 12, 12);
    if (this.spot) {
      ctx.strokeStyle = this.spot.problem ? '#ff5a4a' : '#6dff7a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc((this.spot.tx + 0.5) * s, (this.spot.ty + 0.5) * s, CONFIG.BASE_CLEAR_RADIUS * s, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
