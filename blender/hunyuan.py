# ============================================================
#  Soldat du joueur fait avec Hunyuan3D-2 (maillage + texture générés
#  par IA, voir blender/sources/soldat_hunyuan.glb).
#
#  Os en plus pour une animation plus souple : shinL/shinR (genoux),
#  foreL/foreR (coudes), chest (buste) et head (tête).
#  Le jeu anime les humains en tournant des nœuds nommés legL, legR,
#  body, armL, armR (+ les repères hand et hat). Ici ces nœuds sont les
#  os d'un squelette : le maillage d'un seul tenant est « habillé »
#  (skinning), avec des poids calculés d'après la forme du soldat.
#  Tous les os ont une orientation neutre, comme les pièces des autres
#  personnages : rotation.x tourne une jambe ou un bras pareil.
#
#  Mesures (soldat ramené à 1,25 de haut, l'avant regarde -Y) :
#    entrejambe 0,545 / hanches 0,57 / épaules 0,915 / mains 0,55-0,71
# ============================================================
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

import kit

SOURCE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sources', 'soldat_hunyuan.glb')
TEXTURE = 'hy_soldier'          # assets/textures/hy_soldier.png (+ matériau du même nom)
HEIGHT = 1.25
TRIS = 12000                    # budget du maillage allégé
TEX_SIZE = 1024

HIP = Vector((0.09, 0.0, 0.575))
SHOULDER = Vector((0.185, 0.015, 0.915))
HAND = Vector((0.19, -0.065, 0.585))
HAT = Vector((0.0, -0.012, 1.22))
KNEE = Vector((0.115, -0.005, 0.32))     # genoux (shinL / shinR)
ELBOW = Vector((0.19, 0.0, 0.765))       # coudes (foreL / foreR)
WAIST = Vector((0.0, 0.0, 0.70))         # taille : le buste (chest) tourne au-dessus
NECK = Vector((0.0, 0.0, 1.04))          # cou : la tête (head)
BONES = ('body', 'chest', 'head', 'legL', 'legR', 'shinL', 'shinR', 'armL', 'armR', 'foreL', 'foreR')


def available():
    return os.path.exists(SOURCE)


def _smooth(a, b, t):
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    t = (t - a) / (b - a)
    return t * t * (3 - 2 * t)


def _lerp_table(table, z):
    """Interpolation linéaire dans [(z, valeur), ...] trié par z."""
    if z <= table[0][0]:
        return table[0][1]
    for (z0, v0), (z1, v1) in zip(table, table[1:]):
        if z <= z1:
            return v0 + (v1 - v0) * (z - z0) / (z1 - z0)
    return table[-1][1]


# Bord extérieur du tronc (|x|) selon la hauteur : au-delà, c'est le bras
ARM_EDGE = [(0.55, 0.157), (0.62, 0.152), (0.70, 0.146), (0.85, 0.142), (0.95, 0.15)]


def _weights(co, arm_override=None):
    """Poids des os (BONES) d'un sommet."""
    x, y, z = co
    ax = abs(x)
    if arm_override is None:
        arm = _smooth(-0.005, 0.005, ax - _lerp_table(ARM_EDGE, z))
        arm *= _smooth(0.538, 0.552, z)
    else:
        arm = arm_override
    arm *= 1.0 - _smooth(0.90, 0.985, z)
    rest = 1.0 - arm
    leg = (1.0 - _smooth(0.50, 0.63, z)) * rest
    side = _smooth(-0.02, 0.02, x)          # 0 = côté -X (L), 1 = côté +X (R)
    trunk = rest - leg
    chest = _smooth(0.64, 0.76, z)          # bassin -> buste
    head = _smooth(1.0, 1.09, z)            # buste -> tête
    shin = 1.0 - _smooth(0.27, 0.37, z)     # cuisse -> tibia (genou)
    fore = 1.0 - _smooth(0.73, 0.80, z)     # bras -> avant-bras (coude)
    armL, armR = (arm, 0.0) if x < 0 else (0.0, arm)
    return {'body': trunk * (1 - chest), 'chest': trunk * chest * (1 - head), 'head': trunk * chest * head,
            'legL': leg * (1 - side) * (1 - shin), 'shinL': leg * (1 - side) * shin,
            'legR': leg * side * (1 - shin), 'shinR': leg * side * shin,
            'armL': armL * (1 - fore), 'foreL': armL * fore,
            'armR': armR * (1 - fore), 'foreR': armR * fore}


