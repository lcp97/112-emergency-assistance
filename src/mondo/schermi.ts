import type { NomeSchermo, Scena } from './scena.ts';
import type { Turno } from '../gioco/turno.ts';
import { NOMI_ENTE, orario } from '../gioco/turno.ts';
import { COLORE, disegnaMappa, inquadra } from '../ui/mappa.ts';

const DIM: Record<NomeSchermo, [number, number]> = {
  scheda: [960, 540], mappa: [960, 540], protocolli: [960, 540], portatile: [640, 360], videowall: [1536, 432], centralino: [512, 84], telefono: [256, 112],
};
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
    if (!tutti && adesso < this.prossimo) return;
    this.prossimo = adesso + intervallo;
    const lista = Object.keys(DIM) as NomeSchermo[];
    // Uno o due schermi per volta, per non avere scatti sul telefono.
    const ora = tutti ? lista : [lista[this.giro++ % lista.length]];
    for (const n of ora) {
      this[n](this.g[n], ...DIM[n], t, adesso);
      const x = scena.schermi.get(n);
      if (x) x.needsUpdate = true;
    }
  }

  private base(g: CanvasRenderingContext2D, w: number, h: number, titolo: string, t: Turno) {
    g.fillStyle = '#101b20'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b2c34'; g.fillRect(0, 0, w, 40);
    g.fillStyle = '#dfe8eb'; g.font = `bold 20px ${F}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(titolo, 16, 21);
    g.textAlign = 'right'; g.font = `20px ${F}`; g.fillText(orario(t.s.ora), w - 16, 21); g.textAlign = 'left';
  }

  private scheda(g: CanvasRenderingContext2D, w: number, h: number, t: Turno) {
    const c = t.aperti().find((x) => x.id === this.evento) ?? t.attiva ?? t.aperti().at(-1);
    this.base(g, w, h, c ? `EVENTO ${c.n} · ${t.luogo(c).toUpperCase()}` : 'SCHEDA EVENTO', t);
    if (!c) {
      g.fillStyle = '#6f858f'; g.font = `24px ${F}`; g.fillText('In attesa di chiamate', 28, 100);
      return;
    }
    const k = t.caso(c.id), i = c.scheda.indirizzo;
    g.fillStyle = COLORE[c.scheda.codice]; g.fillRect(0, 40, 10, h);
    const righe: [string, string][] = [['Numero', k.numero], ['Posizione', i === null ? 'da verificare' : i < 0 ? 'posizione del telefono' : k.indirizzi[i].t], ['Evento', c.scheda.tipo || '—'],
      ['Coscienza', c.scheda.coscienza || '—'], ['Respiro', c.scheda.respiro || '—'], ['Codice', (c.scheda.codice || '—').toUpperCase()], ['Mezzi', c.mezzi.join(', ') || '—'], ['Per conoscenza', c.enti.map((e) => NOMI_ENTE[e]).join(', ') || '—']];
    righe.forEach(([a, b], n) => {
      const y = 78 + n * 36;
      g.fillStyle = '#7d929b'; g.font = `18px ${F}`; g.fillText(a, 32, y);
      g.fillStyle = a === 'Codice' && c.scheda.codice ? COLORE[c.scheda.codice] : '#e6eef1'; g.font = `bold 20px ${F}`; g.fillText(b.slice(0, 58), 200, y);
    });
    g.fillStyle = '#16252c'; g.fillRect(24, 372, w - 48, h - 388);
    g.font = `18px ${F}`;
    c.trasc.slice(-4).forEach((r, n) => { g.fillStyle = r.chi === 'op' ? '#8fd3ff' : '#d5dee1'; g.fillText(r.testo.slice(0, 92), 40, 396 + n * 35); });
  }

  private mappa(g: CanvasRenderingContext2D, w: number, h: number, t: Turno, a: number) {
    disegnaMappa(g, w, h, t, { v: inquadra(w, h, t.citta.vista), px: 15, tempo: a, veloce: true, scelta: this.evento });
  }

  private protocolli(g: CanvasRenderingContext2D, w: number, h: number, t: Turno) {
    this.base(g, w, h, 'PROTOCOLLI · ' + this.protocollo.titolo.toUpperCase(), t);
    this.protocollo.righe.slice(0, 9).forEach((r, i) => { g.fillStyle = '#d5dee1'; g.font = `20px ${F}`; g.fillText(r.slice(0, 84), 28, 84 + i * 36); });
    g.fillStyle = '#16252c'; g.fillRect(0, h - 104, w, 104);
    t.s.log.slice(0, 3).forEach((l, i) => {
      g.fillStyle = '#7d929b'; g.font = `17px ${F}`; g.fillText(orario(l.ora), 20, h - 82 + i * 30);
      g.fillStyle = '#c6d3d8'; g.font = `17px ${F}`; g.fillText(l.testo.slice(0, 92), 88, h - 82 + i * 30);
    });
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

  private centralino(g: CanvasRenderingContext2D, w: number, h: number, t: Turno) {
    g.fillStyle = '#0a1c14'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7dffb8'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `bold 34px ${M}`;
    const s = t.con('squilla')[0], c = t.attiva;
    g.fillText(c ? `L${c.linea} ${t.caso(c.id).numero}` : s ? `L${s.linea} CHIAMATA 112` : 'PRONTO', 16, h / 2 + 2);
    g.textAlign = 'right'; g.font = `30px ${F}`; g.fillText(orario(t.s.ora), w - 14, h / 2 + 2); g.textAlign = 'left';
  }

  private telefono(g: CanvasRenderingContext2D, w: number, h: number, t: Turno) {
    g.fillStyle = '#b9c7b0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1c261c'; g.textBaseline = 'middle'; g.font = `bold 40px ${F}`; g.fillText(orario(t.s.ora), 18, 40);
    g.font = `22px ${F}`; g.fillText(t.attiva ? 'In linea' : t.con('squilla').length ? 'In arrivo' : 'Interno 4', 18, 84);
  }
}
