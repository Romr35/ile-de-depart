// ============================================================
//  Mode « dernier jour » : l'hélicoptère d'évacuation.
//
//  - À partir du jour 3, la radio annonce une évacuation militaire :
//    un hélicoptère se posera dans 3 jours à un point de rendez-vous
//    (une région déjà accessible ; « H » orange sur la carte).
//  - Le jour J, vers le milieu de la journée, il se pose 2 minutes.
//    Son vacarme attire tous les zombies du coin !
//  - E près de lui : monter à bord = fin de la partie (victoire),
//    ou rester. Militaires hostiles : il faut payer le pilote.
//  - Raté ? Une nouvelle évacuation est annoncée quelques jours après.
//  Hôte ou solo (stats.evac est enregistré avec la partie).
// ============================================================
const EVAC = {
  firstDay: 3,       // première annonce
  delay: 3,          // jours entre l'annonce et l'arrivée
  retry: 3,          // jours avant une nouvelle annonce si on l'a ratée
  at: 0.35,          // moment de la journée où il se pose
  stay: 120,         // secondes au sol
  noise: 30,         // rayon (cases) du bruit des rotors
  bribe: { scrap: 20, metal: 10 },
};

class Evac {
  constructor(game) {
    this.game = game;
    this.mesh = null;       // hélicoptère
    this.pad = null;        // aire d'atterrissage
    this.landT = 0;         // secondes depuis l'atterrissage (0 = en l'air)
    this.noiseT = 0;
  }

  get ev() { return this.game.stats.evac || null; }

  // ---------- Annonce (nouveau jour, hôte ou solo) ----------
  onNewDay() {
    const g = this.game, st = g.stats, day = g.horde.day;
    if (st.evac || day < (st.evacNext || EVAC.firstDay)) return;
    const zones = REGION_ORDER.filter((id) => id !== 'island' && g.base.level >= REGIONS[id].unlock);
    const zone = zones.length ? zones[Math.floor(Math.random() * zones.length)] : 'island';
    st.evac = { day: day + EVAC.delay, zone, x: 0, y: 0, state: 'pending' };
    if (g.regionId === zone) this.findSpot();
    Sound.play('achievement');
    const R = REGIONS[zone];
    g.ui.showNote('📻 Message militaire',
      `« À tous les survivants : une évacuation par hélicoptère aura lieu dans ${EVAC.delay} jours, au jour ${day + EVAC.delay}, ` +
      `vers le milieu de la journée. Point de rendez-vous : ${R.icon} ${R.name}, aire marquée d’un H. Nous ne pourrons pas attendre. »`);
    g.teamToast(`🚁 Évacuation annoncée : jour ${day + EVAC.delay}, ${R.icon} ${R.name} (H orange sur la carte).`, '#ffc27a');
    Save.save(g);
  }

