// ============================================================
//  Zombies qui errent sur l'île + santé du joueur.
//
//  Tous les réglages sont dans ZOMBIE et HEALTH : pour rendre le jeu
//  plus dur plus tard, augmente damage, infectChance, count, chaseSpeed…
//
//  - Les zombies errent au hasard, et poursuivent un joueur qui
//    s'approche (aggroRange). Ils n'entrent pas dans la base ni
//    dans les campements des PNJ (zones sûres).
//  - Chaque coup enlève `damage` PV, avec `infectChance` de chance
//    d'infecter. Infecté : on perd des PV régulièrement jusqu'à ce
//    qu'Henri le docteur nous soigne.
//  - On les tue avec E (dégâts = puissance de la base + équipement).
//  En coop, c'est l'hôte qui fait bouger les zombies ; chacun gère
//  sa propre santé.
// ============================================================
const ZOMBIE = {
  count: 50,            // zombies en même temps (si la région n'en donne pas, voir REGIONS)
  groupMin: 1,          // les zombies se déplacent en groupes de groupMin à groupMax
  groupMax: 11,
  groupSpread: 2.2,     // un zombie qui s'écarte de plus de N cases revient vers son groupe
  // Évolution : chaque « jour de survie » (daySeconds de jeu), les zombies se renforcent
  evolve: { daySeconds: 600, hpPerDay: 0.08, hpMax: 2.5, speedPerDay: 0.03, speedMax: 1.4, extraPerDay: 3, extraMax: 30 },
  hp: 30,               // points de vie d'un zombie (×5 depuis la 0.13.3)
  wanderSpeed: 28,      // vitesse quand il erre (pixels/s)
  chaseSpeed: 92,       // vitesse de poursuite (le joueur fait 170)
  aggroRange: 6.5,      // distance (cases) à laquelle il te repère
  loseRange: 11,        // distance (cases) à laquelle il abandonne
  attackRange: 26,      // distance (pixels) pour frapper
  attackCooldown: 1.2,  // secondes entre deux coups
  damage: 1,            // PV enlevés par coup
  infectChance: 0.02,   // 2 % de chance d'infection par morsure
  respawnDelay: 25,     // secondes avant qu'un zombie tué réapparaisse
  spawnMinDist: 16,     // distance minimale (cases) d'un joueur pour apparaître
  drop: { res: 'scrap', min: 1, max: 2 },
  ammoChance: 0.3,      // chance de trouver 1 à 3 balles sur un zombie tué
  // Bruit : les zombies qui l'entendent viennent voir (rayon en cases, voir Horde.noise)
  noise: { pistol: 13, shotgun: 15, rifle: 18, metal: 5, chop: 3, upgrade: 8 },
  investigateSpeed: 60, // vitesse quand il va voir un bruit (pixels/s)
  // Assaut de la base : chaque jour de survie à partir du 2e, à la moitié du jour, les zombies
  // les plus proches (base + perDay × jour, max) marchent sur la base, et y entrent.
  siege: { at: 0.5, warn: 30, base: 4, perDay: 2, max: 20, speed: 75, reward: 8 },
  // Horde migratoire : une fois par jour (au quart du jour), un gros groupe traverse la région d'un bord
  // à l'autre. Visible sur la carte ; un leurre sonore (builds.js) la détourne.
  migration: { at: 0.25, min: 12, max: 20, speed: 42, spread: 2.5 },
  investigateTime: 12,  // secondes avant d'abandonner
  colors: { skin: '#7f9a68', jacket: '#4a4f5a', pants: '#3a3a44', hair: '#2a2a22', mask: '#5d4a3a', boots: '#2a2620' },
};

// Variantes : le type dépend du numéro du zombie (le même chez l'hôte et les invités).
//  hp / chase = multiplicateurs ; tint = teinte de la peau (émissive, anciens modèles en blocs seulement) ; sx/sy = silhouette
const ZOMBIE_TYPES = {
  walker:   { name: 'Rôdeur',   hp: 1,   chase: 1,    nightChase: 1,   sx: 1,    sy: 1,    tint: null },
  runner:   { name: 'Coureur',  hp: 0.7, chase: 1.25, nightChase: 1.6, sx: 0.85, sy: 1.02, tint: '#5a1010' },
  bloater:  { name: 'Gonflé',   hp: 1.6, chase: 0.7,  nightChase: 0.7, sx: 1.35, sy: 0.95, tint: '#3a5a10', gas: true },
  screamer: { name: 'Hurleur',  hp: 0.8, chase: 1.1,  nightChase: 1.2, sx: 0.9,  sy: 1.05, tint: '#5a5a62', scream: 12 },
  armored:  { name: 'Zombie en armure', hp: 2.5, chase: 0.9, nightChase: 1,   sx: 1.1,  sy: 1,    tint: '#10203a' },
};
const ZOMBIE_TYPE_CYCLE = ['walker', 'runner', 'walker', 'bloater', 'walker', 'armored', 'walker', 'screamer', 'runner', 'walker'];
// Ce qu'ils étaient avant : le butin dépend de leur ancienne vie (décidé par l'hôte).
//  res = ressources d'équipe { id: [min, max] }, items = [[id, chance, min, max]], ammo = [min, max]
const ZOMBIE_LIVES = {
  postman:    { name: 'facteur zombie',    items: [['letter', 1, 1, 2]], res: { leather: [0, 1] } },
  doctor:     { name: 'médecin zombie',    items: [['poultice', 0.6, 1, 2], ['antibiotics', 0.45, 1, 1]] },
  cook:       { name: 'cuisinier zombie',  items: [['meat_grilled', 0.8, 1, 2], ['stew', 0.15, 1, 1]] },
  worker:     { name: 'ouvrier zombie',    res: { scrap: [2, 4], metal: [0, 2] } },
  lumberjack: { name: 'bûcheron zombie',   res: { wood: [3, 6] } },
  police:     { name: 'policier zombie',   ammo: [3, 8] },
  soldier:    { name: 'soldat zombie',     ammo: [6, 14], res: { metal: [1, 2] } },
};
const ZOMBIE_LIFE_CHANCE = 0.6;    // part des rôdeurs et coureurs qui ont une ancienne vie reconnaissable
const ZOMBIE_LIFE_KEYS = ['postman', 'doctor', 'cook', 'worker', 'lumberjack'];

