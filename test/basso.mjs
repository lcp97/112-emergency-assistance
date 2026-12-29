// node basso.mjs dist foto: altezze ridotte dalle barre di Safari (390x664, 844x330) e telefono piccolo. Invia deve restare sullo schermo.
import { avvia, servi, pw, classica } from './browser.mjs';
const s = await servi(process.argv[2]), b = await avvia('webkit');
await Promise.all([[390, 664, 'v'], [390, 844, 'alto'], [844, 330, 'o'], [375, 560, 'se']].filter((x) => !process.argv[4] || process.argv[4] === x[2]).map(async ([w, h, n]) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), p = await c.newPage(); await p.goto(s.url + '/sotto/cartella/index.html'); await p.waitForFunction(() => window.__112?.I.caricato, null, { timeout: 30000 });
  const tap = (x) => p.locator(x).filter({ visible: true }).first().tap({ timeout: 4000 }), foto = (k) => p.screenshot({ path: `${process.argv[3]}/basso-${n}-${k}.png` });
  await classica(p); await tap('[data-a=nuovo]'); await tap('[data-a=notte]'); await p.waitForTimeout(400); await p.evaluate(() => { const t = window.__112.turno; t.guidata = true; t.s.ora = 5000; t.squilla('ictus'); }); await p.waitForTimeout(300); await tap('.linea.squilla'); await p.waitForTimeout(300); await tap('#hud [data-a=apri][data-v=scheda]'); await p.waitForTimeout(900); await p.evaluate(() => window.__112.turno.salta()); await p.waitForTimeout(300); await foto(1);
  await p.evaluate(() => { const t = window.__112.turno, c = t.ch('ictus'); c.flag.indirizzo = 1; t.compila('ictus', 'indirizzo', 0); t.compila('ictus', 'codice', 'rosso'); }); await tap('[data-a=tab][data-v=mappa]'); await p.waitForTimeout(200); await tap('.mezzo[data-v="INDIA 2"]').catch((e) => console.log(n, 'mezzo non toccabile')); await p.waitForTimeout(300); await foto(2);
  console.log(n, `${w}x${h}`, await p.evaluate(() => { const r = [...document.querySelectorAll('[data-a=invia]')].find((x) => x.checkVisibility())?.getBoundingClientRect(); return r && r.bottom <= innerHeight + 14 && r.top > 0 ? 'Invia visibile' : 'NO: Invia fuori schermo'; }));
}));
await b.close(); s.chiudi();
