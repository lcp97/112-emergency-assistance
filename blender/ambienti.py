"""Gli ambienti: sala operativa, corridoio oltre la porta a vetro, zona caffè e bagno di servizio.

Stanza 11 x 9 m, alta 3 m, origine al centro del pavimento, videowall a +Y, finestre a -X.
Ogni funzione crea oggetti con nome: componi_sala.py decide come illuminarli.
"""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import genera_modelli as G
from genera_modelli import box, cil, collega, estruso, liscia, mat, origine, quad, sfera, tubo, unisci
from postazione import CARTE, carta, lastra, tornito

X, Y, H = 5.5, 4.5, 3.0  # semilati e altezza
FASCIA = 1.02  # fin dove arriva la vernice nei corridoi
PORTA = (1.0, 2.6)  # porta a vetro del corridoio, sulla parete est
BAGNO = (3.15, 4.0)  # porta del bagno, sulla parete sud
CAFFE = (-5.2, -2.9)  # mobile del caffè, sulla parete sud
VW, VH, VZ = 5.4, 1.52, 1.93
FINESTRE, FL, FB, FA = (-2.7, 0.0, 2.7), 2.1, 0.85, 2.45
caso = random.Random(9)


def piano_xy(nome, x0, y0, x1, y1, z, materiale, su=True, passo=None):
    me = bpy.data.meshes.new(nome)
    v = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
    me.from_pydata(v, [], [(0, 1, 2, 3) if su else (3, 2, 1, 0)])
    return collega(me, nome, materiale)


def parete(nome, asse, dove, a, b, z0, z1, verso, materiale, spess=0.0):
    """Pannello piano verticale: asse 'x' = piano a X costante. verso = +1/-1, lato visibile."""
    me = bpy.data.meshes.new(nome)
    q = [(a, z0), (b, z0), (b, z1), (a, z1)]
    v = [(dove, u, z) if asse == "x" else (u, dove, z) for u, z in q]
    f = (0, 1, 2, 3) if (asse == "x") == (verso > 0) else (3, 2, 1, 0)
    me.from_pydata(v, [], [f])
    return collega(me, nome, materiale)


def muro_dipinto(p, asse, dove, a, b, verso, vuoti=(), alto=H, chiari=()):
    """Parete di pannelli rossi; vuoti = (da, a, z0, z1); chiari = (da, a): colonne color crema."""
    tagli = sorted({a, b} | {x for v in (*vuoti, *chiari) for x in v[:2]})
    for u0, u1 in zip(tagli, tagli[1:]):
        fori = [v for v in vuoti if v[0] <= u0 + 1e-6 and v[1] >= u1 - 1e-6]
        pezzi = [(0.0, alto)]
        for _, _, z0, z1 in fori:
            pezzi = [q for s, e in pezzi for q in ((s, min(e, z0)), (max(s, z1), e)) if q[1] - q[0] > 1e-4]
        crema = any(c[0] <= u0 + 1e-6 and c[1] >= u1 - 1e-6 for c in chiari)
        for s, e in pezzi:
            p.append(parete("muro", asse, dove, u0, u1, s, e, verso, "crema" if crema else "vernice"))
            if not crema:  # giunti tra un pannello e l'altro
                n = round((u1 - u0) / 1.2)
                for k in range(1, n):
                    p.append(lungo("giunto", asse, dove, u0 + (u1 - u0) * k / n - 0.003, u0 + (u1 - u0) * k / n + 0.003, (s + e) / 2, 0.0012, e - s, verso, "metallo_nero", 0))


def lungo(nome, asse, dove, a, b, z, sp, alt, verso, materiale, smusso=0.002):
    """Listello orizzontale appoggiato a un muro, sporgente di sp."""
    c = dove + verso * sp / 2
    return box(nome, (sp, b - a, alt) if asse == "x" else (b - a, sp, alt), (c, (a + b) / 2, z) if asse == "x" else ((a + b) / 2, c, z), materiale, smusso, 1)


def stanza():
    # pavimento: due tinte di quadrotte, con una corsia di passaggio più chiara
    p = []
    xs, ys = [-X, -4.5, -2.5, 3.0, 4.5, X], [-Y, -3.75, -2.95, 3.0, 3.5, Y]
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            corsia = (j == 1) or (i == 4 and j >= 1)
            p.append(piano_xy("pav", xs[i], ys[j], xs[i + 1], ys[j + 1], 0, "moquette_chiara" if corsia else "moquette"))
    unisci("Pavimento", p)

    p = []
    muro_dipinto(p, "y", Y, -X, X, -1, chiari=[(-X, -X + 0.35), (-3.45, -3.05), (3.05, 3.45), (X - 0.35, X)])
    muro_dipinto(p, "y", -Y, -X, X, 1, [(BAGNO[0], BAGNO[1], 0, 2.1)], chiari=[(-2.02, -1.64), (2.55, 2.90), (X - 0.35, X)])
    muro_dipinto(p, "x", X, -Y, Y, -1, [(PORTA[0], PORTA[1], 0, 2.3)], chiari=[(-Y, -Y + 0.3), (0.78, 1.0), (2.6, 2.85), (Y - 0.3, Y)])
    muro_dipinto(p, "x", -X, -Y, Y, 1, [(c - FL / 2, c + FL / 2, FB, FA) for c in FINESTRE], chiari=[(-Y, -Y + 0.3), (-1.65, -1.05), (1.05, 1.65), (Y - 0.3, Y)])
    unisci("Pareti", p)

    d = []
    # battiscopa, canaline con prese
    tratti = [("y", Y, -X, X, -1), ("y", -Y, -X, BAGNO[0] - 0.07, 1), ("y", -Y, BAGNO[1] + 0.07, X, 1), ("x", X, -Y, PORTA[0] - 0.07, -1), ("x", X, PORTA[1] + 0.07, Y, -1), ("x", -X, -Y, Y, 1)]
    for a, dove, u0, u1, v in tratti:
        d.append(lungo("battiscopa", a, dove, u0, u1, 0.05, 0.014, 0.10, v, "metallo_nero"))
    for a, dove, u0, u1, v in ((("x", X, -Y, 0.93, -1)), ("y", -Y, -2.75, 3.05, 1)):
        d.append(lungo("canalina", a, dove, u0, u1, 0.30, 0.030, 0.075, v, "plastica_chiara", 0.004))
        n = int((u1 - u0) / 1.3)
        for k in range(n):
            u = u0 + 0.6 + k * 1.3
            for q in (-0.045, 0.045):
                c = dove + v * 0.032
                d.append(box("presa", (0.006, 0.070, 0.056) if a == "x" else (0.070, 0.006, 0.056), (c, u + q, 0.30) if a == "x" else (u + q, c, 0.30), "plastica_chiara", 0.003, 1))
                for h in (-0.012, 0, 0.012):
                    c2 = dove + v * 0.0355
                    d.append(cil("foro", 0.0035, 0.001, (c2, u + q + h, 0.30) if a == "x" else (u + q + h, c2, 0.30), "gomma", rot=(0, math.pi / 2, 0) if a == "x" else (math.pi / 2, 0, 0), lati=8, smusso=0))
    unisci("Finiture", d)

    # finestre: telaio, davanzale, tenda a rullo a metà. I montanti si fermano contro i traversi: due facce una sull'altra escono nere dal calcolo delle luci
    f, v = [], []
    for c in FINESTRE:
        x, zc, h = -X - 0.11, (FB + FA) / 2, FA - FB
        for s in (-1, 1):  # spallette
            f.append(parete("spalla", "y", c + s * FL / 2, -X - 0.20, -X, FB, FA, -s, "intonaco"))
        f.append(piano_xy("cielino", -X - 0.20, c - FL / 2, -X, c + FL / 2, FA, "intonaco", False))
        for s in (-1, 1):
            f.append(box("tel", (0.065, 0.060, h - 0.119), (x, c + s * (FL / 2 - 0.03), zc), "telaio_rosso", 0.004, 1))
            f.append(box("tel", (0.065, FL, 0.060), (x, c, zc + s * (h / 2 - 0.03)), "telaio_rosso", 0.004, 1))
        f.append(box("mont", (0.055, 0.070, h), (x, c, zc), "telaio_rosso", 0.004, 1))
        f.append(lastra("davanzale", 0.30, FL + 0.10, 0.012, FB - 0.030, FB, "davanzale", 0.004, (-X - 0.05, c), n=3))
        f.append(box("rosetta", (0.012, 0.030, 0.070), (x + 0.036, c + 0.035, zc - 0.1), "alluminio", 0.004, 1))
        f.append(box("maniglia", (0.018, 0.020, 0.125), (x + 0.062, c + 0.035, zc - 0.145), "alluminio", 0.006, 2))
        v.append(box("vetro", (0.006, FL - 0.06, h - 0.06), (x, c, zc), "vetro", 0))
        giu = {-2.7: 0.26, 0.0: 0.34, 2.7: 0.52}[c]
        f.append(cil("rullo", 0.028, FL - 0.02, (-X - 0.035, c, FA - 0.035), "plastica_chiara", rot=(math.pi / 2, 0, 0), lati=20))
        f.append(box("telo", (0.003, FL - 0.07, giu), (-X - 0.035, c, FA - 0.03 - giu / 2), "tenda", 0))
        f.append(box("peso", (0.012, FL - 0.07, 0.024), (-X - 0.035, c, FA - 0.03 - giu), "alluminio", 0.003, 1))
        f.append(tubo("catenella", [(-X - 0.02, c + FL / 2 - 0.05, FA - 0.05), (-X - 0.02, c + FL / 2 - 0.045, 1.35), (-X - 0.02, c + FL / 2 - 0.03, 1.33), (-X - 0.02, c + FL / 2 - 0.02, FA - 0.05)], 0.0022, "plastica_chiara", morbido=False))
    for z in (0.18, 0.30, 0.42, 0.54):  # termosifoni sotto le finestre
        for c in FINESTRE:
            f.append(box("radiatore", (0.055, 1.5, 0.095), (-X + 0.055, c, z), "plastica_chiara", 0.014, 2))
    unisci("Finestre", f)
    unisci("Vetri", v)


