# ============================================================
#  Objets de l'île (une case = 1 unité, posés au centre de la case).
#  Le jeu les dessine des milliers de fois : on reste léger
#  (quelques centaines de triangles chacun).
# ============================================================
import math, random
from mathutils import Vector
from kit import model, box, gbox, cyl, tube, ico, skin, prism, join, rough, decimate


# ---------- Générateur d'arbres morts ----------
#  Un squelette qui pousse : le tronc monte en se tordant, se divise en branches (3 niveaux),
#  certaines cassées net ; des racines s'étalent au pied. Habillé ensuite par skin() (écorce).
def dead_tree_skeleton(seed=1, height=1.0, spread=1.0):
    from mathutils import Vector
    rnd = random.Random(seed)
    pts, edges, radii = [], [], []

    def add(p, r, parent):
        pts.append(tuple(p))
        radii.append(r)
        i = len(pts) - 1
        if parent is not None:
            edges.append((parent, i))
        return i

    def grow(p, i, d, length, r0, depth):
        n = max(2, int(length / (0.11 if depth == 0 else 0.08)))
        broken = depth > 0 and rnd.random() < 0.3           # branche cassée : bout épais et net
        up = (0.3, 0.22, 0.12, 0.05)[min(depth, 3)]
        for s in range(1, n + 1):
            t = s / n
            jit = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.6, 0.6)))
            d = (d + jit * (0.22 if depth == 0 else 0.3) + Vector((0, 0, up))).normalized()
            p = p + d * (length / n)
            r = r0 * (1 - (0.55 if broken else 0.82) * t) + 0.004
            i = add(p, r, i)
            if depth >= 3 or s == n:
                continue
            chance = (0.0 if t < 0.35 else 0.8) if depth == 0 else (0.6 if depth == 1 else 0.4)
            if rnd.random() < chance:
                a = rnd.random() * math.tau
                side = Vector((math.cos(a), math.sin(a), 0))
                cd = (side * spread + d * 0.5 + Vector((0, 0, 0.45 - depth * 0.15))).normalized()
                cl = length * (0.62 - 0.12 * depth) * (1 - t * 0.35) * rnd.uniform(0.75, 1.2)
                grow(p, i, cd, cl, r * rnd.uniform(0.55, 0.72), depth + 1)
        return i

    root = add(Vector((0, 0, -0.06)), 0.13, None)
    base = add(Vector((0, 0, 0.06)), 0.11, root)
    # racines : quelques bosses qui partent au ras du sol
    for k in range(rnd.randint(3, 5)):
        a = k / 4 * math.tau + rnd.uniform(-0.4, 0.4)
        j = base
        for s, (dist, z, r) in enumerate(((0.12, 0.03, 0.06), (0.22, 0.0, 0.035), (0.32, -0.03, 0.015))):
            j = add(Vector((math.cos(a) * dist * spread, math.sin(a) * dist * spread, z)), r * rnd.uniform(0.8, 1.2), j)
    trunk_dir = Vector((rnd.uniform(-0.25, 0.25), rnd.uniform(-0.25, 0.25), 1)).normalized()
    grow(Vector((0, 0, 0.06)), base, trunk_dir, 1.05 * height, 0.1, 0)
    return pts, edges, radii


@model('tree')
def tree():
    """Arbre mort (généré) : tronc tordu, branches nues et cassées, racines."""
    pts, edges, radii = dead_tree_skeleton(seed=7)
    t = skin(pts, edges, radii, 'bark', subsurf=1)
    decimate(t, 0.2)
    rough(t, 0.01, 9.0)


@model('debris')
def debris():
    """Tas de débris : gravats, planches cassées, tuyau, tôle."""
    rnd = random.Random(3)
    parts = []
    for k in range(6):
        a = k * 1.05
        r = 0.12 + rnd.random() * 0.15
        parts.append(ico(0.09 + rnd.random() * 0.08, (math.cos(a) * r, math.sin(a) * r, 0.05), (1.3, 1, 0.7),
                         (0, 0, a), 'concrete_d', 1, 0.03, 4, k))
    parts.append(ico(0.2, (0, 0, 0.05), (1.2, 1.0, 0.75), mat='concrete', sub=2, amp=0.05, freq=3, flat_bottom=-0.02))
    parts.append(box(0.62, 0.09, 0.025, (0.05, 0.08, 0.2), (0.05, 0.35, 0.3), 'wood', 0.008))
    parts.append(box(0.45, 0.08, 0.025, (-0.05, -0.12, 0.16), (-0.25, 0.1, -0.5), 'wood_dark', 0.008))
    parts.append(tube((-0.32, 0.18, 0.04), (0.28, 0.25, 0.3), 0.022, 'rust', 8))
    parts.append(box(0.32, 0.26, 0.01, (0.18, -0.15, 0.12), (0.4, -0.2, 0.6), 'metal', 0.0))
    parts.append(box(0.12, 0.08, 0.06, (-0.25, -0.2, 0.03), (0, 0, 0.4), 'brick', 0.01))
    join(parts, 'debris')


