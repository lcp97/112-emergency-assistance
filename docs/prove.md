# Prove

```sh
npm test                                            # quattro notti simulate, senza grafica
node test/foto.mjs dist cartella_foto               # scatti della sala
node test/scatti.mjs dist cartella_foto             # schermate con molte risposte, opzioni
node test/robustezza.mjs dist cartella_foto         # ripresa, contesto grafico perso, rotazione, tastiera, rete lenta
node test/gioca.mjs dist cartella_foto pc           # una notte intera con clic veri
node test/gioca.mjs dist cartella_foto verticale webkit
node test/gioca.mjs dist cartella_foto orizzontale chrome telaio
```

Le prove nel browser richiedono `playwright` e Chrome; `webkit` è il motore di Safari. Vanno lanciate da una cartella dove `playwright` è installato, con `casi.json` copiato accanto agli script.

`gioca.mjs` apre il gioco, si guarda intorno, tocca un monitor, gioca a Guardafaro, risponde alle 14 chiamate, compila schede, invia mezzi e legge il rapporto. Usa solo pulsanti e coordinate, come una persona. Controlla anche che i testi siano di almeno 16 px, i pulsanti di almeno 44 px, che nulla sia tagliato e che nessuna richiesta vada fuori dal sito.

**Limite:** il telefono è emulato sul Mac. Schermo, tocchi e motore sono simili, ma velocità, calore, audio e barre di Safari si vedono solo su un iPhone vero.
