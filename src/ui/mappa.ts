import type { Citta, Codice, Punto } from '../gioco/tipi.ts';
import type { Turno } from '../gioco/turno.ts';

export const COLORE: Record<Codice | '', string> = { bianco: '#e9eef0', verde: '#3ecf7c', giallo: '#ffcc33', rosso: '#ff5247', '': '#8fa3ad' };
export const COL_MEZZO: Record<string, string> = { MSB: '#7fd0ff', MSI: '#8ff0d0', MSA: '#ffd98a', AUTO: '#ffb27a', ELI: '#e2b6ff' };

export interface Vista { x: number; y: number; k: number }
/** Inquadra un rettangolo della mappa dentro w×h. */
export function inquadra(w: number, h: number, [x0, y0, x1, y1]: [number, number, number, number]): Vista {
  const k = Math.min(w / (x1 - x0), h / (y1 - y0));
  return { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k };
}

/** Dove si scrive il nome di un comune, in pixel dal centro. */
const nomeComune = (co: Citta['comuni'][number], k: number, px: number): Punto => [0, -Math.min(co.raggio * 0.6 * k, px * 3) - px * 0.5];
/** I comuni di cui si scrive il nome: da lontano solo quelli che non si coprono, prima i più grandi. */
function nomiVisibili(citta: Citta, k: number, px: number) {
  const presi: [number, number, number][] = [];
  return [...citta.comuni].sort((a, b) => b.raggio - a.raggio).filter((co) => {
    const [dx, dy] = nomeComune(co, k, px), x = co.pos[0] * k + dx, y = co.pos[1] * k + dy, w = co.nome.length * px * 0.3;
    if (presi.some(([a, b, c]) => Math.abs(a - x) < c + w && Math.abs(b - y) < px * 1.5)) return false;
    presi.push([x, y, w]); return true;
  });
}
const daLontano = (k: number, px: number) => k < px / 26;
let laghiPath: Path2D | null = null;
function lagoPath(citta: Citta): Path2D {
  if (!laghiPath) { laghiPath = new Path2D(); for (const l of citta.laghi) { l.forEach((p, i) => laghiPath![i ? 'lineTo' : 'moveTo'](...p)); laghiPath.closePath(); } }
  return laghiPath;
}

/** Colori dello sfondo: scuri nel pannello di gioco, da carta stradale sul monitor della scrivania. */
const TINTE = {
  scura: { terra: '#0c1519', acqua: '#143443', case: '#1b2a31', verde: '#17302a', bordo: '#0a1013', vie: ['#4c5d65', '#8b9ba2', '#c39a4a'], fiume: '#5f9fb8', nomi: '#c6d3d8' },
  chiara: { terra: '#d9e9cd', acqua: '#8fbfe2', case: '#cbbfb2', verde: '#a9cf97', bordo: '#8d9684', vie: ['#ffffff', '#fbe69a', '#ee9a4e'], fiume: '#22699c', nomi: '#22303a' },
};
let fondoCache: { chiave: string; c: HTMLCanvasElement } | null = null;

