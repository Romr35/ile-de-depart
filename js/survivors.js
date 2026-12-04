// ============================================================
//  Survivants à recruter (mécanicien, médecin, cuisinier).
//
//  - En arrivant dans une région (et chaque jour sur l'île), un
//    survivant attend parfois quelque part (en vert sur la carte).
//    E devant lui : il rejoint ta base contre un peu de nourriture.
//  - À la base, l'équipe aide : mécanicien (ferraille, répare les
//    barricades), médecin (soins 2× plus rapides à la base, remèdes),
//    cuisinier (plats chaque jour, la nourriture pourrit 2× moins).
//  - Chaque nouveau jour, chacun mange 2 viandes ou poissons de
//    l'équipe : nourri, son moral monte ; sinon il baisse. Sous 30 %,
//    il ne fait plus rien ; à 0, il s'en va.
//  Hôte ou solo seulement (l'équipe est enregistrée avec la partie).
// ============================================================
const CREW = {
  chance: 0.6,              // chance qu'un survivant attende dans une région
  fee: { meat: 3, wood: 6 },   // ce qu'il demande pour te rejoindre
  eat: 2,                   // viandes/poissons par jour et par personne
  moraleFed: 15, moraleHungry: 35, moraleMin: 30,
  max: 6,
  roles: {
    mechanic: { name: 'mécanicien', icon: '🔧', colors: { jacket: '#45525e', mask: '#8a8f96', hair: '#3a3026', pants: '#2f3438' },
                desc: '+2 ferraille par minute, répare les barricades' },
    doctor:   { name: 'médecin', icon: '🩺', colors: { jacket: '#d8d4cc', mask: '#7fb0c8', hair: '#5a4630', pants: '#4a5058' },
                desc: 'soins 2× plus rapides à la base, un remède par jour' },
    cook:     { name: 'cuisinier', icon: '🍳', colors: { jacket: '#9a3b2e', mask: '#e8e4dc', hair: '#2a2420', pants: '#3d3a30' },
                desc: '2 viandes grillées par jour, la nourriture pourrit 2× moins' },
  },
  names: ['Léa', 'Malik', 'Inès', 'Hugo', 'Nora', 'Yanis', 'Clara', 'Sami', 'Jeanne', 'Théo', 'Lina', 'Bastien'],
};

class Survivors {
  constructor(game) {
    this.game = game;
    this.waiting = null;      // { role, name, zone, x, y, model, tag }
    this.models = [];         // modèles de l'équipe devant la base
    this.minuteT = 60;
    this.buildCrewModels();
  }

  crew() { return (this.game.stats.crew = this.game.stats.crew || []); }
  active(role) { return this.crew().some((c) => c.role === role && c.morale >= CREW.moraleMin); }

  // ---------- Survivant qui attend ----------
  onRegion(regionId) {
    const g = this.game;
    this.clearWaiting();
    const chance = Math.max(0.2, Math.min(0.9, CREW.chance + 0.04 * (g.stats.karma || 0)));   // karma : voir dilemmas.js
    if (g.isClient || this.crew().length >= CREW.max || Math.random() > chance) return;
    if (regionId === 'island' && (g.stats.crewDay || 0) >= g.horde.day) return;
    this.spawnWaiting(regionId);
  }

  spawnWaiting(zone) {
    const g = this.game, w = g.world, T = CONFIG.TILE;
    const roles = Object.keys(CREW.roles);
    const role = roles[Math.floor(Math.random() * roles.length)];
    const used = this.crew().map((c) => c.name);
    const names = CREW.names.filter((n) => !used.includes(n));
    const name = names[Math.floor(Math.random() * names.length)] || 'Alex';
    for (let k = 0; k < 300; k++) {
      const tx = 6 + Math.floor(Math.random() * (w.w - 12)), ty = 6 + Math.floor(Math.random() * (w.h - 12));
      const x = (tx + 0.5) * T, y = (ty + 0.5) * T, t = w.getTile(tx, ty);
      if (TILE_INFO[t].solid || t === TILE.WATER || t === TILE.DEEP_WATER || w.objects[w.idx(tx, ty)]) continue;
      if (Math.hypot(x - g.player.x, y - g.player.y) < 15 * T) continue;
      if (zone === 'island' && Math.hypot(x - g.base.x, y - g.base.y) < 12 * T) continue;
      this.placeWaiting(role, name, zone, x, y);
      if (zone === 'island') g.stats.crewDay = g.horde.day;
      return;
    }
  }