// Ancienne vie : décidée par le numéro du zombie, donc la même chez l'hôte et les invités
// (son modèle 3D en dépend : tenue de facteur, blouse de médecin…).
function zombieLifeFor(id, type) {
  const h = (((id + 1) * 2654435761) >>> 0) / 4294967296;     // 0..1, fixe pour ce numéro
  if (type === 'armored') return h < 0.5 ? 'police' : 'soldier';
  if (type !== 'walker' && type !== 'runner') return null;     // gonflés et hurleurs : leur propre allure
  if (h >= ZOMBIE_LIFE_CHANCE) return null;
  return ZOMBIE_LIFE_KEYS[Math.floor((h / ZOMBIE_LIFE_CHANCE) * ZOMBIE_LIFE_KEYS.length)];
}

// Lettres jamais distribuées (trouvées sur les facteurs)
// Histoire par l'environnement : journaux intimes et dessins d'enfants (ruines, lieux à fouiller)
const JOURNALS = [
  'Jour 1. Les sirènes ont sonné toute la nuit. Papa dit que ce n’est rien, qu’on va juste rester à la maison quelques jours.',
  'Jour 3. Plus d’électricité. Les voisins d’en face sont partis vers le port avec leurs valises. Ils n’ont pas fermé la porte.',
  'Jour 6. On entend gratter contre le portail le soir. J’ai cloué des planches aux fenêtres du bas. Ça tient.',
  'Jour 9. La radio parle d’un bateau qui viendrait chercher les gens sur la côte. On part demain à l’aube, avec ce qu’on peut porter.',
  'Jour 12. On a perdu Lucie dans la cohue près du ponton. Si quelqu’un lit ceci : elle a sept ans, un manteau jaune. Je l’attends ici.',
  'Jour 15. Le bateau n’est jamais venu. J’ai appris à faire du feu sans fumée et à marcher sans bruit. On s’habitue à tout, sauf au silence.',
  'Dernière page. Si tu trouves ce carnet, garde le feu allumé et ne dors jamais seul. Et si tu croises un manteau jaune… dis-lui que je l’aime.',
];
const DRAWINGS = [
  'Une maison, un grand soleil, et quatre bonshommes qui se tiennent la main. En dessous, écrit en gros : « MA FAMILLE ».',
  'Des bonshommes verts aux bras tendus, et une petite fille cachée dans un arbre. Elle sourit. Au dos : « je suis plus forte que eux ».',
  'Un bateau sur une mer toute bleue, avec plein de gens dessus qui font coucou. Un manteau jaune, colorié avec soin.',
  'Un chien noir devant une porte, la gueule ouverte. « Rex nous protège la nuit », écrit en lettres maladroites.',
  'Un feu de camp et des étoiles. Autour, des gens assis qui mangent. Quelqu’un a écrit dans un coin : « un jour ce sera comme ça ».',
];
const READ_DOCS = {
  letter:  { pool: () => LETTERS,  title: '✉️ Lettre jamais distribuée', stat: 'letters' },
  journal: { pool: () => JOURNALS, title: '📔 Journal intime',           stat: 'journals' },
  drawing: { pool: () => DRAWINGS, title: '🖍️ Dessin d’enfant',          stat: 'drawings' },
};
const DOC_RUIN_CHANCE = 0.08;   // chance de trouver un journal ou un dessin en fouillant une ruine

const LETTERS = [
  'Maman, on a réussi à rejoindre le camp du stade. Il y a de l’eau et des gardes. Ne viens pas par le pont, il est tombé. Je t’embrasse. — Léo',
  'Monsieur Garnier, votre colis est arrivé au bureau de poste. Merci de venir le retirer avant le 14. (Personne n’est jamais venu.)',
  'Chère Annie, les radios disent que l’île est sûre. On prend le bateau demain à l’aube. Garde-nous deux places près du feu.',
  'Si quelqu’un lit ceci : la clinique a des médicaments dans la réserve du fond. La porte est barricadée de l’intérieur. Frappez trois fois.',
  'Papa, le chien a mordu un voisin qui était bizarre. Le chien va bien. Le voisin, non. On part chez tante Rose.',
  'Facture n° 4471 : électricité, impayée. Dernier avis avant coupure. (La coupure a eu lieu, pour tout le monde.)',
  'Je ne sais pas si ce courrier partira un jour. J’ai planté des tomates derrière la caserne. S’il pleut, elles pousseront sans moi.',
];
// Nourriture qui pourrit : part perdue à chaque nouveau jour de survie (voir Game.spoilFood)
const FOOD_SPOIL = { meat: 0.5, fish: 0.5, meat_grilled: 0.25, fish_grilled: 0.25, stew: 0.2, vegetables: 0.25 };
// Part perdue arrondie au hasard (1 ragoût seul : 20 % de chance de le perdre)
const rotCount = (n, p) => { const x = n * p; return Math.floor(x) + (Math.random() < x - Math.floor(x) ? 1 : 0); };
const ZOMBIE_GAS = { radius: 1.7, time: 5, every: 0.5, damage: 4, infect: 0.04 };   // nuage du gonflé

