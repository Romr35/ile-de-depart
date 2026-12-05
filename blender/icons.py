# ============================================================
#  Icônes des ressources : un petit modèle 3D texturé par ressource
#  (bois, pierre, cuivre...), rendu dans Blender (Cycles, fond transparent)
#  vers assets/icons/<ressource>.png. Le jeu les affiche à la place des émojis.
#    npm run icones                 (toutes)
#    npm run icones -- wood gold    (quelques-unes)
#  Ajouter une ressource : une fonction @icon('nom') ici, puis relancer.
# ============================================================
import bpy, math, os, sys, random
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, cyl, tube, ico, sphere, torus, join, finish, material, clear_scene, ROOT

ICON_DIR = os.path.join(ROOT, 'assets', 'icons')
SIZE = 128
H = math.pi / 2
ICONS = {}


def icon(name):
    def wrap(fn):
        ICONS[name] = fn
        return fn
    return wrap


# ---------- Modèles (Z en haut, environ 1 unité de large) ----------
@icon('wood')
def wood():
    p = []
    for x, z in ((-0.13, 0.12), (0.13, 0.12), (0, 0.34)):
        p.append(cyl(0.13, 0.7, (x, 0, z), (H, 0, 0), 'bark', 14))
        for y in (-0.352, 0.352):                       # bouts coupés (cernes clairs)
            p.append(cyl(0.118, 0.01, (x, y, z), (H, 0, 0), 'res_wood_end', 14))
    join(p, 'wood')


@icon('scrap')
def scrap():
    p = [box(0.5, 0.32, 0.03, (0.02, 0.05, 0.03), (0.08, -0.1, 0.35), 'rust', 0.01)]
    p.append(cyl(0.09, 0.07, (-0.18, -0.12, 0.1), (0.3, 0.2, 0), 'res_iron', 6))       # écrou
    p.append(cyl(0.04, 0.08, (-0.18, -0.12, 0.1), (0.3, 0.2, 0), 'black', 10))
    p.append(cyl(0.07, 0.05, (0.2, -0.15, 0.22), (H, 0, 0.5), 'res_iron', 6))           # boulon
    p.append(tube((0.2, -0.15, 0.22), (0.38, 0.05, 0.22), 0.03, 'metal', 8))
    p.append(torus(0.08, 0.02, (0.05, -0.2, 0.06), (0.2, 0, 0), 'res_copper', 14, 6))   # rondelle
    p.append(tube((-0.3, 0.12, 0.05), (0.05, 0.25, 0.22), 0.025, 'rust', 6))          # tige tordue
    join(p, 'scrap')


@icon('stone')
def stone():
    join([ico(0.3, (0, 0.05, 0.2), (1.2, 1, 0.75), mat='stone', sub=3, amp=0.07, freq=2.5, seed=3),
          ico(0.18, (0.32, -0.15, 0.12), (1, 0.9, 0.8), mat='stone', sub=3, amp=0.05, freq=3, seed=8),
          ico(0.12, (-0.32, -0.18, 0.08), mat='stone_dark', sub=2, amp=0.04, freq=3, seed=5)], 'stone')


def ore(mat, seed):
    p = [ico(0.3, (0, 0, 0.18), (1.2, 1, 0.7), mat='stone_dark', sub=3, amp=0.06, freq=2.5, seed=seed)]
    rnd = random.Random(seed)
    for i in range(7):
        a = i * 0.9 + rnd.random()
        p.append(ico(rnd.uniform(0.06, 0.1), (math.cos(a) * 0.25, math.sin(a) * 0.2, 0.24 + rnd.uniform(-0.04, 0.1)),
                     mat=mat, sub=1, amp=0.02, freq=4, seed=i))
    return p


def ingot(x, y, z, mat, rz=0.0):
    return box(0.42, 0.2, 0.12, (x, y, z), (0, 0, rz), mat, 0.03)


@icon('copper')
def copper():
    join(ore('res_copper', 11), 'copper')


@icon('metal')
def metal():
    join([ingot(-0.12, 0, 0.06, 'res_iron'), ingot(0.14, 0.05, 0.06, 'res_iron'),
          ingot(0.01, 0.02, 0.18, 'res_iron', 0.15)], 'metal')


