# Realismo: cosa è vero e cosa è semplificato

**È un gioco, non formazione sanitaria.** Le istruzioni nei dialoghi sono ridotte e adattate al racconto. In un'emergenza vera chiama il 112 e segui l'operatore.

## La semplificazione più grande

Nel gioco una sola persona fa tutto. In Italia, dove è attivo il Numero Unico Europeo, i ruoli sono due:

1. **Centrale Unica di Risposta (CUR, PSAP1)**: risponde al 112, localizza, capisce che tipo di aiuto serve, apre la scheda e passa voce e scheda.
2. **Centrale di secondo livello (PSAP2)**: per la sanità è la centrale 118. Fa le domande sanitarie, dà il codice, invia i mezzi e dà le istruzioni al telefono.

Il gioco li unisce per raccontare una telefonata dall'inizio alla fine. Colori, mezzi, moduli e procedure cambiano da regione a regione.

## Cosa viene dalle fonti

| Nel gioco | Fonte |
|---|---|
| Prima la posizione, poi il tipo di evento; scheda e voce passano insieme | [1], [2] |
| Le chiamate improprie si classificano e si chiudono; per le non emergenze si indica il servizio giusto | [1] |
| Se cade la linea si richiama | [1] |
| La scheda può andare anche ad altre centrali, per conoscenza | [1] |
| Codici bianco, verde, giallo, rosso; mezzi di base e avanzati, automedica | [3] |
| Nel codice rosso parte il mezzo più vicino e, se serve, anche uno più adatto | [3] |
| Partenza del mezzo entro 2 minuti dall'allertamento (nel gioco sono sempre 2) | [3] |
| Arresto cardiaco: due domande (risponde? respira normalmente?), poi massaggio guidato al telefono e DAE | [4] |
| Soffocamento: 5 colpi e 5 compressioni; anafilassi; segni dell'ictus; aspirina solo se non c'è allergia; posizione laterale | [5] |

