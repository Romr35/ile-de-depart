# ============================================================
#  Modèles refaits avec Hunyuan3D-2 (forme + texture générées par IA
#  à partir d'une image de référence, voir C:\AI\Hunyuan3D\jeu).
#
#  Sources (pas dans Git, trop lourdes) :
#    blender/sources/hunyuan/<nom>.glb   modèle Hunyuan brut
#    blender/sources/ancien/<nom>.glb    ancien modèle du jeu (gabarit)
#  Si une source manque, le modèle fait à la main (m_*.py) reste utilisé.
#
#  Pour chaque modèle :
#   1. on cherche la rotation (parmi les 24 rotations d'un cube, ou les 4
#      autour de Z pour ce qui tient debout) qui colle le mieux à l'ancien
#      modèle (distance entre nuages de points) ;
#   2. on le met à la même taille et à la même place que l'ancien
#      (même boîte englobante : poignées des outils à l'origine, etc.) ;
#   3. on l'allège et on copie sa texture dans assets/textures/hy_<nom>.jpg ;
#   4. personnages, zombies et animaux reçoivent un squelette (voir hy_rig.py).
# ============================================================
import math
import os
import random

import bpy
from mathutils import Matrix, Vector, kdtree

import kit
from kit import model, decimate
from materials import MATERIALS

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'sources', 'hunyuan')
OLD = os.path.join(HERE, 'sources', 'ancien')

# Budget de triangles et taille de texture par famille
ITEMS = {'axe', 'knife', 'pipe', 'bat', 'machete', 'silver_blade', 'pickaxe', 'crowbar', 'sledge',
         'chainsaw', 'drill', 'fishing_rod', 'pistol', 'shotgun', 'rifle', 'hat_wide', 'cap'}
BIG = {'building_s', 'building_l', 'base_1', 'base_2', 'base_3', 'base_4', 'base_5', 'mine_entrance',
       'pier', 'gazebo', 'camp'}
ANIMALS = {'deer', 'boar', 'rabbit', 'fish'}
# Rotation ajoutée après la recherche automatique (ouverture de la mine vers l'avant, -Y ;
# perceuse : la plus grande longueur n'est pas celle du foret)
EXTRA_ROT = {'mine_entrance': Matrix.Rotation(math.pi / 2, 4, 'Z'),
             'drill': Matrix.Rotation(-math.pi / 2, 4, 'X')}           # foret vers l'avant, poignée en bas


def is_human(n):
    return n in ('survivor', 'soldier') or n.startswith('zombie')


def budget(n):
    if n in ITEMS:
        return 1500, 512
    if n in BIG:
        return 8000, 2048
    if is_human(n):
        return 9000, 2048          # vus de très près en vue à la 1re personne
    if n in ANIMALS:
        return 5000, 1024
    return 4000, 1024


def _rotations(upright):
    """Rotations du cube (24) ou seulement les 4 autour de Z."""
    out = []
    zs = [Matrix.Rotation(k * math.pi / 2, 4, 'Z') for k in range(4)]
    if upright:
        return zs
    bases = [Matrix.Identity(4), Matrix.Rotation(math.pi / 2, 4, 'X'), Matrix.Rotation(math.pi, 4, 'X'),
             Matrix.Rotation(-math.pi / 2, 4, 'X'), Matrix.Rotation(math.pi / 2, 4, 'Y'),
             Matrix.Rotation(-math.pi / 2, 4, 'Y')]
    for b in bases:
        for z in zs:
            out.append(z @ b)
    return out


def _bbox(pts):
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def _fit(pts, lo_t, hi_t):
    """Échelle uniforme + translation qui posent pts dans la boîte (lo_t, hi_t)."""
    lo, hi = _bbox(pts)
    d, dt = hi - lo, hi_t - lo_t
    ratios = [dt[i] / d[i] for i in range(3) if d[i] > 1e-4 and dt[i] > 1e-3]
    k = math.exp(sum(math.log(r) for r in ratios) / len(ratios))
    c, ct = (lo + hi) / 2, (lo_t + hi_t) / 2
    return k, ct - c * k


