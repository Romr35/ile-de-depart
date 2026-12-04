// ============================================================
//  Mode développeur : actif avec un pseudo de DEV_NAMES (profile.js).
//   - ressources toujours à 1 000 000 (rangées dans la réserve,
//     pour garder les cases libres)
//   - clic sur la mini-carte : téléportation
//   - F2 : panneau d'outils (invincible, vitesse, traverser les
//     murs, récolte en un coup, infos, objets, base, zombies,
//     métiers, voyages…)
//  Sauvegarde à part et pas de succès Steam (voir save.js et
//  achievements.js). En coop, les actions sur le monde (base,
//  zombies, voyages) sont réservées à l'hôte.
// ============================================================
const DEV = {
  resources: 1000000,
  speed: 3,          // multiplicateur de vitesse
};

class DevTools {
  constructor(game) {
    this.game = game;
    this.on = Profile.bootDev;
    this.open = false;
    this.flags = { god: false, speed: false, noclip: false, oneHit: false, info: true };
    this.fillT = 0;
    this.infoT = 0;
    this.fps = 60;
    this.panel = document.getElementById('dev-panel');
    this.infoEl = document.getElementById('dev-info');
    if (!this.on) return;

    this.panel.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      b.blur();
      Sound.play('click');
      if (b.dataset.flag) this.toggle(b.dataset.flag);
      else if (b.dataset.dev) this.action(b.dataset.dev, b.dataset.arg);
      this.render();
    });

    // Clic sur la mini-carte : téléportation
    const mm = document.getElementById('minimap');
    mm.classList.add('dev-click');
    mm.title = 'Mode dev : clique pour te téléporter';
    mm.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (this.game.state === 'playing') this.teleportFromMinimap(e);
    });
    this.render();
  }

  // ---------- Chaque image ----------
  update(dt) {
    if (!this.on) return;
    const g = this.game;
    this.fps += ((1 / Math.max(dt, 0.001)) - this.fps) * 0.05;
    if (g.input.wasPressed('F2') && g.state === 'playing') { this.open = !this.open; this.render(); }
    const inGame = g.ui.inGame;
    this.panel.classList.toggle('hidden', !(this.open && inGame));
    this.infoEl.classList.toggle('hidden', !(this.flags.info && inGame));

    // Ressources à 1 000 000 (l'hôte ou le solo : en coop elles sont à l'équipe)
    this.fillT -= dt;
    if (this.fillT <= 0 && !g.isClient) {
      this.fillT = 1;
      let changed = false;
      for (const k of Object.keys(RESOURCES)) {
        const miss = DEV.resources - g.gear.count(k);
        if (miss > 0) { g.gear.extra[k] = (g.gear.extra[k] || 0) + miss; changed = true; }
      }
      if (changed && g.coop) Net.api.broadcast({ t: 'inv', inv: { ...g.player.inventory } });
    }

    if (this.flags.god) {
      g.health.hp = HEALTH.max;
      if (g.health.infected) g.health.cure();
    }
    g.player.noclip = this.flags.noclip;

    this.infoT -= dt;
    if (this.flags.info && this.infoT <= 0) {
      this.infoT = 0.25;
      const p = g.player, T = CONFIG.TILE;
      const zone = g.inside ? 'intérieur de la base' : REGIONS[g.regionId].name;
      const alive = g.horde.zombies.filter((z) => z.alive).length;
      this.infoEl.textContent = `🛠️ ${Math.round(this.fps)} i/s · x ${Math.round(p.x)} y ${Math.round(p.y)} `
        + `(case ${Math.floor(p.x / T)}, ${Math.floor(p.y / T)}) · ${zone} · ${alive} zombies`
        + (g.coop ? ` · coop ${g.coop.isHost ? 'hôte' : 'invité'}` : '');
    }
  }

  // Multiplicateurs utilisés par le jeu
  get speedMul() { return this.on && this.flags.speed ? DEV.speed : 1; }
  get oneHit() { return this.on && this.flags.oneHit; }
  get god() { return this.on && this.flags.god; }

  // ---------- Panneau ----------
  render() {
    if (!this.on) return;
    const f = this.flags, g = this.game;
    const tog = (k, label) => `<button data-flag="${k}" class="${f[k] ? 'on' : ''}">${f[k] ? '✔' : '○'} ${label}</button>`;
    const regions = REGION_ORDER.map((id) => `<button data-dev="travel" data-arg="${id}">${REGIONS[id].icon} ${REGIONS[id].name}</button>`).join('');
    const levels = BASE_LEVELS.map((b, i) => `<button data-dev="base" data-arg="${i + 1}" class="${g.base.level === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('');
    this.panel.innerHTML = `
      <h3>🛠️ Mode dev <small>(F2 pour fermer)</small></h3>
      <p class="dev-note">Clique sur la mini-carte pour te téléporter. Ressources : ${DEV.resources.toLocaleString('fr-FR')} (réserve).</p>
      <div class="dev-grid">
        ${tog('god', 'Invincible')}${tog('speed', `Vitesse ×${DEV.speed}`)}
        ${tog('noclip', 'Traverser les murs')}${tog('oneHit', 'Récolte en un coup')}
        ${tog('info', 'Infos (i/s, position)')}
        <button data-dev="heal">💉 Soigner</button>
      </div>
      <h4>Objets</h4>
      <div class="dev-grid">
        <button data-dev="items">🎒 Tous les objets</button>
        <button data-dev="clear">🧹 Vider le sac</button>
        <button data-dev="jobs">⭐ Métiers niv. max</button>
        <button data-dev="save">💾 Sauvegarder</button>
      </div>
      <h4>Monde ${g.isClient ? '<small>(réservé à l’hôte)</small>' : ''}</h4>
      <div class="dev-row"><span>Base</span>${levels}</div>
      <div class="dev-grid">
        <button data-dev="zombies">🧟 Tuer les zombies</button>
        <button data-dev="home">🏠 Retour à la base</button>
      </div>
      <h4>Voyager</h4>
      <div class="dev-grid">${regions}</div>`;
  }

  toggle(k) {
    this.flags[k] = !this.flags[k];
    if (k === 'noclip' && !this.flags.noclip) this.game.unstuckPlayer();
  }

  hostOnly() {
    if (!this.game.isClient) return false;
    Sound.play('deny');
    this.game.ui.toast('En coop, réservé à l’hôte', '#ff9c9c');
    return true;
  }

  action(name, arg) {
    const g = this.game, gear = g.gear;
    switch (name) {
      case 'heal':
        g.health.heal();
        g.ui.toast('💉 Soigné', '#9fd8ff');
        break;
      case 'items': {
        // Une fois chaque outil / arme / tenue, plus de quoi manger, des coffres et des munitions
        for (const id in GEAR) {
          const it = GEAR[id];
          if (it.slot && !gear.has(id)) gear.give(id, 1);
          else if (!it.slot && ITEMS[id]) gear.give(id, Math.max(0, itemMax(id) - gear.count(id)));
          gear.crafted.add(id);
        }
        gear.give('bullets', Math.max(0, 640 - gear.ammo));
        g.ui.toast('🎒 Tous les objets ajoutés (le surplus est dans la réserve)', '#ffe07a');
        g.onGearChanged();
        break;
      }
      case 'clear':
        gear.inv.s.fill(null);
        gear.extra = {};
        gear.cursor = null;
        g.ui.toast('🧹 Sac vidé', '#c9d2dd');
        g.onGearChanged();
        break;
      case 'jobs':
        for (const id in JOBS) g.jobs.xp[id] = jobXpFor(JOB_MAX);
        g.ui.toast('⭐ Tous les métiers au niveau max', '#ffe07a');
        Save.save(g);
        break;
      case 'save':
        Save.save(g);
        g.ui.toast('💾 Partie dev sauvegardée', '#9ff59f');
        break;
      case 'base':
        if (!this.hostOnly()) this.setBaseLevel(+arg);
        break;
      case 'zombies': {
        if (this.hostOnly()) break;
        let n = 0;
        for (const z of g.horde.zombies) if (z.alive) { g.resolveZombieHit(z.id, g.myId, 99999); n++; }
        g.ui.toast(`🧟 ${n} zombies éliminés`, '#9ff59f');
        break;
      }
      case 'home':
        if (g.inside) g.setInside(false);
        if (!g.onIsland) { if (!this.hostOnly()) this.travel('island'); break; }
        this.teleportTo(g.world, g.base.x, g.base.y + (g.base.data.size / 2 + 1) * CONFIG.TILE);
        break;
      case 'travel':
        if (!this.hostOnly()) this.travel(arg);
        break;
    }
  }

  travel(id) {
    const g = this.game;
    if (!REGIONS[id] || id === g.regionId) return;
    const data = g.regionData(id);
    if (g.coop) Net.api.broadcast({ t: 'travel', r: id, removed: data.removed, hp: data.hp });
    g.travelTo(id, data);
  }

  setBaseLevel(level) {
    const g = this.game, base = g.base;
    if (level === base.level || level < 1 || level > BASE_LEVELS.length) return;
    const up = level > base.level;
    base.setLevel(level);
    if (up) {
      g.onBaseUpgraded(g.myId);
      if (g.coop) Net.api.broadcast({ t: 'base', level, by: g.myId });
    } else {
      // Base rétrogradée (pour tester) : en coop, les invités la verront en se reconnectant
      if (g.inside) {
        if (Interior.hasPlan(level)) { g.interior.ensure(level); g.unstuckInside(); }
        else g.setInside(false);
      }
      g.chests.fixAll();
      g.unstuckPlayer();
      g.ui.toast(`🏠 Base remise au niveau ${level}`, '#ffe07a');
    }
    Save.save(g);
  }

  // ---------- Téléportation ----------
  teleportFromMinimap(e) {
    const g = this.game, ui = g.ui, mm = ui.minimap, T = CONFIG.TILE;
    const r = mm.getBoundingClientRect();
    const pad = (r.width - mm.width) / 2;            // marge intérieure du cadre
    const cx = (e.clientX - r.left - pad) * mm.width / (r.width - 2 * pad);
    const cy = (e.clientY - r.top - pad) * mm.height / (r.height - 2 * pad);
    if (g.inside) {
      const m = ui.interiorMap;
      if (!m) return;
      const inter = g.interior;
      this.teleportTo(inter, inter.ox + ((cx - m.x0) / m.s) * T, inter.oy + ((cy - m.y0) / m.s) * T);
    } else {
      const s = CONFIG.MINIMAP_SCALE;
      this.teleportTo(g.world, (cx / s) * T, (cy / s) * T);
    }
  }

  // Va au point libre le plus proche de (x, y)
  teleportTo(map, x, y) {
    const g = this.game, p = g.player, T = CONFIG.TILE;
    const free = (px, py) => {
      const r = p.rectAt(px, py);
      return !map.collidesRect(r.x, r.y, r.w, r.h);
    };
    let spot = free(x, y) ? { x, y } : null;
    for (let rad = 0.5; !spot && rad <= 12; rad += 0.5) {
      for (let a = 0; a < 24 && !spot; a++) {
        const px = x + Math.cos(a / 24 * Math.PI * 2) * rad * T, py = y + Math.sin(a / 24 * Math.PI * 2) * rad * T;
        if (free(px, py)) spot = { x: px, y: py };
      }
    }
    if (!spot) { Sound.play('deny'); g.ui.toast('Pas d’endroit libre ici', '#ff9c9c'); return; }
    if (g.fishing.active) g.fishing.stop();
    g.dialog.close();
    p.x = spot.x;
    p.y = spot.y;
    p.syncModel(map, 1);
    g.rig.snap(p.model.position, map);
    g.effects.burst(g.to3D(p.x, p.y, 1), '#9fd8ff', 18);
    Sound.play('door');
  }
}
