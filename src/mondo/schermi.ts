import type { NomeSchermo, Scena } from './scena.ts';
import type { Turno } from '../gioco/turno.ts';
import { NOMI_ENTE, orario } from '../gioco/turno.ts';
import { disegnaMappa, inquadra } from '../ui/mappa.ts';

const DIM: Record<NomeSchermo, [number, number]> = {
  scheda: [960, 540], mappa: [960, 540], protocolli: [480, 680], portatile: [640, 360], videowall: [1536, 432], centralino: [498, 564], telefono: [300, 504],
};
const SU_MAPPA = 318; // dove finisce la carta e comincia l'elenco, sul secondo monitor
const CODICE: Record<string, string> = { rosso: '#f0473c', giallo: '#ffc21f', verde: '#2fd052', bianco: '#ffffff', '': '#c9d3dd' };
/** Com'era il lavoro prima che arrivassi: righe spente, per non scambiarle con le tue. */
const PRIMA: [string, string, number][] = [['Caduta in casa', 'verde', 31], ['Dolore al petto', 'giallo', 52], ['Trasferimento', 'bianco', 74], ['Incidente stradale', 'giallo', 97], ['Febbre alta', 'verde', 118], ['Malore', 'verde', 141], ['Difficoltà a respirare', 'giallo', 166], ['Trauma a una mano', 'verde', 188], ['Trasferimento', 'bianco', 203], ['Svenimento', 'giallo', 221], ['Caduta in casa', 'verde', 246]];
const STATO: Record<string, [string, string]> = { squilla: ['#ff9d1e', 'CHIAMATA 112'], attiva: ['#2bb765', 'IN LINEA'], attesa: ['#f2c230', 'IN ATTESA'], persa: ['#e2463b', 'PERSA'] };
const F = '"B612", sans-serif', M = '"B612 Mono", monospace';

/** Contenuto degli schermi visti nella sala: versioni leggere delle interfacce vere. */
export class Schermi {
  tele = {} as Record<NomeSchermo, HTMLCanvasElement>;
  private g = {} as Record<NomeSchermo, CanvasRenderingContext2D>;
  private prossimo = 0;
  private giro = 0;
  /** Evento su cui sta lavorando l'operatore. */
  evento = '';
  gioco: HTMLCanvasElement | null = null;
  protocollo = { titolo: 'Ogni chiamata', righe: [] as string[] };

