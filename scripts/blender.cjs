// Lance Blender en ligne de commande pour refaire les textures et les modèles 3D
// (voir blender/build.py). Exemples :
//   npm run models
//   npm run models -- models tree rock
//   npm run sols                       (sols réalistes, voir blender/sol.py)
//   npm run sols -- gravel forest
//   npm run icones                     (icônes des ressources, voir blender/icons.py)
// Blender est cherché dans la variable BLENDER, sinon aux endroits habituels.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const candidates = [
  process.env.BLENDER,
  'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe',
  ...['5.3', '5.2', '5.1', '5.0', '4.5', '4.4', '4.3', '4.2'].map((v) => `C:\\Program Files\\Blender Foundation\\Blender ${v}\\blender.exe`),
].filter(Boolean);
const blender = candidates.find((p) => fs.existsSync(p)) || 'blender';
const mode = ['sols', 'icones'].includes(process.argv[2]) ? process.argv[2] : null;
const script = path.join(__dirname, '..', 'blender', mode === 'sols' ? 'sol.py' : mode === 'icones' ? 'icons.py' : 'build.py');
const args = ['-b', '--factory-startup', '-P', script, '--', ...process.argv.slice(mode ? 3 : 2)];
console.log('Blender :', blender);
const r = spawnSync(blender, args, { stdio: 'inherit' });
process.exit(r.status || 0);