  placeWaiting(role, name, zone, x, y) {
    const g = this.game, T = CONFIG.TILE;
    const fig = new Player(x, y, CREW.roles[role].colors);
    fig.model.position.set(x / T, g.world.heightAt(x, y), y / T);
    g.scene.add(fig.model);
    this.waiting = { role, name, zone, x, y, model: fig.model, fig };
    g.ui.buildMinimap();
    setTimeout(() => g.ui.toast(`🙋 Un survivant attend quelque part dans la région (en vert sur la carte).`, '#9ff59f'), 2500);
  }

  // Invité : survivant envoyé par l'hôte (voir shared.js)
  setRemote(w) {
    this.clearWaiting();
    if (w && CREW.roles[w.role] && w.zone === this.game.regionId && isFinite(w.x) && isFinite(w.y))
      this.placeWaiting(w.role, String(w.name || 'Alex').slice(0, 20), w.zone, +w.x, +w.y);
  }

  clearWaiting() {
    if (!this.waiting) return;
    this.waiting.model.removeFromParent();
    this.waiting = null;
    if (this.game.ui) this.game.ui.buildMinimap();
  }

  tileColor(i) {
    const s = this.waiting, w = this.game.world, T = CONFIG.TILE;
    if (!s || s.zone !== this.game.regionId) return null;
    const x = i % w.w, y = Math.floor(i / w.w);
    return Math.abs(x - Math.floor(s.x / T)) <= 1 && Math.abs(y - Math.floor(s.y / T)) <= 1 ? [90, 230, 110] : null;
  }

  near(px, py) {
    const s = this.waiting;
    return !!s && s.zone === this.game.regionId && !this.game.inside && Math.hypot(s.x - px, s.y - py) < CONFIG.TILE * 1.3;
  }

  prompt() {
    const s = this.waiting, R = CREW.roles[s.role];
    const fee = Object.entries(CREW.fee).map(([k, n]) => `${n} ${RESOURCES[k].icon}`).join(' ');
    return [`[E] ${s.name}, ${R.name} ${R.icon} : « Je peux vous rejoindre ? » Recruter (${fee}) — ${R.desc}`, '#9ff59f'];
  }

  recruit(peer = null) {
    const g = this.game, s = this.waiting, inv = g.player.inventory;
    if (!s) return;
    if (g.isClient) { Net.api.send('host', { t: 'crewJoin' }); return; }   // l'hôte décide (voir shared.js)
    if (Object.keys(CREW.fee).some((k) => (inv[k] || 0) < CREW.fee[k])) {
      const text = '« Désolé… j’ai trop faim pour te suivre les mains vides. » (il faut 3 viandes et 6 bois)';
      if (peer) Net.api.send(peer, { t: 'toast', text, color: '#ff9c9c' });
      else { Sound.play('deny'); g.ui.toast(text, '#ff9c9c'); }
      return;
    }
    for (const k in CREW.fee) inv[k] -= CREW.fee[k];
    this.crew().push({ role: s.role, name: s.name, morale: 80 });
    const R = CREW.roles[s.role];
    Sound.play('achievement');
    g.teamToast(`🤝 ${s.name} (${R.name} ${R.icon}) rejoint la base ! Nourris l’équipe chaque jour.`, '#9ff59f');
    this.clearWaiting();
    this.buildCrewModels();
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    g.onGearChanged();
    Save.save(g);
  }

