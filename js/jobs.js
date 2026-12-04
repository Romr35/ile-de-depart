// ============================================================
//  Métiers et talents (personnels : pas partagés en coop).
//
//  Deux niveaux de progression :
//   - XP de métier : chaque métier (bûcheron, mineur, récupérateur,
//     chasseur, pêcheur, combattant) gagne de l'XP quand on fait son
//     travail, monte de niveau (1 à 10) et donne ses bonus de base.
//     Chaque niveau gagné = 1 point pour l'arbre de talents du métier.
//   - XP générale : toute action en rapporte (récolter, chasser, pêcher,
//     tuer, fabriquer). Chaque niveau général = 1 point pour les talents
//     généraux (statistiques du personnage).
//
//  Pour ajouter un métier : une entrée dans JOBS (avec ses talents),
//  puis l'XP par action dans JOB_XP.
//  Effets des talents (fx) :
//   power  : dégâts en plus sur ces objets (stats de OBJ_INFO) par rang
//   luck   : chance d'avoir 1 ressource en plus sur ces objets, par rang
//   loot   : chance en plus de trouver ce butin rare (voir LOOT), par rang
//   mul    : multiplicateur (zombieDmg, animalDmg, huntYield, bite, fishDouble, treasure, moveSpeed)
//   stat   : point de statistique du personnage (voir STATS dans gear.js)
// ============================================================
const WOOD_STATS = ['trees', 'pines', 'logs', 'barricades'];
const ROCK_STATS = ['rocks', 'boulders', 'copperVeins', 'ironVeins', 'silverVeins', 'goldVeins'];
const SCRAP_STATS = ['debris', 'wrecks', 'ruins', 'cars', 'dumpsters', 'safes'];

