// ============================================================
//  Succès. Les identifiants (FIRST_TREE...) doivent être créés à
//  l'identique dans Steamworks (Stats & Achievements) pour
//  apparaître sur Steam.
// ============================================================
const ACHIEVEMENTS = {
  FIRST_TREE:  { name: 'Bois mort',           desc: 'Abattre un arbre mort' },
  FIRST_SCRAP: { name: 'Fouilleur',           desc: 'Fouiller un tas de débris' },
  FIRST_WRECK: { name: 'Ferrailleur',         desc: 'Démonter une épave de voiture' },
  FIRST_RUIN:  { name: 'Démolisseur',         desc: 'Abattre un mur en ruine' },
  WOOD_100:    { name: 'Réserve de bois',     desc: 'Récolter 100 bois au total' },
  SCRAP_100:   { name: 'Tas de ferraille',    desc: 'Récolter 100 ferrailles au total' },
  BASE_2:      { name: 'Un toit de tôle',     desc: 'Construire la Cabane de tôle' },
  BASE_3:      { name: "À l'abri",            desc: 'Construire le Refuge' },
  BASE_4:      { name: 'Avant-poste',         desc: "Construire l'Avant-poste" },
  BASE_5:      { name: 'Bastion des cendres', desc: 'Construire la Forteresse' },
  QUEST_1:     { name: 'Rendre service',      desc: 'Terminer une quête' },
  QUEST_10:    { name: 'Ange gardien',        desc: 'Terminer 10 quêtes' },
  CRAFT_1:     { name: 'Bricoleur',           desc: 'Fabriquer un équipement' },
  FULL_GEAR:   { name: 'Paré pour la fin du monde', desc: 'Équiper un objet dans chaque emplacement' },
  FIRST_ZOMBIE:{ name: 'Premier mort-vivant', desc: 'Éliminer un zombie' },
  ZOMBIE_50:   { name: 'Chasseur de zombies', desc: 'Éliminer 50 zombies' },
  GOLD_1:      { name: 'Ruée vers l’or',      desc: 'Trouver de l’or' },
  ALL_RES:     { name: 'Prospecteur',         desc: 'Récolter chacune des 7 ressources' },
  HOME:        { name: 'Chez soi',            desc: 'Entrer dans sa base' },
  FIRST_HUNT:  { name: 'Gibier',              desc: 'Chasser un animal' },
  FIRST_FISH:  { name: 'Ça mord !',           desc: 'Pêcher un poisson' },
  JOB_5:       { name: 'Spécialiste',         desc: 'Atteindre le niveau 5 dans un métier' },
  MASTER_HUNTER: { name: 'Maître chasseur',   desc: 'Atteindre le niveau 10 de chasseur' },
  MASTER_MINER:  { name: 'Maître mineur',     desc: 'Atteindre le niveau 10 de mineur' },
  MASTER_FISHER: { name: 'Maître pêcheur',    desc: 'Atteindre le niveau 10 de pêcheur' },
  MASTER_SLAYER: { name: 'Fléau des morts',   desc: 'Atteindre le niveau 10 de tueur de zombies' },
  TRAVEL_1:    { name: 'Grand large',         desc: 'Prendre le bateau vers une autre région' },
  ALL_MAPS:    { name: 'Explorateur',         desc: 'Visiter toutes les régions' },
};

const Achievements = {
  unlocked: new Set(),
  onUnlock: null, // fonction appelée pour afficher un message

  restore(list) {
    this.unlocked = new Set((list || []).filter((id) => ACHIEVEMENTS[id]));
    // Re-signale à Steam au cas où (ex. : partie commencée hors Steam)
    if (!Profile.bootDev) for (const id of this.unlocked) Platform.unlockAchievement(id);
  },

  unlock(id) {
    if (!ACHIEVEMENTS[id] || this.unlocked.has(id) || Profile.bootDev) return;   // pas de succès en mode dev
    this.unlocked.add(id);
    Platform.unlockAchievement(id);
    if (this.onUnlock) this.onUnlock(ACHIEVEMENTS[id]);
  },

  // Vérifie les succès liés aux statistiques et à la base.
  check(game) {
    const s = game.stats;
    if (s.trees >= 1) this.unlock('FIRST_TREE');
    if (s.debris >= 1) this.unlock('FIRST_SCRAP');
    if (s.wrecks >= 1) this.unlock('FIRST_WRECK');
    if (s.ruins >= 1) this.unlock('FIRST_RUIN');
    if (s.wood >= 100) this.unlock('WOOD_100');
    if (s.scrap >= 100) this.unlock('SCRAP_100');
    if (s.zombies >= 1) this.unlock('FIRST_ZOMBIE');
    if (s.zombies >= 50) this.unlock('ZOMBIE_50');
    if (s.gold >= 1) this.unlock('GOLD_1');
    if (s.home >= 1) this.unlock('HOME');
    if (['wood', 'scrap', 'stone', 'metal', 'leaves', 'silver', 'gold'].every((k) => s[k] >= 1)) this.unlock('ALL_RES');
    if (s.animals >= 1) this.unlock('FIRST_HUNT');
    if (s.fish >= 1) this.unlock('FIRST_FISH');
    if (game.jobs) {
      const j = game.jobs;
      if (Object.keys(JOBS).some((id) => j.level(id) >= 5)) this.unlock('JOB_5');
      if (j.level('hunter') >= JOB_MAX) this.unlock('MASTER_HUNTER');
      if (j.level('miner') >= JOB_MAX) this.unlock('MASTER_MINER');
      if (j.level('fisher') >= JOB_MAX) this.unlock('MASTER_FISHER');
      if (j.level('slayer') >= JOB_MAX) this.unlock('MASTER_SLAYER');
    }
    if (s.travels >= 1) this.unlock('TRAVEL_1');
    if (game.visitedAll && game.visitedAll()) this.unlock('ALL_MAPS');
    for (let l = 2; l <= game.base.level; l++) this.unlock('BASE_' + l);
    const quests = game.quests ? game.quests.completed : 0;
    if (quests >= 1) this.unlock('QUEST_1');
    if (quests >= 10) this.unlock('QUEST_10');
    if (game.gear) {
      if ([...game.gear.crafted].some((id) => GEAR[id] && GEAR[id].cost && !GEAR[id].starter)) this.unlock('CRAFT_1');
      if (Object.values(game.gear.equipped).every(Boolean)) this.unlock('FULL_GEAR');
    }
  },
};