@icon('silver')
def silver():
    join([ingot(-0.12, 0, 0.06, 'res_silver'), ingot(0.14, 0.05, 0.06, 'res_silver'),
          ingot(0.01, 0.02, 0.18, 'res_silver', -0.15),
          ico(0.06, (0.32, -0.22, 0.05), mat='res_silver', sub=1, amp=0.02, freq=4, seed=2)], 'silver')


@icon('gold')
def gold():
    p = []
    for i in range(6):                                  # pile de pièces
        p.append(cyl(0.14, 0.035, (-0.12 + i * 0.006, 0, 0.02 + i * 0.037), (0, 0, i), 'res_gold', 20))
    p.append(cyl(0.14, 0.035, (0.2, -0.12, 0.08), (1.1, 0, 0.3), 'res_gold', 20))       # pièce debout
    p.append(cyl(0.1, 0.04, (0.2, -0.12, 0.08), (1.1, 0, 0.3), 'gold_trim', 20))
    join(p, 'gold')


def leaf(x, y, z, rz, s=1.0):
    return [ico(0.22 * s, (x, y, z), (1.0, 0.45, 0.06), (0.25, 0, rz), 'res_leaf', 2),
            tube((x - math.cos(rz) * 0.3 * s, y - math.sin(rz) * 0.3 * s, z - 0.03),
                 (x + math.cos(rz) * 0.2 * s, y + math.sin(rz) * 0.2 * s, z + 0.01), 0.008, 'wood_dark', 4)]


@icon('leaves')
def leaves():
    join(leaf(-0.1, 0.05, 0.05, 0.4) + leaf(0.1, -0.05, 0.1, -0.5, 0.9) + leaf(0, 0.1, 0.16, 1.4, 0.8), 'leaves')


@icon('meat')
def meat():
    join([ico(0.26, (0, 0, 0.16), (1.25, 0.95, 0.55), mat='res_meat', sub=3, amp=0.03, freq=3, seed=2),
          ico(0.25, (0.02, 0, 0.13), (1.32, 1.02, 0.4), mat='res_fat', sub=2),
          tube((-0.45, 0, 0.16), (0.45, 0, 0.16), 0.045, 'bone', 8),
          sphere(0.06, (-0.47, 0.04, 0.16), mat='bone'), sphere(0.06, (-0.47, -0.04, 0.16), mat='bone'),
          sphere(0.06, (0.47, 0.04, 0.16), mat='bone'), sphere(0.06, (0.47, -0.04, 0.16), mat='bone')], 'meat')


@icon('leather')
def leather():
    p = [cyl(0.15, 0.62, (0, 0, 0.15), (0, H, 0), 'res_leather', 16),
         box(0.5, 0.3, 0.02, (0, -0.25, 0.01), (0, 0, 0.05), 'res_leather', 0.01)]   # bord déroulé
    for x in (-0.18, 0.18):
        p.append(torus(0.155, 0.018, (x, 0, 0.15), (0, H, 0), 'rope', 16, 6))
    join(p, 'leather')


@icon('fish')
def fish():
    join([sphere(0.2, (0, 0, 0.16), (1.7, 0.55, 0.85), mat='res_fish', seg=16, rings=10),
          sphere(0.19, (0, 0, 0.13), (1.6, 0.5, 0.7), mat='res_fish_belly', seg=16, rings=10),
          cyl(0.15, 0.03, (0.42, 0, 0.16), (H, 0, 0), 'res_fish', 3, 0.15),            # queue
          box(0.18, 0.02, 0.1, (0.0, 0, 0.32), (0, 0.4, 0), 'res_fish', 0.01),           # nageoire
          sphere(0.03, (-0.24, -0.09, 0.2), mat='black', seg=8, rings=6)], 'fish')


@icon('sap')
def sap():
    join([cyl(0.17, 0.3, (0, 0, 0.15), mat='res_jar', seg=20),
          cyl(0.155, 0.24, (0, 0, 0.125), mat='res_sap', seg=20),
          cyl(0.15, 0.05, (0, 0, 0.32), mat='wood_dark', seg=20),
          ico(0.07, (0.24, -0.1, 0.03), (1, 1, 0.5), mat='res_sap', sub=2)], 'sap')


