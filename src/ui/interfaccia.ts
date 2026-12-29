import type { Chiamata, Codice, Ente, Mezzo } from '../gioco/tipi.ts';
import { NOMI_ENTE, orario, type Segnale, type Turno } from '../gioco/turno.ts';
import type { Audio112 } from '../audio.ts';
import type { Bersaglio, NomeSchermo, Qualita, Scena } from '../mondo/scena.ts';
import { scrivi } from '../salva.ts';
import { disegnaMappa, inquadra } from './mappa.ts';
import type { Faro } from './faro.ts';
import { ICO } from './icone.ts';

export interface Opzioni { qualita: Qualita | 'auto'; volume: number; voce: boolean; sensibilita: number; mouse: boolean }
export interface Protocollo { id: string; titolo: string; righe: string[] }
type Posto = 'menu' | 'sala' | 'banco' | 'pc' | 'rapporto';
type Scheda = 'scheda' | 'mappa' | 'protocolli';

const e = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const TIPI = ['Cardiaco', 'Respiratorio', 'Neurologico', 'Trauma', 'Incidente stradale', 'Intossicazione', 'Ostetrico', 'Violenza / sicurezza', 'Non emergenza'];
const COSCIENZA = [['si', 'Sì'], ['no', 'No'], ['ns', 'Non si sa']], RESPIRO = [['normale', 'Normale'], ['alterato', 'Alterato'], ['assente', 'Assente'], ['ns', 'Non si sa']];
const PROT_PER_TIPO: Record<string, string> = { Cardiaco: 'toracico', Respiratorio: 'vie', Neurologico: 'ictus', Trauma: 'trauma', 'Incidente stradale': 'trauma', Intossicazione: 'alcol', Ostetrico: 'parto', 'Violenza / sicurezza': 'muta', 'Non emergenza': 'impro' };

export class Interfaccia {
  posto: Posto = 'menu';
  scheda: Scheda = 'scheda';
  selezione = ''; // evento su cui si lavora
  mezzi = new Set<string>();
  opzioniAperte = false;
  passa = false;
  cuffie = true;
  private el: Record<string, HTMLElement> = {};
  private html = new WeakMap<HTMLElement, string>();
  private premuto = false;
  private avvisi: { testo: string; tono: string; fine: number; id: number }[] = [];
  private nAvviso = 0;
  private protScelto = 'base';
  private protManuale = false;
  private fatte: Set<string>;
  private mappaTela!: HTMLCanvasElement;
  private vm = { x: 0, y: 0, k: 1, w: 0, h: 0, mossa: false };
  private messaggio = '';
  caricato = false;
  ripresa = false;
  turno: Turno;
  private scena: Scena;
  private audio: Audio112;
  private faro: Faro;
  opz: Opzioni;
  private prot: Protocollo[];
  private azioniGioco: { nuovo: () => void; continua: () => void; qualita: () => void };
  private radice: HTMLElement;

  constructor(radice: HTMLElement, d: { turno: Turno; scena: Scena; audio: Audio112; faro: Faro; opz: Opzioni; prot: Protocollo[]; fatte: string[]; azioni: Interfaccia['azioniGioco'] }) {
    this.radice = radice;
    this.turno = d.turno; this.scena = d.scena; this.audio = d.audio; this.faro = d.faro; this.opz = d.opz; this.prot = d.prot;
    this.azioniGioco = d.azioni;
    this.fatte = new Set(d.fatte);
    radice.innerHTML = `
      <div id="hud" hidden><header class="barra"></header><div class="avvisi" role="status" aria-live="polite"></div>
        <div class="basso"><p class="consiglio" hidden></p><section class="telefonata" aria-label="Telefonata" hidden></section><nav class="rapidi" aria-label="Postazione"></nav></div></div>
      <div id="banco" hidden><header class="barra"></header><div class="corpo">
        <section class="telefonata" aria-label="Telefonata"></section>
        <section class="colonna c1" aria-label="Scheda evento"><nav class="schede"></nav><div class="pannello p-scheda"></div></section>
        <section class="colonna conmappa c2" aria-label="Mappa e mezzi"><nav class="schede"></nav><div class="mappa"><canvas></canvas></div><div class="mezzi"></div><div class="invio"></div><div class="pannello p-prot"></div></section>
      </div></div>
      <div id="pc" hidden><header class="barra"></header><div class="campo-gioco"></div></div>
      <div id="menu" class="velo"></div><div id="opzioni" class="velo" hidden></div><div id="rapporto" class="velo" hidden></div>
      <div id="caduto"><p>La grafica si è interrotta. Sto ripristinando la sala: la partita è salva.</p></div>`;
    const q = (s: string) => radice.querySelector<HTMLElement>(s)!;
    this.el = {
      hud: q('#hud'), hudBarra: q('#hud .barra'), avvisi: q('.avvisi'), consiglio: q('.consiglio'), hudTel: q('#hud .telefonata'), rapidi: q('.rapidi'),
      banco: q('#banco'), bancoBarra: q('#banco .barra'), corpo: q('.corpo'), bancoTel: q('#banco .telefonata'), c1: q('.c1'), c2: q('.c2'), s1: q('.c1 .schede'), s2: q('.c2 .schede'),
      pScheda: q('.p-scheda'), mappa: q('.mappa'), mezzi: q('.mezzi'), invio: q('.invio'), pProt: q('.p-prot'),
      pc: q('#pc'), pcBarra: q('#pc .barra'), campo: q('.campo-gioco'), menu: q('#menu'), opzioni: q('#opzioni'), rapporto: q('#rapporto'),
    };
    this.mappaTela = q('.mappa canvas') as HTMLCanvasElement;
    this.el.campo.appendChild(this.faro.tela);
    const com = document.createElement('div');
    com.className = 'comandi';
    this.el.campo.appendChild(com);
    this.el.comandi = com;
    radice.addEventListener('click', (ev) => this.clic(ev));
    const giu = () => { this.premuto = true; }, su = () => { setTimeout(() => { this.premuto = false; }, 0); };
    addEventListener('pointerdown', giu, true); addEventListener('pointerup', su, true); addEventListener('pointercancel', su, true);
    radice.addEventListener('input', (ev) => this.cursore(ev));
    this.gestiFaro();
    this.gestiMappa();
    addEventListener('keydown', (ev) => this.tastiera(ev));
  }

