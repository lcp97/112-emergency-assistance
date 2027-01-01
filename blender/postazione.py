"""Postazione dell'operatore: scrivania, monitor su bracci, centralino, telefono, tastiera, lampada e oggetti di tutti i giorni.

Stesse convenzioni di genera_modelli.py. I fogli e le etichette sono ritagli della tavola disegnata da
strumenti/disegna_texture.py (assets/carte.json dice dove si trova ogni ritaglio).
"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

import genera_modelli as G
from genera_modelli import box, cil, collega, estruso, liscia, mat, origine, prisma, quad, sfera, tubo, unisci

CARTE = json.load(open(os.path.join(G.QUI, "..", "assets", "carte.json")))
caso = random.Random(5)


def carta(foglio, w, h, pos, rot=(math.pi / 2, 0, 0), div=1, piega=0.0, nome="Carta", materiale="carta"):
    """Rettangolo stampato. Senza rotazione è steso e si legge guardando verso +Y; con rot X = 90 gradi sta in piedi e guarda -Y."""
    u0, v0, u1, v1 = CARTE[foglio]
    me = bpy.data.meshes.new(nome)
    n = div + 1
    vs = [((i / div - 0.5) * w, (j / div - 0.5) * h, piega * ((i / div) ** 2 + (j / div) ** 3) * 0.5) for j in range(n) for i in range(n)]
    me.from_pydata(vs, [], [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(div) for i in range(div)])
    uv = me.uv_layers.new(name="UVMap")
    for li, l in enumerate(me.loops):
        a, b = l.vertex_index % n / div, l.vertex_index // n / div
        uv.data[li].uv = (u0 + (u1 - u0) * a, v0 + (v1 - v0) * b)
    o = collega(me, nome, materiale)
    me.transform(Matrix.Translation(Vector(pos)) @ Euler(rot).to_matrix().to_4x4())
    if piega:
        liscia(o, 180)
    o["uv_ok"] = 1
    return o


def arrotondato(w, d, r, n=6):
    """Contorno di un rettangolo con angoli tondi, in senso antiorario."""
    p = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            p.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return p


def lastra(nome, w, d, r, z0, z1, materiale, smusso=0.0015, pos=(0, 0), rot=0.0, n=6):
    c, s = math.cos(rot), math.sin(rot)
    return prisma(nome, [(x * c - y * s + pos[0], x * s + y * c + pos[1]) for x, y in arrotondato(w, d, r, n)], z0, z1, materiale, smusso)


def tornito(nome, prof, materiale, pos=(0, 0, 0), lati=40, scala=(1, 1), angolo=45):
    """Solido di rotazione da un profilo (raggio, quota)."""
    me = bpy.data.meshes.new(nome)
    m = len(prof)
    vs = [(r * math.cos(math.tau * i / lati) * scala[0] + pos[0], r * math.sin(math.tau * i / lati) * scala[1] + pos[1], z + pos[2]) for i in range(lati) for r, z in prof]
    me.from_pydata(vs, [], [(i * m + j, (i + 1) % lati * m + j, (i + 1) % lati * m + j + 1, i * m + j + 1) for i in range(lati) for j in range(m - 1)])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = collega(me, nome, materiale)
    liscia(o, angolo)
    return o


# ------------------------------------------------------------- mobili
def scrivania(L=2.7, P=0.92, mia=True):
    """Banco in laminato chiaro su colonne regolabili; dietro, un telaio di tubolare bianco a cui si appendono i fogli."""
    H = 0.74
    grandi = [lastra("piano", L, P, 0.045, H - 0.026, H, "piano", 0.0035)]
    p = [lastra("sotto", L - 0.03, P - 0.03, 0.035, H - 0.040, H - 0.026, "metallo_nero", 0.0)]
    for x in (-L / 2 + 0.22, L / 2 - 0.22):  # gambe a colonna telescopica, regolabili
        p.append(box("colonna", (0.062, 0.095, 0.40), (x, 0.06, 0.50), "metallo_nero", 0.004, 1))
        p.append(box("colonna2", (0.076, 0.110, 0.34), (x, 0.06, 0.20), "metallo_nero", 0.004, 1))
        p.append(box("piede", (0.085, 0.76, 0.030), (x, 0.02, 0.022), "metallo_nero", 0.008, 2))
        p.append(box("mensola", (0.05, 0.70, 0.035), (x, 0.02, H - 0.058), "metallo_nero", 0.003, 1))
        for y in (-0.33, 0.37):
            p.append(cil("piedino", 0.022, 0.010, (x, y, 0.005), "gomma", lati=16, smusso=0))
    p.append(box("traversa", (L - 0.44, 0.05, 0.05), (0, 0.2, H - 0.075), "metallo_nero", 0.003, 1))
    p.append(box("canalina", (L - 0.6, 0.15, 0.08), (0, 0.33, H - 0.14), "metallo_nero", 0.006, 1))
    p.append(box("comando", (0.11, 0.05, 0.018), (L / 2 - 0.42, -P / 2 + 0.05, H - 0.050), "plastica_nera", 0.004, 1))
    y, q = P / 2 + 0.040, 0.040

    def ritto(x, alto, lato=q):
        grandi.append(box("montante", (lato, lato, alto), (x, y, alto / 2), "telaio_bianco", 0.004, 2))

    def corrente(a, b, z):
        grandi.append(box("corrente", (b - a, q * 0.86, q), ((a + b) / 2, y, z), "telaio_bianco", 0.004, 2))
    a, b = -L / 2 + 0.03, L / 2 - 0.03
    grandi.append(box("fondo", (b - a, 0.016, 0.44), (0, y, 0.53), "laminato", 0.003, 1))
    if mia:  # a sinistra il riquadro dei fogli, in mezzo niente che copra il videowall
        ritto(a, 1.72)
        ritto(-0.43, 2.12, 0.054)
        ritto(0.93, 1.72)
        ritto(b, 1.72)
        for z in (1.00, 1.385, 1.70):
            corrente(a, -0.43, z)
            corrente(0.93, b, z)
        corrente(-0.43, 0.93, 1.00)
    else:
        for x in (a, 0.0, b):
            ritto(x, 1.24)
        for z in (0.98, 1.22):
            corrente(a, b, z)
    unisci("Piano", grandi)
    unisci("Telaio", p)


def _braccio(p, piede, vesa, avanti):
    """Braccio articolato a molla: morsetto sul bordo, colonna, due tratti, piastra VESA. piede e vesa in coordinate del piano."""
    A, B = Vector(piede), Vector(vesa)
    p.append(box("morsetto", (0.070, 0.085, 0.012), A + Vector((0, 0.01, 0.006)), "metallo_nero", 0.003, 1))
    p.append(cil("colonna", 0.018, 0.17, A + Vector((0, 0, 0.09)), "alluminio", lati=28))
    p.append(cil("giunto", 0.027, 0.045, A + Vector((0, 0, 0.165)), "metallo_nero", lati=28, smusso=0.004))
    S, T = A + Vector((0, 0, 0.185)), B + avanti * 0.045
    M = (S + T) / 2 + Vector((avanti.x * 0.09 + (0.07 if abs(avanti.x) < 0.1 else 0), 0.05, 0.02))
    for a, b, r in ((S, M, 0.021), (M, T, 0.018)):
        v = b - a
        o = box("tratto", (r * 1.7, v.length, r * 2.2), (0, 0, 0), "alluminio", 0.009, 3)
        o.data.transform(Matrix.Translation((a + b) / 2) @ v.to_track_quat("Y", "Z").to_matrix().to_4x4())
        p.append(o)
        p.append(cil("giunto", r * 1.25, 0.048, b, "metallo_nero", lati=24, smusso=0.004))
    p.append(tubo("cavo", [B + avanti * 0.02 + Vector((0, 0, -0.06)), M + Vector((0.0, 0.03, -0.055)), S + Vector((0.02, 0.02, -0.03)), A + Vector((0.03, 0.03, 0.0))], 0.0035, "gomma"))


def monitor(gradi=0, piede=(0, 0.32), zc=0.265):
    """Monitor da 27 pollici sottile, su braccio. Origine sul piano sotto lo schermo; piede: morsetto rispetto all'origine, nel verso della scrivania."""
    w, h, inc = 0.598, 0.336, math.radians(4)
    p = [box("scocca", (w + 0.008, 0.007, h + 0.013), (0, 0.0045, zc - 0.0025), "plastica_nera", 0.0025, 2, rot=(-inc, 0, 0))]
    p.append(box("mento", (w + 0.008, 0.009, 0.009), (0, 0.0040, zc - h / 2 - 0.0070), "metallo_nero", 0.002, 1, rot=(-inc, 0, 0)))
    p.append(box("retro", (0.47, 0.024, 0.21), (0, 0.021, zc - 0.02), "plastica_nera", 0.010, 3, rot=(-inc, 0, 0)))
    p.append(box("piastra", (0.105, 0.010, 0.105), (0, 0.037, zc), "metallo_nero", 0.002, 1))
    p.append(cil("testa", 0.020, 0.030, (0, 0.050, zc), "metallo_nero", rot=(math.pi / 2, 0, 0), lati=24))
    for k in range(9):
        p.append(box("fessura", (0.018, 0.002, 0.003), (-0.09 + k * 0.0225, 0.0335, zc + 0.062), "gomma", 0))
    a = -math.radians(gradi)
    c, s = math.cos(a), math.sin(a)
    _braccio(p, (piede[0] * c - piede[1] * s, piede[0] * s + piede[1] * c, 0), (0, 0.055, zc), Vector((0, 1, 0)))
    unisci("Monitor", p)
    unisci("Led", [box("led", (0.007, 0.0015, 0.0014), (w / 2 - 0.02, -0.0005, zc - h / 2 - 0.0085), "led", 0)])
    quad("Schermo", w, h, (0, 0.0004, zc), "schermo", inc)


