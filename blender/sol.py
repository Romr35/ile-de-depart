# ============================================================
#  Sols réalistes : chaque type de sol est un vrai morceau de terrain
#  en 3D (4 m × 4 m) — terre en relief, cailloux, feuilles, brins d'herbe,
#  fissures… — photographié du dessus par Blender (Cycles).
#
#    blender -b --python blender/sol.py -- [gravel forest ...]
#
#  Sorties (assets/textures/) pour chaque sol X :
#    sol_X.png    couleur (avec l'ombre des creux)
#    sol_X_n.png  relief (normale vue du dessus : R = +x, G = +y image vers le haut, B = haut)
#    sol_X_r.png  brillance (rugosité, 0 = mouillé/lisse, 1 = mat)
#  Tout se répète sans couture : le relief et les motifs passent par un tore en 4D,
#  et les objets posés près d'un bord sont copiés de l'autre côté.
# ============================================================
import bpy, bmesh, math, os, random, sys, time
from mathutils import Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'textures')
P = 4.0          # taille du morceau de sol (m) = une répétition de la texture dans le jeu (4 cases)
RES = 1024
MARGIN = 0.6     # sol en plus autour (pour l'ombre des bords)
TAU = math.tau


def ON(n):   # première sortie active (Random Value…)
    return [o for o in n.outputs if o.enabled][0]