@model('wreck')
def wreck():
    """Épave de voiture rouillée (le long de X), une roue en moins."""
    L, W = 1.25, 0.56
    p = [gbox(L, W, 0.24, 0, 0, 0.1, mat='paint', bevel=0.05),                    # caisse
         gbox(0.6, W * 0.92, 0.2, -0.06, 0, 0.32, mat='paint', bevel=0.04),       # habitacle
         gbox(0.62, W * 0.94, 0.12, -0.06, 0, 0.36, mat='glass', bevel=0.02),      # vitres
         gbox(0.3, W * 0.95, 0.06, 0.42, 0, 0.32, (0, -0.12, 0), 'rust', 0.02),    # capot cabossé
         gbox(0.5, 0.02, 0.1, -0.2, -W / 2, 0.16, mat='rust'),                      # rouille sur la porte
         gbox(0.05, W * 0.9, 0.07, L / 2, 0, 0.14, mat='metal_dark', bevel=0.01),   # pare-chocs
         gbox(0.05, W * 0.9, 0.07, -L / 2, 0, 0.14, mat='metal_dark', bevel=0.01)]
    for x, y in ((0.4, W / 2), (0.4, -W / 2), (-0.4, W / 2)):
        p.append(cyl(0.12, 0.1, (x, y * 0.98, 0.11), (math.pi / 2, 0, 0), 'tire', 12))
        p.append(cyl(0.06, 0.105, (x, y * 0.98, 0.11), (math.pi / 2, 0, 0), 'metal_dark', 8))
    p.append(cyl(0.05, 0.1, (-0.4, -W / 2 + 0.08, 0.04), (math.pi / 2, 0, 0), 'rust', 8))   # moyeu sans roue
    for x in (-0.2, 0.15):
        p.append(gbox(0.01, W * 0.6, 0.02, x, 0, 0.42, mat='rust'))
    w = join(p, 'wreck')
    w.rotation_euler = (0, 0.03, 0)   # légèrement affaissée


@model('ruin')
def ruin():
    """Pan de mur en briques effondré (1 case de large, le long de X)."""
    rnd = random.Random(7)
    top = [(0.5, 0.82)]
    x = 0.5
    while x > -0.5:
        x -= 0.08 + rnd.random() * 0.1
        top.append((max(x, -0.5), 0.72 + rnd.random() * 0.3))
    prof = [(-0.5, 0.0), (0.5, 0.0)] + top
    p = [prism(prof, 0.24, mat='brick'),
         gbox(1.04, 0.3, 0.1, 0, 0, -0.02, mat='concrete_d', bevel=0.02),
         gbox(0.3, 0.26, 0.24, 0.3, 0, 0.0, mat='concrete', bevel=0.03)]
    for k in range(5):
        p.append(box(0.12, 0.06, 0.05, (-0.3 + k * 0.15, -0.22 - rnd.random() * 0.1, 0.03),
                     (0, rnd.random() * 0.5, rnd.random() * 3), 'brick', 0.01))
    p.append(ico(0.1, (0.15, -0.25, 0.02), (1.4, 1, 0.6), mat='concrete_d', sub=1, amp=0.03, freq=4))
    join(p, 'ruin')


@model('rock')
def rock():
    p = [ico(0.36, (0, 0, 0.16), (1.05, 0.95, 0.72), mat='stone', sub=2, amp=0.09, freq=2.2, seed=1, flat_bottom=-0.18),
         ico(0.17, (0.3, 0.12, 0.05), (1, 0.9, 0.75), mat='stone_dark', sub=1, amp=0.04, freq=3, seed=4)]
    r = join(p, 'rock')
    r['angle'] = 35


def ore_rock(name):
    """Bloc de roche du filon : un gros rocher fissuré et deux éclats soudés."""
    mat = 'ore_rock_' + name[4:]
    return [ico(0.4, (0, 0, 0.2), (1.1, 0.95, 0.85), mat=mat, sub=3, amp=0.11, freq=2.4, seed=2, flat_bottom=-0.2),
            ico(0.22, (0.3, -0.18, 0.1), (1, 0.9, 1.1), (0.3, 0.2, 0.6), mat, sub=2, amp=0.05, freq=3, seed=6, flat_bottom=-0.1),
            ico(0.18, (-0.32, 0.14, 0.08), (1.1, 1, 0.8), (0, 0.4, 1.2), mat, sub=2, amp=0.05, freq=3, seed=9, flat_bottom=-0.08)]


def crystal(p, base, d, length, r, mat):
    """Cristal à 6 pans avec une pointe."""
    d = Vector(d).normalized()
    a = Vector(base)
    b = a + d * length
    p.append(tube(a, b, r, mat, 6))
    p.append(tube(b, b + d * r * 1.6, r, mat, 6, 0.004))


def on_rock(a, e, out=0.0):
    """Point à la surface du gros rocher (angle autour, hauteur 0..1.5 rad)."""
    return (math.cos(e) * math.cos(a) * (0.44 + out), math.cos(e) * math.sin(a) * (0.38 + out),
            0.2 + math.sin(e) * (0.32 + out))


