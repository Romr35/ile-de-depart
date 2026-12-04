# ============================================================
#  Personnages et animaux.
#
#  Les humains ont des pièces séparées que le jeu anime :
#    legL, legR (pivot à la hanche), body (le tronc et la tête),
#    armL, armR (pivot à l'épaule, rangés dans body),
#    hand (au bout de armR : l'arme tenue), hat (haut de la tête).
#  Les animaux : body, head, legFL, legFR, legBL, legBR.
#  Le jeu réduit les humains à 90 % (~1,1 case de haut).
# ============================================================
import math
from mathutils import Matrix, Vector
from kit import model, box, gbox, cyl, tube, ico, sphere, skin, join, set_pivot, empty, rough, deform, torus
import hunyuan
import zombie_mpfb

HIP_Z, SHOULDER_Z, SHOULDER_X, HIP_X = 0.6, 0.98, 0.19, 0.085


def humanoid(name, m, zombie=False, skirt=False, hood=False, shirtless=False, long_hair=False, hunch=0.0):
    """m = noms des matériaux : pants, boots, top, skin, hair, mask, bag, gloves, vest."""
    root = empty(name)
    # --- Jambes ---
    for side, sx in (('L', -1), ('R', 1)):
        x = sx * HIP_X
        p = [skin([(x, 0, HIP_Z + 0.02), (x * 1.05, -0.02, 0.33), (x * 1.05, 0.0, 0.1)], [(0, 1), (1, 2)],
                  [(0.078, 0.085), (0.056, 0.062), (0.045, 0.05)], m['legs'], name='leg')]
        p.append(skin([(x * 1.05, 0.015, 0.13), (x * 1.05, -0.01, 0.045), (x * 1.05, -0.1, 0.035)], [(0, 1), (1, 2)],
                      [0.05, 0.052, 0.04], m['boots'], name='boot'))
        if not zombie:
            p.append(box(0.07, 0.03, 0.08, (x * 1.05, -0.06, 0.33), mat=m['gloves'], bevel=0.015))  # genouillère
        leg = join(p, 'leg' + side)
        set_pivot(leg, (x, 0, HIP_Z), root)

    # --- Tronc + tête ---
    lean = lambda z: -hunch * max(0.0, z - HIP_Z) ** 1.4 * 2.2     # zombie penché en avant
    b = [skin([(0, 0, HIP_Z - 0.04), (0, 0, 0.72), (0, lean(0.86), 0.86), (0, lean(0.97), 0.97), (0, lean(1.04), 1.04)],
              [(0, 1), (1, 2), (2, 3), (3, 4)],
              [(0.15, 0.1), (0.13, 0.085), (0.155, 0.1), (0.17, 0.09), (0.05, 0.05)],
              m['skin'] if shirtless else m['top'], name='torso')]
    hy, hz = lean(1.13) - 0.01, 1.13
    b.append(sphere(0.098, (0, hy, hz), (0.95, 1.05, 1.08), mat=m['skin'], seg=14, rings=10))
    # Yeux
    for sx in (-1, 1):
        b.append(sphere(0.016, (sx * 0.035, hy - 0.088, hz + 0.01), mat=m['eye'], seg=6, rings=4))
    if hood:
        b.append(sphere(0.115, (0, hy + 0.015, hz + 0.02), (1, 1.05, 1.05), mat=m['top'], seg=14, rings=10))
    else:
        hair = sphere(0.104, (0, hy + 0.012, hz + 0.022), (1, 1.05, 1.0), mat=m['hair'], seg=14, rings=10)
        deform(hair, lambda v: v if v.z > hz - 0.02 or v.y > hy + 0.01 else v.__class__((v.x, v.y, hz - 0.02)))
        b.append(hair)
        if long_hair:
            b.append(box(0.17, 0.05, 0.2, (0, hy + 0.08, hz - 0.08), (0.15, 0, 0), m['hair'], 0.03))
    if not zombie:
        # Foulard / masque sur le bas du visage + gilet tactique + sac à dos
        b.append(sphere(0.1, (0, hy - 0.006, hz - 0.035), (1.0, 1.04, 0.55), mat=m['mask'], seg=14, rings=8))
        b.append(box(0.3, 0.2, 0.26, (0, 0, 0.86), mat=m['vest'], bevel=0.04))
        for sx in (-1, 0, 1):
            b.append(box(0.07, 0.03, 0.07, (sx * 0.085, -0.11, 0.8), mat=m['vest'], bevel=0.01))
        b.append(box(0.06, 0.025, 0.05, (0.07, -0.105, 0.93), mat=m['gloves'], bevel=0.008))   # radio
        b.append(box(0.26, 0.13, 0.3, (0, 0.15, 0.86), mat=m['bag'], bevel=0.04))
        b.append(cyl(0.05, 0.24, (0, 0.13, 1.02), (0, math.pi / 2, 0), m['vest'], 10))         # couverture roulée
        b.append(box(0.3, 0.2, 0.04, (0, 0, 0.62), mat=m['bag'], bevel=0.01))                  # ceinture
        b.append(box(0.06, 0.04, 0.07, (-0.13, -0.08, 0.6), mat=m['bag'], bevel=0.01))
    else:
        if not shirtless:
            # Chemise déchirée : le bas est irrégulier
            b.append(skin([(0, 0, 0.6), (0, 0, 0.75)], [(0, 1)], [(0.158, 0.105), (0.14, 0.095)], m['top'], name='rag'))
            rough(b[-1], 0.012, 12, 3)
        b.append(box(0.3, 0.2, 0.05, (0, 0, 0.61), mat=m['legs'], bevel=0.01))
        if skirt:
            b.append(cyl(0.15, 0.24, (0, 0, 0.52), mat=m['legs'], seg=14, r2=0.2))
            rough(b[-1], 0.012, 10, 5)
    body = join(b, 'body')
    set_pivot(body, (0, 0, 0), root)

    # --- Bras ---
    for side, sx in (('L', -1), ('R', 1)):
        x = sx * SHOULDER_X
        sleeve = m['skin'] if (zombie and (shirtless or side == 'L')) else m['top']
        a = [skin([(x, 0, SHOULDER_Z), (x * 1.04, -0.01, 0.77), (x * 1.04, 0.0, 0.57)], [(0, 1), (1, 2)],
                  [0.052, 0.043, 0.036], sleeve, name='arm')]
        a.append(sphere(0.042, (x * 1.04, -0.005, 0.53), (0.9, 1.1, 1.2), mat=m['gloves'] if not zombie else m['skin'], seg=8, rings=6))
        if not zombie:
            a.append(cyl(0.044, 0.05, (x * 1.04, 0, 0.6), mat=m['gloves'], seg=10))   # poignet de gant
        arm = join(a, 'arm' + side)
        set_pivot(arm, (x, 0, SHOULDER_Z), body)
        if side == 'R':
            empty('hand', (x * 1.04, -0.01, 0.5), arm)
    empty('hat', (0, hy, hz + 0.09), body)
    return root


