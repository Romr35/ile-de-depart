# ============================================================
#  Boîte à outils pour modéliser en Python dans Blender.
#
#  Repère Blender : Z vers le haut, l'AVANT des modèles regarde -Y,
#  1 unité = 1 case du jeu. L'export glTF convertit tout seul vers
#  le repère du jeu (Three.js : Y en haut, avant = +Z).
#
#  Toutes les pièces sont construites directement à leur place
#  (pas de transformation d'objet), puis assemblées avec join().
# ============================================================
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler, noise
from materials import MATERIALS

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(ROOT, 'assets', 'models')
TEX_DIR = os.path.join(ROOT, 'assets', 'textures')


def tex_path(name):
    """assets/textures/<nom>.png, ou .jpg pour les textures peintes par Hunyuan3D (hy_*)."""
    p = os.path.join(TEX_DIR, name + '.png')
    return p if os.path.exists(p) else os.path.join(TEX_DIR, name + '.jpg')


def save_jpeg(img, name):
    """Écrit une image Blender en assets/textures/<nom>.jpg (bien plus léger qu'un PNG)."""
    img.filepath_raw = os.path.join(TEX_DIR, name + '.jpg')
    img.file_format = 'JPEG'
    try:
        img.save(quality=90)
    except TypeError:            # vieux Blender : qualité par défaut
        img.save()
    old = os.path.join(TEX_DIR, name + '.png')
    if os.path.exists(old):
        os.remove(old)

MODELS = {}      # nom -> (groupe, fonction)


def model(name, group='world'):
    """Décorateur : enregistre une fonction qui construit un modèle."""
    def wrap(fn):
        MODELS[name] = (group, fn)
        return fn
    return wrap


