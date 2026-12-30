import dati from '../data/rumori.json' with { type: 'json' };

/**
 * Quello che si sente dall'altra parte del telefono, oltre alla voce: respiri, stufe, motori, televisori. Nessun file: ogni rumore è calcolato una volta sola
 * e fatto girare in tondo dentro la banda stretta di una telefonata. Quale rumore, quanto forte e da quando a quando è in data/rumori.json, per caso:
 * `se` = parte solo dopo quel fatto, `no` = finisce con quel fatto, `dice` = la riga scritta per chi gioca senza audio.
 */
export interface Rumore { s: string; v: number; se?: string; no?: string; dice?: string }
export const RUMORI = dati as Record<string, Rumore[]>;

/** I rumori che si sentono adesso in una telefonata. */
export function rumoriOra(id: string, flag: Record<string, number>): Rumore[] {
  return (RUMORI[id] ?? []).filter((r) => (!r.se || r.se in flag) && !(r.no && r.no in flag));
}

const HZ = 22050;
type Campione = Float32Array;
const caso = () => Math.random() * 2 - 1;
/** Filtro a due poli: passa-banda attorno a `f`. */
function banda(x: Campione, f: number, q: number): Campione {
  const w = (2 * Math.PI * f) / HZ, al = Math.sin(w) / (2 * q), a0 = 1 + al, c = Math.cos(w), y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = (al * x[i] - al * x2 + 2 * c * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
const vuoto = (sec: number) => new Float32Array(Math.round(sec * HZ));
const fa = (sec: number, f: (t: number, i: number) => number) => { const y = vuoto(sec); for (let i = 0; i < y.length; i++) y[i] = f(i / HZ, i); return y; };
const bianco = (sec: number) => fa(sec, caso);
const somma = (...v: Campione[]) => { const y = new Float32Array(v[0].length); for (const x of v) for (let i = 0; i < y.length; i++) y[i] += x[i % x.length]; return y; };
const per = (x: Campione, g: (t: number) => number) => { for (let i = 0; i < x.length; i++) x[i] *= g(i / HZ); return x; };
/** Aggiunge un colpo che si spegne da solo. */
function colpo(y: Campione, t: number, f: number, dur: number, v: number, rumore = 0) {
  const da = Math.round(t * HZ), n = Math.round(dur * 5 * HZ);
  for (let i = 0; i < n && da + i < y.length; i++) { const s = i / HZ, e = Math.exp(-s / dur) * Math.min(1, s / 0.002); y[da + i] += v * e * (Math.sin(2 * Math.PI * f * s) * (1 - rumore) + caso() * rumore); }
}
/** Un respiro: sale, si ferma, scende. */
const gobba = (t: number, da: number, a: number) => (t < da || t > a ? 0 : Math.sin((Math.PI * (t - da)) / (a - da)) ** 1.5);
/** Voce senza parole: impulsi alla nota `f0(t)` dentro due risonanze. Serve per pianti, brusii, televisori. */
function voce(sec: number, f0: (t: number) => number, forma: (t: number) => number, a: number, b: number) {
  let fase = 0; const x = fa(sec, (t) => { fase += f0(t) / HZ; if (fase >= 1) fase -= 1; return ((1 - 2 * fase) + caso() * 0.12) * forma(t); });
  return somma(per(banda(x, a, 4), () => 3), per(banda(x, b, 5), () => 2.2));
}
/** Sillabe a caso con pause: sembra qualcuno che parla in un'altra stanza. */
function parlata(sec: number, nota: number, a: number, b: number, foga = 1) {
  const sill: number[][] = []; let t = 0.1;
  while (t < sec - 0.5) { const n = 3 + Math.floor(Math.random() * 7); for (let i = 0; i < n && t < sec - 0.3; i++) { const d = (0.10 + Math.random() * 0.12) / foga; sill.push([t, t + d, nota * (1.12 - i * 0.02 + Math.random() * 0.16)]); t += d * 1.05; } t += 0.25 + Math.random() * 0.8 / foga; }
  let k = 0; const quale = (x: number) => { while (k < sill.length - 1 && x > sill[k][1]) k++; if (x < 0.001) k = 0; return sill[k]; };
  return voce(sec, (x) => quale(x)[2], (x) => { const s = quale(x); return gobba(x, s[0], s[1]); }, a, b);
}

const FA: Record<string, () => Campione> = {
  // respiri
  affanno: () => { const s = 5.1, r = bianco(s); return somma(per(banda(r, 1100, 1.2), (t) => { const u = t % 1.7; return gobba(u, 0.05, 0.62) * 0.8; }), per(banda(r, 620, 1.4), (t) => { const u = t % 1.7; return gobba(u, 0.72, 1.45) * 1.1; })); },
  corto: () => { const s = 4.8, r = bianco(s); return per(somma(banda(r, 1500, 1), banda(r, 800, 1.6)), (t) => { const u = t % 1.2; return (gobba(u, 0.02, 0.36) + gobba(u, 0.44, 0.92) * 0.7) * (0.55 + 0.45 * Math.sin(t * 1.3) ** 2); }); },
  sibilo: () => { const s = 6, r = bianco(s); const fi = fa(s, (t) => { const u = t % 2; return (Math.sin(2 * Math.PI * 1240 * t + 40 * Math.sin(2 * Math.PI * t)) + 0.6 * Math.sin(2 * Math.PI * 1710 * t)) * (gobba(u, 0.7, 1.8) * 0.30 + gobba(u, 0.05, 0.6) * 0.12); }); return somma(fi, per(banda(r, 1000, 1.2), (t) => { const u = t % 2; return gobba(u, 0.05, 0.6) * 0.5 + gobba(u, 0.7, 1.8) * 0.5; })); },
  rantolo: () => { const s = 8, r = bianco(s); return somma(voce(s, (t) => 46 + 10 * Math.sin(t * 7), (t) => gobba(t, 1, 2.1) + gobba(t, 6.0, 7.0) * 0.8, 480, 1150), per(banda(r, 700, 1.5), (t) => (gobba(t, 1, 2.1) + gobba(t, 6, 7) * 0.8) * 0.6)); },
  // persone
  pianto: () => { const s = 6.4; return voce(s, (t) => { const u = t % 1.6; return 430 + 130 * Math.sin((Math.PI * Math.min(u, 1.1)) / 1.1) + 14 * Math.sin(t * 38); }, (t) => { const u = t % 1.6; return gobba(u, 0.04, 1.12) + gobba(u, 1.28, 1.42) * 0.25; }, 1150, 2700); },
  risate: () => { const s = 6; return voce(s, (t) => 260 - 60 * (t % 2) + 20 * Math.sin(t * 20), (t) => { const u = t % 3; return u < 1.5 ? Math.max(0, Math.sin(2 * Math.PI * 5.2 * u)) * (1 - u / 1.6) : 0; }, 720, 1500); },
  brusio: () => { const s = 7; return somma(parlata(s, 118, 520, 1300), parlata(s, 195, 640, 1700), parlata(s, 150, 460, 1100), parlata(s, 225, 700, 1900)); },
  lite: () => { const y = parlata(8, 128, 430, 900, 1.5); colpo(y, 5.2, 120, 0.05, 1.6, 0.4); colpo(y, 5.32, 2300, 0.03, 0.4, 0.5); return y; },
  tele: () => { const s = 8, m = musica(s, 0.25); return somma(parlata(s, 135, 600, 1500, 1.2), m, per(banda(bianco(s), 1500, 0.6), (t) => gobba(t, 4.6, 6.6) * 0.5)); },
  festa: () => { const s = 7.68; return somma(musica(s, 1), per(parlata(s, 210, 700, 1800), () => 0.6), per(parlata(s, 140, 600, 1400), () => 0.6)); },
  cucina: () => { const y = per(banda(bianco(6), 420, 0.6), () => 0.35); for (let i = 0; i < 9; i++) colpo(y, Math.random() * 5.5, 2100 + Math.random() * 900, 0.03 + Math.random() * 0.05, 0.35, 0.15); return y; },
  corsia: () => { const y = per(parlata(8, 170, 600, 1500), () => 0.45); for (const t of [0.8, 2.4, 4, 5.6, 7.2]) colpo(y, t, 990, 0.05, 0.22); for (let i = 0; i < 14; i++) colpo(y, 3 + i * 0.09, 300 + Math.random() * 300, 0.012, 0.18, 0.7); return y; },
  // cose
  fuoco: () => { const y = per(banda(bianco(5), 380, 0.7), (t) => 0.35 + 0.12 * Math.sin(t * 6.283 * 0.6)); for (let i = 0; i < 46; i++) colpo(y, Math.random() * 4.9, 900 + Math.random() * 2200, 0.002 + Math.random() * 0.006, 0.4 + Math.random() * 1.1, 0.75); return y; },
  orologio: () => { const y = vuoto(4); for (let i = 0; i < 4; i++) { colpo(y, i + 0.05, 1900, 0.006, 0.7, 0.5); colpo(y, i + 0.55, 1450, 0.006, 0.55, 0.5); } return y; },
  goccia: () => { const y = vuoto(4.2); for (const t of [0.3, 1.7, 3.1]) { colpo(y, t, 1150, 0.02, 0.7); colpo(y, t + 0.03, 1700, 0.02, 0.4); } return y; },
  frigo: () => fa(4, (t) => (Math.sin(2 * Math.PI * 100 * t) * 0.3 + Math.sin(2 * Math.PI * 300 * t) * 0.35 + Math.sin(2 * Math.PI * 400 * t) * 0.25 + caso() * 0.05) * (0.8 + 0.2 * Math.sin(2 * Math.PI * 0.5 * t))),
  ventola: () => somma(banda(bianco(4), 900, 0.7), fa(4, (t) => Math.sin(2 * Math.PI * 415 * t) * 0.06)),
  colpi: () => { const y = vuoto(4.5); for (let i = 0; i < 6; i++) { colpo(y, i * 0.75 + 0.1, 170, 0.045, 1.3, 0.2); colpo(y, i * 0.75 + 0.1, 520, 0.02, 0.5, 0.4); } return y; },
  ali: () => { const y = vuoto(5); let t = 0.2; while (t < 4.6) { for (let i = 0; i < 9 && t < 4.8; i++) { colpo(y, t, 420, 0.012, 0.6, 0.85); t += 0.065; } t += 0.5 + Math.random() * 0.5; } return y; },
  drizze: () => { const y = vuoto(6); let t = 0.1; while (t < 5.7) { const f = 1750 + Math.random() * 120; colpo(y, t, f, 0.09, 0.4); colpo(y, t, f * 1.51, 0.05, 0.22); t += 0.16 + Math.random() * 0.5; } return y; },
  frecce: () => { const y = vuoto(2.8); for (let i = 0; i < 4; i++) { colpo(y, i * 0.7 + 0.05, 1500, 0.004, 0.8, 0.5); colpo(y, i * 0.7 + 0.40, 1050, 0.004, 0.6, 0.5); } return y; },
  // fuori
  vento: () => { const s = 8, r = bianco(s); return somma(per(banda(r, 420, 1.4), (t) => 0.6 + 0.4 * Math.sin((2 * Math.PI * t) / 8 * 2)), per(banda(r, 760, 3), (t) => 0.55 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 8 * 3 + 1)))); },
  traffico: () => { const s = 8, r = bianco(s); return somma(per(banda(r, 700, 0.6), (t) => 0.12 + gobba(t, 0.6, 3.4) * 0.7 + gobba(t, 4.4, 7.6) * 0.5)); },
  strada: () => { const s = 9, r = bianco(s); return somma(per(banda(r, 520, 0.6), (t) => 0.05 + gobba(t, 1, 5.4) ** 2 * 1.7), per(fa(s, (t) => { const k = t < 3.2 ? 1.06 : 0.94, f = 92 * k; return (((f * t) % 1) - 0.5) + (((f * 2.02 * t) % 1) - 0.5) * 0.6; }), (t) => gobba(t, 1, 5.4) ** 2 * 0.9)); },
  motore: () => { const s = 3; return somma(banda(fa(s, (t) => { const f = 27; const u = (f * t) % 1; return Math.exp(-u * 7) * (1 + 0.25 * Math.sin(2 * Math.PI * 9 * t)) - 0.14 + caso() * 0.06; }), 330, 0.8), per(banda(bianco(s), 900, 1), (t) => 0.10 + 0.05 * Math.sin(2 * Math.PI * 27 * t))); },
  clacson: () => { const y = fa(8, (t) => { const v = (t > 0.8 && t < 1.2) || (t > 1.35 && t < 2.3) ? 0.5 : t > 5 && t < 5.7 ? 0.25 : 0, f = t < 3 ? 410 : 350; return v * ((((f * t) % 1) - 0.5) + (((f * 1.26 * t) % 1) - 0.5)); }); return y; },
  botti: () => { const y = vuoto(7); for (const t of [0.4, 1.1, 1.25, 3.2, 4.6, 4.75, 4.9, 6.1]) { colpo(y, t, 150, 0.09, 1.5, 0.75); colpo(y, t + 0.02, 900, 0.03, 0.5, 0.95); } return y; },
};
/** Un giro di liscio, sentito attraverso un muro. */
function musica(sec: number, v: number) {
  const y = vuoto(sec), b = 0.32, giro = [[392, 494, 587], [440, 523, 659], [370, 440, 587], [392, 494, 587]];
  for (let i = 0; i * b < sec - 0.1; i++) { const a = giro[Math.floor(i / 6) % 4]; if (i % 3 === 0) colpo(y, i * b, a[0] / 2, 0.12, 0.6 * v); else for (const f of a) colpo(y, i * b, f, 0.07, 0.16 * v); if (i % 2 === 0) colpo(y, i * b, a[(i * 7) % 3] * 2, 0.16, 0.22 * v); }
  return y;
}
/** Ogni rumore alla stessa forza, senza scatto dove il giro ricomincia. */
export function campione(n: string): Campione {
  const y = FA[n](), m = Math.round(0.04 * HZ); let e = 0, p = 0;
  for (const x of y) { e += x * x; p = Math.max(p, Math.abs(x)); }
  const g = Math.min(0.16 / Math.sqrt(e / y.length + 1e-9), 0.95 / (p + 1e-9));
  for (let i = 0; i < y.length; i++) y[i] *= g * Math.min(1, i / m, (y.length - 1 - i) / m);
  return y;
}
export const NOMI_RUMORI = Object.keys(FA);