SURVIVOR = dict(legs='c_pants', boots='c_boots', top='c_jacket', skin='c_skin', hair='c_hair', mask='c_mask',
                bag='c_bag', gloves='c_gloves', vest='c_vest', eye='c_eye')
ZOMBIE = dict(legs='z_cloth2', boots='c_boots', top='z_cloth', skin='z_skin', hair='c_hair', mask='z_cloth',
              bag='z_cloth2', gloves='z_skin', vest='z_cloth', eye='z_eye')


@model('survivor', 'people')
def survivor():
    humanoid('survivor', SURVIVOR)


@model('zombie_a', 'people')
def zombie_a():
    humanoid('zombie_a', ZOMBIE, zombie=True, hunch=0.18)


@model('zombie_b', 'people')
def zombie_b():
    humanoid('zombie_b', dict(ZOMBIE, legs='z_skin'), zombie=True, skirt=True, long_hair=True, hunch=0.14)


@model('zombie_c', 'people')
def zombie_c():
    humanoid('zombie_c', ZOMBIE, zombie=True, hood=True, hunch=0.22)


@model('zombie_d', 'people')
def zombie_d():
    humanoid('zombie_d', dict(ZOMBIE, legs='z_cloth2'), zombie=True, shirtless=True, hunch=0.25)