@icon('whetstone')
def whetstone():
    join([box(0.6, 0.2, 0.1, (0, 0.05, 0.05), (0, 0, 0.2), 'res_whet', 0.025),
          box(0.6, 0.2, 0.06, (0, 0.05, 0.13), (0, 0, 0.2), 'stone_dark', 0.02),
          box(0.4, 0.14, 0.07, (0.05, -0.2, 0.035), (0, 0, -0.3), 'res_whet', 0.02)], 'whetstone')


@icon('grease')
def grease():
    join([cyl(0.22, 0.16, (0, 0, 0.08), mat='metal', seg=24),
          cyl(0.2, 0.02, (0, 0, 0.155), mat='res_grease', seg=24),
          ico(0.14, (0.02, 0.02, 0.17), (1.2, 1, 0.55), mat='res_grease', sub=3, amp=0.02, freq=4, seed=1),
          torus(0.22, 0.012, (0, 0, 0.16), mat='metal_dark', seg=24, seg2=4)], 'grease')


@icon('teeth')
def teeth():
    p = []
    for i, (x, y, r) in enumerate(((-0.2, 0.05, 0.4), (0.02, -0.04, -0.15), (0.24, 0.06, -0.6))):
        p.append(cyl(0.1, 0.32, (x, y, 0.2), (0.35, 0, r), 'res_tooth', 12, 0.012))    # croc
        p.append(sphere(0.1, (x + math.sin(r) * 0.055, y - math.cos(r) * 0.055, 0.05),
                        (1, 1, 0.7), mat='res_tooth', seg=12, rings=8))
    join(p, 'teeth')


@icon('plates')
def plates():
    p = []
    for i, (z, r) in enumerate(((0.03, 0.0), (0.09, 0.25), (0.15, -0.15))):
        p.append(box(0.5, 0.4, 0.04, (0.02 * i, 0, z), (0, 0, r), 'res_plate', 0.02))
        for sx in (-1, 1):
            for sy in (-1, 1):
                c, s = math.cos(r), math.sin(r)
                x, y = sx * 0.2, sy * 0.15
                p.append(sphere(0.022, (0.02 * i + x * c - y * s, x * s + y * c, z + 0.02),
                                mat='steel', seg=8, rings=4))
    join(p, 'plates')


# ---------- Rendu ----------
def setup_scene():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 48
    sc.cycles.device = 'CPU'
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.55, 0.6, 1)
    sc.world = world
    # verre du pot de sève
    if 'res_jar' in bpy.data.materials or True:
        m = material('res_jar')
        bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Transmission Weight'].default_value = 1.0


def add_lights_camera():
    sc = bpy.context.scene
    for name, energy, rot in (('key', 4.0, (50, 0, -35)), ('fill', 1.2, (60, 0, 150))):
        l = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
        l.data.energy = energy
        l.rotation_euler = tuple(math.radians(a) for a in rot)
        sc.collection.objects.link(l)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    sc.camera = cam
    meshes = [o for o in sc.objects if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    center = (lo + hi) / 2
    d = Vector((0.55, -1.0, 0.85)).normalized()
    cam.location = center + d * 5
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.view_layer.update()
    inv = cam.matrix_world.inverted()
    loc = [inv @ p for p in pts]
    w = max(p.x for p in loc) - min(p.x for p in loc)
    h = max(p.y for p in loc) - min(p.y for p in loc)
    cam.data.ortho_scale = max(w, h) * 1.08
    cx = (max(p.x for p in loc) + min(p.x for p in loc)) / 2
    cy = (max(p.y for p in loc) + min(p.y for p in loc)) / 2
    cam.location = cam.matrix_world @ Vector((cx, cy, 0))


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    names = [n for n in argv if n in ICONS] or list(ICONS)
    os.makedirs(ICON_DIR, exist_ok=True)
    setup_scene()
    for name in names:
        clear_scene()
        ICONS[name]()
        for ob in bpy.context.scene.objects:
            if ob.type == 'MESH':
                finish(ob, 35)
        add_lights_camera()
        bpy.context.scene.render.filepath = os.path.join(ICON_DIR, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('[icône]', name)


main()
