// ============================================================
//  Caméra 3D "à la troisième personne" : tourne autour du joueur
//  (clic + glisser), zoom à la molette (Ctrl + molette si la molette
//  change d'objet, voir les options), suit en douceur.
// ============================================================
class CameraRig {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
    this.yaw = 0;                       // rotation autour du joueur
    this.pitch = CONFIG.CAMERA_PITCH;   // inclinaison
    this.distance = CONFIG.CAMERA_DISTANCE;
    this.target = new THREE.Vector3();
    this.maxDistance = null;            // limite du dézoom (ex. : dans la base)
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // Directions "avant" et "droite" de l'écran, sur la map (x, y).
  get forward() { return { x: -Math.sin(this.yaw), y: -Math.cos(this.yaw) }; }
  get right() { return { x: Math.cos(this.yaw), y: -Math.sin(this.yaw) }; }

  snap(focus, world) {
    this.target.copy(focus);
    this.place(world);
  }

  update(dt, focus, input, world) {
    const sens = Settings.values.cameraSensitivity;
    this.yaw -= input.mouseDX * 0.006 * sens;
    this.pitch = clamp(this.pitch + input.mouseDY * 0.004 * sens, 0.3, 1.45);
    this.distance = clamp(this.distance * (1 + input.wheel * 0.001), CONFIG.CAMERA_MIN, this.maxDistance || CONFIG.CAMERA_MAX);

    const k = 1 - Math.exp(-CONFIG.CAMERA_LERP * dt);
    this.target.lerp(focus, k);
    this.place(world);
  }

  place(world) {
    const t = this.target, d = this.distance;
    const cam = this.camera;
    cam.position.set(
      t.x + Math.sin(this.yaw) * Math.cos(this.pitch) * d,
      t.y + Math.sin(this.pitch) * d,
      t.z + Math.cos(this.yaw) * Math.cos(this.pitch) * d,
    );
    // Ne pas passer sous le sol
    const T = CONFIG.TILE;
    const ground = Math.max(0, world.heightAt(cam.position.x * T, cam.position.z * T));
    if (cam.position.y < ground + 0.8) cam.position.y = ground + 0.8;
    cam.lookAt(t.x, t.y + 0.7, t.z);
  }
}
