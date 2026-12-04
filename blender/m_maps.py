# ============================================================
#  Objets des autres maps : Bois du Nord (forêt + lac),
#  Carrière (mines), Ville morte (rues et immeubles en ruine).
#  Les immeubles font plusieurs cases (le jeu bloque les cases
#  qu'ils recouvrent) ; leur centre est à l'origine.
# ============================================================
import math, random
from kit import model, box, gbox, cyl, tube, ico, skin, prism, join, rough, decimate, torus


# ---------- Bois du Nord ----------
@model('pine', 'maps')
def pine():
    """Sapin vivant : la vie revient loin des villes."""
    p = [cyl(0.07, 0.5, (0, 0, 0.25), mat='bark', seg=8, r2=0.05)]
    for k, (z, r, h) in enumerate(((0.35, 0.46, 0.55), (0.7, 0.36, 0.5), (1.02, 0.26, 0.45), (1.3, 0.15, 0.4))):
        c = cyl(r, h, (0, 0, z + h / 2), mat='foliage', seg=10, r2=0.02)
        rough(c, 0.035, 5, k)
        p.append(c)
    t = join(p, 'pine')
    t['angle'] = 60


@model('stump', 'maps')
def stump():
    join([cyl(0.16, 0.22, (0, 0, 0.11), mat='bark', seg=10, r2=0.13),
          cyl(0.13, 0.01, (0, 0, 0.225), mat='wood', seg=10),
          tube((0.1, 0, 0.02), (0.28, 0.05, 0.0), 0.04, 'bark', 6, 0.015),
          tube((-0.08, 0.06, 0.02), (-0.22, 0.2, 0.0), 0.035, 'bark', 6, 0.012)], 'stump')


@model('log', 'maps')
def log():
    join([tube((-0.45, 0, 0.11), (0.45, 0.05, 0.1), 0.11, 'bark', 10, 0.1),
          cyl(0.1, 0.01, (-0.455, 0, 0.11), (0, math.pi / 2, 0), 'wood', 10),
          tube((0.1, 0.05, 0.18), (0.2, 0.25, 0.3), 0.02, 'bark', 5, 0.008)], 'log')


@model('reeds', 'maps')
def reeds():
    rnd = random.Random(4)
    p = []
    for k in range(14):
        a = rnd.random() * 6.28
        r = rnd.random() * 0.25
        x, y = math.cos(a) * r, math.sin(a) * r
        h = 0.4 + rnd.random() * 0.35
        p.append(tube((x, y, 0), (x + (rnd.random() - 0.5) * 0.15, y + (rnd.random() - 0.5) * 0.15, h), 0.012, 'grass_blade', 4, 0.003))
        if k % 3 == 0:
            p.append(cyl(0.018, 0.09, (x, y, h * 0.8), mat='wood_dark', seg=6))
    join(p, 'reeds')


# ---------- Carrière ----------
@model('boulder', 'maps')
def boulder():
    p = [ico(0.5, (0, 0, 0.3), (1.0, 0.9, 0.75), mat='stone', sub=2, amp=0.12, freq=1.8, seed=3, flat_bottom=-0.3),
         ico(0.25, (0.45, -0.2, 0.1), (1, 0.9, 0.7), mat='stone_dark', sub=1, amp=0.05, freq=3, seed=6)]
    b = join(p, 'boulder')
    b['angle'] = 30


@model('minecart', 'maps')
def minecart():
    p = [gbox(0.7, 0.45, 0.32, 0, 0, 0.12, mat='rust', bevel=0.03),
         gbox(0.62, 0.37, 0.06, 0, 0, 0.4, mat='stone_dark')]
    for x in (-0.22, 0.22):
        for y in (-0.24, 0.24):
            p.append(cyl(0.07, 0.04, (x, y, 0.07), (math.pi / 2, 0, 0), 'metal_dark', 10))
    for y in (-0.24, 0.24):
        p.append(gbox(1.0, 0.04, 0.03, 0, y, 0, mat='metal_dark'))
    for x in (-0.4, 0.0, 0.4):
        p.append(gbox(0.08, 0.7, 0.03, x, 0, -0.01, mat='wood_dark'))
    for k in range(3):
        p.append(ico(0.06, (-0.15 + k * 0.15, 0.05, 0.47), mat='ore_iron' if k == 1 else 'stone', sub=0))
    join(p, 'minecart')


