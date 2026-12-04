# ============================================================
#  La base (5 niveaux), le campement des PNJ, le baril de feu et
#  le ponton + bateau du voyage rapide.
#  Mêmes dimensions que js/base.js : S = taille, D = S * 0.8,
#  la porte est sur la face avant (-Y). Les pièces animées (feu,
#  drapeau, projecteur) sont ajoutées par le jeu.
# ============================================================
import math, random
from kit import model, box, gbox, cyl, tube, ico, join, empty

SIZES = [1.6, 1.9, 2.3, 2.6, 2.9]


@model('barrel', 'base')
def barrel():
    join([cyl(0.22, 0.6, (0, 0, 0.3), mat='rust', seg=14),
          cyl(0.225, 0.03, (0, 0, 0.15), mat='metal_dark', seg=14),
          cyl(0.225, 0.03, (0, 0, 0.45), mat='metal_dark', seg=14),
          cyl(0.2, 0.02, (0, 0, 0.55), mat='black', seg=14),
          ico(0.08, (0.05, 0.02, 0.58), (1.2, 1, 0.5), mat='wood_dark', sub=1)], 'barrel')


def sandbags(x0, y, n, dx, rows=2):
    p = []
    for r in range(rows):
        for k in range(n - r):
            p.append(box(0.3, 0.19, 0.13, (x0 + (k + r * 0.5) * dx, y, 0.065 + r * 0.13), (0, 0, (k % 2) * 0.06), 'sandbag', 0.05))
    return p


def door(S, D, mat):
    return [gbox(0.36, 0.05, 0.62, 0, -D / 2 - 0.02, 0, mat=mat, bevel=0.01),
            gbox(0.44, 0.06, 0.05, 0, -D / 2 - 0.02, 0.62, mat='metal_dark'),
            box(0.03, 0.03, 0.06, (0.12, -D / 2 - 0.06, 0.32), mat='steel'),
            gbox(0.12, 0.07, 0.06, 0, -D / 2 - 0.05, 0.66, mat='lamp')]


@model('base_1', 'base')
def base_1():
    p = []
    for x in (-0.7, 0.7):
        p.append(tube((x, 0.45, 0), (x, 0.45, 1.1), 0.03, 'wood_dark', 6))
        p.append(tube((x, -0.55, 0), (x, -0.5, 0.35), 0.025, 'wood_dark', 6))
    p.append(box(1.65, 1.25, 0.02, (0, 0, 0.72), (0.55, 0, 0), 'tarp', 0.0))
    p.append(tube((-0.7, 0.45, 1.05), (-1.0, 0.9, 0), 0.006, 'rope', 4))
    p.append(tube((0.7, 0.45, 1.05), (1.0, 0.9, 0), 0.006, 'rope', 4))
    p.append(gbox(0.5, 0.4, 0.3, -0.4, 0.25, 0, (0, 0, 0.1), 'wood', 0.02))
    p.append(gbox(0.72, 0.42, 0.07, 0.25, 0.1, 0, mat='tarp', bevel=0.03))
    p.append(cyl(0.08, 0.42, (0.25, 0.28, 0.1), (0, math.pi / 2, 0), 'sandbag', 10))
    p.append(gbox(0.3, 0.22, 0.25, 0.65, 0.35, 0, mat='c_bag', bevel=0.05))
    join(p, 'base_1')


