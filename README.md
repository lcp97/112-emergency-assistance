# 112, turno di notte

Un gioco in prima persona: una notte, dalle 22 alle 6, da centralinista del 112 nel Piemonte orientale. Si gioca nel browser, da computer e da telefono.

![La sala operativa vista dalla scrivania](docs/schermate/sala.jpg)

**È un gioco, non formazione sanitaria.** In un'emergenza vera chiama il 112.

## Giocare

**[Gioca nel browser](https://lcp97.github.io/112-emergency-assistance/)**, da computer o da telefono, senza installare nulla. La pagina si aggiorna da sola a ogni modifica su `main`. Sul telefono, «Aggiungi alla schermata Home» lo apre a tutto schermo, come un'app.

Per provarlo in locale:

```sh
npm ci
npm run build
npm run preview
```

Serve Node 22.18 o successivo. `dist/` è un sito statico con soli percorsi relativi: funziona in qualunque cartella di un server e dentro un iframe chiuso. Non si apre con un doppio clic su `index.html`, serve un server.

Se la cartella è su Google Drive, usa `strumenti/prepara_mac.sh`: compila in `~/Library/Caches/112-emergency-assistance/lavoro`.

La prima volta conviene la **Notte guidata**: sei minuti con una collega accanto, solo le cose base. Il pulsante «?» spiega la schermata aperta.

| | Computer | Telefono |
|---|---|---|
| Guardarsi intorno | trascina col mouse | trascina |
| Usare un oggetto | clic | tocco |
| Rispondere | R, o clic sulla linea che lampeggia | tocco sulla linea |
| Scegliere una frase | 1–4 | tocco |
| Scheda, mappa, protocolli | S, M, P | pulsanti in basso |
| Bere dalla tazza, asciugare se si rovescia | clic sulla tazza | tocco |
| Caffè e bagno | clic sulla barra di sonno o vescica | tocco sulla barra |
| Tornare alla sala | Esc | freccia in alto |

## Com'è fatto

| Cartella | Contenuto |
|---|---|
| `data/` | casi, città, protocolli e Notte guidata: per aggiungere una chiamata basta `casi.json`; `data/osm/` contiene le vie vere e le scelte del gioco |
| `src/gioco/` | simulazione del turno e valutazione, senza grafica |
| `src/mondo/` | sala 3D con three.js |
| `src/ui/` | schermate, mappa, minigioco |
| `blender/` | script che creano modelli e luci |
| `public/mondo/` | sala, luci e texture già pronte per il browser |
| `test/` | prove automatiche |
| `docs/` | [realismo e fonti](docs/realismo.md), [prove](docs/prove.md), schermate |

Crediti e licenze: [CREDITS.md](CREDITS.md).

## Sonno, vescica e altri bisogni

Barre, soglie, testi e pause stanno in `data/bisogni.json`. Per aggiungere un bisogno si scrive una voce in `bisogni` e la pausa che lo soddisfa in `pause`: barra, avvisi, salvataggio e rapporto arrivano da soli. La scena della pausa, se serve, va in `src/mondo/pause.ts`; il punto della sala dove si svolge è in `luoghi`, dentro `blender/componi_sala.py`. Le regole sono in `src/gioco/bisogni.ts`, provate da `test/bisogni.test.ts`.

## Notti, chiamate e umorismo

- **Notti**: `data/notti.json`. Meteo, velocità dei mezzi, chiamate fisse e frase d'apertura. Una voce nuova compare da sola nel menu. L'intensità (tranquilla, normale, pesante) moltiplica le chiamate. Le regole sono in `src/gioco/notti.ts`.
- **Chiamate**: `data/casi.json` e `data/casi_notte.json`. In una battuta: `sarcasmo` è la battuta (toglie un po' di sonno, non toglie punti), `manovra` avvia una manovra guidata, `chiude` fa riattaccare chi chiama. In un caso: `nascosta` vuol dire che sembra una scemenza e non lo è, `notti` lo limita a certe notti, `commenti` è quello che si dice in sala dopo, `radio` quello che racconta l'equipaggio.
- **Manovre al telefono**: `data/manovre.json`. Ritmo del massaggio, colpi e spinte, pressione sulla ferita, spinte del parto.
- **Radio con gli equipaggi**: `data/radio.json`. Le loro domande, le tue risposte e gli effetti su tempi e umore.
- **Com'è andata a finire**: `data/storie.json`. Per ogni chiamata e per ogni esito, quando e che cosa è successo dopo. Compaiono a fine turno.
- **Rumori al telefono**: `data/rumori.json` dice che cosa si sente dietro la voce, quanto forte e tra quali fatti; `dice` è la riga scritta per chi gioca senza audio. I rumori li calcola `src/linea.ts`. Una battuta con `suono` nasce da un rumore: chi lo coglie risparmia le domande a cui risponde.
- **Carriera**: `data/carriera.json` per gradi, giorni a casa e testi; `src/gioco/carriera.ts` per le regole. La stanchezza fa correre il sonno, la fiducia porta i colleghi a coprire una linea.
- **Voci della sala**: `data/voci_sala.json`. **Titoli della pagella**: `data/titoli.json`.

Per provare tutto: `npm test`. Per una notte sola: `node test/notte.test.ts capodanno`.

## Cambiare la mappa

Città, ospedali, mezzi e vie usate stanno in `data/osm/scelte.json`. Le richieste a OpenStreetMap sono in `strumenti/osm/*.ql` e si fanno una volta sola, salvando le risposte in una cartella fuori dalla repo; poi:

```sh
python3 -I strumenti/geografia.py cartella_dati_osm
npm test
```

Il test fallisce se una via dei casi non esiste nel comune scritto o se il segnaposto è altrove. Per aggiungere Alessandria e Asti si allarga l'area nelle richieste e si completano le scelte.

## Mettere Alessandro nel gioco

Il protagonista è separato dalla telecamera. Con un modello GLB:

```sh
Blender -b --factory-startup -P blender/importa_personaggio.py -- alessandro_originale.glb 1.80
```

Lo script sistema altezza, orientamento, peso e texture, e scrive `public/mondo/alessandro.glb`. Poi si indica il file in `MODELLO_PROTAGONISTA`, dentro `src/mondo/persona.ts`. Il tasto F3 mostra la terza persona, ancora sperimentale. Per farlo sedere serve un modello con scheletro o già in posa seduta.

## Rifare modelli e luci

Serve Blender 5.3.1. Non occorre per compilare il gioco.

```sh
python3 strumenti/scarica_asset.py
python3 strumenti/disegna_texture.py
Blender -b --factory-startup -P blender/paese.py -- 160 3072
NEVE=1 Blender -b --factory-startup -P blender/paese.py -- 96   # lo stesso paese sotto la neve, per le notti di neve
Blender -b --factory-startup -P blender/componi_sala.py -- cuoci 256 4096
node strumenti/comprimi.mjs public/mondo/sala.glb sala_ridotta.glb
```

Le mani in prima persona: `python3 blender/mani.py cartella_mpfb2 cartella_asset public/mondo/mani.glb`. Come tengono gli oggetti lo calcola `python3 blender/prese.py`, che cerca per ogni oggetto il polso e le dita che lo toccano senza entrarci e scrive `data/prese.json`: va rilanciato se cambia la mano o si sposta un oggetto. Come si muovono è scritto in `src/mondo/gesti.ts`: un gesto nuovo è una funzione lì dentro. Dopo ogni calcolo delle luci, `python3 blender/togli_ombra.py public/mondo` leva la macchia sotto la tazza.

I colleghi si rifanno a parte con `python3 blender/colleghi.py cartella_mpfb2 cartella_asset public/mondo/colleghi.glb`: le istruzioni sono in testa allo script.

`componi_sala.py -- prova cartella` fa invece solo degli scatti di controllo, in un minuto. Colori e superfici stanno in `src/mondo/materiali.json`, usato sia da Blender sia dal gioco. `disegna_texture.py` richiede Pillow e numpy. L'ultimo comando va lanciato una volta sola sul file appena calcolato; il risultato prende il posto di `sala.glb`. Nella repo i modelli restano semplici: `npm run build` li comprime per la pagina (`strumenti/stringi.ts`), e il gioco scarica circa un terzo dei dati.
