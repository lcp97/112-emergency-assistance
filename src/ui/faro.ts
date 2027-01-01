/**
 * GUARDAFARO: il gioco sul portatile personale. Un faro, notte, scogli. Tieni il fascio sulle barche finché ti vedono e virano.
 * Si ferma da solo quando squilla il telefono e riprende da dov'era.
 */
import { Regata } from './regata.ts';

interface Barca { x: number; y: number; a: number; v: number; serve: number; vista: number; tipo: 0 | 1 | 2; salva: number }
const TIPI = [
  { nome: 'peschereccio', serve: 1.1, v: 17, r: 7, col: '#ffd9a0', punti: 10 },
  { nome: 'traghetto', serve: 2.3, v: 12, r: 11, col: '#bfe4ff', punti: 25 },
  { nome: 'gommone', serve: 0.7, v: 31, r: 5, col: '#ffb3a0', punti: 20 },
] as const;

export class Faro {
  tela = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private W = 640;
  private H = 360;
  angolo = -1.2;
  mira = -1.2;
  private barche: Barca[] = [];
  private onde: { x: number; y: number; f: number }[] = [];
  private scoppi: { x: number; y: number; t: number; testo: string; col: string }[] = [];
  punti = 0;
  record = 0;
  vite = 3;
  tempo = 0;
  private prossima = 1.5;
  tromba = 0;
  stato: 'titolo' | 'gioco' | 'pausa' | 'fine' = 'titolo';
  suono: (n: 'preso' | 'urto' | 'tromba' | 'bip' | 'due' | 'lungo') => void = () => {};
  /** Modalità nascosta: si apre toccando la barchetta a vela sulla schermata del titolo. */
  modo: 'faro' | 'regata' = 'faro';
  regata = new Regata();
  recordRegata = 0;
  segreta = true;
  fineGioco: () => void = () => {};

  constructor() {
    this.tela.width = this.W * 2; this.tela.height = this.H * 2;
    this.g = this.tela.getContext('2d', { alpha: false })!;
    for (let i = 0; i < 90; i++) this.onde.push({ x: Math.random() * this.W, y: Math.random() * this.H, f: Math.random() * 6 });
    this.regata.suono = (n) => this.suono(n);
    this.regata.finita = () => { this.stato = 'fine'; this.recordRegata = Math.max(this.recordRegata, this.regata.punti); this.fineGioco(); };
    this.disegna();
  }

  /** Lo schermo del portatile è sempre 16:9; su un telefono in verticale il mare prende tutta l'altezza. Barche e onde restano dov'erano, in proporzione. */
  adatta(w: number, h: number) {
    const ritto = this.modo === 'faro' && w > 0 && h > w * 1.05, W = ritto ? 400 : 640, H = ritto ? Math.round(Math.min(760, 400 * h / w)) : 360;
    if (W === this.W && Math.abs(H - this.H) < 3) return;
    const a = W / this.W, b = H / this.H;
    for (const o of [...this.barche, ...this.onde, ...this.scoppi]) { o.x *= a; o.y *= b; }
    this.W = W; this.H = H;
    this.tela.width = W * 2; this.tela.height = H * 2;
    this.tela.style.setProperty('--forma', String(W / H));
    this.disegna();
  }

  /** La barchetta è solo sulle schermate ferme. */
  private vela(): [number, number] { return [this.W * 0.9, this.H * 0.9]; }
  tocca(fx: number, fy: number) {
    const x = fx * this.W, y = fy * this.H, [a, b] = this.vela();
    if (this.modo === 'regata' && this.stato === 'gioco') this.regata.tocca(x, y);
    else if (this.modo === 'faro' && this.segreta && (this.stato === 'titolo' || this.stato === 'fine') && Math.hypot(x - a, y - b) < 44) this.salpa();
  }
  salpa() { this.modo = 'regata'; this.regata.nuova(); this.stato = 'gioco'; this.suono('bip'); }
  torna() { this.modo = 'faro'; this.stato = 'titolo'; }

