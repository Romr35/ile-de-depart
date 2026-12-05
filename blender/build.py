# ============================================================
#  Fabrique toutes les textures et tous les modèles 3D du jeu
#  avec Blender, en ligne de commande (sans ouvrir Blender) :
#
#    npm run models                      -> tout
#    npm run models -- textures          -> seulement les textures
#    npm run models -- models tree rock  -> seulement ces modèles
#    npm run models -- models world      -> un groupe (world, people, items, base, maps)
#    ... --preview C:\chemin\apercu.png  -> en plus, une image de tous les modèles faits
#
#  Sorties : assets/textures/*.png, assets/models/*.glb et
#  assets/models/manifest.json (liste des modèles + matériaux).
# ============================================================
import sys, os, json, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)

import kit
import textures
from materials import MATERIALS
import m_world, m_people, m_items, m_base, m_maps  # noqa: F401 (enregistrent les modèles)
import m_polyhaven  # noqa: F401 (après : remplace tronc, buisson et sapin si les sources Poly Haven sont là)
import m_hy  # noqa: F401 (en dernier : modèles refaits avec Hunyuan3D si leurs sources sont là, voir m_hy.py)

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
preview = None
if '--preview' in args:
    i = args.index('--preview')
    preview = args[i + 1]
    del args[i:i + 2]
want_tex = not args or 'textures' in args
want_models = not args or 'models' in args
names = [a for a in args if a not in ('textures', 'models')]

t0 = time.time()
if want_tex:
    done = textures.bake_all([n for n in names if n in textures.TEXTURES] or None)
    print(f'[textures] {len(done)} : {", ".join(done)}')
    # Les matériaux déjà créés doivent recharger les nouvelles images
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)

shelf = []          # (nom, collection) pour l'aperçu
if want_models:
    if preview:
        keep = bpy.data.collections.new('apercu')
        bpy.context.scene.collection.children.link(keep)
    for name, (group, fn) in kit.MODELS.items():
        if names and name not in names and group not in names:
            continue
        kit.clear_scene(keep_collection='apercu' if preview else None)
        fn()
        kit.finish_all()
        path, tris = kit.export(name)
        print(f'[modèle] {name:16s} {tris:6d} triangles  ({group})')
        if preview:
            kit.shelve(keep, len(shelf))
            shelf.append(name)

    # Manifeste lu par le jeu (js/models.js)
    models = sorted(f[:-4] for f in os.listdir(kit.MODELS_DIR) if f.endswith('.glb'))
    with open(os.path.join(kit.MODELS_DIR, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump({'models': models, 'materials': MATERIALS}, f, ensure_ascii=False, indent=1)
    print(f'[manifeste] {len(models)} modèles, {len(MATERIALS)} matériaux')

if preview and shelf:
    kit.render_shelf(preview, len(shelf))
    print('[aperçu]', preview)
print(f'Terminé en {time.time() - t0:.1f} s')
