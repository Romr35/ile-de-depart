# Île de départ — règles pour Claude

Deux personnes travaillent sur ce jeu, chacune avec son Claude, sur le même dépôt GitHub.
Tous les messages aux joueurs/développeurs sont **en français**.

## Travail à deux (Git)

1. **Avant de commencer** une tâche : `git pull --rebase` pour récupérer le travail de l'autre.
2. **Après chaque changement qui marche** (testé) : un commit court en français, puis
   `git pull --rebase` et `git push`. Pousser souvent, par petits morceaux : moins de conflits.
3. **Conflit** pendant le `pull --rebase` : garder les deux changements quand c'est possible
   (ils touchent souvent des choses différentes dans le même fichier), vérifier
   que les fichiers `js/` n'ont pas d'erreur de syntaxe, puis `git rebase --continue`.
   Ne jamais écraser le travail de l'autre (`push --force` interdit sur `main`).
4. Numéro de version (`VERSION` dans `js/config.js`) : en cas de conflit,
   prendre le plus grand des deux et l'augmenter d'un cran.
5. Gros changement qui risque de casser des choses : le faire sur une branche
   (`git switch -c nom`) et ouvrir une pull request pour que l'autre la regarde.

## Le projet

- Three.js r170, tout en JavaScript dans `js/` (voir le tableau du README).
- **Plus de Node.js dans le projet** (retiré le 5 décembre 2026) : pas d'Electron, pas de `npm`,
  pas de `package.json`, pas de scripts `.cjs`. N'en rajoute pas sans qu'on te le demande.
  Le jeu n'a donc plus de lanceur ni de `.exe` pour l'instant ; `index.html` attend Three.js
  dans `lib/` (pas dans Git).
- Modèles, textures, sols et icônes : Blender en ligne de commande, voir le README.
- Feuille de route : `feuille-de-route.md` (cocher ce qui est fait).
- Coop : l'hôte décide (voir `js/net.js` et `js/shared.js`). Toute nouveauté doit marcher
  pour les invités aussi.