  // Point de rendez-vous dans la région courante (première visite)
  findSpot() {
    const ev = this.ev, g = this.game, w = g.world, T = CONFIG.TILE;
    if (!ev || ev.x || ev.zone !== g.regionId || g.isClient) return;
    const pier = pierSpawn(w);
    const clear = (tx, ty, r) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const t = w.getTile(tx + dx, ty + dy);
        if (t == null || TILE_INFO[t].solid || t === TILE.WATER || t === TILE.DEEP_WATER || w.objects[w.idx(tx + dx, ty + dy)]) return false;
      }
      return true;
    };
    for (const r of [2, 1, 0]) {
      for (let k = 0; k < 600; k++) {
        const tx = 8 + Math.floor(Math.random() * (w.w - 16)), ty = 8 + Math.floor(Math.random() * (w.h - 16));
        const x = (tx + 0.5) * T, y = (ty + 0.5) * T;
        if (Math.hypot(x - pier.x, y - pier.y) < 20 * T) continue;
        if (ev.zone === 'island' && Math.hypot(x - g.base.x, y - g.base.y) < 20 * T) continue;
        if (!clear(tx, ty, r)) continue;
        ev.x = x; ev.y = y;
        g.ui.buildMinimap();
        return;
      }
    }
  }

  onRegion() {
    this.findSpot();
    this.refresh();
  }

  // ---------- Modèles ----------
  buildMesh() {
    const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 3.0), M('#4b5a32'));
    body.position.y = 1.0;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.9), M('#9fc6d8', { roughness: 0.2, metalness: 0.3 }));
    glass.position.set(0, 1.15, -1.55);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 3.0), M('#4b5a32'));
    tail.position.set(0, 1.35, 2.8);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.5), M('#3a4428'));
    fin.position.set(0, 1.7, 4.2);
    const skidG = new THREE.BoxGeometry(0.1, 0.1, 2.8), skidM = M('#2a2a2a');
    const s1 = new THREE.Mesh(skidG, skidM), s2 = new THREE.Mesh(skidG, skidM);
    s1.position.set(-0.7, 0.2, 0); s2.position.set(0.7, 0.2, 0);
    const rotor = new THREE.Group();
    for (const a of [0, Math.PI / 2]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.05, 0.25), M('#1e1e1e'));
      b.rotation.y = a;
      rotor.add(b);
    }
    rotor.position.y = 1.75;
    const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 0.15), M('#1e1e1e'));
    tailRotor.position.set(0.12, 1.7, 4.2);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.5), M('#e8e8e8'));
    cross.position.set(0.71, 1.1, 0.4);
    g.add(body, glass, tail, fin, s1, s2, rotor, tailRotor, cross);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.userData = { rotor, tailRotor };
    return g;
  }

  buildPad() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#5a5a58'; x.beginPath(); x.arc(64, 64, 62, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#ffb040'; x.lineWidth = 6; x.beginPath(); x.arc(64, 64, 54, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#ffb040'; x.font = 'bold 72px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 64, 68);
    const tex = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(new THREE.CircleGeometry(2.6, 32), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9 }));
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    return m;
  }

  refresh() {
    const g = this.game, ev = this.ev, T = CONFIG.TILE;
    const show = !!ev && ev.state === 'pending' && ev.zone === g.regionId && !!ev.x;
    if (show && !this.pad) { this.pad = this.buildPad(); g.scene.add(this.pad); }
    if (this.pad) {
      this.pad.visible = show;
      if (show) this.pad.position.set(ev.x / T, g.world.heightAt(ev.x, ev.y) + 0.03, ev.y / T);
    }
  }

  tileColor(i) {
    const ev = this.ev, g = this.game, w = g.world, T = CONFIG.TILE;
    if (!ev || ev.state !== 'pending' || ev.zone !== g.regionId || !ev.x) return null;
    const x = i % w.w, y = Math.floor(i / w.w), cx = Math.floor(ev.x / T), cy = Math.floor(ev.y / T);
    const dx = x - cx, dy = y - cy;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) return null;
    return Math.abs(dx) === 2 && Math.abs(dy) <= 2 || dy === 0 && Math.abs(dx) <= 2 ? [255, 170, 60] : null;   // un « H »
  }

  // Secondes avant l'atterrissage (négatif = posé), ou null
  timeToLand() {
    const ev = this.ev, g = this.game, D = ZOMBIE.evolve.daySeconds;
    if (!ev || ev.state !== 'pending') return null;
    return (ev.day - 1) * D + EVAC.at * D - g.playTime;
  }

  near(px, py) {
    const ev = this.ev;
    return this.landT > 2 && !!ev && ev.zone === this.game.regionId && !this.game.choice.isOpen
      && Math.hypot(ev.x - px, ev.y - py) < CONFIG.TILE * 3.5;
  }

  prompt() { return ['[E] 🚁 Monter dans l’hélicoptère d’évacuation', '#ffc27a']; }

  board() {
    const g = this.game, ev = this.ev, hostile = g.factions.mood('military') === 'hostile';
    g.choice.open({
      title: '🚁 Évacuation',
      text: hostile
        ? '« Toi… tu es sur notre liste noire. » Le pilote hésite, la main sur son arme. « Paie, et on n’en parle plus. » Les zombies approchent.'
        : '« Monte, vite ! On décolle dans une minute ! » Derrière toi, l’île, ta base, ceux que tu as aidés…',
      at: { x: ev.x, y: ev.y },
      options: [
        { label: 'Monter à bord : fin de l’aventure', cost: hostile ? EVAC.bribe : null, fn: () => this.ending() },
        { label: 'Rester (l’hélicoptère partira sans toi)', fn: () => g.ui.toast('Tu recules. Ta place est ici, pour l’instant.', '#e8f0ff') },
      ],
      cancel: () => {},
    });
  }

  ending() {
    const g = this.game, st = g.stats, ev = this.ev;
    if (g.isClient) {   // invité : sa propre fin, la partie de l'hôte continue
      Sound.play('achievement');
      g.choice.open({
        title: '🚁 Évacué !',
        text: `L’hélicoptère s’arrache du sol. Tu regardes l’île rapetisser, et tes compagnons qui restent en bas… Tu as tenu ${g.horde.day} jour${g.horde.day > 1 ? 's' : ''}.`,
        options: [
          { label: 'Quitter la partie', fn: () => g.backToTitle() },
          { label: 'Redescendre aider l’équipe', fn: () => g.ui.toast('🪂 Tu sautes au dernier moment : on ne laisse pas les copains.', '#9ff59f') },
        ],
      });
      return;
    }
    ev.state = 'done';
    st.evacuated = (st.evacuated || 0) + 1;
    this.landT = 0;
    if (this.mesh) this.mesh.visible = false;
    this.refresh();
    Sound.play('achievement');
    Save.save(g);
    const crew = g.survivors.crew().length, k = st.karma || 0;
    const fate = k >= 4 ? 'On racontera longtemps comment tu as aidé les autres, même quand tout s’effondrait.'
      : k <= -4 ? 'Tu as survécu. À quel prix ? Tu évites de croiser ton reflet dans le hublot.'
        : 'Tu as fait ce qu’il fallait pour tenir. Ni héros, ni monstre : un survivant.';
    g.choice.open({
      title: '🚁 Évacué !',
      text: `L’hélicoptère s’arrache du sol. Sous toi, l’île rapetisse… Tu as tenu ${g.horde.day} jour${g.horde.day > 1 ? 's' : ''}, abattu ${st.zombies || 0} zombies`
        + `${crew ? ` et laissé une équipe de ${crew} survivant${crew > 1 ? 's' : ''} derrière toi` : ''}. ${fate}`,
      options: [
        { label: 'Nouvelle partie', fn: () => g.newGame() },
        { label: 'Continuer cette partie (des semaines plus tard, tu reviens…)', fn: () => g.ui.toast('🏝️ Tu es revenu chercher ceux qui sont restés. L’aventure continue.', '#9ff59f') },
      ],
    });
  }

  // ---------- Chaque image (hôte ou solo) ----------
  update(dt) {
    const g = this.game, ev = this.ev, T = CONFIG.TILE;
    if (!ev || ev.state !== 'pending') { if (this.mesh) this.mesh.visible = false; return; }
    if (g.isClient) {   // invité : l'hôte envoie landT chaque seconde (voir shared.js)
      if (this.landT > 0) this.landT += dt;
      if (this.landT <= 0 || ev.zone !== g.regionId || !ev.x) { if (this.mesh) this.mesh.visible = false; return; }
      this.draw(dt);
      return;
    }
    const left = this.timeToLand();
    // Avertissements
    if (left <= 60 && left > 0 && this.warned !== ev.day) {
      this.warned = ev.day;
      const R = REGIONS[ev.zone];
      g.teamToast(`🚁 On entend des rotors au loin : l’hélicoptère se pose dans 1 minute à ${R.icon} ${R.name} !`, '#ffc27a');
    }
    if (left > 0) { if (this.mesh) this.mesh.visible = false; this.landT = 0; return; }
    // Reparti sans nous
    if (-left > EVAC.stay) {
      ev.state = 'missed';
      g.stats.evacNext = g.horde.day + EVAC.retry;
      g.stats.evac = null;
      this.landT = 0;
      if (this.mesh) this.mesh.visible = false;
      this.refresh();
      g.ui.buildMinimap();
      g.teamToast(`🚁 L’hélicoptère est reparti sans toi… Une autre évacuation sera annoncée dans quelques jours.`, '#ff9c8c');
      Save.save(g);
      return;
    }
    this.landT = -left;
    if (ev.zone !== g.regionId || !ev.x) { if (this.mesh) this.mesh.visible = false; return; }
    this.draw(dt);
    // Le vacarme attire les zombies
    this.noiseT -= dt;
    if (this.noiseT <= 0) { this.noiseT = 3; g.horde.noise(ev.x, ev.y, EVAC.noise); }
    if (this.landT < dt * 1.5) g.teamToast('🚁 L’hélicoptère s’est posé ! Rejoins-le vite (E pour monter), il repart dans 2 minutes.', '#ffc27a');
  }

  // Hélicoptère posé (ou qui descend / remonte)
  draw(dt) {
    const g = this.game, ev = this.ev, T = CONFIG.TILE;
    if (!this.mesh) { this.mesh = this.buildMesh(); g.scene.add(this.mesh); }
    const m = this.mesh, gy = g.world.heightAt(ev.x, ev.y), rest = EVAC.stay - this.landT;
    const h = this.landT < 8 ? (8 - this.landT) * 3 : rest < 6 ? (6 - rest) * 4 : 0;   // descente / remontée
    m.visible = true;
    m.position.set(ev.x / T, gy + h, ev.y / T);
    m.userData.rotor.rotation.y += dt * 25;
    m.userData.tailRotor.rotation.x += dt * 30;
  }

  hudLine() {
    if (this.game.isClient) return (this.game.shared.remoteHud || {}).evac || '';
    const ev = this.ev;
    if (!ev || ev.state !== 'pending') return '';
    const R = REGIONS[ev.zone], left = this.timeToLand();
    if (left > 0) {
      const D = ZOMBIE.evolve.daySeconds;
      return left < D ? `🚁 ${R.icon} ${R.name} dans ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : `🚁 Jour ${ev.day} : ${R.icon} ${R.name}`;
    }
    return `🚁 POSÉ à ${R.icon} ${R.name} : ${Math.max(0, Math.ceil(EVAC.stay + left))} s`;
  }
}