def soffitto():
    p = [piano_xy("sof", -X, -Y, X, Y, H, "soffitto", False)]
    for i in range(1, int(2 * X / 0.6) + 1):  # struttura a T con spessore: i pannelli restano incassati
        p.append(box("t", (0.024, 2 * Y, 0.010), (-X + i * 0.6, 0, H - 0.005), "plastica_chiara", 0.0015, 1))
    for j in range(1, int(2 * Y / 0.6)):
        p.append(box("t", (2 * X, 0.024, 0.010), (0, -Y + j * 0.6, H - 0.0045), "plastica_chiara", 0.0015, 1))
    cella = lambda i, j: (-X + (i + 0.5) * 0.6, -Y + (j + 0.5) * 0.6)  # noqa: E731
    spenti = [(4, 4), (4, 8), (4, 11), (9, 4), (9, 8), (13, 4), (13, 8), (13, 11)]
    for i, j in spenti:  # pannelli LED spenti: di notte si lavora con le lampade
        x, y = cella(i, j)
        p.append(box("cornice", (0.585, 0.585, 0.012), (x, y, H - 0.006), "plastica_chiara", 0.002, 1))
        p.append(box("opale", (0.545, 0.545, 0.004), (x, y, H - 0.0125), "opale_acceso" if any(abs(x - a) + abs(y - b) < 0.01 for a, b in MINIMO) else "opale", 0))
    for i, j in ((6, 2), (2, 7), (16, 7), (10, 12)):  # bocchette d'aria
        x, y = cella(i, j)
        p.append(box("bocca", (0.585, 0.585, 0.008), (x, y, H - 0.004), "gomma", 0))
        for k in range(4):
            r = 0.585 - k * 0.135
            for s in (-1, 1):
                p.append(box("aletta", (r, 0.034, 0.004), (x, y + s * (r / 2 - 0.018), H - 0.014), "plastica_chiara", 0, rot=(s * 0.55, 0, 0)))
                p.append(box("aletta", (0.034, r, 0.004), (x + s * (r / 2 - 0.018), y, H - 0.014), "plastica_chiara", 0, rot=(0, -s * 0.55, 0)))
    for i, j in ((3, 5), (11, 6), (15, 3), (7, 10)):  # rivelatori di fumo
        x, y = cella(i, j)
        p.append(tornito("rivelatore", [(0.052, 0), (0.052, -0.012), (0.046, -0.022), (0.036, -0.026), (0.032, -0.040), (0, -0.044)], "plastica_chiara", (x, y, H), 28))
    for i, j in ((5, 6), (12, 9), (12, 2)):  # altoparlanti
        x, y = cella(i, j)
        p.append(tornito("altoparlante", [(0.105, 0), (0.105, -0.006), (0.098, -0.010), (0.092, -0.006), (0, -0.012)], "plastica_grigia", (x, y, H), 36))
    unisci("Soffitto", p)
    l = []
    for x, y in FARETTI:
        p2 = tornito("ghiera", [(0.062, 0), (0.062, -0.006), (0.050, -0.009), (0.044, 0.004)], "plastica_chiara", (x, y, H - 0.001), 32)
        p2.name = "Ghiera"
        l.append(cil("pl", 0.044, 0.002, (x, y, H - 0.002), "luce_soffitto", lati=28, smusso=0))
    unisci("Plafoniere", l)


MINIMO = [(-X + (i + 0.5) * 0.6, -Y + (j + 0.5) * 0.6) for i, j in ((4, 4), (4, 11), (13, 4), (13, 11), (9, 8))]  # cinque dei pannelli spenti restano accesi al minimo
FARETTI = [(-4.1, -3.55), (-1.15, -1.58), (-0.3, -3.35), (2.5, -3.35), (4.9, 0.0), (4.9, 1.8)]  # poche luci basse sui passaggi


def parete_nord():
    """Videowall incassato nei pannelli rossi, con luce radente nascosta dietro, sopra un mobile basso."""
    d, gola = [], []
    # mobile basso continuo con ante e fessura
    m = [box("mobile", (2 * X - 0.02, 0.36, 0.52), (0, Y - 0.19, 0.36), "vernice_scura", 0.003, 1), lastra("top", 2 * X - 0.01, 0.39, 0.006, 0.620, 0.645, "piano", 0.002, (0, Y - 0.20), n=2),
         box("zoccolo", (2 * X - 0.02, 0.30, 0.10), (0, Y - 0.16, 0.05), "metallo_nero", 0)]
    for i in range(1, 14):
        m.append(box("fuga", (0.005, 0.004, 0.50), (-X + i * 2 * X / 14, Y - 0.371, 0.36), "gomma", 0))
    d += m
    d.append(box("vw", (VW + 0.05, 0.075, VH + 0.05), (0, Y - 0.085, VZ), "plastica_nera", 0.004, 1))
    for z in (VZ - VH / 2 - 0.085, VZ + VH / 2 + 0.085):
        gola.append(box("gola", (VW, 0.010, 0.010), (0, Y - 0.030, z), "luce_calda", 0))
    unisci("Dettagli", d)
    unisci("Gola", gola)
    quad("Videowall", VW, VH, (0, Y - 0.1245, VZ), "schermo")
    g = [box("giunto", (0.0025, 0.0012, VH), (x, Y - 0.1249, VZ), "plastica_nera", 0) for x in (-VW / 4, 0, VW / 4)]
    g.append(box("giunto", (VW, 0.0012, 0.0025), (0, Y - 0.1249, VZ), "plastica_nera", 0))
    unisci("Giunti", g)


