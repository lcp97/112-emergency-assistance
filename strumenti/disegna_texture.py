"""Prepara le texture del gioco (public/mondo/tex) partendo da assets/texture e disegna fogli, cartelli e tasti.

Uso: python3 strumenti/disegna_texture.py   (richiede Pillow e numpy; prima: strumenti/scarica_asset.py)
Scrive anche assets/carte.json: dove si trova ogni foglio nella tavola "carte", letto dagli script di Blender.
"""
import json
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

QUI = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC, TEX = os.path.join(QUI, "assets", "texture"), os.path.join(QUI, "public", "mondo", "tex")
os.makedirs(TEX, exist_ok=True)
caso = random.Random(112)
rng = np.random.default_rng(112)


def apri(n, lato=1024):
    im = Image.open(os.path.join(SRC, n + ".jpg")).convert("RGB")
    return im if im.width == lato else im.resize((lato, lato), Image.LANCZOS)


def salva(im, n, q=82):
    if isinstance(im, np.ndarray):
        im = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8))
    im.save(os.path.join(TEX, n + ".webp"), quality=q, method=6)


def normali(alt, forza):
    """Mappa di normali (OpenGL) da un'altezza periodica 0..1."""
    dx = (np.roll(alt, -1, 1) - np.roll(alt, 1, 1)) * forza
    dy = (np.roll(alt, -1, 0) - np.roll(alt, 1, 0)) * forza
    n = np.dstack([-dx, dy, np.ones_like(alt)])
    return (n / np.linalg.norm(n, axis=2, keepdims=True) * 0.5 + 0.5) * 255


def grigio(im):
    return np.asarray(im.convert("L"), np.float32) / 255


def rumore(lato, celle, seme):
    """Rumore morbido e periodico, 0..1."""
    r = np.random.default_rng(seme).random((celle, celle)).astype(np.float32)
    im = Image.fromarray(np.tile(r, (3, 3)), "F").resize((lato * 3, lato * 3), Image.BICUBIC)
    return np.asarray(im)[lato:2 * lato, lato:2 * lato]


# ------------------------------------------------------------- moquette a quadrotte: 1 m = 2 x 2 quadrotte ruotate
def moquette():
    L, m = 1024, 512
    base, nor, ruv = apri("moquette_col"), apri("moquette_nor"), apri("moquette_ruv")
    col, nn, rr = np.zeros((L, L, 3), np.float32), np.zeros((L, L, 3), np.float32), np.zeros((L, L), np.float32)
    g = grigio(base)
    g = g / g.mean()
    for i in range(2):
        for j in range(2):
            giro = (i + j) % 2
            t, n = g[i * m:(i + 1) * m, j * m:(j + 1) * m], np.asarray(nor, np.float32)[i * m:(i + 1) * m, j * m:(j + 1) * m] / 127.5 - 1
            righe = np.sin(np.arange(m) / m * math.tau * 26)[:, None] * 0.05  # filato a righe: il verso cambia a ogni quadrotta
            if giro:
                righe = righe.T
            tono = [0.92, 1.10, 1.06, 0.95][i * 2 + j]
            t = np.clip(t, 0.55, 1.7) * tono * (1 + righe)
            bordo = np.minimum.outer(np.minimum(np.arange(m), np.arange(m)[::-1]), np.full(m, 999))
            bordo = np.minimum(bordo, bordo.T)
            fuga = 0.35 + 0.65 * np.clip(bordo / 4.0, 0, 1)
            y, x = slice(i * m, (i + 1) * m), slice(j * m, (j + 1) * m)
            col[y, x] = (t * fuga)[..., None] * np.array([118, 126, 136])
            n = n.copy()
            n[..., 0 if giro else 1] += np.cos(np.arange(m) / m * math.tau * 26)[None, :] * 0.18 if giro else np.cos(np.arange(m) / m * math.tau * 26)[:, None] * 0.18
            for k in range(5):
                f = (1 - k / 5) * 0.8
                n[k, :, 1] += f; n[m - 1 - k, :, 1] -= f; n[:, k, 0] -= f; n[:, m - 1 - k, 0] += f
            n[..., 2] = np.maximum(n[..., 2], 0.3)
            nn[y, x] = n / np.linalg.norm(n, axis=2, keepdims=True)
            rr[y, x] = 235
    salva(col, "moquette_col", 80)
    salva(nn * 127.5 + 127.5, "moquette_nor", 74)


