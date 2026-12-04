# ============================================================
#  Outils et armes tenus en main (repère "hand" du personnage).
#  La poignée est à l'origine.
#   - Outils et armes de mêlée : ils pointent vers l'avant (-Y).
#   - Armes à feu : le canon descend le long du bras (-Z) ; quand
#     le personnage vise, son bras se lève et le canon vise devant.
# ============================================================
import math
from kit import model, box, cyl, tube, ico, join, torus

H = math.pi / 2


def handle(length, r=0.018, mat='wood', back=0.05):
    return tube((0, back, 0), (0, -length, 0), r, mat, 8)


@model('axe', 'items')
def axe():
    join([handle(0.46),
          box(0.035, 0.08, 0.09, (0, -0.4, 0.0), mat='metal_dark', bevel=0.01),
          box(0.02, 0.1, 0.12, (0, -0.4, -0.08), mat='steel', bevel=0.01),
          cyl(0.022, 0.04, (0, 0.02, 0), (H, 0, 0), 'c_gloves', 8)], 'axe')


@model('knife', 'items')
def knife():
    join([tube((0, 0.03, 0), (0, -0.09, 0), 0.02, 'wood_dark', 8),
          box(0.05, 0.015, 0.02, (0, -0.095, 0), mat='steel'),
          box(0.008, 0.2, 0.045, (0, -0.2, -0.008), mat='steel', bevel=0.003)], 'knife')


@model('pipe', 'items')
def pipe():
    join([tube((0, 0.04, 0), (0, -0.62, 0), 0.025, 'metal', 10),
          cyl(0.034, 0.05, (0, -0.6, 0), (H, 0, 0), 'rust', 10),
          cyl(0.03, 0.12, (0, -0.02, 0), (H, 0, 0), 'c_gloves', 8)], 'pipe')


@model('bat', 'items')
def bat():
    p = [tube((0, 0.04, 0), (0, -0.62, 0), 0.022, 'wood', 10, 0.045)]
    for k in range(5):
        a = k * 1.3
        y = -0.4 - k * 0.04
        p.append(tube((math.cos(a) * 0.035, y, math.sin(a) * 0.035), (math.cos(a) * 0.08, y, math.sin(a) * 0.08), 0.004, 'steel', 4))
    join(p, 'bat')


@model('machete', 'items')
def machete():
    join([tube((0, 0.03, 0), (0, -0.12, 0), 0.02, 'black', 8),
          box(0.008, 0.44, 0.07, (0, -0.34, -0.01), (0.05, 0, 0), 'steel', 0.003)], 'machete')


@model('silver_blade', 'items')
def silver_blade():
    join([tube((0, 0.03, 0), (0, -0.12, 0), 0.02, 'wood_dark', 8),
          box(0.12, 0.02, 0.03, (0, -0.125, 0), mat='gold_trim', bevel=0.005),
          box(0.01, 0.5, 0.06, (0, -0.38, 0), mat='silver_mtl', bevel=0.004)], 'silver_blade')


@model('pickaxe', 'items')
def pickaxe():
    join([handle(0.5),
          tube((0, -0.44, -0.16), (0, -0.44, 0.16), 0.02, 'metal_dark', 6, 0.006)], 'pickaxe')


@model('crowbar', 'items')
def crowbar():
    join([tube((0, 0.04, 0), (0, -0.5, 0), 0.013, 'red_light', 6),
          tube((0, -0.5, 0), (0, -0.56, -0.06), 0.012, 'red_light', 6)], 'crowbar')


@model('sledge', 'items')
def sledge():
    join([handle(0.55, 0.02),
          box(0.07, 0.08, 0.18, (0, -0.5, 0), mat='metal_dark', bevel=0.015)], 'sledge')


@model('chainsaw', 'items')
def chainsaw():
    join([box(0.08, 0.16, 0.12, (0, -0.04, 0.02), mat='paint', bevel=0.02),
          box(0.012, 0.36, 0.06, (0, -0.3, 0.0), mat='steel', bevel=0.01),
          torus(0.05, 0.008, (0, 0.04, 0.09), (0, H, 0), 'black', 10, 4)], 'chainsaw')


@model('drill', 'items')
def drill():
    join([box(0.06, 0.18, 0.08, (0, -0.06, 0.03), mat='paint', bevel=0.015),
          cyl(0.03, 0.06, (0, -0.17, 0.03), (H, 0, 0), 'black', 10),
          tube((0, -0.2, 0.03), (0, -0.36, 0.03), 0.01, 'steel', 6, 0.002)], 'drill')


@model('fishing_rod', 'items')
def fishing_rod():
    tip = (0, -0.75, 0.55)
    join([tube((0, 0.06, -0.02), (0, -0.12, 0.04), 0.018, 'black', 8),
          tube((0, -0.12, 0.04), tip, 0.008, 'wood', 6, 0.003),
          cyl(0.03, 0.03, (0.03, -0.02, 0.02), (0, H, 0), 'metal_dark', 10)], 'fishing_rod')


def gun(name, length, barrel_mat='gunmetal', stock=None, extra=()):
    p = [box(0.045, 0.05, length, (0, -0.02, -length / 2 + 0.05), mat=barrel_mat, bevel=0.008),
         box(0.035, 0.1, 0.06, (0, 0.04, 0.02), mat='black', bevel=0.008)]
    if stock:
        p.append(box(0.04, 0.06, stock, (0, 0.0, stock / 2 + 0.04), mat='wood_dark', bevel=0.01))
    p.extend(extra)
    join(p, name)


@model('pistol', 'items')
def pistol():
    gun('pistol', 0.22)


@model('shotgun', 'items')
def shotgun():
    gun('shotgun', 0.6, stock=0.2, extra=[box(0.05, 0.06, 0.16, (0, -0.03, -0.2), mat='wood_dark', bevel=0.01)])


@model('rifle', 'items')
def rifle():
    gun('rifle', 0.74, 'gunmetal', stock=0.24,
        extra=[cyl(0.022, 0.16, (0, -0.07, -0.12), mat='black', seg=8),
               box(0.05, 0.06, 0.22, (0, -0.02, -0.28), mat='wood_dark', bevel=0.01)])
