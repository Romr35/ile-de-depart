// ============================================================
//  PNJ : survivants installés autour de l'île, qui donnent des
//  quêtes récompensées par des ressources.
//
//  Pour ajouter un PNJ : ajoute un objet dans NPCS.
//   - angle / dist : où chercher son campement (autour de la base,
//     angle en radians, distance en cases)
//   - quests : suite de quêtes, faites dans l'ordre. Une quête avec
//     repeat: true peut être refaite à l'infini (mets-la en dernier).
//
//  Objectifs possibles (goal) :
//   { type: 'deliver', res: { wood: 10 } }   apporter des ressources
//   { type: 'harvest', stat: 'trees', count: 5 }  trees/debris/wrecks/ruins/zombies/
//        rocks/ironVeins/silverVeins/goldVeins/bushes/safes (voir OBJ_INFO dans world.js)
//   { type: 'base', level: 3 }                    améliorer la base
//  Récompense (reward) : { wood: 12, scrap: 5 } (toutes les ressources de RESOURCES)
// ============================================================
const NPCS = [
  {
    id: 'marta', name: 'Marta', title: 'la mécano', angle: 0.35, dist: 23,
    colors: { jacket: '#45525e', mask: '#c27a2c', hair: '#9a9590', pants: '#2f3438' },
    hat: '#2c3a4a', marker: '#4da6ff',
    hello: "Un nouveau visage… Si tu sais te servir de tes mains, j'ai du travail pour toi.",
    bye: "Grâce à toi, mon générateur tourne à nouveau. Reviens quand tu veux faire du troc.",
    quests: [
      { title: 'Pièces détachées', goal: { type: 'deliver', res: { scrap: 6 } }, reward: { wood: 14 },
        text: "Mon groupe électrogène est en miettes. Rapporte-moi 6 ferrailles et je te donne du bois sec." },
      { title: 'La casse', goal: { type: 'harvest', stat: 'wrecks', count: 2 }, reward: { scrap: 16 },
        text: "Les épaves de voiture regorgent de pièces. Démonte-en deux, je te paierai en ferraille triée." },
      { title: 'Un vrai toit', goal: { type: 'base', level: 3 }, reward: { wood: 25, scrap: 25 },
        text: "Une cabane, ce n'est pas assez solide contre les tempêtes de cendres. Construis un Refuge." },
      { title: 'Troc : bois contre ferraille', repeat: true,
        goal: { type: 'deliver', res: { wood: 10 } }, reward: { scrap: 7 },
        text: "Il me faut toujours du bois pour la forge. 10 bois contre 7 ferrailles, ça te va ?" },
    ],
  },
  {
    id: 'gaspard', name: 'Gaspard', title: 'le bûcheron', angle: 2.0, dist: 24,
    colors: { jacket: '#7a3b2e', mask: '#3b3a33', hair: '#d8d4cc', pants: '#3d3a30' },
    hat: '#5a4630', marker: '#ffb84d',
    hello: "Ces arbres sont morts, mais leur bois brûle encore. Tu veux m'aider ?",
    bye: "Avec tout ce bois, on tiendra l'hiver. Merci, l'ami.",
    quests: [
      { title: 'Bois de chauffage', goal: { type: 'harvest', stat: 'trees', count: 5 }, reward: { scrap: 8 },
        text: "Mon dos ne me permet plus de couper du bois. Abats 5 arbres morts et je te donnerai de la ferraille." },
      { title: "Réserve pour l'hiver", goal: { type: 'deliver', res: { wood: 20 } }, reward: { scrap: 18 },
        text: "L'hiver nucléaire arrive. Apporte-moi 20 bois pour remplir ma réserve." },
      { title: 'La forêt morte', goal: { type: 'harvest', stat: 'trees', count: 15 }, reward: { wood: 10, scrap: 22 },
        text: "Ces troncs pourris risquent de tomber sur le campement. Abats-en 15 de plus." },
      { title: 'Troc : ferraille contre bois', repeat: true,
        goal: { type: 'deliver', res: { scrap: 8 } }, reward: { wood: 14 },
        text: "Mes outils s'usent vite. 8 ferrailles contre 14 bois bien sec ?" },
    ],
  },
  {
    id: 'lina', name: 'Lina', title: "l'éclaireuse", angle: 3.6, dist: 25,
    colors: { jacket: '#5c5a2e', mask: '#2e4a5c', hair: '#4a2a1a', pants: '#3a3326' },
    hat: null, marker: '#9ff59f',
    hello: "Chut… Je surveille les ruines. Tu tombes bien, j'ai besoin de quelqu'un de discret.",
    bye: "Les ruines sont plus sûres grâce à toi. Je garde un œil sur ta base.",
    quests: [
      { title: 'Fouille', goal: { type: 'harvest', stat: 'debris', count: 4 }, reward: { wood: 12 },
        text: "Fouille 4 tas de débris. On ne sait jamais ce qu'on peut y trouver." },
      { title: 'Murs dangereux', goal: { type: 'harvest', stat: 'ruins', count: 3 }, reward: { scrap: 15 },
        text: "Les vieux murs des maisons menacent de s'écrouler. Abats-en 3 avant qu'ils blessent quelqu'un." },
      { title: 'Barricade', goal: { type: 'deliver', res: { wood: 15, scrap: 15 } }, reward: { wood: 25, scrap: 30 },
        text: "Je monte une barricade près des ruines. Il me faut 15 bois et 15 ferrailles, je te rendrai plus." },
      { title: 'Nettoyage', goal: { type: 'harvest', stat: 'zombies', count: 5 }, reward: { wood: 10, scrap: 20 },
        text: "Des rôdeurs traînent autour du campement. Élimine-en 5, mais garde tes distances : leur morsure peut infecter." },
      { title: 'Ronde de fouille', repeat: true,
        goal: { type: 'harvest', stat: 'debris', count: 5 }, reward: { scrap: 9 },
        text: "Une nouvelle ronde ? Fouille 5 tas de débris et je partage mes trouvailles." },
    ],
  },
  {
    id: 'henri', name: 'Henri', title: 'le docteur', angle: 5.1, dist: 22,
    colors: { jacket: '#c9c4b8', mask: '#6e2f25', hair: '#3a3530', pants: '#45423a' },
    hat: null, marker: '#ff8080',
    hello: "Je soigne qui je peux, avec ce que je trouve. Un coup de main serait le bienvenu.",
    bye: "Ta Forteresse est le meilleur abri de l'île. Je dors enfin tranquille.",
    quests: [
      { title: 'Un abri sûr', goal: { type: 'base', level: 2 }, reward: { scrap: 10 },
        text: "Tu dors à la belle étoile ? Construis au moins une Cabane de tôle, la cendre est toxique." },
      { title: 'Matériel médical', goal: { type: 'deliver', res: { scrap: 12 } }, reward: { wood: 22 },
        text: "Il me faut de la ferraille pour fabriquer des attelles et un stérilisateur. 12 suffiront." },
      { title: 'Avant-poste', goal: { type: 'base', level: 4 }, reward: { wood: 40, scrap: 40 },
        text: "Un avant-poste avec des tours de guet protégerait tout le monde. Je compte sur toi." },
      { title: 'Le Bastion', goal: { type: 'base', level: 5 }, reward: { wood: 60, scrap: 60 },
        text: "Il ne te reste qu'une étape : la Forteresse. Alors l'île aura un vrai refuge." },
      { title: 'Pièces de rechange', repeat: true,
        goal: { type: 'harvest', stat: 'wrecks', count: 1 }, reward: { scrap: 10 },
        text: "Démonte une épave de plus, j'ai toujours besoin de pièces pour mes appareils." },
    ],
  },
  {
    id: 'victor', name: 'Victor', title: 'le marchand', angle: 1.15, dist: 27,
    colors: { jacket: '#6b5530', mask: '#d8b24a', hair: '#1f1b17', pants: '#3a3428' },
    hat: '#2a2522', marker: '#ffd34d',
    hello: "Bienvenue, survivant ! Je troque tout ce qui brille et tout ce qui sert. Tu as de quoi échanger ?",
    bye: "Toujours un plaisir de faire affaire avec toi.",
    quests: [
      { title: 'Échantillons', goal: { type: 'deliver', res: { stone: 8, leaves: 6 } }, reward: { scrap: 15, metal: 3 },
        text: "Apporte-moi 8 pierres et 6 feuilles, que je voie ce que vaut ton coin d'île." },
      { title: 'Le filon', goal: { type: 'harvest', stat: 'ironVeins', count: 3 }, reward: { wood: 10, metal: 6 },
        text: "Il y a du fer dans les gravats, près des montagnes. Exploite 3 filons et je t'en rajoute." },
      { title: 'Argenterie', goal: { type: 'deliver', res: { silver: 4 } }, reward: { scrap: 25, metal: 8 },
        text: "L'argent ne rouille pas. Trouve-m'en 4 : dans les filons clairs, ou les coffres-forts des ruines." },
      { title: 'Fièvre de l’or', goal: { type: 'harvest', stat: 'goldVeins', count: 1 }, reward: { silver: 3, scrap: 20 },
        text: "On raconte qu'il reste de l'or au pied des montagnes. Trouve un filon et rapporte-moi la bonne nouvelle." },
      { title: 'Coffres oubliés', goal: { type: 'harvest', stat: 'safes', count: 2 }, reward: { gold: 2, metal: 6 },
        text: "Les anciens cachaient leurs trésors dans des coffres-forts, au milieu de leurs maisons. Force-en 2." },
      { title: 'Commerce : l’or', repeat: true,
        goal: { type: 'deliver', res: { gold: 2 } }, reward: { wood: 30, scrap: 30, metal: 8 },
        text: "Mon offre tient toujours : 2 pièces d'or contre une belle caisse de matériaux." },
    ],
  },
];

