import { qualita } from './manovre.ts';
import type { Caso, Chiamata, Codice, Esito, Mezzo, TipoMezzo, VoceEsito } from './tipi.ts';

const ORDINE: Codice[] = ['bianco', 'verde', 'giallo', 'rosso'];
const quota = (chi: string[], c: Chiamata) => (chi.length ? chi.filter((f) => f in c.flag).length / chi.length : 1);
const stretto = (x: number) => Math.max(0, Math.min(1, x));

const atteso = (caso: Caso) => ORDINE.reduce((a, k) => ((caso.soluzione.codici?.[k] ?? 0) > (caso.soluzione.codici?.[a] ?? 0) ? k : a), 'verde' as Codice);
/** Quanto vale un codice per il caso, da 0 a 1: esagerare costa meno che sottovalutare. */
export function valoreCodice(caso: Caso, cod: Codice | ''): number {
  return cod ? caso.soluzione.codici?.[cod] ?? (ORDINE.indexOf(cod) > ORDINE.indexOf(atteso(caso)) ? 0.5 : 0) : 0;
}
/** Quanto vale la posizione scelta: esatta, approssimata dal telefono, sbagliata. */
export function valorePosizione(caso: Caso, i: number | null): number {
  return i === null ? 0 : i < 0 ? (caso.raggio <= 30 ? 1 : 0.7) : caso.indirizzi[i].ok ? 1 : 0;
}