1. Disciplinare tecnico operativo NUE 112, in [DGR Marche 114/2020](https://prefettura.interno.gov.it/sites/default/files/32/2024-09/112_dgr0114_20_regione_marche_10_feb_2020.pdf).
2. [Progetto NUE 112 Abruzzo, allegato C](https://protezionecivile.regione.abruzzo.it/agenzia/wp-content/uploads/2023/01/All.-C-Progetto-NUE-Abruzzo.pdf).
3. [Linee di indirizzo 118, Regione Siciliana](https://www.regione.sicilia.it/index%2ephp/system/files/2026-09/Linee%20di%20indirizzo%20118.pdf).
4. [Italian Resuscitation Council, istruzioni pre-arrivo](https://www.ircouncil.it/wp-content/uploads/2023/06/L116-21_DocumentoIRCsuIPA.pdf).
5. [Italian Resuscitation Council, primo soccorso, linee guida 2025](https://www.ircouncil.it/wp-content/uploads/2026/03/PrimoSoccorso__Palmisano.pdf).

## Il territorio: Piemonte orientale

Province di Novara, Vercelli, Biella e Verbano-Cusio-Ossola, il territorio della centrale 118 di Novara [6]. Fuori Torino, in Piemonte, le chiamate al 112 arrivano prima alla CUR di Saluzzo [7]: anche qui il gioco unisce due posti in uno.

**Vero:**

- **Città, laghi, fiumi e strade**: coordinate di OpenStreetMap, scaricate una volta e salvate in `data/`. Il gioco non fa richieste a nessuno.
- **Vie**: tutte quelle dei casi, anche quelle sbagliate da scartare, esistono nel comune scritto. `test/geografia.test.ts` controlla nome, comune e punto sulla mappa contro `data/osm/vie.json`.
- **Ospedali con pronto soccorso**: Novara, Borgomanero, Vercelli, Borgosesia, Biella (Ponderano), Verbania, Domodossola [8], [9], [10]. Arona e Omegna restano fuori perché non ho trovato una conferma ufficiale del pronto soccorso.
- **Punti nascita**: quello di Borgosesia è chiuso; nel Verbano-Cusio-Ossola il gioco usa solo Verbania.
- **Base dell'elisoccorso a Borgosesia**, attiva nel 2025 [6].

**Inventato o semplificato:**

- **Posizione, numero e sigle dei mezzi**: 21 mezzi distribuiti tra le città per far funzionare il gioco. Non sono le postazioni vere.
- **Numeri civici**: scelti oltre l'ultimo civico presente in OpenStreetMap, dove ce ne sono. Per Via Monte Nero (Novara), Via Mottarone (Omegna) e Via San Rocco (Gattinara) OpenStreetMap non ha civici: non posso escludere che il numero esista.
- **La trattoria di Arona**, le persone, i numeri di telefono (tutti con 555) e gli eventi.
- **Elisoccorso di notte da Borgosesia**: il volo notturno l'ho trovato confermato solo per la base di Torino. Nel gioco vola, ed è una semplificazione.
- **Scelta dell'ospedale**: conta la distanza e una tabella essenziale (infarto, ictus, trauma, parto). Che traumi gravi e ictus vadano a Novara è dedotto dal suo ruolo di centro principale; per l'ictus è incluso anche Biella, che ha una Stroke Unit. Orari e disponibilità reali non sono considerati.

Il gioco non giudica ospedali, enti o servizi reali e non usa i loro marchi.

6. Regione Piemonte, [118, quasi 500mila interventi nel 2025](https://www.regione.piemonte.it/web/temi/sanita/118-quasi-500mila-interventi-piemonte-nel-2025), e DGR 02249/2011 sulle centrali operative.
7. Regione Piemonte, [Numero unico 112](https://www.regione.piemonte.it/web/node/14134).
8. Regione Piemonte, sezione [Organizzazione e strutture sanitarie](https://www.regione.piemonte.it/web/temi/sanita/organizzazione-strutture-sanitarie/strutture-ospedaliere).
9. ASL Novara, [Presidio ospedaliero di Borgomanero](https://www.asl.novara.it/it/distretti/presidio-ospedaliero-borgomanero).
10. Avviso regionale ASL Biella del 29 gennaio 2024 (Stroke Unit) e tempi d'attesa dei pronto soccorso pubblicati dall'ASL Vercelli.

## Cosa è una scelta del gioco, senza una fonte letta

- **Chiamata muta**: non ho trovato una procedura ufficiale pubblica. Le domande a cui rispondere con un colpo o un tasto sono un'invenzione verosimile.
- **Parto, convulsioni e intossicazione da alcol**: seguono la pratica comune di primo soccorso, ma non un documento preciso.
- **Tempi e distanze**: calcolati sulle strade principali della mappa vera, con velocità medie semplificate (30 o 24 km/h entro 4 km, 54 o 43 fuori, 220 in volo). L'orologio corre veloce tra una chiamata e l'altra, rallenta quando si parla e quando un evento aperto aspetta una decisione.
- **Trasporto**: ogni paziente viene portato da un solo mezzo, il più attrezzato tra quelli sul posto; gli altri rientrano. L'automedica non trasporta e aspetta l'ambulanza. Mamma e neonato viaggiano insieme. La destinazione è l'ospedale adatto più vicino, vedi sotto.
- **Codice in viaggio**: cambiando codice cambia subito la velocità. Nel punteggio codice e posizione contano per come sono stati durante il viaggio, non dopo l'arrivo.
- **Richiamo e spostamento dei mezzi**: si può richiamare o dirottare un mezzo non ancora arrivato. Chi decide davvero, e quando, è da chiedere ad Alessandro.
- **Richiamare chi ha chiamato**: possibile finché l'evento è aperto.
- **Punteggio ed esiti**: servono al gioco. Nella realtà si può fare tutto bene e perdere una persona, o sbagliare ed essere fortunati.
- **Sala**: ispirata a una centrale operativa generica, non copia una sede vera.

## Da chiedere ad Alessandro

- Come si apre davvero una telefonata nella sua centrale, parola per parola?
- Che cosa fate quando nessuno parla?
- Quando dirottate un'ambulanza già partita, e chi lo decide?
- Quali mezzi e quali ospedali nel gioco non tornano, per chi conosce la zona?
- Che cosa manca sulla scrivania, e che cosa non c'è mai?
- Quale errore nel gioco lo fa ridere, e quale lo fa arrabbiare?