const NPC_BY_ID = Object.fromEntries(NPCS.map((n) => [n.id, n]));

// Cherche un endroit dégagé pour chaque campement et l'aplanit.
// Toujours le même résultat pour une même île (important pour la coop).
function placeNpcs(world) {
  const cx = world.w / 2, cy = world.h / 2;
  const spots = [];
  const ok = (tx, ty) => {
    for (const s of spots) if (Math.hypot(s.tx - tx, s.ty - ty) < 12) return false;
    if (Math.hypot(tx - cx, ty - cy) < 12) return false; // loin de la base
    for (let y = ty - 3; y <= ty + 3; y++) {
      for (let x = tx - 3; x <= tx + 3; x++) {
        if (!world.inBounds(x, y)) return false;
        const t = world.tiles[world.idx(x, y)];
        if (TILE_INFO[t].solid || t === TILE.SAND || world.elev[world.idx(x, y)] > 0.66) return false;
      }
    }
    return true;
  };

  for (const npc of NPCS) {
    let spot = null;
    search:
    for (let r = npc.dist; r < npc.dist + 30; r++) {
      for (let da = 0; da <= 1.2; da += 0.1) {
        for (const s of da ? [1, -1] : [1]) {
          const a = npc.angle + da * s;
          const tx = Math.round(cx + Math.cos(a) * r);
          const ty = Math.round(cy + Math.sin(a) * r * 0.75); // l'île est plus large que haute
          if (ok(tx, ty)) { spot = { tx, ty }; break search; }
        }
      }
    }
    if (!spot) spot = { tx: Math.round(cx + 5 + spots.length * 3), ty: Math.round(cy + 7) }; // secours
    spots.push(spot);
    world.clearArea(spot.tx, spot.ty, 2);
  }
  return spots;
}

