// ============================================================
//  Factions : pillards, secte, militaires, avec une réputation.
//
//  - En arrivant dans une région (pas sur l'île), un émissaire d'une
//    faction attend parfois (couleur de la faction sur la carte).
//    E devant lui : une fenêtre de choix (payer, échanger, aider,
//    refuser…). Chaque choix change la réputation (-100 à 100).
//  - Pillards et militaires se détestent : aider les uns fâche les autres.
//  - Chaque nouveau jour : pillards fâchés = raid sur la base (vol de
//    ressources, moins si la base a des défenses) ; secte fâchée =
//    elle attire les zombies vers la base ; secte amie = un remède.
//  - Les militaires confient une mission : tuer des zombies (récompense
//    à la radio quand c'est fait).
//  Hôte ou solo (réputation enregistrée avec la partie).
// ============================================================
const FACTIONS = {
  raiders:  { name: 'Pillards', icon: '🏴‍☠️', rgb: [230, 80, 60], color: '#ff9c8c',
              colors: { jacket: '#2a2424', mask: '#7a1e1e', hair: '#1a1410', pants: '#3a2e26' } },
  cult:     { name: 'La Secte', icon: '🕯️', rgb: [190, 110, 240], color: '#d9b0ff',
              colors: { jacket: '#e9e4f0', mask: '#e9e4f0', hair: '#d8d0e0', pants: '#cfc6da' } },
  military: { name: 'Militaires', icon: '🎖️', rgb: [210, 200, 90], color: '#e8e08a',
              colors: { jacket: '#4b5a32', mask: '#3a4428', hair: '#2a2a20', pants: '#3f4a2c' } },
};
const FACTION = {
  chance: 0.55,          // chance qu'un émissaire attende dans une région
  hostile: -40, ally: 40,
  rival: { raiders: 'military', military: 'raiders' },
  raid: { chance: 0.6, steal: 0.25, defense: 0.15 },   // défense : -15 % de chance de raid par construction (max 75 %)
  mission: { min: 6, max: 10, rep: 25, reward: { scrap: 15, bullets: 30, antibiotics: 1 } },
  regions: { north: ['raiders', 'cult', 'military'], quarry: ['raiders', 'military'], city: ['raiders', 'cult', 'military'] },
};

class Factions {
  constructor(game) {
    this.game = game;
    this.envoy = null;     // { f, zone, x, y, model }
    this.peer = null;      // invité pour qui l'hôte joue un choix (voir remote)
  }

  // Message ou coup pour le joueur concerné (l'hôte, ou l'invité qui a choisi)
  say(text, color) {
    if (this.peer) Net.api.send(this.peer, { t: 'toast', text, color });
    else this.game.ui.toast(text, color);
  }
  hurt(n) {
    if (this.peer) Net.api.send(this.peer, { t: 'fx', k: 'hurt', n });
    else this.game.hurtPlayer(n);
  }

  rep() {
    const s = this.game.stats;
    return (s.rep = s.rep || { raiders: 0, cult: 0, military: 0 });
  }
  mood(f) {
    const r = this.rep()[f];
    return r <= FACTION.hostile ? 'hostile' : r < 0 ? 'méfiant' : r < FACTION.ally ? 'neutre' : 'allié';
  }

  change(f, d) {
    const rep = this.rep(), F = FACTIONS[f];
    rep[f] = Math.max(-100, Math.min(100, rep[f] + d));
    const msg = [`${F.icon} ${F.name} : réputation ${d > 0 ? '+' : ''}${d} (${rep[f]}, ${this.mood(f)})`];
    const riv = FACTION.rival[f];
    if (riv && d > 0) {
      const dd = Math.round(d / 2);
      rep[riv] = Math.max(-100, rep[riv] - dd);
      msg.push(`${FACTIONS[riv].icon} ${FACTIONS[riv].name} -${dd}`);
    }
    this.game.teamToast(msg.join(' · '), d > 0 ? '#9ff59f' : '#ff9c8c');
    Save.save(this.game);
  }

