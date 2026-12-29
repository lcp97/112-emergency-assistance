import type { Citta, Codice, Punto } from '../gioco/tipi.ts';
import type { Turno } from '../gioco/turno.ts';

export const COLORE: Record<Codice | '', string> = { bianco: '#e9eef0', verde: '#3ecf7c', giallo: '#ffcc33', rosso: '#ff5247', '': '#8fa3ad' };
export const COL_MEZZO: Record<string, string> = { MSB: '#7fd0ff', MSI: '#8ff0d0', MSA: '#ffd98a', AUTO: '#ffb27a', ELI: '#e2b6ff' };

export interface Vista { x: number; y: number; k: number }
/** Inquadra un rettangolo della mappa dentro w×h. */
export function inquadra(w: number, h: number, x0 = 110, y0 = 100, x1 = 940, y1 = 730): Vista {
  const k = Math.min(w / (x1 - x0), h / (y1 - y0));
  return { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k };
}

let fondoCache: { chiave: string; c: HTMLCanvasElement } | null = null;

/** Sfondo statico (rilievi, fiume, isolati, strade): si ridisegna solo se cambia l'inquadratura. */
function fondo(citta: Citta, w: number, h: number, v: Vista, px: number): HTMLCanvasElement {
  const chiave = [w, h, v.x.toFixed(1), v.y.toFixed(1), v.k.toFixed(3), px].join();
  if (fondoCache?.chiave === chiave) return fondoCache.c;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c1519';
  g.fillRect(0, 0, w, h);
  g.translate(v.x, v.y);
  g.scale(v.k, v.k);
  const u = 1 / v.k;
  let s = 5;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // curve di livello verso la montagna a nord-ovest e a nord-est
  g.lineWidth = u;
  for (const [cx, cy, n] of [[120, 90, 9], [960, 60, 6]] as const) {
    for (let i = 1; i <= n; i++) {
      g.strokeStyle = `rgba(120,165,150,${0.17 - i * 0.012})`;
      g.beginPath();
      for (let a = 0; a <= 64; a++) {
        const t = (a / 64) * Math.PI * 2, q = i * 27 * (1 + 0.16 * Math.sin(t * 3 + cx) + 0.09 * Math.sin(t * 5 + i * 0.4));
        g[a ? 'lineTo' : 'moveTo'](cx + Math.cos(t) * q, cy + Math.sin(t) * q);
      }
      g.stroke();
    }
  }
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = '#143443';
  g.lineWidth = 11;
  g.beginPath();
  const f = citta.fiume;
  g.moveTo(...f[0]);
  for (let i = 1; i < f.length - 1; i++) g.quadraticCurveTo(f[i][0], f[i][1], (f[i][0] + f[i + 1][0]) / 2, (f[i][1] + f[i + 1][1]) / 2);
  g.stroke();
  // isolati attorno ai centri abitati
  for (const co of citta.comuni) {
    const R = co.raggio * 0.92, passo = 9.5, ang = (co.pos[0] % 7) * 0.09;
    for (let gx = -R; gx < R; gx += passo) for (let gy = -R; gy < R; gy += passo) {
      const d = Math.hypot(gx, gy) / R;
      if (d > 1 || r() < d * d * 0.85) continue;
      const x = co.pos[0] + gx * Math.cos(ang) - gy * Math.sin(ang), y = co.pos[1] + gx * Math.sin(ang) + gy * Math.cos(ang);
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = r() < 0.12 ? '#17302a' : '#1b2a31';
      g.fillRect(-passo * 0.4, -passo * 0.4, passo * (0.55 + r() * 0.28), passo * (0.55 + r() * 0.28));
      g.restore();
    }
  }
  for (const giro of [0, 1]) for (const [a, b, l] of citta.strade) {
    const A = citta.nodi[a], B = citta.nodi[b];
    g.strokeStyle = giro ? (l === 3 ? '#c39a4a' : l === 2 ? '#8b9ba2' : '#5b6d75') : '#0a1013';
    g.lineWidth = (l === 3 ? 3.2 : l === 2 ? 2.8 : 2) * (giro ? 1 : 1.9);
    g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke();
  }
  g.textAlign = 'center';
  for (const co of citta.comuni) {
    g.font = `bold ${px * (co.nome === 'VALDORO' ? 1.15 : 1) * u}px "B612", sans-serif`;
    const y = co.pos[1] - Math.min(co.raggio, 60) - 5 * u;
    g.lineWidth = 4 * u; g.strokeStyle = '#0c1519'; g.strokeText(co.nome, co.pos[0], y);
    g.fillStyle = '#c6d3d8'; g.fillText(co.nome, co.pos[0], y);
  }
  for (const o of citta.ospedali) {
    const p = citta.nodi[o.nodo], q = px * 0.62 * u;
    g.fillStyle = '#f4f7f8'; g.fillRect(p[0] - q, p[1] - q, q * 2, q * 2);
    g.fillStyle = '#d6362c'; g.fillRect(p[0] - q * 0.7, p[1] - q * 0.22, q * 1.4, q * 0.44); g.fillRect(p[0] - q * 0.22, p[1] - q * 0.7, q * 0.44, q * 1.4);
  }
  fondoCache = { chiave, c };
  return c;
}

/** Un'etichetta disegnata: serve a capire che cosa si tocca. */
export interface Targa { tipo: 'mezzo' | 'evento'; id: string; x: number; y: number; w: number; h: number }

