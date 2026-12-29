// node test/foto.mjs cartella_dist cartella_foto [motore]: scatti della sala, per controllo a occhio.
import { avvia, pagina, servi } from './browser.mjs';
const [dist, out, motore] = process.argv.slice(2);
const s = await servi(dist), b = await avvia(motore);
await Promise.all(['pc', 'orizzontale', 'verticale'].map(async (d) => {
  const { p, f, errori } = await pagina(b, s.url, d);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/${d}-menu.png` });
  await f.click('[data-a=nuovo]');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${d}-sala.png` });
  if (d === 'pc') for (const [n, i, k] of [['sinistra', 1.15, -0.1], ['destra', -1.0, -0.15], ['giu', 0.1, -0.75], ['dietro', 2.4, -0.05]]) {
    await f.evaluate(([a, c]) => { const r = window.__112.scena.regia; r.imb = a; r.bec = c; }, [i, k]);
    await p.waitForTimeout(900);
    await p.screenshot({ path: `${out}/${d}-${n}.png` });
  }
  console.log(d, 'fps', await f.evaluate(() => [window.__112.misura.fps.toFixed(0), window.__112.scena.qualita, window.__112.scena.scalaRis, JSON.stringify(window.__112.scena.renderer.info.render)]), [...new Set(errori)]);
}));
await b.close(); s.chiudi();