  // ---------- Émissaire ----------
  onRegion(regionId) {
    const g = this.game;
    this.clearEnvoy();
    const list = FACTION.regions[regionId];
    if (g.isClient || !list || Math.random() > FACTION.chance) return;
    this.spawnEnvoy(regionId, list[Math.floor(Math.random() * list.length)]);
  }

  spawnEnvoy(zone, f) {
    const g = this.game, w = g.world, T = CONFIG.TILE;
    for (let k = 0; k < 300; k++) {
      const tx = 6 + Math.floor(Math.random() * (w.w - 12)), ty = 6 + Math.floor(Math.random() * (w.h - 12));
      const x = (tx + 0.5) * T, y = (ty + 0.5) * T, t = w.getTile(tx, ty);
      if (TILE_INFO[t].solid || t === TILE.WATER || t === TILE.DEEP_WATER || w.objects[w.idx(tx, ty)]) continue;
      if (Math.hypot(x - g.player.x, y - g.player.y) < 14 * T) continue;
      this.placeEnvoy(f, zone, x, y);
      const F = FACTIONS[f], who = { raiders: 'Des pillards rôdent', cult: 'Des membres de la Secte prêchent', military: 'Une patrouille militaire stationne' }[f];
      setTimeout(() => g.ui.toast(`${F.icon} ${who} dans la région (${this.mood(f)}, voir la carte).`, F.color), 4000);
      return;
    }
  }

  placeEnvoy(f, zone, x, y) {
    const g = this.game, T = CONFIG.TILE;
    const fig = new Player(x, y, FACTIONS[f].colors);
    fig.model.position.set(x / T, g.world.heightAt(x, y), y / T);
    g.scene.add(fig.model);
    this.envoy = { f, zone, x, y, model: fig.model };
    g.ui.buildMinimap();
  }

  // Invité : émissaire envoyé par l'hôte (voir shared.js)
  setRemote(e) {
    this.clearEnvoy();
    if (e && FACTIONS[e.f] && e.zone === this.game.regionId && isFinite(e.x) && isFinite(e.y)) this.placeEnvoy(e.f, e.zone, +e.x, +e.y);
  }

  // Hôte : un invité a choisi l'option i (-1 = Échap)
  remote(peer, i) {
    if (!this.envoy) return;
    this.peer = peer;
    try {
      const c = this.talk(true);
      if (i < 0) { if (c.cancel) c.cancel(); }
      else {
        const o = c.options[i];
        if (o && Shared.payFor(this.game, peer, o.cost)) o.fn();
      }
    } finally { this.peer = null; }
  }

  clearEnvoy() {
    if (!this.envoy) return;
    this.envoy.model.removeFromParent();
    this.envoy = null;
    if (this.game.ui) this.game.ui.buildMinimap();
  }

  tileColor(i) {
    const s = this.envoy, w = this.game.world, T = CONFIG.TILE;
    if (!s || s.zone !== this.game.regionId) return null;
    const x = i % w.w, y = Math.floor(i / w.w);
    return Math.abs(x - Math.floor(s.x / T)) <= 1 && Math.abs(y - Math.floor(s.y / T)) <= 1 ? FACTIONS[s.f].rgb : null;
  }

  near(px, py) {
    const s = this.envoy;
    return !!s && s.zone === this.game.regionId && !this.game.inside && !this.game.choice.isOpen
      && Math.hypot(s.x - px, s.y - py) < CONFIG.TILE * 1.5;
  }

  prompt() {
    const F = FACTIONS[this.envoy.f];
    return [`[E] Parler ${F.icon} ${F.name} (${this.mood(this.envoy.f)}, réputation ${this.rep()[this.envoy.f]})`, F.color];
  }