@model('mine_entrance', 'maps')
def mine_entrance():
    """Entrée de galerie étayée dans la roche (2 cases de large)."""
    p = [ico(1.0, (0, 0.45, 0.4), (1.25, 0.7, 0.9), mat='stone_dark', sub=2, amp=0.15, freq=1.5, seed=2, flat_bottom=-0.4),
         gbox(0.9, 0.3, 0.95, 0, -0.18, 0, mat='black')]
    for sx in (-1, 1):
        p.append(gbox(0.12, 0.12, 1.0, sx * 0.5, -0.32, 0, mat='wood_dark', bevel=0.01))
    p.append(gbox(1.2, 0.14, 0.14, 0, -0.32, 1.0, mat='wood_dark', bevel=0.01))
    p.append(gbox(0.4, 0.03, 0.22, 0, -0.4, 1.02, mat='wood'))
    p.append(cyl(0.05, 0.08, (0.35, -0.4, 0.85), mat='lamp', seg=8))
    for y in (-0.15, 0.15):
        p.append(gbox(0.04, 1.6, 0.03, y * 1.6, -0.9, 0, mat='metal_dark'))
    join(p, 'mine_entrance')


# ---------- Ville morte ----------
def windows(p, w, d, floors, fh, z0=0.1, broken=None):
    rnd = random.Random(int(w * 10 + floors))
    for f in range(floors):
        for side in (-1, 1):
            n = max(1, int(w / 0.5))
            for k in range(n):
                x = -w / 2 + (k + 0.5) * w / n
                z = z0 + f * fh + fh * 0.35
                mat = 'lamp' if rnd.random() < 0.06 else 'glass' if rnd.random() < 0.6 else 'black'
                p.append(gbox(0.26, 0.03, fh * 0.45, x, side * (d / 2 + 0.005), z, mat=mat))
            n = max(1, int(d / 0.5))
            for k in range(n):
                y = -d / 2 + (k + 0.5) * d / n
                z = z0 + f * fh + fh * 0.35
                p.append(gbox(0.03, 0.26, fh * 0.45, side * (w / 2 + 0.005), y, z, mat='glass' if rnd.random() < 0.6 else 'black'))


@model('building_s', 'maps')
def building_s():
    """Petite maison de ville en ruine (2 x 2 cases)."""
    w, d, h = 1.8, 1.8, 1.5
    p = [gbox(w, d, h, mat='brick', bevel=0.02),
         gbox(w + 0.06, d + 0.06, 0.12, 0, 0, h, mat='concrete_d', bevel=0.02),
         gbox(0.4, 0.05, 0.6, 0.3, -d / 2 - 0.02, 0, mat='wood_dark'),
         gbox(w + 0.1, 0.6, 0.04, 0, -d / 2 - 0.3, 0.68, (0.25, 0, 0), 'rust')]
    windows(p, w, d, 2, 0.7)
    p.append(ico(0.35, (-0.55, 0.4, h + 0.05), (1.4, 1.2, 0.5), mat='concrete_d', sub=1, amp=0.08, freq=3))
    p.append(ico(0.3, (0.75, -1.1, 0.05), (1.5, 1, 0.5), mat='brick', sub=1, amp=0.06, freq=3))
    join(p, 'building_s')


@model('building_l', 'maps')
def building_l():
    """Immeuble éventré (3 x 3 cases, 5 étages)."""
    w, d, fh, floors = 2.8, 2.8, 0.72, 5
    h = fh * floors
    p = [gbox(w, d, h, mat='concrete', bevel=0.02)]
    for f in range(1, floors + 1):
        p.append(gbox(w + 0.08, d + 0.08, 0.06, 0, 0, f * fh - 0.03, mat='concrete_d'))
    windows(p, w, d, floors, fh)
    # Coin effondré + fers à béton
    p.append(gbox(1.0, 1.0, 0.9, w / 2 - 0.45, -d / 2 + 0.45, h - 0.85, mat='black'))
    for k in range(5):
        x = w / 2 - 0.9 + k * 0.18
        p.append(tube((x, -d / 2 + 0.95, h - 0.9), (x + 0.05, -d / 2 + 0.95, h - 0.5 + k * 0.04), 0.01, 'rust', 4))
    p.append(ico(0.5, (w / 2 + 0.2, -d / 2 - 0.3, 0.1), (1.5, 1.2, 0.5), mat='concrete_d', sub=1, amp=0.1, freq=2.5))
    p.append(gbox(0.7, 0.06, 0.75, 0, -d / 2 - 0.02, 0, mat='glass'))
    p.append(gbox(0.9, 0.5, 0.05, 0, -d / 2 - 0.25, 0.85, mat='concrete_d'))
    p.append(tube((-w / 2 + 0.3, d / 2 + 0.05, 0), (-w / 2 + 0.3, d / 2 + 0.05, h + 0.4), 0.03, 'metal_dark', 6))
    join(p, 'building_l')


