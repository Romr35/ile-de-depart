// ============================================================
//  Point d'entrée : crée la scène 3D et le jeu, gère les états
//  (écran titre, en jeu, pause) et fait tourner la boucle.
// ============================================================
class Game {
  // welcome = monde reçu de l'hôte quand on rejoint une partie en coop (sinon rien)
  constructor(welcome = null) {
    // --- Moteur 3D ---
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.id = 'scene';
    document.body.prepend(this.canvas);

    this.scene = new THREE.Scene();
    this.atmosphere = new Atmosphere(this.scene);   // ciel, brume, cendres
    this.weather = new Weather(this);               // brouillard, pluie, neige (voir weather.js)
    this.sun = Atmosphere.createLights(this.scene);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const r = CONFIG.SHADOW_RANGE;
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 120 });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    // --- Jeu ---
    this.input = new Input(this.canvas);
    this.state = 'title';   // 'title' | 'choosing' (emplacement de la base) | 'playing' | 'paused'
    this.time = 0;
    this.playTime = 0;
    this.saveTimer = 0;
    this.stepTimer = 0;
    this.target = null;
    this.inBaseZone = false;
    this.stats = { wood: 0, scrap: 0, trees: 0, debris: 0, wrecks: 0, ruins: 0, zombies: 0, deaths: 0 };
    this.health = new Health();   // santé du joueur local (voir zombies.js)
    this.zTarget = null;          // zombie à portée de coup
    this.gunTarget = null;        // zombie à portée de tir
    this.coop = null;       // partie en coop en cours (voir js/net.js)

    const saved = Save.migrate(Save.load());
    // Emplacement de la base choisi juste avant ce rechargement (voir basepick.js)
    const pick = welcome ? null : takeBasePick();
    const seed = welcome ? welcome.seed
      : pick && pick.seed != null ? pick.seed
      : saved && saved.seed != null ? saved.seed
      : (CONFIG.SEED !== null ? CONFIG.SEED : Math.floor(Math.random() * 1e9));
    // Emplacement de la base : celui de l'hôte, de la sauvegarde, ou celui qu'on vient de choisir.
    // Les sauvegardes d'avant la 0.11 n'en ont pas : base au centre, comme avant.
    const stub = saved && !saved.removed;      // invité en coop qui n'a pas encore de partie solo
    const baseTile = welcome ? welcome.base : (saved && saved.base) || pick || null;
    this.pendingBase = !welcome && !baseTile && (!saved || stub);   // nouvelle partie : on choisit d'abord
    this.autoHost = !!(pick && pick.host);     // « Héberger » cliqué avant d'avoir choisi

    // Monde + base
    this.regionId = 'island';                  // région où l'on est (voir regions.js)
    this.world = new World(CONFIG.MAP_W, CONFIG.MAP_H, seed);
    const R = CONFIG.BASE_CLEAR_RADIUS, w = this.world;
    let cx = Math.floor(w.w / 2), cy = Math.floor(w.h / 2), npcSpots;
    if (baseTile && Number.isInteger(baseTile.tx) && Number.isInteger(baseTile.ty)
      && w.inBounds(baseTile.tx - R, baseTile.ty - R) && w.inBounds(baseTile.tx + R, baseTile.ty + R)) {
      cx = baseTile.tx;
      cy = baseTile.ty;
      npcSpots = placeNpcs(w);                 // campements des PNJ (dégagés et aplanis)
      w.clearArea(cx, cy, R);
    } else {
      if (!this.pendingBase) w.clearArea(cx, cy, R);
      npcSpots = placeNpcs(w);
    }
    w.changed.length = 0;
    this.npcSpots = npcSpots;
    this.base = new Base(this.world, cx, cy);
    if (this.pendingBase) {
      // Pas encore de base : elle n'existe que pour le choix de l'emplacement
      w.colliders.splice(w.colliders.indexOf(this.base.collider), 1);
    }
    this.interior = new Interior(this);        // l'intérieur de la base (une map à part)
    this.inside = false;                       // le joueur local est-il dans la base ?
    this.nearItem = null;                      // meuble utilisable à portée (dans la base)
    this.atDoor = false;                       // devant la porte de la base (dehors)
    this.fading = false;                       // fondu au noir en cours
    this.resumeInside = null;                  // partie sauvegardée dans la base
    this.npcs = NPCS.map((data, k) => new Npc(data, npcSpots[k], this.world));
    if (!this.pendingBase) placePier(this.world, cx, cy, R + 4);   // ponton du bateau (voyage), au plus près de la base
    this.world.changed.length = 0;
    this.island = this.world;                  // l'île reste en mémoire pendant les voyages
    this.regions = { island: { world: this.world, view: null } };
    this.regionSaves = (saved && !welcome && saved.regions) || {};   // objets récoltés des autres régions
    this.quests = new QuestBook();
    this.nearNpc = null;
    this.gear = new Gear();                    // inventaire et équipement (voir gear.js)
    if (saved) this.gear.load(saved.gear, !!welcome);   // les objets te suivent aussi en coop
    this.jobs = new Jobs();                    // métiers personnels (voir jobs.js)
    if (saved) this.jobs.load(saved.jobs);
    this.gear.jobs = this.jobs;                // talents : statistiques, vitesse, chance (voir gear.js)
    this.fishing = new Fishing(this);          // pêche (voir fishing.js)
    this.herd = new Herd(this);                // animaux à chasser (voir animals.js)
    this.player = new Player(this.base.x, this.base.y + CONFIG.TILE * 2.2,
      welcome ? PLAYER_COLORS[welcome.color] : undefined, 'soldier');
    // Les ressources (inventaire d'équipe en coop) sont rangées dans les cases du sac
    this.player.inventory = this.gear.resources;

    if (welcome) {
      // Invité : le monde, la base et l'inventaire viennent de l'hôte.
      this.world.applyRemoved(welcome.removed);
      for (const [i, hp] of welcome.hp) this.world.objectHp[i] = hp;
      this.world.changed.length = 0;
      Object.assign(this.player.inventory, welcome.inv);
      this.base.setLevel(welcome.level);
      this.player.x = welcome.spawn.x;
      this.player.y = welcome.spawn.y;
      this.unstuckPlayer();
      this.quests.load(welcome.quests);
      if (saved) Object.assign(this.stats, saved.stats || {}); // statistiques perso gardées
    } else if (saved) {
      this.world.applyRemoved(saved.removed || []);
      Object.assign(this.player.inventory, saved.inventory || {});
      Object.assign(this.stats, saved.stats || {});
      this.playTime = saved.playTime || 0;
      this.base.setLevel(saved.baseLevel || 1);
      if (saved.player) { this.player.x = saved.player.x; this.player.y = saved.player.y; }
      // Sauvegardé dans la base : on y retournera en reprenant la partie.
      if (this.interior.containsPx(this.player.x, this.player.y)) {
        if (this.base.hasDoor) this.resumeInside = { x: this.player.x, y: this.player.y };
        this.player.x = this.base.doorPos.x;
        this.player.y = this.base.doorPos.y + CONFIG.TILE * 0.7;
      }
      this.quests.load(saved.quests);
      this.health.load(saved.health);
      this.unstuckPlayer();
    }
    Achievements.restore(saved && saved.achievements);

    // --- Vues 3D ---
    this.worldView = new WorldView(this.scene, this.world);
    this.regions.island.view = this.worldView;
    this.scene.add(this.player.model);
    if (!this.pendingBase) this.scene.add(this.base.group);
    for (const npc of this.npcs) this.scene.add(npc.group);
    this.horde = new Horde(this);   // zombies (placés à la fin, une fois la coop connue)

    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.52, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.scene.add(this.targetRing);

    this.rig = new CameraRig();
    this.effects = new Effects(this.scene, this.rig.camera);
    this.effects.filter = (pos) => !this.interior.contains3(pos);
    this.ui = new UI(this);
    this.menu = new Menu(this);
    this.dialog = new QuestDialog(this);
    this.inventory = new InventoryScreen(this);
    this.hotbar = new HotbarHud(this);
    this.fp = new FirstPerson(this);           // vue à la 1re personne (touche V, voir firstperson.js)
    this.dev = new DevTools(this);             // mode développeur (pseudos Rom_Dev / Chris_Dev, voir dev.js)
    this.chests = new Chests(this);            // coffres posés (voir chests.js)
    this.chests.load(welcome ? welcome.chests : saved && saved.chests);
    this.nearChest = null;
    this.builds = new Builds(this);            // défenses posées dehors (voir builds.js)
    this.builds.load(welcome ? welcome.builds : saved && saved.builds);
    this.nearBuild = null;
    this.truck = new Truck(this, welcome ? welcome.truck : saved && saved.truck);   // base mobile (voir truck.js)
    if (welcome && welcome.truck) this.truck.apply(welcome.truck, null);
    if (welcome && welcome.weather) this.weather.set(welcome.weather.w, welcome.weather.d);
    this.nearTruck = false;
    this.places = new Places(this);            // hôpital, commissariat, supermarché (voir places.js)
    this.places.enter(this.regionId);
    this.nearCrate = null;
    this.survivors = new Survivors(this);      // survivants à recruter, équipe de la base (voir survivors.js)
    this.nearSurvivor = false;
    this.factions = new Factions(this);        // pillards, secte, militaires (voir factions.js)
    this.nearEnvoy = false;
    this.choice = new Choice(this);            // fenêtre de choix (voir choice.js)
    this.dilemmas = new Dilemmas(this);        // dilemmes moraux (voir dilemmas.js)
    this.evac = new Evac(this);                // hélicoptère d'évacuation (voir evac.js)
    this.heritage = new Heritage(this);        // mort permanente avec héritage (voir heritage.js)
    this.dog = new Dog(this);                  // chien compagnon (voir dog.js)
    this.shared = new Shared(this);            // coop : état partagé de tout ça (voir shared.js)
    this.nearDog = false;
    this.nearEvac = false;
    this.wheelAcc = 0;
    // Sauvegarde d'avant la 0.9 : le surplus de ressources va dans des coffres devant la base
    if (saved && !welcome && saved.gear && !Array.isArray(saved.gear.slots)) this.storeOldResources();
    this.travelScreen = new TravelScreen(this);
    this.picker = new BasePicker(this);        // choix de l'emplacement de la base (voir basepick.js)
    if (pick) this.welcomeNote = '🏕️ Ta base est installée ici. Bonne survie !';
    // Lampe frontale : allumée la nuit (Ville morte)
    this.torch = new THREE.PointLight('#ffd9a8', 0, 12, 1.2);
    this.torch.position.set(0, 1.9, 0.4);
    this.player.model.add(this.torch);

    Achievements.onUnlock = (a) => {
      this.ui.toast(`🏆 Succès : ${a.name}`, '#ffd34d');
      Sound.play('achievement');
    };

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('beforeunload', () => {
      if (!this.skipSave && this.state !== 'title') Save.save(this);
    });

    this.applySettings();
    this.player.syncModel(this.world, 1);

    if (welcome) this.coop = new CoopSession(this, 'client', welcome);
    const startRegion = welcome ? welcome.region : saved && saved.region;
    if (startRegion && startRegion !== 'island' && REGIONS[startRegion]) {
      this.switchRegion(startRegion, welcome
        ? { removed: welcome.rremoved, hp: welcome.rhp, pos: welcome.spawn }
        : { removed: (this.regionSaves[startRegion] || {}).removed, pos: saved.player });
    } else {
      this.horde.populate();   // invité : rien, les zombies viennent de l'hôte
    }

    if (welcome) {
      this.startPlaying();
      this.ui.toast(`🤝 Partie rejointe ! (${this.coop.playerCount} joueurs)`, '#9ff59f');
    } else if (sessionStorage.getItem('autostart')) {
      // Après "Nouvelle partie", on lance directement le jeu.
      sessionStorage.removeItem('autostart');
      this.startPlaying();
      if (pick) Save.save(this);   // l'emplacement de la base est gardé tout de suite
    } else {
      this.enterTitle();
    }
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.rig.resize(window.innerWidth, window.innerHeight);
    if (this.fp) this.fp.resize(window.innerWidth, window.innerHeight);
  }

  // Applique les options (appelé au démarrage et quand une option change).
  applySettings() {
    const v = Settings.values;
    Sound.applyVolumes();
    if (this.renderer.shadowMap.enabled !== v.shadows) {
      this.renderer.shadowMap.enabled = v.shadows;
      this.scene.traverse((o) => {
        if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; });
      });
    }
    Platform.setFullscreen(v.fullscreen);
    if (this.fp && this.fp.on !== !!v.firstPerson) this.fp.on = !!v.firstPerson;
  }

  // ---------- États ----------
  enterTitle() {
    if (this.inside) this.setInside(false);
    this.state = 'title';
    this.ui.setInGame(false);
    this.menu.refreshTitle();
    // Premier lancement : on crée d'abord son personnage
    if (Profile.exists) this.menu.show('title');
    else this.menu.showProfile();
    this.rig.distance = 26;
    this.rig.pitch = 0.8;
    this.rig.snap(this.onIsland ? this.to3D(this.base.x, this.base.y) : this.player.model.position, this.world);
  }

  // Conversion d'une ancienne partie : on garde 2 piles de chaque ressource sur soi,
  // le reste est rangé dans des coffres posés devant la base.
  storeOldResources() {
    const gear = this.gear, T = CONFIG.TILE, b = this.base, store = [];
    for (const k of Object.keys(RESOURCES)) {
      const total = gear.count(k);
      if (!total) continue;
      gear.take(k, total);
      const keep = Math.min(total, 2 * itemMax(k));
      gear.give(k, keep);
      if (total > keep) store.push([k, total - keep]);
    }
    if (!store.length) return;
    let c = null, n = 0;
    for (let [k, left] of store) {
      while (left > 0) {
        if (!c || c.slots.space(k) <= 0) {
          const d = b.data.size / 2 + 1.3;
          c = this.chests.create({ zone: 'island', x: b.x + (n % 2 ? 1 : -1) * (1.2 + Math.floor(n / 2) * 0.9) * T,
            y: b.y + d * T, rot: 0 });
          n++;
        }
        left = c.slots.add(k, left);
      }
    }
    this.chests.fixAll();
    this.welcomeNote = `📦 Nouvel inventaire en cases ! Le surplus de tes ressources est rangé dans ${n} coffre${n > 1 ? 's' : ''} devant la base.`;
  }

  startPlaying() {
    // Nouvelle partie : on choisit d'abord où poser la base
    if (this.pendingBase) { this.picker.start(); return; }
    this.state = 'playing';
    if (this.welcomeNote) { this.ui.toast(this.welcomeNote, '#ffe07a'); this.welcomeNote = null; }
    this.menu.note = null;
    this.menu.hideAll();
    this.ui.setInGame(true);
    if (this.playTime < 30) this.ui.showHelpFor(8);
    this.rig.distance = CONFIG.CAMERA_DISTANCE;
    this.rig.pitch = CONFIG.CAMERA_PITCH;
    this.rig.yaw = 0;
    if (this.resumeInside) {
      this.setInside(true, this.resumeInside);
      this.resumeInside = null;
    }
    this.rig.snap(this.player.model.position, this.map);
    Achievements.check(this);
  }

  newGame() {
    this.skipSave = true;
    Save.clear();
    sessionStorage.setItem('autostart', '1');
    location.reload();
  }

  pause() {
    this.dialog.close();
    this.state = 'paused';
    this.ui.setInGame(false);
    this.menu.show('pause');
    Save.save(this);
  }

  resume() {
    this.state = 'playing';
    this.menu.hideAll();
    this.ui.setInGame(true);
    this.fp.lock();
  }

  backToTitle() {
    if (this.coop && !this.coop.isHost) { this.leaveCoop(); return; }
    Save.save(this);
    if (this.coop) { this.coop.stop(); this.coop = null; }
    this.enterTitle();
  }

  // ---------- Inventaire et équipement ----------
  // chest = coffre à ouvrir en même temps (ou null)
  // bench = ouvert depuis l'établi de la base : toutes les recettes (sinon, seulement BASIC_CRAFT)
  openInventory(chest = null, bench = false) {
    if (this.state === 'title') return;
    this.dialog.close();
    this.state = 'paused';            // en solo le jeu s'arrête ; en coop le monde continue
    this.ui.setInGame(false);
    this.menu.show('inventory');
    this.inventory.open(chest, bench);
    if (chest) Sound.play('door');
  }

  closeInventory() {
    if (this.menu.current !== 'inventory') return;
    this.inventory.close();
    this.resume();
    Achievements.check(this);
    Save.save(this);
  }

  // Fabriquer un objet à l'atelier (avec les ressources de l'équipe en coop)
  craft(id) {
    const block = this.gear.craftBlock(id, this);
    if (block) { Sound.play('deny'); this.ui.toast(block, '#ff9c9c'); return; }
    if (this.isClient) { Net.api.send('host', { t: 'craft', item: id }); return; }
    const cost = GEAR[id].cost;
    for (const k in cost) this.player.inventory[k] -= cost[k];
    if (this.coop) Net.api.broadcast({ t: 'inv', inv: { ...this.player.inventory } });
    this.onCrafted(id);
  }

  // Hôte : un invité veut fabriquer un objet
  craftForPeer(peer, id) {
    const it = GEAR[id], inv = this.player.inventory;
    if (!it || !it.cost) return;
    const ok = (!it.base || this.base.level >= it.base)
      && Object.keys(it.cost).every((k) => (inv[k] || 0) >= it.cost[k]);
    if (!ok) { Net.api.send(peer, { t: 'deny' }); return; }
    for (const k in it.cost) inv[k] -= it.cost[k];
    Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    Net.api.send(peer, { t: 'crafted', item: id });
    this.ui.toast(`🛠️ ${this.coop.nameOf(peer)} a fabriqué : ${it.name}`, '#c9d2dd');
  }

  // L'objet fabriqué arrive dans l'inventaire (outils et armes : dans la barre d'objets si possible)
  onCrafted(id) {
    const it = GEAR[id], out = recipeOutput(id);
    let lost = 0;
    for (const k in out) lost += this.gear.give(k, out[k]);
    this.gear.crafted.add(id);
    this.generalXp(it.slot ? 8 : 2);
    if (this.inside) this.interior.refreshRack(this.gear);
    Sound.play(it.slot ? 'upgrade' : 'collect');
    const where = it.slot && ARMOR_SLOTS.includes(it.slot) && Object.values(this.gear.armor).includes(id) ? 'porté'
      : this.gear.inv.s.slice(0, HOTBAR).some((st) => st && st.id in out) ? 'dans ta barre d’objets' : 'dans ton sac';
    this.ui.toast(`🛠️ Fabriqué : ${it.name} (${lost ? 'réserve : sac plein' : where})`, '#ffe07a');
    this.onGearChanged();
    this.inventory.render(true);
  }

  onGearChanged() {
    Achievements.check(this);
    Save.save(this);
  }

  // ---------- Barre d'objets et objets en main ----------
  selectSlot(i) {
    const before = this.gear.sel;
    this.gear.select(i);
    if (this.gear.sel !== before) Sound.play('click');
  }

  // Le bois se coupe à la hache, les minéraux à la pioche, les voitures au pied-de-biche
  // (voir TOOL_FOR dans gear.js). Renvoie le message à afficher, ou '' si l'outil en main convient.
  missingTool(target) {
    const stat = target && OBJ_INFO[target.type].stat;
    if (!stat || this.gear.canHarvest(stat)) return '';
    const kind = Gear.toolFor(stat), k = TOOL_KINDS[kind], need = Gear.tierFor(stat), slot = this.gear.toolSlot(kind, need);
    if (slot >= 0) return `${k.icon} Il faut ${k.name}${need > 1 ? ` de palier ${need}` : ''} : touche ${slot + 1}`;
    if (need <= 1) return `${k.icon} Il faut ${k.name} (à fabriquer à l’atelier : I)`;
    const t = Gear.toolOfTier(kind, need);
    return `${k.icon} ${OBJ_INFO[target.type].name} : il faut ${k.name} de palier ${need}${t ? ` (${GEAR[t].name})` : ''}, à fabriquer à l’atelier (I)`;
  }

  // En solo, on ne récolte pas si le butin ne rentre plus dans le sac
  bagFull(target) {
    return !this.coop && !this.dev.on && !!target && !this.gear.hasRoom(OBJ_INFO[target.type].drop);
  }

  // Touche R / clic droit : utiliser l'objet en main
  useHeld() {
    const gear = this.gear, id = gear.heldId, it = id && GEAR[id];
    if (!it) return;
    if (it.build) this.placeBuild(id);
    else if (it.place) this.placeChest();
    else if (WEAR_SLOTS.includes(it.slot)) {
      // Une tenue en main : on la porte (l'ancienne prend sa place dans la barre)
      const old = gear.armor[it.slot];
      gear.armor[it.slot] = id;
      gear.inv.s[gear.sel] = old ? { id: old, n: 1 } : null;
      Sound.play('click');
      this.ui.toast(`${it.icon} Tu portes : ${it.name}`, '#ffe07a');
      this.onGearChanged();
    } else if (it.read) this.readDoc(id);
    else if (it.sleep) this.sleepOutside();
    else if (it.heal || it.cure) this.eat(id);
  }

  // Lire un document trouvé (lettre, journal intime, dessin d'enfant) : chacun dans l'ordre de l'histoire
  readDoc(id) {
    const st = this.gear.inv.s[this.gear.sel], d = READ_DOCS[id] || READ_DOCS.letter;
    if (!st) return;
    st.n--;
    if (!st.n) this.gear.inv.s[this.gear.sel] = null;
    const n = this.stats[d.stat] = (this.stats[d.stat] || 0) + 1;
    const pool = d.pool();
    Sound.play('click');
    this.ui.showNote(`${d.title} (${(n - 1) % pool.length + 1}/${pool.length})`, pool[(n - 1) % pool.length]);
    this.onGearChanged();
  }

  // Manger / se soigner avec l'objet en main
  eat(id) {
    const it = GEAR[id], h = this.health;
    if (!((it.heal && h.hp < HEALTH.max) || (it.cure && h.infected) || (it.rest && h.fatigue >= 5))) {
      Sound.play('deny');
      this.ui.toast(it.cure ? 'Tu n’es pas infecté' : 'Santé déjà au maximum', '#c9d2dd');
      return;
    }
    const st = this.gear.inv.s[this.gear.sel];
    st.n--;
    if (!st.n) this.gear.inv.s[this.gear.sel] = null;
    if (it.heal) {
      h.hp = Math.min(HEALTH.max, h.hp + it.heal);
      this.ui.toast(`${it.icon} +${it.heal} PV`, '#9ff59f');
    }
    if (it.rest) h.fatigue = Math.max(0, h.fatigue - it.rest);
    if (it.cure && h.infected) {
      h.cure();
      this.ui.toast(`${it.icon} Infection guérie !`, '#9fd8ff');
    }
    Sound.play('heal');
    this.effects.burst(this.to3D(this.player.x, this.player.y, 1.2), '#9ff59f', 12);
    this.onGearChanged();
  }

  // Poser le coffre tenu en main devant soi
  placeChest() {
    const spot = this.chests.spotInFront();
    if (!spot) { Sound.play('deny'); this.ui.toast('Pas de place ici pour poser le coffre', '#ff9c9c'); return; }
    const st = this.gear.inv.s[this.gear.sel];
    st.n--;
    if (!st.n) this.gear.inv.s[this.gear.sel] = null;
    if (this.isClient) Net.api.send('host', { t: 'place', ...spot });
    else this.chests.broadcast(this.chests.create(spot));
    this.player.lookAt(spot.x, spot.y);
    Sound.play('door');
    this.ui.toast('🧰 Coffre posé : [E] devant pour l’ouvrir', '#ffe07a');
    this.onGearChanged();
  }

  // Poser une défense devant soi (barricade, piège, baril)
  placeBuild(id) {
    const it = GEAR[id], spot = this.builds.spotInFront(it.build);
    if (!spot) { Sound.play('deny'); this.ui.toast(this.inside ? 'Les défenses se posent dehors' : 'Pas de place ici', '#ff9c9c'); return; }
    const st = this.gear.inv.s[this.gear.sel];
    st.n--;
    if (!st.n) this.gear.inv.s[this.gear.sel] = null;
    if (this.isClient) Net.api.send('host', { t: 'bplace', ...spot });
    else this.builds.broadcast(this.builds.create(spot));
    Sound.play(it.build === 'barricade_metal' || it.build === 'barrel' ? 'metal' : 'chop');
    this.ui.toast(`${it.icon} ${it.name} posé${it.build === 'barricade' || it.build === 'barricade_metal' || it.build === 'spike_pit' ? 'e' : ''}`, '#ffe07a');
    this.onGearChanged();
  }

  // Message pour toute l'équipe (hôte ou solo)
  teamToast(text, color) {
    this.ui.toast(text, color);
    if (this.coop && this.coop.isHost) Net.api.broadcast({ t: 'toast', text, color });
  }

  // Ramasser un coffre vide (bouton de sa fenêtre)
  pickupChest(c) {
    if (!c.slots.isEmpty()) return;
    this.closeInventory();
    if (this.isClient) { Net.api.send('host', { t: 'unplace', id: c.id }); return; }
    this.chests.remove(c.id);
    if (this.coop) Net.api.broadcast({ t: 'chestRm', id: c.id });
    this.gear.give('chest', 1);
    Sound.play('collect');
    this.ui.toast('🧰 Coffre ramassé', '#ffe07a');
    this.onGearChanged();
  }

  // ---------- Coop ----------
  get isClient() { return !!this.coop && !this.coop.isHost; }

  // Ouvre la partie actuelle aux amis (réseau local + Steam).
  async hostCoop() {
    if (this.coop) return;
    // Pas encore de base : on la pose d'abord, la partie s'ouvrira juste après
    if (this.pendingBase) { this.menu.setCoopStatus(''); this.picker.start(true); return; }
    this.menu.setCoopStatus('Ouverture de la partie…');
    const r = await Net.api.host();
    const info = r.ok ? r.value : null;
    if (!info || (!info.addresses.length && !info.steamLobby)) {
      Net.api.stop();
      this.menu.setCoopStatus('Impossible d’ouvrir la partie' + (r.ok ? ' (port 47800 déjà utilisé ?)' : ' : ' + r.error), true);
      return;
    }
    this.coop = new CoopSession(this, 'host', { info });
    this.menu.setCoopStatus('');
    if (this.state === 'title') this.startPlaying();
    else this.menu.refreshPause();
    this.ui.toast('🤝 Partie ouverte en coop ! (infos dans le menu Échap)', '#9ff59f');
  }

  // Rejoint un ami : kind = 'lan' (adresse IP) ou 'steam' (salon).
  async joinCoop(kind, target) {
    if (this.coop) return;
    if (!target) { this.menu.setCoopStatus("Entre l'adresse IP de l'hôte.", true); return; }
    this.menu.setCoopStatus('Connexion…');
    const r = kind === 'steam' ? await Net.api.joinSteam(target) : await Net.api.joinLan(target);
    if (!r.ok) {
      Net.api.stop();
      this.menu.setCoopStatus('Connexion impossible : ' + r.error, true);
      return;
    }
    // On recharge le jeu avec le monde de l'hôte (la sauvegarde solo n'est pas touchée).
    if (this.state !== 'title') Save.save(this);
    this.skipSave = true;
    sessionStorage.setItem('coop-join', '1');
    location.reload();
  }

  // Invité : quitte la partie et revient à sa propre partie solo.
  leaveCoop(message) {
    if (this.coop) Save.save(this); // statistiques et succès seulement
    this.skipSave = true;
    Net.api.stop();
    sessionStorage.removeItem('coop-join');
    if (message) sessionStorage.setItem('coop-message', message);
    location.reload();
  }

  // Joueur local (id utilisé dans les messages de coop)
  get myId() { return this.coop ? this.coop.myId : 'host'; }

  // ---------- Outils ----------
  // Convertit une position de la map (pixels) en point 3D.
  to3D(px, py, lift = 0) {
    const T = CONFIG.TILE;
    return new THREE.Vector3(px / T, this.mapFor(px, py).heightAt(px, py) + lift, py / T);
  }

  // ---------- Intérieur de la base ----------
  // La map où se trouve le joueur local (l'île ou l'intérieur de la base)
  get map() { return this.inside ? this.interior : this.world; }

  // La map et la scène 3D d'une position (pixels) : l'intérieur est rangé loin de l'île.
  mapFor(px, py) { return this.interior.containsPx(px, py) ? this.interior : this.world; }
  sceneFor(px, py) { return this.interior.containsPx(px, py) ? this.interior.scene : this.scene; }

  // Passe dedans (on = true) ou dehors, sans fondu. pos = position dans la base (sinon : la porte).
  setInside(on, pos = null) {
    const p = this.player, T = CONFIG.TILE, rig = this.rig;
    if (on) {
      this.interior.ensure(this.base.level);
      if (this.chests) this.chests.fixAll();
      const e = pos || this.freeSpot(this.interior, this.interior.entry);
      p.x = e.x;
      p.y = e.y;
      if (!pos) p.dir = { x: 0, y: -1 };
      this.outsideCam = { distance: rig.distance, pitch: rig.pitch };
      rig.distance = INTERIOR.cameraDistance;
      rig.pitch = INTERIOR.cameraPitch;
      rig.yaw = 0;
      rig.maxDistance = INTERIOR.cameraMax;
      this.interior.refreshRack(this.gear);
    } else {
      const d = this.base.doorPos;
      const e = this.freeSpot(this.world, { x: d.x, y: d.y + T * 0.7 });
      p.x = e.x;
      p.y = e.y;
      p.dir = { x: 0, y: 1 };
      if (this.outsideCam) {
        rig.distance = this.outsideCam.distance;
        rig.pitch = this.outsideCam.pitch;
        this.outsideCam = null;
      }
      rig.yaw = 0;
      rig.maxDistance = null;
    }
    this.inside = on;
    if (on) this.unstuckInside();
    (on ? this.interior.scene : this.scene).add(p.model);
    this.effects.setZone(on ? this.interior.scene : this.scene,
      on ? (v) => this.interior.contains3(v) : (v) => !this.interior.contains3(v));
    this.target = this.zTarget = this.gunTarget = this.nearNpc = this.nearItem = this.nearChest = null;
    this.atDoor = false;
    this.dialog.close();
    p.syncModel(this.map, 1);
    rig.snap(p.model.position, this.map);
  }

  // En coop, deux joueurs qui passent la porte ne s'empilent pas : on décale sur le côté.
  freeSpot(map, e) {
    if (!this.coop) return e;
    const T = CONFIG.TILE, p = this.player, peers = [...this.coop.peers.values()];
    for (const dx of [0, -0.7, 0.7, -1.4, 1.4]) {
      const x = e.x + dx * T, r = p.rectAt(x, e.y);
      if (map.collidesRect(r.x, r.y, r.w, r.h)) continue;
      if (!peers.some(q => Math.hypot(q.tx - x, q.ty - e.y) < T * 0.5)) return { x, y: e.y };
    }
    return e;
  }

  // Entrer ou sortir par la porte, avec un fondu au noir
  goThroughDoor(on) {
    if (this.fading) return;
    this.fading = true;
    Sound.play('door');
    this.ui.fade(true);
    setTimeout(() => {
      this.setInside(on);
      this.ui.fade(false);
      this.fading = false;
      if (on && !this.stats.home) {
        this.stats.home = 1;
        this.ui.toast('🏠 Bienvenue chez toi ! Lit, établi et table des plans t’attendent.', '#ffe07a');
        Achievements.check(this);
      }
      Save.save(this);
    }, 260);
  }

  // Le plan a changé (base améliorée) : si le joueur est dans un meuble, on le ramène à la porte.
  unstuckInside() {
    const p = this.player, r = p.rectAt(p.x, p.y);
    if (this.interior.collidesRect(r.x, r.y, r.w, r.h)) {
      const e = this.interior.entry;
      p.x = e.x;
      p.y = e.y;
    }
  }

  // Touche E près d'un meuble de la base
  useFurniture(it) {
    switch (it.use) {
      case 'exit': this.goThroughDoor(false); break;
      case 'workbench': this.openInventory(null, true); break;
      case 'plans': this.requestUpgrade(); break;
      case 'sleep': this.sleep(); break;
      case 'infirmary': this.useInfirmary(); break;
      case 'radio': {
        Sound.play('radio');
        const sig = this.places.radio();   // signal de survivants (ou piège), une fois par jour
        if (sig) this.ui.showNote('📻 Signal radio', sig);
        else this.ui.toast('📻 ' + this.interior.nextRadioMessage(), '#cfe3c0');
        break;
      }
    }
  }

  // Dormir : fondu au noir, PV au maximum (l'infection reste)
  sleep() {
    if (this.fading) return;
    const h = this.health;
    this.fading = true;
    Sound.play('sleep');
    this.ui.fade(true, 0.6);
    setTimeout(() => {
      h.hp = HEALTH.max;
      h.flash = 0;
      h.fatigue = 0;
      this.ui.fade(false, 0.9);
      this.fading = false;
      this.ui.toast(h.infected
        ? '😴 Tu as dormi : reposé, PV au maximum… mais l’infection est toujours là.'
        : '😴 Bien dormi ! Reposé, PV au maximum.', h.infected ? '#a6e05a' : '#9fd8ff');
      Save.save(this);
    }, 1100);
  }

  // Sac de couchage : dormir dehors. Repose moins qu'un lit, et une chance d'être
  // surpris par des zombies (le « bruit » du dormeur les attire, réveil en sursaut).
  // Couchette du camion : presque un lit (repos complet), petit risque d'être surpris
  sleepInTruck() { this.sleepOutside(true); }

  sleepOutside(inTruck = false) {
    if (this.fading) return;
    const h = this.health, F = HEALTH.fatigue, p = this.player;
    const deny = (msg) => { Sound.play('deny'); this.ui.toast(msg, '#c9d2dd'); };
    if (this.inside) return deny('🛏️ Il y a un vrai lit ici : il repose mieux.');
    if (this.truck.driving) return deny('Gare le camion d’abord (E pour descendre).');
    if (h.fatigue < F.minSleep) return deny('Tu n’as pas sommeil.');
    const near = this.horde.zombies.some((z) => z.alive && Math.hypot(z.x - p.x, z.y - p.y) < F.nearZombies * CONFIG.TILE);
    if (near) return deny('🧟 Impossible de dormir : des zombies rôdent tout près.');
    const night = !!REGIONS[this.regionId].night;
    const risk = inTruck ? F.ambushTruck : this.inBaseZone ? F.ambushBase : night ? F.ambushNight : F.ambush;
    const ambushed = Math.random() < risk;
    this.fading = true;
    Sound.play('sleep');
    this.ui.fade(true, 0.6);
    setTimeout(() => {
      this.ui.fade(false, ambushed ? 0.25 : 0.9);
      this.fading = false;
      if (ambushed) {
        h.fatigue = Math.max(0, h.fatigue - F.campRest * 0.3);
        h.hp = Math.min(HEALTH.max, h.hp + HEALTH.max * F.campHeal * 0.25);
        this.makeNoise(p.x, p.y, F.ambushNoise);
        Sound.play('hurt');
        this.ui.toast('😱 Réveillé en sursaut : des zombies arrivent ! Dors plutôt à la base…', '#ff9c8c');
      } else if (inTruck) {
        h.fatigue = 0;
        h.hp = HEALTH.max;
        this.ui.toast('😴 Bien dormi dans la couchette du camion ! Reposé, PV au maximum.', '#9fd8ff');
      } else {
        h.fatigue = Math.max(0, h.fatigue - F.campRest);
        h.hp = Math.min(HEALTH.max, h.hp + HEALTH.max * F.campHeal);
        this.ui.toast('😴 Petit somme à la belle étoile : un peu reposé (un lit repose mieux).', '#9fd8ff');
      }
      Save.save(this);
    }, ambushed ? 900 : 1600);
  }

  // Lit d'infirmerie (Forteresse) : soigne tout, infection comprise
  useInfirmary() {
    const h = this.health;
    if (!h.infected && h.hp >= HEALTH.max) {
      this.ui.toast('Tu es en pleine forme.', '#c9d2dd');
      return;
    }
    const wasInfected = h.infected;
    h.heal();
    Sound.play('heal');
    this.ui.toast(wasInfected ? '💉 Infirmerie : infection guérie !' : '💉 Infirmerie : blessures soignées.', '#9fd8ff');
    this.effects.burst(this.to3D(this.player.x, this.player.y, 1.2), '#9fd8ff', 20);
    Save.save(this);
  }

  // Améliorer la base (dehors ou à la table des plans)
  requestUpgrade() {
    const base = this.base;
    if (!base.next) { this.ui.toast('🏰 Ta base est au niveau maximum !', '#ffe07a'); return; }
    if (!this.isClient) this.upgradeBase(this.myId);
    else if (base.canAfford(this.player.inventory)) Net.api.send('host', { t: 'up' });
    else this.onBaseUpgraded(this.myId, true);
  }

  // Trouve l'objet récoltable le plus proche du joueur.
  findTarget() {
    const T = CONFIG.TILE;
    const p = this.player;
    const ptx = Math.floor(p.x / T), pty = Math.floor(p.y / T);
    let best = null, bestDist = CONFIG.HARVEST_RANGE;
    const all = [];   // 1re personne : on choisit ensuite celui qu'on regarde
    for (let ty = pty - 3; ty <= pty + 3; ty++) {
      for (let tx = ptx - 3; tx <= ptx + 3; tx++) {
        const o = this.world.getObject(tx, ty);
        if (!o) continue;
        const ox = tx * T + T / 2, oy = ty * T + T / 2;
        const d = Math.hypot(ox - p.x, oy - p.y);
        const t = { tx, ty, x: ox, y: oy, type: o, index: this.world.idx(tx, ty) };
        if (this.fp.active) all.push(t);
        else if (d < bestDist) { bestDist = d; best = t; }
      }
    }
    return this.fp.active ? this.fp.pick(all, CONFIG.HARVEST_RANGE) : best;
  }

  // Le joueur local frappe un objet.
  harvest(target) {
    const { world, player } = this;
    if (world.objects[target.index] !== target.type) return; // déjà récolté
    player.lookAt(target.x, target.y);
    player.swing();
    this.hitFeedback(target.index, target.type);

    // Bonus de l'équipement : dégâts (p) et chance de ressource en plus (l)
    const stat = OBJ_INFO[target.type].stat;
    // Bruit : taper sur de la tôle s'entend de plus loin que couper du bois
    const tool = Gear.toolFor(stat);
    if (tool) this.makeNoise(target.x, target.y, tool === 'axe' ? ZOMBIE.noise.chop : ZOMBIE.noise.metal);
    const bonus = { p: this.gear.powerFor(stat) + this.jobs.power(stat) + (this.dev.oneHit ? 9999 : 0),
      l: this.gear.luck + this.jobs.extraChance(stat) };
    // Métier de mineur : coups plus forts sur les rochers et filons
    if (JOB_XP[stat] && JOB_XP[stat][0] === 'miner') bonus.p += Math.floor(this.jobs.rank('miner') / 3);
    // Talents : chance en plus de trouver le butin rare de ce métier
    if (LOOT.from[stat]) bonus.lb = this.jobs.lootBonus(LOOT.from[stat][0]);

    // Usure de l'outil (seulement s'il en faut un pour cet objet)
    if (tool) this.wearHeld();

    // En coop, c'est l'hôte qui décide du résultat.
    if (this.isClient) Net.api.send('host', { t: 'hit', i: target.index, type: target.type, ...bonus });
    else this.resolveHit(target.index, this.myId, bonus);
  }

  // Hôte (ou solo) : calcule le résultat d'un coup donné par "by".
  resolveHit(index, by, bonus = { p: 0, l: 0 }) {
    const { world, player } = this;
    const type = world.objects[index];
    if (!type) return;
    const info = OBJ_INFO[type];
    const hp = Math.max(0, world.objectHp[index] - (this.base.data.harvestPower + bonus.p));
    let msg;
    if (hp > 0) {
      msg = { t: 'hit', i: index, hp, by };
    } else {
      const amount = randInt(info.min, info.max) + (Math.random() < bonus.l ? 1 : 0);
      player.inventory[info.drop] = (player.inventory[info.drop] || 0) + amount; // inventaire d'équipe
      msg = { t: 'rm', i: index, amount, by };
      // Ressource bonus (ex. : du métal dans une épave)
      const ex = info.extra;
      if (ex && Math.random() < ex.chance) {
        msg.ex = randInt(ex.min, ex.max);
        player.inventory[ex.res] = (player.inventory[ex.res] || 0) + msg.ex;
      }
      // Butin rare du métier (sève, pierre à aiguiser, plaques renforcées)
      const lt = LOOT.from[info.stat];
      if (lt && Math.random() < lt[1] + (bonus.lb || 0)) { msg.lt = lt[0]; player.inventory[lt[0]] = (player.inventory[lt[0]] || 0) + 1; }
    }
    this.applyHitResult(msg);
    if (this.coop) this.coop.broadcastResult(msg);

    // Quêtes de récolte (partagées par l'équipe en coop)
    if (msg.t === 'rm') {
      const ready = this.quests.onHarvest(info.stat);
      for (const npc of ready) this.questEvent({ kind: 'ready', npc, step: this.quests.state[npc].step });
      if (this.coop && this.quests.activeList(this).length) this.syncQuests();
    }
  }

  // ---------- Quêtes ----------
  // Parler à un PNJ (bouton principal de la fenêtre) : accepter ou rendre sa quête.
  questAction(npcId, by = this.myId) {
    if (this.isClient) { Net.api.send('host', { t: 'quest', npc: npcId }); return; }
    const ev = this.quests.interact(npcId, this);
    if (!ev) return;
    this.questEvent({ ...ev, npc: npcId, by });
    if (this.coop) Net.api.broadcast({ t: 'inv', inv: { ...this.player.inventory } });
    if (ev.kind === 'done') Save.save(this);
  }

  // Hôte ou solo : affiche l'évènement et l'envoie aux invités.
  questEvent(ev) {
    this.onQuestEvent(ev);
    if (this.coop) this.syncQuests(ev);
  }

  syncQuests(ev = null) {
    Net.api.broadcast({ t: 'quests', s: this.quests.serialize(), ev });
  }

  // Tout le monde : messages et effets d'un évènement de quête.
  onQuestEvent(ev) {
    const data = NPC_BY_ID[ev.npc];
    const q = data && data.quests[ev.step];
    if (!q) return;
    const who = this.coop && ev.by && ev.by !== this.myId ? ` (${this.coop.nameOf(ev.by)})` : '';
    const npc = this.npcs.find((n) => n.id === ev.npc);
    if (ev.kind === 'accept') {
      Sound.play('collect');
      this.ui.toast(`📜 Quête acceptée : ${q.title}${who}`, '#ffe07a');
    } else if (ev.kind === 'ready') {
      Sound.play('collect');
      this.ui.toast(`✔ Objectif atteint : ${q.title} — retourne voir ${data.name}`, '#9ff59f');
    } else if (ev.kind === 'done') {
      Sound.play('upgrade');
      this.ui.toast(`✅ Quête terminée : ${q.title}${who}`, '#9ff59f');
      const pos = this.to3D(npc.x, npc.y, 2.3);
      this.effects.text(pos, '+ ' + resText(q.reward), '#ffe07a');
      this.effects.burst(this.to3D(npc.x, npc.y, 1.2), '#ffe07a', 24);
      Achievements.check(this);
    }
    this.dialog.render();
  }

  // Ressources trouvées par le joueur local (pêche, chasse) -> inventaire d'équipe.
  giveRes(res, n, x, y) {
    const r = RESOURCES[res];
    this.effects.text(this.to3D(x, y, 1.8), `+${n} ${r.icon}`, r.color);
    Sound.play('collect');
    this.stats[res] = (this.stats[res] || 0) + n;
    if (this.isClient) Net.api.send('host', { t: 'give', res, n });
    else this.addTeamRes(res, n);
  }

  // Hôte ou solo : ajoute à l'inventaire d'équipe (et prévient les invités)
  // Victor le marchand vend les butins rares, très cher (voir LOOT.price)
  buyLoot(k, peer = null) {
    const R = RESOURCES[k], price = LOOT.price;
    if (!R || !R.loot) return;
    if (this.isClient) { Net.api.send('host', { t: 'buy', k }); return; }
    if (peer) { if (!Shared.payFor(this, peer, price)) return; }
    else if (!Choice.has(this, price)) { Sound.play('deny'); this.ui.toast(`Victor secoue la tête : il veut ${Choice.costText(price)}.`, '#ff9c9c'); return; }
    else Choice.pay(this, price);
    this.addTeamRes(k, 1);
    Sound.play('collect');
    this.teamToast(`🛒 Victor vend 1 ${R.icon} ${R.name} pour ${Choice.costText(price)}. Cher payé !`, '#ffd34d');
  }

  addTeamRes(res, n) {
    this.player.inventory[res] = (this.player.inventory[res] || 0) + n;
    if (this.coop) Net.api.broadcast({ t: 'inv', inv: { ...this.player.inventory } });
  }

  // XP de métier pour une action (voir jobs.js) ; (x, y) = où afficher le gain.
  jobXp(action, x, y) {
    const j = JOB_XP[action];
    if (!j) return;
    const { up, gup } = this.jobs.gainFor(action);
    const job = JOBS[j[0]];
    this.effects.text(this.to3D(x, y, 3), `+${j[1]} XP ${job.icon}`, job.color);
    if (up) {
      Sound.play('upgrade');
      this.ui.toast(`${job.icon} ${job.name} : niveau ${up} ! ${job.bonus(up - 1)} · +1 point de talent (I)`, job.color);
      Achievements.check(this);
    }
    if (gup) this.generalUp(gup);
  }

  // Usure de l'outil ou de la canne en main : prévient quand il va casser, puis quand il casse
  wearHeld(n = 1) {
    const id = this.gear.heldId;
    this.wearNotice(id, this.gear.wear(n));
  }
  // Arme utilisée (en main, équipée sur le personnage, ou arme à feu de la barre)
  wearWeapon(slot) {
    const w = this.gear.wearWeapon(slot);
    if (w) this.wearNotice(w.id, w.r);
  }
  wearNotice(id, r) {
    if (!r || !id) return;
    const it = ITEMS[id];
    if (r === 'low') this.ui.toast(`⚠️ ${it.icon} ${it.name} est presque usé(e) : pense à en refabriquer un(e).`, '#f0c040');
    else {
      Sound.play('deny');
      this.effects.text(this.to3D(this.player.x, this.player.y, 2.4), `💥 ${it.icon}`, '#ff9c8c');
      this.ui.toast(`💥 ${it.icon} ${it.name} s’est cassé(e) ! Refabrique-le à l’${BASIC_CRAFT.includes(id) ? 'inventaire (I)' : 'établi de la base'}.`, '#ff9c8c');
      this.onGearChanged();
    }
  }

  // XP générale seule (fabriquer…)
  generalXp(n) {
    const gup = this.jobs.gainGeneral(n);
    if (gup) this.generalUp(gup);
  }
  generalUp(l) {
    Sound.play('upgrade');
    this.ui.toast(`⭐ Niveau général ${l} ! +1 point de talent général (I → Talents)`, '#ffe07a');
  }

  // Tout le monde : applique le résultat d'un coup (message 'hit' ou 'rm').
  applyHitResult(msg) {
    const { world, effects } = this;
    const i = msg.i;
    const type = world.objects[i];
    if (!type) return;
    const info = OBJ_INFO[type];
    const T = CONFIG.TILE;
    const tx = i % world.w, ty = Math.floor(i / world.w);
    const x = tx * T + T / 2, y = ty * T + T / 2;
    const mine = msg.by === this.myId;
    const near = !this.coop || this.coop.peerDistance(x, y) < 14;

    if (!mine && this.coop) {
      this.coop.peerSwing(msg.by, x, y);
      if (near) this.hitFeedback(i, type);
    }

    if (msg.t === 'hit') {
      world.objectHp[i] = msg.hp;
      return;
    }

    // Objet détruit
    world.removeObject(tx, ty);
    const res = RESOURCES[info.drop];
    const ex = msg.ex && info.extra ? RESOURCES[info.extra.res] : null;
    if (mine) {
      this.stats[info.drop] = (this.stats[info.drop] || 0) + msg.amount;
      this.stats[info.stat] = (this.stats[info.stat] || 0) + 1;
      if (ex) this.stats[info.extra.res] = (this.stats[info.extra.res] || 0) + msg.ex;
      this.jobXp(info.stat, x, y);
      // Ruines, débris : parfois un journal ou un dessin d'avant
      if (['ruins', 'debris', 'cars', 'safes'].includes(info.stat) && Math.random() < DOC_RUIN_CHANCE) {
        const doc = Math.random() < 0.6 ? 'journal' : 'drawing';
        this.gear.give(doc, 1);
        this.ui.toast(`${ITEMS[doc].icon} Tu trouves : ${ITEMS[doc].name} (R pour lire)`, '#ffe07a');
        this.onGearChanged();
      }
    }
    if (mine || near) {
      if (mine) Sound.play('collect');
      effects.burst(this.to3D(x, y, 0.6), res.color, 14);
      effects.text(this.to3D(x, y, 1.8), `+${msg.amount} ${res.icon}`, res.color);
      if (ex) effects.text(this.to3D(x, y, 2.4), `+${msg.ex} ${ex.icon}`, ex.color);
    }
    if (msg.lt && RESOURCES[msg.lt]) {
      const L = RESOURCES[msg.lt];
      if (mine || near) effects.text(this.to3D(x, y, 3), `+1 ${L.icon}`, L.color);
      if (mine) { this.stats[msg.lt] = (this.stats[msg.lt] || 0) + 1; this.ui.toast(`✨ Butin rare : ${L.icon} ${L.name} !`, L.color); }
    }
    if (mine) Achievements.check(this);
  }

  // Son, éclats et tremblement quand un objet est frappé.
  hitFeedback(index, type) {
    const info = OBJ_INFO[type];
    const T = CONFIG.TILE, w = this.world.w;
    const x = (index % w) * T + T / 2, y = Math.floor(index / w) * T + T / 2;
    this.world.shake = { index, t: 0.18 };
    Sound.play(info.sound);
    this.effects.burst(this.to3D(x, y, 0.7), info.particle, 6);
  }

  // ---------- Zombies et santé ----------
  // Dégâts au corps à corps : arme de mêlée en main, sinon la force de base (+ bonus "tout")
  meleeDamage() {
    const m = this.gear.weaponIn('melee');
    return (m ? m.weapon.dmg : this.base.data.harvestPower) + this.gear.powerFor('zombies') + (this.dev.oneHit ? 999 : 0);
  }

  // Délai entre deux coups de mêlée
  meleeCooldown() {
    const m = this.gear.weaponIn('melee');
    return (m ? m.weapon.cd : CONFIG.HARVEST_COOLDOWN) * (1 - this.gear.haste);
  }

  // Le joueur local frappe un zombie (touche E).
  attackZombie(z) {
    const { player } = this;
    const m = this.gear.weaponIn('melee');
    player.lookAt(z.x, z.y);
    player.setHeld(m ? m.id : null);
    player.swing();
    Sound.play('zhit');
    this.effects.burst(this.to3D(z.x, z.y, 0.8), '#6b8f4a', 8);
    this.hitZombie(z, this.meleeDamage(), false, m ? m.id : null);
    if (m) this.wearWeapon('melee');
  }

  // Le joueur local frappe un animal (touche E, métier de chasseur)
  huntAnimal(a) {
    const { player } = this;
    const m = this.gear.weaponIn('melee');
    player.lookAt(a.x, a.y);
    player.setHeld(m ? m.id : null);
    player.swing();
    Sound.play('zhit');
    this.herd.hit(a, this.meleeDamage() * this.jobs.damageVsAnimals());
    if (m) this.wearWeapon('melee');
  }

  // Le joueur local tire (touche F) sur le zombie le plus proche à portée.
  // pressed = la touche vient d'être appuyée (pour n'afficher les messages qu'une fois)
  shoot(pressed) {
    const { player, gear } = this;
    const gun = gear.weaponIn('gun');
    if (!gun) {
      if (pressed) { Sound.play('deny'); this.ui.toast('Pas d’arme à feu dans ta barre d’objets (fabrique-en une à l’atelier : I)', '#ff9c9c'); }
      return;
    }
    if (player.gunCd > 0) return;
    if (gear.ammo <= 0) {
      if (pressed) { Sound.play('empty'); this.ui.toast('Plus de munitions : fabrique-en à l’atelier (I)', '#ff9c9c'); }
      player.gunCd = 0.4;
      return;
    }
    const z = this.gunTarget;
    if (!z) {
      if (pressed) { Sound.play('deny'); this.ui.toast('Aucun zombie à portée', '#c9d2dd'); }
      return;
    }
    const w = gun.weapon;
    gear.ammo--;
    this.wearWeapon('gun');
    player.gunCd = w.cd;
    player.lookAt(z.x, z.y);
    player.setHeld(gun.id, 1.6, 0.55);
    Sound.play(gun.id === 'shotgun' ? 'shotgun' : 'shot');
    this.makeNoise(player.x, player.y, ZOMBIE.noise[gun.id] || ZOMBIE.noise.pistol);

    // Fusil à pompe : touche aussi les zombies collés à la cible
    const targets = [z];
    if (w.spread) {
      for (const o of this.horde.zombies) {
        if (targets.length > w.spread) break;
        if (o !== z && o.alive && Math.hypot(o.x - z.x, o.y - z.y) < CONFIG.TILE * 1.6) targets.push(o);
      }
    }
    for (const t of targets) {
      this.effects.tracer(this.muzzle(player), this.to3D(t.x, t.y, 0.7));
      this.effects.burst(this.to3D(t.x, t.y, 0.8), '#7a2a1e', 6);
      this.hitZombie(t, w.dmg, true, gun.id);
    }
  }

  // Bout du canon d'un survivant (point 3D)
  muzzle(p) {
    return this.to3D(p.x + p.dir.x * 16, p.y + p.dir.y * 16, 0.72);
  }

  // Envoie le coup à l'hôte (ou le calcule en solo / si on est l'hôte)
  // Bruit fait par le joueur local : attire les zombies qui l'entendent (voir Horde.noise)
  makeNoise(x, y, radius) {
    if (this.inside || !this.horde) return;
    if (this.isClient) { Net.api.send('host', { t: 'noise', x: Math.round(x), y: Math.round(y), r: radius }); return; }
    const n = this.horde.noise(x, y, radius);
    if (n > 0 && radius >= 8 && this.time - (this.noiseToastT || -99) > 8) {   // petits bruits : pas de message
      this.noiseToastT = this.time;
      this.ui.toast(`🔊 Le bruit attire ${n} zombie${n > 1 ? 's' : ''}…`, '#ffb38a');
    }
  }

  hitZombie(z, dmg, gun, weaponId) {
    dmg = Math.round(dmg * this.jobs.damageVsZombies() * 10) / 10; // métier de tueur de zombies
    z.pulse = 0.15;
    if (this.isClient) Net.api.send('host', { t: 'zhit', id: z.id, d: dmg, g: gun ? 1 : 0, w: weaponId });
    else this.resolveZombieHit(z.id, this.myId, dmg, gun, weaponId);
  }

  // Hôte (ou solo) : résultat d'un coup porté à un zombie par "by".
  resolveZombieHit(id, by, dmg, gun = false, weaponId = null) {
    const z = this.horde.zombies[id];
    if (!z || !z.alive) return;
    z.hp = Math.max(0, z.hp - dmg);
    const extra = { g: gun ? 1 : 0, w: weaponId };
    let msg;
    if (z.hp > 0) {
      this.horde.onHurt(z, by);
      msg = { t: 'zhurt', id, hp: z.hp, by, ...extra };
    } else {
      const d = ZOMBIE.drop, amount = randInt(d.min, d.max);
      this.player.inventory[d.res] = (this.player.inventory[d.res] || 0) + amount; // inventaire d'équipe
      // Butin selon son ancienne vie : ressources pour l'équipe, objets et balles pour celui qui l'a tué
      const life = z.life && ZOMBIE_LIVES[z.life], loot = { res: {}, items: [], ammo: 0 };
      if (life) {
        for (const k in life.res || {}) {
          const n = randInt(life.res[k][0], life.res[k][1]);
          if (n > 0) { loot.res[k] = n; this.player.inventory[k] = (this.player.inventory[k] || 0) + n; }
        }
        for (const [iid, chance, a, b] of life.items || []) if (Math.random() < chance) loot.items.push([iid, randInt(a, b)]);
        if (life.ammo) loot.ammo = randInt(life.ammo[0], life.ammo[1]);
      }
      if (Math.random() < LOOT.zombie + (by === this.myId ? this.jobs.lootBonus('teeth') : 0)) { loot.res.teeth = (loot.res.teeth || 0) + 1; this.player.inventory.teeth = (this.player.inventory.teeth || 0) + 1; }
      if (z.life === 'oldself') {   // ton ancien perso : il rend ce qu'il portait (voir heritage.js)
        for (const [k, n] of Object.entries(this.heritage.loot())) { loot.res[k] = n; this.player.inventory[k] = (this.player.inventory[k] || 0) + n; }
      }
      msg = { t: 'zdie', id, amount, by, ...extra, life: z.life || null, loot };
    }
    this.applyZombieResult(msg);
    if (!this.coop) return;
    if (msg.t === 'zdie') this.coop.broadcastResult(msg);
    else Net.api.broadcast(msg);
    if (msg.t === 'zdie') {
      const ready = this.quests.onHarvest('zombies');
      for (const npc of ready) this.questEvent({ kind: 'ready', npc, step: this.quests.state[npc].step });
      if (this.quests.activeList(this).length) this.syncQuests();
    }
  }

  // Tout le monde : applique un coup sur un zombie ('zhurt' ou 'zdie').
  applyZombieResult(msg) {
    const z = this.horde.zombies[msg.id];
    if (!z) return;
    const mine = msg.by === this.myId;
    const near = !this.coop || this.coop.peerDistance(z.x, z.y) < 14;
    if (!mine && this.coop) {
      z.pulse = 0.15;
      if (msg.g) this.coop.peerShoot(msg.by, z, msg.w, near);
      else {
        this.coop.peerSwing(msg.by, z.x, z.y, msg.w);
        if (near) Sound.play('zhit');
      }
    }
    if (msg.t === 'zhurt') { z.hp = msg.hp; return; }

    // Zombie éliminé
    const wasVisible = z.alive;
    z.die();
    if (z.kind.gas && wasVisible) this.horde.addGas(z.x, z.y);   // le gonflé éclate en gaz toxique
    if (!this.coop) {   // en solo, les quêtes avancent ici
      const ready = this.quests.onHarvest('zombies');
      for (const npc of ready) this.questEvent({ kind: 'ready', npc, step: this.quests.state[npc].step });
    }
    const res = RESOURCES[ZOMBIE.drop.res];
    if (mine) {
      this.stats.zombies = (this.stats.zombies || 0) + 1;
      this.stats[ZOMBIE.drop.res] = (this.stats[ZOMBIE.drop.res] || 0) + msg.amount;
      Sound.play('collect');
      this.jobXp('zombies', z.x, z.y);
      // Ancienne vie : objets et balles pour soi, ressources déjà ajoutées par l'hôte
      const life = msg.life && ZOMBIE_LIVES[msg.life], loot = msg.loot;
      if (life && loot) {
        const parts = [];
        for (const k in loot.res || {}) if (RESOURCES[k]) parts.push(`+${loot.res[k]} ${RESOURCES[k].icon}`);
        for (const [iid, n] of loot.items || []) {
          if (!ITEMS[iid]) continue;
          this.gear.give(iid, clamp(n | 0, 1, 16));
          parts.push(`+${n} ${ITEMS[iid].icon}`);
        }
        if (loot.ammo > 0) { this.gear.ammo += clamp(loot.ammo | 0, 0, 30); parts.push(`+${loot.ammo} 🔹`); }
        if (parts.length) this.ui.toast(`🪪 C’était un ${life.name.replace(' zombie', '')} : ${parts.join('  ')}`, '#ffe07a');
        this.onGearChanged();
      }
      // Parfois quelques balles sur le zombie (munitions personnelles)
      if (Math.random() < ZOMBIE.ammoChance + this.jobs.ammoBonus()) {
        const a = randInt(1, 3);
        this.gear.ammo += a;
        this.effects.text(this.to3D(z.x, z.y, 2.4), `+${a} 🔹`, '#9fd8ff');
      }
      Achievements.check(this);
    }
    if ((mine || near) && wasVisible) {
      Sound.play('zdie');
      this.effects.burst(this.to3D(z.x, z.y, 0.6), '#6b8f4a', 16);
      this.effects.text(this.to3D(z.x, z.y, 1.8), `+${msg.amount} ${res.icon}`, res.color);
    }
  }

  // Un zombie frappe le joueur local
  hurtPlayer(amount) {
    if (this.dev.god) return;   // mode dev : invincible
    if (this.truck && this.truck.driving && this.truck.level >= 4) return;   // camion blindé
    // Défense de l'équipement : 3 % de dégâts en moins par point (60 % au plus)
    amount = Math.max(1, Math.round(amount * (1 - Math.min(0.6, this.gear.stats().defense * 0.03))));
    const infected = this.health.hurt(amount);
    Sound.play('hurt');
    this.effects.text(this.to3D(this.player.x, this.player.y, 2.1), `-${amount}`, '#ff6b6b');
    if (infected) {
      Sound.play('infect');
      this.ui.toast('🦠 Tu as été infecté ! Va voir Henri le docteur pour te soigner.', '#a6e05a');
    }
  }

  // Plus de PV : on se réveille à la base
  playerDied() {
    const T = CONFIG.TILE;
    if (this.inside) this.setInside(false);
    this.heritage.onDeath(this.player.x, this.player.y);   // un autre survivant prend la relève
    this.health.heal();
    this.health.fatigue = 0;
    this.stats.deaths = (this.stats.deaths || 0) + 1;
    this.dialog.close();
    if (this.onIsland) {
      this.player.x = this.base.x;
      this.player.y = this.base.y + (this.base.data.size / 2 + 0.7) * T;
    } else {                                   // autre région : on se réveille au ponton
      const s = pierSpawn(this.world);
      this.player.x = s.x;
      this.player.y = s.y;
    }
    this.player.syncModel(this.world, 1);
    this.rig.snap(this.player.model.position, this.world);
    Sound.play('zdie');
    this.ui.toast(this.stats.heir ? `🧍 ${this.stats.heir} prend la relève, ${this.onIsland ? 'à la base' : 'au ponton'}.`
      : `💀 Tu t’es évanoui… Tu te réveilles ${this.onIsland ? 'à la base' : 'au ponton'}.`, '#ff9c9c');
  }

  // Henri le docteur soigne le joueur local (gratuit)
  healPlayer() {
    const h = this.health;
    if (!h.infected && h.hp >= HEALTH.max) return;
    const wasInfected = h.infected;
    h.heal();
    Sound.play('heal');
    this.ui.toast(wasInfected ? '💉 Henri a soigné ton infection !' : '💉 Henri a soigné tes blessures.', '#9fd8ff');
    this.effects.burst(this.to3D(this.player.x, this.player.y, 1.2), '#9fd8ff', 20);
    if (!this.isClient) Save.save(this);
  }

  updateHealth(dt) {
    this.horde.attackLocal(this);
    const h = this.health;
    if (h.hp > 0) h.update(dt, this.inBaseZone, this.crewHealMul || 1);
    if (h.turned && h.hp > 0) {
      this.ui.toast('🧟 L’infection a gagné… Tu te réveilles à la base, guéri.', '#a6e05a');
      this.playerDied();
    } else if (h.hp <= 0) this.playerDied();
    // Fatigue : un message quand on passe une étape
    const tired = h.tiredStage, name = tired ? tired.name : null;
    if (name !== this.lastTired) {
      if (name === 'Fatigué') this.ui.toast('🥱 Tu es fatigué : dors dans ton lit à la base, ou sur un sac de couchage 🛌.', '#c9d2dd');
      else if (name === 'Épuisé') this.ui.toast('😵 Épuisé : tu ralentis et ta vue se brouille. Va dormir !', '#ffb07a');
      this.lastTired = name;
    }
    this.updateHallucinations(dt);
  }

  // Nouveau jour de survie (hôte ou solo) : la nourriture fraîche pourrit en partie
  // (sac, réserve et coffres). Fumer, saler ou mettre en conserve la protège.
  spoilFood() {
    const lost = {};
    const rot = (slots) => {
      for (const id in FOOD_SPOIL) {
        const n = slots.count(id);
        const k = rotCount(n, FOOD_SPOIL[id] * (this.crewSpoilMul || 1));
        if (k > 0) { slots.remove(id, k); lost[id] = (lost[id] || 0) + k; }
      }
    };
    for (const id in FOOD_SPOIL) {
      const n = this.gear.count(id), k = rotCount(n, FOOD_SPOIL[id] * (this.crewSpoilMul || 1));
      if (k > 0) { this.gear.take(id, k); lost[id] = (lost[id] || 0) + k; }
    }
    for (const c of this.chests.list.values()) rot(c.slots);
    const parts = Object.keys(lost).map((id) => `${lost[id]} ${ITEMS[id] ? ITEMS[id].icon : id}`);
    if (parts.length) this.ui.toast(`🤢 De la nourriture a pourri : ${parts.join(', ')} — fume, sale ou mets en conserve (atelier)`, '#b5e06a');
    if (this.coop) {
      Net.api.broadcast({ t: 'inv', inv: { ...this.player.inventory } });
      for (const c of this.chests.list.values()) this.chests.broadcast(c);
    }
    this.onGearChanged();
  }

  // Dernière étape de l'infection : l'image se brouille, on entend des choses
  updateHallucinations(dt) {
    const st = this.health.stage, on = !!(st && st.halluc) && this.state === 'playing';
    const ts = this.health.tiredStage, dim = !!(ts && ts.dim) && this.state === 'playing';
    if (!on) {
      if (dim) {
        // Épuisé : les paupières tombent par moments
        const k = Math.max(0, Math.sin(this.time * 0.45)) ** 6;
        this.canvas.style.filter = `brightness(${(1 - 0.55 * k).toFixed(2)}) blur(${(1.2 * k).toFixed(2)}px)`;
        this.hallucOn = true;
      } else if (this.hallucOn) { this.canvas.style.filter = ''; this.hallucOn = false; }
      return;
    }
    this.hallucOn = true;
    const t = this.time;
    this.canvas.style.filter = `hue-rotate(${(Math.sin(t * 0.7) * 40).toFixed(0)}deg) saturate(1.5) blur(${(0.6 + 0.6 * Math.sin(t * 1.3)).toFixed(2)}px)`;
    this.hallucT = (this.hallucT || 4) - dt;
    if (this.hallucT <= 0) {
      this.hallucT = 6 + Math.random() * 8;
      Sound.play('zombie');
      const lines = ['Tu entends quelque chose derrière toi…', 'Quelqu’un t’appelle par ton nom…', 'Les arbres bougent tout seuls…', 'Tu as froid. Tellement froid…'];
      this.ui.toast('🌀 ' + lines[Math.floor(Math.random() * lines.length)], '#c9b6ff');
    }
  }

  // Amélioration de la base demandée par "by" (hôte ou solo).
  upgradeBase(by) {
    const result = this.base.tryUpgrade(this.player.inventory);
    if (result === 'ok') {
      this.onBaseUpgraded(by);
      if (this.coop) this.coop.broadcastResult({ t: 'base', level: this.base.level, by });
      Save.save(this);
    } else if (result === 'poor') {
      if (by === this.myId) this.onBaseUpgraded(by, true);
      else Net.api.send(by, { t: 'deny' });
    }
  }

  // Effets d'une amélioration (ou d'un refus si denied).
  onBaseUpgraded(by, denied = false) {
    if (denied) {
      Sound.play('deny');
      this.ui.toast('Pas assez de ressources…', '#ff9c9c');
      return;
    }
    const base = this.base;
    if (this.inside) {
      // Nouveau plan : l'intérieur s'agrandit autour de nous
      this.interior.ensure(base.level);
      this.chests.fixAll();
      this.unstuckInside();
      this.interior.refreshRack(this.gear);
      this.player.syncModel(this.interior, 1);
    } else {
      this.chests.fixAll();
      this.unstuckPlayer();
    }
    Sound.play('upgrade');
    const who = this.coop && by !== this.myId ? ` (par ${this.coop.nameOf(by)})` : '';
    const more = base.level === 2 ? ' On peut maintenant entrer dedans (porte devant).' : '';
    this.ui.toast(`🎉 Base améliorée : ${base.data.name} !${who}${more}`, '#ffe07a');
    const at = this.inside ? this.to3D(this.player.x, this.player.y, 1.5) : this.to3D(base.x, base.y, 1.5);
    this.effects.burst(at, '#ffe07a', 40);
    Achievements.check(this);

    // Quêtes "améliorer la base" remplies
    for (const n of NPCS) {
      const q = this.quests.quest(n.id), st = this.quests.state[n.id];
      if (q && st.active && q.goal.type === 'base' && q.goal.level === base.level) {
        this.onQuestEvent({ kind: 'ready', npc: n.id, step: st.step });
      }
    }
  }

  // Si le bâtiment a grandi sur le joueur, on le pousse devant la porte.
  unstuckPlayer() {
    const p = this.player, r = p.rectAt(p.x, p.y);
    if (this.world.collidesRect(r.x, r.y, r.w, r.h)) {
      if (!this.onIsland) { Object.assign(p, pierSpawn(this.world)); return; }
      p.x = this.base.x;
      p.y = this.base.y + (this.base.data.size / 2 + 0.7) * CONFIG.TILE;
    }
  }

  // ---------- Régions et voyage en bateau (voir regions.js) ----------
  get onIsland() { return this.regionId === 'island'; }

  // Près du ponton (pour prendre le bateau)
  nearPier() {
    const p = this.world.pier, T = CONFIG.TILE, me = this.player;
    return !!p && Math.hypot(me.x - (p.tx + 0.5) * T, me.y - (p.ty + 0.5) * T) < 1.5 * T;
  }

  openTravel() {
    this.dialog.close();
    this.state = 'paused';                 // en coop le monde continue (comme pour l'inventaire)
    this.ui.setInGame(false);
    this.travelScreen.render();
    this.menu.show('travel');
  }

  canTravel(id) {
    const r = REGIONS[id];
    return !!r && id !== this.regionId && (this.base.level >= r.unlock || this.dev.on);
  }

  // Bouton "Partir" du menu du bateau
  travel(id) {
    if (!this.canTravel(id)) { Sound.play('deny'); return; }
    this.resume();
    if (this.isClient) {   // en coop, c'est l'hôte qui emmène toute l'équipe
      Net.api.send('host', { t: 'travelReq', r: id });
      this.ui.toast('⛵ Demande de départ envoyée à l’hôte…', '#bfe3f0');
      return;
    }
    const data = this.regionData(id);
    if (this.coop) Net.api.broadcast({ t: 'travel', r: id, removed: data.removed, hp: data.hp });
    this.travelTo(id, data);
  }

  // Objets déjà récoltés dans une région (et PV des objets entamés)
  regionData(id) {
    const r = this.regions[id];
    if (r) {
      const w = r.world, hp = [];
      for (let i = 0; i < w.objects.length; i++) {
        const o = w.objects[i];
        if (o && w.objectHp[i] < OBJ_INFO[o].hp) hp.push([i, w.objectHp[i]]);
      }
      return { removed: [...w.removed], hp };
    }
    return { removed: (this.regionSaves[id] || {}).removed || [], hp: [] };
  }

  // Tout le monde : traversée avec un fondu au noir
  travelTo(id, data = {}) {
    if (this.fading && !data.force) return;
    this.fading = true;
    Sound.play('door');
    this.ui.fade(true, 0.6);
    setTimeout(() => {
      this.switchRegion(id, data);
      this.ui.fade(false, 0.8);
      this.fading = false;
      const r = REGIONS[id];
      this.ui.toast(`⛵ ${r.icon} ${r.name}${r.night ? ' — il fait nuit, reste sur tes gardes !' : ''}`, '#bfe3f0');
      if (!this.isClient) Save.save(this);
    }, 650);
  }

  // Change de région tout de suite (sans fondu)
  switchRegion(id, data = {}) {
    if (this.inside) this.setInside(false);
    this.fishing.stop();
    this.dialog.close();
    const old = this.regions[this.regionId];
    if (old && old.view) old.view.group.visible = false;
    // Le monde de la région : créé au premier voyage, puis gardé en mémoire
    let r = this.regions[id];
    if (!r) {
      const world = id === 'island' ? this.island : makeRegionWorld(id, this.island.seed);
      r = this.regions[id] = { world, view: null };
    }
    const w = r.world;
    for (const i of data.removed || []) {
      if (!w.objects[i]) continue;
      if (r.view) w.removeObject(i % w.w, Math.floor(i / w.w));
      else { w.objects[i] = OBJ.NONE; w.objectHp[i] = 0; w.removed.add(i); }
    }
    for (const [i, hp] of data.hp || []) if (w.objects[i]) w.objectHp[i] = hp;
    if (!r.view) r.view = new WorldView(this.scene, w);
    r.view.group.visible = true;
    w.changed.length = 0;

    this.regionId = id;
    this.world = w;
    this.worldView = r.view;
    const home = id === 'island';
    this.base.away = !home;
    this.base.group.visible = home;
    for (const npc of this.npcs) {
      npc.group.visible = home;
      if (!home) npc.tag.classList.add('hidden');
    }
    if (!home) this.stats['visit_' + id] = 1;
    if (!data.pos) this.stats.travels = (this.stats.travels || 0) + 1;   // vrai voyage (pas un chargement)

    // Arrivée au ponton (ou à la position sauvegardée)
    const k = this.coop && !this.coop.isHost ? [0, 1, -1, 2][this.coop.myColor || 1] : 0;
    const s = data.pos || pierSpawn(w, k);
    if (this.truck && this.truck.driving) this.truck.exit();
    this.player.x = s.x;
    this.player.y = s.y;
    if (w.pier) this.player.dir = { x: -w.pier.dx, y: -w.pier.dy };
    this.unstuckPlayer();
    this.target = this.zTarget = this.gunTarget = this.nearNpc = this.aTarget = this.fishSpot = null;
    this.atDoor = this.atPier = false;

    this.horde.reset();
    this.herd.reset();
    if (this.chests) this.chests.refresh();
    if (this.builds) this.builds.refresh();
    if (this.truck) { if (data.pos) this.truck.refresh(); else this.truck.onTravel(id, s); }
    if (this.places) this.places.enter(id);
    if (this.survivors) { this.survivors.onRegion(id); this.survivors.showModels(); }
    if (this.factions) { this.choice.close(); this.factions.onRegion(id); }
    if (this.evac) this.evac.onRegion();
    if (this.dog) this.dog.onRegion(id);
    this.nearChest = this.nearBuild = null;
    this.applyMood();
    this.ui.buildMinimap();
    this.player.syncModel(w, 1);
    this.rig.snap(this.player.model.position, w);
    Achievements.check(this);
  }

  // Ambiance de la région (ciel, brume, lumière ; nuit en ville)
  applyMood() {
    const A = ATMOSPHERE, m = REGIONS[this.regionId].mood || {};
    const sky = new THREE.Color(m.sky || A.sky);
    this.scene.background = sky;
    this.scene.fog.color.copy(sky);
    this.scene.fog.near = m.fogNear || A.fogNear;
    this.scene.fog.far = m.fogFar || A.fogFar;
    const hemi = Atmosphere.hemi;
    if (hemi) {
      hemi.color.set(m.hemiSky || A.hemiSky);
      hemi.groundColor.set(m.hemiGround || A.hemiGround);
      hemi.intensity = m.hemi || A.hemiIntensity;
    }
    Models.setHyGlow(m.hemi || A.hemiIntensity);
    this.sun.color.set(m.sun || A.sunColor);
    this.sun.intensity = m.sunI || A.sunIntensity;
    this.atmosphere.points.material.opacity = 0.75 * (m.ash != null ? m.ash : 1);
    this.torch.intensity = REGIONS[this.regionId].night ? 7 : 0;
    if (this.weather) this.weather.onMood();
  }

  // Toutes les régions visitées (succès Explorateur)
  visitedAll() {
    return REGION_ORDER.every((id) => id === 'island' || this.stats['visit_' + id]);
  }

  // ---------- Boucle ----------
  update(dt) {
    this.time += dt;
    this.lastDt = dt;
    if (this.state === 'playing') this.choice.update();   // fenêtre de choix ouverte : elle prend les touches
    if (this.input.wasPressed('Escape') && !this.fp.swallowEscape()) this.menu.onEscape();
    // Vue à la 1re / 3e personne
    if (this.state === 'playing' && (this.input.wasKey('v') || this.input.wasPressed('F5'))) this.fp.toggle();
    this.fp.update(dt);

    // Inventaire : touche I pour ouvrir / fermer
    if (this.input.wasKey('i')) {
      if (this.state === 'playing') this.openInventory();
      else if (this.menu.current === 'inventory') this.closeInventory();
    }
    if (this.menu.current === 'inventory') this.inventory.update(dt);

    if (this.state === 'playing') this.updateGameplay(dt);
    else if (this.state === 'paused' && this.coop) {
      // En coop, le monde continue pendant la pause
      this.player.update(dt, { x: 0, y: 0 }, this.map);
      this.player.syncModel(this.map, dt);
      this.world.update(dt);
    } else if (this.state === 'choosing') {
      this.picker.update(dt);
    } else if (this.state === 'title') {
      // Caméra qui tourne lentement autour de l'île
      this.rig.yaw += dt * 0.06;
      this.rig.place(this.world);
    }

    if (this.coop) this.coop.update(dt);
    this.dev.update(dt);

    // Zombies : arrêtés pendant la pause en solo, toujours actifs en coop
    if (this.state !== 'paused' || this.coop) { this.horde.update(dt); this.builds.update(dt); this.places.update(dt); this.survivors.update(dt); this.factions.update(dt); this.dilemmas.update(dt); this.evac.update(dt); this.heritage.update(dt); this.dog.update(dt); this.shared.update(dt); }
    if (this.state === 'playing' || (this.state === 'paused' && this.coop)) this.updateHealth(dt);

    // Animations qui continuent même dans les menus
    this.base.update(dt, this.time, this.state === 'playing' && this.inBaseZone);
    if (this.onIsland) for (const npc of this.npcs) npc.update(dt, this.time, this, this.quests.status(npc.id, this));
    this.fishing.update(dt, this.time);
    this.herd.update(dt);
    this.worldView.update(dt, this.time);
    if (this.inside) {
      // En 1re personne, aucun mur n'est baissé (la caméra est dans la tête)
      const pos = this.player.model.position;
      this.interior.update(dt, this.time, pos, this.fp.active ? pos : this.rig.camera.position);
    }
    this.effects.update(dt);

    const focus = this.rig.target;
    this.atmosphere.update(dt, focus, this.time);
    this.weather.update(dt);
    this.sun.position.copy(focus).add(this.sun.offset);
    this.sun.target.position.copy(focus);
  }

  updateGameplay(dt) {
    const { input, player, world, base, rig } = this;
    this.playTime += dt;

    // Déplacement relatif à la caméra
    let ix = 0, iy = 0;
    if (input.isDown('KeyA', 'ArrowLeft')) ix -= 1;   // Q sur AZERTY
    if (input.isDown('KeyD', 'ArrowRight')) ix += 1;
    if (input.isDown('KeyW', 'ArrowUp')) iy -= 1;     // Z sur AZERTY
    if (input.isDown('KeyS', 'ArrowDown')) iy += 1;
    const f = rig.forward, rt = rig.right;
    let mx = rt.x * ix - f.x * iy, my = rt.y * ix - f.y * iy;
    const len = Math.hypot(mx, my);
    if (len > 0) { mx /= len; my /= len; }

    const map = this.map;   // l'île, ou l'intérieur de la base
    const drive = this.truck.driving && !this.inside;
    player.update(dt, { x: mx, y: my }, map, drive ? TRUCK.speed * this.dev.speedMul
      : base.data.speedBonus * this.gear.speed * this.dev.speedMul * this.health.slowMul);
    if (drive) this.truck.drive(dt, player.moving);
    world.update(dt);

    // Bruits de pas
    if (player.moving && !drive) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) { Sound.play('step'); this.stepTimer = 0.3; }
    } else this.stepTimer = 0;

    // Barre d'objets : touches 1 à 9, molette ; R / clic droit = utiliser l'objet en main
    for (let k = 1; k <= HOTBAR; k++) if (input.wasPressed('Digit' + k, 'Numpad' + k)) this.selectSlot(k - 1);
    this.wheelAcc += input.scroll;
    if (Math.abs(this.wheelAcc) >= 50) {
      this.selectSlot(this.gear.sel + Math.sign(this.wheelAcc));
      this.wheelAcc = 0;
    }
    player.setBaseHeld(this.gear.heldId);
    if (!this.dialog.isOpen && !this.fading && (input.wasPressed('KeyR') || input.rightClicks)) this.useHeld();

    // Clic gauche : tirer si on tient une arme à feu, sinon taper / récolter (comme E).
    // En 3e personne, un clic sans glisser (glisser tourne la caméra) ; en 1re personne, souris capturée.
    const fpClick = this.fp.active && this.fp.locked;
    const leftPressed = fpClick ? input.lockedLeftPresses > 0 : input.leftClicks > 0;
    const leftHeld = fpClick && input.lockedLeftDown;
    const held = GEAR[this.gear.heldId];
    const gunInHand = !!(held && held.slot === 'gun');
    this.leftShoot = gunInHand && !this.dialog.isOpen ? { held: leftHeld, pressed: leftPressed } : null;
    const actionHeld = input.isDown('KeyE') || (!gunInHand && leftHeld);
    const actionPressed = input.wasPressed('KeyE') || (!gunInHand && leftPressed);
    // Espace : sauter
    if (input.wasPressed('Space') && !this.dialog.isOpen && !drive && player.jump()) Sound.play('step');
    if (this.inside) this.updateInside(actionPressed);
    else this.updateOutside(actionHeld, actionPressed);

    // --- Mise à jour de la 3D ---
    player.syncModel(map, dt);
    const zRing = this.zTarget || (!this.target && this.gear.ammo > 0 ? this.gunTarget : null);
    const ring = zRing || this.aTarget || this.target;
    this.targetRing.visible = !!ring;
    if (ring) {
      this.targetRing.material.color.set(zRing ? '#ff5544' : '#ffe066');
      this.targetRing.position.copy(this.to3D(ring.x, ring.y, 0.06));
      this.targetRing.rotation.y += dt * 2;
    }
    if (this.fp.active) this.fp.updateCamera(dt, input, map);
    else rig.update(dt, player.model.position, input, map);
    this.ui.update(dt, input);
    this.hotbar.update(dt);

    this.saveTimer += dt;
    if (this.saveTimer >= CONFIG.AUTOSAVE_INTERVAL) {
      this.saveTimer = 0;
      Save.save(this);
    }
  }

  // Dans la base : on utilise les meubles (E), pas de zombies ni de récolte.
  updateInside(actionPressed) {
    this.inBaseZone = true;   // les PV remontent
    this.target = this.zTarget = this.gunTarget = this.nearNpc = this.aTarget = null;
    this.atDoor = false;
    this.nearChest = this.fading ? null : this.chests.nearest(this.player.x, this.player.y);
    this.nearItem = this.fading || this.nearChest ? null : this.interior.nearest(this.player.x, this.player.y);
    if (this.nearChest && actionPressed) this.openInventory(this.nearChest);
    else if (this.nearItem && actionPressed) this.useFurniture(this.nearItem);
  }

  // Sur l'île : PNJ, zombies, récolte, porte et amélioration de la base.
  updateOutside(actionHeld, actionPressed) {
    const { input, player, base } = this;
    this.nearItem = null;
    // Au volant du camion : on ne fait que conduire (E pour descendre)
    if (this.truck.driving) {
      this.target = this.zTarget = this.gunTarget = this.nearNpc = this.aTarget = this.fishSpot = this.nearChest = this.nearBuild = null;
      this.atDoor = this.atPier = this.nearTruck = this.buildAct = false;
      this.nearCrate = null;
      this.nearSurvivor = this.nearEnvoy = this.nearEvac = this.nearDog = false;
      this.inBaseZone = base.isNear(player.x, player.y);
      if (actionPressed && !this.fading) this.truck.exit();
      return;
    }
    this.target = this.findTarget();
    if (this.target && this.missingTool(this.target)) this.target = null;   // pas le bon outil : rien à afficher
    this.inBaseZone = base.isNear(player.x, player.y);

    // PNJ à portée de discussion (prioritaire sur la récolte)
    this.nearNpc = null;
    for (const npc of this.onIsland ? this.npcs : []) {   // les PNJ sont restés sur l'île
      if (Math.hypot(npc.x - player.x, npc.y - player.y) < CONFIG.NPC_TALK_RANGE) this.nearNpc = npc;
    }
    // Zombie à portée : prioritaire sur la récolte
    const fp = this.fp.active;   // 1re personne : on vise ce qu'on regarde
    this.zTarget = this.nearNpc || this.dialog.isOpen ? null
      : fp ? this.fp.pick(this.horde.zombies.filter((z) => z.alive), CONFIG.HARVEST_RANGE)
      : this.horde.nearest(player.x, player.y, CONFIG.HARVEST_RANGE);
    if (this.nearNpc || this.dialog.isOpen || this.zTarget) this.target = null;
    // Animal à portée (chasse) : prioritaire sur la récolte
    this.aTarget = this.nearNpc || this.dialog.isOpen || this.zTarget ? null
      : fp ? this.fp.pick(this.herd.animals.filter((a) => a.alive), CONFIG.HARVEST_RANGE)
      : this.herd.nearest(player.x, player.y, CONFIG.HARVEST_RANGE);
    if (this.aTarget) this.target = null;
    // Coffre à portée : prioritaire sur la récolte
    this.nearChest = this.nearNpc || this.dialog.isOpen || this.zTarget || this.aTarget || this.fading ? null
      : this.chests.nearest(player.x, player.y);
    if (this.nearChest) this.target = null;
    // Défense à portée (barricade, piège, baril) : E = réparer / allumer
    this.nearBuild = this.nearChest || this.nearNpc || this.dialog.isOpen || this.zTarget || this.aTarget || this.fading ? null
      : this.builds.nearest(player.x, player.y);
    this.buildAct = !!this.nearBuild && this.builds.useText(this.nearBuild).startsWith('[E]');
    if (this.buildAct) this.target = null;
    // Camion garé à portée : E = réparer / monter ; U, C, B (voir truck.js)
    this.nearTruck = !this.nearChest && !this.buildAct && !this.nearNpc && !this.zTarget && !this.aTarget && !this.dialog.isOpen
      && !this.fading && this.truck.near();
    if (this.nearTruck) { this.target = null; this.truck.keys(input); }
    // Meuble à fouiller (hôpital, commissariat, supermarché)
    this.nearCrate = this.nearChest || this.buildAct || this.nearTruck || this.nearNpc || this.zTarget || this.aTarget
      || this.dialog.isOpen || this.fading ? null : this.places.nearest(player.x, player.y);
    if (this.nearCrate) this.target = null;
    // Survivant qui attend : E = le recruter
    this.nearSurvivor = !this.nearCrate && !this.nearChest && !this.buildAct && !this.nearTruck && !this.nearNpc && !this.zTarget
      && !this.aTarget && !this.dialog.isOpen && !this.fading && this.survivors.near(player.x, player.y);
    if (this.nearSurvivor) this.target = null;
    // Émissaire d'une faction : E = parler
    this.nearEnvoy = !this.nearSurvivor && !this.nearCrate && !this.nearChest && !this.buildAct && !this.nearTruck && !this.nearNpc
      && !this.zTarget && !this.aTarget && !this.dialog.isOpen && !this.fading && this.factions.near(player.x, player.y);
    if (this.nearEnvoy) this.target = null;
    // Hélicoptère posé : E = monter à bord
    this.nearEvac = !this.dialog.isOpen && !this.fading && !this.nearNpc && this.evac.near(player.x, player.y);
    if (this.nearEvac) { this.target = null; this.nearEnvoy = this.nearSurvivor = false; this.nearCrate = null; }
    // Chien errant : E = l'apprivoiser
    this.nearDog = !this.nearEvac && !this.nearEnvoy && !this.nearSurvivor && !this.nearCrate && !this.nearChest && !this.buildAct
      && !this.nearTruck && !this.nearNpc && !this.zTarget && !this.dialog.isOpen && !this.fading && this.dog.near(player.x, player.y);
    if (this.nearDog) { this.target = null; this.aTarget = null; }
    // Plus de canne en main : on arrête de pêcher
    if (this.fishing.active && !this.fishing.rod()) this.fishing.stop();
    // Cible de l'arme à feu (zombie le plus proche à portée)
    const gun = this.gear.weaponIn('gun');
    this.gunTarget = !gun || this.dialog.isOpen ? null
      : fp ? this.fp.pick(this.horde.zombies.filter((z) => z.alive), gun.weapon.range * CONFIG.TILE, FP.gunCos)
      : this.horde.nearest(player.x, player.y, gun.weapon.range * CONFIG.TILE);
    const ls = this.leftShoot;
    if (!this.dialog.isOpen && (input.isDown('KeyF') || (ls && (ls.held || ls.pressed)))) this.shoot(input.wasPressed('KeyF') || !!(ls && ls.pressed));
    if (this.dialog.isOpen && this.dialog.npc !== this.nearNpc) this.dialog.close(); // on s'est éloigné
    this.atDoor = !this.fading && base.isAtDoor(player.x, player.y);

    // Pêche : canne équipée et de l'eau à portée (si rien d'autre à faire)
    // Ponton : prendre le bateau vers une autre région
    this.atPier = !this.fading && !this.fishing.active && !this.nearNpc && !this.zTarget && !this.aTarget && !this.target
      && !this.nearChest && this.nearPier();
    this.fishSpot = !this.fishing.active && !this.nearNpc && !this.zTarget && !this.aTarget && !this.target && !this.atDoor && !this.atPier
      && !this.nearChest ? this.fishing.findWater() : null;

    if (this.fishing.active) {
      if (actionPressed) this.fishing.action();
    } else if (this.dialog.isOpen) {
      if (actionPressed) this.dialog.primary();
      this.dialog.render();
    } else if (this.nearNpc) {
      if (actionPressed) this.dialog.open(this.nearNpc);
    } else if (this.zTarget && (actionHeld || actionPressed) && player.cooldown <= 0) {
      this.attackZombie(this.zTarget);
      player.cooldown = this.meleeCooldown();
    } else if (this.aTarget && (actionHeld || actionPressed) && player.cooldown <= 0) {
      this.huntAnimal(this.aTarget);
      player.cooldown = this.meleeCooldown();
    } else if (this.nearChest && actionPressed) {
      this.openInventory(this.nearChest);
    } else if (this.buildAct && actionPressed) {
      this.builds.use(this.nearBuild);
    } else if (this.nearDog && actionPressed) {
      this.dog.tame();
    } else if (this.nearEvac && actionPressed) {
      this.evac.board();
    } else if (this.nearEnvoy && actionPressed) {
      this.factions.talk();
    } else if (this.nearSurvivor && actionPressed) {
      this.survivors.recruit();
    } else if (this.nearCrate && actionPressed) {
      this.places.search(this.nearCrate);
    } else if (this.nearTruck && actionPressed) {
      if (this.truck.level === 0) this.truck.requestUpgrade();
      else this.truck.enter();
    } else if (this.target && (actionHeld || actionPressed) && player.cooldown <= 0) {
      const needTool = this.missingTool(this.target);
      if (needTool) {
        if (actionPressed) { Sound.play('deny'); this.ui.toast(needTool, '#ff9c9c'); }
      } else if (this.bagFull(this.target)) {
        if (actionPressed) { Sound.play('deny'); this.ui.toast('🎒 Inventaire plein : range des objets dans un coffre', '#ff9c9c'); }
      } else {
        this.harvest(this.target);
        player.cooldown = CONFIG.HARVEST_COOLDOWN * (1 - this.gear.haste);
      }
    } else if (this.atPier && actionPressed) {
      this.openTravel();
    } else if (this.fishSpot && actionPressed) {
      this.fishing.start(this.fishSpot);
    } else if (!this.target && !this.zTarget && !this.nearChest && this.atDoor && actionPressed) {
      this.goThroughDoor(true);
    } else if (!this.target && !this.zTarget && !this.nearChest && this.inBaseZone && actionPressed && base.next) {
      this.requestUpgrade();
    }
  }

  render() {
    if (this.state !== 'playing') this.targetRing.visible = false;
    this.renderer.render(this.inside ? this.interior.scene : this.scene, this.rig.camera);
    this.fp.renderItem(this.renderer, this.lastDt || 0.016);   // objet en main (1re personne)
  }
}

