"""Colleghi della sala: persone, vestiti, cuffie, espressioni e animazioni.

Uso:  python3 blender/colleghi.py CARTELLA_MPFB CARTELLA_ASSET USCITA.glb [cartella_anteprime]
      (con il modulo bpy; con Blender: Blender -b -P blender/colleghi.py -- ...)
  CARTELLA_MPFB   clone di github.com/makehumancommunity/mpfb2 (il generatore; i suoi dati sono CC0)
  CARTELLA_ASSET  pacchetto CC0 "legacy-mh_system_CC0" di github.com/Makehuman-2/MH2_Asset_Repository_CCO, estratto;
                  accanto, il pacchetto "legacy-community_hair_pack1_CC0" (capelli della caposala)

Ogni persona guarda -Y (in three.js +Z), con il bacino sull'origine in pianta. Le animazioni nascono qui: obiettivi per mani e piedi
seguiti in cinematica inversa, poi registrati sulle ossa. Sguardo, bocca e palpebre li muove il gioco (src/mondo/colleghi.ts).
"""
import math, os, sys, tempfile
import bpy, bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

ARG = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
MPFB, ASSET, USCITA = ARG[:3]
FOTO = ARG[3] if len(ARG) > 3 else ""
TMP = tempfile.mkdtemp(prefix="colleghi-")
FPS = 24

import addon_utils  # noqa: E402
_est = os.path.join(bpy.utils.user_resource("EXTENSIONS"), "user_default")
os.makedirs(_est, exist_ok=True)
if not os.path.exists(os.path.join(_est, "mpfb")):
    os.symlink(os.path.join(os.path.abspath(MPFB), "src", "mpfb"), os.path.join(_est, "mpfb"))
addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
from bl_ext.user_default.mpfb.services import HumanService, TargetService  # noqa: E402

# ------------------------------------------------------------------ chi sono
DIVISA = dict(maglia=(0.022, 0.040, 0.085), profilo=(0.80, 0.24, 0.03), calzoni=(0.022, 0.026, 0.034))
PERSONE = {
    "sinistra": dict(corpo=dict(gender=1.0, age=0.66, weight=0.66, muscle=0.5, height=0.52, proportions=0.6), pelle="middleage_caucasian_male",
                     capelli="short04", tinta=(0.34, 0.32, 0.30), sopracciglia="eyebrow002", occhi="brown", veste="male_casualsuit04", posa="seduto", barba=0.75,
                     visi={"head/head-square": 0.35, "nose/nose-scale-horiz-incr": 0.35, "chin/chin-width-incr": 0.4}),
    "destra": dict(corpo=dict(gender=0.0, age=0.52, weight=0.48, muscle=0.45, height=0.5, proportions=0.7, cupsize=0.45), pelle="young_caucasian_female2",
                   capelli="ponytail01", tinta=(0.27, 0.17, 0.11), sopracciglia="eyebrow006", occhi="brown", veste="male_casualsuit02", posa="seduto", barba=0,
                   visi={"head/head-oval": 0.5, "nose/nose-scale-horiz-decr": 0.3}),
    "profilo": dict(corpo=dict(gender=1.0, age=0.5, weight=0.45, muscle=0.55, height=0.53, proportions=0.65), pelle="young_caucasian_male",
                    capelli="short02", tinta=(0.15, 0.105, 0.075), sopracciglia="eyebrow001", occhi="brownlight", veste="male_casualsuit04", posa="seduto", barba=0.4,
                    visi={"head/head-rectangular": 0.4, "chin/chin-height-incr": 0.25}),
    "caposala": dict(corpo=dict(gender=0.0, age=0.7, weight=0.55, muscle=0.45, height=0.55, proportions=0.6, cupsize=0.5), pelle="middleage_caucasian_female",
                     capelli="curled_under_bob/bob_curled_under", tinta=(0.36, 0.23, 0.15), sopracciglia="eyebrow009", occhi="grey", veste="male_casualsuit05", posa="in piedi", barba=0,
                     visi={"head/head-oval": 0.4, "cheek/l-cheek-volume-decr": 0.3, "cheek/r-cheek-volume-decr": 0.3}),
}


# ------------------------------------------------------------------ immagini
def leggi(percorso, lato):
    im = bpy.data.images.load(percorso)
    im.scale(lato, lato)
    a = np.empty(lato * lato * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(lato, lato, 4)  # righe dal basso, valori sRGB


def scrivi(nome, a, dati=False):
    h, w = a.shape[:2]
    im = bpy.data.images.new(nome, w, h, alpha=True)
    if dati:
        im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.clip(a, 0, 1).astype(np.float32).ravel())
    im.filepath_raw = os.path.join(TMP, nome + ".png")
    im.file_format = "PNG"
    im.save()
    im.pack()
    return im


def srgb(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - 0.055)


def lum(a):
    return a[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32)


def stoffa_divisa(cart, nome, lato=1024):
    """Dalla maglietta CC0: toglie il marchio disegnato, tinge maglia, profili e pantaloni."""
    a = leggi(os.path.join(cart, nome + "_diffuse.png"), lato)
    y, x = np.mgrid[0:lato, 0:lato] / lato
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # marchio sul petto e scritta in basso: copiati dalla stoffa vicina
    cx, cy, rr = 0.555, 1 - 0.165, 0.07
    m = np.hypot(x - cx, y - cy) < rr
    d = int(0.40 * lato)
    a[m] = np.roll(a, d, axis=1)[m]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    arancio = (r > 0.55) & (r > b * 1.6)
    sopra = y > (0.605 if nome.endswith("04") else 0.59)
    if nome.endswith("02"):
        sopra |= x > 0.735
    l = lum(a)
    fuori = np.zeros_like(a)
    fuori[..., 3] = 1
    ref = float(np.median(l[sopra & ~arancio]))
    for i in range(3):
        fuori[..., i] = np.where(sopra, srgb(DIVISA["maglia"])[i] * np.clip(l / ref, 0.4, 1.8), srgb(DIVISA["calzoni"])[i] * np.clip(0.45 + l * 1.25, 0.5, 1.7))
        fuori[..., i] = np.where(arancio & sopra, srgb(DIVISA["profilo"])[i] * np.clip(0.55 + l * 0.8, 0, 1.2), fuori[..., i])
    return fuori