def acustica():
    """Pannelli fonoassorbenti in tessuto, a composizione irregolare, su parete est e sud."""
    d = []
    for y, l, z, h, m in ((-3.35, 1.18, 1.98, 1.30, "pannello"), (-2.12, 1.18, 1.98, 1.30, "pannello_acceso"), (-0.89, 1.18, 1.98, 1.30, "pannello"), (0.24, 1.0, 1.98, 1.30, "pannello"), (3.62, 1.3, 1.98, 1.30, "pannello")):
        d.append(box("pan", (0.042, l, h), (X - 0.022, y, z), m, 0.012, 3))
    unisci("Acustica", d)


def corridoio():
    """Porta a vetro con infisso nero e corridoio illuminato: solo quello che si vede dalla sala."""
    a, b = PORTA
    p = [piano_xy("pav", X, a - 1.6, X + 1.9, b + 1.6, 0, "linoleum"), piano_xy("sof", X, a - 1.6, X + 1.9, b + 1.6, 2.7, "soffitto", False)]
    p.append(parete("fondo", "x", X + 1.9, a - 1.6, b + 1.6, FASCIA, 2.7, -1, "intonaco"))
    p.append(parete("fondo", "x", X + 1.9, a - 1.6, b + 1.6, 0, FASCIA, -1, "vernice"))
    for y, v in ((a - 1.6, 1), (b + 1.6, -1)):
        p.append(parete("lato", "y", y, X, X + 1.9, 0, 2.7, v, "intonaco"))
    p.append(parete("dentro", "x", X + 0.14, a - 1.6, a, 0, 2.7, 1, "intonaco"))
    p.append(parete("dentro", "x", X + 0.14, b, b + 1.6, 0, 2.7, 1, "intonaco"))
    p.append(lungo("corrimano", "x", X + 1.9, a - 1.5, b + 1.5, 0.92, 0.045, 0.11, -1, "rovere", 0.012))
    p.append(lungo("battiscopa", "x", X + 1.9, a - 1.6, b + 1.6, 0.05, 0.014, 0.10, -1, "metallo_nero"))
    p.append(box("porta", (0.04, 0.92, 2.08), (X + 1.885, 1.15, 1.04), "porta", 0.004, 1))
    for s in (-1, 1):
        p.append(box("stipite", (0.06, 0.06, 2.14), (X + 1.88, 1.15 + s * 0.49, 1.07), "metallo_nero", 0.003, 1))
    p.append(box("stipite", (0.06, 1.04, 0.06), (X + 1.88, 1.15, 2.13), "metallo_nero", 0.003, 1))
    p.append(tubo("maniglia", [(X + 1.86, 0.78, 1.02), (X + 1.81, 0.78, 1.02), (X + 1.81, 0.90, 1.02)], 0.009, "alluminio"))
    p.append(carta("piantina", 0.42, 0.297, (X + 1.892, 2.15, 1.60), (math.pi / 2, 0, -math.pi / 2)))
    p.append(box("panca", (0.40, 1.1, 0.045), (X + 1.66, 2.55, 0.45), "rovere", 0.010, 2))
    for y in (2.12, 2.98):
        p.append(box("gamba", (0.34, 0.04, 0.42), (X + 1.66, y, 0.215), "metallo_nero", 0.003, 1))
    # infisso verso la sala
    for y in (a + 0.03, b - 0.03):
        p.append(box("inf", (0.18, 0.06, 2.241), (X + 0.06, y, 1.1205), "telaio_rosso", 0.003, 1))
    p.append(box("inf", (0.18, b - a, 0.06), (X + 0.06, (a + b) / 2, 2.27), "telaio_rosso", 0.003, 1))
    m = a + 0.06 + 0.94  # anta apribile e vetro fisso
    p.append(box("inf", (0.12, 0.05, 2.24), (X + 0.06, m, 1.12), "telaio_rosso", 0.003, 1))
    for y0, y1 in ((a + 0.06, m - 0.025), (m + 0.025, b - 0.06)):
        for z, h in ((0.05, 0.10), (2.21, 0.07)):
            p.append(box("trav", (0.045, y1 - y0, h), (X + 0.06, (y0 + y1) / 2, z), "telaio_rosso", 0.002, 1))
        for y in (y0 + 0.025, y1 - 0.025):
            p.append(box("mont", (0.045, 0.05, 2.077), (X + 0.06, y, 1.1375), "telaio_rosso", 0.002, 1))
    p.append(tubo("maniglione", [(X + 0.035, m - 0.075, 0.82), (X - 0.012, m - 0.075, 0.84), (X - 0.012, m - 0.075, 1.30), (X + 0.035, m - 0.075, 1.32)], 0.011, "alluminio"))
    p.append(carta("tirare", 0.11, 0.030, (X + 0.032, m - 0.16, 1.40), (math.pi / 2, 0, -math.pi / 2)))
    unisci("Corridoio", p)
    v = [box("vetro", (0.008, y1 - y0 - 0.09, 2.06), (X + 0.06, (y0 + y1) / 2, 1.14), "vetro", 0) for y0, y1 in ((a + 0.06, m - 0.025), (m + 0.025, b - 0.06))]
    unisci("Cristalli", v)
    unisci("LuceCorridoio", [box("l", (0.55, 1.15, 0.01), (X + 1.0, y, 2.694), "luce_fredda", 0) for y in (0.4, 1.8, 3.2)])
    # uscita d'emergenza sopra la porta
    e = [box("cassa", (0.052, 0.40, 0.17), (X - 0.028, (a + b) / 2, 2.52), "plastica_chiara", 0.006, 2)]
    unisci("CassaUscita", e)
    unisci("Uscita", [carta("uscita", 0.375, 0.150, (X - 0.0555, (a + b) / 2, 2.52), (math.pi / 2, 0, -math.pi / 2))])


def lavagna():
    x, z = -0.75, 1.72
    d = [box("cornice", (1.64, 0.022, 1.04), (x, -Y + 0.013, z), "alluminio", 0.005, 2), box("vaschetta", (1.0, 0.055, 0.014), (x, -Y + 0.045, z - 0.50), "alluminio", 0.004, 1)]
    d.append(carta("lavagna", 1.60, 1.00, (x, -Y + 0.0247, z), (math.pi / 2, 0, math.pi)))
    for k, c in enumerate(("penna_nera", "penna_blu", "fischietto")):
        d.append(cil("pennarello", 0.009, 0.13, (x - 0.30 + k * 0.16, -Y + 0.045, z - 0.484), c, rot=(0, math.pi / 2, 0.05 * k), lati=14))
    d.append(box("cancellino", (0.12, 0.045, 0.032), (x + 0.36, -Y + 0.047, z - 0.477), "tessuto_blu", 0.006, 1))
    for q, n in (((0.68, 0.40), "postit4"), ((0.60, -0.30), "postit6")):
        d.append(carta(n, 0.076, 0.076, (x - q[0], -Y + 0.0265, z + q[1]), (math.pi / 2, 0, math.pi + 0.06), 2, 0.004))
    unisci("Lavagna", d)


