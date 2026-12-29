/**
 * REGATA: la modalità nascosta di Guardafaro. Sei il comitato di regata: guardi la linea di partenza e segnali chi parte in anticipo.
 * Procedura dalla regola 26 (avviso, preparatorio, ultimo minuto, partenza), richiami dalla 29: bandiera X per chi è oltre la linea,
 * Primo Ripetitore per il richiamo generale. I cinque minuti durano quindici secondi.
 */
import { bandiera, type Bandiera } from '../mondo/vela.ts';

export interface Vela { n: number; x: number; anticipo: number; v: number; fase: number; col: string; segnata: boolean; giusta: boolean | null }
const COL = ['#ff5fa2', '#ffb347', '#8fd0ff', '#ff8f7a', '#b9f0a6', '#e3b8ff', '#ffe36b'];
const W = 640, H = 360, LINEA = 132, GRANDE = 1.55, VIA = 15, TEMPO = 9;
/** Istanti dei segnali: a 5, 4 e 1 minuto dalla partenza, poi il via. */
const SEGNALI = [0, 3, 12, VIA];

export class Regata {
  t = 0;
  prova = 0;
  punti = 0;
  vite = 3;
  generale = false;
  vele: Vela[] = [];
  esito = '';
  private chiusa = 0;
  private dati = 0;
  suono: (n: 'bip' | 'due' | 'lungo' | 'preso' | 'urto') => void = () => {};
  finita: () => void = () => {};
  private caso: () => number;

  constructor(caso: () => number = Math.random) { this.caso = caso; }

  nuova() { this.prova = 0; this.punti = 0; this.vite = 3; this.prepara(); }

  private prepara() {
    this.prova++;
    this.t = 0; this.dati = 0; this.chiusa = 0; this.esito = ''; this.generale = false;
    const n = Math.min(7, 4 + Math.floor(this.prova / 2)), folla = this.prova > 2 && this.caso() < 0.28;
    const anticipi = folla ? n - 1 : [0, 1, 1, 2][Math.floor(this.caso() * 4)], minimo = Math.max(6, 11 - this.prova);
    const ordine = Array.from({ length: n }, (_, i) => i).sort(() => this.caso() - 0.5);
    const numeri = Array.from({ length: 9 }, (_, i) => i + 1).sort(() => this.caso() - 0.5);
    this.vele = Array.from({ length: n }, (_, i) => ({
      n: numeri[i], x: 120 + ((i + 0.5) * 430) / n, v: 15 + this.caso() * 5, fase: this.caso() * 6, col: COL[i], segnata: false, giusta: null,
      anticipo: ordine[i] < anticipi ? minimo + this.caso() * 7 : -(minimo + this.caso() * 14),
    }));
  }

  get partita() { return this.t >= VIA; }
  get inAnticipo() { return this.vele.filter((v) => v.anticipo > 0); }
  /** Oltre metà della flotta in anticipo: non si riconoscono una per una, serve il richiamo generale. */
  get daGenerale() { return this.inAnticipo.length > this.vele.length / 2; }
  get aperta() { return this.partita && !this.chiusa; }

  /** Dove sta la prua: tutte di bolina con mure a dritta (vento dall'alto), verso l'alto a sinistra. */
  prua(v: Vela): [number, number] {
    const q = this.t - VIA, onda = Math.sin(this.t * 0.9 + v.fase) * 9 * Math.min(1, Math.max(0, -q - 7) / 2);
    const s = q < 0 ? Math.max(q, -7) * v.v + onda : Math.min(q, 1.2) * v.v * 0.25 + Math.max(0, q - 1.2) * v.v * 0.55;
    return [v.x - s * 0.71, LINEA - v.anticipo - s * 0.71];
  }

  passo(dt: number) {
    this.t += dt;
    while (this.dati < SEGNALI.length && this.t >= SEGNALI[this.dati]) { this.suono(this.dati === 2 ? 'lungo' : 'bip'); this.dati++; }
    if (this.aperta && (this.t > VIA + TEMPO || (!this.daGenerale && this.inAnticipo.length > 0 && this.inAnticipo.every((v) => v.segnata)))) this.verdetto();
    if (this.chiusa && this.t > this.chiusa + 3.4) { if (this.vite <= 0) this.finita(); else this.prepara(); }
  }