def stoffa_gilet(cart, nome, lato=1024):
    a = leggi(os.path.join(cart, nome + "_diffuse.png"), lato)
    y, x = np.mgrid[0:lato, 0:lato] / lato
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    jeans = (y < 0.45) & (x < 0.6)
    righe = (np.abs(r - g) > 0.05) & ~jeans
    l = lum(a)
    f = np.ones_like(a)
    camicia = srgb((0.50, 0.58, 0.66))
    for i in range(3):
        f[..., i] = np.where(jeans, srgb(DIVISA["calzoni"])[i] * np.clip(0.45 + l * 1.25, 0.5, 1.7), srgb((0.10, 0.045, 0.05))[i] * np.clip(l / 0.33, 0.35, 1.6))
        f[..., i] = np.where(righe | ((l > 0.6) & ~jeans), camicia[i] * np.clip(0.75 + l * 0.35, 0, 1.1), f[..., i])
    return f


def pelle(nome, barba, lato=1024):
    cart = os.path.join(ASSET, "skins", nome)
    f = [x for x in os.listdir(cart) if x.endswith(".png")][0]
    a = leggi(os.path.join(cart, f), lato)
    y, x = np.mgrid[0:lato, 0:lato] / lato
    # il corpo sotto i vestiti non si vede mai: tinta unita, resta solo la pelle di viso, braccia e mani
    via = (x > 0.12) & (x < 0.60) & (y > 0.17) & (y < 0.80)
    media = a[int(lato * 0.72):int(lato * 0.76), int(lato * 0.30):int(lato * 0.34), :3].reshape(-1, 3).mean(0)
    a[via, :3] = media
    a[..., :3] = np.clip(a[..., :3] * np.array([0.97, 0.95, 0.94], np.float32), 0, 1)
    a[..., 3] = 1
    return a


# ------------------------------------------------------------------ materiali
def materiale(nome, img=None, colore=(1, 1, 1), ruv=0.6, nor=None, alfa=False, forza=1.0):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    p = next(x for x in n if x.type == "BSDF_PRINCIPLED")
    p.inputs["Roughness"].default_value = ruv
    p.inputs["Base Color"].default_value = (*colore, 1)
    if img:
        t = n.new("ShaderNodeTexImage")
        t.image = img
        l.new(t.outputs["Color"], p.inputs["Base Color"])
        if alfa:
            if alfa == "taglio":
                k = n.new("ShaderNodeMath")
                k.operation = "GREATER_THAN"
                k.inputs[1].default_value = 0.42
                l.new(t.outputs["Alpha"], k.inputs[0])
                l.new(k.outputs[0], p.inputs["Alpha"])
            else:
                l.new(t.outputs["Alpha"], p.inputs["Alpha"])
    if nor:
        t, k = n.new("ShaderNodeTexImage"), n.new("ShaderNodeNormalMap")
        t.image = nor
        k.inputs["Strength"].default_value = forza
        l.new(t.outputs["Color"], k.inputs["Color"])
        l.new(k.outputs["Normal"], p.inputs["Normal"])
    m.use_backface_culling = not alfa
    return m


