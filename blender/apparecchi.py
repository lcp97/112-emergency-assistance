"""Telefono da centrale (due schermi tattili inclinati su basi cilindriche rivestite di tessuto, cornetta in piedi a sinistra), lampada bianca a collo flessibile, cuffie con il filo rosso.

Forme viste su apparecchi veri, senza marchi; quello che compare sugli schermi lo disegna il gioco (src/mondo/schermi.ts). I nomi dei pezzi sono quelli che il gioco tocca:
Display è lo schermo grande, Linea1-4 e Tasto* le zone da toccare sopra il suo vetro, Display2 lo schermo piccolo.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from genera_modelli import box, cil, collega, liscia, origine, quad, sfera, tubo, unisci
from postazione import lastra, nel_foro, tornito

INCL_CONSOLE = math.radians(62)  # schermi quasi in piedi
R_BASE = 0.036
GRANDE, PICCOLO = (0.178, 0.196), (0.112, 0.176)
LINEA = (0.158, 0.0250, 0.0585, 0.0275)  # larghezza, altezza, quota della prima, passo: le stesse misure in schermi.ts
FUNZ = (0.0765, 0.0230, -0.0520, 0.0255, 0.04075)  # idem, più la distanza dal centro


def _modulo(x, w, h, R, p, lati):
    """Un cilindro steso con gli anelli ai capi e lo schermo che ne esce; restituisce il punto (u, v, alt) sul vetro."""
    L = w + 0.010
    giace = (0, math.pi / 2, 0)
    p.append(cil("tessuto", R_BASE, L - 0.012, (x, 0, R_BASE), "tessuto_blu", rot=giace, lati=lati, smusso=0))
    for s in (-1, 1):  # anelli ai capi, chiusi da un fianco nero
        a = tornito("anello", [(R_BASE - 0.006, 0.0035), (R_BASE - 0.005, 0.0042), (R_BASE + 0.0005, 0.0040), (R_BASE + 0.0016, 0.0025), (R_BASE + 0.0016, -0.0025), (R_BASE - 0.0005, -0.0040)], "alluminio", lati=lati)
        f = cil("fianco", R_BASE - 0.0055, 0.0015, (0, 0, 0.0030), "plastica_nera", lati=lati // 2, smusso=0)
        for o in (a, f):
            o.data.transform(Matrix.Translation((x + s * (L / 2 - 0.004), 0, R_BASE + 0.0003)) @ Matrix.Rotation(s * math.pi / 2, 4, "Y"))
            p.append(o)
    centro = Vector((x, 0.006, R_BASE + 0.033)) + R @ Vector((0, h / 2, 0))

    def su(u, v, alt=0.0):
        return centro + R @ Vector((u, v, alt))

    def posa(o):
        o.data.transform(Matrix.Translation(centro) @ R)
        return o
    p.append(posa(lastra("scocca", w, h + 0.012, 0.014, -0.011, 0.0, "alluminio", 0.0030, n=4)))
    p.append(posa(lastra("vetro", w - 0.010, h - 0.006, 0.008, -0.0004, 0.0010, "vetro_nero", 0, (0, 0.003), n=4)))
    # ghiera con le frecce, sul davanti del cilindro
    a = math.radians(38)
    d = Vector((0, -math.cos(a), math.sin(a)))
    for prof, m in (([(0.0190, 0), (0.0190, 0.0030), (0.0180, 0.0042), (0.0076, 0.0038)], "plastica_nera"), ([(0.0076, 0.0030), (0.0070, 0.0050), (0, 0.0056)], "metallo_nero")):
        o = tornito("ghiera", prof, m, lati=max(20, lati * 2 // 3))
        o.data.transform(Matrix.Translation(Vector((x, 0, R_BASE)) + d * (R_BASE - 0.0010)) @ Matrix.Rotation(math.pi / 2 - a, 4, "X"))
        p.append(o)
    return su, posa


def _cornetta(x, R):
    """In piedi nella sua culla, inclinata come gli schermi: due padiglioni larghi e piatti e un'impugnatura sottile tra i due."""
    n, prof = 20, []
    for i in range(33):
        t = i / 32 * 2 - 1
        e = max(0.0, (abs(t) - 0.42) / 0.58)
        e = e * e * (3 - 2 * e)
        punta = math.sqrt(max(0.0, 1 - max(0.0, (abs(t) - 0.86) / 0.14) ** 2))
        prof.append((t * 0.103, 0.030 - 0.016 * e,  # l'impugnatura sta staccata dalla culla: dietro ci passano le dita
                      (0.0165 + 0.0085 * e) * max(0.10, punta), (0.0080 + 0.0040 * e) * max(0.35, punta)))
    vs, fs = [], []
    for y, z, rx, rz in prof:
        for j in range(n):
            a = math.tau * j / n
            c, s = math.cos(a), math.sin(a)
            vs.append((rx * math.copysign(abs(c) ** 0.65, c), y, z + rz * math.copysign(abs(s) ** 0.65, s)))
    m = len(prof)
    for i in range(m - 1):
        for j in range(n):
            fs.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    fs += [tuple(range(n))[::-1], tuple((m - 1) * n + j for j in range(n))]
    me = bpy.data.meshes.new("impugnatura")
    me.from_pydata(vs, [], fs)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    corpo = collega(me, "impugnatura", "plastica_nera")
    liscia(corpo, 60)
    g = [corpo]
    for v in (0.074, -0.074):  # griglie di altoparlante e microfono, verso la culla
        g.append(tornito("griglia", [(0, -0.0012), (0.0120, -0.0012), (0.0135, 0.0004), (0.0135, 0.004)], "gomma", (0, v, 0.0030), 32))
    centro = Vector((x, 0.006, R_BASE + 0.012)) + R @ Vector((0, 0.103, 0.004))
    for o in g:
        o.data.transform(Matrix.Translation(centro) @ R)
    return g, centro + R @ Vector((0, 0, 0.030))


