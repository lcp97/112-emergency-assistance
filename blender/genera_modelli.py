"""Genera i modelli della sala operativa ed esporta un GLB per oggetto.

Uso:  Blender -b --factory-startup -P blender/genera_modelli.py [-- nome1 nome2 ...]

Convenzioni: 1 unità = 1 metro, il fronte degli oggetti guarda verso -Y in Blender
(cioè +Z in glTF e Three.js, verso l'operatore seduto). Nei GLB ci sono geometria, UV in scala
reale e nomi dei materiali: le texture PBR le assegna il gioco (src/mondo/materiali.ts),
così ogni texture sta nella repo una volta sola.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

QUI = os.path.dirname(os.path.abspath(__file__))
USCITA = os.path.join(QUI, "..", "assets", "modelli")

MATERIALI = json.load(open(os.path.join(QUI, "..", "src", "mondo", "materiali.json")))  # la stessa tabella che usa il gioco


def lineare(esa):
    v = [int(esa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


def mat(nome):
    m = bpy.data.materials.get(nome)
    if not m:
        m = bpy.data.materials.new(nome)
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (*lineare(MATERIALI[nome].get("medio", MATERIALI[nome]["c"])), 1)
        b.inputs["Roughness"].default_value = MATERIALI[nome]["r"]
    return m


def pulisci():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def collega(me, nome, materiale):
    o = bpy.data.objects.new(nome, me)
    bpy.context.scene.collection.objects.link(o)
    if materiale:
        o.data.materials.append(mat(materiale))
    return o


def applica(o):
    """Applica trasformazione e modificatori."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    o.modifiers.clear()
    if o.type != "MESH":
        n = collega(me, o.name, None)
        bpy.data.objects.remove(o)
        o = n
    else:
        o.data = me
    o.matrix_world = Matrix()
    return o


def liscia(o, angolo=35):
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(angolo))


def uv_cubo(o, scala=1.0):
    """Proiezione cubica in metri: densità di texture uguale su tutti gli oggetti."""
    me = o.data
    uv = me.uv_layers.active or me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        n = p.normal
        a = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            u, v = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[a]
            uv.data[li].uv = (u * scala, v * scala)


def box(nome, dim, pos, materiale, smusso=0.003, seg=3, rot=(0, 0, 0)):
    me = bpy.data.meshes.new(nome)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=dim, verts=bm.verts)
    if smusso > 0:
        s = min(smusso, min(dim) * 0.49)
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=s, segments=seg, profile=0.5, affect="EDGES")
    bm.to_mesh(me)
    bm.free()
    o = collega(me, nome, materiale)
    o.rotation_euler = rot
    o.location = pos
    o = applica(o)
    liscia(o)
    return o


def cil(nome, r, h, pos, materiale, rot=(0, 0, 0), r2=None, lati=40, smusso=0.002):
    me = bpy.data.meshes.new(nome)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=lati, radius1=r, radius2=r if r2 is None else r2, depth=h)
    if smusso > 0:
        bordi = [e for e in bm.edges if any(len(f.verts) > 4 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=bordi, offset=min(smusso, h * 0.4), segments=3, profile=0.5, affect="EDGES")
    bm.to_mesh(me)
    bm.free()
    o = collega(me, nome, materiale)
    o.rotation_euler = rot
    o.location = pos
    o = applica(o)
    liscia(o)
    return o


def sfera(nome, r, pos, materiale, scala=(1, 1, 1)):
    me = bpy.data.meshes.new(nome)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=r)
    bm.to_mesh(me)
    bm.free()
    o = collega(me, nome, materiale)
    o.scale = scala
    o.location = pos
    o = applica(o)
    liscia(o, 80)
    return o