/** Confronta quello che è stato fatto con la soluzione del caso: 100 punti e un livello di esito. */
export function valuta(caso: Caso, c: Chiamata, flotta: Mezzo[]): Esito {
  const s = caso.soluzione, voci: VoceEsito[] = [];
  const voce = (nome: string, frazione: number, max: number, nota = '') => voci.push({ nome, punti: Math.round(stretto(frazione) * max), max, nota });
  const errori = [...new Set(c.errori.filter(Boolean))];
  const risposto = c.tRisposta > 0;
  const penale = Math.min(0.6, c.errori.length * 0.3), udita = Math.min(0.4, (c.sentite ?? 0) * 0.15);
  const lettera = c.sentite ? ' Marta ha sentito la battuta.' : '';
  let tetto = 100;

  if (!risposto) {
    voci.push({ nome: 'Risposta', punti: 0, max: 100, nota: 'Nessuno ha risposto e nessuno ha richiamato.' });
  } else if (caso.genere === 'impropria') {
    voce('Domande e tatto', quota(s.chiave, c) - penale - udita, 50, (quota(s.chiave, c) < 1 ? 'Mancano una verifica o un\'indicazione utile.' : '') + lettera);
    voce('Classificazione', c.scheda.tipo === s.tipo ? 1 : 0, 25, c.scheda.tipo === s.tipo ? '' : 'La scheda andava classificata «Non emergenza».');
    const sprechi = c.mezzi.length + c.enti.length + (c.trasferita ? 1 : 0);
    voce('Risorse', sprechi ? 0 : 1, 25, sprechi ? 'Mezzi o centrali impegnati per una chiamata senza emergenza.' : '');
  } else if (caso.genere === 'ente') {
    voce('Ascolto e domande', quota(s.chiave, c) - penale - udita, 45, lettera);
    const giusto = c.trasferita === s.ente || (s.ente !== undefined && c.enti.includes(s.ente));
    voce('Centrale competente', giusto ? 1 : 0, 35, giusto ? '' : s.ente === 'VVF' ? 'Andavano allertati i vigili del fuoco.' : 'Andavano allertate le forze dell\'ordine.');
    voce('Posizione', c.scheda.indirizzo !== null ? 1 : 0, 10, c.scheda.indirizzo !== null ? '' : 'La posizione non è stata inserita nella scheda.');
    voce('Classificazione', c.scheda.tipo === s.tipo ? 1 : 0, 10);
    if (!giusto) tetto = 35;
  } else {
    // Codice e posizione contano per come sono stati durante la missione: correggerli dopo l'arrivo non serve.
    const q = c.missione, vPos = c.indirizzoSbagliato ? 0 : q.t ? q.posizione / q.t : valorePosizione(caso, c.scheda.indirizzo);
    const vCod = q.t ? q.codice / q.t : valoreCodice(caso, c.scheda.codice);
    voce('Localizzazione', vPos, 15, c.indirizzoSbagliato ? 'I mezzi sono andati all\'indirizzo sbagliato.'
      : c.scheda.indirizzo === null ? 'Nessuna posizione scelta.' : vPos === 0 ? 'La posizione scelta era sbagliata.' : vPos < 0.68 ? 'Posizione corretta solo a missione iniziata.' : vPos < 1 ? 'Posizione approssimata: mancava l\'indirizzo esatto.' : '');
    voce('Codice', vCod, 10, !c.scheda.codice ? 'Codice mai assegnato.' : vCod < 0.99 ? `Codice atteso: ${atteso(caso)}${valoreCodice(caso, c.scheda.codice) > vCod + 0.01 ? ', corretto in ritardo' : ''}.` : '');

    // Mezzi: ogni requisito va coperto da un mezzo diverso; quelli in più oltre la tolleranza costano.
    const tipi = c.mezzi.map((id) => flotta.find((m) => m.id === id)!.tipo);
    const resto = [...tipi];
    let coperti = 0;
    for (const r of [...(s.mezzi ?? [])].sort((a, b) => a.length - b.length)) {
      const k = resto.findIndex((t) => r.includes(t as TipoMezzo));
      if (k >= 0) { coperti++; resto.splice(k, 1); }
    }
    const inPiu = Math.max(0, resto.length - (s.extra ?? 0));
    const enti = s.enti ?? [], entiOk = enti.filter((e) => c.enti.includes(e) || c.trasferita === e).length;
    const senza = Math.max(0, (caso.trasporti ?? 1) - tipi.filter((t) => t !== 'AUTO').length); // pazienti senza ambulanza
    const parti = (s.mezzi?.length ?? 0) + enti.length + senza;
    voce('Mezzi ed enti', (coperti + entiOk) / parti - inPiu * 0.25, 20,
      !tipi.length ? 'Nessun mezzo inviato.' : senza ? (tipi.includes('AUTO') ? 'L\'automedica non trasporta: serviva anche un\'ambulanza.' : 'Mancava un\'ambulanza: i pazienti erano più di uno.') : coperti < (s.mezzi?.length ?? 0) ? 'Mancava un mezzo adatto alla gravità.'
        : entiOk < enti.length ? 'Mancavano vigili del fuoco o forze dell\'ordine.' : inPiu ? 'Troppi mezzi: il territorio resta scoperto.' : '');

    const [bene, tardi] = s.tempi!;
    const min = c.tArrivo ? (c.tArrivo - c.tSquillo) / 60 : Infinity;
    voce('Tempi', c.tArrivo ? 1 - (min - bene) / (tardi - bene) : 0, 20, !c.tArrivo ? 'Nessun soccorso è arrivato.' : min > bene ? `Obiettivo: ${bene} minuti.` : '');
    const guidate = Object.values(c.manovre ?? {}), man = guidate.length ? guidate.reduce((a, m) => a + qualita(m), 0) / guidate.length : 1;
    voce('Istruzioni al telefono', quota(s.ipa ?? [], c) * (0.7 + 0.3 * man) - penale, 20, quota(s.ipa ?? [], c) < 1 ? 'Istruzioni incomplete.' : man < 0.65 ? 'Istruzioni giuste, ma guidate male: ritmo o pressione non bastavano.' : '');
    voce('Domande', quota(s.chiave, c) - udita, 10, (quota(s.chiave, c) < 1 ? 'Alcune domande importanti non sono state fatte.' : '') + lettera);
    const campi = [c.scheda.tipo === s.tipo, c.scheda.coscienza === s.coscienza, c.scheda.respiro === s.respiro];
    voce('Scheda', campi.filter(Boolean).length / 3, 5, campi.every(Boolean) ? '' : 'Tipo, coscienza o respiro non corretti.');

    if (!c.tArrivo) tetto = 25;
    else if (min > tardi) tetto = 55;
    if (!(s.vitali ?? []).every((f) => f in c.flag)) tetto = Math.min(tetto, min <= bene ? 55 : 35);
    if (senza) tetto = Math.min(tetto, 65);
    if (coperti === 0) tetto = Math.min(tetto, 50);
  }
  const punti = Math.min(tetto, voci.reduce((a, v) => a + v.punti, 0));
  const livello = punti >= 72 ? 'bene' : punti >= 42 ? 'parziale' : 'male';
  return {
    punti, livello, testo: caso.esiti[livello], voci, errori,
    risposta: risposto ? c.tRisposta - c.tSquillo : null, invio: c.tInvio ? c.tInvio - c.tSquillo : null, arrivo: c.tArrivo ? c.tArrivo - c.tSquillo : null,
  };
}
