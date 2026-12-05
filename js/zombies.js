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

// Icône au-dessus d'un zombie : 1 = « ? » (il cherche), 2 = « ! » (il t'a repéré). Matériaux partagés.
const ZOMBIE_MARKS = {};
function zombieMark(kind) {
  if (ZOMBIE_MARKS[kind]) return ZOMBIE_MARKS[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.font = 'bold 54px sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineWidth = 8;
  x.strokeStyle = 'rgba(0,0,0,0.75)';
  x.fillStyle = kind === 2 ? '#ff4a3a' : '#ffd23a';
  const t = kind === 2 ? '!' : '?';
  x.strokeText(t, 32, 35);
  x.fillText(t, 32, 35);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (ZOMBIE_MARKS[kind] = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
}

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
        if (/^(zr|hy)_/.test(o.material.name || '')) return;   // et modèles Hunyuan (texture complète)
        o.material = o.material.clone();
        o.material.emissive.set(this.kind.tint);
        o.material.emissiveIntensity = 0.6;
      });
    }
    this.model.visible = false;
    // « ? » (il cherche) et « ! » (il t'a vu) au-dessus de la tête
    this.icon = 0;
    this.mark = new THREE.Sprite(zombieMark(1));
    this.mark.scale.set(0.42, 0.42, 1);
    this.mark.position.y = 2.0;
    this.mark.visible = false;
    this.mark.renderOrder = 10;
    this.model.add(this.mark);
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
    this.memory = null;      // dernier endroit où il a vu (ou entendu) sa proie
    this.spot = 0;           // 0 → 1 : il est en train de te repérer
    this.alertT = 0; this.icon = 0; this.path = null; this.sideT = 0;
    this.model.visible = true;
    this.model.rotation.x = 0;
    this.model.scale.set(0.9 * this.kind.sx, 0.9 * this.kind.sy, 0.9 * this.kind.sx);
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.icon = 0;
    this.dying = 1;
    this.respawnT = ZOMBIE.respawnDelay;
  }

  hide() {
    this.alive = false;
    this.dying = 0;
    this.icon = 0;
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
    this.mark.visible = this.alive && this.icon > 0;
    if (this.mark.visible) {
      this.mark.material = zombieMark(this.icon);
      this.mark.position.y = 2.0 + Math.sin(performance.now() / 160) * 0.05;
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
      z.memory = null;
      z.respawnT = 0;
    }
    this.pvel = {};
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

  // ------------------------------------------------------------
  //  Intelligence (hôte ou solo). Les invités reçoivent juste les positions (snapshot).
  //  - Vue : un cône devant lui, bloqué par les ruines, voitures, rochers… (les arbres cachent un peu).
  //    De dos, il t'entend seulement si tu marches tout près. Forêt, nuit, brouillard : il voit moins loin.
  //  - Il met un instant à te repérer (« ? »), puis te poursuit (« ! ») et prévient ceux d'à côté.
  //  - Mémoire : s'il te perd de vue, il va là où tu allais, puis fouille les alentours.
  //  - Chemins : il contourne les obstacles (A* sur les cases) au lieu de foncer dans un mur.
  //  - En groupe, ils t'encerclent au lieu de te suivre en file ; les coureurs foncent droit sur toi.
  // ------------------------------------------------------------

  // Ce qui gêne la vue sur une case : 1 = bloque (montagne, ruine, voiture…), 0.34 = cache un peu (arbre)
  sightCost(tx, ty) {
    const w = this.game.world;
    if (w.getTile(tx, ty) === TILE.MOUNTAIN) return 1;
    const o = w.getObject(tx, ty);
    if (!o) return 0;
    return OBJ_INFO[o].hitbox.w >= 20 ? 1 : 0.34;
  }

  // Visibilité entre deux points (pixels) : 0 = caché, 1 = bien visible
  visibility(x0, y0, x1, y1) {
    const T = CONFIG.TILE, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (T * 0.4));
    const endK = Math.floor(y1 / T) * 65536 + Math.floor(x1 / T);
    let v = 1, last = Math.floor(y0 / T) * 65536 + Math.floor(x0 / T);
    for (let i = 1; i < n; i++) {
      const f = i / n, tx = Math.floor((x0 + (x1 - x0) * f) / T), ty = Math.floor((y0 + (y1 - y0) * f) / T);
      const k = ty * 65536 + tx;
      if (k === last || k === endK) continue;
      last = k;
      v -= this.sightCost(tx, ty);
      if (v <= 0) return 0;
    }
    return v;
  }

  // Force avec laquelle le zombie z remarque le joueur p, à la distance d (0 = rien)
  perceive(z, p, d) {
    const T = CONFIG.TILE, g = this.game, pv = this.pvel[p.id];
    if (d < 1.6 * T) return 1;                                   // tout près : il te sent
    const moving = !!pv && Math.hypot(pv.vx, pv.vy) > 25;
    const chasing = (z.target && z.target.id === p.id) || (z.memory && z.memory.id === p.id);
    if (moving && d < 3.2 * T) return 0.8; // il t'entend marcher
    const tile = g.world.getTile(Math.floor(p.x / T), Math.floor(p.y / T));
    let range = (chasing ? ZOMBIE.loseRange : ZOMBIE.aggroRange) * T * (g.sightMul || 1);
    if (REGIONS[g.regionId].night) range *= 0.8;
    if (tile === TILE.FOREST) range *= chasing ? 0.8 : 0.6;     // caché dans la forêt
    if (!chasing) {
      if (!moving) range *= 0.7;                                 // immobile : plus dur à repérer
      // cône de vision (~130°) ; sur les côtés et derrière il voit beaucoup moins loin
      const dir = z.body.dir, dot = (dir.x * (p.x - z.x) + dir.y * (p.y - z.y)) / (d || 1);
      if (dot < 0.42) range *= dot < -0.2 ? 0.25 : 0.45;
    }
    if (d > range) return 0;
    return this.visibility(z.x, z.y, p.x, p.y);
  }

  // Un zombie vient de te repérer : il grogne, son groupe et ses voisins arrivent
  onSpot(z, p) {
    const T = CONFIG.TILE, g = this.game;
    z.alertT = 1.6;
    // Hurleur : il appelle la horde
    if (z.kind.scream && z.screamCd <= 0) {
      z.screamCd = 25;
      const n = this.noise(z.x, z.y, z.kind.scream);
      if (Math.hypot(g.player.x - z.x, g.player.y - z.y) < 14 * T) {
        Sound.play('zombie');
        g.ui.toast(`😱 Un hurleur appelle la horde ! (${n} zombie${n > 1 ? 's' : ''})`, '#ff9c8c');
      }
    } else if ((this.spotSoundT || 0) <= 0 && Math.hypot(g.player.x - z.x, g.player.y - z.y) < 10 * T) {
      this.spotSoundT = 2;
      Sound.play('zombie');
    }
    const call = (m) => {
      if (m === z || !m.alive || m.target || m.siege || m.id >= this.active) return;
      m.noise = { x: p.x + (Math.random() - 0.5) * T, y: p.y + (Math.random() - 0.5) * T, t: ZOMBIE.investigateTime };
    };
    if (z.group) for (const m of z.group.members) call(m);
    // ceux qui sont tout près l'entendent grogner
    for (const m of this.zombies) if (m.alive && Math.hypot(m.x - z.x, m.y - z.y) < 5 * T) call(m);
  }

  // Touché (hôte) : il sait d'où vient le coup
  onHurt(z, byId) {
    if (!this.authority || !z.alive) return;
    z.spot = 1;
    const p = this.players().find((q) => q.id === byId);
    if (p && !z.target) z.memory = { id: p.id, x: p.x, y: p.y, gx: p.x, gy: p.y, phase: 'go', t: 0 };
  }

  // Où viser pour attraper p : un peu devant lui (il anticipe), et chacun sur son côté (encerclement)
  chasePoint(z, p, d) {
    const T = CONFIG.TILE, v = this.pvel[p.id] || { vx: 0, vy: 0 };
    const lead = Math.min(1, d / ZOMBIE.chaseSpeed) * 0.8;
    let x = p.x + v.vx * lead, y = p.y + v.vy * lead;
    if (z.slotA != null && z.type !== 'runner' && d > 1.6 * T && d < 10 * T) {
      const R = Math.min(d * 0.55, 2.4 * T);
      x += Math.cos(z.slotA) * R;
      y += Math.sin(z.slotA) * R;
    }
    return { x, y };
  }

  // Chaque joueur poursuivi par plusieurs zombies : on répartit les angles d'approche autour de lui
  updatePacks(players) {
    const packs = new Map();
    for (const z of this.zombies) {
      z.slotA = null;
      if (z.alive && z.target) {
        if (!packs.has(z.target.id)) packs.set(z.target.id, []);
        packs.get(z.target.id).push(z);
      }
    }
    for (const [id, list] of packs) {
      const p = players.find((q) => q.id === id);
      if (!p || list.length < 2) continue;
      let sx = 0, sy = 0;
      for (const z of list) { z.pa = Math.atan2(z.y - p.y, z.x - p.x); sx += Math.cos(z.pa); sy += Math.sin(z.pa); }
      const base = Math.atan2(sy, sx), n = list.length;
      const rel = (a) => Math.atan2(Math.sin(a - base), Math.cos(a - base));
      list.sort((a, b) => rel(a.pa) - rel(b.pa));
      const spread = Math.min(Math.PI * 1.7, (n - 1) * 0.8);
      list.forEach((z, i) => { z.slotA = base + (i / (n - 1) - 0.5) * spread; });
    }
  }

  // Vitesse des joueurs (pour anticiper, et savoir s'ils marchent)
  updatePlayerVel(players, dt) {
    if (!this.pvel) this.pvel = {};
    const k = Math.min(1, dt * 5);
    for (const p of players) {
      const o = this.pvel[p.id];
      if (!o || dt <= 0) { this.pvel[p.id] = { x: p.x, y: p.y, vx: 0, vy: 0 }; continue; }
      let vx = (p.x - o.x) / dt, vy = (p.y - o.y) / dt;
      if (Math.hypot(vx, vy) > 600) vx = vy = 0;                  // téléportation (changement de région…)
      o.vx += (vx - o.vx) * k; o.vy += (vy - o.vy) * k; o.x = p.x; o.y = p.y;
    }
  }

  // ---------- Chemins ----------
  // Le zombie peut-il aller en ligne droite de (x0, y0) à (x1, y1) ?
  walkLine(z, x0, y0, x1, y1) {
    const w = this.game.world, d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 8);
    for (let i = 1; i <= n; i++) {
      const f = i / n, r = z.body.rectAt(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
      if (w.collidesRect(r.x, r.y, r.w, r.h)) return false;
    }
    return true;
  }

  // Coût d'une case pour marcher (0 = impossible). Barricades : possible mais cher (il tape dedans
  // seulement si le détour est trop long).
  tileCost(tx, ty, siege) {
    const w = this.game.world, T = CONFIG.TILE;
    if (!w.inBounds(tx, ty) || w.isSolidTile(tx, ty) || w.getObject(tx, ty)) return 0;
    const cx = (tx + 0.5) * T, cy = (ty + 0.5) * T;
    if (!siege && this.isSafe(cx, cy)) return 0;
    for (const c of w.colliders) {
      if (cx > c.x - 7 && cx < c.x + c.w + 7 && cy > c.y - 7 && cy < c.y + c.h + 7) return this.bashCols.has(c) ? 12 : 0;
    }
    return 1;
  }

  // A* sur les cases (8 directions), limité autour du trajet. Renvoie des points {x, y} ou null.
  findPath(z, x0, y0, x1, y1, siege) {
    const w = this.game.world, T = CONFIG.TILE, W = w.w, H = w.h, N = W * H;
    let P = this.pf;
    if (!P || P.N !== N) {
      P = this.pf = { N, g: new Float32Array(N), from: new Int32Array(N), seen: new Uint32Array(N),
        shut: new Uint32Array(N), cost: new Float32Array(N), cseen: new Uint32Array(N), stamp: 0, heap: [] };
    }
    const stamp = ++P.stamp;
    // barricades et barils : il peut passer en tapant dedans (les murs des lieux, eux, sont infranchissables)
    this.bashCols = new Set();
    for (const b of this.game.builds.list.values()) {
      const B = BUILD_TYPES[b.type];
      if (b.col && B.solid && (B.repair || B.trap === 'boom')) this.bashCols.add(b.col);
    }
    const cost = (i) => {
      if (P.cseen[i] !== stamp) { P.cseen[i] = stamp; P.cost[i] = this.tileCost(i % W, (i / W) | 0, siege); }
      return P.cost[i];
    };
    const sx = Math.floor(x0 / T), sy = Math.floor(y0 / T);
    let gx = Math.floor(x1 / T), gy = Math.floor(y1 / T);
    if (!w.inBounds(sx, sy) || !w.inBounds(gx, gy)) return null;
    // destination dans un mur : la case libre la plus proche
    if (!cost(gy * W + gx)) {
      let found = null;
      for (let r = 1; r <= 4 && !found; r++) {
        for (let dy = -r; dy <= r && !found; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !w.inBounds(gx + dx, gy + dy)) continue;
          if (cost((gy + dy) * W + gx + dx)) { found = [gx + dx, gy + dy]; break; }
        }
      }
      if (!found) return null;
      [gx, gy] = found;
    }
    const pad = 14, minX = Math.max(0, Math.min(sx, gx) - pad), maxX = Math.min(W - 1, Math.max(sx, gx) + pad);
    const minY = Math.max(0, Math.min(sy, gy) - pad), maxY = Math.min(H - 1, Math.max(sy, gy) + pad);
    const goal = gy * W + gx, start = sy * W + sx;
    const h = (i) => { const dx = Math.abs(i % W - gx), dy = Math.abs(((i / W) | 0) - gy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    // tas binaire [f, i]
    const heap = P.heap; heap.length = 0;
    const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    P.g[start] = 0; P.seen[start] = stamp; P.from[start] = -1;
    push(h(start), start);
    let budget = 2500, done = false;
    while (heap.length && budget-- > 0) {
      const [, i] = pop();
      if (P.shut[i] === stamp) continue;
      P.shut[i] = stamp;
      if (i === goal) { done = true; break; }
      const ix = i % W, iy = (i / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = ix + dx, ny = iy + dy;
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        const j = ny * W + nx, c = cost(j);
        if (!c || P.shut[j] === stamp) continue;
        if (dx && dy && (!cost(iy * W + nx) || !cost(ny * W + ix))) continue;   // pas de coin coupé
        const ng = P.g[i] + c * (dx && dy ? 1.414 : 1);
        if (P.seen[j] === stamp && ng >= P.g[j]) continue;
        P.seen[j] = stamp; P.g[j] = ng; P.from[j] = i;
        push(ng + h(j), j);
      }
    }
    if (!done) return null;
    const pts = [];
    for (let i = goal; i !== start && i >= 0; i = P.from[i]) pts.push({ x: (i % W + 0.5) * T, y: (((i / W) | 0) + 0.5) * T });
    pts.reverse();
    // on garde seulement les virages utiles (ligne droite quand c'est possible)
    const out = [];
    let ax = x0, ay = y0;
    for (let k = 0; k < pts.length; k++) {
      const nxt = pts[k + 1];
      if (nxt && this.walkLine(z, ax, ay, nxt.x, nxt.y)) continue;
      out.push(pts[k]); ax = pts[k].x; ay = pts[k].y;
    }
    return out;
  }

  // Direction pour aller vers (gx, gy) : tout droit si c'est libre, sinon en suivant un chemin
  steer(z, gx, gy, dt, siege) {
    const T = CONFIG.TILE;
    z.repathT = (z.repathT || 0) - dt;
    const moved = z.pathGoal && Math.hypot(z.pathGoal.x - gx, z.pathGoal.y - gy) > 1.5 * T;
    if (z.repathT <= 0 || moved || z.forcePath) {
      if (!z.forcePath && this.walkLine(z, z.x, z.y, gx, gy)) {
        z.path = null; z.repathT = 0.5 + Math.random() * 0.3;
      } else if (this.pathBudget > 0) {
        this.pathBudget--;
        z.path = this.findPath(z, z.x, z.y, gx, gy, siege);
        z.pi = 0;
        z.repathT = (z.path ? 0.9 : 1.6) + Math.random() * 0.4;
      } else z.repathT = 0.05;
      z.pathGoal = { x: gx, y: gy };
      z.forcePath = false;
    }
    let tx = gx, ty = gy;
    if (z.path) {
      while (z.pi < z.path.length && Math.hypot(z.path[z.pi].x - z.x, z.path[z.pi].y - z.y) < 0.45 * T) z.pi++;
      if (z.pi >= z.path.length) z.path = null;
      else { tx = z.path[z.pi].x; ty = z.path[z.pi].y; }
    }
    const dx = tx - z.x, dy = ty - z.y, d = Math.hypot(dx, dy);
    return d > 0.5 ? { x: dx / d, y: dy / d } : { x: 0, y: 0 };
  }

  // Un point libre au hasard autour de (x, y) (pour fouiller)
  searchPoint(z, x, y, r) {
    const T = CONFIG.TILE, w = this.game.world;
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2, d = (0.8 + Math.random() * r) * T;
      const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, rr = z.body.rectAt(px, py);
      if (!w.collidesRect(rr.x, rr.y, rr.w, rr.h) && !this.isSafe(px, py)) return { x: px, y: py };
    }
    return { x, y };
  }

  think(z, dt, players) {
    const T = CONFIG.TILE, g = this.game, w = g.world;
    const night = REGIONS[g.regionId].night;
    if (z.screamCd > 0) z.screamCd -= dt;
    if (z.alertT > 0) z.alertT -= dt;

    // 1. Perception : qui il voit ou entend
    let best = null, bestS = 0, bestD = 0, bestScore = 0;
    for (const p of players) {
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      const s = this.perceive(z, p, d);
      if (s <= 0) continue;
      const score = s * (z.target && z.target.id === p.id ? 3 : 1) / (1 + d / T * 0.15);   // garde sa cible
      if (score > bestScore) { bestScore = score; best = p; bestS = s; bestD = d; }
    }
    // 2. Repérage : il lui faut un instant (plus long de loin, ou si tu es à moitié caché)
    if (best && !z.target) {
      const react = 0.2 + 0.9 * Math.min(1, bestD / (ZOMBIE.aggroRange * T));
      z.spot = Math.min(1, (z.spot || 0) + dt / react * Math.min(1, bestS * 1.4));
    } else if (!best) z.spot = Math.max(0, (z.spot || 0) - dt * 0.35);
    const known = best && z.memory && z.memory.id === best.id;   // il te cherchait déjà : il te reconnaît tout de suite
    if (best && (z.target || z.spot >= 1 || known)) {
      if (!z.target) this.onSpot(z, best);
      z.target = best;
      z.spot = 1;
      z.noise = null;
      const v = this.pvel[best.id] || { vx: 0, vy: 0 };
      // ce qu'il retient : où tu es, et où tu vas
      z.memory = { id: best.id, x: best.x, y: best.y, gx: best.x + v.vx * 1.2, gy: best.y + v.vy * 1.2, phase: 'go', t: 0 };
    } else if (z.target) {
      z.target = null;                                           // perdu de vue : la mémoire prend le relais
      const m = z.memory;
      if (m) {
        const r = z.body.rectAt(m.gx, m.gy);
        if (w.collidesRect(r.x, r.y, r.w, r.h) || this.isSafe(m.gx, m.gy)) { m.gx = m.x; m.gy = m.y; }
      }
    }
    // Neige : un zombie qui tombe sur des traces fraîches les suit
    if (!z.target && !z.memory && !z.noise && !z.siege) {
      z.trackT = (z.trackT || 0) - dt;
      if (z.trackT <= 0) {
        z.trackT = 0.5;
        const tr = g.weather.trackTarget(z.x, z.y);
        if (tr) z.noise = { x: tr.x, y: tr.y, t: 6 };
      }
    }

    // 3. Décision : où aller
    const chaseSpd = ZOMBIE.chaseSpeed * (night ? z.kind.nightChase : z.kind.chase) * this.evolve.speed;
    let move = { x: 0, y: 0 }, speed = ZOMBIE.wanderSpeed, goal = null, siege = false;
    z.searching = false;
    if (z.target) {
      if (bestD > 18) {
        goal = this.chasePoint(z, z.target, bestD);
        speed = chaseSpd;
      } else z.body.lookAt(z.target.x, z.target.y);
    } else if (best && z.spot > 0.12) {
      // Il a cru voir quelque chose : il s'arrête et regarde
      z.body.lookAt(best.x, best.y);
      z.searching = true;
    } else if (z.memory) {
      const m = z.memory;
      m.t += dt;
      z.searching = true;
      if (m.phase === 'go') {
        goal = { x: m.gx, y: m.gy };
        speed = chaseSpd * 0.85;
        if (Math.hypot(m.gx - z.x, m.gy - z.y) < 0.8 * T || m.t > 9) { m.phase = 'search'; m.t = 0; m.pt = null; }
      } else {
        // Fouille : quelques points autour de l'endroit où il t'a perdu
        m.ptT = (m.ptT || 0) - dt;
        if (!m.pt || m.ptT <= 0 || Math.hypot(m.pt.x - z.x, m.pt.y - z.y) < 0.6 * T) {
          m.pt = this.searchPoint(z, m.gx, m.gy, 3);
          m.ptT = 2.5 + Math.random() * 1.5;
        }
        goal = m.pt;
        speed = ZOMBIE.investigateSpeed;
        if (m.t > (m.len || 10)) z.memory = null;
      }
    } else if (z.siege) {
      // Assaut : vers la base (en contournant ce qui gêne)
      const b = g.base;
      if (Math.hypot(b.x - z.x, b.y - z.y) > T * 1.5) { goal = { x: b.x, y: b.y }; speed = ZOMBIE.siege.speed * this.evolve.speed; siege = true; }
    } else if (z.noise) {
      // Va voir d'où vient le bruit, puis fouille un peu
      z.noise.t -= dt;
      z.searching = true;
      const d = Math.hypot(z.noise.x - z.x, z.noise.y - z.y);
      if (d < T) {
        z.memory = { id: null, x: z.noise.x, y: z.noise.y, gx: z.noise.x, gy: z.noise.y, phase: 'search', t: 0, len: 5 };
        z.noise = null;
      } else if (z.noise.t <= 0) z.noise = null;
      else { goal = { x: z.noise.x, y: z.noise.y }; speed = ZOMBIE.investigateSpeed; }
    } else if (z.migrate) {
      // Horde migratoire : vers le leurre s'il y en a un, sinon vers l'autre bord
      const m = z.migrate, goalM = m.lure || m.dest;
      const gx = goalM.x + z.migOff.x, gy = goalM.y + z.migOff.y, dx = gx - z.x, dy = gy - z.y, d = Math.hypot(dx, dy);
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
    if (goal) {
      move = z.sideT > 0 ? z.sideDir : this.steer(z, goal.x, goal.y, dt, siege);
      // Ils ne s'empilent pas : chacun garde un peu de place autour de lui
      if (z.target) {
        let px = 0, py = 0;
        for (const o of this.zombies) {
          if (o === z || !o.alive) continue;
          const dx = z.x - o.x, dy = z.y - o.y, d2 = dx * dx + dy * dy;
          if (d2 > 0 && d2 < (0.7 * T) ** 2) { const d = Math.sqrt(d2); px += dx / d * (1 - d / (0.7 * T)); py += dy / d * (1 - d / (0.7 * T)); }
        }
        if (px || py) {
          const mx = move.x + px * 0.8, my = move.y + py * 0.8, l = Math.hypot(mx, my);
          if (l > 0.01) move = { x: mx / l, y: my / l };
        }
      }
    } else { z.path = null; }
    if (z.sideT > 0) z.sideT -= dt;

    if (z.slowT > 0) { z.slowT -= dt; speed *= 0.4; }   // fosse à pieux
    const px = z.x, py = z.y;
    const r0 = z.body.rectAt(px, py);
    if ((move.x || move.y) && w.collidesRect(r0.x, r0.y, r0.w, r0.h)) {
      // coincé dans un obstacle (objet apparu sur lui…) : il s'en dégage
      z.body.update(dt, { x: 0, y: 0 }, w);
      z.body.moving = true; z.body.walkT += dt; z.body.dir = { x: move.x, y: move.y };
      z.body.x += move.x * speed * dt; z.body.y += move.y * speed * dt;
    } else z.body.update(dt, move, w, speed / CONFIG.PLAYER_SPEED);
    const stuck = (move.x || move.y) && Math.hypot(z.x - px, z.y - py) < speed * dt * 0.35;
    // Bloqué par une barricade (ou un baril) : il tape dessus
    if (z.buildCd > 0) z.buildCd -= dt;
    let bashing = false;
    if ((z.target || z.noise || z.siege || z.memory) && stuck) {
      const b = g.builds.blockerNear(z.x, z.y, T * 0.9);
      if (b) {
        bashing = true;
        if (!(z.buildCd > 0)) {
          z.buildCd = ZOMBIE.attackCooldown;
          z.attackT = 0.3;
          z.body.lookAt(b.x, b.y);
          g.builds.damage(b, BUILD.zombieHit * this.evolve.hp);
        }
      }
    }
    // Coincé contre autre chose : il cherche un chemin, et sinon il fait un pas de côté
    if (goal && stuck && !bashing) {
      z.stuckT = (z.stuckT || 0) + dt;
      if (z.stuckT > 0.5) {
        z.stuckT = 0;
        if (!z.path) z.forcePath = true;
        else {
          z.sideT = 0.5;
          const s = Math.random() < 0.5 ? 1 : -1;
          z.sideDir = { x: -move.y * s, y: move.x * s };
          z.path = null;
        }
      }
    } else z.stuckT = 0;
    if (!z.siege && this.isSafe(z.x, z.y) && !this.isSafe(px, py)) {   // ne rentre pas dans les zones sûres (sauf assaut)
      z.body.x = px; z.body.y = py;
      z.wanderT = 0;
    }
    if (!goal && (z.x === px && z.y === py) && (move.x || move.y)) {   // bloqué : autre direction
      z.wanderT = 0;
      if (z.group) z.group.wanderT = 0;
    }
    // Ce qu'on affiche au-dessus de sa tête (envoyé aux invités) : 2 = « ! », 1 = « ? »
    z.icon = z.alertT > 0 ? 2 : z.searching ? 1 : 0;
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
    for (const z of list) { z.siege = true; z.noise = null; z.memory = null; }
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
      z.memory = null;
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
    if (players) {
      this.pathBudget = 4;                       // calculs de chemin par image (pour garder les FPS)
      if (this.spotSoundT > 0) this.spotSoundT -= dt;
      this.updatePlayerVel(players, dt);
      this.updatePacks(players);
    }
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
      z.body.moving ? 1 : 0, z.icon || 0,
    ]);
  }

  // Invité : applique les positions de l'hôte
  applySnapshot(list) {
    const seen = new Set();
    for (const [id, x, y, dx, dy, moving, icon] of list) {
      const z = this.zombies[id];
      if (!z) continue;
      seen.add(id);
      if (!z.alive && z.dying > 0) continue;   // vieux message : il est en train de mourir
      if (!z.alive) z.spawn(x, y);
      z.tx = x; z.ty = y;
      z.body.moving = !!moving;
      z.icon = icon || 0;
      if (dx || dy) z.body.dir = { x: dx, y: dy };
    }
    for (const z of this.zombies) if (z.alive && !seen.has(z.id)) z.hide();
  }
}