  // L'émissaire repart après la discussion
  leave() {
    const s = this.envoy;
    if (!s) return;
    this.envoy = null;
    this.game.ui.buildMinimap();
    setTimeout(() => s.model.removeFromParent(), 1500);
  }

  talk(build = false) {
    const s = this.envoy;
    if (!s) return null;
    const g = this.game, f = s.f, F = FACTIONS[f], m = this.mood(f), at = { x: s.x, y: s.y };
    const title = `${F.icon} ${F.name}`;
    const done = (fn) => () => { fn(); this.leave(); };
    let c;
    if (f === 'raiders') {
      c = m === 'hostile' ? {
        title, at,
        text: '« Tiens, tiens… Celui qui nous a doublés. Tu paies, ou on se sert nous-mêmes. »',
        options: [
          { label: 'Payer pour la paix', cost: { scrap: 12 }, fn: done(() => this.change(f, 25)) },
          { label: 'Te battre et fuir', fn: done(() => this.ambush()) },
        ],
        cancel: () => { this.ambush(); this.leave(); }, cancelText: '[Échap] s’enfuir (ils vont te tomber dessus)',
      } : {
        title, at,
        text: m === 'allié'
          ? '« Hé, l’ami ! On a récupéré de l’or dans les ruines. Ça t’intéresse ? »'
          : '« Ce secteur est à nous. Un petit péage, et tu passes sans problème. »',
        options: [
          { label: 'Payer le péage', cost: { scrap: 8 }, fn: done(() => this.change(f, 15)) },
          ...(m === 'allié' ? [{ label: 'Acheter 2 or', cost: { food: 4 }, fn: done(() => { this.giveRes('gold', 2); this.change(f, 5); }) }] : []),
          { label: 'Refuser et les menacer', fn: done(() => this.fightRaiders()) },
        ],
        cancel: () => { this.change(f, -10); this.leave(); }, cancelText: '[Échap] passer sans payer (ils n’aimeront pas ça)',
      };
    } else if (f === 'cult') {
      c = {
        title, at,
        text: m === 'hostile'
          ? '« L’impie revient… Le Grand Sommeil viendra te chercher. »'
          : '« Les morts marchent pour nous purifier, voyageur. Une offrande, et la Lumière te guérira. »',
        options: [
          { label: g.health.infected ? 'Offrande : guérir l’infection' : 'Offrande : soins et repos', cost: { food: 3 },
            fn: done(() => { this.blessing(); this.change(f, 20); }) },
          { label: 'Écouter le sermon', fn: done(() => { this.sermon(); this.change(f, 5); }) },
          { label: 'Les traiter de fous', fn: done(() => this.change(f, -20)) },
        ],
        cancel: () => this.leave(),
      };
    } else {
      const ms = g.stats.milMission;
      c = m === 'hostile' ? {
        title, at,
        text: '« Halte ! Tu es sur notre liste noire, civil. Un pas de plus et on tire. »',
        options: [
          { label: 'S’excuser et payer', cost: { scrap: 10, metal: 4 }, fn: done(() => this.change(f, 25)) },
          { label: 'Reculer', fn: done(() => {}) },
        ],
        cancel: () => this.leave(),
      } : {
        title, at,
        text: ms ? `« Ta mission tient toujours : encore ${this.missionLeft()} zombies à abattre. »`
          : '« Zone sous contrôle militaire. On échange du matériel contre de la ferraille, et on a du travail pour les volontaires. »',
        options: [
          { label: 'Acheter des antibiotiques', cost: { scrap: 12, metal: 4 }, fn: done(() => { this.giveItem('antibiotics', 1); this.change(f, 3); }) },
          { label: 'Acheter 3 conserves', cost: { scrap: 8 }, fn: done(() => { this.giveItem('canned_food', 3); this.change(f, 3); }) },
          ...(ms ? [] : [{ label: 'Accepter une mission', fn: done(() => this.startMission()) }]),
        ],
        cancel: () => this.leave(),
      };
    }
    if (build) return c;
    if (g.isClient) {   // invité : c'est l'hôte qui applique le choix (voir remote)
      c.remote = true;
      c.options.forEach((o, k) => { o.fn = () => Net.api.send('host', { t: 'fact', i: k }); });
      if (c.cancel) c.cancel = () => Net.api.send('host', { t: 'fact', i: -1 });
    }
    g.choice.open(c);
    return c;
  }

