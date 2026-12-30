import dati from '../../data/storie.json' with { type: 'json' };
import type { Turno } from './turno.ts';
import type { Esito } from './tipi.ts';

type Livello = Esito['livello'];

/** Com'è andata a finire: il seguito di ogni telefonata, giorni o mesi dopo. I testi sono in data/storie.json, per caso e per esito: [quando, che cosa]. */
export const STORIE = dati as unknown as Record<string, Record<Livello, [string, string]>>;

export interface Storia { id: string; chi: string; titolo: string; ora: string; livello: Livello; quando: string; testo: string; parte: string; grave: boolean }

/** Prima chi aveva bisogno di aiuto, nell'ordine della notte; poi gli altri. */
export function storie(t: Turno): Storia[] {
  const tutte = t.s.chiamate.flatMap((c): Storia[] => {
    const k = t.caso(c.id), x = c.esito;
    if (!x) return [];
    const nessuno = x.risposta === null, grave = k.genere !== 'impropria';
    const s = STORIE[nessuno && !grave ? '_nessuno' : k.id];
    if (!s) return [];
    const parte = x.livello === 'bene' ? '' : nessuno ? 'La telefonata non ha avuto risposta.' : x.errori[0] ?? '';
    return [{ id: k.id, chi: k.chiamante, titolo: k.titolo, ora: k.ora, livello: x.livello, quando: s[x.livello][0], testo: s[x.livello][1], parte, grave }];
  });
  return [...tutte.filter((s) => s.grave), ...tutte.filter((s) => !s.grave)];
}
