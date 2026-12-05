# Île de départ — version Unreal Engine 5.8

Portage du jeu JavaScript vers Unreal Engine 5.8, en C++.
La version JS a été supprimée du dépôt le 5 décembre 2026 ; elle reste la référence du portage,
au commit `230fc3a` (les `js/…` cités ici et dans le code renvoient à ce commit).

## Où on en est

Première tranche jouable :

- l'île, générée exactement comme dans `js/world.js`, avec la même graine et les mêmes cases ;
- le joueur : caméra à la souris, déplacement ZQSD, E pour frapper ou récolter ;
- 50 zombies avec leurs 5 types (rôdeur, coureur, gonflé, hurleur, armuré) : ils errent, poursuivent, mordent, meurent et réapparaissent ;
- les modèles Hunyuan3D, importés depuis `assets/models` ;
- un affichage provisoire : santé, ressources, action de E.

Pas encore porté : base, inventaire, barre d'objets, PNJ, quêtes, régions, coop, sauvegarde, sons.

## Installer

1. **Unreal Engine 5.8**, avec l'Epic Games Launcher.
2. **Visual Studio 2026** (ou 2022 17.14 et plus), avec ces charges de travail :
   - « Développement Desktop en C++ » ;
   - « Développement de jeux en C++ », avec le composant Unreal Engine.

## Compiler

**Chemin court obligatoire** : Unreal refuse de compiler si les chemins des fichiers dépassent la limite de Windows (« path too long »). Si le dépôt est dans un dossier profond, crée un raccourci court vers le projet :

```
New-Item -ItemType Junction -Path C:\Users\<toi>\IleUE -Target <dépôt>\unreal\IleDeDepart
```

puis ouvre et compile `C:\Users\<toi>\IleUE\IleDeDepart.uproject`. Ferme toutes les fenêtres d'Unreal avant de compiler en ligne de commande.

Clic droit sur `IleDeDepart/IleDeDepart.uproject`, puis « Generate Visual Studio project files ».

Ou en ligne de commande, éditeur fermé :

```
"C:\Program Files\Epic Games\UE_5.8\Engine\Build\BatchFiles\Build.bat" IleDeDepartEditor Win64 Development -Project="%CD%\IleDeDepart\IleDeDepart.uproject" -WaitMutex
```

## Importer les modèles (une fois, puis après chaque changement de modèle)

Les modèles, textures et matériaux ne sont pas dans Git. Ils sont recréés depuis `assets/` par un script, à lancer éditeur fermé, depuis le dossier `unreal/IleDeDepart` :

```
"C:\Program Files\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" "%CD%\IleDeDepart.uproject" -run=pythonscript -script="%CD%\Scripts\importer_modeles.py"
```

Sans modèles importés, le jeu se lance quand même : des cubes et des cylindres les remplacent.

## Jouer

Ouvrir `IleDeDepart.uproject`, puis cliquer sur Jouer.

| Touche | Action |
|---|---|
| Z Q S D / flèches | se déplacer |
| clic gauche maintenu + souris | tourner la caméra |
| molette | zoom |
| E ou Espace | frapper, récolter |

## Tests

```
"C:\Program Files\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" "%CD%\IleDeDepart\IleDeDepart.uproject" -ExecCmds="Automation RunTest Ile;Quit" -unattended -nullrhi -nosplash
```

Les tests `Ile.Monde.*` vérifient que l'île générée en C++ est identique à celle du jeu JS : mêmes nombres aléatoires, mêmes cases, mêmes objets, même empreinte.

## Code (`IleDeDepart/Source/IleDeDepart`)

| Fichier | Rôle | Équivalent JS |
|---|---|---|
| `IleMonde` | génération de l'île : cases, hauteurs, objets | `world.js`, `utils.js` |
| `IleTerrain` | sol, eau, objets posés (instances), collisions | `terrain.js` |
| `IleModeles` | chargement des modèles, animation des personnages | `models.js` |
| `IleHumain` | base commune du joueur et des zombies | — |
| `IleJoueur` | joueur, caméra, touches, frapper et récolter | `player.js` |
| `IleZombie` | zombies : types, poursuite, morsure, mort | `zombies.js` |
| `IleModeJeu` | crée l'île, la lumière, la brume, les zombies | `main.js`, `atmosphere.js` |
| `IleHUD` | affichage provisoire | `ui.js` |

Unités : 1 case = 200 cm (`IleConst::CaseCm`) ; 1 pixel JS = 200/32 cm.
