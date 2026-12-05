// ============================================================
//  Objets et inventaire (« comme Minecraft ») :
//   - GEAR   : les recettes de l'atelier (outils, armes, tenue,
//              nourriture, munitions, coffre…)
//   - ITEMS  : tout ce qui peut aller dans une case (ressources,
//              objets fabriqués, munitions), avec sa pile max
//   - Slots  : une rangée de cases (sac du joueur, coffre)
//   - Gear   : l'inventaire du joueur local : 36 cases dont la
//              barre d'objets (cases 0 à 8, touches 1-9 / molette),
//              3 cases de tenue (gants, bottes, sac) et l'objet en main.
//
//  Pour ajouter un objet : une ligne dans GEAR.
//   slot  : 'tool' | 'melee' | 'gun' | 'rod' (se tient en main, barre d'objets)
//           'gloves' | 'boots' | 'bag' (se porte : cases de tenue)
//           null = objet qui s'empile (nourriture, coffre…)
//   tool  : famille d'outil ('axe' | 'pickaxe' | 'crowbar', voir TOOL_FOR) : ce
//           qu'il peut récolter en plus des objets libres (buissons, débris…)
//   cost  : ressources pour le fabriquer (null = objet de départ)
//   base  : niveau de base nécessaire (facultatif)
//   gives : ce que donne la recette si ce n'est pas l'objet lui-même
//           (ex. { bullets: 10 } pour les munitions)
//   tier  : palier de l'outil (1 par défaut) : il récolte tout ce qui demande
//           ce palier ou moins (voir HARVEST_TIER)
//   bonus : power  = dégâts en plus { trees, debris, wrecks, ruins, all }
//                    (outils : seulement quand on les tient en main)
//           speed  = vitesse en plus (0.1 = +10 %)
//           haste  = frappe plus rapide (0.15 = 15 % plus vite)
//           luck   = chance d'avoir 1 ressource en plus par récolte
//  Armes (contre les zombies) :
//   slot 'melee' (corps à corps, touche E, à tenir en main) ou 'gun'
//   (arme à feu, touche F : celle en main, sinon la première de la barre)
//   weapon : dmg   = dégâts par coup / par tir
//            cd    = secondes entre deux coups / deux tirs
//            range = portée en cases (armes à feu)
//            spread = nombre de zombies en plus touchés près de la cible (fusil à pompe)
//  Nourriture : heal: N = PV rendus, cure: true = guérit l'infection (R ou clic droit).
//  place: true = objet qu'on pose dans le monde (coffre, voir chests.js) ;
//  build: type = défense posée dehors (barricade, piège, baril, voir builds.js).
//
//  En coop, les objets fabriqués sont personnels (ils te suivent dans ta
//  partie solo), mais les ressources sont celles de l'équipe : elles sont
//  rangées dans les cases de chaque joueur, et ce qui ne rentre pas reste
//  dans la « réserve » (visible dans l'inventaire).
// ============================================================
const GEAR_SLOTS = {
  tool:   { name: 'Outil',  icon: '🪓' },
  melee:  { name: 'Corps à corps', icon: '🔪' },
  gun:    { name: 'Arme à feu', icon: '🔫' },
  gloves: { name: 'Gants',  icon: '🧤' },
  boots:  { name: 'Chaussures', icon: '🥾' },
  bag:    { name: 'Sac',    icon: '🎒' },
  head:   { name: 'Tête',   icon: '🪖' },
  chest:  { name: 'Torse',  icon: '🦺' },
  legs:   { name: 'Jambes', icon: '👖' },
  ring:   { name: 'Bague',  icon: '💍' },
  main:   { name: 'Arme principale', icon: '⚔️' },
  off:    { name: 'Arme secondaire', icon: '🗡️' },
  rod:    { name: 'Canne à pêche', icon: '🎣' },
};

// Outil obligatoire pour récolter certains objets (stat de OBJ_INFO -> famille d'outil).
// Les objets absents de la liste se récoltent avec n'importe quoi (même à mains nues).
const TOOL_FOR = {
  trees: 'axe', pines: 'axe', logs: 'axe', barricades: 'axe',                 // le bois : hache
  rocks: 'pickaxe', boulders: 'pickaxe', copperVeins: 'pickaxe', ironVeins: 'pickaxe',   // les minéraux : pioche
  silverVeins: 'pickaxe', goldVeins: 'pickaxe',
  cars: 'crowbar', wrecks: 'crowbar', debris: 'crowbar', ruins: 'crowbar',     // la ferraille : pied-de-biche
  dumpsters: 'crowbar', safes: 'crowbar',
};
// Paliers : palier d'outil minimum pour récolter (absent = palier 1).
// Pioche : bois → pierre · pierre → cuivre · cuivre → fer · fer → argent · argent → or.
const HARVEST_TIER = {
  copperVeins: 2, ironVeins: 3, silverVeins: 4, goldVeins: 5,   // pioche
  pines: 2, logs: 2,                                             // hache
  dumpsters: 2, safes: 3,                                        // pied-de-biche / masse
};
// Butins rares : un matériau par métier, indispensable pour les outils et l'équipement
// à partir du palier 2. Zombies et animaux en donnent plus souvent que la récolte.
const LOOT = {
  from: {   // stat de OBJ_INFO -> [butin, chance]
    trees: ['sap', 0.06], pines: ['sap', 0.08], logs: ['sap', 0.08],
    rocks: ['whetstone', 0.05], boulders: ['whetstone', 0.06], copperVeins: ['whetstone', 0.08],
    ironVeins: ['whetstone', 0.1], silverVeins: ['whetstone', 0.12], goldVeins: ['whetstone', 0.15],
    wrecks: ['plates', 0.08], cars: ['plates', 0.08], dumpsters: ['plates', 0.1], safes: ['plates', 0.15],
  },
  zombie: 0.2,          // dents sur un zombie abattu
  animal: 0.35,         // graisse sur un animal chassé (pas les infectés)
  price: { scrap: 40, metal: 8 },   // chez Victor le marchand : 1 butin (très cher, exprès)
};
// Usure : outils, cannes à pêche et armes ont une barre de vie (nombre d'utilisations).
// Un coup sur un objet qui demande l'outil = 1 ; une prise à la pêche = 1 ; un coup d'arme
// (zombie, animal) = 1 ; un tir = 1. À 0, l'objet casse
// et il faut le refabriquer. Valeur gardée dans la pile : { id, n, d } (d absent = neuf).
const DURABILITY = {
  starter: 50,                                  // hache et pied-de-biche rouillés
  tool: [0, 80, 150, 250, 350, 450, 800],       // par palier (foreuse = palier 6)
  rod: [0, 50, 120, 250],
  melee: [0, 60, 120, 200, 300],                // coups portés, par palier
  gun: [0, 80, 150, 250, 350],                  // tirs, par palier
};
function maxDur(id) {
  const g = GEAR[id];
  if (!g || !['tool', 'rod', 'melee', 'gun'].includes(g.slot)) return 0;
  if (g.starter) return DURABILITY.starter;
  const t = DURABILITY[g.slot];
  return t[Math.min(t.length - 1, g.tier || 1)];
}
const durOf = (st) => (st && maxDur(st.id) ? (st.d != null ? st.d : maxDur(st.id)) : 0);
// Petite barre de vie sous l'icône (cases de l'inventaire et barre d'objets)
function durBar(st) {
  const m = st && maxDur(st.id);
  if (!m || st.d == null || st.d >= m) return '';
  const p = st.d / m, c = p > 0.5 ? '#7fdc6a' : p > 0.2 ? '#f0c040' : '#ff5a4a';
  return `<i class="dur"><i style="width:${Math.max(4, Math.round(p * 100))}%;background:${c}"></i></i>`;
}

