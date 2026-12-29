import dati from '../../data/notti.json' with { type: 'json' };
import type { Caso, Punto } from './tipi.ts';

/** Le notti possibili. Tutto parte da data/notti.json: una voce nuova compare da sola nel menu. Le chiamate vengono da casi.json e casi_notte.json. */
export interface Notte {
  id: string; nome: string; sotto: string; meteo: Meteo; /** quanto vanno i mezzi rispetto al solito, e a nord del lago d'Orta */ velocita?: number; nord?: number;
  /** perché l'elicottero non vola */ elicottero?: string; soccorsi: number; leggere: number; fisse?: { id: string; ora?: string }[]; /** ore senza altre chiamate */ vuoto?: [string, string]; inizio: string[];
}
/** Quanto si lavora: moltiplica le chiamate e decide quante arrivano insieme. */
export type Intensita = 'tranquilla' | 'normale' | 'pesante';
export const INTENSITA: Record<Intensita, { nome: string; sotto: string; per: number }> = {
  tranquilla: { nome: 'Tranquilla', sotto: 'Poche chiamate, una alla volta', per: 0.6 }, normale: { nome: 'Normale', sotto: 'Ogni tanto due insieme', per: 1 }, pesante: { nome: 'Pesante', sotto: 'Linee piene, caffè doppio', per: 1.4 },
};
export type Meteo = 'pioggia' | 'nebbia' | 'neve' | 'botti' | 'luna';
export const NOTTI = dati as unknown as Notte[];
export const notte = (id?: string) => NOTTI.find((n) => n.id === id) ?? NOTTI[0];
export interface Programma { id: string; ora: string }

const NORD = 480; // più a nord di questa linea: Omegna, Verbania, Domodossola
export const fattore = (n: Notte, p: Punto) => (p[1] < NORD ? n.nord : undefined) ?? n.velocita ?? 1;

const min = (h: string) => { const [a, b] = h.split(':').map(Number); return (a * 60 + b - 22 * 60 + 1440) % 1440; };
const hhmm = (m: number) => { const x = Math.round(m) + 22 * 60; return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const UNO = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'], DIECI = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta'];
const cifra = (n: number) => (n < 20 ? UNO[n] : (n % 10 === 1 || n % 10 === 8 ? DIECI[Math.floor(n / 10)].slice(0, -1) : DIECI[Math.floor(n / 10)]) + (n % 10 === 3 ? 'tré' : UNO[n % 10]));
/** «le tre e ventitré», «mezzanotte e dieci». */
export function aVoce(ora: string) {
  const [h, m] = ora.split(':').map(Number), H = h % 12, q = m ? ` e ${m === 1 ? 'un minuto' : cifra(m)}` : '';
  return (h === 0 ? 'mezzanotte' : H === 1 ? "l'una" : `le ${UNO[H]}`) + q;
}

