# ============================================================
#  Objets de l'île (une case = 1 unité, posés au centre de la case).
#  Le jeu les dessine des milliers de fois : on reste léger
#  (quelques centaines de triangles chacun).
# ============================================================
import math, random
from kit import model, box, gbox, cyl, tube, ico, skin, prism, join, rough, decimate


@model('tree')
def tree():
    """Arbre mort : tronc tordu, branches nues, racines."""
    pts = [(0, 0, -0.05), (0.02, 0, 0.35), (0.05, 0.02, 0.75), (0.08, -0.02, 1.1), (0.1, 0.0, 1.42),   # 0-4 tronc
           (0.32, 0.08, 0.98), (0.48, 0.12, 1.12),                                                   # 5-6 branche droite
           (-0.22, -0.05, 1.18), (-0.36, -0.1, 1.34),                                                # 7-8 branche gauche
           (0.12, 0.28, 1.25), (0.16, 0.38, 1.45),                                                   # 9-10 arrière
           (0.22, -0.2, 1.32),                                                                       # 11
           (0.2, 0.04, 0.02), (-0.16, 0.1, 0.02), (0.0, -0.2, 0.02)]                                  # 12-14 racines
    edges = [(0, 1), (1, 2), (2, 3), (3, 4), (2, 5), (5, 6), (3, 7), (7, 8), (3, 9), (9, 10), (4, 11),
             (0, 12), (0, 13), (0, 14)]
    radii = [0.13, 0.085, 0.065, 0.045, 0.018, 0.035, 0.012, 0.03, 0.01, 0.025, 0.009, 0.012,
             0.04, 0.035, 0.035]
    t = skin(pts, edges, radii, 'bark', subsurf=1)
    decimate(t, 0.3)
    rough(t, 0.012, 9.0)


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


def ore(name, mat):
    rnd = random.Random(len(name))
    p = [ico(0.38, (0, 0, 0.18), (1.0, 0.95, 0.8), mat='stone_dark', sub=2, amp=0.1, freq=2.0, seed=2, flat_bottom=-0.18)]
    for k in range(6):
        a = k * 1.1 + rnd.random()
        r = 0.18 + rnd.random() * 0.12
        z = 0.2 + rnd.random() * 0.3
        s = 0.07 + rnd.random() * 0.06
        p.append(ico(s, (math.cos(a) * r, math.sin(a) * r, z), (0.7, 0.7, 1.7),
                     (rnd.random() * 0.8, rnd.random() * 0.8, a), mat, sub=0))
    o = join(p, name)
    o['angle'] = 25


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
