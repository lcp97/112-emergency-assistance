"""La vista dalle finestre: un paese del Piemonte orientale di notte, sotto la pioggia, e la stessa vista all'alba.

Uso:  Blender -b --factory-startup -P blender/paese.py -- [campioni] [larghezza]
Con NEVE=1 nell'ambiente lo stesso paese imbiancato: paese_neve_notte.webp e paese_neve_alba.webp.
Scrive public/mondo/paese_notte.webp e paese_alba.webp (cielo trasparente). La sfocatura è quella vera di un occhio che guarda la stanza.
Tutto è inventato: case, chiesa e strade non riproducono un luogo reale. Camera: occhi dell'operatore, quinto piano, verso -X.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

ARG = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
CAMPIONI, LARGO = int(ARG[0]) if ARG else 256, int(ARG[1]) if len(ARG) > 1 else 3072
USCITA = os.environ.get("PAESE_USCITA", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "mondo"))
PIANO_W, PIANO_H, DIST = 100.0, 33.0, 33.0  # rettangolo su cui il gioco stende l'immagine
OCCHIO = Vector((0, 0, 18.5))
r = random.Random(28)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
NEBBIA = {}


def materiale(nome, colore=None, ruv=0.8, emissione=None, attributo=False):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
    b.inputs["Roughness"].default_value = ruv
    if colore:
        b.inputs["Base Color"].default_value = (*colore, 1)
    if attributo:
        a = t.nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Col"
        t.links.new(a.outputs[0], b.inputs["Base Color"])
    if emissione:
        b.inputs["Emission Color"].default_value = (*emissione[:3], 1)
        b.inputs["Emission Strength"].default_value = emissione[3]
        if attributo:
            t.links.new(a.outputs[0], b.inputs["Emission Color"])
    # foschia: cresce con la distanza
    cam, e, mix = t.nodes.new("ShaderNodeCameraData"), t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeMixShader")
    d, p, s = t.nodes.new("ShaderNodeMath"), t.nodes.new("ShaderNodeMath"), t.nodes.new("ShaderNodeMath")
    d.operation, d.inputs[1].default_value = "DIVIDE", -1500 if emissione else -520
    p.operation, p.inputs[0].default_value = "POWER", math.e
    s.operation, s.inputs[0].default_value = "SUBTRACT", 1.0
    t.links.new(cam.outputs["View Distance"], d.inputs[0])
    t.links.new(d.outputs[0], p.inputs[1])
    t.links.new(p.outputs[0], s.inputs[1])
    t.links.new(s.outputs[0], mix.inputs[0])
    t.links.new(b.outputs[0], mix.inputs[1])
    t.links.new(e.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])
    NEBBIA[nome] = e
    return m


M = {"facciata": materiale("facciata", ruv=0.9, attributo=True), "tetto": materiale("tetto", ruv=0.42, attributo=True), "vetro": materiale("vetro", (0.02, 0.025, 0.03), 0.08),
     "accesa": materiale("accesa", (0.2, 0.2, 0.2), 0.6, (1, 1, 1, 1.15), True), "strada": materiale("strada", (0.020, 0.021, 0.024), 0.36), "marciapiede": materiale("marciapiede", (0.075, 0.072, 0.068), 0.45), "auto": materiale("auto", ruv=0.22, attributo=True), "lampione": materiale("lampione", (1, 1, 1), 0.5, (1.0, 0.66, 0.34, 7)),
     "verde": materiale("verde", (0.010, 0.017, 0.009), 0.9), "colle": materiale("colle", (0.006, 0.009, 0.008), 1.0), "lontana": materiale("lontana", (1, 1, 1), 0.5, (1.0, 0.70, 0.42, 3.2)), "rossa": materiale("rossa", (1, 0, 0), 0.5, (1, 0.05, 0.02, 60))}
NEVE = os.environ.get("NEVE") == "1"
if NEVE:  # tetti, strade, alberi e colline coperti; resta scuro quello che sta in verticale
    for k, c in (("tetto", (0.74, 0.77, 0.82)), ("strada", (0.42, 0.43, 0.46)), ("marciapiede", (0.70, 0.72, 0.76)), ("verde", (0.40, 0.43, 0.45)), ("colle", (0.34, 0.37, 0.42))):
        b = next(n for n in M[k].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        for l in list(b.inputs["Base Color"].links):
            M[k].node_tree.links.remove(l)
        b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (*c, 1), 0.9
mucchi = {k: ([], [], []) for k in M}  # vertici, facce, colori


def faccia(k, vs, col=(1, 1, 1)):
    V, F, Cc = mucchi[k]
    n = len(V)
    V.extend(vs)
    F.append(tuple(range(n, n + len(vs))))
    Cc.append(col)


INTONACI = [(0.52, 0.40, 0.24), (0.58, 0.47, 0.33), (0.50, 0.31, 0.20), (0.60, 0.54, 0.44), (0.47, 0.42, 0.36), (0.55, 0.36, 0.26), (0.42, 0.40, 0.38)]
LUCI = [(1.0, 0.62, 0.28), (1.0, 0.70, 0.38), (1.0, 0.55, 0.22), (1.0, 0.82, 0.58), (0.72, 0.84, 1.0)]


def casa(x, y, w, p, piani, g, acceso=0.13):
    """Casa a falde: w lungo la facciata, p in profondità, g rotazione."""
    c, s = math.cos(g), math.sin(g)
    P = lambda u, v, z: (x + u * c - v * s, y + u * s + v * c, z)  # noqa: E731
    h, col = piani * 3.1 + 0.6, r.choice(INTONACI)
    k = r.uniform(0.7, 1.05)
    col = tuple(a * k for a in col)
    a, b = w / 2, p / 2
    for (u0, v0), (u1, v1) in (((-a, -b), (a, -b)), ((a, -b), (a, b)), ((a, b), (-a, b)), ((-a, b), (-a, -b))):
        faccia("facciata", [P(u0, v0, 0), P(u1, v1, 0), P(u1, v1, h), P(u0, v0, h)], col)
    colmo, sp = h + b * r.uniform(0.42, 0.55), 0.55
    tc = tuple(q * r.uniform(0.75, 1.1) for q in (0.20, 0.075, 0.042))
    for v in (-1, 1):
        q = [P(-a - sp, v * (b + sp), h - 0.25), P(a + sp, v * (b + sp), h - 0.25), P(a + sp, 0, colmo), P(-a - sp, 0, colmo)]
        faccia("tetto", q, tc)
        faccia("facciata", [P(-a - sp, v * (b + sp), h - 0.45), P(a + sp, v * (b + sp), h - 0.45), P(a + sp, v * (b + sp), h - 0.25), P(-a - sp, v * (b + sp), h - 0.25)], (0.10, 0.07, 0.05))
    for u in (-a, a):
        faccia("facciata", [P(u, -b, h), P(u, b, h), P(u, 0, colmo)], col)
    cu, cv = r.uniform(-a * 0.6, a * 0.6), r.choice((-1, 1)) * b * 0.35
    for (u0, v0), (u1, v1) in (((-.4, -.3), (.4, -.3)), ((.4, -.3), (.4, .3)), ((.4, .3), (-.4, .3)), ((-.4, .3), (-.4, -.3))):
        faccia("facciata", [P(cu + u0, cv + v0, h), P(cu + u1, cv + v1, h), P(cu + u1, cv + v1, colmo + 0.9), P(cu + u0, cv + v0, colmo + 0.9)], (0.25, 0.12, 0.08))
    persiana = r.choice([(0.03, 0.07, 0.045), (0.07, 0.04, 0.025), (0.12, 0.12, 0.11)])
    for lato, L, D in ((0, w, b), (1, p, a), (2, w, b), (3, p, a)):  # finestre solo sui lati che guardano la sala
        gl = g + lato * math.pi / 2
        n = Vector((math.sin(gl), -math.cos(gl), 0))
        if n.dot(Vector((-x, -y, 0)).normalized()) < 0.05:
            continue
        cc, ss = math.cos(gl), math.sin(gl)
        Q = lambda u, z, o: (x + u * cc + (D + o) * ss, y + u * ss - (D + o) * cc, z)  # noqa: E731
        k = max(1, int((L - 1.2) / 2.7))
        for i in range(k):
            u = (i - (k - 1) / 2) * (L - 1.2) / k
            for f in range(piani):
                z, hw, hh = f * 3.1 + 1.0, 0.52, 1.55
                if f == 0 and r.random() < 0.3:
                    continue
                on, chiusa = r.random() < acceso * (0.6 if f == 0 else 1), r.random() < 0.42
                faccia("facciata", [Q(u - hw - .14, z - .14, .02), Q(u + hw + .14, z - .14, .02), Q(u + hw + .14, z + hh + .14, .02), Q(u - hw - .14, z + hh + .14, .02)], tuple(min(1, q * 1.35) for q in col))
                if chiusa and not on:
                    faccia("facciata", [Q(u - hw, z, .05), Q(u + hw, z, .05), Q(u + hw, z + hh, .05), Q(u - hw, z + hh, .05)], persiana)
                    continue
                q = [Q(u - hw, z, .03), Q(u + hw, z, .03), Q(u + hw, z + hh, .03), Q(u - hw, z + hh, .03)]
                if on:
                    f2 = r.uniform(0.25, 1.0)
                    lc = tuple(a2 * f2 for a2 in (LUCI[4] if r.random() < 0.10 else r.choice(LUCI[:4])))
                    m1 = z + hh * r.choice((0.0, 0.0, 0.35, 0.55))  # tapparella o tenda a metà
                    faccia("accesa", [Q(u - hw, z, .03), Q(u + hw, z, .03), Q(u + hw, z + hh, .03), Q(u - hw, z + hh, .03)] if m1 == z else [Q(u - hw, z, .03), Q(u + hw, z, .03), Q(u + hw, m1, .03), Q(u - hw, m1, .03)], lc)
                    if m1 != z:
                        faccia("facciata", [Q(u - hw, m1, .05), Q(u + hw, m1, .05), Q(u + hw, z + hh, .05), Q(u - hw, z + hh, .05)], (0.4, 0.36, 0.3))
                    faccia("facciata", [Q(u - .03, z, .06), Q(u + .03, z, .06), Q(u + .03, z + hh, .06), Q(u - .03, z + hh, .06)], (0.3, 0.27, 0.22))
                else:
                    faccia("vetro", q)
                for sgn in (-1, 1):
                    uu = u + sgn * (hw + 0.30)
                    faccia("facciata", [Q(uu - .27, z, .07), Q(uu + .27, z, .07), Q(uu + .27, z + hh, .07), Q(uu - .27, z + hh, .07)], persiana)


def palla(k, c, raggio, n=8):
    vs = [[(c[0] + raggio * math.sin(math.pi * j / n) * math.cos(math.tau * i / n), c[1] + raggio * math.sin(math.pi * j / n) * math.sin(math.tau * i / n), c[2] + raggio * math.cos(math.pi * j / n)) for i in range(n)] for j in range(n + 1)]
    for j in range(n):
        for i in range(n):
            faccia(k, [vs[j][i], vs[j][(i + 1) % n], vs[j + 1][(i + 1) % n], vs[j + 1][i]])


lampioni = []


def lampione(x, y, h=6.0, watt=1500):
    palla("lampione", (x, y, h), 0.16, 6)
    faccia("facciata", [(x + 0.05, y - 0.05, 0), (x + 0.05, y + 0.05, 0), (x + 0.05, y + 0.05, h), (x + 0.05, y - 0.05, h)], (0.03, 0.03, 0.03))
    l = bpy.data.lights.new("l", "SPOT")
    l.energy, l.color, l.spot_size, l.spot_blend, l.shadow_soft_size = watt, (1.0, 0.60, 0.28) if r.random() < 0.8 else (1.0, 0.84, 0.64), 2.7, 0.9, 0.15
    o = bpy.data.objects.new("l", l)
    o.location = (x, y, h - 0.25)
    sc.collection.objects.link(o)
    lampioni.append(o)


def albero(x, y, h):
    for _ in range(9):
        c, q = (x + r.gauss(0, h * .12), y + r.gauss(0, h * .12), h * r.uniform(0.45, 0.95)), h * r.uniform(0.14, 0.24)
        palla("verde", c, q, 7)


# isolati lungo strade quasi parallele alla facciata, con vicoli che scendono verso il centro
STRADE = [-34, -66, -98, -138, -182, -232, -290, -360, -440]
VICOLO = lambda x: 14 + 0.10 * x  # noqa: E731  strada che si allontana dalla finestra
for i, sx in enumerate(STRADE):
    mezza = 80 + abs(sx) * 1.75
    y = -mezza
    while y < mezza:  # due file di case per isolato
        w = r.uniform(8, 17)
        for fila, x in ((0, sx - 9.5), (1, sx - 22)):
            if abs(y + w / 2 - VICOLO(x)) < 7 + w / 2 or (i == 2 and abs(y - 44) < 24):
                continue
            if r.random() < 0.10:
                albero(x, y + w / 2, r.uniform(6, 10))
                continue
            casa(x + r.uniform(-1, 1), y + w / 2, w, r.uniform(9, 11.5), r.choice((2, 2, 3, 3, 3, 4) if i > 0 else (2, 2, 3)), math.pi / 2 + r.gauss(0, 0.035), 0.15 if i < 5 else 0.20)
        y += w + (r.uniform(2.5, 7) if r.random() < 0.3 else 0.15)
    for x0, x1 in ((sx - 4.6, sx - 2.6), (sx + 3.6, sx + 5.6)):
        faccia("marciapiede", [(x0, -mezza, 0.12), (x1, -mezza, 0.12), (x1, mezza, 0.12), (x0, mezza, 0.12)])
    if i < 4:  # auto in sosta
        y = -mezza
        while y < mezza:
            y += r.uniform(5.2, 16)
            if abs(y - VICOLO(sx)) < 9:
                continue
            x, tc = sx + 2.4, r.choice([(0.30, 0.30, 0.31), (0.03, 0.03, 0.035), (0.16, 0.02, 0.02), (0.03, 0.05, 0.12), (0.45, 0.45, 0.44)])
            for prof, l0, l1, h0, h1, col in ((0.86, -2.1, 2.1, 0.30, 0.86, tc), (0.72, -1.2, 1.0, 0.86, 1.42, (0.02, 0.022, 0.026))):
                q = 0.0 if h0 < 0.5 else 0.32
                b = [(-prof, l0), (prof, l0), (prof, l1), (-prof, l1)]
                t = [(-prof * (1 - q * .5), l0 + q), (prof * (1 - q * .5), l0 + q), (prof * (1 - q * .5), l1 - q), (-prof * (1 - q * .5), l1 - q)]
                for a in range(4):
                    e = (a + 1) % 4
                    faccia("auto", [(x + b[a][0], y + b[a][1], h0), (x + b[e][0], y + b[e][1], h0), (x + t[e][0], y + t[e][1], h1), (x + t[a][0], y + t[a][1], h1)], col)
                faccia("auto", [(x + u, y + v, h1) for u, v in t], (0.72, 0.75, 0.80) if NEVE else tc)
    if i < 6:
        y = -mezza + r.uniform(0, 10)
        while y < mezza:
            lampione(sx - 3.0 + r.uniform(-0.3, 0.3), y)
            y += 24 + i * 5
for k in range(14):
    x = -20 - k * 21
    lampione(x, VICOLO(x) + (4 if k % 2 else -4))
# chiesa con campanile, illuminati dal basso
cx, cy = -132, 44
casa(cx, cy, 14, 30, 4, 0, 0)
Vc = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
tx, ty, tl, th = cx + 10, cy - 13, 3.0, 36
for (a0, b0), (a1, b1) in zip(Vc, Vc[1:] + Vc[:1]):
    faccia("facciata", [(tx + a0 * tl, ty + b0 * tl, 0), (tx + a1 * tl, ty + b1 * tl, 0), (tx + a1 * tl, ty + b1 * tl, th), (tx + a0 * tl, ty + b0 * tl, th)], (0.62, 0.50, 0.38))
    faccia("tetto", [(tx + a0 * tl * 1.15, ty + b0 * tl * 1.15, th), (tx + a1 * tl * 1.15, ty + b1 * tl * 1.15, th), (tx, ty, th + 9)], (0.16, 0.07, 0.045))
faccia("vetro", [(tx + tl + .03, ty - 1, th - 8), (tx + tl + .03, ty + 1, th - 8), (tx + tl + .03, ty + 1, th - 2.6), (tx + tl + .03, ty - 1, th - 2.6)])
for z in (11, 20, 26):
    faccia("facciata", [(tx + tl + .12, ty - tl - .15, z), (tx + tl + .12, ty + tl + .15, z), (tx + tl + .12, ty + tl + .15, z + .5), (tx + tl + .12, ty - tl - .15, z + .5)], (0.7, 0.62, 0.5))
for q, watt in ((-6, 5200), (4, 4200)):
    l = bpy.data.lights.new("faro", "SPOT")
    l.energy, l.color, l.spot_size, l.spot_blend = watt, (1.0, 0.72, 0.42), 1.0, 1.0
    o = bpy.data.objects.new("faro", l)
    o.location = (tx + 17, ty + q, 9)
    o.rotation_euler = (Vector((tx, ty, 26)) - o.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)
    lampioni.append(o)
palla("rossa", (-430, -150, 46), 0.7, 6)
# terreno e colline con le ultime case sparse
faccia("strada", [(60, -900, 0), (60, 900, 0), (-560, 900, 0), (-560, -900, 0)])
quota = lambda x, y: max(0, (-x - 480) / 1500) ** 0.8 * (95 + 42 * math.sin(y / 260 + 1) + 22 * math.sin(y / 97) + 9 * math.sin(y / 41 + x / 90))  # noqa: E731
N = 90
V = [[(-480 - 1700 * i / 26, -2600 + 5200 * j / N, quota(-480 - 1700 * i / 26, -2600 + 5200 * j / N)) for j in range(N + 1)] for i in range(27)]
for i in range(26):
    for j in range(N):
        faccia("colle", [V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]])
for _ in range(420):
    x = -500 - 1500 * r.random() ** 1.6
    y = r.gauss(0, 0.62) * (300 - x)
    if r.random() < 0.55:
        y = 210 * round(y / 210) + r.gauss(0, 34)  # frazioni
    palla("lontana", (x, y, quota(x, y) + 5), r.uniform(0.35, 0.85) * (1 - x / 1300), 5)

for k, (V, F, Cc) in mucchi.items():
    me = bpy.data.meshes.new(k)
    me.from_pydata(V, [], F)
    a = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    a.data.foreach_set("color", [q for f, c in zip(F, Cc) for _ in f for q in (*c, 1)])
    o = bpy.data.objects.new(k, me)
    me.materials.append(M[k])
    sc.collection.objects.link(o)
print("PAESE", {k: len(m[1]) for k, m in mucchi.items()}, "lampioni", len(lampioni), flush=True)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
c = cam.data
cam.location, cam.rotation_euler = OCCHIO, (math.radians(90), 0, math.radians(90))
c.sensor_fit, c.sensor_width = "HORIZONTAL", 36
c.lens = 36 * DIST / PIANO_W
c.clip_end = 5000
c.dof.use_dof, c.dof.focus_distance = True, 5.0
c.dof.aperture_fstop = (c.lens / 1000) / 0.017  # pupilla: 17 mm, sfocatura morbida ma il paese si riconosce
sc.render.resolution_x, sc.render.resolution_y = LARGO, round(LARGO * PIANO_H / PIANO_W)
sc.render.engine = "CYCLES"
p = bpy.context.preferences.addons["cycles"].preferences
try:
    p.compute_device_type = "METAL"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "METAL"
    sc.cycles.device = "GPU"
except Exception as e:  # noqa: BLE001
    print("CPU", e)
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = CAMPIONI, True, 4
sc.cycles.sample_clamp_indirect, sc.cycles.sample_clamp_direct = 6, 60
sc.render.film_transparent = True
sc.view_settings.view_transform = "Standard"
sc.render.image_settings.file_format, sc.render.image_settings.color_mode, sc.render.image_settings.quality = "WEBP", "RGBA", 82
mondo = bpy.data.worlds.new("m")
sc.world = mondo
mondo.use_nodes = True
fondo = next(n for n in mondo.node_tree.nodes if n.type == "BACKGROUND")
for nome, cielo, nebbia, esp, notte in (("notte", (0.010, 0.014, 0.026), (0.011, 0.012, 0.018), 1.25, True), ("alba", (0.62, 0.60, 0.66), (0.50, 0.47, 0.50), -0.2, False)):
    fondo.inputs[0].default_value = (*cielo, 1)
    for e in NEBBIA.values():
        e.inputs[0].default_value = (*nebbia, 1)
    sc.view_settings.exposure = esp
    for l in lampioni:
        l.hide_render = not notte and l.name.startswith("faro")
        if not notte:
            l.data.energy *= 0.25
    if not notte:
        for k in ("accesa", "lontana", "lampione"):
            b = next(n for n in M[k].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            b.inputs["Emission Strength"].default_value *= 0.35
    sc.render.filepath = os.path.join(USCITA, f"paese_{'neve_' if NEVE else ''}{nome}.webp")
    bpy.ops.render.render(write_still=True)
print("FATTO", {n: os.path.getsize(os.path.join(USCITA, f"paese_{'neve_' if NEVE else ''}{n}.webp")) // 1024 for n in ("notte", "alba")}, "KB")
