import type { Caso, Chiamata, Citta, Esito } from '../gioco/tipi.ts';
import { DURATA, Turno, secondi } from '../gioco/turno.ts';
import type { Bersaglio, Scena } from '../mondo/scena.ts';
import type { Faro } from './faro.ts';
import type { Interfaccia } from './interfaccia.ts';
import type { Targa } from './mappa.ts';
import { ICO } from './icone.ts';

export interface DatiGuida { collega: string; capitoli: string[]; casi: Caso[] }

/** Un compito alla volta. `luce` elenca i comandi da illuminare, dal più preciso alla strada per arrivarci. */
interface Passo {
  testo: string | (() => string);
  luce?: string[] | (() => string[]);
  /** Oggetto della sala da toccare. */
  oggetto?: (b: Bersaglio) => boolean;
  /** Dove puntare il riquadro, se l'oggetto è fatto di più pezzi. */
  mira?: (b: Bersaglio) => boolean;
  fatto: () => boolean;
  inizio?: () => void;
  /** L'orologio corre solo quando si aspetta qualcosa. */
  corre?: number;
  /** Compito senza blocchi: l'aiuto si accende solo dopo un po'. */
  libero?: boolean;
  aiuto?: string;
}

const vai = (v: 'scheda' | 'mappa', ...sel: string[]) => [...sel, `#banco [data-a=tab][data-v=${v}]`, `#hud [data-a=apri][data-v=${v}]`, '#pc [data-a=indietro]'];
const frase = (id: string) => [`.scelta[data-v=${id}]`, '[data-a=salta]', '[data-a=tel]', ...vai('scheda')];
const campo = (k: string, v: string) => vai('scheda', `.p-scheda [data-a=${k}][data-v="${v}"]`);

/** La Notte guidata: un turno abbreviato con la capoturno accanto. Vede solo ciò che il giocatore fa davvero. */
export class Guida {
  capitolo: number;
  turno: Turno;
  private passi: Passo[] = [];
  private n = -1;
  private da = 0;
  private errore = 0;
  private toccato = false;
  private salto = false;
  private html = '';
  private el: HTMLElement;
  private carta: HTMLElement;
  private luce: HTMLElement;
  private I: Interfaccia; private scena: Scena; private faro: Faro; private dati: DatiGuida;
  private fine: (che: 'notte' | 'menu') => void; private segna: (capitolo: number) => void;

  constructor(d: { I: Interfaccia; scena: Scena; faro: Faro; dati: DatiGuida; citta: Citta; capitolo: number; radice: HTMLElement; fine: (che: 'notte' | 'menu') => void; segna: (capitolo: number) => void }) {
    this.I = d.I; this.scena = d.scena; this.faro = d.faro; this.dati = d.dati; this.fine = d.fine; this.segna = d.segna;
    this.capitolo = Math.max(0, Math.min(d.capitolo, d.dati.capitoli.length - 1));
    this.turno = this.costruisci(d.citta, this.capitolo);
    this.el = document.createElement('div');
    this.el.id = 'guida';
    this.el.innerHTML = '<div class="faretto" hidden></div><section class="tutor" aria-live="polite"></section>';
    d.radice.appendChild(this.el);
    this.luce = this.el.querySelector('.faretto')!; this.carta = this.el.querySelector('.tutor')!;
  }

  /** Lo stato all'inizio di un capitolo: le telefonate dei capitoli prima risultano già concluse. */
  private costruisci(citta: Citta, cap: number): Turno {
    const t = new Turno(this.dati.casi, citta);
    t.guidata = t.fermo = true;
    t.s.ora = 60;
    const esito: Esito = { punti: 0, livello: 'bene', testo: '', voci: [], errori: [], risposta: 0, invio: null, arrivo: null };
    this.dati.casi.forEach((k, i) => {
      if ([1, 3, 4, 4][i] >= cap) return;
      const c = t.ch(k.id);
      Object.assign(c, { stato: 'chiusa', n: i + 1, tRisposta: secondi(k.ora), tSquillo: secondi(k.ora), esito: { ...esito, testo: k.esiti.bene } });
      c.scheda.tipo = k.soluzione.tipo;
    });
    return t;
  }

