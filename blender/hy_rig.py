# ============================================================
#  Squelette des modèles Hunyuan qui bougent (voir m_hy.py).
#
#  Le jeu anime en tournant des nœuds nommés :
#   - humains / zombies : body, legL, legR, armL, armR (+ chest, head,
#     shinL/R, foreL/R pour le soldat) et les repères hand, hat ;
#   - animaux : legFL, legFR, legBL, legBR, head.
#  Les articulations sont prises sur l'ancien modèle (mêmes places).
#
#  Les poids viennent d'un squelette provisoire aux os bien orientés
#  (le long des membres) : poids automatiques de Blender (chaleur), ou
#  à défaut distance aux os. Le squelette final a des os neutres
#  (dressés vers +Z, sans rotation), comme les pièces des autres modèles.
# ============================================================
import bmesh
import bpy
from mathutils import Vector, kdtree


def _seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


def _armature(name, bones, neutral):
    """bones : [(nom, tête, queue, parent, déforme)]"""
    data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(arm)
    vl = bpy.context.view_layer
    for o in bpy.context.selected_objects:
        o.select_set(False)
    vl.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = data.edit_bones
    made = {}
    for n, head, tail, parent, deform in bones:
        b = eb.new(n)
        b.head = Vector(head)
        b.tail = Vector(head) + Vector((0, 0, 0.06)) if neutral else Vector(tail)
        b.roll = 0.0
        b.parent = made.get(parent)
        b.use_connect = False
        b.use_deform = deform
        made[n] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def _welded_copy(ob):
    """Copie recousue (les coutures de texture séparent les sommets : la chaleur a besoin d'un maillage fermé)."""
    me = ob.data.copy()
    cp = bpy.data.objects.new(ob.name + '_soude', me)
    bpy.context.scene.collection.objects.link(cp)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(me)
    bm.free()
    for g in list(cp.vertex_groups):
        cp.vertex_groups.remove(g)
    return cp


def _copy_weights(src, dst):
    """Poids de src vers dst, sommet le plus proche (mêmes positions)."""
    tree = kdtree.KDTree(len(src.data.vertices))
    for v in src.data.vertices:
        tree.insert(v.co, v.index)
    tree.balance()
    names = {g.index: g.name for g in src.vertex_groups}
    groups = {n: dst.vertex_groups.new(name=n) for n in names.values()}
    for v in dst.data.vertices:
        _, i, _ = tree.find(v.co)
        for g in src.data.vertices[i].groups:
            groups[names[g.group]].add([v.index], g.weight, 'REPLACE')


def _drop_far(ob, deform):
    """Retire les poids des os loin du sommet (bout de bois lié à une patte : il s'envolerait)."""
    segs = [(b[0], Vector(b[1]), Vector(b[2])) for b in deform]
    H = max(v.co.z for v in ob.data.vertices) - min(v.co.z for v in ob.data.vertices)
    names = {g.index: g.name for g in ob.vertex_groups}
    groups = {g.name: g for g in ob.vertex_groups}
    n = 0
    for v in ob.data.vertices:
        ds = {s[0]: _seg_dist(v.co, s[1], s[2]) for s in segs}
        dmin = min(ds.values())
        ws = [(names[g.group], g.weight) for g in v.groups]
        keep = [(b, w) for b, w in ws if ds.get(b, 0) <= dmin * 2.0 + 0.06 * H]
        if len(keep) == len(ws):
            continue
        if not keep:
            keep = [(min(ds, key=ds.get), 1.0)]
        s = sum(w for _, w in keep) or 1.0
        for b, _ in ws:
            groups[b].remove([v.index])
        for b, w in keep:
            (groups.get(b) or ob.vertex_groups.new(name=b)).add([v.index], w / s, 'REPLACE')
        n += 1
    print('   sommets nettoyés (os lointains) :', n)


