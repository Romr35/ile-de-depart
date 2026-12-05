# ============================================================
#  Textures du jeu, faites avec les nœuds de Blender puis "cuites"
#  (bake) en images PNG dans assets/textures/.
#
#  Astuce : les coordonnées passent par un tore en 4D (cos/sin de u
#  et de v), donc chaque texture se répète sans couture visible.
#  ru / rv = rayon du tore en u / v : plus petit = motif étiré.
# ============================================================
import bpy, math, os
from kit import TEX_DIR, hex_lin

TEXTURES = {}   # nom -> (taille, fonction)


def texture(name, size=256):
    def wrap(fn):
        TEXTURES[name] = (size, fn)
        return fn
    return wrap


class Graph:
    """Petit langage pour écrire un graphe de nœuds en quelques lignes."""

    def __init__(self, nt):
        self.nt, self.n, self.l = nt, nt.nodes, nt.links
        tc = self.n.new('ShaderNodeTexCoord')
        sep = self.n.new('ShaderNodeSeparateXYZ')
        self.l.new(tc.outputs['UV'], sep.inputs[0])
        self.u, self.v = sep.outputs['X'], sep.outputs['Y']

    def _in(self, sock, val):
        if isinstance(val, (int, float)):
            sock.default_value = val
        else:
            self.l.new(val, sock)

    def math(self, op, a, b=0.0):
        m = self.n.new('ShaderNodeMath')
        m.operation = op
        self._in(m.inputs[0], a)
        self._in(m.inputs[1], b)
        return m.outputs[0]

    def torus(self, ru=1.0, rv=1.0, seed=0.0):
        au = self.math('MULTIPLY', self.u, 2 * math.pi)
        av = self.math('MULTIPLY', self.v, 2 * math.pi)
        c = self.n.new('ShaderNodeCombineXYZ')
        self._in(c.inputs[0], self.math('ADD', self.math('MULTIPLY', self.math('COSINE', au), ru), seed))
        self._in(c.inputs[1], self.math('ADD', self.math('MULTIPLY', self.math('SINE', au), ru), seed * 1.37))
        self._in(c.inputs[2], self.math('ADD', self.math('MULTIPLY', self.math('COSINE', av), rv), seed * 0.71))
        w = self.math('MULTIPLY', self.math('SINE', av), rv)
        return c.outputs[0], w

    def noise(self, scale=4.0, detail=4.0, rough=0.5, dist=0.0, ru=1.0, rv=1.0, seed=0.0, out='Fac'):
        vec, w = self.torus(ru, rv, seed)
        t = self.n.new('ShaderNodeTexNoise')
        t.noise_dimensions = '4D'
        self.l.new(vec, t.inputs['Vector'])
        self.l.new(w, t.inputs['W'])
        t.inputs['Scale'].default_value = scale
        t.inputs['Detail'].default_value = detail
        t.inputs['Roughness'].default_value = rough
        t.inputs['Distortion'].default_value = dist
        return t.outputs[out]

    def voronoi(self, scale=4.0, feature='F1', out='Distance', ru=1.0, rv=1.0, seed=0.0, rand=1.0):
        vec, w = self.torus(ru, rv, seed)
        t = self.n.new('ShaderNodeTexVoronoi')
        t.voronoi_dimensions = '4D'
        t.feature = feature
        self.l.new(vec, t.inputs['Vector'])
        self.l.new(w, t.inputs['W'])
        t.inputs['Scale'].default_value = scale
        t.inputs['Randomness'].default_value = rand
        return t.outputs[out]

    def ramp(self, fac, stops, interp='LINEAR'):
        r = self.n.new('ShaderNodeValToRGB')
        r.color_ramp.interpolation = interp
        els = r.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for e, (pos, col) in zip(els, stops):
            e.position = pos
            e.color = (*hex_lin(col), 1)
        self._in(r.inputs['Fac'], fac)
        return r.outputs['Color']

    def mix(self, a, b, fac=1.0, blend='MIX'):
        m = self.n.new('ShaderNodeMix')
        m.data_type = 'RGBA'
        m.blend_type = blend
        sock = lambda socks, ident: next(s for s in socks if s.identifier == ident)
        self._in(sock(m.inputs, 'Factor_Float'), fac)
        self._in(sock(m.inputs, 'A_Color'), a)
        self._in(sock(m.inputs, 'B_Color'), b)
        return sock(m.outputs, 'Result_Color')

    def rgb(self, col):
        n = self.n.new('ShaderNodeRGB')
        n.outputs[0].default_value = (*hex_lin(col), 1)
        return n.outputs[0]

    def stripes(self, coord, count, offset=0.0):
        """0..1 : cos de (coord * count) — se répète sans couture si count est entier."""
        x = self.math('MULTIPLY', self.math('ADD', coord, offset), 2 * math.pi * count)
        return self.math('ADD', self.math('MULTIPLY', self.math('COSINE', x), 0.5), 0.5)

    def cells(self, coord, count, offset=0.0):
        """Position dans la cellule (0..1) et numéro de cellule (bouclé sur count)."""
        x = self.math('ADD', self.math('MULTIPLY', coord, count), offset)
        return self.math('FRACT', x), self.math('FLOORED_MODULO', self.math('FLOOR', x), count)

    def rand(self, a, b=0.0):
        """Valeur au hasard (0..1) pour un couple de nombres entiers."""
        n = self.n.new('ShaderNodeTexWhiteNoise')
        n.noise_dimensions = '2D'
        c = self.n.new('ShaderNodeCombineXYZ')
        self._in(c.inputs[0], a)
        self._in(c.inputs[1], b)
        self.l.new(c.outputs[0], n.inputs['Vector'])
        return n.outputs['Value']


