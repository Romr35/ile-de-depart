# Feuille de route — idées du 4 décembre 2026

Ordre de travail : d'abord ce qui s'appuie sur ce qui existe déjà (zombies, santé,
nourriture, base), puis les gros systèmes nouveaux. On coche `[x]` quand c'est fait
et testé dans le jeu. Arrêt à 99 % de la limite des 5 heures, reprise après.

## À faire en premier (demandes du 4 décembre, avant la reprise de 17 h 11)
- [x] **Groupes de zombies de 1 à 11** : apparaissent et errent ensemble, réapparaissent ensemble quand tout le groupe est mort ; quand l'un te voit, les autres arrivent. Île 50 zombies (avant 18 : le nombre venait de REGIONS), Bois du Nord 22, Carrière 30, Ville morte 64. Dans la 0.14.0.
- [x] 0.13.3 testée (saut, PV ×5) et livrée dans la 0.14.0.

## Lot 1 — Zombies et danger
- [x] **Bruit** : tirer (13 à 18 cases), taper sur de la tôle ou de la pierre (5), couper du bois (3) attire les zombies, qui viennent voir (`ZOMBIE.noise`, `Horde.noise`, coop : message `noise`). Testé. Reste à brancher : vitres, générateur (quand ils existeront) et la pluie (`game.noiseMul`, lot 4). Dans la 0.13.0.
- [x] **Zombies réalistes** : 4 modèles faits depuis un humain MPFB dans Blender (`blender/zombie_mpfb.py`), peau et vêtements peints, déchirés. Dans la 0.31.0 ; plus de teinte de couleur par type depuis la 0.32.1. Textures plus réalistes en 0.33.0 (relief, brillance, ombre des creux, lividités, peau qui pèle, coulures de sang). En 0.32.0 : 17 modèles, un par type (coureur maigre, gonflé, hurleur bouche ouverte, policier, soldat) et par ancienne vie (facteur, médecin, cuisinier, ouvrier, bûcheron) ; l'ancienne vie est fixée par le numéro du zombie (même modèle chez les invités).
- [x] **Vraie intelligence des zombies** (`Horde.think`, hôte) : vue en cône bloquée par les obstacles, ouïe de près, repérage progressif (« ? » puis « ! »), alerte des voisins, mémoire de ta dernière position puis fouille, chemins autour des obstacles (A*), encerclement à plusieurs, anticipation de ta direction ; forêt, nuit, brouillard et immobilité aident à se cacher. Icônes envoyées aux invités. Testé (solo). Dans la 0.34.0.
- [x] **Variantes** (`ZOMBIE_TYPES`) : coureurs (plus rapides, encore plus la nuit), gonflés (nuage toxique en mourant, peut infecter), hurleurs (appellent la horde en te voyant), en armure (2,5× PV). Testé, dans la 0.13.0.
- [x] **Traces de leur vie** (`ZOMBIE_LIVES`) : facteur (lettres à lire), médecin (cataplasmes, antidote), cuisinier (plats), ouvrier (ferraille, métal), bûcheron (bois), policier et soldat (balles). Le nom s'affiche sur la cible. Testé.
- [x] **Évolution dans le temps** (`ZOMBIE.evolve`) : 1 jour de survie = 10 min de jeu ; chaque jour +8 % PV (max ×2,5), +3 % vitesse (max ×1,4), +3 zombies (max +30, en groupes). « Jour N » dans le HUD. Testé.
- [x] **Infection progressive** (`HEALTH.infection`) : 2 % par morsure ; 8 min pour se soigner ; fièvre légère → forte fièvre (ralenti) → hallucinations (image brouillée, bruits) → transformation (réveil à la base). Antibiotiques 💊 sur les médecins zombies, antidote, Henri. Testé. Livré en 0.15.0 avec les anciennes vies et l'évolution.