  avvia() { this.apriCapitolo(this.capitolo); }
  chiudi() { this.el.remove(); }

  private apriCapitolo(i: number) {
    this.capitolo = i;
    this.segna(i);
    const ore = [60, secondi('22:20'), secondi('00:30'), secondi('00:50'), secondi('03:40'), DURATA];
    this.concludi();
    this.turno.s.ora = Math.max(this.turno.s.ora, ore[i]);
    this.passi = this.capitoli()[i]();
    this.n = -1;
    this.avanti();
  }
  /** Tra un capitolo e l'altro passano ore: le telefonate chiuse sono concluse e i mezzi di nuovo in base. */
  private concludi() {
    const t = this.turno;
    for (const c of t.s.chiamate) if (c.stato === 'chiusa' && !c.esito) c.esito = { punti: 0, livello: 'bene', testo: '', voci: [], errori: [], risposta: 0, invio: null, arrivo: null };
    for (const m of t.s.mezzi) Object.assign(m, { stato: 'libero', evento: '', via: [], fatto: 0, t: 0, pos: [...t.citta.luoghi[m.nodo]] });
  }
  private avanti() {
    this.n++;
    this.toccato = false; this.errore = 0; this.salto = false;
    if (this.n >= this.passi.length) { if (this.capitolo + 1 < this.dati.capitoli.length) this.apriCapitolo(this.capitolo + 1); return; }
    this.da = performance.now();
    const p = this.passi[this.n];
    this.turno.fermo = p.corre === undefined;
    this.turno.ritmoGuidato = p.corre ?? 0;
    p.inizio?.();
    if (p.oggetto) this.scena.guarda(p.mira ?? p.oggetto);
  }
  get passo(): Passo | undefined { return this.passi[this.n]; }

