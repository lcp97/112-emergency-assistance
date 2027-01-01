"""Seconda metà di componi_sala.py (che lo esegue nella stessa scena): cottura della luce, sonde, panorama, esportazione."""
# ruff: noqa: F821
CAMPIONI = int(ARG[1]) if len(ARG) > 1 else 256
LATO = int(ARG[2]) if len(ARG) > 2 else 4096
SPECIALI = {k for k, d in G.MATERIALI.items() if d.get("speciale")}
TINTE = [k for k, d in G.MATERIALI.items() if not (d.get("tex") or d.get("speciale"))]  # stesso ordine nel gioco

# ------------------------------------------------------------- unione per ruolo
ruoli = {}
for g, lista in gruppi.items():
    for o in lista:
        r = o["ruolo"]
        k = f'{o["gioco"]}_{r}' if r and "Altri" not in r else (r.replace("SchermoA", "SchermiA") if r else (f'FissoL{o["dens"]:.2f}' if g == "L" else "FissoV"))
        ruoli.setdefault((g, k), []).append(o)
oggetti = {}


def unisci_tutti(lista, nome):
    bpy.ops.object.select_all(action="DESELECT")
    for o in lista:
        o.modifiers.clear()
        o.select_set(True)
    bpy.context.view_layer.objects.active = lista[0]
    if len(lista) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = nome
    return o


for (g, nome), lista in ruoli.items():
    perno, ruolo = Vector(lista[0]["perno"]), lista[0]["ruolo"]
    o = unisci_tutti(lista, nome)
    if g == "V" and ruolo and ruolo not in ("Schermo", "SchermoAltri", "TelefoniAltri", "TelefoniAltri2", "Display", "Videowall"):
        o.data.transform(Matrix.Translation(-perno))
        o.location = perno
    oggetti[nome] = (g, o, ruolo)
bpy.context.view_layer.update()

# ------------------------------------------------------------- lightmap: ogni superficie ha una nitidezza scelta
parti = []
for nome in [n for n in oggetti if n.startswith("FissoL")]:
    o = oggetti.pop(nome)[1]
    me, dens = o.data, float(nome[6:])
    bm = bmesh.new()  # via le facce che nessuno vedrà mai: contro i muri, sotto i mobili, dietro
    bm.from_mesh(me)
    via = []
    for f in bm.faces:
        c, n = f.calc_center_median(), f.normal
        if ((c.x > 5.49 and n.x > 0.9 and c.x < 5.51) or (c.x < -5.75 and n.x < -0.5) or (c.y > 4.49 and n.y > 0.5) or (abs(c.y + 4.5) < 0.004 and n.y < -0.9)
                or (abs(c.z - 3) < 0.004 and n.z > 0.5) or (c.z < 0.002 and n.z < -0.5)):
            via.append(f)
    bmesh.ops.delete(bm, geom=via, context="FACES")
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    me.uv_layers.active = me.uv_layers.new(name="Luce")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers["Luce"].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    me.calc_loop_triangles()
    t = np.array([l.loops[:] for l in me.loop_triangles])
    a = np.array([l.area for l in me.loop_triangles])
    e1, e2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
    au = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
    uv *= dens * math.sqrt(a.sum() / max(au.sum(), 1e-12))
    me.uv_layers["Luce"].data.foreach_set("uv", uv.ravel())
    parti.append(o)
    print("SVOLTA", nome, round(a.sum(), 1), "m2", flush=True)
OL = unisci_tutti(parti, "FissoL")
OL.data.uv_layers.active = OL.data.uv_layers["Luce"]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=2.6 / LATO, rotate=True, shape_method="AABB")
bpy.ops.object.mode_set(mode="OBJECT")
oggetti["FissoL"] = ("L", OL, "")
print("IMPACCHETTATA", round(time.time() - T0), "s", {n: len(o.data.polygons) for n, (g, o, r) in oggetti.items()}, flush=True)

sc.cycles.samples = CAMPIONI
sc.cycles.use_denoising = False
bk = sc.render.bake
bk.use_pass_direct = bk.use_pass_indirect = True
bk.use_pass_color = False
bk.margin, bk.margin_type = 0, "EXTEND"
MIE = [o for n, (g, o, r) in oggetti.items() if n.startswith(("cuffie_", "banco_")) or n in ("caffe_Cialda", "caffe_Getto", "bagno_Acqua")]
ALBA = [o for o in bpy.data.objects if o.type == "LIGHT" and o.name.startswith("ALBA")]
NOTTE = [o for o in bpy.data.objects if o.type == "LIGHT" and o not in ALBA]


