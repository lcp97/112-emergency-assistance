# Prove

```sh
npm test                                            # modelli compressi, vie e mappa contro OpenStreetMap, regole, aggiunte, tutte le notti simulate, in parallelo
LENTO=90 node test/guida.mjs dist cartella_foto verticale webkit   # la stessa prova su una macchina lenta: 90 ms di attesa in più a ogni fotogramma
node test/interazioni.mjs dist cartella_foto pc     # un controllo per ogni difetto delle interazioni, con tocchi veri
node test/guida.mjs dist cartella_foto verticale webkit   # Notte guidata: tocca solo il riquadro illuminato
node test/risposte.mjs dist                         # tutte le risposte visibili senza scorrere
node test/basso.mjs dist cartella_foto              # altezze ridotte dalle barre di Safari
node test/portatile.mjs dist cartella_foto          # portatile da gaming, da vicino e da seduti
node test/foto.mjs dist cartella_foto               # scatti della sala
node test/scatti.mjs dist cartella_foto             # schermate con molte risposte, opzioni
node test/robustezza.mjs dist cartella_foto         # ripresa, contesto grafico perso, rotazione, tastiera, rete lenta
node test/gioca.mjs dist cartella_foto pc           # una notte intera con clic veri
node test/gioca.mjs dist cartella_foto verticale webkit
node test/gioca.mjs dist cartella_foto orizzontale chrome telaio
NOTTE=maxi node test/notte_vera.mjs dist cartella_foto pc   # una delle notti nuove, con battute, manovre e radio
ERRORI=1 node test/gioca.mjs dist cartella_foto pc  # la stessa notte con errori voluti, poi corretti
```

Le prove nel browser richiedono `playwright` e Chrome; `webkit` è il motore di Safari. Vanno lanciate da una cartella dove `playwright` è installato, con `casi.json` copiato accanto agli script.

`gioca.mjs` apre il gioco, si guarda intorno, tocca un monitor, gioca a Guardafaro, risponde alle 15 chiamate, compila schede, invia mezzi e legge il rapporto. Usa solo pulsanti e coordinate, come una persona. Controlla anche che i testi siano di almeno 16 px, i pulsanti di almeno 44 px, che nulla sia tagliato e che nessuna richiesta vada fuori dal sito.

## Difetti corretti e dove si controllano

| N. | Difetto | Controllo |
|---|---|---|
| 1 | Eventi chiamati «Linea N», quindi due uguali | `regole` |
| 2 | Mezzo senza evento e minuti; pulsante Invia vago | `regole`, `interazioni` |
| 3 | Altri eventi bloccati durante una telefonata | `regole`, `interazioni` |
| 4 | Nessun richiamo o spostamento dei mezzi | `regole`, `interazioni` |
| 5 | Sulla mappa si toccava il mezzo sbagliato | `interazioni` |
| 6 | La radio annunciava mezzi non partiti | `regole` |
| 7 | Codice e indirizzo valutati a cose fatte | `regole` |
| 8 | L'automedica da sola valeva tutto | `regole`, `interazioni` |
| 9 | Più ambulanze con lo stesso paziente | `regole` |
| 10 | Elisoccorso lento quanto un'ambulanza | `regole` |
| 11 | Eventi persi in 15 secondi | `regole` |
| 12 | Chiudi immediato e senza ritorno | `regole`, `interazioni` |
| 13 | Avvisi radio visibili solo in sala | `interazioni` |
| 14 | Indirizzo giusto sempre primo | `regole` |
| 15 | Poco spazio in verticale | `interazioni`, `risposte`, `basso` |

**Limite:** il telefono è emulato sul Mac. Schermo, tocchi e motore sono simili, ma velocità, calore, audio e barre di Safari si vedono solo su un iPhone vero.