/** Sfondo statico (laghi, fiumi, isolati, strade): si ridisegna solo se cambia l'inquadratura. Dati OpenStreetMap. */
function fondo(citta: Citta, w: number, h: number, v: Vista, px: number, chiara = false): HTMLCanvasElement {
  const C = chiara ? TINTE.chiara : TINTE.scura;
  const chiave = [w, h, v.x.toFixed(1), v.y.toFixed(1), v.k.toFixed(3), px, chiara].join();
  if (fondoCache?.chiave === chiave) return fondoCache.c;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  const g = c.getContext('2d')!;
  g.fillStyle = C.terra;
  g.fillRect(0, 0, w, h);
  g.translate(v.x, v.y);
  g.scale(v.k, v.k);
  const u = 1 / v.k, largo = Math.min(1.6, Math.max(0.7, v.k / 1.6)) * u * (px / 14); // spessori in pixel, un po' più grossi da vicino
  let s = 5;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.lineJoin = g.lineCap = 'round';
  if (chiara) for (let i = 0; i < 260; i++) { // boschi e risaie: macchie a caso, solo per non lasciare la carta vuota
    const x = (r() * w - v.x) * u, y = (r() * h - v.y) * u, q = (6 + r() * 26) * u;
    g.fillStyle = r() < 0.6 ? '#c6ddb6' : '#e4eed6'; g.beginPath(); g.ellipse(x, y, q * 1.5, q, r() * 3, 0, 7); g.fill();
  }
  g.fillStyle = C.acqua;
  g.beginPath();
  for (const l of citta.laghi) { l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.closePath(); }
  g.fill();
  g.strokeStyle = C.acqua;
  g.lineWidth = 3.4 * largo;
  g.beginPath();
  for (const f of citta.fiumi) f.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p));
  g.stroke();
  // isolati attorno ai centri abitati: solo decorazione
  for (const co of citta.comuni) {
    const R = co.raggio * 0.92, passo = Math.max(1.9, R / 11), ang = (co.pos[0] % 7) * 0.09;
    for (let gx = -R; gx < R; gx += passo) for (let gy = -R; gy < R; gy += passo) {
      const d = Math.hypot(gx, gy) / R;
      if (d > 1 || r() < d * d * 0.85) continue;
      const x = co.pos[0] + gx * Math.cos(ang) - gy * Math.sin(ang), y = co.pos[1] + gx * Math.sin(ang) + gy * Math.cos(ang);
      if (g.isPointInPath(lagoPath(citta), x * v.k + v.x, y * v.k + v.y)) continue;
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = r() < 0.12 ? C.verde : C.case;
      g.fillRect(-passo * 0.4, -passo * 0.4, passo * (0.55 + r() * 0.28), passo * (0.55 + r() * 0.28));
      g.restore();
    }
  }
  for (const giro of [0, 1]) for (const l of [1, 2, 3]) {
    g.strokeStyle = giro ? C.vie[l - 1] : C.bordo;
    g.lineWidth = (l === 3 ? 3 : l === 2 ? 2 : 1.4) * largo * (giro ? 1 : 1.9);
    g.beginPath();
    for (const [a, b, q] of citta.strade) if (q === l) { g.moveTo(...citta.nodi[a]); g.lineTo(...citta.nodi[b]); }
    g.stroke();
  }
  g.textAlign = 'center';
  if (!daLontano(v.k, px)) for (const [t, x, y, tipo] of citta.scritte) {
    g.font = `${tipo === 'acqua' ? 'italic ' : 'bold '}${px * 0.8 * u}px "B612", sans-serif`;
    g.lineWidth = 3 * u; g.strokeStyle = C.terra; g.strokeText(t, x, y);
    g.fillStyle = tipo === 'acqua' ? C.fiume : chiara ? '#9a4d12' : C.vie[2]; g.fillText(t, x, y);
  }
  for (const co of nomiVisibili(citta, v.k, px)) {
    const [dx, dy] = nomeComune(co, v.k, px);
    g.font = `bold ${px * (co.raggio > 18 ? 1.1 : 0.95) * u}px "B612", sans-serif`;
    const x = co.pos[0] + dx * u, y = co.pos[1] + dy * u;
    g.lineWidth = 4 * u; g.strokeStyle = C.terra; g.strokeText(co.nome, x, y);
    g.fillStyle = C.nomi; g.fillText(co.nome, x, y);
  }
  for (const o of citta.ospedali) {
    const p = citta.luoghi[o.nodo], q = px * (daLontano(v.k, px) ? 0.42 : 0.62) * u;
    g.fillStyle = '#f4f7f8'; g.fillRect(p[0] - q, p[1] - q, q * 2, q * 2);
    g.fillStyle = '#d6362c'; g.fillRect(p[0] - q * 0.7, p[1] - q * 0.22, q * 1.4, q * 0.44); g.fillRect(p[0] - q * 0.22, p[1] - q * 0.7, q * 0.44, q * 1.4);
  }
  fondoCache = { chiave, c };
  return c;
}