# ============================================================
#  Sols (512 px)
# ============================================================
@texture('ash', 512)
def _(g):
    base = g.ramp(g.noise(3, 6, 0.6), [(0.3, '#77716a'), (0.55, '#958f85'), (0.8, '#afa89c')])
    ripple = g.ramp(g.noise(9, 2, 0.4, ru=1.6, rv=0.5, seed=4), [(0.35, '#d8d4cc'), (0.65, '#ffffff')])
    specks = g.ramp(g.voronoi(22, seed=3), [(0.0, '#4a4540'), (0.14, '#ffffff')])
    return g.mix(g.mix(base, ripple, 1, 'MULTIPLY'), specks, 1, 'MULTIPLY')


@texture('deadgrass', 512)
def _(g):
    soil = g.ramp(g.noise(2.5, 6, 0.55), [(0.3, '#5e4d35'), (0.6, '#7a6646'), (0.85, '#8a7653')])
    straw = g.noise(24, 3, 0.6, ru=1.0, rv=0.25, seed=7)
    straw2 = g.noise(24, 3, 0.6, ru=0.25, rv=1.0, seed=11)
    blades = g.ramp(g.math('MAXIMUM', straw, straw2), [(0.55, '#7a6646'), (0.62, '#a08a55'), (0.75, '#c4ad72')])
    mask = g.math('MAXIMUM', g.math('SUBTRACT', g.math('MAXIMUM', straw, straw2), 0.56), 0.0)
    patches = g.ramp(g.noise(1.5, 3, 0.5, seed=2), [(0.4, '#ffffff'), (0.7, '#c8c0b0')])
    return g.mix(g.mix(soil, blades, g.math('MULTIPLY', mask, 6.0)), patches, 1, 'MULTIPLY')


@texture('forest', 512)
def _(g):
    soil = g.ramp(g.noise(3, 6, 0.6), [(0.3, '#3b3024'), (0.6, '#52432f'), (0.85, '#5e4d36')])
    needles = g.noise(30, 2, 0.5, ru=1.0, rv=0.2, seed=5)
    twigs = g.ramp(needles, [(0.6, '#ffffff'), (0.7, '#8a7458')])
    leaves = g.ramp(g.voronoi(10, seed=8), [(0.0, '#6b5a3a'), (0.25, '#ffffff')])
    return g.mix(g.mix(soil, twigs, 1, 'MULTIPLY'), leaves, 0.6, 'MULTIPLY')


@texture('grass', 512)
def _(g):
    base = g.ramp(g.noise(3, 6, 0.6), [(0.3, '#3f4a26'), (0.6, '#56612f'), (0.85, '#6b7038')])
    blades = g.ramp(g.noise(28, 3, 0.6, ru=0.3, rv=1.0, seed=9), [(0.4, '#c8c8a8'), (0.7, '#ffffff')])
    dry = g.ramp(g.noise(1.6, 3, 0.5, seed=1), [(0.45, '#ffffff'), (0.75, '#d8c088')])
    return g.mix(g.mix(base, blades, 1, 'MULTIPLY'), dry, 1, 'MULTIPLY')