  /** Tocco sulla tela: segnala la barca più vicina. Prima del via non succede niente. */
  tocca(x: number, y: number) {
    if (!this.aperta || this.generale) return;
    let meglio: Vela | null = null, d = 40;
    for (const v of this.vele) { const [a, b] = this.prua(v), q = Math.hypot(a + 14 - x, b + 14 - y); if (q < d) { d = q; meglio = v; } }
    if (!meglio || meglio.segnata) return;
    meglio.segnata = true; meglio.giusta = meglio.anticipo > 0;
    if (meglio.giusta) { this.punti += 10; this.suono('bip'); } else { this.vite--; this.suono('urto'); if (this.vite <= 0) this.verdetto(); }
  }

  richiamo() {
    if (!this.aperta) return;
    this.generale = true;
    if (this.daGenerale) this.punti += 25; else this.vite--;
    this.suono('due'); if (!this.daGenerale) this.suono('urto');
    this.verdetto();
  }

  private verdetto() {
    if (this.chiusa) return;
    this.chiusa = this.t;
    const perse = this.inAnticipo.filter((v) => !v.segnata), nomi = (l: Vela[]) => l.map((v) => v.n).join(', ');
    const sbagliate = this.vele.filter((v) => v.giusta === false);
    if (this.generale) this.esito = this.daGenerale ? 'Richiamo generale: si riparte tutti.' : 'Richiamo generale di troppo: bastava la X.';
    else if (this.daGenerale) { this.vite--; this.suono('urto'); this.esito = 'Quasi tutte oltre: serviva il richiamo generale.'; }
    else if (perse.length) { this.vite--; this.suono('urto'); this.esito = `Sfuggita al comitato: ${nomi(perse)}.`; }
    else if (sbagliate.length) this.esito = `La ${nomi(sbagliate)} era dietro la linea.`;
    else if (this.inAnticipo.length) this.esito = 'Bandiera X e un suono: devono tornare a partire.';
    else { this.punti += 15; this.suono('preso'); this.esito = 'Partenza pulita. Tutto regolare.'; }
  }

