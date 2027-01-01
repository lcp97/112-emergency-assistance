import type { Chiamata, Codice, Ente, Mezzo } from '../gioco/tipi.ts';
import { NOMI_ENTE, orario, secondi, type Segnale, type Turno } from '../gioco/turno.ts';
import { BISOGNI, PAUSE } from '../gioco/bisogni.ts';
import { INTENSITA, NOTTI, type Intensita } from '../gioco/notti.ts';
import { TU, chiamata, domande, type Domanda } from '../gioco/radio.ts';
import { pagella } from '../gioco/titoli.ts';
import { rumoriOra } from '../linea.ts';
import { VOCI_CARRIERA, chiudi, nuovaCarriera, riposa, type Carriera } from '../gioco/carriera.ts';
import { casa } from './casa.ts';
import { STORIE, storie } from '../gioco/storie.ts';
import voci from '../../data/voci_sala.json';
import { lunga, muovi, riquadro } from './manovra.ts';
import { Pause } from '../mondo/pause.ts';
import { Sipario } from './sipario.ts';
import { Palpebre, barre, barrette, riassunto } from './bisogni.ts';
import type { Audio112 } from '../audio.ts';
import type { Bersaglio, NomeSchermo, Qualita, Scena } from '../mondo/scena.ts';
import { scrivi } from '../salva.ts';
import { disegnaMappa, inquadra, type Targa } from './mappa.ts';
import { AIUTI, PRIMA_VOLTA, SPIEGA_CODICE } from './aiuti.ts';
import type { Guida } from './guida.ts';
import type { Faro } from './faro.ts';
import { ICO } from './icone.ts';

export interface Opzioni { qualita: Qualita | 'auto'; volume: number; voce: boolean; sensibilita: number; mouse: boolean; bisogni: boolean; quanto: Intensita }
export interface Protocollo { id: string; titolo: string; righe: string[] }
type Posto = 'menu' | 'sala' | 'banco' | 'pc' | 'rapporto';
type Scheda = 'scheda' | 'mappa' | 'protocolli';

const e = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const TIPI = ['Cardiaco', 'Respiratorio', 'Neurologico', 'Trauma', 'Incidente stradale', 'Intossicazione', 'Ostetrico', 'Violenza / sicurezza', 'Soccorso tecnico', 'Non emergenza'];
const COSCIENZA = [['si', 'Sì'], ['no', 'No'], ['ns', 'Non si sa']], RESPIRO = [['normale', 'Normale'], ['alterato', 'Alterato'], ['assente', 'Assente'], ['ns', 'Non si sa']];
const PROT_PER_TIPO: Record<string, string> = { Cardiaco: 'toracico', Respiratorio: 'vie', Neurologico: 'ictus', Trauma: 'trauma', 'Incidente stradale': 'trauma', Intossicazione: 'alcol', Ostetrico: 'parto', 'Violenza / sicurezza': 'muta', 'Non emergenza': 'impro' };

export class Interfaccia {
  posto: Posto = 'menu';
  scheda: Scheda = 'scheda';
  selezione = ''; // evento su cui si lavora
  mezzi = new Set<string>();
  opzioniAperte = false;
  aiutoAperto = false;
  /** Menu: scelta della notte. */
  scegliNotte = false;
  /** Equipaggio con cui si parla alla radio, e la sua ultima risposta. */
  radioCon = '';
  private radioDetto = '';
  private condiviso = '';
  /** A fine turno prima le storie, poi i numeri. */
  private storieLette = false;
  /** Notti collegate; null finché non si comincia. `finali` = seguiti già letti, come «caso:esito». */
  carriera: Carriera | null = null;
  finali = new Set<string>();
  private finaliNuovi = new Set<string>();
  private aCasa = false; private daCapo = false;
  /** Conferma in corso: chiudere la telefonata, richiamare o spostare un mezzo. */
  chiede: { t: 'chiudi' | 'sposta' } | { t: 'richiama'; mezzo: string } | null = null;
  /** Scelta aperta accanto a Invia. */
  cerca: '' | 'posizione' | 'codice' = '';
  /** In verticale la telefonata si riduce quando si lavora sotto. */
  telefonoAmpio = true;
  guida: Guida | null = null;
  guidaCapitolo = -1; // capitolo da riprendere, -1 nessuno
  guidaFatta = false;
  /** Pause caffè e bagno: la telecamera si alza e va da sola. */
  pause: Pause;
  private palpebre: Palpebre;
  sipario: Sipario;
  private mezziDi = '';
  private tuttiCampi = '';
  private targhe: Targa[] = [];
  private vistaMezzi = '';
  private russata = 0;
  private tuttiMezzi = false;
  passa = false;
  /** Con le cuffie si risponde premendo un tasto e restano libere tutte e due le mani; senza, si alza la cornetta. */
  cuffie = false;
  private el: Record<string, HTMLElement> = {};
  private html = new WeakMap<HTMLElement, string>();
  private premuto = false;
  private avvisi: { testo: string; tono: string; da: number; fine: number; id: number }[] = [];
  private nAvviso = 0;
  private protScelto = 'base';
  private protManuale = false;
  private fatte: Set<string>;
  private mappaTela!: HTMLCanvasElement;
  private vm = { x: 0, y: 0, k: 1, w: 0, h: 0, mossa: false };
  private messaggio = '';
  caricato = false;
  ripresa = false;
  oraSalvata = 0;
  turno: Turno;
  private scena: Scena;
  private audio: Audio112;
  private faro: Faro;
  opz: Opzioni;
  private prot: Protocollo[];
  private azioniGioco: { nuovo: (notte: string, quanto: Intensita) => void; continua: () => void; qualita: () => void; guida: (capitolo: number) => void; salva: () => void; /** comincia la prossima notte di carriera */ carriera: () => void; salvaCarriera: () => void };
  private radice: HTMLElement;

