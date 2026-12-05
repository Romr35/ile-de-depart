# ============================================================
#  Matériaux du jeu (partagés par tous les modèles).
#  Le build les écrit dans assets/models/manifest.json : le jeu
#  crée chaque matériau une seule fois à partir de cette liste.
#
#  tex   = texture de assets/textures/ (faite par textures.py)
#  color = couleur multipliée par la texture
#  rough / metal = rugosité / aspect métallique (0..1)
#  uv    = taille (en cases) d'une répétition de la texture
#  tint  = la couleur change d'un objet à l'autre (le jeu la remplace)
#  glow  = couleur qui brille dans le noir
#  atlas = texture peinte sur le modèle (UV d'origine, pas de répétition)
# ============================================================
MATERIALS = {
    # --- Bois, métal, pierre ---
    'wood':        dict(tex='wood', color='#ffffff', rough=0.85, uv=0.8),
    'wood_dark':   dict(tex='wood', color='#8a7a6a', rough=0.9, uv=0.8),
    'bark':        dict(tex='bark', color='#ffffff', rough=0.95, uv=0.6),
    'bark_pale':   dict(tex='bark', color='#c9c0b4', rough=0.95, uv=0.6),
    'metal':       dict(tex='metal', color='#ffffff', rough=0.55, metal=0.35, uv=0.8),
    'metal_dark':  dict(tex='metal', color='#5c6064', rough=0.5, metal=0.4, uv=0.8),
    'paint':       dict(tex='metal', color='#ffffff', rough=0.6, metal=0.2, uv=0.8, tint=True),
    'rust':        dict(tex='rust', color='#ffffff', rough=0.9, metal=0.15, uv=0.7),
    'tire':        dict(tex='stone', color='#2a2a2a', rough=0.95, uv=0.4),
    'glass':       dict(color='#22303a', rough=0.15, metal=0.6),
    'concrete':    dict(tex='concrete', color='#ffffff', rough=0.95, uv=1.2),
    'concrete_d':  dict(tex='concrete', color='#8f8a84', rough=0.95, uv=1.2),
    'brick':       dict(tex='brick', color='#b9ab9e', rough=0.95, uv=1.0),
    'stone':       dict(tex='stone', color='#ffffff', rough=0.95, uv=0.9, tint=True),
    'stone_dark':  dict(tex='stone', color='#55524e', rough=0.95, uv=0.9),
    'tarp':        dict(tex='fabric', color='#5d6b4a', rough=0.9, uv=0.6, tint=True),
    'sandbag':     dict(tex='fabric', color='#a8956b', rough=0.95, uv=0.4),
    'foliage':     dict(tex='foliage', color='#ffffff', rough=0.9, uv=0.5, tint=True),
    'grass_blade': dict(tex='foliage', color='#c8d890', rough=0.9, uv=0.5),
    'bone':        dict(color='#d8cfbc', rough=0.7),
    'paper':       dict(color='#d9d2c0', rough=0.9),
    'black':       dict(color='#151515', rough=0.6),
    'gold_trim':   dict(color='#c9a94a', rough=0.35, metal=0.9),
    'steel':       dict(tex='metal', color='#c3c9cf', rough=0.3, metal=0.85, uv=0.4),
    'gunmetal':    dict(tex='metal', color='#3a3c3e', rough=0.45, metal=0.7, uv=0.4),
    'silver_mtl':  dict(color='#e4ebf2', rough=0.2, metal=1.0),
    # --- Minerais ---
    'ore_iron':    dict(tex='rust', color='#e08048', rough=0.6, metal=0.4, uv=0.3, glow='#2a1004'),
    'ore_silver':  dict(tex='metal', color='#f4f6f8', rough=0.3, metal=0.55, uv=0.3, glow='#5a6068'),
    'ore_gold':    dict(tex='metal', color='#ffd23a', rough=0.22, metal=1.0, uv=0.3, glow='#8a6400'),
    'ore_rock_iron':   dict(tex='ore_rock_iron', color='#ffffff', rough=0.92, uv=0.8),
    'ore_rock_silver': dict(tex='ore_rock_silver', color='#ffffff', rough=0.85, uv=0.8),
    'ore_rock_gold':   dict(tex='ore_rock_gold', color='#ffffff', rough=0.88, uv=0.8),
    'ore_copper':  dict(tex='metal', color='#e8823c', rough=0.3, metal=0.8, uv=0.3, glow='#4a1c04'),
    'malachite':   dict(tex='stone', color='#3fae7a', rough=0.5, uv=0.3),
    'ore_rock_copper': dict(tex='ore_rock_copper', color='#ffffff', rough=0.9, uv=0.8),
    'quartz':      dict(tex='stone', color='#f2eee4', rough=0.3, uv=0.4),
    # --- Lumières ---
    'lamp':        dict(color='#ffcf7a', rough=0.5, glow='#ffb347'),
    'lamp_cold':   dict(color='#e8f0ff', rough=0.5, glow='#cfe0ff'),
    'red_light':   dict(color='#ff4a3a', rough=0.5, glow='#ff2a1a'),
    # --- Personnages (le jeu change ces couleurs : joueur, PNJ, zombie) ---
    'c_jacket':    dict(tex='camo', color='#5b6b3a', rough=0.9, uv=0.35, tint=True),
    'c_vest':      dict(tex='fabric', color='#3c3f3a', rough=0.85, uv=0.3, tint=True),
    'c_pants':     dict(tex='fabric', color='#3b3a33', rough=0.9, uv=0.35, tint=True),
    'c_boots':     dict(tex='leather', color='#2a221b', rough=0.7, uv=0.3, tint=True),
    'c_skin':      dict(tex='skin', color='#d9b08c', rough=0.75, uv=0.3, tint=True),
    'c_hair':      dict(tex='fabric', color='#2e2a26', rough=0.9, uv=0.2, tint=True),
    'c_mask':      dict(tex='fabric', color='#6e2f25', rough=0.9, uv=0.25, tint=True),
    'c_bag':       dict(tex='leather', color='#6b5638', rough=0.85, uv=0.3, tint=True),
    'c_gloves':    dict(tex='leather', color='#3a3630', rough=0.8, uv=0.2, tint=True),
    'c_hat':       dict(tex='fabric', color='#2a2522', rough=0.9, uv=0.3, tint=True),
    'c_eye':       dict(color='#111111', rough=0.3),
    # --- Soldat (personnage du joueur) : c_band = brassard, couleur du joueur en coop ---
    'c_uniform':   dict(tex='camo_urban', color='#ffffff', rough=0.9, uv=0.3, tint=True),
    'c_balaclava': dict(tex='camo_urban', color='#cfcfcf', rough=0.9, uv=0.22, tint=True),
    'c_armor':     dict(tex='fabric', color='#2c2f31', rough=0.85, uv=0.22, tint=True),
    'c_pouch':     dict(tex='fabric', color='#3f4344', rough=0.85, uv=0.18, tint=True),
    'c_webbing':   dict(tex='fabric', color='#1e2021', rough=0.8, uv=0.12),
    'c_pads':      dict(color='#252729', rough=0.45, metal=0.1),
    'c_tgloves':   dict(tex='leather', color='#4a4d4f', rough=0.75, uv=0.15, tint=True),
    'c_band':      dict(tex='fabric', color='#b8432f', rough=0.8, uv=0.15, tint=True),
    # Soldat Hunyuan3D : texture générée par l'IA (copiée par hunyuan.py)
    'hy_soldier':  dict(tex='hy_soldier', color='#ffffff', rough=0.85, atlas=True),
    'z_skin':      dict(tex='zskin', color='#ffffff', rough=0.8, uv=0.3, tint=True),
    'z_cloth':     dict(tex='zcloth', color='#4a4f5a', rough=0.95, uv=0.3, tint=True),
    'z_cloth2':    dict(tex='zcloth', color='#3a3a44', rough=0.95, uv=0.3, tint=True),
    'z_eye':       dict(color='#ffd23a', rough=0.3, glow='#c08a00'),
    # Zombies réalistes (humain MPFB, voir zombie_mpfb.py) : textures peintes par Cycles
    #  normal = relief (normal map), rtex = brillance (roughness map), mêmes UV que tex
    # Modèles Poly Haven (CC0) : textures peintes sur le modèle (voir m_polyhaven.py)
    'ph_log':       dict(tex='ph_log', color='#ffffff', rough=1.0, atlas=True, normal='ph_log_n', rtex='ph_log_r'),
    'ph_bush':      dict(tex='ph_bush', color='#ffffff', rough=1.0, atlas=True, normal='ph_bush_n', rtex='ph_bush_r'),
    'zr_zskin':    dict(tex='zr_skin', color='#ffffff', rough=1.0, atlas=True, tint=True, normal='zr_skin_n', rtex='zr_skin_r'),
    'zr_cloth':    dict(tex='zr_cloth', color='#4a4f5a', rough=1.0, atlas=True, tint=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_cloth2':   dict(tex='zr_cloth', color='#3a3a44', rough=1.0, atlas=True, tint=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_shoe':     dict(tex='zr_cloth', color='#3a3029', rough=0.8, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_eye':      dict(color='#d6d2b8', rough=0.15, glow='#2e2a18'),
    'zr_teeth':    dict(color='#b3a77f', rough=0.4),
    'zr_mouth':    dict(color='#3a1414', rough=0.5),
    # Tenues des anciennes vies (couleurs fixes, pas teintées au hasard)
    'zr_white':    dict(tex='zr_cloth', color='#e6e3da', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_navy':     dict(tex='zr_cloth', color='#2b3550', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_sky':      dict(tex='zr_cloth', color='#9db3d0', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_jeans':    dict(tex='zr_cloth', color='#4a5f85', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_check':    dict(tex='zr_cloth', color='#6d6d6d', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_hivis':    dict(tex='zr_cloth', color='#ff7a1a', rough=0.75, atlas=True, glow='#3a1400', normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_reflect':  dict(color='#d9dbd6', rough=0.25, metal=0.2),
    'zr_black':    dict(tex='zr_cloth', color='#2a2b2e', rough=0.62, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_olive':    dict(tex='zr_cloth', color='#5d6644', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_camo':     dict(tex='zr_camo', color='#ffffff', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_plaid':    dict(tex='zr_plaid', color='#ffffff', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_yellow':   dict(color='#e0b81c', rough=0.35),
    'zr_beanie':   dict(tex='zr_cloth', color='#3d4a36', rough=1.0, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_leather':  dict(tex='zr_cloth', color='#5a3c26', rough=0.62, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    'zr_boot':     dict(tex='zr_cloth', color='#2b2621', rough=0.62, atlas=True, normal='zr_cloth_n', rtex='zr_cloth_r'),
    # --- Animaux ---
    'fur':         dict(tex='fur', color='#8a6a48', rough=0.95, uv=0.3, tint=True),
    'fur_light':   dict(tex='fur', color='#d8cbb5', rough=0.95, uv=0.3),
    'fur_dark':    dict(tex='fur', color='#3a2e26', rough=0.95, uv=0.3),
    'hoof':        dict(color='#2a2420', rough=0.6),
    'antler':      dict(tex='bark', color='#d8c8a8', rough=0.8, uv=0.2),
    'fish':        dict(tex='metal', color='#8fa39a', rough=0.35, metal=0.5, uv=0.2),
    # --- Bateau, ponton ---
    'boat_hull':   dict(tex='metal', color='#5a6e7a', rough=0.6, metal=0.3, uv=0.8),
    'rope':        dict(tex='fabric', color='#b8a47a', rough=0.95, uv=0.2),
    # --- Ressources (icônes, voir blender/icons.py) ---
    'res_wood_end': dict(tex='wood', color='#e0b884', rough=0.8, uv=0.15),
    'res_copper':  dict(tex='metal', color='#d9783e', rough=0.3, metal=0.9, uv=0.3),
    'res_iron':    dict(tex='metal', color='#b4c0cc', rough=0.35, metal=0.9, uv=0.4),
    'res_silver':  dict(tex='metal', color='#e8eef4', rough=0.32, metal=1.0, uv=0.4),
    'res_gold':    dict(tex='metal', color='#ffc83a', rough=0.2, metal=1.0, uv=0.4),
    'res_leaf':    dict(tex='foliage', color='#7fd05a', rough=0.6, uv=0.15),
    'res_meat':    dict(tex='fur', color='#c0453a', rough=0.45, uv=0.15),
    'res_fat':     dict(color='#f2e2c8', rough=0.5),
    'res_leather': dict(tex='fabric', color='#9a6236', rough=0.7, uv=0.15),
    'res_fish':    dict(tex='metal', color='#9fc4d8', rough=0.25, metal=0.6, uv=0.15),
    'res_fish_belly': dict(color='#eef2f0', rough=0.3, metal=0.3),
    'res_sap':     dict(color='#f0a020', rough=0.08, glow='#6a3a00'),
    'res_jar':     dict(color='#ffffff', rough=0.0, metal=0.1),
    'res_whet':    dict(tex='stone', color='#7aa0d8', rough=0.6, uv=0.3),
    'res_grease':  dict(color='#f4dc80', rough=0.25),
    'res_tooth':   dict(tex='stone', color='#f4eedc', rough=0.4, uv=0.2),
    'res_plate':   dict(tex='metal', color='#7fae84', rough=0.4, metal=0.7, uv=0.4),
}