  // ---------------------------------------------------------------- i capitoli
  private capitoli(): (() => Passo[])[] {
    const I = this.I, t = this.turno, [polso, orari, petto, lampione] = this.dati.casi.map((c) => t.ch(c.id));
    const vede = (x: 'scheda' | 'mappa') => I.posto === 'banco' && (I.scheda === x || (I.largo && I.scheda !== 'protocolli'));
    const flag = (c: Chiamata, f: string) => () => f in c.flag || c.stato === 'chiusa';
    const pronta = (id: string) => () => { t.squilla(id); if (I.posto === 'sala') this.scena.guarda((b) => b.tipo === 'schermo' && b.nome === 'scheda'); };
    const squillo = ['.linea.squilla'];
    const chiuso = (c: Chiamata) => () => c.stato === 'chiusa';
    const vicino = () => t.s.mezzi.filter((m) => m.tipo === 'MSB' && m.stato === 'libero').sort((a, b) => (t.stima(a, polso) ?? 0) - (t.stima(b, polso) ?? 0))[0].id;
    const medico = () => t.s.mezzi.filter((m) => m.tipo === 'MSA' && !t.puoPartire(m, petto)).sort((a, b) => (t.stima(a, petto) ?? 0) - (t.stima(b, petto) ?? 0))[0]?.id;
    const minuti = (c: Chiamata) => { const m = t.assegnati(c)[0], q = m && t.mancano(m); return q ? `${m.id} va all'evento ${c.n} e arriva tra ${Math.max(1, Math.round(q))} minuti.` : ''; };
    return [
      () => { const r = this.scena.regia.imb; return [
        { testo: 'Ciao, sono Marta, la capoturno. Stanotte sto accanto a te. Trascina per guardarti intorno.', fatto: () => I.posto !== 'sala' || Math.abs(this.scena.regia.imb - r) > 0.25, aiuto: 'Tieni premuto sullo schermo e sposta il dito, o il mouse, di lato.' },
        { testo: 'Questo è il centralino. Quando qualcuno chiama, una linea lampeggia. Toccalo.', oggetto: (b) => b.tipo === 'linea' || b.tipo === 'tasto' || b.tipo === 'telefono', mira: (b) => b.tipo === 'linea' && b.n === 3, fatto: () => this.toccato },
        { testo: 'Davanti hai due monitor. Questo è la scheda: toccalo.', oggetto: (b) => b.tipo === 'schermo' && b.nome === 'scheda', luce: ['#hud [data-a=apri][data-v=scheda]'], fatto: () => I.posto === 'banco' },
        { testo: 'Nella scheda scrivi dove, che cosa e quanto è grave. Ora apri la mappa.', luce: ['.schede [data-v=mappa]'], fatto: () => this.toccato || (!I.largo && I.scheda === 'mappa'), aiuto: 'Tocca Mappa, nella riga accesa.' },
        { testo: 'Da qui mandi le ambulanze. I protocolli sono sul foglio a sinistra dei monitor: aprili.', luce: ['.schede [data-v=protocolli]'], fatto: () => I.scheda === 'protocolli' },
        { testo: 'Sono i tuoi promemoria. Se ti perdi, tocca «?». Ora torna alla sala.', luce: ['#banco [data-a=indietro]'], fatto: () => I.posto === 'sala' },
        { testo: 'E quello è il tuo portatile, per le pause. Toccalo per dirmi che l\'hai visto.', oggetto: (b) => b.tipo === 'schermo' && b.nome === 'portatile', luce: ['#hud [data-a=apri][data-v=portatile]'], fatto: () => this.toccato },
      ]; },
      () => [
        { testo: 'Squilla! Tocca la linea che lampeggia.', inizio: pronta(polso.id), luce: squillo, fatto: () => polso.tRisposta > 0 },
        { testo: 'Bene, sei in linea. Avviciniamoci alla scheda.', luce: vai('scheda'), fatto: () => vede('scheda') },
        { testo: 'La prima domanda è sempre la stessa: dove. Tocca la frase.', luce: frase('dove'), fatto: flag(polso, 'indirizzo'), aiuto: 'Se sta parlando, tocca per proseguire. Poi scegli la frase accesa.' },
        { testo: 'Ha detto Via Monte San Michele 75, a Novara. Sceglilo nell\'elenco: guarda bene il comune.', luce: campo('indirizzo', '0'), fatto: () => polso.scheda.indirizzo === 0 },
        { testo: 'Ora: è sveglio? Respira?', luce: frase('sta'), fatto: flag(polso, 'valutato') },
        { testo: 'Il codice dice quanto è grave. Bianco può aspettare. Verde poco grave. Giallo può peggiorare. Rosso pericolo di vita. Qui è verde.', luce: campo('codice', 'verde'), fatto: () => polso.scheda.codice === 'verde' },
        { testo: 'È caduto: il tipo di evento è Trauma.', luce: campo('tipo', 'Trauma'), fatto: () => polso.scheda.tipo === 'Trauma' },
        { testo: 'Ora compaiono gli altri campi. È cosciente? Sì.', luce: campo('coscienza', 'si'), fatto: () => polso.scheda.coscienza === 'si' },
        { testo: 'E respira normalmente.', luce: campo('respiro', 'normale'), fatto: () => polso.scheda.respiro === 'normale' },
        { testo: 'Scheda pronta. Adesso la mappa, per mandare un mezzo.', luce: vai('mappa'), fatto: () => vede('mappa') },
        { testo: () => `Base ha i soccorritori, infermieristica l'infermiere, medicalizzata il medico. L'automedica porta il medico ma non trasporta. Qui basta la base più vicina: ${vicino()}.`, luce: () => vai('mappa', `.mezzo[data-v="${vicino()}"]`), fatto: () => I.mezzi.has(vicino()) || polso.mezzi.length > 0 },
        { testo: 'Leggi il pulsante: dice quale mezzo, a quale evento, con che codice. Poi premi.', luce: () => vai('mappa', '[data-a=invia]', `.mezzo[data-v="${vicino()}"]`), fatto: () => polso.mezzi.length > 0 },
        { testo: () => `${minuti(polso)} Lo vedi in elenco e sulla mappa. Intanto aiuta chi chiama: dai un'istruzione.`, luce: frase('fermo'), fatto: flag(polso, 'fermo') },
        { testo: () => `${minuti(polso)} Noi restiamo in linea.`, corre: 40, fatto: () => ('arrivati' in polso.flag && t.s.parla <= 0) || polso.stato === 'chiusa' },
        { testo: 'Sono arrivati. Adesso puoi chiudere la telefonata.', luce: ['.testa [data-a=chiudi]', ...vai('scheda')], fatto: chiuso(polso) },
      ],
      () => [
        { testo: 'Ben fatto. Ora è tranquillo: torna in sala e apri il tuo portatile.', luce: ['#hud [data-a=apri][data-v=portatile]', '#banco [data-a=indietro]'], fatto: () => I.posto === 'pc' },
        { testo: 'Un gioco di fari. Accendilo.', luce: ['#pc [data-a=faro]', '#hud [data-a=apri][data-v=portatile]'], fatto: () => this.faro.stato === 'gioco' },
        { testo: 'Punta il fascio di luce sulle barche, finché cambiano rotta.', luce: ['.campo-gioco canvas'], libero: true, fatto: () => this.faro.punti > 0 || performance.now() - this.da > 14000 || I.posto !== 'pc' },
      ],
      () => [
        { testo: 'Squilla! Il gioco si è fermato da solo e ti aspetta. Prima il telefono: rispondi.', inizio: () => { pronta(orari.id)(); this.faro.pausa(); }, luce: squillo, fatto: () => orari.tRisposta > 0 },
        { testo: 'Non sembra un\'emergenza, ma prima assicurati che stia bene.', luce: frase('bene'), fatto: flag(orari, 'verificato') },
        { testo: 'Sta bene. Dagli il numero giusto.', luce: frase('numero'), fatto: flag(orari, 'indicato') },
        { testo: 'Nella scheda scegli Non emergenza.', luce: campo('tipo', 'Non emergenza'), fatto: () => orari.scheda.tipo === 'Non emergenza' },
        { testo: 'Niente mezzi, stavolta. Saluta e chiudi.', luce: ['.testa [data-a=chiudi]'], fatto: chiuso(orari) },
      ],
      () => [
        { testo: 'Questa la gestisci tu. Io parlo poco. Rispondi.', inizio: pronta(petto.id), luce: squillo, libero: true, fatto: () => petto.tRisposta > 0 },
        { testo: 'Prima di tutto: dove. Poi scegli la posizione.', luce: () => ('indirizzo' in petto.flag ? campo('indirizzo', '0') : frase('dove')), libero: true, fatto: () => petto.scheda.indirizzo !== null || petto.stato === 'chiusa' },
        { testo: 'Codice e tipo di evento. Dolore forte al petto, suda, è pallido: quanto è grave?', luce: () => (petto.scheda.codice ? campo('tipo', 'Cardiaco') : campo('codice', 'rosso')), libero: true, fatto: () => !!(petto.scheda.codice && petto.scheda.tipo) || petto.stato === 'chiusa' },
        { testo: 'Manda un\'ambulanza con il medico, la medicalizzata più vicina.', luce: () => vai('mappa', ...(I.mezzi.size ? ['[data-a=invia]'] : [`.mezzo[data-v="${medico()}"]`])), libero: true, fatto: () => petto.mezzi.length > 0 || petto.stato === 'chiusa' },
        { testo: 'Un\'altra linea! Il mezzo è partito: metti in attesa e senti chi è.', inizio: pronta(lampione.id), luce: ['.testa [data-a=attesa]', ...squillo], libero: true, fatto: () => lampione.tRisposta > 0 },
        { testo: 'Se non è un\'emergenza: verifica, classifica, chiudi. In fretta, ma con garbo.', luce: () => (lampione.scheda.tipo ? ['.testa [data-a=chiudi]'] : 'verificato' in lampione.flag ? campo('tipo', 'Non emergenza') : frase('tutto')), libero: true, fatto: chiuso(lampione) },
        { testo: 'Ora torna da Silvia: la sua linea è in attesa.', luce: ['.linea.attesa'], libero: true, fatto: () => petto.stato !== 'attesa' },
        { testo: 'Dille che cosa fare mentre aspetta.', luce: () => (petto.stato === 'attiva' ? ['riposo' in petto.flag ? '' : '.scelta[data-v=seduto]', '.scelta', '[data-a=salta]', '[data-a=tel]'].filter(Boolean) : ['.linea.attesa']), libero: true, fatto: () => 'riposo' in petto.flag || petto.stato === 'chiusa' },
        { testo: () => `${minuti(petto)} Resta con lei fino all'arrivo, poi chiudi.`, corre: 75, luce: () => ('arrivati' in petto.flag ? ['.testa [data-a=chiudi]'] : t.aspetta(petto) ? ['.striscia'] : []), libero: true, fatto: chiuso(petto) },
      ],
      () => [
        { testo: 'Sono le sei, fuori è chiaro. Ti mostro il rapporto di fine turno.', inizio: () => { I.vai('rapporto'); }, fatto: () => false },
      ],
    ];
  }
  // ---------------------------------------------------------------- tocchi
  private selettori(p = this.passo): string[] { return typeof p?.luce === 'function' ? p.luce() : p?.luce ?? []; }
  private sbaglia() { this.errore = performance.now(); return true; }
  get tastiFermi() { return !!this.passo && !this.passo.libero; }

