// Télécharge des modèles Poly Haven (CC0, https://polyhaven.com) en glTF 1k dans
// blender/sources/polyhaven/<nom>/ (pas dans Git : on garde seulement les versions allégées du jeu).
//   node scripts/polyhaven.cjs dead_tree_trunk_02 wild_rooibos_bush
const fs = require('fs');
const path = require('path');
const API = 'https://api.polyhaven.com/files/';
const UA = { 'User-Agent': 'ile-de-depart-build' };

async function get(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

(async () => {
  for (const name of process.argv.slice(2)) {
    const files = JSON.parse(await get(API + name));
    const g = files.gltf && files.gltf['1k'] && files.gltf['1k'].gltf;
    if (!g) { console.log(name, ': pas de glTF 1k'); continue; }
    const dir = path.join(__dirname, '..', 'blender', 'sources', 'polyhaven', name);
    fs.mkdirSync(dir, { recursive: true });
    const list = [[path.basename(new URL(g.url).pathname), g.url], ...Object.entries(g.include || {}).map(([p, f]) => [p, f.url])];
    for (const [rel, url] of list) {
      const out = path.join(dir, rel);
      if (!out.startsWith(dir)) throw new Error('chemin refusé : ' + rel);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, await get(url));
    }
    console.log(name, ':', list.length, 'fichiers');
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
