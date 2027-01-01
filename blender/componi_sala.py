"""Compone la sala operativa con corridoio, zona caffè e bagno, calcola la luce con Cycles e prepara i file per il gioco.

Uso:  Blender -b --factory-startup -P blender/componi_sala.py -- prova cartella [campioni]   scatti dal posto dell'operatore, per controllo
      Blender -b --factory-startup -P blender/componi_sala.py -- cuoci [campioni] [lato_lightmap]

Uscita di "cuoci" in public/mondo/:
  sala.glb          geometria (UV0 = texture in metri, UV1 = lightmap, COLOR_0 = luce per vertice)
  luce.webp         lightmap (radice cubica dell'irradianza / scala); luce_leggera.webp a metà lato
  ambiente.webp     panorama dalla testa dell'operatore, per i riflessi
  luci.json         scale, posizioni utili (occhi, schermi, colleghi, caffè, bagno), sonde di luce per i colleghi

Due tecniche: le superfici grandi usano la lightmap, gli oggetti minuti (tasti, sedie, piante) la luce calcolata sui vertici.
"""
import json
import math
import os
import sys
import time

import bpy  # isort: skip  (prima di bmesh, quando si usa il modulo Python)
import bmesh
import numpy as np
from mathutils import Matrix, Vector

QUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, QUI)
sys.dont_write_bytecode = True
import ambienti as A  # noqa: E402
import apparecchi as C  # noqa: E402
import genera_modelli as G  # noqa: E402
import postazione as P  # noqa: E402

ARG = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["cuoci"]
PROVA = ARG[0] == "prova"
USCITA = os.path.join(QUI, "..", "public", "mondo")
PH = os.path.join(QUI, "..", "assets", "modelli", "polyhaven")
TEX = os.path.join(USCITA, "tex")
T0 = time.time()

SCR = Vector((-0.9, -1.6, 0))  # scrivania del giocatore
OCCHI = Vector((-0.9, -2.42, 1.27))
GRADI_PORTATILE, POSTO_PORTATILE = 34, (-0.57, -0.155)
GRADI_CONSOLE = -6
OROLOGIO = (2.55, -4.495, 2.32)
# colleghi, in coordinate del gioco (x, y, z) = (x, z, -y) di Blender
POSTAZIONI = [
    {"nome": "sinistra", "posa": "seduto", "pos": [-3.6, 0, -0.9], "gradi": -60}, {"nome": "destra", "posa": "seduto", "pos": [2.0, 0, -1.0], "gradi": 60},
    {"nome": "profilo", "posa": "seduto", "pos": [3.3, 0, 1.3], "gradi": 0}, {"nome": "caposala", "posa": "in piedi", "pos": [-3.0, 0, -3.55], "gradi": -70},
]
LUOGHI = {
    "caffe": {"occhi": [-3.70, 1.58, 3.60], "guarda": [-3.70, 1.05, 4.25], "via": [[-1.00, 1.45, 2.95], [-2.10, 1.58, 3.20]]},
    "bagno": {"occhi": [4.30, 1.58, 6.10], "guarda": [4.30, 1.06, 7.00],
              "via": [[-0.20, 1.45, 3.05], [1.00, 1.58, 3.45], [2.80, 1.58, 3.60], [3.58, 1.58, 4.10], [3.62, 1.58, 5.15]]},
}
gruppi = {"L": [], "V": []}
interattivi = {"Schermo", "Led", "Display", "Cornetta", "Luce", "Videowall", "Vetri", "Cristalli", "Plafoniere", "Gola", "Uscita", "LuceCorridoio", "LuceCaffe", "LuceBagno",
               "Cuffie", "FiloCuffie", "Foglio", "Tazza", "Rgb", "Legende", "Bandiere", "Fischietto", "Barca", "Calendario", "Pagina",
               "Leva", "Cialda", "Tazzina", "Liquido", "Getto", "Porta", "Rubinetto", "Acqua", "Penna", "Topo"}