// --- Lancement ------------------------------------------------
let game = null;

async function boot() {
  Net.init();
  let welcome = null;

  if (sessionStorage.getItem('coop-join')) {
    // On vient de rejoindre une partie : on attend le monde de l'hôte.
    document.getElementById('message').textContent = 'Connexion à la partie…';
    try {
      welcome = await Net.requestWelcome();
    } catch (e) {
      sessionStorage.removeItem('coop-join');
      sessionStorage.setItem('coop-message', e.message);
      Net.api.stop();
    }
  } else {
    Net.api.stop(); // aucune connexion ne doit rester ouverte en solo
  }

  game = new Game(welcome);
  window.game = game; // pratique pour tester dans la console (F12)

  if (!welcome) {
    // Réception d'une invitation Steam pendant que le jeu est ouvert
    Net.idleHandler = (ev) => {
      if (ev.type === 'steam-join' && !game.coop) game.joinCoop('steam', ev.lobby);
    };
    Net.handler = Net.idleHandler;
    const info = Net.info;
    if (info.lobby) game.joinCoop('steam', info.lobby);       // jeu lancé par une invitation
    else if (game.autoHost) game.hostCoop();                     // base posée après avoir cliqué « Héberger »
    else if (info.launch.host) game.hostCoop();                 // options de test
    else if (info.launch.join) game.joinCoop('lan', info.launch.join);
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    game.update(dt);
    game.render();
    game.input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
boot();
