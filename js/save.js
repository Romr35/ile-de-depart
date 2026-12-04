// ============================================================
//  Sauvegarde automatique.
//  Un fichier JSON dans %APPDATA%/Ile de depart/saves/
//  (synchronisable avec Steam Cloud).
//  Si tu ajoutes des données au jeu, ajoute-les ici aussi.
// ============================================================
const Save = {
  // Fichier de sauvegarde : le mode dev a le sien (la vraie partie n'est pas touchée)
  get key() { return CONFIG.SAVE_KEY + (Profile.bootDev ? '-dev' : ''); },

  // Objets récoltés de chaque autre région (déjà visitée)
  regionsOf(game) {
    const out = { ...game.regionSaves };
    for (const id in game.regions) {
      if (id !== 'island') out[id] = { removed: [...game.regions[id].world.removed] };
    }
    return out;
  },

  save(game) {
    // Invité en coop : le monde n'est pas le sien. On garde seulement ses
    // statistiques et ses succès dans sa sauvegarde solo (si elle existe).
    if (game.pendingBase) return;   // pas encore de base : rien à garder
    if (game.coop && !game.coop.isHost) {
      // Pas encore de partie solo : on en crée une vide (île tirée au sort au premier lancement)
      const own = Save.migrate(Save.load()) || { version: Save.VERSION, seed: null };
      own.stats = game.stats;
      own.achievements = [...Achievements.unlocked];
      own.gear = game.gear.serialize(true);   // ses objets, sans les ressources de l'équipe
      own.jobs = game.jobs.serialize();
      Platform.storageSet(Save.key, JSON.stringify(own));
      return;
    }
    const data = {
      version: Save.VERSION,
      seed: game.island.seed,
      removed: [...game.island.removed],           // objets récoltés sur l'île
      region: game.regionId,                         // région où l'on est (voir regions.js)
      regions: Save.regionsOf(game),                 // objets récoltés dans les autres régions
      inventory: { ...game.player.inventory },        // totaux (aussi rangés dans gear)
      stats: game.stats,
      achievements: [...Achievements.unlocked],
      baseLevel: game.base.level,
      base: { tx: game.base.tx, ty: game.base.ty },  // emplacement choisi au début (voir basepick.js)
      quests: game.quests.serialize(),
      gear: game.gear.serialize(),                   // cases de l'inventaire (voir gear.js)
      chests: game.chests.serialize(),
      builds: game.builds.serialize(),
      truck: game.truck.serialize(),                  // base mobile (voir truck.js)                // défenses posées (voir builds.js)               // coffres posés (voir chests.js)
      jobs: game.jobs.serialize(),
      health: game.health.serialize(),
      player: { x: game.player.x, y: game.player.y },
      playTime: game.playTime,
    };
    Platform.storageSet(Save.key, JSON.stringify(data));
  },

  load() {
    try {
      const raw = Platform.storageGet(Save.key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  },

  clear() {
    Platform.storageRemove(Save.key);
  },

  // Version actuelle du format. À augmenter quand le monde ou les données changent,
  // en ajoutant la conversion dans migrate().
  VERSION: 5,

  // Met à jour une ancienne sauvegarde pour la version actuelle du jeu.
  migrate(data) {
    if (!data) return null;
    const v = data.version || 1;
    if (v < 3) {
      // v3 = monde apocalyptique : la carte n'est plus la même, on garde la
      // progression (inventaire, base, succès) mais pas les objets récoltés.
      data.removed = [];
      data.player = null;
      const inv = data.inventory || {};
      if (inv.stone) { inv.scrap = (inv.scrap || 0) + inv.stone; }
      delete inv.stone;
      const stats = data.stats || {};
      if (stats.stone) stats.scrap = stats.stone;
      delete stats.stone;
      delete stats.rocks;
      data.achievements = (data.achievements || []).filter((id) => ACHIEVEMENTS[id]);
    }
    if (v < 4) {
      // v4 = zombies : Lina a une nouvelle quête ("Nettoyage") avant sa quête à refaire.
      const lina = data.quests && data.quests.s && data.quests.s.lina;
      if (lina && lina.step >= 3) { lina.step = 3; lina.active = false; lina.progress = 0; }
    }
    // v5 = inventaire en cases (0.9) : l'ancien équipement est converti par Gear.load()
    // et les ressources sont rangées dans les cases au chargement.
    data.version = Save.VERSION;
    return data;
  },
};
