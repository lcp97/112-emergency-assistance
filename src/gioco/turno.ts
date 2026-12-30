import { VOCI_CARRIERA, type Portato } from './carriera.ts';
import type { Battuta, Caso, Chiamata, Citta, Codice, Ente, Mezzo, Punto, Stato } from './tipi.ts';
import { Bisogni, type SegnaleBisogno } from './bisogni.ts';
import voci from '../../data/voci_sala.json' with { type: 'json' };
import { avanzaManovra, lunga, nuovaManovra, premi, seguita, tocca, type StatoManovra } from './manovre.ts';
import { fattore, notte, type Notte } from './notti.ts';
import { CHIAMATE, TU, ZITTO, chiamata, radioNuova, type Domanda } from './radio.ts';
import { Strade } from './strade.ts';
import { valoreCodice, valorePosizione, valuta } from './valuta.ts';

/** Il turno va dalle 22:00 alle 06:00. L'ora è in secondi dall'inizio del turno. */
export const DURATA = 8 * 3600;
export const VERSIONE = 3;
// Quanto corre l'orologio rispetto al tempo reale.
export const RITMO = { libero: 40, chiamata: 3, persa: 10, accompagna: 12, decisione: 4, pausa: 14, sonno: 25, manovra: 8, gesto: 2, radio: 6 };
// Velocità medie in unità da 100 m al secondo: 54 km/h con sirena, 43 senza, 220 in volo.
const SIRENA = 0.15, NORMALE = 0.12, VOLO = 0.61, IN_CITTA = 0.55; // in città si va più piano
const PARTENZA = 120, IN_MOTO = 30, ELICOTTERO = 300, SUL_POSTO = 900, IN_OSPEDALE = 600;
export const NOMI_ENTE: Record<Ente, string> = { FFO: "Forze dell'ordine", VVF: 'Vigili del fuoco', GM: 'Guardia medica 116117' };