  giveRes(k, n) { this.game.addTeamRes(k, n); this.say(`+${n} ${RESOURCES[k].icon} ${RESOURCES[k].name}`, '#9fd8ff'); }
  giveItem(id, n) {
    if (this.peer) { Net.api.send(this.peer, { t: 'item', id, n }); return; }   // l'invité reçoit l'objet
    this.game.gear.give(id, n); this.game.onGearChanged(); this.game.ui.toast(`+${n} ${ITEMS[id].icon} ${ITEMS[id].name}`, '#9fd8ff');
  }

  // Pillards hostiles : ils te tabassent et te volent
  ambush() {
    const g = this.game;
    this.hurt(150);
    const stolen = this.steal(0.15);
    this.say(`🏴‍☠️ Les pillards te tombent dessus${stolen ? ` et volent ${stolen}` : ''} !`, '#ff9c8c');
  }

  // Refuser le péage : bagarre (on peut gagner leur butin)
  fightRaiders() {
    const g = this.game;
    this.hurt(120 + Math.floor(Math.random() * 120));
    if (Math.random() < 0.5) {
      g.addTeamRes('scrap', 10); g.addTeamRes('meat', 2);
      this.say('🥊 Tu les mets en fuite et tu récupères leur butin : +10 ferraille, +2 viandes.', '#9ff59f');
    } else {
      const stolen = this.steal(0.15);
      this.say(`🥊 Ils sont trop nombreux… ${stolen ? `Ils te prennent ${stolen}.` : 'Tu t’enfuis.'}`, '#ff9c8c');
    }
    this.change('raiders', -30);
  }

  // Vole une part de la ressource la plus abondante ; renvoie le texte
  steal(part) {
    const g = this.game, inv = g.player.inventory;
    const k = ['wood', 'scrap', 'metal', 'meat', 'fish', 'stone', 'leaves'].sort((a, b) => (inv[b] || 0) - (inv[a] || 0))[0];
    const n = Math.floor((inv[k] || 0) * part);
    if (n <= 0) return '';
    inv[k] -= n;
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    g.onGearChanged();
    return `${n} ${RESOURCES[k].icon}`;
  }

  blessing() {
    const g = this.game, h = g.health, inf = h.infected;
    if (this.peer) {
      Net.api.send(this.peer, { t: 'fx', k: 'heal' });
      this.say('🕯️ Une fumée âcre, des chants… Les fidèles soignent tes plaies et ta fièvre.', '#d9b0ff');
      return;
    }
    h.heal();
    h.fatigue = Math.max(0, h.fatigue - 40);
    Sound.play('heal');
    g.ui.toast(inf ? '🕯️ Une fumée âcre, des chants… et la fièvre tombe. L’infection a disparu.' : '🕯️ Les fidèles pansent tes plaies. Tu te sens reposé.', '#d9b0ff');
  }

  sermon() {
    const lines = [
      '« Les morts ne sont pas des monstres. Ce sont les vivants qui ont refusé le Grand Sommeil. Bientôt, la mer recouvrira les villes, et seuls les purs verront l’aube. »',
      '« Nous avons vu les premiers tomber à l’hôpital. Ils se sont relevés sans colère, sans peur. N’est-ce pas cela, la paix ? »',
      '« Chaque nuit, la Lumière nous parle à travers la radio. Elle dit qu’un bateau viendra. Pas pour tout le monde. »',
    ];
    const text = lines[Math.floor(Math.random() * lines.length)];
    if (this.peer) Net.api.send(this.peer, { t: 'fx', k: 'note', title: '🕯️ Sermon de la Secte', text });
    else this.game.ui.showNote('🕯️ Sermon de la Secte', text);
  }