def vesti_di(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    for f in o.data.polygons:
        f.material_index = 0
        f.use_smooth = True


# ------------------------------------------------------------------ persona
def cartella(tipo, nome):
    return os.path.join(ASSET, "..", "legacy-community_hair_pack1_CC0", os.path.dirname(nome)) if "/" in nome else os.path.join(ASSET, tipo, nome)


def mhclo(tipo, nome):
    if "/" in nome:
        return os.path.join(cartella(tipo, nome), os.path.basename(nome) + ".mhclo")
    return os.path.join(ASSET, tipo, nome, nome + ".mhclo")


def taglia(o, gruppi):
    """Toglie i vertici nascosti: gruppi di servizio e pelle coperta dai vestiti."""
    idx = {o.vertex_groups[g].index for g in gruppi if g in o.vertex_groups}
    b = bmesh.new()
    b.from_mesh(o.data)
    d = b.verts.layers.deform.active
    bmesh.ops.delete(b, geom=[v for v in b.verts if any(i in v[d] and v[d][i] > 0.5 for i in idx)], context="VERTS")
    b.to_mesh(o.data)
    b.free()


def cuffia(rig, testa):
    """Cuffia da operatore: archetto, padiglioni, microfono. Misure prese dalla testa."""
    v = [testa.matrix_world @ x.co for x in testa.data.vertices]
    cima = max(v, key=lambda p: p.z)
    r = Vector((0, 0, 0))
    ort = [p for p in v if abs(p.z - (cima.z - 0.125)) < 0.012 and abs(p.y - cima.y) < 0.05]
    larg = max(p.x for p in ort) if ort else 0.078
    cy, cz = cima.y - 0.004, cima.z - 0.125
    nera, morbida = materiale("cuffia", colore=(0.018, 0.019, 0.021), ruv=0.42), materiale("cuffia_morbida", colore=(0.012, 0.012, 0.013), ruv=0.85)
    pezzi = []

    def tubo(punti, raggio, m, piatto=1.0):
        c = bpy.data.curves.new("t", "CURVE")
        c.dimensions = "3D"
        c.bevel_depth, c.bevel_resolution, c.resolution_u = raggio, 3, 5
        s = c.splines.new("BEZIER")
        s.bezier_points.add(len(punti) - 1)
        for q, p in zip(s.bezier_points, punti):
            q.co = p
            q.handle_left_type = q.handle_right_type = "AUTO"
        o = bpy.data.objects.new("t", c)
        bpy.context.collection.objects.link(o)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o)
        o = bpy.data.objects.new("t", me)
        bpy.context.collection.objects.link(o)
        vesti_di(o, m)
        pezzi.append(o)
        return o

    alto = cima.z + 0.012
    arco = [Vector((-larg - 0.012, cy, cz + 0.03)), Vector((-larg * 0.93, cy, cz + 0.095)), Vector((-larg * 0.5, cy, alto - 0.008)), Vector((0, cy, alto + 0.004)),
            Vector((larg * 0.5, cy, alto - 0.008)), Vector((larg * 0.93, cy, cz + 0.095)), Vector((larg + 0.012, cy, cz + 0.03))]
    a = tubo(arco, 0.0055, nera)
    for w in a.data.vertices:
        w.co.y = cy + (w.co.y - cy) * 1.9
    for s in (-1, 1):
        for rag, prof, x, m in ((0.034, 0.016, larg + 0.004, morbida), (0.030, 0.014, larg + 0.016, nera)):
            bpy.ops.mesh.primitive_cylinder_add(radius=rag, depth=prof, vertices=28, location=(s * x, cy, cz), rotation=(0, math.pi / 2, 0))
            o = bpy.context.object
            bv = o.modifiers.new("b", "BEVEL")
            bv.width, bv.segments = 0.005, 3
            bpy.ops.object.modifier_apply(modifier="b")
            vesti_di(o, m)
            pezzi.append(o)
    fronte = min(p.y for p in v if abs(p.x) < 0.02 and abs(p.z - (cima.z - 0.19)) < 0.02)
    tubo([Vector((larg + 0.018, cy, cz - 0.012)), Vector((larg + 0.010, cy - 0.045, cz - 0.045)), Vector((larg * 0.72, fronte + 0.035, cz - 0.072)), Vector((larg * 0.42, fronte - 0.004, cz - 0.078))], 0.0021, nera)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.008, segments=14, ring_count=10, location=(larg * 0.40, fronte - 0.007, cz - 0.078))
    vesti_di(bpy.context.object, morbida)
    pezzi.append(bpy.context.object)
    for o in pezzi:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        g = o.vertex_groups.new(name="head")
        g.add(range(len(o.data.vertices)), 1, "REPLACE")
        o.modifiers.new("Armature", "ARMATURE").object = rig
    return pezzi


def crea(nome, d):
    m = TargetService.get_default_macro_info_dict()
    m.update(d["corpo"])
    m["race"] = dict(asian=0.0, caucasian=1.0, african=0.0)
    h = HumanService.create_human(macro_detail_dict=m)
    base = os.path.join(MPFB, "src", "mpfb", "data", "targets")
    for t, k in d["visi"].items():
        f = os.path.join(base, t + ".target.gz")
        if os.path.exists(f):
            TargetService.load_target(h, f, weight=k)
        else:
            print("manca il target", t)
    TargetService.bake_targets(h)
    rig = HumanService.add_builtin_rig(h, "game_engine")
    rig.name = nome
    pezzi = {}
    for tipo, cart, f in (("Eyes", "eyes", "low-poly"), ("Eyebrows", "eyebrows", d["sopracciglia"]), ("Hair", "hair", d["capelli"]),
                          ("Clothes", "clothes", d["veste"]), ("Clothes", "clothes", "shoes03")):
        pezzi[cart if f != "shoes03" else "scarpe"] = HumanService.add_mhclo_asset(mhclo(cart, f), h, asset_type=tipo, subdiv_levels=0, material_type="MAKESKIN")
    unita = os.path.join(base, "expression", "units", "caucasian")
    for chiave, lista in dict(bocca=[("mouth-open", 0.55)], occhi=[("eye-left-closure", 1), ("eye-right-closure", 1)], sorriso=[("mouth-corner-puller", 0.9)],
                              cipiglio=[("eyebrows-left-down", 0.8), ("eyebrows-right-down", 0.8), ("mouth-depression", 0.5)]).items():
        somma = None
        for t, k in lista:
            s = TargetService.load_target(h, os.path.join(unita, t + ".target.gz"), weight=0.0, name="tmp")
            c = np.empty(len(h.data.vertices) * 3, np.float32)
            s.data.foreach_get("co", c)
            b0 = np.empty_like(c)
            h.data.shape_keys.reference_key.data.foreach_get("co", b0)
            somma = (c - b0) * k if somma is None else somma + (c - b0) * k
            h.shape_key_remove(s)
        s = h.shape_key_add(name=chiave, from_mix=False)
        s.data.foreach_set("co", b0 + somma)
        s.value = 0
    # pelle nascosta via, modificatori di servizio via
    taglia(h, [g.name for g in h.vertex_groups if g.name.lower().startswith(("delete", "helper", "joint")) or g.name in ("HelperGeometry", "JointCubes")])
    for x in list(h.modifiers):
        if x.type != "ARMATURE":
            h.modifiers.remove(x)
    # materiali
    vesti_di(h, materiale("pelle", scrivi(nome + "_pelle", pelle(d["pelle"], d["barba"])), ruv=0.52))
    cv = os.path.join(ASSET, "clothes", d["veste"])
    st = (stoffa_gilet if d["veste"].endswith("05") else stoffa_divisa)(cv, d["veste"])
    nor = scrivi(nome + "_stoffa_nor", leggi(os.path.join(cv, d["veste"] + "_normal.png"), 512), True)
    vesti_di(pezzi["clothes"], materiale("stoffa", scrivi(nome + "_stoffa", st), ruv=0.88, nor=nor, forza=0.9))
    vesti_di(pezzi["scarpe"], materiale("scarpe", colore=(0.02, 0.02, 0.022), ruv=0.5))
    ch = cartella("hair", d["capelli"])
    f = next(r.split()[1] for r in open(next(os.path.join(ch, x) for x in os.listdir(ch) if x.endswith(".mhmat")), errors="ignore") if r.startswith("diffuseTexture"))
    a = leggi(os.path.join(ch, f), 512)
    l = lum(a)
    ref = float(np.mean(l[a[..., 3] > 0.5]))
    for i in range(3):
        a[..., i] = d["tinta"][i] * np.clip(0.25 + 0.75 * l / ref, 0.15, 2.0)
    vesti_di(pezzi["hair"], materiale("capelli", scrivi(nome + "_capelli", a), ruv=0.5, alfa="taglio"))
    so = os.path.join(ASSET, "eyebrows", d["sopracciglia"])
    f = [x for x in os.listdir(so) if x.endswith(".png") and "nor" not in x]
    a = leggi(os.path.join(so, f[0]), 128)
    a[..., :3] = np.array(d["tinta"]) * 0.6
    vesti_di(pezzi["eyebrows"], materiale("sopracciglia", scrivi(nome + "_sopracciglia", a), ruv=0.8, alfa="sfuma"))
    vesti_di(pezzi["eyes"], materiale("occhi", scrivi(nome + "_occhi", leggi(os.path.join(ASSET, "eyes", "materials", d["occhi"] + "_eye.png"), 256)), ruv=0.12, alfa="taglio"))
    cu = cuffia(rig, h) if d["posa"] == "seduto" else []
    for o in [h, *pezzi.values(), *cu]:
        o["di"] = nome
    # un solo oggetto per persona, con un materiale per parte
    for o in bpy.data.objects:
        o.select_set(False)
    for o in [*pezzi.values(), *cu, h]:
        o.select_set(True)
        for u in o.data.uv_layers:
            u.name = "UVMap"
            break
        while len(o.data.uv_layers) > 1:
            o.data.uv_layers.remove(o.data.uv_layers[-1])
    bpy.context.view_layer.objects.active = h
    bpy.ops.object.join()
    h.name = nome + "_corpo"
    for g in [g for g in h.vertex_groups if g.name not in rig.data.bones]:
        h.vertex_groups.remove(g)
    for x in [x for x in h.modifiers if x.type == "ARMATURE"][1:]:
        h.modifiers.remove(x)
    return rig, h