def ore(name, mat):
    rnd = random.Random(len(name) * 7)
    p = ore_rock(name)
    if name in ('ore_iron', 'ore_copper'):    # morceaux de minerai à moitié pris dans la roche
        for k in range(9):
            a, e = k * 0.75 + rnd.random() * 0.4 - 1.6, 0.25 + rnd.random() * 0.9
            p.append(ico(0.07 + rnd.random() * 0.05, on_rock(a, e, -0.02), (1.3, 1, 0.8),
                         (rnd.random(), rnd.random(), a), mat, sub=1, amp=0.03, freq=5, seed=k))
        if name == 'ore_copper':              # taches vertes de malachite
            for k in range(5):
                a, e = k * 1.3 + rnd.random(), 0.3 + rnd.random() * 0.8
                p.append(ico(0.09 + rnd.random() * 0.04, on_rock(a, e, -0.05), (1.4, 1.2, 0.5),
                             (e, 0, a), 'malachite', sub=1, amp=0.02, freq=5, seed=k + 20))
    elif name == 'ore_silver':      # grappes de cristaux d'argent
        for k0, (a0, e0) in enumerate(((-1.6, 0.6), (-0.4, 0.9), (1.2, 0.5), (2.6, 0.8))):
            base = Vector(on_rock(a0, e0, -0.03))
            nrm = Vector((base.x / 0.44, base.y / 0.38, (base.z - 0.2) / 0.32)).normalized()
            for k in range(4):
                a = k * 1.7 + rnd.random()
                d = nrm + Vector((math.cos(a), math.sin(a), 0.3)) * 0.4
                crystal(p, base + Vector((math.cos(a), math.sin(a), 0)) * 0.03, d,
                        0.1 + rnd.random() * 0.12, 0.022 + rnd.random() * 0.014, mat)
    else:                           # bandes de quartz blanc avec des pépites d'or
        for k in range(4):
            a, e = -1.8 + k * 1.0 + rnd.random() * 0.3, 0.35 + rnd.random() * 0.6
            p.append(ico(0.14, on_rock(a, e, 0.0), (1.6, 1.2, 0.6), (e, 0.2, a + 1.57), 'quartz', sub=1, amp=0.02, freq=4, seed=k))
            for j in range(3):
                aa, ee = a + (j - 1) * 0.18 + rnd.random() * 0.08, e + rnd.random() * 0.15
                p.append(ico(0.06 + rnd.random() * 0.035, on_rock(aa, ee, 0.06), (1.2, 1, 0.9),
                             (rnd.random(), rnd.random(), 0), mat, sub=1, amp=0.015, freq=6, seed=k * 3 + j))
    o = join(p, name)
    o['angle'] = 25


@model('ore_copper')
def ore_copper():
    ore('ore_copper', 'ore_copper')


@model('ore_iron')
def ore_iron():
    ore('ore_iron', 'ore_iron')


@model('ore_silver')
def ore_silver():
    ore('ore_silver', 'ore_silver')


@model('ore_gold')
def ore_gold():
    ore('ore_gold', 'ore_gold')


@model('bush')
def bush():
    """Buisson : touffes de feuilles et quelques brindilles mortes."""
    rnd = random.Random(5)
    p = [ico(0.28, (0, 0, 0.24), (1.1, 1.0, 0.85), mat='foliage', sub=2, amp=0.08, freq=4, seed=1)]
    for k in range(4):
        a = k * 1.6 + 0.3
        p.append(ico(0.17 + rnd.random() * 0.05, (math.cos(a) * 0.22, math.sin(a) * 0.2, 0.16), (1, 1, 0.85),
                     mat='foliage', sub=2, amp=0.05, freq=5, seed=k + 3))
    for k in range(3):
        a = k * 2.1
        p.append(tube((0, 0, 0.05), (math.cos(a) * 0.36, math.sin(a) * 0.34, 0.5 + k * 0.05), 0.012, 'bark', 5))
    join(p, 'bush')


@model('safe')
def safe():
    """Coffre-fort abandonné (porte vers -Y = l'avant)."""
    p = [gbox(0.5, 0.45, 0.56, mat='metal_dark', bevel=0.03),
         gbox(0.4, 0.03, 0.45, 0, -0.235, 0.055, mat='gunmetal', bevel=0.01),
         cyl(0.075, 0.03, (0.0, -0.26, 0.34), (math.pi / 2, 0, 0), 'gold_trim', 14),
         box(0.03, 0.04, 0.13, (0.14, -0.27, 0.28), mat='steel', bevel=0.008),
         gbox(0.52, 0.47, 0.04, 0, 0, -0.01, mat='rust')]
    for x in (-0.2, 0.2):
        for z in (0.12, 0.42):
            p.append(cyl(0.02, 0.02, (x, -0.255, z), (math.pi / 2, 0, 0), 'steel', 6))
    join(p, 'safe')