// Recettes qu'on peut fabriquer partout (inventaire, touche I). Tout le reste se fabrique
// à l'établi de la base (voir 'workbench' dans interior.js).
const BASIC_CRAFT = ['axe_rusty', 'crowbar_rusty', 'pickaxe_wood', 'knife', 'rod_basic', 'poultice'];
const TOOL_KINDS = {
  axe:     { name: 'une hache', icon: '🪓' },
  pickaxe: { name: 'une pioche', icon: '⛏️' },
  crowbar: { name: 'un pied-de-biche', icon: '🔧' },
};

// Bonus de dégâts sur les rochers et tous les filons
const ORE_POWER = (n) => ({ rocks: n, copperVeins: n, ironVeins: n, silverVeins: n, goldVeins: n, boulders: n });

const GEAR = {
  axe_rusty:     { slot: 'tool', tool: 'axe', tier: 1, starter: true, name: 'Hache rouillée', icon: '🪓', cost: { wood: 4, scrap: 2 },
                    desc: 'Coupe les arbres morts et les barricades. Mieux que rien.', bonus: {} },
  axe_sharp:      { slot: 'tool', tool: 'axe', tier: 2, name: 'Hache affûtée', icon: '🪓', cost: { wood: 8, scrap: 6, sap: 1, plates: 1, whetstone: 1 },
                    desc: 'Coupe aussi les sapins et les gros troncs · +1 dégât', bonus: { power: { trees: 1, pines: 1, logs: 1, barricades: 1 } } },
  crowbar_rusty:  { slot: 'tool', tool: 'crowbar', tier: 1, starter: true, name: 'Pied-de-biche rouillé', icon: '🔧', cost: { wood: 4, scrap: 2 },
                    desc: 'Démonte les voitures, épaves, débris et ruines. Mieux que rien.', bonus: {} },
  crowbar:        { slot: 'tool', tool: 'crowbar', tier: 2, name: 'Pied-de-biche', icon: '🔧', cost: { wood: 6, scrap: 10 },
                    desc: 'Démonte aussi les bennes · +1 dégât', bonus: { power: { debris: 1, wrecks: 1, ruins: 1, cars: 1, dumpsters: 1 } } },
  pickaxe_wood:   { slot: 'tool', tool: 'pickaxe', tier: 1, name: 'Pioche en bois', icon: '⛏️', cost: { wood: 10, scrap: 4 },
                    desc: 'Casse les rochers (pierre) · +1 dégât', bonus: { power: ORE_POWER(1) } },
  pickaxe:        { slot: 'tool', tool: 'pickaxe', tier: 2, name: 'Pioche en pierre', icon: '⛏️', cost: { wood: 8, stone: 10, scrap: 4 },
                    desc: 'Mine aussi le cuivre · +2 dégâts', bonus: { power: ORE_POWER(2) } },
  pickaxe_copper: { slot: 'tool', tool: 'pickaxe', tier: 3, name: 'Pioche en cuivre', icon: '⛏️', cost: { wood: 6, copper: 10, scrap: 4, whetstone: 2, sap: 1 },
                    desc: 'Mine aussi le fer · +3 dégâts', bonus: { power: ORE_POWER(3) } },
  pickaxe_iron:   { slot: 'tool', tool: 'pickaxe', tier: 4, name: 'Pioche en fer', icon: '⛏️', cost: { wood: 6, metal: 12, copper: 4, whetstone: 3, grease: 2 }, base: 2,
                    desc: 'Mine aussi l’argent · +4 dégâts', bonus: { power: ORE_POWER(4) } },
  pickaxe_silver: { slot: 'tool', tool: 'pickaxe', tier: 5, name: 'Pioche en argent', icon: '⛏️', cost: { wood: 6, metal: 8, silver: 8, whetstone: 4, teeth: 2, plates: 2 }, base: 3,
                    desc: 'Mine aussi l’or · +5 dégâts', bonus: { power: ORE_POWER(5) } },
  sledge:         { slot: 'tool', tool: 'crowbar', tier: 3, name: 'Masse de démolition', icon: '🔨', cost: { wood: 20, scrap: 20, stone: 12, plates: 2, whetstone: 1 }, base: 3,
                    desc: 'Force aussi les coffres-forts (argent, or) · +1 dégât sur tout', bonus: { power: { all: 1 } } },
  chainsaw:       { slot: 'tool', tool: 'axe', tier: 3, name: 'Tronçonneuse bricolée', icon: '⚙️', cost: { wood: 40, scrap: 50, metal: 15, sap: 2, grease: 3, plates: 2 }, base: 4,
                    desc: 'Coupe le bois · +2 dégâts sur tout', bonus: { power: { all: 2 } } },
  drill:          { slot: 'tool', tool: 'pickaxe', tier: 6, name: 'Foreuse à moteur', icon: '🪛', cost: { wood: 20, metal: 25, silver: 4, gold: 2, plates: 3, grease: 3, whetstone: 2 }, base: 4,
                    desc: 'Mine tout · +2 dégâts sur tout, +6 sur les minéraux', bonus: { power: { all: 2, ...ORE_POWER(4) } } },
  gloves_work:    { slot: 'gloves', name: 'Gants de travail', icon: '🧤', cost: { wood: 6, scrap: 4 },
                    desc: 'Frappe 15 % plus vite', bonus: { haste: 0.15 } },
  gloves_armored: { slot: 'gloves', name: 'Gants renforcés', icon: '🧤', cost: { wood: 10, scrap: 15, metal: 6, plates: 2, teeth: 1 }, base: 3,
                    desc: 'Frappe 30 % plus vite', bonus: { haste: 0.3 } },
  gloves_gold:    { slot: 'gloves', name: 'Gants de prospecteur', icon: '🧤', cost: { leaves: 8, metal: 8, gold: 1, whetstone: 1, sap: 1 }, base: 3,
                    desc: 'Frappe 20 % plus vite · 15 % de chance de +1 ressource', bonus: { haste: 0.2, luck: 0.15 } },
  boots_walk:     { slot: 'boots', name: 'Bottes de marche', icon: '🥾', cost: { wood: 10, scrap: 5 },
                    desc: '+10 % de vitesse', bonus: { speed: 0.1 } },
  boots_ranger:   { slot: 'boots', name: 'Bottes de ranger', icon: '🥾', cost: { wood: 20, scrap: 20, grease: 2, plates: 1 }, base: 3,
                    desc: '+20 % de vitesse', bonus: { speed: 0.2 } },
  bag_woven:      { slot: 'bag', name: 'Sac en feuilles tressées', icon: '🧺', cost: { wood: 4, leaves: 15 },
                    desc: '15 % de chance de +1 ressource', bonus: { luck: 0.15 } },
  bag_scav:       { slot: 'bag', name: 'Sac de récupération', icon: '🎒', cost: { wood: 12, scrap: 8, grease: 1 },
                    desc: '25 % de chance de +1 ressource', bonus: { luck: 0.25 } },
  // --- Tenue du personnage (tête, torse, jambes, bague) : statistiques (voir STATS) ---
  cap_leather:    { slot: 'head', name: 'Bonnet en cuir', icon: '🧢', cost: { leather: 3, grease: 1 },
                    desc: 'Un peu de protection pour la tête', bonus: {}, stats: { defense: 1, resistance: 1 } },
  helmet_metal:   { slot: 'head', tier: 2, name: 'Casque en tôle', icon: '🪖', cost: { metal: 6, scrap: 6, plates: 1 }, base: 2,
                    desc: 'Casque bricolé, lourd mais solide', bonus: {}, stats: { defense: 3, resistance: 1 } },
  helmet_riot:    { slot: 'head', tier: 3, name: 'Casque anti-émeute', icon: '⛑️', cost: { metal: 10, plates: 3, teeth: 2 }, base: 4,
                    desc: 'Récupéré sur un policier zombie', bonus: {}, stats: { defense: 5, resistance: 2 } },
  vest_leather:   { slot: 'chest', name: 'Veste en cuir', icon: '🧥', cost: { leather: 6, grease: 1 },
                    desc: 'Protège des griffures', bonus: {}, stats: { defense: 2, resistance: 1 } },
  armor_scrap:    { slot: 'chest', tier: 2, name: 'Plastron de ferraille', icon: '🦺', cost: { scrap: 20, metal: 8, plates: 2 }, base: 2,
                    desc: 'Des plaques de tôle cousues sur une veste', bonus: {}, stats: { defense: 4, strength: 1 } },
  armor_kevlar:   { slot: 'chest', tier: 3, name: 'Gilet pare-balles', icon: '🥋', cost: { metal: 14, plates: 4, grease: 2 }, base: 4,
                    desc: 'Le meilleur gilet de l’île', bonus: {}, stats: { defense: 7, resistance: 2 } },
  pants_leather:  { slot: 'legs', name: 'Pantalon en cuir', icon: '👖', cost: { leather: 5, sap: 1 },
                    desc: 'Souple et résistant', bonus: {}, stats: { defense: 1, agility: 1 } },
  pants_padded:   { slot: 'legs', tier: 2, name: 'Jambières renforcées', icon: '🩳', cost: { metal: 8, leather: 3, plates: 2 }, base: 3,
                    desc: 'Les morsures glissent dessus', bonus: {}, stats: { defense: 3, resistance: 1 } },
  ring_copper:    { slot: 'ring', name: 'Bague en cuivre', icon: '💍', cost: { copper: 4, sap: 1 },
                    desc: 'Un porte-bonheur fait main', bonus: {}, stats: { strength: 1, agility: 1 } },
  ring_silver:    { slot: 'ring', tier: 2, name: 'Bague en argent', icon: '💍', cost: { silver: 3, whetstone: 1 }, base: 3,
                    desc: 'L’argent porte chance, dit-on', bonus: { luck: 0.1 }, stats: { agility: 2, attack: 1 } },
  ring_gold:      { slot: 'ring', tier: 3, name: 'Chevalière en or', icon: '💍', cost: { gold: 2, teeth: 2 }, base: 4,
                    desc: 'La bague d’un chef', bonus: {}, stats: { strength: 2, attack: 2, resistance: 2 } },
  bag_military:   { slot: 'bag', name: 'Grand sac militaire', icon: '🎒', cost: { wood: 25, scrap: 25, metal: 8, plates: 2, grease: 2 }, base: 4,
                    desc: '60 % de chance de +1 ressource', bonus: { luck: 0.6 } },

  // --- Armes de corps à corps (touche E sur un zombie proche) ---
  knife:     { slot: 'melee', tier: 1, name: 'Couteau de survie', icon: '🔪', cost: { scrap: 6 },
               desc: '2 dégâts, très rapide', bonus: {}, weapon: { dmg: 2, cd: 0.3 } },
  pipe:      { slot: 'melee', tier: 1, name: 'Tuyau en fer', icon: '🦯', cost: { wood: 2, scrap: 10 },
               desc: '3 dégâts', bonus: {}, weapon: { dmg: 3, cd: 0.45 } },
  bat:       { slot: 'melee', tier: 2, name: 'Batte à clous de cuivre', icon: '🏏', cost: { wood: 10, scrap: 6, copper: 4, teeth: 2, sap: 1 }, base: 2,
               desc: '4 dégâts', bonus: {}, weapon: { dmg: 4, cd: 0.5 } },
  machete:   { slot: 'melee', tier: 3, name: 'Machette', icon: '🗡️', cost: { wood: 5, scrap: 12, metal: 5, whetstone: 2, teeth: 2 }, base: 3,
               desc: '5 dégâts, rapide', bonus: {}, weapon: { dmg: 5, cd: 0.38 } },
  silver_blade: { slot: 'melee', tier: 4, name: 'Lame d’argent', icon: '⚔️', cost: { wood: 4, metal: 8, silver: 6, whetstone: 3, teeth: 3, sap: 1 }, base: 3,
               desc: '7 dégâts, rapide', bonus: {}, weapon: { dmg: 7, cd: 0.4 } },

  // --- Armes à feu (touche F : tire sur le zombie le plus proche à portée) ---
  pistol:    { slot: 'gun', tier: 2, name: 'Pistolet artisanal', icon: '🔫', cost: { wood: 5, scrap: 10, metal: 6, plates: 1, grease: 1 }, base: 2,
               desc: '4 dégâts · portée 7 cases', bonus: {}, weapon: { dmg: 4, cd: 0.45, range: 7 } },
  shotgun:   { slot: 'gun', tier: 3, name: 'Fusil à pompe', icon: '🔫', cost: { wood: 10, scrap: 20, metal: 12, plates: 2, grease: 2 }, base: 3,
               desc: '6 dégâts · touche 3 zombies · portée 5', bonus: {}, weapon: { dmg: 6, cd: 1.0, range: 5, spread: 2 } },
  rifle:     { slot: 'gun', tier: 4, name: 'Carabine', icon: '🎯', cost: { wood: 15, scrap: 25, metal: 18, silver: 2, plates: 3, grease: 2, teeth: 2 }, base: 4,
               desc: '6 dégâts · portée 11 cases', bonus: {}, weapon: { dmg: 6, cd: 0.7, range: 11 } },

  // --- Métiers : cuir (chasse), pêche ---
  gloves_leather: { slot: 'gloves', name: 'Gants en cuir', icon: '🧤', cost: { leather: 4, scrap: 2, grease: 1 },
                    desc: 'Frappe 20 % plus vite', bonus: { haste: 0.2 } },
  boots_leather:  { slot: 'boots', name: 'Bottes en cuir', icon: '🥾', cost: { leather: 6, wood: 4, grease: 1 },
                    desc: '+15 % de vitesse', bonus: { speed: 0.15 } },
  bag_leather:    { slot: 'bag', name: 'Sac en cuir', icon: '👜', cost: { leather: 8, wood: 6, grease: 2, teeth: 1 },
                    desc: '35 % de chance de +1 ressource', bonus: { luck: 0.35 } },
  rod_basic:      { slot: 'rod', tier: 1, name: 'Canne à pêche', icon: '🎣', cost: { wood: 6, leaves: 4, scrap: 2 },
                    desc: 'Pêche au bord de l’eau (E)', bonus: {} },
  rod_metal:      { slot: 'rod', tier: 2, name: 'Canne en cuivre', icon: '🎣', cost: { wood: 4, copper: 6, leather: 2, grease: 1, sap: 1 }, base: 2,
                    desc: 'Pêche · ça mord 30 % plus vite · remonte parfois une caisse (cuivre, ferraille)', bonus: { bite: 0.3 } },
  rod_silver:     { slot: 'rod', tier: 3, name: 'Canne en argent', icon: '🎣', cost: { wood: 4, metal: 6, silver: 4, leather: 2, grease: 2, sap: 2, teeth: 1 }, base: 3,
                    desc: 'Pêche · ça mord 50 % plus vite · remonte parfois un trésor (argent, or)', bonus: { bite: 0.5 } },

  // --- Consommables (fabriqués autant de fois qu'on veut, rangés dans l'inventaire ;
  //     on les utilise en main avec R ou clic droit) ---
  meat_grilled: { slot: null, consumable: true, name: 'Viande grillée', icon: '🍖', cost: { meat: 2, wood: 1 }, heal: 300,
               desc: 'Soigne 300 PV · R ou clic droit · un quart pourrit chaque jour', bonus: {} },
  fish_grilled: { slot: null, consumable: true, name: 'Poisson grillé', icon: '🐟', cost: { fish: 2, wood: 1 }, heal: 300,
               desc: 'Soigne 300 PV · R ou clic droit · un quart pourrit chaque jour', bonus: {} },
  stew:      { slot: null, consumable: true, name: 'Ragoût du survivant', icon: '🍲', cost: { meat: 2, fish: 2, leaves: 3 }, heal: 1000,
               desc: 'Soigne tous les PV · R ou clic droit · se gâte un peu chaque jour', bonus: {} },
  // Conservation : ces plats ne pourrissent jamais (voir FOOD_SPOIL)
  smoked_meat: { slot: null, consumable: true, name: 'Viande fumée', icon: '🥓', cost: { meat: 3, wood: 4 }, heal: 350,
               desc: 'Soigne 350 PV · ne pourrit jamais', bonus: {} },
  salted_fish: { slot: null, consumable: true, name: 'Poisson salé', icon: '🐠', cost: { fish: 3, stone: 1 }, heal: 350,
               desc: 'Soigne 350 PV · ne pourrit jamais (sel de pierre broyée)', bonus: {} },
  bedroll:   { slot: null, consumable: true, sleep: true, name: 'Sac de couchage', icon: '🛌', cost: { leather: 3, leaves: 6 },
               desc: 'Dormir n’importe où (R, ne s’use pas) · repose moins qu’un lit, et les zombies peuvent te surprendre', bonus: {} },
  canned_food: { slot: null, consumable: true, name: 'Conserve', icon: '🥫', cost: { meat: 2, fish: 1, metal: 1 }, heal: 500,
               desc: 'Soigne 500 PV · ne pourrit jamais', bonus: {} },
  ammo:      { slot: null, consumable: true, name: 'Munitions ×10', icon: '🔹', cost: { scrap: 4 }, gives: { bullets: 10 },
               desc: '10 balles pour les armes à feu', bonus: {} },
  ammo_box:  { slot: null, consumable: true, name: 'Caisse de munitions ×40', icon: '📦', cost: { scrap: 10, metal: 3 }, gives: { bullets: 40 },
               desc: '40 balles d’un coup', bonus: {} },

  // --- Rangement ---
  chest:     { slot: null, consumable: true, place: true, name: 'Coffre', icon: '🧰', cost: { wood: 12, scrap: 2 },
               desc: '27 cases de rangement · tiens-le en main et pose-le avec R ou clic droit', bonus: {} },
  // Défenses (voir builds.js) : posées avec R devant soi, réparées avec E
  barricade: { slot: null, consumable: true, place: true, build: 'barricade', name: 'Barricade en bois', icon: '🛡️', cost: { wood: 10 },
               desc: 'Bloque les zombies (ils tapent dessus) · E devant : réparer (2 bois)', bonus: {} },
  barricade_metal: { slot: null, consumable: true, place: true, build: 'barricade_metal', name: 'Barricade en tôle', icon: '🚧',
               cost: { metal: 4, scrap: 4 }, base: 2, desc: '2,5× plus solide · E devant : réparer (1 métal + 1 ferraille)', bonus: {} },
  spike_pit: { slot: null, consumable: true, place: true, build: 'spike_pit', name: 'Fosse à pieux', icon: '🪤', cost: { wood: 6, scrap: 2 },
               desc: 'Blesse et ralentit les zombies qui passent dessus (5 fois, puis E : réparer)', bonus: {} },
  can_alarm: { slot: null, consumable: true, place: true, build: 'can_alarm', name: 'Fil à canettes', icon: '🥫', cost: { scrap: 3, leaves: 2 },
               desc: 'Alarme : tinte quand un zombie le traverse, où que tu sois', bonus: {} },
  lure:      { slot: null, consumable: true, place: true, build: 'lure', name: 'Leurre sonore', icon: '📢', cost: { scrap: 4, metal: 1 },
               desc: 'Réveil bricolé : posé avec R, il sonne 30 s et attire les zombies (et la horde migratoire) loin de toi', bonus: {} },
  rain_barrel: { slot: null, consumable: true, place: true, build: 'rain_barrel', name: 'Récupérateur d’eau', icon: '🪣', cost: { wood: 4, scrap: 3 },
               desc: 'Se remplit d’eau tout seul (plus vite sous la pluie) · E : prendre une bouteille', bonus: {} },
  garden:    { slot: null, consumable: true, place: true, build: 'garden', name: 'Potager', icon: '🌱', cost: { wood: 6, stone: 4 },
               desc: 'E : planter (2 feuilles + 1 eau) · légumes à récolter 5 min plus tard', bonus: {} },
  water:     { slot: null, consumable: true, name: 'Bouteille d’eau', icon: '💧', cost: null, heal: 60, rest: 15,
               desc: 'Boire : +60 PV et un peu moins fatigué · sert à planter au potager', bonus: {} },
  vegetables: { slot: null, consumable: true, name: 'Légumes du potager', icon: '🥕', cost: null, heal: 200,
               desc: 'Soigne 200 PV · un quart pourrit chaque jour', bonus: {} },
  barrel:    { slot: null, consumable: true, place: true, build: 'barrel', name: 'Baril explosif', icon: '🛢️', cost: { scrap: 5, metal: 2 },
               desc: 'E : allumer la mèche (3 s) · saute aussi quand un zombie tape dessus. Gare au souffle !', bonus: {} },
  poultice:  { slot: null, consumable: true, name: 'Cataplasme de feuilles', icon: '🌿', cost: { leaves: 5 }, heal: 250,
               desc: 'Soigne 250 PV · R ou clic droit', bonus: {} },
  journal:   { slot: null, consumable: true, read: true, name: 'Journal intime', icon: '📔', cost: null,
               desc: 'Quelques pages écrites pendant les premiers jours · R pour lire', bonus: {} },
  drawing:   { slot: null, consumable: true, read: true, name: 'Dessin d’enfant', icon: '🖍️', cost: null,
               desc: 'Un dessin aux crayons, plié en quatre · R pour regarder', bonus: {} },
  letter:    { slot: null, consumable: true, read: true, name: 'Lettre jamais distribuée', icon: '✉️', cost: null,
               desc: 'Trouvée sur un facteur zombie · R ou clic droit pour la lire', bonus: {} },
  antibiotics: { slot: null, consumable: true, name: 'Antibiotiques', icon: '💊', cost: null, cure: true, heal: 100,
               desc: 'Guérit l’infection · trouvés sur les médecins zombies · R ou clic droit', bonus: {} },
  antidote:  { slot: null, consumable: true, name: 'Antidote', icon: '🧪', cost: { leaves: 8, silver: 1 }, cure: true,
               desc: 'Guérit l’infection · R ou clic droit', bonus: {} },
};

