"""Scarica da Poly Haven e ambientCG (licenza CC0) le texture e i modelli usati dal gioco.

Uso: python3 strumenti/scarica_asset.py   (i file già presenti vengono saltati)
"""
import io
import json
import os
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")
TEXTURE = {  # id Poly Haven -> nome nel gioco
    "white_oak_veneer": "rovere",
}
AMBIENTCG = {  # id ambientCG -> nome nel gioco
    "Carpet012": "moquette", "Fabric030": "pannello", "Fabric061": "sedia", "Plaster001": "intonaco", "Fingerprints002": "impronte",
}
MODELLI = [
    "stationery_supplies", "wall_clock", "binder_notebook", "korean_fire_extinguisher_01",
    "potted_plant_02", "potted_plant_04", "food_apple_01", "clipboard",
]
FONT = {  # scritte, licenza OFL o Apache: servono solo a disegnare fogli e lavagna (strumenti/disegna_texture.py)
    "B612.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/b612/B612-Regular.ttf",
    "B612-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/b612/B612-Bold.ttf",
    "Caveat.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/caveat/Caveat%5Bwght%5D.ttf",
    "Kalam.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/kalam/Kalam-Regular.ttf",
    "PermanentMarker.ttf": "https://raw.githubusercontent.com/google/fonts/main/apache/permanentmarker/PermanentMarker-Regular.ttf",
}


def leggi(url):
    richiesta = urllib.request.Request(url, headers={"User-Agent": "asset-fetch"})
    return urllib.request.urlopen(richiesta, timeout=60).read()


def salva(url, destinazione):
    if os.path.exists(destinazione):
        return 0
    os.makedirs(os.path.dirname(destinazione), exist_ok=True)
    dati = leggi(url)
    with open(destinazione, "wb") as f:
        f.write(dati)
    return len(dati)


def ambientcg(voce):
    """Archivio da 1K: tiene colore, normali (OpenGL) e ruvidità."""
    pid, nome = voce
    mappe = {"Color": "col", "NormalGL": "nor", "Roughness": "ruv"}
    if all(os.path.exists(f"{BASE}/texture/{nome}_{x}.jpg") for x in ("ruv",)):
        return 0
    dati = leggi(f"https://ambientcg.com/get?file={pid}_1K-JPG.zip")
    with zipfile.ZipFile(io.BytesIO(dati)) as z:
        for n in z.namelist():
            for m, s in mappe.items():
                if n == f"{pid}_1K-JPG_{m}.jpg":
                    with open(f"{BASE}/texture/{nome}_{s}.jpg", "wb") as f:
                        f.write(z.read(n))
    return len(dati)


def main():
    lavori = []
    for pid, nome in TEXTURE.items():
        f = json.loads(leggi("https://api.polyhaven.com/files/" + pid))
        for mappa, suffisso in (("Diffuse", "col"), ("nor_gl", "nor"), ("arm", "arm")):
            if mappa in f:
                lavori.append((f[mappa]["1k"]["jpg"]["url"], f"{BASE}/texture/{nome}_{suffisso}.jpg"))
            else:
                print("manca", pid, mappa, list(f))
    for pid in MODELLI:
        g = json.loads(leggi("https://api.polyhaven.com/files/" + pid))["gltf"]["1k"]["gltf"]
        lavori.append((g["url"], f"{BASE}/modelli/polyhaven/{pid}/{pid}.gltf"))
        for rel, info in g["include"].items():
            assert ".." not in rel and not rel.startswith("/")
            lavori.append((info["url"], f"{BASE}/modelli/polyhaven/{pid}/{rel}"))
    lavori += [(u, f"{BASE}/font/{n}") for n, u in FONT.items()]
    with ThreadPoolExecutor(8) as ex:
        totale = sum(ex.map(lambda a: salva(*a), lavori)) + sum(ex.map(ambientcg, AMBIENTCG.items()))
    print(len(lavori), "file,", round(totale / 1e6, 1), "MB scaricati")


main()
