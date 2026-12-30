import dati from '../../data/bisogni.json' with { type: 'json' };

/**
 * Bisogni del protagonista. Tutto parte da data/bisogni.json: per aggiungerne uno (fame, freddo…) si scrive una voce in `bisogni`,
 * la pausa che lo soddisfa in `pause` e, se serve una scena nuova, i suoi passi in src/mondo/pause.ts. Barre, avvisi, salvataggio e rapporto si adeguano da soli.
 */
export interface Bisogno {
  id: string; nome: string; icona: string; /** pausa che lo soddisfa */ pausa: string; /** cosa succede quando la barra è piena */ pieno: 'dorme' | 'incidente';
  /** ore di gioco per riempirsi da zero */ ore: number; partenza: number; notte?: { dalle: string; alle: string; per: number }[];
  avviso: number; allarme: number; /** secondi di gioco a barra piena prima della conseguenza */ tregua: number; durata?: number; dopo: number;
  testi: { avviso: string; allarme: string; pieno: string[]; fine?: string[]; colleghi?: string[] };
}
export interface Pausa { id: string; nome: string; luogo: string; effetti: Record<string, number>; fatto: string }
export const BISOGNI = dati.bisogni as Bisogno[], PAUSE = dati.pause as Pausa[];

export interface StatoBisogni { livelli: Record<string, number>; pieno: Record<string, number>; detti: Record<string, number>; conti: Record<string, number> }
export type SegnaleBisogno = { t: 'bisogno'; id: string; che: 'avviso' | 'allarme' | 'conseguenza' | 'fine'; volta: number };

const secondi = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return ((h * 60 + m - 22 * 60 + 1440) % 1440) * 60; };
export const statoNuovo = (): StatoBisogni => ({ livelli: Object.fromEntries(BISOGNI.map((b) => [b.id, b.partenza])), pieno: {}, detti: {}, conti: {} });

export class Bisogni {
  s: StatoBisogni;
  /** Spenti nella Notte guidata e da Opzioni. */
  attivi = true;
  /** Pausa in corso: il protagonista è lontano dalla scrivania. */
  pausa = '';
  /** Secondi di gioco che mancano al risveglio. */
  dorme = 0;
  private chiDorme = '';
  /** Stanchezza portata da casa (0-1): il sonno corre di più. Colleghi svegli: il pisolino dura meno. */
  stanco = 0;
  scorcia = 1;

  constructor(s?: StatoBisogni) {
    this.s = s ?? statoNuovo();
    for (const b of BISOGNI) this.s.livelli[b.id] ??= b.partenza; // un bisogno aggiunto dopo il salvataggio
  }

  livello(id: string) { return this.s.livelli[id] ?? 0; }
  /** 0 tranquillo, 1 si fa sentire, 2 urgente. */
  grado(b: Bisogno) { const l = this.livello(b.id); return l >= b.allarme ? 2 : l >= b.avviso ? 1 : 0; }

  /** `libero` = nessuno al telefono: le conseguenze non arrivano mai mentre si parla con qualcuno. */
  avanza(passo: number, ora: number, libero: boolean, segnala: (s: SegnaleBisogno) => void) {
    if (!this.attivi) return;
    const s = this.s;
    if (this.dorme > 0) {
      this.dorme -= passo;
      if (this.dorme <= 0) this.sveglia(segnala);
    }
    for (const b of BISOGNI) {
      if (this.chiDorme === b.id) continue;
      const per = b.notte?.find((n) => ora >= secondi(n.dalle) && ora < secondi(n.alle))?.per ?? 1;
      const l = s.livelli[b.id] = Math.min(1, s.livelli[b.id] + (passo * per * (b.pieno === 'dorme' ? 1 + 0.45 * this.stanco : 1)) / (b.ore * 3600)), g = this.grado(b);
      if (g > (s.detti[b.id] ?? 0)) { s.detti[b.id] = g; segnala({ t: 'bisogno', id: b.id, che: g === 2 ? 'allarme' : 'avviso', volta: 0 }); }
      if (l < 1) { s.pieno[b.id] = 0; continue; }
      s.pieno[b.id] = (s.pieno[b.id] ?? 0) + passo;
      if (s.pieno[b.id] < b.tregua || !libero || this.pausa || this.dorme > 0) continue;
      const volta = s.conti[b.id] = (s.conti[b.id] ?? 0) + 1;
      if (b.pieno === 'dorme') { this.dorme = (b.durata ?? 300) * this.scorcia; this.chiDorme = b.id; } else this.metti(b.id, b.dopo);
      segnala({ t: 'bisogno', id: b.id, che: 'conseguenza', volta });
    }
  }

  /** Ogni tocco accorcia il pisolino. */
  scuoti(sec: number, segnala: (s: SegnaleBisogno) => void) {
    if (this.dorme <= 0) return;
    this.dorme -= sec;
    if (this.dorme <= 0) this.sveglia(segnala);
  }
  private sveglia(segnala: (s: SegnaleBisogno) => void) {
    const b = BISOGNI.find((x) => x.id === this.chiDorme)!;
    this.dorme = 0;
    this.chiDorme = '';
    this.metti(b.id, b.dopo);
    segnala({ t: 'bisogno', id: b.id, che: 'fine', volta: this.s.conti[b.id] });
  }

  /** Una battuta cattiva tiene svegli. */
  sfoga() { if (this.attivi) for (const b of BISOGNI) if (b.pieno === 'dorme') this.metti(b.id, this.livello(b.id) - 0.05); }

  /** Un sorso dalla tazza sul banco: aiuta poco, ed è freddo. */
  sorseggia() { if (this.attivi) for (const b of BISOGNI) if (b.pieno === 'dorme') this.metti(b.id, this.livello(b.id) - 0.03); }

  private metti(id: string, v: number) {
    this.s.livelli[id] = Math.min(1, Math.max(0, v));
    this.s.pieno[id] = 0;
    this.s.detti[id] = this.grado(BISOGNI.find((b) => b.id === id)!);
  }
  /** La pausa ha fatto effetto: caffè bevuto, bagno fatto. */
  soddisfa(p: Pausa) {
    for (const [id, d] of Object.entries(p.effetti)) this.metti(id, this.livello(id) + d);
    this.s.conti[p.id] = (this.s.conti[p.id] ?? 0) + 1;
  }
}
