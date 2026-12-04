# ============================================================
#  Zombies réalistes faits à partir d'un humain MPFB (MakeHuman),
#  voir blender/sources/humain_mpfb.blend.
#
#  1. On met l'humain en posture de zombie (dos voûté, tête penchée,
#     bras le long du corps) avec son propre squelette, puis on fige
#     le maillage.
#  2. Les poids de ses ~160 os sont regroupés sur les 5 nœuds que le
#     jeu anime : legL, legR, body, armL, armR (+ repères hand et hat).
#  3. La peau (veines, bleus, morsures, sang) et le tissu (crasse,
#     sang) sont peints par Cycles dans deux textures, une seule fois
#     pour toutes les variantes (même carte UV).
#  4. Les vêtements sont des copies de la peau, décollées de quelques
#     millimètres et déchirées (trous, bords effilochés).
#
#  Matériaux : zr_zskin (teinte = colors.zskin), zr_cloth / zr_cloth2
#  (teintes = colors.cloth / cloth2), zr_shoe, zr_eye.
# ============================================================
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector, noise

import kit

SOURCE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sources', 'humain_mpfb.blend')
SKIN_TEX, CLOTH_TEX = 'zr_skin', 'zr_cloth'
EXTRA_TEX = ('zr_camo', 'zr_plaid')     # tissus à motifs (soldat, bûcheron)
SKIN_SIZE, CLOTH_SIZE = 2048, 1024
BODY_TRIS = 5200
BONES = ('body', 'legL', 'legR', 'armL', 'armR')

_baked = False      # textures déjà peintes pendant ce lancement


def available():
    return os.path.exists(SOURCE)


def _smooth(a, b, t):
    """0 en a, 1 en b (a > b possible : courbe inversée)."""
    if a == b:
        return 1.0 if t >= b else 0.0
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------
#  1. Chargement + posture
# ------------------------------------------------------------
def _load():
    with bpy.data.libraries.load(SOURCE, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in ('Human', 'Human.rig')]
    for o in dst.objects:
        bpy.context.scene.collection.objects.link(o)
    body = next(o for o in dst.objects if o.type == 'MESH')
    rig = next(o for o in dst.objects if o.type == 'ARMATURE')
    return body, rig


def _pose(rig, v):
    """Posture de zombie (angles en degrés, axes du monde : X = côté, Y = arrière, Z = haut)."""
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))

    def rot(name, axis, deg):
        pb = rig.pose.bones.get(name)
        if pb is None:
            return
        local = pb.bone.matrix_local.to_3x3().inverted() @ axis
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion(local.normalized(), math.radians(deg)) @ pb.rotation_quaternion

    h = v['hunch']
    rot('spine04', X, 4 * h)
    rot('spine03', X, 9 * h)
    rot('spine02', X, 9 * h)
    rot('spine01', X, 6 * h)
    rot('neck01', X, 6 * h)
    rot('head', X, -10 * h)
    rot('head', Y, v['tilt'])
    rot('head', Z, v['turn'])
    rot('spine02', Y, v['lean'])
    rot('jaw', X, v.get('jaw', 0))          # bouche ouverte (hurleur)
    # Bras le long du corps (le jeu les lève devant lui), coudes un peu pliés
    for s, sx in (('L', 1), ('R', -1)):
        rot('upperarm01.' + s, Y, 36 * sx)
        rot('lowerarm01.' + s, X, -10)
        rot('wrist.' + s, X, -12)
    # Genoux fléchis
    for s, d in (('L', 0), ('R', v['limp'])):
        rot('upperleg01.' + s, X, -7 - d)
        rot('lowerleg01.' + s, X, 13 + d)
        rot('foot.' + s, X, -6)
    bpy.context.view_layer.update()


def _bake_pose(body, rig):
    """Maillage figé dans la pose (clés de forme appliquées, sans subdivision ni masque)."""
    for m in body.modifiers:
        if m.type in ('SUBSURF', 'MASK'):
            m.show_viewport = False
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    me.transform(body.matrix_world)
    ob = bpy.data.objects.new('zombie_mesh', me)
    bpy.context.scene.collection.objects.link(ob)
    for g in body.vertex_groups:
        ob.vertex_groups.new(name=g.name)
    # Positions des os (monde)
    joints = {}
    for pb in rig.pose.bones:
        joints[pb.name] = (rig.matrix_world @ pb.head, rig.matrix_world @ pb.tail)
    bone_names = {b.name for b in rig.data.bones if b.use_deform}
    bpy.data.objects.remove(body, do_unlink=True)
    bpy.data.objects.remove(rig, do_unlink=True)
    return ob, joints, bone_names


# ------------------------------------------------------------
#  2. Nettoyage + poids
# ------------------------------------------------------------
def _bucket(name):
    """Os MPFB -> nœud du jeu. Le côté .L de MPFB est en +X, comme legR / armR dans le jeu."""
    base, _, side = name.partition('.')
    s = {'L': 'R', 'R': 'L'}.get(side)
    if s and base.startswith(('upperleg', 'lowerleg', 'foot', 'toe')):
        return {'leg' + s: 1.0}
    if s and base.startswith(('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')):
        return {'arm' + s: 1.0}
    if s and base == 'shoulder01':
        return {'arm' + s: 0.45, 'body': 0.55}
    return {'body': 1.0}


