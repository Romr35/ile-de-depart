# Publier « Île de départ » sur Steam

Ce guide explique comment passer du jeu actuel à un jeu en vente sur Steam.
Les règles de Steam changent parfois : vérifie toujours la
[documentation Steamworks](https://partner.steamgames.com/doc/gettingstarted/onboarding).

---

## 1. Ce qui est déjà prêt dans le projet

| Élément | Où |
|---|---|
| Version PC (fenêtre Windows) avec Electron | `electron/main.cjs`, `package.json` |
| Connexion à Steam (succès, overlay Maj+Tab) avec steamworks.js | `electron/main.cjs` |
| 28 succès déjà branchés dans le jeu | `js/achievements.js` |
| 7 ressources (bois, ferraille, pierre, métal, feuilles, argent, or) | `js/world.js` |
| Inventaire, atelier, 15 équipements, 8 armes (corps à corps et à feu), munitions et soins | `js/gear.js` |
| 5 PNJ et 24 quêtes (dont 5 répétables) | `js/npcs.js`, `js/quests.js` |
| Zombies, santé (1000 PV) et infection | `js/zombies.js` |
| Coop jusqu'à 4 joueurs : salon d'amis Steam + invitations, P2P par les relais Steam, ou IP en réseau local | `electron/net.cjs`, `js/net.js` |
| Sauvegardes en fichiers (compatibles Steam Cloud) | `%APPDATA%/Ile de depart/saves/` |
| Écran titre, pause, options (volumes, ombres, plein écran, sensibilité) | `js/menu.js`, `index.html` |
| Logo et icône (exe, fenêtre, écran titre) : dessins SVG + images générées par `npm run logo` | `assets/` |
| Sons et musique générés par le code (pas de problème de droits) | `js/audio.js` |
| Fonctionne sans internet une fois installé (Three.js copié dans `lib/`) | `scripts/copy-three.cjs` |

---

## 2. Lancer la version PC sur ton ordinateur

1. Installe **Node.js** (version LTS) : https://nodejs.org
2. Ouvre un terminal dans le dossier du jeu, puis :

```powershell
npm install
```

```powershell
npm start
```

`npm start` ouvre le jeu dans sa propre fenêtre. Si Steam est ouvert, il se connecte
au jeu de test de Valve (« Spacewar », App ID 480). Tant que tu n'as pas ton propre
App ID, c'est normal.

3. Pour fabriquer le dossier du jeu à envoyer sur Steam :

```powershell
npm run dist
```

Le résultat est dans `dist/win-unpacked/` (avec `Ile de depart.exe`).

> **À savoir :**
> - L'icône de l'exe (`assets/icon.ico`) est posée par l'outil `winCodeSign`
>   d'electron-builder. Sans le **Mode développeur** de Windows (Paramètres → Système →
>   Pour les développeurs), son téléchargement échoue à la décompression. Solution :
>   copier un des dossiers à numéros de `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\`
>   (celui qui contient `rcedit-x64.exe`) en `winCodeSign-2.6.0` dans le même dossier,
>   puis relancer `npm run dist`. C'est déjà fait sur ce PC.
> - Avec Node.js 26, le téléchargement automatique d'Electron s'est arrêté pendant la
>   décompression. Si `node_modules/electron/dist/electron.exe` manque après
>   `npm install`, décompresse le zip qui se trouve dans `%LOCALAPPDATA%\electron\Cache`
>   dans `node_modules/electron/dist/`, puis crée le fichier
>   `node_modules/electron/path.txt` contenant `electron.exe`.

---

## 3. Créer le jeu sur Steamworks

1. **Compte développeur** : inscris-toi sur https://partner.steamgames.com
   (informations bancaires et fiscales obligatoires).
2. **Payer le Steam Direct** : **100 $ par jeu**. Ils ne sont pas remboursés, mais
   Steam te les rend quand le jeu atteint 1 000 $ de revenus.
3. Tu reçois un **App ID**. Mets-le dans `electron/main.cjs` à la place de `480` :
   ```js
   const STEAM_APP_ID = 123456; // ton App ID
   ```
4. **Délai obligatoire** : il faut attendre quelques semaines entre le paiement et la
   sortie du jeu (21 jours d'après la page actuelle de Steamworks ; d'anciennes
   versions disaient 30 jours, donc vérifie).

---

## 4. Configurer Steamworks

### Succès
Dans *Steamworks → ton jeu → Stats & Achievements*, crée ces succès avec
**exactement** ces noms d'API :

| Nom d'API | Nom affiché | Description |
|---|---|---|
| `FIRST_TREE` | Bois mort | Abattre un arbre mort |
| `FIRST_SCRAP` | Fouilleur | Fouiller un tas de débris |
| `FIRST_WRECK` | Ferrailleur | Démonter une épave de voiture |
| `FIRST_RUIN` | Démolisseur | Abattre un mur en ruine |
| `WOOD_100` | Réserve de bois | Récolter 100 bois au total |
| `SCRAP_100` | Tas de ferraille | Récolter 100 ferrailles au total |
| `BASE_2` | Un toit de tôle | Construire la Cabane de tôle |
| `BASE_3` | À l'abri | Construire le Refuge |
| `BASE_4` | Avant-poste | Construire l'Avant-poste |
| `BASE_5` | Bastion des cendres | Construire la Forteresse |
| `QUEST_1` | Rendre service | Terminer une quête |
| `QUEST_10` | Ange gardien | Terminer 10 quêtes |
| `CRAFT_1` | Bricoleur | Fabriquer un équipement |
| `FULL_GEAR` | Paré pour la fin du monde | Équiper un objet dans chaque emplacement |
| `FIRST_ZOMBIE` | Premier mort-vivant | Éliminer un zombie |
| `ZOMBIE_50` | Chasseur de zombies | Éliminer 50 zombies |
| `GOLD_1` | Ruée vers l'or | Trouver de l'or |
| `ALL_RES` | Prospecteur | Récolter chacune des 7 ressources |
| `HOME` | Chez soi | Entrer dans sa base |
| `FIRST_HUNT` | Gibier | Chasser un animal |
| `FIRST_FISH` | Ça mord ! | Pêcher un poisson |
| `JOB_5` | Spécialiste | Atteindre le niveau 5 dans un métier |
| `MASTER_HUNTER` | Maître chasseur | Atteindre le niveau 10 de chasseur |
| `MASTER_MINER` | Maître mineur | Atteindre le niveau 10 de mineur |
| `MASTER_FISHER` | Maître pêcheur | Atteindre le niveau 10 de pêcheur |
| `MASTER_SLAYER` | Fléau des morts | Atteindre le niveau 10 de tueur de zombies |
| `TRAVEL_1` | Grand large | Prendre le bateau vers une autre région |
| `ALL_MAPS` | Explorateur | Visiter toutes les régions |

Il faut une icône 64×64 par succès (une version couleur et une grisée).
N'oublie pas de **publier** les changements dans Steamworks.

### Steam Cloud (sauvegardes synchronisées)
*Steam Cloud → Auto-Cloud* : ajoute un chemin
- Racine : `WinAppDataRoaming`
- Sous-dossier : `Ile de depart/saves`
- Motif : `*.json`

### Options de lancement
*Installation → Options de lancement* : exécutable `Ile de depart.exe`.

### Coop avec Steam
- Rien à configurer côté Steamworks : le jeu utilise les salons (lobbies) et le
  réseau P2P de Steam, disponibles pour tous les jeux.
- Sur la page du magasin, coche les fonctionnalités **Coopération en ligne** et
  **Coopération sur réseau local**.
- À tester **avec deux comptes Steam différents sur deux PC** : un même compte ne peut
  pas s'inviter lui-même. Avec l'App ID 480 (Spacewar), les invitations marchent
  aussi, mais ton ami doit lancer le jeu de son côté avant d'accepter.

### Envoyer le jeu (SteamPipe)
1. Télécharge le **SDK Steamworks** (page Steamworks du jeu).
2. Utilise **SteamPipe GUI** (dans `sdk/tools/`) ou `steamcmd` pour envoyer le
   contenu de `dist/win-unpacked/` dans ton dépôt (depot).
3. Dans *SteamPipe → Builds*, mets le build sur la branche `default`.

---

## 5. La page du magasin

Steam vérifie la page **et** le jeu avant la sortie (comptez quelques jours ouvrés
par vérification).

À préparer :
- **Images « capsule »** dans plusieurs tailles (les formats exacts sont listés dans
  Steamworks → *Graphical Assets*). C'est le plus important pour donner envie.
- **Au moins 5 captures d'écran** du jeu.
- **Une bande-annonce** (fortement conseillée).
- Description courte et longue, tags (Exploration, Construction, Low-poly…),
  configuration minimale.
- **Questionnaire de contenu** (classification par âge).

La page doit être visible en **« Prochainement » (Coming Soon) au moins 2 semaines**
avant la sortie. Pendant ce temps, les joueurs peuvent l'ajouter à leur
**liste de souhaits**, et c'est ce qui compte le plus pour réussir un lancement.

---

## 6. Ce qu'il manque au jeu pour être vendu

Le jeu tourne et il est techniquement prêt pour Steam, mais **il n'a pas encore assez de
contenu** pour qu'on l'achète. Voici les priorités :

1. **Un but et une progression** : quêtes, objectif final (ex. : réparer un bateau
   pour quitter l'île), nouvelles zones qui se débloquent.
2. **Plus de choses à faire** : artisanat (outils, objets), bâtiments à poser,
   nouvelles ressources, faune (animaux, ennemis).
3. **Cycle jour/nuit et météo** : ça rend le monde beaucoup plus vivant.
4. **Iles différentes à chaque partie** (graine aléatoire) pour la rejouabilité.
5. **Manette** : beaucoup de joueurs Steam en utilisent une (Steam Deck aussi).
6. **Une identité visuelle** : le logo et l'icône sont faits (`assets/`). Il reste le
   nom définitif et les images « capsule » du magasin (on peut partir de
   `assets/logo.svg`). « Île de départ » est un nom de travail : vérifie qu'il
   n'existe pas déjà sur Steam.
7. **Faire tester** à des amis, puis éventuellement une **démo** gratuite sur Steam
   (très efficace pour obtenir des listes de souhaits).

Pour la suite, l'Early Access (accès anticipé) est une bonne option : on vend le jeu
pas fini et on le complète avec les retours des joueurs. Les mêmes règles de page
« Prochainement » s'appliquent.

---

## Sources
- [Steamworks — Onboarding](https://partner.steamgames.com/doc/gettingstarted/onboarding)
- [Steamworks — Steam Direct](https://partner.steamgames.com/steamdirect)
- [Steamworks — Coming Soon](https://partner.steamgames.com/doc/store/coming_soon)
- [Steamworks — Release Options](https://partner.steamgames.com/doc/store/types)