# ---------- Couleurs et matériaux ----------
def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = h.lstrip('#')
    return tuple(srgb_to_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    d = MATERIALS[name]
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    # Par type et pas par nom : Blender traduit le nom du nœud (interface en français)
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*hex_lin(d.get('color', '#ffffff')), 1)
    bsdf.inputs['Roughness'].default_value = d.get('rough', 0.8)
    bsdf.inputs['Metallic'].default_value = d.get('metal', 0.0)
    if d.get('glow'):
        bsdf.inputs['Emission Color'].default_value = (*hex_lin(d['glow']), 1)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    tex = d.get('tex')
    path = tex_path(tex) if tex else None
    if path and os.path.exists(path):
        img = bpy.data.images.load(path, check_existing=True)
        node = nt.nodes.new('ShaderNodeTexImage')
        node.image = img
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        sock = lambda socks, ident: next(s for s in socks if s.identifier == ident)
        sock(mix.inputs, 'Factor_Float').default_value = 1.0
        sock(mix.inputs, 'A_Color').default_value = (*hex_lin(d.get('color', '#ffffff')), 1)
        nt.links.new(node.outputs['Color'], sock(mix.inputs, 'B_Color'))
        nt.links.new(sock(mix.outputs, 'Result_Color'), bsdf.inputs['Base Color'])
    # Relief (normal map) et brillance (roughness map) peints (zombies réalistes)
    for key in ('normal', 'rtex'):
        path = tex_path(d[key]) if d.get(key) else None
        if not (path and os.path.exists(path)):
            continue
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'Non-Color'
        node = nt.nodes.new('ShaderNodeTexImage')
        node.image = img
        if key == 'normal':
            nm = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(node.outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
        else:
            nt.links.new(node.outputs['Color'], bsdf.inputs['Roughness'])
    return m


# ---------- Création de maillages ----------
def _xf(bm, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    m = Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)


def _obj(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(material(mat))
    return ob


def box(sx, sy, sz, loc=(0, 0, 0), rot=(0, 0, 0), mat='wood', bevel=0.0, name='box'):
    """Pavé centré sur loc (bevel = arrondi des arêtes, en cases)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    _xf(bm, scale=(sx, sy, sz))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(sx, sy, sz) * 0.45),
                        segments=1, affect='EDGES', profile=0.5)
    _xf(bm, loc, rot)
    return _obj(name, bm, mat)


def gbox(sx, sy, sz, x=0, y=0, z=0, rot=(0, 0, 0), mat='wood', bevel=0.0):
    """Pavé posé sur le sol (z = bas du pavé)."""
    return box(sx, sy, sz, (x, y, z + sz / 2), rot, mat, bevel)


def cyl(r, h, loc=(0, 0, 0), rot=(0, 0, 0), mat='metal', seg=12, r2=None, cap=True, name='cyl'):
    """Cylindre (ou cône si r2) centré sur loc, axe Z avant rotation."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=seg,
                          radius1=r, radius2=r if r2 is None else r2, depth=h)
    _xf(bm, loc, rot)
    return _obj(name, bm, mat)


def tube(a, b, r, mat='metal', seg=8, r2=None):
    """Cylindre entre deux points a et b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    rot = d.to_track_quat('Z', 'Y').to_euler()
    return cyl(r, d.length, (a + b) / 2, rot, mat, seg, r2)


def torus(R, r, loc=(0, 0, 0), rot=(0, 0, 0), mat='metal', seg=16, seg2=6):
    bm = bmesh.new()
    verts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(seg2):
            b = 2 * math.pi * j / seg2
            p = Vector(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
            ring.append(bm.verts.new(p))
        verts.append(ring)
    for i in range(seg):
        for j in range(seg2):
            a, b = verts[i][j], verts[(i + 1) % seg][j]
            c, d = verts[(i + 1) % seg][(j + 1) % seg2], verts[i][(j + 1) % seg2]
            bm.faces.new((a, b, c, d))
    _xf(bm, loc, rot)
    return _obj('torus', bm, mat)


def prism(profile, depth, loc=(0, 0, 0), rot=(0, 0, 0), mat='brick'):
    """Forme plate (liste de points (x, z), dans l'ordre) épaissie de `depth` le long de Y."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, -depth / 2, z)) for x, z in profile]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    verts = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, depth, 0), verts=verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _xf(bm, loc, rot)
    return _obj('prism', bm, mat)


def displace(bm, amp, freq=2.0, seed=0.0, axis_scale=(1, 1, 1)):
    off = Vector((seed * 1.7, seed * 3.1, seed * 2.3))
    for v in bm.verts:
        n = v.co.normalized() if v.co.length > 1e-6 else Vector((0, 0, 1))
        k = noise.noise(v.co * freq + off)
        v.co += Vector((n.x * axis_scale[0], n.y * axis_scale[1], n.z * axis_scale[2])) * amp * k


def ico(r, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), mat='stone', sub=2, amp=0.0, freq=2.0, seed=0.0, flat_bottom=None):
    """Boule (icosphère), déformée par du bruit si amp > 0 (rochers, buissons)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    if amp:
        displace(bm, amp, freq, seed)
    _xf(bm, (0, 0, 0), rot, scale)
    if flat_bottom is not None:
        for v in bm.verts:
            v.co.z = max(v.co.z, flat_bottom)
    _xf(bm, loc)
    return _obj('ico', bm, mat)


def sphere(r, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), mat='c_skin', seg=12, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    _xf(bm, (0, 0, 0), rot, scale)
    _xf(bm, loc)
    return _obj('sphere', bm, mat)


def skin(points, edges, radii, mat, subsurf=1, name='skin'):
    """Forme organique : un squelette de points reliés, habillé (modificateur Skin).
    radii = rayon (r ou (rx, ry)) de chaque point."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(p) for p in points], edges, [])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.modifiers.new('skin', 'SKIN')
    sv = me.skin_vertices[0].data
    for i, r in enumerate(radii):
        sv[i].radius = (r, r) if isinstance(r, (int, float)) else r
    sv[0].use_root = True
    if subsurf:
        m = ob.modifiers.new('sub', 'SUBSURF')
        m.levels = m.render_levels = subsurf
    apply_mods(ob)
    ob.data.materials.append(material(mat))
    return ob


def decimate(ob, ratio):
    """Réduit le nombre de triangles (ratio 0..1)."""
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.ratio = ratio
    apply_mods(ob)
    return ob


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)


def deform(ob, fn):
    """Déplace chaque sommet : fn(Vector) -> Vector (coordonnées de l'objet)."""
    for v in ob.data.vertices:
        v.co = fn(v.co.copy())
    ob.data.update()
    return ob


def rough(ob, amp, freq=3.0, seed=0.0):
    """Petites bosses aléatoires sur un objet."""
    off = Vector((seed * 1.7, seed * 3.1, seed * 2.3))
    for v in ob.data.vertices:
        v.co += Vector((noise.noise(v.co * freq + off), noise.noise(v.co * freq + off + Vector((5, 0, 0))),
                        noise.noise(v.co * freq + off + Vector((0, 9, 0))))) * amp
    ob.data.update()
    return ob


# ---------- Assemblage ----------
def join(objs, name):
    objs = [o for o in objs if o is not None]
    base = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=base, object=base, selected_objects=objs,
                                       selected_editable_objects=objs):
            bpy.ops.object.join()
    base.name = name
    base.data.name = name
    return base


def set_pivot(ob, p, parent=None):
    """Déplace l'origine de l'objet sur p (coordonnées monde) et le range sous parent."""
    p = Vector(p)
    ob.data.transform(Matrix.Translation(-p))
    ob.location = p
    if parent is not None:
        attach(ob, parent)
    return ob


