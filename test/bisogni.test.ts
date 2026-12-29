/** Sonno e vescica: ritmo, conseguenze e pause, senza grafica. */
import { readFileSync } from 'node:fs';
import { BISOGNI, Bisogni, PAUSE, type SegnaleBisogno } from '../src/gioco/bisogni.ts';
import { Turno, secondi } from '../src/gioco/turno.ts';

let errori = 0;
const ok = (c: boolean, m: string) => { if (!c) { errori++; console.error('  ERRORE', m); } };
const leggi = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const pausa = (id: string) => PAUSE.find((p) => p.id === id)!;

for (const b of BISOGNI) {
  const p = PAUSE.find((x) => x.id === b.pausa);
  ok(!!p && p.effetti[b.id] < 0, `${b.id}: la sua pausa non lo soddisfa`);
  ok(b.avviso < b.allarme && b.allarme < 1 && b.testi.pieno.length > 0, `${b.id}: soglie o testi`);
}

// Una notte curata: ci si alza al primo avviso.
{
  const b = new Bisogni(), giri: Record<string, number> = {};
  let guai = 0;
  for (let ora = 0; ora < 8 * 3600; ora += 5) {
    b.avanza(5, ora, true, (s) => { if (s.che === 'conseguenza') guai++; });
    for (const x of BISOGNI) if (b.grado(x) === 1) { b.soddisfa(pausa(x.pausa)); giri[x.pausa] = (giri[x.pausa] ?? 0) + 1; }
  }
  ok(guai === 0, 'chi si cura ha avuto un guaio');
  ok(giri.caffe >= 2 && giri.caffe <= 4 && giri.bagno >= 2 && giri.bagno <= 4, `troppe o troppo poche pause: ${JSON.stringify(giri)}`);
  console.log('Notte curata:', JSON.stringify(giri));
}
// Una notte trascurata: qualche guaio, mai mentre si è al telefono.
{
  const b = new Bisogni(), visti: SegnaleBisogno[] = [];
  for (let ora = 0; ora < 8 * 3600; ora += 5) { const n = visti.length, libero = ora > 6 * 3600; b.avanza(5, ora, libero, (s) => visti.push(s)); if (!libero) ok(!visti.slice(n).some((s) => s.che === 'conseguenza'), 'guaio al telefono'); }
  const c = visti.filter((s) => s.che === 'conseguenza').map((s) => s.id);
  ok(c.includes('sonno') && c.includes('vescica'), 'nessuna conseguenza');
  ok(visti.some((s) => s.che === 'fine') && b.dorme <= 0, 'non si sveglia più');
  ok(b.livello('vescica') < 0.5, 'dopo l\'incidente la barra resta piena');
}
// Nel turno: salvataggi vecchi, notte guidata, telefono perso dormendo, risveglio a tocchi.
{
  const casi = leggi('casi'), citta = leggi('citta');
  const vecchio = JSON.parse(JSON.stringify(new Turno(casi, citta).s)); delete vecchio.bisogni;
  ok(new Turno(casi, citta, vecchio).bisogni.livello('sonno') > 0, 'salvataggio vecchio');
  const g = new Turno(casi, citta); g.guidata = true; const prima = g.bisogni.livello('sonno');
  for (let i = 0; i < 3000; i++) g.avanza(0.1);
  ok(g.bisogni.livello('sonno') === prima, 'nella notte guidata le barre si muovono');

  const dormi = (tocca: boolean) => {
    const t = new Turno(casi, citta);
    t.s.ora = secondi(casi[0].ora) - 60; t.bisogni.s.livelli.sonno = 1; t.bisogni.s.pieno.sonno = 1e4;
    for (let i = 0; i < 400 && t.s.chiamate[0].stato !== 'persa' && t.s.chiamate[0].stato !== 'attiva'; i++) {
      t.avanza(0.1);
      if (t.s.chiamate[0].stato === 'squilla') { if (tocca && i % 3 === 0) t.bisogni.scuoti(60, () => {}); if (t.bisogni.dorme <= 0 && tocca) t.rispondi(t.s.chiamate[0].id); }
    }
    return t.s.chiamate[0].stato;
  };
  ok(dormi(false) === 'persa', 'dormendo la telefonata non si perde');
  ok(dormi(true) === 'attiva', 'svegliandosi in tempo non si riesce a rispondere');
}
if (errori) { console.error(`Bisogni: ${errori} errori`); process.exit(1); }
console.log('Bisogni: tutto a posto');