def _weights(ob, bones):
    """Poids automatiques (chaleur) sur un squelette provisoire, sinon distance aux os."""
    tmp = _armature('tmp_rig', bones, neutral=False)
    cp = _welded_copy(ob)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    cp.select_set(True)
    tmp.select_set(True)
    bpy.context.view_layer.objects.active = tmp
    ok = True
    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    except Exception:
        ok = False
    deform = [b for b in bones if b[4]]
    if ok:
        empty = [v for v in cp.data.vertices if not v.groups]
        print('   sommets sans poids : %d / %d' % (len(empty), len(cp.data.vertices)))
        ok = len(empty) < len(cp.data.vertices) * 0.25
        if ok and empty:             # morceaux détachés (bois, pointes...) : chaque morceau suit l'os le plus proche
            segs = [(b[0], Vector(b[1]), Vector(b[2])) for b in deform]
            gr = {g.name: g for g in cp.vertex_groups}
            empty_set = {v.index for v in empty}
            nbr = {i: [] for i in empty_set}
            for e in cp.data.edges:
                a, b = e.vertices
                if a in empty_set and b in empty_set:
                    nbr[a].append(b)
                    nbr[b].append(a)
            seen = set()
            for start in empty_set:
                if start in seen:
                    continue
                comp, stack = [], [start]
                seen.add(start)
                while stack:
                    i = stack.pop()
                    comp.append(i)
                    for j in nbr[i]:
                        if j not in seen:
                            seen.add(j)
                            stack.append(j)
                c = sum((cp.data.vertices[i].co for i in comp), Vector()) / len(comp)
                bn = min(segs, key=lambda s: _seg_dist(c, s[1], s[2]))[0]
                g = gr.get(bn) or cp.vertex_groups.new(name=bn)
                gr[bn] = g
                g.add(comp, 1.0, 'REPLACE')
    if ok:
        # Lissage (sur la copie recousue, d'un seul tenant) puis 4 os au plus par sommet, total 1
        for o in bpy.context.selected_objects:
            o.select_set(False)
        cp.select_set(True)
        bpy.context.view_layer.objects.active = cp
        bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
        bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.5, repeat=4)
        bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        for g in list(ob.vertex_groups):
            ob.vertex_groups.remove(g)
        _copy_weights(cp, ob)
        _drop_far(ob, deform)
    me = cp.data
    bpy.data.objects.remove(cp, do_unlink=True)
    bpy.data.meshes.remove(me)
    if not ok:                       # repli : 1 / distance^4 aux segments des os
        for g in list(ob.vertex_groups):
            ob.vertex_groups.remove(g)
        groups = {b[0]: ob.vertex_groups.new(name=b[0]) for b in deform}
        segs = [(b[0], Vector(b[1]), Vector(b[2])) for b in deform]
        for v in ob.data.vertices:
            ds = [(n, _seg_dist(v.co, a, c)) for n, a, c in segs]
            ds.sort(key=lambda x: x[1])
            ws = [(n, 1.0 / max(d, 1e-3) ** 4) for n, d in ds[:3]]
            s = sum(w for _, w in ws)
            for n, w in ws:
                if w / s > 0.01:
                    groups[n].add([v.index], w / s, 'REPLACE')
    for m in list(ob.modifiers):
        ob.modifiers.remove(m)
    ob.parent = None
    ob.matrix_world.identity()
    bpy.data.objects.remove(tmp, do_unlink=True)
    print('   poids :', 'chaleur' if ok else 'distance')


def _finish(ob, name, bones):
    arm = _armature(name, bones, neutral=True)
    ob.parent = arm
    mod = ob.modifiers.new('squelette', 'ARMATURE')
    mod.object = arm
    ob.name = name + '_mesh'
    return arm


def _human_bones(ob, nodes):
    vs = [v.co for v in ob.data.vertices]
    top = max(v.z for v in vs)
    g = lambda n, d: Vector(nodes[n]) if n in nodes else Vector(d)
    H = top
    legL, legR = g('legL', (-0.09 * H / 1.25, 0, 0.46 * H)), g('legR', (0.09 * H / 1.25, 0, 0.46 * H))
    armL, armR = g('armL', (-0.18 * H / 1.25, 0, 0.73 * H)), g('armR', (0.18 * H / 1.25, 0, 0.73 * H))
    hand = g('hand', (armR.x, armR.y - 0.05, 0.47 * H))
    hat = g('hat', (0, 0, top - 0.04))
    hipz = (legL.z + legR.z) / 2
    shz = (armL.z + armR.z) / 2
    waist = Vector((0, 0, hipz + (shz - hipz) * 0.4))
    neck = Vector((0, 0, shz + 0.07 * H))
    bones = [('body', (0, 0, hipz - 0.05 * H), waist, None, True),
             ('chest', waist, neck, 'body', True),
             ('head', neck, (0, 0, top), 'chest', True)]
    for s, leg, armv in (('L', legL, armL), ('R', legR, armR)):
        knee = Vector((leg.x, leg.y, leg.z * 0.52))
        foot = Vector((leg.x, leg.y - 0.03, 0.03))
        wrist = Vector((hand.x if s == 'R' else -hand.x, hand.y, hand.z))
        elbow = (armv + wrist) / 2
        bones += [('leg' + s, leg, knee, None, True), ('shin' + s, knee, foot, 'leg' + s, True),
                  ('arm' + s, armv, elbow, 'chest', True), ('fore' + s, elbow, wrist, 'arm' + s, True)]
    bones += [('hand', hand, hand + Vector((0, 0, -0.05)), 'foreR', False),
              ('hat', hat, hat + Vector((0, 0, 0.05)), 'head', False)]
    return bones