# ---------- Zombies réalistes (humain MPFB de blender/sources/humain_mpfb.blend) ----------
ZOMBIES_R = {
    'zombie_r1': dict(shirt='tee', pants='long', hunch=1.0, tilt=9, turn=-6, seed=1, tear=0.14),
    'zombie_r2': dict(shirt='long', pants='torn', hunch=1.4, tilt=-12, turn=8, lean=-4, limp=6, seed=2, tear=0.2, height=1.22),
    'zombie_r3': dict(shirt='vest', pants='long', shoes=False, hunch=0.8, tilt=5, turn=12, lean=5, seed=3, tear=0.1, height=1.27),
    'zombie_r4': dict(shirt='tee', pants='shorts', hunch=1.2, tilt=-6, turn=-10, limp=-5, seed=4, tear=0.25, height=1.24),
    # Coureurs : maigres, très déchirés
    'zombie_run1': dict(body='thin', shirt='tee', pants='torn', shoes=False, hunch=0.7, tilt=7, turn=5, seed=11,
                        tear=0.3, height=1.26),
    'zombie_run2': dict(body='thin', shirt='vest', pants='long', hunch=0.9, tilt=-8, turn=-7, lean=3, seed=12,
                        tear=0.28, height=1.23),
    # Gonflés : ventre énorme, t-shirt trop court
    'zombie_fat1': dict(body='fat', outfit=[('shirt', dict(sleeve='tee', hem=0.80)), ('pants', dict(hem='long')),
                                            ('shoes', {})], hunch=0.6, tilt=10, seed=21, tear=0.05, height=1.22),
    'zombie_fat2': dict(body='fat', outfit=[('shirt', dict(sleeve='vest', hem=0.80)), ('pants', dict(hem='shorts'))],
                        hunch=0.5, tilt=-8, turn=8, limp=4, seed=22, tear=0.06, height=1.21),
    # Hurleurs : maigres, bouche grande ouverte, tête levée
    'zombie_scream1': dict(body='thin', jaw=32, shirt='long', pants='torn', hunch=0.6, tilt=6, seed=31, tear=0.22),
    'zombie_scream2': dict(body='thin', jaw=34, shirt='tee', pants='long', shoes=False, hunch=0.8, tilt=-10, turn=6,
                           seed=32, tear=0.24, height=1.27),
    # En armure : policier et soldat
    'zombie_police': dict(outfit=[('shirt', dict(sleeve='long', mat='zr_navy', tear=0.08)),
                                  ('pants', dict(mat='zr_navy', tear=0.05)), ('boots', dict(mat='zr_boot')),
                                  ('vest', dict(mat='zr_black', off=0.022, smooth=2)),
                                  ('hat', dict(kind='helmet', mat='zr_black'))], hunch=0.9, tilt=5, seed=41, height=1.27),
    'zombie_soldier': dict(outfit=[('shirt', dict(sleeve='long', mat='zr_camo', tear=0.08)),
                                   ('pants', dict(mat='zr_camo', tear=0.05)), ('boots', dict(mat='zr_boot')),
                                   ('vest', dict(mat='zr_olive', off=0.022, smooth=2)),
                                   ('hat', dict(kind='helmet', mat='zr_olive'))], hunch=1.0, tilt=-6, turn=6, seed=42,
                           height=1.28),
    # Anciennes vies (butin : voir ZOMBIE_LIVES dans js/zombies.js)
    'zombie_postman': dict(outfit=[('shirt', dict(sleeve='tee', mat='zr_sky')), ('pants', dict(mat='zr_navy')),
                                   ('shoes', {}), ('strap', dict(mat='zr_leather'))], tilt=8, seed=51, tear=0.1),
    'zombie_doctor': dict(outfit=[('shirt', dict(sleeve='tee', mat='zr_sky')), ('pants', dict(mat='zr_navy')),
                                  ('shoes', {}), ('coat', dict(sleeve='long', mat='zr_white'))],
                          hunch=1.1, tilt=-7, seed=52, tear=0.12),
    'zombie_cook': dict(outfit=[('shirt', dict(sleeve='tee', mat='zr_white')), ('pants', dict(mat='zr_check')),
                                ('shoes', {}), ('apron', dict(mat='zr_black'))], tilt=6, turn=-8, seed=53, tear=0.1,
                        height=1.23),
    'zombie_worker': dict(outfit=[('shirt', dict(sleeve='tee')), ('pants', dict(mat='zr_jeans')),
                                  ('boots', dict(mat='zr_boot')),
                                  ('vest', dict(mat='zr_hivis', bands='zr_reflect', low=0.07, off=0.011)),
                                  ('hat', dict(kind='hard', mat='zr_yellow'))], tilt=-5, seed=54, tear=0.12),
    'zombie_lumberjack': dict(outfit=[('shirt', dict(sleeve='long', mat='zr_plaid')), ('pants', dict(mat='zr_jeans')),
                                      ('boots', dict(mat='zr_boot')), ('hat', dict(kind='beanie', mat='zr_beanie'))],
                              hunch=1.1, tilt=8, turn=-6, seed=55, tear=0.12, height=1.28),
}