## Lot 2 — Survie
- [x] **Nourriture qui pourrit** (`FOOD_SPOIL`, `Game.spoilFood`) : chaque nouveau jour, la moitié de la viande et du poisson crus pourrit (sac, réserve, coffres), un quart des grillades, 20 % des ragoûts. Recettes qui ne pourrissent jamais : viande fumée 🥓, poisson salé 🐠, conserve 🥫. Testé.
- [x] **Fatigue et sommeil** (`HEALTH.fatigue`) : la fatigue monte (100 % en 2 jours de survie) ; fatigué (60 %) puis épuisé (85 %) = plus lent, vue qui se brouille. Lit de la base : repos complet. Sac de couchage 🛌 (cuir + feuilles, ne s’use pas) : somme partiel dehors, impossible si un zombie est à moins de 12 cases, 30 % de risque d’être surpris (50 % la nuit, 8 % près de la base). Testé.

## Lot 3 — Base et construction
- [x] **Barricades** (`js/builds.js`) : en bois (10 bois) ou en tôle (base niv. 2), posées avec R, les zombies bloqués tapent dessus, E pour réparer. **Assauts de la base** (`ZOMBIE.siege`) : chaque jour à partir du 2e, à mi-journée, 4 + 2×jour zombies (max 20) marchent sur la base et y entrent ; alerte 30 s avant ; +8 ferraille si repoussé. Testé (solo + coop).
- [x] **Pièges** : fosse à pieux (45 % des PV, ralentit, 5 fois puis réparer), fil à canettes (alarme avec la direction), baril explosif (E = mèche 3 s, ou un zombie tape dessus ; souffle 3 cases, réaction en chaîne, blesse aussi les joueurs). Testé (solo + coop).
- [x] **Jardin** et **récupération d’eau de pluie** (`builds.js`) : récupérateur d’eau 🪣 (1 bouteille 💧 toutes les 75 s, max 8, plus vite sous la pluie : `game.rainMul`) ; potager 🌱 (2 feuilles + 1 eau, 5 min, 2 à 4 légumes 🥕 qui pourrissent un peu). L’eau se boit (+60 PV, −15 fatigue). Testé.
- [x] **Base mobile** (`js/truck.js`) : épave de camion à 8-16 cases de la base (15 ferraille, 6 métal, 10 bois pour la réparer), E monter/descendre, ×2,2 plus rapide, écrase les zombies, le moteur fait du bruit, suit l’équipe en bateau. Améliorations (U) : coffre de bord 18 cases (C), couchette (B : repos complet, 5 % de risque), blindage (plus de coups, écrase ×2,5). Testé (solo + coop).