def _giacca(p, x, y, z, colore, seme, banda=False):
    """Giacca appesa per il colletto: spalle cadenti, pieghe, cerniera, maniche."""
    r = random.Random(seme)
    f = [r.uniform(0, 6) for _ in range(6)]
    fascia = mat("catarifrangente")

    def pelle(nome, griglia, chiuso, bande):
        n = len(griglia[0])
        fs = [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(len(griglia) - 1) for i in range(n)]
        if chiuso:
            fs.append(tuple(range(n)))
        me = bpy.data.meshes.new(nome)
        me.from_pydata([v for q in griglia for v in q], [], fs)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        o = collega(me, nome, colore)
        if banda:
            o.data.materials.append(fascia)
            for q in o.data.polygons:
                if q.index // n in bande:
                    q.material_index = 1
        liscia(o, 180)
        p.append(o)
    corpo, n, m = [], 44, 30
    for j in range(m + 1):
        t = j / m
        spalla = min(1, t / 0.16)
        larg = 0.058 + 0.140 * spalla ** 0.75 + 0.022 * t
        prof = 0.040 + 0.045 * spalla + 0.016 * math.sin(t * 3)
        riga = []
        for i in range(n):
            a = math.tau * i / n
            c, s = math.cos(a), math.sin(a)
            onda = min(1, t * 2.5) * (0.010 * math.sin(6 * a + f[0] + 2.4 * t) + 0.007 * math.sin(11 * a + f[1] - 3 * t)) + 0.005 * math.sin(16 * t + 2 * a + f[2]) * spalla
            cerniera = -0.012 * math.exp(-((a - math.pi / 2) / 0.07) ** 2) * min(1, t * 5)
            riga.append((x + (larg + onda) * math.copysign(abs(c) ** 0.8, c), y + 0.085 + (prof + onda + cerniera) * s, z - 0.045 - 0.68 * t - 0.055 * abs(c) * spalla * (1 - t) - 0.010 * math.cos(2 * a + f[3]) * t))
        corpo.append(riga)
    pelle("giacca", corpo, True, (15, 16, 22, 23))
    p.append(tubo("colletto", [(x + 0.060 * math.cos(k * math.tau / 10), y + 0.080 + 0.045 * math.sin(k * math.tau / 10), z - 0.040 + 0.012 * math.sin(k * math.tau / 10)) for k in range(10)], 0.017, colore, True, ris=3))
    for s in (-1, 1):
        manica, n2, m2 = [], 18, 22
        for j in range(m2 + 1):
            t = j / m2
            cx = x + s * (0.150 + 0.085 * min(1, t * 3.2) ** 0.7 + 0.008 * math.sin(t * 5 + f[4]))
            cy, cz = y + 0.085 + 0.022 * math.sin(t * 2.6 + f[5]), z - 0.105 - 0.60 * t
            raggio = 0.062 - 0.020 * t + 0.004 * math.sin(t * 34 + f[4])
            manica.append([(cx + raggio * math.cos(math.tau * i / n2), cy + raggio * 0.85 * math.sin(math.tau * i / n2) + 0.004 * math.sin(t * 27 + i), cz + 0.03 * -s * math.cos(math.tau * i / n2) * (1 - t)) for i in range(n2)])
        pelle("manica", manica, True, (11, 12, 16, 17))


