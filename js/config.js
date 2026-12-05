// ============================================================
//  Réglages globaux du jeu — modifie ces valeurs librement.
// ============================================================
const CONFIG = {
  VERSION: '0.38.0',    // à augmenter à chaque mise à jour publiée

  TILE: 32,              // taille d'une case en pixels
  MAP_W: 160,            // largeur de la map (en cases)
  MAP_H: 120,            // hauteur de la map (en cases)
  SEED: 1337,            // graine de la map : change-la pour une autre île (null = aléatoire)

  PLAYER_SPEED: 170,     // pixels par seconde
  HARVEST_RANGE: 52,     // distance max pour récolter (pixels)
  NPC_TALK_RANGE: 58,    // distance max pour parler à un PNJ (pixels)
  HARVEST_COOLDOWN: 0.28,// secondes entre deux coups

  CAMERA_LERP: 8,        // plus c'est grand, plus la caméra colle au joueur
  CAMERA_DISTANCE: 13,   // distance caméra-joueur (en cases)
  CAMERA_MIN: 5,         // zoom max
  CAMERA_MAX: 30,        // dézoom max
  CAMERA_PITCH: 0.9,     // inclinaison (radians) : 0 = à l'horizontale, 1.5 = vue du dessus
  SHADOWS: true,         // ombres (mets false si le jeu rame)
  SHADOW_RANGE: 26,      // zone couverte par les ombres autour du joueur

  BASE_ZONE_RADIUS: 3.5, // rayon de la zone de la base (en cases)
  BASE_CLEAR_RADIUS: 6,  // zone dégagée autour de la base (en cases)

  MINIMAP_SCALE: 1.25,   // taille de la mini-carte (1 case = N pixels)

  SAVE_KEY: 'mon-jeu-save-v1',
  AUTOSAVE_INTERVAL: 10, // secondes
};
