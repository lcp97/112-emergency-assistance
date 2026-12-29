import type { Battuta, Caso, Chiamata, Citta, Codice, Ente, Mezzo, Punto, Stato } from './tipi.ts';
import { Strade } from './strade.ts';
import { valuta } from './valuta.ts';

/** Il turno va dalle 22:00 alle 06:00. L'ora è in secondi dall'inizio del turno. */
export const DURATA = 8 * 3600;
export const VERSIONE = 1;
// Quanto corre l'orologio rispetto al tempo reale.
export const RITMO = { libero: 40, chiamata: 3, persa: 10, accompagna: 12 };
// Velocità medie su strada (unità mappa al secondo, 1 unità = 25 m): 32 km/h in linea d'aria con sirena, 24 senza.
const PARTENZA = 120, SUL_POSTO = 900, IN_OSPEDALE = 600;
export const NOMI_ENTE: Record<Ente, string> = { FFO: "Forze dell'ordine", VVF: 'Vigili del fuoco', GM: 'Guardia medica 116117' };

export const secondi = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return ((h * 60 + m - 22 * 60 + 1440) % 1440) * 60;
};
export const orario = (s: number) => {
  const m = Math.floor(s / 60) + 22 * 60;
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export type Segnale =
  | { t: 'squilla'; id: string } | { t: 'battuta'; id: string; chi: 'op' | 'ch' | 'sis'; testo: string }
  | { t: 'stato'; id: string } | { t: 'radio'; testo: string; tono: string } | { t: 'arrivo'; id: string } | { t: 'fine' };

export class Turno {
  s: Stato;
  casi: Map<string, Caso>;
  strade: Strade;
  citta: Citta;
  ascolta: (e: Segnale) => void = () => {};

  constructor(casi: Caso[], citta: Citta, salvato?: Stato | null) {
    this.casi = new Map(casi.map((c) => [c.id, c]));
    this.citta = citta;
    this.strade = new Strade(citta);
    this.s = salvato && salvato.versione === VERSIONE ? salvato : {
      versione: VERSIONE, ora: 0, attiva: '', parla: 0, finito: false, record: 0,
      log: [{ ora: 0, testo: 'Inizio turno. Consegne ricevute, tutti i mezzi in base.', tono: '' }],
      chiamate: casi.map((c) => ({
        id: c.id, stato: 'futura', linea: 0, tSquillo: 0, tRisposta: 0, tStato: 0, tChiusa: 0, usate: [], flag: {}, eventi: [], trasc: [],
        scheda: { indirizzo: null, tipo: '', coscienza: '', respiro: '', persone: 0, codice: '' }, mezzi: [], enti: [], trasferita: '',
        tInvio: 0, tArrivo: 0, errori: [], richiami: 0, indirizzoSbagliato: false, esito: null,
      })),
      mezzi: citta.mezzi.map((m) => ({
        ...m, stato: 'libero', pos: [...citta.nodi[m.nodo]] as Punto, via: [], fatto: 0, t: 0, vel: 0, evento: '',
      })),
    };
  }

  // ---------------------------------------------------------------- letture
  ch(id: string): Chiamata { return this.s.chiamate.find((c) => c.id === id)!; }
  caso(id: string): Caso { return this.casi.get(id)!; }
  get attiva(): Chiamata | null { return this.s.attiva ? this.ch(this.s.attiva) : null; }
  con(...stati: Chiamata['stato'][]) { return this.s.chiamate.filter((c) => stati.includes(c.stato)); }
  linea(n: number) { return this.s.chiamate.find((c) => c.linea === n && ['squilla', 'attiva', 'attesa', 'persa'].includes(c.stato)); }
  /** Eventi su cui si può ancora lavorare: telefonate in corso e schede chiuse non ancora concluse. */
  aperti() { return this.s.chiamate.filter((c) => c.stato !== 'futura' && c.stato !== 'squilla' && !c.esito && c.tRisposta > 0); }

  scelte(): Battuta[] {
    const c = this.attiva;
    if (!c || this.s.parla > 0) return [];
    const ok = this.disponibili(c);
    const giuste = ok.filter((b) => (b.p ?? 0) >= 0).slice(0, 3);
    const sbagliate = ok.filter((b) => (b.p ?? 0) < 0).slice(0, 1);
    const peso = (s: string) => [...s].reduce((a, x) => (a * 31 + x.charCodeAt(0)) % 997, 7);
    return [...giuste, ...sbagliate].sort((a, b) => peso(a.id + c.id) - peso(b.id + c.id));
  }

  private disponibili(c: Chiamata) {
    return this.caso(c.id).battute.filter((b) => !c.usate.includes(b.id)
      && (b.se ?? []).every((f) => f in c.flag) && !(b.no ?? []).some((f) => f in c.flag));
  }

  destinazione(c: Chiamata): Punto | null {
    const caso = this.caso(c.id), i = c.scheda.indirizzo;
    if (i === null) return null;
    return i < 0 || caso.indirizzi[i].ok ? caso.pos : caso.indirizzi[i].pos!;
  }

  /** Minuti stimati per un mezzo verso l'evento, partenza compresa. */
  stima(m: Mezzo, c: Chiamata): number | null {
    const d = this.destinazione(c);
    if (!d) return null;
    const v = this.velocita(m, c.scheda.codice || 'giallo');
    return ((m.tipo === 'ELI' ? 300 : PARTENZA) + Strade.lunghezza(this.via(m, d)) / v) / 60;
  }

  puoPartire(m: Mezzo, c: Chiamata): string {
    if (m.stato !== 'libero' && m.stato !== 'rientro') return 'impegnato';
    if (m.tipo === 'ELI' && !this.caso(c.id).elisuperficie) return 'nessuna elisuperficie notturna';
    return '';
  }

  private velocita(m: Mezzo, cod: Codice) { return m.tipo === 'ELI' ? 1.7 : cod === 'rosso' || cod === 'giallo' ? 0.36 : 0.27; }
  private via(m: Mezzo, d: Punto): Punto[] { return m.tipo === 'ELI' ? [[...m.pos] as Punto, d] : this.strade.percorso(m.pos, d); }

  ritmo(): number {
    const c = this.attiva;
    if (c) {
      const finite = this.disponibili(c).every((b) => (b.p ?? 0) < 0);
      return finite && this.s.parla <= 0 && this.con('squilla', 'attesa').length === 0 ? RITMO.accompagna : RITMO.chiamata;
    }
    if (this.con('squilla', 'attesa').length) return RITMO.chiamata;
    return this.con('persa').some((x) => !x.esito) ? RITMO.persa : RITMO.libero;
  }

  // ---------------------------------------------------------------- azioni al telefono
  rispondi(id: string) {
    const c = this.ch(id);
    if (!['squilla', 'attesa', 'persa'].includes(c.stato) || this.s.attiva === id) return;
    if (this.attiva) this.attesa();
    const prima = c.stato;
    c.stato = 'attiva';
    c.tStato = this.s.ora;
    this.s.attiva = id;
    if (!c.tRisposta) {
      c.tRisposta = this.s.ora;
      if (prima === 'persa') { c.richiami++; this.dici(c, 'op', 'Centododici, è caduta la linea. La sto richiamando: qual è l\'emergenza?'); }
      else this.dici(c, 'op', 'Centododici, qual è l\'emergenza?');
      this.dici(c, 'ch', this.caso(id).apertura);
    } else if (prima === 'persa') {
      c.richiami++;
      this.dici(c, 'op', 'Sono di nuovo il centododici. È ancora lì?');
      this.dici(c, 'ch', c.id === 'muta' ? '(Il respiro, di nuovo. Più piano.)' : 'Sì! Sì, era caduta la linea! Non mi lasci, la prego.');
    } else this.dici(c, 'op', 'Eccomi, sono di nuovo con lei.');
    this.ascolta({ t: 'stato', id });
  }

  attesa() {
    const c = this.attiva;
    if (!c) return;
    c.stato = 'attesa';
    c.tStato = this.s.ora;
    this.s.attiva = '';
    this.s.parla = 0;
    this.riga(c, 'sis', 'Messo in attesa');
    this.ascolta({ t: 'stato', id: c.id });
  }

  chiudi() {
    const c = this.attiva;
    if (!c) return;
    this.termina(c, 'Telefonata chiusa');
  }

  private termina(c: Chiamata, nota: string) {
    c.stato = 'chiusa';
    c.tChiusa = c.tStato = this.s.ora;
    if (this.s.attiva === c.id) { this.s.attiva = ''; this.s.parla = 0; }
    this.riga(c, 'sis', nota);
    this.ascolta({ t: 'stato', id: c.id });
  }

  /** Passa voce e scheda a un'altra centrale: la telefonata prosegue con loro. */
  trasferisci(ente: Ente) {
    const c = this.attiva;
    if (!c) return;
    c.trasferita = ente;
    this.radio(`${NOMI_ENTE[ente]}: presa in carico di voce e scheda, linea ${c.linea}.`, '');
    this.termina(c, `Voce e scheda passate a: ${NOMI_ENTE[ente]}`);
  }

  /** Manda la sola scheda, per conoscenza, a un'altra centrale. */
  inoltra(id: string, ente: Ente) {
    const c = this.ch(id);
    if (c.enti.includes(ente) || c.esito) return;
    c.enti.push(ente);
    this.riga(c, 'sis', `Scheda inoltrata a: ${NOMI_ENTE[ente]}`);
    this.radio(`${NOMI_ENTE[ente]}: scheda ricevuta, invio una squadra.`, '');
  }

  scegli(id: string) {
    const c = this.attiva;
    if (!c || this.s.parla > 0) return;
    const b = this.disponibili(c).find((x) => x.id === id);
    if (!b) return;
    c.usate.push(b.id);
    for (const f of b.da ?? []) if (!(f in c.flag)) c.flag[f] = this.s.ora;
    if ((b.p ?? 0) < 0) c.errori.push(b.nota ?? '');
    this.dici(c, 'op', b.op);
    this.dici(c, 'ch', b.r);
  }

  salta() { this.s.parla = 0; }

  private riga(c: Chiamata, chi: 'op' | 'ch' | 'sis', testo: string) { c.trasc.push({ chi, testo, ora: this.s.ora }); }
  private dici(c: Chiamata, chi: 'op' | 'ch', testo: string) {
    this.riga(c, chi, testo);
    this.s.parla += chi === 'op' ? 0.7 : 0.8 + testo.length / 26;
    this.ascolta({ t: 'battuta', id: c.id, chi, testo });
  }

  private radio(testo: string, tono: string) {
    this.s.log.unshift({ ora: this.s.ora, testo, tono });
    this.s.log.length = Math.min(this.s.log.length, 60);
    this.ascolta({ t: 'radio', testo, tono });
  }

  // ---------------------------------------------------------------- scheda e mezzi
  compila(id: string, campo: 'tipo' | 'coscienza' | 'respiro' | 'codice' | 'persone' | 'indirizzo', v: string | number) {
    const c = this.ch(id);
    if (c.esito) return;
    (c.scheda as unknown as Record<string, unknown>)[campo] = v;
    if (campo === 'indirizzo') {
      const d = this.destinazione(c)!;
      for (const m of this.s.mezzi) {
        if (m.evento === id && ['partenza', 'viaggio', 'cerca'].includes(m.stato)) {
          m.via = this.via(m, d);
          m.fatto = 0;
          if (m.stato === 'cerca') m.stato = 'viaggio';
        }
      }
    }
  }

  invia(id: string, mezzi: string[]): string {
    const c = this.ch(id);
    if (c.esito) return 'Evento già concluso';
    const d = this.destinazione(c);
    if (!d) return 'Manca la posizione: scegli un indirizzo nella scheda';
    if (!c.scheda.codice) return 'Manca il codice colore';
    let n = 0;
    for (const mid of mezzi) {
      const m = this.s.mezzi.find((x) => x.id === mid)!;
      if (this.puoPartire(m, c)) continue;
      m.evento = id;
      m.stato = 'partenza';
      m.t = m.tipo === 'ELI' ? 300 : PARTENZA;
      m.via = this.via(m, d);
      m.fatto = 0;
      m.vel = this.velocita(m, c.scheda.codice);
      if (!c.mezzi.includes(mid)) c.mezzi.push(mid);
      n++;
    }
    if (!n) return 'Nessun mezzo disponibile tra quelli scelti';
    if (!c.tInvio) c.tInvio = this.s.ora;
    this.riga(c, 'sis', `Inviati in codice ${c.scheda.codice}: ${mezzi.join(', ')}`);
    this.radio(`${mezzi.join(', ')}: ricevuto, partiamo in codice ${c.scheda.codice}.`, c.scheda.codice);
    return '';
  }

  // ---------------------------------------------------------------- tempo
  avanza(dt: number) {
    if (this.s.finito) return;
    const passo = dt * this.ritmo();
    this.s.ora += passo;
    if (this.s.parla > 0) this.s.parla = Math.max(0, this.s.parla - dt);
    const ora = this.s.ora;
    for (const c of this.s.chiamate) {
      const caso = this.caso(c.id);
      if (c.stato === 'futura' && ora >= secondi(caso.ora)) {
        const libera = [1, 2, 3, 4].find((n) => !this.linea(n));
        if (libera) {
          c.stato = 'squilla';
          c.linea = libera;
          c.tSquillo = c.tStato = ora;
          this.ascolta({ t: 'squilla', id: c.id });
        }
      } else if (c.stato === 'squilla' && ora - c.tStato > caso.pazienza) this.perdi(c, 'Ha riattaccato prima della risposta');
      else if (c.stato === 'attesa' && ora - c.tStato > caso.max_attesa && !('arrivati' in c.flag)) this.perdi(c, 'Caduta la linea durante l\'attesa');
      else if (c.stato === 'attiva') this.eventi(c, caso);
    }
    for (const m of this.s.mezzi) this.muovi(m, passo);
    for (const c of this.s.chiamate) this.concludi(c);
    if (ora >= DURATA && this.s.chiamate.every((c) => c.esito)) {
      this.s.finito = true;
      this.ascolta({ t: 'fine' });
    }
  }

  private perdi(c: Chiamata, nota: string) {
    c.stato = 'persa';
    c.tStato = this.s.ora;
    this.riga(c, 'sis', nota);
    this.radio(`Linea ${c.linea}: chiamata interrotta. Richiama ${this.caso(c.id).numero}.`, 'giallo');
    this.ascolta({ t: 'stato', id: c.id });
  }

  private eventi(c: Chiamata, caso: Caso) {
    if (this.s.parla > 0) return;
    if ('arrivati' in c.flag) {
      if (this.s.ora - c.flag.arrivati > 90 && this.con('squilla').length) this.termina(c, 'Il chiamante ha chiuso: i soccorritori sono sul posto');
      else if (this.s.ora - c.flag.arrivati > 300) this.termina(c, 'Il chiamante ha chiuso: i soccorritori sono sul posto');
      return;
    }
    if (c.tArrivo && caso.arrivo) {
      c.flag.arrivati = this.s.ora;
      this.dici(c, 'ch', caso.arrivo);
      return;
    }
    (caso.eventi ?? []).forEach((e, i) => {
      if (c.eventi.includes(i) || this.s.parla > 0 || (e.no ?? []).some((f) => f in c.flag)) return;
      if (e.dopo.every((f) => f in c.flag && this.s.ora - c.flag[f] >= e.sec)) {
        c.eventi.push(i);
        for (const f of e.da ?? []) c.flag[f] = this.s.ora;
        this.dici(c, 'ch', e.r);
      }
    });
  }

  private muovi(m: Mezzo, passo: number) {
    const c = m.evento ? this.ch(m.evento) : null;
    if (m.stato === 'partenza') {
      m.t -= passo;
      if (m.t <= 0) m.stato = 'viaggio';
    } else if (m.stato === 'viaggio' || m.stato === 'trasporto' || m.stato === 'rientro') {
      m.fatto += passo * m.vel;
      m.pos = Strade.lungo(m.via, m.fatto);
      if (m.fatto < Strade.lunghezza(m.via)) return;
      if (m.stato === 'viaggio') this.arriva(m, c!);
      else if (m.stato === 'trasporto') { m.stato = 'ospedale'; m.t = IN_OSPEDALE; }
      else { m.stato = 'libero'; m.evento = ''; m.pos = [...this.citta.nodi[m.nodo]] as Punto; }
    } else if (m.stato === 'cerca') {
      m.t -= passo;
      if (m.t <= 0) {
        if ('_zona' in c!.flag && !c!.indirizzoSbagliato) { this.sulPosto(m, c!); return; }
        // Dopo la ricerca a vuoto l'equipaggio viene reindirizzato alla posizione del telefono.
        m.via = this.via(m, this.caso(c!.id).pos);
        m.fatto = 0;
        m.stato = 'viaggio';
        c!.scheda.indirizzo = -1;
      }
    } else if (m.stato === 'posto' || m.stato === 'ospedale') {
      m.t -= passo;
      if (m.t > 0) return;
      const inutile = this.caso(c!.id).genere !== 'soccorso';
      m.fatto = 0;
      m.vel = 0.36;
      if (m.stato === 'posto' && m.tipo !== 'AUTO' && !inutile) {
        m.via = this.via(m, this.citta.nodi.sanluca);
        m.stato = 'trasporto';
        this.radio(`${m.id}: paziente a bordo, trasporto al San Luca.`, '');
      } else {
        m.via = this.via(m, this.citta.nodi[m.nodo]);
        m.stato = 'rientro';
      }
    }
  }

  private arriva(m: Mezzo, c: Chiamata) {
    const caso = this.caso(c.id), i = c.scheda.indirizzo ?? -1;
    if (i >= 0 && !caso.indirizzi[i].ok) {
      m.stato = 'cerca';
      m.t = 300;
      c.indirizzoSbagliato = true;
      this.radio(`${m.id}: qui non c'è nessuno. Ricontrollate l'indirizzo!`, 'rosso');
      return;
    }
    if (i < 0 && caso.raggio > 50 && !c.tArrivo && !('_zona' in c.flag)) {
      // Solo la posizione del telefono, imprecisa: qualche minuto per trovare il punto.
      c.flag._zona = this.s.ora;
      m.stato = 'cerca';
      m.t = caso.raggio * 1.6;
      this.radio(`${m.id}: siamo in zona, cerchiamo il punto esatto.`, 'giallo');
      return;
    }
    this.sulPosto(m, c);
  }

  private sulPosto(m: Mezzo, c: Chiamata) {
    const caso = this.caso(c.id);
    m.stato = 'posto';
    m.t = caso.genere === 'soccorso' ? SUL_POSTO : 420;
    if (!c.tArrivo) c.tArrivo = this.s.ora;
    this.radio(`${m.id}: sul posto.`, 'verde');
    this.ascolta({ t: 'arrivo', id: c.id });
  }

  private concludi(c: Chiamata) {
    if (c.esito || c.stato === 'futura' || c.stato === 'squilla' || c.stato === 'attiva' || c.stato === 'attesa') return;
    const caso = this.caso(c.id), da = this.s.ora - c.tStato;
    const inStrada = this.s.mezzi.some((m) => m.evento === c.id && ['partenza', 'viaggio', 'cerca'].includes(m.stato));
    if (inStrada) return;
    const pronto = c.stato === 'persa' ? da > 900 || (c.tArrivo > 0 && da > 120)
      : caso.genere !== 'soccorso' || c.tArrivo > 0 ? da > 30 : da > 600;
    if (!pronto) return;
    if (c.stato === 'persa') { c.stato = 'chiusa'; c.tChiusa = this.s.ora; }
    c.esito = valuta(caso, c, this.s.mezzi);
    this.ascolta({ t: 'stato', id: c.id });
  }
}
