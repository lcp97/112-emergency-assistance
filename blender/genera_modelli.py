"""Genera i modelli della sala operativa ed esporta un GLB per oggetto.

Uso:  Blender -b --factory-startup -P blender/genera_modelli.py [-- nome1 nome2 ...]

Convenzioni: 1 unità = 1 metro, il fronte degli oggetti guarda verso -Y in Blender
(cioè +Z in glTF e Three.js, verso l'operatore seduto). Nei GLB ci sono geometria, UV in scala
reale e nomi dei materiali: le texture PBR le assegna il gioco (src/mondo/materiali.ts),
così ogni texture sta nella repo una volta sola.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

QUI = os.path.dirname(os.path.abspath(__file__))
USCITA = os.path.join(QUI, "..", "assets", "modelli")

COLORI = {  # colori medi: servono al calcolo dei rimbalzi di luce
    "rovere": (0.45, 0.33, 0.22), "plastica_nera": (0.02, 0.02, 0.022), "plastica_grigia": (0.18, 0.19, 0.2),
    "metallo": (0.5, 0.5, 0.52), "metallo_nero": (0.03, 0.03, 0.035), "tessuto_blu": (0.05, 0.09, 0.16),
    "tessuto_nero": (0.02, 0.02, 0.025), "pelle_nera": (0.02, 0.02, 0.02), "schermo": (0, 0, 0),
    "tasto": (0.08, 0.085, 0.09), "led": (0.8, 0.8, 0.8), "gomma": (0.015, 0.015, 0.015),
    "moquette": (0.07, 0.08, 0.095), "intonaco": (0.55, 0.56, 0.57), "cemento": (0.4, 0.4, 0.4),
    "pannello": (0.07, 0.085, 0.10), "soffitto": (0.62, 0.62, 0.6), "vetro": (0.05, 0.06, 0.07),
    "luce_soffitto": (1, 1, 1), "ceramica": (0.7, 0.68, 0.62), "caffe": (0.05, 0.02, 0.01),
    "foglia": (0.05, 0.13, 0.045), "porta": (0.3, 0.32, 0.34), "pelle_umana": (0.55, 0.36, 0.27), "capelli": (0.03, 0.02, 0.015),
    "divisa": (0.03, 0.06, 0.14), "alta_vis": (0.9, 0.35, 0.02), "alluminio": (0.6, 0.6, 0.62),
    "bandiere": (0.7, 0.68, 0.62), "pagina": (0.7, 0.7, 0.68), "vela": (0.75, 0.74, 0.7), "scafo": (0.45, 0.05, 0.05), "fischietto": (0.9, 0.35, 0.02),
    "scocca": (0.03, 0.031, 0.035), "rgb": (0.02, 0.02, 0.02), "legenda": (0.02, 0.02, 0.02),
}


def mat(nome):
    m = bpy.data.materials.get(nome)
    if not m:
        m = bpy.data.materials.new(nome)
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (*COLORI[nome], 1)
        b.inputs["Roughness"].default_value = 0.6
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


def tubo(nome, punti, r, materiale, ciclico=False, morbido=True, ris=8):
    c = bpy.data.curves.new(nome, "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = r
    c.bevel_resolution = 5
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

def scrivania():
    L, P, H = 2.7, 0.92, 0.74
    p = [box("piano", (L, P, 0.028), (0, 0, H - 0.014), "rovere", 0.004)]
    p.append(box("bordo", (L - 0.02, P - 0.02, 0.012), (0, 0, H - 0.034), "metallo_nero", 0.002))
    for x in (-L / 2 + 0.12, L / 2 - 0.12):
        p.append(box("montante", (0.07, 0.09, H - 0.09), (x, 0.08, (H - 0.09) / 2 + 0.05), "metallo_nero"))
        p.append(box("piede", (0.07, 0.78, 0.035), (x, 0.02, 0.022), "metallo_nero", 0.006))
        p.append(box("mensola", (0.06, 0.74, 0.04), (x, 0.02, H - 0.06), "metallo_nero"))
    p.append(box("traversa", (L - 0.3, 0.05, 0.05), (0, 0.2, H - 0.075), "metallo_nero"))
    p.append(box("canalina", (L - 0.5, 0.14, 0.07), (0, 0.33, H - 0.13), "metallo_nero"))
    # pannello divisorio fonoassorbente sul retro
    p.append(box("divisorio", (L, 0.045, 0.78), (0, P / 2 + 0.03, 0.71), "pannello", 0.012))
    p.append(box("profilo", (L + 0.012, 0.055, 0.014), (0, P / 2 + 0.03, 1.106), "alluminio", 0.003))
    for x in (-0.62, 0.62):  # passacavi
        p.append(cil("passacavo", 0.036, 0.006, (x, 0.36, H + 0.002), "plastica_nera"))
        p.append(cil("foro", 0.026, 0.007, (x, 0.36, H + 0.0025), "gomma"))
    unisci("Scrivania", p)


def monitor():
    # origine: centro della base sul piano; schermo 27" visibile 0.598 x 0.336
    zc, w, h, inc = 0.265, 0.598, 0.336, math.radians(4)
    p = [box("scocca", (w + 0.016, 0.016, h + 0.022), (0, 0.010, zc - 0.002), "plastica_nera", 0.004, rot=(-inc, 0, 0))]
    p.append(box("retro", (0.42, 0.034, 0.23), (0, 0.032, zc), "plastica_nera", 0.014, 4, rot=(-inc, 0, 0)))
    p.append(cil("snodo", 0.032, 0.05, (0, 0.065, zc), "metallo_nero", rot=(math.pi / 2, 0, 0)))
    p.append(box("colonna", (0.055, 0.026, zc + 0.04), (0, 0.092, (zc + 0.04) / 2), "metallo", 0.006))
    p.append(box("base", (0.25, 0.19, 0.010), (0, 0.055, 0.005), "metallo", 0.004))
    p.append(tubo("cavo", [(0.02, 0.05, zc - 0.08), (0.03, 0.12, 0.18), (0.02, 0.19, 0.03), (0.05, 0.27, 0.005)], 0.0032, "gomma"))
    led = box("led", (0.010, 0.002, 0.002), (w / 2 - 0.03, 0.013, zc - h / 2 - 0.0075), "led", 0)
    unisci("Monitor", p)
    unisci("Led", [led])
    quad("Schermo", w, h, (0, 0.0012, zc), "schermo", inc)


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


def cavi():
    """Cavi di lampada e alimentatore, nel sistema della scrivania del giocatore: scendono oltre il bordo destro."""
    unisci("Cavi", [
        tubo("cavo", [(0.972, 0.063, 0.753), (1.02, 0.115, 0.745), (1.13, 0.165, 0.744), (1.27, 0.120, 0.744), (1.346, 0.085, 0.745), (1.360, 0.080, 0.70), (1.362, 0.085, 0.30), (1.33, 0.14, 0.012), (1.10, 0.36, 0.006)], 0.0030, "gomma"),
        tubo("cavo2", [(1.262, 0.365, 0.750), (1.300, 0.375, 0.744), (1.346, 0.368, 0.744), (1.360, 0.366, 0.70), (1.362, 0.360, 0.30), (1.33, 0.37, 0.012), (1.15, 0.40, 0.006)], 0.0028, "gomma"),
    ])


def centralino():
    # console inclinata: 4 linee, 4 tasti funzione, display
    w, d, a, b = 0.40, 0.23, 0.022, 0.085
    inc = math.atan2(b - a, d)
    p = [estruso("corpo", [(-d / 2, 0), (d / 2, 0), (d / 2, b), (-d / 2, a)], w, "plastica_grigia", 0.005)]
    R = Matrix.Rotation(inc, 4, "X")

    def su(u, v, alt=0.0):  # coordinate sul piano inclinato
        q = R @ Vector((u, v, alt))
        return Vector((q.x, q.y, q.z + (a + b) / 2))
    for nome, u, v, dim, m, alt in (("fascia", 0, 0.004, (w - 0.03, d - 0.035, 0.002), "plastica_nera", 0.0005),):
        p.append(box(nome, dim, su(u, v, alt), m, 0.0008, 1, rot=(inc, 0, 0)))
    for i in range(4):  # cornici dei tasti linea
        p.append(box("cornice", (0.078, 0.046, 0.004), su(-0.129 + i * 0.086, -0.004, 0.002), "metallo_nero", 0.0015, rot=(inc, 0, 0)))
    p.append(box("cornice_display", (0.27, 0.052, 0.005), su(-0.035, 0.068, 0.002), "metallo_nero", 0.0015, rot=(inc, 0, 0)))
    for k in range(3):
        for j in range(4):
            p.append(cil("griglia", 0.0022, 0.002, su(0.125 + j * 0.013, 0.055 + k * 0.012, 0.0016), "gomma", rot=(inc, 0, 0), lati=12, smusso=0))
    p.append(tubo("cavo", [(0.1, d / 2, 0.02), (0.12, d / 2 + 0.08, 0.004), (0.2, d / 2 + 0.2, 0.004)], 0.003, "gomma"))
    unisci("Centralino", p)
    for i in range(4):
        c = su(-0.129 + i * 0.086, -0.004, 0.006)
        t = unisci("Linea%d" % (i + 1), [box("t", (0.070, 0.038, 0.009), c, "tasto", 0.003, rot=(inc, 0, 0))])
        origine(t, c)
    for i, n in enumerate(("Rispondi", "Attesa", "Trasferisci", "Chiudi")):
        c = su(-0.129 + i * 0.086, -0.065, 0.005)
        t = unisci("Tasto" + n, [box("t", (0.070, 0.034, 0.010), c, "tasto", 0.003, rot=(inc, 0, 0))])
        origine(t, c)
    q = quad("Display", 0.258, 0.042, (0, 0, 0), "schermo")
    q.data.transform(Matrix.Translation(su(-0.035, 0.068, 0.0052)) @ Matrix.Rotation(inc - math.pi / 2, 4, "X"))


def telefono():
    w, d = 0.19, 0.20
    prof = [(-d / 2, 0), (d / 2, 0), (d / 2, 0.10), (d / 2 - 0.02, 0.105), (-d / 2, 0.028)]
    p = [estruso("corpo", prof, w, "plastica_nera", 0.006)]
    inc = math.atan2(0.105 - 0.028, d - 0.02)
    R = Matrix.Rotation(inc, 4, "X")
    base = Vector((0, -0.01, (0.028 + 0.105) / 2))

    def su(u, v, alt=0.0):
        return base + R @ Vector((u, v, alt))
    for r in range(4):
        for c in range(3):
            p.append(box("k", (0.019, 0.013, 0.005), su(0.005 + c * 0.025, -0.012 - r * 0.0185, 0.0025), "tasto", 0.0015, rot=(inc, 0, 0)))
    for r in range(5):
        p.append(box("f", (0.012, 0.010, 0.004), su(0.083, 0.012 - r * 0.02, 0.002), "plastica_grigia", 0.001, rot=(inc, 0, 0)))
    p.append(box("cornice", (0.105, 0.052, 0.004), su(0.030, 0.052, 0.002), "metallo_nero", 0.001, rot=(inc, 0, 0)))
    for v in (0.062, -0.062):  # culle della cornetta
        p.append(box("culla", (0.05, 0.034, 0.008), su(-0.062, v, 0.002), "plastica_grigia", 0.003, rot=(inc, 0, 0)))
    unisci("Telefono", p)
    # cornetta: impugnatura arcuata e due padiglioni
    g = [tubo("impugnatura", [su(-0.062, 0.066, 0.026), su(-0.062, 0.035, 0.038), su(-0.062, -0.035, 0.038), su(-0.062, -0.066, 0.026)], 0.0135, "plastica_nera")]
    for v in (0.066, -0.066):
        g.append(cil("padiglione", 0.0235, 0.024, su(-0.062, v, 0.018), "plastica_nera", rot=(inc, 0, 0), smusso=0.005))
    o = unisci("Cornetta", g)
    origine(o, su(-0.062, 0, 0.02))
    # cavo a spirale
    A, B = Vector((-0.062, -0.10, 0.035)), Vector((-0.10, 0.06, 0.012))
    M = Vector((-0.17, -0.06, 0.006))
    pts = []
    n = 520
    for i in range(n + 1):
        t = i / n
        c = (1 - t) ** 2 * A + 2 * t * (1 - t) * M + t * t * B
        ang = t * 2 * math.pi * 34
        pts.append((c.x + 0.0052 * math.cos(ang), c.y + 0.002 * math.cos(ang), max(0.004, c.z) + 0.0052 * math.sin(ang) + 0.003))
    unisci("Cavo", [tubo("cavo", pts, 0.0015, "gomma", morbido=False)])
    q = quad("Display", 0.095, 0.042, (0, 0, 0), "schermo")
    q.data.transform(Matrix.Translation(su(0.030, 0.052, 0.0046)) @ Matrix.Rotation(inc - math.pi / 2, 4, "X"))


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


def tastiera():
    p = [estruso("corpo", [(-0.066, 0), (0.066, 0), (0.066, 0.020), (-0.066, 0.011)], 0.44, "plastica_nera", 0.003)]
    inc = math.atan2(0.009, 0.132)

    def k(x, y, w=0.0165):
        z = 0.0155 + y * math.tan(inc)
        p.append(box("k", (w, 0.0165, 0.007), (x, y, z + 0.004), "tasto", 0.002, 2, rot=(inc, 0, 0)))
    passo = 0.019
    for r in range(6):
        y = 0.052 - r * passo - (0.003 if r else 0)
        for c in range(15):
            if r == 5 and 3 <= c <= 9:
                continue
            k(-0.205 + c * passo, y)
        for c in range(3):
            if r not in (3,) and not (r == 4 and c != 1):
                k(0.090 + c * passo, y)
        for c in range(4):
            k(0.155 + c * passo * 0.98, y)
    k(-0.205 + 6 * passo, 0.052 - 5 * passo - 0.003, passo * 7 - 0.0025)
    unisci("Tastiera", p)


def mouse():
    o = sfera("c", 0.05, (0, 0, 0.010), "plastica_nera", (0.62, 1.12, 0.62))
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.001), plane_no=(0, 0, 1), clear_inner=True)
    bm.to_mesh(o.data)
    p = [o, cil("rotella", 0.008, 0.006, (0, -0.030, 0.034), "gomma", rot=(0, math.pi / 2, 0)),
         box("fessura", (0.0012, 0.045, 0.004), (0, -0.032, 0.0355), "gomma", 0, rot=(0.35, 0, 0))]
    p.append(box("tappetino", (0.24, 0.20, 0.003), (0, 0, 0.0005), "tessuto_nero", 0.001))
    unisci("Mouse", p)


def lampada():
    p = [cil("base", 0.085, 0.018, (0, 0, 0.009), "metallo_nero", smusso=0.005)]
    A, B, C = (0, 0.03, 0.03), (0, 0.15, 0.36), (0, -0.12, 0.56)
    p.append(cil("perno", 0.012, 0.03, (0, 0.03, 0.03), "metallo"))
    for dx in (-0.009, 0.009):
        p.append(tubo("braccio", [(dx, A[1], A[2]), (dx, B[1], B[2])], 0.0045, "metallo_nero", morbido=False))
        p.append(tubo("braccio2", [(dx, B[1], B[2]), (dx, C[1], C[2])], 0.0045, "metallo_nero", morbido=False))
    for q in (B, C):
        p.append(cil("snodo", 0.013, 0.034, q, "metallo", rot=(0, math.pi / 2, 0)))
    p.append(cil("paralume", 0.082, 0.10, (0, -0.145, 0.525), "metallo_nero", r2=0.034, rot=(math.radians(-14), 0, 0), smusso=0.004))
    unisci("Lampada", p)
    unisci("Luce", [cil("l", 0.070, 0.004, (0, -0.158, 0.472), "led", rot=(math.radians(-14), 0, 0))])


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
    man = tubo("manico", [(0.038, 0, 0.078), (0.066, 0, 0.074), (0.068, 0, 0.036), (0.039, 0, 0.026)], 0.0052, "ceramica")
    unisci("Tazza", [o, man, cil("caffe", 0.0375, 0.001, (0, 0, 0.078), "caffe", smusso=0)])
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


def sedia():
    p = [cil("stelo", 0.028, 0.24, (0, 0, 0.26), "metallo"), cil("mozzo", 0.045, 0.07, (0, 0, 0.115), "plastica_nera")]
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        c, s = math.cos(a), math.sin(a)
        p.append(tubo("razza", [(0.03 * c, 0.03 * s, 0.115), (0.18 * c, 0.18 * s, 0.10), (0.31 * c, 0.31 * s, 0.075)], 0.018, "plastica_nera"))
        for l in (-0.013, 0.013):
            p.append(cil("ruota", 0.03, 0.017, (0.31 * c - l * s, 0.31 * s + l * c, 0.031), "gomma", rot=(math.pi / 2, 0, a), smusso=0.004))
    p.append(box("piastra", (0.22, 0.26, 0.05), (0, 0, 0.40), "plastica_nera", 0.012))
    p.append(box("seduta", (0.50, 0.49, 0.085), (0, 0, 0.465), "tessuto_nero", 0.036, 6))
    # schienale curvo: fronte sedia verso -Y? qui l'operatore guarda +Y (verso la scrivania)
    me = bpy.data.meshes.new("sch")
    nx, nz, vs, fs = 16, 18, [], []
    for j in range(nz + 1):
        t = j / nz
        larg = 0.235 - 0.05 * t ** 3 - 0.02 * (1 - t) ** 2
        for i in range(nx + 1):
            u = i / nx * 2 - 1
            y = -0.235 - 0.10 * t + 0.075 * u * u + 0.03 * math.sin(t * math.pi * 1.4 + 0.2)
            vs.append((u * larg, y, 0.56 + 0.56 * t))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            fs.append((a, a + 1, a + nx + 2, a + nx + 1))
    me.from_pydata(vs, [], fs)
    o = collega(me, "schienale", "tessuto_nero")
    sol = o.modifiers.new("s", "SOLIDIFY")
    sol.thickness = 0.03
    sol.offset = 0
    bv = o.modifiers.new("b", "BEVEL")
    bv.width = 0.012
    bv.segments = 3
    o = applica(o)
    liscia(o, 50)
    p.append(o)
    p.append(tubo("supporto", [(0, -0.12, 0.40), (0, -0.29, 0.43), (0, -0.31, 0.60), (0, -0.33, 0.82)], 0.022, "plastica_nera"))
    for s in (-1, 1):
        p.append(tubo("br", [(s * 0.2, -0.03, 0.42), (s * 0.29, -0.03, 0.46), (s * 0.295, -0.03, 0.66)], 0.015, "plastica_nera"))
        p.append(box("bracciolo", (0.085, 0.26, 0.032), (s * 0.29, 0.0, 0.675), "gomma", 0.012, 4))
    unisci("Sedia", p)


def persona():
    """Operatore seduto generico (guarda +Y come la sedia): colleghi e segnaposto del protagonista."""
    def pelle(nome, punti, lati, materiale, liv=2):
        me = bpy.data.meshes.new(nome)
        me.from_pydata([q[:3] for q in punti], lati, [])
        o = collega(me, nome, None)
        sk = o.modifiers.new("skin", "SKIN")
        sk.use_smooth_shade = True
        for i, q in enumerate(punti):
            r = q[3]
            me.skin_vertices[0].data[i].radius = r if isinstance(r, tuple) else (r, r)
        me.skin_vertices[0].data[0].use_root = True
        sub = o.modifiers.new("sub", "SUBSURF")
        sub.levels = sub.render_levels = liv
        o = applica(o)
        o.data.materials.clear()
        o.data.materials.append(mat(materiale))
        liscia(o, 180)
        return o
    p = []
    # tronco e braccia in un'unica pelle, così le spalle sono continue
    pt = [(0, -0.10, 0.56, (0.185, 0.14)), (0, -0.14, 0.70, (0.165, 0.12)), (0, -0.155, 0.85, (0.175, 0.125)),
          (0, -0.145, 0.965, (0.17, 0.115)), (0, -0.13, 1.045, (0.085, 0.075)), (0, -0.122, 1.085, (0.066, 0.066))]
    lt = [(i, i + 1) for i in range(5)]
    for s in (-1, 1):
        k = len(pt)
        pt += [(s * 0.165, -0.14, 0.995, 0.078), (s * 0.225, -0.115, 0.93, 0.064), (s * 0.262, -0.05, 0.82, 0.054),
               (s * 0.27, 0.02, 0.745, 0.049), (s * 0.24, 0.14, 0.755, 0.041), (s * 0.20, 0.235, 0.768, 0.035)]
        lt += [(3, k)] + [(k + i, k + i + 1) for i in range(5)]
    p.append(pelle("busto", pt, lt, "divisa"))
    for s in (-1, 1):
        ma = [(s * 0.198, 0.235, 0.768, (0.024, 0.027)), (s * 0.188, 0.285, 0.770, (0.038, 0.019)), (s * 0.18, 0.345, 0.764, (0.034, 0.012))]
        p.append(pelle("mano", ma, [(0, 1), (1, 2)], "pelle_umana"))
        ga = [(s * 0.09, -0.08, 0.565, 0.092), (s * 0.115, 0.10, 0.57, 0.082), (s * 0.12, 0.33, 0.555, 0.064), (s * 0.12, 0.37, 0.48, 0.06),
              (s * 0.12, 0.36, 0.28, 0.055), (s * 0.12, 0.35, 0.10, 0.042)]
        p.append(pelle("gamba", ga, [(i, i + 1) for i in range(5)], "divisa"))
        p.append(box("scarpa", (0.095, 0.27, 0.085), (s * 0.12, 0.41, 0.045), "gomma", 0.035, 4))
        p.append(box("banda", (0.036, 0.012, 0.012), (s * 0.12, -0.27, 0.97), "alta_vis", 0.003))
    p.append(pelle("collo", [(0, -0.125, 1.06, 0.064), (0, -0.105, 1.18, 0.060)], [(0, 1)], "pelle_umana"))
    p.append(sfera("testa", 0.1, (0, -0.09, 1.265), "pelle_umana", (0.76, 0.96, 1.18)))
    p.append(sfera("mento", 0.06, (0, -0.045, 1.195), "pelle_umana", (0.85, 0.85, 0.7)))
    p.append(sfera("capelli", 0.105, (0, -0.103, 1.285), "capelli", (0.79, 0.95, 1.02)))
    for s in (-1, 1):
        p.append(sfera("orecchio", 0.024, (s * 0.076, -0.085, 1.255), "pelle_umana", (0.4, 0.8, 1.2)))
    c = _cuffia(0.0)
    for o in c:
        o.data.transform(Matrix.Translation((0, -0.09, 1.292)) @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Scale(1.09, 4))
    unisci("Persona", p + c)


def sala():
    """Stanza 11 x 9 m, alta 3 m. Origine al centro del pavimento; il videowall è a +Y."""
    X, Y, H = 11.0, 9.0, 3.0

    def muro(nome, dim, pos, m, s=0.0):
        return box(nome, dim, pos, m, s)
    pav = [muro("pav", (X, Y, 0.1), (0, 0, -0.05), "moquette")]
    unisci("Pavimento", pav)
    p = [muro("nord", (X, 0.2, H), (0, Y / 2 + 0.1, H / 2), "intonaco"), muro("sud", (X, 0.2, H), (0, -Y / 2 - 0.1, H / 2), "intonaco"),
         muro("est", (0.2, Y, H), (X / 2 + 0.1, 0, H / 2), "intonaco")]
    # parete ovest con tre finestre
    zb, zt, fw = 0.85, 2.45, 2.1
    centri = (-2.7, 0.0, 2.7)
    p.append(muro("ov_sotto", (0.2, Y, zb), (-X / 2 - 0.1, 0, zb / 2), "intonaco"))
    p.append(muro("ov_sopra", (0.2, Y, H - zt), (-X / 2 - 0.1, 0, (H + zt) / 2), "intonaco"))
    bordi = [-Y / 2] + [c + s * fw / 2 for c in centri for s in (-1, 1)] + [Y / 2]
    for i in range(0, len(bordi), 2):
        a, b = bordi[i], bordi[i + 1]
        p.append(muro("ov_pil", (0.2, b - a, zt - zb), (-X / 2 - 0.1, (a + b) / 2, (zb + zt) / 2), "intonaco"))
    unisci("Pareti", p)
    f, v = [], []
    for c in centri:
        x, zc, h = -X / 2 - 0.08, (zb + zt) / 2, zt - zb
        for s in (-1, 1):
            f.append(box("tel", (0.07, 0.055, h), (x, c + s * (fw / 2 - 0.027), zc), "alluminio", 0.004))
            f.append(box("tel", (0.07, fw, 0.055), (x, c, zc + s * (h / 2 - 0.027)), "alluminio", 0.004))
        f.append(box("mont", (0.06, 0.05, h), (x, c, zc), "alluminio", 0.004))
        f.append(box("davanzale", (0.26, fw + 0.1, 0.03), (-X / 2 + 0.04, c, zb - 0.015), "cemento", 0.006))
        f.append(box("maniglia", (0.03, 0.02, 0.12), (x + 0.045, c + 0.03, zc - 0.1), "metallo", 0.004))
        v.append(box("vetro", (0.008, fw - 0.06, h - 0.06), (x, c, zc), "vetro", 0))
        # veneziana raccolta in alto
        for k in range(9):
            f.append(box("lamella", (0.05, fw - 0.08, 0.003), (-X / 2 + 0.03, c, zt - 0.05 - k * 0.014), "plastica_grigia", 0))
        f.append(box("cassonetto", (0.06, fw - 0.06, 0.04), (-X / 2 + 0.03, c, zt - 0.01), "plastica_grigia", 0.004))
    unisci("Finestre", f)
    unisci("Vetri", v)
    # soffitto a quadrotti con plafoniere lineari
    s, l = [muro("sof", (X, Y, 0.1), (0, 0, H + 0.05), "soffitto")], []
    for i in range(1, int(X / 0.6) + 1):
        s.append(box("gx", (0.022, Y, 0.012), (-X / 2 + i * 0.6, 0, H - 0.003), "plastica_grigia", 0))
    for j in range(1, int(Y / 0.6) + 1):
        s.append(box("gy", (X, 0.022, 0.012), (0, -Y / 2 + j * 0.6, H - 0.003), "plastica_grigia", 0))
    for x in (-3.4, 0, 3.4):
        for y in (-2.4, 0.6, 3.2):
            s.append(box("plaf", (0.14, 1.5, 0.05), (x, y, H - 0.03), "alluminio", 0.006))
            l.append(box("pl", (0.10, 1.44, 0.008), (x, y, H - 0.058), "luce_soffitto", 0.002))
    unisci("Soffitto", s)
    unisci("Plafoniere", l)
    # pannelli fonoassorbenti, battiscopa, porta, cornice del videowall
    d = []
    for y in (-3.2, -1.9, -0.6, 0.7):
        d.append(box("pan", (0.05, 1.18, 1.7), (X / 2 - 0.026, y, 1.55), "pannello", 0.014))
    for x in (-3.9, -2.6, 0.6, 1.9):
        d.append(box("pan", (1.18, 0.05, 1.7), (x, -Y / 2 + 0.026, 1.55), "pannello", 0.014))
    for x in (-4.55, 4.55):
        d.append(box("pan", (1.5, 0.05, 2.2), (x, Y / 2 - 0.026, 1.6), "pannello", 0.014))
    d += [box("bs", (X, 0.015, 0.09), (0, s_ * (Y / 2 - 0.008), 0.045), "metallo_nero", 0.002) for s_ in (-1, 1)]
    d += [box("bs", (0.015, Y, 0.09), (s_ * (X / 2 - 0.008), 0, 0.045), "metallo_nero", 0.002) for s_ in (-1, 1)]
    d.append(box("telaio", (0.06, 1.06, 2.2), (X / 2 - 0.02, 3.1, 1.1), "metallo_nero", 0.004))
    d.append(box("porta", (0.05, 0.94, 2.1), (X / 2 - 0.035, 3.1, 1.06), "porta", 0.004))
    d.append(tubo("maniglia", [(X / 2 - 0.06, 2.75, 1.05), (X / 2 - 0.11, 2.75, 1.05), (X / 2 - 0.11, 2.87, 1.05)], 0.01, "metallo"))
    d.append(box("oblo", (0.055, 0.16, 0.7), (X / 2 - 0.036, 3.32, 1.55), "vetro", 0.002))
    W, Hh, zc = 5.4, 1.52, 1.93
    d.append(box("vw", (W + 0.08, 0.09, Hh + 0.08), (0, Y / 2 - 0.05, zc), "plastica_nera", 0.006))
    d.append(box("mobile", (W, 0.4, 0.62), (0, Y / 2 - 0.22, 0.33), "rovere", 0.006))
    unisci("Dettagli", d)
    quad("Videowall", W, Hh, (0, Y / 2 - 0.0975, zc), "schermo")
    g = [box("giunto", (0.004, 0.002, Hh), (x, Y / 2 - 0.099, zc), "plastica_nera", 0) for x in (-W / 4, 0, W / 4)]
    g.append(box("giunto", (W, 0.002, 0.004), (0, Y / 2 - 0.099, zc), "plastica_nera", 0))
    unisci("Giunti", g)


def pianta():
    """Sansevieria in vaso."""
    p = [cil("vaso", 0.15, 0.30, (0, 0, 0.15), "ceramica", r2=0.18, smusso=0.01), cil("terra", 0.165, 0.01, (0, 0, 0.292), "caffe", smusso=0)]
    vs, fs = [], []
    for i in range(17):
        a, r0 = i * 2.399, 0.018 * math.sqrt(i) * 1.6
        h, larg, incl = 0.55 + 0.34 * ((i * 37) % 10) / 10, 0.030 + 0.012 * ((i * 53) % 7) / 7, 0.06 + 0.022 * i
        k0, n = len(vs), 9
        for j in range(n + 1):
            t = j / n
            w = larg * (0.55 + 1.3 * t * (1 - t) * 1.6) * (1 - t ** 5)
            rr = r0 + incl * h * t * t
            tw = a + 0.9 * t
            c = Vector((rr * math.cos(a), rr * math.sin(a), 0.285 + h * t))
            l = Vector((-math.sin(tw), math.cos(tw), 0)) * w
            nrm = Vector((math.cos(tw), math.sin(tw), 0)) * w * 0.35
            vs += [c - l, c + nrm * -1, c + l]
        for j in range(n):
            q = k0 + j * 3
            fs += [(q, q + 1, q + 4, q + 3), (q + 1, q + 2, q + 5, q + 4)]
    me = bpy.data.meshes.new("foglie")
    me.from_pydata(vs, [], fs)
    o = collega(me, "foglie", "foglia")
    sol = o.modifiers.new("s", "SOLIDIFY")
    sol.thickness = 0.004
    o = applica(o)
    liscia(o, 60)
    unisci("Pianta", p + [o])


TUTTI = [pianta, sala, scrivania, monitor, portatile, centralino, telefono, cuffie, tastiera, mouse, lampada, tazza, fischietto, barca, calendario, sedia, persona]


def main():
    scelti = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for f in TUTTI:
        if not scelti or f.__name__ in scelti:
            pulisci()
            f()
            esporta(f.__name__)


if __name__ == "__main__":
    main()