def shelter(L):
    S = SIZES[L - 1]
    D = S * 0.8
    wallH = 0.95 if L == 2 else 1.2
    p = []
    if L == 2:
        # Cabane en tôle ondulée rouillée, toit en pente
        p.append(gbox(S, D, wallH, mat='metal', bevel=0.02))
        n = int(S / 0.09)
        for k in range(n):
            x = -S / 2 + 0.05 + k * (S - 0.1) / (n - 1)
            for y in (-D / 2 - 0.008, D / 2 + 0.008):
                p.append(gbox(0.035, 0.02, wallH, x, y, 0, mat='rust' if k % 4 == 0 else 'metal_dark'))
        p.append(box(S + 0.3, D + 0.35, 0.05, (0, 0, wallH + 0.1), (0, 0.12, 0), 'rust', 0.01))
        p.append(gbox(0.5, 0.02, 0.35, -S * 0.25, -D / 2 - 0.02, 0.18, mat='rust'))
        p.append(tube((S * 0.3, 0.1, wallH), (S * 0.3, 0.1, wallH + 0.55), 0.05, 'metal_dark', 8))
        p += door(S, D, 'wood')
    else:
        # Socle en béton + murs de métal, toit plat avec parapet
        p.append(gbox(S, D, 0.6, mat='concrete', bevel=0.03))
        p.append(gbox(S * 0.97, D * 0.97, wallH - 0.6, 0, 0, 0.6, mat='metal', bevel=0.02))
        p.append(gbox(S + 0.1, D + 0.1, 0.12, 0, 0, wallH, mat='concrete_d', bevel=0.02))
        for y in (-D / 2 - 0.01, D / 2 + 0.01):
            p.append(gbox(S + 0.1, 0.08, 0.18, 0, y, wallH + 0.12, mat='concrete', bevel=0.01))
        p.append(tube((S * 0.3, D * 0.2, wallH), (S * 0.3, D * 0.2, wallH + 0.65), 0.07, 'metal_dark', 10))
        p.append(gbox(S * 0.3, 0.02, 0.25, S * 0.25, -D / 2 - 0.01, 0.08, mat='concrete_d'))
        for sx in (-1, 1):
            p.append(gbox(0.28, 0.04, 0.16, sx * S * 0.3, -D / 2 - 0.01, 0.77, mat='lamp'))
            for k in range(2):
                p.append(box(0.34, 0.03, 0.04, (sx * S * 0.3, -D / 2 - 0.04, 0.8 + k * 0.08), (0, 0.15 * (1 - 2 * k), 0), 'wood_dark'))
            p += sandbags(sx * (S / 2 - 0.15) - (0.6 if sx > 0 else 0), -D / 2 - 0.35, 3, 0.3)
        p += door(S, D, 'metal_dark')
        # Antenne radio sur le toit
        p.append(tube((-S * 0.32, D * 0.25, wallH + 0.1), (-S * 0.32, D * 0.25, wallH + 0.95), 0.012, 'metal_dark', 5))
        p.append(tube((-S * 0.32 - 0.12, D * 0.25, wallH + 0.8), (-S * 0.32 + 0.12, D * 0.25, wallH + 0.8), 0.008, 'metal_dark', 4))
    if L >= 4:
        # Tours de guet en échafaudage aux 4 coins
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx, cy = sx * (S / 2 + 0.1), sy * (D / 2 + 0.1)
                for lx in (-0.22, 0.22):
                    for ly in (-0.22, 0.22):
                        p.append(tube((cx + lx, cy + ly, 0), (cx + lx, cy + ly, 1.9), 0.025, 'metal_dark', 6))
                p.append(tube((cx - 0.22, cy - 0.22, 0.4), (cx + 0.22, cy + 0.22, 1.5), 0.012, 'metal_dark', 4))
                p.append(gbox(0.6, 0.6, 0.06, cx, cy, 1.87, mat='wood', bevel=0.01))
                for oy in (-0.28, 0.28):
                    p.append(gbox(0.6, 0.04, 0.22, cx, cy + oy, 1.93, mat='metal', bevel=0.005))
                p.append(box(0.72, 0.72, 0.04, (cx, cy, 2.45), (0, 0.15, 0), 'rust', 0.01))
                for lx in (-0.25, 0.25):
                    p.append(tube((cx + lx, cy - 0.25, 1.93), (cx + lx, cy - 0.25, 2.43), 0.015, 'metal_dark', 4))
    if L >= 5:
        towerH = wallH + 1.7
        p.append(gbox(0.8, 0.8, towerH, mat='concrete', bevel=0.03))
        p.append(gbox(0.95, 0.95, 0.14, 0, 0, towerH, mat='concrete_d', bevel=0.02))
        for k in range(3):
            p.append(gbox(0.82, 0.01, 0.06, 0, -0.405, wallH + 0.3 + k * 0.45, mat='concrete_d'))
    join(p, 'base_%d' % L)


@model('base_2', 'base')
def base_2():
    shelter(2)


@model('base_3', 'base')
def base_3():
    shelter(3)


@model('base_4', 'base')
def base_4():
    shelter(4)


@model('base_5', 'base')
def base_5():
    shelter(5)


