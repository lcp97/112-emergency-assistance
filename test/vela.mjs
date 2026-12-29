// node vela.mjs dist foto dispositivo [motore]: tocca davvero gli omaggi alla vela e gioca la modalità nascosta.
import { avvia, pagina, servi, classica } from './browser.mjs';
const [dist, out, disp = 'pc', motore = 'chrome'] = process.argv.slice(2);
const s = await servi(dist), b = await avvia(motore), { p, f, errori, fuori } = await pagina(b, s.url, disp), male = [];
let n = 0; const ok = (v, m) => { n++; if (!v) male.push(m); }, pausa = (ms) => p.waitForTimeout(ms), tocco = disp !== 'pc';
const punto = (x, y) => (tocco ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)), premi = (x) => { const l = f.locator(x).filter({ visible: true }).first(); return tocco ? l.tap({ timeout: 4000 }) : l.click({ timeout: 4000 }); };
const foto = (x) => p.screenshot({ path: `${out}/${disp}-vela-${x}.png` });
await classica(f); await premi('[data-a=nuovo]'); await premi('[data-a=notte]'); await pausa(500);
await f.evaluate(() => { const t = window.__112.turno; t.guidata = true; t.s.ora = 60; });
for (const [tipo, frase] of [['fischietto', /fischio/], ['tazza', /caffè/], ['barca', /In porto/], ['calendario', /27/]]) {
  await f.evaluate((t) => { window.__112.I.avvisi = []; window.__112.scena.guarda((x) => x.tipo === t); }, tipo); await pausa(1400); await foto(tipo);
  const q = await f.evaluate((t) => window.__112.scena.dove((x) => x.tipo === t), tipo); ok(q, tipo + ': non si vede'); if (!q) continue;
  const sotto = await f.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, q); ok(sotto === 'CANVAS', `${tipo}: coperto da ${sotto}`);
  await punto(...q); await pausa(500); const t = await f.evaluate(() => window.__112.I.avvisi.map((a) => a.testo).join('|')); ok(frase.test(t), `${tipo}: dice «${t}»`);
  if (tipo === 'tazza') { await punto(...q); await pausa(300); ok(/Si legge 112/.test(await f.evaluate(() => window.__112.I.avvisi.map((a) => a.testo).join())), 'tazza: seconda frase'); }
}
await pausa(500); await foto('calendario-vicino'); ok(await f.evaluate(() => window.__112.scena.vicino), 'calendario: da vicino'); await punto(...(await f.evaluate(() => [innerWidth / 2, innerHeight / 2]))); await pausa(900); ok(await f.evaluate(() => window.__112.scena.regia.vista === 'libera'), 'calendario: un tocco riporta alla sedia');
await premi('#hud [data-v=portatile]'); await pausa(1100); await foto('titolo');
const tela = (x, y) => f.evaluate(([a, c]) => { const r = document.querySelector('.campo-gioco canvas').getBoundingClientRect(); return [r.left + (a / 640) * r.width, r.top + (c / 360) * r.height]; }, [x, y]);
await punto(...(await tela(640 * 0.9, 360 * 0.9))); await pausa(200); ok(await f.evaluate(() => window.__112.faro.modo === 'regata' && window.__112.faro.stato === 'gioco'), 'la barchetta apre la regata');
for (let g = 0; g < 4; g++) {
  await f.evaluate((g) => { const r = window.__112.faro.regata; r.t = 11.5; if (g === 0) { r.vele.forEach((v, i) => { v.anticipo = i < 2 ? 10 : -14; }); } if (g === 1) r.vele.forEach((v, i) => { v.anticipo = i ? 9 : -10; }); if (g === 2) r.vele.forEach((v) => { v.anticipo = -12; }); if (g === 3) r.vele.forEach((v, i) => { v.anticipo = i ? -12 : 12; }); }, g);
  if (g === 0) { await pausa(500); await foto('conto'); ok(await f.locator('[data-a=richiamo]').isDisabled(), 'richiamo generale spento prima del via'); }
  await f.waitForFunction(() => window.__112.faro.regata.aperta, null, { timeout: 15000 }); await pausa(500);
  const prima = await f.evaluate(() => [window.__112.faro.regata.punti, window.__112.faro.regata.vite]);
  if (g === 0) { await foto('via'); for (const i of [0, 1]) { const q = await f.evaluate((i) => { const r = window.__112.faro.regata; return r.prua(r.vele[i]); }, i); await punto(...(await tela(q[0] + 14, q[1] + 14))); await pausa(120); } }
  if (g === 1) await premi('[data-a=richiamo]');
  if (g === 3) { const q = await f.evaluate(() => { const r = window.__112.faro.regata; return r.prua(r.vele[2]); }); await punto(...(await tela(q[0] + 14, q[1] + 14))); }
  await f.waitForFunction(() => window.__112.faro.regata.esito, null, { timeout: 12000 }); await pausa(200); await foto('esito' + g);
  const x = await f.evaluate(() => [window.__112.faro.regata.punti, window.__112.faro.regata.vite, window.__112.faro.regata.esito]);
  ok([x[0] - prima[0] === 20 && /X/.test(x[2]), x[0] - prima[0] === 25, x[0] - prima[0] === 15, x[1] < prima[1]][g], `partenza ${g}: ${prima} -> ${x}`);
  if (g < 3) await f.evaluate(() => { window.__112.faro.regata.t += 3.5; }); await pausa(200);
}
await f.evaluate(() => { const t = window.__112.turno; t.squilla('farmacia'); }); await pausa(200); ok(await f.evaluate(() => window.__112.faro.stato === 'pausa'), 'lo squillo mette in pausa anche la regata'); await foto('pausa');
await f.evaluate(() => { const F = window.__112.faro; F.riprendi(); F.regata.vite = 0; F.regata.t += 60; }); await f.waitForFunction(() => window.__112.faro.stato === 'fine', null, { timeout: 8000 }); await pausa(250); await foto('fine');
await premi('[data-a=faro-torna]'); await pausa(200); ok(await f.evaluate(() => window.__112.faro.modo === 'faro' && window.__112.faro.stato === 'titolo'), 'si torna al faro'); await premi('[data-a=faro]'); ok(await f.evaluate(() => window.__112.faro.modo === 'faro' && window.__112.faro.stato === 'gioco'), 'il faro funziona ancora');
ok(!fuori.length, 'richieste esterne ' + fuori); ok(!errori.length, 'console ' + errori);
console.log(`== vela ${disp} ${motore}: ${n - male.length}/${n}\n${male.map((x) => '  NO ' + x).join('\n')}`); await b.close(); s.chiudi();