export class Linea {
  private c: AudioContext; private entra: BiquadFilterNode; private fondo: GainNode;
  private pronti = new Map<string, AudioBuffer>();
  private vivi = new Map<string, { s: AudioBufferSourceNode; g: GainNode }>();
  constructor(c: AudioContext, uscita: AudioNode) {
    this.c = c;
    const alto = c.createBiquadFilter(), basso = c.createBiquadFilter();
    alto.type = 'highpass'; alto.frequency.value = 300; basso.type = 'lowpass'; basso.frequency.value = 3300;
    alto.connect(basso).connect(uscita); this.entra = alto;
    // il fruscio della linea aperta
    const b = c.createBuffer(1, HZ * 2, HZ), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = caso();
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; this.fondo = c.createGain(); this.fondo.gain.value = 0; s.connect(this.fondo).connect(alto); s.start();
  }
  private suono(n: string) {
    let b = this.pronti.get(n);
    if (!b) { const y = campione(n); b = this.c.createBuffer(1, y.length, HZ); b.getChannelData(0).set(y); this.pronti.set(n, b); }
    return b;
  }
  /** Mentre squilla si calcola un rumore alla volta, così alla risposta è già pronto. */
  prepara(rumori: Rumore[]) { const r = rumori.find((x) => !this.pronti.has(x.s)); if (r) this.suono(r.s); }
  /** `chi` = telefonata in linea ('' = nessuna), `mentreParla` = chi chiama sta parlando: il fondo si abbassa. */
  senti(chi: string, rumori: Rumore[], mentreParla: boolean) {
    const t = this.c.currentTime, voluti = new Map(rumori.map((r) => [chi + r.s, r]));
    this.fondo.gain.setTargetAtTime(chi ? 0.006 : 0, t, 0.05);
    for (const [k, x] of this.vivi) if (!chi || !voluti.has(k)) { x.g.gain.setTargetAtTime(0, t, chi ? 0.25 : 0.03); x.s.stop(t + 1.2); this.vivi.delete(k); }
    if (chi) for (const [k, r] of voluti) {
      let x = this.vivi.get(k);
      if (!x) {
        const b = this.suono(r.s);
        x = { s: this.c.createBufferSource(), g: this.c.createGain() }; x.s.buffer = b; x.s.loop = true; x.g.gain.value = 0;
        x.s.connect(x.g).connect(this.entra); x.s.start(t); this.vivi.set(k, x);
      }
      x.g.gain.setTargetAtTime(r.v * (mentreParla ? 0.45 : 0.9), t, 0.3);
    }
  }
}