## Lot 4 — Exploration et ambiance
- [x] **Arbres et décors plus réalistes** : générateur d'arbres morts (tronc tordu, branches sur 3 niveaux, bouts cassés, racines) ; tronc couché et buisson sec de Poly Haven (CC0) allégés (`blender/m_polyhaven.py`, `scripts/polyhaven.cjs`). Testé (île, Bois du Nord, 117-120 images/s). Dans la 0.36.0.
- [x] **Icônes 3D des ressources** : un modèle texturé par ressource fait dans Blender (`blender/icons.py`, `npm run icones`), affiché dans le HUD et l'inventaire à la place des émojis. Dans la 0.37.0.
- [x] **Filons refaits dans Blender** : roche fissurée avec sa propre texture (taches, veines, éclats) ; cuivre (pépites + malachite verte, nouveau modèle), fer (morceaux d'hématite rouillée), argent (grappes de cristaux), or (bandes de quartz avec pépites). Dans la 0.38.0.
- [x] **Tous les modèles refaits avec Hunyuan3D** (`blender/m_hy.py`, `blender/hy_rig.py`) : image de référence par IA, puis modèle 3D texturé généré en local, posé et mis à l'échelle comme l'ancien, squelette automatique pour les personnages et les animaux. 0.39.0 : base (5 niveaux), bâtiments, voiture, kiosque, ponton, mine, chariot, benne, filons, rochers, tronc, gravats, coffre, baril, cône, barricade, lampadaire, camp, outils et armes de mêlée, chapeaux, cerf, sanglier, poisson, gros zombie (40 modèles). 0.40.0 : tous les autres zombies, survivant, lapin, arbres, roseaux, armes à feu, ruine, épave, coffre-fort… (75 modèles en tout). Gardés : soldat (déjà fait), buisson Poly Haven, pied-de-biche (Hunyuan n'y arrive pas). Correctifs : lueur propre des textures sous la lumière orange, personnages en 2048, 17 zombies à squelette qui sortaient deux fois trop grands (sphère des os de l'import glTF comptée dans leur taille). Testé en jeu : zombies debout et animés, armes bien tenues en visée, survivants avec chapeau, aucune erreur.
- [x] **Sols réalistes** (`blender/sol.py`, `npm run sols`) : 10 sols faits en vrai relief 3D dans Blender (gravats, forêt, cendres, terre morte, roche, neige, boue avec flaques, herbe, route fissurée, trottoir en dalles), avec relief et brillance ; mélange irrégulier entre cases voisines, bord droit route/trottoir. Testé (île, Ville morte, 120 images/s). Dans la 0.35.0.
- [x] **Météo dynamique** (`js/weather.js`) : temps calme, brouillard (on voit moins loin, les zombies te repèrent à 60 %), pluie (traits de pluie, le bruit porte 2× moins loin, eau et potager ×3), neige (flocons, traces de pas que les zombies suivent). Tirage selon la région toutes les 1,5 à 3,5 min, fondu de 6 s, affiché dans le HUD, coop (`weather`). Testé.
- [x] **Lieux à risque/récompense** (`js/places.js`) : supermarché pillé (île, Ville morte), commissariat (Bois du Nord, Carrière), hôpital (Ville morte). Bâtiment en ruine avec enseigne, en couleur sur la mini-carte ; meubles à fouiller (E) dont le butin revient chaque jour (médicaments, balles et armes, conserves et eau) ; 5 à 10 zombies gardiens (en armure au commissariat) qui restent autour. Testé.
- [x] **Histoire par l’environnement** : journaux intimes 📔 (7 pages qui se suivent) et dessins d’enfants 🖍️ (5) à lire avec R, trouvés dans les ruines, débris, voitures, coffres-forts (8 %) et les lieux à fouiller ; les lettres des facteurs zombies et les messages de la radio de la base complètent l’histoire. Testé.
- [x] **Radio** (`SIGNAL` dans `places.js`) : une fois par jour, la radio de la base capte un signal qui indique un colis dans une région visitée (en bleu clair sur la carte, antenne qui clignote). 60 % : colis de survivants (conserves, balles, antibiotiques, eau, métal, ferraille) ; 40 % : piège de pillards (explosion −160 PV, bruit, zombies en armure autour). Testé.
- [x] **Hordes migratoires** (`ZOMBIE.migration`, `Horde.updateMigration`) : une fois par jour (au quart du jour), 12 à 20 zombies traversent la région d’un bord à l’autre, cercle rouge sur la mini-carte. Leurre sonore 📢 (4 ferraille, 1 métal, posé avec R) : sonne 30 s et détourne la horde. Coop (`mig`). Testé.

## Lot 5 — Survivants et factions
- [x] **Recruter des survivants** (mécanicien, médecin, cuisinier) à nourrir et garder motivés.
- [x] **Factions** : pillards, secte, militaires, avec une réputation.
- [x] **Dilemmes moraux** : inconnu blessé peut-être infecté, partager ses vivres…

## Lot 6 — Mécaniques originales
- [x] **Mode « dernier jour »** : hélicoptère d'évacuation dans X jours, rejoindre le point de rendez-vous.
- [x] **Mort permanente avec héritage** : on reprend avec un autre survivant ; l'ancien perso devient zombie.
- [x] **Animaux** : chiens qui détectent les zombies, animaux infectés.

## Portage Unreal Engine 5.8 (branche `unreal`, dossier `unreal/`)
- [ ] **Tranche jouable** : île identique au jeu JS (même graine), joueur, caméra, récolte, 50 zombies et leurs 5 types, modèles Hunyuan3D importés par script, HUD provisoire. Compile avec Unreal 5.8 ; tests `Ile.Monde` réussis (île identique au jeu JS). Pas encore testé en jeu.
- [ ] Base, inventaire, barre d'objets, PNJ, quêtes, régions, météo, sauvegarde, sons.
- [ ] Coop avec la réplication d'Unreal (l'hôte décide).