ALTRI = {"Display": "TelefoniAltri", "Display2": "TelefoniAltri2"}  # i telefoni dei colleghi e quello di riserva: accesi, con le stesse schermate
SENZA_LUCE = {*ALTRI.values(), "Linea1", "Linea2", "Linea3", "Linea4", "TastoRispondi", "TastoAttesa", "TastoTrasferisci", "TastoChiudi", "Schermo", "Display", "Videowall", "Vetri", "Cristalli", "Plafoniere", "Gola", "Uscita", "LuceCorridoio", "LuceCaffe", "LuceBagno", "Rgb", "Legende", "Led"}


def infittisci(o, passo):
    """Spezza gli spigoli lunghi: la luce sui vertici ha bisogno di vertici."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for _ in range(5):
        e = [e for e in bm.edges if e.calc_length() > passo]
        if not e:
            break
        bmesh.ops.subdivide_edges(bm, edges=e, cuts=1, use_grid_fill=True)
    bm.to_mesh(o.data)
    bm.free()


def metti(f, pos=(0, 0, 0), gradi=0, nome=None, gruppo="V", unico=False, dens=0.35, fitto=0.0, cambia=None, fitto_ruoli=0.0):
    """Costruisce un modello, lo sposta e lo registra in un gruppo di illuminazione. dens = nitidezza della lightmap."""
    prima = set(bpy.data.objects)
    f()
    bpy.context.view_layer.update()
    M = Matrix.Translation(Vector(pos)) @ Matrix.Rotation(math.radians(gradi), 4, "Z")
    for o in [o for o in bpy.data.objects if o not in prima]:
        base = o.name.split(".")[0]
        if "uv_ok" not in o and not o.data.uv_layers:
            G.uv_cubo(o)
        o.data.transform(o.matrix_world)
        c = o.location.copy()
        o.matrix_world = Matrix()
        o.data.transform(M)
        if fitto:
            infittisci(o, fitto)
        for i, m in enumerate(o.data.materials):
            if cambia and m.name in cambia:
                o.data.materials[i] = G.mat(cambia[m.name])
        o["perno"] = list(M @ c)
        o["ruolo"] = base if unico and (base in interattivi or base.startswith(("Linea", "Tasto"))) else ""
        if base == "Schermo" and not unico:
            o["ruolo"] = "SchermoAltri"
        elif base in ALTRI and not unico:
            o["ruolo"] = ALTRI[base]
        o["gioco"], o["dens"] = nome or "", dens
        g = "V" if o["ruolo"] else gruppo
        o["gruppo"] = g
        if fitto_ruoli and g == "V" and base not in SENZA_LUCE:
            infittisci(o, fitto_ruoli)
        gruppi[g].append(o)


def oggetto_ph(pid, pezzi, pos, gradi=0, scala=1.0, riduci=1.0, lato=512, posati=None):
    """Oggetto CC0 di Poly Haven. pezzi: {nome: spostamento} oppure None per tutti. posati: {nome: (x, y, gradi)}, pezzi da appoggiare uno a uno sul piano a quota pos[2]."""
    prima = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(PH, pid, pid + ".gltf"))
    M = Matrix.Translation(Vector(pos)) @ Matrix.Rotation(math.radians(gradi), 4, "Z") @ Matrix.Scale(scala, 4)
    nuovi = [o for o in bpy.data.objects if o not in prima]
    bpy.context.view_layer.update()
    for o in nuovi:
        if o.type != "MESH" or (pezzi and o.name.split(".")[0] not in pezzi) or (posati and o.name.split(".")[0] not in posati):
            continue
        m = o.matrix_world.copy()
        if pezzi and pezzi[o.name.split(".")[0]] is not None:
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
        if posati:
            x, y, g = posati[o.name.split(".")[0]]
            vs = [v.co for v in me.vertices]
            a, b = [min(v[i] for v in vs) for i in range(3)], [max(v[i] for v in vs) for i in range(3)]
            me.transform(Matrix.Translation((x, y, pos[2])) @ Matrix.Rotation(math.radians(g), 4, "Z") @ Matrix.Translation((-(a[0] + b[0]) / 2, -(a[1] + b[1]) / 2, -a[2])))
        for l in me.uv_layers:
            l.name = "UVMap"
        for mt in me.materials:
            for n in list(mt.node_tree.nodes):
                if n.type == "TEX_IMAGE" and n.image.size[0] > lato:
                    n.image.scale(lato, lato)
        o["ruolo"], o["gioco"], o["gruppo"], o["perno"], o["ph"], o["dens"] = "", "", "V", [0, 0, 0], 1, 0.3
        gruppi["V"].append(o)
    for o in nuovi:
        if "ph" not in o:
            bpy.data.objects.remove(o)


# ------------------------------------------------------------- composizione
G.pulisci()
metti(A.stanza, nome="sala", gruppo="L", unico=True, dens=0.30)
metti(A.soffitto, nome="sala", gruppo="L", unico=True, dens=0.17)
metti(A.parete_nord, nome="sala", gruppo="L", unico=True, dens=0.26)
metti(A.acustica, gruppo="L", dens=0.26)
metti(A.corridoio, nome="corridoio", gruppo="L", unico=True, dens=0.20)
metti(A.lavagna, gruppo="L", dens=0.45)
for f, g in ((A.arredi, "L"),):
    metti(f, gruppo=g, dens=0.40)
for nome in ("Appendiabiti", "Erogatore"):  # forme morbide: luce sui vertici
    for o in [o for o in gruppi["L"] if o.name.split(".")[0] == nome]:
        gruppi["L"].remove(o)
        gruppi["V"].append(o)
        o["gruppo"] = "V"
metti(A.caffe, nome="caffe", gruppo="L", unico=True, dens=0.45, fitto_ruoli=0.012)
MACCHINA = next(o for o in gruppi["L"] if o.name.split(".")[0] == "CorpoMacchina")
MACCHINA["dens"] = 1.3
MACCHINA = [(min(v.co[i] for v in MACCHINA.data.vertices), max(v.co[i] for v in MACCHINA.data.vertices)) for i in range(3)]
metti(A.bagno, nome="bagno", gruppo="L", unico=True, dens=0.48, fitto_ruoli=0.03)
metti(A.porta_bagno, nome="bagno", unico=True, fitto=0.06)
S, ALTI = SCR, 0.365  # ALTI: quanto stanno sopra il piano i centri dei monitor: la console davanti non li copre
su = lambda x, y, z=0.74: (S.x + x, S.y + y, z)  # noqa: E731  coordinate sul piano del giocatore

metti(P.scrivania, S, gruppo="L", dens=0.85)
metti(lambda: P.monitor(0, (0.06, 0.19), ALTI), su(-0.04, 0.20), 0, "scheda", unico=True, gruppo="L", dens=0.7)
metti(lambda: P.monitor(-19, (-0.02, 0.24), ALTI), su(0.575, 0.125), -19, "mappa", unico=True, gruppo="L", dens=0.7)
metti(C.console, su(0.285, 0.045), GRADI_CONSOLE, "centralino", unico=True, gruppo="L", dens=1.3, fitto_ruoli=0.02)
for o in gruppi["V"] + gruppi["L"]:  # lo schermo piccolo e la cornetta nel gioco sono "il telefono"
    if o["gioco"] == "centralino" and o.name.split(".")[0] in ("Display2", "Cornetta"):
        o["gioco"] = "telefono"
        if o["ruolo"] != "Cornetta":
            o["ruolo"] = "Display"
            gruppi["L"].remove(o)
            gruppi["V"].append(o)
            o["gruppo"] = "V"
metti(lambda: C.console(False), su(-0.52, 0.300), 22, gruppo="L", dens=0.8)
metti(P.tastiera, su(0.05, -0.24), 0)
metti(P.mouse, su(0.42, -0.23), 0, "banco", unico=True, fitto=0.05)
metti(P.cavi, S)
metti(P.oggetti, su(0, 0), 0, "banco", unico=True, gruppo="L", dens=0.8)
metti(P.portapenne, su(1.18, 0.300), 20)
metti(G.portatile, su(*POSTO_PORTATILE), GRADI_PORTATILE, "portatile", unico=True)
metti(C.cuffie, su(0.98, -0.14), -20, "cuffie", unico=True)
metti(C.filo_rosso, su(0, 0), 0, "cuffie", unico=True)
metti(C.lampada_led, su(-0.255, 0.085), 0, "lampada", unico=True)
metti(G.tazza, su(0.64, -0.335), -40, "tazza", unico=True)
metti(lambda: P.sedia(False), (S.x, S.y - 0.80, 0), 0)
metti(G.fischietto, su(0.935, 0.110), 205, "fischietto", unico=True, fitto_ruoli=0.004)
metti(P.foglio_protocollo, su(-0.735, 0.478), 0, "protocolli", unico=True)
metti(A.orologio, OROLOGIO, 180, gruppo="L", dens=0.9)
metti(G.barca, (-5.43, -0.62, 0.85), 8, "barca", unico=True)
metti(G.calendario, (-5.492, -1.35, 1.62), 90, "calendario", unico=True)

for i, c in enumerate(POSTAZIONI[:3]):
    x, y, g = c["pos"][0], -c["pos"][2], math.radians(c["gradi"])
    R = lambda u, v, x=x, y=y, g=g: (x + u * math.cos(g) - v * math.sin(g), y + u * math.sin(g) + v * math.cos(g))  # noqa: E731
    posto = lambda u, v, z=0.74: (*R(u, v + 0.76), z)  # noqa: E731
    metti(lambda: P.scrivania(1.8, 0.8, False), posto(0, 0, 0), c["gradi"], gruppo="L", dens=0.45)
    for dx, r in ((-0.32, 10), (0.32, -10)):
        metti(lambda r=r: P.monitor(r, (0, 0.20), 0.30), posto(dx, 0.13), c["gradi"] + r)
    metti(lambda: P.tastiera(False), posto(0, -0.16), c["gradi"])
    metti(lambda: P.mouse(False), posto(0.33, -0.17), c["gradi"])
    metti(lambda: C.console(False), posto(-0.16, 0.02), c["gradi"])
    metti(P.sedia, (x, y, 0), c["gradi"] + (0, 6, -4)[i])
    lato = (-1, 1, 1)[i]
    metti(C.lampada_led, posto(0.66 * lato, 0.16), c["gradi"] + (180 if lato > 0 else 0), cambia={"led": "luce_calda"})
    metti(lambda: P.carta(("blocco", "avviso2", "blocco")[i], 0.15, 0.21, (0, 0, 0.0012), (0, 0, 0.2)), posto(0.52, -0.14), c["gradi"], gruppo="L", dens=0.45)
    metti(P.portapenne, posto(-0.80, 0.25), 0)

# oggetti CC0
oggetto_ph("korean_fire_extinguisher_01", None, (5.30, 2.98, 0), -90)
oggetto_ph("stationery_supplies", None, (0, 0, 0.7401), posati={"stationery_supplies_" + n: (*su(x, y)[:2], g) for n, x, y, g in (("pencil_used", 0.835, 0.200, 13), ("pen_fancy", 0.800, 0.262, -7), ("eraser", 0.925, 0.240, 31))})
oggetto_ph("clipboard", None, su(-1.06, -0.10, 0.742), 82, 1.0)
oggetto_ph("food_apple_01", None, su(1.065, 0.265), 40, 0.85, 0.4)
oggetto_ph("potted_plant_02", {"potted_plant_02_pot": None, "potted_plant_02_leaves": None}, (4.95, 3.70, 0), 20, 1.25)
oggetto_ph("potted_plant_02", {"potted_plant_02_pot": None, "potted_plant_02_leaves": None}, (-5.02, 3.62, 0), 160, 1.1)
oggetto_ph("potted_plant_04", None, (-5.45, 2.95, 0.85), 0, 1.0)
oggetto_ph("potted_plant_04", None, (-4.02, -4.35, 1.51), 60, 0.9)
for k in range(4):
    oggetto_ph("binder_notebook", {"binder_notebook_closed": (0, 0, 0)}, (3.6 + k * 0.33, 4.27, 0.645), 88 + (k * 7) % 9, 1.0, 0.12, 256)
for o in gruppi["V"] + gruppi["L"]:
    for i, m in enumerate(o.data.materials):  # una copia sola per materiale
        capo = bpy.data.materials.get(m.name.rsplit(".", 1)[0]) if m.name[-4:-3] == "." else None
        o.data.materials[i] = capo or m
for o in list(gruppi["V"]):  # il vetro dell'orologio non serve
    if any("glass" in m.name for m in o.data.materials):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        v = [i for i, m in enumerate(o.data.materials) if "glass" in m.name]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in v], context="FACES")
        bm.to_mesh(o.data)
        bm.free()
        if not o.data.polygons:
            gruppi["V"].remove(o)
            bpy.data.objects.remove(o)


# ------------------------------------------------------------- luci: notte, plafoniere spente
def bsdf(m):
    return next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def emetti(nome, colore, forza):
    if nome in bpy.data.materials:
        b = bsdf(bpy.data.materials[nome])
        b.inputs["Emission Color"].default_value = (*colore, 1)
        b.inputs["Emission Strength"].default_value = forza


def luce(tipo, nome, pos, verso, colore, watt, dim=(0.1, 0.1), angolo=1.2, sfuma=0.6):
    """Luce rivolta verso la direzione data."""
    l = bpy.data.lights.new(nome, tipo)
    l.color, l.energy = colore, watt
    if tipo == "AREA":
        l.shape, l.size, l.size_y = "RECTANGLE", *dim
    else:
        l.shadow_soft_size = dim[0]
        if tipo == "SPOT":
            l.spot_size, l.spot_blend = angolo, sfuma
    o = bpy.data.objects.new(nome, l)
    o.location, o.rotation_euler = pos, Vector(verso).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def faccia(o_schermo):
    p = o_schermo.data.polygons[0]
    vs = [o_schermo.data.vertices[i].co.copy() for i in p.vertices]
    return sum(vs, Vector()) / 4, p.normal.copy(), (vs[1] - vs[0]).length, (vs[2] - vs[1]).length


CALDO, FREDDO = (1.0, 0.62, 0.32), (0.62, 0.82, 1.0)
schermi = {}
for o in list(bpy.data.objects):
    base = o.name.split(".")[0]
    if o.type == "MESH" and base in ("Schermo", "Videowall") and "gioco" in o:
        c, n, w, h = faccia(o)
        vw, gioco = base == "Videowall", o["gioco"]
        luce("AREA", "L_" + o.name, c + n * 0.02, n, (0.34, 0.62, 1.0) if vw else ((0.85, 0.55, 0.45) if gioco == "portatile" else FREDDO), 46 if vw else (1.2 if gioco == "portatile" else 5.0), (w, h))
        if gioco and o["ruolo"] in ("Schermo", "Videowall"):
            schermi[gioco] = {"c": list(c), "n": list(n), "w": w, "h": h}
    elif o.type == "MESH" and base == "Foglio":  # un foglio: si legge da vicino ma non fa luce
        vs = [v.co for v in o.data.vertices]
        schermi["protocolli"] = {"c": list(sum(vs, Vector()) / len(vs)), "n": [0, -1, 0], "w": 0.25, "h": 0.354}
for o in list(gruppi["V"]):  # lampade dei colleghi (quella del giocatore è in tempo reale)
    if o.name.split(".")[0] == "Luce" and not o["ruolo"]:
        c = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
        giu = Vector((0, 0, -1))
        luce("SPOT", "lampada", c + giu * 0.03, giu, CALDO, 2.6, (0.05, 0), 2.3, 1.0)
for x, y in A.FARETTI:
    luce("SPOT", "faretto", (x, y, 2.97), (0, 0, -1), (1.0, 0.72, 0.45), 34, (0.04, 0), 1.9, 0.9)
for x, y in A.MINIMO:  # pannelli tenuti al minimo: la sala si vede, senza abbagliare
    luce("AREA", "minimo", (x, y, 2.975), (0, 0, -1), (1.0, 0.90, 0.78), 15, (0.54, 0.54))
for z, s in ((A.VZ - A.VH / 2 - 0.085, -1), (A.VZ + A.VH / 2 + 0.085, 1)):  # luce radente sui listelli
    luce("AREA", "gola", (0, A.Y - 0.075, z), (0, 0.35, s), CALDO, 16, (A.VW, 0.02))
for y in (0.4, 1.8, 3.2):
    luce("AREA", "corridoio", (A.X + 1.0, y, 2.67), (0, 0, -1), (1.0, 0.87, 0.70), 26, (0.55, 1.1))
luce("AREA", "uscita", (A.X - 0.075, sum(A.PORTA) / 2, 2.52), (-1, 0, -0.25), (0.05, 1.0, 0.35), 1.7, (0.36, 0.14))
a, b = A.CAFFE
luce("AREA", "caffe", ((a + b) / 2, -A.Y + 0.30, 1.49), (0, -0.12, -1), CALDO, 8, (b - a - 0.1, 0.03))
luce("AREA", "neon", (3.75, -5.75, 2.50), (0, 0, -1), (0.88, 0.97, 1.0), 9, (1.15, 0.05))
luce("AREA", "specchio", (4.30, -7.0, 2.03), (0, 0.6, -1), (0.90, 0.97, 1.0), 4, (0.86, 0.03))
for y in A.FINESTRE:  # cielo coperto e lampioni della strada
    luce("AREA", "finestra", (-6.1, y, 2.1), (1, 0, -0.3), (0.36, 0.50, 0.95), 7, (2.0, 1.5))
    luce("AREA", "lampione", (-7.6, y + 0.7, 0.4), (1, 0, 0.35), (1.0, 0.50, 0.20), 30, (0.3, 0.3))
    luce("AREA", "ALBA", (-6.0, y, 2.0), (1, 0, -0.22), (0.92, 0.86, 1.0), 95, (2.1, 1.6)).hide_render = True  # si cuoce a parte: entra piano a fine turno
luce("SPOT", "faretto", (SCR.x - 0.25, SCR.y + 0.02, 2.97), (0.05, 0, -1), (1.0, 0.84, 0.68), 42, (0.11, 0), 0.86, 1.0)  # quello sopra la scrivania di chi gioca
mondo = bpy.data.worlds.new("m")
bpy.context.scene.world = mondo
mondo.use_nodes = True
next(n for n in mondo.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.004, 0.006, 0.012, 1)
for n, c, e in (("luce_soffitto", (1, .72, .45), 14), ("luce_calda", CALDO, 9), ("luce_fredda", (1, .87, .70), 8), ("luce_neon", (.88, .97, 1), 10)):
    emetti(n, c, e)
for o in bpy.data.objects:  # i vetri non devono bloccare la luce, le emissioni sono già fatte dalle luci vere
    if o.type == "MESH" and o.name.split(".")[0] in ("Vetri", "Cristalli", "Plafoniere", "Gola", "LuceCorridoio", "LuceCaffe", "LuceBagno", "Uscita"):
        o.hide_render = not PROVA or o.name.startswith(("Vetri", "Cristalli"))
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
sc.cycles.max_bounces, sc.cycles.diffuse_bounces, sc.cycles.sample_clamp_indirect = 8, 6, 4


def vesti():
    """Materiali completi (texture, normali, ruvidità) come nel gioco: servono agli scatti di prova e al panorama."""
    for m in bpy.data.materials:
        d = G.MATERIALI.get(m.name)
        if not d or d.get("speciale") or d.get("luce"):
            continue
        t, b = m.node_tree, bsdf(m)
        b.inputs["Metallic"].default_value = d.get("m", 0)
        b.inputs["Roughness"].default_value = d["r"]
        b.inputs["Base Color"].default_value = (*G.lineare(d["c"]), 1)
        if "tex" not in d:
            continue
        uv, mp = t.nodes.new("ShaderNodeUVMap"), t.nodes.new("ShaderNodeMapping")
        uv.uv_map = "UVMap"
        k = d.get("scala", 1)
        mp.inputs["Scale"].default_value = (k, k, k)
        t.links.new(uv.outputs[0], mp.inputs[0])

        def immagine(x, dati):
            n = t.nodes.new("ShaderNodeTexImage")
            n.image = bpy.data.images.load(os.path.join(TEX, f'{d["tex"]}_{x}.webp'), check_existing=True)
            if dati:
                n.image.colorspace_settings.name = "Non-Color"
            t.links.new(mp.outputs[0], n.inputs[0])
            return n.outputs[0]
        mix = t.nodes.new("ShaderNodeVectorMath")
        mix.operation = "MULTIPLY"
        mix.inputs[1].default_value = G.lineare(d["c"])
        t.links.new(immagine("col", False), mix.inputs[0])
        t.links.new(mix.outputs[0], b.inputs["Base Color"])
        if "nor" in d["mappe"].split():
            nm = t.nodes.new("ShaderNodeNormalMap")
            nm.uv_map = "UVMap"
            nm.inputs["Strength"].default_value = d.get("nor", 1)
            t.links.new(immagine("nor", True), nm.inputs["Color"])
            t.links.new(nm.outputs[0], b.inputs["Normal"])
        if "ruv" in d["mappe"].split():
            t.links.new(immagine("ruv", True), b.inputs["Roughness"])


def gl(v):  # assi Blender -> gioco
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


def bl(v):
    return Vector((v[0], -v[2], v[1]))


print("COMPOSTA in", round(time.time() - T0), "s; triangoli", {g: sum(len(p.vertices) - 2 for o in l for p in o.data.polygons) for g, l in gruppi.items()}, flush=True)
conti = {}
for o in gruppi["L"] + gruppi["V"]:
    k = o.name.split(".")[0]
    conti[k] = conti.get(k, 0) + sum(len(p.vertices) - 2 for p in o.data.polygons)
print(sorted(conti.items(), key=lambda x: -x[1])[:24], flush=True)

if PROVA:
    vesti()
    emetti("schermo", (0.10, 0.20, 0.32), 1.2)
    emetti("led", (1, 0.8, 0.5), 4)
    b = bsdf(bpy.data.materials["carta"])
    l = [o for o in bpy.data.objects if o.get("ruolo") == "Luce" and o["gioco"] == "lampada"][0]
    p = Vector(sum((v.co for v in l.data.vertices), Vector()) / len(l.data.vertices))
    luce("SPOT", "mia", p + Vector((0, 0, -0.05)), (-0.15, -0.05, -1), CALDO, 26, (0.03, 0), 1.9, 0.8)
    cartella = ARG[1]
    os.makedirs(cartella, exist_ok=True)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.sensor_fit, cam.data.clip_start = "VERTICAL", 0.02
    cam.data.angle_y = math.radians(56)
    sc.render.resolution_x, sc.render.resolution_y = 1280, 800
    sc.cycles.samples = int(ARG[2]) if len(ARG) > 2 else 64
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.exposure = 1.6
    sc.render.image_settings.file_format = "JPEG"
    solo = ARG[3].split(",") if len(ARG) > 3 else None
    viste = {"fronte": (OCCHI, 0, -5), "sinistra": (OCCHI, 66, -6), "destra": (OCCHI, -57, -8), "giu": (OCCHI, 6, -43), "dietro": (OCCHI, 137, -3), "dietro2": (OCCHI, -140, -3),
             "caffe": (bl(LUOGHI["caffe"]["occhi"]), 180, -30), "bagno": (bl(LUOGHI["bagno"]["occhi"]), 180, -20), "bagnoporta": (bl(LUOGHI["bagno"]["via"][4]), 190, -12), "insieme": (Vector((2.6, -3.9, 2.3)), 42, -20)}
    for n, (p, imb, bec) in viste.items():
        if solo and n not in solo:
            continue
        cam.location, cam.rotation_euler = p, (math.radians(90 + bec), 0, math.radians(imb))
        sc.render.filepath = os.path.join(cartella, n + ".jpg")
        bpy.ops.render.render(write_still=True)
    print("SCATTI in", round(time.time() - T0), "s")
    sys.exit()
exec(compile(open(os.path.join(QUI, "cuoci_luce.py")).read(), "cuoci_luce.py", "exec"))  # stessa scena, seconda metà del lavoro
