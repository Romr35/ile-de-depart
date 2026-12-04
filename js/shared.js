// ============================================================
//  Coop : état partagé des nouveautés (lots 5 et 6).
//
//  L'hôte envoie chaque seconde { t: 'ws' } : équipe de la base,
//  survivant qui attend, émissaire de faction, réputation, mission,
//  chien (errant ou de l'équipe), évacuation, ancien perso zombie.
//  Les invités l'appliquent (modèles, carte, HUD) et demandent à
//  l'hôte pour agir : 'crewJoin' (recruter), 'fact' (choix avec une
//  faction), 'tame' (apprivoiser le chien).
//  L'hôte répond aux effets personnels par { t: 'fx' } : coup, soin,
//  note à lire (les objets passent par le message 'item').
// ============================================================
class Shared {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.last = {};      // invité : dernières valeurs (pour ne refaire que ce qui change)
    this.remoteHud = null;
  }

  // ---------- Hôte ----------
  state() {
    const g = this.game, st = g.stats, sv = g.survivors, fc = g.factions, dg = g.dog, w = sv.waiting, e = fc.envoy;
    return {
      crew: st.crew || [],
      wait: w ? { role: w.role, name: w.name, zone: w.zone, x: w.x, y: w.y } : null,
      envoy: e ? { f: e.f, zone: e.zone, x: e.x, y: e.y } : null,
      rep: fc.rep(), mil: st.milMission ? 1 : 0,
      dog: st.dog || null,
      stray: dg.stray ? { zone: dg.stray.zone, x: Math.round(dg.x), y: Math.round(dg.y) } : null,
      evac: st.evac || null, landT: g.evac.landT,
      legacy: st.legacy ? { zone: st.legacy.zone, x: st.legacy.x, y: st.legacy.y, name: st.legacy.name } : null,
      hud: { fac: fc.hudLine(), evac: g.evac.hudLine(), her: g.heritage.hudLine() },
    };
  }

  update(dt) {
    const g = this.game;
    if (!g.coop || !g.coop.isHost) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1;
    Net.api.broadcast({ t: 'ws', s: this.state() });
  }

  // Coût payé par l'hôte pour un invité : faux s'il manque quelque chose (l'invité est prévenu)
  static payFor(g, peer, cost) {
    if (!Choice.has(g, cost)) {
      Net.api.send(peer, { t: 'toast', text: `Il manque de quoi payer : ${Choice.costText(cost)}`, color: '#ff9c9c' });
      return false;
    }
    Choice.pay(g, cost);
    return true;
  }

  // ---------- Invité ----------
  apply(s) {
    const g = this.game, st = g.stats, L = this.last, J = (v) => JSON.stringify(v);
    if (!s || typeof s !== 'object') return;
    this.remoteHud = s.hud || null;
    let map = false;
    if (J(s.crew) !== L.crew) { L.crew = J(s.crew); st.crew = Array.isArray(s.crew) ? s.crew.slice(0, CREW.max) : []; g.survivors.buildCrewModels(); }
    if (J(s.wait) !== L.wait || !!s.wait !== !!g.survivors.waiting) { L.wait = J(s.wait); g.survivors.setRemote(s.wait); map = true; }
    if (J(s.envoy) !== L.envoy || !!s.envoy !== !!g.factions.envoy) { L.envoy = J(s.envoy); g.factions.setRemote(s.envoy); map = true; }
    if (s.rep) st.rep = { raiders: +s.rep.raiders || 0, cult: +s.rep.cult || 0, military: +s.rep.military || 0 };
    st.milMission = s.mil ? (st.milMission || { need: 0, start: 0 }) : null;
    st.dog = s.dog && typeof s.dog.name === 'string' ? { name: s.dog.name.slice(0, 20) } : null;
    if (J(s.stray) !== L.stray || !!s.stray !== !!g.dog.stray) { L.stray = J(s.stray); g.dog.setRemote(s.stray); map = true; }
    if (J(s.evac) !== L.evac) { L.evac = J(s.evac); st.evac = s.evac || null; g.evac.refresh(); map = true; }
    g.evac.landT = +s.landT || 0;
    if (J(s.legacy) !== L.legacy) { L.legacy = J(s.legacy); st.legacy = s.legacy ? { ...s.legacy, res: {} } : null; map = true; }
    if (map) g.ui.buildMinimap();
  }

  // Effet personnel envoyé par l'hôte
  fx(m) {
    const g = this.game;
    if (m.k === 'hurt') g.hurtPlayer(clamp(m.n | 0, 0, 400));
    else if (m.k === 'heal') { g.health.heal(); g.health.fatigue = Math.max(0, g.health.fatigue - 40); Sound.play('heal'); }
    else if (m.k === 'note') g.ui.showNote(String(m.title || '').slice(0, 60), String(m.text || '').slice(0, 600));
  }
}
