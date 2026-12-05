# Mon jeu — Île de départ (3D)

Jeu de survie, d'exploration et de récolte en 3D, fait avec **Unreal Engine 5.8** (C++).
Le projet Unreal est dans [`unreal/`](unreal/README.md) : installation, compilation, tests.

**La version JavaScript (Three.js) a été supprimée le 5 décembre 2026** (dossier `js/` et
`index.html`). Elle reste dans l'historique Git : dernier état complet au commit `230fc3a`
(`git switch --detach 230fc3a` pour la retrouver).

La suite de ce README décrit le jeu **tel qu'il était dans la version JavaScript** : c'est la
référence pour le portage vers Unreal. Les noms de fichiers `js/…` qui y apparaissent
renvoient à ce commit.

## Commandes

| Action | Touche |
|---|---|
| Se déplacer | ZQSD / WASD / Flèches (relatif à la caméra) |
| Récolter (arbre, rocher) / Améliorer la base | E ou Espace (maintenir) |
| Frapper un zombie (arme de corps à corps) | E ou Espace (maintenir) |
| Tirer sur le zombie le plus proche (arme à feu) | F (maintenir) |
| Parler à un survivant / Accepter ou rendre une quête | E |
| Chasser un animal (cerf, sanglier, lapin) | E ou Espace (maintenir) |
| Pêcher au bord de l'eau (canne en main) / Ferrer quand ça mord | E |
| Prendre le bateau (au ponton ⛵) : voyage rapide | E |
| Entrer dans la base (devant la porte) / Utiliser un meuble / Sortir | E |
| Inventaire / Atelier | I |
| Ouvrir un coffre | E (devant) |
| Choisir l'objet en main (barre d'objets) | 1 à 9 / Molette |
| Utiliser l'objet en main (manger, se soigner, poser un coffre, porter une tenue) | R / Clic droit |
| Vue à la 1re personne / 3e personne | V (ou F5, ou dans les options) |
| Tourner la caméra | Clic + glisser |
| Zoom | Ctrl + Molette (ou Molette si l'option « Molette : changer d'objet » est décochée) |
| Mini-carte | M |
| Aide | H |
| Pause / Menu | Échap |

La partie est sauvegardée automatiquement dans `%APPDATA%/Ile de depart/saves/`.

## Personnage et mode développeur

Au premier lancement, l'écran **Ton personnage** demande un **pseudo** (3 à 16 caractères ;
lettres, chiffres, espaces, `_` et `-`). On le change ensuite avec le bouton **Personnage**
de l'écran titre. C'est le nom affiché en coop. Réglages : `js/profile.js`.

Les pseudos **`Rom_Dev`** et **`Chris_Dev`** (`DEV_NAMES`) activent le **mode développeur**
(`js/dev.js`) :
- ressources toujours à **1 000 000** (rangées dans la réserve pour laisser les cases libres) ;
- **clic sur la mini-carte** : téléportation (dehors et dans la base) ;
- **F2** : panneau d'outils : invincible, vitesse ×3, traverser les murs, récolte en un coup,
  infos (images/s, position, zone, zombies), soigner, tous les objets, vider le sac,
  métiers au niveau max, niveau de la base (1 à 5), tuer les zombies, retour à la base,
  voyage vers n'importe quelle région ;
- **sauvegarde à part** (`mon-jeu-save-v1-dev`) : la vraie partie n'est jamais touchée,
  et aucun succès Steam n'est débloqué. Changer de pseudo dev ↔ normal recharge le jeu
  sur l'autre sauvegarde.
- En coop, les actions sur le monde (base, zombies, voyages) sont réservées à l'hôte.

## Ce qu'il y a déjà