# ------------------------------------------------------------------ movimento
def v3(*a):
    return Vector(a)


class Attore:
    """Scheletro calcolato qui: Q[osso] è la rotazione nel mondo rispetto al riposo. Mani e piedi arrivano dove serve con due ossa e un piano di piega."""

    def __init__(self, rig):
        self.rig = rig
        self.ossa = [b for b in rig.data.bones]
        self.R = {b.name: b.matrix_local.to_3x3() for b in self.ossa}
        self.p0 = {b.name: b.head_local.copy() for b in self.ossa}
        self.padre = {b.name: b.parent.name if b.parent else None for b in self.ossa}
        self.D0, self.N0 = {}, {}
        for s in "lr":
            d = (self.p0["middle_01_" + s] - self.p0["hand_" + s]).normalized()
            n = d.cross(self.p0["index_01_" + s] - self.p0["pinky_01_" + s]).normalized()
            if n.z > 0:
                n = -n  # a riposo i palmi guardano in basso
            self.D0[s], self.N0[s] = d, n
        self.azzera()

    def azzera(self):
        self.Q = {b.name: Matrix.Identity(3) for b in self.ossa}
        self.bacino = self.p0["pelvis"].copy()
        self.fissi = set()

    def pos(self, nome):
        """Posizione della testa di un osso nella posa attuale."""
        if nome in ("Root",):
            return self.p0[nome]
        if nome == "pelvis":
            return self.bacino
        p = self.padre[nome]
        return self.pos(p) + self.Q[p] @ (self.p0[nome] - self.p0[p])

    def ruota(self, nome, x=0.0, y=0.0, z=0.0):
        """Gradi attorno agli assi della persona: x avanti (+) e indietro, y piega laterale, z torsione. Si somma al padre."""
        p = self.padre[nome]
        q = Euler((math.radians(x), math.radians(y), math.radians(z)), "XYZ").to_matrix()
        self.Q[nome] = (self.Q[p] if p else Matrix.Identity(3)) @ q
        self.fissi.add(nome)

    def eredita(self):
        for b in self.ossa:
            if b.name not in self.fissi and b.parent:
                self.Q[b.name] = self.Q[b.parent.name].copy()

    @staticmethod
    def base(d, n):
        d = d.normalized()
        n = (n - d * n.dot(d)).normalized()
        return Matrix((d, n, d.cross(n))).transposed()

    def arto(self, su, giu, fine, meta, verso, piega0):
        """Due ossa fino a `meta`; `verso` dice da che parte sta gomito o ginocchio."""
        a = self.pos(su)
        l1, l2 = (self.p0[giu] - self.p0[su]).length, (self.p0[fine] - self.p0[giu]).length
        d = meta - a
        dist = min(max(d.length, abs(l1 - l2) + 0.02), (l1 + l2) * 0.995)
        u = d.normalized()
        k = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
        w = (verso - a) - u * (verso - a).dot(u)
        g = a + u * k + w.normalized() * math.sqrt(max(0, l1 * l1 - k * k))
        m = a + u * dist
        o1, o2 = (self.p0[giu] - self.p0[su]).normalized(), (self.p0[fine] - self.p0[giu]).normalized()
        n0 = o1.cross(piega0).normalized()
        n1 = (g - a).cross(m - g).normalized()
        self.Q[su] = self.base(g - a, n1) @ self.base(o1, n0).transposed()
        self.Q[giu] = self.base(m - g, n1) @ self.base(o2, n0).transposed()
        self.fissi |= {su, giu}

    def braccio(self, s, polso, gomito, dita, palmo):
        self.arto("upperarm_" + s, "lowerarm_" + s, "hand_" + s, v3(*polso), v3(*gomito), v3(0, -1, 0.15))
        q = self.base(v3(*dita), v3(*palmo)) @ self.base(self.D0[s], self.N0[s]).transposed()
        # metà della torsione del polso va sull'avambraccio, come fanno radio e ulna
        a = (self.p0["hand_" + s] - self.p0["lowerarm_" + s]).normalized()
        rel = (self.Q["lowerarm_" + s].transposed() @ q).to_quaternion()
        t = 2 * math.atan2(v3(rel.x, rel.y, rel.z).dot(a), rel.w)
        t = (t + math.pi) % (2 * math.pi) - math.pi
        self.Q["lowerarm_" + s] = self.Q["lowerarm_" + s] @ Matrix.Rotation(t * 0.6, 3, a)
        self.Q["hand_" + s] = q
        self.fissi.add("hand_" + s)

    def dita(self, s, piega, pollice=18, apri=2.0):
        asse = self.D0[s].cross(self.N0[s]).normalized()
        for j, d in enumerate(("index", "middle", "ring", "pinky")):
            k = piega[j] if isinstance(piega, (list, tuple)) else piega
            q = self.Q["hand_" + s] @ Matrix.Rotation(math.radians((1.5 - j) * apri * (1 if s == "l" else -1)), 3, self.N0[s])
            for i, f in enumerate((0.85, 1.0, 0.65)):
                q = q @ Matrix.Rotation(math.radians(k * f), 3, asse)
                self.Q[f"{d}_0{i + 1}_{s}"] = q
                self.fissi.add(f"{d}_0{i + 1}_{s}")
        q = self.Q["hand_" + s]
        for i in (1, 2, 3):
            q = q @ Matrix.Rotation(math.radians(pollice * (0.5 if i == 1 else 0.8)), 3, (asse * 0.55 + self.D0[s] * 0.5 * (-1 if s == "l" else 1)).normalized())
            self.Q[f"thumb_0{i}_{s}"] = q
            self.fissi.add(f"thumb_0{i}_{s}")

    def gamba(self, s, piede, ginocchio, punta=0.0, fuori=8.0):
        self.arto("thigh_" + s, "calf_" + s, "foot_" + s, v3(*piede), v3(*ginocchio), v3(0, 1, 0))
        self.Q["foot_" + s] = Euler((math.radians(punta), 0, math.radians(fuori * (1 if s == "l" else -1)))).to_matrix()
        self.fissi.add("foot_" + s)

    def scrivi(self, f):
        self.eredita()
        for b in self.ossa:
            p = self.rig.pose.bones[b.name]
            r, qp = self.R[b.name], self.Q[self.padre[b.name]] if b.parent else Matrix.Identity(3)
            q = (r.transposed() @ qp.transposed() @ self.Q[b.name] @ r).to_quaternion()
            if b.name in self.prima and self.prima[b.name].dot(q) < 0:
                q.negate()
            self.prima[b.name] = q
            p.rotation_quaternion = q
            p.keyframe_insert("rotation_quaternion", frame=f)
        p = self.rig.pose.bones["pelvis"]
        p.location = self.R["pelvis"].transposed() @ (self.bacino - self.p0["pelvis"])
        p.keyframe_insert("location", frame=f)