  nuovo() {
    if (this.modo === 'regata') { this.salpa(); return; }
    this.barche = []; this.scoppi = []; this.punti = 0; this.vite = 3; this.tempo = 0; this.prossima = 0.8; this.tromba = 0; this.stato = 'gioco'; }
  pausa() { if (this.stato === 'gioco') { this.stato = 'pausa'; this.disegna(); } }
  riprendi() { if (this.stato === 'pausa') this.stato = 'gioco'; }

  /** Punta il fascio verso un punto, in frazioni 0..1 della tela. */
  punta(fx: number, fy: number) { this.mira = Math.atan2(fy * this.H - this.H / 2, fx * this.W - this.W / 2); }
  gira(d: number) { this.mira += d; }

  suona() {
    if (this.stato !== 'gioco' || this.modo === 'regata' || this.tromba > 0) return;
    this.tromba = 9;
    this.suono('tromba');
  }

  passo(dt: number) {
    if (this.stato !== 'gioco') return;
    if (this.modo === 'regata') { this.regata.passo(dt); return; }
    this.tempo += dt;
    this.tromba = Math.max(0, this.tromba - dt);
    let d = ((this.mira - this.angolo + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    this.angolo += Math.max(-4.2 * dt, Math.min(4.2 * dt, d));
    this.prossima -= dt;
    if (this.prossima <= 0) {
      this.prossima = Math.max(0.85, 3.6 - this.tempo * 0.026) * (0.7 + Math.random() * 0.6);
      const a = Math.random() * Math.PI * 2, x = Math.random(), tipo = this.tempo < 12 ? 0 : x < 0.55 ? 0 : x < 0.78 ? 1 : 2;
      const T = TIPI[tipo], bx = this.W / 2 + Math.cos(a) * this.W * 0.56, by = this.H / 2 + Math.sin(a) * this.H * 0.62;
      this.barche.push({ x: bx, y: by, a: Math.atan2(this.H / 2 - by, this.W / 2 - bx) + (Math.random() - 0.5) * 0.3, v: T.v * (1 + this.tempo / 260), serve: T.serve, vista: 0, tipo, salva: 0 });
    }
    const lento = this.tromba > 6 ? 0.25 : 1; // la sirena fa rallentare tutti per 3 secondi
    for (const b of this.barche) {
      const T = TIPI[b.tipo], dx = b.x - this.W / 2, dy = b.y - this.H / 2, dist = Math.hypot(dx, dy);
      if (b.salva > 0) {
        b.salva += dt;
        const via = Math.atan2(dy, dx) + 0.9;
        let q = via - b.a;
        q = Math.atan2(Math.sin(q), Math.cos(q));
        b.a += q * Math.min(1, dt * 2.4);
      } else {
        let q = Math.atan2(dy, dx) - this.angolo;
        q = Math.abs(Math.atan2(Math.sin(q), Math.cos(q)));
        if (q < 0.15 && dist > 20) b.vista += dt; else b.vista = Math.max(0, b.vista - dt * 0.35);
        if (b.vista >= b.serve) {
          b.salva = 0.01;
          this.punti += T.punti;
          this.scoppi.push({ x: b.x, y: b.y, t: 0, testo: '+' + T.punti, col: '#ffe7a8' });
          this.suono('preso');
        } else if (dist < 58) {
          b.salva = -1;
          this.vite--;
          this.scoppi.push({ x: b.x, y: b.y, t: 0, testo: 'scogli', col: '#ff6a5a' });
          this.suono('urto');
        }
      }
      b.x += Math.cos(b.a) * b.v * dt * lento * (b.salva > 0 ? 1.6 : 1);
      b.y += Math.sin(b.a) * b.v * dt * lento * (b.salva > 0 ? 1.6 : 1);
    }
    this.barche = this.barche.filter((b) => b.salva >= 0 && b.salva < 9 && b.x > -90 && b.x < this.W + 90 && b.y > -90 && b.y < this.H + 90);
    for (const s of this.scoppi) s.t += dt;
    this.scoppi = this.scoppi.filter((s) => s.t < 1.2);
    if (this.vite <= 0) {
      this.stato = 'fine';
      this.record = Math.max(this.record, this.punti);
      this.fineGioco();
    }
  }

  disegna() {
    const { g, W, H } = this, cx = W / 2, cy = H / 2;
    g.setTransform(2, 0, 0, 2, 0, 0);
    if (this.modo === 'regata') { this.regata.disegna(g, this.scritte, this.stato === 'gioco'); this.velo(); return; }
    g.fillStyle = '#081523'; g.fillRect(0, 0, W, H);
    g.lineWidth = 1;
    for (const o of this.onde) {
      g.strokeStyle = `rgba(120,170,205,${0.10 + 0.07 * Math.sin(this.tempo * 1.4 + o.f)})`;
      const x = (o.x + this.tempo * 5) % W;
      g.beginPath(); g.moveTo(x, o.y); g.quadraticCurveTo(x + 5, o.y - 2.5, x + 11, o.y); g.stroke();
    }
    // fascio
    g.save(); g.translate(cx, cy); g.rotate(this.angolo);
    const l = g.createLinearGradient(0, 0, 430, 0);
    l.addColorStop(0, 'rgba(255,238,180,0.85)'); l.addColorStop(0.5, 'rgba(255,232,165,0.34)'); l.addColorStop(1, 'rgba(255,230,160,0)');
    g.fillStyle = l;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(430, -65); g.lineTo(430, 65); g.closePath(); g.fill();
    g.globalAlpha = 0.35; g.beginPath(); g.moveTo(0, 0); g.lineTo(430, -108); g.lineTo(430, 108); g.closePath(); g.fill();
    g.restore();
    if (this.tromba > 6) { const q = (9 - this.tromba) / 3; g.strokeStyle = `rgba(180,220,255,${0.6 * (1 - q)})`; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, q * 330, 0, 7); g.stroke(); }
    // scogli e faro
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2, r = 42 + ((i * 29) % 13), s = 7 + ((i * 17) % 7);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      g.strokeStyle = `rgba(200,225,240,${0.3 + 0.2 * Math.sin(this.tempo * 2 + i)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, s + 2.5, a - 1.2, a + 1.2); g.stroke();
      g.fillStyle = '#2b3440'; g.beginPath();
      for (let k = 0; k < 6; k++) { const q = (k / 6) * 6.283 + i, w = s * (0.75 + 0.35 * Math.sin(i * 3 + k * 2)); g[k ? 'lineTo' : 'moveTo'](x + Math.cos(q) * w, y + Math.sin(q) * w); }
      g.fill();
    }
    g.fillStyle = '#39424c'; g.beginPath(); g.arc(cx, cy, 27, 0, 7); g.fill();
    for (const [r, c] of [[17, '#f3eee2'], [13, '#cf3f34'], [9, '#f3eee2'], [6, '#ffe9a6']] as const) { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); }
    for (const b of this.barche) {
      const T = TIPI[b.tipo];
      g.save(); g.translate(b.x, b.y);
      if (b.salva === 0 && b.vista > 0) { g.strokeStyle = '#ffe9a6'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, T.r + 7, -1.57, -1.57 + 6.283 * Math.min(1, b.vista / b.serve)); g.stroke(); }
      g.rotate(b.a);
      g.fillStyle = 'rgba(190,220,240,0.18)'; g.beginPath(); g.moveTo(-T.r, 0); g.lineTo(-T.r * 3.4, -T.r * 0.9); g.lineTo(-T.r * 3.4, T.r * 0.9); g.fill();
      g.fillStyle = b.salva > 0 ? '#9ff0c0' : T.col;
      g.beginPath(); g.moveTo(T.r * 1.35, 0); g.lineTo(T.r * 0.3, -T.r * 0.52); g.lineTo(-T.r, -T.r * 0.45); g.lineTo(-T.r, T.r * 0.45); g.lineTo(T.r * 0.3, T.r * 0.52); g.fill();
      g.fillStyle = 'rgba(10,20,30,0.55)'; g.fillRect(-T.r * 0.55, -T.r * 0.24, T.r * 0.7, T.r * 0.48);
      g.restore();
    }
    g.textAlign = 'center'; g.font = 'bold 13px "B612", sans-serif';
    for (const s of this.scoppi) { g.fillStyle = s.col; g.globalAlpha = 1 - s.t / 1.2; g.fillText(s.testo, s.x, s.y - 12 - s.t * 16); g.globalAlpha = 1; }
    // punteggio
    g.textBaseline = 'top'; g.textAlign = 'left'; g.fillStyle = '#f3eee2'; g.font = 'bold 20px "B612 Mono", monospace'; g.fillText(String(this.punti), 14, 12);
    g.textAlign = 'right';
    for (let i = 0; i < 3; i++) { g.fillStyle = i < this.vite ? '#ffd9a0' : '#263645'; g.beginPath(); g.moveTo(W - 14 - i * 24, 21); g.lineTo(W - 32 - i * 24, 15); g.lineTo(W - 32 - i * 24, 27); g.fill(); }
    this.velo();
  }

  /** Su un telefono in verticale la tela è piccola: le scritte crescono per restare a 16 px. */
  get scritte() { const w = this.tela.clientWidth; return w ? Math.min(1.7, Math.max(1, this.W / w)) : 1; }

  /** Titolo, pausa e fine, uguali per le due modalità. */
  private velo() {
    const { g, W, H } = this, cx = W / 2, cy = H / 2, reg = this.modo === 'regata';
    g.textAlign = 'center';
    if (this.stato !== 'gioco') {
      g.fillStyle = 'rgba(5,12,22,0.66)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffe9a6'; g.textBaseline = 'middle';
      g.font = 'bold 44px "B612", sans-serif';
      g.fillText({ titolo: 'GUARDAFARO', pausa: 'IN PAUSA', fine: reg ? 'REGATA CHIUSA' : 'NOTTE FINITA', gioco: '' }[this.stato], cx, cy - 62);
      const f = this.scritte;
      g.fillStyle = '#e8eef2'; g.font = `${16 * f}px "B612", sans-serif`;
      const punti = reg ? this.regata.punti : this.punti, record = reg ? this.recordRegata : this.record;
      const r = this.stato === 'titolo' ? [...(f > 1.15 || W < 500 ? ['Illumina le barche finché virano.', 'Tre naufragi e si chiude.'] : ['Illumina le barche finché virano. Tre naufragi e si chiude.']), this.record ? `Record ${this.record}` : 'Trascina per girare il fascio']
        : this.stato === 'pausa' ? ['Prima il telefono.', `Punti ${punti}`] : [`Punti ${punti}`, `Record ${record}`];
      r.forEach((x, i) => g.fillText(x, cx, cy + 58 + 4 / f + i * 26 * f));
      if (!reg && this.segreta && this.stato !== 'pausa') { // una vela sola, in lontananza
        const [x, y] = this.vela();
        g.fillStyle = '#dfe9ee'; g.beginPath(); g.moveTo(x, y - 22); g.quadraticCurveTo(x + 13, y - 8, x + 11, y + 2); g.lineTo(x, y + 2); g.fill();
        g.globalAlpha = 0.75; g.beginPath(); g.moveTo(x - 2, y - 18); g.quadraticCurveTo(x - 5, y - 6, x - 10, y + 2); g.lineTo(x - 2, y + 2); g.fill(); g.globalAlpha = 1;
        g.fillStyle = '#e4572e'; g.beginPath(); g.moveTo(x - 13, y + 4); g.lineTo(x + 15, y + 4); g.lineTo(x + 10, y + 9); g.lineTo(x - 9, y + 9); g.fill();
      }
    }
    g.textBaseline = 'alphabetic';
  }
}
