// ============================================================
//  Options du joueur (volume, ombres...), gardées entre les parties.
//  Pour ajouter une option : une valeur par défaut ici, un champ
//  avec data-setting="..." dans index.html, et son effet dans
//  Game.applySettings() (main.js).
// ============================================================
const Settings = {
  KEY: 'ile-de-depart-settings',

  defaults: {
    masterVolume: 0.8,
    musicVolume: 0.5,
    sfxVolume: 0.8,
    cameraSensitivity: 1,
    shadows: true,
    fullscreen: false,
    wheelHotbar: true,     // molette = barre d'objets (Ctrl + molette = zoom)
    firstPerson: false,    // vue à la 1re personne (touche V, voir firstperson.js)
  },

  values: {},

  load() {
    let stored = {};
    try { stored = JSON.parse(Platform.storageGet(this.KEY) || '{}'); } catch (e) { /* valeurs par défaut */ }
    this.values = { ...this.defaults, ...stored };
  },

  set(name, value) {
    this.values[name] = value;
    Platform.storageSet(this.KEY, JSON.stringify(this.values));
  },
};

Settings.load();