RIP_Z = 0.89     # sous les épaules, le bras est décousu du tronc là où il le touche


def _rip_arms(ob, groups):
    """Le maillage de l'IA est d'un seul tenant : la main touche la cuisse, le bras touche
    le gilet. Sinon, quand le bras se lève, des triangles s'étirent de la main à la cuisse.
    Chaque face va au bras ou au tronc ; on découd le long de la frontière (sous l'épaule)
    et chaque côté prend des poids francs."""
    me = ob.data
    gi = {n: g.index for n, g in groups.items()}
    bm = bmesh.new()
    bm.from_mesh(me)
    dl = bm.verts.layers.deform.verify()
    flag = bm.faces.layers.int.new('bras')

    def armw(v):
        d = v[dl]
        return sum(d.get(gi[n], 0.0) for n in ('armL', 'armR', 'foreL', 'foreR'))

    for f in bm.faces:
        f[flag] = 1 if sum(armw(v) for v in f.verts) / len(f.verts) > 0.5 else 0
    # Pas de petits îlots : un bout de gant classé « tronc » resterait sur la hanche,
    # un bout de gilet classé « bras » suivrait le bras. Ils changent de côté.
    bm.faces.index_update()
    for _ in range(3):
        seen = set()
        changed = False
        for f0 in bm.faces:
            if f0.index in seen:
                continue
            comp, stack = [], [f0]
            seen.add(f0.index)
            while stack:
                f = stack.pop()
                comp.append(f)
                for e in f.edges:
                    for g in e.link_faces:
                        if g.index not in seen and g[flag] == f0[flag]:
                            seen.add(g.index)
                            stack.append(g)
            if len(comp) < 150:
                for f in comp:
                    f[flag] = 1 - f[flag]
                changed = True
        if not changed:
            break
    cut = [e for e in bm.edges if len(e.link_faces) == 2
           and e.link_faces[0][flag] != e.link_faces[1][flag]
           and max(v.co.z for v in e.verts) < RIP_Z]
    bmesh.ops.split_edges(bm, edges=cut)
    for v in bm.verts:
        if v.co.z >= RIP_Z or not v.link_faces:
            continue
        kinds = {f[flag] for f in v.link_faces}
        if len(kinds) != 1:
            continue
        w = _weights(v.co, arm_override=1.0 if 1 in kinds else 0.0)
        d = v[dl]
        for k in list(d.keys()):
            del d[k]
        for n, x in w.items():
            if x > 0.002:
                d[gi[n]] = x
    bm.faces.layers.int.remove(flag)
    bm.to_mesh(me)
    bm.free()
    return len(cut)


def _import_mesh():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SOURCE, merge_vertices=True)
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == 'MESH')
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob],
                                   selected_editable_objects=[ob]):
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    ob.data.transform(ob.matrix_world)
    ob.parent = None
    ob.matrix_world = Matrix.Identity(4)
    for o in new:
        if o is not ob:
            bpy.data.objects.remove(o, do_unlink=True)
    vs = [v.co for v in ob.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    s = HEIGHT / (hi.z - lo.z)
    c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    ob.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation(-c))
    ob.data.update()
    while len(ob.data.uv_layers) > 1:
        ob.data.uv_layers.remove(ob.data.uv_layers[-1])
    return ob


def _bake_texture(ob):
    """Copie la texture générée, réduite à TEX_SIZE, dans assets/textures."""
    src = None
    for slot in ob.material_slots:
        if slot.material and slot.material.node_tree:
            n = next((n for n in slot.material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None)
            if n:
                src = n.image
                break
    if src is None:
        return
    if src.size[0] != TEX_SIZE:
        src.scale(TEX_SIZE, TEX_SIZE)
    out = bpy.data.images.new(TEXTURE + '_bake', TEX_SIZE, TEX_SIZE, alpha=False)
    px = list(src.pixels[:])
    out.pixels[:] = px
    out.filepath_raw = os.path.join(kit.TEX_DIR, TEXTURE + '.png')
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)