// ------------------------------------------------------------
//  Objets qui vont dans les cases
// ------------------------------------------------------------
const HOTBAR = 9;                 // cases 0 à 8 = barre d'objets
const INV_SIZE = 36;              // 9 (barre) + 27 (sac)
// Emplacements du personnage : tenue (WEAR_SLOTS) + 2 armes équipées (corps à corps ou à feu)
const ARMOR_SLOTS = ['head', 'chest', 'legs', 'boots', 'gloves', 'ring', 'bag', 'main', 'off'];
const WEAR_SLOTS = ['head', 'chest', 'legs', 'boots', 'gloves', 'ring', 'bag'];
const WEAPON_SLOTS = ['main', 'off'];
// Cet objet va-t-il dans cet emplacement ?
function slotAccepts(k, id) {
  const g = GEAR[id];
  if (!g) return false;
  return WEAPON_SLOTS.includes(k) ? g.slot === 'melee' || g.slot === 'gun' : g.slot === k;
}

// Statistiques du personnage (données par l'équipement porté ; on les développera ensuite).
// Pour l'instant : la défense réduit les dégâts reçus (3 % par point, 60 % au plus).
const STATS = {
  attack:     { icon: '⚔️', name: 'Attaque' },
  defense:    { icon: '🛡️', name: 'Défense' },
  speed:      { icon: '👟', name: 'Vitesse' },
  agility:    { icon: '🤸', name: 'Agilité' },
  resistance: { icon: '💪', name: 'Résistance' },
  strength:   { icon: '🏋️', name: 'Force' },
};
// Statistiques tirées des bonus existants : bottes -> vitesse, gants -> agilité, armes -> attaque
for (const id in GEAR) {
  const g = GEAR[id], s = g.stats = { ...(g.stats || {}) };
  if (g.bonus && g.bonus.speed) s.speed = (s.speed || 0) + Math.round(g.bonus.speed * 20);
  if (g.bonus && g.bonus.haste) s.agility = (s.agility || 0) + Math.round(g.bonus.haste * 20);
  if (g.weapon) s.attack = (s.attack || 0) + g.weapon.dmg;
}
const statText = (id) => Object.entries((GEAR[id] && GEAR[id].stats) || {}).filter(([, n]) => n)
  .map(([k, n]) => `${STATS[k].icon} ${STATS[k].name} +${n}`).join(' · ');