const JOBS = {
  lumberjack: {
    name: 'Bûcheron', icon: '🪓', color: '#b5874a',
    work: 'Couper des arbres, des sapins et des troncs',
    bonus: (l) => `${l * 3} % de chance d'avoir 1 bois en plus`,
    talents: [
      { id: 'lj_power', name: 'Coups de hache', icon: '💥', max: 3, req: 2, fx: { power: WOOD_STATS, n: 1 }, desc: (r) => `+${r} dégât(s) sur le bois` },
      { id: 'lj_more', name: 'Fagots', icon: '🪵', max: 3, req: 3, fx: { luck: WOOD_STATS, n: 0.1 }, desc: (r) => `+${r * 10} % de chance de bois en plus` },
      { id: 'lj_sap', name: 'Saigneur d’arbres', icon: '🍯', max: 3, req: 5, fx: { loot: 'sap', n: 0.03 }, desc: (r) => `+${r * 3} % de chance de sève` },
    ],
  },
  miner: {
    name: 'Mineur', icon: '⛏️', color: '#a9bdd2',
    work: 'Casser des rochers et des filons',
    bonus: (l) => `${l * 4} % de chance d'avoir 1 pierre ou minerai en plus${l >= 3 ? ` · +${Math.floor(l / 3)} dégât(s) sur la roche` : ''}`,
    talents: [
      { id: 'mi_power', name: 'Bras de fer', icon: '💥', max: 3, req: 2, fx: { power: ROCK_STATS, n: 1 }, desc: (r) => `+${r} dégât(s) sur la roche` },
      { id: 'mi_more', name: 'Œil du prospecteur', icon: '🔍', max: 3, req: 3, fx: { luck: ROCK_STATS, n: 0.1 }, desc: (r) => `+${r * 10} % de chance de minerai en plus` },
      { id: 'mi_whet', name: 'Tailleur de pierre', icon: '🔷', max: 3, req: 5, fx: { loot: 'whetstone', n: 0.03 }, desc: (r) => `+${r * 3} % de chance de pierre à aiguiser` },
    ],
  },
  scavenger: {
    name: 'Récupérateur', icon: '🔧', color: '#d0a47a',
    work: 'Démonter épaves, voitures, débris, ruines et coffres-forts',
    bonus: (l) => `${l * 3} % de chance d'avoir 1 ferraille en plus`,
    talents: [
      { id: 'sc_power', name: 'Levier', icon: '💥', max: 3, req: 2, fx: { power: SCRAP_STATS, n: 1 }, desc: (r) => `+${r} dégât(s) sur la ferraille` },
      { id: 'sc_more', name: 'Fouilleur', icon: '🔩', max: 3, req: 3, fx: { luck: SCRAP_STATS, n: 0.1 }, desc: (r) => `+${r * 10} % de chance de ferraille en plus` },
      { id: 'sc_plates', name: 'Blindeur', icon: '🔰', max: 3, req: 5, fx: { loot: 'plates', n: 0.03 }, desc: (r) => `+${r * 3} % de chance de plaques renforcées` },
    ],
  },
  hunter: {
    name: 'Chasseur', icon: '🏹', color: '#c98a4a',
    work: 'Chasser les animaux (cerfs, sangliers, lapins)',
    bonus: (l) => `+${l * 10} % de viande et de cuir · +${l * 5} % de dégâts sur les animaux`,
    talents: [
      { id: 'hu_dmg', name: 'Pisteur', icon: '🎯', max: 3, req: 2, fx: { mul: 'animalDmg', n: 0.1 }, desc: (r) => `+${r * 10} % de dégâts sur les animaux` },
      { id: 'hu_yield', name: 'Dépeceur', icon: '🥩', max: 3, req: 3, fx: { mul: 'huntYield', n: 0.15 }, desc: (r) => `+${r * 15} % de viande et de cuir` },
      { id: 'hu_grease', name: 'Fondeur de graisse', icon: '🧈', max: 3, req: 5, fx: { loot: 'grease', n: 0.08 }, desc: (r) => `+${r * 8} % de chance de graisse` },
    ],
  },
  fisher: {
    name: 'Pêcheur', icon: '🎣', color: '#6fb6d8',
    work: 'Pêcher au bord de l’eau (canne à pêche)',
    bonus: (l) => `Ça mord ${l * 6} % plus vite · ${l * 4} % de chance d'avoir 2 poissons`,
    talents: [
      { id: 'fi_bite', name: 'Patience', icon: '⏳', max: 3, req: 2, fx: { mul: 'bite', n: 0.1 }, desc: (r) => `Ça mord ${r * 10} % plus vite` },
      { id: 'fi_double', name: 'Coup double', icon: '🐟', max: 3, req: 3, fx: { mul: 'fishDouble', n: 0.08 }, desc: (r) => `+${r * 8} % de chance d'avoir 2 poissons` },
      { id: 'fi_treasure', name: 'Chercheur d’épaves', icon: '💎', max: 3, req: 5, fx: { mul: 'treasure', n: 0.05 }, desc: (r) => `+${r * 5} % de chance de caisse ou de trésor (canne en cuivre ou mieux)` },
    ],
  },
  slayer: {
    name: 'Combattant', icon: '🧟', color: '#d65a4a',
    work: 'Tuer des zombies',
    bonus: (l) => `+${l * 4} % de dégâts sur les zombies · +${l * 3} % de chance de trouver des balles`,
    talents: [
      { id: 'sl_dmg', name: 'Rage', icon: '😤', max: 3, req: 2, fx: { mul: 'zombieDmg', n: 0.06 }, desc: (r) => `+${r * 6} % de dégâts sur les zombies` },
      { id: 'sl_def', name: 'Garde', icon: '🛡️', max: 3, req: 3, fx: { stat: 'defense', n: 1 }, desc: (r) => `+${r} défense` },
      { id: 'sl_teeth', name: 'Chasseur de trophées', icon: '🦷', max: 3, req: 5, fx: { loot: 'teeth', n: 0.05 }, desc: (r) => `+${r * 5} % de chance de dents` },
    ],
  },
};