# ------------------------------------------------------------- apparecchi (telefono e lampada sono in apparecchi.py)
TASTI_SU = 0.0071  # di quanto i tasti stanno più in alto di una tastiera sottile: lo usa prese.py


def nel_foro(foro, da, z=0.0):
    """Ultimi punti di un cavo che arriva da `da`, scavalca il bordo del passacavo e ci si infila."""
    (x, y), d = foro, math.hypot(da[0] - foro[0], da[1] - foro[1])
    u, v = (da[0] - x) / d, (da[1] - y) / d
    return [(x + u * 0.048, y + v * 0.048, z + 0.0032), (x + u * 0.034, y + v * 0.034, z + 0.0068), (x + u * 0.020, y + v * 0.020, z + 0.0062), (x + u * 0.008, y + v * 0.008, z - 0.002)]


def tastiera(scritte=True):
    """Tastiera italiana estesa di quelle di una volta: scocca alta, tasti grossi e svasati."""
    passo, inc = 0.0190, math.radians(3.5)
    R = Matrix.Rotation(inc, 4, "X")
    L, P, cx = 0.436, 0.172, -0.029
    p = [lastra("corpo", L, P, 0.012, -0.001, 0.0095, "plastica_nera", 0.0035, (cx, -0.006)), lastra("letto", L - 0.044, P - 0.036, 0.004, 0.0088, 0.0102, "gomma", 0.0, (cx, 0.001))]
    p.append(lastra("testata", L - 0.006, 0.014, 0.004, 0.0090, 0.0150, "plastica_nera", 0.003, (cx, 0.0705)))
    for k in range(3):
        p.append(box("spia", (0.0035, 0.0014, 0.0005), (0.112 + k * 0.016, 0.0695, 0.0151), "faldone_verde", 0))

    def tasto(t, x, y, lx, ly):
        c = (x + lx / 2, y - ly / 2)
        o = box("k", (lx - 0.0016, ly - 0.0016, 0.0095), (c[0], c[1], 0.01475), "tasto", 0.0009, 2 if scritte else 1)
        for v in o.data.vertices:  # svasato: la cima è più stretta della base e un po' incavata verso chi scrive
            if v.co.z > 0.0147:
                v.co.x = c[0] + (v.co.x - c[0]) * (1 - 0.0046 / lx)
                v.co.y = c[1] + 0.0004 + (v.co.y - c[1]) * (1 - 0.0044 / ly)
        p.append(o)
        if t and scritte:
            m = min(ly, 0.0165) * 0.56
            p.append(carta("tasto_" + t, m, m, (c[0], c[1] + 0.0004, 0.01985), (0, 0, 0)))
    y = 0.0585
    for r, riga in enumerate(G.TASTI):
        a, x = (0.0150 if r == 0 else passo), -0.2145
        for t, n in riga:
            if t == "↕":
                tasto("↑", x, y, passo, a / 2 + 0.0006)
                tasto("↓", x, y - a / 2 + 0.0006, passo, a / 2 + 0.0006)
            else:
                tasto(t, x, y, n * passo, a)
            x += n * passo
        x = -0.2145 + 15 * passo + 0.0100
        for c, t in enumerate(G.TASTIERINO[r]):
            if (r in (3, 5) and c == 3) or (r == 5 and c == 1):
                continue
            tasto(t, x + c * passo * 0.98, y, passo * 0.98 * (2 if r == 5 and c == 0 else 1), a * (2 if r in (2, 4) and c == 3 else 1))
        y -= a + (0.0030 if r == 0 else 0)
    for o in p:
        o.data.transform(Matrix.Translation((0, 0, 0.005)) @ R)
    p.append(tubo("cavo", [(0.02, 0.074, 0.012), (0.03, 0.13, 0.0035), (-0.01, 0.30, 0.0030), (-0.10, 0.46, 0.0030), *nel_foro((-0.25, 0.645), (-0.17, 0.57))], 0.0024, "gomma"))
    unisci("Tastiera", p)


