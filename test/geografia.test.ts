/** Ogni via dei casi esiste nei dati OpenStreetMap salvati, nel comune scritto, e il segnaposto cade su quella via. */
import { readFileSync } from 'node:fs';
import { Strade, dist } from '../src/gioco/strade.ts';
import type { Caso, Citta, Punto } from '../src/gioco/tipi.ts';
const leggi = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
interface Via { comune?: string; nome?: string; strada?: string; tra?: string[]; osm: number[]; pos: Punto; punti: Punto[] }
const casi: Caso[] = [...leggi('casi'), ...leggi('casi_notte')], guida: Caso[] = leggi('guida').casi, citta: Citta = leggi('citta'), vie: Via[] = leggi('osm/vie').vie;
let errori = 0, n = 0;
const ok = (v: unknown, msg: string) => { n++; if (!v) { errori++; console.error('  ERRORE', msg); } };
const comune = (p: Punto) => [...citta.comuni].sort((a, b) => dist(a.pos, p) - dist(b.pos, p))[0].nome;

for (const c of [...casi, ...guida]) {
  ok(/^\d+ 555 \d+$/.test(c.numero), `${c.id}: numero di telefono non inventato: ${c.numero}`);
  if (!c.indirizzi.length) { ok(vie.some((v) => v.punti.some((p) => dist(p, c.pos) < 1)), `${c.id}: la posizione non cade su una via salvata`); continue; }
  for (const x of c.indirizzi) {
    const pos = x.ok ? c.pos : x.pos!, tratto = /^(SP) (\d+) tra (.+) e (.+)$/.exec(x.t), m = /^(?:.*, )?((?:Via|Viale|Corso|Piazza|Piazzale|Lungolago) [^,]*?)(?: \d+)?, ([^,]+)$/.exec(x.t);
    const v = tratto ? vie.find((q) => q.strada === tratto[1] + tratto[2] && q.tra!.join() === [tratto[3], tratto[4]].join()) : m && vie.find((q) => q.nome === m[1] && q.comune === m[2]);
    ok(v && v.osm.length, `${c.id}: «${x.t}» non è nei dati OpenStreetMap`);
    if (!v) continue;
    ok(Math.min(...v.punti.map((p) => dist(p, pos))) < 1, `${c.id}: il segnaposto di «${x.t}» è a più di 100 m dalla via`);
    if (m) ok(comune(pos) === m[2], `${c.id}: «${x.t}» sulla mappa risulta a ${comune(pos)}`);
  }
}
{ // la rete stradale collega tutto e le distanze sono credibili
  const s = new Strade(citta), L = citta.luoghi, km = (a: string, b: string) => Strade.lunghezza(s.percorso(L[a], L[b])) / 10;
  for (const a of Object.keys(L)) for (const b of Object.keys(L)) { const d = km(a, b), aria = dist(L[a], L[b]) / 10; ok(Number.isFinite(d) && d >= aria - 0.01 && d < aria * 2.4 + 4, `strada ${a} - ${b}: ${d.toFixed(1)} km, in linea d'aria ${aria.toFixed(1)}`); }
  for (const [a, b, min, max] of [['h-Novara', 'h-Vercelli', 20, 30], ['h-Novara', 'h-Biella', 48, 62], ['h-Verbania', 'h-Domodossola', 34, 46]] as [string, string, number, number][]) ok(km(a, b) > min && km(a, b) < max, `${a} - ${b}: ${km(a, b).toFixed(0)} km`);
}
for (const m of citta.mezzi) ok(citta.luoghi[m.nodo], `${m.id}: base sconosciuta`);
for (const cura of new Set(casi.map((c) => c.cura ?? 'ps'))) ok(citta.ospedali.some((o) => o.cure.includes(cura)), `nessun ospedale per ${cura}`);
console.log(errori ? `\n${errori} errori su ${n}` : `Geografia: ${n} controlli a posto`);
process.exit(errori ? 1 : 0);