def _clean_and_weigh(ob, bone_names, mouth=False):
    """Enlève les aides de MPFB (garde les yeux), fait les 5 groupes du jeu
    et les groupes de masques (lèvres, ongles, cuir chevelu, yeux)."""
    gname = {g.index: g.name for g in ob.vertex_groups}
    keep_eye = {'helper-l-eye', 'helper-r-eye'}
    keep_mouth = {'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue'} if mouth else set()
    me = ob.data
    out = {n: {} for n in BONES}
    masks = {n: {} for n in ('m_lips', 'm_nails', 'm_scalp', 'm_eyeball', 'm_teeth')}
    drop = []
    for v in me.vertices:
        gs = {gname[g.group]: g.weight for g in v.groups if g.weight > 0}
        is_eye = any(n in gs for n in keep_eye)
        is_mouth = any(n in gs for n in keep_mouth)
        if not is_eye and not is_mouth and ('body' not in gs or gs.get('HelperGeometry', 0) > 0 or gs.get('JointCubes', 0) > 0):
            drop.append(v.index)
            continue
        acc = {}
        for n, w in gs.items():
            if n in bone_names:
                for k, f in _bucket(n).items():
                    acc[k] = acc.get(k, 0.0) + w * f
        tot = sum(acc.values())
        if tot <= 0:
            acc, tot = {'body': 1.0}, 1.0
        for k, w in acc.items():
            if w / tot > 0.01:
                out[k][v.index] = w / tot
        masks['m_lips'][v.index] = gs.get('lips', 0.0)
        masks['m_nails'][v.index] = max(gs.get('fingernails', 0.0), gs.get('toenails', 0.0))
        masks['m_scalp'][v.index] = gs.get('scalp', 0.0)
        masks['m_eyeball'][v.index] = 1.0 if is_eye else 0.0
        masks['m_teeth'][v.index] = (0.5 if 'helper-tongue' in gs else 1.0) if is_mouth else 0.0
    ob.vertex_groups.clear()
    for name, d in list(out.items()) + list(masks.items()):
        g = ob.vertex_groups.new(name=name)
        for i, w in d.items():
            if w > 0:
                g.add([i], w, 'REPLACE')
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in drop], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    while len(me.uv_layers) > 1:
        me.uv_layers.remove(me.uv_layers[-1])


def _normalize(ob, joints, height):
    """Ramène à `height` de haut, pieds à z = 0, centré. Renvoie la transformation."""
    zs = [v.co.z for v in ob.data.vertices]
    lo, hi = min(zs), max(zs)
    s = height / (hi - lo)
    M = Matrix.Scale(s, 4) @ Matrix.Translation(Vector((0, 0, -lo)))
    ob.data.transform(M)
    ob.data.update()
    return {k: (M @ a, M @ b) for k, (a, b) in joints.items()}


def _apply_decimate(ob, ratio):
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.ratio = ratio
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)


# ------------------------------------------------------------
#  3. Masques de peinture (attributs de couleur par sommet)
# ------------------------------------------------------------
def _group_values(ob, name):
    gi = ob.vertex_groups[name].index
    vals = [0.0] * len(ob.data.vertices)
    for v in ob.data.vertices:
        for g in v.groups:
            if g.group == gi:
                vals[v.index] = g.weight
    return vals


def _masks_light(ob, J):
    """Après l'allègement : seul le masque du globe oculaire sert encore (matériau des yeux)."""
    return


def _masks(ob, J):
    """zmask1 = (plaies, sang de la bouche, orbites, lèvres/ongles)
       zmask2 = (sang sur le tissu, crasse, cuir chevelu, globe oculaire)
       zmask3 = (lividités, coulures de sang sous les plaies, ventre verdâtre, mains et pieds nécrosés)"""
    me = ob.data
    rnd = random.Random(7)
    lips = _group_values(ob, 'm_lips')
    nails = _group_values(ob, 'm_nails')
    scalp = _group_values(ob, 'm_scalp')
    eyeb = _group_values(ob, 'm_eyeball')
    me.calc_loop_triangles() if hasattr(me, 'calc_loop_triangles') else None
    mouth = (J['jaw'][0] * 0.25 + J['jaw'][1] * 0.75) if 'jaw' in J else J['head'][0]
    eyes = [J[n][0] for n in ('eye.L', 'eye.R') if n in J]
    # Plaies : morsure au cou, avant-bras, torse, cuisse, épaule, mollet, joue
    spots = []
    verts = me.vertices
    pick = {
        'neck': J['neck01'][0].lerp(J['neck01'][1], 0.5),
        'fore': J['lowerarm01.R'][0].lerp(J['lowerarm01.R'][1], 0.55),
        'chest': J['spine02'][1] + Vector((0.06, 0, 0)),
        'thigh': J['upperleg02.L'][0] + Vector((0.07, -0.01, -0.03)),   # côté extérieur
        'shoulder': J['shoulder01.L'][1],
        'calf': J['lowerleg02.R'][0],
        'belly': J['spine04'][1] + Vector((-0.05, 0, 0)),
        'cheek': mouth + Vector((0.045, 0, 0.02)),
    }
    sizes = {'neck': 0.045, 'fore': 0.035, 'chest': 0.03, 'thigh': 0.04, 'shoulder': 0.03,
             'calf': 0.03, 'belly': 0.035, 'cheek': 0.018}
    for k, p in pick.items():
        # Point de la peau le plus proche, côté avant ou côté (selon la plaie)
        near = min(verts, key=lambda v: (v.co - p).length - (0.02 if v.normal.y < -0.2 else 0))
        spots.append((near.co.copy(), sizes[k] * rnd.uniform(0.85, 1.2)))
    c1 = me.color_attributes.new('zmask1', 'FLOAT_COLOR', 'POINT')
    c2 = me.color_attributes.new('zmask2', 'FLOAT_COLOR', 'POINT')
    c3 = me.color_attributes.new('zmask3', 'FLOAT_COLOR', 'POINT')
    neck_z = J['neck01'][0].z
    W = _weights_of(ob)
    wrist_z = J['wrist.L'][0].z
    ankle_z = J['foot.L'][0].z
    # Ventre : la décomposition commence en bas à droite de l'abdomen (côté -X)
    gut = Vector((-0.05, 0.0, J['spine04'][0].z + 0.01))
    for v in verts:
        p, n = v.co, v.normal
        w = 0.0
        cb = 0.0
        for c, r in spots:
            d = (p - c).length
            w = max(w, _smooth(r * 1.15, r * 0.2, d + noise.noise(p * 60) * r * 0.35))
            cb = max(cb, _smooth(r * 3.2, r * 0.8, d + noise.noise(p * 25) * r * 0.8))
        # Sang de la bouche : menton, cou, coulures sur le torse
        dm = (p - mouth).length
        b = _smooth(0.075, 0.02, dm + noise.noise(p * 40) * 0.015) if p.z < mouth.z + 0.015 else 0.0
        if n.y < -0.25 and mouth.z - 0.42 < p.z < mouth.z:
            width = 0.035 + 0.03 * noise.noise(Vector((p.z * 9, 3.1, 0)))
            streak = _smooth(width, width * 0.4, abs(p.x - 0.01 + 0.02 * noise.noise(Vector((p.z * 6, 0, 0)))))
            b = max(b, streak * (1 - (mouth.z - p.z) / 0.42) ** 0.7)
        cb = max(cb, b * 0.9 if p.z < neck_z else 0)
        e = max((_smooth(0.06, 0.015, (p - q).length) for q in eyes), default=0.0)
        dirt = _smooth(0.45, 0.05, p.z) + 0.35 * _smooth(0.0, 0.2, noise.noise(p * 6))
        # Lividités : le sang tombe dans le bas des jambes (et un peu dans le dos)
        livor = _smooth(0.42, 0.12, p.z) * 0.9 + (0.25 if n.y > 0.5 and p.z < neck_z else 0.0)
        # Coulures sous les plaies : du bruit qui ne dépend pas de la hauteur = traînées verticales
        drip = 0.0
        for c, r in spots:
            dz = c.z - p.z
            if -r * 0.3 < dz < r * 5 and (Vector((p.x, p.y, 0)) - Vector((c.x, c.y, 0))).length < r * 0.9:
                lines = _smooth(0.05, 0.35, noise.noise(Vector((p.x * 140, p.y * 140, 0.5))))
                drip = max(drip, lines * (1 - max(0.0, dz) / (r * 5)) ** 0.8)
        # Ventre verdâtre (devant)
        g = (p - Vector((gut.x, p.y, gut.z))).length
        abdo = _smooth(0.16, 0.04, g) * (1.0 if n.y < -0.2 else 0.0)
        # Mains et pieds nécrosés (plus foncés vers le bout des doigts)
        wv = W[v.index]
        arm = wv.get('armL', 0) + wv.get('armR', 0)
        hands = _smooth(wrist_z + 0.01, wrist_z - 0.11, p.z) if arm > 0.5 else 0.0
        hands = max(hands, _smooth(ankle_z + 0.03, ankle_z - 0.05, p.z) * 0.7)
        c3.data[v.index].color = (min(1.0, livor), drip, abdo, hands)
        c1.data[v.index].color = (w, b, e, max(lips[v.index], nails[v.index]))
        c2.data[v.index].color = (cb, min(1.0, dirt), scalp[v.index], eyeb[v.index])


