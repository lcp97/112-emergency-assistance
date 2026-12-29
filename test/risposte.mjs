// node risposte.mjs dist: in ogni telefonata tutte le risposte devono stare sullo schermo senza scorrere, su telefono.
import { readFileSync } from 'node:fs';
import { avvia, pagina, servi } from './browser.mjs';
const casi = ['casi', 'casi_notte'].flatMap((x) => JSON.parse(readFileSync(new URL(`../data/${x}.json`, import.meta.url), 'utf8')).map((c) => c.id));
const s = await servi(process.argv[2]), b = await avvia();
await Promise.all(['verticale', 'orizzontale', 'pc'].map(async (d) => {
  const { f } = await pagina(b, s.url, d);
  const r = await f.evaluate((tutti) => {
    const g = window.__112, I = g.I, out = []; g.prova.programma = tutti.map((id, i) => ({ id, ora: `23:${String(i).padStart(2, '0')}` })); I.azioniGioco.nuovo(); let t = g.turno; t.guidata = t.fermo = true; t.s.ora = 60; I.vai('banco', 'scheda'); let stati = 0;
    for (const c of t.s.chiamate) { t.squilla(c.id); t.rispondi(c.id);
      for (let i = 0; i < 12; i++) { t.salta(); I.disegna(true); const e = [...document.querySelectorAll('#banco .scelta')].at(-1), T = document.querySelector('#banco .telefonata').getBoundingClientRect(); if (e) { stati++; const x = e.getBoundingClientRect().bottom - Math.min(T.bottom, innerHeight), y = [...document.querySelectorAll('#banco .scelte, #banco .telefonata')].reduce((a, q) => a + q.scrollHeight - q.clientHeight, 0); if (x > 0 || y > 1) out.push([c.id, i, t.scelte().length, Math.round(Math.max(x, y))]); }
        const b = t.scelte().find((q) => (q.p ?? 0) >= 0); if (!b) break; t.scegli(b.id); }
      t.salta(); t.chiudi(); }
    return [stati, out]; }, casi);
  console.log(d, `${r[0]} schermate, ${r[1].length} da scorrere`, JSON.stringify(r[1]));
}));
await b.close(); s.chiudi();
