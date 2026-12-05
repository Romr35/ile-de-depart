# Importe les modèles et textures du jeu (assets/models/*.glb, assets/textures/*) dans Unreal :
#   /Game/Modeles/<nom>/<nom>   (StaticMesh, ou SkeletalMesh pour les personnages)
#   /Game/Textures/<texture>
#   /Game/Materiaux/M_Base, M_Sol, M_Eau, MI_<matériau du manifeste>
# Tout est recréé depuis les fichiers du dépôt : rien de binaire dans Git (Content/ est ignoré).
#
# Lancer (éditeur fermé), depuis le dossier du projet Unreal :
#   "C:\Program Files\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" ^
#       "%CD%\IleDeDepart.uproject" -run=pythonscript -script="%CD%\Scripts\importer_modeles.py"
# Ou dans l'éditeur : Outils > Exécuter un script Python.
import json
import os

import unreal

PROJET = os.path.abspath(unreal.Paths.project_dir())
RACINE = os.path.abspath(os.path.join(PROJET, '..', '..'))      # racine du dépôt
MODELES = os.path.join(RACINE, 'assets', 'models')
TEXTURES = os.path.join(RACINE, 'assets', 'textures')

outils = unreal.AssetToolsHelpers.get_asset_tools()
lib = unreal.EditorAssetLibrary
mel = unreal.MaterialEditingLibrary


def log(msg):
    unreal.log('[Ile] ' + msg)