  disegna(g: CanvasRenderingContext2D, f = 1, parla = true) {
    g.fillStyle = '#0d3a4d'; g.fillRect(0, 0, W, H);
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(190,230,240,0.16)';
    for (let i = 0; i < 70; i++) { const x = (i * 83 + this.t * 4) % W, y = (i * 47) % H; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6, y - 3, x + 13, y); g.stroke(); }
    // vento
    g.strokeStyle = g.fillStyle = 'rgba(230,245,250,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2, 14); g.lineTo(W / 2, 36); g.stroke(); g.beginPath(); g.moveTo(W / 2, 42); g.lineTo(W / 2 - 5, 32); g.lineTo(W / 2 + 5, 32); g.fill();
    g.font = `${16 * f}px "B612", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('vento', W / 2 + 10, 28);
    // linea: battello del comitato a destra, boa a sinistra
    g.strokeStyle = '#ff9a3c'; g.lineWidth = 1.6; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(52, LINEA); g.lineTo(588, LINEA); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ff8a1f'; g.beginPath(); g.arc(50, LINEA, 8, 0, 7); g.fill();
    g.fillStyle = '#e8eef2'; g.beginPath(); g.moveTo(600, LINEA - 26); g.quadraticCurveTo(613, LINEA - 6, 610, LINEA + 28); g.lineTo(590, LINEA + 28); g.quadraticCurveTo(587, LINEA - 6, 600, LINEA - 26); g.fill();
    g.fillStyle = '#51606b'; g.fillRect(594, LINEA - 2, 12, 16);
    for (const v of this.vele) {
      const [x, y] = this.prua(v), svela = this.chiusa > 0 && v.anticipo > 0;
      g.save(); g.translate(x, y); g.rotate(-Math.PI / 4); g.scale(GRANDE, GRANDE);
      g.fillStyle = 'rgba(210,240,250,0.16)'; g.beginPath(); g.moveTo(-4, 24); g.lineTo(-9, 46); g.lineTo(9, 46); g.lineTo(4, 24); g.fill();
      g.fillStyle = '#d5dfe4'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(8, 12, 5.5, 27); g.lineTo(-5.5, 27); g.quadraticCurveTo(-8, 12, 0, 0); g.fill();
      g.strokeStyle = v.col; g.lineWidth = 3; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 9); g.quadraticCurveTo(-6, 17, -4.5, 27); g.stroke(); // vento da dritta: vele a sinistra
      g.lineWidth = 2; g.beginPath(); g.moveTo(0, 1.5); g.quadraticCurveTo(-5.5, 6, -4.5, 13); g.stroke();
      g.restore();
      if (v.segnata || svela) { g.strokeStyle = v.giusta === false ? '#ff6a5a' : svela && !v.segnata ? '#ffc23a' : '#9ff0c0'; g.lineWidth = 2.5; g.beginPath(); g.arc(x + 14, y + 14, 30, 0, 7); g.stroke(); }
      g.fillStyle = v.col; g.font = `bold ${17 * f}px "B612", sans-serif`; g.textAlign = 'center'; g.fillText(String(v.n), x + 36 + 4 * f, y + 36 + 4 * f);
    }
    // segnali a riva sul battello
    const alza = (b: Bandiera, i: number) => bandiera(g, b, 604 - 32 * i - 4, LINEA - 62, 28, 28);
    if (this.t < VIA) alza('1', 0);
    if (this.t >= SEGNALI[1] && this.t < SEGNALI[2]) alza('P', 1);
    if (this.generale) alza('R', 0); else if (this.partita && this.vele.some((v) => v.segnata)) alza('X', 0);
    // tabellone
    const manca = Math.max(0, VIA - this.t), minuti = this.t < SEGNALI[1] ? 5 - this.t / 3 : this.t < SEGNALI[2] ? 4 - (this.t - 3) / 3 : manca / 3;
    const tempo = Math.ceil(minuti * 60);
    g.textAlign = 'left'; g.fillStyle = '#f3eee2'; g.font = `bold ${20 * f}px "B612 Mono", monospace`; g.fillText(String(this.punti), 14, 12 + 10 * f);
    g.font = `bold ${26 * f}px "B612 Mono", monospace`; g.fillText(this.partita ? 'VIA' : `${Math.floor(tempo / 60)}:${String(tempo % 60).padStart(2, '0')}`, 14, 14 + 38 * f);
    g.font = `${17 * f}px "B612", sans-serif`; g.fillStyle = '#eef5f8'; g.textAlign = 'center';
    const frase = this.esito || (this.partita ? 'Chi era oltre la linea? Toccala.' : this.t < SEGNALI[1] ? 'Segnale di avviso' : this.t < SEGNALI[2] ? 'Segnale preparatorio, bandiera P' : 'Ultimo minuto: occhi sulla linea');
    if (parla) { // in basso, a capo se non ci sta
      const righe: string[] = ['']; for (const x of frase.split(' ')) { const q = righe.at(-1)! + (righe.at(-1) ? ' ' : '') + x; if (g.measureText(q).width > W - 40) righe.push(x); else righe[righe.length - 1] = q; }
      righe.forEach((x, i) => g.fillText(x, W / 2, H - 46 + (i - (righe.length - 1) / 2) * 22 * f));
    }
    for (let i = 0; i < 3; i++) { g.fillStyle = i < this.vite ? '#ffd9a0' : '#27505f'; g.beginPath(); g.moveTo(W - 20 - i * 24, 12); g.lineTo(W - 20 - i * 24, 30); g.lineTo(W - 34 - i * 24, 30); g.fill(); }
    g.textBaseline = 'alphabetic';
  }
}