@texture('gravel', 512)
def _(g):
    d = g.voronoi(9, seed=2)
    stones = g.ramp(g.voronoi(9, out='Color', seed=2), [(0.0, '#6f6a63'), (0.5, '#8d877e'), (1.0, '#a7a196')])
    gaps = g.ramp(d, [(0.0, '#ffffff'), (0.75, '#ffffff'), (0.95, '#4a4640')])
    grain = g.ramp(g.noise(30, 3, 0.6, seed=6), [(0.3, '#c8c2b8'), (0.7, '#ffffff')])
    return g.mix(g.mix(stones, gaps, 1, 'MULTIPLY'), grain, 1, 'MULTIPLY')


@texture('rock', 512)
def _(g):
    base = g.ramp(g.noise(2.5, 8, 0.65, dist=0.4), [(0.25, '#4a4541'), (0.55, '#5f5a54'), (0.8, '#77716a')])
    cracks = g.ramp(g.voronoi(4, 'DISTANCE_TO_EDGE', seed=3), [(0.0, '#2a2724'), (0.05, '#ffffff')])
    strata = g.ramp(g.noise(6, 3, 0.5, ru=1.6, rv=0.4, seed=12), [(0.35, '#d0c8be'), (0.7, '#ffffff')])
    return g.mix(g.mix(base, cracks, 1, 'MULTIPLY'), strata, 1, 'MULTIPLY')


@texture('snow', 512)
def _(g):
    base = g.ramp(g.noise(3, 5, 0.55), [(0.3, '#a29d96'), (0.6, '#bab5ad'), (0.85, '#cfcac2')])
    soot = g.ramp(g.noise(12, 3, 0.5, seed=5), [(0.55, '#ffffff'), (0.75, '#8a857e')])
    return g.mix(base, soot, 0.6, 'MULTIPLY')


@texture('mud', 512)
def _(g):
    base = g.ramp(g.noise(3, 6, 0.6), [(0.3, '#2f281f'), (0.6, '#40362a'), (0.85, '#4d4232')])
    wet = g.ramp(g.noise(2, 3, 0.4, seed=4), [(0.5, '#ffffff'), (0.65, '#6a6a60')])
    return g.mix(base, wet, 0.7, 'MULTIPLY')


@texture('asphalt', 512)
def _(g):
    base = g.ramp(g.noise(40, 4, 0.7), [(0.3, '#2a2a2b'), (0.5, '#37373a'), (0.7, '#47474a')])
    wear = g.ramp(g.noise(2, 4, 0.5, seed=3), [(0.4, '#ffffff'), (0.75, '#b8b4ac')])
    cracks = g.ramp(g.voronoi(3, 'DISTANCE_TO_EDGE', seed=9), [(0.0, '#151515'), (0.025, '#ffffff')])
    return g.mix(g.mix(base, wear, 1, 'MULTIPLY'), cracks, 1, 'MULTIPLY')


# ============================================================
#  Matériaux des objets (256 px)
# ============================================================
@texture('wood')
def _(g):
    fv, row = g.cells(g.v, 5)
    tone = g.ramp(g.rand(row, 3), [(0.0, '#6b5238'), (1.0, '#8e7050')])
    grain = g.ramp(g.noise(6, 4, 0.6, ru=0.12, rv=1.4, seed=2), [(0.3, '#b8a890'), (0.7, '#ffffff')])
    seam = g.ramp(fv, [(0.0, '#2a2018'), (0.06, '#ffffff'), (0.94, '#ffffff'), (1.0, '#3a2c20')])
    knots = g.ramp(g.voronoi(5, seed=4), [(0.0, '#4a3826'), (0.06, '#ffffff')])
    return g.mix(g.mix(g.mix(tone, grain, 1, 'MULTIPLY'), seam, 1, 'MULTIPLY'), knots, 1, 'MULTIPLY')


@texture('bark')
def _(g):
    base = g.ramp(g.noise(4, 5, 0.6, ru=1.0, rv=0.2), [(0.3, '#2e261f'), (0.6, '#40352b'), (0.85, '#524538')])
    fiss = g.ramp(g.voronoi(5, 'DISTANCE_TO_EDGE', ru=1.0, rv=0.25, seed=3), [(0.0, '#151210'), (0.08, '#ffffff')])
    return g.mix(base, fiss, 1, 'MULTIPLY')