const HAND_SLOTS = ['tool', 'melee', 'gun', 'rod'];
const STACK_MAX = { res: 64, ammo: 64, food: 16, place: 16, gear: 1 };
const HOT_IDX = [...Array(HOTBAR).keys()];
const MAIN_IDX = [...Array(INV_SIZE - HOTBAR).keys()].map((i) => i + HOTBAR);

const ITEMS = {};
for (const k in RESOURCES) ITEMS[k] = { name: RESOURCES[k].name, icon: RESOURCES[k].icon, img: RESOURCES[k].img, kind: 'res',
  desc: RESOURCES[k].loot ? 'Butin rare : indispensable pour fabriquer les outils et l’équipement à partir du palier 2' : 'Ressource' };
ITEMS.bullets = { name: 'Munitions', icon: '🔹', kind: 'ammo', desc: 'Balles pour les armes à feu (touche F)' };
for (const id in GEAR) {
  const g = GEAR[id];
  if (g.gives) continue;   // recette qui donne un autre objet (munitions)
  ITEMS[id] = { name: g.name, icon: g.icon, desc: g.desc, slot: g.slot,
    kind: g.slot ? 'gear' : g.place ? 'place' : 'food' };
}
for (const id in ITEMS) ITEMS[id].max = STACK_MAX[ITEMS[id].kind];