  constructor() {
    for (const [k, [w, h]] of Object.entries(DIM) as [NomeSchermo, [number, number]][]) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      this.tele[k] = c;
      this.g[k] = c.getContext('2d', { alpha: false })!;
    }
  }

  aggiorna(t: Turno, scena: Scena, adesso: number, intervallo: number, tutti = false) {
    const linee = t.s.chiamate.map((c) => c.stato + c.linea).join();
    if (linee !== this.linee) { this.linee = linee; this.mostra('centralino', t, scena, adesso); } // il telefono non aspetta il suo turno
    if (!tutti && adesso < this.prossimo) return;
    this.prossimo = adesso + intervallo;
    const lista = Object.keys(DIM) as NomeSchermo[];
    // Uno o due schermi per volta, per non avere scatti sul telefono.
    const ora = tutti ? lista : [lista[this.giro++ % lista.length]];
    for (const n of ora) this.mostra(n, t, scena, adesso);
  }
  private linee = '';
  private mostra(n: NomeSchermo, t: Turno, scena: Scena, adesso: number) {
    this[n](this.g[n], ...DIM[n], t, adesso);
    const x = scena.schermi.get(n);
    if (x) x.needsUpdate = true;
  }

  /** Barra azzurra in alto, con l'ora, e strisce dei filtri: uguale sui due monitor. */
  private barra(g: CanvasRenderingContext2D, w: number, titolo: string, t: Turno) {
    const c = g.createLinearGradient(0, 0, 0, 38);
    c.addColorStop(0, '#5c9ade'); c.addColorStop(1, '#2f6db8');
    g.fillStyle = c; g.fillRect(0, 0, w, 38);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#ffffff'; g.font = `bold 19px ${F}`; g.fillText(titolo, 14, 20);
    g.textAlign = 'right'; g.font = `bold 24px ${F}`; g.fillText(orario(t.s.ora), w - 14, 20); g.textAlign = 'left';
  }
  private filtri(g: CanvasRenderingContext2D, x: number, y: number, w: number, titolo: string, voci: string[]) {
    g.fillStyle = '#22344a'; g.fillRect(x, y, w, 28);
    g.fillStyle = '#ffffff'; g.font = `bold 15px ${F}`; g.textAlign = 'left'; g.fillText(titolo, x + 12, y + 15);
    g.textAlign = 'center'; g.font = `14px ${F}`;
    voci.forEach((v, i) => {
      const a = x + w - (voci.length - i) * 104 - 8;
      g.beginPath(); g.roundRect(a, y + 4, 98, 20, 4); g.fillStyle = i ? '#e6edf5' : '#3f8fe8'; g.fill();
      g.fillStyle = i ? '#2a3b4d' : '#ffffff'; g.fillText(v, a + 49, y + 15);
    });
    g.textAlign = 'left';
  }
  /** Elenco delle missioni: una riga bianca per mezzo mandato, il codice colorato a sinistra, gli orari nelle caselle scure. Sotto, spente, quelle chiuse. */
  private missioni(g: CanvasRenderingContext2D, x: number, y: number, w: number, n: number, t: Turno) {
    const H = 34, righe: { cod: string; n: string; mezzo: string; ore: number[]; su: string; giu: string; spenta: boolean; mia: boolean }[] = [];
    const ordina = [...t.s.chiamate].filter((c) => c.n).sort((a, b) => b.n - a.n), vive = new Set(t.aperti().map((c) => c.id));
    for (const c of [...ordina.filter((c) => vive.has(c.id)), ...ordina.filter((c) => !vive.has(c.id))]) {
      const viva = vive.has(c.id), base = { cod: c.scheda.codice as string, n: String(c.n), ore: [c.tRisposta, c.tInvio, c.tArrivo], su: t.luogo(c).toUpperCase(), giu: c.scheda.tipo || 'da valutare', spenta: !viva, mia: c.id === this.evento };
      for (const m of c.mezzi.length ? c.mezzi : ['']) righe.push({ ...base, mezzo: m });
    }
    PRIMA.forEach(([tipo, cod, fa], i) => {
      const co = t.citta.comuni[(i * 5 + 2) % t.citta.comuni.length];
      righe.push({ cod, n: '·', mezzo: '', ore: [-fa * 60, -fa * 60 + 190 + i * 20, -fa * 60 + 840 + i * 70], su: co.nome.toUpperCase(), giu: tipo + ', turno prima', spenta: true, mia: false });
    });
    g.textBaseline = 'middle';
    righe.slice(0, n).forEach((r, i) => {
      const b = y + i * H, m = b + H / 2;
      g.fillStyle = r.mia ? '#cfe6ff' : r.spenta ? '#dde5ee' : i % 2 ? '#f1f6fc' : '#ffffff'; g.fillRect(x, b, w, H - 2);
      g.globalAlpha = r.spenta ? 0.62 : 1;
      g.fillStyle = CODICE[r.cod]; g.fillRect(x + 4, b + 4, 62, H - 10);
      g.fillStyle = r.cod === 'rosso' ? '#ffffff' : '#10202c'; g.textAlign = 'center'; g.font = `bold 17px ${F}`; g.fillText(r.n, x + 35, m);
      g.textAlign = 'left'; g.fillStyle = '#1b56a5'; g.font = `bold 16px ${F}`; g.fillText(r.mezzo || (r.spenta ? 'conclusa' : 'nessun mezzo'), x + 76, m, 104);
      r.ore.forEach((o, k) => {
        const a = x + 188 + k * 64, c = o !== 0 && o !== undefined && o > -1e5;
        g.beginPath(); g.roundRect(a, b + 5, 58, H - 12, 3); g.fillStyle = c ? '#14202b' : '#ffffff'; g.fill(); g.strokeStyle = '#9fb0c0'; g.lineWidth = 1; g.stroke();
        if (c) { g.fillStyle = '#ffffff'; g.font = `bold 15px ${M}`; g.textAlign = 'center'; g.fillText(orario(o), a + 29, m); g.textAlign = 'left'; }
      });
      g.fillStyle = '#10202c'; g.font = `bold 15px ${F}`; g.fillText(r.su, x + 390, b + 11, w - 398);
      g.fillStyle = '#4a5b6b'; g.font = `14px ${F}`; g.fillText(r.giu, x + 390, b + 25, w - 398);
      g.globalAlpha = 1;
    });
  }

  private scheda(g: CanvasRenderingContext2D, w: number, h: number, t: Turno) {
    const c = t.aperti().find((x) => x.id === this.evento) ?? t.attiva ?? t.aperti().at(-1), n = c ? 7 : 11;
    g.fillStyle = '#b9cfe6'; g.fillRect(0, 0, w, h);
    this.barra(g, w, 'GESTIONE EVENTI · NOTTE', t);
    g.fillStyle = '#e3edf8'; g.fillRect(0, 38, w, 46); // pulsantiera: solo colore, i comandi veri sono nel pannello
    ['#2f7fd6', '#e8912d', '#3aa85a', '#c9463f', '#7a5bc0', '#2f7fd6', '#8a97a5', '#e8912d', '#3aa85a'].forEach((k, i) => {
      const a = 22 + i * 62 + (i > 3 ? 26 : 0);
      g.fillStyle = k; g.beginPath(); g.roundRect(a, 45, 20, 20, 5); g.fill();
      g.fillStyle = '#8fa1b3'; g.fillRect(a - 6, 71, 32, 4);
    });
    const s = t.con('squilla').length, lib = t.s.mezzi.filter((m) => m.stato === 'libero').length;
    g.textAlign = 'right'; g.font = `bold 18px ${F}`; g.fillStyle = s ? '#c2410c' : '#2a3b4d'; g.fillText(`In coda ${s}    Mezzi liberi ${lib}/${t.s.mezzi.length}`, w - 16, 62); g.textAlign = 'left';
    this.filtri(g, 0, 84, w, 'Missioni in corso', ['In corso', 'Concluse', 'Tutte']);
    g.fillStyle = '#d3deea'; g.fillRect(0, 112, w, 22);
    g.fillStyle = '#4a5b6b'; g.font = `13px ${F}`;
    for (const [v, a] of [['Evento', 10], ['Mezzo', 82], ['Chiam.', 197], ['Invio', 264], ['Posto', 327], ['Luogo e tipo di evento', 396]] as const) g.fillText(v, a, 124);
    this.missioni(g, 6, 136, w - 12, n, t);
    if (c) { // l'evento aperto, in grande: si legge anche dalla sedia
      const y = 136 + n * 34 + 4, H = h - y;
      g.fillStyle = '#ffffff'; g.fillRect(0, y, w, H);
      g.fillStyle = CODICE[c.scheda.codice]; g.fillRect(0, y, 16, H); g.fillStyle = '#22344a'; g.fillRect(0, y, w, 3);
      const k = t.caso(c.id), i = c.scheda.indirizzo;
      g.fillStyle = '#10202c'; g.font = `bold 25px ${F}`; g.fillText(`${c.n ? 'EVENTO ' + c.n : 'LINEA ' + c.linea} · ${i === null ? 'posizione da verificare' : i < 0 ? 'posizione del telefono' : k.indirizzi[i].t}`, 32, y + 27, w - 48);
      g.fillStyle = '#3b4d5e'; g.font = `19px ${F}`;
      g.fillText([k.numero, c.scheda.tipo || 'tipo da scegliere', c.mezzi.join(', ') || 'nessun mezzo', c.enti.map((e) => NOMI_ENTE[e]).join(', ')].filter(Boolean).join('   ·   '), 32, y + 56, w - 48);
      c.trasc.slice(-3).forEach((r, q) => { g.fillStyle = r.chi === 'op' ? '#1b56a5' : '#22303a'; g.font = `18px ${F}`; g.fillText((r.chi === 'op' ? '› ' : '') + r.testo.slice(0, 96), 32, y + 84 + q * 24, w - 48); });
    }
  }

  private mappa(g: CanvasRenderingContext2D, w: number, h: number, t: Turno, a: number) {
    const menu = 148, mw = w - menu, mh = SU_MAPPA - 38;
    this.barra(g, w, 'CARTA DEI MEZZI', t);
    g.save(); g.translate(menu, 38);
    disegnaMappa(g, mw, mh, t, { v: inquadra(mw, mh, t.citta.vista), px: 15, tempo: a, veloce: true, chiara: true, scelta: this.evento });
    g.restore();
    g.fillStyle = '#1d2733'; g.fillRect(0, 38, menu, mh);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    ['Strade', 'Comuni', 'Ospedali', 'Mezzi', 'Eventi', 'Fiumi e laghi', 'Rilievo', 'Traffico'].forEach((v, i) => {
      const y = 60 + i * 33, si = i < 6;
      g.strokeStyle = '#8fa3b5'; g.lineWidth = 1.5; g.strokeRect(14, y - 7, 14, 14);
      if (si) { g.fillStyle = '#58a6ff'; g.fillRect(17, y - 4, 8, 8); }
      g.fillStyle = si ? '#e6eef6' : '#8fa3b5'; g.font = `16px ${F}`; g.fillText(v, 38, y + 1);
    });
    g.fillStyle = '#b9cfe6'; g.fillRect(0, SU_MAPPA, w, h - SU_MAPPA);
    this.filtri(g, 0, SU_MAPPA, w, 'Missioni in corso', ['In corso', 'Tutte']);
    this.missioni(g, 6, SU_MAPPA + 31, w - 12, 5, t);
    const l = t.s.log[0];
    g.fillStyle = '#e3edf8'; g.fillRect(0, h - 20, w, 20);
    if (l) { g.fillStyle = '#2a3b4d'; g.font = `15px ${F}`; g.fillText(`${orario(l.ora)}  ${l.testo}`, 12, h - 9, w - 24); }
  }

  /** Il foglio appeso al telaio: carta, non schermo. */
  private protocolli(g: CanvasRenderingContext2D, w: number, h: number) {
    g.fillStyle = '#f6f4ec'; g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#9c1b2c'; g.fillRect(0, 26, w, 84);
    g.fillStyle = '#ffffff'; g.font = `bold 20px ${F}`; g.fillText('PROTOCOLLO', 28, 50);
    g.font = `bold 30px ${F}`; g.fillText(this.protocollo.titolo, 28, 84, w - 56);
    let y = 146;
    g.font = `22px ${F}`;
    for (const r of this.protocollo.righe) {
      let riga = '', prima = true;
      const scrivi = () => { if (prima) { g.strokeStyle = '#9c1b2c'; g.lineWidth = 2; g.strokeRect(28, y - 8, 15, 15); } g.fillStyle = '#1f2830'; g.fillText(riga, 56, y); prima = false; y += 29; };
      for (const p of r.split(' ')) { if (g.measureText(riga + ' ' + p).width > w - 84) { scrivi(); riga = p; } else riga += (riga ? ' ' : '') + p; }
      scrivi(); y += 11;
      if (y > h - 40) break;
    }
  }

  private portatile(g: CanvasRenderingContext2D, w: number, h: number) {
    if (this.gioco) { g.drawImage(this.gioco, 0, 0, w, h); return; }
    g.fillStyle = '#0d1626'; g.fillRect(0, 0, w, h);
  }

  private videowall(g: CanvasRenderingContext2D, w: number, h: number, t: Turno, a: number) {
    const mw = 860;
    g.fillStyle = '#0c1519'; g.fillRect(0, 0, w, h);
    disegnaMappa(g, mw, h, t, { v: inquadra(mw, h, t.citta.vista), px: 13, tempo: a, veloce: true });
    g.fillStyle = '#132128'; g.fillRect(mw, 0, w - mw, h);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#f1f6f7'; g.font = `bold 128px ${F}`; g.fillText(orario(t.s.ora), mw + 40, 146);
    g.fillStyle = '#8fa3ad'; g.font = `22px ${F}`; g.fillText('CENTRALE OPERATIVA  112 · PIEMONTE ORIENTALE', mw + 44, 186);
    const n = (s: string) => String(s);
    const dati: [string, string, string][] = [
      ['In linea', n(String(t.con('attiva', 'attesa').length)), '#3ecf7c'], ['In coda', n(String(t.con('squilla').length)), t.con('squilla').length ? '#ffae3d' : '#8fa3ad'],
      ['Mezzi liberi', n(String(t.s.mezzi.filter((m) => m.stato === 'libero').length) + '/' + t.s.mezzi.length), '#7fd0ff'], ['Eventi aperti', n(String(t.aperti().length)), '#e6eef1']];
    dati.forEach(([k, v, c], i) => {
      const x = mw + 44 + (i % 2) * 310, y = 268 + Math.floor(i / 2) * 106;
      g.fillStyle = c; g.font = `bold 58px ${M}`; g.fillText(v, x, y);
      g.fillStyle = '#8fa3ad'; g.font = `20px ${F}`; g.fillText(k, x, y + 28);
    });
  }

  /** Schermo grande del telefono: quattro linee e quattro funzioni. Misure come LINEA e FUNZ in blender/apparecchi.py, 3000 punti al metro. */
  private centralino(g: CanvasRenderingContext2D, w: number, h: number, t: Turno) {
    g.fillStyle = '#0a1018'; g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#dbe6f0'; g.font = `bold 30px ${F}`; g.fillText('Linee 112', 18, 40);
    g.textAlign = 'right'; g.fillText(orario(t.s.ora), w - 18, 40);
    for (let n = 1; n <= 4; n++) {
      const c = t.s.chiamate.find((x) => x.linea === n && x.stato in STATO), y = 115.5 + (n - 1) * 82.5, [col, testo] = c ? STATO[c.stato] : ['#1a2735', 'libera'];
      g.fillStyle = col; g.beginPath(); g.roundRect(12, y - 37, w - 24, 74, 10); g.fill();
      g.fillStyle = c ? '#08121a' : '#7f94a8'; g.textAlign = 'left'; g.font = `bold 44px ${F}`; g.fillText(String(n), 32, y + 2);
      g.font = `bold ${c ? 31 : 27}px ${F}`; g.fillText(testo, 84, y + 2);
      if (c) { g.textAlign = 'right'; g.font = `24px ${M}`; g.fillText(t.caso(c.id).numero.slice(-7), w - 26, y + 2, 130); }
    }
    g.textAlign = 'center'; g.font = `bold 27px ${F}`;
    [['RISPONDI', '#1f7a48'], ['ATTESA', '#7c641a'], ['PASSA', '#24558c'], ['CHIUDI', '#8c2b25']].forEach(([v, col], i) => {
      const x = w / 2 + (i % 2 ? 1 : -1) * 122.25, y = 447 + Math.floor(i / 2) * 76.5;
      g.fillStyle = col; g.beginPath(); g.roundRect(x - 114, y - 34, 228, 68, 10); g.fill();
      g.fillStyle = '#ffffff'; g.fillText(v, x, y + 2);
    });
    g.textAlign = 'left';
  }

  /** Schermo piccolo: l'ora in grande e come va la notte. */
  private telefono(g: CanvasRenderingContext2D, w: number, h: number, t: Turno) {
    g.fillStyle = '#0a1018'; g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillStyle = '#f2f7fb'; g.font = `bold 78px ${F}`; g.fillText(orario(t.s.ora), w / 2, 66);
    const [col, testo] = t.attiva ? ['#2bb765', 'IN LINEA'] : t.con('squilla').length ? ['#ff9d1e', 'IN ARRIVO'] : ['#24558c', 'PRONTO'];
    g.fillStyle = col; g.beginPath(); g.roundRect(20, 122, w - 40, 56, 28); g.fill();
    g.fillStyle = '#ffffff'; g.font = `bold 28px ${F}`; g.fillText(testo, w / 2, 152);
    const righe: [string, string | number][] = [['In coda', t.con('squilla').length], ['In attesa', t.con('attesa').length], ['Eventi aperti', t.aperti().length], ['Mezzi liberi', t.s.mezzi.filter((m) => m.stato === 'libero').length]];
    righe.forEach(([k, v], i) => {
      const y = 232 + i * 68;
      g.fillStyle = '#1a2735'; g.fillRect(20, y + 32, w - 40, 2);
      g.textAlign = 'left'; g.fillStyle = '#9fb2c4'; g.font = `25px ${F}`; g.fillText(k, 22, y);
      g.textAlign = 'right'; g.fillStyle = '#f2f7fb'; g.font = `bold 36px ${F}`; g.fillText(String(v), w - 22, y);
    });
    g.textAlign = 'left';
  }
}