@texture('metal')
def _(g):
    base = g.ramp(g.noise(5, 5, 0.55), [(0.3, '#a9adb0'), (0.6, '#c3c6c8'), (0.85, '#d2d4d5')])
    scratch = g.ramp(g.noise(30, 2, 0.5, ru=1.5, rv=0.08, seed=4), [(0.62, '#ffffff'), (0.7, '#7d8184')])
    rustm = g.math('MAXIMUM', g.math('MULTIPLY', g.math('SUBTRACT', g.noise(4, 6, 0.65, seed=8), 0.6), 5.0), 0.0)
    rust = g.ramp(g.noise(20, 3, 0.6, seed=1), [(0.3, '#5e2e16'), (0.7, '#9a5228')])
    return g.mix(g.mix(base, scratch, 1, 'MULTIPLY'), rust, g.math('MINIMUM', rustm, 1.0))


@texture('rust')
def _(g):
    base = g.ramp(g.noise(6, 6, 0.65), [(0.25, '#4e2412'), (0.5, '#7a3e1e'), (0.75, '#9c5a2c')])
    pits = g.ramp(g.voronoi(16, seed=2), [(0.0, '#2a140a'), (0.12, '#ffffff')])
    flake = g.ramp(g.noise(14, 2, 0.5, seed=6), [(0.6, '#ffffff'), (0.7, '#b87a48')])
    return g.mix(g.mix(base, pits, 1, 'MULTIPLY'), flake, 0.6, 'MULTIPLY')


@texture('concrete')
def _(g):
    base = g.ramp(g.noise(4, 6, 0.6), [(0.3, '#8e8a84'), (0.6, '#a6a29b'), (0.85, '#b8b4ac')])
    pits = g.ramp(g.voronoi(26, seed=5), [(0.0, '#6a6660'), (0.1, '#ffffff')])
    stain = g.ramp(g.noise(1.5, 4, 0.5, seed=2), [(0.45, '#ffffff'), (0.75, '#8a857d')])
    return g.mix(g.mix(base, pits, 1, 'MULTIPLY'), stain, 1, 'MULTIPLY')


@texture('brick')
def _(g):
    fv, row = g.cells(g.v, 8)
    off = g.math('MULTIPLY', g.math('FLOORED_MODULO', row, 2), 0.5)
    fu, col = g.cells(g.u, 4, off)
    tone = g.ramp(g.rand(col, row), [(0.0, '#7a3a26'), (0.5, '#8e4a30'), (1.0, '#a05a3a')])
    grain = g.ramp(g.noise(12, 4, 0.6), [(0.3, '#c0b0a8'), (0.7, '#ffffff')])
    mortar_v = g.ramp(fv, [(0.0, '#000000'), (0.1, '#ffffff')])
    mortar_u = g.ramp(fu, [(0.0, '#000000'), (0.05, '#ffffff')])
    m = g.mix(mortar_v, mortar_u, 1, 'MULTIPLY')
    brick = g.mix(tone, grain, 1, 'MULTIPLY')
    return g.mix(g.rgb('#8a857c'), brick, m)


@texture('stone')
def _(g):
    base = g.ramp(g.noise(5, 7, 0.65, dist=0.3), [(0.25, '#8a8580'), (0.55, '#a8a29a'), (0.8, '#c4beb4')])
    cracks = g.ramp(g.voronoi(6, 'DISTANCE_TO_EDGE', seed=2), [(0.0, '#4a4642'), (0.05, '#ffffff')])
    return g.mix(base, cracks, 1, 'MULTIPLY')


def _ore_rock(g, base, cracks, vein, vein_w, stain=None, flecks=None):
    """Roche de filon : fond bruité, taches, veines claires, éclats de métal, fissures."""
    c = g.ramp(g.noise(5, 8, 0.62, dist=0.4), base)
    if stain:
        c = g.mix(c, g.rgb(stain[0]), g.ramp(g.noise(2.5, 4, 0.6, seed=5), [(0.45, '#000000'), (0.7, stain[1])]))
    v = g.noise(2.2, 3, 0.55, dist=1.8, seed=3)
    band = g.ramp(v, [(0.5 - vein_w, '#000000'), (0.5, '#ffffff'), (0.5 + vein_w, '#000000')])
    c = g.mix(c, g.rgb(vein), band)
    if flecks:
        f = g.ramp(g.voronoi(28, 'F1', seed=7), [(0.0, '#ffffff'), (0.12, '#000000')])
        c = g.mix(c, g.rgb(flecks), g.mix(f, band, 1, 'MULTIPLY'))
    cr = g.ramp(g.voronoi(5, 'DISTANCE_TO_EDGE', seed=9), [(0.0, cracks), (0.04, '#ffffff')])
    return g.mix(c, cr, 1, 'MULTIPLY')


