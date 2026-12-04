// ============================================================
//  Vue à la 1re personne (touche V, ou dans les options).
//
//  - la caméra est dans la tête du personnage (son corps est caché,
//    sauf pour les autres joueurs en coop) ;
//  - la souris est capturée : on regarde autour sans cliquer
//    (clic dans le jeu pour la capturer, Échap la libère et met en pause) ;
//  - clic gauche = action (comme E), clic droit = utiliser l'objet en main ;
//  - on vise au centre de l'écran : la cible est ce qu'on regarde ;
//  - l'objet en main est dessiné à part, en bas à droite (pas de
//    passage à travers les murs).
// ============================================================
const FP = {
  fov: 72,           // champ de vision en 1re personne (3e personne : 50)
  fov3: 50,
  sens: 0.0022,      // radians par pixel de souris (× sensibilité des options)
  pitchMax: 1.4,     // regarder en haut / en bas
  aimCos: 0.5,       // récolte, coups, coffres : jusqu'à 60° du centre de l'écran
  gunCos: 0.94,      // tir : à peu près au centre de l'écran (~20°)
  eyeLift: 0.08,     // yeux un peu au-dessus de la tête du modèle : regard à 0,85 du sol (avant : 1,17)
};

class FirstPerson {
  constructor(game) {
    this.game = game;
    this.on = !!Settings.values.firstPerson;
    this.pitch = -0.1;            // regard vers le haut (> 0) ou le bas (< 0)
    this.wantLock = false;        // la souris doit être capturée
    this.lostAt = -1e9;           // capture perdue par Échap (pour ne pas reprendre aussitôt)
    this.canvas = game.canvas;
    this.cross = document.getElementById('crosshair');
    this.hint = document.getElementById('fp-hint');

    // Objet en main : petite scène à part, dessinée par-dessus le monde
    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.vmHemi = new THREE.HemisphereLight('#dfe8f0', '#4a3e30', 1.6);
    this.vmSun = new THREE.DirectionalLight('#fff1dc', 1.8);
    this.vmSun.position.set(-1.5, 2, 1.5);   // éclaire le côté visible (gauche) de l'objet
    this.vmScene.add(this.vmHemi, this.vmSun);
    this.vmRoot = new THREE.Group();      // position de la main à l'écran
    this.vmScene.add(this.vmRoot);
    this.vmItems = {};                    // clé du modèle -> objet 3D
    this.vmKey = null;
    this.bobT = 0;

    document.addEventListener('pointerlockchange', () => this.onLockChange());
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.wantLock && !this.locked && e.button === 0) {
        this.ignoreClick = true;            // ce clic sert à capturer la souris, pas à frapper
        this.lock();
      }
    });
  }

  get locked() { return document.pointerLockElement === this.canvas; }
  // La vue 1re personne s'applique (en jeu, pas sur l'écran titre ni pendant le choix de la base)
  get active() { return this.on && (this.game.state === 'playing' || this.game.state === 'paused'); }

  toggle() {
    this.on = !this.on;
    Settings.set('firstPerson', this.on);
    const g = this.game;
    if (this.on) {
      // On regarde dans la direction de la caméra (comme en 3e personne)
      this.pitch = -0.1;
      this.lock();
    } else {
      this.unlock();
      g.rig.distance = g.inside ? INTERIOR.cameraDistance : CONFIG.CAMERA_DISTANCE;
      g.rig.pitch = g.inside ? INTERIOR.cameraPitch : CONFIG.CAMERA_PITCH;
    }
    this.applyBody();
    g.ui.toast(this.on ? '👁️ Vue à la 1re personne (V pour revenir)' : '🎥 Vue à la 3e personne (V pour changer)', '#c9d2dd');
    const cb = document.querySelector('[data-setting="firstPerson"]');   // case des options
    if (cb) cb.checked = this.on;
  }

  lock() {
    if (!this.on || this.locked) return;
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => {});   // refusé sans clic : le message « Clique » s'affiche
    } catch (e) { /* idem */ }
  }

  unlock() {
    if (this.locked) {
      this.releasing = true;
      document.exitPointerLock();
    }
  }

  onLockChange() {
    if (this.locked) { this.releasing = false; return; }
    // Échap pendant la partie : le navigateur libère la souris → pause (comme d'habitude)
    if (!this.releasing && this.wantLock && this.game.state === 'playing') {
      this.lostAt = performance.now();
      this.game.pause();
    }
    this.releasing = false;
  }

  // Échap reçu juste après la perte de la capture : déjà traité (pause)
  swallowEscape() { return performance.now() - this.lostAt < 400; }

  // Cache le corps du joueur local (pas la lampe frontale) en 1re personne
  applyBody() {
    const show = !this.active;
    this.game.player.model.traverse((o) => { if (o.isMesh) o.visible = show; });
  }

  // ---------- Chaque image ----------
  update(dt) {
    const g = this.game, rig = g.rig;
    const fov = this.active ? FP.fov : FP.fov3;
    if (rig.camera.fov !== fov) { rig.camera.fov = fov; rig.camera.updateProjectionMatrix(); }
    this.wantLock = this.on && g.state === 'playing' && !g.dialog.isOpen && !g.fading;
    if (!this.wantLock && this.locked) this.unlock();
    this.cross.classList.toggle('hidden', !(this.on && g.state === 'playing'));
    this.hint.classList.toggle('hidden', !(this.wantLock && !this.locked));
    if (this.active) this.applyBody();
    else if (this.bodyHidden) this.applyBody();
    this.bodyHidden = this.active;
  }

  // Caméra dans la tête (appelée à la place de rig.update en 1re personne)
  updateCamera(dt, input, map) {
    const g = this.game, rig = g.rig, p = g.player, cam = rig.camera;
    if (this.locked || input.dragging) {
      const k = FP.sens * Settings.values.cameraSensitivity;
      rig.yaw -= input.mouseDX * k;
      this.pitch = clamp(this.pitch - input.mouseDY * k, -FP.pitchMax, FP.pitchMax);
    }
    // Le personnage regarde où regarde la caméra
    const f = rig.forward;
    p.dir = { x: f.x, y: f.y };
    p.model.rotation.y = Math.atan2(f.x, f.y);

    // Position des yeux : la tête du modèle (suit les pas), sinon une hauteur fixe
    const eye = new THREE.Vector3();
    const head = p.rig && p.rig.head;
    p.model.updateMatrixWorld(true);
    if (head) head.getWorldPosition(eye);
    else eye.copy(p.model.position).add(new THREE.Vector3(0, 1.15 * p.model.scale.y, 0));
    const s = p.model.scale.y / 0.9;   // plus grand dans la base
    eye.y += (0.08 + FP.eyeLift) * s;
    eye.x += f.x * 0.12 * s;
    eye.z += f.y * 0.12 * s;
    cam.position.copy(eye);
    const cp = Math.cos(this.pitch);
    cam.lookAt(eye.x + f.x * cp, eye.y + Math.sin(this.pitch), eye.z + f.y * cp);
    rig.target.copy(p.model.position);   // ombres, brume… autour du joueur
  }

  // Cible au centre de l'écran : parmi items [{x, y, ...}] à portée, celui qu'on regarde
  pick(items, range, minCos = FP.aimCos) {
    const p = this.game.player, f = this.game.rig.forward;
    let best = null, bestScore = Infinity;
    for (const it of items) {
      const dx = it.x - p.x, dy = it.y - p.y, d = Math.hypot(dx, dy);
      if (d > range) continue;
      const c = d < 1 ? 1 : (dx * f.x + dy * f.y) / d;
      if (c < minCos) continue;
      const score = d * (1 + 3 * (1 - c));   // près et au centre
      if (score < bestScore) { bestScore = score; best = it; }
    }
    return best;
  }

  // ---------- Objet en main ----------
  resize(w, h) {
    this.vmCam.aspect = w / h;
    this.vmCam.updateProjectionMatrix();
  }

  showItem(key) {
    if (this.vmKey === key) return;
    this.vmKey = key;
    if (key && !this.vmItems[key]) {
      const m = buildHeldModel(key);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      // Les outils sont modélisés couchés le long de z (manche → tête), les armes à feu
      // canon vers -y (repère de la main) : on les redresse pour la vue à l'écran.
      const size = new THREE.Box3().setFromObject(m, true).getSize(new THREE.Vector3());
      const gun = size.y > size.z * 1.2;
      if (gun) {
        m.rotation.x = Math.PI / 2;            // canon vers l'avant
        m.scale.setScalar(0.85);
        m.position.set(-0.08, 0.1, 0.05);
      } else {
        m.rotation.x = -Math.PI / 2 + 0.55;    // manche qui monte, tête vers l'avant
        m.rotation.z = 0.25;
        m.scale.setScalar(0.75);
      }
      const holder = new THREE.Group();
      holder.add(m);
      this.vmItems[key] = holder;
      this.vmRoot.add(holder);
    }
    for (const k in this.vmItems) this.vmItems[k].visible = k === key;
  }

  renderItem(renderer, dt) {
    const g = this.game, p = g.player;
    if (!this.active || g.state !== 'playing') return;
    this.showItem(p.heldKey);
    if (!p.heldKey) return;
    // Balancement en marchant, coup (swingT 0,2 → 0), recul du tir (aimT)
    if (p.moving) this.bobT += dt * 9;
    const bob = p.moving ? Math.sin(this.bobT) * 0.018 : 0;
    const bobY = p.moving ? -Math.abs(Math.cos(this.bobT)) * 0.014 : 0;
    const swing = p.swingT > 0 ? Math.sin((1 - p.swingT / 0.2) * Math.PI) : 0;
    const aim = p.aimT > 0 ? 1 : 0;
    const recoil = Math.max(0, p.aimT - 0.45) * 0.6;
    const r = this.vmRoot;
    r.position.set(0.3 - aim * 0.12 + bob, -0.34 + bobY + aim * 0.04, -0.55 + recoil);
    r.rotation.set(-swing * 1.1 + recoil * 2, aim ? 0 : -0.25 + swing * 0.3, swing * 0.4);
    // Lumière qui suit celle du monde (plus sombre la nuit, au chaud dans la base)
    const k = g.inside ? 0.8 : clamp(g.sun.intensity / 2.5, 0.25, 1);
    this.vmHemi.intensity = 1.6 * k;
    this.vmSun.intensity = 1.8 * k;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.vmScene, this.vmCam);
    renderer.autoClear = true;
  }
}