# ------------------------------------------------------------- pannello minerale del soffitto, 60 x 60 cm
def soffitto():
    L = 512
    alt = 0.75 + 0.10 * rng.random((L, L)) + 0.12 * rumore(L, 40, 3)
    im = Image.fromarray((alt * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    for _ in range(2600):  # forellini e fessure
        x, y, r = caso.random() * L, caso.random() * L, caso.choice([0.6, 0.8, 1.1, 1.6])
        a = caso.random() * math.pi
        l = r * caso.choice([0.4, 1, 2.2])
        d.line([(x - l * math.cos(a), y - l * math.sin(a)), (x + l * math.cos(a), y + l * math.sin(a))], fill=int(30 + 60 * caso.random()), width=max(1, round(r)))
    alt = np.asarray(im.filter(ImageFilter.GaussianBlur(0.5)), np.float32) / 255
    col = (0.80 + 0.22 * np.clip((alt - 0.3) / 0.6, 0, 1))[..., None] * np.array([232, 231, 226])
    salva(col, "soffitto_col", 80)
    salva(normali(alt, 1.3), "soffitto_nor", 76)


def intonaco():
    """Pittura lavabile liscia: resta solo una leggera buccia d'arancia."""
    n = np.asarray(apri("intonaco_nor"), np.float32) / 127.5 - 1
    buccia = normali(rumore(1024, 200, 5) * 0.6 + rumore(1024, 90, 6) * 0.4, 1.6) / 127.5 - 1
    m = n * 0.18 + buccia * np.array([0.7, 0.7, 1])
    m[..., 2] = 1
    m /= np.linalg.norm(m, axis=2, keepdims=True)
    salva(m * 127.5 + 127.5, "intonaco_nor", 74)
    v = 0.96 + 0.03 * rumore(1024, 5, 8) + 0.02 * rumore(1024, 40, 9)
    salva(np.repeat((v * 236)[..., None], 3, 2), "intonaco_col", 74)


def tessuti():
    for n in ("pannello", "sedia"):
        g = grigio(apri(n + "_col"))
        g = np.clip(g / g.mean(), 0.4, 1.7) * 128
        salva(np.repeat(g[..., None], 3, 2), n + "_col", 78)
        salva(apri(n + "_nor"), n + "_nor", 76)


def piano():
    """Laminato scuro: grana fine, aloni e ditate nella ruvidità, qualche graffio."""
    L = 1024
    grana = rng.random((L, L)) * 0.5 + rumore(L, 256, 11) * 0.5
    col = 73 + 17 * (grana - 0.5) + 8 * (rumore(L, 6, 12) - 0.5)
    dita = grigio(apri("impronte_ruv"))
    dita = np.clip((dita - np.percentile(dita, 5)) / (np.percentile(dita, 95) - np.percentile(dita, 5)), 0, 1)
    ruv = 0.46 + 0.10 * (grana - 0.5) - 0.13 * (1 - dita) * np.clip(rumore(L, 5, 13) * 2 - 0.6, 0, 1) + 0.05 * rumore(L, 9, 14)
    graffi = Image.new("L", (L, L), 0)
    d = ImageDraw.Draw(graffi)
    for _ in range(70):
        x, y, a, l = caso.random() * L, caso.random() * L, caso.gauss(0.3, 0.7), 20 + caso.random() * 130
        d.line([(x, y), (x + l * math.cos(a), y + l * math.sin(a))], fill=int(40 + caso.random() * 90), width=1)
    gr = np.asarray(graffi.filter(ImageFilter.GaussianBlur(0.6)), np.float32) / 255
    # tazze appoggiate: due cerchi appena visibili
    yy, xx = np.mgrid[0:L, 0:L]
    for cx, cy in ((690, 300), (735, 345)):
        r = np.hypot(xx - cx, yy - cy)
        ruv -= 0.10 * np.exp(-((r - 34) / 2.2) ** 2) * (0.5 + 0.5 * rumore(L, 24, 15))
    legno = np.rot90(np.asarray(apri("rovere_col"), np.float32))  # laminato chiaro, venatura lungo il banco
    salva(np.array([203, 191, 172]) + (legno - legno.mean((0, 1))) * 0.62 * np.array([1, 1.02, 1.05]), "piano_col", 86)
    salva(np.repeat((np.clip(ruv + gr * 0.2, 0.2, 0.9) * 255)[..., None], 3, 2), "piano_ruv", 74)
    salva(normali(grana, 0.55), "piano_nor", 66)


def plastica():
    dita = grigio(apri("impronte_ruv", 512))
    dita = np.clip((dita - np.percentile(dita, 5)) / (np.percentile(dita, 95) - np.percentile(dita, 5)), 0, 1)
    v = 0.80 + 0.20 * dita * np.clip(rumore(512, 4, 21) * 1.6 - 0.2, 0, 1) + 0.12 * rumore(512, 7, 22)
    salva(np.repeat((np.clip(v, 0, 1) * 255)[..., None], 3, 2), "plastica_ruv", 76)


def piastrelle():
    """Bagno: 4 x 4 piastrelle 15 x 15 cm in 60 cm."""
    L, n = 512, 4
    p = L // n
    alt, col = np.ones((L, L), np.float32), np.zeros((L, L), np.float32)
    for i in range(n):
        for j in range(n):
            t = 228 + caso.gauss(0, 4)
            col[i * p:(i + 1) * p, j * p:(j + 1) * p] = t
    b = np.minimum(np.arange(L) % p, p - 1 - np.arange(L) % p)
    d = np.minimum.outer(b, np.full(L, 999))
    d = np.minimum(d, d.T)
    alt = np.clip(d / 5, 0, 1)
    fuga = d < 1.6
    col[fuga] = 150
    salva(np.repeat(col[..., None], 3, 2) * np.array([0.97, 1.0, 0.99]), "piastrelle_col", 82)
    salva(normali(alt + 0.03 * rumore(L, 12, 31), 2.2), "piastrelle_nor", 80)


# ------------------------------------------------------------- tavola dei fogli
LATO = 2048
tavola = Image.new("RGB", (LATO, LATO), (40, 42, 45))
posti = {}
cursore = [0, 0, 0]


def font(nome, px, peso=None):
    f = ImageFont.truetype(os.path.join(QUI, "assets", "font", nome + ".ttf"), px)
    if peso and nome == "Caveat":
        f.set_variation_by_axes([peso])
    return f


def foglio(nome, w, h, fondo=(244, 243, 238)):
    """Riserva un rettangolo nella tavola e restituisce immagine e penna."""
    im = Image.new("RGB", (w, h), fondo)
    return im, ImageDraw.Draw(im)


attesa = []


def posa(nome, im):
    attesa.append((nome, im))


def sistema(nome, im):
    w, h = im.size
    if cursore[0] + w + 4 > LATO:
        cursore[0], cursore[1], cursore[2] = 0, cursore[1] + cursore[2] + 4, 0
    x, y = cursore[0] + 2, cursore[1] + 2
    assert y + h <= LATO, f"tavola piena: {nome}"
    tavola.paste(im, (x, y))
    posti[nome] = [x / LATO, 1 - (y + h) / LATO, (x + w) / LATO, 1 - y / LATO]
    cursore[0] += w + 4
    cursore[2] = max(cursore[2], h)


def scrivi(d, x, y, testo, f, colore, passo=None, storto=0.0):
    for riga in testo.split("\n"):
        d.text((x + caso.uniform(-storto, storto), y + caso.uniform(-storto, storto) * 0.5), riga, font=f, fill=colore)
        y += passo or f.size * 1.2
    return y


def omino(d, x, y, s, colore, donna=False):
    d.ellipse([x - s * .11, y - s * .5, x + s * .11, y - s * .28], fill=colore)
    if donna:
        d.polygon([(x - s * .1, y - s * .25), (x + s * .1, y - s * .25), (x + s * .24, y + s * .18), (x - s * .24, y + s * .18)], fill=colore)
    else:
        d.rounded_rectangle([x - s * .17, y - s * .25, x + s * .17, y + s * .15], s * .05, fill=colore)
    for q in (-1, 1):
        d.rounded_rectangle([x + q * s * .07 - s * .055, y + s * .1, x + q * s * .07 + s * .055, y + s * .5], s * .03, fill=colore)


def estintore():
    """L'estintore di Poly Haven è coreano: qui le sue scritte diventano italiane. Ridipinge le texture scaricate, e si può rilanciare."""
    dove = os.path.join(QUI, "assets", "modelli", "polyhaven", "korean_fire_extinguisher_01", "textures", "korean_fire_extinguisher_01_")
    n = dove + "body_diff_1k.jpg"
    im = Image.open(n).convert("RGB")
    a = np.asarray(im).astype(float)
    for y in range(34, 102):  # la base: vernice pulita, presa dalla colonna libera a destra delle lettere
        a[y, 20:318] = a[y, 318:328].mean(0)
    a[34:102, 20:318] += np.random.default_rng(4).normal(0, 3, (68, 298, 1))
    im = Image.fromarray(np.clip(a, 0, 255).astype("u1"))
    d = ImageDraw.Draw(im)
    d.text((168, 67), "ESTINTORE", font=font("B612-Bold", 47), fill=(206, 200, 194), anchor="mm")
    x0, y0, blu, scuro = 196, 600, (34, 44, 110), (40, 42, 48)
    d.rectangle((x0, y0, 433, 688), fill=(226, 226, 222))
    d.rectangle((x0 + 78, y0 + 2, 353, y0 + 37), fill=blu)
    d.text((x0 + 117, y0 + 12), "ESTINTORE", font=font("B612-Bold", 12), fill="white", anchor="mm")
    d.text((x0 + 117, y0 + 27), "a polvere 6 kg", font=font("B612-Bold", 9), fill=(255, 206, 70), anchor="mm")
    d.text((x0 + 117, y0 + 50), "34A  233B  C", font=font("B612-Bold", 11), fill=scuro, anchor="mm")
    scrivi(d, x0 + 82, y0 + 62, "Pressione 14 bar\nDa -20 a +60 gradi", font("B612", 8), scuro, 11)
    for k, (t, c) in enumerate((("COME SI USA", (206, 112, 50)), ("AVVERTENZE", blu), ("CONTROLLI", (206, 112, 50)))):
        y = y0 + 3 + k * 29
        d.rectangle((x0 + 3, y, x0 + 75, y + 8), fill=c)
        d.text((x0 + 39, y + 4), t, font=font("B612-Bold", 7), fill="white", anchor="mm")
        scrivi(d, x0 + 4, y + 9, (("1 Togli la spina\n2 Punta alla base", "Arieggiare dopo l'uso\nnei locali chiusi", "Ogni 6 mesi\nRevisione ogni 3 anni"))[k], font("B612", 7), scuro, 8)
    for k in range(3):  # i tre gesti
        cx = x0 + 171 + k * 25
        d.ellipse((cx - 10, y0 + 15, cx + 10, y0 + 35), outline=(190, 44, 40), width=1)
        d.line((cx - 5, y0 + 30, cx + 2 + k, y0 + 21), fill=scuro, width=2)
        d.text((cx, y0 + 8), str(k + 1), font=font("B612-Bold", 9), fill=(190, 44, 40), anchor="mm")
    for k, t in enumerate("ABC"):
        d.rectangle((x0 + 162 + k * 25, y0 + 44, x0 + 181 + k * 25, y0 + 63), fill=(190, 44, 40))
        d.text((x0 + 171.5 + k * 25, y0 + 54), t, font=font("B612-Bold", 14), fill="white", anchor="mm")
    d.text((x0 + 197, y0 + 76), "Matr. 004117", font=font("B612", 9), fill=scuro, anchor="mm")
    im.save(n, quality=93)
    # cartellino dei controlli, appeso al collo
    n = dove + "paper_diff_1k.jpg"
    im = Image.open(n).convert("RGB")
    im.paste(im.crop((570, 420, 942, 974)), (64, 68))  # carta pulita, dal retro
    d, r = ImageDraw.Draw(im), (196, 60, 58)
    d.rectangle((56, 61, 442, 629), outline=r, width=14)
    d.rectangle((56, 61, 442, 136), fill=r)
    d.text((249, 98), "CONTROLLI", font=font("B612-Bold", 46), fill=(232, 230, 226), anchor="mm")
    for k, t in enumerate(("Estintore n. 7", "Corridoio, piano 1", "Polvere 6 kg")):
        d.text((84, 152 + k * 30), t, font=font("B612", 24), fill=scuro)
    d.line((70, 246, 428, 246), fill=r, width=5)
    for k, t in enumerate(("12 / 23", "06 / 24", "12 / 24", "06 / 25", "12 / 25", "06 / 26", "12 / 26")):
        y = 258 + k * 50
        d.text((84, y), t, font=font("Kalam", 32), fill=(34, 48, 108))
        d.text((250, y), ("ok", "ok", "ok", "ok, polvere", "ok", "ok", "ok")[k], font=font("Kalam", 32), fill=(34, 48, 108))
        d.line((70, y + 46, 428, y + 46), fill=scuro, width=2)
    im.save(n, quality=93)


def fogli():
    # lavagna dei turni, 1.60 x 1.00 m
    im, d = foglio("lavagna", 1240, 776, (236, 238, 238))
    blu, nero, rosso, verde = (30, 58, 130), (38, 40, 46), (176, 38, 34), (24, 112, 66)
    m = lambda px: font("PermanentMarker", px)  # noqa: E731
    d.text((40, 22), "TURNI SETTIMANA", font=m(56), fill=nero)
    d.line([(40, 96), (640, 91)], fill=rosso, width=5)
    gg = ["LUN", "MAR", "MER", "GIO", "VEN", "SAB", "DOM"]
    x0, y0, cw, ch = 40, 128, 118, 78
    for i, g in enumerate(gg):
        d.text((x0 + 138 + i * cw, y0), g, font=m(32), fill=blu)
    nomi = ["Marta", "Gianni", "Debora", "Matteo", "Tea", "TU"]
    for r, n in enumerate(nomi):
        y = y0 + 56 + r * ch
        d.text((x0, y + 8), n, font=m(38), fill=rosso if n == "TU" else nero)
        for i in range(7):
            t = "N" if (r + i) % 5 == 0 or (n == "TU" and i == 2) else caso.choice(["M", "P", "", "R", "P", "M"])
            d.text((x0 + 152 + i * cw + caso.uniform(-6, 6), y + 6 + caso.uniform(-4, 4)), t, font=m(40), fill={"N": blu, "R": verde}.get(t, nero))
    for i in range(8):
        d.line([(x0 + 126 + i * cw, y0 + 2), (x0 + 127 + i * cw, y0 + 56 + 6 * ch)], fill=(150, 155, 160), width=2)
    for r in range(7):
        d.line([(x0, y0 + 50 + r * ch), (x0 + 126 + 7 * cw, y0 + 51 + r * ch)], fill=(150, 155, 160), width=2)
    scrivi(d, 1010, 60, "DA FARE", m(34), rosso)
    scrivi(d, 1010, 118, "- cialde!!\n- toner\n- lampada\n  posto 3", font("Kalam", 36), nero, 50, 3)
    scrivi(d, 1010, 400, "RADIO OK\nore 21:40", m(30), verde, 42)
    d.text((44, 690), "Chi finisce il caffè lo ricompra", font=font("Kalam", 40), fill=blu)
    alone = Image.effect_noise((1240, 776), 14).filter(ImageFilter.GaussianBlur(26))  # pennarello cancellato male
    im = Image.blend(im, Image.merge("RGB", [alone] * 3), 0.05)
    posa("lavagna", im)
    # quadrante dell'orologio a muro: le lancette le muove il gioco
    im, d = foglio("orologio", 480, 480, (236, 235, 230))
    for i in range(60):
        a, q = math.radians(i * 6), i % 5 == 0
        c, s = math.sin(a), -math.cos(a)
        d.line([(240 + c * (196 if q else 208), 240 + s * (196 if q else 208)), (240 + c * 222, 240 + s * 222)], fill=(30, 32, 36), width=9 if q else 3)
    for i in range(1, 13):
        a = math.radians(i * 30)
        d.text((240 + 160 * math.sin(a), 240 - 160 * math.cos(a)), str(i), font=font("B612-Bold", 46), fill=(30, 32, 36), anchor="mm")
    posa("orologio", im.resize((192, 192), Image.LANCZOS))
    # alfabeto telefonico A3
    im, d = foglio("alfabeto", 400, 566)
    d.rectangle([0, 0, 400, 70], fill=(28, 84, 92))
    d.text((24, 14), "Alfabeto telefonico", font=font("B612-Bold", 32), fill="white")
    voci = "Ancona Bologna Como Domodossola Empoli Firenze Genova Hotel Imola Livorno Milano Napoli Otranto Padova Quarto Roma Savona Torino Udine Venezia Zara".split()
    for i, v in enumerate(voci):
        x, y = 26 + (i // 11) * 190, 88 + (i % 11) * 43
        d.text((x, y), v[0], font=font("B612-Bold", 30), fill=(28, 84, 92))
        d.text((x + 40, y + 5), v, font=font("B612", 23 if len(v) < 10 else 20), fill=(50, 52, 56))
    posa("alfabeto", im.resize((396, 560)))
    # blocco appunti con riga e scrittura
    im, d = foglio("blocco", 400, 560, (247, 243, 224))
    for y in range(84, 560, 34):
        d.line([(0, y), (400, y)], fill=(178, 196, 214), width=2)
    d.line([(52, 0), (52, 560)], fill=(214, 140, 140), width=2)
    k = font("Kalam", 31)
    for i, t in enumerate(["21:50 consegne ok", "ALFA 3 rientra tardi", "", "chiedere SEMPRE:", "- piano / citofono", "- respira?", "- quanti sono", "", "richiamare Novara", "per posto letto", "", "caffè: 2 (forse 3)"]):
        d.text((64 + caso.uniform(-3, 5), 50 + i * 34 + caso.uniform(-3, 2)), t, font=k, fill=(34, 48, 108))
    d.line([(196, 190), (332, 186)], fill=(176, 38, 34), width=3)
    for i in range(16):  # scarabocchi mentre si aspetta in linea
        a = i * 0.9
        d.arc([300 + 5 * math.cos(a), 478 + 5 * math.sin(a), 372 - i, 540 - i], 20 * i, 20 * i + 300, fill=(34, 48, 108), width=1)
    posa("blocco", im.resize((394, 552)))
    # post-it
    for i, (c, t) in enumerate([((250, 226, 104), "Interno 4\n= IO"), ((250, 226, 104), "password:\nNO qui!"), ((246, 160, 178), "chiama\nmamma"), ((168, 218, 150), "turno\nsabato?"), ((150, 206, 232), "posto 3:\nsfarfalla"), ((250, 226, 104), "respira\nanche tu")]):
        im, d = foglio("p", 190, 190, c)
        g = np.asarray(im, np.float32) * np.linspace(0.93, 1.04, 190)[:, None, None]
        im = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(im)
        scrivi(d, 16, 38, t, font("Caveat", 48, 600), (38, 42, 74), 50, 2)
        posa(f"postit{i + 1}", im)
    # avvisi in bacheca, A4
    def avviso(nome, titolo, corpo, tinta, piede=""):
        im, d = foglio(nome, 300, 424)
        d.rectangle([0, 0, 300, 58], fill=tinta)
        d.text((18, 14), titolo, font=font("B612-Bold", 24), fill="white")
        y = scrivi(d, 18, 78, corpo, font("B612", 19), (48, 50, 54), 28)
        if piede:
            d.text((18, max(y + 8, 372 if '\n' not in piede else 346)), piede, font=font("Kalam", 26), fill=(176, 38, 34), spacing=-6)
        posa(nome, im)
    avviso("avviso1", "Pausa caffè", "Una cialda a testa.\nPoi si paga: barattolo\nnell'anta a sinistra.\n\nLa tazzina si lava.\nSì, anche la tua.", (124, 78, 42), "Grazie! M.")
    avviso("avviso2", "Cena di reparto", "Venerdì 15, ore 20:30\n\nChi viene si segna qui:\n\n 1.  Marta\n 2.  Gianni + 1\n 3.  Debora\n 4.", (38, 92, 128), "turno N: portiamo\nnoi il dolce")
    avviso("avviso3", "In caso di incendio", "1. Dai l'allarme\n2. Chiudi le porte\n3. Segui i cartelli verdi\n4. Non usare l'ascensore\n5. Punto di raccolta:\n    cortile interno", (178, 40, 34))
    im, d = foglio("piantina", 424, 300)
    d.text((14, 8), "Piano di evacuazione", font=font("B612-Bold", 22), fill=(178, 40, 34))
    d.rectangle([20, 50, 300, 270], outline=(60, 62, 66), width=5)
    for r in ([60, 90, 120, 120], [190, 90, 250, 120], [90, 170, 180, 200], [300, 50, 404, 270], [220, 210, 300, 270]):
        d.rectangle(r, outline=(60, 62, 66), width=3)
    d.line([(140, 180), (260, 150), (340, 150), (340, 262)], fill=(20, 140, 74), width=7)
    d.polygon([(328, 250), (352, 250), (340, 272)], fill=(20, 140, 74))
    d.ellipse([132, 172, 150, 190], fill=(30, 90, 190))
    posa("piantina", im)
    # cartelli
    im, d = foglio("uscita", 500, 200, (10, 132, 70))
    b = (246, 252, 247)
    d.rectangle([330, 32, 460, 172], fill=b)
    d.line([(120, 60), (96, 104), (130, 116), (108, 164)], fill=b, width=17, joint="curve")
    d.line([(96, 104), (62, 146), (34, 146)], fill=b, width=16, joint="curve")
    d.line([(118, 66), (158, 92), (178, 78)], fill=b, width=12, joint="curve")
    d.line([(116, 66), (80, 74), (66, 100)], fill=b, width=12, joint="curve")
    d.ellipse([124, 20, 154, 50], fill=b)
    d.line([(206, 102), (290, 102)], fill=b, width=14)
    d.polygon([(280, 74), (318, 102), (280, 130)], fill=b)
    posa("uscita", im)
    im, d = foglio("wc", 260, 260, (34, 74, 98))
    omino(d, 84, 132, 170, b)
    omino(d, 176, 132, 170, b, True)
    d.line([(130, 44), (130, 220)], fill=b, width=5)
    posa("wc", im)
    im, d = foglio("estintore", 200, 200, (190, 28, 26))
    d.rounded_rectangle([78, 62, 128, 170], 14, fill=b)
    d.rectangle([92, 42, 114, 64], fill=b)
    d.line([(114, 48), (150, 56), (156, 96)], fill=b, width=9)
    posa("estintore", im)
    im, d = foglio("soccorso", 200, 200, (10, 132, 70))
    d.rectangle([80, 34, 120, 166], fill=b)
    d.rectangle([34, 80, 166, 120], fill=b)
    posa("soccorso", im)
    im, d = foglio("tirare", 220, 60, (232, 234, 234))
    d.text((34, 10), "TIRARE", font=font("B612-Bold", 36), fill=(44, 48, 52))
    posa("tirare", im)
    # specchio del bagno: non riflette davvero, è appannato e macchiato di calcare
    w, h = 380, 300
    im, d = foglio("specchio", w, h, (150, 160, 162))
    y = np.linspace(0, 1, h)[:, None, None]
    a = np.array([176, 188, 190]) * (1 - y) ** 0.7 + np.array([104, 116, 118]) * y ** 0.8
    a = np.repeat(a, w, 1) * (0.94 + 0.12 * np.asarray(Image.fromarray(rumore(512, 5, 41)).resize((w, h))))[..., None]
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    d.rectangle([150, 120, 236, 300], fill=(92, 106, 112))  # la porta alle spalle, sfocata
    im = im.filter(ImageFilter.GaussianBlur(9))
    d = ImageDraw.Draw(im, "RGBA")
    for _ in range(260):
        x, yy, q = caso.random() * w, h - abs(caso.gauss(0, 0.20)) * h, caso.uniform(0.3, 1.1)
        d.ellipse([x - q, yy - q, x + q, yy + q * 1.3], fill=(214, 222, 220, 34))
    for x, yy, l in ((92, 170, 30), (300, 90, 46), (246, 214, 24)):
        d.line([(x, yy), (x + 2, yy + l)], fill=(214, 224, 224, 60), width=2)
    posa("specchio", im.resize((253, 200)))
    # etichette e confezioni, tutte inventate
    im, d = foglio("fazzoletti", 420, 160, (92, 148, 168))
    for i in range(9):
        d.ellipse([i * 56 - 30, 60 + 14 * math.sin(i), i * 56 + 46, 190], fill=(120 + i * 6, 178, 190))
    d.text((112, 26), "fazzoletti", font=font("Caveat", 74, 700), fill="white")
    posa("fazzoletti", im)
    im, d = foglio("gel", 170, 200, (238, 244, 246))
    d.rectangle([0, 0, 170, 54], fill=(40, 132, 160))
    d.text((18, 8), "GEL", font=font("B612-Bold", 34), fill="white")
    scrivi(d, 16, 72, "igienizzante\nmani\n500 ml", font("B612", 21), (40, 60, 72), 32)
    posa("gel", im)
    im, d = foglio("biscotti", 320, 130, (196, 62, 40))
    d.ellipse([190, 14, 310, 122], fill=(214, 160, 92))
    for _ in range(12):
        x, y = 214 + caso.random() * 70, 34 + caso.random() * 62
        d.ellipse([x, y, x + 12, y + 10], fill=(74, 40, 22))
    d.text((18, 28), "Frolla\nnotturna", font=font("Caveat", 50, 700), fill=(255, 240, 210), spacing=-4)
    posa("biscotti", im)
    im, d = foglio("cialde", 300, 120, (58, 34, 26))
    d.text((22, 20), "CIALDE", font=font("B612-Bold", 42), fill=(236, 204, 160))
    d.text((24, 74), "tostato scuro · 50 pz", font=font("B612", 20), fill=(206, 170, 128))
    posa("cialde", im)
    # dorsi dei faldoni
    for i, (t, c) in enumerate([("TURNI", (32, 74, 122)), ("PROCEDURE", (128, 36, 36)), ("MANUTENZIONE", (36, 100, 72)), ("RADIO", (60, 62, 70)), ("FORMAZIONE", (150, 98, 30)), ("ARCHIVIO", (32, 74, 122))]):
        im, d = foglio("f", 90, 300, (240, 239, 233))
        t2 = Image.new("RGB", (270, 60), (240, 239, 233))
        ImageDraw.Draw(t2).text((8, 12), t, font=font("B612-Bold", 30), fill=(40, 42, 48))
        im.paste(t2.rotate(90, expand=True), (15, 24))
        d.rectangle([0, 0, 90, 20], fill=c)
        posa(f"dorso{i + 1}", im)
    # tasti: tastiera del banco e telefono
    from_g = json.load(open(os.path.join(QUI, "assets", "tasti.json")))
    for t in from_g:
        im, d = foglio("t", 60, 60, (44, 46, 50))
        f = font("B612-Bold", 34 if len(t) == 1 else 22 if len(t) < 4 else 15)
        if t == "◆":
            d.polygon([(30, 16), (44, 30), (30, 44), (16, 30)], fill=(206, 210, 214))
        elif t in "←→↑↓⇧⌫↵":
            r = {"←": 180, "→": 0, "↑": 270, "⇧": 270, "↓": 90, "⌫": 180, "↵": 180}[t]
            p = [(-16, 0), (6, 0), (6, -9), (18, 0), (6, 9), (6, 0)]
            c, s = math.cos(math.radians(r)), math.sin(math.radians(r))
            q = [(30 + x * c - y * s, 30 + x * s + y * c) for x, y in p]
            d.line(q[:2], fill=(206, 210, 214), width=4)
            d.polygon(q[2:5], fill=(206, 210, 214))
        else:
            d.text((30, 30), t, font=f, fill=(206, 210, 214), anchor="mm")
        posa("tasto_" + t, im)
    for n, im in sorted(attesa, key=lambda a: (-a[1].height, -a[1].width)):
        sistema(n, im)
    salva(tavola, "carte_col", 86)
    json.dump(posti, open(os.path.join(QUI, "assets", "carte.json"), "w"), indent=0, ensure_ascii=False)
    print("tavola fino a riga", cursore[1] + cursore[2])


if __name__ == "__main__":
    for f in (moquette, soffitto, intonaco, tessuti, piano, plastica, piastrelle, fogli, estintore):
        f()
    for n in ("col", "nor"):
        salva(apri("rovere_" + n), "rovere_" + n, 80)
    print({f: os.path.getsize(os.path.join(TEX, f)) // 1024 for f in sorted(os.listdir(TEX))})
