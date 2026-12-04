// Copie Three.js dans lib/ pour que le jeu marche sans internet
// (lancé automatiquement par "npm install").
// On copie aussi le chargeur de modèles glTF (fichiers .glb faits avec Blender).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const three = path.join(root, 'node_modules', 'three');
const src = path.join(three, 'build');
const dest = path.join(root, 'lib');

fs.mkdirSync(dest, { recursive: true });
for (const file of fs.readdirSync(src)) {
  if (file.endsWith('.module.js') || file === 'three.core.js') {
    fs.copyFileSync(path.join(src, file), path.join(dest, file));
  }
}
for (const file of ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js']) {
  fs.mkdirSync(path.join(dest, path.dirname(file)), { recursive: true });
  fs.copyFileSync(path.join(three, 'examples', 'jsm', file), path.join(dest, file));
}
console.log('Three.js copié dans lib/');