const itemMax = (id) => (ITEMS[id] ? ITEMS[id].max : 1);
// Ce que donne une recette de l'atelier : { id: nombre }
const recipeOutput = (id) => GEAR[id].gives || { [id]: 1 };

// Modèle 3D tenu en main pour un objet (null = mains vides)
const HELD_MODEL = { axe_rusty: 'axe', axe_sharp: 'axe', crowbar_rusty: 'crowbar', rod_basic: 'fishing_rod', rod_metal: 'fishing_rod',
  rod_silver: 'fishing_rod', pickaxe_wood: 'pickaxe', pickaxe_copper: 'pickaxe', pickaxe_iron: 'pickaxe', pickaxe_silver: 'pickaxe' };

// Palier d'un objet (1 par défaut) et texte « Palier N · débloque … » (atelier, infobulles)
const tierOf = (id) => (GEAR[id] && GEAR[id].tier) || 1;
const harvestTier = (stat) => HARVEST_TIER[stat] || 1;
const ROD_LOOT = { 2: 'caisses (cuivre, ferraille)', 3: 'trésors (argent, or)' };
function tierNote(id) {
  const g = GEAR[id], st = statText(id);
  if (!g) return '';
  if (!g.tier) return st ? `<br><i class="stat-line">${st}</i>` : '';
  let opens = [];
  if (g.tool) {
    const names = {};
    for (const k in OBJ_INFO) names[OBJ_INFO[k].stat] = OBJ_INFO[k].name.toLowerCase();
    opens = Object.keys(TOOL_FOR).filter((s) => TOOL_FOR[s] === g.tool
      && (g.tier === 1 ? harvestTier(s) === 1 : harvestTier(s) > 1 && harvestTier(s) <= g.tier && (harvestTier(s) === g.tier || g.tier >= 6)))
      .map((s) => names[s]).filter(Boolean);
  } else if (g.slot === 'rod' && ROD_LOOT[g.tier]) opens = [ROD_LOOT[g.tier]];
  return ` · <b>Palier ${g.tier}</b>${opens.length ? ` : ${opens.join(', ')}` : ''}${st ? `<br><i class="stat-line">${st}</i>` : ''}`;
}
function heldModelKey(id) {
  if (!id) return null;
  if (HELD_MODEL[id]) return HELD_MODEL[id];
  if (id === 'axe' || id === 'fishing_rod') return id;
  const g = GEAR[id];
  return g && HAND_SLOTS.includes(g.slot) ? id : null;
}

