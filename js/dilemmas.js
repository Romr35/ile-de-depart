// ============================================================
//  Dilemmes moraux : petites rencontres où il faut choisir.
//
//  De temps en temps (2 par jour au plus), quand tout est calme
//  dehors, une scène s'ouvre dans la fenêtre de choix : inconnu
//  blessé peut-être infecté, famille affamée, prisonnier, sac d'un
//  mort, équipier mordu… Chaque choix a des conséquences (ressources,
//  réputation des factions, équipe) et change ton « karma »
//  (stats.karma) : plus il est haut, plus les survivants te font
//  confiance (ils attendent plus souvent).
//  Hôte ou solo seulement.
// ============================================================
const DILEMMA = {
  first: 150,              // secondes avant le premier
  every: [200, 380],       // secondes entre deux (au hasard)
  perDay: 2,
  calm: 9,                 // pas de zombie à moins de 9 cases
};

class Dilemmas {
  constructor(game) {
    this.game = game;
    this.t = DILEMMA.first;
    this.done = new Set();   // déjà vus cette session (on évite les répétitions)
  }

  karma(d) {
    const s = this.game.stats;
    s.karma = Math.max(-10, Math.min(10, (s.karma || 0) + d));
    if (d) this.game.ui.toast(d > 0 ? '🤍 Tu as fait ce qui te semblait juste.' : '🖤 Dans ce monde, il faut survivre…', d > 0 ? '#e8f0ff' : '#b8a8a8');
  }

  // Scènes possibles maintenant
  pool() {
    const g = this.game, crew = g.survivors.crew(), L = [];
    if (!g.onIsland) L.push('wounded', 'family', 'corpse');
    if (!g.onIsland && g.regionId !== 'north') L.push('prisoner');
    if (g.onIsland) L.push('family');
    if (g.onIsland && crew.length) L.push('bitten');
    return L;
  }

  update(dt) {
    const g = this.game;
    if (g.isClient || g.state !== 'playing' || g.inside || g.choice.isOpen || g.dialog.isOpen || g.fading || g.truck.driving) return;
    this.t -= dt;
    if (this.t > 0) return;
    const T = CONFIG.TILE, p = g.player;
    if (g.horde.zombies.some((z) => z.alive && Math.hypot(z.x - p.x, z.y - p.y) < DILEMMA.calm * T)) { this.t = 10; return; }
    this.t = DILEMMA.every[0] + Math.random() * (DILEMMA.every[1] - DILEMMA.every[0]);
    const day = g.horde.day, st = g.stats;
    if (st.dilDay !== day) { st.dilDay = day; st.dilN = 0; }
    if (st.dilN >= DILEMMA.perDay) return;
    let list = this.pool().filter((k) => !this.done.has(k));
    if (!list.length) { this.done.clear(); list = this.pool(); }
    if (!list.length) return;
    st.dilN++;
    this.start(list[Math.floor(Math.random() * list.length)]);
  }

  start(id) {
    this.done.add(id);
    Sound.play('click');
    const c = this[id](), last = c.options[c.options.length - 1];
    c.cancel = last.fn;                                  // Échap = la dernière option (passer, refuser…)
    c.cancelText = `[Échap] ${last.label.toLowerCase()}`;
    this.game.choice.open(c);
  }

  // ---------- Les scènes ----------
  wounded() {
    const g = this.game;
    return {
      title: '🩸 Un inconnu blessé',
      text: 'Un homme est adossé à un mur, la jambe enveloppée d’un chiffon rouge. « Aidez-moi… C’est juste une coupure, je vous jure. » Il transpire beaucoup.',
      options: [
        { label: 'Le soigner', cost: { leaves: 3, food: 1 }, fn: () => {
          if (Math.random() < 0.35) {
            this.turnZombie();
            g.ui.toast('🧟 Pendant que tu bandes sa jambe, ses yeux deviennent blancs… Il se jette sur toi !', '#ff9c8c');
            g.hurtPlayer(80);
            if (Math.random() < 0.5) g.health.infected = true;
            this.karma(1);
          } else {
            g.addTeamRes('scrap', 6);
            g.gear.give('antibiotics', 1); g.onGearChanged();
            g.ui.toast('🙏 « Merci… Prenez ça, je l’avais gardé pour les mauvais jours. » +6 ferraille, +1 💊', '#9ff59f');
            this.karma(2);
          }
        } },
        { label: 'Abréger ses souffrances', fn: () => {
          g.addTeamRes('scrap', 5); g.addTeamRes('meat', 1);
          g.ui.toast('Tu fouilles ses affaires : +5 ferraille, +1 viande. Tu n’oublieras pas son regard.', '#b8a8a8');
          this.karma(-2);
        } },
        { label: 'Passer ton chemin', fn: () => g.ui.toast('Tu t’éloignes. Derrière toi, il ne dit plus rien.', '#b8a8a8') },
      ],
    };
  }