- **Map moyenne en 3D** : île de 160 × 120 cases avec relief (plages, prairies, forêts, collines rocheuses, montagnes enneigées), eau animée.
- **Modèles 3D et textures faits avec Blender** (en ligne de commande, voir plus bas) :
  le soldat du joueur (généré par l'IA Hunyuan3D-2 : cagoule, gilet porte-plaques, camouflage
  urbain, brassard à la couleur du joueur en coop, habillé sur un squelette avec genoux, coudes,
  buste et tête : course, repos qui respire, coup de hache et visée animés en douceur), survivants,
  zombies réalistes (17 modèles faits depuis un humain MPFB de `blender/sources/humain_mpfb.blend`
  par `blender/zombie_mpfb.py` : dos voûté, yeux laiteux, peau morte avec veines, bleus et morsures
  peints par Cycles (couleur avec l'ombre des creux, relief en normal map, brillance en roughness map :
  pores, rides, peau qui pèle, lividités, ventre verdâtre, coulures de sang, griffures ; tissu avec
  trame, plis et usure), vêtements déchirés et tachés de sang, habillés sur legL/legR/body/armL/armR ;
  un modèle par type — coureur maigre, gonflé au gros ventre, hurleur bouche ouverte, policier et
  soldat casqués avec gilet pare-balles — et par ancienne vie : facteur et sa sacoche, médecin en
  blouse, cuisinier en tablier, ouvrier en gilet orange et casque de chantier, bûcheron en chemise à
  carreaux et bonnet ; l'ancienne vie dépend du numéro du zombie, pareil en coop), animaux, arbres, rochers, épaves, base, meubles, armes, ponton…
  et les textures du sol. Personnage animé (marche, coup de hache), avec collisions.
- **Monde post-apocalyptique** : terre morte, eau toxique, ciel orangé, brume et cendres qui tombent (réglages dans `js/atmosphere.js`).
- **7 ressources** (réglages : `RESOURCES` et `OBJ_INFO` dans `js/world.js`) :

  | Ressource | Où la trouver |
  |---|---|
  | 🪵 Bois | arbres morts |
  | 🔩 Ferraille | tas de débris, épaves de voitures, murs en ruine |
  | 🪨 Pierre | rochers (gravats, terre morte), et parfois dans les murs en ruine |
  | ⛓️ Métal | filons de fer (gravats), et parfois dans les épaves |
  | 🍃 Feuilles | buissons, les derniers près de l'eau et dans les forêts |
  | 🥈 Argent | filons d'argent (gravats), coffres-forts des maisons en ruine |
  | 🪙 Or | filons d'or (rares, au pied des montagnes), coffres-forts |
  | 🥩 Viande / 🟫 Cuir | animaux chassés (cerfs, sangliers, lapins) |
  | 🐟 Poisson | pêche au bord de l'eau |

  Elles servent à améliorer la base (Refuge, Avant-poste et Forteresse demandent pierre,
  métal et or), à fabriquer à l'atelier (pioche, foreuse, lame d'argent, armes,
  cataplasme de feuilles qui soigne 250 PV, antidote contre l'infection…), et à faire du
  troc avec **Victor le marchand**.
- **Vue à la 1re personne** (`js/firstperson.js`, touche **V**) : caméra dans la tête, souris
  capturée (clic dans le jeu ; Échap la libère et met en pause), **clic gauche = E**, viseur au
  centre : on récolte, frappe, chasse et tire sur ce qu'on regarde. L'objet en main est dessiné en
  bas à droite (balancement, coup, recul). Le choix est gardé dans les options.
- **Emplacement de la base** (`js/basepick.js`) : en nouvelle partie, vue de haut sur l'île ;
  on clique où poser sa base (zone verte = possible, rouge = trop près de l'eau, d'un
  campement, du bord ou trop de montagne), puis **Construire ici** (ou Entrée). La zone est
  dégagée et le ponton du bateau est placé au plus près. Les parties d'avant la 0.11 gardent
  leur base au centre. En coop, les invités reçoivent l'emplacement de l'hôte.
- **Base** (5 niveaux) : Abri de fortune → Cabane de tôle → Refuge → Avant-poste → Forteresse (avec projecteur). Chaque niveau rend la récolte plus forte et le joueur plus rapide.
- **Intérieur de la base** (à partir de la Cabane de tôle) : **E** devant la porte fait
  entrer dans une **map à part**, avec son propre plan pour chaque niveau (de 1 pièce à
  la Forteresse avec dortoirs, infirmerie et potager). Les murs côté caméra se baissent
  pour voir dedans. Meubles utilisables avec **E** :

  | Meuble | Effet |
  |---|---|
  | 🛏️ Lit | Dormir : PV au maximum (l'infection reste) |
  | 💉 Lit d'infirmerie (Forteresse) | Soigne tout, infection comprise |
  | 🛠️ Établi | Ouvre l'atelier (comme la touche I) |
  | 📐 Table des plans | Améliore la base sans sortir (le plan s'agrandit aussitôt) |
  | 📻 Radio | Messages des autres survivants, avec des astuces |
  | 🚪 Porte | Ressortir sur l'île |

  À partir du Refuge, un râtelier affiche les armes qu'on a fabriquées. Dedans, pas de zombies et les
  PV remontent. En coop, chacun entre et sort quand il veut. Les plans se dessinent en
  texte dans `INTERIOR_PLANS` (`js/interior.js`) : `#` mur, `o` fenêtre, `D` porte,
  `b` lit, `w` établi, `p` table des plans, `r` radio…
- Ombres dynamiques, caméra orbitale, mini-carte, particules, sauvegarde auto.
- **Écran titre, pause, options** (volumes, ombres, plein écran, sensibilité caméra).
- **Logo et icône** dans `assets/` : l'emblème (`icon.svg`, une île au crépuscule avec
  sa cabane de tôle) et le logo complet (`logo.svg`, l'emblème sur une plaque rivetée).
  `logo.png` (écran titre), `icon.png` et `icon.ico` sont les versions images des SVG.
  Le script qui les refaisait (`npm run logo`) a été retiré avec Node.js : après avoir
  modifié un SVG, il faut les réexporter à la main.
- **Sons et musique** générés par le code.
- **5 survivants (PNJ)** installés dans des campements autour de l'île : Marta la mécano,
  Gaspard le bûcheron, Lina l'éclaireuse, Henri le docteur et Victor le marchand. Ils donnent des **quêtes**
  (apporter des ressources, abattre/fouiller des objets, améliorer la base) récompensées par
  des ressources, puis une quête répétable (troc ou mission). Marqueur jaune = nouvelle quête,
  vert = quête à rendre (aussi sur la mini-carte).
- **Inventaire en cases, façon Minecraft** (touche **I**, voir `js/gear.js` et `js/inventory.js`) :
  - **36 cases** : un sac de 27 cases + une **barre d'objets** de 9 cases en bas de l'écran.
    Les objets **s'empilent** (ressources et munitions par 64, nourriture et coffres par 16,
    outils, armes et tenues à l'unité).
  - **Objet en main** : touches **1 à 9** ou **molette**. Il faut le **bon outil en main**
    pour récolter (`TOOL_FOR` dans `js/gear.js`) : le **bois** (arbres, sapins, troncs,
    barricades) à la **hache** (ou tronçonneuse), les **minéraux** (rochers, gros rochers,
    filons) à la **pioche** (ou foreuse), la **ferraille** (voitures, épaves, débris, ruines,
    bennes, coffres-forts) au **pied-de-biche** (ou masse). Buissons et roseaux se récoltent
    avec n'importe quoi. On commence avec une hache et un pied-de-biche rouillés.
  - **Paliers d'outils** (`tier` dans `GEAR`, `HARVEST_TIER` dans `js/gear.js`) : chaque outil
    a un palier, et les ressources rares demandent un palier plus haut. Pioche : bois (pierre)
    → pierre (**cuivre**) → cuivre (fer) → fer (argent) → argent (or) → foreuse. Hache : sapins et
    troncs au palier 2. Pied-de-biche : bennes au palier 2, coffres-forts à la masse (palier 3).
    Canne en cuivre / en argent : caisses et trésors repêchés. Le palier s'affiche à l'atelier.
  - **Personnage** (inventaire, colonne de gauche) : mannequin avec 9 emplacements (tête,
    torse, jambes, chaussures, gants, bague, sac, arme principale, arme secondaire). La tenue
    donne des **statistiques** (`STATS` dans `js/gear.js` : attaque, défense, vitesse, agilité,
    résistance, force). Pour l'instant seule la défense agit (−3 % de dégâts par point).
    Les armes équipées servent quand on n'en tient pas en main.
  - **Talents** (inventaire, onglet ⭐ Talents, voir `js/jobs.js`) : 6 métiers (bûcheron,
    mineur, récupérateur, chasseur, pêcheur, combattant) avec chacun sa barre d'XP et son arbre
    de 3 talents (1 point par niveau de métier). L'**XP générale** monte à chaque action
    (récolte, chasse, pêche, zombies, fabrication) et donne des points pour 7 talents généraux
    (statistiques, vitesse de marche, chance).
  - **Butins rares** (`LOOT` dans `js/gear.js`) : un par métier, demandés (avec les ressources)
    par les outils et l'équipement à partir du palier 2 : **sève** 🍯 (arbres), **pierre à
    aiguiser** 🔷 (rochers, filons), **graisse** 🧈 (animaux), **dents** 🦷 (zombies), **plaques
    renforcées** 🔰 (épaves, voitures, bennes, coffres-forts). Zombies et animaux en donnent plus
    souvent. Victor le marchand les vend, très cher (40 ferraille + 8 métal pièce). Les outils ne donnent leur bonus que tenus en main, l'arme
    de corps à corps aussi. L'arme à feu (F) prend celle en main, sinon la première de la barre.
  - **3 cases de tenue** (gants, bottes, sac), toujours actives.
  - Souris : clic = prendre / poser / échanger, clic droit = la moitié / un seul,
    Maj + clic = ranger de l'autre côté, 1-9 sur une case = l'envoyer dans la barre,
    poubelle pour détruire une pile.
  - **Usure** (`DURABILITY` dans `js/gear.js`) : outils, cannes à pêche et armes ont une barre
    de vie (50 utilisations pour les rouillés, 80 à 800 selon le palier, 50 à 250 pour les cannes,
    60 à 300 coups pour le corps à corps, 80 à 350 tirs pour les armes à feu). Chaque coup sur
    un objet qui demande l'outil en use 1, chaque prise, chaque coup d'arme et chaque tir aussi. Prévenu à 15 %,
    puis l'objet casse : il faut le refabriquer.
  - **Fabrication** : avec I, seulement l'essentiel (`BASIC_CRAFT` dans `js/gear.js` : hache et
    pied-de-biche rouillés, pioche en bois, couteau, canne à pêche, cataplasme). Tout le reste
    (outils, armes, tenue, nourriture, munitions, coffres, défenses) se fabrique à l'**établi** de
    la base (E devant). Ce qui est fabriqué arrive
    dans l'inventaire (outils et armes dans la barre d'objets si elle a de la place).
  - **Nourriture** (viande et poisson grillés, ragoût, cataplasme, antidote) : à garder dans
    la barre et à manger avec **R** ou **clic droit**.
  - **Sac plein** : en solo, on ne peut plus récolter tant qu'il n'y a pas de place.
    Ce qui arrive quand même (quête, zombie, pêche) va dans la **réserve**, à reprendre
    depuis l'inventaire.
- **Coffres** (`js/chests.js`) : fabriqués à l'atelier (12 bois, 2 ferrailles), posés devant
  soi avec **R** ou **clic droit** (dehors, dans les autres régions ou dans la base), ouverts
  avec **E** : 27 cases. Un coffre vide se ramasse depuis sa fenêtre. Une ancienne
  sauvegarde garde 2 piles de chaque ressource sur soi et range le surplus dans des coffres
  devant la base.
- **Zombies** (18 en même temps) qui errent sur l'île et poursuivent les joueurs proches.
  Le joueur a **1000 PV** ; chaque coup de zombie enlève **1 PV** avec **0,1 %** de chance
  d'**infection** (−1 PV toutes les 3 s jusqu'à ce qu'**Henri le docteur** te soigne,
  gratuitement). La base et les campements sont des zones sûres ; la base régénère les PV.
  À 0 PV, on se réveille à la base (au ponton dans les autres régions). On tue les zombies avec E (ils lâchent de la ferraille).
  Tous les réglages (`ZOMBIE`, `HEALTH`) sont en haut de `js/zombies.js`.
  **Intelligence** (`Horde.think`, calculée par l'hôte) : ils voient dans un cône devant eux, et pas à
  travers les ruines, voitures ou rochers (les arbres cachent un peu) ; de dos, ils t'entendent seulement
  si tu marches tout près. Forêt, nuit, brouillard et rester immobile les gênent. Ils mettent un instant
  à te repérer (« ? » au-dessus de la tête), puis foncent (« ! ») et préviennent leurs voisins. S'ils te
  perdent de vue, ils vont là où tu allais puis fouillent autour. Ils contournent les obstacles (chemin A*
  sur les cases) et ne tapent dans une barricade que si le détour est trop long. À plusieurs, ils
  t'encerclent ; les coureurs foncent droit sur toi. Touchés, ils savent d'où vient le coup.
- **Armes** (à fabriquer à l'atelier, touche I) :
  - corps à corps (touche E) : couteau, tuyau en fer, batte cloutée, machette ;
  - armes à feu (touche F, visée automatique sur le zombie le plus proche à portée) :
    pistolet, fusil à pompe (touche 3 zombies groupés), carabine (longue portée) ;
  - **munitions** (objet 🔹 qui s'empile) : 10 balles pour 4 ferrailles à l'atelier, et parfois
    1 à 3 balles sur les zombies tués. Réglages des armes dans `GEAR` (`js/gear.js`).
- **4 métiers** qui montent tout seuls (niveau 1 à 10, visibles dans l'inventaire, touche I).
  Réglages : `JOBS` et `JOB_XP` dans `js/jobs.js`.

  | Métier | On gagne de l'XP en… | Bonus par niveau |
  |---|---|---|
  | 🏹 Chasseur | chassant cerfs, sangliers, lapins | dégâts sur les animaux, plus de viande et de cuir |
  | ⛏️ Mineur | cassant rochers, blocs et filons | chance de minerai en plus |
  | 🎣 Pêcheur | pêchant | ça mord plus vite, chance de 2 poissons |
  | 🧟 Tueur de zombies | tuant des zombies | dégâts sur les zombies, munitions en plus |
- **Pêche** : prends une canne en main (barre d'objets), va au bord de l'eau, **E** pour lancer, puis
  **E** dès que le bouchon plonge. Réglages : `FISHING` dans `js/fishing.js`.
- **Chasse** : cerfs, sangliers et lapins se promènent et s'enfuient quand on approche. Réglages : `ANIMALS` dans `js/animals.js`.
- **4 régions et voyage rapide en bateau** : un ponton ⛵ au bord de chaque map. **E** au
  ponton ouvre la carte des voyages. Chaque région se débloque avec le niveau de la base :

  | Région | Débloquée au niveau | Ce qu'on y trouve |
  |---|---|---|
  | 🏝️ Île de départ | — | la base, les survivants |
  | 🌲 Bois du Nord | 2 | grandes forêts de pins, beaucoup de gibier, peu de zombies |
  | ⛏️ La Carrière | 3 | entrées de mine, gros blocs, filons de fer, d'argent et d'or |
  | 🏙️ Ville morte | 4 | rues de nuit, voitures, bennes, coffres-forts, beaucoup de zombies |

  Chaque région garde ce qu'on y a récolté (sauvegardé). Hors de l'île, le ponton est la
  zone sûre et l'endroit où l'on se réveille. Réglages et génération des maps :
  `REGIONS` dans `js/regions.js`.
- **28 succès**, reliés à Steam dans la version PC.
- **Coop jusqu'à 4 joueurs** (version PC uniquement), voir ci-dessous.

## Jouer en coop

Un joueur **héberge** sa partie, les autres la **rejoignent**. Tout le monde joue dans le
monde de l'hôte : la base et l'inventaire sont partagés, chacun a sa couleur et son nom.

- **Héberger** : écran titre → *Coop* → *Héberger ma partie* (ou *Ouvrir ma partie en coop*
  dans le menu pause). L'adresse IP à donner s'affiche dans le menu pause (Échap).
- **Rejoindre en réseau local** : *Coop* → tape l'adresse IP de l'hôte → *Rejoindre*.
  La première fois, Windows demande d'autoriser le jeu dans le pare-feu chez l'hôte :
  il faut accepter (réseaux privés).
- **Avec Steam** : l'hôte clique sur *Inviter des amis (Steam)* dans le menu pause.
  L'ami accepte l'invitation dans Steam et arrive directement dans la partie (pas besoin
  d'IP ni d'ouvrir de port).
- Par Internet sans Steam, l'hôte doit ouvrir le **port TCP 47800** sur sa box.

C'est l'hôte qui choisit où va le bateau : quand il voyage, toute l'équipe le suit (un invité
peut aussi demander un voyage au ponton). Les animaux ne sont pas synchronisés : chacun
voit les siens, mais la viande, le cuir et le poisson vont dans l'inventaire commun.

Les **ressources** sont celles de l'équipe : chaque joueur les voit rangées dans ses propres
cases (ce qui ne rentre pas reste dans sa réserve). Les **objets** (outils, armes, tenue,
nourriture, munitions) sont personnels. Les **coffres** sont ceux du monde de l'hôte : tout
le monde peut y ranger et y prendre (ressources mises dans un coffre = retirées du stock
d'équipe).

Seul l'hôte sauvegarde le monde. Un invité garde ses statistiques et ses succès, mais sa
propre partie solo n'est pas modifiée. Si l'hôte ferme la partie, les invités reviennent
à l'écran titre.

## Organisation de l'ancien code JavaScript (`js/`, supprimé — commit `230fc3a`)

Pour le code Unreal, voir le tableau de [`unreal/README.md`](unreal/README.md).

La **logique** (déplacements, collisions, inventaire) se faisait sur une grille vue de dessus,
en "pixels" (1 case = `CONFIG.TILE`). La **3D** comptait en cases (1 case = 1 unité).

| Fichier | Rôle |
|---|---|
| `config.js` | **Tous les réglages** : version, taille de la map, graine, vitesse, caméra, ombres… |
| `utils.js` | Outils : aléatoire, bruit, et raccourcis 3D (`box`, `mesh`, `mat`). |
| `platform.js` | Stockage (sauvegardes et options dans le `localStorage` du navigateur), succès (plus envoyés à Steam), plein écran, quitter. |
| `settings.js` | Options du joueur. |
| `audio.js` | Sons et musique générés. |
| `achievements.js` | Liste des succès et conditions. |
| `menu.js` | Écran titre, pause, options. |
| `input.js` | Clavier + souris. |
| `world.js` | Logique du monde : types de cases (`TILE_INFO`), objets (`OBJ_INFO`), ressources (`RESOURCES`), génération, relief (`heightAt`), collisions. |
| `models.js` | Charge les modèles 3D (`assets/models/*.glb`) et les textures (`assets/textures/`) faits avec Blender, et les recolore. |
| `regions.js` | **Les autres maps** (`REGIONS` : taille, zombies, animaux, ambiance, génération), le ponton et l'écran de voyage. |
| `terrain.js` | Rendu 3D d'une map : terrain texturé, eau, objets (arbres, rochers, voitures…), ponton. |
| `player.js` | Joueur : déplacement, inventaire, modèle 3D et animations. |
| `base.js` | Niveaux de la base (`BASE_LEVELS`), coûts, bonus et modèle 3D de chaque niveau. |
| `interior.js` | **Intérieur de la base** : plans de chaque niveau (`INTERIOR_PLANS`), meubles (`FURNITURE`) et leurs modèles 3D, messages de la radio. C'est une map à part, rangée loin de l'île. |
| `camera.js` | Caméra qui tourne autour du joueur. |
| `effects.js` | Particules 3D et textes flottants. |
| `save.js` | Sauvegarde / chargement. |
| `ui.js` | Interface HTML : inventaire, consignes, messages, mini-carte. |
| `npcs.js` | **Les PNJ et leurs quêtes** (textes, objectifs, récompenses), placement des campements, modèle 3D. |
| `quests.js` | Avancement des quêtes (sauvegardé, partagé en coop) et fenêtre de discussion. |
| `gear.js` | **Objets et inventaire** : recettes de l'atelier (`GEAR` : coûts, bonus, dégâts, portée), `ITEMS` (piles max), cases (`Slots`) et inventaire du joueur (`Gear` : barre d'objets, tenue, réserve). |
| `inventory.js` | Écran d'inventaire façon Minecraft (clics, Maj + clic, 1-9, poubelle, coffre ouvert) et barre d'objets à l'écran. |
| `chests.js` | **Coffres** posés dans le monde (`CHEST`), collisions, sauvegarde et coop. |
| `builds.js` | **Défenses** posées dehors (`BUILD_TYPES`, `BUILD`) : barricades qui s’usent et se réparent, fosses à pieux, fils à canettes, barils explosifs ; coop (`bplace`, `buse`, `build`, `buildRm`). Les assauts de la base sont dans `zombies.js` (`ZOMBIE.siege`). |
| `truck.js` | **Base mobile** (`TRUCK`) : épave près de la base à réparer, conduite (E, ZQSD), écrase les zombies, suit l’équipe en bateau ; améliorations (U) : coffre de bord (C, un coffre de zone `truck`), couchette (B), blindage. Coop : `truck`, `truckUp`. |
| `weather.js` | **Météo** (`WEATHER`) : brouillard, pluie, neige ; `game.noiseMul`, `sightMul`, `rainMul` ; traces de pas que les zombies suivent. |
| `places.js` | **Lieux spéciaux** (`PLACES`, `PLACE_REGIONS`) : hôpital, commissariat, supermarché ; meubles à fouiller, gardiens (`z.home`). |
| `survivors.js` | **Survivants à recruter** (`CREW`) : mécanicien, médecin, cuisinier ; nourriture quotidienne, moral, départs, bonus de l'équipe. |
| `factions.js` | **Factions** (`FACTIONS`, `FACTION`) : pillards, secte, militaires ; émissaires, réputation, rivalités, raids, mission militaire. |
| `choice.js` | **Fenêtre de choix** (`Choice`) : options numérotées avec coût, touches 1 à 4, Échap. |
| `dilemmas.js` | **Dilemmes moraux** (`DILEMMA`) : blessé peut-être infecté, famille affamée, prisonnier, sac d’un mort, équipier mordu ; karma (`stats.karma`). |
| `evac.js` | **Évacuation** (`EVAC`) : annonce radio, aire « H », hélicoptère qui se pose 2 min (bruit), fin de partie. |
| `heritage.js` | **Mort permanente avec héritage** (`HERITAGE`) : relève par un équipier, ancien perso zombie (×3 PV) qui garde 30 % des ressources. |
| `dog.js` | **Chien compagnon** (`DOG`) : chien errant à apprivoiser (1 viande), te suit partout, grogne quand un zombie approche (direction, distance). |
| `shared.js` | **Coop des nouveautés** (`Shared`) : l’hôte envoie l’état partagé (équipe, émissaire, chien, évacuation…) ; les invités recrutent, parlent aux factions, apprivoisent via l’hôte. |
| `jobs.js` | **Métiers** (`JOBS`, `JOB_XP` : XP, niveaux et bonus). |
| `profile.js` | **Personnage** du joueur (pseudo) et pseudos du mode dev (`DEV_NAMES`). |
| `dev.js` | **Mode développeur** : ressources, téléportation sur la mini-carte, panneau F2. |
| `firstperson.js` | **Vue à la 1re personne** : caméra, souris capturée, cible au centre de l'écran (`pick`), objet en main. |
| `basepick.js` | **Choix de l'emplacement de la base** en début de partie (règles dans `baseSpotProblem`). |
| `fishing.js` | **Pêche** (`FISHING` : portée, attente, temps pour ferrer). |
| `animals.js` | **Animaux à chasser** (`ANIMALS` : PV, vitesse, viande, cuir) et leur troupeau par région ; animaux infectés (`ANIMAL_INFECT`) qui chargent et mordent. |
| `zombies.js` | **Zombies et santé du joueur** (`ZOMBIE`, `HEALTH` : nombre, vitesse, dégâts, infection…). En coop, l'hôte fait bouger les zombies. |
| `net.js` | Coop : messages échangés entre l'hôte et les invités, autres joueurs (modèle, nom, mini-carte). |
| `main.js` | La classe `Game` : scène, lumières, états (titre / jeu / pause), boucle de jeu. |

La version PC (`electron/` : fenêtre, fichiers de sauvegarde, Steam, connexions de la coop
en TCP et P2P Steam) a été retirée avec Node.js. Les sauvegardes passent maintenant par le
navigateur (`platform.js`) ; la coop est désactivée (`NET_OFFLINE` dans `net.js` : « Héberger »
et « Rejoindre » affichent que la coop n'est pas disponible) et les succès ne vont plus à Steam.

## Modèles 3D et textures (Blender)

Tous les modèles et les textures sont fabriqués par des scripts Python lancés dans
**Blender en ligne de commande** (aucune image ni modèle téléchargé). Depuis le dossier du
projet, en adaptant le chemin de Blender :

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P blender/build.py
```

Dans la suite, « `blender … -P script.py -- arguments` » veut dire cette même commande, avec
le script et les arguments indiqués après `--`.

- `blender/build.py` : point d'entrée (`-P blender/build.py -- textures` ou
  `-P blender/build.py -- models tree rock` pour ne refaire que certains éléments).
- `blender/textures.py` : textures simples (cendre, herbe morte, gravier, roche, neige,
  boue, asphalte, béton…), écrites dans `assets/textures/`.
- **Arbres morts** (`dead_tree_skeleton` dans `blender/m_world.py`) : un squelette qui pousse
  (tronc tordu, branches sur 3 niveaux dont certaines cassées, racines), habillé d'écorce (~1 600 triangles).
- `blender/m_polyhaven.py` : modèles **Poly Haven** (CC0, https://polyhaven.com) allégés pour le jeu :
  tronc couché (`dead_tree_trunk_02`, 1 400 triangles) et buisson sec (`wild_rooibos_bush`, 2 600),
  avec leurs textures (`ph_*.png` : couleur, relief, rugosité). Sources à télécharger à la main
  sur polyhaven.com (`dead_tree_trunk_02`, `wild_rooibos_bush`) dans `blender/sources/polyhaven/`
  (pas dans Git) : le script qui le faisait (`scripts/polyhaven.cjs`) a été retiré avec Node.js.
  Sans ces sources, les modèles faits à la main sont gardés. Le petit pin Poly Haven a été
  essayé mais, allégé, il perd ses aiguilles : le sapin reste celui de `m_maps.py`.
- `blender/icons.py` (`blender … -P blender/icons.py`, ou `-- wood gold` pour certaines) : **icônes des ressources**.
  Un petit modèle 3D texturé par ressource (bûches, minerai, lingots, pièces, viande...), rendu avec
  Cycles sur fond transparent vers `assets/icons/<ressource>.png`. Le jeu les affiche dans le HUD et
  l'inventaire (`RESOURCES[k].img`) ; les émojis restent dans les messages. Nouvelle ressource : une
  fonction `@icon('nom')`, puis relancer.
- `blender/sol.py` (`blender … -P blender/sol.py`, ou `-- gravel forest` pour certains) : **sols réalistes**.
  Chaque sol est un vrai morceau de terrain en 3D de 4 m × 4 m (terre en relief, cailloux, gravats,
  feuilles mortes, brindilles, touffes d'herbe, flaques, fissures, dalles…) photographié du dessus
  avec Cycles (carte graphique si possible, ~10 s par sol). Il en sort `sol_X.png` (couleur avec
  l'ombre des creux), `sol_X_n.png` (relief) et `sol_X_r.png` (brillance), qui se répètent sans
  couture. Dans le jeu (`terrain.js`), chaque point du sol mélange les sols des cases voisines avec
  une frontière irrégulière (bord droit pour la route et le trottoir), avec relief, brillance
  (flaques de boue) et grandes taches pour cacher la répétition. Sans ces images, le jeu reprend
  les anciennes textures.
- `blender/materials.py` : la palette de couleurs des matériaux.
- `blender/kit.py` : outils pour construire les modèles (blocs, cylindres, export).
- `blender/m_world.py`, `m_people.py`, `m_items.py`, `m_base.py`, `m_maps.py` :
  les modèles (monde, personnages et zombies, objets et armes, base et coffre, éléments des régions),
  exportés en `.glb` dans `assets/models/` avec `manifest.json`.
- `blender/hunyuan.py` : le soldat du joueur, à partir de `blender/sources/soldat_hunyuan.glb`
  (maillage et texture générés en local par Hunyuan3D-2). Le script l'allège (~12 000 triangles),
  copie sa texture en `assets/textures/hy_soldier.jpg`, lui pose un squelette dont les os portent
  les noms que le jeu anime (legL, legR, body, armL, armR, hand, hat), décout les bras là où ils
  touchent le corps, ajoute les brassards et le fusil dans le dos. Sans ce fichier, le soldat
  en blocs de `m_people.py` est refait à la place.
- `blender/m_hy.py` + `blender/hy_rig.py` : **tous les autres modèles refaits avec Hunyuan3D-2**
  (zombies, survivant, animaux, arbres, rochers, minerais, véhicules, bâtiments, base, armes…).
  Chaîne : une image de référence par modèle (HunyuanDiT, texte -> image), puis le modèle 3D
  texturé (Hunyuan3D-2 en local, `C:\AI\Hunyuan3D\jeu`), déjà réduit au nombre de faces du jeu
  avant la texture (alléger ensuite abîme les coutures de texture), sans l'étape « delight » de
  Hunyuan (elle vire les noirs au violet). Sources pas dans Git (trop lourdes) :
  `blender/sources/hunyuan/<nom>.glb` (modèle brut) et `blender/sources/ancien/<nom>.glb`
  (ancien modèle, sert de gabarit). Le script tourne le modèle pour qu'il colle à l'ancien
  (distance entre nuages de points), lui donne la même taille et la même place (poignée des armes
  à l'origine, emprise au sol des bâtiments, taille des personnages), l'allège, copie sa texture
  en JPEG (`assets/textures/hy_<nom>.jpg` : 512 px pour les objets en main,
  1024 pour le reste, 2048 pour les personnages et les gros bâtiments ; dans le jeu ces
  textures brillent un peu d'elles-mêmes, voir `HY_GLOW` dans `js/models.js`) et pose un squelette aux personnages, zombies et animaux :
  os aux places des anciens nœuds (legL, armR, head…), poids automatiques de Blender.
  **Attention : sans ces sources, `-P blender/build.py` refait les anciens modèles.** Ne relancer
  que les modèles qu'on change (`-P blender/build.py -- models rock`), ou demander les sources.

Blender est installé soit dans `C:\Program Files\Blender Foundation\Blender X.Y\`, soit dans
Steam (`C:\Program Files (x86)\Steam\steamapps\common\Blender\`). Si un modèle manque, le jeu
dessine l'ancien modèle en blocs à la place.

## Idées pour améliorer plus tard

- **Taille de la map** : `MAP_W` / `MAP_H` dans `config.js`.
- **Nouvelle ressource** (ex. : minerai de fer) : ajoute-la dans `RESOURCES`, crée un objet dans `OBJ` + `OBJ_INFO`, place-le dans `World.generate()` et ajoute son modèle dans `terrain.js`.
- **Nouvel objet** : une ligne dans `GEAR` (`js/gear.js`) avec son emplacement (ou `null`
  pour un objet qui s'empile), son coût et son bonus (dégâts, vitesse, cadence, chance de ressource en plus).
- **Nouvelle quête / nouveau PNJ** : ajoute une quête dans la liste `quests` d'un PNJ, ou un
  nouveau PNJ dans `NPCS` (`js/npcs.js`). Les quêtes déjà faites dans les sauvegardes restent
  valides si tu ajoutes les nouvelles **à la fin** de la liste (avant la quête répétable).
- **Nouveau niveau de base** : une ligne dans `BASE_LEVELS` + son modèle dans `Base.buildHouse()`
  + son plan d'intérieur dans `INTERIOR_PLANS`.
- **Nouveau meuble** : une lettre dans `FURNITURE` (nom, effet) et son modèle dans
  `FURNITURE_MODELS` (`js/interior.js`), puis place la lettre dans un plan.
- **Cycle jour/nuit** : faire tourner `game.sun` et changer la couleur du ciel avec `game.time`.
- **Ennemis / PNJ** : une classe comme `Player` (logique + modèle 3D) ajoutée à la scène.
- **Bâtiments à poser** autour de la base, **artisanat**, **repousse des arbres**…
- Ce qu'il faut ajouter avant une sortie Steam : voir la section 6 de [STEAM.md](STEAM.md).

Astuce : F12 → Console, puis tape `game` pour inspecter le jeu
(ex. : `game.player.inventory.wood = 100`).