def _animal_bones(ob, nodes):
    vs = [v.co for v in ob.data.vertices]
    lo_y, hi_y = min(v.y for v in vs), max(v.y for v in vs)
    top = max(v.z for v in vs)
    legs = [Vector(nodes[n]) for n in ('legFL', 'legFR', 'legBL', 'legBR') if n in nodes]
    if legs:                                      # corps : des hanches aux épaules, à leur hauteur
        z = sum(p.z for p in legs) / len(legs) + 0.04 * top
        bones = [('body', (0, max(p.y for p in legs), z), (0, min(p.y for p in legs), z), None, True)]
    else:
        bones = [('body', (0, hi_y * 0.6, top * 0.6), (0, lo_y * 0.6, top * 0.6), None, True)]
    for n in ('legFL', 'legFR', 'legBL', 'legBR'):
        if n in nodes:
            p = Vector(nodes[n])
            bones.append((n, p, (p.x, p.y, 0.02), 'body', True))
    if 'head' in nodes:
        p = Vector(nodes['head'])
        tip = min(vs, key=lambda v: v.y)          # le museau (l'avant regarde -Y)
        bones.append(('head', p, tip, 'body', True))
        # os provisoire vers le haut de la tête (bois, oreilles) : fusionné avec head ensuite
        near = [v for v in vs if v.y < p.y + 0.12 * (hi_y - lo_y) and v.z > p.z]
        if near:
            crown = max(near, key=lambda v: v.z)
            bones.append(('head_haut', p, (p.x, crown.y, crown.z), 'head', True))
    return bones


def _merge_groups(ob, src, dst):
    """Ajoute les poids du groupe src à dst et supprime src."""
    gs, gd = ob.vertex_groups.get(src), ob.vertex_groups.get(dst)
    if gs is None:
        return
    if gd is None:
        gs.name = dst
        return
    for v in ob.data.vertices:
        for g in v.groups:
            if g.group == gs.index:
                gd.add([v.index], g.weight, 'ADD')
    ob.vertex_groups.remove(gs)


CHAINS = {'legFL': 'FL', 'legFR': 'FR', 'legBL': 'BL', 'legBR': 'BR'}


def _human_cleanup(ob, bones):
    """Humains : au-dessus des hanches, le torse ne suit pas les jambes ; au centre de la
    poitrine, il ne suit pas les bras (sinon le ventre se déchire quand ils bougent)."""
    B = {b[0]: Vector(b[1]) for b in bones}
    hipz = (B['legL'].z + B['legR'].z) / 2
    H = max(v.co.z for v in ob.data.vertices)
    armx = (abs(B['armL'].x) + abs(B['armR'].x)) / 2
    names = {g.index: g.name for g in ob.vertex_groups}
    groups = {g.name: g for g in ob.vertex_groups}
    legs, arms = {'legL', 'legR', 'shinL', 'shinR'}, {'armL', 'armR', 'foreL', 'foreR'}
    n = 0
    for v in ob.data.vertices:
        drop = set()
        if v.co.z > hipz + 0.03 * H:
            drop |= legs
        if abs(v.co.x) < 0.8 * armx and v.co.z > hipz:
            drop |= arms
        ws = [(names[g.group], g.weight) for g in v.groups]
        keep = [(b, w) for b, w in ws if b not in drop]
        if len(keep) == len(ws):
            continue
        if not keep:
            keep = [('chest' if v.co.z > (B['chest'].z if 'chest' in B else hipz) else 'body', 1.0)]
        s_ = sum(w for _, w in keep) or 1.0
        for b, _ in ws:
            groups[b].remove([v.index])
        for b, w in keep:
            g = groups.get(b) or ob.vertex_groups.new(name=b)
            groups[b] = g
            g.add([v.index], w / s_, 'REPLACE')
        n += 1
    print('   torse détaché des jambes et des bras :', n, 'sommets ; hanches %.2f épaules %.2f haut %.2f' % (hipz, armx, H))
    return hipz


def _cut_bridges(ob):
    """Animaux : supprime les faces qui relient deux pattes (elles feraient des filaments
    étirés quand les pattes bougent)."""
    names = {g.index: g.name for g in ob.vertex_groups}
    dom = []
    for v in ob.data.vertices:
        g = max(v.groups, key=lambda g: g.weight, default=None)
        dom.append(CHAINS.get(names.get(g.group)) if g else None)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bad = []
    for f in bm.faces:
        ch = {dom[v.index] for v in f.verts} - {None}
        if len(ch) > 1:
            bad.append(f)
    bmesh.ops.delete(bm, geom=bad, context='FACES_ONLY')
    bm.to_mesh(ob.data)
    bm.free()
    print('   faces entre deux membres supprimées :', len(bad))


def rig(ob, name, nodes):
    if name == 'fish':
        return                                    # le poisson ne marche pas : pas de squelette
    if name in ('deer', 'boar', 'rabbit'):
        bones = _animal_bones(ob, nodes)
    else:
        bones = _human_bones(ob, nodes)
    _weights(ob, bones)
    _merge_groups(ob, 'head_haut', 'head')
    bones = [b for b in bones if b[0] != 'head_haut']
    hipz = _human_cleanup(ob, bones) if 'legL' in {b[0] for b in bones} else None
    if hipz is None:                              # animaux seulement (chez les humains, couper
        _cut_bridges(ob)                          # ouvrait des trous sur l'intérieur du torse)
    else:
        # Le jeu remet body.position à 0 (+ rebond de la marche) : l'os du corps part du sol,
        # comme celui du soldat (les poids, eux, ont été calculés avec l'os aux hanches)
        bones = [('body', (0, 0, 0)) + b[2:] if b[0] == 'body' else b for b in bones]
    _finish(ob, name, bones)
