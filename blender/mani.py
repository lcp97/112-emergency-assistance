"""Le mani di chi gioca: due braccia in prima persona, con ossa per ogni dito e le maniche della felpa di servizio.

Uso:  python3 blender/mani.py CARTELLA_MPFB CARTELLA_ASSET USCITA.glb [anteprima.png]
      Stesse cartelle di blender/colleghi.py: corpo e pelle di MakeHuman, licenza CC0.

Nel gioco le braccia le muove src/mondo/mani.ts. Qui restano a riposo, con le palme in basso; l'unica cosa che conta è che
ogni osso abbia il suo nome (upperarm, lowerarm, hand, dita) e che le due mani condividano la stessa texture, specchiata.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import colleghi as C  # noqa: E402
import bpy, bmesh  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.kdtree import KDTree  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

FOTO = C.FOTO
CORPO = dict(gender=1.0, age=0.55, weight=0.5, muscle=0.62, height=0.53, proportions=0.65)
DETTAGLI = {"fingers-length-incr": 0.75, "fingers-diameter-decr": 0.25, "scale-decr": 0.75}
PELLE = "young_caucasian_male"
DITA = ("thumb", "index", "middle", "ring", "pinky")
LATO = 1024
RITAGLIO = {"l": (1156, 1630, 416), "r": (731, 1630, 416)}  # quadrato delle mani nella texture originale: x, y dall'alto, lato
sr = np.random.default_rng(112)


def sfoca(a, r):
    """Sfocatura morbida (tre medie mobili), con i bordi ripetuti."""
    r = int(max(1, r))
    for _ in range(3):
        for asse in (0, 1):
            b = np.concatenate([np.repeat(np.take(a, [0], asse), r, asse), a, np.repeat(np.take(a, [-1], asse), r + 1, asse)], asse)
            s = np.cumsum(b, axis=asse, dtype=np.float64)
            n = a.shape[asse]
            i = np.arange(n)
            a = ((np.take(s, i + 2 * r, asse) - np.take(s, i, asse)) / (2 * r)).astype(np.float32)
    return a


def rumore(lato, r):
    a = sfoca(sr.random((lato, lato), np.float32), r)
    return (a - a.mean()) / a.std()


def normali(h, forza):
    """Da altezza a normal map (asse verde verso l'alto, righe dal basso)."""
    gy, gx = np.gradient(h)
    n = np.stack([-gx * forza, -gy * forza, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    o = np.ones((*h.shape, 4), np.float32)
    o[..., :3] = n * 0.5 + 0.5
    return o


# ------------------------------------------------------------------ corpo e scheletro
def corpo():
    m = C.TargetService.get_default_macro_info_dict()
    m.update(CORPO)
    m["race"] = dict(asian=0.0, caucasian=1.0, african=0.0)
    h = C.HumanService.create_human(macro_detail_dict=m)
    for s in "lr":  # le mani di partenza hanno dita corte e tozze: si vedono da vicino tutta la notte
        for n, v in DETTAGLI.items():
            C.TargetService.load_target(h, C.TargetService.target_full_path(f"{s}-hand-{n}"), weight=v)
    C.TargetService.bake_targets(h)
    rig = C.HumanService.add_builtin_rig(h, "game_engine")
    rig.name = "Braccia"
    for x in list(h.modifiers):
        if x.type != "ARMATURE":
            h.modifiers.remove(x)
    return rig, h


def lungo(p, a, b):
    d = b - a
    return (p - a).dot(d) / d.length_squared


# ------------------------------------------------------------------ mani
def mani(rig, h):
    """Tiene la pelle dal polso in giù (e quattro dita di avambraccio), più fitta, con le UV portate sulla texture comune."""
    b = bmesh.new()
    b.from_mesh(h.data)
    d, g = b.verts.layers.deform.active, {v.name: v.index for v in h.vertex_groups}
    ossa = rig.data.bones
    via = []
    for v in b.verts:
        s = "l" if v.co.x > 0 else "r"
        w = sum(v[d].get(g[f"{n}_{s}"], 0) for n in ["hand"] + [f"{q}_0{i}" for q in DITA for i in (1, 2, 3)])
        k = lungo(v.co, ossa["lowerarm_" + s].head_local, ossa["hand_" + s].head_local)
        if g["body"] not in v[d] or (w < 0.5 and not (k > 0.55 and v[d].get(g["lowerarm_" + s], 0) > 0.4)):
            via.append(v)
    bmesh.ops.delete(b, geom=via, context="VERTS")
    uv = b.loops.layers.uv.active
    noti, fuori = [], []
    for f in b.faces:
        s = "l" if f.calc_center_median().x > 0 else "r"
        x0, y0, l = RITAGLIO[s]
        for e in f.loops:
            u, w = e[uv].uv.x * 2048, (1 - e[uv].uv.y) * 2048
            dentro = x0 <= u <= x0 + l and y0 <= w <= y0 + l
            if not dentro:
                fuori.append(e)
                continue
            e[uv].uv = ((u - x0) / l, 1 - (w - y0) / l)
            if s == "r":
                e[uv].uv.x = 1 - e[uv].uv.x
            noti.append((e.vert.co.copy(), e[uv].uv.copy()))
    kd = KDTree(len(noti))
    for i, (c, _) in enumerate(noti):
        kd.insert(c, i)
    kd.balance()
    for e in fuori:  # avambraccio: sta in un'altra parte della texture, e qui lo copre la manica
        e[uv].uv = noti[kd.find(e.vert.co)[1]][1]
    b.to_mesh(h.data)
    b.free()
    for x in [x for x in h.vertex_groups if x.name not in ossa]:
        h.vertex_groups.remove(x)
    s = h.modifiers.new("fitto", "SUBSURF")
    s.levels = 1
    while h.modifiers[0].type != "SUBSURF":
        with bpy.context.temp_override(object=h):
            bpy.ops.object.modifier_move_up(modifier="fitto")
    bpy.context.view_layer.objects.active = h
    bpy.ops.object.modifier_apply(modifier="fitto")
    return h


def pelle_mani(rig, h):
    """Dalla pelle CC0: ritaglio, ingrandimento, poi quello che a questa distanza manca: pori, pieghe sulle nocche, unghie, vene."""
    cart = os.path.join(C.ASSET, "skins", PELLE)
    im = bpy.data.images.load(os.path.join(cart, [f for f in os.listdir(cart) if f.endswith(".png")][0]))
    a = np.empty(2048 * 2048 * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(2048, 2048, 4)[::-1]
    x0, y0, l = RITAGLIO["l"]
    q = np.linspace(0, l - 1.001, LATO)
    i, k = np.floor(q).astype(int), (q % 1).astype(np.float32)
    p = a[y0:y0 + l + 1, x0:x0 + l + 1, :3]
    r = p[i] * (1 - k)[:, None, None] + p[i + 1] * k[:, None, None]
    r = r[:, i] * (1 - k)[None, :, None] + r[:, i + 1] * k[None, :, None]
    r = r[::-1].copy()  # righe dal basso
    # posizione nello spazio di ogni punto della texture: serve a disegnare le pieghe dove stanno le giunture
    pos, nor = np.zeros((LATO, LATO, 3), np.float32), np.zeros((LATO, LATO, 3), np.float32)
    ok = np.zeros((LATO, LATO), bool)
    me = h.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    for t in me.loop_triangles:
        v = [me.vertices[x] for x in t.vertices]
        if v[0].co.x < 0:
            continue
        u = np.array([uv[x].uv[:] for x in t.loops]) * LATO
        lo, hi = np.floor(u.min(0)).astype(int), np.ceil(u.max(0)).astype(int) + 1
        lo, hi = np.clip(lo, 0, LATO), np.clip(hi, 0, LATO)
        if (hi <= lo).any():
            continue
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
        e1, e2 = u[1] - u[0], u[2] - u[0]
        det = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(det) < 1e-9:
            continue
        dx, dy = gx - u[0][0], gy - u[0][1]
        b1, b2 = (dx * e2[1] - dy * e2[0]) / det, (e1[0] * dy - e1[1] * dx) / det
        m = (b1 > -0.06) & (b2 > -0.06) & (b1 + b2 < 1.06)
        pt = sum(np.array(w.co)[None, None] * c[..., None] for w, c in zip(v, (1 - b1 - b2, b1, b2)))
        nt = sum(np.array(w.normal)[None, None] * c[..., None] for w, c in zip(v, (1 - b1 - b2, b1, b2)))
        sy, sx = np.nonzero(m)
        pos[sy + lo[1], sx + lo[0]], nor[sy + lo[1], sx + lo[0]], ok[sy + lo[1], sx + lo[0]] = pt[m], nt[m], True
    att = C.Attore(rig)
    dorso = -np.array(att.N0["l"])
    alt = np.zeros((LATO, LATO), np.float32)
    ombra = np.zeros_like(alt)
    rosso = np.zeros_like(alt)
    su = np.clip((nor @ dorso) * 1.6 - 0.1, 0, 1)
    sotto = np.clip((nor @ -dorso) * 1.6 - 0.1, 0, 1)
    ossa = rig.data.bones
    onda = rumore(LATO, 6) * 0.0006
    for n in DITA:
        for j in (1, 2, 3):
            o = ossa[f"{n}_0{j}_l"]
            c, d = np.array(o.head_local), np.array((o.tail_local - o.head_local).normalized())
            v = pos - c
            t = v @ d
            dist = np.linalg.norm(v - t[..., None] * d, axis=-1)
            qui = ok & (dist < (0.016 if j > 1 else 0.013))
            for k, z in enumerate((-0.0034, -0.0014, 0.0005, 0.0026)):  # pieghe sul dorso della nocca
                w = np.exp(-(((t + onda - z) / 0.00042) ** 2)) * qui * su * (0.9 - 0.2 * (k % 2)) * (1.0 if j > 1 else 0.35)
                alt -= w * 1.0
                ombra += w * 0.10
            for z in ((0.0008, -0.0012) if j == 2 else (0.0006,)):  # solchi sotto le giunture
                w = np.exp(-(((t + onda * 0.6 - z) / 0.00055) ** 2)) * qui * sotto * (1.0 if j > 1 else 0.6)
                alt -= w * 1.5
                ombra += w * 0.20
            rosso += np.exp(-((t / 0.006) ** 2)) * qui * su * 0.10
    lum = r @ np.array([0.3, 0.59, 0.11], np.float32)
    fine = lum - sfoca(lum, 14)
    pori = np.minimum(0, rumore(LATO, 1)) * 0.10 + rumore(LATO, 3) * 0.05
    alt = alt * 0.75 + fine * 9 + pori
    macchie = rumore(LATO, 40) * 0.012 + rumore(LATO, 12) * 0.008
    tono = r * np.array([0.93, 0.90, 0.88], np.float32) * (1 + (fine * 0.9 + macchie + pori * 0.10)[..., None])
    tono *= (1 - np.clip(ombra, 0, 0.5) * 0.9)[..., None]
    tono[..., 1] *= 1 - np.clip(rosso, 0, 0.2) * 0.6
    tono[..., 2] *= 1 - np.clip(rosso, 0, 0.2) * 0.7
    f = np.ones((LATO, LATO, 4), np.float32)
    f[..., :3] = np.clip(tono, 0, 1)
    return C.scrivi("mani_pelle", f), C.scrivi("mani_nor", normali(sfoca(alt, 1), 1.1), True)


# ------------------------------------------------------------------ maniche
GIRO, TRATTI = 36, 76


def manica(rig, h, s, albero):
    """Un tubo di pile attorno al braccio: più largo del braccio, con le pieghe al gomito e raccolto sul polsino."""
    o = rig.data.bones
    A, G, P = (o[f"{n}_{s}"].head_local for n in ("upperarm", "lowerarm", "hand"))
    A = A.lerp(G, -0.30)  # oltre la spalla: sporgendosi non si deve vedere dove finisce
    l1, l2 = (G - A).length, (P - G).length
    fine = P - (P - G).normalized() * 0.004
    centro, dir_ = [], []
    for i in range(TRATTI + 1):
        t = i / TRATTI * (l1 + l2)
        curva = 0.045
        if t < l1 - curva:
            c = A.lerp(G, t / l1)
        elif t > l1 + curva:
            c = G.lerp(fine, (t - l1) / l2)
        else:
            k = (t - l1 + curva) / (2 * curva)
            p, q = A.lerp(G, 1 - curva / l1), G.lerp(fine, curva / l2)
            c = p.lerp(G, k).lerp(G.lerp(q, k), k)
        centro.append(c)
    for i in range(TRATTI + 1):
        dir_.append((centro[min(TRATTI, i + 1)] - centro[max(0, i - 1)]).normalized())
    rif = Vector((0, 0, 1))
    raggi = np.zeros((TRATTI + 1, GIRO), np.float32)
    assi = []
    for i in range(TRATTI + 1):
        z = dir_[i]
        x = (rif - z * rif.dot(z)).normalized()
        y = z.cross(x)
        assi.append((x, y))
        for j in range(GIRO):
            a = math.tau * j / GIRO
            v = x * math.cos(a) + y * math.sin(a)
            c = albero.ray_cast(centro[i] + v * 0.12, -v, 0.12)
            raggi[i, j] = min(0.062, (c[0] - centro[i]).length) if c[0] else 0.05
    for _ in range(6):  # ammorbidisce, il pile non segue ogni muscolo
        raggi = 0.5 * raggi + 0.25 * (np.roll(raggi, 1, 1) + np.roll(raggi, -1, 1))
        raggi[1:-1] = 0.5 * raggi[1:-1] + 0.25 * (raggi[:-2] + raggi[2:])
    b = bmesh.new()
    uvl, dl = b.loops.layers.uv.new("UVMap"), b.verts.layers.deform.verify()
    gr = {n: k for k, n in enumerate(("upperarm_" + s, "lowerarm_" + s))}
    righe = []
    seme = 0.0 if s == "l" else 1.7
    for i in range(TRATTI + 1):
        t = i / TRATTI * (l1 + l2)
        dal_gomito, dal_polso = t - l1, l1 + l2 - t
        polsino = 1 - min(1, max(0, (dal_polso - 0.034) / 0.012))
        sbuffo = math.exp(-((dal_polso - 0.060) / 0.022) ** 2)
        riga = []
        for j in range(GIRO):
            a = math.tau * j / GIRO
            molle = 0.0085 + 0.004 * math.exp(-(dal_gomito / 0.07) ** 2) + sbuffo * 0.0075
            grinze = (0.0034 * math.sin(t * 170 + 2.2 * math.sin(a * 2 + seme) + seme) * math.exp(-(dal_gomito / 0.075) ** 2)
                      + 0.0026 * math.sin(t * 210 + 1.7 * math.sin(a + 1 + seme)) * sbuffo
                      + 0.0016 * math.sin(t * 74 + a * 3 + seme) + 0.0011 * math.sin(t * 121 - a * 2 + 1.3))
            r = raggi[i, j] + (0.0042 if polsino > 0.5 else 0) + (molle + grinze) * (1 - polsino)
            if polsino > 0.5:
                r += 0.0005 * math.cos(a * GIRO / 2)
            r *= math.sqrt(max(0.0004, 1 - max(0, 1 - i / 9) ** 2))  # la spalla si chiude tonda
            v = b.verts.new(centro[i] + (assi[i][0] * math.cos(a) + assi[i][1] * math.sin(a)) * r)
            k = min(1, max(0, dal_gomito / 0.07 + 0.5))
            k = k * k * (3 - 2 * k)
            if k < 1:
                v[dl][gr["upperarm_" + s]] = 1 - k
            if k > 0:
                v[dl][gr["lowerarm_" + s]] = k
            riga.append(v)
        righe.append(riga)
    ultimo = []  # il bordo del polsino gira verso l'interno
    for j, v in enumerate(righe[-1]):
        w = b.verts.new(centro[-1] + (v.co - centro[-1]) * 0.86 - dir_[-1] * 0.006)
        w[dl][gr["lowerarm_" + s]] = 1
        ultimo.append(w)
    righe.append(ultimo)
    for i in range(len(righe) - 1):
        for j in range(GIRO):
            q = (j + 1) % GIRO
            f = b.faces.new((righe[i][j], righe[i][q], righe[i + 1][q], righe[i + 1][j]))
            f.smooth = True
            for e, (uu, vv) in zip(f.loops, ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))):
                e[uvl].uv = (uu / GIRO, min(vv, TRATTI) / TRATTI)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    me = bpy.data.meshes.new("manica_" + s)
    b.to_mesh(me)
    b.free()
    ob = bpy.data.objects.new("manica_" + s, me)
    bpy.context.collection.objects.link(ob)
    for n in gr:
        ob.vertex_groups.new(name=n)
    ob.modifiers.new("Armature", "ARMATURE").object = rig
    # un primo tratto rivolto all'interno si vedrebbe rovesciato
    c, n = me.polygons[GIRO * 10].center, me.polygons[GIRO * 10].normal
    if (c - centro[10]).dot(n) < 0:
        me.flip_normals()
    return ob


def stoffa():
    """Pile blu notte, polsino a coste, filetto arancione e fascia rifrangente. u = giro del braccio, v = dalla spalla al polso."""
    n = 512
    v, u = np.mgrid[0:n, 0:n] / n
    pelo = rumore(n, 1) * 0.09 + rumore(n, 2) * 0.05 + rumore(n, 24) * 0.03
    base = np.ones((n, n, 3), np.float32) * C.srgb((0.017, 0.024, 0.043)).astype(np.float32)
    base *= (1 + pelo)[..., None]
    alt = rumore(n, 1) * 0.5 + rumore(n, 2) * 0.4
    L = 0.262 * 1.30 + 0.261  # metri, più o meno: solo per piazzare i dettagli
    m = (1 - v) * L
    poli = m < 0.036
    coste = np.cos(u * math.tau * 44)
    base[poli] = (C.srgb((0.011, 0.015, 0.027)).astype(np.float32) * (1 + 0.35 * coste + pelo * 0.5)[..., None])[poli]
    alt = np.where(poli, coste * 3.2, alt)
    fascia = (m > 0.098) & (m < 0.122)
    griglia = 0.5 + 0.5 * np.cos(u * math.tau * 60 + m * 1700) * np.cos(u * math.tau * 60 - m * 1700)
    base[fascia] = (np.array([0.60, 0.62, 0.62], np.float32) * (0.82 + 0.18 * griglia + pelo * 0.12)[..., None])[fascia]
    alt = np.where(fascia, griglia * 0.8, alt)
    for z in (0.0955, 0.1245):
        fil = np.abs(m - z) < 0.0024
        base[fil] = (C.srgb((0.72, 0.20, 0.03)).astype(np.float32) * (1 + pelo * 0.6)[..., None])[fil]
        alt = np.where(fil, 2.0 + 0.6 * np.cos(u * math.tau * 130), alt)
    f = np.ones((n, n, 4), np.float32)
    f[..., :3] = np.clip(base, 0, 1)
    return C.scrivi("mani_stoffa", f), C.scrivi("mani_stoffa_nor", normali(alt, 0.35), True)


# ------------------------------------------------------------------ uscita
def esporta(rig, pezzi):
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    e = rig.data.edit_bones
    tieni = {f"{n}_{s}" for s in "lr" for n in ["upperarm", "lowerarm", "hand"] + [f"{d}_0{i}" for d in DITA for i in (1, 2, 3)]}
    for b in [b for b in e if b.name not in tieni]:
        e.remove(b)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    for o in pezzi:
        o.select_set(True)
        for g in [g for g in o.vertex_groups if g.name not in tieni]:
            o.vertex_groups.remove(g)
    bpy.context.view_layer.objects.active = pezzi[0]
    bpy.ops.object.join()
    pezzi[0].name = pezzi[0].data.name = "Mani"
    print("vertici", len(pezzi[0].data.vertices), "facce", len(pezzi[0].data.polygons))
    rig.select_set(True)
    bpy.ops.export_scene.gltf(filepath=C.USCITA, export_format="GLB", export_yup=True, use_selection=True, export_image_format="WEBP", export_image_quality=88, export_animations=False,
                              export_skins=True, export_morph=False, export_tangents=False, export_def_bones=False)
    print("scritto", C.USCITA, round(os.path.getsize(C.USCITA) / 1e3), "KB")


def anteprima(rig):
    """Le mani sulla tastiera viste dagli occhi di chi gioca: serve a giudicare la forma, non la luce."""
    a = C.Attore(rig)
    a.prima = {}
    bpy.context.view_layer.objects.active = rig
    occhio = Vector((0, -0.10, 1.68))
    for s, k in (("l", 1), ("r", -1)):
        a.braccio(s, (0.115 * k, -0.42, 1.16), (0.42 * k, 0.05, 1.05), (-0.10 * k, -1, 0.05), (0.12 * k, -0.1, -1))
        a.dita(s, [20, 24, 22, 18] if k > 0 else [6, 30, 34, 30], 12, 3)
    for b in rig.pose.bones:
        b.rotation_mode = "QUATERNION"
    a.scrivi(1)
    sc = bpy.context.scene
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    cam.location = occhio + Vector((0, -0.05, -0.14))
    cam.rotation_euler = (Vector((0, -0.50, 1.15)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 34
    sc.camera = cam
    for p, e, col, dim in (((-0.6, -0.9, 2.0), 14, (1, 0.8, 0.6), 0.3), ((0.4, -1.4, 1.6), 10, (0.6, 0.75, 1), 0.8)):
        l = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
        l.data.energy, l.data.color, l.data.size, l.location = e, col, dim, p
        l.rotation_euler = (Vector((0, -0.4, 1.15)) - l.location).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(l)
    bpy.ops.mesh.primitive_plane_add(size=2, location=(0, -0.6, 1.105))
    bpy.context.object.data.materials.append(C.materiale("piano", colore=(0.16, 0.11, 0.07), ruv=0.5))
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.055, 0.065, 1)
    sc.world = w
    sc.render.engine, sc.cycles.samples = "CYCLES", 48
    sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = 1280, 800, FOTO
    sc.view_settings.view_transform = "AgX"
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    rig, h = corpo()
    bm = bmesh.new()
    bm.from_mesh(h.data)
    d, body = bm.verts.layers.deform.active, h.vertex_groups["body"].index
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if body not in v[d]], context="VERTS")
    albero = BVHTree.FromBMesh(bm)
    mani(rig, h)
    C.vesti_di(h, C.materiale("pelle", pelle_mani(rig, h)[0], ruv=0.5, nor=bpy.data.images["mani_nor"], forza=0.8))
    col, nor = stoffa()
    ms = C.materiale("stoffa", col, ruv=0.92, nor=nor, forza=0.8)
    pezzi = [h]
    for s in "lr":
        o = manica(rig, h, s, albero)
        C.vesti_di(o, ms)
        pezzi.append(o)
    if FOTO:
        anteprima(rig)
        for b in rig.pose.bones:
            b.rotation_quaternion = (1, 0, 0, 0)
        rig.animation_data_clear()
        bpy.context.view_layer.update()
    esporta(rig, pezzi)
