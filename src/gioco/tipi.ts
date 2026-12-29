import type { StatoBisogni } from './bisogni.ts';

export type Punto = [number, number];
export type Codice = 'bianco' | 'verde' | 'giallo' | 'rosso';
export type TipoMezzo = 'MSB' | 'MSI' | 'MSA' | 'AUTO' | 'ELI';
export type Cura = 'ps' | 'cuore' | 'ictus' | 'trauma' | 'parto';
export type Ente = 'FFO' | 'VVF' | 'GM';

export interface Battuta { id: string; op: string; r: string; se?: string[]; no?: string[]; da?: string[]; p?: number; nota?: string }
export interface EventoCaso { dopo: string[]; no?: string[]; sec: number; r: string; da?: string[] }
export interface Soluzione {
  tipo: string; codici?: Partial<Record<Codice, number>>; mezzi?: TipoMezzo[][]; extra?: number; enti?: Ente[]; ente?: Ente;
  tempi?: [number, number]; ipa?: string[]; vitali?: string[]; chiave: string[]; coscienza?: string; respiro?: string; persone?: number;
}
export interface Caso {
  id: string; titolo: string; ora: string; genere: 'soccorso' | 'impropria' | 'ente'; voce: string; chiamante: string; numero: string;
  rete: string; pos: Punto; raggio: number; pazienza: number; max_attesa: number; elisuperficie?: boolean; /** reparto che serve al paziente più grave */ cura?: Cura;
  indirizzi: { t: string; ok?: boolean; pos?: Punto }[]; apertura: string; battute: Battuta[]; eventi?: EventoCaso[]; arrivo?: string;
  trasporti?: number; soluzione: Soluzione; esiti: { bene: string; parziale: string; male: string }; impara: string;
}
/** Geografia vera, costruita da strumenti/geografia.py. 1 unità = 100 metri. */
export interface Citta {
  nome: string; /** x0, y0, x1, y1 */ vista: [number, number, number, number]; nodi: Record<string, Punto>; luoghi: Record<string, Punto>; strade: [string, string, number][];
  comuni: { nome: string; pos: Punto; raggio: number }[]; laghi: Punto[][]; fiumi: Punto[][]; scritte: [string, number, number, string][];
  ospedali: { nome: string; breve: string; nodo: string; cure: Cura[] }[]; mezzi: { id: string; tipo: TipoMezzo; nodo: string }[];
  tipi_mezzo: Record<TipoMezzo, { nome: string; sigla: string; equip: string }>;
}

export type StatoChiamata = 'futura' | 'squilla' | 'attiva' | 'attesa' | 'persa' | 'chiusa';
export interface Riga { chi: 'op' | 'ch' | 'sis'; testo: string; ora: number }
export interface Scheda { indirizzo: number | null; tipo: string; coscienza: string; respiro: string; persone: number; codice: Codice | '' }
export interface VoceEsito { nome: string; punti: number; max: number; nota: string }
export interface Esito {
  punti: number; livello: 'bene' | 'parziale' | 'male'; testo: string; voci: VoceEsito[]; errori: string[];
  risposta: number | null; invio: number | null; arrivo: number | null;
}
export interface Chiamata {
  id: string; /** numero stabile dell'evento, 0 finché nessuno risponde */ n: number; stato: StatoChiamata; linea: number; tSquillo: number; tRisposta: number; tStato: number; tChiusa: number;
  usate: string[]; flag: Record<string, number>; eventi: number[]; trasc: Riga[]; scheda: Scheda; mezzi: string[]; enti: Ente[];
  trasferita: Ente | ''; tInvio: number; tArrivo: number; errori: string[]; richiami: number; indirizzoSbagliato: boolean; trasportati: number; tAspetta: number;
  /** Tempo di missione prima dell'arrivo, e quanto di quel tempo con codice e posizione validi. */
  missione: { t: number; codice: number; posizione: number }; esito: Esito | null;
}
export type StatoMezzo = 'libero' | 'partenza' | 'viaggio' | 'cerca' | 'posto' | 'trasporto' | 'ospedale' | 'rientro';
export interface Mezzo {
  id: string; tipo: TipoMezzo; nodo: string; stato: StatoMezzo; pos: Punto; via: Punto[]; fatto: number; t: number; vel: number; evento: string;
}
export interface Stato {
  versione: number; ora: number; chiamate: Chiamata[]; attiva: string; mezzi: Mezzo[]; log: { ora: number; testo: string; tono: string }[];
  parla: number; finito: boolean; record: number; bisogni?: StatoBisogni;
}