def arredi():
    p = []
    # appendiabiti a parete
    x0 = 1.95
    p.append(box("asse", (1.0, 0.022, 0.12), (x0 + 0.42, -Y + 0.012, 1.80), "rovere", 0.004, 2))
    for k in range(5):
        p.append(tubo("gancio", [(x0 + 0.02 + k * 0.2, -Y + 0.02, 1.80), (x0 + 0.02 + k * 0.2, -Y + 0.075, 1.785), (x0 + 0.02 + k * 0.2, -Y + 0.085, 1.825)], 0.0055, "metallo_nero"))
    _giacca(p, x0 + 0.02 + 0.02, -Y + 0.02, 1.80, "tessuto_blu", 1)
    _giacca(p, x0 + 0.62, -Y + 0.02, 1.80, "alta_vis", 2, True)
    unisci("Appendiabiti", p)

    # scaffale con faldoni, angolo sud-est
    p, sx, sy = [], X - 0.20, -3.55
    for z in (0.12, 0.50, 0.88, 1.26):
        p.append(box("ripiano", (0.34, 1.30, 0.022), (sx, sy, z), "rovere", 0.003, 1))
    for dx in (-0.16, 0.16):
        for dy in (-0.64, 0.64):
            p.append(box("montante", (0.024, 0.024, 1.36), (sx + dx, sy + dy, 0.68), "metallo_nero", 0.002, 1))
    i = 0
    for z in (0.131, 0.511, 0.891):
        y = sy - 0.60
        while y < sy + 0.54:
            if caso.random() < 0.13:
                y += caso.uniform(0.06, 0.16)
                continue
            l, h = 0.072, 0.315
            inc = 0.0 if caso.random() < 0.86 else 0.10
            c = ("faldone_blu", "faldone_grigio", "faldone_rosso", "faldone_verde", "faldone_grigio", "faldone_blu")[(i * 7 + int(z * 9)) % 6]
            p.append(box("faldone", (0.27, l, h), (sx + 0.02, y + l / 2 + inc * 0.1, z + h / 2), c, 0.004, 1, rot=(-inc, 0, 0)))
            p.append(carta(f"dorso{(i * 7 + int(z * 9)) % 6 + 1}", 0.052, 0.19, (sx - 0.1165, y + l / 2 + inc * 0.1, z + h / 2 + 0.03), (math.pi / 2 , 0, -math.pi / 2)))
            p.append(tornito("anello", [(0.008, 0), (0.012, 0), (0.012, 0.002), (0.008, 0.002)], "alluminio", lati=16))
            p[-1].data.transform(Matrix.Translation((sx - 0.1155, y + l / 2, z + 0.062)) @ Matrix.Rotation(-math.pi / 2, 4, "Y"))
            y += l + 0.004 + inc * 0.35
            i += 1
    p.append(box("scatola", (0.28, 0.38, 0.20), (sx, sy - 0.35, 1.372), "cartone", 0.004, 1))
    p.append(box("nastro", (0.284, 0.05, 0.202), (sx, sy - 0.35, 1.372), "carta_bianca", 0.004, 1))
    unisci("Scaffale", p)

    # stampante su mobiletto, parete est
    p, sx, sy = [], X - 0.29, -2.35
    p.append(box("mobiletto", (0.50, 0.62, 0.60), (sx, sy, 0.33), "vernice_scura", 0.004, 1))
    p.append(box("fuga", (0.004, 0.60, 0.004), (sx - 0.251, sy, 0.42), "gomma", 0))
    p.append(box("maniglia", (0.012, 0.14, 0.012), (sx - 0.258, sy, 0.50), "alluminio", 0.003, 1))
    p.append(box("corpo", (0.44, 0.52, 0.29), (sx, sy, 0.775), "plastica_chiara", 0.020, 3))
    p.append(box("cassetto", (0.03, 0.46, 0.075), (sx - 0.215, sy, 0.675), "plastica_grigia", 0.006, 1))
    p.append(box("bocca", (0.05, 0.36, 0.055), (sx - 0.205, sy, 0.800), "gomma", 0.004, 1))
    p.append(box("coperchio", (0.42, 0.50, 0.055), (sx, sy, 0.948), "plastica_grigia", 0.014, 2))
    p.append(box("pannello", (0.075, 0.16, 0.014), (sx - 0.235, sy + 0.16, 0.925), "vetro_nero", 0.003, 1, rot=(0, -0.5, 0)))
    p.append(box("fogli", (0.16, 0.21, 0.006), (sx - 0.275, sy, 0.785), "carta_bianca", 0.001, 1, rot=(0, -0.10, 0)))
    unisci("Stampante", p)

    # erogatore d'acqua con boccione, vicino al caffè
    p, sx, sy = [], -2.45, -Y + 0.21
    p.append(box("corpo", (0.30, 0.32, 0.96), (sx, sy, 0.49), "plastica_chiara", 0.022, 3))
    p.append(box("nicchia", (0.21, 0.06, 0.22), (sx, sy + 0.148, 0.76), "plastica_grigia", 0.012, 2))
    for dx, c in ((-0.045, "penna_blu"), (0.045, "fischietto")):
        p.append(cil("rubinetto", 0.010, 0.035, (sx + dx, sy + 0.185, 0.80), "plastica_chiara", lati=16))
        p.append(box("leva", (0.022, 0.018, 0.010), (sx + dx, sy + 0.190, 0.822), c, 0.003, 1))
    p.append(box("griglia", (0.17, 0.07, 0.010), (sx, sy + 0.165, 0.655), "metallo_nero", 0.002, 1))
    p.append(tornito("boccione", [(0, 0.965), (0.050, 0.970), (0.060, 1.000), (0.128, 1.045), (0.133, 1.060), (0.133, 1.120), (0.128, 1.130), (0.133, 1.140), (0.133, 1.215), (0.128, 1.225), (0.133, 1.235), (0.133, 1.310), (0.120, 1.330), (0, 1.335)], "acqua", (sx, sy, 0), 40))
    unisci("Erogatore", p)

    # cestini, cassetta di pronto soccorso, cartelli
    p = []
    for x, y, c in ((-2.05, -4.27, "faldone_blu"), (-1.76, -4.27, "faldone_grigio")):
        p.append(tornito("cestino", [(0, 0.005), (0.105, 0.005), (0.110, 0.010), (0.135, 0.375), (0.140, 0.385), (0.132, 0.385), (0.107, 0.020), (0, 0.020)], c, (x, y, 0), 32))
        for k in range(4):
            r = random.Random(k + int(x * 100))
            o = sfera("carta", 0.038, (x + r.uniform(-0.05, 0.05), y + r.uniform(-0.05, 0.05), 0.29 + 0.022 * k), "carta_bianca")
            for v in o.data.vertices:
                v.co += Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1))) * 0.0045
            p.append(o)
    p.append(tornito("cestino", [(0, 0.005), (0.105, 0.005), (0.110, 0.010), (0.130, 0.300), (0.134, 0.306), (0.126, 0.306), (0.107, 0.020), (0, 0.020)], "metallo_nero", (0.62, -2.05, 0), 32))
    p.append(box("cassetta", (0.10, 0.34, 0.28), (X - 0.055, 2.98, 1.62), "carta_bianca", 0.008, 2))
    p.append(carta("soccorso", 0.13, 0.13, (X - 0.1058, 2.98, 1.62), (math.pi / 2, 0, -math.pi / 2)))
    p.append(carta("estintore", 0.17, 0.17, (X - 0.004, 2.98, 2.02), (math.pi / 2, 0, -math.pi / 2)))
    p.append(carta("avviso3", 0.21, 0.297, (2.99, -Y + 0.004, 1.60), (math.pi / 2, 0, math.pi)))
    for a in ((X - 0.008, 0.86, 1.12, "x"), (BAGNO[1] + 0.17, -Y + 0.008, 1.12, "y")):  # interruttori
        q = (0.012, 0.115, 0.075) if a[3] == "x" else (0.115, 0.012, 0.075)
        p.append(box("placca", q, a[:3], "plastica_chiara", 0.004, 2))
        for k in (-0.028, 0.0, 0.028):
            q = (0.006, 0.022, 0.045) if a[3] == "x" else (0.022, 0.006, 0.045)
            c = (a[0] - 0.007, a[1] + k, a[2]) if a[3] == "x" else (a[0] + k, a[1] + 0.007, a[2])
            p.append(box("tasto", q, c, "carta_bianca", 0.002, 1))
    unisci("Cose", p)


