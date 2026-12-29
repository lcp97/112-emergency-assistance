// node test/robustezza.mjs dist foto: ripresa del turno, contesto grafico perso, rotazione, tastiera, terza persona, rete lenta, processore lento.
import { avvia, pagina, servi, classica } from './browser.mjs';
const [dist, out] = process.argv.slice(2);
const s = await servi(dist), b = await avvia();
const esito = (n, ok, x = '') => console.log(ok ? 'ok ' : 'NO ', n, x);
const clic = (f, x) => f.locator(x).filter({ visible: true }).first().click({ timeout: 5000 });
const squilla = async (f) => { await f.evaluate(() => { window.__112.prova.velocita = 5; }); await f.waitForFunction(() => window.__112.turno.con('squilla').length, null, { timeout: 20000 }); await f.evaluate(() => { window.__112.prova.velocita = 1; }); };
const prove = {
  async ripresa() {
    const { p, f, errori } = await pagina(b, s.url, 'pc');
    await classica(f); await clic(f, '[data-a=nuovo]'); await clic(f, '[data-a=notte]'); await squilla(f); await p.keyboard.press('r'); await p.waitForTimeout(500);
    esito('R risponde', await f.evaluate(() => window.__112.turno.attiva?.id === 'farmacia'));
    await p.keyboard.press('Space'); await p.waitForTimeout(200); await p.keyboard.press('1'); await p.waitForTimeout(300);
    esito('1 sceglie la frase', await f.evaluate(() => window.__112.turno.attiva?.usate.length === 1));
    await p.keyboard.press('m'); await p.waitForTimeout(1000); esito('M apre la mappa', await f.evaluate(() => window.__112.I.posto === 'banco'));
    await p.keyboard.press('Escape'); await p.waitForTimeout(900); esito('Esc torna in sala', await f.evaluate(() => window.__112.I.posto === 'sala'));
    await p.waitForTimeout(3000); const ora = await f.evaluate(() => window.__112.turno.s.ora);
    await p.reload(); await p.waitForFunction(() => window.__112?.I.caricato, null, { timeout: 20000 });
    await p.screenshot({ path: `${out}/pc-30-riprendi.png` });
    await clic(p, '[data-a=continua]').catch(() => {}); await p.waitForTimeout(600);
    const q = await p.evaluate(() => [window.__112.turno.s.ora, window.__112.turno.attiva?.id, window.__112.I.posto]);
    esito('ricaricando si riprende', q[0] >= ora - 30 && q[0] > 300 && q[1] === 'farmacia' && q[2] === 'sala', [ora, ...q].join()); esito('console', !errori.length, errori.join());
  },
  async contesto() {
    const { p, f, errori } = await pagina(b, s.url, 'orizzontale');
    await classica(f); await clic(f, '[data-a=nuovo]'); await clic(f, '[data-a=notte]'); await p.waitForTimeout(600);
    const media = () => f.evaluate(() => new Promise((ok) => requestAnimationFrame(() => { const g = window.__112.scena, r = g.renderer; const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); requestAnimationFrame(() => { x.drawImage(r.domElement, 0, 0, 32, 32); const d = x.getImageData(0, 0, 32, 32).data; ok(d.reduce((a, v, i) => (i % 4 < 3 ? a + v : a), 0) / 3072); }); })));
    await p.screenshot({ path: `${out}/contesto-prima.png` });
    await f.evaluate(() => { const r = window.__112.scena.renderer; window.__e = r.getContext().getExtension('WEBGL_lose_context'); window.__e.loseContext(); });
    await p.waitForTimeout(500); esito('avviso contesto perso', await f.locator('#caduto').isVisible());
    await f.evaluate(() => window.__e.restoreContext()); await p.waitForTimeout(2500);
    esito('avviso sparito', !(await f.locator('#caduto').isVisible())); await p.screenshot({ path: `${out}/contesto-dopo.png` });
    esito('console', !errori.filter((e) => !/context/i.test(e)).length, errori.join(' | ')); void media;
  },
  async rotazione() {
    const { p, f, errori } = await pagina(b, s.url, 'verticale');
    await classica(f); await clic(f, '[data-a=nuovo]'); await clic(f, '[data-a=notte]'); await clic(f, '#hud [data-a=apri][data-v=mappa]'); await p.waitForTimeout(900);
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/rotazione-banco.png` });
    esito('niente scorre fuori', await f.evaluate(() => document.querySelector('#ui').scrollTop === 0 && document.querySelector('#banco').getBoundingClientRect().height === innerHeight));
    await clic(f, '[data-a=indietro]'); await p.waitForTimeout(800);
    esito('tela a misura', await f.evaluate(() => { const r = window.__112.scena.renderer.domElement.getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight; })); esito('console', !errori.length, errori.join());
  },
  async terza() {
    const { p, f, errori } = await pagina(b, s.url, 'pc');
    await classica(f); await clic(f, '[data-a=nuovo]'); await clic(f, '[data-a=notte]'); await p.waitForTimeout(400); await p.keyboard.press('F3'); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/pc-31-terza.png` });
    await p.keyboard.press('F3'); await f.evaluate(() => { window.__112.turno.s.ora = 27000; }); await p.waitForTimeout(400);
    await f.evaluate(() => { const r = window.__112.scena.regia; r.imb = 1.15; r.bec = -0.1; }); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/pc-32-alba.png` }); esito('terza persona e alba, console', !errori.length, errori.join());
  },
  async lento() {
    const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const p = await ctx.newPage(), c = await ctx.newCDPSession(p);
    await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 1.5e6, uploadThroughput: 5e5 });
    await c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t = Date.now(); await p.goto(s.url + '/sotto/cartella/index.html');
    const passi = []; for (let i = 0; i < 160; i++) { const x = await p.evaluate(() => [window.__112?.I.caricato ?? false, parseFloat(document.querySelector('.progresso i')?.style.width || '0')]); passi.push(Math.round(x[1])); if (i === 14) await p.screenshot({ path: `${out}/caricamento.png` }); if (x[0]) break; await p.waitForTimeout(250); }
    const v = passi.filter((x, i) => !i || x !== passi[i - 1]); esito('barra di avanzamento', v.length > 5 && v.slice(0, -1).every((x, i) => !i || x >= v[i - 1]), `${((Date.now() - t) / 1000).toFixed(1)} s a 12 Mbit/s: ${v.join(' ')}`);
    await clic(p, '[data-a=nuovo]'); await clic(p, '[data-a=notte]'); await p.waitForTimeout(6000);
    const m = await p.evaluate(() => [window.__112.misura.fps, window.__112.scena.scalaRis]); esito('processore 4 volte più lento', m[0] >= 30, `${m[0].toFixed(0)} fps, risoluzione ${m[1]}`);
  },
};
const scelte = process.argv.slice(4);
await Promise.all(Object.entries(prove).filter(([n]) => !scelte.length || scelte.includes(n)).map(([n, x]) => x().catch((e) => esito(n, false, e.message.slice(0, 300)))));
await b.close(); s.chiudi();
