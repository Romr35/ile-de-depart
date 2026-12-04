// ============================================================
//  Ambiance apocalyptique : ciel brumeux, lumière orangée et
//  cendres qui tombent en continu autour de la caméra.
//  Les couleurs sont regroupées ici pour changer l'ambiance
//  facilement (ex. : ajouter plus tard un cycle jour/nuit).
// ============================================================
const ATMOSPHERE = {
  sky: '#9a7a5c',          // ciel / brume
  fogNear: 14,
  fogFar: 72,
  hemiSky: '#d9a46e',      // lumière venant du ciel
  hemiGround: '#3a3226',   // lumière renvoyée par le sol
  hemiIntensity: 1.35,
  sunColor: '#ffb067',
  sunIntensity: 2.3,
  sunOffset: [26, 18, 8],  // soleil bas sur l'horizon
  ashCount: 1800,
  ashColor: '#d8cfc4',
};

class Atmosphere {
  constructor(scene) {
    const A = ATMOSPHERE;
    const sky = new THREE.Color(A.sky);
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, A.fogNear, A.fogFar);

    // Cendres : des milliers de petits points
    this.size = { x: 50, y: 25, z: 50 };
    const n = A.ashCount;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * this.size.x;
      pos[i * 3 + 1] = Math.random() * this.size.y;
      pos[i * 3 + 2] = (Math.random() - 0.5) * this.size.z;
    }
    this.speed = Float32Array.from({ length: n }, () => 0.25 + Math.random() * 0.5);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.points = new THREE.Points(this.geometry, new THREE.PointsMaterial({
      color: A.ashColor, size: 0.07, transparent: true, opacity: 0.75, depthWrite: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  // Lumières de la scène, réglées selon ATMOSPHERE.
  static createLights(scene) {
    const A = ATMOSPHERE;
    Atmosphere.hemi = new THREE.HemisphereLight(A.hemiSky, A.hemiGround, A.hemiIntensity);   // réglée par région (main.js applyMood)
    scene.add(Atmosphere.hemi);
    const sun = new THREE.DirectionalLight(A.sunColor, A.sunIntensity);
    sun.offset = new THREE.Vector3(...A.sunOffset);
    return sun;
  }

  // center = point suivi par la caméra : les cendres restent autour.
  update(dt, center, time) {
    const pos = this.geometry.attributes.position;
    const a = pos.array;
    const { x: sx, y: sy, z: sz } = this.size;
    const wind = 0.6 + Math.sin(time * 0.3) * 0.4; // rafales
    for (let i = 0; i < this.speed.length; i++) {
      const k = i * 3;
      a[k] += (wind + Math.sin(time + i) * 0.3) * dt;
      a[k + 1] -= this.speed[i] * dt;
      a[k + 2] += Math.cos(time * 0.7 + i) * 0.3 * dt;

      // Boucle autour du centre (les cendres ne s'épuisent jamais)
      const dx = a[k] - center.x, dz = a[k + 2] - center.z;
      if (dx > sx / 2) a[k] -= sx; else if (dx < -sx / 2) a[k] += sx;
      if (dz > sz / 2) a[k + 2] -= sz; else if (dz < -sz / 2) a[k + 2] += sz;
      if (a[k + 1] < center.y - 6) a[k + 1] += sy;
      else if (a[k + 1] > center.y - 6 + sy) a[k + 1] -= sy;
    }
    pos.needsUpdate = true;
  }
}