@model('camp', 'base')
def camp():
    """Campement d'un PNJ (le jeu le tourne ; la bâche prend la couleur du PNJ)."""
    p = []
    for x in (-0.6, 0.6):
        p.append(tube((x, -1.3, 0), (x, -1.3, 0.9), 0.03, 'wood_dark', 6))
    p.append(box(1.45, 1.05, 0.02, (0, -0.95, 0.6), (-0.5, 0, 0), 'tarp', 0.0))
    p.append(gbox(0.45, 0.35, 0.3, -0.9, -0.6, 0, mat='wood', bevel=0.02))
    p.append(gbox(0.35, 0.3, 0.25, -0.85, -0.62, 0.3, mat='c_bag', bevel=0.05))
    p.append(gbox(0.7, 0.4, 0.07, 0.15, -1.0, 0, mat='sandbag', bevel=0.03))
    p.append(cyl(0.05, 0.5, (-0.3, -0.3, 0.05), (0, math.pi / 2, 0.4), 'wood_dark', 6))
    join(p, 'camp')


@model('pier', 'base')
def pier():
    """Ponton en bois (part de la côte vers -Y, au-dessus de l'eau) + bateau amarré."""
    p = []
    L, W = 2.6, 0.9
    for k in range(int(L / 0.14)):
        y = -0.1 - k * 0.14
        p.append(gbox(W + (0.04 if k % 3 else 0), 0.12, 0.04, 0, y, 0.18, (0, 0, (k % 5 - 2) * 0.01), 'wood', 0.008))
    for y in (-0.2, -1.2, -2.2, -L + 0.05):
        for sx in (-1, 1):
            p.append(tube((sx * W / 2, y, -1.2), (sx * W / 2, y, 0.32), 0.05, 'wood_dark', 8))
    for sx in (-1, 1):
        p.append(gbox(0.06, L, 0.06, sx * W / 2, -L / 2, 0.12, mat='wood_dark'))
    # Bateau à moteur amarré à droite
    bx, by = W / 2 + 0.45, -1.6
    hull = [gbox(0.62, 1.5, 0.22, bx, by, -0.12, mat='boat_hull', bevel=0.08),
            box(0.44, 0.4, 0.22, (bx, by - 0.78, -0.02), (0.5, 0, 0), 'boat_hull', 0.06),
            gbox(0.5, 1.3, 0.03, bx, by + 0.05, 0.08, mat='wood', bevel=0.01),
            gbox(0.5, 0.16, 0.06, bx, by + 0.3, 0.1, mat='wood_dark', bevel=0.01),
            gbox(0.18, 0.16, 0.3, bx, by + 0.78, 0.0, mat='black', bevel=0.03),
            tube((bx, by + 0.82, -0.2), (bx, by + 0.86, -0.4), 0.02, 'metal_dark', 6),
            tube((bx - 0.2, by - 0.6, 0.12), (W / 2, by - 0.6, 0.25), 0.008, 'rope', 4)]
    p += hull
    p.append(gbox(0.3, 0.3, 0.3, -0.2, -0.35, 0.2, mat='wood', bevel=0.02))
    p.append(cyl(0.12, 0.08, (0.25, -0.4, 0.24), mat='rope', seg=12))
    join(p, 'pier')
    empty('boat', (bx, by, 0))


@model('chest', 'base')
def chest():
    """Coffre de rangement posé par le joueur (avant = -Y, 0.7 x 0.48 case)."""
    p = [gbox(0.66, 0.44, 0.3, mat='wood', bevel=0.015),                       # caisse
         gbox(0.68, 0.46, 0.13, 0, 0, 0.3, mat='wood_dark', bevel=0.02),         # couvercle
         gbox(0.7, 0.48, 0.03, 0, 0, 0.0, mat='metal_dark'),                     # socle
         gbox(0.1, 0.03, 0.1, 0, -0.235, 0.24, mat='gold_trim', bevel=0.01),      # serrure
         box(0.03, 0.02, 0.04, (0, -0.255, 0.27), mat='black')]
    for x in (-0.25, 0.25):                                                       # ferrures
        p.append(gbox(0.05, 0.47, 0.44, x, 0, 0.0, mat='metal_dark', bevel=0.005))
    for x in (-0.36, 0.36):                                                       # poignées
        p.append(box(0.02, 0.14, 0.03, (x, 0, 0.2), mat='steel'))
    join(p, 'chest')