const HEALTH = {
  max: 1000,
  infectEvery: 3,       // l'infection enlève 1 PV toutes les 3 s
  infectDamage: 1,
  baseRegen: 3,         // PV regagnés par seconde dans la zone de la base
  // Infection progressive : on a `duration` secondes pour se soigner, sinon on se transforme.
  // at = part du temps écoulé où l'étape commence ; drain = PV perdus toutes les 3 s ; slow = vitesse
  // Fatigue (0 à 100) : monte en jeu, 100 après `full` secondes sans dormir (2 jours de survie).
  // Lit de la base : repos complet, sans risque. Sac de couchage : repos partiel, et les
  // zombies peuvent te surprendre (moins près de la base, plus la nuit).
  fatigue: {
    full: 1200,
    stages: [
      { at: 60, name: 'Fatigué', slow: 0.92 },
      { at: 85, name: 'Épuisé',  slow: 0.78, dim: true },
    ],
    minSleep: 20,          // en dessous : « tu n'as pas sommeil »
    campRest: 55,          // fatigue enlevée par un somme sur le sac de couchage
    campHeal: 0.4,         // part des PV max regagnée
    ambush: 0.3,           // risque d'être surpris dehors…
    ambushNight: 0.5,      // … la nuit
    ambushBase: 0.08,      // … dans la zone de la base
    ambushTruck: 0.05,     // … dans la couchette du camion (repos complet)
    ambushNoise: 22,       // portée du « bruit » qui attire les zombies sur toi
    nearZombies: 12,       // impossible de dormir avec un zombie à moins de 12 cases
  },
  infection: {
    duration: 480,
    stages: [
      { at: 0,    name: 'Fièvre légère',  drain: 1, slow: 1 },
      { at: 0.4,  name: 'Forte fièvre',   drain: 2, slow: 0.85 },
      { at: 0.75, name: 'Hallucinations', drain: 3, slow: 0.75, halluc: true },
    ],
  },
};

// ------------------------------------------------------------
//  Santé du joueur local
// ------------------------------------------------------------
class Health {
  constructor() {
    this.hp = HEALTH.max;
    this.infected = false;
    this.infectT = 0;
    this.flash = 0;       // flash rouge à l'écran quand on est touché
    this.fatigue = 0;     // 0 reposé … 100 épuisé
  }

  serialize() { return { hp: Math.round(this.hp), infected: this.infected, it: Math.round(this.infectTime || 0), fa: Math.round(this.fatigue) }; }

  load(data) {
    if (!data) return;
    this.hp = clamp(data.hp || HEALTH.max, 1, HEALTH.max);
    this.infected = !!data.infected;
    this.infectTime = clamp(+data.it || 0, 0, HEALTH.infection.duration - 30);
    this.fatigue = clamp(+data.fa || 0, 0, 100);
  }

  // Étape de fatigue (ou null)
  get tiredStage() {
    let s = null;
    for (const st of HEALTH.fatigue.stages) if (this.fatigue >= st.at) s = st;
    return s;
  }

  // Étape de l'infection en cours (ou null), et temps restant avant la transformation
  get stage() {
    if (!this.infected) return null;
    const I = HEALTH.infection, k = (this.infectTime || 0) / I.duration;
    let s = I.stages[0];
    for (const st of I.stages) if (k >= st.at) s = st;
    return s;
  }
  get timeLeft() { return Math.max(0, HEALTH.infection.duration - (this.infectTime || 0)); }
  get slowMul() {
    const s = this.stage, t = this.tiredStage;
    return (s ? s.slow : 1) * (t ? t.slow : 1);
  }

  // Renvoie true si le joueur vient d'être infecté
  hurt(amount) {
    this.hp = Math.max(0, this.hp - amount);
    this.flash = 0.35;
    if (!this.infected && Math.random() < ZOMBIE.infectChance) {
      this.infected = true;
      return true;
    }
    return false;
  }

  heal(full = true) {
    if (full) this.hp = HEALTH.max;
    this.cure();
  }

  cure() {
    this.infected = false;
    this.infectT = 0;
    this.infectTime = 0;
    this.turned = false;
  }

  // inBase : régénération dans la zone de la base
  update(dt, inBase, healMul = 1) {
    if (this.flash > 0) this.flash -= dt;
    this.fatigue = Math.min(100, this.fatigue + 100 / HEALTH.fatigue.full * dt);
    if (this.infected) {
      this.infectTime = (this.infectTime || 0) + dt;
      if (this.infectTime >= HEALTH.infection.duration) this.turned = true;   // trop tard : on se transforme
      this.infectT += dt;
      while (this.infectT >= HEALTH.infectEvery) {
        this.infectT -= HEALTH.infectEvery;
        this.hp = Math.max(0, this.hp - HEALTH.infectDamage * this.stage.drain);
      }
    } else if (inBase && this.hp < HEALTH.max) {
      this.hp = Math.min(HEALTH.max, this.hp + HEALTH.baseRegen * healMul * dt);
    }
  }
}

// ------------------------------------------------------------
//  Un zombie
// ------------------------------------------------------------
class Zombie {
  constructor(id) {
    this.id = id;
    this.alive = false;
    this.dying = 0;          // animation de mort
    this.type = ZOMBIE_TYPE_CYCLE[id % ZOMBIE_TYPE_CYCLE.length];
    this.kind = ZOMBIE_TYPES[this.type];
    this.hp = ZOMBIE.hp * this.kind.hp;
    this.screamCd = 0;
    this.baseLife = zombieLifeFor(id, this.type);
    this.life = this.baseLife;
    // même squelette que le joueur ; modèle selon l'ancienne vie, sinon selon le type
    this.body = new Player(0, 0, ZOMBIE.colors, 'zombie', this.baseLife || this.type);
    this.model = this.body.model;
    if (this.kind.tint) {
      this.model.traverse((o) => {
        if (!o.isMesh || !o.material || !o.material.emissive) return;
        // Zombies réalistes : pas de teinte, chaque type a son propre modèle (maigre, gros, casque…)
        if ((o.material.name || '').startsWith('zr_')) return;
        o.material = o.material.clone();
        o.material.emissive.set(this.kind.tint);
        o.material.emissiveIntensity = 0.6;
      });
    }
    this.model.visible = false;
    // Pas de hache pour les zombies
    for (const c of this.body.armR.children) if (c.type === 'Group') c.visible = false;
    this.wanderT = 0;
    this.wanderDir = { x: 0, y: 0 };
    this.target = null;      // joueur poursuivi
    this.growlT = 3 + Math.random() * 6;
    this.localCd = 0;        // délai avant de pouvoir frapper le joueur local
    this.attackT = 0;        // animation d'attaque
    this.pulse = 0;          // petit sursaut quand il est touché
    this.respawnT = 0;
    this.tx = 0; this.ty = 0; // position reçue de l'hôte (coop)
  }

