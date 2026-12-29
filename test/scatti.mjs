// node test/scatti.mjs dist foto [motore]: schermate difficili (quattro risposte, due linee, opzioni) senza giocare la notte.
import { avvia, pagina, servi, classica } from './browser.mjs';
const [dist, out, motore] = process.argv.slice(2);
const s = await servi(dist), b = await avvia(motore);
await Promise.all(['pc', 'orizzontale', 'verticale'].map(async (d) => {
  const { p, f, errori } = await pagina(b, s.url, d);
  const premi = (x) => f.locator(x).filter({ visible: true }).first().click();
  await classica(f); await premi('[data-a=nuovo]'); await premi('[data-a=notte]');
  await f.evaluate(() => { const g = window.__112, t = g.turno; t.s.ora = 14160 - 5; for (const c of t.s.chiamate) if (['farmacia', 'caduta', 'torace', 'arresto', 'scherzo', 'soffoca', 'muta'].includes(c.id)) { c.stato = 'chiusa'; c.esito = { punti: 50, livello: 'parziale', testo: '', voci: [], arrivo: null }; } });
  await f.waitForFunction(() => window.__112.turno.con('squilla').length, null, { timeout: 9000 });
  await premi('.linea.squilla'); await f.waitForTimeout(700); await premi('#hud [data-a=apri][data-v=mappa]'); await f.waitForTimeout(1200);
  for (let i = 0; i < 2; i++) { while (await f.evaluate(() => window.__112.turno.s.parla > 0)) await premi('[data-a=salta]').catch(() => {}); if (!i) { await p.screenshot({ path: `${out}/${d}-20-scelte.png` }); await premi('[data-a=scelta]'); } }
  await premi('.barra [data-a=opzioni]').catch((e) => console.log(d, e.message.slice(0, 200))); await f.waitForTimeout(300); await p.screenshot({ path: `${out}/${d}-21-opzioni.png` });
  console.log(d, errori);
}));
await b.close(); s.chiudi();
