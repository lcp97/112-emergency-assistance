import type { Codice } from '../gioco/tipi.ts';

export const SPIEGA_CODICE: Record<Codice, string> = {
  bianco: 'Non critico: può aspettare.', verde: 'Poco critico: è cosciente e respira bene.', giallo: 'Critico: può peggiorare, si parte subito.', rosso: 'Molto critico: è in pericolo di vita.',
};

/** Il pulsante «?»: poche righe sulla schermata aperta. */
export const AIUTI: Record<string, { titolo: string; righe: string[] }> = {
  sala: { titolo: 'La sala', righe: ['Trascina per guardarti intorno. Tocca uno schermo per avvicinarti.', 'Quando una linea lampeggia in alto, toccala per rispondere.', 'In basso ci sono le scorciatoie: Scheda, Mappa, Protocolli e il tuo Portatile.', 'In alto a sinistra vedi sonno e vescica. Quando il telefono tace, tocca una barra: ti alzi per un caffè o per il bagno.'] },
  scheda: { titolo: 'La scheda', righe: ['Servono tre cose: posizione, codice e tipo di evento. Il resto viene dopo.', 'Ogni emergenza ha un numero: Evento 1, Evento 2. Lo ritrovi sulla mappa, sui mezzi e alla radio.', 'Con più eventi aperti, i pulsanti in alto dicono su quale stai lavorando.', 'Una linea caduta o chiusa si può richiamare finché l\'evento è aperto.', 'Se servono Vigili del fuoco o Forze dell\'ordine, manda la scheda anche a loro.'] },
  mappa: { titolo: 'Mappa e mezzi', righe: ['Controlla posizione e codice, vicino a Invia.', 'Tocca uno o più mezzi, nell\'elenco o sulla mappa.', 'Premi Invia: sul pulsante c\'è scritto a quale evento vanno.', 'L\'automedica porta il medico ma non trasporta: manda anche un\'ambulanza.', 'Accanto a ogni mezzo c\'è la radio: puoi parlare con l\'equipaggio. A volte chiamano loro.', 'Un mezzo in viaggio si può richiamare, o spostare su un altro evento.', 'Se alla radio dicono «qui non c\'è nessuno», correggi la posizione.'] },
  protocolli: { titolo: 'I protocolli', righe: ['Sono i promemoria per le domande e le istruzioni al telefono.', 'Si aprono da soli sul tipo di evento scelto nella scheda.', 'Sotto trovi i messaggi radio degli ultimi minuti.'] },
  pc: { titolo: 'Il tuo portatile', righe: ['Punta il faro sulle barche e tienile illuminate finché cambiano rotta.', 'Quando squilla, il gioco va in pausa da solo.'] },
  telefono: { titolo: 'Al telefono', righe: ['Attesa mette la linea in pausa, Passa affida la telefonata a un\'altra centrale, Chiudi la termina.', 'Se nessuno parla, ascolta: non è per forza uno scherzo.', 'La frase con il bordo tratteggiato è una battutaccia: ti tiene sveglio, ma se Marta sente ti richiama. Guarda se ti sta ascoltando.', 'Nel massaggio cardiaco tocca a tempo: cento, centoventi colpi al minuto. Se smetti, chi massaggia rallenta.'] },
};

/** Suggerimenti che compaiono una volta sola, la prima volta che la cosa succede nella notte. */
export const PRIMA_VOLTA: Record<string, string> = {
  persa: 'È caduta la linea. Richiama: si fa sempre.',
  indirizzo: 'Il mezzo non trova nessuno. Correggi la posizione e riparte da solo.',
  trasporto: 'Manca un\'ambulanza per il trasporto. Inviala allo stesso evento.',
  mezzi: 'Un evento è senza mezzi. Finché è aperto puoi inviarli o richiamare.',
  altroevento: 'Quel mezzo sta andando a un altro evento. Puoi spostarlo: ti chiederò conferma.',
  sarcasmo: 'La frase tratteggiata è una battutaccia. Ti sveglia, ma controlla se Marta sente.',
  ritmo: 'Tocca il cuore a tempo. Se il ritmo è giusto diventa verde.',
  radio: 'Un equipaggio ti chiama. Tocca per rispondere: quello che dici cambia i tempi.',
  passa: 'Se serve un\'altra centrale, usa Passa.',
};