// ------------------------------------------------------------
//  Une rangée de cases : chaque case vaut null ou { id, n }
// ------------------------------------------------------------
class Slots {
  constructor(size) { this.s = new Array(size).fill(null); }

  get size() { return this.s.length; }
  indexes() { return [...this.s.keys()]; }
  isEmpty() { return this.s.every((st) => !st); }

  count(id) {
    let n = 0;
    for (const st of this.s) if (st && st.id === id) n += st.n;
    return n;
  }

  // Combien de "id" on peut encore ranger (dans les cases de "order")
  space(id, order = null) {
    const max = itemMax(id);
    let n = 0;
    for (const i of order || this.indexes()) {
      const st = this.s[i];
      if (!st) n += max;
      else if (st.id === id) n += Math.max(0, max - st.n);
    }
    return n;
  }

  // Range n objets : complète d'abord les piles existantes, puis les cases vides.
  // Renvoie ce qui n'a pas pu être rangé.
  add(id, n, order = null) {
    if (!ITEMS[id]) return n;
    const max = itemMax(id), idx = order || this.indexes();
    for (const i of idx) {
      if (n <= 0) break;
      const st = this.s[i];
      if (st && st.id === id && st.n < max) {
        const k = Math.min(n, max - st.n);
        st.n += k;
        n -= k;
      }
    }
    for (const i of idx) {
      if (n <= 0) break;
      if (!this.s[i]) {
        const k = Math.min(n, max);
        this.s[i] = { id, n: k };
        n -= k;
      }
    }
    return n;
  }

  // Retire jusqu'à n objets (par défaut en partant de la fin). Renvoie le nombre retiré.
  remove(id, n, order = null) {
    let removed = 0;
    for (const i of order || this.indexes().reverse()) {
      if (removed >= n) break;
      const st = this.s[i];
      if (st && st.id === id) {
        const k = Math.min(n - removed, st.n);
        st.n -= k;
        removed += k;
        if (!st.n) this.s[i] = null;
      }
    }
    return removed;
  }

  serialize() { return this.s.map((st) => (st ? (st.d != null ? [st.id, st.n, st.d] : [st.id, st.n]) : 0)); }

  // Range une pile telle quelle (objet usé : on garde son usure) dans la première case libre
  addStack(st, order = null) {
    if (st.d == null || st.n !== 1) return this.add(st.id, st.n, order);
    for (const i of order || this.indexes()) if (!this.s[i]) { this.s[i] = { ...st }; return 0; }
    return 1;
  }

  load(arr) {
    this.s.fill(null);
    if (!Array.isArray(arr)) return;
    for (let i = 0; i < Math.min(arr.length, this.s.length); i++) {
      const e = arr[i];
      if (Array.isArray(e) && ITEMS[e[0]] && e[1] > 0) {
        this.s[i] = { id: e[0], n: Math.min(Math.floor(e[1]), itemMax(e[0])) };
        if (e[2] != null && maxDur(e[0])) this.s[i].d = clamp(Math.floor(e[2]), 1, maxDur(e[0]));
      }
    }
  }
}

// ------------------------------------------------------------
//  Inventaire du joueur local
// ------------------------------------------------------------
class Gear {
  constructor() {
    this.inv = new Slots(INV_SIZE);
    this.inv.s[0] = { id: 'axe_rusty', n: 1 };          // outils de départ
    this.inv.s[1] = { id: 'crowbar_rusty', n: 1 };
    this.armor = Object.fromEntries(ARMOR_SLOTS.map((k) => [k, null]));
    this.armorDur = {};                   // usure des armes équipées (principale, secondaire)
    this.sel = 0;                         // case choisie dans la barre d'objets
    this.crafted = new Set(['axe_rusty', 'crowbar_rusty']);
    this.cursor = null;                   // pile tenue à la souris (écran d'inventaire)
    this.extra = {};                      // réserve : ce qui ne rentre pas dans les cases
    this.soloRes = null;                  // invité en coop : ses ressources solo, mises de côté
    // Vue "ressource -> nombre" : player.inventory (inventaire d'équipe en coop).
    // Lire ou changer inv.wood range les ressources dans les cases.
    this.resources = {};
    for (const k of Object.keys(RESOURCES)) {
      Object.defineProperty(this.resources, k, {
        enumerable: true,
        get: () => this.count(k),
        set: (n) => this.setTotal(k, n),
      });
    }
  }

  // Cases essayées en premier : la barre pour ce qui se tient en main, le sac pour le reste
  order(id) {
    const it = ITEMS[id];
    const hand = it && (it.kind === 'food' || it.kind === 'place' || (it.kind === 'gear' && HAND_SLOTS.includes(it.slot)));
    return hand ? HOT_IDX.concat(MAIN_IDX) : MAIN_IDX.concat(HOT_IDX);
  }

  // Nombre total d'un objet (cases, souris, réserve, tenue)
  count(id) {
    return this.inv.count(id)
      + (this.cursor && this.cursor.id === id ? this.cursor.n : 0)
      + (this.extra[id] || 0)
      + ARMOR_SLOTS.filter((k) => this.armor[k] === id).length;
  }
  has(id) { return this.count(id) > 0; }

  // Ajoute des objets (une tenue va directement dans sa case si elle est libre).
  // Ce qui ne rentre pas va dans la réserve. Renvoie ce nombre.
  give(id, n) {
    if (!ITEMS[id] || n <= 0) return 0;
    const it = ITEMS[id];
    if (it.kind === 'gear' && WEAR_SLOTS.includes(it.slot) && !this.armor[it.slot]) {
      this.armor[it.slot] = id;
      n--;
    }
    const left = this.inv.add(id, n, this.order(id));
    if (left > 0) this.extra[id] = (this.extra[id] || 0) + left;
    return left;
  }

