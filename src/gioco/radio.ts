import dati from '../../data/radio.json' with { type: 'json' };
import type { Meteo } from './notti.ts';
import type { Mezzo, StatoMezzo } from './tipi.ts';

/** Radio con gli equipaggi: loro chiamano con una domanda, oppure li chiami tu. Testi ed effetti sono in data/radio.json. */
export interface RispostaRadio { op: string; r: string; /** secondi di ritardo (o di anticipo) */ tempo?: number; /** secondi in cui il mezzo non è disponibile */ fermo?: number; morale?: number; sarcasmo?: boolean }
export interface ChiamataRadio { id: string; quando: StatoMezzo; meteo?: Meteo; dopo?: string; testo: string; risposte: RispostaRadio[] }
export const CHIAMATE = dati.chiamate as unknown as ChiamataRadio[];
export type Domanda = 'dove' | 'svelti' | 'paziente' | 'bravi';
export const TU = dati.tu as unknown as Record<Domanda, { op: string; r: string[] | Record<string, string[]>; tempo?: number; morale?: number }>;
export const ZITTO = dati.zitto;

export interface StatoRadio {
  /** equipaggio che aspetta risposta */ attesa: { mezzo: string; id: string; da: number } | null; fatte: string[]; morale: Record<string, number>; fermi: Record<string, number>;
  /** missioni già sorteggiate e solleciti già fatti */ provate: string[]; sollecitati: string[]; ultima: number; n: number;
}
export const radioNuova = (): StatoRadio => ({ attesa: null, fatte: [], morale: {}, fermi: {}, provate: [], sollecitati: [], ultima: 0, n: 0 });
export const chiamata = (id: string) => CHIAMATE.find((c) => c.id === id)!;

/** Che cosa ha senso chiedere a un equipaggio adesso. */
export function domande(m: Mezzo, s: StatoRadio): Domanda[] {
  const v: Domanda[] = [];
  if (m.stato !== 'libero') v.push('dove');
  if (m.stato === 'posto' || m.stato === 'trasporto') v.push('paziente');
  if ((m.stato === 'partenza' || m.stato === 'viaggio') && !s.sollecitati.includes(m.id + m.evento)) v.push('svelti');
  if (m.stato === 'trasporto' || m.stato === 'ospedale' || m.stato === 'rientro') v.push('bravi');
  return v;
}