def tubo(nome, punti, r, materiale, ciclico=False, morbido=True, ris=8, tondo=None):
    c = bpy.data.curves.new(nome, "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = r
    c.bevel_resolution = tondo if tondo is not None else (1 if r < 0.003 else 2 if r < 0.009 else 3)
    c.resolution_u = ris
    c.use_fill_caps = True
    s = c.splines.new("BEZIER" if morbido else "POLY")
    if morbido:
        s.bezier_points.add(len(punti) - 1)
        for bp, p in zip(s.bezier_points, punti):
            bp.co = p
            bp.handle_left_type = bp.handle_right_type = "AUTO"
    else:
        s.points.add(len(punti) - 1)
        for sp, p in zip(s.points, punti):
            sp.co = (*p, 1)
    s.use_cyclic_u = ciclico
    o = bpy.data.objects.new(nome, c)
    bpy.context.scene.collection.objects.link(o)
    o = applica(o)
    o.data.materials.clear()
    o.data.materials.append(mat(materiale))
    liscia(o, 60)
    return o


def estruso(nome, profilo, largh, materiale, smusso=0.004, pos=(0, 0, 0)):
    """Profilo nel piano YZ estruso lungo X (centrato)."""
    me = bpy.data.meshes.new(nome)
    bm = bmesh.new()
    vs = [bm.verts.new((-largh / 2, y, z)) for y, z in profilo]
    f = bm.faces.new(vs)
    e = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(largh, 0, 0), verts=[v for v in e["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if smusso:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=smusso, segments=3, profile=0.5, affect="EDGES")
    bm.to_mesh(me)
    bm.free()
    o = collega(me, nome, materiale)
    o.location = pos
    o = applica(o)
    liscia(o)
    return o


def quad(nome, w, h, centro, materiale, incl=0.0):
    """Rettangolo verticale che guarda -Y, UV 0..1. incl = inclinazione all'indietro in radianti."""
    me = bpy.data.meshes.new(nome)
    R = Matrix.Rotation(-incl, 4, "X")
    v = [Vector(p) for p in ((-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2))]
    me.from_pydata([R @ p + Vector(centro) for p in v], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name="UVMap")
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = c
    o = collega(me, nome, materiale)
    o["uv_ok"] = 1
    return o


def unisci(nome, oggetti):
    for o in oggetti:
        if "uv_ok" not in o:
            uv_cubo(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in oggetti:
        o.select_set(True)
    bpy.context.view_layer.objects.active = oggetti[0]
    if len(oggetti) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = nome
    return o


def origine(o, p):
    o.data.transform(Matrix.Translation(-Vector(p)))
    o.location = p


def esporta(nome):
    for o in bpy.data.objects:
        if o.type == "MESH" and "uv_ok" not in o and not o.data.uv_layers:
            uv_cubo(o)
    os.makedirs(USCITA, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(USCITA, nome + ".glb"), export_format="GLB", export_yup=True,
                              export_apply=True, export_cameras=False, export_lights=False, export_animations=False)
    print("ESPORTATO", nome, sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH"), "facce")


# ---------------------------------------------------------------- oggetti

# Disposizione italiana: (scritta, larghezza in tasti). Le righe vanno dal fondo verso l'operatore.
TASTI = [
    [("Esc", 1.0)] + [(f"F{n}", 1.0) for n in range(1, 13)] + [("Canc", 2.0)],
    [(c, 1.0) for c in "\\1234567890'ì"] + [("⌫", 2.0)],
    [("Tab", 1.5)] + [(c, 1.0) for c in "QWERTYUIOPè+"] + [("↵", 1.5)],
    [("Maiusc", 1.75)] + [(c, 1.0) for c in "ASDFGHJKLòàù"] + [("", 1.25)],
    [("⇧", 1.25)] + [(c, 1.0) for c in "<ZXCVBNM,.-"] + [("⇧", 2.75)],
    [("Ctrl", 1.25), ("Fn", 1.0), ("◆", 1.0), ("Alt", 1.0), ("", 5.75), ("AltGr", 1.0), ("Ctrl", 1.0), ("←", 1.0), ("↕", 1.0), ("→", 1.0)],
]
TASTIERINO = [["Ins", "Fine", "Pag↑", "Pag↓"], ["Num", "/", "*", "-"], ["7", "8", "9", "+"], ["4", "5", "6", "+"], ["1", "2", "3", "↵"], ["0", "0", ".", "↵"]]
LEGENDE = sorted({t for r in TASTI for t, _ in r if t} | {t for r in TASTIERINO for t in r} | {"↑", "↓"})
CELLE = 10  # la tavola delle scritte ha CELLE x CELLE caselle, disegnate dal gioco


def prisma(nome, contorno, z0, z1, materiale, smusso=0.0015):
    """Contorno XY estruso in verticale: per scocche squadrate con angoli tagliati."""
    me = bpy.data.meshes.new(nome)
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new((x, y, z0)) for x, y in contorno])
    e = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, z1 - z0), verts=[v for v in e["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if smusso:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=smusso, segments=2, profile=0.5, affect="EDGES")
    bm.to_mesh(me)
    bm.free()
    o = applica(collega(me, nome, materiale))
    liscia(o)
    return o


def portatile():
    """Portatile da gioco da 16 pollici, senza marchi, con mouse e alimentatore.

    Pezzi: Portatile (scocca), Rgb (parti luminose), Legende (scritte dei tasti), Schermo.
    """
    w, d, h = 0.372, 0.275, 0.024
    x1, y0, y1 = w / 2, -d / 2, d / 2
    p, luce = [], []
    sagoma = [(-x1, y0 + 0.010), (-x1 + 0.010, y0), (x1 - 0.010, y0), (x1, y0 + 0.010), (x1, y1 - 0.034), (x1 - 0.022, y1), (-x1 + 0.022, y1), (-x1, y1 - 0.034)]
    p.append(prisma("fondo", [(x * 0.985, y * 0.985) for x, y in sagoma], 0.003, 0.012, "scocca"))
    p.append(prisma("scocca", sagoma, 0.0105, h, "scocca", 0.0022))
    for x in (-0.15, 0.15):
        for y in (-0.11, 0.09):
            p.append(box("piedino", (0.035, 0.010, 0.004), (x, y, 0.002), "gomma", 0.001, 1))
    # striscia luminosa: davanti e lungo i fianchi, sotto il bordo della scocca
    luce.append(box("s", (w - 0.028, 0.0016, 0.0022), (0, y0 - 0.0002, 0.0135), "rgb", 0))
    for x in (-1, 1):
        luce.append(box("s", (0.0016, 0.150, 0.0022), (x * (x1 + 0.0002), y0 + 0.088, 0.0135), "rgb", 0))
    # fianchi: griglie verso il fondo, prese a sinistra e a destra
    for x in (-1, 1):
        p.append(box("bocca", (0.002, 0.056, 0.0085), (x * (x1 - 0.0008), 0.064, 0.0180), "gomma", 0.0005, 1))
        for k in range(12):
            p.append(box("aletta", (0.0024, 0.0012, 0.0085), (x * (x1 - 0.0006), 0.0382 + k * 0.0047, 0.0180), "metallo_nero", 0))
        for k, (l, a) in enumerate(((0.013, 0.0055), (0.013, 0.0055), (0.009, 0.0035))):
            p.append(box("presa", (0.003, l, a), (x * (x1 - 0.0007), 0.016 - k * 0.021, 0.0185), "gomma", 0.0008, 1))
    # retro: due bocche con alette e una presa al centro
    for x in (-0.098, 0.098):
        p.append(box("bocca", (0.120, 0.002, 0.011), (x, y1 - 0.0008, 0.0175), "gomma", 0.0005, 1))
        for k in range(24):
            p.append(box("aletta", (0.0014, 0.0026, 0.011), (x - 0.0575 + k * 0.005, y1 - 0.0006, 0.0175), "metallo_nero", 0))
    # ripiano dietro la cerniera, con feritoie oblique
    for k in range(30):
        x = -0.145 + k * 0.010
        p.append(box("feritoia", (0.0050, 0.017, 0.0008), (x, 0.1215, h + 0.0001), "gomma", 0, rot=(0, 0, -0.35)))
    # tastiera
    u, alto, sx, top = 0.0178, 0.0178, -0.1705, 0.0795
    fondo_y = top - 0.0125 - 5 * alto
    p.append(box("incavo", (0.349, top - fondo_y + 0.005, 0.0012), (0.0005, (top + fondo_y) / 2, h), "gomma", 0.0005, 1))
    luce.append(box("sotto", (0.345, top - fondo_y + 0.001, 0.0006), (0.0005, (top + fondo_y) / 2, h + 0.0006), "rgb", 0))
    scritte = []

    def tasto(t, x, y, lx, ly):
        """x, y: angolo in alto a sinistra."""
        c = (x + lx / 2, y - ly / 2)
        p.append(box("k", (lx - 0.0024, ly - 0.0024, 0.0032), (*c, h + 0.0022), "tasto", 0.0007, 1))
        if t:
            scritte.append((t, c[0], c[1], min(ly, 0.0150) * 0.5))
    y = top
    for r, riga in enumerate(TASTI):
        a, x = (0.0125 if r == 0 else alto), sx
        for t, n in riga:
            if t == "↕":
                tasto("↑", x, y, u, a / 2 + 0.0006)
                tasto("↓", x, y - a / 2 + 0.0006, u, a / 2 + 0.0006)
            else:
                tasto(t, x, y, n * u, a)
            x += n * u
        x = sx + 15 * u + 0.0035
        for c, t in enumerate(TASTIERINO[r]):
            doppio = (r in (2, 4) and c == 3)
            if (r in (3, 5) and c == 3) or (r == 5 and c == 1):
                continue
            tasto(t, x + c * u, y, u * (2 if r == 5 and c == 0 else 1), a * (2 if doppio else 1))
        y -= a
    # touchpad con bordo sottile
    p.append(box("tp", (0.128, 0.076, 0.0008), (-0.028, -0.0925, h + 0.0002), "gomma", 0.0003, 1))
    p.append(box("tp2", (0.1264, 0.0744, 0.0010), (-0.028, -0.0925, h + 0.0004), "plastica_nera", 0.0003, 1))
    # cerniera arretrata e coperchio sottile
    inc, yc = math.radians(17), 0.0965
    for x in (-0.115, 0.115):
        p.append(cil("cerniera", 0.0062, 0.062, (x, yc, h + 0.0035), "metallo_nero", rot=(0, math.pi / 2, 0), lati=24))
    H = 0.222
    asse = Vector((0, math.sin(inc), math.cos(inc)))
    fuori = Vector((0, math.cos(inc), -math.sin(inc)))
    base = Vector((0, yc - 0.001, h + 0.004))
    cen = base + asse * (H / 2)
    p.append(box("coperchio", (w, 0.0065, H), cen + fuori * 0.0040, "scocca", 0.0022, 2, rot=(-inc, 0, 0)))
    p.append(box("cornice", (w - 0.004, 0.0012, H - 0.004), cen + fuori * 0.0003, "gomma", 0.0004, 1, rot=(-inc, 0, 0)))
    p.append(cil("camera", 0.0016, 0.0006, cen + asse * (H / 2 - 0.0045) - fuori * 0.0005, "metallo", rot=(math.pi / 2 - inc, 0, 0), lati=16, smusso=0))
    for x in (-1, 1):  # nervature oblique sul dorso del coperchio
        p.append(box("nervatura", (0.0035, 0.0016, 0.19), cen + fuori * 0.0074 + Vector((x * 0.075, 0, 0)), "metallo_nero", 0.0005, 1, rot=(-inc, x * 0.28, 0)))
    luce.append(box("riga", (0.090, 0.0012, 0.0016), cen + fuori * 0.0074 - asse * 0.088, "rgb", 0, rot=(-inc, 0, 0)))
    # alimentatore, a sinistra
    ax = -0.246
    p.append(prisma("mattone", [(ax - 0.033, -0.066), (ax - 0.029, -0.070), (ax + 0.029, -0.070), (ax + 0.033, -0.066),
                                (ax + 0.033, 0.066), (ax + 0.029, 0.070), (ax - 0.029, 0.070), (ax - 0.033, 0.066)], 0.0, 0.027, "plastica_nera", 0.003))
    luce.append(box("spia", (0.006, 0.0014, 0.0010), (ax, -0.052, 0.0272), "rgb", 0))
    p.append(tubo("cavo", [(ax + 0.012, 0.069, 0.013), (ax + 0.016, 0.105, 0.005), (-0.200, 0.172, 0.004), (-0.085, 0.178, 0.006), (-0.012, 0.150, 0.014), (-0.008, y1 - 0.001, 0.0165)], 0.0026, "gomma"))
    p.append(cil("spinotto", 0.0046, 0.020, (-0.008, y1 + 0.009, 0.0165), "gomma", rot=(math.pi / 2, 0, 0), lati=20))
    # mouse da gioco
    mx, my = -0.020, -0.212
    o = sfera("m", 0.05, (0, 0, 0.004), "scocca", (0.64, 1.18, 0.70))
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.0025), plane_no=(0, 0, 1), clear_inner=True)
    for lato in (-1, 1):  # fianchi tagliati piatti
        r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(lato * 0.0262, 0, 0), plane_no=(lato, 0, 0.22), clear_outer=True)
        bmesh.ops.contextual_create(bm, geom=[e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    liscia(o, 40)
    o.data.transform(Matrix.Translation((mx, my, 0)))
    p.append(o)
    p.append(box("fessura", (0.0014, 0.050, 0.010), (mx, my - 0.036, 0.0310), "gomma", 0, rot=(0.42, 0, 0)))
    p.append(cil("rotella", 0.0085, 0.0075, (mx, my - 0.034, 0.0300), "gomma", rot=(0, math.pi / 2, 0), lati=24))
    luce.append(cil("anello", 0.0088, 0.0022, (mx, my - 0.034, 0.0300), "rgb", rot=(0, math.pi / 2, 0), lati=24, smusso=0))
    luce.append(cil("filo", 0.0305, 0.0016, (0, 0, 0), "rgb", lati=40, smusso=0))
    luce[-1].data.transform(Matrix.Translation((mx, my, 0.0032)) @ Matrix.Diagonal((0.93, 1.90, 1, 1)))

    unisci("Portatile", p)
    unisci("Rgb", luce)
    # scritte: un quadratino per tasto, con le coordinate della sua casella
    me = bpy.data.meshes.new("Legende")
    vs, fs, uv = [], [], []
    for t, x, y, m in scritte:
        i = LEGENDE.index(t)
        u0, v0 = (i % CELLE) / CELLE, (i // CELLE) / CELLE
        m *= 0.92
        k = len(vs)
        for (sx_, sy_) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            vs.append((x + sx_ * m, y + sy_ * m, h + 0.0040))
            uv.append((u0 + (sx_ + 1) / 2 / CELLE, v0 + (sy_ + 1) / 2 / CELLE))
        fs.append((k, k + 1, k + 2, k + 3))
    me.from_pydata(vs, [], fs)
    lay = me.uv_layers.new(name="UVMap")
    for i, c in enumerate(uv):
        lay.data[i].uv = c
    collega(me, "Legende", "legenda")["uv_ok"] = 1
    quad("Schermo", 0.354, 0.199, cen - fuori * 0.0006 + asse * 0.0035, "schermo", inc)


def _cuffia(cz=0.0):
    p = []
    arco = [(0.078 * math.cos(a), 0, cz + 0.09 * math.sin(a)) for a in [math.radians(x) for x in range(-5, 186, 19)]]
    p.append(tubo("archetto", arco, 0.0042, "metallo_nero"))
    p.append(tubo("imbottitura", arco[3:-3], 0.0095, "pelle_nera"))
    for s in (-1, 1):
        p.append(cil("scocca", 0.031, 0.016, (s * 0.084, 0, cz - 0.022), "plastica_nera", rot=(0, math.pi / 2, 0), smusso=0.005))
        p.append(cil("cuscinetto", 0.034, 0.018, (s * 0.068, 0, cz - 0.022), "pelle_nera", rot=(0, math.pi / 2, 0), smusso=0.008))
    p.append(tubo("asta", [(-0.092, 0, cz - 0.03), (-0.092, -0.05, cz - 0.065), (-0.06, -0.095, cz - 0.085)], 0.0024, "metallo_nero"))
    p.append(sfera("microfono", 0.0085, (-0.052, -0.1, cz - 0.087), "gomma", (1.3, 1, 1)))
    return p


def cuffie():
    p = _cuffia(0.235)
    p.append(cil("base", 0.062, 0.012, (0, 0, 0.006), "metallo", smusso=0.004))
    p.append(cil("stelo", 0.006, 0.29, (0, 0, 0.155), "metallo"))
    p.append(tubo("appoggio", [(-0.03, 0, 0.300), (0, 0, 0.312), (0.03, 0, 0.300)], 0.009, "metallo_nero"))
    p.append(tubo("cavo", [(0.09, 0, 0.19), (0.1, 0.01, 0.09), (0.11, -0.02, 0.006), (0.2, 0.05, 0.005), (0.33, 0.02, 0.005)], 0.002, "gomma"))
    unisci("Cuffie", p)


def tazza():
    me = bpy.data.meshes.new("t")
    prof = [(0.0, 0.0), (0.030, 0.0), (0.036, 0.003), (0.040, 0.012), (0.041, 0.094), (0.0395, 0.096), (0.038, 0.094), (0.037, 0.012), (0.0, 0.008)]
    n, vs, fs = 48, [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        vs += [(r * math.cos(a), r * math.sin(a), z) for r, z in prof]
    m = len(prof)
    for i in range(n):
        for j in range(m - 1):
            fs.append((i * m + j, ((i + 1) % n) * m + j, ((i + 1) % n) * m + j + 1, i * m + j + 1))
    me.from_pydata(vs, [], fs)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    o = collega(me, "t", "ceramica")
    liscia(o, 50)
    man = tubo("manico", [(0.0396, 0, 0.0775), (0.066, 0, 0.074), (0.068, 0, 0.036), (0.0396, 0, 0.0265)], 0.0052, "ceramica")
    unisci("Tazza", [o, man])
    cil("Liquido", 0.0375, 0.001, (0, 0, 0.078), "caffe", smusso=0)
    # fascia stampata: gira attorno alla tazza e lascia libero il manico; il disegno lo fa il gioco (src/mondo/vela.ts)
    r, z0, z1, da, a, k = 0.04135, 0.026, 0.068, math.radians(24), math.radians(336), 56
    me = bpy.data.meshes.new("fascia")
    vs = [(r * math.cos(t), r * math.sin(t), z) for i in range(k + 1) for t in [da + (a - da) * i / k] for z in (z0, z1)]
    me.from_pydata(vs, [], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(k)])
    uv = me.uv_layers.new(name="UVMap")
    for f in me.polygons:
        for li in f.loop_indices:
            v = me.loops[li].vertex_index
            uv.data[li].uv = (v // 2 / k, v % 2)
    b = collega(me, "Bandiere", "bandiere")
    b["uv_ok"] = 1
    liscia(b, 60)


def fischietto():
    """Fischietto da ufficiale di regata, senza pallina, con il cordino arrotolato."""
    z = 0.0105
    p = [cil("camera", 0.0125, 0.017, (0, 0, z + 0.002), "fischietto", rot=(math.radians(90), 0, 0), smusso=0.0015),
         box("becco", (0.034, 0.017, 0.0095), (0.0195, 0, z + 0.0085), "fischietto", 0.0018),
         box("taglio", (0.006, 0.0125, 0.0016), (0.0125, 0, z + 0.0134), "plastica_nera", 0),
         box("bocca", (0.0012, 0.0115, 0.0045), (0.0366, 0, z + 0.0085), "plastica_nera", 0),
         tubo("anello", [(-0.0125 - 0.005 * (1 - math.cos(t)), 0.005 * math.sin(t), z + 0.004) for t in [i * math.tau / 8 for i in range(8)]], 0.0007, "metallo", True)]
    giri = [(-0.021, 0.001, 0.010), (-0.034, 0.012, 0.0022)]
    for i in range(30):
        t = 0.7 + i * 0.52
        r = 0.030 + 0.0045 * math.sin(i * 1.7)
        giri.append((-0.045 + r * math.cos(t), 0.032 + r * 0.8 * math.sin(t), 0.0017 + 0.0016 * (i // 12) + 0.0006 * (i % 2)))
    p.append(tubo("cordino", giri, 0.0015, "divisa", ris=4))
    unisci("Fischietto", p)


def barca():
    """Modellino di barca a vela sul davanzale: scafo, coperta, randa e fiocco gonfi dalla stessa parte, supporto di legno."""
    lungo, n, m = 0.34, 20, 10
    vs, fs = [], []
    for i in range(n + 1):  # sezioni da poppa a prua (+Y)
        t = i / n
        y, larg = (t - 0.5) * lungo, 0.043 * (0.62 + 1.15 * t - 0.2 * t * t) * (1 - t ** 3.2) + 0.0004
        ponte, chiglia = 0.082 + 0.010 * (2 * t - 0.9) ** 2, 0.050 + 0.032 * t ** 4 + 0.010 * (1 - t) ** 3
        for j in range(m + 1):
            a = math.pi * j / m
            vs.append((-larg * math.cos(a), y, ponte - (ponte - chiglia) * math.sin(a) ** 0.8))
    for i in range(n):
        for j in range(m):
            q = i * (m + 1) + j
            fs.append((q, q + 1, q + m + 2, q + m + 1))
    fs.append(tuple(range(m, -1, -1)))
    me = bpy.data.meshes.new("scafo")
    me.from_pydata(vs, [], fs)
    scafo = collega(me, "scafo", "scafo")
    liscia(scafo, 50)
    me = bpy.data.meshes.new("coperta")
    cv = [vs[i * (m + 1) + j] for i in range(n + 1) for j in (0, m)]
    me.from_pydata([(x, y, z - 0.002) for x, y, z in cv], [], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)])
    p = [scafo, collega(me, "coperta", "rovere")]

    def tela(nome, a, b, c, pancia):  # triangolo a (mura), b (scotta), c (penna) con la curva del vento
        k, v, f = 12, [], []
        a, b, c = Vector(a), Vector(b), Vector(c)
        for i in range(k + 1):
            for j in range(k + 1):
                u, w = i / k, j / k
                q = (a.lerp(b, u)).lerp(c, w)
                v.append(q + Vector((pancia * math.sin(math.pi * u ** 0.8) * (1 - w) ** 0.7 * (0.35 + w), 0, 0)))
        for i in range(k):
            for j in range(k):
                q = i * (k + 1) + j
                f.append((q, q + k + 1, q + k + 2, q + 1))
        me = bpy.data.meshes.new(nome)
        me.from_pydata(v, [], f)
        o = collega(me, nome, "vela")
        s = o.modifiers.new("s", "SOLIDIFY")
        s.thickness = 0.0012
        o = applica(o)
        liscia(o, 70)
        return o
    p += [cil("albero", 0.0028, 0.36, (0, 0.035, 0.265), "alluminio", smusso=0), cil("boma", 0.0022, 0.135, (0.012, -0.032, 0.118), "alluminio", rot=(math.radians(90), 0, math.radians(-10)), smusso=0),
          tela("randa", (0.002, 0.030, 0.124), (0.024, -0.096, 0.122), (0.001, 0.030, 0.438), 0.034),
          tela("fiocco", (0.0, 0.158, 0.098), (0.020, 0.045, 0.106), (0.0, 0.042, 0.375), 0.030),
          box("deriva", (0.004, 0.055, 0.034), (0, 0.005, 0.037), "scafo", 0.0015), box("timone", (0.003, 0.018, 0.045), (0, -0.166, 0.062), "rovere", 0.001),
          box("base", (0.075, 0.15, 0.012), (0, 0.005, 0.006), "rovere", 0.003)]
    for y in (-0.045, 0.055):
        p.append(box("sella", (0.050, 0.008, 0.046), (0, y, 0.034), "rovere", 0.002))
    unisci("Barca", p)


def calendario():
    """Calendario da muro 36 x 52 cm; la pagina la disegna il gioco."""
    p = [box("fogli", (0.36, 0.006, 0.52), (0, 0.004, 0), "pagina", 0.001), box("dorso", (0.362, 0.010, 0.018), (0, 0.003, 0.257), "metallo_nero", 0.002), cil("chiodo", 0.004, 0.012, (0, 0.0, 0.272), "metallo", rot=(math.radians(90), 0, 0), smusso=0.001)]
    unisci("Calendario", p)
    # suddiviso perché la luce sta nei vertici
    k, w, h = 8, 0.35, 0.49
    me = bpy.data.meshes.new("pagina")
    me.from_pydata([((i / k - 0.5) * w, -0.0002, (j / k - 0.5) * h - 0.008) for j in range(k + 1) for i in range(k + 1)], [],
                   [(j * (k + 1) + i, j * (k + 1) + i + 1, (j + 1) * (k + 1) + i + 1, (j + 1) * (k + 1) + i) for j in range(k) for i in range(k)])
    uv = me.uv_layers.new(name="UVMap")
    for li, l in enumerate(me.loops):
        uv.data[li].uv = (l.vertex_index % (k + 1) / k, l.vertex_index // (k + 1) / k)
    b = collega(me, "Pagina", "pagina")
    b["uv_ok"] = 1


def main():
    """Un GLB per oggetto in assets/modelli, da guardare o riusare da soli."""
    sys.path.insert(0, QUI)
    sys.dont_write_bytecode = True
    import postazione as P
    tutti = [portatile, cuffie, tazza, fischietto, barca, calendario, P.scrivania, P.monitor, P.centralino, P.telefono, P.tastiera, P.mouse, P.lampada, P.portapenne, P.sedia]
    scelti = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for f in tutti:
        if not scelti or f.__name__ in scelti:
            pulisci()
            f()
            esporta(f.__name__)


if __name__ == "__main__":
    main()