  constructor(radice: HTMLElement, d: { turno: Turno; scena: Scena; audio: Audio112; faro: Faro; opz: Opzioni; prot: Protocollo[]; fatte: string[]; azioni: Interfaccia['azioniGioco'] }) {
    this.radice = radice;
    this.turno = d.turno; this.scena = d.scena; this.audio = d.audio; this.faro = d.faro; this.opz = d.opz; this.prot = d.prot;
    this.azioniGioco = d.azioni;
    this.fatte = new Set(d.fatte);
    radice.innerHTML = `
      <div id="hud" hidden><header class="barra"></header><div class="bisogni" role="group" aria-label="Come stai"></div><div class="avvisi" role="status" aria-live="polite"></div>
        <div class="basso"><button class="chiama-radio" data-a="radio-apri" hidden></button><p class="consiglio" hidden></p><section class="telefonata" aria-label="Telefonata" hidden></section><nav class="rapidi" aria-label="Postazione"></nav></div></div>
      <div id="banco" hidden><header class="barra"></header><div class="corpo">
        <section class="telefonata" aria-label="Telefonata"></section>
        <section class="colonna c1" aria-label="Scheda evento"><nav class="schede"></nav><div class="contesto"></div><div class="pannello p-scheda"></div></section>
        <section class="colonna conmappa c2" aria-label="Mappa e mezzi"><nav class="schede"></nav><div class="contesto"></div><div class="mappa"><canvas></canvas></div><div class="mezzi"></div><div class="invio"></div><div class="pannello p-prot"></div></section>
      </div></div>
      <div id="pc" hidden><header class="barra"></header><div class="campo-gioco"></div></div>
      <section id="equipaggio" aria-label="Radio" hidden></section><div id="buio"></div><div id="menu" class="velo"></div><div id="aiuto" class="velo" hidden></div><div id="opzioni" class="velo" hidden></div><div id="rapporto" class="velo" hidden></div>
      <div id="caduto"><p>La grafica si è interrotta. Sto ripristinando la sala: la partita è salva.</p></div>`;
    const q = (s: string) => radice.querySelector<HTMLElement>(s)!;
    this.el = {
      hud: q('#hud'), hudBarra: q('#hud .barra'), avvisi: q('.avvisi'), bisogni: q('.bisogni'), buio: q('#buio'), consiglio: q('.consiglio'), chiamaRadio: q('.chiama-radio'), equipaggio: q('#equipaggio'), hudTel: q('#hud .telefonata'), rapidi: q('.rapidi'),
      banco: q('#banco'), bancoBarra: q('#banco .barra'), corpo: q('.corpo'), bancoTel: q('#banco .telefonata'), c1: q('.c1'), c2: q('.c2'), aiuto: q('#aiuto'), x1: q('.c1 .contesto'), x2: q('.c2 .contesto'), s1: q('.c1 .schede'), s2: q('.c2 .schede'),
      pScheda: q('.p-scheda'), mappa: q('.mappa'), mezzi: q('.mezzi'), invio: q('.invio'), pProt: q('.p-prot'),
      pc: q('#pc'), pcBarra: q('#pc .barra'), campo: q('.campo-gioco'), menu: q('#menu'), opzioni: q('#opzioni'), rapporto: q('#rapporto'),
    };
    this.pause = new Pause({
      scena: this.scena, audio: this.audio, buio: (k) => { this.el.buio.style.opacity = String(Math.min(1, k * 1.15)); },
      effetto: (p) => { this.turno.bisogni.soddisfa(p); this.avvisa(p.fatto, 'verde'); this.azioniGioco.salva(); },
      fine: () => { this.turno.bisogni.pausa = ''; this.disegna(true); },
    });
    this.palpebre = new Palpebre(radice);
    this.sipario = new Sipario(radice);
    this.palpebre.el.addEventListener('pointerdown', () => { if (this.turno.bisogni.dorme > 0) { this.audio.avvia(); this.turno.bisogni.scuoti(60, (x) => this.segnale(x)); } });
    this.mappaTela = q('.mappa canvas') as HTMLCanvasElement;
    this.el.campo.appendChild(this.faro.tela);
    const com = document.createElement('div');
    com.className = 'comandi';
    this.el.campo.appendChild(com);
    this.el.comandi = com;
    radice.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (b && this.guida?.blocca(b)) { ev.preventDefault(); this.audio.suona('clic'); return; }
      this.clic(ev);
    });
    const giu = () => { this.premuto = true; }, su = () => { setTimeout(() => { this.premuto = false; }, 0); };
    addEventListener('pointerdown', giu, true); addEventListener('pointerup', su, true); addEventListener('pointercancel', su, true);
    // Le manovre vanno a tempo: contano dal momento in cui il dito scende, non da quando si alza.
    radice.addEventListener('pointerdown', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-m]');
      if (!b) return;
      ev.preventDefault(); this.audio.avvia(); this.manovra(true);
    });
    for (const x of ['pointerup', 'pointercancel', 'blur']) addEventListener(x, () => this.turno.tieni(false));
    addEventListener('keyup', (ev) => { if (ev.key === ' ') this.turno.tieni(false); });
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
  get largo() { return innerWidth >= 1100; }
  /** Evento su cui lavorano scheda e mappa. */
  corrente(): Chiamata | null {
    const aperti = this.turno.aperti();
    return aperti.find((c) => c.id === this.selezione) ?? this.turno.attiva ?? aperti.at(-1) ?? null;
  }
  /** I mezzi scelti valgono per un solo evento: se l'evento cambia, la scelta si azzera. */
  private allinea() {
    const id = this.corrente()?.id ?? '';
    if (id === this.mezziDi) return;
    this.mezziDi = id; this.mezzi.clear(); this.cerca = ''; this.messaggio = '';
    if (this.chiede && this.chiede.t !== 'chiudi') this.chiede = null;
  }
  avvisa(testo: string, tono = '', sec = 6, tra = 0) {
    const da = performance.now() + tra * 1000;
    this.avvisi.push({ testo, tono, da, fine: da + sec * 1000, id: ++this.nAvviso });
    if (this.avvisi.length > 4) this.avvisi.shift();
  }
  private primaVolta(k: string) {
    if (this.guida || this.fatte.has('sugg-' + k)) return;
    this.impara('sugg-' + k);
    this.avvisa(PRIMA_VOLTA[k], 'nota', 9, 6);
  }
  /** La Notte guidata ha un turno tutto suo. */
  cambiaTurno(t: Turno) { this.pause.annulla(); this.turno = t; t.bisogni.attivi = this.opz.bisogni; t.ascolta = (s) => this.segnale(s); this.selezione = ''; this.passa = false; this.chiede = null; this.telefonoAmpio = true; this.avvisi = []; this.allinea(); this.audio.zitto(); this.radioCon = ''; this.radioDetto = ''; this.dettiSala.clear(); this.prossimaVoce = t.s.ora + 1500; }
  private impara(k: string) { if (!this.fatte.has(k)) { this.fatte.add(k); scrivi('fatte', [...this.fatte]); } }

  /** Un tocco sulla manovra in corso: colpo, spinta o inizio della pressione. */
  private manovra(giu: boolean) {
    const t = this.turno, m = t.manovra;
    if (!m) return;
    if (m.id === 'rcp' || m.id === 'colpi' || m.id === 'spinte') { t.batti(); this.audio.suona('spinta'); } else t.tieni(giu);
  }
  /** Si apre il turno: che aria tira stanotte. */
  apreNotte() { const n = this.turno.notte; this.sipario.apri('22:00', n.nome, n.sotto); this.audio.suona('sedia'); this.avvisa(n.inizio[Math.floor(Math.random() * n.inizio.length)], 'sala', 10, 3); }
  private dettiSala = new Set<string>(); private prossimaVoce = 1500;
  /** Quando nessuno chiama, in sala si parla. */
  private chiacchiera() {
    const t = this.turno;
    if (t.guidata || t.s.ora < this.prossimaVoce || this.posto !== 'sala' || this.pause.pausa || t.bisogni.dorme > 0 || t.attiva || t.con('squilla', 'attesa').length) return;
    this.prossimaVoce = t.s.ora + 3000 + Math.random() * 2400;
    const v = voci.chiacchiere.filter((x) => !this.dettiSala.has(x.testo) && (!x.dopo || t.s.ora >= secondi(x.dopo)));
    if (!v.length) return;
    const x = v[Math.floor(Math.random() * v.length)];
    this.dettiSala.add(x.testo);
    this.avvisa(x.testo, 'sala', 9);
    this.scena.colleghi.reagisce(['sinistra', 'destra', 'profilo'][Math.floor(Math.random() * 3)], 'ride', 1.2);
  }

  // ---------------------------------------------------------------- navigazione
  vai(p: Posto, sc?: Scheda) {
    if (p === this.posto && (!sc || sc === this.scheda)) return;
    const prima = this.posto;
    this.posto = p;
    if (sc) this.scheda = sc;
    this.chiede = null; this.cerca = '';
    if (prima === 'pc' && p !== 'pc') { this.faro.pausa(); this.faro.adatta(0, 0); }
    if (p === 'sala') { this.scena.regia.torna(); this.impara('guarda'); }
    this.disegna(true);
  }
  /** Avvicina la telecamera allo schermo e poi apre l'interfaccia a pieno schermo. */
  apri(s: NomeSchermo) {
    if (this.scena.vicino) this.scena.lontano();
    if (this.scena.regia.vista === 'schermo' || this.pause.pausa || this.turno.bisogni.dorme > 0) return;
    this.audio.suona('clic');
    const p: [Posto, Scheda?] = s === 'portatile' ? ['pc'] : ['banco', s === 'mappa' || s === 'videowall' ? 'mappa' : s === 'protocolli' ? 'protocolli' : 'scheda'];
    if (s === 'portatile') { this.impara('pc'); this.faro.riprendi(); }
    this.scena.zoom(s, () => this.vai(...p));
  }
  indietro() {
    if (this.aiutoAperto) { this.aiutoAperto = false; this.disegna(true); return; }
    if (this.radioCon) { this.radioCon = ''; this.disegna(true); return; }
    if (this.scegliNotte && this.posto === 'menu') { this.scegliNotte = false; this.disegna(true); return; }
    if (this.chiede || this.cerca) { this.chiede = null; this.cerca = ''; this.disegna(true); return; }
    if (this.opzioniAperte) { this.opzioniAperte = false; this.disegna(true); return; }
    if (this.passa) { this.passa = false; this.disegna(true); return; }
    if (this.pause.pausa) { this.pause.torna(); return; }
    if (this.posto === 'banco' || this.posto === 'pc') { this.audio.suona('clic'); this.vai('sala'); }
    else if (this.posto === 'sala' && this.scena.regia.vista !== 'libera') this.scena.regia.torna();
  }

  private get gesti() { return this.scena.gesti?.pronti ? this.scena.gesti : null; }
  private conCornetta = false;
  /** La mano fa quello che è appena successo: cornetta all'orecchio, o dito sul tasto se ci sono le cuffie. */
  private solleva(linea: number) {
    const g = this.gesti;
    if (!g || g.cornetta) return;
    if (this.cuffie && !this.conCornetta) g.preme(linea ? 'centralino_Linea' + linea : 'centralino_TastoRispondi');
    else g.alza();
    this.conCornetta = false;
  }
  private riaggancia(stato: string) {
    const g = this.gesti;
    if (!g) return;
    if (g.cornetta) g.posa(); else if (stato !== 'persa') g.preme(stato === 'attesa' ? 'centralino_TastoAttesa' : 'centralino_TastoChiudi');
    if (stato === 'chiusa') setTimeout(() => { if (!this.turno.attiva && !this.pause.pausa) g.annota(); }, 700);
  }

  segnale(s: Segnale) {
    const t = this.turno;
    if (s.t === 'squilla') { this.faro.pausa(); this.azioniGioco.salva(); }
    else if (s.t === 'battuta') {
      if (s.chi === 'op') this.gesti?.batti(1 + s.testo.length * 0.022);
      if (s.chi === 'ch') {
        this.gesti?.batti(0.5);
        this.audio.parla(s.testo, t.caso(s.id).voce);
        if (/\(Bip/.test(s.testo)) { this.audio.suona('bip'); if (/bip\.\)/.test(s.testo)) setTimeout(() => this.audio.suona('bip'), 420); }
      }
    } else if (s.t === 'stato') {
      const c = t.ch(s.id);
      if (c.stato === 'attiva') this.solleva(c.linea);
      else if (!t.attiva && (c.stato === 'chiusa' || c.stato === 'attesa' || c.stato === 'persa')) this.riaggancia(c.stato);
      if (c.stato === 'attiva') { this.selezione = c.id; this.protManuale = false; this.passa = false; this.chiede = null; this.telefonoAmpio = true; this.audio.suona('aggancia'); this.faro.pausa(); this.impara('risposta'); }
      if (c.stato === 'chiusa' || c.stato === 'attesa' || c.stato === 'persa') { this.audio.zitto(); this.passa = false; if (this.chiede?.t === 'chiudi') this.chiede = null; }
      if (c.stato === 'persa') this.primaVolta('persa');
      if (c.id === 'muta' && c.stato === 'attiva') this.primaVolta('passa');
      if (c.esito && c.stato === 'chiusa') {
        this.avvisa(`${t.nome(c)}, ${t.caso(c.id).titolo}: concluso.`, c.esito.livello === 'bene' ? 'verde' : c.esito.livello === 'parziale' ? 'giallo' : 'rosso');
        const k = t.caso(c.id).commenti;
        if (k && c.tRisposta && !t.guidata && Math.random() < 0.6) { this.avvisa(k[t.s.seme! % k.length], 'sala', 9, 2.4); this.scena.colleghi.reagisce('sinistra', 'ride', 2.6); }
      }
      this.azioniGioco.salva();
    } else if (s.t === 'radio') { this.avvisa(s.testo, s.tono); this.audio.suona('radio'); for (const c of t.daDecidere()) { const a = t.aspetta(c); if (a) this.primaVolta(a); } }
    else if (s.t === 'arrivo') this.audio.suona('arrivo');
    else if (s.t === 'sala') { this.avvisa(s.testo, s.tono === 'giallo' ? 'giallo' : 'sala', 8, 0.8); if (s.umore) this.scena.colleghi.reagisce(s.umore === 'scuote' ? 'caposala' : 'sinistra', s.umore, 0.6); }
    else if (s.t === 'equipaggio') { this.audio.suona('gracchia'); this.radioDetto = ''; this.primaVolta('radio'); }
    else if (s.t === 'bisogno') this.bisogno(s);
    else if (s.t === 'fine') {
      const m = Math.round(t.s.chiamate.reduce((a, c) => a + c.esito!.punti, 0) / t.s.chiamate.length);
      t.s.record = m;
      if (t.s.carriera && !t.s.carriera.chiuso && this.carriera) { t.s.carriera.chiuso = true; this.carriera = chiudi(this.carriera, t); }
      this.finaliNuovi.clear();
      for (const c of t.s.chiamate) { const k = `${c.id}:${c.esito!.livello}`; if (c.esito!.risposta !== null && !this.finali.has(k)) { this.finali.add(k); this.finaliNuovi.add(k); } }
      this.azioniGioco.salvaCarriera();
      this.azioniGioco.salva();
      this.audio.zitto();
      this.storieLette = false;
      this.congedo();
    }
  }

  /** Le sei: un'occhiata alle finestre, dove ormai è giorno, e poi il rapporto. */
  private congedo() {
    this.opzioniAperte = this.aiutoAperto = false; this.avvisi = [];
    if (this.scena.vicino) this.scena.lontano();
    this.pause.annulla(); this.turno.bisogni.pausa = '';
    this.vai('sala'); this.scena.regia.torna(); // anche a metà di uno zoom
    this.scena.allaFinestra();
    this.sipario.chiudi(orario(this.turno.s.ora), 'Arriva il cambio', 'Puoi alzarti.', () => this.vai('rapporto'));
  }

  /** Avvisi e conseguenze: sempre bonari, mai una penalità. */
  private bisogno(s: Extract<Segnale, { t: 'bisogno' }>) {
    const b = BISOGNI.find((x) => x.id === s.id)!, a = (v?: string[]) => v?.[Math.min(v.length, s.volta) - 1] ?? '';
    if (s.che === 'avviso' || s.che === 'allarme') { this.avvisa(b.testi[s.che], s.che === 'allarme' ? 'giallo' : 'nota', 8); return; }
    if (s.che === 'fine') { this.audio.suona('sobbalzo'); this.avvisa(b.pieno === 'dorme' && this.turno.bisogni.scorcia < 1 ? VOCI_CARRIERA.gomitata[s.volta % VOCI_CARRIERA.gomitata.length] : a(b.testi.fine)); this.disegna(true); return; }
    this.opzioniAperte = this.aiutoAperto = false;
    if (this.scena.vicino) this.scena.lontano();
    this.vai('sala');
    this.scena.regia.torna();
    if (b.pieno === 'dorme') {
      // la prima volta la mano cade sulla tazza
      if (s.volta === 1 && this.gesti && this.gesti.sorso > 0.1) setTimeout(() => { if (this.gesti?.rovescia()) this.versata('Ti sei addormentato e la mano è finita sulla tazza.'); }, 1600);
      this.disegna(true);
      return;
    }
    this.audio.suona('ops');
    this.avvisa(a(b.testi.pieno), 'giallo', 9);
    this.avvisa(b.testi.colleghi![(s.volta - 1) % b.testi.colleghi!.length], '', 9, 3.2);
    setTimeout(() => { if (this.posto === 'sala' && !this.pause.pausa) this.scena.scandalo(); }, 900);
    this.azioniGioco.salva();
  }
  /** Ci si alza solo se nessuno aspetta al telefono. */
  private vaiInPausa(id: string) {
    const t = this.turno, p = PAUSE.find((x) => x.id === id);
    if (!p || t.guidata || this.pause.pausa || this.posto !== 'sala' || this.scena.regia.vista !== 'libera') return;
    if (t.attiva || t.con('squilla', 'attesa').length) { this.avvisa(t.attiva ? 'Non ora: sei al telefono.' : 'Prima il telefono: c\'è qualcuno in linea.', 'giallo'); this.audio.suona('errore'); return; }
    if (this.pause.avvia(p)) t.bisogni.pausa = id;
  }

  private sorsi = 0; private fischi = 0; private barche = 0; private pagine = 0;
  /** Oggetti toccati nella sala. */
  tocco(b: Bersaglio | null) {
    if (!b || this.guida?.toccaSala(b)) return;
    if (b.tipo === 'pausa') { this.vaiInPausa(b.id); this.disegna(true); return; }
    const t = this.turno;
    if (b.tipo === 'schermo') this.apri(b.nome);
    else if (b.tipo === 'linea') this.linea(b.n);
    else if (b.tipo === 'telefono') { const c = t.con('squilla')[0] ?? t.con('attesa')[0]; if (c && !t.attiva) { this.conCornetta = true; this.rispondi(c.id); } else if (!t.attiva) this.avvisa('Nessuna chiamata in arrivo.'); }
    else if (b.tipo === 'tasto') {
      if (b.nome === 'Rispondi') { const c = t.con('squilla')[0] ?? t.con('attesa')[0]; if (c) this.rispondi(c.id); }
      else if (b.nome === 'Attesa') t.attesa();
      else if (b.nome === 'Chiudi') this.chiudi();
      else if (t.attiva) { this.passa = !this.passa; this.chiede = null; }
      this.audio.suona('clic');
    } else if (b.tipo === 'lampada') { const f = () => { this.audio.suona('clic'); this.scena.accendi(!this.scena.accesa); }; if (this.gesti) this.gesti.preme('lampada_Luce', 'l', { dopo: f, dove: this.scena.tastoLampada }); else f(); }
    else if (b.tipo === 'penna') this.gesti?.spingiPenna();
    else if (b.tipo === 'cuffie') { this.cuffie = !this.cuffie; if (this.gesti) this.gesti.cuffie(this.cuffie); else this.scena.cuffieVisibili(!this.cuffie); this.audio.suona('clic'); this.avvisa(this.cuffie ? 'Cuffie indossate: rispondi con un tasto e scrivi con due mani.' : 'Cuffie sul banco: rispondi con la cornetta.'); }
    else if (b.tipo === 'tazza') this.tazza();
    else if (b.tipo === 'fischietto') { const f = () => { this.audio.suona('fischio'); this.scena.colleghi.occhiate(); }; if (this.gesti) this.gesti.alViso('fischietto_Fischietto', 'r', f); else f(); this.avvisa(['Un fischio, una bandiera, una sola decisione. Poi si torna al telefono.', 'Mure a sinistra dà acqua a mure a dritta. Stanotte però dai la precedenza a chi chiama.', 'Il comitato di regata ti sente. Anche il collega là in fondo.'][this.fischi++ % 3]); }
    else if (b.tipo === 'barca') { this.audio.suona('clic'); this.avvisa(['In porto, stanotte: fuori piove e tu sei di turno.', 'Sopravvento si tiene discosto da sottovento. Il davanzale non fa ricorso.', 'Una vela così passa anche davanti al faro, sul portatile.'][this.barche++ % 3]); }
    else if (b.tipo === 'calendario') { this.audio.suona('clic'); this.scena.avvicina(); this.avvisa(['Il 27 è cerchiato: Regata del Cambio Turno, ad Arona.', 'Intelligenza a riva: regata differita. Il turno di notte, mai.'][this.pagine++ % 2]); }
    this.disegna(true);
  }

  /** Si beve, si rovescia se la mano è già occupata a fare altro o se si è troppo stanchi, si asciuga. */
  private tazza() {
    const t = this.turno, g = this.gesti;
    if (!g) { this.audio.suona('sorso'); return; }
    if (g.rovesciata) { if (g.asciuga()) this.avvisa('Due fazzoletti e il banco è salvo. Gli appunti si leggono ancora, più o meno.'); return; }
    const stanco = BISOGNI.some((b) => b.pieno === 'dorme' && t.bisogni.attivi && t.bisogni.livello(b.id) >= b.allarme);
    if (g.mani.r.occupata || (stanco && Math.random() < 0.4)) { if (g.rovescia()) this.versata(g.mani.r.occupata ? 'Una mano per due cose: la tazza è finita sugli appunti.' : 'Con gli occhi chiusi la tazza la trovi di striscio. Era quasi piena.'); return; }
    if (g.sorso <= 0.02) { this.avvisa('La tazza è vuota. Il prossimo caffè è alla macchinetta.'); return; }
    if (g.beve()) { t.bisogni.sorseggia(); this.avvisa(this.sorsi++ % 2 ? 'Bandiere sulla tazza: pennello 1, Primo Ripetitore, pennello 2. Si legge 112.' : ['Il caffè è ancora caldo.', 'Il caffè è tiepido.', 'Il caffè è freddo. Lo bevi lo stesso.'][Math.min(2, Math.floor(t.s.ora / 7200))]); }
  }
  private versata(testo: string) { this.avvisa(testo + ' Toccala per asciugare.', 'giallo', 8); this.scena.colleghi.reagisce('sinistra', 'ride', 0.8); }

  private linea(n: number) { const c = this.turno.linea(n) ?? (this.turno.attiva ? undefined : this.turno.con('squilla')[0]); /* col dito è facile prendere la riga accanto */ if (c && c.stato !== 'attiva') this.rispondi(c.id); else if (!c) this.audio.suona('clic'); }
  private rispondi(id: string) {
    if (this.turno.bisogni.dorme > 0) return;
    if (this.pause.pausa) { this.pause.torna(() => this.rispondi(id)); return; }
    const no = this.turno.rispondi(id); if (no) { this.avvisa(no + '.', 'giallo'); this.audio.suona('errore'); } else this.audio.suoneria(false); }
  /** Chiude; se manca qualcosa prima chiede conferma, senza dire che cosa sarebbe giusto. */
  private chiudi(sicuro = false) {
    const a = this.turno.attiva;
    if (!a) return;
    this.passa = false;
    if (!sicuro && this.turno.sospesi(a).length) { this.chiede = { t: 'chiudi' }; this.telefonoAmpio = true; return; }
    this.chiede = null;
    this.turno.chiudi(); this.audio.suona('aggancia');
  }
  private invia(sposta: boolean) {
    const t = this.turno, c = this.corrente();
    if (!c) return;
    if (!sposta && [...this.mezzi].some((x) => t.mezzo(x).evento)) { this.chiede = { t: 'sposta' }; return; }
    this.chiede = null;
    const r = t.invia(c.id, [...this.mezzi], sposta);
    if (r.errore) { this.messaggio = r.errore; this.audio.suona('errore'); return; }
    if (r.esclusi.length) this.avvisa(`${r.esclusi.join(', ')}: non è partito, ora è impegnato.`, 'giallo');
    this.mezzi.clear(); this.impara('invio');
  }
  /** Aggiunge o toglie un mezzo dalla scelta, da elenco o mappa. */
  private scegliMezzo(id: string) {
    const c = this.corrente(), m = this.turno.mezzo(id);
    if (!c) return;
    const no = this.turno.puoPartire(m, c, true);
    if (no) { this.avvisa(`${id}: ${m.evento ? this.statoMezzo(m) : no}.`); return; }
    this.chiede = null; this.messaggio = '';
    if (this.mezzi.has(id)) this.mezzi.delete(id); else { this.mezzi.add(id); if (m.evento) this.primaVolta('altroevento'); }
  }
  private vaiEvento(id: string) {
    const c = this.turno.ch(id);
    if (c.stato === 'squilla' || c.stato === 'persa') { this.rispondi(id); return; }
    const m = this.turno.aspetta(c);
    this.selezione = id; this.vm.mossa = false;
    if (this.posto === 'banco') this.scheda = 'mappa'; else this.vai('banco', 'mappa');
    this.allinea();
    if (m === 'indirizzo') this.cerca = 'posizione';
    this.telefonoAmpio = false;
  }

  // ---------------------------------------------------------------- azioni
  private clic(ev: Event) {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    this.audio.avvia();
    const a = b.dataset.a!, v = b.dataset.v ?? '', t = this.turno, c = this.corrente();
    this.messaggio = '';
    this.allinea();
    if (b.closest('.colonna') && !this.largo) this.telefonoAmpio = false;
    if (a === 'linea') this.linea(+v);
    else if (a === 'tutti-mezzi') this.tuttiMezzi = true;
    else if (a === 'scelta') { if (this.scheda === 'mappa') this.telefonoAmpio = false; t.scegli(v); this.impara('scelta'); }
    else if (a === 'salta') { t.salta(); this.audio.zitto(); }
    else if (a === 'attesa') t.attesa();
    else if (a === 'chiudi') this.chiudi();
    else if (a === 'chiudi-si') this.chiudi(true);
    else if (a === 'no') this.chiede = null;
    else if (a === 'tel') this.telefonoAmpio = true;
    else if (a === 'richiamach') this.rispondi(v);
    else if (a === 'richiama') this.chiede = { t: 'richiama', mezzo: v };
    else if (a === 'richiama-si') { this.chiede = null; t.richiama(v); }
    else if (a === 'cerca') this.cerca = this.cerca === v ? '' : v as 'posizione';
    else if (a === 'tutti') this.tuttiCampi = v;
    else if (a === 'radio') { if (v) this.vaiEvento(v); else if (this.posto === 'banco') this.scheda = 'protocolli'; } // sul portatile un tocco di striscio non deve portare via dal gioco
    else if (a === 'pausa') this.vaiInPausa(v);
    else if (a === 'pausa-fai') this.pause.tocca();
    else if (a === 'pausa-torna') this.pause.torna();
    else if (a === 'bisogni') { this.opz.bisogni = !this.opz.bisogni; t.bisogni.attivi = this.opz.bisogni; this.salvaOpz(); }
    else if (a === 'radio-apri') { this.radioCon = v || t.s.radio!.attesa?.mezzo || ''; this.radioDetto = ''; this.audio.suona('gracchia'); }
    else if (a === 'radio-chiudi') this.radioCon = '';
    else if (a === 'radio-di') { this.radioDetto = t.rispondiRadio(+v); this.audio.suona('radio'); }
    else if (a === 'radio-chiedi') { this.radioDetto = t.chiedi(this.radioCon, v as Domanda); this.audio.suona('radio'); }
    else if (a === 'condividi') void this.condividi();
    else if (a === 'aiuto') this.aiutoAperto = !this.aiutoAperto;
    else if (a === 'guida') this.azioniGioco.guida(+v);
    else if (a.startsWith('guida-')) this.guida?.comando(a);
    else if (a === 'passa') { this.passa = !this.passa; this.chiede = null; this.telefonoAmpio = true; }
    else if (a === 'trasferisci') { this.passa = false; t.trasferisci(v as Ente); }
    else if (a === 'inoltra' && c) t.inoltra(c.id, v as Ente);
    else if (a === 'apri') this.apri(v as NomeSchermo);
    else if (a === 'indietro') this.indietro();
    else if (a === 'tab') { this.scheda = v as Scheda; this.cerca = ''; this.chiede = null; }
    else if (a === 'evento') { this.selezione = v; this.vm.mossa = false; }
    else if (a === 'indirizzo' && c) { t.compila(c.id, 'indirizzo', +v); this.audio.suona('clic'); this.vm.mossa = false; if (this.cerca) this.cerca = c.scheda.codice ? '' : 'codice'; }
    else if (a === 'tipo' && c) { t.compila(c.id, 'tipo', v); }
    else if (a === 'coscienza' && c) t.compila(c.id, 'coscienza', v);
    else if (a === 'respiro' && c) t.compila(c.id, 'respiro', v);
    else if (a === 'codice' && c) { t.compila(c.id, 'codice', v); this.audio.suona('clic'); this.cerca = ''; }
    else if (a === 'mezzo') this.scegliMezzo(v);
    else if (a === 'invia' && c?.id === v) this.invia(false);
    else if (a === 'sposta-si' && c?.id === v) this.invia(true);
    else if (a === 'prot') { this.protScelto = v; this.protManuale = true; }
    else if (a === 'opzioni') this.opzioniAperte = !this.opzioniAperte;
    else if (a === 'nuovo') { this.scegliNotte = true; if (this.posto === 'rapporto') this.vai('menu'); }
    else if (a === 'storie') { this.storieLette = v === 'no'; this.disegna(true); this.el.rapporto.scrollTop = 0; }
    else if (a === 'carriera') { this.aCasa = true; this.daCapo = false; if (this.posto !== 'menu') this.vai('menu'); this.disegna(true); this.el.menu.scrollTop = 0; }
    else if (a === 'carriera-no') this.aCasa = false;
    else if (a === 'carriera-nuova') { this.carriera = nuovaCarriera(Math.floor(Math.random() * 1e6)); this.azioniGioco.salvaCarriera(); }
    else if (a === 'carriera-riposo' && this.carriera?.casa) { this.carriera = riposa(this.carriera, v); this.azioniGioco.salvaCarriera(); }
    else if (a === 'carriera-azzera') { if (v === 'si') { this.carriera = null; this.azioniGioco.salvaCarriera(); } this.daCapo = !v; }
    else if (a === 'carriera-notte' && this.carriera && !this.carriera.casa) { this.aCasa = false; this.condiviso = ''; this.azioniGioco.carriera(); }
    else if (a === 'notti-no') this.scegliNotte = false;
    else if (a === 'quanto') { this.opz.quanto = v as Intensita; this.salvaOpz(); }
    else if (a === 'notte') { this.scegliNotte = false; this.condiviso = ''; this.azioniGioco.nuovo(v, this.opz.quanto); }
    else if (a === 'continua') this.azioniGioco.continua();
    else if (a === 'menu') { this.opzioniAperte = false; this.pause.annulla(); t.bisogni.pausa = ''; if (!t.guidata) this.ripresa = !t.s.finito && t.s.ora > 0; this.vai('menu'); this.scena.regia.torna(); }
    else if (a === 'qualita') { this.opz.qualita = v as Opzioni['qualita']; this.salvaOpz(); this.azioniGioco.qualita(); }
    else if (a === 'voce') { this.opz.voce = !this.opz.voce; this.audio.voce = this.opz.voce; if (!this.opz.voce) this.audio.zitto(); this.salvaOpz(); }
    else if (a === 'mouse') { this.opz.mouse = !this.opz.mouse; this.salvaOpz(); }
    else if (a === 'faro') { if (this.faro.stato === 'pausa') this.faro.riprendi(); else this.faro.nuovo(); }
    else if (a === 'tromba') this.faro.suona();
    else if (a === 'richiamo') this.faro.regata.richiamo();
    else if (a === 'faro-torna') this.faro.torna();
    this.allinea();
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
    if (this.posto === 'menu' || this.posto === 'rapporto' || this.opzioniAperte || this.aiutoAperto || this.guida?.tastiFermi) return;
    if (t.bisogni.dorme > 0) { if (!ev.repeat) t.bisogni.scuoti(60, (x) => this.segnale(x)); return; }
    if (this.pause.pausa) { if (k === ' ' || k === 'enter') { ev.preventDefault(); this.pause.tocca(); } else if (k === 'r') { const c = t.con('squilla')[0]; if (c) this.rispondi(c.id); } this.disegna(true); return; }
    if (this.posto === 'pc' && this.faro.stato === 'gioco') {
      if (k === 'arrowleft' || k === 'a') this.faro.gira(-0.22);
      if (k === 'arrowright' || k === 'd') this.faro.gira(0.22);
      if (k === ' ') { ev.preventDefault(); this.faro.suona(); }
    }
    if (/^[1-4]$/.test(k)) { const s = t.scelte()[+k - 1]; if (s) { t.scegli(s.id); this.impara('scelta'); } }
    else if (k === ' ' && t.manovra && (lunga(t.manovra) || t.s.parla <= 0)) { ev.preventDefault(); if (!ev.repeat) this.manovra(true); return; }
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
    z.addEventListener('pointerdown', (ev) => { if ((ev.target as HTMLElement).closest('button')) return; giu = true; punta(ev); const r = this.faro.tela.getBoundingClientRect(); this.faro.tocca((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height); this.disegna(true); });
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
        const n = loc(ev), lontano = (r: Targa) => Math.hypot(Math.max(r.x - n[0], 0, n[0] - r.x - r.w), Math.max(r.y - n[1], 0, n[1] - r.y - r.h));
        // Prima ciò che sta davvero sotto il dito (in alto l'ultimo disegnato), poi la targhetta più vicina.
        const x = [...this.targhe].reverse().sort((p, q) => lontano(p) - lontano(q))[0];
        if (x && lontano(x) < 16 && !this.guida?.bloccaMappa(x)) {
          if (!this.largo) this.telefonoAmpio = false;
          if (x.tipo === 'evento') this.selezione = x.id; else this.scegliMezzo(x.id);
          this.allinea(); this.disegna(true);
        }
      }
      dita.delete(ev.pointerId); dist0 = 0;
    };
    c.addEventListener('pointerup', via); c.addEventListener('pointercancel', via);
    c.addEventListener('wheel', (ev) => { ev.preventDefault(); zoom(Math.exp(-ev.deltaY * 0.0016), ...loc(ev)); }, { passive: false });
  }

  private disegnaMappa(adesso: number) {
    const c = this.mappaTela, w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const r = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    if (!this.vm.mossa || Math.abs(this.vm.w - w) + Math.abs(this.vm.h - h) > 40) {
      const cor = this.corrente(), d = cor && (this.turno.destinazione(cor) ?? (cor.stato === 'attiva' ? this.turno.caso(cor.id).pos : null));
      let v = inquadra(w, h, this.turno.citta.vista);
      if (d) { const m = 110; v = inquadra(w, h, [d[0] - m, d[1] - m * 0.75, d[0] + m, d[1] + m * 0.75]); }
      Object.assign(this.vm, v, { w, h, mossa: false });
    }
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.targhe = disegnaMappa(g, w * r, h * r, this.turno, { v: { x: this.vm.x * r, y: this.vm.y * r, k: this.vm.k * r }, px: 14 * r, tempo: adesso, mezzi: this.mezzi, scelta: this.corrente()?.id }).map((x) => ({ ...x, x: x.x / r, y: x.y / r, w: x.w / r, h: x.h / r }));
  }

  // ---------------------------------------------------------------- disegno
  disegna(forza = false) {
    if (this.premuto && !forza) return; // non sostituire un pulsante sotto il dito
    this.allinea();
    const sopra = this.opzioniAperte || this.aiutoAperto;
    const t = this.turno, sala = this.posto === 'sala', adesso = performance.now();
    this.el.hud.hidden = !(sala && this.scena.regia?.vista !== 'schermo') || sopra || (t.s.finito && !t.guidata);
    this.el.banco.hidden = this.posto !== 'banco';
    this.el.pc.hidden = this.posto !== 'pc';
    this.el.menu.hidden = this.posto !== 'menu' || sopra;
    this.el.rapporto.hidden = this.posto !== 'rapporto' || sopra;
    this.el.opzioni.hidden = !this.opzioniAperte;
    this.el.aiuto.hidden = !this.aiutoAperto || this.opzioniAperte;
    if (this.aiutoAperto) this.pannelloAiuto();
    if (this.posto === 'menu') this.menu();
    if (this.opzioniAperte) this.pannelloOpzioni();
    if (this.posto === 'rapporto') this.rapporto();
    this.radioInSala();
    const barreSi = !t.guidata && this.opz.bisogni;
    const barra = (indietro: boolean) => `${indietro ? `<button class="icona" data-a="indietro" aria-label="Torna alla sala">${ICO.indietro}</button>` : ''}<div class="ora">${orario(t.s.ora)}${indietro && barreSi ? barrette(t.bisogni) : ''}</div>${this.linee()}${indietro ? this.striscia(adesso) : ''}
      <button class="icona" data-a="aiuto" aria-label="Aiuto su questa schermata">${ICO.aiuto}</button><button class="icona" data-a="opzioni" aria-label="Opzioni">${ICO.opzioni}</button>`;
    this.avvisi = this.avvisi.filter((a) => a.fine > adesso);
    if (!this.el.hud.hidden) {
      this.metti('hudBarra', barra(false));
      this.metti('avvisi', this.avvisi.filter((a) => a.da <= adesso).slice(-3).map((a) => `<div class="avviso ${a.tono}">${e(a.testo)}</div>`).join(''));
      this.el.hudTel.hidden = !t.attiva;
      if (t.attiva) this.metti('hudTel', this.telefonata(t.attiva, false));
const via = this.pause.pausa, sq = t.con('squilla')[0];
      this.el.bisogni.hidden = !barreSi || !!t.attiva;
      if (barreSi) this.metti('bisogni', barre(t.bisogni));
      if (via) this.metti('rapidi', this.pause.tornando ? '<p class="consiglio">Torni alla scrivania</p>' : sq ? `<button class="tasto primo" data-a="linea" data-v="${sq.linea}">Torna e rispondi</button>`
        : `${this.pause.invito ? `<button class="tasto primo" data-a="pausa-fai">${this.pause.invito}</button>` : ''}<button class="tasto" data-a="pausa-torna">Torna subito</button>`);
      else this.metti('rapidi', [['scheda', 'Scheda'], ['mappa', 'Mappa'], ['protocolli', 'Protocolli'], ['portatile', 'Portatile']].map(([k, n]) => `<button class="tasto" data-a="apri" data-v="${k}">${n}</button>`).join(''));
      const co = this.suggerimento();
      this.el.consiglio.hidden = !co || !!t.attiva || !!via;
      this.el.consiglio.textContent = co;
    }
    if (this.posto === 'banco') this.banco(barra(true));
    if (this.posto === 'pc') {
      this.faro.adatta(this.el.campo.clientWidth, this.el.campo.clientHeight);
      this.metti('pcBarra', barra(true));
      const s = this.faro.stato;
      this.el.comandi.className = 'comandi' + (s === 'gioco' ? ' lato' : '');
      const reg = this.faro.modo === 'regata';
      this.faro.segreta = !this.guida;
      if (this.guida && reg) this.faro.torna();
      this.metti('comandi', reg && s === 'gioco' ? `<button class="tasto" data-a="richiamo" ${this.faro.regata.aperta ? '' : 'disabled'}>Richiamo generale</button>`
        : s === 'gioco' ? `<button class="tasto" data-a="tromba" ${this.faro.tromba > 0 ? 'disabled' : ''}>Sirena${this.faro.tromba > 0 ? ' ' + Math.ceil(this.faro.tromba) : ''}</button>`
        : `<button class="tasto primo" data-a="faro">${{ titolo: 'Accendi il faro', pausa: 'Riprendi', fine: reg ? 'Un\'altra regata' : 'Un\'altra notte' }[s]}</button>${reg ? '<button class="tasto" data-a="faro-torna">Torna al faro</button>' : ''}`);
    }
  }

  /** Ogni fotogramma: solo ciò che si muove davvero. */
  anima(adesso: number, dt: number) {
    const t = this.turno, b = t.bisogni, sala = this.posto === 'sala' && !t.guidata, s = BISOGNI.find((x) => x.pieno === 'dorme')!, v = BISOGNI.find((x) => x.pieno === 'incidente')!;
    const oltre = (x: typeof s) => (sala && b.attivi ? Math.max(0, (b.livello(x.id) - x.avviso) / (1 - x.avviso)) : 0), dorme = sala && b.dorme > 0;
    this.palpebre.aggiorna(adesso, dt, this.pause.pausa || this.scena.regia?.movimentoRidotto ? 0 : oltre(s), dorme, !!t.attiva, !dorme ? '' : t.con('squilla').length ? 'Il telefono squilla. Tocca, svegliati!' : s.testi.pieno[0]);
    this.scena.stanco = dorme ? 1 : 0;
    this.scena.assonnato = this.pause.pausa || dorme ? 0 : oltre(s) * (t.attiva ? 0.5 : 1); // al telefono ci si concentra
    this.scena.fretta = oltre(v);
    if (dorme && adesso > this.russata) { this.russata = adesso + 3.4; this.audio.suona('russa'); }
    this.pause.aggiorna(dt);
    muovi(this.radice, t.manovra, !!this.scena.regia?.movimentoRidotto);
    if (dt > 0) this.chiacchiera();
    if (this.posto === 'banco' && (this.largo || this.scheda === 'mappa') && !(this.largo && this.scheda === 'protocolli')) this.disegnaMappa(adesso);
  }

  /** Il foglio della radio: chi chiama, che cosa chiede, che cosa rispondi. */
  private radioInSala() {
    const t = this.turno, a = t.s.radio!.attesa, via = this.posto === 'menu' || this.posto === 'rapporto' || this.opzioniAperte || this.aiutoAperto || !!this.guida;
    this.el.chiamaRadio.hidden = !a || !!this.radioCon || !!this.pause.pausa;
    if (a) this.metti('chiamaRadio', `${ICO.radio}<span><b>${a.mezzo}</b> chiama via radio</span>`);
    if (this.radioCon && !this.radioDetto && a?.mezzo !== this.radioCon && t.mezzo(this.radioCon).stato === 'libero') this.radioCon = '';
    this.el.equipaggio.hidden = !this.radioCon || via;
    if (!this.radioCon || via) return;
    const m = t.mezzo(this.radioCon), k = a?.mezzo === m.id && !this.radioDetto ? chiamata(a.id) : null, b = (az: string, v: string | number, n: string, i: number, cattiva = false) => `<button class="scelta ${cattiva ? 'cattiva' : ''}" data-a="${az}" data-v="${v}"><i>${i + 1}</i><span>${e(n)}${cattiva ? `<em>${t.bisogni.attivi ? 'Battuta: ti tiene sveglio' : 'Battuta'}</em>` : ''}</span></button>`;
    this.metti('equipaggio', `<header>${ICO.radio}<div><strong>${m.id}</strong><span>${this.statoMezzo(m)}</span></div><button class="icona" data-a="radio-chiudi" aria-label="Chiudi la radio">${ICO.chiudi}</button></header>
      <p class="detto">${e(k ? k.testo : this.radioDetto || 'In ascolto, centrale.')}</p><div class="scelte">${k ? k.risposte.map((r, i) => b('radio-di', i, r.op, i, r.sarcasmo)).join('') : domande(m, t.s.radio!).map((q, i) => b('radio-chiedi', q, TU[q].op, i)).join('')}</div>`);
  }

  /** Una riga sempre visibile fuori dalla sala: squilli, decisioni urgenti, ultimo messaggio radio. */
  private striscia(adesso: number) {
    const t = this.turno, riga = (tono: string, testo: string, id = '') => `<button class="striscia ${tono}" data-a="radio" data-v="${id}"><span>${e(testo)}</span></button>`;
    const vivi = this.avvisi.filter((a) => a.da <= adesso), rosso = vivi.filter((a) => a.tono === 'rosso').at(-1), d = t.daDecidere()[0];
    if (rosso) return riga('rosso', rosso.testo, d?.id);
    const s = t.con('squilla')[0];
    if (s) return riga('squillo', `Linea ${s.linea}: chiamata in arrivo. Tocca per rispondere.`, s.id);
    const r = t.s.radio!.attesa;
    if (r && !this.radioCon) return `<button class="striscia squillo" data-a="radio-apri" data-v="${r.mezzo}"><span>${e(`${r.mezzo} chiama via radio. Tocca per rispondere.`)}</span></button>`;
    const a = vivi.at(-1);
    if (a) return riga(a.tono, a.testo, d?.id);
    if (d) return riga('giallo', this.serve(d), d.id);
    const l = t.s.log[0];
    return riga('', l ? `Radio ${orario(l.ora)}: ${l.testo}` : '');
  }
  private serve(c: Chiamata) {
    return `${this.turno.nome(c)}: ${{ mezzi: 'nessun mezzo assegnato. Tocca per inviarlo.', trasporto: 'serve un\'ambulanza per il trasporto.', indirizzo: 'il mezzo non trova nessuno. Correggi la posizione.', '': '' }[this.turno.aspetta(c)]}`;
  }

  private suggerimento(): string {
    if (this.guida) return '';
    const d = this.turno.daDecidere()[0];
    if (d) return this.serve(d);
    const t = this.turno, tocca = matchMedia('(pointer: coarse)').matches;
    if (t.con('squilla').length && !this.fatte.has('risposta')) return 'Il centralino lampeggia: tocca la linea che squilla per rispondere.';
    if (t.con('persa').some((c) => !c.esito)) return 'Una linea è caduta. Toccala per richiamare: è la procedura.';
    if (!this.fatte.has('guarda')) return tocca ? 'Trascina per guardarti intorno. Tocca uno schermo per avvicinarti.' : 'Trascina col mouse per guardarti intorno. Clicca uno schermo per avvicinarti.';
    if (!this.fatte.has('pc') && t.s.ora > 900 && !t.con('squilla').length) return 'Tutto tranquillo. Sul portatile c\'è un gioco che ti aspetta.';
    return '';
  }

  private linee() {
    const nome = { squilla: 'Rispondi', attiva: 'In linea', attesa: 'In attesa', persa: 'Richiama' } as Record<string, string>;
    return `<div class="linee n${[1, 2, 3, 4].filter((n) => this.turno.linea(n)).length}">${[1, 2, 3, 4].map((n) => {
      const c = this.turno.linea(n), s = c?.stato ?? '';
      return `<button class="linea ${s || 'libera'}" data-a="linea" data-v="${n}" aria-label="Linea ${n}${c ? ', ' + nome[s] : ', libera'}">${n}${c ? `<b>${nome[s]}</b>` : ''}</button>`;
    }).join('')}</div>`;
  }

  private telefonata(c: Chiamata, completa: boolean): string {
    const t = this.turno, k = t.caso(c.id);
    const testa = `<div class="testa"><div class="chi"><strong>${e(c.trasc.length > 2 ? k.chiamante : 'Linea ' + c.linea)}</strong><span>${t.nome(c)}</span> <span>${k.numero}</span></div>
      <button class="tasto" data-a="attesa">Attesa</button><button class="tasto ${this.passa ? 'si' : ''}" data-a="passa">Passa</button><button class="tasto chiude" data-a="chiudi">Chiudi</button></div>`;
    if (this.chiede?.t === 'chiudi') return testa + `<div class="passa" role="alertdialog" aria-label="Conferma la chiusura"><p>Prima di chiudere: ${t.sospesi(c).join(', ')}.</p><button class="tasto primo" data-a="no">Resta in linea</button><button class="tasto chiude" data-a="chiudi-si">Chiudi comunque</button></div>`;
    if (this.passa) return testa + `<div class="passa"><p>Passa voce e scheda a un'altra centrale. La telefonata prosegue con loro.</p>${(['FFO', 'VVF', 'GM'] as Ente[]).map((x) => `<button class="tasto" data-a="trasferisci" data-v="${x}">${NOMI_ENTE[x]}</button>`).join('')}<button class="tasto" data-a="passa">Annulla</button></div>`;
    const righe = c.trasc.filter((r) => r.chi !== 'sis'), ch = righe.filter((r) => r.chi === 'ch').at(-1), op = righe.filter((r) => r.chi === 'op').at(-1);
    const fondo = t.guidata ? '' : rumoriOra(c.id, c.flag).map((r) => r.dice).filter(Boolean).join('; ');
    const corpo = `${completa ? `<div class="storia">${c.trasc.filter((r) => r !== ch).slice(-14).map((r) => `<p class="${r.chi}">${e(r.testo)}</p>`).join('')}</div>` : ''}
      <div class="voce">${!completa && op ? `<p class="mia">${e(op.testo)}</p>` : ''}<p>${e(ch?.testo ?? '')}</p>${fondo ? `<p class="fondo">In sottofondo: ${e(fondo)}.</p>` : ''}</div>`;
    const sc = t.scelte(), m = t.manovra, man = m && (lunga(m) || t.s.parla <= 0) ? riquadro(m) : '';
    if (m && lunga(m)) this.primaVolta('ritmo');
    if (sc.some((b) => b.sarcasmo)) this.primaVolta('sarcasmo');
    const sotto = man && !lunga(m!) ? '' : t.s.parla > 0 ? '<button class="ascolta" data-a="salta">Tocca per proseguire</button>'
      : sc.length ? `<div class="scelte">${sc.map((b, i) => `<button class="scelta ${b.sarcasmo ? 'cattiva' : ''}" data-a="scelta" data-v="${b.id}"><i>${i + 1}</i><span>${e(b.op)}${b.sarcasmo ? `<em>${t.bisogni.attivi ? 'Battuta: ti tiene sveglio' : 'Battuta'}</em>` : ''}</span></button>`).join('')}</div>`
        : `<p class="vuoto">${'arrivati' in c.flag ? 'I soccorritori sono sul posto. Puoi chiudere.' : c.mezzi.length ? 'Resta in linea fino all\'arrivo dei mezzi.' : k.genere === 'soccorso' ? 'Compila la scheda e invia i mezzi.' : 'Classifica la chiamata nella scheda, poi chiudi o passa la linea.'}</p>`;
    return testa + corpo + (completa && sc.length && t.s.parla <= 0 ? `<button class="tasto apritel" data-a="tel">Rispondi: ${sc.length} ${sc.length === 1 ? 'frase' : 'frasi'}</button>` : '') + man + sotto;
  }

  private banco(barra: string) {
    const t = this.turno, c = this.corrente(), a = t.attiva;
    this.metti('bancoBarra', barra);
    this.el.corpo.classList.toggle('quiete', !a);
    this.el.corpo.classList.toggle('stretto', !this.telefonoAmpio);
    const coda = t.con('squilla', 'persa', 'attesa'), chiuse = t.aperti().filter((x) => x.stato === 'chiusa');
    this.metti('bancoTel', a ? this.telefonata(a, true) : `<div class="vuoto"><h2>${t.con('squilla').length ? 'Chiamata in arrivo' : 'Nessuno in linea'}</h2>${coda.length ? `<div class="opz righe">${coda.map((x) => `<button class="tasto ${x.stato === 'squilla' ? 'primo' : ''}" data-a="linea" data-v="${x.linea}">Linea ${x.linea}: ${{ squilla: 'rispondi', persa: 'richiama', attesa: 'riprendi' }[x.stato as 'squilla']}</button>`).join('')}</div>` : chiuse.length ? '' : '<p>Quando squilla, la linea lampeggia qui e in alto.</p>'}${chiuse.length ? `<div class="opz righe chiuse">${chiuse.map((x) => `<button class="tasto" data-a="richiamach" data-v="${x.id}">Richiama ${e(t.caso(x.id).chiamante)}, evento ${x.n}</button>`).join('')}</div>` : ''}</div>`);
    // colonne: su schermi larghi scheda e mappa insieme, altrimenti una alla volta
    const L = this.largo, vista = this.scheda;
    this.el.c1.hidden = !L && vista !== 'scheda';
    this.el.c2.hidden = !L && vista === 'scheda';
    const tab = (v: Scheda[]) => v.map((k) => `<button class="${(L && k === 'mappa' ? vista !== 'protocolli' : vista === k) ? 'si' : ''}" data-a="tab" data-v="${k}">${{ scheda: 'Scheda', mappa: 'Mappa<span class="lungo"> e mezzi</span>', protocolli: 'Protocolli' }[k]}</button>`).join('');
    this.el.s1.hidden = L;
    this.metti('s1', tab(['scheda', 'mappa', 'protocolli']));
    this.metti('s2', tab(L ? ['mappa', 'protocolli'] : ['scheda', 'mappa', 'protocolli']));
    const prot = vista === 'protocolli', con = this.contesto(c, a);
    for (const [k, si] of [['x1', !this.el.c1.hidden], ['x2', !this.el.c2.hidden && !L && !prot]] as const) { this.el[k].hidden = !si || !con; if (si) this.metti(k, con); }
    this.el.mappa.hidden = this.el.mezzi.hidden = this.el.invio.hidden = prot;
    this.el.pProt.hidden = !prot;
    if (!this.el.c1.hidden) this.metti('pScheda', c ? this.moduloScheda(c) : '<div class="vuoto"><h2>Nessun evento aperto</h2><p>La scheda si apre da sola quando rispondi.</p></div>');
    if (!this.el.c2.hidden && !prot) this.elencoMezzi(c);
    if (prot) this.metti('pProt', this.protocolli(c));
  }

  /** Su quale evento si sta lavorando, e un avviso se al telefono ce n'è un altro. */
  private contesto(c: Chiamata | null, a: Chiamata | null) {
    if (!c) return '';
    const t = this.turno, ap = t.aperti(), nome = (x: Chiamata) => `<span class="punto ${x.scheda.codice}"></span><b>Evento ${x.n}</b>`;
    return (ap.length < 2 ? `<p class="solo">${nome(c)}<span>${t.luogo(c)}${c.scheda.tipo ? ', ' + c.scheda.tipo : ''}</span></p>`
      : `<div class="eventi">${ap.map((x) => `<button class="tasto ${x.id === c.id ? 'si' : ''}" data-a="evento" data-v="${x.id}" aria-pressed="${x.id === c.id}">${nome(x)}<span>${x === a ? 'al telefono' : t.aspetta(x) ? 'da decidere' : t.luogo(x)}</span></button>`).join('')}</div>`)
      + (a && a !== c ? `<p class="diverso">Stai lavorando sull'evento ${c.n}. Al telefono c'è l'evento ${a.n}.</p>` : '');
  }

  private statoMezzo(m: Mezzo): string {
    const ev = m.evento ? `evento ${this.turno.ch(m.evento).n}` : '', q = this.turno.mancano(m), tra = q === null ? '' : `, arriva tra ${Math.max(1, Math.round(q))} min`;
    return { libero: 'in base', partenza: `parte per l'${ev}${tra}`, viaggio: `va all'${ev}${tra}`, cerca: `cerca il posto, ${ev}`, posto: `sul posto, ${ev}`, trasporto: `trasporta il paziente, ${ev}`, ospedale: `in ospedale, ${ev}`, rientro: 'rientra, disponibile' }[m.stato];
  }
  /** Mezzi dell'evento con stato, minuti e richiamo. */
  private assegnati(c: Chiamata) {
    return this.turno.assegnati(c).map((m) => this.chiede?.t === 'richiama' && this.chiede.mezzo === m.id
      ? `<div class="mezzo qui conferma" role="alertdialog"><span>${m.id} lascia l'evento ${c.n} e torna in base?</span><button class="tasto primo" data-a="richiama-si" data-v="${m.id}">Sì, richiama</button><button class="tasto" data-a="no">No</button></div>`
      : `<div class="mezzo qui"><strong>${m.id}</strong><span>${this.statoMezzo(m)}</span>${['partenza', 'viaggio', 'cerca'].includes(m.stato) ? `<button class="tasto" data-a="richiama" data-v="${m.id}">Richiama</button>` : ''}${this.turno.guidata ? '' : `<button class="icona" data-a="radio-apri" data-v="${m.id}" aria-label="Parla via radio con ${m.id}">${ICO.radio}</button>`}</div>`).join('');
  }
  private posizioni(c: Chiamata) {
    const t = this.turno, i = c.scheda.indirizzo, b = (v: number, n: string) => `<button class="tasto ${i === v ? 'si' : ''}" data-a="indirizzo" data-v="${v}" aria-pressed="${i === v}" ${c.tArrivo ? 'disabled' : ''}>${n}</button>`;
    const sa = 'indirizzo' in c.flag;
    return `<div class="opz righe">${sa ? t.indirizzi(c).map((x) => b(x.i, e(x.t))).join('') : ''}${b(-1, 'Usa la posizione del telefono')}</div>${c.tArrivo ? '<p>I soccorritori sono sul posto: la posizione è confermata.</p>' : sa ? '' : '<p>Chiedi l\'indirizzo per cercarlo nello stradario.</p>'}`;
  }
  private codici(c: Chiamata, spiega: boolean) {
    const s = c.scheda.codice;
    return `<div class="codici ${spiega ? 'spiega' : ''}">${(['rosso', 'giallo', 'verde', 'bianco'] as Codice[]).map((x) => `<button class="tasto ${x} ${s === x ? 'si' : ''}" data-a="codice" data-v="${x}" aria-pressed="${s === x}"><b>${x[0].toUpperCase() + x.slice(1)}</b>${spiega ? `<span>${SPIEGA_CODICE[x]}</span>` : ''}</button>`).join('')}</div>${!spiega && s ? `<p>${SPIEGA_CODICE[s]}</p>` : ''}`;
  }

  private moduloScheda(c: Chiamata) {
    const t = this.turno, k = t.caso(c.id), s = c.scheda, nc = t.comune(k.pos);
    const opz = (a: string, v: string, n: string, si: boolean) => `<button class="tasto ${si ? 'si' : ''}" data-a="${a}" data-v="${v}" aria-pressed="${si}">${n}</button>`;
    const base = s.indirizzo !== null && s.codice && s.tipo, tutti = base || this.tuttiCampi === c.id || s.coscienza || s.respiro || c.enti.length, miei = this.assegnati(c);
    return `${c.stato === 'chiusa' ? `<div class="campo"><button class="tasto" data-a="richiamach" data-v="${c.id}">Richiama ${e(k.chiamante)}</button></div>` : ''}
      <div class="campo c-posizione"><h3>Posizione</h3><p>${k.rete === 'fisso' ? `Telefono fisso, zona di ${nc}.` : `Telefono mobile: zona di ${nc}, precisione ${k.raggio} m.`}</p>${this.posizioni(c)}</div>
      <div class="campo c-codice"><h3>Codice</h3>${this.codici(c, false)}</div>
      <div class="campo c-tipo"><h3>Tipo di evento</h3><div class="opz">${TIPI.map((x) => opz('tipo', x, x, s.tipo === x)).join('')}</div></div>
      ${tutti ? `<div class="campo c-coscienza"><h3>È cosciente?</h3><div class="opz">${COSCIENZA.map(([v, n]) => opz('coscienza', v, n, s.coscienza === v)).join('')}</div></div>
      <div class="campo c-respiro"><h3>Come respira?</h3><div class="opz">${RESPIRO.map(([v, n]) => opz('respiro', v, n, s.respiro === v)).join('')}</div></div>
      <div class="campo"><h3>Mezzi assegnati</h3>${miei || `<p>${c.mezzi.length ? 'Hanno finito: ' + c.mezzi.join(', ') + '.' : 'Nessuno. Si inviano da Mappa e mezzi.'}</p>`}</div>
      <div class="campo"><h3>Manda la scheda anche a</h3><div class="opz">${(['VVF', 'FFO'] as Ente[]).map((x) => `<button class="tasto ${c.enti.includes(x) ? 'si' : ''}" data-a="inoltra" data-v="${x}" ${c.enti.includes(x) ? 'disabled' : ''}>${NOMI_ENTE[x]}${c.enti.includes(x) ? ': inviata' : ''}</button>`).join('')}</div></div>`
    : `<button class="tasto altri" data-a="tutti" data-v="${c.id}">Mostra coscienza, respiro e altre centrali</button>`}`;
  }

  private elencoMezzi(c: Chiamata | null) {
    const t = this.turno, tipo = t.citta.tipi_mezzo;
    const vista = [c?.id, this.cerca, c?.mezzi.length].join(); // cambiato evento o scelta: l'elenco riparte dall'alto
    if (vista !== this.vistaMezzi) { this.vistaMezzi = vista; this.tuttiMezzi = false; this.el.mezzi.scrollTop = 0; }
    if (!c) {
      this.metti('mezzi', t.s.mezzi.map((m) => `<div class="mezzo qui"><strong>${m.id}</strong><span>${tipo[m.tipo].nome}, ${this.statoMezzo(m)}</span></div>`).join(''));
      this.metti('invio', '<p>I mezzi si inviano quando c\'è un evento aperto.</p>');
      return;
    }
    if (this.cerca) this.metti('mezzi', `<div class="campo c-${this.cerca}"><h3>${this.cerca === 'posizione' ? 'Posizione' : 'Codice'} dell'evento ${c.n}</h3>${this.cerca === 'posizione' ? this.posizioni(c) : this.codici(c, true)}</div>`);
    else {
      const righe = t.s.mezzi.filter((m) => m.evento !== c.id).map((m) => ({ m, no: t.puoPartire(m, c, true), min: t.stima(m, c) }))
        .sort((a, b) => Number(!!a.no) - Number(!!b.no) || Number(!!a.m.evento) - Number(!!b.m.evento) || (a.min ?? 99) - (b.min ?? 99) || a.m.id.localeCompare(b.m.id));
      const primi = righe.filter((x, i) => i < 5 || this.tuttiMezzi || this.mezzi.has(x.m.id)); // in ordine di arrivo
      const liberi = righe.some((x) => !x.no && !x.m.evento);
      this.metti('mezzi', (!this.fatte.has('invio') && !this.guida ? '<p class="guida-invio">Scegli posizione e codice, tocca un mezzo, poi premi Invia.</p>' : '') + this.assegnati(c)
        + (liberi ? '' : '<p class="guida-invio">Nessun mezzo libero: aspetta un rientro, o sposta un mezzo da un altro evento.</p>')
        + primi.map(({ m, no, min }) => `<button class="mezzo ${this.mezzi.has(m.id) ? 'si' : ''}" data-a="mezzo" data-v="${m.id}" aria-pressed="${this.mezzi.has(m.id)}" ${no ? 'disabled' : ''}>
      <i class="q"></i><strong>${m.id}</strong><span>${tipo[m.tipo].nome}${m.stato !== 'libero' ? ', ' + this.statoMezzo(m) : no ? ', ' + no : ''}</span><em>${!no && min !== null ? Math.max(1, Math.round(min)) + ' min' : ''}</em></button>`).join('')
        + (primi.length < righe.length ? `<button class="tasto altri" data-a="tutti-mezzi">Mostra altri ${righe.length - primi.length}</button>` : ''));
    }
    // Posizione e codice restano accanto a Invia e si cambiano lì.
    const s = c.scheda, i = s.indirizzo, dove = i === null ? 'manca' : i < 0 ? 'del telefono' : t.caso(c.id).indirizzi[i].t;
    const dato = (k: string, n: string, v: string, manca: boolean) => `<button class="tasto dato ${manca ? 'manca' : ''} ${this.cerca === k ? 'si' : ''}" data-a="cerca" data-v="${k}" aria-expanded="${this.cerca === k}"><span>${n}</span><b>${e(v)}</b></button>`;
    const chi = [...this.mezzi], elenco = chi.length < 3 ? chi.join(' e ') : `${chi.length} mezzi`, presi = chi.filter((x) => t.mezzo(x).evento);
    const manca = i === null ? 'posizione' : !s.codice ? 'codice' : '';
    const verso = `all'evento ${c.n}, ${t.luogo(c)}, codice ${s.codice}`;
    this.metti('invio', `<div class="dati">${dato('posizione', 'Posizione', dove, i === null)}${dato('codice', 'Codice', s.codice || 'manca', !s.codice)}</div>`
      + (this.messaggio ? `<p role="alert" class="errore">${e(this.messaggio)}.</p>` : '')
      + (this.chiede?.t === 'sposta' && presi.length ? `<div class="sposta" role="alertdialog"><p>${presi.map((x) => { const o = t.ch(t.mezzo(x).evento); return `${x} sta andando all'evento ${o.n}, ${t.luogo(o)}${o.mezzi.length === 1 ? ', che resterebbe senza mezzi' : ''}.`; }).join(' ')} Lo sposti ${verso}?</p><button class="tasto primo" data-a="sposta-si" data-v="${c.id}">Sì, sposta</button><button class="tasto" data-a="no">No</button></div>`
        : manca && !this.cerca ? `<button class="tasto primo" data-a="cerca" data-v="${manca}">${manca === 'posizione' ? 'Scegli la posizione' : 'Scegli il codice'}</button>`
          : chi.length ? `<button class="tasto primo" data-a="invia" data-v="${c.id}" ${manca ? 'disabled' : ''}>${presi.length ? 'Sposta' : 'Invia'} ${elenco}${manca ? '' : ' ' + verso}</button>`
            : `<p>${manca ? 'Poi scegli i mezzi.' : c.mezzi.length ? `Evento ${c.n}: ${c.mezzi.join(', ')}. Puoi aggiungere altri mezzi.` : 'Tocca un mezzo nell\'elenco o sulla mappa.'}</p>`));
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

  private pannelloAiuto() {
    const k = this.posto === 'banco' ? this.scheda : this.posto === 'pc' ? 'pc' : 'sala', q = [AIUTI[k], ...(this.turno.attiva ? [AIUTI.telefono] : [])];
    this.metti('aiuto', `<div class="foglio"><header><h2>${q[0].titolo}</h2><button class="icona" data-a="aiuto" aria-label="Chiudi l'aiuto">${ICO.chiudi}</button></header>${q.map((x, i) => `${i ? `<h3>${x.titolo}</h3>` : ''}<ul>${x.righe.map((r) => `<li>${r}</li>`).join('')}</ul>`).join('')}<button class="tasto primo" data-a="aiuto">Ho capito</button></div>`);
  }

  progresso(f: number) { const b = this.radice.querySelector<HTMLElement>('.progresso i'); if (b) b.style.width = `${Math.round(f * 100)}%`; }
  errore(m: string) { this.metti('menu', `<div><h1>112<small>Turno di notte</small></h1><p class="nota">La sala non si è caricata: ${e(m)}</p><p class="nota">Controlla la connessione e ricarica la pagina.</p></div>`); }

  /** Che notte ti tocca, e quanto si lavora. */
  private menuNotti() {
    const q = this.opz.quanto in INTENSITA ? this.opz.quanto : 'normale';
    this.metti('menu', `<div class="notti"><header><button class="icona" data-a="notti-no" aria-label="Torna al menu">${ICO.indietro}</button><h2>Che notte ti tocca?</h2></header>
      <div class="intensita" role="group" aria-label="Quanto si lavora">${(Object.keys(INTENSITA) as Intensita[]).map((k) => `<button class="tasto ${k === q ? 'si' : ''}" data-a="quanto" data-v="${k}" aria-pressed="${k === q}">${INTENSITA[k].nome}</button>`).join('')}<p>${INTENSITA[q].sotto}.</p></div>
      <button class="tasto primo" data-a="notte" data-v="sorpresa">Una a caso</button>
      <div class="elenco">${NOTTI.map((n) => `<button class="notte" data-a="notte" data-v="${n.id}"><b>${n.nome}</b><span>${n.sotto}</span></button>`).join('')}</div>${this.ripresa ? '<p class="nota">Una notte nuova cancella il turno lasciato a metà.</p>' : ''}</div>`);
  }
  private menu() {
    if (this.aCasa && this.caricato) { this.metti('menu', casa(this.carriera, ICO.indietro, this.daCapo, this.ripresa)); return; }
    if (this.scegliNotte && this.caricato) { this.menuNotti(); return; }
    const az = !this.caricato ? '<p class="nota">Preparo la sala operativa</p><div class="progresso"><i></i></div>'
      : (() => {
        const cap = this.guidaCapitolo, primoTurno = this.ripresa || this.guidaFatta;
        const g = `<button class="tasto ${primoTurno ? '' : 'primo'}" data-a="guida" data-v="${Math.max(0, cap)}">${cap > 0 ? `Notte guidata, capitolo ${cap + 1}` : 'Notte guidata'}</button>`;
        const n = this.ripresa ? `<button class="tasto primo" data-a="continua">Riprendi il turno, ${orario(this.oraSalvata)}</button><button class="tasto" data-a="nuovo">Nuovo turno</button>` : `<button class="tasto ${primoTurno ? 'primo' : ''}" data-a="nuovo">Inizia il turno</button>`;
        const car = `<button class="tasto" data-a="carriera">Carriera${this.carriera ? `, notte ${this.carriera.notti.length + (this.carriera.casa ? 0 : 1)}` : ''}</button>`;
        return `${primoTurno ? '' : '<p class="nota">Prima volta? La Notte guidata ti mostra le cose base in sei minuti, con una collega accanto.</p>'}<div class="azioni">${primoTurno ? n + car + g : g + n + car}<button class="tasto" data-a="opzioni">Opzioni</button></div>`;
      })();
    this.metti('menu', `<div><h1>112<small>Turno di notte</small></h1><p class="nota">Dalle 22 alle 6 rispondi tu. Ascolta, trova il posto, manda i mezzi giusti, resta in linea.</p>${az}<p class="nota">È un gioco, non formazione sanitaria. In un'emergenza vera chiama il 112.</p><p class="nota">Mappa: © collaboratori di OpenStreetMap, licenza ODbL.</p></div>`);
  }

  private pannelloOpzioni() {
    const o = this.opz, b = (v: string, n: string) => `<button class="tasto ${o.qualita === v ? 'si' : ''}" data-a="qualita" data-v="${v}">${n}</button>`;
    this.metti('opzioni', `<div class="foglio"><header><h2>Opzioni</h2><button class="icona" data-a="opzioni" aria-label="Chiudi le opzioni">${ICO.chiudi}</button></header>
      <div class="riga-op"><span>Grafica<small>In uso: ${this.scena.qualita}</small></span><div class="opz">${b('auto', 'Automatica')}${b('alta', 'Alta')}${b('leggera', 'Leggera')}</div></div>
      <div class="riga-op"><span>Volume</span><input type="range" min="0" max="1" step="0.05" value="${o.volume}" data-i="volume" aria-label="Volume"></div>
      <div class="riga-op"><span>Voci dei chiamanti<small>Usa la voce di sistema del dispositivo</small></span><button class="tasto ${o.voce ? 'si' : ''}" data-a="voce" aria-pressed="${o.voce}">${o.voce ? 'Accese' : 'Spente'}</button></div>
      <div class="riga-op"><span>Sonno e vescica<small>Due barre da tenere a bada nel turno</small></span><button class="tasto ${o.bisogni ? 'si' : ''}" data-a="bisogni" aria-pressed="${o.bisogni}">${o.bisogni ? 'Sì' : 'No'}</button></div>
      <div class="riga-op"><span>Velocità dello sguardo</span><input type="range" min="0.4" max="2" step="0.1" value="${o.sensibilita}" data-i="sensibilita" aria-label="Velocità dello sguardo"></div>
      ${matchMedia('(pointer: fine)').matches ? `<div class="riga-op"><span>Mouse bloccato<small>Ti guardi intorno senza tenere premuto. Esc per uscire</small></span><button class="tasto ${o.mouse ? 'si' : ''}" data-a="mouse" aria-pressed="${o.mouse}">${o.mouse ? 'Sì' : 'No'}</button></div>
      <div class="riga-op"><span>Tastiera<small>R rispondi, H attesa, 1-4 scegli la frase, Spazio prosegui, S scheda, M mappa, P protocolli, Esc indietro</small></span></div>` : ''}
      ${this.posto !== 'menu' ? '<div class="riga-op"><span>Il turno si salva da solo.</span><button class="tasto" data-a="menu">Torna al menu</button></div>' : ''}</div>`);
  }

  private async condividi() {
    const g = pagella(this.turno), testo = `Turno di notte al 112: «${g.primo.nome}». ${g.primo.testo} ${g.m.punti}/100. Fai di meglio:`, url = location.href.split(/[?#]/)[0];
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text: testo, url });
      else { await navigator.clipboard.writeText(`${testo} ${url}`); this.condiviso = 'Copiata: incollala dove vuoi'; }
    } catch (x) { if ((x as Error).name !== 'AbortError') this.condiviso = 'Non riesco a copiarla da qui'; }
    this.disegna(true);
  }

  private finale() {
    const CASI = Object.keys(STORIE).length - 1, ss = storie(this.turno), una = (s: (typeof ss)[number], i: number) => `<li class="destino" style="animation-delay:${Math.min(i, 7) * 0.45 + 0.4}s"><p class="chi"><b>${e(s.chi)}</b> <span>${s.ora}, ${e(s.titolo.toLowerCase())}</span></p>
      <p class="quando">${e(s.quando)}</p><p class="seguito">${e(s.testo)}</p>${s.parte ? `<p class="parte ${s.livello}"><b>La tua parte.</b> ${e(s.parte)}</p>` : ''}</li>`;
    const gravi = ss.filter((s) => s.grave), altri = ss.filter((s) => !s.grave);
    this.metti('rapporto', `<div class="foglio finale"><header><h2>Com'è andata a finire</h2><button class="tasto primo" data-a="storie" data-v="no">Vedi il rapporto</button></header>
      <p class="voto">Di solito, dopo che hai riattaccato, non lo sai più. Stavolta sì. <span class="finali">Finali scoperti: ${this.finali.size} su ${CASI * 3}${this.finaliNuovi.size ? `, ${this.finaliNuovi.size} stanotte` : ''}.</span></p>
      ${gravi.length ? `<ol>${gravi.map(una).join('')}</ol>` : ''}
      ${altri.length ? `<details><summary>E gli altri che hanno chiamato (${altri.length})</summary><ol>${altri.map(una).join('')}</ol></details>` : ''}
      <button class="tasto primo fondo" data-a="storie" data-v="no">Vedi il rapporto</button></div>`);
  }
  private rapporto() {
    if (this.guida) { this.metti('rapporto', this.guida.rapporto()); return; }
    if (!this.storieLette) { this.finale(); return; }
    const t = this.turno, cs = t.s.chiamate, p = Math.round(cs.reduce((a, c) => a + (c.esito?.punti ?? 0), 0) / cs.length);
    const n = (l: string) => cs.filter((c) => c.esito?.livello === l).length;
    const ris = cs.filter((c) => c.esito?.risposta != null).map((c) => c.esito!.risposta!), med = ris.length ? Math.round(ris.reduce((a, b) => a + b, 0) / ris.length) : 0;
    const min = (s: number | null) => (s === null ? '—' : s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
    const voto = p >= 85 ? 'Una notte da manuale. Chi monta alle sei trova tutto in ordine, e là fuori c\'è gente che oggi si sveglia grazie a te.'
      : p >= 65 ? 'Una buona notte, con qualche sbavatura. Rileggi le schede in giallo: è lì che si impara.'
        : p >= 40 ? 'Notte difficile. Qualcosa è andato, qualcosa no. Il capoturno vuole riascoltare con te alcune telefonate.'
          : 'Troppe persone sono rimaste senza risposta. Si riparte dal riascolto, con calma, una telefonata alla volta.';
    const g = pagella(t), k = t.s.stat!, fuori = [riassunto(t.bisogni), k.sarcasmi && `${k.sarcasmi} ${k.sarcasmi === 1 ? 'battuta' : 'battute'}`].filter(Boolean).join(', ');
    this.metti('rapporto', `<div class="foglio"><section class="pagella"><p>${e(t.notte.nome)}. Il tuo titolo di stanotte:</p><h2>${e(g.primo.nome)}</h2><p>${e(g.primo.testo)}</p>
      ${g.altri.length ? `<ul>${g.altri.map((x) => `<li><b>${e(x.nome)}</b> ${e(x.testo)}</li>`).join('')}</ul>` : ''}<p class="marta">${e(g.marta)}</p><button class="tasto" data-a="condividi">${this.condiviso || 'Manda la pagella agli amici'}</button></section>
      <header><h2>Rapporto di fine turno</h2><span class="tasti"><button class="tasto" data-a="storie">Com'è andata a finire</button>${t.s.carriera ? '<button class="tasto primo" data-a="carriera">Vai a casa</button>' : '<button class="tasto primo" data-a="nuovo">Nuovo turno</button>'}</span></header>
      <div class="somma"><div><strong>${p}</strong><span>su 100</span></div><div><strong>${ris.length}/${cs.length}</strong><span>risposte</span></div><div><strong>${med} s</strong><span>attesa media</span></div><div><strong>${n('bene')} · ${n('parziale')} · ${n('male')}</strong><span>bene, in parte, male</span></div>${this.faro.record ? `<div><strong>${this.faro.record}</strong><span>record Guardafaro</span></div>` : ''}</div>
      <p class="voto">${voto}</p>${fuori ? `<p class="nota">Fuori verbale: ${fuori}.</p>` : ''}${p >= 95 ? '<p class="giuria">Comunicato del comitato delle proteste: nessuna protesta, nessuna penalità. La classifica della notte è confermata.</p>' : ''}
      ${cs.map((c) => { const k = t.caso(c.id), x = c.esito; if (!x) return ''; return `<details class="caso"><summary><span class="punto esito-${x.livello}"></span><time>${k.ora}</time><span>${c.n ? `<b>Evento ${c.n}</b> ` : ''}${e(k.titolo)}</span><span class="p">${x.punti}</span></summary>
        <div class="corpo-caso"><p>${e(x.testo)}</p>
        <p class="nota">Risposta ${min(x.risposta)}${k.genere === 'soccorso' ? `, invio ${min(x.invio)}, arrivo ${min(x.arrivo)}` : ''}</p>
        ${c.mezzi.length || c.scheda.codice ? `<p class="nota">${[c.scheda.codice && `Codice ${c.scheda.codice}`, c.mezzi.length && `mezzi: ${c.mezzi.join(', ')}`].filter(Boolean).join(', ')}</p>` : ''}<table>${x.voci.map((v) => `<tr><td>${v.nome}</td><td>${v.punti}/${v.max}</td><td>${e(v.nota)}</td></tr>`).join('')}</table>
        ${x.errori.map((q) => `<p>${e(q)}</p>`).join('')}<p class="impara">${e(k.impara)}</p></div></details>`; }).join('')}
      <p class="nota" style="padding:18px 0">Casi, persone, numeri di telefono e posizione dei mezzi sono inventati. Vie e città sono vere: dati © collaboratori di OpenStreetMap, licenza ODbL. È un gioco, non formazione sanitaria.</p></div>`);
  }
}