  get x() { return this.body.x; }
  get y() { return this.body.y; }

  spawn(x, y) {
    this.life = this.baseLife;     // ancienne vie (fixe, voir zombieLifeFor)
    this.alive = true;
    this.dying = 0;
    this.maxHp = Math.round(ZOMBIE.hp * this.kind.hp * (this.evo || 1));   // evo : renfort selon le jour (hôte)
    this.hp = this.maxHp;
    this.body.x = this.tx = x;
    this.body.y = this.ty = y;
    this.target = null;
    this.noise = null;       // bruit entendu : { x, y, t }
    this.siege = false;      // fait partie d'un assaut de la base
    this.home = null;        // gardien d'un lieu (voir places.js) : { x, y, r }
    this.migrate = null;     // membre d'une horde migratoire (Horde.mig)
    this.slowT = 0;          // ralenti (fosse à pieux)
    this.model.visible = true;
    this.model.rotation.x = 0;
    this.model.scale.set(0.9 * this.kind.sx, 0.9 * this.kind.sy, 0.9 * this.kind.sx);
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.dying = 1;
    this.respawnT = ZOMBIE.respawnDelay;
  }

  hide() {
    this.alive = false;
    this.dying = 0;
    this.model.visible = false;
  }

  // Animation (bras tendus, démarche lente, chute à la mort)
  animate(dt, world) {
    if (this.dying > 0) {
      this.dying -= dt;
      const k = 1 - Math.max(0, this.dying);           // 0 -> 1
      this.model.rotation.x = -Math.min(1, k * 2) * (Math.PI / 2);
      this.model.position.y = world.heightAt(this.x, this.y) - Math.max(0, k - 0.5) * 0.8;
      if (this.dying <= 0) this.model.visible = false;
      return;
    }
    if (!this.alive) return;
    this.body.syncModel(world, dt);
    const s = Math.sin(this.body.walkT * 7);
    const lunge = this.attackT > 0 ? Math.sin((this.attackT / 0.3) * Math.PI) * 0.6 : 0;
    this.body.armL.rotation.x = -1.35 + s * 0.15 - lunge;
    this.body.armR.rotation.x = -1.45 - s * 0.15 - lunge;
    this.body.body.rotation.z = Math.sin(this.body.walkT * 3.5) * 0.08; // démarche bancale
    const p = this.pulse > 0 ? 1 + this.pulse * 0.8 : 1;
    this.model.scale.setScalar(0.9 * p);
    if (this.pulse > 0) this.pulse -= dt;
    if (this.attackT > 0) this.attackT -= dt;
  }
}

// ------------------------------------------------------------
//  Tous les zombies de l'île
// ------------------------------------------------------------
class Horde {
  constructor(game) {
    this.game = game;
    // Assez de zombies pour la région la plus infestée ; seuls les 'active' premiers sont utilisés ici.
    const max = Math.max(ZOMBIE.count, ...Object.values(REGIONS).map((r) => r.zombies || 0)) + ZOMBIE.evolve.extraMax;
    this.zombies = Array.from({ length: max }, (_, i) => new Zombie(i));
    for (const z of this.zombies) game.scene.add(z.model);
  }

  // Hôte ou solo : c'est cette fenêtre qui décide où vont les zombies
  get authority() { return !this.game.isClient; }

  // Jour de survie (1, 2, 3…) et renforts qui vont avec
  get day() { return Math.floor(this.game.playTime / ZOMBIE.evolve.daySeconds) + 1; }
  get evolve() {
    const E = ZOMBIE.evolve, d = this.day - 1;
    return {
      hp: Math.min(E.hpMax, 1 + d * E.hpPerDay),
      speed: Math.min(E.speedMax, 1 + d * E.speedPerDay),
      extra: Math.min(E.extraMax, d * E.extraPerDay),
    };
  }

  // Nombre de zombies dans la région actuelle (voir REGIONS), plus les renforts du jour
  get active() {
    const r = REGIONS[this.game.regionId];
    return Math.min(this.zombies.length, (r ? r.zombies : ZOMBIE.count) + this.evolve.extra);
  }

  // Nouveau jour : les zombies en plus arrivent en groupes
  addNewGroups() {
    const list = this.zombies.filter((z) => z.id < this.active && !z.group && !z.alive);
    for (let i = 0; i < list.length;) {
      const size = Math.min(randInt(ZOMBIE.groupMin, ZOMBIE.groupMax), list.length - i);
      const group = { members: list.slice(i, i + size), dir: { x: 0, y: 0 }, wanderT: 0, cx: 0, cy: 0, alive: 0 };
      for (const z of group.members) z.group = group;
      (this.groups = this.groups || []).push(group);
      this.spawnGroup(group);
      i += size;
    }
  }

  // Premier placement (hôte ou solo) : des groupes de groupMin à groupMax zombies
  populate() {
    if (!this.authority) return;
    this.groups = [];
    const list = this.zombies.filter((z) => z.id < this.active);
    for (let i = 0; i < list.length;) {
      const size = Math.min(randInt(ZOMBIE.groupMin, ZOMBIE.groupMax), list.length - i);
      const group = { members: list.slice(i, i + size), dir: { x: 0, y: 0 }, wanderT: 0, cx: 0, cy: 0, alive: 0 };
      for (const z of group.members) z.group = group;
      this.groups.push(group);
      this.spawnGroup(group);
      i += size;
    }
  }