/** Orari di partenza: la prima chiamata è leggera, due volte ne arrivano due insieme. */
const ORARI = [6, 31, 64, 108, 110, 157, 178, 206, 236, 284, 321, 323, 372, 409, 437];
function dado(seme: number) { let a = seme >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Sceglie le chiamate di una notte. `visti` conta quante volte ogni caso è già uscito: prima arrivano quelli nuovi. */
export function componi(n: Notte, casi: Caso[], seme: number, visti: Record<string, number> = {}, quanto: Intensita = 'normale'): Programma[] {
  const per = INTENSITA[quanto].per, soccorsi = Math.max(3, Math.round(n.soccorsi * per)), leggere = Math.round(n.leggere * per);
  const r = dado(seme), casiPer = new Map(casi.map((c) => [c.id, c]));
  const scelti: { c: Caso; fissa?: number }[] = [];
  const posto = (c: Caso) => !scelti.some((x) => x.c.id === c.id || (x.c.pos[0] === c.pos[0] && x.c.pos[1] === c.pos[1])); // mai due storie allo stesso indirizzo
  for (const f of n.fisse ?? []) scelti.push({ c: casiPer.get(f.id)!, fissa: f.ora ? min(f.ora) : undefined });
  const pesca = (quanti: number, tipo: (c: Caso) => boolean) => {
    const buoni = casi.filter((c) => !c.notti && tipo(c)).map((c) => ({ c, k: (visti[c.id] ?? 0) + r() * 0.95 })).sort((a, b) => a.k - b.k);
    for (const { c } of buoni) { if (quanti <= 0) return; if (posto(c)) { scelti.push({ c }); quanti--; } }
  };
  pesca(1, (c) => c.genere === 'ente');
  // una scemenza che nasconde un'emergenza c'è sempre
  if (!scelti.some((x) => x.c.nascosta)) pesca(1, (c) => !!c.nascosta);
  pesca(soccorsi - scelti.filter((x) => x.c.genere === 'soccorso').length, (c) => c.genere === 'soccorso' && !c.nascosta);
  pesca(leggere - scelti.filter((x) => x.c.genere === 'impropria').length, (c) => c.genere === 'impropria');

  const fisse = scelti.filter((x) => x.fissa !== undefined), libere = scelti.filter((x) => x.fissa === undefined).map((x) => ({ c: x.c, k: min(x.c.ora) + (r() - 0.5) * 80 })).sort((a, b) => a.k - b.k).map((x) => x.c);
  const v = n.vuoto?.map(min), occupato = (m: number) => fisse.some((f) => Math.abs(f.fissa! - m) < 9) || (v && m > v[0] && m < v[1]);
  // tranquilla: mai due insieme; pesante: una terza coppia ravvicinata, e buchi più corti
  const base = quanto === 'tranquilla' ? ORARI.filter((m) => m !== 110 && m !== 323) : quanto === 'pesante' ? [...ORARI, 80, 238, 305] : ORARI;
  let orari = base.map((m) => m + (m === 110 || m === 323 || m === 238 ? 0 : Math.round((r() - 0.5) * 4))).filter((m) => !occupato(m)).sort((a, b) => a - b);
  for (let m = 45; orari.length < libere.length; m = (m + 37) % 445) if (!occupato(m) && !orari.some((o) => Math.abs(o - m) < 9)) orari = [...orari, m].sort((a, b) => a - b);
  while (orari.length > libere.length) orari.splice(1 + Math.floor(r() * (orari.length - 1)), 1);
  const scambia = (i: number, j: number) => { [libere[i], libere[j]] = [libere[j], libere[i]]; };
  if (libere[0]?.genere === 'soccorso') { const j = libere.findIndex((c) => c.genere !== 'soccorso'); if (j > 0) { const [c] = libere.splice(j, 1); libere.unshift(c); } }
  // Due emergenze insieme sì, due massaggi cardiaci insieme no: la seconda diventa una scemenza.
  for (let i = 1; i < orari.length; i++) if (orari[i] - orari[i - 1] < 9 && libere[i].genere === 'soccorso' && libere[i - 1].genere === 'soccorso' && libere[i].soluzione.vitali && libere[i - 1].soluzione.vitali) {
    const j = libere.findIndex((c, k) => k > i && c.genere !== 'soccorso'); if (j > 0) scambia(i, j);
  }
  return [...fisse.map((f) => ({ id: f.c.id, m: f.fissa! })), ...libere.map((c, i) => ({ id: c.id, m: orari[i] }))].sort((a, b) => a.m - b.m).map((x) => ({ id: x.id, ora: hhmm(x.m) }));
}

/** I casi pronti da giocare: orario della notte, ora detta a voce, obiettivi di tempo adatti al meteo. */
export function prepara(n: Notte, casi: Caso[], programma: Programma[]): Caso[] {
  return programma.map((p) => {
    const c = casi.find((x) => x.id === p.id)!, k = 1 / fattore(n, c.pos), detto = aVoce(p.ora);
    const battute = c.battute.map((b) => (/\{ora\}/.test(b.op + b.r) ? { ...b, op: b.op.replace('{ora}', detto), r: b.r.replace('{ora}', detto) } : b));
    return { ...c, ora: p.ora, battute, soluzione: c.soluzione.tempi ? { ...c.soluzione, tempi: c.soluzione.tempi.map((t) => Math.round(t * k)) as [number, number] } : c.soluzione };
  });
}
