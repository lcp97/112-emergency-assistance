# Crediti

## Materiali di terzi

Di [Poly Haven](https://polyhaven.com) e [ambientCG](https://ambientcg.com), licenza CC0 (pubblico dominio). Scaricati da `strumenti/scarica_asset.py` e rielaborati da `strumenti/disegna_texture.py`.

| Nel gioco | Asset originale |
|---|---|
| Legno di pareti e mobili | [white_oak_veneer](https://polyhaven.com/a/white_oak_veneer) |
| Moquette | [Carpet012](https://ambientcg.com/a/Carpet012) |
| Pannelli fonoassorbenti | [Fabric030](https://ambientcg.com/a/Fabric030) |
| Tessuto delle sedie | [Fabric061](https://ambientcg.com/a/Fabric061) |
| Intonaco | [Plaster001](https://ambientcg.com/a/Plaster001) |
| Impronte su piani e plastiche | [Fingerprints002](https://ambientcg.com/a/Fingerprints002) |
| Cancelleria | [stationery_supplies](https://polyhaven.com/a/stationery_supplies) |
| Raccoglitori | [binder_notebook](https://polyhaven.com/a/binder_notebook) |
| Estintore, con le scritte rifatte in italiano | [korean_fire_extinguisher_01](https://polyhaven.com/a/korean_fire_extinguisher_01) |
| Piante | [potted_plant_02](https://polyhaven.com/a/potted_plant_02) |
| Piantine | [potted_plant_04](https://polyhaven.com/a/potted_plant_04) |
| Mela | [food_apple_01](https://polyhaven.com/a/food_apple_01) |
| Portablocco | [clipboard](https://polyhaven.com/a/clipboard) |

Colleghi e mani in prima persona: corpi, volti, vestiti e capelli di [MakeHuman](http://www.makehumancommunity.org), licenza CC0, generati con [MPFB2](https://github.com/makehumancommunity/mpfb2) e i pacchetti di [MH2_Asset_Repository_CCO](https://github.com/Makehuman-2/MH2_Asset_Repository_CCO). Persone inventate. Divise ricolorate, cuffie, espressioni e movimenti sono fatti in `blender/colleghi.py`. Proporzioni delle mani e prese sugli oggetti sono fatte in `blender/mani.py` e `blender/prese.py`.

Mappa, vie e coordinate: **© collaboratori di [OpenStreetMap](https://www.openstreetmap.org/copyright)**, dati con licenza [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Sono opere derivate da quei dati, con la stessa licenza: `data/citta.json` (parte geografica) e `data/osm/`. Le richieste usate sono in `strumenti/osm/`, la trasformazione in `strumenti/geografia.py`.

Caratteri: [B612 e B612 Mono](https://github.com/polarsys/b612), SIL Open Font License 1.1, disegnati per gli schermi degli aerei. Scritte a mano su lavagna, fogli e appunti: [Caveat](https://github.com/googlefonts/caveat) e [Kalam](https://github.com/itfoundry/kalam), SIL Open Font License 1.1; [Permanent Marker](https://fonts.google.com/specimen/Permanent+Marker), Apache License 2.0.

Motore grafico: [three.js](https://threejs.org). Modelli compressi con [glTF Transform](https://gltf-transform.dev) e [meshoptimizer](https://meshoptimizer.org). Tutti con licenza MIT.

## Fatto per questo gioco

- Modelli: stanza, corridoio, zona caffè e bagno in `blender/ambienti.py`; telefono da centrale, lampada e cuffie in `blender/apparecchi.py`; postazioni, tastiera, sedie e oggetti in `blender/postazione.py`; portatile e tazza in `blender/genera_modelli.py`.
- Lavagna, avvisi, fogli, etichette e cartelli: `strumenti/disegna_texture.py`. Nomi e marche inventati.
- Vista dalle finestre: `blender/paese.py`, un paese inventato.
- Luci precalcolate: `blender/componi_sala.py` e `blender/cuoci_luce.py`, con Blender 5.3.1.
- Suoni: generati dal codice in `src/audio.ts` e `src/linea.ts`. Le voci sono quelle di sistema del dispositivo.
- Casi, dialoghi, minigioco Guardafaro.

Città e vie sono vere. Persone, eventi, numeri di telefono, locali e posizione dei mezzi sono inventati.

Dedicato ad Alessandro e a chi di notte risponde al 112.