@texture('ore_rock_iron', 512)
def _(g):
    return _ore_rock(g, [(0.25, '#4a3f38'), (0.55, '#6a5a50'), (0.85, '#857668')], '#2a201c',
                     '#9a4a22', 0.05, stain=('#8a4a2a', '#707070'), flecks='#3a3a40')


@texture('ore_rock_copper', 512)
def _(g):
    return _ore_rock(g, [(0.25, '#40403c'), (0.55, '#5c5a54'), (0.85, '#78756c')], '#1e1e1a',
                     '#c8783a', 0.035, stain=('#3a8a62', '#808080'), flecks='#e8823c')


@texture('ore_rock_silver', 512)
def _(g):
    return _ore_rock(g, [(0.25, '#3e4248'), (0.55, '#5a6068'), (0.85, '#7a8088')], '#1e2226',
                     '#dfe6ee', 0.035, flecks='#ffffff')


@texture('ore_rock_gold', 512)
def _(g):
    return _ore_rock(g, [(0.25, '#3a3632'), (0.55, '#57504a'), (0.85, '#746a60')], '#1c1a18',
                     '#ece6d8', 0.045, stain=('#7a5a2a', '#808080'), flecks='#ffc83a')


@texture('fabric')
def _(g):
    weave = g.ramp(g.math('MULTIPLY', g.stripes(g.u, 48), g.stripes(g.v, 48)), [(0.0, '#c4c4c4'), (1.0, '#ffffff')])
    dirt = g.ramp(g.noise(3, 5, 0.55, seed=3), [(0.35, '#ffffff'), (0.75, '#b0aca4')])
    return g.mix(weave, dirt, 1, 'MULTIPLY')


@texture('camo')
def _(g):
    a = g.noise(3, 3, 0.5, seed=1)
    b = g.noise(3.5, 3, 0.5, seed=7)
    c1 = g.ramp(a, [(0.0, '#ffffff'), (0.52, '#ffffff'), (0.53, '#a8a8a8')], 'CONSTANT')
    c2 = g.ramp(b, [(0.0, '#ffffff'), (0.58, '#ffffff'), (0.59, '#6a6a6a')], 'CONSTANT')
    weave = g.ramp(g.math('MULTIPLY', g.stripes(g.u, 48), g.stripes(g.v, 48)), [(0.0, '#d0d0d0'), (1.0, '#ffffff')])
    return g.mix(g.mix(c1, c2, 1, 'MULTIPLY'), weave, 1, 'MULTIPLY')


@texture('camo_urban')
def _(g):
    """Camouflage urbain : taches grises nettes sur fond gris clair (tenue du soldat)."""
    def blot(scale, seed, cut):
        n = g.noise(scale, 1.2, 0.5, dist=0.25, seed=seed)
        return g.math('MINIMUM', g.math('MAXIMUM', g.math('MULTIPLY', g.math('SUBTRACT', n, cut), 30), 0.0), 1.0)
    c = g.mix(g.rgb('#b4b6b4'), g.rgb('#8a8d8d'), blot(1.6, 21, 0.5))
    c = g.mix(c, g.rgb('#5f6367'), blot(1.9, 33, 0.55))
    c = g.mix(c, g.rgb('#383b3e'), blot(2.3, 47, 0.6))
    weave = g.ramp(g.math('MULTIPLY', g.stripes(g.u, 96), g.stripes(g.v, 96)), [(0.0, '#ececec'), (1.0, '#ffffff')])
    dirt = g.ramp(g.noise(3, 5, 0.6, seed=9), [(0.4, '#ffffff'), (0.8, '#bdb6aa')])
    return g.mix(g.mix(c, weave, 1, 'MULTIPLY'), dirt, 1, 'MULTIPLY')


@texture('leather')
def _(g):
    base = g.ramp(g.noise(6, 5, 0.6), [(0.3, '#c8c0b4'), (0.7, '#ffffff')])
    crease = g.ramp(g.voronoi(14, 'DISTANCE_TO_EDGE', seed=4), [(0.0, '#8a8278'), (0.06, '#ffffff')])
    return g.mix(base, crease, 1, 'MULTIPLY')