def _zombie_r(name):
    def fn():
        zombie_mpfb.build(name, ZOMBIES_R[name])
    return fn


for _n in ZOMBIES_R:
    if zombie_mpfb.available():
        model(_n, 'people')(_zombie_r(_n))


# ---------- Soldat tactique (le personnage du joueur) ----------
#  Même squelette que les survivants (legL, legR, body, armL, armR, hand, hat),
#  avec cagoule, gilet porte-plaques, poches, genouillères, sac d'assaut et
#  fusil en bandoulière dans le dos. Le brassard (c_band) prend la couleur
#  du joueur en coop.
def _move(objs, M):
    """Applique une transformation aux pièces déjà construites (avant join)."""
    for o in objs:
        o.data.transform(M)
    return objs


def _rifle(M):
    """Fusil d'assaut compact, canon vers +X, puis placé avec la matrice M."""
    p = [box(0.26, 0.036, 0.07, (0, 0, 0), mat='gunmetal', bevel=0.008),                 # boîte de culasse
         box(0.2, 0.042, 0.056, (0.22, 0, 0.004), mat='black', bevel=0.01),              # garde-main
         cyl(0.011, 0.16, (0.4, 0, 0.012), (0, math.pi / 2, 0), 'gunmetal', 8),          # canon
         cyl(0.016, 0.05, (0.48, 0, 0.012), (0, math.pi / 2, 0), 'black', 8),            # cache-flamme
         box(0.17, 0.03, 0.055, (-0.21, 0, -0.012), mat='black', bevel=0.01),            # crosse
         box(0.03, 0.04, 0.075, (-0.3, 0, -0.016), mat='c_pads', bevel=0.008),           # plaque de couche
         box(0.042, 0.03, 0.11, (0.05, 0, -0.08), (0, -0.18, 0), 'black', 0.006),        # chargeur
         box(0.028, 0.03, 0.07, (-0.07, 0, -0.06), (0, 0.25, 0), 'black', 0.006),        # poignée
         box(0.07, 0.032, 0.036, (0.0, 0, 0.055), mat='black', bevel=0.006),             # viseur
         box(0.018, 0.03, 0.03, (0.04, 0, 0.055), mat='glass')]                          # verre du viseur
    return _move(p, M)