// Talents généraux (points = niveau général - 1)
const GENERAL = {
  name: 'Survivant', icon: '⭐', color: '#ffe07a',
  talents: [
    { id: 'g_def', name: 'Peau dure', icon: '🛡️', max: 5, req: 2, fx: { stat: 'defense', n: 1 }, desc: (r) => `+${r} défense` },
    { id: 'g_atk', name: 'Instinct de survie', icon: '⚔️', max: 5, req: 2, fx: { stat: 'attack', n: 1 }, desc: (r) => `+${r} attaque` },
    { id: 'g_speed', name: 'Jambes légères', icon: '👟', max: 5, req: 3, fx: { stat: 'speed', n: 1, mul: 'moveSpeed', k: 0.03 }, desc: (r) => `+${r} vitesse (+${r * 3} % de vitesse de marche)` },
    { id: 'g_agi', name: 'Réflexes', icon: '🤸', max: 5, req: 3, fx: { stat: 'agility', n: 1 }, desc: (r) => `+${r} agilité` },
    { id: 'g_res', name: 'Endurance', icon: '💪', max: 5, req: 4, fx: { stat: 'resistance', n: 1 }, desc: (r) => `+${r} résistance` },
    { id: 'g_str', name: 'Costaud', icon: '🏋️', max: 5, req: 4, fx: { stat: 'strength', n: 1 }, desc: (r) => `+${r} force` },
    { id: 'g_luck', name: 'Chanceux', icon: '🍀', max: 5, req: 6, fx: { luck: 'all', n: 0.03 }, desc: (r) => `+${r * 3} % de chance de ressource en plus partout` },
  ],
};

// XP gagnée par action (XP de métier ; la même quantité va à l'XP générale)
const JOB_XP = {
  trees: ['lumberjack', 4], pines: ['lumberjack', 6], logs: ['lumberjack', 6], barricades: ['lumberjack', 4],
  rocks: ['miner', 6], boulders: ['miner', 10], copperVeins: ['miner', 9], ironVeins: ['miner', 12], silverVeins: ['miner', 18], goldVeins: ['miner', 26],
  debris: ['scavenger', 4], ruins: ['scavenger', 5], wrecks: ['scavenger', 8], cars: ['scavenger', 8], dumpsters: ['scavenger', 8], safes: ['scavenger', 14],
  zombies: ['slayer', 10],
  rabbit: ['hunter', 8], deer: ['hunter', 16], boar: ['hunter', 22],
  fish: ['fisher', 12],
};

const JOB_MAX = 10;
const GEN_MAX = 25;
// XP totale pour atteindre le niveau l (niveau 1 = 0 XP, niveau 10 = 2 250 XP)
const jobXpFor = (l) => 25 * (l - 1) * l;
const genXpFor = (l) => 40 * (l - 1) * l;
const ALL_TALENTS = {};
for (const id in JOBS) for (const t of JOBS[id].talents) ALL_TALENTS[t.id] = { ...t, tree: id };
for (const t of GENERAL.talents) ALL_TALENTS[t.id] = { ...t, tree: 'general' };

class Jobs {
  constructor() {
    this.xp = {};
    for (const id in JOBS) this.xp[id] = 0;
    this.gxp = 0;          // XP générale
    this.t = {};           // talents appris : id -> rang
  }

  serialize() { return { ...this.xp, _g: this.gxp, _t: { ...this.t } }; }

  load(data) {
    if (!data) return;
    for (const id in JOBS) this.xp[id] = Math.max(0, Number(data[id]) || 0);
    // Partie d'avant les talents : l'XP générale part de la somme des métiers
    this.gxp = data._g != null ? Math.max(0, Number(data._g) || 0) : Object.values(this.xp).reduce((a, b) => a + b, 0);
    for (const k in data._t || {}) if (ALL_TALENTS[k]) this.t[k] = clamp(data._t[k] | 0, 0, ALL_TALENTS[k].max);
  }

  levelOf(xp, max, f) { let l = 1; while (l < max && xp >= f(l + 1)) l++; return l; }
  level(id) { return this.levelOf(this.xp[id], JOB_MAX, jobXpFor); }
  get glevel() { return this.levelOf(this.gxp, GEN_MAX, genXpFor); }