# ------------------------------------------------------------- zona caffè
def caffe():
    a, b = CAFFE
    L, xc, y0 = b - a, (a + b) / 2, -Y
    p = [box("corpo", (L - 0.01, 0.56, 0.76), (xc, y0 + 0.285, 0.48), "vernice_scura", 0.003, 1), box("zoccolo", (L - 0.02, 0.50, 0.10), (xc, y0 + 0.25, 0.05), "metallo_nero", 0)]
    p.append(lastra("top", L + 0.02, 0.61, 0.008, 0.862, 0.895, "rovere", 0.004, (xc, y0 + 0.306), n=2))
    ante = 4
    for i in range(ante):  # la quarta è il frigo
        w = L / ante
        x = a + w * (i + 0.5)
        if i == 3:
            p.append(box("frigo", (w - 0.02, 0.022, 0.74), (x, y0 + 0.576, 0.48), "alluminio", 0.006, 2))
            p.append(box("maniglia", (0.014, 0.028, 0.34), (x - w / 2 + 0.05, y0 + 0.602, 0.60), "metallo_nero", 0.005, 2))
        else:
            p.append(box("anta", (w - 0.006, 0.018, 0.745), (x, y0 + 0.574, 0.48), "vernice_scura", 0.003, 1))
            p.append(box("gola", (w - 0.08, 0.004, 0.012), (x, y0 + 0.5845, 0.835), "gomma", 0))
    # paraschizzi e pensile
    p.append(parete("paraschizzi", "y", y0 + 0.004, a - 0.01, b + 0.01, 0.895, 1.50, 1, "piastrelle"))
    p.append(box("pensile", (L - 0.01, 0.34, 0.62), (xc, y0 + 0.172, 1.81), "vernice_scura", 0.003, 1))
    for i in range(ante):
        w = L / ante
        x = a + w * (i + 0.5)
        if i in (1, 2):  # vano a giorno
            continue
        p.append(box("anta", (w - 0.006, 0.018, 0.612), (x, y0 + 0.351, 1.81), "vernice_scura", 0.003, 1))
    p.append(box("vano", (L / 2 - 0.02, 0.012, 0.58), (xc, y0 + 0.345, 1.81), "rovere", 0.0, 1))
    unisci("MobileCaffe", p)
    unisci("LuceCaffe", [box("strip", (L - 0.10, 0.012, 0.006), (xc, y0 + 0.30, 1.497), "luce_calda", 0)])

    p, z = [], 0.895
    # bacheca di sughero a destra del pensile (verso l'erogatore)
    bx = -2.42
    p.append(box("sughero", (0.72, 0.016, 0.62), (bx, y0 + 0.009, 1.86), "sughero", 0.002, 1))
    for s in (-1, 1):
        p.append(box("bordo", (0.74, 0.024, 0.020), (bx, y0 + 0.012, 1.86 + s * 0.31), "rovere", 0.003, 1))
        p.append(box("bordo", (0.020, 0.024, 0.62), (bx + s * 0.36, y0 + 0.012, 1.86), "rovere", 0.003, 1))
    for n, x, zz, w, h, r in (("avviso1", 0.22, 0.05, 0.19, 0.269, 0.03), ("avviso2", -0.02, 0.00, 0.19, 0.269, -0.025), ("postit3", -0.24, 0.17, 0.076, 0.076, 0.05), ("postit5", -0.26, 0.03, 0.076, 0.076, -0.07)):
        p.append(carta(n, w, h, (bx + x, y0 + 0.0185, 1.86 + zz), (math.pi / 2, 0, math.pi + 0.0 * r), 3, 0.006))
        p.append(sfera("puntina", 0.0055, (bx + x, y0 + 0.021, 1.86 + zz + h / 2 - 0.012), "fischietto", (1, 0.7, 1)))
    unisci("Bacheca", p)

    p = []
    # portacialde a torre con cialde colorate
    x, y = -4.22, y0 + 0.24
    p.append(cil("base", 0.070, 0.010, (x, y, z + 0.005), "metallo_nero", lati=36))
    p.append(cil("asta", 0.005, 0.30, (x, y, z + 0.155), "alluminio", lati=14))
    p.append(sfera("pomello", 0.011, (x, y, z + 0.31), "alluminio"))
    for r in range(5):
        for k in range(6):
            t = math.tau * k / 6 + r * 0.2
            if (r * 5 + k * 3) % 11 == 0:
                continue
            o = tornito("cialda", [(0, 0), (0.0115, 0), (0.0150, 0.020), (0.0180, 0.0215), (0.0180, 0.0225), (0, 0.0225)], ("cialda_viola", "cialda_oro", "cialda_verde", "cialda_rossa")[(r + k) % 4], lati=20)
            o.data.transform(Matrix.Translation((x + 0.030 * math.cos(t), y + 0.030 * math.sin(t), z + 0.038 + r * 0.050)) @ Matrix.Rotation(t, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y"))
            p.append(o)
    p.append(box("scatola", (0.17, 0.10, 0.066), (-4.44, y0 + 0.16, z + 0.033), "cartone_scuro", 0.002, 1))
    p.append(carta("cialde", 0.165, 0.062, (-4.44, y0 + 0.2112, z + 0.033), (math.pi / 2, 0, math.pi)))
    # tazzine impilate, zuccheriera, bicchieri, cucchiaini, succulenta sul ripiano
    for i, (cx, cy) in enumerate(((-3.33, 0.20), (-3.24, 0.27), (-3.22, 0.16))):
        for k in range((3, 2, 3)[i]):
            _tazzina(p, (cx, y0 + cy, z + k * 0.036), caso.uniform(0, 6))
    p.append(tornito("zuccheriera", [(0, 0), (0.038, 0), (0.043, 0.006), (0.043, 0.068), (0.040, 0.074), (0, 0.074)], "ceramica", (-3.48, y0 + 0.17, z), 36))
    p.append(tornito("coperchio", [(0.041, 0.074), (0.038, 0.082), (0.008, 0.088), (0.007, 0.096), (0.010, 0.102), (0, 0.105)], "rovere", (-3.48, y0 + 0.17, z), 36))
    p.append(tornito("bicchiere", [(0, 0), (0.030, 0), (0.034, 0.10), (0.032, 0.10), (0.028, 0.004), (0, 0.004)], "alluminio", (-3.60, y0 + 0.14, z), 28))
    for k in range(6):
        t = k * 1.05
        p.append(tubo("cucchiaino", [(-3.60 + 0.008 * math.cos(t), y0 + 0.14 + 0.008 * math.sin(t), z + 0.008), (-3.60 + 0.030 * math.cos(t), y0 + 0.14 + 0.030 * math.sin(t), z + 0.145)], 0.0018, "alluminio", morbido=False))
    p.append(lastra("vassoio", 0.30, 0.20, 0.02, z, z + 0.010, "metallo_nero", 0.003, (-3.29, y0 + 0.21)))
    for k in range(3):  # tovaglioli
        p.append(box("tovaglioli", (0.12, 0.12, 0.012), (-4.86, y0 + 0.22, z + 0.006 + k * 0.012), "carta_bianca", 0.002, 1, rot=(0, 0, 0.05 * k)))
    p.append(tornito("bollitore", [(0, 0), (0.078, 0), (0.080, 0.006), (0.076, 0.012), (0.074, 0.02), (0.062, 0.17), (0.058, 0.185), (0.020, 0.200), (0.008, 0.205), (0.010, 0.218), (0, 0.222)], "alluminio", (-5.02, y0 + 0.34, z), 44))
    p.append(tubo("manico", [(-5.02, y0 + 0.40, z + 0.17), (-5.02, y0 + 0.455, z + 0.165), (-5.02, y0 + 0.460, z + 0.06), (-5.02, y0 + 0.415, z + 0.04)], 0.0095, "plastica_nera"))
    p.append(tornito("cestino", [(0, 0.005), (0.125, 0.005), (0.130, 0.010), (0.130, 0.42), (0.125, 0.45), (0.05, 0.475), (0, 0.478)], "alluminio", (-2.74, y0 + 0.17, 0), 40))
    unisci("CoseCaffe", p)
    macchina((-3.72, y0 + 0.30, z))


def _tazzina(p, pos, g=0.0, materiale="ceramica"):
    prof = [(0, 0), (0.017, 0), (0.019, 0.003), (0.024, 0.014), (0.0305, 0.040), (0.0315, 0.052), (0.0300, 0.0525), (0.0287, 0.050), (0.0275, 0.038), (0.021, 0.013), (0.015, 0.005), (0, 0.005)]
    p.append(tornito("tazzina", prof, materiale, pos, 32, angolo=70))
    c, s = math.cos(g), math.sin(g)
    f = lambda r, z: (pos[0] + r * c, pos[1] + r * s, pos[2] + z)  # noqa: E731
    p.append(tubo("manico", [f(0.029, 0.043), f(0.042, 0.043), f(0.043, 0.026), f(0.0265, 0.021)], 0.0030, materiale, ris=5))


def presa_a_muro(pos):
    """Placca con tre frutti sulle piastrelle; in quello di mezzo la spina della macchina, col cavo che esce da sotto."""
    x, y, z = pos
    q = [box("PresaMuro", (0.118, 0.010, 0.078), (x, y + 0.003, z), "plastica_grigia", 0.0035, 3)]
    for k in (-1, 0, 1):
        q.append(box("PresaFrutto", (0.0225, 0.004, 0.046), (x + k * 0.0240, y + 0.0078, z), "plastica_chiara", 0.0010, 1))
        for h in (-0.0095, 0, 0.0095) if k else ():
            q.append(cil("PresaForo", 0.0022, 0.0006, (x + k * 0.0240, y + 0.0100, z + h), "gomma", rot=(math.pi / 2, 0, 0), lati=12, smusso=0))
    q.append(box("Spina", (0.027, 0.022, 0.042), (x, y + 0.0190, z), "gomma", 0.005, 3))
    return q


def macchina(pos):
    """Macchinetta a cialde senza marca, fronte verso +Y (chi prepara il caffè). Pezzi separati: li muove il gioco."""
    M = Matrix.Translation(Vector(pos))
    p = []
    p.append(lastra("base", 0.125, 0.30, 0.030, 0.0, 0.030, "plastica_nera", 0.004, (0, 0.010)))
    p.append(lastra("corpo", 0.118, 0.165, 0.034, 0.028, 0.235, "smalto_rosso", 0.007, (0, -0.0495), n=9))
    p.append(lastra("testa", 0.112, 0.235, 0.036, 0.170, 0.252, "smalto_rosso", 0.010, (0, -0.010), n=9))
    p.append(lastra("top", 0.098, 0.200, 0.032, 0.250, 0.258, "metallo_nero", 0.003, (0, -0.012), n=9))
    p.append(tornito("ghiera", [(0.0190, 0), (0.0200, 0.0014), (0.0230, 0.0014), (0.0242, 0)], "alluminio", (0, -0.020, 0.258), 36))  # dove entra la cialda
    p.append(cil("foro", 0.0195, 0.0006, (0, -0.020, 0.2582), "gomma", lati=32, smusso=0))
    p.append(lastra("serbatoio", 0.108, 0.070, 0.026, 0.030, 0.245, "acqua", 0.005, (0, -0.165)))
    p.append(cil("beccuccio", 0.017, 0.034, (0, 0.070, 0.158), "metallo_nero", lati=28, smusso=0.004))
    p.append(cil("ugello", 0.0065, 0.014, (0, 0.070, 0.136), "alluminio", lati=18, smusso=0.001))
    p.append(lastra("vaschetta", 0.108, 0.120, 0.030, 0.030, 0.050, "metallo_nero", 0.003, (0, 0.098)))
    for k in range(9):
        p.append(box("griglia", (0.086 - abs(k - 4) * 0.004, 0.0035, 0.003), (0, 0.060 + k * 0.0100, 0.0512), "alluminio", 0.0008, 1))
    for s in (-1, 1):
        p.append(box("fianco", (0.002, 0.13, 0.004), (s * 0.0592, -0.045, 0.110), "alluminio", 0.0005, 1))
    cavo = tubo("CavoMacchina", [(0.03, -0.198, 0.03), (0.06, -0.235, 0.010), (0.14, -0.262, 0.005), (0.22, -0.285, 0.03), (0.22, -0.280, 0.165)], 0.003, "gomma")
    muro = presa_a_muro((0.22, -0.3, 0.180))
    for o in (*p, cavo, *muro):
        o.data.transform(M)
    unisci("CorpoMacchina", p)  # sta ferma: luce sulle superfici; la zona da toccare è in luci.json (MACCHINA)
    # leva cromata a ferro di cavallo: perno sull'asse dietro la testa, a riposo coricata in avanti
    c = Vector((0, -0.052, 0.214))
    r = [(-0.0640, 0, 0), (-0.0640, 0.070, 0.018), (-0.0635, 0.130, 0.030), (-0.046, 0.164, 0.036), (0, 0.172, 0.038), (0.046, 0.164, 0.036), (0.0635, 0.130, 0.030), (0.0640, 0.070, 0.018), (0.0640, 0, 0)]  # abbraccia la testa
    q = [tubo("leva", [c + Vector(v) for v in r], 0.0052, "alluminio")]
    for s in (-1, 1):
        q.append(cil("perno", 0.011, 0.007, c + Vector((s * 0.0625, 0, 0)), "alluminio", rot=(0, math.pi / 2, 0), lati=22))
    o = unisci("Leva", q)
    o.data.transform(M)
    origine(o, M @ c)
    # cialda pronta, davanti alla macchina
    o = tornito("Cialda", [(0, 0), (0.0115, 0), (0.0150, 0.020), (0.0180, 0.0215), (0.0180, 0.0225), (0, 0.0225)], "cialda_viola", lati=28)
    o.location = M @ Vector((0.115, 0.150, 0.0))
    # tazzina sotto il beccuccio e caffè
    t = []
    _tazzina(t, (0, 0, 0), 0.5)
    o = unisci("Tazzina", t)
    o.location = M @ Vector((0, 0.070, 0.0530))
    o = tornito("Liquido", [(0, 0), (0.0215, 0), (0.0262, 0.0005), (0.0266, 0)], "caffe_crema", lati=32, angolo=80)
    o.location = M @ Vector((0, 0.070, 0.0865))
    o = cil("Getto", 0.0016, 0.050, (0, 0, 0), "caffe_crema", lati=12, smusso=0)
    o.location = M @ Vector((0, 0.070, 0.1060))
    o = cil("Led", 0.0050, 0.0016, (0, 0, 0), "led", lati=18, smusso=0)
    o.location = M @ Vector((0, 0.066, 0.2590))


def orologio():
    """Orologio a muro, fronte verso -Y. Le lancette le mette il gioco (src/mondo/scena.ts), e segnano l'ora del turno."""
    R = Matrix.Rotation(math.pi / 2, 4, "X")
    o = tornito("cassa", [(0.150, 0), (0.160, 0.004), (0.162, 0.020), (0.158, 0.036), (0.151, 0.040), (0.146, 0.036), (0.146, 0.022)], "metallo_nero", lati=64, angolo=50)
    o.data.transform(R)
    u0, v0, u1, v1 = CARTE["orologio"]
    n, r = 48, 0.1475
    me = bpy.data.meshes.new("quadrante")
    me.from_pydata([(r * math.cos(math.tau * i / n), -0.0225, r * math.sin(math.tau * i / n)) for i in range(n)], [], [tuple(range(n))])
    uv = me.uv_layers.new(name="UVMap")
    for li, l in enumerate(me.loops):
        a = math.tau * l.vertex_index / n
        uv.data[li].uv = (u0 + (u1 - u0) * (0.5 + math.cos(a) * r / 0.292), v0 + (v1 - v0) * (0.5 + math.sin(a) * r / 0.292))
    q = collega(me, "quadrante", "carta")
    q["uv_ok"] = 1
    unisci("Orologio", [o, q])


# ------------------------------------------------------------- bagno di servizio
def bagno():
    x0, x1, y0, y1 = 2.60, 5.00, -7.05, -Y - 0.12
    h, zt = 2.6, 1.35
    p = [piano_xy("pav", x0, y0, x1, y1, 0, "gres"), piano_xy("sof", x0, y0, x1, y1, h, "intonaco", False)]
    a, b = BAGNO

    def rivesti(asse, dove, u0, u1, v):
        p.append(parete("piastrelle", asse, dove, u0, u1, 0, zt, v, "piastrelle"))
        p.append(parete("alto", asse, dove, u0, u1, zt, h, v, "intonaco"))
        p.append(lungo("bordo", asse, dove, u0, u1, zt + 0.012, 0.014, 0.026, v, "vernice", 0.004))
    rivesti("y", y0, x0, x1, 1)
    rivesti("x", x0, y0, y1, 1)
    rivesti("x", x1, y0, y1, -1)
    for u0, u1 in ((x0, a), (b, x1)):
        rivesti("y", y1, u0, u1, -1)
    p.append(parete("sopraporta", "y", y1, a, b, 2.1, h, -1, "intonaco"))
    # imbotte della porta
    for x, v in ((a, 1), (b, -1)):
        p.append(parete("imbotte", "x", x, y1, -Y, 0, 2.1, v, "metallo_nero"))
    p.append(piano_xy("imbotte", a, y1, b, -Y, 2.1, "metallo_nero", False))
    p.append(piano_xy("soglia", a, y1, b, -Y, 0.001, "metallo_nero"))
    for x in (a - 0.03, b + 0.03):
        p.append(box("stipite", (0.06, 0.03, 2.16), (x, -Y + 0.012, 1.08), "metallo_nero", 0.003, 1))
    p.append(box("stipite", (b - a + 0.12, 0.03, 0.06), ((a + b) / 2, -Y + 0.012, 2.13), "metallo_nero", 0.003, 1))
    # cabina chiusa a sinistra
    cy = -5.75
    p.append(parete("setto", "x", x0 + 1.02, y0, cy, 0.12, 2.05, 1, "laminato"))
    p.append(box("spalla", (0.13, 0.03, 1.95), (x0 + 0.065, cy, 1.10), "laminato", 0.003, 1))
    p.append(box("spalla", (0.15, 0.03, 1.95), (x0 + 0.945, cy, 1.10), "laminato", 0.003, 1))
    p.append(box("portina", (0.73, 0.028, 1.90), (x0 + 0.50, cy + 0.003, 1.10), "vernice", 0.004, 1))
    p.append(box("trave", (1.04, 0.045, 0.045), (x0 + 0.51, cy, 2.07), "alluminio", 0.004, 1))
    p.append(cil("chiavistello", 0.022, 0.016, (x0 + 0.80, cy + 0.022, 1.02), "alluminio", rot=(math.pi / 2, 0, 0), lati=28))
    p.append(box("spia_libero", (0.018, 0.003, 0.008), (x0 + 0.80, cy + 0.031, 1.02), "faldone_verde", 0))
    for x in (x0 + 0.07, x0 + 0.95):
        p.append(cil("piedino", 0.018, 0.12, (x, cy, 0.06), "alluminio", lati=18))
    p.append(carta("wc", 0.14, 0.14, (x0 + 0.50, cy + 0.0185, 1.60), (math.pi / 2, 0, math.pi)))
    # lavandino
    sx, sy = 4.30, y0
    p.append(lastra("piano", 1.30, 0.50, 0.012, 0.800, 0.840, "davanzale", 0.004, (sx, sy + 0.25)))
    p.append(tornito("bacino", [(0.213, 0.836), (0.215, 0.846), (0.212, 0.945), (0.206, 0.950), (0.200, 0.945), (0.196, 0.900), (0.150, 0.862), (0.030, 0.852), (0.024, 0.848), (0, 0.848)], "ceramica", (sx, sy + 0.25, 0), 56, (1.0, 0.86), 60))
    p.append(cil("piletta", 0.022, 0.004, (sx, sy + 0.25, 0.853), "alluminio", lati=24, smusso=0.001))
    p.append(tubo("sifone", [(sx, sy + 0.25, 0.80), (sx, sy + 0.25, 0.60), (sx, sy + 0.20, 0.54), (sx, sy + 0.12, 0.60), (sx, sy + 0.01, 0.62)], 0.017, "alluminio"))
    for x in (sx - 0.58, sx + 0.58):
        p.append(box("mensola", (0.03, 0.40, 0.05), (x, sy + 0.21, 0.775), "metallo_nero", 0.004, 1))
    p.append(tubo("canna", [(sx, sy + 0.030, 0.840), (sx, sy + 0.030, 1.050), (sx, sy + 0.075, 1.105), (sx, sy + 0.150, 1.100), (sx, sy + 0.170, 1.065)], 0.0105, "alluminio"))
    p.append(cil("base", 0.022, 0.012, (sx, sy + 0.030, 0.846), "alluminio", lati=26))
    # specchio satinato da calcare e impronte, con cornice e luce sopra
    p.append(box("cornice", (0.98, 0.020, 0.78), (sx, sy + 0.011, 1.62), "metallo_nero", 0.004, 1))
    p.append(parete("specchio", "y", sy + 0.0225, sx - 0.47, sx + 0.47, 1.25, 1.99, 1, "gomma"))
    p.append(carta("specchio", 0.94, 0.74, (sx, sy + 0.0232, 1.62), (math.pi / 2, 0, math.pi), materiale="carta_lucida"))
    # dispenser, asciugamani, cestino, scopino
    p.append(box("sapone", (0.095, 0.085, 0.19), (x1 - 0.045, sy + 0.30, 1.16), "plastica_chiara", 0.016, 3))
    p.append(box("spia", (0.004, 0.030, 0.07), (x1 - 0.094, sy + 0.30, 1.19), "acqua", 0))
    p.append(box("salviette", (0.12, 0.28, 0.36), (x1 - 0.062, sy + 0.80, 1.38), "plastica_chiara", 0.022, 3))
    p.append(box("fessura", (0.05, 0.22, 0.004), (x1 - 0.065, sy + 0.80, 1.199), "gomma", 0))
    p.append(box("salvietta", (0.002, 0.19, 0.09), (x1 - 0.065, sy + 0.80, 1.16), "carta_bianca", 0, rot=(0.0, 0.10, 0)))
    p.append(tornito("cestino", [(0, 0.005), (0.125, 0.005), (0.130, 0.010), (0.130, 0.40), (0.125, 0.43), (0.05, 0.455), (0, 0.458)], "alluminio", (x1 - 0.17, sy + 0.80, 0), 36))
    p.append(tubo("tubo", [(x0 + 0.03, y1 - 0.05, 2.30), (x1 - 0.03, y1 - 0.05, 2.30)], 0.020, "plastica_chiara", morbido=False))
    p.append(box("ganci", (0.30, 0.016, 0.04), (4.55, y1 - 0.009, 1.75), "alluminio", 0.004, 1))
    unisci("Bagno", p)
    unisci("LuceBagno", [cil("neon", 0.013, 1.15, (sx - 0.55, -5.75, h - 0.075), "luce_neon", rot=(0, math.pi / 2, 0), lati=18, smusso=0), box("strip", (0.86, 0.030, 0.026), (sx, sy + 0.040, 2.045), "luce_neon", 0)])
    o = box("plaf", (1.26, 0.10, 0.045), (sx - 0.55, -5.75, h - 0.023), "plastica_chiara", 0.006, 1)
    o.name = "PlafBagno"
    # filo d'acqua: il gioco lo mostra solo a rubinetto aperto
    o = cil("Acqua", 0.0045, 0.196, (0, 0, 0), "filo_acqua", r2=0.0060, lati=16, smusso=0)
    o.location = (sx, sy + 0.170, 0.967)
    # leva del rubinetto
    c = Vector((sx + 0.018, sy + 0.030, 0.985))
    o = unisci("Rubinetto", [cil("mozzo", 0.011, 0.030, c, "alluminio", rot=(0, math.pi / 2, 0), lati=22), box("leva", (0.010, 0.013, 0.070), c + Vector((0.016, 0.012, 0.030)), "alluminio", 0.004, 2, rot=(-0.35, 0, 0))])
    origine(o, c)


def porta_bagno():
    """Cardine sul lato x maggiore; l'anta si apre verso l'interno del bagno (nel gioco: rotazione positiva attorno a Y)."""
    a, b = BAGNO
    w, y = b - a - 0.008, -Y - 0.030
    xc = b - 0.004 - w / 2
    p = [box("anta", (w, 0.042, 2.088), (xc, y, 1.048), "porta", 0.003, 1)]
    p.append(carta("wc", 0.17, 0.17, (xc, y + 0.0217, 1.62), (math.pi / 2, 0, math.pi)))
    p.append(box("piastra", (w - 0.06, 0.0016, 0.20), (xc, y + 0.0215, 0.13), "alluminio", 0))
    for s in (-1, 1):
        p.append(box("rosetta", (0.045, 0.006, 0.16), (a + 0.075, y + s * 0.024, 1.03), "alluminio", 0.002, 1))
        p.append(tubo("maniglia", [(a + 0.075, y + s * 0.022, 1.06), (a + 0.075, y + s * 0.062, 1.06), (a + 0.090, y + s * 0.066, 1.06), (a + 0.190, y + s * 0.066, 1.06)], 0.0088, "alluminio"))
    o = unisci("Porta", p)
    origine(o, (b - 0.030, y, 0))
