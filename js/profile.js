// ============================================================
//  Profil du joueur : son personnage (pour l'instant le pseudo),
//  créé au premier lancement et modifiable depuis l'écran titre
//  (bouton « Personnage »). Gardé entre les parties, comme les options.
//
//  Pseudos développeurs (DEV_NAMES) : ils activent le mode dev
//  (voir js/dev.js). Le mode dev a sa propre sauvegarde : la vraie
//  partie n'est jamais touchée, et il ne débloque pas de succès Steam.
// ============================================================
const DEV_NAMES = ['Rom_Dev', 'Chris_Dev'];

const Profile = {
  KEY: 'ile-de-depart-profile',
  name: '',

  load() {
    let d = {};
    try { d = JSON.parse(Platform.storageGet(this.KEY) || '{}'); } catch (e) { /* pas encore de profil */ }
    this.name = this.clean(d.name);
    this.bootDev = this.dev;   // mode dev au lancement (choisit la sauvegarde)
  },

  // Garde lettres, chiffres, espaces, _ et - (16 caractères au plus)
  clean(raw) {
    return String(raw || '').replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  },

  // Renvoie un message d'erreur, ou '' si le pseudo est bon
  check(raw) {
    const n = this.clean(raw);
    if (n.length < 3) return 'Le pseudo doit faire au moins 3 caractères.';
    if (n !== String(raw || '').trim()) return 'Lettres, chiffres, espaces, _ et - seulement (16 caractères au plus).';
    return '';
  },

  set(raw) {
    this.name = this.clean(raw);
    Platform.storageSet(this.KEY, JSON.stringify({ name: this.name }));
  },

  get exists() { return this.name.length > 0; },
  isDevName(n) { return DEV_NAMES.some((d) => d.toLowerCase() === String(n || '').toLowerCase()); },
  get dev() { return this.isDevName(this.name); },
};

Profile.load();