# ------------------------------------------------------------
#  4. Peinture (Cycles, cuisson de la couleur dans la carte UV)
# ------------------------------------------------------------
def _nodes(kind, img, mode='color'):
    """mode : color (cuisson EMIT), normal (relief) ou rough (brillance)."""
    m = bpy.data.materials.new('bake_' + kind + '_' + mode)
    nt = m.node_tree
    nt.nodes.clear()
    N = lambda t: nt.nodes.new(t)
    L = nt.links.new
    out = N('ShaderNodeOutputMaterial')
    em = N('ShaderNodeEmission')
    tex = N('ShaderNodeTexImage')
    tex.image = img
    nt.nodes.active = tex
    co = N('ShaderNodeTexCoord').outputs['Object']

    def col(h):
        return (*kit.hex_lin(h), 1.0)

    def noise_fac(scale, detail=4.0, rough=0.55, dist=0.0):
        n = N('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        if dist:
            n.inputs['Distortion'].default_value = dist
        L(co, n.inputs['Vector'])
        return n.outputs['Fac']

    def ramp(fac, stops):
        r = N('ShaderNodeValToRGB')
        cr = r.color_ramp
        cr.elements[0].position, cr.elements[0].color = stops[0][0], stops[0][1]
        cr.elements[1].position, cr.elements[1].color = stops[-1][0], stops[-1][1]
        for p, c in stops[1:-1]:
            e = cr.elements.new(p)
            e.color = c
        L(fac, r.inputs['Fac'])
        return r.outputs['Color']

    def mix(a, b, fac, blend='MIX'):
        x = N('ShaderNodeMix')
        x.data_type = 'RGBA'
        x.blend_type = blend
        s = lambda socks, ident: next(k for k in socks if k.identifier == ident)
        for sock, val in ((s(x.inputs, 'A_Color'), a), (s(x.inputs, 'B_Color'), b), (s(x.inputs, 'Factor_Float'), fac)):
            if isinstance(val, (tuple, float, int)):
                sock.default_value = val
            else:
                L(val, sock)
        return s(x.outputs, 'Result_Color')

    def attr(name):
        a = N('ShaderNodeAttribute')
        a.attribute_name = name
        sep = N('ShaderNodeSeparateColor')
        L(a.outputs['Color'], sep.inputs['Color'])
        return sep.outputs[0], sep.outputs[1], sep.outputs[2], a.outputs['Alpha']

    def math_(op, a, b=0.0):
        x = N('ShaderNodeMath')
        x.operation = op
        for i, val in enumerate((a, b)):
            if isinstance(val, (float, int)):
                x.inputs[i].default_value = val
            else:
                L(val, x.inputs[i])
        return x.outputs[0]

    if kind == 'skin':
        wound, mblood, socket, lipnail = attr('zmask1')
        _, dirt, scalp, eyeball = attr('zmask2')
        # Peau morte marbrée : gris-vert pâle, plaques jaunâtres et grisâtres
        base = ramp(noise_fac(9, 6, 0.6), [(0.3, col('#8f957c')), (0.5, col('#aeae94')), (0.72, col('#7b8169'))])
        yellow = ramp(noise_fac(3.5, 3), [(0.45, (0, 0, 0, 1)), (0.65, (1, 1, 1, 1))])
        base = mix(base, col('#a69c78'), math_('MULTIPLY', yellow, 0.5))
        # Bleus et lividités (violacés)
        bruise = ramp(noise_fac(4.5, 4, 0.6, 0.4), [(0.5, (0, 0, 0, 1)), (0.68, (1, 1, 1, 1))])
        base = mix(base, col('#5e4c5c'), math_('MULTIPLY', bruise, 0.7))
        # Veines sombres (bords d'une texture de Voronoï, par zones)
        vor = N('ShaderNodeTexVoronoi')
        vor.feature = 'DISTANCE_TO_EDGE'
        vor.inputs['Scale'].default_value = 26
        warp = N('ShaderNodeTexNoise')
        warp.inputs['Scale'].default_value = 9
        warp.inputs['Detail'].default_value = 3
        L(co, warp.inputs['Vector'])
        L(mix(co, warp.outputs['Color'], 0.25), vor.inputs['Vector'])
        veins = ramp(vor.outputs['Distance'], [(0.0, (1, 1, 1, 1)), (0.018, (0, 0, 0, 1))])
        zone = ramp(noise_fac(2.2, 2), [(0.52, (0, 0, 0, 1)), (0.66, (1, 1, 1, 1))])
        base = mix(base, col('#4a4d63'), math_('MULTIPLY', math_('MULTIPLY', veins, zone), 0.45))
        # Taches de pourriture
        rot = ramp(noise_fac(14, 5, 0.7), [(0.6, (0, 0, 0, 1)), (0.72, (1, 1, 1, 1))])
        base = mix(base, col('#4f5236'), math_('MULTIPLY', rot, 0.65))
        # Crasse (pieds, mains, bas des jambes)
        base = mix(base, col('#5a4a37'), math_('MULTIPLY', dirt, 0.45))
        # Orbites creuses, lèvres et ongles foncés
        base = mix(base, col('#2e2224'), math_('MULTIPLY', socket, 0.9))
        base = mix(base, col('#4a3038'), math_('MULTIPLY', lipnail, 0.8))
        # Cheveux clairsemés (par plaques)
        hair = ramp(noise_fac(7, 3), [(0.3, (1, 1, 1, 1)), (0.38, (0, 0, 0, 1))])
        strands = ramp(noise_fac(240, 2), [(0.3, col('#1f1a16')), (0.7, col('#3b322a'))])
        base = mix(base, strands, math_('MULTIPLY', math_('MULTIPLY', scalp, math_('SUBTRACT', 1.0, hair)), 0.95))
        # Sang autour de la bouche (frais et séché)
        bl = ramp(noise_fac(30, 5), [(0.3, col('#6b0d0a')), (0.7, col('#2a0605'))])
        bm = math_('MINIMUM', math_('MULTIPLY', mblood, ramp(noise_fac(18, 4), [(0.25, (0.4, 0.4, 0.4, 1)), (0.6, (1, 1, 1, 1))])), 1.0)
        base = mix(base, bl, bm)
        # Plaies : bord rouge vif, centre presque noir, chair
        wc = ramp(wound, [(0.15, col('#7e1f19')), (0.45, col('#5a0f0c')), (0.75, col('#1c0504'))])
        flesh = ramp(noise_fac(80, 3), [(0.4, (0, 0, 0, 1)), (0.6, (1, 1, 1, 1))])
        wc = mix(wc, col('#8a3a30'), math_('MULTIPLY', flesh, 0.35))
        base = mix(base, wc, ramp(wound, [(0.08, (0, 0, 0, 1)), (0.25, (1, 1, 1, 1))]))
        livor, drips, abdo, necro = attr('zmask3')
        # Grain de peau et pores
        pores = noise_fac(420, 2, 0.5)
        base = mix(base, col('#6f7360'), math_('MULTIPLY', ramp(pores, [(0.45, (0, 0, 0, 1)), (0.62, (1, 1, 1, 1))]), 0.12))
        # Ventre verdâtre, lividités violacées, mains et pieds nécrosés
        blot = ramp(noise_fac(7, 4, 0.6), [(0.3, (0, 0, 0, 1)), (0.62, (1, 1, 1, 1))])
        base = mix(base, col('#55663c'), math_('MULTIPLY', math_('MULTIPLY', abdo, blot), 0.75))
        base = mix(base, col('#563649'), math_('MULTIPLY', math_('MULTIPLY', livor, blot), 0.8))
        base = mix(base, col('#3f3644'), math_('MULTIPLY', necro, 0.65))
        # Peau qui pèle : chair rosée à vif, bord blanchâtre
        pn = noise_fac(11, 5, 0.65, 0.3)
        peel = ramp(pn, [(0.69, (0, 0, 0, 1)), (0.7, (1, 1, 1, 1))])
        peel_edge = math_('SUBTRACT', ramp(pn, [(0.665, (0, 0, 0, 1)), (0.675, (1, 1, 1, 1))]), peel)
        base = mix(base, ramp(noise_fac(60, 3), [(0.35, col('#8f5a50')), (0.65, col('#b07a6a'))]), math_('MULTIPLY', peel, 0.85))
        base = mix(base, col('#d9d3c0'), math_('MULTIPLY', math_('MAXIMUM', peel_edge, 0.0), 0.6))
        # Griffures (traits fins rouge sombre, par endroits)
        wv = N('ShaderNodeTexWave')
        wv.wave_type = 'BANDS'
        wv.bands_direction = 'DIAGONAL'
        wv.inputs['Scale'].default_value = 14
        wv.inputs['Distortion'].default_value = 3
        wv.inputs['Detail'].default_value = 2
        L(co, wv.inputs['Vector'])
        lines = ramp(wv.outputs['Fac'], [(0.0, (1, 1, 1, 1)), (0.035, (0, 0, 0, 1))])
        where = ramp(noise_fac(3.2, 2), [(0.66, (0, 0, 0, 1)), (0.7, (1, 1, 1, 1))])
        scratch = math_('MULTIPLY', lines, where)
        base = mix(base, col('#5a1512'), math_('MULTIPLY', scratch, 0.85))
        # Coulures de sang séché sous les plaies
        base = mix(base, ramp(noise_fac(30, 3), [(0.3, col('#5a0b09')), (0.7, col('#260403'))]), drips)
        # Yeux laiteux
        base = mix(base, col('#c8c6ae'), eyeball)
        # Relief : pores, rides, veines en relief, plaies creusées, bords de peau qui pèle, griffures
        h = math_('MULTIPLY', pores, 0.035)
        h = math_('ADD', h, math_('MULTIPLY', noise_fac(55, 6, 0.6), 0.05))
        h = math_('ADD', h, math_('MULTIPLY', math_('MULTIPLY', veins, zone), 0.10))
        h = math_('SUBTRACT', h, math_('MULTIPLY', ramp(wound, [(0.1, (0, 0, 0, 1)), (0.6, (1, 1, 1, 1))]), 0.35))
        h = math_('ADD', h, math_('MULTIPLY', math_('MAXIMUM', peel_edge, 0.0), 0.08))
        h = math_('SUBTRACT', h, math_('MULTIPLY', peel, 0.04))
        height = math_('SUBTRACT', h, math_('MULTIPLY', scratch, 0.08))
        # Brillance : peau sèche mate, sang et plaies humides, lèvres
        r = math_('ADD', 0.66, math_('MULTIPLY', dirt, 0.18))
        r = math_('SUBTRACT', r, math_('MULTIPLY', math_('MAXIMUM', bm, drips), 0.32))
        r = math_('SUBTRACT', r, math_('MULTIPLY', ramp(wound, [(0.1, (0, 0, 0, 1)), (0.5, (1, 1, 1, 1))]), 0.42))
        r = math_('SUBTRACT', r, math_('MULTIPLY', lipnail, 0.2))
        rough = math_('ADD', r, math_('MULTIPLY', math_('SUBTRACT', noise_fac(20, 3), 0.5), 0.12))
    else:
        cblood, dirt, _, _ = attr('zmask2')
        # Tissu clair (teinté en jeu) : trame fine + plis plus sombres
        wn = noise_fac(260, 2, 0.4)
        weave = ramp(wn, [(0.35, col('#bdb9b0')), (0.65, col('#e2ded5'))])
        fn = noise_fac(5, 3, 0.5, 0.6)
        folds = ramp(fn, [(0.35, col('#8f8b84')), (0.65, (1, 1, 1, 1))])
        base = mix(weave, folds, 1.0, 'MULTIPLY')
        # Trame croisée (fils) en UV
        uvw = N('ShaderNodeTexCoord').outputs['UV']
        threads = []
        for d in ('X', 'Y'):
            t = N('ShaderNodeTexWave')
            t.wave_type = 'BANDS'
            t.bands_direction = d
            t.inputs['Scale'].default_value = 420
            L(uvw, t.inputs['Vector'])
            threads.append(t.outputs['Fac'])
        thread = math_('MULTIPLY', math_('ADD', threads[0], threads[1]), 0.5)
        base = mix(base, col('#a9a59c'), math_('MULTIPLY', thread, 0.12))
        # Usure : le haut (épaules) délavé par le soleil
        nz = N('ShaderNodeSeparateXYZ')
        L(N('ShaderNodeTexCoord').outputs['Normal'], nz.inputs[0])
        base = mix(base, col('#f2efe8'), math_('MULTIPLY', ramp(nz.outputs[2], [(0.4, (0, 0, 0, 1)), (0.9, (1, 1, 1, 1))]), 0.22))
        if kind == 'camo':        # camouflage forêt (soldat)
            pat = ramp(noise_fac(5, 2, 0.5, 0.3), [(0.42, col('#6b6a4c')), (0.43, col('#4a5233'))])
            pat = mix(pat, col('#3d3326'), ramp(noise_fac(6.5, 2, 0.5, 0.3), [(0.55, (0, 0, 0, 1)), (0.56, (1, 1, 1, 1))]))
            pat = mix(pat, col('#23241c'), ramp(noise_fac(8, 2, 0.5, 0.3), [(0.6, (0, 0, 0, 1)), (0.61, (1, 1, 1, 1))]))
            base = mix(base, pat, 1.0, 'MULTIPLY')
        elif kind == 'plaid':     # chemise à carreaux rouge et noire (bûcheron)
            uv = N('ShaderNodeTexCoord').outputs['UV']

            def bands(direction, scale, lo, hi):
                wv = N('ShaderNodeTexWave')
                wv.wave_type = 'BANDS'
                wv.bands_direction = direction
                wv.inputs['Scale'].default_value = scale
                L(uv, wv.inputs['Vector'])
                return ramp(wv.outputs['Fac'], [(lo, (0, 0, 0, 1)), (hi, (1, 1, 1, 1))])
            bx, by = bands('X', 55, 0.62, 0.66), bands('Y', 55, 0.62, 0.66)
            pat = mix(col('#9a1f1a'), col('#3a0e0c'), math_('MAXIMUM', bx, by))
            pat = mix(pat, col('#140808'), math_('MULTIPLY', bx, by))
            thin = math_('MAXIMUM', bands('X', 110, 0.95, 0.97), bands('Y', 110, 0.95, 0.97))
            pat = mix(pat, col('#c9a27a'), math_('MULTIPLY', thin, 0.6))
            base = mix(base, pat, 1.0, 'MULTIPLY')
        # Crasse et terre
        dmask = math_('MULTIPLY', dirt, ramp(noise_fac(8, 5, 0.65), [(0.3, (0.3, 0.3, 0.3, 1)), (0.7, (1, 1, 1, 1))]))
        base = mix(base, col('#6e604b'), math_('MULTIPLY', dmask, 0.75))
        grime = ramp(noise_fac(16, 6, 0.7), [(0.6, (0, 0, 0, 1)), (0.75, (1, 1, 1, 1))])
        base = mix(base, col('#4a4236'), math_('MULTIPLY', grime, 0.5))
        # Sang (autour des plaies, coulures de la bouche)
        bn = ramp(noise_fac(22, 5, 0.6), [(0.3, (0.2, 0.2, 0.2, 1)), (0.6, (1, 1, 1, 1))])
        bmask = ramp(math_('MULTIPLY', cblood, bn), [(0.2, (0, 0, 0, 1)), (0.4, (1, 1, 1, 1))])
        base = mix(base, ramp(noise_fac(40, 3), [(0.3, col('#6a1410')), (0.7, col('#3a0807'))]), bmask)
        # Relief : fils, plis, froissures ; brillance : sang séché un peu luisant
        h = math_('MULTIPLY', thread, 0.02)
        h = math_('ADD', h, math_('MULTIPLY', wn, 0.01))
        h = math_('ADD', h, math_('MULTIPLY', fn, 0.35))
        height = math_('ADD', h, math_('MULTIPLY', noise_fac(24, 5, 0.6, 0.4), 0.12))
        rough = math_('SUBTRACT', 0.93, math_('MULTIPLY', bmask, 0.35))
    if mode == 'color':
        L(base, em.inputs['Color'])
        L(em.outputs[0], out.inputs['Surface'])
    else:
        bsdf = N('ShaderNodeBsdfPrincipled')
        L(bsdf.outputs[0], out.inputs['Surface'])
        if mode == 'normal':
            bump = N('ShaderNodeBump')
            bump.inputs['Strength'].default_value = 1.0
            bump.inputs['Distance'].default_value = 0.005 if kind == 'skin' else 0.008
            L(height, bump.inputs['Height'])
            L(bump.outputs['Normal'], bsdf.inputs['Normal'])
        else:
            L(rough, bsdf.inputs['Roughness'])
    return m


def _bake_mesh(ob):
    """Copie du corps pour la cuisson, sans les yeux ni la bouche (leur UV recouvre d'autres zones)."""
    tmp = ob.copy()
    tmp.data = ob.data.copy()
    tmp.modifiers.clear()
    bpy.context.scene.collection.objects.link(tmp)
    me = tmp.data
    bm = bmesh.new()
    bm.from_mesh(me)
    eyeb = _group_values(tmp, 'm_eyeball')
    teeth = _group_values(tmp, 'm_teeth')
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i, w in enumerate(eyeb) if w > 0.5 or teeth[i] > 0.2], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    return tmp