@model('soldier', 'people')
def soldier():
    # Soldat généré par Hunyuan3D-2 (habillé sur un squelette) ; sinon le soldat en pièces ci-dessous
    if hunyuan.available():
        return hunyuan.build(_rifle)
    return soldier_blocks()


def soldier_blocks():
    root = empty('soldier')
    U, A, P, W = 'c_uniform', 'c_armor', 'c_pouch', 'c_webbing'

    # --- Jambes : treillis camouflé, poche cargo, genouillère, rangers ---
    for side, sx in (('L', -1), ('R', 1)):
        x = sx * HIP_X
        xl = x * 1.05
        p = [skin([(x, 0, HIP_Z + 0.02), (xl, -0.02, 0.33), (xl, 0.0, 0.14)], [(0, 1), (1, 2)],
                  [(0.086, 0.092), (0.06, 0.066), (0.05, 0.054)], U, name='leg')]
        p.append(box(0.03, 0.095, 0.1, (xl + sx * 0.075, -0.005, 0.46), mat=U, bevel=0.012))     # poche cargo
        p.append(box(0.032, 0.1, 0.022, (xl + sx * 0.077, -0.005, 0.515), mat=U, bevel=0.006))   # rabat
        p.append(box(0.092, 0.045, 0.105, (xl, -0.062, 0.33), mat='c_pads', bevel=0.022))       # genouillère
        p.append(cyl(0.064, 0.022, (xl, -0.005, 0.36), mat=W, seg=12))                          # sangle
        p.append(skin([(xl, 0.01, 0.19), (xl, 0.0, 0.075), (xl, -0.082, 0.055)], [(0, 1), (1, 2)],
                      [0.06, (0.062, 0.066), (0.05, 0.052)], 'c_boots', name='boot'))
        p.append(box(0.104, 0.2, 0.032, (xl, -0.034, 0.016), mat='black', bevel=0.012))         # semelle
        p.append(cyl(0.062, 0.03, (xl, 0.004, 0.16), mat=U, seg=12))                            # bas du pantalon
        if side == 'R':                                                                          # holster de cuisse
            p.append(box(0.045, 0.095, 0.15, (xl + 0.085, -0.01, 0.47), mat=A, bevel=0.012))
            p.append(box(0.04, 0.035, 0.06, (xl + 0.085, -0.02, 0.56), (0.25, 0, 0), 'black', 0.006))
            p.append(cyl(0.07, 0.024, (xl, -0.005, 0.5), mat=W, seg=12))
        leg = join(p, 'leg' + side)
        set_pivot(leg, (x, 0, HIP_Z), root)

    # --- Tronc + tête ---
    hy, hz = -0.01, 1.13
    b = [skin([(0, 0, HIP_Z - 0.04), (0, 0, 0.72), (0, 0, 0.86), (0, 0, 0.97), (0, 0, 1.04)],
              [(0, 1), (1, 2), (2, 3), (3, 4)],
              [(0.15, 0.1), (0.13, 0.086), (0.155, 0.1), (0.17, 0.09), (0.05, 0.05)], U, name='torso')]
    # Tête : cagoule camouflée, ouverture des yeux, masque sur le bas du visage
    b.append(sphere(0.098, (0, hy, hz), (0.95, 1.05, 1.08), mat='c_balaclava', seg=16, rings=12))
    b.append(sphere(0.106, (0, hy + 0.016, hz + 0.012), (1.0, 1.0, 1.06), mat='c_balaclava', seg=16, rings=12))
    b.append(cyl(0.088, 0.09, (0, hy + 0.012, 1.03), mat='c_balaclava', seg=16, r2=0.068))     # col de la cagoule
    b.append(box(0.108, 0.024, 0.034, (0, hy - 0.097, hz + 0.014), mat='c_skin', bevel=0.01))   # peau autour des yeux
    for sx in (-1, 1):
        b.append(sphere(0.0105, (sx * 0.03, hy - 0.108, hz + 0.015), mat='c_eye', seg=8, rings=6))
    m = sphere(0.1, (0, hy - 0.012, hz - 0.06), (1.04, 1.08, 0.5), mat=P, seg=16, rings=8)        # masque
    deform(m, lambda v: v if v.y < 0.0 else v.__class__((v.x * 0.9, v.y * 0.6, v.z)))
    b.append(m)
    # Gilet porte-plaques : plaques avant/arrière, ceinture abdominale, bretelles
    b.append(box(0.27, 0.05, 0.27, (0, -0.108, 0.84), mat=A, bevel=0.03))
    b.append(box(0.27, 0.05, 0.29, (0, 0.108, 0.85), mat=A, bevel=0.03))
    b.append(box(0.33, 0.215, 0.12, (0, 0, 0.74), mat=A, bevel=0.035))
    for sx in (-1, 1):
        b.append(box(0.065, 0.22, 0.03, (sx * 0.095, 0, 0.985), mat=A, bevel=0.012))
    # Porte-chargeurs (3) avec rabats, poche administrative, radio + antenne
    for sx in (-1, 0, 1):
        b.append(box(0.066, 0.042, 0.09, (sx * 0.078, -0.152, 0.775), mat=P, bevel=0.012))
        b.append(box(0.068, 0.046, 0.022, (sx * 0.078, -0.153, 0.825), mat=A, bevel=0.006))
    b.append(box(0.1, 0.03, 0.07, (-0.065, -0.146, 0.915), mat=P, bevel=0.01))
    b.append(box(0.05, 0.02, 0.026, (-0.065, -0.162, 0.93), mat='c_band', bevel=0.004))       # écusson
    b.append(box(0.046, 0.032, 0.085, (0.085, -0.148, 0.92), mat='black', bevel=0.008))       # radio
    b.append(tube((0.098, -0.148, 0.96), (0.104, -0.14, 1.12), 0.004, 'black', 5))            # antenne
    b.append(box(0.03, 0.022, 0.03, (0.03, -0.142, 0.955), mat='lamp_cold', bevel=0.005))     # lampe de poitrine
    # Ceinturon, boucle, poche de vidage
    b.append(box(0.33, 0.215, 0.045, (0, 0, 0.6), mat=W, bevel=0.012))
    b.append(box(0.06, 0.02, 0.035, (0, -0.11, 0.6), mat='gunmetal', bevel=0.005))
    b.append(box(0.075, 0.065, 0.085, (-0.13, 0.085, 0.575), mat=P, bevel=0.015))
    b.append(box(0.07, 0.06, 0.075, (0.13, 0.085, 0.58), mat=P, bevel=0.014))                 # trousse de soins
    b.append(box(0.03, 0.062, 0.03, (0.13, 0.085, 0.59), mat='paper', bevel=0.004))
    # Sac d'assaut (sangles MOLLE) + fusil en bandoulière
    b.append(box(0.24, 0.12, 0.27, (0, 0.19, 0.84), mat=P, bevel=0.04))
    b.append(box(0.245, 0.13, 0.045, (0, 0.19, 0.985), mat=A, bevel=0.02))
    for z in (0.76, 0.82, 0.88):
        b.append(box(0.246, 0.122, 0.012, (0, 0.19, z), mat=W))
    for sx in (-1, 1):
        b.append(box(0.04, 0.09, 0.16, (sx * 0.135, 0.19, 0.8), mat=P, bevel=0.012))
    b.extend(_rifle(Matrix.Translation(Vector((0.0, 0.27, 0.86))) @ Matrix.Rotation(-0.8, 4, 'Y')))
    body = join(b, 'body')
    set_pivot(body, (0, 0, 0), root)

    # --- Bras : manches camouflées, brassard, coudières, gants tactiques ---
    for side, sx in (('L', -1), ('R', 1)):
        x = sx * SHOULDER_X
        xa = x * 1.04
        a = [skin([(x, 0, SHOULDER_Z), (xa, -0.01, 0.77), (xa, 0.0, 0.6)], [(0, 1), (1, 2)],
                  [0.056, 0.046, 0.04], U, name='arm')]
        a.append(cyl(0.057, 0.04, (x * 1.02, -0.004, 0.875), mat='c_band', seg=12))             # brassard
        if side == 'L':
            a.append(box(0.014, 0.06, 0.055, (xa + sx * 0.05, -0.004, 0.93), mat='c_pads', bevel=0.006))
        a.append(box(0.06, 0.04, 0.065, (xa, 0.04, 0.77), mat='c_pads', bevel=0.015))            # coudière
        a.append(cyl(0.045, 0.06, (xa, 0, 0.6), mat='c_tgloves', seg=10))                        # poignet du gant
        a.append(sphere(0.044, (xa, -0.006, 0.53), (0.9, 1.1, 1.2), mat='c_tgloves', seg=10, rings=8))
        a.append(box(0.05, 0.02, 0.03, (xa, -0.045, 0.54), mat='c_pads', bevel=0.006))         # coques des jointures
        arm = join(a, 'arm' + side)
        set_pivot(arm, (x, 0, SHOULDER_Z), body)
        if side == 'R':
            empty('hand', (xa, -0.01, 0.5), arm)
    empty('hat', (0, hy, hz + 0.1), body)
    return root