  // ---------------------------------------------------------------- utilità
  private metti(k: string, html: string) {
    const x = this.el[k];
    if (this.html.get(x) === html) return;
    const a = document.activeElement as HTMLElement | null, chiave = a && x.contains(a) ? [a.dataset.a, a.dataset.v] : null;
    x.innerHTML = html;
    this.html.set(x, html);
    if (chiave?.[0]) [...x.querySelectorAll<HTMLElement>(`[data-a="${chiave[0]}"]`)].find((b) => b.dataset.v === chiave[1])?.focus({ preventScroll: true });
  }
  private get largo() { return innerWidth >= 1100; }
  /** Evento su cui lavorano scheda e mappa. */
  corrente(): Chiamata | null {
    const a = this.turno.attiva;
    if (a) return a;
    const aperti = this.turno.aperti();
    return aperti.find((c) => c.id === this.selezione) ?? aperti.at(-1) ?? null;
  }
  avvisa(testo: string, tono = '', sec = 5) {
    this.avvisi.push({ testo, tono, fine: performance.now() + sec * 1000, id: ++this.nAvviso });
    if (this.avvisi.length > 3) this.avvisi.shift();
  }
  private impara(k: string) { if (!this.fatte.has(k)) { this.fatte.add(k); scrivi('fatte', [...this.fatte]); } }

  // ---------------------------------------------------------------- navigazione
  vai(p: Posto, sc?: Scheda) {
    if (p === this.posto && (!sc || sc === this.scheda)) return;
    const prima = this.posto;
    this.posto = p;
    if (sc) this.scheda = sc;
    if (prima === 'pc' && p !== 'pc') this.faro.pausa();
    if (p === 'sala') { this.scena.regia.torna(); this.impara('guarda'); }
    this.disegna(true);
  }
  /** Avvicina la telecamera allo schermo e poi apre l'interfaccia a pieno schermo. */
  apri(s: NomeSchermo) {
    if (this.scena.regia.vista === 'schermo') return;
    this.audio.suona('clic');
    const p: [Posto, Scheda?] = s === 'portatile' ? ['pc'] : ['banco', s === 'mappa' || s === 'videowall' ? 'mappa' : s === 'protocolli' ? 'protocolli' : 'scheda'];
    if (s === 'portatile') { this.impara('pc'); this.faro.riprendi(); }
    this.scena.zoom(s, () => this.vai(...p));
  }
  indietro() {
    if (this.opzioniAperte) { this.opzioniAperte = false; this.disegna(true); return; }
    if (this.passa) { this.passa = false; this.disegna(true); return; }
    if (this.posto === 'banco' || this.posto === 'pc') { this.audio.suona('clic'); this.vai('sala'); }
    else if (this.posto === 'sala' && this.scena.regia.vista !== 'libera') this.scena.regia.torna();
  }

  segnale(s: Segnale) {
    const t = this.turno;
    if (s.t === 'squilla') { this.faro.pausa(); scrivi('turno', t.s); }
    else if (s.t === 'battuta') {
      if (s.chi === 'ch') {
        this.audio.parla(s.testo, this.cuffie ? t.caso(s.id).voce : '');
        if (/\(Bip/.test(s.testo)) { this.audio.suona('bip'); if (/bip\.\)/.test(s.testo)) setTimeout(() => this.audio.suona('bip'), 420); }
      }
    } else if (s.t === 'stato') {
      const c = t.ch(s.id);
      if (c.stato === 'attiva') { this.selezione = c.id; this.mezzi.clear(); this.protManuale = false; this.passa = false; this.audio.suona('aggancia'); this.faro.pausa(); this.impara('risposta'); }
      if (c.stato === 'chiusa' || c.stato === 'attesa' || c.stato === 'persa') { this.audio.zitto(); this.passa = false; }
      if (c.esito && c.stato === 'chiusa') this.avvisa(`${t.caso(c.id).titolo}: evento concluso.`, c.esito.livello === 'bene' ? 'verde' : c.esito.livello === 'parziale' ? 'giallo' : 'rosso');
      scrivi('turno', t.s);
    } else if (s.t === 'radio') { this.avvisa(s.testo, s.tono); this.audio.suona('radio'); }
    else if (s.t === 'arrivo') this.audio.suona('arrivo');
    else if (s.t === 'fine') {
      const m = Math.round(t.s.chiamate.reduce((a, c) => a + c.esito!.punti, 0) / t.s.chiamate.length);
      t.s.record = m;
      scrivi('turno', t.s);
      this.audio.zitto();
      this.vai('rapporto');
    }
  }