def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = Vector(loc)
    if parent is not None:
        attach(e, parent)
    return e


def world_pos(ob):
    p = ob.location.copy()
    q = ob.parent
    while q is not None:
        p += q.location
        q = q.parent
    return p


def attach(child, parent):
    """Range child sous parent sans le déplacer (pas de rotation dans nos hiérarchies)."""
    wp = world_pos(child)
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.location = wp - world_pos(parent)


# ---------- Finitions : UV et lissage ----------
def uv_cube(ob):
    """Projection cubique : chaque face prend la texture selon son axe principal.
    La taille de la répétition vient du matériau (MATERIALS[...]['uv'])."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    sizes = [MATERIALS.get(m.name, {}).get('uv', 1.0) if m else 1.0 for m in me.materials]
    for f in bm.faces:
        s = sizes[f.material_index] if f.material_index < len(sizes) else 1.0
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            if ax == 0:
                u, v = c.y * (1 if n.x > 0 else -1), c.z
            elif ax == 1:
                u, v = c.x * (-1 if n.y > 0 else 1), c.z
            else:
                u, v = c.x, c.y
            l[uv].uv = (u / s, v / s)
    bm.to_mesh(me)
    bm.free()


def finish(ob, angle=40):
    """UV + lissage (les arêtes plus vives que `angle` degrés restent nettes)."""
    if ob.type != 'MESH':
        return ob
    uv_cube(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def finish_all(angle=40):
    for ob in current_objects():
        if ob.type == 'MESH' and not ob.get('keep_uv'):   # keep_uv : UV d'origine (texture peinte)
            finish(ob, ob.get('angle', angle))


# ---------- Export ----------
def current_objects():
    """Objets du modèle en cours (sans ceux gardés pour l'aperçu)."""
    keep = bpy.data.collections.get('apercu')
    kept = set(keep.all_objects) if keep else set()
    return [o for o in bpy.context.scene.objects if o not in kept]


def clear_scene(keep_collection=None):
    keep = bpy.data.collections.get(keep_collection) if keep_collection else None
    kept = set(keep.all_objects) if keep else set()
    for ob in list(bpy.data.objects):
        if ob not in kept:
            bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def export(name):
    os.makedirs(MODELS_DIR, exist_ok=True)
    cur = current_objects()
    for ob in bpy.context.scene.objects:
        ob.select_set(ob in cur)
    path = os.path.join(MODELS_DIR, name + '.glb')
    skinned = any(ob.type == 'ARMATURE' for ob in cur)     # personnage habillé sur un squelette
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_image_format='NONE', export_yup=True, export_animations=False,
        export_skins=skinned, export_morph=False, export_lights=False, export_cameras=False,
        export_extras=False,
    )
    tris = sum(len(p.vertices) - 2 for ob in cur if ob.type == 'MESH' for p in ob.data.polygons)
    return path, tris


# ---------- Aperçu (une image avec tous les modèles faits) ----------
SHELF_COLS, SHELF_GAP = 6, 2.2


def shelve(keep, index):
    """Range le modèle en cours dans la collection d'aperçu, à sa place dans la grille."""
    cur = current_objects()
    root = bpy.data.objects.new('apercu_%d' % index, None)
    bpy.context.scene.collection.objects.link(root)
    root.location = ((index % SHELF_COLS) * SHELF_GAP, (index // SHELF_COLS) * SHELF_GAP, 0)
    for ob in cur:
        if ob.parent is None:
            ob.parent = root
            ob.matrix_parent_inverse = Matrix.Identity(4)
    for ob in cur + [root]:
        for c in list(ob.users_collection):
            c.objects.unlink(ob)
        keep.objects.link(ob)
        if ob is not root:
            ob.name = 'apercu%d_%s' % (index, ob.name)   # libère les noms (legL, armR...)


def render_shelf(path, count):
    sc = bpy.context.scene
    cols = min(SHELF_COLS, count)
    rows = (count + SHELF_COLS - 1) // SHELF_COLS
    center = Vector(((cols - 1) * SHELF_GAP / 2, (rows - 1) * SHELF_GAP / 2, 0.6))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(cols * SHELF_GAP, rows * SHELF_GAP * 1.25 * 1.8) * 1.02
    cam.location = center + Vector((0, -14, 12))
    cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sc.collection.objects.link(sun)
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-30))
    world = bpy.data.worlds.new('w')
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.35, 0.33, 0.32, 1)
    sc.world = world
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.device = 'CPU'
    sc.render.resolution_x = 1800
    sc.render.resolution_y = 1000
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
