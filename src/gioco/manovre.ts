import dati from '../../data/manovre.json' with { type: 'json' };

/**
 * Istruzioni salvavita da guidare al telefono. Tutto parte da data/manovre.json: quattro meccaniche (ritmo, serie, tieni, onda) che
 * ogni battuta di un caso può avviare con `"manovra": "id"`. Nessuna grafica qui: solo tempi e qualità, da 0 a 1.
 */
export interface DatiManovra {
  id: string; tipo: 'ritmo' | 'serie' | 'tieni' | 'onda'; titolo: string; tasto: string; partenza?: number; zona?: [number, number]; riposo?: number; colpi?: number; sec?: number;
  frasi: { inizio: string; piano?: string[]; forte?: string[]; bene?: string[]; su?: string; giu?: string };
}
export const MANOVRE = dati as DatiManovra[];
/** t: secondi reali; q/n: qualità accumulata; bpm: ritmo di chi massaggia; colpi: tocchi contati; carica: quanto è fatta. */
export interface StatoManovra { id: string; t: number; q: number; n: number; bpm: number; colpi: number; carica: number; ultimo: number; giu: boolean; toccata: boolean; finita: boolean }

export const datiManovra = (id: string) => MANOVRE.find((m) => m.id === id)!;
export const nuovaManovra = (id: string): StatoManovra => ({ id, t: 0, q: 0, n: 0, bpm: datiManovra(id).partenza ?? 0, colpi: 0, carica: 0, ultimo: -9, giu: false, toccata: false, finita: false });
export const lunga = (m: StatoManovra) => datiManovra(m.id).tipo === 'ritmo';
/** Il giocatore la sta guidando in questo momento. */
export const seguita = (m: StatoManovra) => m.t - m.ultimo < 3 || m.giu;
export const qualita = (m: StatoManovra) => (m.n > 0 ? Math.max(0, Math.min(1, m.q / m.n)) : 0.4);

/** 1 dentro la zona, poi cala fino a zero 30 battiti più in là. */
export const bonta = (d: DatiManovra, bpm: number) => { const [a, b] = d.zona!; return Math.max(0, 1 - Math.max(a - bpm, bpm - b, 0) / 30); };
/** Nell'onda: vero durante la contrazione. */
export const spinge = (d: DatiManovra, t: number) => t % d.sec! > d.sec! * 0.42;

export function tocca(m: StatoManovra) {
  const d = datiManovra(m.id), passo = m.t - m.ultimo;
  if (m.finita) return;
  m.toccata = true;
  if (d.tipo === 'ritmo') {
    if (passo < 0.18) return; // doppio tocco involontario
    if (passo < 1.3) m.bpm += (60 / passo - m.bpm) * 0.34;
    m.ultimo = m.t;
  } else if (d.tipo === 'serie') {
    if (passo < 0.12) return;
    m.colpi++; m.n++;
    m.q += m.ultimo > 0 && passo < 0.4 ? 0.45 : 1; // troppo in fretta: colpetti, non colpi
    m.ultimo = m.t;
    if (m.colpi >= d.colpi!) m.finita = true;
  }
}
export function premi(m: StatoManovra, giu: boolean) { if (!m.finita) { m.giu = giu; if (giu) { m.toccata = true; m.ultimo = m.t; } } }

export function avanzaManovra(m: StatoManovra, dt: number) {
  if (m.finita) return;
  const d = datiManovra(m.id);
  m.t += dt;
  if (d.tipo === 'ritmo') {
    if (m.t - m.ultimo > 2) m.bpm += Math.sign(d.riposo! - m.bpm) * Math.min(Math.abs(d.riposo! - m.bpm), 2.4 * dt); // senza guida ci si stanca
    m.q += bonta(d, m.bpm) * dt; m.n += dt;
  } else if (d.tipo === 'serie') {
    if (m.t > (m.colpi ? 14 : 9)) { m.finita = true; if (!m.colpi) { m.q = 0.4; m.n = 1; } } // fa da sé, contando a modo suo
  } else if (d.tipo === 'tieni') {
    m.carica = Math.max(0, Math.min(1, m.carica + (m.giu ? dt / d.sec! : m.toccata ? -dt * 0.09 : 0)));
    if (m.toccata) { m.n += dt; if (m.giu) m.q += dt; }
    if (m.carica >= 1 || m.t > d.sec! * (m.toccata ? 4 : 1.4)) m.finita = true;
  } else {
    if (m.toccata) { m.n += dt; if (m.giu === spinge(d, m.t)) m.q += dt; }
    m.carica = Math.min(1, m.t / (d.sec! * d.colpi!));
    if (m.carica >= 1) m.finita = true;
  }
  if (m.finita) m.giu = false;
}
