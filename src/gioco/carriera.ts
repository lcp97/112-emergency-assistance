import dati from '../../data/carriera.json' with { type: 'json' };
import type { Intensita, Notte } from './notti.ts';
import type { Turno } from './turno.ts';
import { pagella } from './titoli.ts';

/**
 * Notti collegate: ognuna lascia stanchezza e cambia quanto si fidano i colleghi, e tra una e l'altra si sceglie come passare il giorno.
 * La stanchezza fa partire la barra del sonno più in alto e la fa correre; con la fiducia i colleghi coprono una linea che sta per cadere e ti svegliano prima.
 * Gradi, riposi e testi sono in data/carriera.json.
 */
export interface Riposo { id: string; nome: string; sotto: string; stanchezza: number; fiducia: number; testi: string[] }
export interface Grado { nome: string; notti: number; fiducia: number; testo: string }
export interface NottePassata { id: string; punti: number; bene: number; parziale: number; male: number; titolo: string; fiducia: number }
export interface Carriera {
  v: 1; seme: number; stanchezza: number; fiducia: number; notti: NottePassata[];
  /** tornati a casa: c'è da scegliere come passare il giorno */ casa: boolean; /** com'è andato l'ultimo giorno a casa */ giorno: string; /** che cosa hanno fatto i colleghi */ sala: string;
}
/** Quello che un turno si porta dietro dalla carriera. */
export interface Portato { stanchezza: number; fiducia: number; coperte: number; chiuso?: boolean }

export const RIPOSI = dati.riposi as Riposo[], GRADI = dati.gradi as Grado[];
export const VOCI_CARRIERA = { coperta: dati.coperta, gomitata: dati.gomitata };
const tra = (v: number, a = 0, b = 100) => Math.min(b, Math.max(a, Math.round(v)));
const uno = <T,>(v: T[], n: number) => v[((n % v.length) + v.length) % v.length];

export const nuovaCarriera = (seme: number): Carriera => ({ v: 1, seme, stanchezza: 10, fiducia: 45, notti: [], casa: false, giorno: '', sala: '' });
export const grado = (c: Carriera): Grado => [...GRADI].reverse().find((g) => c.notti.length >= g.notti && c.fiducia >= g.fiducia) ?? GRADI[0];
export const prossimoGrado = (c: Carriera): Grado | undefined => GRADI[GRADI.indexOf(grado(c)) + 1];

const mescola = (n: number) => { let t = (n + 0x6d2b79f5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** La notte che tocca: si comincia piano, poi si gira tra tutte senza ripetere la stessa. */
export function tocca(c: Carriera, notti: Notte[]): { notte: Notte; quanto: Intensita } {
  const n = c.notti.length;
  let ordine: Notte[] = [], ultima = '';
  for (let giro = 0; giro <= Math.floor(n / notti.length); giro++) {
    ordine = notti.map((x, i) => ({ x, k: mescola(c.seme + giro * 97 + i * 7919) })).sort((a, b) => a.k - b.k).map((o) => o.x);
    if (!giro) { // la prima è una notte qualunque, e la maxi-emergenza non arriva subito
      ordine = [notti[0], ...ordine.filter((x) => x !== notti[0])];
      const m = ordine.findIndex((x) => x.id === 'maxi'); if (m > 0 && m < 4) ordine.push(...ordine.splice(m, 1));
    } else if (ordine[0].id === ultima) ordine.push(ordine.shift()!);
    ultima = ordine.at(-1)!.id;
  }
  return { notte: ordine[n % notti.length], quanto: n === 0 ? 'tranquilla' : n % 4 === 3 ? 'pesante' : 'normale' };
}

export const porta = (c: Carriera): Portato => ({ stanchezza: c.stanchezza, fiducia: c.fiducia, coperte: c.fiducia >= 80 ? 2 : c.fiducia >= 60 ? 1 : 0 });

/** Fine turno: si torna a casa più stanchi, e in sala si sono fatti un'idea. */
export function chiudi(c: Carriera, t: Turno): Carriera {
  const cs = t.s.chiamate, g = pagella(t), n = (l: string) => cs.filter((x) => x.esito?.livello === l).length, punti = g.m.punti;
  const dorme = t.bisogni.s.conti.sonno ?? 0, d = tra((punti - 58) / 3 - dorme * 3, -14, 12), sala = d >= 3 ? dati.fiducia.su : d <= -3 ? dati.fiducia.giu : dati.fiducia.pari;
  const fatica = { tranquilla: 18, normale: 27, pesante: 38 }[t.s.intensita ?? 'normale'] ?? 27;
  return { ...c, stanchezza: tra(c.stanchezza + fatica), fiducia: tra(c.fiducia + d), casa: true, giorno: '', sala: uno(sala, c.notti.length + c.seme),
    notti: [...c.notti, { id: t.notte.id, punti, bene: n('bene'), parziale: n('parziale'), male: n('male'), titolo: g.primo.nome, fiducia: d }] };
}
/** Il giorno a casa. Sopra 85 di stanchezza decide Marta. */
export const sfinito = (c: Carriera) => c.stanchezza >= 85;
export function riposa(c: Carriera, id: string): Carriera {
  if (sfinito(c)) return { ...c, casa: false, stanchezza: 20, giorno: dati.forzato };
  const r = RIPOSI.find((x) => x.id === id) ?? RIPOSI[0];
  return { ...c, casa: false, stanchezza: tra(c.stanchezza + r.stanchezza), fiducia: tra(c.fiducia + r.fiducia), giorno: uno(r.testi, c.notti.length + c.seme) };
}