  // Bonus = niveau - 1 (0 au niveau 1, 9 au niveau 10)
  rank(id) { return this.level(id) - 1; }

  progress(id) {
    const l = this.level(id);
    if (l >= JOB_MAX) return 1;
    const a = jobXpFor(l), b = jobXpFor(l + 1);
    return (this.xp[id] - a) / (b - a);
  }
  get gprogress() {
    const l = this.glevel;
    if (l >= GEN_MAX) return 1;
    return (this.gxp - genXpFor(l)) / (genXpFor(l + 1) - genXpFor(l));
  }

  // Ajoute de l'XP pour une action (clé de JOB_XP). Renvoie { job, up, gup } (niveaux gagnés ou null).
  gainFor(action, mult = 1) {
    const j = JOB_XP[action];
    if (!j) return null;
    const up = this.gain(j[0], j[1] * mult);
    return { up, gup: this.gainGeneral(j[1] * mult) };
  }

  gain(id, xp) {
    if (!JOBS[id]) return null;
    const before = this.level(id);
    this.xp[id] += xp;
    const after = this.level(id);
    return after > before ? after : null;
  }

  gainGeneral(xp) {
    const before = this.glevel;
    this.gxp += xp;
    return this.glevel > before ? this.glevel : null;
  }

  // ---------- Talents ----------
  treeLevel(tree) { return tree === 'general' ? this.glevel : this.level(tree); }
  talentsOf(tree) { return tree === 'general' ? GENERAL.talents : JOBS[tree].talents; }
  spent(tree) { return this.talentsOf(tree).reduce((s, t) => s + (this.t[t.id] || 0), 0); }
  points(tree) { return this.treeLevel(tree) - 1 - this.spent(tree); }
  r(id) { return this.t[id] || 0; }

  // Pourquoi on ne peut pas apprendre ce talent ('' = possible)
  learnBlock(id) {
    const t = ALL_TALENTS[id];
    if (!t) return '?';
    if (this.r(id) >= t.max) return 'Rang maximum';
    if (this.treeLevel(t.tree) < t.req) return `Niveau ${t.req} requis`;
    if (this.points(t.tree) <= 0) return 'Pas de point de talent';
    return '';
  }
  learn(id) {
    if (this.learnBlock(id)) return false;
    this.t[id] = this.r(id) + 1;
    return true;
  }

  // Somme d'un effet sur tous les talents appris
  fxSum(test) {
    let s = 0;
    for (const k in this.t) {
      const t = ALL_TALENTS[k], v = test(t.fx);
      if (v) s += v * this.t[k];
    }
    return s;
  }
  power(stat) { return this.fxSum((f) => (f.power && f.power.includes(stat) ? f.n : 0)); }
  luckFor(stat) { return this.fxSum((f) => (f.luck && (f.luck === 'all' || f.luck.includes(stat)) ? f.n : 0)); }
  lootBonus(res) { return this.fxSum((f) => (f.loot === res ? f.n : 0)); }
  mul(key) { return 1 + this.fxSum((f) => (f.mul === key ? (f.k != null ? f.k : f.n) : 0)); }
  stat(key) { return this.fxSum((f) => (f.stat === key ? f.n : 0)); }

  // Bonus utilisés par le jeu (métier + talents)
  damageVsZombies() { return (1 + this.rank('slayer') * 0.04) * this.mul('zombieDmg'); }
  damageVsAnimals() { return (1 + this.rank('hunter') * 0.05) * this.mul('animalDmg'); }
  mineExtraChance() { return this.rank('miner') * 0.04; }
  extraChance(stat) {
    const j = JOB_XP[stat];
    const base = !j ? 0 : j[0] === 'miner' ? this.mineExtraChance() : j[0] === 'lumberjack' || j[0] === 'scavenger' ? this.rank(j[0]) * 0.03 : 0;
    return base + this.luckFor(stat);
  }
  ammoBonus() { return this.rank('slayer') * 0.03; }
  huntYield() { return (1 + this.rank('hunter') * 0.1) * this.mul('huntYield'); }
  biteSpeed() { return (1 + this.rank('fisher') * 0.06) * this.mul('bite'); }
  doubleFishChance() { return this.rank('fisher') * 0.04 + (this.mul('fishDouble') - 1); }

