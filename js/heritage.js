// ============================================================
//  Mort permanente avec héritage.
//
//  Quand ton personnage meurt, il ne se relève pas : tu continues avec
//  un autre survivant (un membre de l'équipe s'il y en a, sinon un
//  inconnu qui arrive). La base, les coffres, l'équipe restent :
//  c'est l'héritage.
//  L'ancien personnage, lui, se relève… en zombie, là où il est tombé,
//  avec une partie des ressources de l'équipe (30 %). Abats-le pour
//  les récupérer (violet sur la carte, plus résistant qu'un zombie
//  normal). Hôte ou solo seulement.
// ============================================================
const HERITAGE = {
  carry: 0.3,    // part des ressources que l'ancien perso emporte
  hp: 3,         // points de vie ×3
  home: 6,       // il erre à moins de 6 cases de l'endroit où il est tombé
};
ZOMBIE_LIVES.oldself = { name: 'zombie de ton ancien perso' };

class Heritage {
  constructor(game) {
    this.game = game;
    this.z = null;
    this.checkT = 2;
  }

  get legacy() { return this.game.stats.legacy || null; }

  // Mort du joueur (avant qu'il ne se réveille ailleurs)
  onDeath(x, y) {
    const g = this.game, st = g.stats, inv = g.player.inventory, sv = g.survivors;
    if (g.isClient) return;
    const oldName = st.heir || (Profile.exists && Profile.name) || 'Ton survivant';
    // Ce qu'il emporte
    const res = {};
    for (const k in RESOURCES) {
      const n = Math.floor((inv[k] || 0) * HERITAGE.carry);
      if (n > 0) { res[k] = (this.legacy && this.legacy.res[k] || 0) + n; inv[k] -= n; }
    }
    if (this.legacy) for (const k in this.legacy.res) if (!res[k]) res[k] = this.legacy.res[k];   // l'ancien zombie n'a pas été abattu
    st.legacy = { zone: g.regionId, x, y, name: oldName, res };
    // Le suivant
    const crew = sv.crew();
    let heir;
    if (crew.length) {
      const c = crew.splice(Math.floor(Math.random() * crew.length), 1)[0];
      heir = c.name;
      sv.buildCrewModels();
    } else {
      const used = [oldName];
      heir = CREW.names.filter((n) => !used.includes(n))[Math.floor(Math.random() * (CREW.names.length - 1))] || 'Alex';
    }
    st.heir = heir;
    st.lives = (st.lives || 1) + 1;
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    g.onGearChanged();
    this.z = null;
    this.spawnOld();
    const what = Object.entries(res).map(([k, n]) => `${n} ${RESOURCES[k].icon}`).join(' ');
    g.ui.showNote(`💀 ${oldName} est mort(e)`,
      `${oldName} ne se relèvera pas… pas comme avant. ${heir} prend la relève : la base, les coffres et l’équipe sont ton héritage. `
      + `Là où ${oldName} est tombé(e), quelque chose s’est relevé, avec ${what || 'presque rien'} sur le dos. Abats-le pour récupérer ses affaires (violet sur la carte).`);
    Save.save(g);
  }

  // L'ancien perso zombie (dans la région où il est tombé)
  spawnOld() {
    const g = this.game, L = this.legacy, h = g.horde, T = CONFIG.TILE;
    if (!L || L.zone !== g.regionId) return;
    let z = h.zombies.find((q) => !q.alive && !(q.dying > 0) && q.id < h.active);
    if (!z) z = h.zombies.filter((q) => q.alive && !q.target && q.id < h.active)
      .sort((a, b) => Math.hypot(b.x - L.x, b.y - L.y) - Math.hypot(a.x - L.x, a.y - L.y))[0];
    if (!z) return;
    z.spawn(L.x, L.y);
    z.life = 'oldself';
    z.maxHp = z.hp = z.maxHp * HERITAGE.hp;
    z.home = { x: L.x, y: L.y, r: HERITAGE.home * T };
    this.z = z;
  }

  // Abattu : il rend ce qu'il portait (appelé par le code de mort des zombies)
  loot() {
    const L = this.legacy, g = this.game;
    if (!L) return {};
    g.stats.legacy = null;
    this.z = null;
    g.ui.buildMinimap();
    setTimeout(() => g.ui.toast(`🕊️ ${L.name} repose en paix. Tu récupères ses affaires.`, '#e8f0ff'), 600);
    return L.res;
  }

  update(dt) {
    const g = this.game, L = this.legacy;
    if (!L || g.isClient || L.zone !== g.regionId) return;
    this.checkT -= dt;
    if (this.checkT > 0) return;
    this.checkT = 2;
    const z = this.z;
    if (!(z && z.alive && z.life === 'oldself')) {
      // Loin du joueur seulement (pas d'apparition sous son nez)
      if (Math.hypot(L.x - g.player.x, L.y - g.player.y) > 10 * CONFIG.TILE || !z) this.spawnOld();
    }
  }

  tileColor(i) {
    const L = this.legacy, g = this.game, w = g.world, T = CONFIG.TILE;
    if (!L || L.zone !== g.regionId) return null;
    const p = L;   // la carte n'est redessinée qu'à l'arrivée : on marque l'endroit où il est tombé
    const x = i % w.w, y = Math.floor(i / w.w);
    return Math.abs(x - Math.floor(p.x / T)) <= 1 && Math.abs(y - Math.floor(p.y / T)) <= 1 ? [200, 70, 220] : null;
  }

  hudLine() {
    if (this.game.isClient) return (this.game.shared.remoteHud || {}).her || '';
    const st = this.game.stats, L = this.legacy, parts = [];
    if (st.heir) parts.push(`🧍 ${st.heir} (vie ${st.lives || 2})`);
    if (L) parts.push(`💀 ${L.name} erre : ${REGIONS[L.zone].icon} ${REGIONS[L.zone].name}`);
    return parts.join(' · ');
  }
}
