// node test/portatile.mjs dist foto: il portatile da vicino, dalla sedia e in terza persona, su computer e telefono.
import { avvia, pagina, servi, classica } from './browser.mjs';
const [dist, out] = process.argv.slice(2);
const s = await servi(dist), b = await avvia();
await Promise.all(['pc', 'orizzontale', 'verticale'].map(async (d) => {
  const { p, f, errori } = await pagina(b, s.url, d);
  await classica(f); await f.locator('[data-a=nuovo]').click(); await f.locator('[data-a=notte]').first().click(); await p.waitForTimeout(500);
  const scatto = async (n) => { await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${d}-40-${n}.png` }); };
  await f.evaluate(() => { const r = window.__112.scena.regia; r.imb = -0.93; r.bec = -0.36; }); await scatto('sedia');
  const q = await f.evaluate(() => window.__112.scena.dove((x) => x.nome === 'portatile'));
  if (d === 'pc') await p.mouse.click(...q); else await p.touchscreen.tap(...q);
  const ok = await f.waitForFunction(() => window.__112.I.posto === 'pc', null, { timeout: 4000 }).then(() => 1, () => 0);
  console.log(d, 'tocco sullo schermo:', ok ? 'apre il gioco' : 'NON APRE', errori, 'fps', await f.evaluate(() => Math.round(window.__112.misura.fps)));
  await f.locator('[data-a=indietro]').filter({ visible: true }).first().click(); await p.waitForTimeout(700);
  if (d === 'verticale') return;
  await f.evaluate(() => { document.querySelector('#ui').style.display = 'none'; const g = window.__112.scena; window.__v = [[0, 1.2, 1.72], [0.19, 0.8, 1.77]]; g.regia.applica = () => { const c = g.regia.camera; c.near = 0.02; c.fov = 42; c.updateProjectionMatrix(); c.position.fromArray(window.__v[0]); c.lookAt(...window.__v[1]); c.updateMatrixWorld(); }; });
  for (const [n, e, t] of [['vicino', [-0.12, 1.2, 2.12], [0.17, 0.82, 1.77]], ['tasti', [0.02, 1.02, 1.93], [0.17, 0.77, 1.79]], ['fianco', [-0.3, 0.92, 1.95], [0.1, 0.8, 1.77]], ['retro', [0.75, 1.25, 1.25], [0.2, 0.8, 1.75]], ['tavolo', [0.1, 1.9, 2.5], [0.05, 0.74, 1.6]]]) { await f.evaluate((v) => { window.__v = v; }, [e, t]); if (d === 'pc' || n === 'vicino') await scatto(n); }
}));
await b.close(); s.chiudi();