/** Un'etichetta disegnata: serve a capire che cosa si tocca. */
export interface Targa { tipo: 'mezzo' | 'evento'; id: string; x: number; y: number; w: number; h: number }

export function disegnaMappa(g: CanvasRenderingContext2D, w: number, h: number, t: Turno, o: { v: Vista; px: number; scelta?: string; mezzi?: Set<string>; tempo: number; veloce?: boolean; chiara?: boolean }): Targa[] {
  const targhe: Targa[] = [];
  const { v, px } = o;
  g.save();
  g.beginPath(); g.rect(0, 0, w, h); g.clip();
  if (o.veloce) { // schermi 3D: niente cache condivisa con la mappa grande
    const prima = fondoCache;
    g.drawImage(fondo3D(t.citta, w, h, v, px, o.chiara), 0, 0);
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
  const occupati: [number, number, number, number][] = nomiVisibili(t.citta, v.k, px).map((co) => {
    const q = P(co.pos), [dx, dy] = nomeComune(co, v.k, px);
    return [q[0] + dx, q[1] + dy - px * 0.4, co.nome.length * px * 0.36, px * 0.6];
  });
  g.textBaseline = 'middle';
  for (const m of t.s.mezzi) {
    const p = P(m.pos), x = p[0];
    if (x < -px * 4 || x > w + px * 4 || p[1] < -px * 6 || p[1] > h + px * 4) continue;
    if ((o.veloce || (!t.aperti().length && daLontano(v.k, px))) && m.stato === 'libero') { g.fillStyle = COL_MEZZO[m.tipo]; g.beginPath(); g.arc(x, p[1], px * (o.chiara ? 0.3 : 0.24), 0, 7); if (o.chiara) { g.fillStyle = '#1d5fb0'; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke(); } g.fill(); continue; } // sugli schermi della sala i mezzi fermi sono punti
    let y = p[1] + (m.stato === 'libero' ? px * 1.3 : 0);
    const testo = w < px * 18 || v.k < px / 14 ? m.id[0] + m.id.split(' ')[1] : m.id, scelto = o.mezzi?.has(m.id);
    g.font = `bold ${px * 0.86}px "B612", sans-serif`;
    g.textAlign = 'center';
    const tw = g.measureText(testo).width + px * 0.7, urta = () => occupati.some((b) => Math.abs(b[0] - x) < b[2] + tw / 2 && Math.abs(b[1] - y) < b[3] + px * 0.62);
    for (let i = 0; i < 24 && urta(); i++) y += px * 0.3;
    occupati.push([x, y, tw / 2, px * 0.62]);
    targhe.push({ tipo: 'mezzo', id: m.id, x: x - tw / 2, y: y - px * 0.6, w: tw, h: px * 1.2 });
    const attivo = m.stato !== 'libero';
    g.beginPath(); g.roundRect(x - tw / 2, y - px * 0.6, tw, px * 1.2, px * 0.25);
    g.fillStyle = scelto ? '#ffffff' : attivo ? COL_MEZZO[m.tipo] : '#14232a'; g.fill();
    g.strokeStyle = o.chiara ? '#22303a' : scelto ? '#ffffff' : COL_MEZZO[m.tipo]; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = scelto || attivo ? '#0b1216' : COL_MEZZO[m.tipo]; g.fillText(testo, x, y + px * 0.04);
  }
  // eventi, sopra a tutto
  for (const c of t.aperti()) {
    const caso = t.caso(c.id), d = t.destinazione(c), scelto = c.id === o.scelta;
    if (caso.rete === 'mobile') { // cerchio di incertezza della posizione del telefono
      const p = P(caso.pos), r = Math.max(px * 0.9, (caso.raggio / 100) * v.k * 2.2);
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
function fondo3D(citta: Citta, w: number, h: number, v: Vista, px: number, chiara = false) {
  const k = `${w}x${h}`;
  let c = cache3D.get(k);
  if (!c) { fondoCache = null; c = fondo(citta, w, h, v, px, chiara); cache3D.set(k, c); }
  return c;
}