def _armature():
    data = bpy.data.armatures.new('soldier')
    arm = bpy.data.objects.new('soldier', data)
    bpy.context.scene.collection.objects.link(arm)
    vl = bpy.context.view_layer
    vl.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = data.edit_bones

    def bone(name, head, parent=None, deform=True):
        b = eb.new(name)
        b.head = Vector(head)
        # Os dressé vers +Z : après la conversion de l'export (Z haut -> Y haut),
        # son nœud glTF n'a aucune rotation, comme les pièces des autres personnages.
        b.tail = Vector(head) + Vector((0, 0, 0.06))
        b.roll = 0.0
        b.parent = parent
        b.use_connect = False
        b.use_deform = deform
        return b

    m = lambda v, sx: (sx * v.x, v.y, v.z)
    body = bone('body', (0, 0, 0))
    chest = bone('chest', WAIST, body)
    head = bone('head', NECK, chest)
    for side, sx in (('L', -1), ('R', 1)):
        leg = bone('leg' + side, m(HIP, sx))
        bone('shin' + side, m(KNEE, sx), leg)
        upper = bone('arm' + side, m(SHOULDER, sx), chest)
        fore = bone('fore' + side, m(ELBOW, sx), upper)
        if side == 'R':
            bone('hand', HAND, fore, deform=False)
    bone('hat', HAT, head, deform=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def _armbands(ob):
    """Brassards (c_band, couleur du joueur en coop) : une copie des faces du haut
    du bras, décollée de quelques millimètres."""
    me = ob.data
    band = kit.material('c_band')
    me.materials.append(band)
    idx = len(me.materials) - 1
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    faces = [f for f in bm.faces
             if all(0.80 <= v.co.z <= 0.835 and abs(v.co.x) > _lerp_table(ARM_EDGE, v.co.z) + 0.004 for v in f.verts)]
    res = bmesh.ops.duplicate(bm, geom=faces)
    new_faces = [g for g in res['geom'] if isinstance(g, bmesh.types.BMFace)]
    new_verts = {v for f in new_faces for v in f.verts}
    bm.normal_update()
    for v in new_verts:
        v.co += v.normal * 0.006
    for f in new_faces:
        f.material_index = idx
    bm.to_mesh(me)
    bm.free()


def _rifle_on_back(ob, rifle_parts):
    """Fusil en bandoulière dans le dos, collé au gilet (pièces du fusil du jeu)."""
    th = -0.8
    d = Vector((math.cos(th), 0, -math.sin(th)))
    c = Vector((0.0, 0.0, 0.8))
    back = 0.0
    for t in [i / 20 - 0.35 for i in range(18)]:
        p = c + d * t
        ys = [v.co.y for v in ob.data.vertices if (Vector((v.co.x, 0, v.co.z)) - Vector((p.x, 0, p.z))).length < 0.04]
        if ys:
            back = max(back, max(ys))
    M = Matrix.Translation(Vector((c.x, back + 0.03, c.z))) @ Matrix.Rotation(th, 4, 'Y')
    parts = rifle_parts(M)
    rifle = kit.join(parts, 'fusil')
    vg = rifle.vertex_groups.new(name='chest')
    vg.add(list(range(len(rifle.data.vertices))), 1.0, 'REPLACE')
    kit.finish(rifle)
    rifle.data.uv_layers[0].name = ob.data.uv_layers[0].name   # une seule carte UV après join
    return rifle


def build(rifle_parts=None):
    """Construit le soldat dans la scène (racine = squelette 'soldier')."""
    ob = _import_mesh()
    _bake_texture(ob)
    old = [s.material for s in ob.material_slots]
    ob.data.materials.clear()
    ob.data.materials.append(kit.material(TEXTURE))
    for m in old:
        if m and m.users == 0:
            bpy.data.materials.remove(m)

    # Allègement
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tris > TRIS:
        kit.decimate(ob, TRIS / tris)
    for p in ob.data.polygons:
        p.use_smooth = True

    # Poids des os (avant les brassards : leurs faces copiées gardent les poids du bras)
    groups = {n: ob.vertex_groups.new(name=n) for n in BONES}
    for v in ob.data.vertices:
        for n, w in _weights(v.co).items():
            if w > 0.002:
                groups[n].add([v.index], w, 'REPLACE')
    _rip_arms(ob, groups)
    _armbands(ob)
    parts = [ob]
    if rifle_parts is not None:
        parts.append(_rifle_on_back(ob, rifle_parts))
    ob = kit.join(parts, 'soldier_mesh')
    ob['keep_uv'] = True

    arm = _armature()
    ob.parent = arm
    mod = ob.modifiers.new('squelette', 'ARMATURE')
    mod.object = arm
    return arm