def _sample(pts, n, seed=1):
    rnd = random.Random(seed)
    return pts if len(pts) <= n else rnd.sample(pts, n)


def _chamfer(a, tree_b, b, tree_a):
    da = sum(tree_b.find(p)[2] for p in a) / len(a)
    db = sum(tree_a.find(p)[2] for p in b) / len(b)
    return da + db


def _tree(pts):
    t = kdtree.KDTree(len(pts))
    for i, p in enumerate(pts):
        t.insert(p, i)
    t.balance()
    return t


def old_points(name):
    """Sommets (repère monde) de l'ancien modèle, posé comme dans le jeu."""
    path = os.path.join(OLD, name + '.glb')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    pts = []
    for o in new:
        # L'import glTF crée une sphère de 2 m pour dessiner les os (collection glTF_not_exported) :
        # elle ne fait pas partie du modèle, sinon les zombies à squelette sortaient deux fois trop grands
        if o.type == 'MESH' and not any(c.name == 'glTF_not_exported' for c in o.users_collection):
            dg = bpy.context.evaluated_depsgraph_get()
            me = o.evaluated_get(dg).to_mesh()
            pts += [o.matrix_world @ v.co for v in me.vertices]
            o.evaluated_get(dg).to_mesh_clear()
    nodes = {o.name: o.matrix_world.translation.copy() for o in new}
    for o in new:
        if o.type == 'ARMATURE':
            for b in o.data.bones:
                nodes[b.name] = o.matrix_world @ b.head_local
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return pts, nodes


def import_hy(name):
    """Maillage Hunyuan d'un seul tenant, transformations appliquées."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + '.glb'), merge_vertices=True)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    ob = meshes[0]
    if len(meshes) > 1:
        with bpy.context.temp_override(active_object=ob, object=ob, selected_objects=meshes,
                                       selected_editable_objects=meshes):
            bpy.ops.object.join()
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob],
                                   selected_editable_objects=[ob]):
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    while len(ob.data.uv_layers) > 1:
        ob.data.uv_layers.remove(ob.data.uv_layers[-1])
    # Recoudre les coutures de texture (les UV restent par coin de face) : sinon, en allégeant,
    # chaque bord de couture bouge de son côté et des fentes s'ouvrent sur l'intérieur du modèle
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def place(ob, name, old_pts, upright, by_height=False):
    """Oriente et pose le maillage Hunyuan comme l'ancien modèle."""
    me = ob.data
    pts = [v.co.copy() for v in me.vertices]
    a = _sample(pts, 1500, 2)
    b = _sample(old_pts, 1500, 3)
    lo_t, hi_t = _bbox(old_pts)
    tb = _tree(b)
    best = None
    # Personnages : image de face, donc l'avant de Hunyuan est déjà celui du jeu
    # (de face et de dos se ressemblent trop pour la recherche automatique)
    for R in ([Matrix.Identity(4)] if is_human(name) else _rotations(upright)):
        r3 = R.to_3x3()
        ra = [r3 @ p for p in a]
        k, t = _fit(ra, lo_t, hi_t)
        fa = [p * k + t for p in ra]
        score = _chamfer(fa, tb, b, _tree(fa))
        if best is None or score < best[0]:
            best = (score, R, k)
    _, R, k = best
    print('   rotation : %s' % [round(x, 2) for x in R.to_euler()])
    if name in EXTRA_ROT:            # la forme ne dit pas où est l'avant : réglé à la main
        R = EXTRA_ROT[name] @ R
    me.transform(R)
    k, t = _fit([v.co for v in me.vertices], lo_t, hi_t)
    if not upright:                  # outils : même longueur que l'ancien (la poignée tombe dans la main)
        lo, hi = _bbox([v.co for v in me.vertices])
        ax = max(range(3), key=lambda i: hi_t[i] - lo_t[i])
        k = (hi_t[ax] - lo_t[ax]) / (hi[ax] - lo[ax])
        t = (lo_t + hi_t) / 2 - (lo + hi) / 2 * k
    if by_height:                    # personnages : même taille que l'ancien, centrés
        lo, hi = _bbox([v.co for v in me.vertices])
        k = (hi_t.z - lo_t.z) / (hi.z - lo.z)
        t = Vector(((lo_t.x + hi_t.x) / 2, (lo_t.y + hi_t.y) / 2, 0)) - Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0)) * k
    me.transform(Matrix.Translation(t) @ Matrix.Scale(k, 4))
    if name in BIG:                  # bâtiments : même emprise au sol que l'ancien (collisions), hauteur bornée
        lo, hi = _bbox([v.co for v in me.vertices])
        kx = (hi_t.x - lo_t.x) / (hi.x - lo.x)
        ky = (hi_t.y - lo_t.y) / (hi.y - lo.y)
        kf = math.sqrt(kx * ky)
        h, ht = (hi.z - lo.z) * kf, hi_t.z - lo_t.z
        kz = kf * min(1.0, 1.3 * ht / h)
        c, ct = (lo + hi) / 2, (lo_t + hi_t) / 2
        me.transform(Matrix.Translation((ct.x, ct.y, 0)) @ Matrix.Diagonal((kf, kf, kz, 1)) @
                     Matrix.Translation((-c.x, -c.y, 0)))
    if upright:                      # posé au sol comme l'ancien
        lo, _ = _bbox([v.co for v in me.vertices])
        me.transform(Matrix.Translation((0, 0, lo_t.z - lo.z)))
    me.update()
    return best[0]