  // ---------- L'équipe à la base ----------
  buildCrewModels() {
    const g = this.game, T = CONFIG.TILE;
    for (const m of this.models) m.removeFromParent();
    this.models = [];
    if (!g.base || !g.island) return;
    this.crew().forEach((c, k) => {
      const a = 0.8 + k * 0.9, d = (CONFIG.BASE_ZONE_RADIUS - 1) * T;
      const x = g.base.x + Math.cos(a) * d, y = g.base.y + Math.sin(a) * d;
      const fig = new Player(x, y, CREW.roles[c.role].colors);
      fig.model.position.set(x / T, g.island.heightAt(x, y), y / T);
      fig.model.rotation.y = Math.atan2(g.base.x - x, g.base.y - y);
      g.scene.add(fig.model);
      this.models.push(fig.model);
    });
    this.showModels();
  }
  showModels() { for (const m of this.models) m.visible = this.game.onIsland; }

  // Nouveau jour (hôte ou solo) : repas, moral, départs, cadeaux
  onNewDay() {
    const g = this.game, inv = g.player.inventory, crew = this.crew();
    if (!crew.length) return;
    const left = [], hungry = [];
    for (const c of crew) {
      let need = CREW.eat;
      for (const k of ['meat', 'fish']) { const n = Math.min(need, inv[k] || 0); inv[k] -= n; need -= n; }
      if (need > 0) { c.morale = Math.max(0, c.morale - CREW.moraleHungry); hungry.push(c.name); }
      else c.morale = Math.min(100, c.morale + CREW.moraleFed);
      if (c.morale <= 0) left.push(c);
    }
    for (const c of left) crew.splice(crew.indexOf(c), 1);
    if (hungry.length) g.ui.toast(`😟 Pas assez à manger pour ${hungry.join(', ')} : le moral baisse (2 viandes/poissons par personne et par jour).`, '#ffc27a');
    if (left.length) g.ui.toast(`🚶 ${left.map((c) => c.name).join(', ')} ${left.length > 1 ? 'sont partis' : 'est parti(e)'} : trop faim, plus d’espoir…`, '#ff9c8c');
    // Cadeaux du jour
    if (this.active('cook') && (inv.meat || 0) >= 2) {
      inv.meat -= 2;
      g.gear.give('meat_grilled', 2);
      g.ui.toast('🍳 Le cuisinier a préparé 2 viandes grillées.', '#9ff59f');
    }
    if (this.active('doctor')) {
      const id = Math.random() < 0.3 ? 'antibiotics' : 'poultice';
      g.gear.give(id, 1);
      g.ui.toast(`🩺 Le médecin te donne : ${ITEMS[id].icon} ${ITEMS[id].name}.`, '#9ff59f');
    }
    if (left.length) this.buildCrewModels();
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    g.onGearChanged();
  }

  // Chaque image (hôte ou solo)
  update(dt) {
    const g = this.game;
    g.crewHealMul = this.active('doctor') ? 2 : 1;
    g.crewSpoilMul = this.active('cook') ? 0.5 : 1;
    this.showModels();
    if (this.waiting) this.waiting.model.rotation.y = Math.atan2(g.player.x - this.waiting.x, g.player.y - this.waiting.y);
    if (g.isClient || g.state !== 'playing') return;
    this.minuteT -= dt;
    if (this.minuteT > 0) return;
    this.minuteT = 60;
    if (this.active('mechanic')) {
      g.addTeamRes('scrap', 2);
      for (const b of g.builds.list.values()) {
        const B = BUILD_TYPES[b.type];
        if (B.repair && b.hp < B.hp) { b.hp = Math.min(B.hp, b.hp + 20); g.builds.paint(b); g.builds.broadcast(b); }
      }
    }
  }

  hudLine() {
    const crew = this.crew();
    if (!crew.length) return '';
    return '👥 ' + crew.map((c) => `${CREW.roles[c.role].icon} ${c.name} ${c.morale}%`).join(' · ');
  }
}