# ---------- Chapeaux des PNJ (posés sur le repère "hat") ----------
@model('hat_wide', 'people')
def hat_wide():
    join([cyl(0.2, 0.015, (0, 0, 0.0), mat='c_hat', seg=18),
          cyl(0.1, 0.1, (0, 0, 0.05), mat='c_hat', seg=14, r2=0.09),
          cyl(0.102, 0.022, (0, 0, 0.02), mat='c_bag', seg=14)], 'hat_wide')


@model('cap', 'people')
def cap():
    c = sphere(0.108, (0, 0, -0.03), (1, 1.05, 0.7), mat='c_hat', seg=14, rings=8)
    deform(c, lambda v: v if v.z > -0.03 else v.__class__((v.x, v.y, -0.03)))
    join([c, box(0.16, 0.1, 0.012, (0, -0.12, -0.03), (0.12, 0, 0), 'c_hat', 0.004)], 'cap')


# ---------- Animaux (avant vers -Y) ----------
def quadruped(name, L, H, R, fur, legs_mat='hoof', neck=0.0, head_r=0.08, snout=0.08, ears=0.0, antlers=False,
              tail=0.05, tusks=False, leg_r=0.03):
    """L = longueur du corps, H = hauteur au garrot, R = rayon du corps."""
    root = empty(name)
    bz = H - R * 0.4
    body = [skin([(0, L * 0.5, bz), (0, 0, bz + R * 0.05), (0, -L * 0.5, bz + R * 0.1)], [(0, 1), (1, 2)],
                 [(R * 0.9, R * 0.95), (R, R * 1.05), (R * 0.95, R)], fur, name='trunk')]
    if tail:
        body.append(tube((0, L * 0.5 + R * 0.7, bz + R * 0.3), (0, L * 0.5 + R * 0.7 + tail, bz + R * 0.1), tail * 0.35,
                         'fur_light' if name == 'deer' else fur, 6))
    b = join(body, 'body')
    set_pivot(b, (0, 0, 0), root)
    # Tête (pivot à la base du cou, pour baisser la tête et brouter)
    nb = (0, -L * 0.5 - R * 0.3, bz + R * 0.3)
    hz = bz + R * 0.3 + neck
    hy = nb[1] - R * 0.3 - neck * 0.3
    h = [skin([nb, (0, hy, hz)], [(0, 1)], [R * 0.55, head_r * 0.8], fur, name='neck'),
         ico(head_r, (0, hy, hz), (0.85, 1.2, 0.9), mat=fur, sub=2),
         ico(head_r * 0.6, (0, hy - head_r - snout * 0.5, hz - head_r * 0.3), (0.8, 1.4, 0.75), mat=fur, sub=2),
         sphere(head_r * 0.22, (0, hy - head_r - snout, hz - head_r * 0.3), mat='black', seg=6, rings=4)]
    for sx in (-1, 1):
        h.append(sphere(head_r * 0.14, (sx * head_r * 0.6, hy - head_r * 0.6, hz + head_r * 0.2), mat='black', seg=6, rings=4))
        if ears:
            h.append(ico(ears * 0.35, (sx * head_r * 0.6, hy + head_r * 0.3, hz + head_r * 0.6 + ears * 0.5), (0.5, 0.3, 1.6),
                         (0.2, 0, sx * 0.4), fur, sub=1))
        if antlers:
            base = (sx * head_r * 0.4, hy + head_r * 0.2, hz + head_r * 0.8)
            tip = (sx * 0.2, hy + 0.06, hz + 0.32)
            h.append(tube(base, tip, 0.012, 'antler', 5))
            mid = tuple((a * 0.55 + c * 0.45) for a, c in zip(base, tip))
            h.append(tube(mid, (sx * 0.08, hy - 0.08, hz + 0.3), 0.009, 'antler', 5))
            h.append(tube(tip, (sx * 0.26, hy + 0.14, hz + 0.4), 0.008, 'antler', 5))
        if tusks:
            h.append(tube((sx * head_r * 0.4, hy - head_r - snout * 0.6, hz - head_r * 0.5),
                          (sx * head_r * 0.6, hy - head_r - snout * 0.9, hz - head_r * 0.05), 0.008, 'bone', 5, 0.002))
    head = join(h, 'head')
    set_pivot(head, nb, b)
    # Pattes (pivot en haut de la patte)
    for nm, sx, sy in (('legFL', -1, -1), ('legFR', 1, -1), ('legBL', -1, 1), ('legBR', 1, 1)):
        top = (sx * R * 0.5, sy * L * 0.42, bz - R * 0.2)
        p = [skin([top, (sx * R * 0.52, sy * L * 0.42 + 0.01 * sy, (bz - R * 0.2) * 0.45), (sx * R * 0.52, sy * L * 0.42, 0.04)],
                  [(0, 1), (1, 2)], [leg_r * 1.6, leg_r, leg_r * 0.8], fur, name='leg'),
             cyl(leg_r * 0.9, 0.05, (sx * R * 0.52, sy * L * 0.42, 0.025), mat=legs_mat, seg=8)]
        leg = join(p, nm)
        set_pivot(leg, top, root)
    return root