  // Fait (ré)apparaître tous les zombies morts d'un groupe, ensemble
  spawnGroup(group) {
    const T = CONFIG.TILE, w = this.game.world;
    const dead = group.members.filter((z) => !z.alive);
    const evo = this.evolve.hp;
    for (const z of dead) z.evo = evo;
    const p = dead.length ? this.spawnPoint(dead[0]) : null;
    if (!p) { for (const z of dead) z.respawnT = 3; return; }
    dead.forEach((z, i) => {
      let spot = null;
      for (let k = 0; k < 30 && !spot; k++) {
        // le premier au centre, les autres autour (de plus en plus loin si ça bloque)
        const a = Math.random() * Math.PI * 2, d = (i === 0 && k === 0 ? 0 : 0.7 + Math.random() * (1.6 + k * 0.1)) * T;
        const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d, r = z.body.rectAt(x, y);
        if (!w.collidesRect(r.x, r.y, r.w, r.h) && !this.isSafe(x, y)) spot = { x, y };
      }
      if (spot) { z.spawn(spot.x, spot.y); z.noise = null; } else z.respawnT = 3;
    });
  }

  // Changement de région : tous les zombies disparaissent, puis de nouveaux arrivent
  reset() {
    for (const z of this.zombies) {
      z.hide();
      z.target = null;
      z.respawnT = 0;
    }
    this.populate();
  }

  // Zones où les zombies n'entrent pas : la base et les campements
  isSafe(x, y) {
    const g = this.game, T = CONFIG.TILE;
    if (g.regionId !== 'island') {            // autre région : seul le ponton est sûr
      const p = g.world.pier;
      return !!p && Math.hypot(x - (p.tx + 0.5) * T, y - (p.ty + 0.5) * T) < 3.5 * T;
    }
    if (Math.hypot(x - g.base.x, y - g.base.y) < (CONFIG.BASE_ZONE_RADIUS + 0.6) * T) return true;
    for (const n of g.npcs) if (Math.hypot(x - n.x, y - n.y) < 3.5 * T) return true;
    return false;
  }

  // Joueurs que les zombies peuvent poursuivre
  players() {
    const g = this.game, list = [];
    if (g.state !== 'title') list.push({ id: g.myId, x: g.player.x, y: g.player.y });
    if (g.coop && g.coop.isHost) {
      for (const p of g.coop.peers.values()) list.push({ id: p.id, x: p.tx, y: p.ty });
    }
    return list;
  }

  // Un zombie seul (sans groupe) réapparaît
  respawn(z) {
    z.evo = this.evolve.hp;
    const p = this.spawnPoint(z);
    if (p) z.spawn(p.x, p.y);
    else z.respawnT = 3; // pas de place pour l'instant : on réessaie plus tard
  }

  // Point d'apparition libre, loin des joueurs et de la base (ou null)
  spawnPoint(z) {
    const g = this.game, w = g.world, T = CONFIG.TILE;
    const players = this.players();
    for (let tries = 0; tries < 200; tries++) {
      const tx = 2 + Math.floor(Math.random() * (w.w - 4));
      const ty = 2 + Math.floor(Math.random() * (w.h - 4));
      const t = w.tiles[w.idx(tx, ty)];
      if (TILE_INFO[t].solid || w.objects[w.idx(tx, ty)]) continue;
      const x = (tx + 0.5) * T, y = (ty + 0.5) * T;
      if (this.isSafe(x, y)) continue;
      if (g.regionId === 'island' && Math.hypot(x - g.base.x, y - g.base.y) < 10 * T) continue;
      if (players.some((p) => Math.hypot(p.x - x, p.y - y) < ZOMBIE.spawnMinDist * T)) continue;
      const r = z.body.rectAt(x, y);
      if (w.collidesRect(r.x, r.y, r.w, r.h)) continue;
      return { x, y };
    }
    return null;
  }