  /** Oggetti toccati nella sala. */
  tocco(b: Bersaglio | null) {
    if (!b) return;
    const t = this.turno;
    if (b.tipo === 'schermo') this.apri(b.nome);
    else if (b.tipo === 'linea') this.linea(b.n);
    else if (b.tipo === 'telefono') { const c = t.con('squilla')[0] ?? t.con('attesa')[0]; if (c && !t.attiva) this.rispondi(c.id); else if (!t.attiva) this.avvisa('Nessuna chiamata in arrivo.'); }
    else if (b.tipo === 'tasto') {
      if (b.nome === 'Rispondi') { const c = t.con('squilla')[0] ?? t.con('attesa')[0]; if (c) this.rispondi(c.id); }
      else if (b.nome === 'Attesa') t.attesa();
      else if (b.nome === 'Chiudi') this.chiudi();
      else if (t.attiva) this.passa = !this.passa;
      this.audio.suona('clic');
    } else if (b.tipo === 'lampada') { this.audio.suona('clic'); this.scena.accendi(!this.scena.accesa); }
    else if (b.tipo === 'cuffie') { this.cuffie = !this.cuffie; this.scena.cuffieVisibili(!this.cuffie); if (!this.cuffie) this.audio.zitto(); this.audio.suona('clic'); this.avvisa(this.cuffie ? 'Cuffie indossate: senti le voci.' : 'Cuffie appoggiate: leggi soltanto.'); }
    else if (b.tipo === 'tazza') { this.audio.suona('sorso'); this.avvisa(['Il caffè è ancora caldo.', 'Il caffè è tiepido.', 'Il caffè è freddo. Lo bevi lo stesso.'][Math.min(2, Math.floor(t.s.ora / 7200))]); }
    this.disegna(true);
  }

  private linea(n: number) { const c = this.turno.linea(n); if (c && c.stato !== 'attiva') this.rispondi(c.id); else if (!c) this.audio.suona('clic'); }
  private rispondi(id: string) { this.turno.rispondi(id); this.audio.suoneria(false); }
  private chiudi() { this.turno.chiudi(); this.audio.suona('aggancia'); }

  // ---------------------------------------------------------------- azioni
  private clic(ev: Event) {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    this.audio.avvia();
    const a = b.dataset.a!, v = b.dataset.v ?? '', t = this.turno, c = this.corrente();
    this.messaggio = '';
    if (a === 'linea') this.linea(+v);
    else if (a === 'scelta') { t.scegli(v); this.impara('scelta'); }
    else if (a === 'salta') { t.salta(); this.audio.zitto(); }
    else if (a === 'attesa') t.attesa();
    else if (a === 'chiudi') this.chiudi();
    else if (a === 'passa') this.passa = !this.passa;
    else if (a === 'trasferisci') { this.passa = false; t.trasferisci(v as Ente); }
    else if (a === 'inoltra' && c) t.inoltra(c.id, v as Ente);
    else if (a === 'apri') this.apri(v as NomeSchermo);
    else if (a === 'indietro') this.indietro();
    else if (a === 'tab') { this.scheda = v as Scheda; }
    else if (a === 'evento') { this.selezione = v; this.mezzi.clear(); }
    else if (a === 'indirizzo' && c) { t.compila(c.id, 'indirizzo', +v); this.audio.suona('clic'); this.centraEvento(); }
    else if (a === 'tipo' && c) { t.compila(c.id, 'tipo', v); }
    else if (a === 'coscienza' && c) t.compila(c.id, 'coscienza', v);
    else if (a === 'respiro' && c) t.compila(c.id, 'respiro', v);
    else if (a === 'codice' && c) { t.compila(c.id, 'codice', v); this.audio.suona('clic'); }
    else if (a === 'mezzo') { if (this.mezzi.has(v)) this.mezzi.delete(v); else this.mezzi.add(v); }
    else if (a === 'invia' && c) {
      const err = t.invia(c.id, [...this.mezzi]);
      if (err) { this.messaggio = err; this.audio.suona('errore'); } else { this.mezzi.clear(); this.impara('invio'); }
    } else if (a === 'prot') { this.protScelto = v; this.protManuale = true; }
    else if (a === 'opzioni') this.opzioniAperte = !this.opzioniAperte;
    else if (a === 'nuovo') this.azioniGioco.nuovo();
    else if (a === 'continua') this.azioniGioco.continua();
    else if (a === 'menu') { this.opzioniAperte = false; this.ripresa = !t.s.finito && t.s.ora > 0; this.vai('menu'); this.scena.regia.torna(); }
    else if (a === 'qualita') { this.opz.qualita = v as Opzioni['qualita']; this.salvaOpz(); this.azioniGioco.qualita(); }
    else if (a === 'voce') { this.opz.voce = !this.opz.voce; this.audio.voce = this.opz.voce; if (!this.opz.voce) this.audio.zitto(); this.salvaOpz(); }
    else if (a === 'mouse') { this.opz.mouse = !this.opz.mouse; this.salvaOpz(); }
    else if (a === 'faro') { if (this.faro.stato === 'pausa') this.faro.riprendi(); else this.faro.nuovo(); }
    else if (a === 'tromba') this.faro.suona();
    this.premuto = false;
    this.disegna(true);
  }
  private salvaOpz() { scrivi('opzioni', this.opz); }
  private cursore(ev: Event) {
    const i = ev.target as HTMLInputElement;
    if (i.dataset.i === 'volume') { this.opz.volume = +i.value; this.audio.imposta(+i.value); }
    if (i.dataset.i === 'sensibilita') { this.opz.sensibilita = +i.value; this.scena.regia.sensibilita = +i.value; }
    this.salvaOpz();
  }

