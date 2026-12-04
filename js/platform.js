// ============================================================
//  Plateforme : lien entre le jeu et la version PC (Electron/Steam).
//  window.desktop est fourni par electron/preload.cjs : fichiers de
//  sauvegarde, succès Steam, plein écran, quitter.
//  Le reste du jeu passe par cet objet plutôt que par window.desktop.
// ============================================================
const Platform = {
  desktop: window.desktop,

  // --- Stockage (sauvegardes, options) ---
  storageGet(key) {
    try {
      return this.desktop.storageGet(key);
    } catch (e) {
      console.warn('Lecture impossible :', key, e);
      return null;
    }
  },

  storageSet(key, value) {
    try {
      this.desktop.storageSet(key, value);
    } catch (e) {
      console.warn('Écriture impossible :', key, e);
    }
  },

  storageRemove(key) {
    try { this.desktop.storageRemove(key); } catch (e) { /* rien */ }
  },

  // --- Succès Steam ---
  unlockAchievement(id) {
    this.desktop.unlockAchievement(id);
  },

  // --- Fenêtre ---
  setFullscreen(on) {
    this.desktop.setFullscreen(on);
  },

  quit() {
    this.desktop.quit();
  },
};

// Le jeu ne tourne que dans sa version PC.
if (!Platform.desktop) {
  document.getElementById('message').textContent =
    'Île de départ se joue dans sa version PC : lance « Ile de depart.exe » (ou « npm start »).';
  throw new Error('Version PC requise');
}