// Un PNJ dans le monde : modèle 3D, campement, marqueur de quête.
class Npc {
  constructor(data, spot, world) {
    const T = CONFIG.TILE;
    this.data = data;
    this.id = data.id;
    this.x = (spot.tx + 0.5) * T;
    this.y = (spot.ty + 0.5) * T;
    world.colliders.push({ x: this.x - 9, y: this.y - 9, w: 18, h: 18 });

    this.group = new THREE.Group();
    this.group.position.set(this.x / T, world.heightAt(this.x, this.y), this.y / T);

    // Survivant (même modèle que le joueur, autres couleurs)
    this.figure = new Player(this.x, this.y, data.colors);
    this.model = this.figure.model;
    if (data.hat && this.figure.hatNode !== this.figure.body && Models.has('hat_wide')) {
      // Chapeau Blender posé au sommet de la tête (chapeau large ou casquette selon le PNJ)
      const hat = Models.recolor(Models.clone(data.id.length % 2 ? 'cap' : 'hat_wide'), { hat: data.hat });
      this.figure.hatNode.add(hat);
    } else if (data.hat) {
      this.figure.body.add(box(0.44, 0.04, 0.44, data.hat, 0, 1.19, 0));
      this.figure.body.add(box(0.3, 0.13, 0.3, data.hat, 0, 1.27, 0));
    }
    this.group.add(this.model);
    // Regarde vers le centre de l'île au repos
    this.baseYaw = Math.atan2(world.w / 2 * T - this.x, world.h / 2 * T - this.y);
    this.model.rotation.y = this.baseYaw;

    this.buildCamp(world);

    // Marqueur au-dessus de la tête (losange qui tourne)
    this.marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.17).scale(1, 1.5, 1),
      new THREE.MeshBasicMaterial({ color: '#ffd34d' }),
    );
    this.group.add(this.marker);

    // Nom au-dessus de la tête (HTML)
    this.tag = document.createElement('div');
    this.tag.className = 'npc-tag hidden';
    this.tag.innerHTML = `${data.name} <small>${data.title}</small>`;
    this.tag.style.borderColor = data.marker;
    document.getElementById('nametags').appendChild(this.tag);
  }

  buildCamp(world) {
    const C = BASE_COLORS;
    const camp = new THREE.Group();
    camp.rotation.y = this.baseYaw + Math.PI; // le campement est derrière le PNJ
    const glb = Models.has('camp');
    if (glb) {
      // Campement Blender (bâche, caisse, sac, baril) ; la bâche prend la couleur du PNJ
      camp.add(Models.recolor(Models.clone('camp'), { tarp: this.data.colors.jacket }));
    } else {
      for (const x of [-0.6, 0.6]) camp.add(box(0.06, 0.9, 0.06, C.wood, x, 0.45, 1.3));
      const tarp = box(1.4, 0.04, 1.0, this.data.colors.jacket, 0, 0.6, 0.95);
      tarp.rotation.x = -0.5;
      camp.add(tarp);
      camp.add(box(0.45, 0.3, 0.35, C.wood, -0.9, 0.15, 0.6));      // caisse
      camp.add(box(0.35, 0.25, 0.3, '#5a4a36', -0.85, 0.42, 0.62)); // sac
    }
    // Baril de feu (la flamme reste animée ici)
    const fire = new THREE.Group();
    fire.position.set(1.0, 0, 0.3);
    if (!glb) fire.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.55, 10), mat(C.rust), 0, 0.27, 0));
    this.flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.4, 6).translate(0, 0.2, 0),
      new THREE.MeshBasicMaterial({ color: '#ff8a2a' }),
    );
    this.flame.position.y = 0.55;
    fire.add(this.flame);
    camp.add(fire);
    this.group.add(camp);
  }

  // status : 'available' | 'active' | 'ready' | 'done'
  update(dt, time, game, status) {
    const p = game.player;
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    const T = CONFIG.TILE;

    // Se tourne vers le joueur quand il approche
    let yaw = this.baseYaw + Math.sin(time * 0.25 + this.x) * 0.5;
    if (d < T * 4) yaw = Math.atan2(p.x - this.x, p.y - this.y);
    this.model.rotation.y = angleLerp(this.model.rotation.y, yaw, 1 - Math.exp(-4 * dt));
    this.figure.body.position.y = Math.sin(time * 2 + this.y) * 0.012; // respiration

    this.flame.scale.set(1, 1 + Math.sin(time * 19 + this.x) * 0.12, 1);

    // Marqueur : jaune = nouvelle quête, vert = à rendre, gris = en cours
    this.marker.visible = status !== 'done';
    const colors = { available: '#ffd34d', ready: '#6dff7a', active: '#b8bec6' };
    this.marker.material.color.set(colors[status] || '#ffd34d');
    const s = status === 'active' ? 0.6 : 1;
    this.marker.scale.setScalar(s);
    this.marker.position.y = 1.75 + Math.sin(time * 3) * 0.08;
    this.marker.rotation.y += dt * 2;

    // Nom (seulement de près)
    const v = this.group.position.clone();
    v.y += 2.15;
    v.project(game.rig.camera);
    const visible = game.state === 'playing' && v.z < 1 && d < T * 14;
    this.tag.classList.toggle('hidden', !visible);
    if (visible) {
      this.tag.style.left = ((v.x + 1) / 2) * window.innerWidth + 'px';
      this.tag.style.top = ((1 - v.y) / 2) * window.innerHeight + 'px';
    }
  }
}