@model('lamp_post', 'maps')
def lamp_post():
    join([cyl(0.06, 0.12, (0, 0, 0.06), mat='metal_dark', seg=10),
          tube((0, 0, 0.1), (0, 0, 2.0), 0.03, 'metal_dark', 8, 0.022),
          tube((0, 0, 1.98), (0, -0.35, 2.05), 0.02, 'metal_dark', 6),
          box(0.12, 0.2, 0.06, (0, -0.4, 2.02), mat='metal_dark', bevel=0.02),
          box(0.09, 0.15, 0.02, (0, -0.4, 1.985), mat='lamp_cold')], 'lamp_post')


@model('barricade', 'maps')
def barricade():
    """Barricade de fortune : planches, tôles et sacs de sable (1 case, le long de X)."""
    p = []
    for k in range(4):
        p.append(box(1.05, 0.04, 0.12, (0, 0, 0.18 + k * 0.17), (0, (k % 2 - 0.5) * 0.12, 0), 'wood', 0.01))
    for x in (-0.4, 0.4):
        p.append(tube((x, 0.1, 0), (x, 0.05, 0.85), 0.035, 'wood_dark', 6))
        p.append(tube((x, 0.4, 0), (x, 0.08, 0.7), 0.03, 'wood_dark', 6))
    p.append(box(0.5, 0.02, 0.55, (0.2, -0.04, 0.4), (0, 0.08, 0), 'rust', 0.0))
    for k in range(3):
        p.append(box(0.3, 0.19, 0.13, (-0.32 + k * 0.32, -0.2, 0.065), (0, 0, (k % 2) * 0.1), 'sandbag', 0.05))
    p.append(box(0.3, 0.19, 0.13, (-0.16, -0.2, 0.19), mat='sandbag', bevel=0.05))
    join(p, 'barricade')


@model('dumpster', 'maps')
def dumpster():
    join([gbox(0.8, 0.5, 0.5, 0, 0, 0.06, mat='paint', bevel=0.03),
          box(0.82, 0.52, 0.03, (0, 0.05, 0.6), (0.25, 0, 0), 'paint', 0.01),
          ico(0.15, (0.15, 0.0, 0.56), (1.5, 1.2, 0.6), mat='black', sub=1, amp=0.03, freq=4)] +
         [cyl(0.05, 0.04, (x, y, 0.05), (math.pi / 2, 0, 0), 'black', 8) for x in (-0.3, 0.3) for y in (-0.2, 0.2)],
         'dumpster')


@model('cone', 'maps')
def cone():
    join([gbox(0.22, 0.22, 0.02, mat='black'),
          cyl(0.08, 0.32, (0, 0, 0.18), mat='red_light', seg=12, r2=0.015),
          cyl(0.065, 0.05, (0, 0, 0.17), mat='paper', seg=12, r2=0.055)], 'cone')


@model('car', 'maps')
def car():
    """Berline abandonnée (le long de X), vitres brisées."""
    L, W = 1.3, 0.58
    p = [gbox(L, W, 0.22, 0, 0, 0.1, mat='paint', bevel=0.06),
         gbox(0.7, W * 0.9, 0.2, -0.05, 0, 0.3, mat='paint', bevel=0.06),
         gbox(0.72, W * 0.92, 0.12, -0.05, 0, 0.34, mat='glass', bevel=0.03),
         gbox(0.04, W * 0.85, 0.06, L / 2, 0, 0.14, mat='steel'),
         gbox(0.04, W * 0.85, 0.06, -L / 2, 0, 0.14, mat='steel')]
    for x in (0.42, -0.42):
        for y in (W / 2, -W / 2):
            p.append(cyl(0.11, 0.09, (x, y * 0.98, 0.11), (math.pi / 2, 0, 0), 'tire', 12))
    for y in (-0.2, 0.2):
        p.append(gbox(0.02, 0.06, 0.04, L / 2 + 0.01, y, 0.18, mat='lamp_cold'))
    join(p, 'car')


@model('gazebo', 'maps')
def gazebo():
    """Kiosque de parc (2 x 2 cases)."""
    p = [cyl(0.9, 0.12, (0, 0, 0.06), mat='concrete', seg=8)]
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        x, y = math.cos(a) * 0.8, math.sin(a) * 0.8
        p.append(tube((x, y, 0.12), (x, y, 1.15), 0.035, 'paper', 6))
        if k != 6:
            a2 = (k + 1) * math.pi / 4 + math.pi / 8
            p.append(tube((x, y, 0.45), (math.cos(a2) * 0.8, math.sin(a2) * 0.8, 0.45), 0.02, 'paper', 4))
    p.append(cyl(1.05, 0.45, (0, 0, 1.38), mat='metal_dark', seg=8, r2=0.05))
    p.append(cyl(0.06, 0.15, (0, 0, 1.65), mat='metal_dark', seg=8, r2=0.01))
    join(p, 'gazebo')
