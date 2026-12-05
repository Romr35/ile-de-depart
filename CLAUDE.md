# Île de départ — règles pour Claude

Deux personnes travaillent sur ce jeu, chacune avec son Claude, sur le même dépôt GitHub.
Tous les messages aux joueurs/développeurs sont **en français**.

## Travail à deux (Git)

1. **Avant de commencer** une tâche : `git pull --rebase` pour récupérer le travail de l'autre.
2. **Après chaque changement qui marche** (testé) : un commit court en français, puis
   `git pull --rebase` et `git push`. Pousser souvent, par petits morceaux : moins de conflits.
3. **Conflit** pendant le `pull --rebase` : garder les deux changements quand c'est possible
   (ils touchent souvent des choses différentes dans le même fichier), vérifier
   que le projet Unreal compile encore, puis `git rebase --continue`.
   Ne jamais écraser le travail de l'autre (`push --force` interdit sur `main`).
4. Gros changement qui risque de casser des choses : le faire sur une branche
   (`git switch -c nom`) et ouvrir une pull request pour que l'autre la regarde.

## Le projet

- **Unreal Engine 5.8, en C++**, dans `unreal/IleDeDepart` : voir `unreal/README.md`
  (compilation, chemin court obligatoire, import des modèles, tests).
- **La version JavaScript (Three.js) a été supprimée** le 5 décembre 2026. Elle sert encore de
  référence pour le portage : dernier état complet au commit `230fc3a`
  (`git show 230fc3a:js/world.js`, par exemple). Le README décrit le jeu tel qu'il était.
- **Pas de Node.js** dans le projet (pas d'Electron, pas de `npm`, pas de `package.json`).
  N'en rajoute pas sans qu'on te le demande.
- Modèles, textures, sols et icônes : Blender en ligne de commande (dossier `blender/`, voir
  le README), puis import dans Unreal depuis `assets/` (`unreal/IleDeDepart/Scripts/importer_modeles.py`).
- Feuille de route : `feuille-de-route.md` (cocher ce qui est fait).