  // Retire jusqu'à n objets (réserve d'abord, puis les cases, puis la souris)
  take(id, n) {
    let r = Math.min(n, this.extra[id] || 0);
    if (r) {
      this.extra[id] -= r;
      if (!this.extra[id]) delete this.extra[id];
    }
    r += this.inv.remove(id, n - r);
    if (r < n && this.cursor && this.cursor.id === id) {
      const k = Math.min(n - r, this.cursor.n);
      this.cursor.n -= k;
      r += k;
      if (!this.cursor.n) this.cursor = null;
    }
    return r;
  }

  setTotal(id, n) {
    const d = Math.max(0, Math.floor(n) || 0) - this.count(id);
    if (d > 0) this.give(id, d);
    else if (d < 0) this.take(id, -d);
  }

  // Place pour ces objets ? out = { id: nombre }
  canGive(out) {
    return Object.keys(out).every((id) => {
      const it = ITEMS[id];
      const auto = it && it.kind === 'gear' && WEAR_SLOTS.includes(it.slot) && !this.armor[it.slot] ? 1 : 0;
      return this.inv.space(id) >= out[id] - auto;
    });
  }
  // Il reste de la place pour au moins un "id" dans les cases
  hasRoom(id) { return this.inv.space(id) > 0; }

  get ammo() { return this.count('bullets'); }
  set ammo(n) { this.setTotal('bullets', n); }

  // ---------- Objet en main (barre d'objets) ----------
  select(i) { this.sel = ((i % HOTBAR) + HOTBAR) % HOTBAR; }
  get heldId() { const st = this.inv.s[this.sel]; return st ? st.id : null; }
  heldOf(slot) {
    const id = this.heldId;
    return id && GEAR[id] && GEAR[id].slot === slot ? id : null;
  }
  // Premier objet de ce type dans la barre d'objets
  hotbarOf(slot) {
    for (let i = 0; i < HOTBAR; i++) {
      const st = this.inv.s[i];
      if (st && GEAR[st.id] && GEAR[st.id].slot === slot) return st.id;
    }
    return null;
  }

  // ---------- Outil obligatoire (voir TOOL_FOR) ----------
  // Famille d'outil nécessaire pour un objet (stat de OBJ_INFO), ou null si tout marche
  static toolFor(stat) { return TOOL_FOR[stat] || null; }
  // L'objet en main permet-il de récolter cet objet ?
  // (bonne famille d'outil, et palier assez haut : voir HARVEST_TIER)
  canHarvest(stat) {
    const need = TOOL_FOR[stat], g = need && GEAR[this.heldId];
    return !need || (!!g && g.tool === need && tierOf(this.heldId) >= harvestTier(stat));
  }
  static tierFor(stat) { return harvestTier(stat); }
  // Le premier outil de cette famille qui a au moins ce palier (pour dire quoi fabriquer)
  static toolOfTier(kind, tier) {
    return Object.keys(GEAR).filter((id) => GEAR[id].tool === kind && tierOf(id) >= tier).sort((a, b) => tierOf(a) - tierOf(b))[0] || null;
  }
  // Case de la barre d'objets qui a un outil de cette famille d'au moins ce palier (le plus fort), ou -1
  toolSlot(kind, min = 1) {
    let best = -1, bestP = -1;
    for (let i = 0; i < HOTBAR; i++) {
      const st = this.inv.s[i], g = st && GEAR[st.id];
      if (!g || g.tool !== kind || tierOf(st.id) < min) continue;
      const p = tierOf(st.id) * 100 + Object.values(g.bonus.power || {}).reduce((a, b) => a + b, 0);
      if (p > bestP) { bestP = p; best = i; }
    }
    return best;
  }

  // Arme utilisable : { id, ...GEAR[id] } ou null.
  // Corps à corps : celle qu'on tient. Arme à feu : celle qu'on tient, sinon la première de la barre.
  // Sinon, l'arme équipée sur le personnage (principale, puis secondaire).
  weaponIn(slot) {
    const worn = WEAPON_SLOTS.map((k) => this.armor[k]).find((w) => w && GEAR[w] && GEAR[w].slot === slot) || null;
    const id = this.heldOf(slot) || worn || (slot === 'gun' ? this.hotbarOf('gun') : null);
    return id ? { id, ...GEAR[id] } : null;
  }

  // Ce que le joueur a sur lui (barre d'objets + tenue), par emplacement
  get equipped() {
    return { tool: this.hotbarOf('tool'), melee: this.hotbarOf('melee'), gun: this.hotbarOf('gun'),
      rod: this.hotbarOf('rod'), ...this.armor };
  }

  // Objets fabriqués qu'on a sur soi (pour le râtelier de la base)
  get owned() {
    const s = new Set();
    const add = (id) => { if (id && GEAR[id] && GEAR[id].slot) s.add(id); };
    for (const st of this.inv.s) if (st) add(st.id);
    for (const k of ARMOR_SLOTS) add(this.armor[k]);
    if (this.cursor) add(this.cursor.id);
    return s;
  }

  // Ce que fait la touche R / le clic droit avec l'objet en main (ou '')
  useLabel(id = this.heldId) {
    const g = id && GEAR[id];
    if (!g) return '';
    if (g.place) return 'Poser';
    if (g.sleep) return 'Dormir';
    if (g.read) return 'Lire';
    if (g.rest) return 'Boire';
    if (g.heal || g.cure) return 'Manger';
    if (WEAR_SLOTS.includes(g.slot)) return 'Porter';
    return '';
  }

  // ---------- Bonus ----------
  // Tenue portée + outil tenu en main
  items() {
    const out = ARMOR_SLOTS.map((k) => this.armor[k]).filter(Boolean).map((id) => GEAR[id]);
    const tool = this.heldOf('tool');
    if (tool) out.push(GEAR[tool]);
    return out;
  }
  sum(key) { return this.items().reduce((s, it) => s + (it.bonus[key] || 0), 0); }

  powerFor(stat) {
    return this.items().reduce((s, it) => {
      const p = it.bonus.power || {};
      return s + (p[stat] || 0) + (p.all || 0);
    }, 0);
  }
  // Usure de l'objet en main (outil ou canne). Renvoie 'broken', 'low' ou ''.
  wear(n = 1) { return this.wearAt(this.sel, n); }
  wearAt(i, n = 1) {
    const st = this.inv.s[i], m = st && maxDur(st.id);
    if (!m) return '';
    st.d = durOf(st) - n;
    if (st.d <= 0) { this.inv.s[i] = null; return 'broken'; }
    return st.d === Math.ceil(m * 0.15) ? 'low' : '';
  }
  // Usure de l'arme utilisée (même ordre que weaponIn) : { id, r } ou null
  wearWeapon(slot, n = 1) {
    if (this.heldOf(slot)) { const id = this.heldId; return { id, r: this.wearAt(this.sel, n) }; }
    const k = WEAPON_SLOTS.find((s) => this.armor[s] && GEAR[this.armor[s]] && GEAR[this.armor[s]].slot === slot);
    if (k) {
      const id = this.armor[k], m = maxDur(id);
      const d = (this.armorDur[k] != null ? this.armorDur[k] : m) - n;
      if (d <= 0) { this.armor[k] = null; delete this.armorDur[k]; return { id, r: 'broken' }; }
      this.armorDur[k] = d;
      return { id, r: d === Math.ceil(m * 0.15) ? 'low' : '' };
    }
    if (slot === 'gun') {
      for (let i = 0; i < HOTBAR; i++) {
        const st = this.inv.s[i];
        if (st && GEAR[st.id] && GEAR[st.id].slot === 'gun') return { id: st.id, r: this.wearAt(i, n) };
      }
    }
    return null;
  }