  /** Durante i passi seguiti funziona solo il comando illuminato; opzioni, aiuto e salto sempre. */
  blocca(b: HTMLElement): boolean {
    const p = this.passo, a = b.dataset.a!;
    if (!p || this.I.posto === 'menu' || this.I.posto === 'rapporto' || a.startsWith('guida') || ['opzioni', 'aiuto', 'menu', 'qualita', 'voce', 'mouse', 'salta', 'tel'].includes(a)) return false;
    const giusto = this.selettori(p).some((s) => b.matches(s));
    if (giusto) {
      this.toccato = true;
      return !!p.oggetto && a === 'apri' && b.dataset.v === 'portatile'; // nel giro iniziale basta riconoscerlo
    }
    if (p.libero) return false;
    return this.sbaglia();
  }
  toccaSala(b: Bersaglio): boolean {
    const p = this.passo;
    if (!p || p.libero) return false;
    if (p.oggetto?.(b)) { this.toccato = true; return b.tipo !== 'schermo' || b.nome === 'portatile'; }
    if (this.selettori(p).includes('.linea.squilla') && ['linea', 'telefono', 'tasto'].includes(b.tipo)) return false;
    if (b.tipo === 'schermo' && this.selettori(p).includes(`#hud [data-a=apri][data-v=${b.nome}]`)) return false;
    return this.sbaglia();
  }
  bloccaMappa(x: Targa): boolean { const p = this.passo; return !!p && !p.libero && !this.selettori(p).includes(`.mezzo[data-v="${x.id}"]`) && this.sbaglia(); }