  // Intelligence (hôte ou solo)
  think(z, dt, players) {
    const T = CONFIG.TILE, w = this.game.world;

    // Cible : le joueur le plus proche à portée
    const range = (z.target ? ZOMBIE.loseRange : ZOMBIE.aggroRange) * T * (this.game.sightMul || 1);   // brouillard
    let best = null, bestD = range;
    for (const p of players) {
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    // Hurleur : en te repérant, il appelle la horde
    if (best && !z.target && z.kind.scream && z.screamCd <= 0) {
      z.screamCd = 25;
      const n = this.noise(z.x, z.y, z.kind.scream);
      if (Math.hypot(this.game.player.x - z.x, this.game.player.y - z.y) < 14 * T) {
        Sound.play('zombie');
        this.game.ui.toast(`😱 Un hurleur appelle la horde ! (${n} zombie${n > 1 ? 's' : ''})`, '#ff9c8c');
      }
    }
    if (z.screamCd > 0) z.screamCd -= dt;
    // Un zombie du groupe te repère : les autres arrivent
    if (best && !z.target && z.group) {
      for (const m of z.group.members) {
        if (m !== z && m.alive && !m.target) m.noise = { x: best.x, y: best.y, t: ZOMBIE.investigateTime };
      }
    }
    z.target = best;
    // Neige : un zombie qui tombe sur des traces fraîches les suit
    if (!best && !z.noise && !z.siege) {
      z.trackT = (z.trackT || 0) - dt;
      if (z.trackT <= 0) {
        z.trackT = 0.5;
        const tr = this.game.weather.trackTarget(z.x, z.y);
        if (tr) z.noise = { x: tr.x, y: tr.y, t: 6 };
      }
    }

    let move = { x: 0, y: 0 }, speed = ZOMBIE.wanderSpeed;
    if (best) {
      if (bestD > 18) {
        move = { x: (best.x - z.x) / bestD, y: (best.y - z.y) / bestD };
        speed = ZOMBIE.chaseSpeed * (REGIONS[this.game.regionId].night ? z.kind.nightChase : z.kind.chase) * this.evolve.speed;
      } else {
        z.body.lookAt(best.x, best.y);
      }
    } else if (z.siege) {
      // Assaut : droit sur la base
      const b = this.game.base, dx = b.x - z.x, dy = b.y - z.y, d = Math.hypot(dx, dy);
      if (d > T * 1.5) { move = { x: dx / d, y: dy / d }; speed = ZOMBIE.siege.speed * this.evolve.speed; }
    } else if (z.noise) {
      // Va voir d'où vient le bruit
      z.noise.t -= dt;
      const dx = z.noise.x - z.x, dy = z.noise.y - z.y, d = Math.hypot(dx, dy);
      if (d < T || z.noise.t <= 0) z.noise = null;
      else { move = { x: dx / d, y: dy / d }; speed = ZOMBIE.investigateSpeed; }
    } else if (z.migrate) {
      // Horde migratoire : vers le leurre s'il y en a un, sinon vers l'autre bord
      const m = z.migrate, goal = m.lure || m.dest;
      const gx = goal.x + z.migOff.x, gy = goal.y + z.migOff.y, dx = gx - z.x, dy = gy - z.y, d = Math.hypot(dx, dy);
      if (d > T * 0.8) { move = { x: dx / d, y: dy / d }; speed = ZOMBIE.migration.speed * this.evolve.speed; }
    } else if (z.home) {
      // Gardien : reste autour de son lieu
      const dx = z.home.x - z.x, dy = z.home.y - z.y, d = Math.hypot(dx, dy);
      if (d > z.home.r) move = { x: dx / d, y: dy / d };
      else {
        z.wanderT -= dt;
        if (z.wanderT <= 0) {
          z.wanderT = 2 + Math.random() * 3;
          const a = Math.random() * Math.PI * 2;
          z.wanderDir = Math.random() < 0.4 ? { x: 0, y: 0 } : { x: Math.cos(a), y: Math.sin(a) };
        }
        move = z.wanderDir;
      }
    } else if (z.group && z.group.alive > 1) {
      // Errance en groupe : même direction que les autres, et on revient si on s'écarte
      const gr = z.group, dx = gr.cx - z.x, dy = gr.cy - z.y, d = Math.hypot(dx, dy);
      move = d > ZOMBIE.groupSpread * T ? { x: dx / d, y: dy / d } : gr.dir;
    } else {
      z.wanderT -= dt;
      if (z.wanderT <= 0) {
        z.wanderT = 2 + Math.random() * 4;
        const a = Math.random() * Math.PI * 2;
        z.wanderDir = Math.random() < 0.35 ? { x: 0, y: 0 } : { x: Math.cos(a), y: Math.sin(a) };
      }
      move = z.wanderDir;
    }

    if (z.slowT > 0) { z.slowT -= dt; speed *= 0.4; }   // fosse à pieux
    const px = z.x, py = z.y;
    z.body.update(dt, move, w, speed / CONFIG.PLAYER_SPEED);
    // Bloqué par une barricade (ou un baril) : il tape dessus
    if (z.buildCd > 0) z.buildCd -= dt;
    if ((best || z.noise || z.siege) && (move.x || move.y) && !(z.buildCd > 0)
        && Math.hypot(z.x - px, z.y - py) < speed * dt * 0.35) {
      const b = this.game.builds.blockerNear(z.x, z.y, T * 0.9);
      if (b) {
        z.buildCd = ZOMBIE.attackCooldown;
        z.attackT = 0.3;
        z.body.lookAt(b.x, b.y);
        this.game.builds.damage(b, BUILD.zombieHit * this.evolve.hp);
      }
    }
    if (!z.siege && this.isSafe(z.x, z.y) && !this.isSafe(px, py)) {   // ne rentre pas dans les zones sûres (sauf assaut)
      z.body.x = px; z.body.y = py;
      z.wanderT = 0;
    }
    if (!best && (z.x === px && z.y === py) && (move.x || move.y)) {   // bloqué : autre direction
      z.wanderT = 0;
      if (z.group) z.group.wanderT = 0;
    }
  }

  // Horde migratoire (hôte ou solo)
  updateMigration(g, dt) {
    const M = ZOMBIE.migration, T = CONFIG.TILE, D = ZOMBIE.evolve.daySeconds, day = this.day, w = g.world;
    const m = this.mig;
    if (m) {
      const alive = m.members.filter((z) => z.alive && z.migrate === m);
      m.sendT = (m.sendT || 0) - dt;
      if (alive.length) {
        m.x = alive.reduce((a, z) => a + z.x, 0) / alive.length;
        m.y = alive.reduce((a, z) => a + z.y, 0) / alive.length;
      }
      const arrived = Math.hypot(m.x - m.dest.x, m.y - m.dest.y) < 4 * T;
      if (!alive.length || arrived || m.zone !== g.regionId) {
        for (const z of alive) z.migrate = null;
        this.mig = null;
        g.migView = null;
        if (g.coop) Net.api.broadcast({ t: 'mig', on: 0 });
        if (!alive.length && m.zone === g.regionId) g.teamToast('🏆 La horde migratoire est décimée !', '#9ff59f');
        return;
      }
      g.migView = { x: m.x, y: m.y, n: alive.length };
      if (g.coop && m.sendT <= 0) { m.sendT = 1; Net.api.broadcast({ t: 'mig', on: 1, x: Math.round(m.x), y: Math.round(m.y), n: alive.length }); }
      return;
    }
    if (g.state !== 'playing' || g.pendingBase || (g.stats.migDay || 0) >= day) return;
    if (g.playTime - (day - 1) * D < M.at * D) return;
    g.stats.migDay = day;
    // départ : le bord le plus loin des joueurs ; arrivée : le bord d'en face
    const players = this.players(), px = players.reduce((a, p) => a + p.x, 0) / players.length, py = players.reduce((a, p) => a + p.y, 0) / players.length;
    // un point libre dans une bande près d'un bord (side : 0 gauche, 1 droite, 2 haut, 3 bas)
    const edgePoint = (side) => {
      for (let k = 0; k < 300; k++) {
        const depth = 5 + Math.random() * 12, along = 0.2 + Math.random() * 0.6;
        const tx = side === 0 ? depth : side === 1 ? w.w - depth : along * w.w;
        const ty = side === 2 ? depth : side === 3 ? w.h - depth : along * w.h;
        const x = tx * T, y = ty * T, r = this.zombies[0].body.rectAt(x, y);
        const t = w.getTile(Math.floor(tx), Math.floor(ty));
        if (t === TILE.WATER || t === TILE.DEEP_WATER || w.collidesRect(r.x, r.y, r.w, r.h) || this.isSafe(x, y)) continue;
        return { x, y };
      }
      return null;
    };
    const horiz = Math.random() < 0.5;
    const from = horiz ? (px > w.w * T / 2 ? 0 : 1) : (py > w.h * T / 2 ? 2 : 3);
    const start = edgePoint(from), dest = edgePoint(from ^ 1);
    if (!start || !dest) return;
    const n = randInt(M.min, M.max);
    const list = this.zombies.filter((z) => z.alive && z.id < this.active && !z.target && !z.home && !z.siege && !z.migrate)
      .sort((a, b) => Math.hypot(b.x - px, b.y - py) - Math.hypot(a.x - px, a.y - py)).slice(0, n);
    if (list.length < 5) return;
    const mig = { zone: g.regionId, x: start.x, y: start.y, dest, lure: null, members: [] };
    for (const z of list) {
      let spot = null;
      for (let k = 0; k < 40 && !spot; k++) {
        const sp = M.spread * (1 + k / 10);
        const x = start.x + (Math.random() - 0.5) * 2 * sp * T, y = start.y + (Math.random() - 0.5) * 2 * sp * T, r = z.body.rectAt(x, y);
        if (!w.collidesRect(r.x, r.y, r.w, r.h) && !this.isSafe(x, y)) spot = { x, y };
      }
      if (!spot) continue;
      z.body.x = z.tx = spot.x; z.body.y = z.ty = spot.y;
      z.migrate = mig;
      z.migOff = { x: spot.x - start.x, y: spot.y - start.y };
      z.noise = null;
      if (z.group) { z.group.members = z.group.members.filter((o) => o !== z); z.group = null; }
      mig.members.push(z);
    }
    if (mig.members.length < 5) { for (const z of mig.members) z.migrate = null; return; }
    this.mig = mig;
    Sound.play('zombie');
    g.teamToast(`🧟 Une horde migratoire de ${mig.members.length} zombies traverse la région (cercle rouge sur la carte) : évite-la, ou détourne-la avec un leurre sonore 📢.`, '#ff9c8c');
  }

  // Assaut de la base (hôte ou solo, sur l'île) : une fois par jour de survie à partir du 2e
  updateSiege(g) {
    const S = ZOMBIE.siege, day = this.day, D = ZOMBIE.evolve.daySeconds;
    if (this.siegeOn && !this.zombies.some((z) => z.alive && z.siege)) {
      this.siegeOn = false;
      g.addTeamRes('scrap', S.reward);
      g.teamToast(`🏆 Assaut repoussé ! La base tient bon (+${S.reward} ferraille).`, '#9ff59f');
    }
    if (g.state === 'title' || g.pendingBase || g.regionId !== 'island' || day < 2) return;
    if ((g.stats.siegeDay || 0) >= day) return;
    const t = g.playTime - (day - 1) * D, at = S.at * D;
    if (t >= at - S.warn && this.warnedDay !== day) {
      this.warnedDay = day;
      Sound.play('zombie');
      g.teamToast('📢 Des grognements approchent : une horde va attaquer ta base ! Barricades, pièges, fil à canettes…', '#ffb07a');
    }
    if (t < at) return;
    g.stats.siegeDay = day;
    const n = Math.min(S.max, S.base + S.perDay * day), b = g.base;
    const list = this.zombies.filter((z) => z.alive && z.id < this.active && !z.target && !z.siege)
      .sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y)).slice(0, n);
    for (const z of list) { z.siege = true; z.noise = null; }
    if (!list.length) return;
    this.siegeOn = true;
    Sound.play('zombie');
    g.teamToast(`☠️ Assaut ! ${list.length} zombies marchent sur ta base…`, '#ff9c8c');
  }

  // Bruit en (x, y) : les zombies à moins de `radius` cases viennent voir.
  // Hôte ou solo seulement (un invité envoie { t: 'noise' } à l'hôte). Renvoie le nombre de zombies attirés.
  noise(x, y, radius) {
    if (!this.authority) return 0;
    const T = CONFIG.TILE, r = radius * T * (this.game.noiseMul || 1);   // noiseMul : la pluie masque le bruit
    let n = 0;
    for (const z of this.zombies) {
      if (!z.alive || z.target || z.id >= this.active) continue;
      if (Math.hypot(z.x - x, z.y - y) > r) continue;
      // un peu d'imprécision : ils viennent « par là »
      z.noise = { x: x + (Math.random() - 0.5) * 2 * T, y: y + (Math.random() - 0.5) * 2 * T, t: ZOMBIE.investigateTime };
      n++;
    }
    return n;
  }

  // Nuage toxique d'un gonflé (chez tout le monde : chacun gère sa santé)
  addGas(x, y) {
    if (!this.gases) this.gases = [];
    this.gases.push({ x, y, t: ZOMBIE_GAS.time, tick: 0 });
  }

  updateGases(dt) {
    const g = this.game, T = CONFIG.TILE, p = g.player;
    if (!this.gases || !this.gases.length) return;
    for (const gas of this.gases) {
      gas.t -= dt;
      gas.tick -= dt;
      if (gas.tick > 0) continue;
      gas.tick = ZOMBIE_GAS.every;
      g.effects.burst(g.to3D(gas.x + (Math.random() - 0.5) * T * 2, gas.y + (Math.random() - 0.5) * T * 2, 0.5), '#9acd32', 8);
      if (g.state === 'playing' && !g.inside && Math.hypot(p.x - gas.x, p.y - gas.y) < ZOMBIE_GAS.radius * T) {
        g.hurtPlayer(ZOMBIE_GAS.damage);
        if (!g.health.infected && Math.random() < ZOMBIE_GAS.infect && !g.dev.god) {
          g.health.infected = true;
          Sound.play('infect');
          g.ui.toast('🤢 Le gaz du gonflé t’a infecté ! Va voir Henri le docteur.', '#b5e06a');
        }
      }
    }
    this.gases = this.gases.filter((gas) => gas.t > 0);
  }

  // Centre de chaque groupe et direction d'errance commune
  updateGroups(dt) {
    for (const gr of this.groups || []) {
      let n = 0, sx = 0, sy = 0;
      for (const m of gr.members) if (m.alive) { n++; sx += m.x; sy += m.y; }
      gr.alive = n;
      if (n) { gr.cx = sx / n; gr.cy = sy / n; }
      gr.wanderT -= dt;
      if (gr.wanderT <= 0) {
        gr.wanderT = 3 + Math.random() * 5;
        const a = Math.random() * Math.PI * 2;
        gr.dir = Math.random() < 0.3 ? { x: 0, y: 0 } : { x: Math.cos(a), y: Math.sin(a) };
      }
    }
  }

  update(dt) {
    const g = this.game;
    this.updateGases(dt);
    if (this.authority) {
      this.updateGroups(dt);
      // Nouveau jour de survie : message, et les renforts arrivent
      const day = this.day;
      if (this.lastDay && day > this.lastDay && g.state !== 'title') {
        g.ui.toast(`☠️ Jour ${day} : les zombies sont plus forts, plus rapides et plus nombreux…`, '#ff9c8c');
        this.addNewGroups();
        g.spoilFood();
        if (!g.isClient) {
          g.survivors.onNewDay();
          g.factions.onNewDay();
          g.evac.onNewDay();
          if (g.regionId === 'island' && !g.survivors.waiting) g.survivors.onRegion('island');
        }
      }
      this.lastDay = day;
      this.updateSiege(g);
      this.updateMigration(g, dt);
    }
    const players = this.authority ? this.players() : null;
    const k = 1 - Math.exp(-12 * dt);

    const active = this.active;
    for (const z of this.zombies) {
      if (this.authority && z.id >= active) {   // en trop pour cette région
        if (z.alive) z.hide();
        continue;
      }
      if (this.authority) {
        if (!z.alive && z.dying <= 0 && z.respawnT > 0) {
          z.respawnT -= dt;
          // En groupe : on attend que tout le groupe soit mort, puis il revient ensemble
          if (z.respawnT <= 0) {
            if (!z.group) this.respawn(z);
            else if (z.group.members.some((m) => m.alive)) z.respawnT = 4;
            else this.spawnGroup(z.group);
          }
        }
        if (z.alive) this.think(z, dt, players);
      } else if (z.alive) {
        // Invité : on suit les positions envoyées par l'hôte
        const b = z.body;
        if (Math.hypot(z.tx - b.x, z.ty - b.y) > CONFIG.TILE * 4) { b.x = z.tx; b.y = z.ty; }
        else { b.x += (z.tx - b.x) * k; b.y += (z.ty - b.y) * k; }
        if (b.moving) b.walkT += dt; else b.walkT = 0;
      }
      z.animate(dt, g.world);

      // Grognement quand un zombie proche te poursuit
      if (z.alive && g.state === 'playing') {
        z.growlT -= dt;
        const d = Math.hypot(z.x - g.player.x, z.y - g.player.y) / CONFIG.TILE;
        if (z.growlT <= 0) {
          z.growlT = 4 + Math.random() * 6;
          if (d < 8) Sound.play('zombie');
        }
      }
      if (z.localCd > 0) z.localCd -= dt;
    }
  }

  // Coups portés au joueur local (chaque joueur gère sa propre santé)
  attackLocal(game) {
    const me = game.player;
    for (const z of this.zombies) {
      if (!z.alive || z.localCd > 0) continue;
      if (Math.hypot(z.x - me.x, z.y - me.y) > ZOMBIE.attackRange) continue;
      z.localCd = ZOMBIE.attackCooldown;
      z.attackT = 0.3;
      z.body.lookAt(me.x, me.y);
      game.hurtPlayer(ZOMBIE.damage);
    }
  }

  // Zombie le plus proche à portée de coup
  nearest(x, y, range) {
    let best = null, bestD = range;
    for (const z of this.zombies) {
      if (!z.alive) continue;
      const d = Math.hypot(z.x - x, z.y - y);
      if (d < bestD) { bestD = d; best = z; }
    }
    return best;
  }

  // Hôte : positions envoyées aux invités
  snapshot() {
    const r = (v) => Math.round(v);
    return this.zombies.filter((z) => z.alive).map((z) => [
      z.id, r(z.x), r(z.y), Math.round(z.body.dir.x * 10) / 10, Math.round(z.body.dir.y * 10) / 10,
      z.body.moving ? 1 : 0,
    ]);
  }

  // Invité : applique les positions de l'hôte
  applySnapshot(list) {
    const seen = new Set();
    for (const [id, x, y, dx, dy, moving] of list) {
      const z = this.zombies[id];
      if (!z) continue;
      seen.add(id);
      if (!z.alive && z.dying > 0) continue;   // vieux message : il est en train de mourir
      if (!z.alive) z.spawn(x, y);
      z.tx = x; z.ty = y;
      z.body.moving = !!moving;
      if (dx || dy) z.body.dir = { x: dx, y: dy };
    }
    for (const z of this.zombies) if (z.alive && !seen.has(z.id)) z.hide();
  }
}