  // ---------- Mission militaire ----------
  startMission() {
    const g = this.game, M = FACTION.mission;
    const need = M.min + Math.floor(Math.random() * (M.max - M.min + 1));
    g.stats.milMission = { need, start: g.stats.zombies || 0 };
    g.teamToast(`🎖️ Mission : abattre ${need} zombies (n’importe où). La récompense arrivera par radio.`, '#e8e08a');
    Save.save(g);
  }
  missionLeft() {
    const ms = this.game.stats.milMission;
    return ms ? Math.max(0, ms.need - ((this.game.stats.zombies || 0) - ms.start)) : 0;
  }

  // ---------- Nouveau jour (hôte ou solo) ----------
  onNewDay() {
    const g = this.game, rep = this.rep();
    if (rep.raiders <= FACTION.hostile || (rep.raiders < 0 && Math.random() < 0.3)) {
      const R = FACTION.raid, blocked = Math.min(0.75, g.builds.list.size * R.defense);
      if (Math.random() < R.chance) {
        if (Math.random() < blocked) g.teamToast('🏴‍☠️ Des pillards ont rôdé autour de la base cette nuit… les défenses les ont fait fuir.', '#ffc27a');
        else {
          const stolen = this.steal(R.steal);
          g.teamToast(`🏴‍☠️ Raid de pillards pendant la nuit${stolen ? ` : ils ont volé ${stolen}` : ''} ! (des défenses autour de la base les découragent)`, '#ff9c8c');
        }
      }
    }
    if (rep.cult <= FACTION.hostile && Math.random() < 0.5 && g.onIsland) {
      g.horde.noise(g.base.x, g.base.y, 40);
      g.teamToast('🕯️ Des chants résonnent dans la nuit : la Secte attire les zombies vers ta base !', '#d9b0ff');
    } else if (rep.cult >= FACTION.ally && Math.random() < 0.4) {
      this.giveItem('poultice', 1);
      g.ui.toast('🕯️ Un fidèle de la Secte a laissé une offrande devant ta porte.', '#d9b0ff');
    }
    if (rep.military >= FACTION.ally && Math.random() < 0.3) {
      g.gear.give('bullets', 15);
      g.onGearChanged();
      g.ui.toast('🎖️ Un hélicoptère militaire a largué une caisse : +15 munitions.', '#e8e08a');
    }
  }

  // Chaque image (hôte ou solo)
  update() {
    const g = this.game;
    if (this.envoy) this.envoy.model.rotation.y = Math.atan2(g.player.x - this.envoy.x, g.player.y - this.envoy.y);
    const ms = g.stats.milMission;
    if (g.isClient || !ms || this.missionLeft() > 0) return;
    g.stats.milMission = null;
    const R = FACTION.mission.reward;
    g.addTeamRes('scrap', R.scrap);
    g.gear.give('bullets', R.bullets);
    g.gear.give('antibiotics', R.antibiotics);
    g.onGearChanged();
    Sound.play('achievement');
    g.teamToast(`📻 « Mission accomplie, soldat. » Ravitaillement : +${R.scrap} ${RESOURCES.scrap.icon}, +${R.bullets} munitions, +1 💊.`, '#e8e08a');
    this.change('military', FACTION.mission.rep);
  }

  hudLine() {
    if (this.game.isClient) return (this.game.shared.remoteHud || {}).fac || '';
    const rep = this.rep(), ms = this.game.stats.milMission;
    const parts = Object.keys(FACTIONS).filter((f) => rep[f]).map((f) => `${FACTIONS[f].icon} ${rep[f] > 0 ? '+' : ''}${rep[f]}`);
    if (ms) parts.push(`🎯 ${this.missionLeft()} zombies`);
    return parts.join(' · ');
  }
}