  comando(a: string) {
    if (a === 'guida-salta') this.salto = !this.salto;
    else if (a === 'guida-capitolo') {
      const i = this.capitolo + 1;
      if (i >= this.dati.capitoli.length) return;
      this.turno = this.costruisci(this.turno.citta, i);
      this.I.cambiaTurno(this.turno);
      this.I.vai('sala');
      this.apriCapitolo(i);
    } else if (a === 'guida-notte') this.fine('notte');
    else if (a === 'guida-menu') this.fine('menu');
  }

  // ---------------------------------------------------------------- a ogni fotogramma
  aggiorna(adesso: number) {
    const I = this.I, nascosta = I.posto === 'menu' || I.posto === 'rapporto' || I.opzioniAperte || I.aiutoAperto || this.scena.regia.vista === 'schermo' && I.posto === 'sala';
    let p = this.passo;
    if (!nascosta || I.posto === 'rapporto') while (p && p.fatto() && this.n < this.passi.length) { this.avanti(); p = this.passo; }
    this.el.hidden = nascosta;
    if (nascosta || !p) return;
    const fermo = performance.now() - Math.max(this.da, this.errore), sbagliato = this.errore > 0 && performance.now() - this.errore < 6000, aiuta = fermo > 10000 && !p.corre;
    this.inquadra(p, adesso);
    const testo = typeof p.testo === 'function' ? p.testo() : p.testo;
    const extra = sbagliato ? 'Quello dopo. Adesso serve il comando illuminato.' : aiuta ? p.aiuto ?? (p.luce || p.oggetto ? 'Guarda il riquadro acceso: tocca lì.' : '') : '';
    const bersaglio = p.libero && !aiuta && !(p.corre && this.selettori().length) ? null : this.trova(p, adesso);
    const html = `<header><b>${this.dati.collega}</b><span>${this.capitolo + 1} di ${this.dati.capitoli.length}: ${this.dati.capitoli[this.capitolo]}</span><button class="tasto" data-a="guida-salta" aria-expanded="${this.salto}">Salta</button></header>
      ${this.salto ? `<div class="salti"><button class="tasto" data-a="guida-capitolo">Capitolo dopo</button><button class="tasto" data-a="guida-notte">Inizia la notte</button><button class="tasto" data-a="guida-menu">Esci</button></div>` : `<p>${testo}</p>${extra ? `<p class="extra">${extra}</p>` : ''}`}`;
    if (html !== this.html) { this.html = html; this.carta.innerHTML = html; }
    this.disponi(bersaglio, !p.libero, aiuta || sbagliato);
  }

