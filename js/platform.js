// ============================================================
//  Plateforme : stockage, succès, plein écran, quitter.
//  La version PC (Electron/Steam, objet window.desktop) a été retirée
//  avec Node.js : tout passe maintenant par le navigateur.
//  Le reste du jeu passe par cet objet : c'est le seul endroit à
//  changer pour brancher une autre plateforme plus tard.
// ============================================================
const Platform = {
  // --- Stockage (sauvegardes, options) : localStorage du navigateur ---
  storageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      console.warn('Lecture impossible :', key, e);
      return null;
    }
  },

  storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      console.warn('Écriture impossible :', key, e);
    }
  },

  storageRemove(key) {
    try { localStorage.removeItem(key); } catch (e) { /* rien */ }
  },

  // --- Succès : plus de Steam, ils restent seulement dans la sauvegarde ---
  unlockAchievement(id) { /* rien : pas de Steam */ },

  // --- Fenêtre : plein écran du navigateur ---
  setFullscreen(on) {
    try {
      if (on && !document.fullscreenElement) {
        // Refusé tant que le joueur n'a pas cliqué ou appuyé sur une touche
        const p = document.documentElement.requestFullscreen();
        if (p) p.catch(() => {});
      } else if (!on && document.fullscreenElement) {
        const p = document.exitFullscreen();
        if (p) p.catch(() => {});
      }
    } catch (e) { /* plein écran indisponible */ }
  },

  quit() {
    window.close();   // le navigateur peut refuser : l'onglet reste alors ouvert
  },
};