  private tastiera(ev: KeyboardEvent) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || (ev.target as HTMLElement).tagName === 'INPUT') return;
    const t = this.turno, k = ev.key.toLowerCase();
    if (k === 'escape') { this.indietro(); return; }
    if (this.posto === 'menu' || this.posto === 'rapporto' || this.opzioniAperte) return;
    if (this.posto === 'pc' && this.faro.stato === 'gioco') {
      if (k === 'arrowleft' || k === 'a') this.faro.gira(-0.22);
      if (k === 'arrowright' || k === 'd') this.faro.gira(0.22);
      if (k === ' ') { ev.preventDefault(); this.faro.suona(); }
    }
    if (/^[1-4]$/.test(k)) { const s = t.scelte()[+k - 1]; if (s) { t.scegli(s.id); this.impara('scelta'); } }
    else if (k === ' ' && t.s.parla > 0 && this.posto !== 'pc') { ev.preventDefault(); t.salta(); this.audio.zitto(); }
    else if (k === 'r') { const c = t.con('squilla')[0] ?? t.con('attesa')[0]; if (c) this.rispondi(c.id); }
    else if (k === 'h') t.attesa();
    else if (k === 's') this.posto === 'sala' ? this.apri('scheda') : this.vai('banco', 'scheda');
    else if (k === 'm') this.posto === 'sala' ? this.apri('mappa') : this.vai('banco', 'mappa');
    else if (k === 'p') this.posto === 'sala' ? this.apri('protocolli') : this.vai('banco', 'protocolli');
    else if (k === 'f3') { ev.preventDefault(); if (this.posto === 'sala') void this.scena.mostraTerza(); }
    else return;
    this.disegna(true);
  }

  private gestiFaro() {
    const z = this.el.campo;
    let giu = false;
    const punta = (ev: PointerEvent) => { const r = this.faro.tela.getBoundingClientRect(); this.faro.punta((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height); };
    z.addEventListener('pointerdown', (ev) => { if ((ev.target as HTMLElement).closest('button')) return; giu = true; punta(ev); });
    z.addEventListener('pointermove', (ev) => { if (giu || ev.pointerType === 'mouse') punta(ev); });
    addEventListener('pointerup', () => { giu = false; });
    addEventListener('pointercancel', () => { giu = false; });
  }

  // ---------------------------------------------------------------- mappa: trascina, pizzica, rotella
  private gestiMappa() {
    const c = this.mappaTela, dita = new Map<number, [number, number]>();
    let dist0 = 0, mosso = 0;
    const zoom = (f: number, x: number, y: number) => {
      const v = this.vm, k = Math.max(v.w / 900, Math.min(5, v.k * f)), q = k / v.k;
      v.x = x - (x - v.x) * q; v.y = y - (y - v.y) * q; v.k = k; v.mossa = true;
    };
    const loc = (ev: PointerEvent | WheelEvent): [number, number] => { const r = c.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    c.addEventListener('pointerdown', (ev) => { try { c.setPointerCapture(ev.pointerId); } catch { /* puntatore simulato */ } dita.set(ev.pointerId, loc(ev)); mosso = 0; dist0 = 0; });
    c.addEventListener('pointermove', (ev) => {
      const p = dita.get(ev.pointerId);
      if (!p) return;
      const n = loc(ev);
      if (dita.size === 1) { this.vm.x += n[0] - p[0]; this.vm.y += n[1] - p[1]; mosso += Math.abs(n[0] - p[0]) + Math.abs(n[1] - p[1]); if (mosso > 6) this.vm.mossa = true; }
      dita.set(ev.pointerId, n);
      if (dita.size === 2) { const [a, b] = [...dita.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (dist0) zoom(d / dist0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); dist0 = d; mosso = 99; }
    });
    const via = (ev: PointerEvent) => {
      if (dita.has(ev.pointerId) && mosso < 6 && ev.type === 'pointerup') { // tocco su un mezzo
        const n = loc(ev), v = this.vm, cor = this.corrente();
        const m = this.turno.s.mezzi.map((x) => ({ x, d: Math.hypot(x.pos[0] * v.k + v.x - n[0], x.pos[1] * v.k + v.y + (x.stato === 'libero' ? 18 : 0) - n[1]) })).sort((a, b) => a.d - b.d)[0];
        if (m.d < 30 && cor && !this.turno.puoPartire(m.x, cor)) { if (this.mezzi.has(m.x.id)) this.mezzi.delete(m.x.id); else this.mezzi.add(m.x.id); this.disegna(true); }
      }
      dita.delete(ev.pointerId); dist0 = 0;
    };
    c.addEventListener('pointerup', via); c.addEventListener('pointercancel', via);
    c.addEventListener('wheel', (ev) => { ev.preventDefault(); zoom(Math.exp(-ev.deltaY * 0.0016), ...loc(ev)); }, { passive: false });
  }
  private centraEvento() { this.vm.mossa = false; }

  private disegnaMappa(adesso: number) {
    const c = this.mappaTela, w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const r = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    if (!this.vm.mossa || Math.abs(this.vm.w - w) + Math.abs(this.vm.h - h) > 40) {
      const cor = this.corrente(), d = cor && (this.turno.destinazione(cor) ?? (cor.stato === 'attiva' ? this.turno.caso(cor.id).pos : null));
      let v = inquadra(w, h);
      if (d) { const m = Math.max(210, 0); v = inquadra(w, h, d[0] - m, d[1] - m * 0.75, d[0] + m, d[1] + m * 0.75); }
      Object.assign(this.vm, v, { w, h, mossa: false });
    }
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    disegnaMappa(g, w * r, h * r, this.turno, { v: { x: this.vm.x * r, y: this.vm.y * r, k: this.vm.k * r }, px: 14 * r, tempo: adesso, mezzi: this.mezzi, scelta: this.corrente()?.id });
  }

  // ---------------------------------------------------------------- disegno
  disegna(forza = false) {
    if (this.premuto && !forza) return; // non sostituire un pulsante sotto il dito
    const t = this.turno, sala = this.posto === 'sala', adesso = performance.now();
    this.el.hud.hidden = !(sala && this.scena.regia?.vista !== 'schermo') || this.opzioniAperte;
    this.el.banco.hidden = this.posto !== 'banco';
    this.el.pc.hidden = this.posto !== 'pc';
    this.el.menu.hidden = this.posto !== 'menu' || this.opzioniAperte;
    this.el.rapporto.hidden = this.posto !== 'rapporto' || this.opzioniAperte;
    this.el.opzioni.hidden = !this.opzioniAperte;
    if (this.posto === 'menu') this.menu();
    if (this.opzioniAperte) this.pannelloOpzioni();
    if (this.posto === 'rapporto') this.rapporto();
    const barra = (indietro: boolean) => `${indietro ? `<button class="icona" data-a="indietro" aria-label="Torna alla sala">${ICO.indietro}</button>` : ''}<div class="ora">${orario(t.s.ora)}</div>${this.linee()}
      <button class="icona" data-a="opzioni" aria-label="Opzioni">${ICO.opzioni}</button>`;
    if (!this.el.hud.hidden) {
      this.metti('hudBarra', barra(false));
      this.avvisi = this.avvisi.filter((a) => a.fine > adesso);
      this.metti('avvisi', this.avvisi.map((a) => `<div class="avviso ${a.tono}">${e(a.testo)}</div>`).join(''));
      this.el.hudTel.hidden = !t.attiva;
      if (t.attiva) this.metti('hudTel', this.telefonata(t.attiva, false));
      this.metti('rapidi', [['scheda', 'Scheda'], ['mappa', 'Mappa'], ['protocolli', 'Protocolli'], ['portatile', 'Portatile']].map(([k, n]) => `<button class="tasto" data-a="apri" data-v="${k}">${n}</button>`).join(''));
      const co = this.suggerimento();
      this.el.consiglio.hidden = !co || !!t.attiva;
      this.el.consiglio.textContent = co;
    }
    if (this.posto === 'banco') this.banco(barra(true));
    if (this.posto === 'pc') {
      this.metti('pcBarra', barra(true));
      const s = this.faro.stato;
      this.el.comandi.className = 'comandi' + (s === 'gioco' ? ' lato' : '');
      this.metti('comandi', s === 'gioco' ? `<button class="tasto" data-a="tromba" ${this.faro.tromba > 0 ? 'disabled' : ''}>Sirena${this.faro.tromba > 0 ? ' ' + Math.ceil(this.faro.tromba) : ''}</button>`
        : `<button class="tasto primo" data-a="faro">${{ titolo: 'Accendi il faro', pausa: 'Riprendi', fine: 'Un\'altra notte' }[s]}</button>`);
    }
  }

  /** Ogni fotogramma: solo ciò che si muove davvero. */
  anima(adesso: number) {
    if (this.posto === 'banco' && (this.largo || this.scheda === 'mappa') && !(this.largo && this.scheda === 'protocolli')) this.disegnaMappa(adesso);
  }

  private suggerimento(): string {
    const t = this.turno, tocca = matchMedia('(pointer: coarse)').matches;
    if (t.con('squilla').length && !this.fatte.has('risposta')) return 'Il centralino lampeggia: tocca la linea che squilla per rispondere.';
    if (t.con('persa').some((c) => !c.esito)) return 'Una linea è caduta. Toccala per richiamare: è la procedura.';
    if (!this.fatte.has('guarda')) return tocca ? 'Trascina per guardarti intorno. Tocca uno schermo per avvicinarti.' : 'Trascina col mouse per guardarti intorno. Clicca uno schermo per avvicinarti.';
    if (!this.fatte.has('pc') && t.s.ora > 900 && !t.con('squilla').length) return 'Tutto tranquillo. Sul portatile c\'è un gioco che ti aspetta.';
    return '';
  }

  private linee() {
    const nome = { squilla: 'Rispondi', attiva: 'In linea', attesa: 'In attesa', persa: 'Richiama' } as Record<string, string>;
    return `<div class="linee">${[1, 2, 3, 4].map((n) => {
      const c = this.turno.linea(n), s = c?.stato ?? '';
      return `<button class="linea ${s || 'libera'}" data-a="linea" data-v="${n}" aria-label="Linea ${n}${c ? ', ' + nome[s] : ', libera'}">${n}${c ? `<b>${nome[s]}</b>` : ''}</button>`;
    }).join('')}</div>`;
  }

  private telefonata(c: Chiamata, completa: boolean): string {
    const t = this.turno, k = t.caso(c.id);
    const testa = `<div class="testa"><div class="chi"><strong>${e(c.trasc.length > 2 ? k.chiamante : 'Linea ' + c.linea)}</strong><span>${k.numero}</span></div>
      <button class="tasto" data-a="attesa">Attesa</button><button class="tasto ${this.passa ? 'si' : ''}" data-a="passa">Passa</button><button class="tasto chiude" data-a="chiudi">Chiudi</button></div>`;
    if (this.passa) return testa + `<div class="passa"><p>Passa voce e scheda a un'altra centrale. La telefonata prosegue con loro.</p>${(['FFO', 'VVF', 'GM'] as Ente[]).map((x) => `<button class="tasto" data-a="trasferisci" data-v="${x}">${NOMI_ENTE[x]}</button>`).join('')}<button class="tasto" data-a="passa">Annulla</button></div>`;
    const righe = c.trasc.filter((r) => r.chi !== 'sis'), ch = righe.filter((r) => r.chi === 'ch').at(-1), op = righe.filter((r) => r.chi === 'op').at(-1);
    const corpo = `${completa ? `<div class="storia">${c.trasc.filter((r) => r !== ch).slice(-14).map((r) => `<p class="${r.chi}">${e(r.testo)}</p>`).join('')}</div>` : ''}
      <div class="voce">${!completa && op ? `<p class="mia">${e(op.testo)}</p>` : ''}<p>${e(ch?.testo ?? '')}</p></div>`;
    const sc = t.scelte();
    const sotto = t.s.parla > 0 ? '<button class="ascolta" data-a="salta">Tocca per proseguire</button>'
      : sc.length ? `<div class="scelte">${sc.map((b, i) => `<button class="scelta" data-a="scelta" data-v="${b.id}"><i>${i + 1}</i><span>${e(b.op)}</span></button>`).join('')}</div>`
        : `<p class="vuoto">${'arrivati' in c.flag ? 'I soccorritori sono sul posto. Puoi chiudere.' : c.mezzi.length ? 'Resta in linea fino all\'arrivo dei mezzi.' : k.genere === 'soccorso' ? 'Compila la scheda e invia i mezzi.' : 'Classifica la chiamata nella scheda, poi chiudi o passa la linea.'}</p>`;
    return testa + corpo + sotto;
  }

  private banco(barra: string) {
    const t = this.turno, c = this.corrente(), a = t.attiva;
    this.metti('bancoBarra', barra);
    this.el.corpo.classList.toggle('quiete', !a);
    const coda = t.con('squilla', 'persa', 'attesa');
    this.metti('bancoTel', a ? this.telefonata(a, true) : `<div class="vuoto"><h2>${t.con('squilla').length ? 'Chiamata in arrivo' : 'Nessuno in linea'}</h2>${coda.length ? `<div class="opz righe">${coda.map((x) => `<button class="tasto ${x.stato === 'squilla' ? 'primo' : ''}" data-a="linea" data-v="${x.linea}">Linea ${x.linea}: ${{ squilla: 'rispondi', persa: 'richiama', attesa: 'riprendi' }[x.stato as 'squilla']}</button>`).join('')}</div>` : '<p>Quando squilla, la linea lampeggia qui e in alto.</p>'}</div>`);
    // colonne: su schermi larghi scheda e mappa insieme, altrimenti una alla volta
    const L = this.largo, vista = this.scheda;
    this.el.c1.hidden = !L && vista !== 'scheda';
    this.el.c2.hidden = !L && vista === 'scheda';
    const tab = (v: Scheda[]) => v.map((k) => `<button class="${(L && k === 'mappa' ? vista !== 'protocolli' : vista === k) ? 'si' : ''}" data-a="tab" data-v="${k}">${{ scheda: 'Scheda', mappa: 'Mappa<span class="lungo"> e mezzi</span>', protocolli: 'Protocolli' }[k]}</button>`).join('');
    this.el.s1.hidden = L;
    this.metti('s1', tab(['scheda', 'mappa', 'protocolli']));
    this.metti('s2', tab(L ? ['mappa', 'protocolli'] : ['scheda', 'mappa', 'protocolli']));
    const prot = vista === 'protocolli';
    this.el.mappa.hidden = this.el.mezzi.hidden = this.el.invio.hidden = prot;
    this.el.pProt.hidden = !prot;
    if (!this.el.c1.hidden) this.metti('pScheda', c ? this.moduloScheda(c) : '<div class="vuoto"><h2>Nessun evento aperto</h2><p>La scheda si apre da sola quando rispondi.</p></div>');
    if (!this.el.c2.hidden && !prot) this.elencoMezzi(c);
    if (prot) this.metti('pProt', this.protocolli(c));
  }

  private eventi(c: Chiamata) {
    const ap = this.turno.aperti();
    if (ap.length < 2) return '';
    return `<div class="eventi">${ap.map((x) => `<button class="tasto ${x.id === c.id ? 'si' : ''}" data-a="evento" data-v="${x.id}" ${this.turno.attiva && x.id !== c.id ? 'disabled' : ''}><span class="punto ${x.scheda.codice}"></span>Linea ${x.linea}</button>`).join('')}</div>`;
  }

  private moduloScheda(c: Chiamata) {
    const t = this.turno, k = t.caso(c.id), s = c.scheda, sa = 'indirizzo' in c.flag;
    const opz = (a: string, v: string, n: string, si: boolean, cl = '') => `<button class="tasto ${cl} ${si ? 'si' : ''}" data-a="${a}" data-v="${v}" aria-pressed="${si}">${n}</button>`;
    const comune = [...t.citta.comuni].sort((p, q) => Math.hypot(p.pos[0] - k.pos[0], p.pos[1] - k.pos[1]) - Math.hypot(q.pos[0] - k.pos[0], q.pos[1] - k.pos[1]))[0].nome;
    const nc = comune === 'VALDORO' ? 'Valdoro' : comune;
    return `${this.eventi(c)}
      <div class="campo"><h3>Posizione</h3><p>${k.rete === 'fisso' ? `Telefono fisso, zona di ${nc}.` : `Telefono mobile: zona di ${nc}, precisione ${k.raggio} m.`}</p>
        <div class="opz righe">${sa ? k.indirizzi.map((x, i) => opz('indirizzo', String(i), e(x.t), s.indirizzo === i)).join('') : ''}${opz('indirizzo', '-1', 'Usa la posizione del telefono', s.indirizzo !== null && s.indirizzo < 0)}</div>
        ${sa ? '' : '<p style="margin-top:6px">Chiedi l\'indirizzo per cercarlo nello stradario.</p>'}</div>
      <div class="campo"><h3>Codice</h3><div class="codici">${(['bianco', 'verde', 'giallo', 'rosso'] as Codice[]).map((x) => opz('codice', x, x[0].toUpperCase() + x.slice(1), s.codice === x, x)).join('')}</div></div>
      <div class="campo"><h3>Tipo di evento</h3><div class="opz">${TIPI.map((x) => opz('tipo', x, x, s.tipo === x)).join('')}</div></div>
      <div class="campo"><h3>È cosciente?</h3><div class="opz">${COSCIENZA.map(([v, n]) => opz('coscienza', v, n, s.coscienza === v)).join('')}</div></div>
      <div class="campo"><h3>Come respira?</h3><div class="opz">${RESPIRO.map(([v, n]) => opz('respiro', v, n, s.respiro === v)).join('')}</div></div>
      <div class="campo"><h3>Manda la scheda anche a</h3><div class="opz">${(['VVF', 'FFO'] as Ente[]).map((x) => `<button class="tasto ${c.enti.includes(x) ? 'si' : ''}" data-a="inoltra" data-v="${x}" ${c.enti.includes(x) ? 'disabled' : ''}>${NOMI_ENTE[x]}${c.enti.includes(x) ? ': inviata' : ''}</button>`).join('')}</div></div>`;
  }

  private elencoMezzi(c: Chiamata | null) {
    const t = this.turno, tipo = t.citta.tipi_mezzo;
    const stato: Record<string, string> = { libero: 'in base', partenza: 'in partenza', viaggio: 'verso l\'evento', cerca: 'cerca il posto', posto: 'sul posto', trasporto: 'trasporta', ospedale: 'in ospedale', rientro: 'rientra' };
    const righe = t.s.mezzi.map((m: Mezzo) => ({ m, no: c ? t.puoPartire(m, c) : m.stato === 'libero' ? '' : 'impegnato', min: c ? t.stima(m, c) : null }))
      .sort((a, b) => Number(!!a.no) - Number(!!b.no) || (a.min ?? 99) - (b.min ?? 99) || a.m.id.localeCompare(b.m.id));
    this.metti('mezzi', (c ? this.eventi(c) : '') + righe.map(({ m, no, min }) => `<button class="mezzo ${this.mezzi.has(m.id) ? 'si' : ''}" data-a="mezzo" data-v="${m.id}" aria-pressed="${this.mezzi.has(m.id)}" ${no || !c ? 'disabled' : ''}>
      <i class="q"></i><strong>${m.id}</strong><span>${tipo[m.tipo].nome}${m.stato !== 'libero' ? ', ' + stato[m.stato] : no ? ', ' + no : ''}</span><em>${!no && min !== null ? Math.round(min) + ' min' : ''}</em></button>`).join(''));
    const n = this.mezzi.size;
    this.metti('invio', !c ? '<p>I mezzi si inviano quando c\'è un evento aperto.</p>'
      : this.messaggio ? `<p role="alert" style="color:#ffb3ac">${e(this.messaggio)}.</p><button class="tasto" data-a="tab" data-v="scheda">Apri la scheda</button>`
        : n ? `<button class="tasto primo" data-a="invia">Invia ${n === 1 ? [...this.mezzi][0] : n + ' mezzi'}${c.scheda.codice ? ` in codice ${c.scheda.codice}` : ''}</button>`
          : `<p>${c.mezzi.length ? 'Inviati: ' + c.mezzi.join(', ') + '.' : t.destinazione(c) ? 'Scegli i mezzi dall\'elenco o dalla mappa.' : 'Prima scegli la posizione nella scheda.'}</p>`);
  }

  private protocolli(c: Chiamata | null) {
    const p = this.protocolloAttuale(c);
    return `<div class="prot">${this.prot.map((x) => `<button class="tasto ${x.id === p.id ? 'si' : ''}" data-a="prot" data-v="${x.id}">${x.titolo}</button>`).join('')}</div>
      <article class="prot-testo"><h2>${p.titolo}</h2>${p.righe.map((r) => `<p>${e(r)}</p>`).join('')}</article>
      <section class="radio"><h3>Radio e registro</h3>${this.turno.s.log.slice(0, 14).map((l) => `<p><time>${orario(l.ora)}</time><span>${e(l.testo)}</span></p>`).join('')}</section>`;
  }
  protocolloAttuale(c = this.corrente()): Protocollo {
    if (!this.protManuale && c) {
      const s = c.scheda, id = s.coscienza === 'no' && s.respiro === 'assente' ? 'acc' : PROT_PER_TIPO[s.tipo];
      if (id) this.protScelto = id;
    }
    return this.prot.find((x) => x.id === this.protScelto)!;
  }

  progresso(f: number) { const b = this.radice.querySelector<HTMLElement>('.progresso i'); if (b) b.style.width = `${Math.round(f * 100)}%`; }
  errore(m: string) { this.metti('menu', `<div><h1>112<small>Turno di notte</small></h1><p class="nota">La sala non si è caricata: ${e(m)}</p><p class="nota">Controlla la connessione e ricarica la pagina.</p></div>`); }

  private menu() {
    const az = !this.caricato ? '<p class="nota">Preparo la sala operativa</p><div class="progresso"><i></i></div>'
      : `<div class="azioni">${this.ripresa ? `<button class="tasto primo" data-a="continua">Riprendi il turno, ${orario(this.turno.s.ora)}</button><button class="tasto" data-a="nuovo">Nuovo turno</button>` : '<button class="tasto primo" data-a="nuovo">Inizia il turno</button>'}<button class="tasto" data-a="opzioni">Opzioni</button></div>`;
    this.metti('menu', `<div><h1>112<small>Turno di notte</small></h1><p class="nota">Dalle 22 alle 6 rispondi tu. Ascolta, trova il posto, manda i mezzi giusti, resta in linea.</p>${az}<p class="nota">È un gioco, non formazione sanitaria. In un'emergenza vera chiama il 112.</p></div>`);
  }

  private pannelloOpzioni() {
    const o = this.opz, b = (v: string, n: string) => `<button class="tasto ${o.qualita === v ? 'si' : ''}" data-a="qualita" data-v="${v}">${n}</button>`;
    this.metti('opzioni', `<div class="foglio"><header><h2>Opzioni</h2><button class="icona" data-a="opzioni" aria-label="Chiudi le opzioni">${ICO.chiudi}</button></header>
      <div class="riga-op"><span>Grafica<small>In uso: ${this.scena.qualita}</small></span><div class="opz">${b('auto', 'Automatica')}${b('alta', 'Alta')}${b('leggera', 'Leggera')}</div></div>
      <div class="riga-op"><span>Volume</span><input type="range" min="0" max="1" step="0.05" value="${o.volume}" data-i="volume" aria-label="Volume"></div>
      <div class="riga-op"><span>Voci dei chiamanti<small>Usa la voce di sistema del dispositivo</small></span><button class="tasto ${o.voce ? 'si' : ''}" data-a="voce" aria-pressed="${o.voce}">${o.voce ? 'Accese' : 'Spente'}</button></div>
      <div class="riga-op"><span>Velocità dello sguardo</span><input type="range" min="0.4" max="2" step="0.1" value="${o.sensibilita}" data-i="sensibilita" aria-label="Velocità dello sguardo"></div>
      ${matchMedia('(pointer: fine)').matches ? `<div class="riga-op"><span>Mouse bloccato<small>Ti guardi intorno senza tenere premuto. Esc per uscire</small></span><button class="tasto ${o.mouse ? 'si' : ''}" data-a="mouse" aria-pressed="${o.mouse}">${o.mouse ? 'Sì' : 'No'}</button></div>
      <div class="riga-op"><span>Tastiera<small>R rispondi, H attesa, 1-4 scegli la frase, Spazio prosegui, S scheda, M mappa, P protocolli, Esc indietro</small></span></div>` : ''}
      ${this.posto !== 'menu' ? '<div class="riga-op"><span>Il turno si salva da solo.</span><button class="tasto" data-a="menu">Torna al menu</button></div>' : ''}</div>`);
  }

  private rapporto() {
    const t = this.turno, cs = t.s.chiamate, p = Math.round(cs.reduce((a, c) => a + (c.esito?.punti ?? 0), 0) / cs.length);
    const n = (l: string) => cs.filter((c) => c.esito?.livello === l).length;
    const ris = cs.filter((c) => c.esito?.risposta != null).map((c) => c.esito!.risposta!), med = ris.length ? Math.round(ris.reduce((a, b) => a + b, 0) / ris.length) : 0;
    const min = (s: number | null) => (s === null ? '—' : s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
    const voto = p >= 85 ? 'Una notte da manuale. Chi monta alle sei trova tutto in ordine, e là fuori c\'è gente che oggi si sveglia grazie a te.'
      : p >= 65 ? 'Una buona notte, con qualche sbavatura. Rileggi le schede in giallo: è lì che si impara.'
        : p >= 40 ? 'Notte difficile. Qualcosa è andato, qualcosa no. Il capoturno vuole riascoltare con te alcune telefonate.'
          : 'Troppe persone sono rimaste senza risposta. Si riparte dal riascolto, con calma, una telefonata alla volta.';
    this.metti('rapporto', `<div class="foglio"><header><h2>Rapporto di fine turno</h2><button class="tasto primo" data-a="nuovo">Nuovo turno</button></header>
      <div class="somma"><div><strong>${p}</strong><span>su 100</span></div><div><strong>${ris.length}/${cs.length}</strong><span>risposte</span></div><div><strong>${med} s</strong><span>attesa media</span></div><div><strong>${n('bene')} · ${n('parziale')} · ${n('male')}</strong><span>bene, in parte, male</span></div>${this.faro.record ? `<div><strong>${this.faro.record}</strong><span>record Guardafaro</span></div>` : ''}</div>
      <p class="voto">${voto}</p>
      ${cs.map((c) => { const k = t.caso(c.id), x = c.esito; if (!x) return ''; return `<details class="caso"><summary><span class="punto esito-${x.livello}"></span><time>${k.ora}</time><span>${e(k.titolo)}</span><span class="p">${x.punti}</span></summary>
        <div class="corpo-caso"><p>${e(x.testo)}</p>
        <p class="nota">Risposta ${min(x.risposta)}${k.genere === 'soccorso' ? `, invio ${min(x.invio)}, arrivo ${min(x.arrivo)}` : ''}</p>
        <table>${x.voci.map((v) => `<tr><td>${v.nome}</td><td>${v.punti}/${v.max}</td><td>${e(v.nota)}</td></tr>`).join('')}</table>
        ${x.errori.map((q) => `<p>${e(q)}</p>`).join('')}<p class="impara">${e(k.impara)}</p></div></details>`; }).join('')}
      <p class="nota" style="padding:18px 0">Casi, persone e luoghi sono inventati. È un gioco, non formazione sanitaria.</p></div>`);
  }
}
