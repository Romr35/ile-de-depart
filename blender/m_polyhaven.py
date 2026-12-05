# ============================================================
#  Modèles Poly Haven (CC0, https://polyhaven.com) allégés pour le jeu.
#  Sources : blender/sources/polyhaven/<nom>/ (pas dans Git), à télécharger avec
#    node scripts/polyhaven.cjs dead_tree_trunk_02 wild_rooibos_bush
#  Si une source manque, le modèle fait à la main (m_world / m_maps) reste utilisé.
#  Textures copiées en assets/textures/ph_<nom>.png (+ _n relief, _r rugosité).
# ============================================================
import bpy, os, shutil, tempfile
import numpy as np
from mathutils import Vector
from kit import model, material, decimate, TEX_DIR

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sources', 'polyhaven')

# modèle du jeu -> source, variante gardée, taille voulue (axe, valeur), triangles visés,
#                  matériaux (nom Poly Haven contient… -> matériau du jeu)
PH = {
    'log':  dict(src='dead_tree_trunk_02', pick=None, size=('x', 0.95), tris=1400,
                 mats=[('', 'ph_log')], tex={'ph_log': 'dead_tree_trunk_02'}),
    'bush': dict(src='wild_rooibos_bush', pick='wild_rooibos_bush_b', size=('z', 0.6), tris=2600,
                 mats=[('', 'ph_bush')], tex={'ph_bush': 'wild_rooibos_bush'}),
    # Essayé : pine_sapling_small (142 000 triangles) — une fois allégé à 5 000, il perd ses aiguilles
    # et ne ressemble plus à un sapin. On garde le sapin fait à la main (m_maps.py).
}


def _short(src):
    """Copie dans un dossier au chemin court (Blender n'arrive pas à lire les chemins trop longs)."""
    d = os.path.join(tempfile.gettempdir(), 'ph_' + src)
    src_dir = os.path.abspath(os.path.join(SRC, src))
    if os.name == 'nt':
        src_dir = '\\\\?\\' + src_dir       # Windows : accepte les chemins longs
    shutil.copytree(src_dir, d, dirs_exist_ok=True)
    return d


def _gltf(src, short=False):
    d = os.path.join(SRC, src)
    if not os.path.isdir(d):
        return None
    if short:
        d = _short(src)
    for f in os.listdir(d):
        if f.endswith('.gltf'):
            return os.path.join(d, f)
    return None


def _save_textures(game, ph, src):
    """diff -> ph.png ; nor_gl -> ph_n.png ; arm (G = rugosité) -> ph_r.png"""
    d = os.path.join(_short(src), 'textures')
    os.makedirs(TEX_DIR, exist_ok=True)
    for kind, suf in (('diff', ''), ('nor_gl', '_n'), ('arm', '_r')):
        f = os.path.join(d, f'{ph}_{kind}_1k.jpg')
        src_img = bpy.data.images.load(f)
        src_img.colorspace_settings.name = 'Non-Color'      # valeurs brutes, sans conversion
        w, h = src_img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        src_img.pixels.foreach_get(px)
        if kind == 'arm':                                    # rugosité = canal vert
            g = px[1::4].copy()
            px[0::4] = g; px[2::4] = g
        img = bpy.data.images.new(game + suf, w, h, is_data=True)
        img.pixels.foreach_set(px)
        img.filepath_raw = os.path.join(TEX_DIR, game + suf + '.png')
        img.file_format = 'PNG'
        img.save()


def _build(name):
    cfg = PH[name]
    path = _gltf(cfg['src'], short=True)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    keep = [o for o in meshes if cfg['pick'] is None or o.name == cfg['pick']]
    for o in new:
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    ob = keep[0]
    ob.parent = None
    # matériaux : textures copiées, puis matériaux du jeu
    for game, ph in cfg['tex'].items():
        _save_textures(game, ph, cfg['src'])
    for slot in ob.material_slots:
        nm = slot.material.name if slot.material else ''
        for key, game in cfg['mats']:
            if key in nm:
                slot.material = material(game)
                break
    # posé au centre, au sol, à la bonne taille
    bpy.context.view_layer.update()
    pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    axis, size = cfg['size']
    k = size / (hi - lo)['xyz'.index(axis)]
    ob.location -= Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    bpy.context.view_layer.update()
    ob.data.transform(ob.matrix_world)
    ob.matrix_world.identity()
    ob.data.transform(__import__('mathutils').Matrix.Scale(k, 4))
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tris > cfg['tris']:
        decimate(ob, cfg['tris'] / tris)
    for p in ob.data.polygons:
        p.use_smooth = True
    ob['keep_uv'] = True       # UV d'origine (texture peinte)
    ob.name = name


def _register(name):
    def fn():
        _build(name)
    return fn


for _n, _c in PH.items():
    if _gltf(_c['src']):
        model(_n, 'world')(_register(_n))
