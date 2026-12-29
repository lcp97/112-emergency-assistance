// node test/foto.mjs cartella_dist cartella_foto [motore]: scatti della sala, per controllo a occhio.
import { avvia, pagina, servi, classica } from './browser.mjs';
const [dist, out, motore] = process.argv.slice(2);
const s = await servi(dist), b = await avvia(motore);
await Promise.all((process.env.VISTE ?? 'pc,orizzontale,verticale').split(',').map(async (d) => {
  const { p, f, errori } = await pagina(b, s.url, d);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/${d}-menu.png` });
  await classica(f); await f.click('[data-a=nuovo]'); await f.click('[data-a=notte]');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${d}-sala.png` });
  console.log(d, 'fps', await f.evaluate(() => [window.__112.misura.fps.toFixed(0), window.__112.scena.qualita, window.__112.scena.scalaRis, (() => { const s = window.__112.scena, i = s.renderer.info; i.autoReset = false; i.reset(); s.renderer.render(s.scena, s.regia.camera); const r = `${i.render.calls} disegni, ${i.render.triangles} triangoli`; i.autoReset = true; return r; })()]), [...new Set(errori)]);
  if (d === 'pc') for (const [n, i, k] of [['sinistra', 1.15, -0.1], ['destra', -1.0, -0.15], ['giu', 0.1, -0.75], ['dietro', 2.4, -0.05], ['dietro2', -2.4, -0.05]]) {
    await f.evaluate(([a, c]) => { const r = window.__112.scena.regia; r.imb = a; r.bec = c; }, [i, k]);
    await p.waitForTimeout(900);
    await p.screenshot({ path: `${out}/${d}-${n}.png` });
  }
  if (d === 'pc') for (const [n, luogo, porta] of [['caffe', 'caffe', 0], ['bagno', 'bagno', 1], ['bagno-porta', 'porta', 1]]) { // zone fuori dal posto
    await f.evaluate(async ([l, ap]) => {
      const s = window.__112.scena, r = s.regia, q = s.luci.luoghi, v = l === 'porta' ? { occhi: q.bagno.via[4], guarda: q.bagno.guarda } : q[l], c = r.camera.clone();
      c.position.fromArray(v.occhi); c.lookAt(...v.guarda);
      const p = s.nodi.get('bagno_Porta'); p.rotation.y = ap ? s.versoPorta * 1.45 : 0; p.updateMatrix();
      r.vista = 'schermo'; r.a.p.copy(c.position); r.a.q.copy(c.quaternion); r.a.f = 56;
    }, [luogo, porta]);
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${out}/${d}-${n}.png` });
  }
}));
await b.close(); s.chiudi();