  // Emplacement libre où ranger cet objet d'un clic (tenue, ou arme principale puis secondaire)
  equipSlotFor(id) {
    const g = GEAR[id];
    if (!g) return null;
    if (WEAR_SLOTS.includes(g.slot)) return this.armor[g.slot] ? null : g.slot;
    if (g.slot === 'melee' || g.slot === 'gun') return WEAPON_SLOTS.find((k) => !this.armor[k]) || null;
    return null;
  }
  // Statistiques du personnage (tenue + armes équipées)
  stats() {
    const out = Object.fromEntries(Object.keys(STATS).map((k) => [k, 0]));
    for (const k of ARMOR_SLOTS) {
      const g = this.armor[k] && GEAR[this.armor[k]];
      if (g) for (const s in g.stats || {}) out[s] += g.stats[s];
    }
    if (this.jobs) for (const s in out) out[s] += this.jobs.stat(s);   // talents
    return out;
  }
  get speed() { return (1 + this.sum('speed')) * (this.jobs ? this.jobs.mul('moveSpeed') : 1); }
  get haste() { return Math.min(0.6, this.sum('haste')); }
  get luck() { return Math.min(1, this.sum('luck')); }

  // ---------- Sauvegarde ----------
  // personal = invité en coop : sans les ressources de l'équipe (on remet celles de sa partie solo)
  serialize(personal = false) {
    const inv = new Slots(INV_SIZE);
    inv.s = this.inv.s.map((st) => st && { ...st });
    const extra = { ...this.extra };
    const put = (id, n) => {
      const left = inv.add(id, n, this.order(id));
      if (left) extra[id] = (extra[id] || 0) + left;
    };
    if (this.cursor) put(this.cursor.id, this.cursor.n);
    if (personal) {
      inv.s = inv.s.map((st) => (st && ITEMS[st.id].kind === 'res' ? null : st));
      for (const k in extra) if (ITEMS[k] && ITEMS[k].kind === 'res') delete extra[k];
      const solo = this.soloRes || { slots: [], extra: {} };
      for (const [i, id, n] of solo.slots) {
        if (!inv.s[i]) inv.s[i] = { id, n };
        else put(id, n);
      }
      for (const k in solo.extra) extra[k] = (extra[k] || 0) + solo.extra[k];
    }
    return { slots: inv.serialize(), armor: { ...this.armor }, armorDur: { ...this.armorDur }, sel: this.sel, crafted: [...this.crafted], extra };
  }

  load(data, personal = false) {
    if (data && Array.isArray(data.slots)) {
      this.inv.load(data.slots);
      for (const k of ARMOR_SLOTS) {
        const id = data.armor && data.armor[k];
        this.armor[k] = id && slotAccepts(k, id) ? id : null;
        const d = data.armorDur && data.armorDur[k];
        if (this.armor[k] && d != null && maxDur(id)) this.armorDur[k] = clamp(Math.floor(d), 1, maxDur(id));
      }
      this.sel = clamp(data.sel | 0, 0, HOTBAR - 1);
      for (const id of data.crafted || []) if (GEAR[id]) this.crafted.add(id);
      for (const k in data.extra || {}) if (ITEMS[k] && data.extra[k] > 0) this.extra[k] = Math.floor(data.extra[k]);
    } else if (data) {
      // Ancienne sauvegarde (avant la 0.9) : objets possédés + équipés -> cases
      this.inv.s.fill(null);
      const owned = (data.owned || []).filter((id) => GEAR[id] && GEAR[id].slot);
      if (!owned.includes('axe_rusty')) owned.unshift('axe_rusty');
      const eq = data.equipped || {};
      const first = HAND_SLOTS.map((s) => eq[s]).filter((id) => id && owned.includes(id));
      for (const id of first) this.inv.add(id, 1, HOT_IDX);
      for (const k of ARMOR_SLOTS) if (eq[k] && owned.includes(eq[k]) && GEAR[eq[k]].slot === k) this.armor[k] = eq[k];
      for (const id of owned) {
        this.crafted.add(id);
        if (!first.includes(id) && !ARMOR_SLOTS.some((k) => this.armor[k] === id)) this.give(id, 1);
      }
      if (data.ammo > 0) this.give('bullets', Math.floor(data.ammo));
      this.sel = 0;
    }
    // Partie d'avant la 0.10.2 : on reçoit une fois le pied-de-biche de départ
    // (sans lui, plus moyen d'avoir de la ferraille), sauf si on en a déjà un.
    const had = data && ((data.crafted || data.owned || []).includes('crowbar_rusty'));
    if (data && !had) {
      const ids = [...this.inv.s.map((st) => st && st.id), ...ARMOR_SLOTS.map((k) => this.armor[k])];
      if (!ids.some((id) => id && GEAR[id] && GEAR[id].tool === 'crowbar')) this.give('crowbar_rusty', 1);
    }
    if (personal) {
      // Invité en coop : ses ressources solo sont mises de côté (on utilise celles de l'équipe)
      const slots = [];
      this.inv.s.forEach((st, i) => {
        if (st && ITEMS[st.id].kind === 'res') { slots.push([i, st.id, st.n]); this.inv.s[i] = null; }
      });
      const extra = {};
      for (const k in this.extra) if (ITEMS[k].kind === 'res') { extra[k] = this.extra[k]; delete this.extra[k]; }
      this.soloRes = { slots, extra };
    }
  }

  // ---------- Atelier ----------
  // Raison pour laquelle on ne peut pas fabriquer l'objet (ou null si c'est possible)
  craftBlock(id, game) {
    const it = GEAR[id];
    if (!it || !it.cost) return 'Impossible';
    if (it.slot && this.has(id)) return 'Tu l’as déjà';
    if (it.base && game.base.level < it.base) return `Base niv. ${it.base} requise`;
    if (!game.inventory.bench && !BASIC_CRAFT.includes(id)) return 'À fabriquer à l’établi de la base';
    const inv = game.player.inventory;
    if (Object.keys(it.cost).some((k) => (inv[k] || 0) < it.cost[k])) return 'Pas assez de ressources';
    if (!this.canGive(recipeOutput(id))) return 'Inventaire plein';
    return null;
  }
}
