"""Compone la sala operativa, calcola luci/ombre/occlusione con Cycles e prepara i file per il gioco.

Uso:  Blender -b --factory-startup -P blender/componi_sala.py -- [campioni] [lato_lightmap]

Uscita in public/mondo/:
  sala.glb          geometria (UV0 = texture in metri, UV1 = lightmap, COLOR_0 = luce per vertice)
  luce.webp         lightmap di stanza e scrivanie (irradianza / scala, codifica sRGB)
  ambiente.webp     panorama equirettangolare dalla testa dell'operatore, per i riflessi
  luci.json         scale per ricostruire l'irradianza, punti utili (occhi, schermi)

Due tecniche: le superfici grandi usano una lightmap, gli oggetti minuti (tasti, sedie,
persone) la luce calcolata sui vertici, che non spreca texture.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

QUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, QUI)
sys.dont_write_bytecode = True
import genera_modelli as G  # noqa: E402

ARG = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
CAMPIONI = int(ARG[0]) if ARG else 512
LATO = int(ARG[1]) if len(ARG) > 1 else 2048
USCITA = os.path.join(QUI, "..", "public", "mondo")
PH = os.path.join(QUI, "..", "assets", "modelli", "polyhaven")
os.makedirs(USCITA, exist_ok=True)

SCR = Vector((-0.9, -1.6, 0))  # scrivania del giocatore
OCCHI = Vector((-0.9, -2.42, 1.27))
GRADI_PORTATILE = -48
gruppi = {"L": [], "V": []}
interattivi = {"Schermo", "Led", "Display", "Cornetta", "Luce", "Videowall", "Vetri", "Plafoniere", "Cuffie", "Tazza", "Rgb", "Legende", "Bandiere", "Fischietto", "Barca", "Calendario", "Pagina"}


def metti(f, pos=(0, 0, 0), gradi=0, nome=None, gruppo="V", unico=False):
    """Costruisce un modello, lo sposta e lo registra in un gruppo di illuminazione."""
    prima = set(bpy.data.objects)
    f()
    bpy.context.view_layer.update()  # altrimenti l'ultimo oggetto creato ha ancora la matrice vecchia
    M = Matrix.Translation(Vector(pos)) @ Matrix.Rotation(math.radians(gradi), 4, "Z")
    for o in [o for o in bpy.data.objects if o not in prima]:
        base = o.name.split(".")[0]
        if "uv_ok" not in o and not o.data.uv_layers:
            G.uv_cubo(o)
        o.data.transform(o.matrix_world)
        c = o.location.copy()
        o.matrix_world = Matrix()
        o.data.transform(M)
        o["perno"] = list(M @ c)
        o["ruolo"] = base if unico and (base in interattivi or base.startswith(("Linea", "Tasto"))) else ""
        if base == "Schermo" and not unico:
            o["ruolo"] = "SchermoAltri"
        o["gioco"] = nome or ""
        o["gruppo"] = gruppo
        gruppi[gruppo].append(o)


def oggetto_ph(pid, pezzi, pos, gradi=0, scala=1.0, riduci=1.0):
    """Oggetto CC0 di Poly Haven, texture ridotte a 512 px."""
    prima = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(PH, pid, pid + ".gltf"))
    M = Matrix.Translation(Vector(pos)) @ Matrix.Rotation(math.radians(gradi), 4, "Z") @ Matrix.Scale(scala, 4)
    nuovi = [o for o in bpy.data.objects if o not in prima]
    bpy.context.view_layer.update()
    for o in nuovi:
        if o.type != "MESH" or (pezzi and o.name.split(".")[0] not in pezzi):
            continue
        m = o.matrix_world.copy()
        if pezzi:
            m.translation = Vector(pezzi[o.name.split(".")[0]])
        o.parent = None
        if riduci < 1:
            d = o.modifiers.new("d", "DECIMATE")
            d.ratio = riduci
        o.matrix_world = Matrix()
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        o.data = me
        me.transform(M @ m)
        for l in me.uv_layers:
            l.name = "UVMap"
        for mt in me.materials:
            for n in list(mt.node_tree.nodes):
                if n.type == "TEX_IMAGE" and n.image.size[0] > 512:
                    n.image.scale(512, 512)
        o["ruolo"], o["gioco"], o["gruppo"], o["perno"] = "", "", "V", [0, 0, 0]
        o["ph"] = 1
        gruppi["V"].append(o)
    for o in nuovi:
        if "ph" not in o:
            bpy.data.objects.remove(o)


# ------------------------------------------------------------- composizione
G.pulisci()
metti(G.sala, nome="sala", gruppo="L", unico=True)
S = SCR
su = lambda x, y, z=0.74: (S.x + x, S.y + y, z)  # noqa: E731  coordinate sul piano del giocatore

metti(G.scrivania, S, nome="scrivania", gruppo="L")
metti(G.monitor, su(0, 0.20), 0, "scheda", unico=True)
metti(G.monitor, su(-0.645, 0.10), 24, "mappa", unico=True)
metti(G.monitor, su(0.645, 0.10), -24, "protocolli", unico=True)
metti(G.centralino, su(-0.50, -0.20), 14, "centralino", unico=True)
metti(G.telefono, su(-0.93, -0.22), 32, "telefono", unico=True)
metti(G.tastiera, su(0.02, -0.20), 0)
metti(G.mouse, su(0.40, -0.21), 0)
metti(G.cavi, S)
metti(G.portatile, su(1.09, -0.17), GRADI_PORTATILE, "portatile", unico=True)
metti(G.cuffie, su(-1.20, 0.10), 30, "cuffie", unico=True)
metti(G.lampada, su(1.22, 0.30), 150 - 180, "lampada", unico=True)
metti(G.tazza, su(0.66, -0.27), -40, "tazza", unico=True)
metti(G.sedia, (S.x, S.y - 0.80, 0), 0)
# omaggio alla vela: fischietto fra i monitor, barca sul davanzale di mezzo, calendario fra due finestre
metti(G.fischietto, su(0.335, 0.055), 205, "fischietto", unico=True)
metti(G.barca, (-5.43, -0.62, 0.85), 8, "barca", unico=True)
metti(G.calendario, (-5.492, -1.35, 1.62), 90, "calendario", unico=True)

for i, (x, y, chi) in enumerate(((2.35, 1.35, True), (-3.75, 1.35, True), (2.55, -1.75, False))):
    metti(G.scrivania, (x, y, 0), gruppo="L")
    for dx, r in ((-0.62, 20), (0, 0), (0.62, -20)):
        metti(G.monitor, (x + dx, y + (0.2 if dx == 0 else 0.11), 0.74), r)
    metti(G.tastiera, (x, y - 0.2, 0.74))
    metti(G.telefono, (x - 0.85, y - 0.15, 0.74), 25)
    for o in [o for o in gruppi["V"] if o.name.startswith("Cavo") and not o["gioco"]]:  # spirale invisibile da lontano
        gruppi["V"].remove(o)
        bpy.data.objects.remove(o)
    metti(G.sedia, (x + (0 if chi else 0.5), y - (0.78 if chi else 1.0), 0), 0 if chi else 38)
    if chi:
        metti(G.persona, (x, y - 0.70, 0), 0)
metti(G.pianta, (-5.05, -4.0, 0))
metti(G.pianta, (4.9, 4.0, 0), 80)

oggetto_ph("wall_clock", None, (5.45, 1.75, 2.15), -90)
oggetto_ph("korean_fire_extinguisher_01", None, (5.25, 2.2, 0), -90)
oggetto_ph("office_notepads", {"office_notepads_yellow_pad": (0, 0, 0), "office_notepads_sticky_stack": (0.17, 0.10, 0)}, su(0.80, 0.18), 24, 0.8)
oggetto_ph("stationery_supplies", None, su(1.0, 0.33), 0, 1.0)
for k in range(5):
    oggetto_ph("binder_notebook", {"binder_notebook_closed": (0, 0, 0)}, (-2.1 + k * 0.38, 4.27, 0.64), 88 + (k * 7) % 9, 1.0, 0.12)

for g in gruppi.values():
    for o in g:
        for m in o.data.materials:
            m.use_nodes = True


# ------------------------------------------------------------- luci
def bsdf(m):
    return next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def emetti(nome, colore, forza):
    b = bsdf(bpy.data.materials[nome])
    b.inputs["Emission Color"].default_value = (*colore, 1)
    b.inputs["Emission Strength"].default_value = forza


def area(nome, pos, rot, dim, colore, watt):
    l = bpy.data.lights.new(nome, "AREA")
    l.shape, l.size, l.size_y, l.color, l.energy = "RECTANGLE", dim[0], dim[1], colore, watt
    o = bpy.data.objects.new(nome, l)
    o.location, o.rotation_euler = pos, rot
    bpy.context.scene.collection.objects.link(o)
    return o


def faccia(o_schermo):
    """Centro e normale di un rettangolo schermo."""
    p = o_schermo.data.polygons[0]
    vs = [o_schermo.data.vertices[i].co.copy() for i in p.vertices]
    return sum(vs, Vector()) / 4, p.normal.copy(), (vs[1] - vs[0]).length, (vs[2] - vs[1]).length


emetti("luce_soffitto", (1.0, 0.80, 0.58), 2.6)  # notte: plafoniere abbassate
schermi = {}
for o in list(bpy.data.objects):
    if o.type == "MESH" and o.name.split(".")[0] in ("Schermo", "Videowall"):
        c, n, w, h = faccia(o)
        vw = o.name.startswith("Videowall")
        col = (0.42, 0.68, 1.0) if vw else ((0.55, 0.78, 1.0) if o.get("gioco") != "portatile" else (0.85, 0.6, 0.45))
        area("L_" + o.name, c + n * 0.02, n.to_track_quat("-Z", "Y").to_euler(), (w, h), col, 26 if vw else (2.6 if o.get("gioco") != "portatile" else 1.2))
        if o.get("gioco") and o["ruolo"] in ("Schermo", "Videowall"):
            schermi[o["gioco"]] = {"c": list(c), "n": list(n), "w": w, "h": h}
for y in (-2.7, 0.0, 2.7):  # lampioni e cielo dalla finestra
    area("finestra", (-6.1, y, 2.1), (0, math.radians(-68), 0), (1.5, 2.0), (0.42, 0.55, 0.9), 9)
    area("lampione", (-7.6, y + 0.7, 0.4), (0, math.radians(-108), 0), (0.3, 0.3), (1.0, 0.55, 0.22), 26)
mondo = bpy.data.worlds.new("m")
bpy.context.scene.world = mondo
mondo.use_nodes = True
next(n for n in mondo.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.004, 0.006, 0.012, 1)
vetro = bpy.data.materials["vetro"]
for o in bpy.data.objects:  # il vetro non deve bloccare la luce esterna
    if o.name.startswith("Vetri"):
        o.hide_render = True

# ------------------------------------------------------------- unione per ruolo
ruoli = {}
for g, lista in gruppi.items():
    for o in lista:
        ruolo = o["ruolo"]
        chiave = (g, f'{o["gioco"]}_{ruolo}') if ruolo and ruolo != "SchermoAltri" else ((g, "SchermiAltri") if ruolo else (g, "Fisso" + g))
        ruoli.setdefault(chiave, []).append(o)
oggetti = {}
for (g, nome), lista in ruoli.items():
    bpy.ops.object.select_all(action="DESELECT")
    perno = Vector(lista[0]["perno"])
    for o in lista:
        for m in [x for x in o.modifiers]:
            o.modifiers.remove(m)
        o.select_set(True)
    bpy.context.view_layer.objects.active = lista[0]
    if len(lista) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = nome
    if g == "V" and ("Schermo" not in nome) and not nome.startswith("Fisso") and "Display" not in nome:
        o.data.transform(Matrix.Translation(-perno))
        o.location = perno
    oggetti[nome] = (g, o)
bpy.context.view_layer.update()
print("OGGETTI", {n: len(o.data.polygons) for n, (g, o) in oggetti.items()})

# ------------------------------------------------------------- Cycles
sc = bpy.context.scene
sc.render.engine = "CYCLES"
pref = bpy.context.preferences.addons["cycles"].preferences
try:
    pref.compute_device_type = "METAL"
    pref.get_devices()
    for d in pref.devices:
        d.use = d.type == "METAL"
    sc.cycles.device = "GPU"
except Exception as e:  # noqa: BLE001
    print("GPU non disponibile, uso la CPU:", e)
sc.cycles.samples = CAMPIONI
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 8
sc.cycles.diffuse_bounces = 6
sc.cycles.sample_clamp_indirect = 4
bk = sc.render.bake
bk.use_pass_direct = bk.use_pass_indirect = True
bk.use_pass_color = False

# lightmap: gli oggetti L (stanza e scrivanie) dividono un solo atlante
nomi_l = [n for n, (g, o) in oggetti.items() if g == "L" and n.startswith("Fisso")]
OL = oggetti[nomi_l[0]][1]
bm = bmesh.new()  # via le facce esterne, mai visibili: sprecano metà lightmap
bm.from_mesh(OL.data)
via = []
for f in bm.faces:
    c, n = f.calc_center_median(), f.normal
    if ((c.x > 5.55 and n.x > 0.5) or (c.x < -5.65 and n.x < -0.5) or (c.y > 4.55 and n.y > 0.5) or (c.y < -4.55 and n.y < -0.5)
            or (c.z > 3.05 and n.z > 0.5) or c.z < -0.02):
        via.append(f)
bmesh.ops.delete(bm, geom=via, context="FACES")
bm.to_mesh(OL.data)
bm.free()
bpy.ops.object.select_all(action="DESELECT")
OL.select_set(True)
bpy.context.view_layer.objects.active = OL
OL.data.uv_layers.new(name="Luce")
OL.data.uv_layers.active = OL.data.uv_layers["Luce"]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=0.0014, rotate=True, shape_method="AABB")
bpy.ops.object.mode_set(mode="OBJECT")

img = bpy.data.images.new("luce", LATO, LATO, float_buffer=True, alpha=False)
img.colorspace_settings.name = "Non-Color"
for m in OL.data.materials:
    n = m.node_tree.nodes.new("ShaderNodeTexImage")
    n.image = img
    m.node_tree.nodes.active = n
bk.target = "IMAGE_TEXTURES"
bk.margin = 6
bk.margin_type = "EXTEND"
print("BAKE lightmap", flush=True)
bpy.ops.object.bake(type="DIFFUSE")
px = np.array(img.pixels[:], dtype=np.float32).reshape(LATO, LATO, 4)[:, :, :3]


def bilaterale(a, r=3, ss=2.0, sr=0.16):
    """Toglie il rumore residuo conservando i bordi delle ombre (nel dominio logaritmico)."""
    l = np.log(a.mean(2) + 0.004)
    num, den = np.zeros_like(a), np.zeros(a.shape[:2] + (1,), np.float32)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            b, lb = np.roll(a, (dy, dx), (0, 1)), np.roll(l, (dy, dx), (0, 1))
            w = np.exp(-(dx * dx + dy * dy) / (2 * ss * ss) - (lb - l) ** 2 / (2 * sr * sr))[..., None]
            num += b * w
            den += w
    return num / den


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def salva_webp(a, nome, q=90):
    """a: lineare 0..1, prima riga in basso (convenzione Blender)."""
    h, w = a.shape[:2]
    e = srgb(a) + (np.random.default_rng(1).random((h, w, 1)) - 0.5) / 255.0  # dithering anti-bande
    im = bpy.data.images.new(nome, w, h, float_buffer=False)
    im.colorspace_settings.name = "sRGB"
    buf = np.ones((h, w, 4), np.float32)
    buf[:, :, :3] = np.clip(e, 0, 1)
    im.pixels.foreach_set(buf.ravel())
    im.filepath_raw = os.path.join(USCITA, nome + ".webp")
    im.file_format = "WEBP"
    im.save(quality=q)


px = bilaterale(px)
scala_l = float(np.percentile(px.max(2), 99.7))
salva_webp(px / scala_l, "luce")

# luce per vertice degli oggetti minuti
scala_v = 1.0
bk.target = "VERTEX_COLORS"
massimi = []
for nome, (g, o) in oggetti.items():
    if g != "V" or "Schermo" in nome or "Display" in nome or nome == "SchermiAltri" or nome in ("portatile_Rgb", "portatile_Legende"):
        continue
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    a = o.data.color_attributes.new("LuceV", "FLOAT_COLOR", "POINT")
    o.data.color_attributes.active_color = a
    print("BAKE vertici", nome, flush=True)
    bpy.ops.object.bake(type="DIFFUSE")
    v = np.empty(len(a.data) * 4, np.float32)
    a.data.foreach_get("color", v)
    massimi.append(np.percentile(v.reshape(-1, 4)[:, :3].max(1), 99.5))
scala_v = float(max(massimi))
for nome, (g, o) in oggetti.items():
    a = o.data.color_attributes.get("LuceV") if g == "V" else None
    if a:
        v = np.empty(len(a.data) * 4, np.float32)
        a.data.foreach_get("color", v)
        v = np.clip(v / scala_v, 0, 1)
        v.reshape(-1, 4)[:, 3] = 1
        a.data.foreach_set("color", v)
print("SCALE", scala_l, scala_v, flush=True)

# panorama per i riflessi
emetti("schermo", (0.25, 0.42, 0.62), 1.6)
cam = bpy.data.objects.new("pano", bpy.data.cameras.new("pano"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "PANO"
cam.data.panorama_type = "EQUIRECTANGULAR"
cam.location = OCCHI + Vector((0, 0.25, 0.25))
cam.rotation_euler = (math.radians(90), 0, 0)
sc.render.resolution_x, sc.render.resolution_y = 1024, 512
sc.cycles.samples = 192
sc.cycles.use_denoising = True
sc.view_settings.view_transform = "Raw" if "Raw" in [i.identifier for i in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"
sc.render.image_settings.file_format = "OPEN_EXR"
sc.render.image_settings.color_depth = "32"
exr = os.path.join(bpy.app.tempdir, "pano.exr")
sc.render.filepath = exr
bpy.ops.render.render(write_still=True)
pi = bpy.data.images.load(exr)
pa = np.array(pi.pixels[:], dtype=np.float32).reshape(512, 1024, -1)[:, :, :3]
scala_a = float(np.percentile(pa.max(2), 99.5))
salva_webp(pa / scala_a, "ambiente", 88)

# ------------------------------------------------------------- esportazione
for m in bpy.data.materials:
    if m.node_tree:
        for n in [n for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image == img]:
            m.node_tree.nodes.remove(n)
        b = bsdf(m)
        if b:
            b.inputs["Emission Strength"].default_value = 0
OL.data.uv_layers.active = OL.data.uv_layers["UVMap"]
for o in bpy.data.objects:
    if o.name.startswith("Vetri") or o.name.endswith("Vetri"):
        o.hide_render = False
    o.select_set(o.type == "MESH")
    for k in list(o.keys()):
        del o[k]
bpy.ops.export_scene.gltf(filepath=os.path.join(USCITA, "sala.glb"), export_format="GLB", export_yup=True, use_selection=True,
                          export_animations=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                          export_active_vertex_color_when_no_material=True, export_image_format="WEBP", export_image_quality=82)
gl = lambda v: [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]  # noqa: E731  assi Blender -> glTF
json.dump({
    "scalaLuce": round(scala_l, 5), "scalaVertici": round(scala_v, 5), "scalaAmbiente": round(scala_a, 5),
    "occhi": gl(OCCHI), "scrivania": gl(SCR), "sedia": gl((S.x, S.y - 0.80, 0)),
    "portatile": gl(su(1.09, -0.17)), "gradiPortatile": GRADI_PORTATILE, "legende": G.LEGENDE, "celle": G.CELLE,
    "schermi": {k: {"c": gl(v["c"]), "n": gl(v["n"]), "w": round(v["w"], 4), "h": round(v["h"], 4)} for k, v in schermi.items()},
}, open(os.path.join(USCITA, "luci.json"), "w"), indent=1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(bpy.app.tempdir, "sala.blend"), copy=True)
print("FATTO", {f: os.path.getsize(os.path.join(USCITA, f)) // 1024 for f in os.listdir(USCITA)}, "KB")
