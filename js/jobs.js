// ============================================================
//  Métiers : chasseur, mineur, pêcheur, tueur de zombies.
//  Chaque métier gagne de l'expérience (XP) quand on fait son travail,
//  monte de niveau (1 à 10) et donne des bonus.
//  Les métiers sont propres à chaque joueur (pas partagés en coop).
//
//  Pour ajouter un métier : une entrée dans JOBS, puis appeler
//  game.jobs.gain('id', xp) là où le travail est fait.
// ============================================================
const JOBS = {
  hunter: {
    name: 'Chasseur', icon: '🏹', color: '#c98a4a',
    work: 'Chasser les animaux (cerfs, sangliers, lapins)',
    // bonus(l) : texte affiché pour le niveau l
    bonus: (l) => `+${l * 10} % de viande et de cuir · +${l * 5} % de dégâts sur les animaux`,
  },
  miner: {
    name: 'Mineur', icon: '⛏️', color: '#a9bdd2',
    work: 'Casser des rochers et des filons',
    bonus: (l) => `${l * 4} % de chance d'avoir 1 pierre ou minerai en plus${l >= 3 ? ` · +${Math.floor(l / 3)} dégât(s) sur la roche` : ''}`,
  },
  fisher: {
    name: 'Pêcheur', icon: '🎣', color: '#6fb6d8',
    work: 'Pêcher au bord de l’eau (canne à pêche)',
    bonus: (l) => `Ça mord ${l * 6} % plus vite · ${l * 4} % de chance d'avoir 2 poissons`,
  },
  slayer: {
    name: 'Tueur de zombies', icon: '🧟', color: '#d65a4a',
    work: 'Tuer des zombies',
    bonus: (l) => `+${l * 4} % de dégâts sur les zombies · +${l * 3} % de chance de trouver des balles`,
  },
};

// XP gagnée par action
const JOB_XP = {
  rocks: ['miner', 6], boulders: ['miner', 10], copperVeins: ['miner', 9], ironVeins: ['miner', 12], silverVeins: ['miner', 18], goldVeins: ['miner', 26],
  zombies: ['slayer', 10],
  rabbit: ['hunter', 8], deer: ['hunter', 16], boar: ['hunter', 22],
  fish: ['fisher', 12],
};

const JOB_MAX = 10;
// XP totale pour atteindre le niveau l (niveau 1 = 0 XP, niveau 10 = 2 250 XP)
const jobXpFor = (l) => 25 * (l - 1) * l;

class Jobs {
  constructor() {
    this.xp = {};
    for (const id in JOBS) this.xp[id] = 0;
  }

  serialize() { return { ...this.xp }; }

  load(data) {
    if (!data) return;
    for (const id in JOBS) this.xp[id] = Math.max(0, Number(data[id]) || 0);
  }

  level(id) {
    let l = 1;
    while (l < JOB_MAX && this.xp[id] >= jobXpFor(l + 1)) l++;
    return l;
  }

  // Bonus = niveau - 1 (0 au niveau 1, 9 au niveau 10)
  rank(id) { return this.level(id) - 1; }

  // Progression vers le niveau suivant (0..1)
  progress(id) {
    const l = this.level(id);
    if (l >= JOB_MAX) return 1;
    const a = jobXpFor(l), b = jobXpFor(l + 1);
    return (this.xp[id] - a) / (b - a);
  }

  // Ajoute de l'XP pour une action (clé de JOB_XP). Renvoie le nouveau niveau s'il a monté.
  gainFor(action, mult = 1) {
    const j = JOB_XP[action];
    return j ? this.gain(j[0], j[1] * mult) : null;
  }

  gain(id, xp) {
    if (!JOBS[id]) return null;
    const before = this.level(id);
    this.xp[id] += xp;
    const after = this.level(id);
    return after > before ? after : null;
  }

  // Bonus utilisés par le jeu
  damageVsZombies() { return 1 + this.rank('slayer') * 0.04; }
  damageVsAnimals() { return 1 + this.rank('hunter') * 0.05; }
  mineExtraChance() { return this.rank('miner') * 0.04; }
  ammoBonus() { return this.rank('slayer') * 0.03; }
  huntYield() { return 1 + this.rank('hunter') * 0.1; }
  biteSpeed() { return 1 + this.rank('fisher') * 0.06; }
  doubleFishChance() { return this.rank('fisher') * 0.04; }

  // HTML du panneau des métiers (dans l'inventaire)
  html() {
    return Object.entries(JOBS).map(([id, j]) => {
      const l = this.level(id), p = Math.round(this.progress(id) * 100);
      const next = l >= JOB_MAX ? 'Niveau max' : `${Math.floor(this.xp[id])} / ${jobXpFor(l + 1)} XP`;
      return `<div class="job">
        <div class="job-head"><span>${j.icon} ${j.name}</span><b style="color:${j.color}">Niv. ${l}</b></div>
        <div class="job-bar"><i style="width:${p}%;background:${j.color}"></i></div>
        <div class="job-info">${j.work} — ${next}</div>
        ${l > 1 ? `<div class="job-bonus">${j.bonus(l - 1)}</div>` : ''}
      </div>`;
    }).join('');
  }
}