  private ultimoSguardo = 0;
  /** Il trascinamento può portare l'oggetto fuori vista: a dito alzato lo sguardo torna su ciò che va toccato. */
  private inquadra(p: Passo, adesso: number) {
    if (!p.oggetto || this.I.posto !== 'sala' || this.scena.regia.trascina || adesso - this.ultimoSguardo < 1.2) return;
    const q = this.scena.dove(p.mira ?? p.oggetto), m = 50;
    if (q && q[0] > m && q[0] < innerWidth - m && q[1] > m && q[1] < innerHeight - m) return;
    this.ultimoSguardo = adesso;
    this.scena.guarda(p.mira ?? p.oggetto);
  }

  private ultimoScorri = 0;
  private trova(p: Passo, adesso: number): DOMRect | null {
    for (const s of this.selettori(p)) {
      const x = [...document.querySelectorAll<HTMLElement>(s)].find((q) => q.checkVisibility() && q.getBoundingClientRect().width > 0);
      if (!x) continue;
      const r = x.getBoundingClientRect(), centro = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!(centro && (x.contains(centro) || centro.contains(x) && centro !== document.body) || this.carta.contains(centro)) && adesso - this.ultimoScorri > 0.7) { this.ultimoScorri = adesso; x.scrollIntoView({ block: 'center' }); return x.getBoundingClientRect(); }
      if (p.oggetto && this.I.posto === 'sala') break; // in sala si illumina l'oggetto vero
      return r;
    }
    if (p.oggetto && this.I.posto === 'sala') {
      const q = this.scena.dove(p.mira ?? p.oggetto);
      if (q) return new DOMRect(q[0] - 34, q[1] - 34, 68, 68);
    }
    return null;
  }

  /** Mette la nuvoletta dove non copre il comando da toccare. */
  private disponi(r: DOMRect | null, scuro: boolean, forte: boolean) {
    const L = this.luce, W = innerWidth, H = innerHeight, m = 8, stile = getComputedStyle(document.documentElement);
    L.hidden = !r;
    L.className = `faretto${scuro ? ' scuro' : ''}${forte ? ' forte' : ''}`;
    if (r) Object.assign(L.style, { left: `${r.left - 5}px`, top: `${r.top - 5}px`, width: `${r.width + 10}px`, height: `${r.height + 10}px` });
    const n = (k: string) => parseFloat(stile.getPropertyValue(k)) || 0;
    const alto = H < 480 && W > H; // telefono in orizzontale: nuvoletta a metà larghezza
    this.carta.style.width = `${Math.min(alto ? W * 0.44 : 460, W - 2 * m)}px`;
    const w = this.carta.offsetWidth, h = this.carta.offsetHeight, su = 60 + n('--st'), giu = H - h - m - n('--sb'), sx = m + n('--sl'), dx = W - w - m - n('--sr'), cx = (W - w) / 2;
    const posti = this.I.posto === 'sala' ? [[cx, su], [cx, giu], [sx, su], [dx, su], [sx, giu], [dx, giu]] : [[dx, giu], [sx, giu], [cx, giu], [dx, su], [sx, su], [cx, su], [cx, (H - h) / 2]];
    const copre = ([x, y]: number[]) => { if (!r) return 0; const a = Math.min(x + w, r.right + 10) - Math.max(x, r.left - 10), b = Math.min(y + h, r.bottom + 10) - Math.max(y, r.top - 10); return a > 0 && b > 0 ? a * b : 0; };
    // Chi parla deve restare leggibile: a parità, meglio non coprire la voce del chiamante.
    const voce = [...document.querySelectorAll('.telefonata .voce, .testa, .invio')].filter((q) => q.checkVisibility()).map((q) => q.getBoundingClientRect());
    const sopraVoce = ([x, y]: number[]) => voce.reduce((s, v) => s + Math.max(0, Math.min(x + w, v.right) - Math.max(x, v.left)) * Math.max(0, Math.min(y + h, v.bottom) - Math.max(y, v.top)), 0);
    const meglio = posti.map((q, i) => ({ q, c: copre(q) * 1000 + sopraVoce(q) + i })).sort((a, b) => a.c - b.c)[0].q;
    Object.assign(this.carta.style, { left: `${meglio[0]}px`, top: `${meglio[1]}px` });
  }

  /** Rapporto senza punteggio: spiega come leggere quello vero. */
  rapporto(): string {
    const t = this.turno, fatti = t.s.chiamate.filter((c) => c.tRisposta > 0);
    return `<div class="foglio"><header><h2>Fine della Notte guidata</h2><button class="icona" data-a="guida-menu" aria-label="Torna al menu">${ICO.chiudi}</button></header>
      <p class="voto">Ce l'hai fatta. Qui nessun punteggio: nella notte vera, invece, il rapporto ti dice com'è andata ogni telefonata.</p>
      <div class="opz"><button class="tasto primo" data-a="guida-notte">Inizia la notte</button><button class="tasto" data-a="guida-menu">Torna al menu</button></div>
      <h3>Le telefonate di stanotte</h3>${fatti.map((c) => { const k = t.caso(c.id); return `<p class="riga-g"><b>Evento ${c.n}, ${k.titolo}.</b> ${k.esiti.bene} <i>${k.impara}</i></p>`; }).join('')}
      <h3>Come si legge il rapporto vero</h3><ul><li><b>Localizzazione e codice</b>: contano mentre il mezzo viaggia, non dopo.</li><li><b>Mezzi ed enti</b>: il mezzo adatto, senza lasciare scoperto il territorio.</li><li><b>Tempi</b>: quanto passa tra lo squillo e l'arrivo.</li><li><b>Istruzioni e domande</b>: quello che hai fatto al telefono.</li></ul>
      <h3>Da ricordare</h3><ul><li>Prima il posto, sempre.</li><li>Il mezzo può partire mentre parli.</li><li>Leggi il pulsante Invia: dice a quale evento va.</li><li>Se ti perdi, tocca «?».</li></ul></div>`;
  }
}