def lineaire(hexa):
    """'#rrggbb' (sRGB) -> unreal.LinearColor."""
    hexa = (hexa or '#ffffff').lstrip('#')
    c = [int(hexa[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return unreal.LinearColor(c[0], c[1], c[2], 1.0)


def importer(fichier, dossier, nom=None):
    t = unreal.AssetImportTask()
    t.set_editor_property('filename', fichier)
    t.set_editor_property('destination_path', dossier)
    if nom:
        t.set_editor_property('destination_name', nom)
    t.set_editor_property('automated', True)
    t.set_editor_property('replace_existing', True)
    t.set_editor_property('save', True)
    outils.import_asset_tasks([t])
    return list(t.get_editor_property('imported_object_paths') or [])


def nouveau_materiau(nom):
    chemin = '/Game/Materiaux/' + nom
    if lib.does_asset_exist(chemin):
        lib.delete_asset(chemin)
    return outils.create_asset(nom, '/Game/Materiaux', unreal.Material, unreal.MaterialFactoryNew())


def expr(m, classe, x, y, **props):
    e = mel.create_material_expression(m, classe, x, y)
    for k, v in props.items():
        e.set_editor_property(k, v)
    return e


# ---------- Matériaux de base ----------
def creer_materiaux():
    # M_Base : texture x couleur, rugosité, métal, lueur propre (voir HY_GLOW du jeu JS)
    m = nouveau_materiau('M_Base')
    blanc = unreal.load_asset('/Engine/EngineResources/WhiteSquareTexture')
    tex = expr(m, unreal.MaterialExpressionTextureSampleParameter2D, -800, -100, parameter_name='Texture', texture=blanc)
    coul = expr(m, unreal.MaterialExpressionVectorParameter, -800, 200, parameter_name='Couleur',
                default_value=unreal.LinearColor(1, 1, 1, 1))
    mult = expr(m, unreal.MaterialExpressionMultiply, -450, 0)
    mel.connect_material_expressions(tex, 'RGB', mult, 'A')
    mel.connect_material_expressions(coul, '', mult, 'B')
    mel.connect_material_property(mult, '', unreal.MaterialProperty.MP_BASE_COLOR)
    rug = expr(m, unreal.MaterialExpressionScalarParameter, -450, 250, parameter_name='Rugosite', default_value=0.8)
    mel.connect_material_property(rug, '', unreal.MaterialProperty.MP_ROUGHNESS)
    met = expr(m, unreal.MaterialExpressionScalarParameter, -450, 350, parameter_name='Metal', default_value=0.0)
    mel.connect_material_property(met, '', unreal.MaterialProperty.MP_METALLIC)
    lueur = expr(m, unreal.MaterialExpressionScalarParameter, -450, 450, parameter_name='Lueur', default_value=0.0)
    em = expr(m, unreal.MaterialExpressionMultiply, -200, 400)
    mel.connect_material_expressions(mult, '', em, 'A')
    mel.connect_material_expressions(lueur, '', em, 'B')
    mel.connect_material_property(em, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(m)
    lib.save_asset('/Game/Materiaux/M_Base')

    # M_Sol : couleurs des sommets (cases de l'île), visible des deux côtés
    m = nouveau_materiau('M_Sol')
    m.set_editor_property('two_sided', True)
    vc = expr(m, unreal.MaterialExpressionVertexColor, -400, 0)
    mel.connect_material_property(vc, 'RGB', unreal.MaterialProperty.MP_BASE_COLOR)
    r = expr(m, unreal.MaterialExpressionConstant, -400, 200, r=0.95)
    mel.connect_material_property(r, '', unreal.MaterialProperty.MP_ROUGHNESS)
    mel.recompile_material(m)
    lib.save_asset('/Game/Materiaux/M_Sol')

    # M_Eau : eau toxique (#56632d, lueur #1f2a08)
    m = nouveau_materiau('M_Eau')
    c = expr(m, unreal.MaterialExpressionConstant3Vector, -400, 0, constant=lineaire('#56632d'))
    mel.connect_material_property(c, '', unreal.MaterialProperty.MP_BASE_COLOR)
    g = expr(m, unreal.MaterialExpressionConstant3Vector, -400, 150, constant=lineaire('#1f2a08'))
    mel.connect_material_property(g, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    r = expr(m, unreal.MaterialExpressionConstant, -400, 300, r=0.25)
    mel.connect_material_property(r, '', unreal.MaterialProperty.MP_ROUGHNESS)
    mel.recompile_material(m)
    lib.save_asset('/Game/Materiaux/M_Eau')
    log('matériaux de base créés')


# ---------- Textures et instances de matériau (manifest.json) ----------
def creer_instances(manifeste):
    base = unreal.load_asset('/Game/Materiaux/M_Base')
    textures = {}
    for nom, d in manifeste['materials'].items():
        tex = d.get('tex')
        if not tex or tex in textures:
            continue
        for ext in ('.png', '.jpg'):
            f = os.path.join(TEXTURES, tex + ext)
            if os.path.exists(f):
                importer(f, '/Game/Textures', tex)
                textures[tex] = unreal.load_asset('/Game/Textures/' + tex)
                break
    log('%d textures importées' % len(textures))

    instances = {}
    for nom, d in manifeste['materials'].items():
        chemin = '/Game/Materiaux/MI_' + nom
        if lib.does_asset_exist(chemin):
            lib.delete_asset(chemin)
        mi = outils.create_asset('MI_' + nom, '/Game/Materiaux', unreal.MaterialInstanceConstant,
                                 unreal.MaterialInstanceConstantFactoryNew())
        mel.set_material_instance_parent(mi, base)
        if d.get('tex') in textures and textures[d['tex']]:
            mel.set_material_instance_texture_parameter_value(mi, 'Texture', textures[d['tex']])
        mel.set_material_instance_vector_parameter_value(mi, 'Couleur', lineaire(d.get('color')))
        mel.set_material_instance_scalar_parameter_value(mi, 'Rugosite', float(d.get('rough', 0.8)))
        mel.set_material_instance_scalar_parameter_value(mi, 'Metal', float(d.get('metal', 0.0)))
        lib.save_asset(chemin)
        instances[nom] = mi
    log('%d instances de matériau' % len(instances))
    return instances


# ---------- Modèles ----------
def nom_court(chemin):
    return chemin.split('/')[-1].split('.')[0]


def poser_materiaux(asset, instances):
    """Remplace les matériaux importés du glb par ceux du manifeste (même nom)."""
    if isinstance(asset, unreal.StaticMesh):
        for i, sm in enumerate(asset.get_editor_property('static_materials')):
            cle = str(sm.get_editor_property('material_slot_name'))
            mi = instances.get(cle) or instances.get(cle.split('.')[0])
            if mi:
                asset.set_material(i, mi)
    elif isinstance(asset, unreal.SkeletalMesh):
        liste = []
        for sk in asset.get_editor_property('materials'):
            cle = str(sk.get_editor_property('material_slot_name'))
            mi = instances.get(cle) or instances.get(cle.split('.')[0])
            if mi:
                sk.set_editor_property('material_interface', mi)
            liste.append(sk)
        asset.set_editor_property('materials', liste)


def importer_modeles(manifeste, instances):
    faits, rates = [], []
    for nom in manifeste['models']:
        f = os.path.join(MODELES, nom + '.glb')
        if not os.path.exists(f):
            rates.append(nom)
            continue
        dossier = '/Game/Modeles/' + nom
        if lib.does_directory_exist(dossier):
            lib.delete_directory(dossier)
        chemins = importer(f, dossier)
        principal = None
        for c in chemins:
            a = unreal.load_asset(c)
            if isinstance(a, unreal.SkeletalMesh):
                principal = a
                break
            if isinstance(a, unreal.StaticMesh) and principal is None:
                principal = a
        if principal is None:
            rates.append(nom)
            continue
        cible = '%s/%s' % (dossier, nom)
        source = principal.get_path_name().split('.')[0]
        if source != cible:
            lib.rename_asset(source, cible)
            principal = unreal.load_asset(cible)
        poser_materiaux(principal, instances)
        lib.save_asset(cible)
        faits.append(nom)
    log('%d modèles importés' % len(faits))
    if rates:
        unreal.log_warning('[Ile] modèles non importés : ' + ', '.join(rates))


def main():
    with open(os.path.join(MODELES, 'manifest.json'), encoding='utf-8') as fh:
        manifeste = json.load(fh)
    creer_materiaux()
    instances = creer_instances(manifeste)
    importer_modeles(manifeste, instances)
    log('import terminé')


main()
