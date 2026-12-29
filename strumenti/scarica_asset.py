"""Scarica da Poly Haven (licenza CC0) le texture e i modelli usati dal gioco.

Uso: python3 strumenti/scarica_asset.py   (i file già presenti vengono saltati)
"""
import json
import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")
TEXTURE = {  # id Poly Haven -> nome nel gioco
    "dirty_carpet": "moquette",
    "white_oak_veneer": "rovere",
    "painted_plaster_wall": "intonaco",
    "velour_velvet": "pannello",
    "concrete_wall_008": "cemento",
}
MODELLI = [
    "office_notepads", "stationery_supplies", "wall_clock",
    "binder_notebook", "korean_fire_extinguisher_01",
]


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
    with ThreadPoolExecutor(8) as ex:
        totale = sum(ex.map(lambda a: salva(*a), lavori))
    print(len(lavori), "file,", round(totale / 1e6, 1), "MB scaricati")


main()
