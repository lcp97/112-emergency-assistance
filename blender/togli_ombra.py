"""Toglie dalle luci precalcolate la macchia nera sotto la tazza, che altrimenti resta sul banco quando la si alza.
L'ombra vera la fa il gioco (SFERE in src/mondo/materiali.ts), che la sposta con la tazza.
Si lancia una volta dopo ogni calcolo delle luci:  python3 blender/togli_ombra.py public/mondo
"""
import json, struct, sys
import numpy as np
from PIL import Image

DOVE = sys.argv[1]
OGGETTI = {"tazza_Tazza": 0.068}  # oggetto: raggio da ripulire, in metri
QUALITA = {"luce": 90, "luce_leggera": 86, "alba": 84, "alba_leggera": 80}  # come in cuoci_luce.py
TIPI, COMP = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}, {"SCALAR": 1, "VEC2": 2, "VEC3": 3}

d = open(f"{DOVE}/sala.glb", "rb").read()
n = struct.unpack_from("<I", d, 12)[0]
g, bin_ = json.loads(d[20:20 + n]), d[28 + n:]


def dati(i):
    a = g["accessors"][i]
    v, t, c = g["bufferViews"][a["bufferView"]], np.dtype(TIPI[a["componentType"]]), COMP[a["type"]]
    passo, da = v.get("byteStride", t.itemsize * c), v.get("byteOffset", 0) + a.get("byteOffset", 0)
    r = np.frombuffer(bin_, "u1", passo * (a["count"] - 1) + t.itemsize * c, da)
    x = np.lib.stride_tricks.as_strided(r, (a["count"], t.itemsize * c), (passo, 1)).copy().view(t).reshape(-1, c).astype(float)
    return x / np.iinfo(t).max if a.get("normalized") else x


def pezzi(nome):
    for o in g["nodes"]:
        if o.get("name") == nome:
            for p in g["meshes"][o["mesh"]]["primitives"]:
                yield p, dati(p["attributes"]["POSITION"]) * o.get("scale", [1, 1, 1]) + o.get("translation", [0, 0, 0])


piano = next((p, v) for p, v in pezzi("FissoL") if g["materials"][p["material"]]["name"] == "piano")
tri = dati(piano[0]["indices"]).astype(int).reshape(-1, 3)
V, U = piano[1][tri], dati(piano[0]["attributes"]["TEXCOORD_1"])[tri]
immagini = {k: np.asarray(Image.open(f"{DOVE}/{k}.webp").convert("RGB")).astype(float) for k in QUALITA}
for nome, raggio in OGGETTI.items():
    v = next(pezzi(nome))[1]
    base = v[v[:, 1] < v[:, 1].min() + 0.005]
    c = (base.min(0) + base.max(0)) / 2
    meglio = None
    for t, u in zip(V, U):
        M = np.c_[t[:, [0, 2]], np.ones(3)]
        if abs(np.linalg.det(M)) > 1e-9 and abs(t[:, 1].mean() - c[1]) < 0.01 and (np.linalg.solve(M.T, [c[0], c[2], 1]) > -1e-3).all():
            meglio = np.linalg.solve(M, u)
    u, scala = np.array([c[0], c[2], 1]) @ meglio, np.hypot(*meglio[0])
    for k, im in immagini.items():
        lato, r = im.shape[0], raggio * scala * im.shape[0]
        x, y, R = u[0] * lato, u[1] * lato, int(r) + 4
        x0, y0 = int(x) - R, int(y) - R
        q = im[y0:y0 + 2 * R, x0:x0 + 2 * R]
        yy, xx = np.mgrid[0:2 * R, 0:2 * R]
        dentro = np.hypot(xx + x0 + 0.5 - x, yy + y0 + 0.5 - y) < r
        q[dentro] = q[~dentro].mean(0)
        for _ in range(R * R * 3):  # la luce attorno si distende sul buco
            q[1:-1, 1:-1] = np.where(dentro[1:-1, 1:-1, None], (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]) / 4, q[1:-1, 1:-1])
for k, im in immagini.items():
    Image.fromarray(np.clip(im + 0.5, 0, 255).astype("u1")).save(f"{DOVE}/{k}.webp", quality=QUALITA[k], method=6)
