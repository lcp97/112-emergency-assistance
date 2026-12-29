/** Salvataggio locale. In un iframe sandbox localStorage può lanciare eccezioni: in quel caso si gioca senza salvare. */
const P = '112notte.';
export function leggi<T>(k: string, base: T): T {
  try { const v = localStorage.getItem(P + k); return v ? (JSON.parse(v) as T) : base; } catch { return base; }
}
export function scrivi(k: string, v: unknown): boolean {
  try { if (v === null) localStorage.removeItem(P + k); else localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; }
}