def mouse(tappeto=True):
    vs, fs, nu, nv = [], [], 26, 14
    for i in range(nu + 1):  # gobba asimmetrica, più stretta al centro
        t = i / nu
        y = (t - 0.5) * 0.112
        prof = 0.0385 * math.sin(math.pi * min(1, t * 0.93 + 0.06)) ** 0.62 * (0.80 + 0.42 * (1 - t))
        larg = 0.0315 * (max(0.0, 1 - abs(2 * t - 1) ** 3.4)) ** 0.5 * (1 - 0.10 * math.exp(-((t - 0.62) / 0.16) ** 2)) + 0.0004
        for j in range(nv + 1):
            a = math.pi * j / nv
            vs.append((-larg * math.cos(a), y, 0.0012 + prof * max(0.0, math.sin(a)) ** 0.62))
    for i in range(nu):
        for j in range(nv):
            q = i * (nv + 1) + j
            fs.append((q, q + 1, q + nv + 2, q + nv + 1))
    me = bpy.data.meshes.new("m")
    me.from_pydata(vs, [], fs)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(f.normal.z * f.calc_area() for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = collega(me, "m", "plastica_nera")
    liscia(o, 60)
    p = [o, cil("rotella", 0.0085, 0.006, (0, 0.030, 0.0270), "gomma", rot=(0, math.pi / 2, 0), lati=24),
         box("fessura", (0.0010, 0.046, 0.003), (0, 0.032, 0.0290), "gomma", 0, rot=(-0.42, 0, 0))]
    for q in p:
        q.data.transform(Matrix.Translation((0, 0, 0.0035)))
    if tappeto:
        p.append(lastra("tappetino", 0.255, 0.215, 0.012, 0.0, 0.0032, "tessuto_nero", 0.0008, (0, 0.005)))
    unisci("Topo", p[:3])
    p = p[3:]
    p.append(tubo("cavo", [(0, 0.050, 0.010), (0.01, 0.12, 0.004), (-0.05, 0.25, 0.0035), (-0.05, 0.42, 0.0035)], 0.0016, "gomma"))
    unisci("Mouse", p)


# ------------------------------------------------------------- vita vissuta, nel sistema del piano (z = 0 sul piano)
def penna(p, x, y, gradi, colore, z=0.0045, lungh=0.142):
    M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(gradi), 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y")
    o = tornito("penna", [(0, -lungh / 2), (0.0010, -lungh / 2 + 0.001), (0.0038, -lungh / 2 + 0.013), (0.0042, -lungh / 2 + 0.016), (0.0042, lungh * 0.18), (0.0046, lungh * 0.18 + 0.001), (0.0046, lungh / 2 - 0.002), (0, lungh / 2)], colore, lati=14)
    c = box("clip", (0.0014, 0.0022, 0.036), (-0.0058, 0, lungh / 2 - 0.021), "alluminio", 0.0005, 1)
    for q in (o, c):
        q.data.transform(M)
        p.append(q)


def oggetti():
    """Quello che resta su un banco dopo mesi di notti. Origine: centro della scrivania del giocatore."""
    p = []
    # sottomano e blocco con appunti, a destra della tastiera
    p.append(lastra("blocco", 0.152, 0.213, 0.003, 0.0, 0.0085, "carta_bianca", 0.0006, (0.665, -0.120), math.radians(-13), n=2))
    p.append(carta("blocco", 0.150, 0.210, (0.665, -0.120, 0.0088), (0, 0, math.radians(-13)), 6, 0.004))
    biro = []  # la penna di chi gioca: si prende in mano e rotola
    penna(biro, 0, 0, 0, "penna_blu", 0)
    biro = unisci("Penna", biro)
    biro.location = (0.733, -0.150, 0.0135)
    biro.rotation_euler = (0, 0, math.radians(62))
    penna(p, 0.777, -0.045, 98, "evidenziatore", 0.0060, 0.118)
    # fogli appesi con il nastro al telaio bianco: dal corrente di mezzo in giù, e qualche post-it sul montante
    y = 0.478
    for n, x, z, w, h, r in (("alfabeto", -1.085, 0.475, 0.21, 0.297, 0.015), ("avviso2", 1.13, 0.490, 0.19, 0.269, -0.03)):
        p.append(carta(n, w, h, (x, y, z), (math.pi / 2, 0, 0), 4, -0.014))
        p[-1].data.transform(Matrix.Translation((x, y, z)) @ Matrix.Rotation(r, 4, "Y") @ Matrix.Translation((-x, -y, -z)))
        for s in (-1, 1):
            p.append(box("nastro", (0.020, 0.0006, 0.034), (x + s * (w / 2 - 0.018), y - 0.002, z + h / 2 - 0.006), "nastro", 0, rot=(0, s * 0.25, 0)))
    for i, (n, x, z, r) in enumerate((("postit1", -0.43, 0.560, 0.05), ("postit5", -0.432, 0.640, -0.07), ("postit3", -1.235, 0.640, 0.04), ("postit6", 1.235, 0.655, -0.05))):
        p.append(carta(n, 0.070, 0.070, (x, y - 0.008, z), (math.pi / 2 - 0.05, 0, r), 4, 0.010))
    # scatola di fazzoletti
    x, y, g = -1.100, 0.270, math.radians(14)
    M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(g, 4, "Z")
    pez = [box("scatola", (0.225, 0.115, 0.082), (0, 0, 0.041), "carta_bianca", 0.002, 1), carta("fazzoletti", 0.224, 0.080, (0, -0.0580, 0.041)),
           lastra("bocca", 0.13, 0.036, 0.017, 0.0818, 0.0826, "plastica_nera", 0)]
    vs, n = [], 14
    for i in range(n + 1):
        for j in range(n + 1):
            u, v = i / n * 2 - 1, j / n
            vs.append((u * (0.030 + 0.045 * v), 0.012 * math.sin(u * 5 + v * 2) * (0.4 + v) + 0.012 * v, 0.080 + 0.075 * v - 0.030 * v * u * u + 0.008 * math.sin(u * 7) * v))
    me = bpy.data.meshes.new("velo")
    me.from_pydata(vs, [], [(i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1) for i in range(n) for j in range(n)])
    velo = collega(me, "velo", "carta_bianca")
    sol = velo.modifiers.new("s", "SOLIDIFY")
    sol.thickness = 0.0008
    velo = G.applica(velo)
    liscia(velo, 80)
    pez.append(velo)
    for o in pez:
        o.data.transform(M)
    p += pez
    # flacone di gel con erogatore
    x, y = -0.870, 0.300
    p.append(tornito("flacone", [(0, 0), (0.029, 0), (0.032, 0.003), (0.032, 0.105), (0.028, 0.120), (0.013, 0.130), (0.012, 0.138), (0, 0.138)], "gel", (x, y, 0), 36, (1.0, 0.72)))
    p.append(cil("tappo", 0.0145, 0.016, (x, y, 0.146), "carta_bianca", lati=28))
    p.append(cil("stelo", 0.0045, 0.022, (x, y, 0.164), "carta_bianca", lati=14))
    p.append(box("becco", (0.013, 0.044, 0.009), (x, y - 0.013, 0.178), "carta_bianca", 0.0035, 2))
    p.append(carta("gel", 0.046, 0.070, (x, y - 0.0236, 0.058)))
    # borraccia di metallo
    x, y = 1.205, 0.075
    p.append(tornito("borraccia", [(0, 0), (0.033, 0), (0.036, 0.004), (0.036, 0.165), (0.031, 0.188), (0.021, 0.200), (0.020, 0.206), (0, 0.206)], "smalto", (x, y, 0), 44))
    p.append(tornito("tappo", [(0.0235, 0.203), (0.0240, 0.205), (0.0240, 0.232), (0.0215, 0.236), (0, 0.236)], "metallo_nero", (x, y, 0), 36))
    p.append(tubo("ansa", [(x - 0.020, y, 0.232), (x - 0.014, y, 0.252), (x + 0.014, y, 0.252), (x + 0.020, y, 0.232)], 0.0032, "metallo_nero"))
    # pacchetto di biscotti aperto, con briciole
    x, y, g = 0.985, -0.340, math.radians(24)
    M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(g, 4, "Z")
    vs, n = [], 12
    for i in range(n + 1):
        for j in range(n + 1):
            u, v = i / n * 2 - 1, j / n * 2 - 1
            gonfio = max(0, (1 - abs(u) ** 3) * (1 - abs(v) ** 2.4)) ** 0.5
            vs.append((u * 0.078, v * 0.036 * (1 - 0.08 * abs(u)), 0.002 + 0.024 * gonfio + 0.0014 * math.sin(u * 23 + v * 9) * gonfio))
    me = bpy.data.meshes.new("busta")
    me.from_pydata(vs, [], [(i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1) for i in range(n) for j in range(n)])
    uv = me.uv_layers.new(name="UVMap")
    u0, v0, u1, v1 = CARTE["biscotti"]
    for li, l in enumerate(me.loops):
        uv.data[li].uv = (u0 + (u1 - u0) * (l.vertex_index // (n + 1)) / n, v0 + (v1 - v0) * (l.vertex_index % (n + 1)) / n)
    b = collega(me, "busta", "carta_lucida")
    b["uv_ok"] = 1
    liscia(b, 80)
    pez = [b]
    for bx, by, rz in ((0.100, 0.006, 0.2), (0.118, -0.014, 0.0)):
        pez.append(tornito("biscotto", [(0, 0.001), (0.019, 0.001), (0.022, 0.004), (0.020, 0.008), (0, 0.0095)], "biscotto", (bx, by, 0.006 if rz else 0), 22))
    for _ in range(16):
        r = caso.uniform(0.0006, 0.0017)
        pez.append(box("briciola", (r * 2, r * 1.5, r), (caso.uniform(0.07, 0.15), caso.uniform(-0.05, 0.04), r / 2), "biscotto", 0))
    for o in pez:
        o.data.transform(M)
    p += pez
    unisci("Oggetti", p)


def foglio_protocollo():
    """Il promemoria dei protocolli appeso al telaio: il testo lo disegna il gioco, a seconda della chiamata."""
    w, h, k = 0.25, 0.354, 8
    me = bpy.data.meshes.new("foglio")
    me.from_pydata([((i / k - 0.5) * w, -0.012 * (1 - j / k) ** 2 - 0.004 * math.sin(i / k * 3.1), 0.472 + (j / k - 0.5) * h) for j in range(k + 1) for i in range(k + 1)], [],
                   [(j * (k + 1) + i, j * (k + 1) + i + 1, (j + 1) * (k + 1) + i + 1, (j + 1) * (k + 1) + i) for j in range(k) for i in range(k)])
    uv = me.uv_layers.new(name="UVMap")
    for li, l in enumerate(me.loops):
        uv.data[li].uv = (l.vertex_index % (k + 1) / k, l.vertex_index // (k + 1) / k)
    o = collega(me, "Foglio", "pagina")
    o["uv_ok"] = 1
    liscia(o, 80)
    unisci("Nastri", [box("nastro", (0.022, 0.0006, 0.036), (x, -0.007, 0.472 + h / 2 - 0.004), "nastro", 0, rot=(0, r, 0)) for x, r in ((-0.105, 0.3), (0.105, -0.2))])


def portapenne():
    p = [tornito("tazza", [(0, 0), (0.036, 0), (0.038, 0.002), (0.038, 0.096), (0.0365, 0.097), (0.0350, 0.095), (0.0350, 0.004), (0, 0.004)], "metallo_nero", lati=36)]
    for i, (c, h) in enumerate((("penna_blu", 0.142), ("fischietto", 0.150), ("penna_nera", 0.142), ("evidenziatore", 0.12), ("penna_nera", 0.16))):
        a = i * 1.3
        o = tornito("penna", [(0, 0), (0.004, 0.012), (0.0042, h), (0, h + 0.001)], c, lati=12)
        o.data.transform(Matrix.Translation((0.012 * math.cos(a), 0.012 * math.sin(a), 0.006)) @ Matrix.Rotation(0.14 + 0.03 * i, 4, Vector((-math.sin(a), math.cos(a), 0))))
        p.append(o)
    unisci("Portapenne", p)


def cavi():
    """Cavi di lampada e alimentatore, nel sistema della scrivania del giocatore: finiscono nel passacavi in fondo al piano."""
    p = [tubo("cavo", [(-0.640, 0.010, 0.753), (-0.690, 0.110, 0.745), (-0.745, 0.230, 0.7435), (-0.740, 0.340, 0.7435), *nel_foro((-0.710, 0.405), (-0.735, 0.360), 0.74)], 0.0030, "gomma"),
         tubo("cavo2", [(-0.262, 0.135, 0.748), (-0.270, 0.230, 0.744), (-0.250, 0.320, 0.7430), *nel_foro((-0.200, 0.405), (-0.240, 0.355), 0.74)], 0.0022, "plastica_bianca")]
    for x in (-0.710, -0.20):
        p.append(cil("passacavo", 0.034, 0.004, (x, 0.405, 0.7415), "plastica_nera", lati=32, smusso=0.0015))
        p.append(cil("foro", 0.022, 0.005, (x, 0.405, 0.7415), "gomma", lati=28, smusso=0))
    unisci("Cavi", p)


def sedia(testa_alta=True):
    """Sedia da operatore 24 ore: seduta sagomata, schienale in rete con telaio, poggiatesta, braccioli regolabili. Guarda +Y."""
    p = [cil("stelo", 0.025, 0.26, (0, 0, 0.27), "alluminio", lati=28), cil("camicia", 0.034, 0.12, (0, 0, 0.17), "plastica_nera", lati=28), cil("mozzo", 0.050, 0.060, (0, 0, 0.110), "metallo_nero", lati=32, smusso=0.008)]
    for i in range(5):
        a = math.tau * i / 5 + 0.3
        R = Matrix.Rotation(a, 4, "Z")
        o = estruso("razza", [(0.03, 0.092), (0.31, 0.066), (0.325, 0.070), (0.32, 0.080), (0.20, 0.108), (0.03, 0.135)], 0.040, "metallo_nero", 0.007)
        o.data.transform(R @ Matrix.Rotation(-math.pi / 2, 4, "Z"))
        p.append(o)
        for l in (-0.014, 0.014):
            o = cil("ruota", 0.030, 0.018, (0.31, l, 0.030), "gomma", rot=(math.pi / 2, 0, 0), lati=24, smusso=0.005)
            o.data.transform(R)
            p.append(o)
    p.append(box("meccanica", (0.20, 0.26, 0.055), (0, 0, 0.395), "plastica_nera", 0.016, 3))
    p.append(tubo("leva", [(0.09, 0.03, 0.395), (0.19, 0.04, 0.392), (0.24, 0.04, 0.388)], 0.006, "plastica_nera"))

    def cuscino(nome, f, nx, ny, materiale, spess, scala_uv=1.0):
        vs = [f(i / nx * 2 - 1, j / ny * 2 - 1) for j in range(ny + 1) for i in range(nx + 1)]
        me = bpy.data.meshes.new(nome)
        me.from_pydata(vs, [], [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)])
        o = collega(me, nome, materiale)
        s = o.modifiers.new("s", "SOLIDIFY")
        s.thickness, s.offset = spess, -1
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments = min(0.022, spess * 0.42), 2
        o = G.applica(o)
        liscia(o, 60)
        return o

    def tondo(u, v):  # quadrato -> superellisse
        k = (abs(u) ** 5 + abs(v) ** 5) ** 0.2
        m = max(abs(u), abs(v))
        s = m / k if k else 1
        return u * s, v * s

    def seduta(u, v):
        x, y = tondo(u, v)
        return (x * 0.252, y * 0.240 + 0.01, 0.497 - 0.018 * (1 - x * x) * (1 - y * y) + 0.020 * abs(x) ** 3 - 0.034 * max(0, y - 0.35) ** 2 * 2.2)
    p.append(cuscino("seduta", seduta, 14, 12, "tessuto_sedia", 0.075))

    def dorso(u, v):
        x, z = tondo(u, v)
        t = (z + 1) / 2
        larg = 0.235 - 0.045 * t ** 2.5 - 0.02 * (1 - t) ** 2
        return (x * larg, -0.232 - 0.095 * t + 0.070 * x * x + 0.032 * math.sin(t * math.pi * 1.45 + 0.1), 0.585 + 0.50 * t)
    p.append(cuscino("rete", dorso, 12, 14, "tessuto_nero", 0.020))
    bordo = [Vector(dorso(math.copysign(1, c) * abs(c) ** 0.35, math.copysign(1, s) * abs(s) ** 0.35)) for k in range(36) for c, s in [(math.cos(math.tau * k / 36), math.sin(math.tau * k / 36))]]
    p.append(tubo("telaio", [q + Vector((0, -0.010, 0)) for q in bordo], 0.011, "plastica_nera", True, ris=3))

    def testa(u, v):
        x, z = tondo(u, v)
        return (x * 0.135, -0.315 + 0.045 * x * x + 0.012 * z, 1.185 + z * 0.062)
    if testa_alta:
        p.append(cuscino("poggiatesta", testa, 12, 8, "tessuto_sedia", 0.045))
    p.append(tubo("spina", [(0, -0.10, 0.385), (0, -0.27, 0.41), (0, -0.315, 0.56), (0, -0.345, 0.82), (0, -0.350, 0.98)] + ([(0, -0.362, 1.05), (0, -0.352, 1.18)] if testa_alta else []), 0.019, "plastica_nera"))
    for z in (0.72, 0.98):
        p.append(tubo("traversa", [(-0.17, -0.265 - (z - 0.7) * 0.18, z), (0, -0.330 - (z - 0.7) * 0.1, z), (0.17, -0.265 - (z - 0.7) * 0.18, z)], 0.012, "plastica_nera"))
    for s in (-1, 1):
        p.append(tubo("br", [(s * 0.12, -0.02, 0.405), (s * 0.27, -0.02, 0.415), (s * 0.300, -0.02, 0.50), (s * 0.300, -0.02, 0.665)], 0.0150, "plastica_nera"))
        p.append(lastra("bracciolo", 0.088, 0.25, 0.036, 0.662, 0.690, "gomma", 0.009, (s * 0.297, 0.015)))
    unisci("Sedia", p)
