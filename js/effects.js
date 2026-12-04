// ============================================================
//  Effets : éclats de particules 3D et textes flottants (HTML).
// ============================================================
class Effects {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.container = document.getElementById('floaters');
    this.particles = [];
    this.texts = [];
    this.tracers = [];
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.tmp = new THREE.Vector3();
    this.filter = null;   // (pos) => true si l'effet est dans la zone où se trouve le joueur
  }

  // Le joueur change de zone (dehors / intérieur de la base) : on efface tout.
  setZone(scene, filter = null) {
    for (const p of this.particles) p.mesh.removeFromParent();
    for (const t of this.tracers) { t.mesh.removeFromParent(); t.mesh.material.dispose(); }
    for (const t of this.texts) t.el.remove();
    this.particles = [];
    this.tracers = [];
    this.texts = [];
    this.scene = scene;
    this.filter = filter;
  }

  visible(pos) { return !this.filter || this.filter(pos); }

  // pos = THREE.Vector3 (en unités 3D)
  burst(pos, color, count = 8) {
    if (!this.visible(pos)) return;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.geo, mat(color));
      const s = 0.05 + Math.random() * 0.07;
      m.scale.setScalar(s);
      m.position.copy(pos);
      this.scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 2;
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * sp, 2 + Math.random() * 2.5, Math.sin(a) * sp),
        life: 0.5 + Math.random() * 0.4,
      });
    }
  }

  text(pos, str, color = '#fff') {
    if (!this.visible(pos)) return;
    const el = document.createElement('div');
    el.textContent = str;
    el.style.color = color;
    this.container.appendChild(el);
    this.texts.push({ el, pos: pos.clone(), life: 1.3, max: 1.3 });
  }

  // Trait lumineux d'une balle (from / to = THREE.Vector3) + flash au bout du canon
  tracer(from, to, color = '#ffe9a0') {
    if (!this.visible(from)) return;
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }));
    m.scale.set(0.035, 0.035, Math.max(0.01, from.distanceTo(to)));
    m.position.copy(from).lerp(to, 0.5);
    m.lookAt(to);
    this.scene.add(m);
    this.tracers.push({ mesh: m, life: 0.1, max: 0.1 });
    this.burst(from, '#ffd36b', 3);
  }

  update(dt) {
    for (const t of this.tracers) {
      t.life -= dt;
      t.mesh.material.opacity = Math.max(0, t.life / t.max);
      if (t.life <= 0) { t.mesh.removeFromParent(); t.mesh.material.dispose(); }
    }
    this.tracers = this.tracers.filter((t) => t.life > 0);

    for (const p of this.particles) {
      p.vel.y -= 9 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 8;
      p.life -= dt;
      if (p.life <= 0) p.mesh.removeFromParent();
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    const w = window.innerWidth, h = window.innerHeight;
    for (const t of this.texts) {
      t.life -= dt;
      t.pos.y += dt * 0.9;
      const v = this.tmp.copy(t.pos).project(this.camera);
      t.el.style.left = ((v.x + 1) / 2) * w + 'px';
      t.el.style.top = ((1 - v.y) / 2) * h + 'px';
      t.el.style.opacity = Math.min(1, t.life / (t.max * 0.4));
      if (t.life <= 0) t.el.remove();
    }
    this.texts = this.texts.filter((t) => t.life > 0);
  }
}