def _run_bake(tmp, mat, img, kind, samples=1):
    me = tmp.data
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.render.bake.margin = 12
    sc.render.bake.normal_space = 'TANGENT'
    bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects:
        o.select_set(o is tmp)
    bpy.context.view_layer.objects.active = tmp
    with bpy.context.temp_override(object=tmp, active_object=tmp, selected_objects=[tmp],
                                   selected_editable_objects=[tmp]):
        bpy.ops.object.bake(type=kind, margin=12, use_clear=True)


def _pixels(img):
    import numpy as np
    a = np.empty(len(img.pixels), dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def _save(img, name):
    img.filepath_raw = os.path.join(kit.TEX_DIR, name + '.png')
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


def _new_image(name, size, data=False):
    img = bpy.data.images.new(name, size, size, alpha=False)
    if data:
        img.colorspace_settings.name = 'Non-Color'
    return img


def _bake_all(ob):
    """Toutes les textures des zombies réalistes : couleur (avec l'ombre des creux),
    relief (normal map) et brillance (roughness) pour la peau et pour le tissu."""
    import numpy as np
    tmp = _bake_mesh(ob)
    # Seule la copie compte : le reste (dont le corps d'origine, au même endroit) ne fait pas d'ombre
    hidden = [o for o in bpy.context.scene.objects if o is not tmp and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    sc = bpy.context.scene
    if sc.world is None:
        sc.world = bpy.data.worlds.new('monde')
    sc.world.light_settings.distance = 0.09
    # Occlusion ambiante (aisselles, entre les doigts, orbites…)
    ao_img = _new_image('zr_ao', SKIN_SIZE, data=True)
    plain = bpy.data.materials.new('bake_ao')
    t = plain.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = ao_img
    plain.node_tree.nodes.active = t
    _run_bake(tmp, plain, ao_img, 'AO', samples=48)
    ao = _pixels(ao_img)[:, :, 0].copy()
    if os.environ.get('ZR_DEBUG_AO'):
        ao_img.filepath_raw = os.environ['ZR_DEBUG_AO']
        ao_img.file_format = 'PNG'
        ao_img.save()
    bpy.data.images.remove(ao_img)
    bpy.data.materials.remove(plain)

    def ao_at(size):
        a = ao
        while a.shape[0] > size:
            a = (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) * 0.25
        return a

    jobs = [('skin', SKIN_TEX, SKIN_SIZE, True), ('cloth', CLOTH_TEX, CLOTH_SIZE, True)]
    jobs += [(n[3:], n, CLOTH_SIZE, False) for n in EXTRA_TEX]
    for kind, name, size, maps in jobs:
        img = _new_image(name, size)
        mat = _nodes(kind, img, 'color')
        _run_bake(tmp, mat, img, 'EMIT')
        px = _pixels(img)
        a = ao_at(size)
        shade = 0.42 + 0.58 * np.clip(a, 0, 1) ** 1.3
        px[:, :, :3] *= shade[:, :, None]
        img.pixels.foreach_set(px.ravel())
        img.update()
        _save(img, name)
        bpy.data.materials.remove(mat)
        if not maps:
            continue
        for mode, suffix, typ in (('normal', '_n', 'NORMAL'), ('rough', '_r', 'ROUGHNESS')):
            img = _new_image(name + suffix, size, data=True)
            mat = _nodes(kind, img, mode)
            _run_bake(tmp, mat, img, typ, samples=4 if typ == 'NORMAL' else 1)
            _save(img, name + suffix)
            bpy.data.materials.remove(mat)
    bpy.data.objects.remove(tmp, do_unlink=True)
    for o in hidden:
        o.hide_render = False


# ------------------------------------------------------------
#  5. Vêtements déchirés
# ------------------------------------------------------------
def _shape(ob, J, kind):
    """Corps gros (gonflé) ou maigre (coureur, hurleur) : on pousse la peau le long des normales."""
    if kind == 'normal':
        return
    W = _weights_of(ob)
    teeth = _group_values(ob, 'm_teeth')
    eyeb = _group_values(ob, 'm_eyeball')
    neck = J['neck01'][0].z
    wrist = J['wrist.L'][0].z
    ankle = J['foot.L'][0].z
    bz = J['spine03'][0].z
    hz = J['upperleg01.L'][0].z
    me = ob.data
    for v in me.vertices:
        if teeth[v.index] > 0 or eyeb[v.index] > 0:
            continue
        p, n = v.co, v.normal
        w = W[v.index]
        arm = w.get('armL', 0) + w.get('armR', 0)
        f = 1.0 - _smooth(neck - 0.02, neck + 0.04, p.z)          # pas la tête
        if arm > 0.5:
            f *= _smooth(wrist + 0.0, wrist + 0.06, p.z)        # pas les mains
        f *= _smooth(ankle + 0.0, ankle + 0.07, p.z)            # pas les pieds
        front = 1.0 if n.y < -0.1 else 0.35
        belly = math.exp(-((p.x / 0.15) ** 2 + ((p.z - bz) / 0.15) ** 2)) * front
        hips = math.exp(-(((p.z - hz) / 0.12) ** 2)) * (1 - arm)
        if kind == 'fat':
            d = f * (0.02 + 0.01 * hips) + 0.12 * belly * f
        else:
            d = -f * 0.0055 - 0.012 * belly * f
        v.co += n * d
    me.update()


def _weights_of(ob):
    gi = {ob.vertex_groups[n].index: n for n in BONES}
    W = []
    for v in ob.data.vertices:
        d = {gi[g.group]: g.weight for g in v.groups if g.group in gi}
        W.append(d)
    return W


def _shell(body, J, W, pick, offset, mat, tear, seed, smooth=0):
    """Copie des faces choisies (pick(face, centre, poids) -> bool), décollée de offset,
    avec des trous (tear = part de tissu arrachée)."""
    me = body.data.copy()
    ob = bpy.data.objects.new(mat, me)
    bpy.context.scene.collection.objects.link(ob)
    for g in body.vertex_groups:
        ob.vertex_groups.new(name=g.name)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    sv = Vector((seed * 3.7, seed * 1.3, seed * 2.1))
    gone = []
    for f in bm.faces:
        c = f.calc_center_median()
        w = {}
        for v in f.verts:
            for k, x in W[v.index].items():
                w[k] = w.get(k, 0.0) + x / len(f.verts)
        keep = pick(f, c, w)
        if keep and tear > 0:
            hole = noise.noise(c * 16 + sv) + 0.5 * noise.noise(c * 45 + sv)
            keep = hole < 0.72 - tear
        if not keep:
            gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * offset
    if smooth:
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for _ in range(smooth - 1):
            bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for v in bm.verts:          # semelle à plat
            v.co.z = max(v.co.z, 0.004)
    bm.to_mesh(me)
    bm.free()
    me.materials.clear()
    me.materials.append(kit.material(mat))
    for p in me.polygons:
        p.material_index = 0
        p.use_smooth = True
    return ob if len(me.polygons) else None


def _outfit(v):
    """Tenue : liste de (pièce, réglages). Les anciennes clés shirt / pants / shoes restent valables."""
    if 'outfit' in v:
        return v['outfit']
    out = []
    if v.get('shirt'):
        out.append(('shirt', dict(sleeve=v['shirt'])))
    out.append(('pants', dict(hem=v.get('pants', 'long'))))
    if v.get('shoes', True):
        out.append(('shoes', {}))
    return out


def _clothes(body, J, v):
    W = _weights_of(body)
    scalp = _group_values(body, 'm_scalp')
    z = lambda n, i=0: J[n][i].z
    waist = z('spine04') - 0.01
    belly = z('spine03')
    chest = z('spine02')
    neck = z('neck01')
    crotch = z('upperleg01.L') - 0.06
    knee = z('lowerleg01.L')
    ankle = z('foot.L') + 0.015
    shoulder = z('upperarm01.L')
    elbow = z('lowerarm01.L')
    wrist = z('wrist.L')
    eye = z('eye.L')
    sv = Vector((v['seed'], 0, 0))
    rag = lambda c, amp, sc=22: amp * noise.noise(c * sc + sv)
    arm = lambda w: w.get('armL', 0) + w.get('armR', 0)
    leg = lambda w: w.get('legL', 0) + w.get('legR', 0)
    tear = v['tear']
    parts = []

    def torso(f, c, w, top=neck - 0.015, bottom=waist - 0.05, neckline=0.035, ragged=0.025):
        """Faces du tronc (sans les bras) entre bottom et top, encolure devant."""
        if arm(w) > 0.5 or c.z < bottom + rag(c, ragged) or c.z > top:
            return False
        front = f.normal.y < -0.4 and abs(c.x) < 0.07
        return not (front and c.z > neck - neckline + rag(c, 0.012, 40))

    for kind, o in _outfit(v):
        mat = o.get('mat')
        if kind in ('shirt', 'coat'):
            sleeve = {'tee': elbow + 0.03, 'long': wrist + 0.02, 'vest': shoulder + 0.02}[o.get('sleeve', 'long')]
            hem = o.get('hem', waist - 0.05)
            if kind == 'coat':
                hem = knee + 0.08
            neckline = 0.075 if o.get('sleeve') == 'vest' else 0.035

            def pick(f, c, w, sleeve=sleeve, hem=hem, neckline=neckline, coat=kind == 'coat'):
                if arm(w) > 0.5:
                    return neck - 0.015 > c.z > sleeve + rag(c, 0.02)
                if coat and leg(w) > 0.5:
                    return crotch + 0.02 > c.z > hem + rag(c, 0.02)
                return torso(f, c, w, bottom=hem, neckline=neckline)
            off = 0.009 if kind == 'coat' else 0.0065
            parts.append(_shell(body, J, W, pick, off, mat or 'zr_cloth', o.get('tear', tear), v['seed']))
        elif kind == 'pants':
            hem = {'long': ankle + 0.02, 'torn': knee - 0.12, 'shorts': knee + 0.06}[o.get('hem', 'long')]

            def pick(f, c, w, hem=hem, h=o.get('hem', 'long')):
                if arm(w) > 0.3 or c.z > waist + 0.012:
                    return False
                return c.z > hem + rag(c, 0.03 if h != 'long' else 0.012)
            parts.append(_shell(body, J, W, pick, 0.0045, mat or 'zr_cloth2', o.get('tear', tear * 0.6), v['seed'] + 5))
        elif kind in ('shoes', 'boots'):
            top = ankle + (0.10 if kind == 'boots' else 0.01)

            def pick(f, c, w, top=top):
                return leg(w) > 0.5 and c.z < top
            parts.append(_shell(body, J, W, pick, 0.014, mat or 'zr_shoe', 0.0, 0, smooth=6))
        elif kind == 'vest':          # gilet (haute visibilité, gilet pare-balles…) par-dessus la chemise
            top = neck - o.get('low', 0.05)

            def pick(f, c, w, top=top):
                return torso(f, c, w, top=top, bottom=waist - 0.03, neckline=0.09, ragged=0.004)
            parts.append(_shell(body, J, W, pick, o.get('off', 0.014), mat, o.get('tear', 0.0), v['seed'] + 9,
                                smooth=o.get('smooth', 1)))
            if o.get('bands'):        # bandes réfléchissantes
                zs = (belly - 0.015, chest - 0.01)

                def pick_b(f, c, w, top=top, zs=zs):
                    return torso(f, c, w, top=top, bottom=waist - 0.03, neckline=0.09, ragged=0.004)                         and any(abs(c.z - q) < 0.013 for q in zs)
                parts.append(_shell(body, J, W, pick_b, o.get('off', 0.014) + 0.0015, o['bands'], 0.0, 0,
                                    smooth=o.get('smooth', 1)))
        elif kind == 'apron':
            def pick(f, c, w):
                return arm(w) < 0.3 and f.normal.y < -0.3 and abs(c.x) < 0.14 and crotch - 0.14 < c.z < chest + 0.03
            parts.append(_shell(body, J, W, pick, 0.012, mat, tear * 0.5, v['seed'] + 3))
        elif kind == 'strap':         # bandoulière (épaule droite -> hanche gauche)
            p0 = Vector((J['upperarm01.L'][0].x - 0.05, 0, shoulder + 0.03))
            d = Vector((-0.32, 0, -0.42)).normalized()

            def pick(f, c, w):
                if arm(w) > 0.3 or not (waist - 0.04 < c.z < shoulder + 0.06):
                    return False
                q = Vector((c.x, 0, c.z)) - p0
                return (q - d * q.dot(d)).length < 0.022
            parts.append(_shell(body, J, W, pick, 0.016, mat, 0.0, 0, smooth=1))
        elif kind == 'hat':           # casque, casque de chantier, bonnet
            k = o.get('kind', 'helmet')
            low = {'helmet': 0.02, 'hard': 0.03, 'beanie': 0.03}[k]
            off = {'helmet': 0.024, 'hard': 0.028, 'beanie': 0.009}[k]

            def pick(f, c, w, low=low):
                sc = sum(scalp[x.index] for x in f.verts) / len(f.verts)
                if c.z < eye + low:
                    return False
                return sc > 0.3 or (f.normal.y > 0.2 and c.z > eye - 0.01 and c.z > neck + 0.06)
            parts.append(_shell(body, J, W, pick, off, mat, 0.0, 0, smooth=3 if k != 'beanie' else 1))
    return [p for p in parts if p]


# ------------------------------------------------------------
#  6. Squelette du jeu
# ------------------------------------------------------------
def _armature(name, J):
    data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(arm)
    vl = bpy.context.view_layer
    vl.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = data.edit_bones

    def bone(n, head, parent=None, deform=True):
        b = eb.new(n)
        b.head = Vector(head)
        b.tail = Vector(head) + Vector((0, 0, 0.06))    # dressé vers +Z : nœud glTF sans rotation
        b.roll = 0.0
        b.parent = parent
        b.use_connect = False
        b.use_deform = deform
        return b

    body = bone('body', (0, 0, 0))
    # .L de MPFB (+X) = côté R du jeu
    bone('legR', J['upperleg01.L'][0])
    bone('legL', J['upperleg01.R'][0])
    bone('armR', J['upperarm01.L'][0], body)
    armL = bone('armL', J['upperarm01.R'][0], body)
    bone('hand', J['wrist.L'][1], eb['armR'], deform=False)
    top = max(J['head'][1].z, J['head'][0].z + 0.12)
    bone('hat', (0, J['head'][0].y, top), body, deform=False)
    assert armL
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


# ------------------------------------------------------------
#  Construction d'une variante
# ------------------------------------------------------------
def build(name, variant):
    global _baked
    v = dict(hunch=1.0, tilt=0.0, turn=0.0, lean=0.0, limp=0.0, height=1.25, tear=0.12, seed=1)
    v.update(variant)
    body, rig = _load()
    _pose(rig, v)
    ob, joints, bone_names = _bake_pose(body, rig)
    _clean_and_weigh(ob, bone_names, mouth=v.get('jaw', 0) > 0)
    J = _normalize(ob, joints, v['height'])
    ob.data.update()
    have = all(os.path.exists(os.path.join(kit.TEX_DIR, t + '.png'))
               for t in (SKIN_TEX, CLOTH_TEX, SKIN_TEX + '_n', CLOTH_TEX + '_n') + EXTRA_TEX)
    if not _baked and (v.get('jaw', 0) == 0 or not have):   # masques + peinture sur le maillage complet
        _masks(ob, J)
        _bake_all(ob)
        _baked = True
    for a in list(ob.data.color_attributes):
        ob.data.color_attributes.remove(a)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tris > BODY_TRIS:
        _apply_decimate(ob, BODY_TRIS / tris)
    ob.data.update()
    _masks_light(ob, J)
    _shape(ob, J, v.get('body', 'normal'))
    # Matériaux : peau + yeux
    me = ob.data
    me.materials.clear()
    me.materials.append(kit.material('zr_zskin'))
    me.materials.append(kit.material('zr_eye'))
    me.materials.append(kit.material('zr_teeth'))
    me.materials.append(kit.material('zr_mouth'))
    eyeb = _group_values(ob, 'm_eyeball')
    teeth = _group_values(ob, 'm_teeth')
    for p in me.polygons:
        p.use_smooth = True
        k = len(p.vertices)
        t = sum(teeth[i] for i in p.vertices) / k
        p.material_index = 1 if sum(eyeb[i] for i in p.vertices) / k > 0.5 else 2 if t > 0.75 else 3 if t > 0.2 else 0
    parts = [ob] + _clothes(ob, J, v)
    for p in parts:
        for n in ('m_lips', 'm_nails', 'm_scalp', 'm_eyeball', 'm_teeth'):
            g = p.vertex_groups.get(n)
            if g:
                p.vertex_groups.remove(g)
        for a in list(p.data.color_attributes):
            p.data.color_attributes.remove(a)
    ob = kit.join(parts, name + '_mesh')
    ob['keep_uv'] = True
    arm = _armature(name, J)
    ob.parent = arm
    mod = ob.modifiers.new('squelette', 'ARMATURE')
    mod.object = arm
    return arm