def texture(ob, name, size):
    """Texture générée -> assets/textures/hy_<nom>.jpg, matériau hy_<nom>."""
    src = None
    for slot in ob.material_slots:
        if slot.material and slot.material.node_tree:
            n = next((n for n in slot.material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None)
            if n:
                src = n.image
                break
    tex = 'hy_' + name
    if src is not None:
        if src.size[0] != size:
            src.scale(size, size)
        out = bpy.data.images.new(tex + '_bake', size, size, alpha=False)
        out.pixels.foreach_set(_pixels(src))
        kit.save_jpeg(out, tex)
        bpy.data.images.remove(out)
    old = [s.material for s in ob.material_slots]
    ob.data.materials.clear()
    ob.data.materials.append(kit.material(tex))
    for m in old:
        if m and m.users == 0:
            bpy.data.materials.remove(m)


def _pixels(img):
    import numpy as np
    px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    return px


def build(name):
    tris_max, tex_size = budget(name)
    upright = name not in ITEMS
    old_pts, nodes = old_points(name)
    ob = import_hy(name)
    place(ob, name, old_pts, upright, by_height=is_human(name))
    texture(ob, name, tex_size)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tris > tris_max:
        decimate(ob, tris_max / tris)
    for p in ob.data.polygons:
        p.use_smooth = True
    ob['keep_uv'] = True
    ob.name = name
    if is_human(name) or name in ANIMALS:
        import hy_rig
        hy_rig.rig(ob, name, nodes)
    # Rien d'autre dans la scène (l'import glTF laisse parfois une sphère de forme d'os)
    keep = {ob, ob.parent}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    return ob


def _register(name):
    def fn():
        build(name)
    return fn


def names():
    if not os.path.isdir(SRC):
        return []
    # Le soldat garde son modèle (hunyuan.py : squelette réglé à la main, même texture hy_soldier)
    return sorted(f[:-4] for f in os.listdir(SRC)
                  if f.endswith('.glb') and f != 'soldier.glb' and os.path.exists(os.path.join(OLD, f)))


for _n in names():
    MATERIALS['hy_' + _n] = dict(tex='hy_' + _n, color='#ffffff', rough=0.85, atlas=True)
    model(_n, 'hunyuan')(_register(_n))
