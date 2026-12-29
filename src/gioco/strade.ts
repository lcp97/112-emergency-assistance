import type { Citta, Punto } from './tipi.ts';

export const dist = (a: Punto, b: Punto) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function proietta(p: Punto, a: Punto, b: Punto): Punto {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return [a[0] + dx * t, a[1] + dy * t];
}

export class Strade {
  private vicini = new Map<string, [string, number][]>();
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

  /** Percorso stradale tra due punti qualsiasi, come spezzata. */
  percorso(da: Punto, a: Punto): Punto[] {
    const s = this.aggancia(da), e = this.aggancia(a);
    if ((s.a === e.a && s.b === e.b) || dist(s.q, e.q) < 1) return [da, s.q, e.q, a];
    const N = this.citta.nodi;
    const costo = new Map<string, number>(), prima = new Map<string, string>();
    for (const n of [s.a, s.b]) costo.set(n, dist(s.q, N[n]));
    const visti = new Set<string>();
    for (;;) {
      let n = '', c = Infinity;
      for (const [k, v] of costo) if (!visti.has(k) && v < c) { n = k; c = v; }
      if (!n) break;
      visti.add(n);
      for (const [m, d] of this.vicini.get(n)!) {
        if (c + d < (costo.get(m) ?? Infinity)) { costo.set(m, c + d); prima.set(m, n); }
      }
    }
    const fine = costo.get(e.a)! + dist(N[e.a], e.q) < costo.get(e.b)! + dist(N[e.b], e.q) ? e.a : e.b;
    const nodi: Punto[] = [];
    for (let n: string | undefined = fine; n; n = prima.get(n)) nodi.unshift(N[n]);
    return [da, s.q, ...nodi, e.q, a];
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