export const secondi = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return ((h * 60 + m - 22 * 60 + 1440) % 1440) * 60;
};
export const orario = (s: number) => {
  const m = Math.floor(s / 60) + 22 * 60;
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Che cosa manca perché un evento possa andare avanti da solo. */
export type Mancanza = '' | 'mezzi' | 'trasporto' | 'indirizzo';
const IN_STRADA = ['partenza', 'viaggio', 'cerca'];
const PRIORITA = ['MSB', 'MSI', 'MSA', 'ELI']; // chi carica il paziente, dal meno al più attrezzato
const hash = (s: string) => [...s].reduce((a, x) => (a * 31 + x.charCodeAt(0)) % 9973, 7);

export type Segnale =
  | { t: 'squilla'; id: string } | { t: 'battuta'; id: string; chi: 'op' | 'ch' | 'sis'; testo: string }
  | { t: 'stato'; id: string } | { t: 'radio'; testo: string; tono: string } | { t: 'arrivo'; id: string } | { t: 'fine' } | { t: 'sala'; testo: string; tono: string; umore?: 'ride' | 'scuote' } | { t: 'equipaggio'; mezzo: string } | SegnaleBisogno;

export class Turno {
  s: Stato;
  casi: Map<string, Caso>;
  strade: Strade;
  citta: Citta;
  bisogni: Bisogni;
  ascolta: (e: Segnale) => void = () => {};
  /** Notte guidata: le telefonate partono a comando e l'orologio si può fermare. */
  guidata = false;
  fermo = false;
  ritmoGuidato = 0;

  /** Che notte è: meteo, velocità dei mezzi, elicottero. */
  notte: Notte;

  constructor(casi: Caso[], citta: Citta, salvato?: Stato | null, idNotte = '') {
    this.casi = new Map(casi.map((c) => [c.id, c]));
    this.citta = citta;
    this.strade = new Strade(citta);
    this.s = salvato && salvato.versione === VERSIONE ? salvato : {
      versione: VERSIONE, ora: 0, attiva: '', parla: 0, finito: false, record: 0,
      log: [{ ora: 0, testo: 'Inizio turno. Consegne ricevute, tutti i mezzi in base.', tono: '' }],
      chiamate: casi.map((c) => ({
        id: c.id, n: 0, stato: 'futura', linea: 0, tSquillo: 0, tRisposta: 0, tStato: 0, tChiusa: 0, usate: [], flag: {}, eventi: [], trasc: [],
        scheda: { indirizzo: null, tipo: '', coscienza: '', respiro: '', persone: 0, codice: '' }, mezzi: [], enti: [], trasferita: '',
        tInvio: 0, tArrivo: 0, errori: [], richiami: 0, indirizzoSbagliato: false, trasportati: 0, tAspetta: 0,
        missione: { t: 0, codice: 0, posizione: 0 }, esito: null,
      })),
      mezzi: citta.mezzi.map((m) => ({
        ...m, stato: 'libero', pos: [...citta.luoghi[m.nodo]] as Punto, via: [], fatto: 0, t: 0, vel: 0, evento: '',
      })),
    };
    this.s.notte ??= idNotte;
    this.s.programma ??= casi.map((c) => ({ id: c.id, ora: c.ora }));
    this.s.stat ??= {};
    this.s.seme ??= 0;
    this.s.radio ??= radioNuova();
    this.notte = notte(this.s.notte);
    this.bisogni = new Bisogni(this.s.bisogni);
    this.s.bisogni = this.bisogni.s;
    this.porta(this.s.carriera);
  }
  /** Notte di carriera: la stanchezza dei giorni prima e i colleghi che, se si fidano, danno una mano. */
  porta(p?: Portato, inizio = false) {
    if (!p) return;
    this.s.carriera = p;
    this.bisogni.stanco = p.stanchezza / 100;
    this.bisogni.scorcia = p.fiducia >= 60 ? 0.5 : p.fiducia < 30 ? 1.3 : 1;
    if (inizio) this.bisogni.s.livelli.sonno = Math.min(0.55, this.bisogni.livello('sonno') + p.stanchezza * 0.004);
  }
  /** Una linea sta per cadere: un collega che si fida la tiene viva ancora un po'. */
  private coperta(c: Chiamata) {
    const p = this.s.carriera;
    if (!p || p.coperte <= 0) return false;
    this.ascolta({ t: 'sala', testo: VOCI_CARRIERA.coperta[(p.coperte + this.s.seme!) % VOCI_CARRIERA.coperta.length], tono: 'giallo' });
    p.coperte--;
    c.tStato = this.s.ora;
    return true;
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
    if (!c || this.s.parla > 0 || (this.manovra && !lunga(this.manovra))) return [];
    const ok = this.disponibili(c).filter((b) => !b.suono || !this.guidata);
    const giuste = ok.filter((b) => (b.p ?? 0) >= 0 && !b.sarcasmo).slice(0, 3);
    // La battuta cattiva prende il posto di quella sbagliata, finché c'è: mai più di quattro frasi.
    const cattive = 'arrivati' in c.flag || !giuste.length ? [] : ok.filter((b) => b.sarcasmo).slice(0, 1);
    const sbagliate = 'arrivati' in c.flag ? [] : ok.filter((b) => (b.p ?? 0) < 0).slice(0, cattive.length && giuste.length > 2 ? 0 : 1);
    return [...giuste, ...sbagliate, ...cattive].sort((a, b) => hash(a.id + c.id) - hash(b.id + c.id));
  }

  /** La manovra che si sta guidando al telefono. */
  get manovra(): StatoManovra | null { const c = this.attiva; return c?.manovra ? c.manovre![c.manovra] : null; }
  batti() { if (this.manovra) tocca(this.manovra); }
  tieni(giu: boolean) { if (this.manovra) premi(this.manovra, giu); }

  /** Una battuta sveglia chi la dice, e basta. Una volta sì e una no qualcuno in sala se ne accorge. */
  private sfogo() {
    const k = this.s.stat!, n = k.sarcasmi = (k.sarcasmi ?? 0) + 1;
    this.bisogni.sfoga();
    if (n % 2) this.ascolta({ t: 'sala', testo: voci.battuta[(n >> 1) % voci.battuta.length], tono: '', umore: 'ride' });
  }

  private disponibili(c: Chiamata) {
    return this.caso(c.id).battute.filter((b) => !c.usate.includes(b.id)
      && (b.se ?? []).every((f) => f in c.flag) && !(b.no ?? []).some((f) => f in c.flag));
  }

  /** Stradario: ordine mescolato ma sempre uguale, così la posizione nell'elenco non dice qual è giusto. */
  indirizzi(c: Chiamata) {
    return this.caso(c.id).indirizzi.map((x, i) => ({ i, t: x.t })).sort((a, b) => hash(a.t + c.id) - hash(b.t + c.id));
  }

  comune(p: Punto): string {
    const d = (q: Punto) => Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [...this.citta.comuni].sort((a, b) => d(a.pos) - d(b.pos))[0].nome;
  }
  luogo(c: Chiamata): string { const d = this.destinazione(c); return d ? this.comune(d) : 'da localizzare'; }
  nome(c: Chiamata): string { return c.n ? `Evento ${c.n}` : `Linea ${c.linea}`; }
  mezzo(id: string): Mezzo { return this.s.mezzi.find((m) => m.id === id)!; }
  /** I mezzi che in questo momento lavorano per l'evento. */
  assegnati(c: Chiamata): Mezzo[] { return this.s.mezzi.filter((m) => m.evento === c.id); }

  /** Solo da ciò che l'operatore ha fatto e dalla radio: non svela mai la risposta giusta. */
  aspetta(c: Chiamata): Mancanza {
    if (c.esito || !c.tRisposta) return '';
    const miei = this.assegnati(c), i = c.scheda.indirizzo;
    if (miei.some((m) => m.stato === 'cerca') && i !== null && i >= 0 && !this.caso(c.id).indirizzi[i].ok) return 'indirizzo';
    if (c.scheda.tipo === 'Non emergenza' || c.trasferita) return '';
    if (!c.mezzi.length) return 'mezzi';
    return c.tArrivo && c.mezzi.filter((m) => this.mezzo(m).tipo !== 'AUTO').length < this.trasporti(c) ? 'trasporto' : '';
  }
  private trasporti(c: Chiamata) { const k = this.caso(c.id); return k.genere === 'soccorso' ? k.trasporti ?? 1 : 0; }
  /** Eventi fermi in attesa di una scelta dell'operatore. */
  daDecidere() { return this.s.chiamate.filter((c) => { const a = this.aspetta(c); return a && (c.stato !== 'attiva' || a !== 'mezzi'); }); }

  /** Cosa resta in sospeso se si chiude adesso la telefonata. */
  sospesi(c: Chiamata): string[] {
    if (c.scheda.tipo === 'Non emergenza') return [];
    return [c.scheda.indirizzo === null && 'manca la posizione', !c.scheda.codice && 'manca il codice', !c.scheda.tipo && 'manca il tipo di evento', !c.mezzi.length && 'nessun mezzo inviato'].filter(Boolean) as string[];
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
    const via = this.via(m, d);
    return (this.avvio(m) + Strade.lunghezza(via) / this.velocita(m, c.scheda.codice || 'giallo', via)) / 60;
  }
  /** Minuti che mancano davvero all'arrivo di un mezzo già inviato. */
  mancano(m: Mezzo): number | null {
    if (m.stato !== 'partenza' && m.stato !== 'viaggio') return null;
    return ((m.stato === 'partenza' ? m.t : 0) + Math.max(0, Strade.lunghezza(m.via) - m.fatto) / m.vel) / 60;
  }
  private avvio(m: Mezzo) { return m.stato === 'partenza' ? m.t : m.stato !== 'libero' ? IN_MOTO : m.tipo === 'ELI' ? ELICOTTERO : PARTENZA - 12 * (this.s.radio?.morale[m.id] ?? 0); }

  /** '' se il mezzo può essere inviato all'evento; con `sposta` anche se sta già andando a un altro. */
  puoPartire(m: Mezzo, c: Chiamata, sposta = false): string {
    if (m.evento === c.id && m.stato !== 'rientro') return 'già inviato qui';
    if (m.stato !== 'libero' && m.stato !== 'rientro' && !(sposta && IN_STRADA.includes(m.stato))) return 'impegnato';
    if ((this.s.radio!.fermi[m.id] ?? 0) > this.s.ora) return 'in pausa, con il tuo permesso';
    if (m.tipo === 'ELI' && !this.caso(c.id).elisuperficie) return 'nessuna elisuperficie notturna';
    if (m.tipo === 'ELI' && this.notte.elicottero) return this.notte.elicottero;
    return '';
  }

  /** L'ospedale adatto più vicino. Il reparto specialistico serve al paziente più grave, il primo a partire. */
  private ospedale(m: Mezzo, c: Chiamata) {
    const cura = c.trasportati > 1 ? 'ps' : this.caso(c.id).cura ?? 'ps';
    const km = (o: Citta['ospedali'][number]) => Strade.lunghezza(this.via(m, this.citta.luoghi[o.nodo]));
    return this.citta.ospedali.filter((o) => o.cure.includes(cura)).sort((a, b) => km(a) - km(b))[0];
  }
  private velocita(m: Mezzo, cod: Codice | '', via: Punto[]) { return m.tipo === 'ELI' ? VOLO : fattore(this.notte, via.at(-1) ?? m.pos) * (cod === 'rosso' || cod === 'giallo' ? SIRENA : NORMALE) * (Strade.lunghezza(via) < 40 ? IN_CITTA : 1); }
  private via(m: Mezzo, d: Punto): Punto[] { return m.tipo === 'ELI' ? [[...m.pos] as Punto, d] : this.strade.percorso(m.pos, d); }

  ritmo(): number {
    if (this.ritmoGuidato) return this.s.parla > 0 ? RITMO.chiamata : this.ritmoGuidato;
    if (this.bisogni.dorme > 0) return RITMO.sonno; // chi dorme non sente: il telefono squilla e il tempo corre
    const c = this.attiva, man = this.manovra;
    if (man && !this.con('squilla', 'attesa').length) { if (!lunga(man)) return RITMO.gesto; if (seguita(man) && this.s.parla <= 0) return RITMO.manovra; }
    if (c) {
      const finite = this.disponibili(c).every((b) => (b.p ?? 0) < 0 || b.sarcasmo);
      return finite && !this.aspetta(c) && this.s.parla <= 0 && this.con('squilla', 'attesa').length === 0 ? RITMO.accompagna : RITMO.chiamata;
    }
    if (this.con('squilla', 'attesa').length) return RITMO.chiamata;
    if (this.s.radio!.attesa) return RITMO.radio;
    if (this.bisogni.pausa) return RITMO.pausa;
    if (this.daDecidere().length) return RITMO.decisione;
    return this.con('persa').some((x) => !x.esito) ? RITMO.persa : RITMO.libero;
  }

  // ---------------------------------------------------------------- azioni al telefono
  /** Risponde, riprende dall'attesa o richiama. Restituisce un messaggio se non si può. */
  rispondi(id: string): string {
    const c = this.ch(id);
    if (!['squilla', 'attesa', 'persa', 'chiusa'].includes(c.stato) || this.s.attiva === id || c.esito) return '';
    if (c.stato === 'chiusa') {
      const libera = [1, 2, 3, 4].find((n) => !this.linea(n));
      if (!libera) return 'Tutte le linee sono occupate';
      c.linea = libera;
    }
    if (this.attiva) this.attesa();
    const prima = c.stato;
    if (!c.n) c.n = Math.max(...this.s.chiamate.map((x) => x.n)) + 1;
    if ('arrivati' in c.flag) c.flag.arrivati = this.s.ora;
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
    } else if (prima === 'chiusa') {
      c.richiami++;
      this.dici(c, 'op', 'Sono di nuovo il centododici. La richiamo per la sua chiamata.');
      this.dici(c, 'ch', c.id === 'muta' ? '(Il respiro, di nuovo. Più piano.)' : 'Sì, sono ancora qui. Mi dica.');
    } else this.dici(c, 'op', 'Eccomi, sono di nuovo con lei.');
    this.ascolta({ t: 'stato', id });
    return '';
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
    this.radio(`${NOMI_ENTE[ente]}: presa in carico di voce e scheda, evento ${c.n}.`, '');
    this.termina(c, `Voce e scheda passate a: ${NOMI_ENTE[ente]}`);
  }

  /** Manda la sola scheda, per conoscenza, a un'altra centrale. */
  inoltra(id: string, ente: Ente) {
    const c = this.ch(id);
    if (c.enti.includes(ente) || c.esito) return;
    c.enti.push(ente);
    this.riga(c, 'sis', `Scheda inoltrata a: ${NOMI_ENTE[ente]}`);
    this.radio(`${NOMI_ENTE[ente]}: scheda dell'evento ${c.n} ricevuta, mando una squadra.`, '');
  }

  scegli(id: string) {
    const c = this.attiva;
    if (!c || this.s.parla > 0) return;
    const b = this.disponibili(c).find((x) => x.id === id);
    if (!b) return;
    c.usate.push(b.id);
    for (const f of b.da ?? []) if (!(f in c.flag)) c.flag[f] = this.s.ora;
    // chi ha colto il rumore non deve rifare la domanda
    if (b.suono) for (const x of this.caso(c.id).battute) if (x.da?.length && (x.p ?? 0) >= 0 && x.da.every((f) => b.da!.includes(f))) c.usate.push(x.id);
    if ((b.p ?? 0) < 0) c.errori.push(b.nota ?? '');
    this.dici(c, 'op', b.op);
    this.dici(c, 'ch', b.r);
    if (b.manovra) { (c.manovre ??= {})[b.manovra] ??= nuovaManovra(b.manovra); c.manovra = b.manovra; }
    if (b.sarcasmo) this.sfogo();
    if (b.chiude) c.flag.riattacca = this.s.ora;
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
    if (c.esito || c.scheda[campo] === v) return;
    if (campo === 'indirizzo' && c.tArrivo) return; // il posto lo hanno già trovato i soccorritori
    (c.scheda as unknown as Record<string, unknown>)[campo] = v;
    if (campo !== 'indirizzo' && campo !== 'codice') return;
    const strada = this.assegnati(c).filter((m) => IN_STRADA.includes(m.stato));
    for (const m of strada) {
      if (campo === 'indirizzo') { m.via = this.via(m, this.destinazione(c)!); m.fatto = 0; }
      m.vel = this.velocita(m, c.scheda.codice, m.via);
      if (campo === 'codice') continue;
      if (m.stato === 'cerca') m.stato = 'viaggio';
    }
    if (strada.length) this.radio(`${strada.map((m) => m.id).join(', ')}: ricevuto, evento ${c.n} ora ${campo === 'codice' ? `in codice ${v}` : `a ${this.luogo(c)}`}.`, 'verde');
  }

  /** Invia i mezzi. Quelli già in strada per un altro evento partono solo con `sposta`, dopo la conferma. */
  invia(id: string, mezzi: string[], sposta = false): { errore: string; partiti: string[]; esclusi: string[] } {
    const c = this.ch(id), no = (errore: string) => ({ errore, partiti: [], esclusi: mezzi });
    if (c.esito) return no('Evento già concluso');
    const d = this.destinazione(c);
    if (!d) return no('Manca la posizione');
    if (!c.scheda.codice) return no('Manca il codice');
    const partiti: string[] = [], esclusi: string[] = [];
    for (const mid of new Set(mezzi)) {
      const m = this.mezzo(mid);
      if (this.puoPartire(m, c, sposta)) { esclusi.push(mid); continue; }
      const t = this.avvio(m), altro = m.evento && m.evento !== id ? this.ch(m.evento) : null;
      if (altro) this.togli(m, altro, `${mid} spostato all'evento ${c.n}`);
      const via = this.via(m, d);
      Object.assign(m, { evento: id, stato: 'partenza', t, via, fatto: 0, vel: this.velocita(m, c.scheda.codice, via) });
      if (!c.mezzi.includes(mid)) c.mezzi.push(mid);
      partiti.push(mid);
    }
    if (!partiti.length) return no('Nessuno dei mezzi scelti può partire');
    if (!c.tInvio) c.tInvio = this.s.ora;
    this.riga(c, 'sis', `Inviati in codice ${c.scheda.codice}: ${partiti.join(', ')}`);
    this.radio(`${partiti.join(', ')}: ricevuto, evento ${c.n}, ${this.luogo(c)}, codice ${c.scheda.codice}.`, 'verde');
    return { errore: '', partiti, esclusi };
  }

  private togli(m: Mezzo, c: Chiamata, nota: string) {
    c.mezzi = c.mezzi.filter((x) => x !== m.id);
    if (!c.mezzi.length) c.tInvio = 0;
    this.riga(c, 'sis', nota);
  }

  /** Un mezzo ancora in strada torna in base. */
  richiama(mid: string): boolean {
    const m = this.mezzo(mid), c = m.evento ? this.ch(m.evento) : null;
    if (!c || !IN_STRADA.includes(m.stato)) return false;
    this.togli(m, c, `${mid} richiamato`);
    this.rientra(m);
    this.radio(`${mid}: ricevuto, lasciamo l'evento ${c.n} e rientriamo.`, 'giallo');
    return true;
  }

  // ---------------------------------------------------------------- radio con gli equipaggi
  /** Ogni tanto un equipaggio chiama con una domanda. Se nessuno risponde, si arrangia. */
  private ascoltaRadio() {
    const s = this.s.radio!, ora = this.s.ora;
    if (s.attesa) {
      const m = this.mezzo(s.attesa.mezzo), k = chiamata(s.attesa.id);
      if (ora - s.attesa.da > 420) { s.attesa = null; this.radio(`${m.id}: ${ZITTO[s.n % ZITTO.length]}`, ''); }
      else if (m.stato !== k.quando) s.attesa = null; // la domanda è superata dai fatti
      return;
    }
    if (ora - s.ultima < 1900 || s.n >= 7) return;
    for (const m of this.s.mezzi) {
      if (m.tipo === 'ELI' || !['viaggio', 'posto', 'trasporto', 'rientro'].includes(m.stato)) continue;
      const chiave = `${m.id} ${m.stato} ${m.evento || Math.floor(ora / 2400)}`;
      if (s.provate.includes(chiave) || (m.stato === 'viaggio' && (this.mancano(m) ?? 0) < 2.5) || (m.stato === 'posto' && m.t < 200)) continue;
      s.provate.push(chiave);
      if (s.provate.length > 60) s.provate.shift();
      const possibili = CHIAMATE.filter((k) => k.quando === m.stato && !s.fatte.includes(k.id) && (!k.meteo || k.meteo === this.notte.meteo) && (!k.dopo || ora >= secondi(k.dopo)));
      if (!possibili.length || hash(chiave + this.s.seme) % 100 > 45) continue;
      const k = possibili[hash(chiave) % possibili.length];
      s.attesa = { mezzo: m.id, id: k.id, da: ora };
      s.fatte.push(k.id); s.ultima = ora; s.n++;
      this.radio(`${m.id}: ${k.testo}`, 'nota');
      this.ascolta({ t: 'equipaggio', mezzo: m.id });
      return;
    }
  }
  /** Il ritardo o l'anticipo si vede davvero: sulla strada, sul posto o prima di partire. */
  private ritarda(m: Mezzo, sec: number) {
    if (m.stato === 'viaggio' || m.stato === 'trasporto') m.fatto = Math.max(0, m.fatto - sec * m.vel);
    else m.t = Math.max(5, m.t + sec);
  }
  private umore(mid: string, d = 0) { const s = this.s.radio!; s.morale[mid] = Math.max(-3, Math.min(3, (s.morale[mid] ?? 0) + d)); }
  rispondiRadio(i: number): string {
    const s = this.s.radio!, a = s.attesa, x = a && chiamata(a.id).risposte[i];
    if (!a || !x) return '';
    const m = this.mezzo(a.mezzo);
    s.attesa = null; s.ultima = this.s.ora;
    if (x.tempo) this.ritarda(m, x.tempo);
    if (x.fermo) s.fermi[m.id] = this.s.ora + x.fermo;
    this.umore(m.id, x.morale);
    this.radio(`${m.id}: ${x.r}`, '');
    if (x.sarcasmo) this.sfogo();
    return x.r;
  }
  chiedi(mid: string, q: Domanda): string {
    const s = this.s.radio!, m = this.mezzo(mid), k = TU[q], c = m.evento ? this.ch(m.evento) : null, n = (this.s.stat!.radio = (this.s.stat!.radio ?? 0) + 1);
    const min = this.mancano(m), v = Array.isArray(k.r) ? k.r : k.r[m.stato] ?? ['Ricevuto.'];
    if (q === 'svelti') { s.sollecitati.push(mid + m.evento); this.ritarda(m, k.tempo!); }
    this.umore(mid, k.morale);
    const detto = q === 'paziente' && c && this.caso(c.id).radio ? this.caso(c.id).radio! : v[n % v.length];
    const r = detto.replace('{min}', min === null ? 'Ci siamo quasi' : `Ancora ${Math.max(1, Math.round(min))} min`);
    this.radio(`${mid}: ${r}`, '');
    return r;
  }

  private rientra(m: Mezzo) {
    const base = this.citta.luoghi[m.nodo];
    const via = this.via(m, base);
    Object.assign(m, { evento: '', stato: 'rientro', t: 0, fatto: 0, vel: this.velocita(m, 'verde', via), via });
    if (Math.hypot(m.pos[0] - base[0], m.pos[1] - base[1]) < 1) { m.stato = 'libero'; m.pos = [...base] as Punto; }
  }

  // ---------------------------------------------------------------- tempo
  avanza(dt: number) {
    if (this.s.finito) return;
    if (this.s.parla > 0) this.s.parla = Math.max(0, this.s.parla - dt);
    if (this.fermo) return;
    this.guidaManovre(dt);
    const passo = dt * this.ritmo();
    this.s.ora += passo;
    const ora = this.s.ora;
    for (const c of this.s.chiamate) {
      const caso = this.caso(c.id);
      if (c.stato === 'futura' && !this.guidata && ora >= secondi(caso.ora)) {
        // Inizio graduale: la seconda telefonata aspetta che la prima sia finita.
        if (this.s.chiamate.indexOf(c) !== 1 || !this.con('squilla', 'attiva', 'attesa', 'persa').length) this.squilla(c.id);
      } else if (c.stato === 'squilla' && ora - c.tStato > caso.pazienza) { if (!this.coperta(c)) this.perdi(c, 'Ha riattaccato prima della risposta'); }
      else if (c.stato === 'attesa' && ora - c.tStato > caso.max_attesa && !('arrivati' in c.flag)) { if (!this.coperta(c)) this.perdi(c, 'Caduta la linea durante l\'attesa'); }
      else if (c.stato === 'attiva') this.eventi(c, caso);
    }
    for (const c of this.s.chiamate) {
      if (!c.tArrivo && this.assegnati(c).some((m) => IN_STRADA.includes(m.stato))) {
        const caso = this.caso(c.id), q = c.missione;
        q.t += passo;
        q.codice += passo * valoreCodice(caso, c.scheda.codice);
        q.posizione += passo * valorePosizione(caso, c.scheda.indirizzo);
      }
    }
    for (const m of this.s.mezzi) this.muovi(m, passo);
    if (!this.guidata) this.ascoltaRadio();
    for (const c of this.s.chiamate) {
      const a = c.stato === 'attiva' ? '' : this.aspetta(c);
      if (!a) c.tAspetta = 0;
      else if (!c.tAspetta) {
        c.tAspetta = ora;
        if (a === 'mezzi') this.radio(`Evento ${c.n}: nessun mezzo assegnato. Invia un mezzo o richiama.`, 'giallo');
      }
    }
    for (const c of this.s.chiamate) this.concludi(c);
    this.s.bisogni = this.bisogni.s;
    if (!this.guidata) this.bisogni.avanza(passo, ora, !this.con('squilla', 'attiva', 'attesa').length, (x) => this.ascolta(x));
    if (!this.guidata && ora >= DURATA && this.s.chiamate.every((c) => c.esito)) {
      this.s.finito = true;
      this.ascolta({ t: 'fine' });
    }
  }

  /** Tempo reale: il ritmo lo dà il giocatore, non l'orologio della notte. */
  private guidaManovre(dt: number) {
    for (const c of this.s.chiamate) {
      const m = c.manovra ? c.manovre![c.manovra] : null;
      if (!m) continue;
      const lung = lunga(m);
      if (!lung && c.stato === 'attiva' && this.s.parla > 0) continue; // prima si lascia finire la frase
      if (c.stato !== 'attiva' && c.stato !== 'attesa') m.giu = false;
      avanzaManovra(m, dt);
      if (m.finita || c.esito || (lung && (c.tArrivo || c.stato === 'chiusa'))) c.manovra = '';
    }
  }

  /** Fa squillare una telefonata sulla prima linea libera; con quattro linee piene aspetta. */
  squilla(id: string): boolean {
    const c = this.ch(id), libera = [1, 2, 3, 4].find((n) => !this.linea(n));
    if (!libera || c.stato !== 'futura') return false;
    c.stato = 'squilla';
    c.linea = libera;
    c.tSquillo = c.tStato = this.s.ora;
    this.ascolta({ t: 'squilla', id });
    return true;
  }

  private perdi(c: Chiamata, nota: string) {
    c.stato = 'persa';
    c.tStato = this.s.ora;
    this.riga(c, 'sis', nota);
    this.radio(`${this.nome(c)}: chiamata interrotta. Richiama ${this.caso(c.id).numero}.`, 'giallo');
    this.ascolta({ t: 'stato', id: c.id });
  }

  private eventi(c: Chiamata, caso: Caso) {
    if (this.s.parla > 0) return;
    if ('riattacca' in c.flag) { delete c.flag.riattacca; this.s.attiva = ''; this.perdi(c, 'Ha riattaccato'); return; }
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
      else { m.stato = 'libero'; m.pos = [...this.citta.luoghi[m.nodo]] as Punto; }
    } else if (m.stato === 'cerca') {
      m.t -= passo;
      if (m.t <= 0) {
        const i = c!.scheda.indirizzo ?? -1;
        if (i < 0 || this.caso(c!.id).indirizzi[i].ok) { this.sulPosto(m, c!); return; }
        // Dopo la ricerca a vuoto l'equipaggio va alla posizione del telefono.
        this.compila(c!.id, 'indirizzo', -1);
      }
    } else if (m.stato === 'posto' || m.stato === 'ospedale') {
      m.t -= passo;
      if (m.t > 0) return;
      if (m.stato === 'ospedale') { this.rientra(m); return; }
      // L'automedica non lascia il paziente finché non c'è chi lo trasporta.
      if (m.tipo === 'AUTO' && !c!.esito && this.aspetta(c!) === 'trasporto') { m.t = 60; return; }
      const restano = this.trasporti(c!) - c!.trasportati;
      const meglio = this.assegnati(c!).filter((x) => x !== m && x.stato === 'posto' && PRIORITA.indexOf(x.tipo) > PRIORITA.indexOf(m.tipo)).length;
      if (m.tipo === 'AUTO' || restano - meglio <= 0) { this.rientra(m); return; }
      c!.trasportati++;
      const osp = this.ospedale(m, c!);
      const via = this.via(m, this.citta.luoghi[osp.nodo]);
      Object.assign(m, { stato: 'trasporto', fatto: 0, vel: this.velocita(m, c!.scheda.codice, via), via });
      this.radio(`${m.id}: evento ${c!.n}, paziente a bordo, trasporto all'ospedale di ${osp.breve}.`, '');
      if (c!.trasportati < this.trasporti(c!)) return;
      for (const x of this.assegnati(c!)) {
        if (!IN_STRADA.includes(x.stato)) continue;
        this.rientra(x);
        this.radio(`${x.id}: evento ${c!.n} coperto, rientriamo.`, '');
      }
    }
  }

  private arriva(m: Mezzo, c: Chiamata) {
    const caso = this.caso(c.id), i = c.scheda.indirizzo ?? -1;
    if (i >= 0 && !caso.indirizzi[i].ok) {
      m.stato = 'cerca';
      m.t = 300;
      c.indirizzoSbagliato = true;
      this.radio(`${m.id}, evento ${c.n}: qui non c'è nessuno. Ricontrollate l'indirizzo!`, 'rosso');
      return;
    }
    if (i < 0 && caso.raggio > 50 && !c.tArrivo) {
      // Solo la posizione del telefono, imprecisa: qualche minuto per trovare il punto.
      const altri = this.assegnati(c).filter((x) => x !== m && x.stato === 'cerca');
      m.stato = 'cerca';
      m.t = altri.length ? Math.min(...altri.map((x) => x.t)) : caso.raggio * 1.6;
      this.radio(`${m.id}, evento ${c.n}: siamo in zona, cerchiamo il punto esatto.`, 'giallo');
      return;
    }
    this.sulPosto(m, c);
  }

  private sulPosto(m: Mezzo, c: Chiamata) {
    const caso = this.caso(c.id);
    m.stato = 'posto';
    m.t = caso.genere === 'soccorso' ? SUL_POSTO : 420;
    if (!c.tArrivo) c.tArrivo = this.s.ora;
    this.radio(`${m.id}: sul posto, evento ${c.n}.`, 'verde');
    if (this.aspetta(c) === 'trasporto') this.radio(`${m.id}, evento ${c.n}: serve ${c.mezzi.some((x) => this.mezzo(x).tipo !== 'AUTO') ? 'un\'altra ambulanza, i feriti sono di più' : 'un\'ambulanza, l\'automedica non trasporta'}.`, 'rosso');
    this.ascolta({ t: 'arrivo', id: c.id });
  }

  private concludi(c: Chiamata) {
    if (c.esito || c.stato === 'futura' || c.stato === 'squilla' || c.stato === 'attiva' || c.stato === 'attesa') return;
    const caso = this.caso(c.id), da = this.s.ora - c.tStato;
    const inStrada = this.s.mezzi.some((m) => m.evento === c.id && IN_STRADA.includes(m.stato));
    if (inStrada) return;
    // Finché serve una decisione l'evento resta aperto: 10 minuti senza mezzi, 15 in attesa di un'ambulanza.
    if (caso.genere === 'soccorso' && c.tAspetta && this.s.ora - c.tAspetta <= (this.aspetta(c) === 'trasporto' ? 900 : 600)) return;
    const pronto = c.stato === 'persa' ? da > 900 || (c.tArrivo > 0 && da > 120)
      : caso.genere !== 'soccorso' || c.tArrivo > 0 ? da > 30 : da > 600;
    if (!pronto) return;
    if (c.stato === 'persa') { c.stato = 'chiusa'; c.tChiusa = this.s.ora; }
    c.esito = valuta(caso, c, this.s.mezzi);
    this.ascolta({ t: 'stato', id: c.id });
  }
}