  // ---------- Affichage (onglet Talents de l'inventaire) ----------
  bar(l, max, p, color, xpText) {
    return `<div class="job-bar"><i style="width:${Math.round(p * 100)}%;background:${color}"></i></div>
      <div class="job-info">${l >= max ? 'Niveau max' : xpText}</div>`;
  }

  treeHtml(tree) {
    const pts = this.points(tree), lvl = this.treeLevel(tree);
    return this.talentsOf(tree).map((t) => {
      const r = this.r(t.id), block = this.learnBlock(t.id), locked = lvl < t.req;
      return `<div class="talent${r ? ' on' : ''}${locked ? ' locked' : ''}">
        <div class="talent-icon">${t.icon}</div>
        <div class="talent-text"><b>${t.name} <small>${r}/${t.max}</small></b>
          <span>${t.desc(Math.max(1, r))}${r < t.max && r ? ` → rang ${r + 1} : ${t.desc(r + 1)}` : ''}</span>
          ${locked ? `<em>🔒 Niveau ${t.req}</em>` : ''}</div>
        <button class="small" data-talent="${t.id}" ${block ? `disabled title="${block}"` : ''}>${r >= t.max ? '✔' : '+1'}</button>
      </div>`;
    }).join('') + `<p class="note-small">${pts > 0 ? `⭐ ${pts} point(s) à dépenser` : 'Monte de niveau pour gagner des points'}</p>`;
  }

  // tab : 'general' ou un métier
  talentsHtml(tab) {
    const gl = this.glevel;
    const gen = `<div class="job gen">
        <div class="job-head"><span>${GENERAL.icon} Niveau général</span><b style="color:${GENERAL.color}">Niv. ${gl}</b></div>
        ${this.bar(gl, GEN_MAX, this.gprogress, GENERAL.color, `${Math.floor(this.gxp)} / ${genXpFor(gl + 1)} XP · toutes les actions`)}
      </div>`;
    const tabs = ['general', ...Object.keys(JOBS)].map((id) => {
      const j = id === 'general' ? GENERAL : JOBS[id], pts = this.points(id);
      return `<button class="ttab${tab === id ? ' on' : ''}" data-ttab="${id}" title="${j.name}">${j.icon}${pts > 0 ? '<i></i>' : ''}</button>`;
    }).join('');
    let head = '';
    if (tab !== 'general') {
      const j = JOBS[tab], l = this.level(tab);
      head = `<div class="job">
        <div class="job-head"><span>${j.icon} ${j.name}</span><b style="color:${j.color}">Niv. ${l}</b></div>
        ${this.bar(l, JOB_MAX, this.progress(tab), j.color, `${Math.floor(this.xp[tab])} / ${jobXpFor(l + 1)} XP`)}
        <div class="job-info">${j.work}</div>
        ${l > 1 ? `<div class="job-bonus">${j.bonus(l - 1)}</div>` : ''}
      </div>`;
    } else head = '<h4 class="ttitle">⭐ Talents généraux</h4>';
    return gen + `<div class="ttabs">${tabs}</div>` + head + this.treeHtml(tab);
  }

  // Résumé des métiers (onglet Personnage)
  html() {
    return Object.entries(JOBS).map(([id, j]) => {
      const l = this.level(id);
      return `<div class="job"><div class="job-head"><span>${j.icon} ${j.name}</span><b style="color:${j.color}">Niv. ${l}</b></div>
        <div class="job-bar"><i style="width:${Math.round(this.progress(id) * 100)}%;background:${j.color}"></i></div></div>`;
    }).join('');
  }
}