def fa_giorno(si):
    """Spegne le luci della sala e lascia entrare solo il cielo dalle finestre, o viceversa."""
    for o in ALBA:
        o.hide_render = not si
    for o in NOTTE:
        o.hide_render = si
    for m in bpy.data.materials:
        b = bsdf(m) if m.node_tree else None
        if b and si:
            m["forza"] = b.inputs["Emission Strength"].default_value
            b.inputs["Emission Strength"].default_value = 0
        elif b and "forza" in m:
            b.inputs["Emission Strength"].default_value = m["forza"]


def cuoci_mappa(nome, lato, campioni):
    """Irradianza sulle superfici grandi: (immagine lato x lato x 3, maschera dei punti usati)."""
    img = bpy.data.images.new(nome, lato, lato, float_buffer=True, alpha=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.zeros(lato * lato * 4, np.float32))
    nodi = []
    for m in OL.data.materials:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
        nodi.append((m, n))
    bk.target = "IMAGE_TEXTURES"
    sc.cycles.samples = campioni
    for o in MIE:  # cose che si spostano o spariscono: niente ombra fissa
        o.hide_render = True
    bpy.ops.object.select_all(action="DESELECT")
    OL.select_set(True)
    bpy.context.view_layer.objects.active = OL
    bpy.ops.object.bake(type="DIFFUSE")
    for o in MIE:
        o.hide_render = False
    for m, n in nodi:
        m.node_tree.nodes.remove(n)
    px = np.empty(lato * lato * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    px = px.reshape(lato, lato, 4)
    print("LIGHTMAP COTTA", nome, round(time.time() - T0), "s", flush=True)
    return px[:, :, :3], px[:, :, 3] > 0.5


def pulita(a, pieno, r=4, ss=2.4, sr=0.22):
    """Toglie il rumore conservando i bordi delle ombre e senza mescolare isole diverse."""
    l = np.log(a.mean(2) + 0.003)
    num, den = np.zeros_like(a), np.zeros(a.shape[:2] + (1,), np.float32)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            b, lb, p = np.roll(a, (dy, dx), (0, 1)), np.roll(l, (dy, dx), (0, 1)), np.roll(pieno, (dy, dx), (0, 1))
            w = (np.exp(-(dx * dx + dy * dy) / (2 * ss * ss) - (lb - l) ** 2 / (2 * sr * sr)) * p)[..., None]
            num += b * w
            den += w
    return np.where(pieno[..., None], num / np.maximum(den, 1e-6), 0)


def allarga(a, pieno, giri=5):
    """Copia il bordo di ogni isola verso l'esterno: niente righe scure sugli spigoli."""
    a, p = a.copy(), pieno.copy()
    for _ in range(giri):
        s, k = np.zeros_like(a), np.zeros(p.shape, np.float32)
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            q = np.roll(p, d, (0, 1))
            s += np.roll(a, d, (0, 1)) * q[..., None]
            k += q
        nuovi = ~p & (k > 0)
        a[nuovi] = s[nuovi] / k[nuovi][:, None]
        p |= nuovi
    return a


def salva_webp(e, nome, q):
    """e: valori già codificati 0..1, prima riga in basso (convenzione Blender)."""
    h, w = e.shape[:2]
    im = bpy.data.images.new(nome, w, h, float_buffer=False)
    im.colorspace_settings.name = "sRGB"
    buf = np.ones((h, w, 4), np.float32)
    buf[:, :, :3] = np.clip(e + (np.random.default_rng(1).random((h, w, 1)) - 0.5) / 255.0, 0, 1)
    im.pixels.foreach_set(buf.ravel())
    im.filepath_raw = os.path.join(USCITA, nome + ".webp")
    im.file_format = "WEBP"
    im.save(quality=q)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def rifinisci(px, pieno, campioni):
    """Via puntini luminosi e buchi (un punto non può essere molto diverso dai vicini della stessa isola), via il rumore, bordi allargati."""
    for _ in range(2):
        vicini = np.stack([np.where(np.roll(pieno, d, (0, 1)), np.roll(px.mean(2), d, (0, 1)), np.nan) for d in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1), (0, 2), (0, -2), (2, 0), (-2, 0))])
        vicini.sort(axis=0)  # i nan finiscono in fondo
        n = np.isfinite(vicini).sum(0)
        med = np.take_along_axis(vicini, np.maximum(n // 2 - (n % 2 == 0), 0)[None], 0)[0]
        k = np.where((n > 2) & np.isfinite(med), np.clip(1, (med * 0.8 - 0.0015) / np.maximum(px.mean(2), 1e-6), (med * 1.25 + 0.0015) / np.maximum(px.mean(2), 1e-6)), 1)
        px = px * k[..., None].astype(np.float32)
        del vicini
    if campioni < 1500:
        px = pulita(pulita(px, pieno), pieno, 2, 1.4, 0.12)
    return allarga(px, pieno), float(np.percentile(px[pieno].max(1), 99.8))


def meta(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


fa_giorno(False)
px, pieno = cuoci_mappa("luce", LATO, CAMPIONI)
print("USO ATLANTE", round(float(pieno.mean()), 3), flush=True)
px, scala_l = rifinisci(px, pieno, CAMPIONI)
salva_webp(np.cbrt(np.clip(px / scala_l, 0, 1)), "luce", 90)
salva_webp(np.cbrt(np.clip(meta(px) / scala_l, 0, 1)), "luce_leggera", 86)
# l'alba: solo il cielo dalle finestre. È luce larga, basta una mappa più piccola
fa_giorno(True)
px, pieno = cuoci_mappa("alba", LATO // 2, CAMPIONI)
px, scala_a2 = rifinisci(px, pieno, CAMPIONI)
salva_webp(np.cbrt(np.clip(px / scala_a2, 0, 1)), "alba", 84)
salva_webp(np.cbrt(np.clip(meta(px) / scala_a2, 0, 1)), "alba_leggera", 80)
fa_giorno(False)

# ------------------------------------------------------------- luce per vertice
def distendi(me, v, giri=3):
    """Toglie le chiazze di rumore dalla luce sui vertici: ognuno si media con i vicini che guardano dalla stessa parte e hanno luce simile. Conta i vertici nello stesso punto una volta sola."""
    n = len(me.vertices)
    co, no = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32)
    me.vertices.foreach_get("co", co)
    me.vertices.foreach_get("normal", no)
    no = no.reshape(-1, 3)
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    a, b = np.concatenate([e[::2], e[1::2]]), np.concatenate([e[1::2], e[::2]])
    liscio = np.clip((no[a] * no[b]).sum(1), 0, 1) ** 8
    c = v[:, :3].copy()
    for _ in range(giri):
        l = np.log(c.mean(1) + 0.01)
        w = (liscio * np.exp(-((l[a] - l[b]) ** 2) / (2 * 0.30 ** 2)) * 0.7)[:, None]
        s, k = c.copy(), np.ones((n, 1), np.float32)
        np.add.at(s, a, c[b] * w)
        np.add.at(k, a, w)
        c = s / k
    v[:, :3] = c
    return v


def scopri(me, v):
    """I vertici nascosti dietro un foglio incollato (il cartello sulla porta) escono neri e sporcano tutto attorno: prendono la luce dei vicini scoperti."""
    from mathutils.bvhtree import BVHTree
    from mathutils.kdtree import KDTree
    albero = BVHTree.FromPolygons([x.co for x in me.vertices], [p.vertices for p in me.polygons])
    sotto = [albero.ray_cast(x.co + x.normal * 0.0004, x.normal, 0.004)[0] is not None for x in me.vertices]
    if not any(sotto) or all(sotto):
        return v
    liberi = [x for x, c in zip(me.vertices, sotto) if not c]
    kd = KDTree(len(liberi))
    for x in liberi:
        kd.insert(x.co, x.index)
    kd.balance()
    for x in (x for x, c in zip(me.vertices, sotto) if c):
        vicini = [(i, d) for _, i, d in kd.find_n(x.co, 24) if me.vertices[i].normal.dot(x.normal) > 0.9][:6]
        if vicini:
            w = np.array([1 / (d + 0.01) for _, d in vicini])
            v[x.index, :3] = (v[[i for i, _ in vicini], :3] * w[:, None]).sum(0) / w.sum()
    return v


bk.target = "VERTEX_COLORS"
sc.cycles.samples = CAMPIONI
tutti = []
SCORRE = {"Liquido", "Getto", "Acqua"}  # compaiono solo a tratti: non devono lasciare la loro ombra dentro tazze e lavandini vuoti
for nome, (g, o, r) in oggetti.items():
    for _, l, rl in oggetti.values():
        if rl in SCORRE:
            l.hide_render = r not in SCORRE
    if g != "V" or r in SENZA_LUCE or r == "SchermoAltri":
        continue
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    a = o.data.color_attributes.new("LuceV", "FLOAT_COLOR", "POINT")
    o.data.color_attributes.active_color = a
    bpy.ops.object.bake(type="DIFFUSE")
    v = np.empty(len(a.data) * 4, np.float32)
    a.data.foreach_get("color", v)
    v = v.reshape(-1, 4)
    tutti.append((a, distendi(o.data, scopri(o.data, v) if r == "Porta" else v)))
scala_v = float(np.percentile(np.concatenate([v[:, :3].max(1) for a, v in tutti]), 99.7))
for a, v in tutti:
    v[:, :3] = np.cbrt(np.clip(v[:, :3] / scala_v, 0, 1))
    v[:, 3] = 1
    a.data.foreach_set("color", v.ravel())
print("VERTICI", len(tutti), round(time.time() - T0), "s; scale", scala_l, scala_v, flush=True)

# ------------------------------------------------------------- panorama per i riflessi e sonde per i colleghi
vesti()
emetti("schermo", (0.16, 0.30, 0.48), 1.3)
emetti("led", (1, 0.8, 0.5), 3)
for o in bpy.data.objects:
    if o.type == "MESH" and o.hide_render and not o.name.endswith(("Vetri", "Cristalli")):
        o.hide_render = False
cam = bpy.data.objects.new("pano", bpy.data.cameras.new("pano"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type, cam.data.panorama_type = "PANO", "EQUIRECTANGULAR"
sc.cycles.use_denoising = True
sc.view_settings.view_transform = "Raw" if "Raw" in [i.identifier for i in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"
sc.render.image_settings.file_format, sc.render.image_settings.color_depth = "OPEN_EXR", "32"


GIRI = 96 if CAMPIONI > 32 else 12


def panorama(pos, w, campioni):
    cam.location, cam.rotation_euler = pos, (math.radians(90), 0, 0)
    sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples = w, w // 2, campioni
    sc.render.filepath = os.path.join(bpy.app.tempdir, "pano.exr")
    bpy.ops.render.render(write_still=True)
    i = bpy.data.images.load(sc.render.filepath)
    a = np.array(i.pixels[:], np.float32).reshape(w // 2, w, -1)[:, :, :3]
    bpy.data.images.remove(i)
    return a


def armoniche(a):
    """Radianza -> 9 coefficienti nell'ordine di THREE.SphericalHarmonics3, assi del gioco."""
    h, w = a.shape[:2]
    lat = (np.arange(h) + 0.5) / h * math.pi - math.pi / 2  # riga 0 in basso
    lon = (np.arange(w) + 0.5) / w * math.tau - math.pi  # centro = +Y di Blender = -Z del gioco
    LA, LO = np.meshgrid(lat, lon, indexing="ij")
    x, y, z = np.cos(LA) * np.sin(LO), np.sin(LA), -np.cos(LA) * np.cos(LO)
    dw = np.cos(LA) * (math.pi / h) * (math.tau / w)
    b = [0.282095 + 0 * x, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)]
    return [round(float((a[:, :, c] * k * dw).sum()), 5) for k in b for c in range(3)]


for c in POSTAZIONI:
    c["sonda"] = armoniche(panorama(bl(c["pos"]) + Vector((0, 0, 1.28 if c["posa"] == "seduto" else 1.62)), 256, GIRI))
SONDE = {"io": (-0.9, 0.98, 1.98), "telefono": (-0.85, 1.00, 1.80), "caffe": (-3.70, 1.22, 3.80), "bagno": (4.30, 1.20, 6.60)}  # dove si muovono le mani
sonde = {k: {"notte": armoniche(panorama(bl(v), 256, GIRI))} for k, v in SONDE.items()}
pa = panorama(OCCHI + Vector((0, 0.1, 0.15)), 2048 if CAMPIONI > 32 else 1024, max(8, min(CAMPIONI, 256)))
scala_a = float(np.percentile(pa.max(2), 99.7))
salva_webp(srgb(pa / scala_a), "ambiente", 88)
fa_giorno(True)
for k, v in SONDE.items():
    sonde[k]["alba"] = armoniche(panorama(bl(v), 256, GIRI))
for c in POSTAZIONI:
    c["alba"] = armoniche(panorama(bl(c["pos"]) + Vector((0, 0, 1.28 if c["posa"] == "seduto" else 1.62)), 256, GIRI))
print("PANORAMI", round(time.time() - T0), "s", flush=True)

# ------------------------------------------------------------- esportazione: le tinte unite diventano un solo materiale con tavolozza
for m in bpy.data.materials:
    b = bsdf(m) if m.node_tree else None
    if b:
        b.inputs["Emission Strength"].default_value = 0
    if m.name in G.MATERIALI:  # via le texture: nel GLB restano solo quelle di Poly Haven
        for n in [n for n in m.node_tree.nodes if n.type not in ("BSDF_PRINCIPLED", "OUTPUT_MATERIAL")]:
            m.node_tree.nodes.remove(n)
tinte = bpy.data.materials.new("tinte")
tinte.use_nodes = True
OL.data.uv_layers.active = OL.data.uv_layers["UVMap"]
for nome, (g, o, r) in oggetti.items():
    me = o.data
    nomi = [m.name for m in me.materials]
    if r in SENZA_LUCE or not any(n in TINTE for n in nomi):
        continue
    uv = me.uv_layers["UVMap"].data
    posti, nuovi = {}, []
    for i, n in enumerate(nomi):
        k = "tinte" if n in TINTE else n
        if k not in nuovi:
            nuovi.append(k)
        posti[i] = nuovi.index(k)
    vecchi = [p.material_index for p in me.polygons]
    for p, v in zip(me.polygons, vecchi):
        if nomi[v] in TINTE:
            u = ((TINTE.index(nomi[v]) + 0.5) / 128, 0.5)
            for li in p.loop_indices:
                uv[li].uv = u
    me.materials.clear()
    for k in nuovi:
        me.materials.append(bpy.data.materials[k])
    me.polygons.foreach_set("material_index", [posti[v] for v in vecchi])
for o in bpy.data.objects:
    o.hide_render = False
    o.select_set(o.type == "MESH")
    for k in list(o.keys()):
        del o[k]
grezza = os.environ.get("SALA_GREZZA", os.path.join(USCITA, "sala.glb"))
bpy.ops.export_scene.gltf(filepath=grezza, export_format="GLB", export_yup=True, use_selection=True, export_animations=False, export_vertex_color="ACTIVE",
                          export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_image_format="WEBP", export_image_quality=80)
json.dump({
    "scalaLuce": round(scala_l, 5), "scalaAlba": round(scala_a2, 5), "sonde": sonde, "scalaVertici": round(scala_v, 5), "scalaAmbiente": round(scala_a, 5), "tinte": TINTE,
    "occhi": gl(OCCHI), "scrivania": gl(SCR), "sedia": gl((S.x, S.y - 0.80, 0)), "stanza": {"min": [-A.X, 0, -A.Y], "max": [A.X, A.H, A.Y]},
    "portatile": gl(su(*POSTO_PORTATILE)), "gradiPortatile": GRADI_PORTATILE, "legende": G.LEGENDE, "celle": G.CELLE,
    "centralino": {"gradi": GRADI_CONSOLE, "inclinazione": round(C.INCL_CONSOLE, 4)},
    "orologio": gl((OROLOGIO[0], OROLOGIO[1] + 0.0225, OROLOGIO[2])),
    "scatole": {"caffe_Macchina": [gl((MACCHINA[0][0], MACCHINA[1][1], MACCHINA[2][0])), gl((MACCHINA[0][1], MACCHINA[1][0], MACCHINA[2][1]))]},
    "schermi": {k: {"c": gl(v["c"]), "n": gl(v["n"]), "w": round(v["w"], 4), "h": round(v["h"], 4)} for k, v in schermi.items()},
    "postazioni": POSTAZIONI, "luoghi": LUOGHI, "versoPorta": 1,
}, open(os.path.join(USCITA, "luci.json"), "w"), indent=1)
print("FATTO in", round(time.time() - T0), "s", {f: os.path.getsize(os.path.join(USCITA, f)) // 1024 for f in sorted(os.listdir(USCITA)) if "." in f}, "KB; grezza", os.path.getsize(grezza) // 1024)