def onda(t, durata, *armoniche):
    """Somma di seni che si chiude a fine ciclo: (giri, ampiezza, fase)."""
    return sum(a * math.sin(2 * math.pi * (g * t / durata + f)) for g, a, f in armoniche)


def colpo(t, inizio, su, tieni, giu):
    """Da 0 a 1 e ritorno, morbido."""
    def m(x):
        x = min(1, max(0, x))
        return x * x * x * (x * (6 * x - 15) + 10)
    return m((t - inizio) / su) * (1 - m((t - inizio - su - tieni) / giu))


def misto(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


TASTI = {s: (x, -0.545, 0.80) for s, x in (("l", 0.105), ("r", -0.095))}
GOMITI = {"l": (0.42, 0.10, 0.70), "r": (-0.42, 0.10, 0.70)}
GIU, AVANTI = (0, 0, -1), (0, -1, -0.12)


def siediti(a, avanti, giro=0.0, piega=0.0, respiro=0.0, seme=0.0):
    a.azzera()
    a.bacino = v3(0, 0.03, 0.575)
    a.ruota("Root")
    a.ruota("pelvis", x=-4 + avanti * 0.25)
    a.ruota("spine_01", x=avanti * 0.35, y=piega * 0.3, z=giro * 0.2)
    a.ruota("spine_02", x=avanti * 0.35 + respiro * 0.5, y=piega * 0.35, z=giro * 0.35)
    a.ruota("spine_03", x=avanti * 0.25 - respiro, y=piega * 0.2, z=giro * 0.35)
    for s, k in (("l", 1), ("r", -1)):
        a.gamba(s, (k * 0.13, -0.36 - 0.05 * k * seme, 0.085), (k * 0.17, -0.6, 0.75))


def testa(a, su=0.0, giro=0.0, lato=0.0):
    a.ruota("neck_01", x=-su * 0.45, y=lato * 0.4, z=giro * 0.4)
    a.ruota("head", x=-su * 0.55, y=lato * 0.6, z=giro * 0.6)


def spalle(a, su=0.0, avanti=0.0):
    for s, k in (("l", 1), ("r", -1)):
        a.ruota("clavicle_" + s, y=-su * k, z=-avanti * k)


def scrive(a, t, T, e):
    resp = onda(t, T, (3, 0.9, 0))
    gira = onda(t, T, (1, 7, e), (2, 3, 0.3))
    siediti(a, 9 + onda(t, T, (1, 1.2, 0.2)), gira * 0.25, respiro=resp, seme=e)
    testa(a, -9 + onda(t, T, (2, 2.5, e), (3, 1.2, 0.1)), gira, onda(t, T, (1, 2, 0.6)))
    spalle(a, resp * 0.6, 3)
    mouse = colpo(t, T * 0.55, 0.5, T * 0.2, 0.6)
    for s, k in (("l", 1), ("r", -1)):
        x, y, z = TASTI[s]
        batte = 1 - (mouse if s == "r" else 0)
        p = (x + onda(t, T, (5, 0.012, 0.2 * k), (3, 0.010, e)), y + onda(t, T, (7, 0.006, 0.4 * k)), z + batte * abs(onda(t, T, (int(T * 2.5), 0.004, 0.25 * k))))
        if s == "r":
            p = misto(p, (-0.36 + onda(t, T, (4, 0.02, 0)), -0.50 + onda(t, T, (3, 0.015, 0.2)), 0.79), mouse)
        a.braccio(s, p, GOMITI[s], (-0.10 * k, -1, -0.10), (0, 0.08, -1))
        g = [22 + 13 * batte * max(0, onda(t, T, (int(T * n), 1, f + 0.13 * k))) for n, f in ((2.6, 0.0), (3.1, 0.3), (2.2, 0.55), (1.6, 0.8))]
        a.dita(s, [q * (1 - 0.35 * (1 - batte)) for q in g], 12)


def parla(a, t, T, e):
    resp = onda(t, T, (3, 1.1, 0))
    siediti(a, 4 + onda(t, T, (1, 2, e)), onda(t, T, (1, 5, 0.3)), onda(t, T, (1, 1.5, e)), resp, e)
    testa(a, -2 + onda(t, T, (4, 3.0, e), (7, 1.4, 0.2)), onda(t, T, (1, 9, 0.1), (3, 3, e)), onda(t, T, (2, 3, 0.4)))
    spalle(a, resp + 1)
    g = 0.5 + 0.5 * onda(t, T, (3, 0.7, e), (5, 0.3, 0.2))
    alza = colpo(t, T * 0.08, 0.7, T * 0.6, 0.8)
    p = misto((-0.16, -0.50, 0.785), (-0.17 - 0.05 * g, -0.35 - 0.05 * g, 0.96 + 0.06 * g), alza)
    a.braccio("r", p, GOMITI["r"], misto((0.25, -1, -0.05), (0.35, -0.85, 0.40), alza), misto((0, 0, -1), (0.70, 0.35, 0.25 * g), alza))
    a.dita("r", 18 + 14 * alza * (1 - g), 15, 3)
    a.braccio("l", (0.12, -0.49 + onda(t, T, (2, 0.006, 0)), 0.785), GOMITI["l"], (-0.45, -1, -0.03), GIU)
    a.dita("l", 20 + onda(t, T, (4, 4, 0)), 14)


def lato_testa(a, s, k):
    """Punto accanto al padiglione della cuffia, nella posa attuale."""
    h = a.pos("head")
    return h + a.Q["head"] @ v3(k * 0.115, -0.005, 0.045)


def ascolta(a, t, T, e):
    resp = onda(t, T, (2, 1.2, 0))
    siediti(a, -5 + onda(t, T, (1, 1.2, e)), onda(t, T, (1, 4, 0.2)), 2, resp, e)
    testa(a, 1 + onda(t, T, (2, 2, e)), -4 + onda(t, T, (1, 6, 0.5)), 5 + onda(t, T, (1, 2, 0.2)))
    spalle(a, 1 + resp)
    o = lato_testa(a, "l", 1)
    a.braccio("l", (o.x + 0.045, o.y - 0.075, o.z - 0.115), (0.55, -0.25, 0.80), (-0.30, 0.45, 1), (-1, 0.25, 0.1))
    a.dita("l", [16, 20, 28, 36], 10, 4)
    penna = onda(t, T, (6, 1, 0), (9, 0.5, 0.3))
    a.braccio("r", (-0.13, -0.47, 0.785), GOMITI["r"], (0.45, -1, -0.02), GIU)
    a.dita("r", [24 + 9 * max(0, penna), 24, 28, 32], 26)


def stira(a, t, T, e):
    k = colpo(t, 0.3, 1.3, 1.4, 1.5)
    siediti(a, 6 - 20 * k, 0, 3 * k * math.sin(t * 1.4), onda(t, T, (2, 1, 0)), e)
    testa(a, -6 + 26 * k, 0, 5 * k * math.sin(t * 1.2))
    spalle(a, 13 * k)
    for s, q in (("l", 1), ("r", -1)):
        x, y, z = TASTI[s]
        passo = math.sin(math.pi * min(1, k)) * 0.16
        a.braccio(s, misto((x + q * passo, y, z), (q * 0.20, -0.06, 1.60), k), misto(GOMITI[s], (q * 0.62, 0.10, 1.35), k),
                  misto((-0.1 * q, -1, -0.1), (q * 0.25, 0.1, 1), k), misto((0, 0.08, -1), (q * 0.3, -1, 0.1), k))
        a.dita(s, 20 + 50 * k, 18)


def scuote(a, t, T, e):
    """La mano sulla fronte e la testa che dice no."""
    k = colpo(t, 0.2, 0.7, 2.5, 0.8)
    n = math.sin((t - 0.9) * 6.2) * colpo(t, 0.9, 0.4, 1.5, 0.5)
    siediti(a, 6 + 5 * k, 3 * n, 0, -1.5 * k, e)
    testa(a, -8 - 14 * k, 13 * n, 3 * k)
    spalle(a, 2 * k, 4)
    h = a.pos("head") + a.Q["head"] @ v3(-0.012, -0.135, 0.075)
    x, y, z = TASTI["r"]
    a.braccio("r", misto((x, y, z), (h.x - 0.095, h.y - 0.035, h.z - 0.10), k), misto(GOMITI["r"], (-0.36, -0.42, 0.75), k), misto((0.1, -1, -0.1), (0.72, 0.25, 0.85), k), misto((0, 0.08, -1), (0.15, 1, -0.2), k))
    a.dita("r", [22 + 6 * k, 22 + 8 * k, 26 + 10 * k, 30 + 12 * k], 14)
    a.braccio("l", TASTI["l"], GOMITI["l"], (-0.1, -1, -0.1), (0, 0.08, -1))
    a.dita("l", 24, 12)


def ride(a, t, T, e):
    k = colpo(t, 0.1, 0.5, 2.3, 0.8)
    s = math.sin(t * 25) * k
    siediti(a, 5 - 9 * k + 0.9 * s, 5 * k, 2 * k, 1.1 * s, e)
    testa(a, -4 + 15 * k + 1.2 * s, 10 * k, 5 * k)
    spalle(a, 3 * k + 1.8 * s)
    x, y, z = TASTI["r"]
    a.braccio("r", misto((x, y, z), (-0.03, -0.20, 0.98), k), misto(GOMITI["r"], (-0.45, -0.05, 0.75), k), misto((0.1, -1, -0.1), (1, -0.12, 0.12), k), misto((0, 0.08, -1), (0, 1, 0), k))
    a.dita("r", 20, 14)
    a.braccio("l", TASTI["l"], GOMITI["l"], (-0.1, -1, -0.1), (0, 0.08, -1))
    a.dita("l", 24, 12)


def in_piedi(a, peso, respiro=0.0, avanti=0.0, giro=0.0):
    """peso: -1 sulla destra, 1 sulla sinistra."""
    a.azzera()
    b = a.p0["pelvis"]
    a.bacino = v3(peso * 0.028, 0.0, b.z - 0.012)
    a.ruota("Root")
    a.ruota("pelvis", y=-peso * 3.0, z=giro * 0.3)
    a.ruota("spine_01", x=avanti * 0.3, y=peso * 2.2, z=giro * 0.2)
    a.ruota("spine_02", x=avanti * 0.4 + respiro * 0.5, y=peso * 1.6, z=giro * 0.25)
    a.ruota("spine_03", x=avanti * 0.3 - respiro, z=giro * 0.25)
    for s, k in (("l", 1), ("r", -1)):
        a.gamba(s, (k * 0.115, 0.03 - 0.05 * max(0, -k * peso), a.p0["foot_" + s].z), (k * 0.16, -1, 0.5), 0, 9)


def tazza_in_mano(a, k, t):
    """Mano destra con la tazza: davanti al petto (0) o alla bocca (1)."""
    h = a.pos("head") + a.Q["head"] @ v3(0, -0.135, 0.0)
    b = a.pos("spine_03")
    riposo = (b.x - 0.13, b.y - 0.27, b.z - 0.10 + 0.004 * math.sin(t))
    a.braccio("r", misto(riposo, (h.x - 0.088, h.y - 0.062, h.z - 0.085), k), (b.x - 0.42, b.y - 0.02, b.z - 0.32 + 0.16 * k),
              misto((0.62, -0.75, 0.05), (0.92, 0.10, 0.22), k), misto((0.75, 0.62, 0.0), (0.05, 1.0, 0.15), k))
    a.dita("r", [48, 50, 54, 58], 30)


def fermo(a, t, T, e):
    resp = onda(t, T, (4, 1.0, 0))
    peso = math.tanh(2.2 * math.sin(2 * math.pi * t / T))
    beve = colpo(t, T * 0.62, 1.0, 0.9, 1.1)
    in_piedi(a, peso, resp, 1, onda(t, T, (1, 4, 0.2)))
    testa(a, 3 + onda(t, T, (2, 2, 0.3)) + 9 * beve, onda(t, T, (1, 14, 0.4), (2, 6, 0.1)) * (1 - beve), onda(t, T, (1, 2, 0)))
    spalle(a, resp * 0.6)
    tazza_in_mano(a, beve, t)
    b = a.pos("pelvis")
    a.braccio("l", (b.x + 0.185, b.y - 0.045, b.z + 0.075), (b.x + 0.55, b.y + 0.16, b.z + 0.28), (-0.55, -0.62, -0.5), (-0.85, 0.35, 0.1))
    a.dita("l", [22, 26, 30, 36], 24, 4)


def fermo_scuote(a, t, T, e):
    k = colpo(t, 0.1, 0.6, 2.6, 0.8)
    n = math.sin((t - 0.7) * 6.0) * colpo(t, 0.7, 0.4, 1.8, 0.5)
    in_piedi(a, 0.7, onda(t, T, (2, 1, 0)) - 2 * k, 1 + 4 * k, 0)
    testa(a, 2 - 14 * k, 14 * n, 0)
    spalle(a, 3 * k)
    tazza_in_mano(a, 0, t)
    b = a.pos("pelvis")
    q = a.pos("spine_03")
    a.braccio("l", misto((b.x + 0.185, b.y - 0.045, b.z + 0.075), (q.x + 0.34, q.y - 0.24, q.z - 0.16), k), (b.x + 0.52, b.y + 0.12, b.z + 0.2),
              misto((-0.55, -0.62, -0.5), (0.45, -0.85, 0.2), k), misto((-0.85, 0.35, 0.1), (0.1, -0.2, 1), k))
    a.dita("l", 22 - 10 * k, 20, 5)


def fermo_parla(a, t, T, e):
    resp = onda(t, T, (3, 1, 0))
    in_piedi(a, -0.7 + 0.2 * math.sin(2 * math.pi * t / T), resp, 2, onda(t, T, (1, 6, 0.2)))
    testa(a, onda(t, T, (4, 3, 0), (7, 1.3, 0.2)), onda(t, T, (1, 12, 0.5)), onda(t, T, (2, 3, 0.1)))
    spalle(a, resp)
    tazza_in_mano(a, 0, t)
    g = 0.5 + 0.5 * onda(t, T, (3, 0.7, 0), (5, 0.3, 0.4))
    q = a.pos("spine_03")
    k = colpo(t, 0.4, 0.8, T - 2.8, 0.9)
    b = a.pos("pelvis")
    a.braccio("l", misto((b.x + 0.185, b.y - 0.045, b.z + 0.075), (q.x + 0.25 + 0.06 * g, q.y - 0.30, q.z - 0.10 + 0.10 * g), k), (b.x + 0.50, b.y + 0.10, b.z + 0.2),
              misto((-0.55, -0.62, -0.5), (0.1, -0.9, 0.42), k), misto((-0.85, 0.35, 0.1), (-0.65, -0.1, 0.55 - 0.6 * g), k))
    a.dita("l", 20 + 10 * (1 - g), 18, 4)


CLIP = {"seduto": dict(scrive=(scrive, 12), parla=(parla, 9), ascolta=(ascolta, 10), stira=(stira, 5), scuote=(scuote, 4.4), ride=(ride, 4)),
        "in piedi": dict(fermo=(fermo, 16), parla=(fermo_parla, 9), scuote=(fermo_scuote, 4.4))}
PASSO = 12  # fotogrammi al secondo registrati; il gioco interpola


def anima(nome, rig, posa, seme):
    for p in rig.pose.bones:
        p.rotation_mode = "QUATERNION"
    a = Attore(rig)
    rig.animation_data_create()
    for clip, (f, T) in CLIP[posa].items():
        az = bpy.data.actions.new(f"{nome}|{clip}")
        az.use_fake_user = True
        rig.animation_data.action = az
        a.prima = {}
        for i in range(int(T * PASSO) + 1):
            f(a, i / PASSO, T, seme)
            a.scrivi(i)
        rig.animation_data.action = None
        pista = rig.animation_data.nla_tracks.new()
        pista.name = az.name
        pista.strips.new(az.name, 0, az)
        pista.mute = True
    return a


def tazza(rig, corpo):
    """La tazza della caposala, nella mano destra."""
    a = Attore(rig)
    d, n = a.D0["r"], a.N0["r"]
    asse = (a.p0["index_01_r"] - a.p0["pinky_01_r"]).normalized()
    c = a.p0["hand_r"] + d * 0.082 + n * 0.052 + asse * 0.012
    m = materiale("ceramica_collega", colore=(0.50, 0.52, 0.50), ruv=0.25)
    b = bmesh.new()
    giri = [(0.0, -0.046), (0.034, -0.046), (0.038, -0.040), (0.040, 0.044), (0.0375, 0.046), (0.035, 0.040), (0.033, -0.030), (0.0, -0.030)]
    N = 28
    righe = [[b.verts.new((r * math.cos(k * 2 * math.pi / N), r * math.sin(k * 2 * math.pi / N), z)) for k in range(N)] if r else [b.verts.new((0, 0, z))] for r, z in giri]
    for u, w in zip(righe, righe[1:]):
        for k in range(N):
            q = (k + 1) % N
            if len(u) == 1:
                b.faces.new((u[0], w[q], w[k]))
            elif len(w) == 1:
                b.faces.new((u[k], u[q], w[0]))
            else:
                b.faces.new((u[k], u[q], w[q], w[k]))
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    me = bpy.data.meshes.new("tazza")
    b.to_mesh(me)
    b.free()
    me.transform(Matrix.Translation(c) @ asse.to_track_quat("Z", "Y").to_matrix().to_4x4())
    o = bpy.data.objects.new("tazza_collega", me)
    bpy.context.collection.objects.link(o)
    vesti_di(o, m)
    o.vertex_groups.new(name="hand_r").add(range(len(me.vertices)), 1, "REPLACE")
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    corpo.select_set(True)
    bpy.context.view_layer.objects.active = corpo
    bpy.ops.object.join()


def esporta():
    """Un GLB solo: quattro scheletri, le loro pelli e le animazioni "persona|clip"."""
    for o in bpy.data.objects:
        if o.type == "ARMATURE":
            for p in o.pose.bones:
                p.rotation_quaternion, p.location = (1, 0, 0, 0), (0, 0, 0)
    bpy.ops.export_scene.gltf(filepath=USCITA, export_format="GLB", export_yup=True, export_image_format="WEBP", export_image_quality=82,
                              export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=False, export_optimize_animation_size=True,
                              export_skins=True, export_morph=True, export_morph_normal=False, export_tangents=False, export_def_bones=False, export_all_influences=False)
    print("scritto", USCITA, round(os.path.getsize(USCITA) / 1e6, 2), "MB")


if __name__ == "__main__":
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.context.scene.render.fps = PASSO
    solo = os.environ.get("SOLO", "").split(",") if os.environ.get("SOLO") else list(PERSONE)
    for i, n in enumerate(solo):
        rig, corpo = crea(n, PERSONE[n])
        if PERSONE[n]["posa"] == "in piedi":
            tazza(rig, corpo)
        anima(n, rig, PERSONE[n]["posa"], i * 0.31)
        print(n, "vertici", len(corpo.data.vertices), "alto", round(corpo.dimensions.z, 3))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(tempfile.gettempdir(), "colleghi.blend"))
    esporta()
