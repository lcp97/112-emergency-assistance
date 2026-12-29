import dati from '../../data/titoli.json' with { type: 'json' };
import type { Turno } from './turno.ts';
import { qualita } from './manovre.ts';

/** Pagella di fine turno. I titoli sono in data/titoli.json: ognuno vale quando tutte le misure in `se` stanno tra i due estremi. */
export interface Titolo { nome: string; testo: string; peso: number; se: Record<string, number[]> }
export const TITOLI = dati.titoli as unknown as Titolo[];

export function misure(t: Turno): Record<string, number> {
  const cs = t.s.chiamate, n = cs.length || 1, k = t.s.stat ?? {}, b = t.bisogni.s.conti, m: Record<string, number> = {};
  const livello = (l: string) => cs.filter((c) => c.esito?.livello === l).length, ris = cs.filter((c) => c.esito?.risposta != null);
  m.punti = Math.round(cs.reduce((a, c) => a + (c.esito?.punti ?? 0), 0) / n);
  m.bene = livello('bene'); m.male = livello('male');
  m.risposteP = Math.round((ris.length / n) * 100);
  m.attesa = ris.length ? Math.round(ris.reduce((a, c) => a + c.esito!.risposta!, 0) / ris.length) : 9999;
  m.conBisogni = t.bisogni.attivi ? 1 : 0;
  for (const x of ['caffe', 'bagno', 'sonno', 'vescica']) m[x] = b[x] ?? 0;
  m.sarcasmi = k.sarcasmi ?? 0; m.richiami = k.richiami ?? 0; m.radio = k.radio ?? 0;
  m.occasioni = cs.filter((c) => c.tRisposta && t.caso(c.id).battute.some((x) => x.sarcasmo)).length;
  m.mezzi = cs.reduce((a, c) => a + c.mezzi.length, 0);
  m.sprechi = cs.filter((c) => t.caso(c.id).genere === 'impropria' && c.mezzi.length).length;
  const nas = cs.filter((c) => t.caso(c.id).nascosta);
  m.nascosteBene = nas.filter((c) => c.esito?.livello === 'bene').length; m.nascosteMale = nas.filter((c) => c.esito?.livello === 'male' && c.tRisposta).length;
  const r = cs.flatMap((c) => Object.values(c.manovre ?? {}).filter((x) => x.id === 'rcp'));
  if (r.length) m.rcp = Math.round((r.reduce((a, x) => a + qualita(x), 0) / r.length) * 100);
  return m;
}

export function pagella(t: Turno) {
  const m = misure(t), veri = TITOLI.filter((x) => Object.entries(x.se).every(([k, [a, b]]) => m[k] !== undefined && m[k] >= a && m[k] <= b)).sort((a, b) => b.peso - a.peso);
  return { primo: veri[0], altri: veri.slice(1, 4), marta: dati.marta.find((x) => m.punti >= x.da)!.testo, m };
}