def hexc(h, a=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (a,)


# ------------------------------------------------------------
#  Petit langage pour écrire des graphes de nœuds (shader ou géométrie)
# ------------------------------------------------------------
class G:
    def __init__(self, tree):
        self.t, self.n, self.l = tree, tree.nodes, tree.links

    def node(self, kind, ins=None, **props):
        n = self.n.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (ins or {}).items():
            self.set(n.inputs[k], v)
        return n

    def set(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.l.new(v, sock)
        elif isinstance(v, str) and sock.type == 'RGBA':
            sock.default_value = hexc(v)
        elif v is not None:
            sock.default_value = v

    def math(self, op, a, b=0.0, c=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.set(n.inputs[0], a)
        self.set(n.inputs[1], b)
        if c is not None:
            self.set(n.inputs[2], c)
        return n.outputs[0]

    def add(self, a, b): return self.math('ADD', a, b)
    def sub(self, a, b): return self.math('SUBTRACT', a, b)
    def mul(self, a, b): return self.math('MULTIPLY', a, b)
    def madd(self, a, b, c): return self.math('MULTIPLY_ADD', a, b, c)
    def mx(self, a, b): return self.math('MAXIMUM', a, b)
    def mn(self, a, b): return self.math('MINIMUM', a, b)

    def ss(self, a, b, x):     # smoothstep(a, b, x)
        n = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        self.set(n.inputs['Value'], x)
        n.inputs['From Min'].default_value = a
        n.inputs['From Max'].default_value = b
        return n.outputs['Result']

    def rng(self, x, a, b, c, d):
        n = self.node('ShaderNodeMapRange', clamp=True)
        self.set(n.inputs['Value'], x)
        for k, v in zip(('From Min', 'From Max', 'To Min', 'To Max'), (a, b, c, d)):
            n.inputs[k].default_value = v
        return n.outputs['Result']

    def mix(self, fac, a, b):   # couleurs
        n = self.node('ShaderNodeMix', data_type='RGBA')
        self.set(n.inputs['Factor'], fac)
        self.set(n.inputs[6], a)
        self.set(n.inputs[7], b)
        return n.outputs[2]

    def mixf(self, fac, a, b):
        n = self.node('ShaderNodeMix', data_type='FLOAT')
        self.set(n.inputs['Factor'], fac)
        self.set(n.inputs[2], a)
        self.set(n.inputs[3], b)
        return n.outputs[0]

    def ramp(self, x, stops):
        n = self.node('ShaderNodeValToRGB')
        self.set(n.inputs[0], x)
        el = n.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (p, c) in zip(el, stops):
            e.position = p
            e.color = hexc(c) if isinstance(c, str) else c
        return n.outputs[0]

    def bw(self, col):
        n = self.node('ShaderNodeRGBToBW')
        self.set(n.inputs[0], col)
        return n.outputs[0]

    def sep(self, v):
        n = self.node('ShaderNodeSeparateXYZ')
        self.set(n.inputs[0], v)
        return n.outputs[0], n.outputs[1], n.outputs[2]

    def comb(self, x, y, z):
        n = self.node('ShaderNodeCombineXYZ')
        self.set(n.inputs[0], x); self.set(n.inputs[1], y); self.set(n.inputs[2], z)
        return n.outputs[0]

    # Coordonnées sur un tore 4D : tout motif fait avec se répète tous les P mètres
    def torus(self, pos, seed=0.0):
        x, y, _ = self.sep(pos)
        a = self.mul(x, TAU / P)
        b = self.mul(y, TAU / P)
        v = self.comb(self.math('COSINE', a), self.math('SINE', a), self.math('COSINE', b))
        w = self.add(self.math('SINE', b), seed * 7.13)
        return v, w

    # Bruit qui se répète : freq = nombre de motifs sur les 4 m
    def noise(self, pos, freq, detail=4.0, rough=0.5, seed=0.0, distort=0.0, out='Fac'):
        v, w = self.torus(pos, seed)
        n = self.node('ShaderNodeTexNoise', noise_dimensions='4D')
        self.set(n.inputs['Vector'], v)
        self.set(n.inputs['W'], w)
        n.inputs['Scale'].default_value = freq / TAU
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = distort
        return n.outputs[out]

    def voronoi(self, pos, freq, feature='F1', metric='EUCLIDEAN', seed=0.0, out='Distance', rand=1.0):
        v, w = self.torus(pos, seed)
        n = self.node('ShaderNodeTexVoronoi', voronoi_dimensions='4D', feature=feature, distance=metric)
        self.set(n.inputs['Vector'], v)
        self.set(n.inputs['W'], w)
        n.inputs['Scale'].default_value = freq / TAU
        n.inputs['Randomness'].default_value = rand
        return n.outputs[out]


# ------------------------------------------------------------
#  Scène : caméra du dessus, lumière douce venant de tout le ciel
# ------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = d.type == kind
                    sc.cycles.device = 'GPU'
                    break
            except Exception:
                pass
    except Exception:
        pass
    sc.render.resolution_x = sc.render.resolution_y = RES
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '8'
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 3
    sc.render.dither_intensity = 0.0
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = P
    cam.clip_start, cam.clip_end = 0.1, 50
    co = bpy.data.objects.new('cam', cam)
    co.location = (0, 0, 10)
    sc.collection.objects.link(co)
    sc.camera = co
    world = bpy.data.worlds.new('ciel')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (1, 1, 1, 1)
    bg.inputs['Strength'].default_value = 1.0
    sc.world = world
    # Interrupteur partagé par tous les matériaux : 0 = couleur, 1 = relief, 2 = brillance
    mode = bpy.data.node_groups.new('SolMode', 'ShaderNodeTree')
    mode.interface.new_socket('M', in_out='OUTPUT', socket_type='NodeSocketFloat')
    val = mode.nodes.new('ShaderNodeValue')
    val.name = 'mode'
    out = mode.nodes.new('NodeGroupOutput')
    mode.links.new(val.outputs[0], out.inputs[0])
    return sc


def set_mode(m):
    bpy.data.node_groups['SolMode'].nodes['mode'].outputs[0].default_value = m


# ------------------------------------------------------------
#  Matériaux : build(g, pos, rnd) -> (couleur, rugosité, relief fin (hauteur) ou None, force)
#  rnd = nombre au hasard propre à chaque objet posé (feuille, caillou…)
# ------------------------------------------------------------
def material(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    g = G(nt)
    tc = g.node('ShaderNodeTexCoord')
    pos = tc.outputs['Object']
    rnd = g.node('ShaderNodeAttribute', attribute_type='INSTANCER', attribute_name='rnd').outputs['Fac']
    col, rough, height, strength = build(g, pos, rnd)
    geo = g.node('ShaderNodeNewGeometry')
    nrm = geo.outputs['Normal']
    if height is not None:
        bump = g.node('ShaderNodeBump', ins={'Height': height, 'Strength': strength})
        bump.inputs['Distance'].default_value = 0.004
        nrm = bump.outputs['Normal']
    bsdf = g.node('ShaderNodeBsdfPrincipled', ins={'Base Color': col, 'Roughness': rough, 'Normal': nrm})
    # relief : normale (monde) en couleur ; brillance : rugosité en gris
    ncol = g.node('ShaderNodeVectorMath', operation='MULTIPLY_ADD',
                  ins={0: nrm, 1: (0.5, 0.5, 0.5), 2: (0.5, 0.5, 0.5)}).outputs[0]
    e_n = g.node('ShaderNodeEmission', ins={'Color': ncol})
    e_r = g.node('ShaderNodeEmission', ins={'Color': g.comb(rough, rough, rough)})
    mode = g.node('ShaderNodeGroup')
    mode.node_tree = bpy.data.node_groups['SolMode']
    M = mode.outputs[0]
    s1 = g.node('ShaderNodeMixShader', ins={0: g.math('COMPARE', M, 1.0, 0.1), 1: bsdf.outputs[0], 2: e_n.outputs[0]})
    s2 = g.node('ShaderNodeMixShader', ins={0: g.math('COMPARE', M, 2.0, 0.1), 1: s1.outputs[0], 2: e_r.outputs[0]})
    out = g.node('ShaderNodeOutputMaterial')
    g.set(out.inputs['Surface'], s2.outputs[0])
    return m


# ------------------------------------------------------------
#  Objets posés (cailloux, feuilles, brindilles, brins d'herbe…)
# ------------------------------------------------------------
def _mesh_obj(name, bm, mat, coll):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def make_stones(name, mat, n=8, rough=0.35, flat=0.55, angular=False, seed=1):
    """Cailloux de 1 m de diamètre (mis à l'échelle à la pose)."""
    coll = bpy.data.collections.new(name)
    rnd = random.Random(seed)
    for k in range(n):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.5)
        off = Vector((rnd.random() * 50, rnd.random() * 50, rnd.random() * 50))
        sx, sy = 0.7 + rnd.random() * 0.6, 0.7 + rnd.random() * 0.6
        cuts = [(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized(), rnd.uniform(0.18, 0.4))
                for _ in range(5 if angular else 0)]
        for v in bm.verts:
            p = v.co.copy()
            d = 1 + rough * noise.noise(p * 2.2 + off) + rough * 0.4 * noise.noise(p * 6 + off)
            p *= d
            for nrm, depth in cuts:          # faces cassées (gravats)
                h = p.dot(nrm) - depth
                if h > 0:
                    p -= nrm * h * 0.92
            v.co = Vector((p.x * sx, p.y * sy, p.z * flat))
        _mesh_obj(f'{name}{k}', bm, mat, coll)
    return coll


def make_leaves(name, mat, n=6, seed=2, needle=False):
    """Feuilles mortes (1 m de long à l'échelle 1), un peu recroquevillées."""
    coll = bpy.data.collections.new(name)
    rnd = random.Random(seed)
    for k in range(n):
        bm = bmesh.new()
        L = 1.0
        W = 0.035 if needle else 0.32 + rnd.random() * 0.2
        rows, cols = 10, 4
        curl, twist = rnd.uniform(-0.35, 0.35), rnd.uniform(-0.2, 0.2)
        grid = []
        for i in range(rows + 1):
            t = i / rows
            half = W * (math.sin(math.pi * min(1, t * 1.05)) ** (0.7 if not needle else 0.1)) + 0.004
            row = []
            for j in range(cols + 1):
                s = (j / cols - 0.5) * 2
                x = (t - 0.5) * L
                y = s * half
                z = curl * (s * s) * half * 1.4 + twist * x * s + 0.12 * math.sin(t * math.pi) * rnd.uniform(0, 1)
                row.append(bm.verts.new((x, y, z)))
            grid.append(row)
        for i in range(rows):
            for j in range(cols):
                bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        # tige
        if not needle:
            st = [bm.verts.new((-0.5 - 0.12, -0.01, 0.02)), bm.verts.new((-0.5, -0.01, 0.0)),
                  bm.verts.new((-0.5, 0.01, 0.0)), bm.verts.new((-0.5 - 0.12, 0.01, 0.02))]
            bm.faces.new(st)
        _mesh_obj(f'{name}{k}', bm, mat, coll)
    return coll


def make_blades(name, mat, n=8, seed=3, length=1.0, width=0.06, bend=0.6):
    """Touffes de brins d'herbe (hauteur 1 à l'échelle 1)."""
    coll = bpy.data.collections.new(name)
    rnd = random.Random(seed)
    for k in range(n):
        bm = bmesh.new()
        blades = rnd.randint(7, 14)
        for b in range(blades):
            a = rnd.random() * TAU
            r0 = rnd.random() * 0.08
            ox, oy = math.cos(a) * r0, math.sin(a) * r0
            lean = rnd.uniform(0.2, 1.0) * bend
            h = length * rnd.uniform(0.55, 1.0)
            w = width * rnd.uniform(0.7, 1.2)
            dx, dy = math.cos(a), math.sin(a)
            segs = 5
            prev = None
            for i in range(segs + 1):
                t = i / segs
                ww = w * (1 - t) + 0.002
                x = ox + dx * lean * h * t * t
                y = oy + dy * lean * h * t * t
                z = h * (t - 0.35 * lean * t * t)
                px, py = -dy * ww, dx * ww
                cur = (bm.verts.new((x + px, y + py, z)), bm.verts.new((x - px, y - py, z)))
                if prev:
                    bm.faces.new((prev[0], prev[1], cur[1], cur[0]))
                prev = cur
        _mesh_obj(f'{name}{k}', bm, mat, coll)
    return coll


def make_twigs(name, mat, n=5, seed=4):
    """Brindilles (1 m de long à l'échelle 1, fines)."""
    coll = bpy.data.collections.new(name)
    rnd = random.Random(seed)
    for k in range(n):
        bm = bmesh.new()
        segs, sides = 8, 5
        r = 0.022 + rnd.random() * 0.015
        bend = rnd.uniform(-0.15, 0.15)
        rings = []
        for i in range(segs + 1):
            t = i / segs
            cx, cy = (t - 0.5), bend * math.sin(t * math.pi) + 0.03 * noise.noise(Vector((t * 4, k, 0)))
            rr = r * (1 - 0.5 * t)
            ring = []
            for j in range(sides):
                a = j / sides * TAU
                ring.append(bm.verts.new((cx, cy + math.cos(a) * rr, rr + math.sin(a) * rr)))
            rings.append(ring)
        for i in range(segs):
            for j in range(sides):
                bm.faces.new((rings[i][j], rings[i][(j + 1) % sides], rings[i + 1][(j + 1) % sides], rings[i + 1][j]))
        _mesh_obj(f'{name}{k}', bm, mat, coll)
    return coll


# ------------------------------------------------------------
#  Géométrie : le sol en relief + les objets posés dessus (avec copies aux bords)
# ------------------------------------------------------------
def gn_height(g, pos, layers):
    """Hauteur du sol : somme de bruits (freq, amplitude, détail, seed) + éventuelles fonctions."""
    h = 0.0
    for L in layers:
        if callable(L):
            v = L(g, pos)
        else:
            freq, amp, det, seed = L
            v = g.mul(g.sub(g.noise(pos, freq, det, 0.55, seed), 0.5), amp * 2)
        h = v if h == 0.0 else g.add(h, v)
    return h


def build_ground(name, mat, height_layers, scatters=(), res=900):
    """height_layers : voir gn_height. scatters : liste de dict(coll, density, scale=(a, b), mask=fn(g,pos)->0..1,
    flat=True (couché), sink=part enfoncée, zrand=angle max hors du sol)."""
    ng = bpy.data.node_groups.new(name + '_gn', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    g = G(ng)
    S = P + 2 * MARGIN
    grid = g.node('GeometryNodeMeshGrid', ins={'Size X': S, 'Size Y': S, 'Vertices X': res, 'Vertices Y': res})
    pos = g.node('GeometryNodeInputPosition').outputs[0]
    h = gn_height(g, pos, height_layers)
    setp = g.node('GeometryNodeSetPosition', ins={'Geometry': grid.outputs['Mesh'], 'Offset': g.comb(0, 0, h)})
    setm = g.node('GeometryNodeSetMaterial', ins={'Geometry': setp.outputs[0], 'Material': mat})
    parts = [setm.outputs[0]]
    for si, sc in enumerate(scatters):
        # points sur un carré plat de P × P, puis copiés autour (le motif se répète)
        flat = g.node('GeometryNodeMeshGrid', ins={'Size X': P, 'Size Y': P, 'Vertices X': 2, 'Vertices Y': 2})
        dens = sc['density']
        if sc.get('mask'):
            p0 = g.node('GeometryNodeInputPosition').outputs[0]
            dens = g.mul(sc['mask'](g, p0), sc['density'])
        dist = g.node('GeometryNodeDistributePointsOnFaces', distribute_method='RANDOM',
                      ins={'Mesh': flat.outputs['Mesh'], 'Density': dens, 'Seed': 11 + si * 7})
        pts = dist.outputs['Points']
        join = g.node('GeometryNodeJoinGeometry')
        for dx in (-P, 0, P):
            for dy in (-P, 0, P):
                tr = g.node('GeometryNodeTransform', ins={'Geometry': pts, 'Translation': (dx, dy, 0)})
                g.l.new(tr.outputs[0], join.inputs[0])
        p1 = g.node('GeometryNodeInputPosition').outputs[0]
        x, y, _ = g.sep(p1)
        lim = P / 2 + MARGIN
        outside = g.math('MAXIMUM', g.math('ABSOLUTE', x), g.math('ABSOLUTE', y))
        dele = g.node('GeometryNodeDeleteGeometry', domain='POINT',
                      ins={'Geometry': join.outputs[0], 'Selection': g.math('GREATER_THAN', outside, lim)})
        # posés à la hauteur du sol
        p2 = g.node('GeometryNodeInputPosition').outputs[0]
        hp = gn_height(g, p2, height_layers)
        sink = sc.get('sink', 0.0)
        setz = g.node('GeometryNodeSetPosition', ins={'Geometry': dele.outputs[0], 'Offset': g.comb(0, 0, hp)})
        ci = g.node('GeometryNodeCollectionInfo', transform_space='RELATIVE',
                    ins={'Collection': sc['coll'], 'Separate Children': True, 'Reset Children': True})
        rid = g.node('FunctionNodeRandomValue', data_type='INT', ins={'Min': 0, 'Max': 99, 'Seed': 3 + si})
        a, b = sc.get('scale', (0.05, 0.1))
        rsc = g.node('FunctionNodeRandomValue', data_type='FLOAT', ins={'Min': a, 'Max': b, 'Seed': 5 + si})
        # tailles : beaucoup de petits, peu de gros
        scl = g.mul(g.math('POWER', ON(rsc), 1.0), 1.0)
        zr = sc.get('zrand', 0.25)
        rrot = g.node('FunctionNodeRandomValue', data_type='FLOAT_VECTOR',
                      ins={'Min': (-zr, -zr, 0), 'Max': (zr, zr, TAU), 'Seed': 9 + si})
        inst = g.node('GeometryNodeInstanceOnPoints', ins={
            'Points': setz.outputs[0], 'Instance': ci.outputs[0], 'Pick Instance': True,
            'Instance Index': ON(rid), 'Rotation': ON(rrot), 'Scale': scl})
        out_geo = inst.outputs[0]
        if sink:
            tri = g.node('GeometryNodeTranslateInstances', ins={'Instances': out_geo, 'Translation': (0, 0, -sink), 'Local Space': False})
            out_geo = tri.outputs[0]
        rv = g.node('FunctionNodeRandomValue', data_type='FLOAT', ins={'Min': 0.0, 'Max': 1.0, 'Seed': 13 + si})
        st = g.node('GeometryNodeStoreNamedAttribute', data_type='FLOAT', domain='INSTANCE',
                    ins={'Geometry': out_geo, 'Name': 'rnd', 'Value': ON(rv)})
        parts.append(st.outputs[0])
    joinall = g.node('GeometryNodeJoinGeometry')
    for s in reversed(parts):
        g.l.new(s, joinall.inputs[0])
    out = g.node('NodeGroupOutput')
    g.l.new(joinall.outputs[0], out.inputs[0])
    me = bpy.data.meshes.new(name)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('sol', 'NODES')
    mod.node_group = ng
    return ob


# ------------------------------------------------------------
#  Rendu des 3 images
# ------------------------------------------------------------
def render_all(name, samples=96):
    sc = bpy.context.scene
    jobs = [('', 0, 'Standard', samples), ('_n', 1, 'Raw', 12), ('_r', 2, 'Raw', 12)]
    for suf, mode, view, smp in jobs:
        set_mode(mode)
        sc.view_settings.view_transform = view
        sc.view_settings.look = 'None'
        sc.view_settings.exposure = 0
        sc.view_settings.gamma = 1
        sc.cycles.samples = smp
        sc.render.image_settings.color_mode = 'BW' if mode == 2 else 'RGB'
        # relief et brillance : pas de rebonds (c'est de l'émission pure)
        sc.cycles.max_bounces = 3 if mode == 0 else 0
        sc.render.filepath = os.path.join(OUT, f'sol_{name}{suf}.png')
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'[sol] {name}{suf} : {time.time() - t:.1f} s')


SOLS = {}


def sol(name):
    def wrap(fn):
        SOLS[name] = fn
        return fn
    return wrap


# ============================================================
#  Les sols
# ============================================================
def stone_mat(name, cols, rough=0.82, wet=0.0):
    def b(g, pos, rnd):
        n = g.noise(pos, 260, 6, 0.6, 3)
        tone = g.ramp(rnd, [(i / max(1, len(cols) - 1), c) for i, c in enumerate(cols)])
        spots = g.ss(0.55, 0.7, g.noise(pos, 90, 3, 0.5, 9))
        col = g.mix(g.mul(spots, 0.15), g.mix(g.rng(n, 0.3, 0.7, 0.0, 0.45), tone, '#2a2722'), '#b8b2a4')
        col = g.mix(0.5, tone, col)
        return col, rough - wet, n, 0.25
    return material(name, b)


@sol('gravel')
def _gravel():
    """Gravats : terre poussiéreuse couverte de cailloux, morceaux de béton et de brique."""
    def soil(g, pos, rnd):
        n = g.noise(pos, 14, 6, 0.6)
        f = g.noise(pos, 300, 4, 0.5, 2)
        damp = g.ss(0.55, 0.7, g.noise(pos, 5, 3, 0.5, 6))
        col = g.ramp(g.add(g.mul(n, 0.75), g.mul(f, 0.25)), [(0.3, '#4c463e'), (0.55, '#6b6358'), (0.75, '#81796c')])
        col = g.mix(g.mul(damp, 0.5), col, '#3a352f')
        return col, g.sub(0.95, g.mul(damp, 0.2)), f, 0.5
    m = material('gravel_sol', soil)
    stones = make_stones('gr_st', stone_mat('gr_stone', ['#5f5c57', '#7d786f', '#4d4a45', '#8c867b', '#6b655c']), angular=True, seed=1)
    round_ = make_stones('gr_rd', stone_mat('gr_round', ['#6a665f', '#55524c', '#7f7a71']), n=6, seed=3)
    concrete = make_stones('gr_cc', stone_mat('gr_conc', ['#7a756c', '#6a665e', '#837d72']), n=5, angular=True, flat=0.4, seed=5)
    brick = make_stones('gr_br', stone_mat('gr_brick', ['#6b4636', '#7a5040', '#5c3d31']), n=4, angular=True, flat=0.45, seed=8)
    clump = lambda g, p: g.add(0.3, g.mul(g.ss(0.4, 0.6, g.noise(p, 8, 3, 0.5, 4)), 0.7))
    build_ground('gravel', m, [(6, 0.05, 3, 1), (40, 0.006, 4, 2)], [
        dict(coll=stones, density=900, scale=(0.02, 0.05), sink=0.006, zrand=0.4),
        dict(coll=round_, density=300, scale=(0.02, 0.045), sink=0.006, zrand=0.4),
        dict(coll=stones, density=130, scale=(0.05, 0.12), sink=0.012, zrand=0.3, mask=clump),
        dict(coll=round_, density=12, scale=(0.12, 0.24), sink=0.03, zrand=0.2, mask=clump),
        dict(coll=concrete, density=3, scale=(0.2, 0.4), sink=0.03, zrand=0.2, mask=clump),
        dict(coll=brick, density=5, scale=(0.06, 0.14), sink=0.01, zrand=0.3),
    ])


@sol('forest')
def _forest():
    """Forêt morte : terre sombre, tapis de feuilles mortes par endroits, aiguilles, branches."""
    def soil(g, pos, rnd):
        n = g.noise(pos, 10, 6, 0.6)
        f = g.noise(pos, 260, 4, 0.5, 2)
        col = g.ramp(g.add(g.mul(n, 0.7), g.mul(f, 0.3)), [(0.3, '#2a2119'), (0.6, '#3e3226'), (0.8, '#544537')])
        moss = g.ss(0.62, 0.72, g.noise(pos, 6, 4, 0.6, 8))
        col = g.mix(g.mul(moss, 0.6), col, '#3d4428')
        return col, 0.9, f, 0.5
    m = material('forest_sol', soil)

    def leaf(g, pos, rnd):
        vein = g.ss(0.0, 0.05, g.math('ABSOLUTE', g.sub(g.noise(pos, 3000, 1, 0.5, 5), 0.5)))
        tone = g.ramp(rnd, [(0.0, '#4d3b28'), (0.25, '#6e4e2c'), (0.45, '#87602f'), (0.6, '#5a4a3a'),
                            (0.8, '#7b6a52'), (1.0, '#3e3329')])
        spots = g.ss(0.6, 0.75, g.noise(pos, 500, 3, 0.5, 7))
        col = g.mix(g.mul(spots, 0.6), tone, '#2a2016')
        col = g.mix(g.mul(g.sub(1, vein), 0.25), col, '#3a2c1e')
        return col, 0.75, g.noise(pos, 900, 2, 0.5), 0.2
    lm = material('forest_leaf', leaf)
    leaves = make_leaves('fo_lf', lm, n=10, seed=2)
    needles = make_leaves('fo_nd', material('forest_needle', lambda g, p, r: (g.ramp(r, [(0, '#5c4a32'), (1, '#7a6444')]), 0.7, None, 0)), n=4, seed=6, needle=True)
    bark = material('forest_twig', lambda g, p, r: (g.ramp(g.noise(p, 600, 3), [(0.3, '#2e2720'), (0.7, '#544a40')]), 0.85, g.noise(p, 1500, 2), 0.3))
    twig = make_twigs('fo_tw', bark, n=6)
    stones = make_stones('fo_st', stone_mat('fo_stone', ['#5f5b53', '#706a60', '#4c4842']), n=5, seed=9)
    # tapis de feuilles par plaques, terre nue entre
    carpet = lambda g, p: g.add(0.06, g.mul(g.ss(0.42, 0.62, g.noise(p, 6, 4, 0.55, 3)), 0.94))
    build_ground('forest', m, [(5, 0.06, 3, 1), (30, 0.01, 4, 2)], [
        dict(coll=leaves, density=520, scale=(0.08, 0.16), zrand=0.5, mask=carpet),
        dict(coll=leaves, density=40, scale=(0.08, 0.14), zrand=0.5),
        dict(coll=needles, density=500, scale=(0.05, 0.09), zrand=0.3),
        dict(coll=twig, density=14, scale=(0.15, 0.5), zrand=0.1),
        dict(coll=twig, density=0.6, scale=(0.8, 1.6), zrand=0.05),
        dict(coll=stones, density=6, scale=(0.05, 0.14), sink=0.01),
    ])


def blade_mat(name, cols, dry=None):
    def b(g, pos, rnd):
        tone = g.ramp(rnd, [(i / max(1, len(cols) - 1), c) for i, c in enumerate(cols)])
        _, _, z = g.sep(pos)
        tip = g.ss(0.0, 0.25, z)
        col = g.mix(g.mul(tip, 0.35), g.mix(0.3, tone, '#1e1a12'), tone)
        if dry:
            col = g.mix(g.mul(tip, 0.5), col, dry)
        return col, 0.8, None, 0
    return material(name, b)


@sol('ash')
def _ash():
    """Plage de cendres : sable gris de cendre, ondulé par le vent, charbons, cailloux, brins secs."""
    def soil(g, pos, rnd):
        n = g.noise(pos, 8, 6, 0.6)
        f = g.noise(pos, 380, 4, 0.6, 2)
        col = g.ramp(g.add(g.mul(n, 0.75), g.mul(f, 0.25)), [(0.3, '#6a6661'), (0.55, '#88837c'), (0.8, '#a29d95')])
        soot = g.ss(0.58, 0.7, g.noise(pos, 12, 4, 0.6, 5))
        col = g.mix(g.mul(soot, 0.55), col, '#3e3b38')
        return col, 0.97, f, 0.6
    m = material('ash_sol', soil)
    coal = make_stones('as_co', stone_mat('as_coal', ['#262422', '#33302c', '#1d1c1a'], rough=0.7), n=5, angular=True, flat=0.35, seed=4)
    peb = make_stones('as_pb', stone_mat('as_peb', ['#6e6a64', '#8a857c', '#55524d']), n=6, seed=2)
    tuft = make_blades('as_gr', blade_mat('as_grass', ['#6d665a', '#7f7766', '#5c564c']), n=6, seed=5, bend=0.9)
    ripple = lambda g, p: g.mul(g.math('SINE', g.add(g.mul(g.sep(p)[1], TAU * 9 / P), g.mul(g.noise(p, 4, 2, 0.5, 9), 6))), 0.006)
    build_ground('ash', m, [(4, 0.05, 3, 1), (22, 0.008, 4, 2), ripple], [
        dict(coll=coal, density=40, scale=(0.02, 0.07), sink=0.004, zrand=0.3),
        dict(coll=peb, density=60, scale=(0.015, 0.05), sink=0.006),
        dict(coll=tuft, density=1.2, scale=(0.12, 0.25), zrand=0.1),
    ])


@sol('deadgrass')
def _deadgrass():
    """Terre morte : terre sèche et craquelée, touffes d'herbe morte, cailloux."""
    def soil(g, pos, rnd):
        n = g.noise(pos, 9, 6, 0.6)
        f = g.noise(pos, 300, 4, 0.55, 2)
        crack = g.ss(0.0, 0.025, g.voronoi(pos, 60, 'DISTANCE_TO_EDGE', seed=3))
        col = g.ramp(g.add(g.mul(n, 0.75), g.mul(f, 0.25)), [(0.3, '#4e3f2d'), (0.55, '#66543c'), (0.8, '#7c6a4f')])
        col = g.mix(g.mul(g.sub(1, crack), 0.6), col, '#2a2118')
        return col, 0.95, g.add(g.mul(crack, 0.5), g.mul(f, 0.5)), 0.6
    m = material('deadgrass_sol', soil)
    tuft = make_blades('dg_gr', blade_mat('dg_grass', ['#8c7a50', '#a08c5c', '#77663f', '#6a5c44', '#b09c6a'], dry='#c2b088'), n=8, seed=3)
    peb = make_stones('dg_pb', stone_mat('dg_peb', ['#6a6258', '#7e766a', '#57504a']), n=6, seed=6)
    leaves = make_leaves('dg_lf', material('dg_leaf', lambda g, p, r: (g.ramp(r, [(0, '#5a4630'), (0.5, '#7a6040'), (1, '#4a3c2e')]), 0.8, None, 0)), n=5, seed=7)
    patch = lambda g, p: g.add(0.08, g.mul(g.ss(0.38, 0.6, g.noise(p, 6, 4, 0.55, 3)), 0.92))
    build_ground('deadgrass', m, [(5, 0.05, 3, 1), (30, 0.008, 4, 2)], [
        dict(coll=tuft, density=110, scale=(0.18, 0.4), zrand=0.15, mask=patch),
        dict(coll=tuft, density=12, scale=(0.1, 0.22), zrand=0.15),
        dict(coll=peb, density=40, scale=(0.02, 0.07), sink=0.008),
        dict(coll=leaves, density=8, scale=(0.05, 0.1), zrand=0.4),
    ])


@sol('rock')
def _rock():
    """Montagne : roche fissurée en strates, lichens, éboulis."""
    def crevice(g, p):
        e = g.voronoi(p, 4, 'DISTANCE_TO_EDGE', seed=1, rand=0.85)
        keep = g.ss(0.4, 0.55, g.noise(p, 5, 3, 0.5, 6))
        return g.mul(g.mul(g.sub(g.ss(0.0, 0.035, e), 1.0), keep), 0.07)
    def soil(g, pos, rnd):
        n = g.noise(pos, 6, 6, 0.6)
        f = g.noise(pos, 220, 5, 0.6, 2)
        _, _, z = g.sep(pos)
        strata = g.noise(g.comb(0, 0, g.mul(z, 40)), 1, 2, 0.5, 4)
        col = g.ramp(g.add(g.mul(n, 0.5), g.add(g.mul(f, 0.25), g.mul(strata, 0.25))),
                     [(0.3, '#4b4844'), (0.5, '#66625b'), (0.7, '#7e786e'), (0.85, '#8f897e')])
        lich = g.ss(0.66, 0.74, g.noise(pos, 30, 4, 0.6, 7))
        lich2 = g.ss(0.7, 0.76, g.noise(pos, 55, 3, 0.6, 11))
        col = g.mix(g.mul(lich, 0.7), col, '#7c7d5a')
        col = g.mix(g.mul(lich2, 0.6), col, '#a59f84')
        return col, 0.85, f, 0.7
    m = material('rock_sol', soil)
    st = make_stones('rk_st', stone_mat('rk_stone', ['#5d5a55', '#77726a', '#4a4743']), angular=True, seed=12)
    build_ground('rock', m, [(3, 0.16, 4, 1), (12, 0.04, 5, 2), (45, 0.01, 4, 3), crevice], [
        dict(coll=st, density=60, scale=(0.02, 0.08), sink=0.006, zrand=0.4),
        dict(coll=st, density=4, scale=(0.1, 0.3), sink=0.03, zrand=0.3),
    ])


@sol('snow')
def _snow():
    """Neige : douce, en vagues, quelques herbes et cailloux qui dépassent."""
    def soil(g, pos, rnd):
        n = g.noise(pos, 10, 4, 0.5)
        f = g.noise(pos, 500, 3, 0.5, 2)
        col = g.ramp(n, [(0.3, '#dfe4ea'), (0.7, '#f1f3f5')])
        sparkle = g.ss(0.72, 0.78, g.noise(pos, 1400, 1, 0.5, 6))
        return col, g.sub(0.78, g.mul(sparkle, 0.5)), f, 0.25
    m = material('snow_sol', soil)
    tuft = make_blades('sn_gr', blade_mat('sn_grass', ['#5e5444', '#7a6c52', '#4a4238']), n=5, seed=8, bend=0.4)
    peb = make_stones('sn_pb', stone_mat('sn_peb', ['#4e4b47', '#625e58']), n=5, seed=10)
    build_ground('snow', m, [(3, 0.08, 3, 1), (14, 0.012, 3, 2)], [
        dict(coll=tuft, density=2.5, scale=(0.08, 0.18), sink=0.04, zrand=0.1),
        dict(coll=peb, density=3, scale=(0.04, 0.12), sink=0.03),
    ])


MUD_LEVEL = -0.004


@sol('mud')
def _mud():
    """Boue : terre gorgée d'eau, flaques qui brillent, cailloux, feuilles."""
    def soil(g, pos, rnd):
        n = g.noise(pos, 10, 6, 0.6)
        f = g.noise(pos, 260, 4, 0.55, 2)
        _, _, z = g.sep(pos)
        water = g.ss(MUD_LEVEL + 0.003, MUD_LEVEL - 0.001, z)
        wetrim = g.ss(MUD_LEVEL + 0.02, MUD_LEVEL, z)
        col = g.ramp(g.add(g.mul(n, 0.75), g.mul(f, 0.25)), [(0.3, '#33281d'), (0.55, '#4a3a2a'), (0.8, '#5e4b37')])
        col = g.mix(g.mul(wetrim, 0.5), col, '#2a2118')
        col = g.mix(water, col, '#1f2118')
        rough = g.mixf(water, g.sub(0.75, g.mul(wetrim, 0.35)), 0.04)
        return col, rough, g.mul(f, g.sub(1, water)), 0.5
    m = material('mud_sol', soil)
    peb = make_stones('md_pb', stone_mat('md_peb', ['#4a453e', '#5e574d', '#3a3631'], rough=0.5), n=6, seed=11)
    leaves = make_leaves('md_lf', material('md_leaf', lambda g, p, r: (g.ramp(r, [(0, '#3a2c1e'), (0.5, '#55402a'), (1, '#2e261e')]), 0.4, None, 0)), n=5, seed=12)
    flat = lambda g, p: g.mx(gn_height(g, p, [(5, 0.05, 3, 1), (25, 0.012, 4, 2)]), MUD_LEVEL)
    build_ground('mud', m, [flat], [
        dict(coll=peb, density=30, scale=(0.02, 0.08), sink=0.02),
        dict(coll=leaves, density=10, scale=(0.05, 0.1), zrand=0.2),
    ])


@sol('grass')
def _grass():
    """Herbe : herbe verte un peu fanée, terre visible par endroits."""
    def soil(g, pos, rnd):
        n = g.noise(pos, 9, 6, 0.6)
        col = g.ramp(n, [(0.3, '#3a3122'), (0.7, '#54462f')])
        return col, 0.95, g.noise(pos, 200, 4, 0.5), 0.5
    m = material('grass_sol', soil)
    green = make_blades('gs_gr', blade_mat('gs_grass', ['#5f7232', '#71843c', '#526630', '#81904a', '#68803a']), n=10, seed=4)
    dry = make_blades('gs_dr', blade_mat('gs_dry', ['#8a7c4c', '#7a6e48']), n=4, seed=9)
    peb = make_stones('gs_pb', stone_mat('gs_peb', ['#6a6258', '#57504a']), n=4, seed=6)
    dense = lambda g, p: g.add(0.35, g.mul(g.ss(0.35, 0.6, g.noise(p, 6, 4, 0.55, 3)), 0.65))
    build_ground('grass', m, [(5, 0.04, 3, 1), (30, 0.006, 4, 2)], [
        dict(coll=green, density=300, scale=(0.1, 0.24), zrand=0.15, mask=dense),
        dict(coll=dry, density=25, scale=(0.1, 0.22), zrand=0.2),
        dict(coll=peb, density=6, scale=(0.02, 0.06), sink=0.008),
    ])


@sol('asphalt')
def _asphalt():
    """Route : enrobé usé, gravillons, fissures, rustines de goudron."""
    def cracks(g, p):
        e = g.voronoi(p, 3.5, 'DISTANCE_TO_EDGE', seed=2, rand=0.9)
        w = g.noise(p, 10, 3, 0.5, 4)
        keep = g.ss(0.45, 0.6, w)           # fissures seulement par endroits
        return g.mul(g.mul(g.sub(g.ss(0.0, 0.012, e), 1.0), keep), 0.012)
    def mat(g, pos, rnd):
        agg = g.voronoi(pos, 900, 'F1', seed=5, out='Color')
        aggd = g.voronoi(pos, 900, 'F1', seed=5)
        stone = g.ss(0.35, 0.25, aggd)
        n = g.noise(pos, 6, 5, 0.6)
        col = g.ramp(n, [(0.3, '#2e2e30'), (0.7, '#3d3c3c')])
        col = g.mix(g.mul(stone, g.mul(g.bw(agg), 0.7)), col, '#7a7670')
        patch = g.ss(0.6, 0.63, g.noise(pos, 3, 2, 0.5, 8))
        col = g.mix(g.mul(patch, 0.85), col, '#1f1f20')
        worn = g.ss(0.5, 0.75, g.noise(pos, 4, 3, 0.5, 3))
        col = g.mix(g.mul(worn, 0.25), col, '#6a665e')
        _, _, z = g.sep(pos)
        crack = g.ss(-0.002, -0.009, z)
        col = g.mix(crack, col, '#141312')
        rough = g.sub(0.88, g.mul(patch, 0.25))
        return col, rough, g.add(g.mul(stone, 0.6), g.noise(pos, 400, 3)), 0.35
    m = material('asphalt_sol', mat)
    peb = make_stones('ap_pb', stone_mat('ap_peb', ['#5a5752', '#6d6862', '#45423e']), n=5, angular=True, seed=13)
    leaves = make_leaves('ap_lf', material('ap_leaf', lambda g, p, r: (g.ramp(r, [(0, '#4a3a28'), (1, '#6a5238')]), 0.8, None, 0)), n=4, seed=14)
    build_ground('asphalt', m, [(3, 0.012, 3, 1), cracks], [
        dict(coll=peb, density=25, scale=(0.01, 0.03), sink=0.002),
        dict(coll=leaves, density=2, scale=(0.05, 0.1), zrand=0.3),
    ], res=1100)


@sol('concrete')
def _concrete():
    """Trottoir : dalles de béton de 1 m, joints sales, fissures, taches."""
    def slab_xy(g, p):
        x, y, _ = g.sep(p)
        wx = g.math('WRAP', x, 2.0, -2.0)
        wy = g.math('WRAP', y, 2.0, -2.0)
        return wx, wy

    def joints(g, p):
        wx, wy = slab_xy(g, p)
        dx = g.math('ABSOLUTE', g.sub(g.math('FRACT', wx), 0.5))
        dy = g.math('ABSOLUTE', g.sub(g.math('FRACT', wy), 0.5))
        d = g.sub(0.5, g.mx(dx, dy))                # distance au joint le plus proche
        j = g.ss(0.012, 0.004, d)
        sid = g.node('ShaderNodeTexWhiteNoise', noise_dimensions='2D',
                     ins={'Vector': g.comb(g.math('FLOOR', wx), g.math('FLOOR', wy), 0)}).outputs['Value']
        tilt = g.mul(g.sub(sid, 0.5), 0.006)
        crack = g.mul(g.ss(0.0, 0.01, g.voronoi(p, 2.5, 'DISTANCE_TO_EDGE', seed=7)), 1)
        keep = g.ss(0.55, 0.62, g.noise(p, 5, 3, 0.5, 2))
        cr = g.mul(g.sub(1, crack), keep)
        return g.sub(g.add(tilt, g.mul(j, -0.012)), g.mul(cr, 0.006)), sid, j, cr

    def hfn(g, p):
        return joints(g, p)[0]

    def mat(g, pos, rnd):
        _, sid, j, cr = joints(g, pos)
        n = g.noise(pos, 8, 5, 0.6)
        f = g.noise(pos, 500, 3, 0.6, 2)
        col = g.ramp(g.add(g.mul(n, 0.6), g.mul(f, 0.4)), [(0.3, '#7d7a74'), (0.6, '#8f8b84'), (0.85, '#9d988f')])
        col = g.mix(g.mul(g.sub(sid, 0.5), 0.5), col, '#6e6b65')
        stain = g.ss(0.6, 0.72, g.noise(pos, 7, 4, 0.6, 9))
        col = g.mix(g.mul(stain, 0.45), col, '#55524c')
        col = g.mix(g.mul(j, 0.85), col, '#2f2b26')
        col = g.mix(g.mul(cr, 0.8), col, '#3a3631')
        return col, g.add(0.85, g.mul(stain, -0.15)), f, 0.3
    m = material('concrete_sol', mat)
    peb = make_stones('cc_pb', stone_mat('cc_peb', ['#6a665f', '#55524c']), n=4, angular=True, seed=15)
    leaves = make_leaves('cc_lf', material('cc_leaf', lambda g, p, r: (g.ramp(r, [(0, '#4a3a28'), (1, '#6a5238')]), 0.8, None, 0)), n=4, seed=16)
    build_ground('concrete', m, [hfn], [
        dict(coll=peb, density=6, scale=(0.01, 0.03), sink=0.001),
        dict(coll=leaves, density=1.5, scale=(0.05, 0.1), zrand=0.3),
    ], res=1100)


# ============================================================
def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    names = args or list(SOLS)
    os.makedirs(OUT, exist_ok=True)
    for name in names:
        t = time.time()
        reset_scene()
        SOLS[name]()
        render_all(name)
        print(f'[sol] {name} fait en {time.time() - t:.0f} s')


main()