  family() {
    const g = this.game, room = g.survivors.crew().length < CREW.max;
    return {
      title: '🍞 Une famille affamée',
      text: 'Une femme et sa petite fille t’arrêtent. Elles sont maigres à faire peur. « On n’a rien mangé depuis trois jours… Juste un peu, s’il vous plaît. »',
      options: [
        { label: 'Partager tes vivres', cost: { food: 3 }, fn: () => {
          g.gear.give('drawing', 1); g.onGearChanged();
          g.ui.toast('🖍️ La petite te tend un dessin plié en quatre. « C’est toi, avec une cape. »', '#9ff59f');
          this.karma(2);
        } },
        ...(room ? [{ label: 'Les accueillir à la base', cost: { food: 2 }, fn: () => {
          const roles = Object.keys(CREW.roles), used = g.survivors.crew().map((c) => c.name);
          const name = CREW.names.find((n) => !used.includes(n)) || 'Alex';
          const role = roles[Math.floor(Math.random() * roles.length)];
          g.survivors.crew().push({ role, name, morale: 70 });
          g.survivors.buildCrewModels();
          g.ui.toast(`🏠 ${name} (${CREW.roles[role].name} ${CREW.roles[role].icon}) et sa fille s’installent à la base. Une bouche de plus à nourrir…`, '#9ff59f');
          this.karma(3);
          Save.save(g);
        } }] : []),
        { label: 'Refuser', fn: () => { g.ui.toast('« Que Dieu vous pardonne… » Elles repartent lentement.', '#b8a8a8'); this.karma(-1); } },
      ],
    };
  }

  prisoner() {
    const g = this.game;
    return {
      title: '⛓️ Le prisonnier',
      text: 'Un pillard est ligoté à un poteau, une pancarte autour du cou : « VOLEUR ». Les militaires sont partis. « Détache-moi, l’ami… Mes gars sauront s’en souvenir. »',
      options: [
        { label: 'Le libérer', fn: () => {
          g.factions.change('raiders', 20);
          this.karma(1);
        } },
        { label: 'Lui donner à boire, sans le détacher', cost: { food: 1 }, fn: () => {
          g.ui.toast('Il boit avidement. « T’es pas comme eux, toi. »', '#e8f0ff');
          this.karma(1);
        } },
        { label: 'Le laisser aux militaires', fn: () => {
          g.factions.change('military', 10);
          g.factions.change('raiders', -10);
        } },
      ],
    };
  }

  corpse() {
    const g = this.game;
    return {
      title: '🎒 Le sac d’un mort',
      text: 'Un survivant vient de mourir, adossé à sa voiture. Son sac déborde de provisions. Au loin, deux silhouettes l’appellent par son prénom : sa famille arrive.',
      options: [
        { label: 'Prendre le sac et filer', fn: () => {
          g.addTeamRes('scrap', 8); g.addTeamRes('meat', 3);
          g.ui.toast('+8 ferraille, +3 viandes. Tu entends des cris derrière toi.', '#b8a8a8');
          this.karma(-2);
        } },
        { label: 'Attendre la famille et leur laisser', fn: () => {
          g.gear.give('journal', 1); g.onGearChanged();
          g.ui.toast('📔 Sa sœur te remercie et te donne son journal : « Il aurait voulu qu’on sache. »', '#9ff59f');
          this.karma(2);
        } },
        { label: 'Partager avec eux', fn: () => {
          g.addTeamRes('scrap', 4); g.addTeamRes('meat', 1);
          g.ui.toast('Vous partagez en silence. +4 ferraille, +1 viande.', '#e8f0ff');
          this.karma(1);
        } },
      ],
    };
  }

  bitten() {
    const g = this.game, sv = g.survivors, crew = sv.crew();
    const c = crew[Math.floor(Math.random() * crew.length)];
    const R = CREW.roles[c.role];
    const others = (d) => { for (const o of crew) if (o !== c) o.morale = Math.max(0, Math.min(100, o.morale + d)); };
    const gone = (txt) => { crew.splice(crew.indexOf(c), 1); sv.buildCrewModels(); g.ui.toast(txt, '#ff9c8c'); Save.save(g); };
    return {
      title: `🦷 ${c.name} a été mordu(e)`,
      text: `${c.name}, ton ${R.name} ${R.icon}, cache son avant-bras sous un chiffon. Tu as vu la morsure. « Ce n’est rien… je te jure que je vais bien. »`,
      options: [
        { label: 'Le/la soigner avec des antibiotiques', cost: { antibiotics: 1 }, fn: () => {
          c.morale = Math.min(100, c.morale + 25); others(10);
          g.ui.toast(`💊 La fièvre tombe. ${c.name} ne l’oubliera pas (moral de l’équipe en hausse).`, '#9ff59f');
          this.karma(2);
        } },
        { label: 'L’enfermer et attendre', fn: () => {
          if (Math.random() < 0.5) { c.morale = Math.max(0, c.morale - 10); g.ui.toast(`Au matin, ${c.name} frappe à la porte, épuisé(e) mais vivant(e). Ce n’était qu’une griffure.`, '#e8f0ff'); }
          else { others(-15); gone(`🧟 Pendant la nuit, ${c.name} s’est transformé(e). Il a fallu… L’équipe est sous le choc.`); }
        } },
        { label: 'Le/la chasser de la base', fn: () => {
          others(-10);
          gone(`🚪 ${c.name} s’en va sans un mot. L’équipe te regarde autrement.`);
          this.karma(-1);
        } },
      ],
    };
  }

  // Le blessé se transforme : un zombie apparaît à côté du joueur
  turnZombie() {
    const g = this.game, h = g.horde, p = g.player, T = CONFIG.TILE;
    let z = h.zombies.find((q) => !q.alive && !(q.dying > 0) && q.id < h.active);
    if (!z) z = h.zombies.filter((q) => q.alive && !q.target && q.id < h.active)
      .sort((a, b) => Math.hypot(b.x - p.x, b.y - p.y) - Math.hypot(a.x - p.x, a.y - p.y))[0];
    if (!z) return;
    const a = Math.random() * Math.PI * 2;
    z.spawn(p.x + Math.cos(a) * T * 1.5, p.y + Math.sin(a) * T * 1.5);
    Sound.play('zombie');
  }
}