@texture('skin')
def _(g):
    base = g.ramp(g.noise(5, 4, 0.5), [(0.3, '#efe6de'), (0.7, '#ffffff')])
    pores = g.ramp(g.noise(60, 2, 0.5, seed=3), [(0.4, '#f0e8e2'), (0.6, '#ffffff')])
    return g.mix(base, pores, 1, 'MULTIPLY')


@texture('zskin')
def _(g):
    base = g.ramp(g.noise(4, 5, 0.6), [(0.3, '#b9bfae'), (0.6, '#cfd3c4'), (0.85, '#dcdccd')])
    veins = g.ramp(g.voronoi(7, 'DISTANCE_TO_EDGE', seed=6), [(0.0, '#6e5a6a'), (0.04, '#ffffff')])
    rot = g.ramp(g.noise(3, 5, 0.6, seed=2), [(0.55, '#ffffff'), (0.75, '#7a6a52')])
    blood = g.math('MINIMUM', g.math('MAXIMUM', g.math('MULTIPLY', g.math('SUBTRACT', g.noise(5, 6, 0.7, seed=11), 0.62), 8), 0.0), 1.0)
    skin = g.mix(g.mix(base, veins, 1, 'MULTIPLY'), rot, 1, 'MULTIPLY')
    return g.mix(skin, g.rgb('#5a0d0b'), blood)


@texture('zcloth')
def _(g):
    weave = g.ramp(g.math('MULTIPLY', g.stripes(g.u, 48), g.stripes(g.v, 48)), [(0.0, '#c0c0c0'), (1.0, '#ffffff')])
    dirt = g.ramp(g.noise(3, 6, 0.6, seed=3), [(0.3, '#ffffff'), (0.75, '#7a7266')])
    blood = g.math('MINIMUM', g.math('MAXIMUM', g.math('MULTIPLY', g.math('SUBTRACT', g.noise(4, 6, 0.7, seed=17), 0.6), 7), 0.0), 1.0)
    cloth = g.mix(weave, dirt, 1, 'MULTIPLY')
    return g.mix(cloth, g.rgb('#7a1612'), blood)


@texture('fur')
def _(g):
    strands = g.ramp(g.noise(18, 4, 0.6, ru=0.25, rv=1.5), [(0.3, '#b8b0a4'), (0.7, '#ffffff')])
    patches = g.ramp(g.noise(3, 3, 0.5, seed=4), [(0.4, '#ffffff'), (0.75, '#cfc4b4')])
    return g.mix(strands, patches, 1, 'MULTIPLY')


@texture('foliage')
def _(g):
    leaves = g.ramp(g.voronoi(14, out='Color', seed=3), [(0.0, '#2c3a1c'), (0.5, '#465a2a'), (1.0, '#62743a')])
    edges = g.ramp(g.voronoi(14, 'DISTANCE_TO_EDGE', seed=3), [(0.0, '#1a2210'), (0.08, '#ffffff')])
    dry = g.ramp(g.noise(3, 3, 0.5, seed=8), [(0.5, '#ffffff'), (0.75, '#c8b070')])
    return g.mix(g.mix(leaves, edges, 1, 'MULTIPLY'), dry, 1, 'MULTIPLY')


# ============================================================
#  Cuisson
# ============================================================
def bake_all(names=None):
    os.makedirs(TEX_DIR, exist_ok=True)
    bpy.ops.mesh.primitive_plane_add(size=2)
    plane = bpy.context.active_object
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 1
    sc.cycles.device = 'CPU'
    sc.view_settings.view_transform = 'Standard'
    done = []
    for name, (size, fn) in TEXTURES.items():
        if names and name not in names:
            continue
        mat = bpy.data.materials.new('bake_' + name)
        nt = mat.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        em = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(em.outputs[0], out.inputs['Surface'])
        g = Graph(nt)
        nt.links.new(fn(g), em.inputs['Color'])
        img = bpy.data.images.new(name, size, size)
        node = nt.nodes.new('ShaderNodeTexImage')
        node.image = img
        nt.nodes.active = node
        plane.data.materials.clear()
        plane.data.materials.append(mat)
        with bpy.context.temp_override(object=plane, active_object=plane, selected_objects=[plane]):
            bpy.ops.object.bake(type='EMIT', margin=0)
        img.filepath_raw = os.path.join(TEX_DIR, name + '.png')
        img.file_format = 'PNG'
        img.save()
        done.append(name)
    bpy.data.objects.remove(plane, do_unlink=True)
    return done