def console(cornetta=True):
    R = Matrix.Rotation(INCL_CONSOLE, 4, "X")
    (W, H), (w, h) = GRANDE, PICCOLO
    p, gioco = [], 0.006
    lati = 48 if cornetta else 28
    su, posa = _modulo(0, W, H, R, p, lati)
    x2 = (W + w) / 2 + 0.010 + gioco
    su2, _ = _modulo(x2, w, h, R, p, lati)
    # culla della cornetta: un pezzo di cilindro e uno schienale
    x0 = -(W / 2 + 0.005 + 0.040)  # tra cornetta e schermo ci passa il pollice
    p.append(cil("culla", R_BASE - 0.001, 0.070, (x0 + 0.002, 0, R_BASE), "plastica_nera", rot=(0, math.pi / 2, 0), lati=lati, smusso=0.003))
    c = Vector((x0, 0.006, R_BASE + 0.012)) + R @ Vector((0, 0.100, 0))
    s = lastra("schienale", 0.054, 0.205, 0.020, -0.010, 0.0, "plastica_nera", 0.003, n=4)
    s.data.transform(Matrix.Translation(c) @ R)
    p.append(s)
    p.append(tubo("cavo", [(0.02, 0.030, 0.02), (0.04, 0.10, 0.004), (0.13, 0.17, 0.004), (0.20, 0.26, 0.004)], 0.0026, "gomma"))
    unisci("Centralino", p)
    for n, lw, lh, dove in (("Display", W - 0.012, H - 0.008, su), ("Display2", w - 0.012, h - 0.008, su2)):
        q = quad(n, lw, lh, (0, 0, 0), "schermo")
        q.data.transform(Matrix.Translation(dove(0, 0.003, 0.0013)) @ Matrix.Rotation(INCL_CONSOLE - math.pi / 2, 4, "X"))
    if not cornetta:  # quello di riserva è spento: niente da toccare
        unisci("Cornetta2", _cornetta(x0, R)[0])
        return
    # quattro linee una sotto l'altra, quattro funzioni a due a due: rettangoli trasparenti, che il gioco accende
    for n, lw, lh, x, v in ([("Linea%d" % (i + 1), LINEA[0], LINEA[1], 0, LINEA[2] - i * LINEA[3]) for i in range(4)]
                            + [("Tasto" + n, FUNZ[0], FUNZ[1], (-1, 1)[i % 2] * FUNZ[4], FUNZ[2] - (i // 2) * FUNZ[3]) for i, n in enumerate(("Rispondi", "Attesa", "Trasferisci", "Chiudi"))]):
        q = quad(n, lw, lh, (0, 0, 0), "schermo")
        q.data.transform(Matrix.Rotation(INCL_CONSOLE - math.pi / 2, 4, "X"))
        q.location = su(x, v, 0.0018)
    g, perno = _cornetta(x0, R)
    origine(unisci("Cornetta", g), perno)


def lampada_led(scala=0.80):
    """Base bianca a goccia, collo flessibile, testa piatta e curva con la striscia di led sotto."""
    p = [tornito("base", [(0, 0), (0.058, 0), (0.064, 0.003), (0.064, 0.008), (0.054, 0.016), (0.030, 0.022), (0.013, 0.032), (0.0085, 0.046), (0.0078, 0.060), (0, 0.060)], "plastica_bianca", lati=56, scala=(1, 0.84), angolo=60)]
    t = tornito("tasto", [(0.0078, -0.001), (0.0078, 0.0008), (0.0066, 0.0012), (0.0062, 0.0004), (0.0030, 0.0009), (0, 0.0011)], "plastica_grigia", lati=28)  # segue la pendenza della base
    t.data.transform(Matrix.Translation((0, -0.0375, 0.0184)) @ Matrix.Rotation(math.radians(17), 4, "X"))
    p.append(t)
    collo = [(0, 0, 0.055), (-0.006, 0.004, 0.11), (-0.020, 0.006, 0.17), (-0.022, 0.0, 0.225), (0.010, -0.010, 0.262), (0.052, -0.020, 0.262)]
    p.append(tubo("collo", collo, 0.0062, "plastica_bianca", ris=12))
    # testa: sezione a lente che segue un arco
    vs, fs, lu, n, m = [], [], [], 18, 29
    for i in range(m):
        t = i / (m - 1)
        x, z = 0.045 + 0.215 * t, 0.262 + 0.020 * math.sin(math.pi * t * 0.55) - 0.052 * t ** 2
        y, b = -0.019 - 0.030 * t, 0.0255 * math.sqrt(max(0.05, 1 - (2 * t - 1) ** 4))
        for j in range(n):
            a = math.tau * j / n
            vs.append((x, y + b * math.cos(a), z + (0.0070 if math.sin(a) > 0 else 0.0035) * math.sin(a) * min(1, b / 0.02)))
        lu.append((x, y, z, b * 0.42))
    for i in range(m - 1):
        for j in range(n):
            fs.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    fs += [tuple(range(n))[::-1], tuple((m - 1) * n + j for j in range(n))]
    me = bpy.data.meshes.new("testa")
    me.from_pydata(vs, [], fs)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = collega(me, "testa", "plastica_bianca")
    liscia(o, 50)
    p.append(o)
    lampada = unisci("Lampada", p)
    lu = lu[3:-3]
    me = bpy.data.meshes.new("led")
    me.from_pydata([(x, y + s * b, z - 0.0040) for x, y, z, b in lu for s in (-1, 1)], [], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(lu) - 1)])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(f.normal.z for f in bm.faces) > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for o in (lampada, unisci("Luce", [collega(me, "led", "led")])):
        o.data.transform(Matrix.Scale(scala, 4))


# ------------------------------------------------------------- cuffie
def cuffie():
    """Cuffie con microfono posate di piatto: l'archetto verso il fondo del banco, l'asta del microfono alzata. Origine sotto il padiglione destro.

    Costruite come si portano (x a destra, y avanti, z in alto) e poi coricate all'indietro."""
    p = []
    arco = [(0.074 * math.cos(a), 0, 0.098 * math.sin(a)) for a in [math.radians(x) for x in range(0, 181, 12)]]
    p.append(tubo("molla", arco, 0.0036, "metallo_nero", ris=4))
    p.append(tubo("imbottitura", arco[3:-3], 0.0100, "pelle_nera", ris=4))
    gira = Matrix.Rotation(math.pi / 2, 4, "Y")
    for s in (-1, 1):
        q = [tornito("scocca", [(0, 0.0142), (0.006, 0.0142), (0.012, 0.0143), (0.017, 0.0146), (0.0215, 0.0143), (0.0275, 0.0115), (0.0315, 0.004), (0.0315, -0.006), (0, -0.006)], "plastica_nera", lati=44, scala=(1.08, 1)),
             tornito("cuscinetto", [(0.012, -0.012), (0.020, -0.0235), (0.028, -0.0245), (0.0345, -0.0195), (0.0355, -0.012), (0.0330, -0.0055), (0, -0.0055)], "pelle_nera", lati=44, scala=(1.08, 1)),
             tornito("anello", [(0.0185, 0.0152), (0.0200, 0.0156), (0.0215, 0.0148)], "metallo_nero", lati=40, scala=(1.08, 1))]
        for o in q:
            o.data.transform(Matrix.Translation((s * 0.074, 0, -0.020)) @ (gira if s > 0 else gira.inverted()))
        p += q
        p.append(box("forcella", (0.0050, 0.016, 0.040), (s * 0.0770, 0, 0.005), "plastica_nera", 0.0018, 2))
    p.append(tubo("asta", [(-0.092, 0, -0.020), (-0.094, -0.018, 0.006), (-0.092, -0.052, 0.060), (-0.082, -0.078, 0.112)], 0.0021, "metallo_nero"))
    p.append(cil("perno", 0.0095, 0.006, (-0.0915, 0, -0.020), "metallo_nero", rot=(0, math.pi / 2, 0), lati=24))
    o = sfera("microfono", 0.0075, (0, 0, 0), "gomma", (1, 1, 1.5))
    o.data.transform(Matrix.Translation((-0.080, -0.083, 0.121)))
    p.append(o)
    cuffie = unisci("Cuffie", p)
    # coricate: z -> fondo del banco, y -> in basso; l'archetto tocca il piano, i padiglioni poggiano di taglio
    giu = math.asin((0.0355 - 0.0100) / (0.020 + 0.098))
    cuffie.data.transform(Matrix.Translation((0, 0, 0.0358)) @ Matrix.Rotation(-giu, 4, "X") @ Matrix.Rotation(-math.pi / 2, 4, "X") @ Matrix.Translation((0, 0, 0.020)))


def filo_rosso(cuffie_a=(0.98, -0.14), gradi=-20):
    """Il filo delle cuffie, nel sistema del piano: passa dietro la tastiera, entra nella scatoletta e finisce nel passacavo. Il primo tratto sparisce quando le cuffie sono in testa."""
    a = math.radians(gradi)
    capo = (cuffie_a[0] - 0.088 * math.cos(a) + 0.030 * math.sin(a), cuffie_a[1] - 0.088 * math.sin(a) - 0.030 * math.cos(a))
    unisci("FiloCuffie", [tubo("filo", [(*capo, 0.022), (capo[0] - 0.012, capo[1] - 0.030, 0.006), (0.868, -0.190, 0.0022), (0.842, -0.130, 0.0020)], 0.0019, "filo_rosso")])
    p = [tubo("filo", [(0.842, -0.130, 0.0020), (0.838, -0.040, 0.0020), (0.800, 0.030, 0.0020), (0.690, 0.050, 0.0020), (0.590, 0.000, 0.0020), (0.500, -0.062, 0.0020), (0.380, -0.078, 0.0020), (0.250, -0.082, 0.0020),
                       (0.120, -0.110, 0.0020), (0.000, -0.088, 0.0020), (-0.095, -0.082, 0.0055)], 0.0019, "filo_rosso")]
    p.append(lastra("scatoletta", 0.072, 0.019, 0.005, 0.0, 0.0115, "plastica_nera", 0.0025, (-0.130, -0.086), 0.11))
    p.append(lastra("etichetta", 0.030, 0.011, 0.002, 0.0114, 0.0118, "plastica_grigia", 0, (-0.137, -0.0868), 0.11))
    p.append(tubo("filo", [(-0.165, -0.090, 0.0055), (-0.230, -0.120, 0.0020), (-0.310, -0.085, 0.0020), (-0.352, 0.000, 0.0020), (-0.345, 0.100, 0.0020), (-0.270, 0.190, 0.0020), (-0.244, 0.290, 0.0020), *nel_foro((-0.200, 0.405), (-0.225, 0.340))], 0.0019, "filo_rosso"))
    unisci("CavoRosso", p)