@model('deer', 'people')
def deer():
    quadruped('deer', L=0.62, H=0.72, R=0.15, fur='fur', neck=0.22, head_r=0.075, snout=0.07, ears=0.1,
              antlers=True, tail=0.06, leg_r=0.022)


@model('boar', 'people')
def boar():
    quadruped('boar', L=0.55, H=0.45, R=0.17, fur='fur_dark', neck=0.02, head_r=0.1, snout=0.1, ears=0.07,
              tusks=True, tail=0.05, leg_r=0.028)


@model('rabbit', 'people')
def rabbit():
    quadruped('rabbit', L=0.16, H=0.16, R=0.075, fur='fur_light', legs_mat='fur_light', neck=0.03, head_r=0.05,
              snout=0.02, ears=0.09, tail=0.03, leg_r=0.016)


@model('fish', 'people')
def fish():
    """Poisson pêché (tenu en main / posé)."""
    f = [ico(0.1, (0, 0, 0), (0.45, 1.6, 0.7), mat='fish', sub=2),
         ico(0.06, (0, 0.17, 0), (0.15, 0.8, 1.2), mat='fish', sub=1),
         sphere(0.012, (0.03, -0.11, 0.02), mat='black', seg=6, rings=4),
         sphere(0.012, (-0.03, -0.11, 0.02), mat='black', seg=6, rings=4)]
    join(f, 'fish')
