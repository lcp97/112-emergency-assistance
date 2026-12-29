import type { Citta, Punto } from './tipi.ts';

export const dist = (a: Punto, b: Punto) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function proietta(p: Punto, a: Punto, b: Punto): Punto {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return [a[0] + dx * t, a[1] + dy * t];
}

const VICINO = 30; // 3 km

export class Strade {
  private vicini = new Map<string, [string, number][]>();
  private alberi = new Map<string, { e: ReturnType<Strade['aggancia']>; costo: Map<string, number>; verso: Map<string, string> }>();
  citta: Citta;
  constructor(citta: Citta) {
    this.citta = citta;
    for (const n of Object.keys(citta.nodi)) this.vicini.set(n, []);
    for (const [a, b] of citta.strade) {
      const d = dist(citta.nodi[a], citta.nodi[b]);
      this.vicini.get(a)!.push([b, d]);
      this.vicini.get(b)!.push([a, d]);
    }
  }

  private aggancia(p: Punto) {
    let meglio = { q: p, a: '', b: '', d: Infinity };
    for (const [a, b] of this.citta.strade) {
      const q = proietta(p, this.citta.nodi[a], this.citta.nodi[b]);
      const d = dist(p, q);
      if (d < meglio.d) meglio = { q, a, b, d };
    }
    return meglio;
  }

  /** Distanze di tutti i nodi da un punto: le usano tutti i mezzi, quindi si calcolano una volta sola. */
  private albero(a: Punto) {
    const chiave = a[0].toFixed(1) + ',' + a[1].toFixed(1), pronto = this.alberi.get(chiave);
    if (pronto) return pronto;
    const N = this.citta.nodi, e = this.aggancia(a), costo = new Map<string, number>(), verso = new Map<string, string>(), visti = new Set<string>();
    const coda: [number, string][] = [];
    const metti = (c: number, n: string) => { let i = coda.length; coda.push([c, n]); while (i > 0) { const p = (i - 1) >> 1; if (coda[p][0] <= c) break; coda[i] = coda[p]; i = p; } coda[i] = [c, n]; };
    const togli = () => {
      const cima = coda[0], x = coda.pop()!;
      if (coda.length) { let i = 0; for (;;) { let f = 2 * i + 1; if (f >= coda.length) break; if (f + 1 < coda.length && coda[f + 1][0] < coda[f][0]) f++; if (coda[f][0] >= x[0]) break; coda[i] = coda[f]; i = f; } coda[i] = x; }
      return cima;
    };
    for (const n of [e.a, e.b]) { const c = dist(e.q, N[n]); if (c < (costo.get(n) ?? Infinity)) { costo.set(n, c); metti(c, n); } }
    while (coda.length) {
      const [c, n] = togli();
      if (visti.has(n)) continue;
      visti.add(n);
      for (const [m, d] of this.vicini.get(n)!) if (c + d < (costo.get(m) ?? Infinity)) { costo.set(m, c + d); verso.set(m, n); metti(c + d, m); }
    }
    const x = { e, costo, verso };
    if (this.alberi.size > 60) this.alberi.clear();
    this.alberi.set(chiave, x);
    return x;
  }

  /** Percorso stradale tra due punti qualsiasi, come spezzata. */
  percorso(da: Punto, a: Punto): Punto[] {
    const dritto = dist(da, a);
    if (dritto < VICINO) return dritto < 0.01 ? [da, a] : [da, [a[0], da[1]], a]; // dentro una città: a isolati, le vie minori non sono nei dati
    const N = this.citta.nodi, { e, costo, verso } = this.albero(a), s = this.aggancia(da);
    if ((s.a === e.a && s.b === e.b) || dist(s.q, e.q) < 1) return [da, s.q, e.q, a];
    const via: Punto[] = [];
    for (let n: string | undefined = dist(s.q, N[s.a]) + costo.get(s.a)! < dist(s.q, N[s.b]) + costo.get(s.b)! ? s.a : s.b; n; n = verso.get(n)) via.push(N[n]);
    return [da, s.q, ...via, e.q, a];
  }

  static lunghezza(v: Punto[]) {
    let l = 0;
    for (let i = 1; i < v.length; i++) l += dist(v[i - 1], v[i]);
    return l;
  }

  static lungo(v: Punto[], d: number): Punto {
    for (let i = 1; i < v.length; i++) {
      const l = dist(v[i - 1], v[i]);
      if (d <= l && l > 0) return [v[i - 1][0] + (v[i][0] - v[i - 1][0]) * d / l, v[i - 1][1] + (v[i][1] - v[i - 1][1]) * d / l];
      d -= l;
    }
    return v[v.length - 1];
  }
}