export function disegnaMappa(g: CanvasRenderingContext2D, w: number, h: number, t: Turno, o: { v: Vista; px: number; scelta?: string; mezzi?: Set<string>; tempo: number; veloce?: boolean }): Targa[] {
  const targhe: Targa[] = [];
  const { v, px } = o;
  g.save();
  g.beginPath(); g.rect(0, 0, w, h); g.clip();
  if (o.veloce) { // schermi 3D: niente cache condivisa con la mappa grande
    const prima = fondoCache;
    g.drawImage(fondo3D(t.citta, w, h, v, px), 0, 0);
    fondoCache = prima;
  } else g.drawImage(fondo(t.citta, w, h, v, px), 0, 0);
  const P = (p: Punto): Punto => [p[0] * v.k + v.x, p[1] * v.k + v.y];
  // percorsi
  g.lineJoin = 'round';
  for (const m of t.s.mezzi) {
    if (!['partenza', 'viaggio'].includes(m.stato)) continue;
    g.strokeStyle = COLORE[t.ch(m.evento).scheda.codice]; g.globalAlpha = 0.55; g.lineWidth = Math.max(2, px * 0.2);
    g.setLineDash([px * 0.5, px * 0.4]); g.lineDashOffset = -o.tempo * px;
    g.beginPath(); m.via.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...P(p))); g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
  }
  // mezzi (sulle mappe strette solo la sigla, B4 per BRAVO 4): le targhette scendono finché non coprono un'altra targhetta o il nome di un comune
  const occupati: [number, number, number, number][] = t.citta.comuni.map((co) => {
    const q = P([co.pos[0], co.pos[1] - Math.min(co.raggio, 60)]);
    return [q[0], q[1] - px * 0.6, co.nome.length * px * 0.36, px * 0.6];
  });
  g.textBaseline = 'middle';
  for (const m of t.s.mezzi) {
    const p = P(m.pos), x = p[0];
    let y = p[1] + (m.stato === 'libero' ? px * 1.3 : 0);
    const testo = w < px * 18 ? m.id[0] + m.id.slice(-1) : m.id, scelto = o.mezzi?.has(m.id);
    g.font = `bold ${px * 0.86}px "B612", sans-serif`;
    g.textAlign = 'center';
    const tw = g.measureText(testo).width + px * 0.7, urta = () => occupati.some((b) => Math.abs(b[0] - x) < b[2] + tw / 2 && Math.abs(b[1] - y) < b[3] + px * 0.62);
    for (let i = 0; i < 24 && urta(); i++) y += px * 0.3;
    occupati.push([x, y, tw / 2, px * 0.62]);
    targhe.push({ tipo: 'mezzo', id: m.id, x: x - tw / 2, y: y - px * 0.6, w: tw, h: px * 1.2 });
    const attivo = m.stato !== 'libero';
    g.beginPath(); g.roundRect(x - tw / 2, y - px * 0.6, tw, px * 1.2, px * 0.25);
    g.fillStyle = scelto ? '#ffffff' : attivo ? COL_MEZZO[m.tipo] : '#14232a'; g.fill();
    g.strokeStyle = scelto ? '#ffffff' : COL_MEZZO[m.tipo]; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = scelto || attivo ? '#0b1216' : COL_MEZZO[m.tipo]; g.fillText(testo, x, y + px * 0.04);
  }
  // eventi, sopra a tutto
  for (const c of t.aperti()) {
    const caso = t.caso(c.id), d = t.destinazione(c), scelto = c.id === o.scelta;
    if (caso.rete === 'mobile') { // cerchio di incertezza della posizione del telefono
      const p = P(caso.pos), r = Math.max(px * 0.9, (caso.raggio / 25) * v.k * 2.2);
      g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fillStyle = 'rgba(90,190,255,0.16)'; g.fill();
      g.strokeStyle = 'rgba(120,205,255,0.8)'; g.lineWidth = 1.5; g.stroke();
    }
    if (!d) continue;
    const p = P(d), col = COLORE[c.scheda.codice];
    if (scelto) { g.beginPath(); g.arc(p[0], p[1], px * (1 + ((o.tempo * 0.8) % 1) * 1.6), 0, 7); g.strokeStyle = col; g.globalAlpha = 1 - ((o.tempo * 0.8) % 1); g.lineWidth = 2.5; g.stroke(); g.globalAlpha = 1; }
    g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] - px * 0.6, p[1] - px * 1.15); g.arc(p[0], p[1] - px * 1.35, px * 0.68, Math.PI * 0.85, Math.PI * 0.15); g.closePath();
    g.fillStyle = col; g.fill(); g.strokeStyle = '#0a1013'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#0a1013'; g.font = `bold ${px * 0.95}px "B612", sans-serif`; g.textAlign = 'center'; g.fillText(String(c.n), p[0], p[1] - px * 1.3);
    targhe.push({ tipo: 'evento', id: c.id, x: p[0] - px * 0.7, y: p[1] - px * 2.05, w: px * 1.4, h: px * 2.05 });
  }
  g.restore();
  return targhe;
}

const cache3D = new Map<string, HTMLCanvasElement>();
function fondo3D(citta: Citta, w: number, h: number, v: Vista, px: number) {
  const k = `${w}x${h}`;
  let c = cache3D.get(k);
  if (!c) { fondoCache = null; c = fondo(citta, w, h, v, px); cache3D.set(k, c); }
  return c;
}
