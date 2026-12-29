// Strumenti comuni delle prove nel browser. Richiede playwright e un browser già installati (vedi docs/prove.md).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';
const req = createRequire(pathToFileURL(process.cwd() + '/'));
export const pw = req('playwright');
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };
/** Server statico; /telaio.html ospita il gioco in un iframe sandbox senza stessa origine, come nella pagina pubblicata. */
export async function servi(radice, sandbox = 'allow-scripts') {
  const s = createServer(async (q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p === '/telaio.html') { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><meta name=viewport content="width=device-width,viewport-fit=cover"><body style="margin:0"><iframe sandbox="${sandbox}" style="border:0;position:fixed;inset:0;width:100%;height:100%" src="/sotto/cartella/index.html"></iframe>`); return; }
    const f = normalize(p.replace('/sotto/cartella', '')).replace(/^\/$/, '/index.html');
    try { const b = await readFile(join(radice, f)); r.setHeader('content-type', TIPI[extname(f)] ?? 'application/octet-stream'); r.setHeader('access-control-allow-origin', '*'); r.setHeader('content-length', b.length); r.end(b); } catch { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${s.address().port}`, chiudi: () => s.close() };
}
export const DISPOSITIVI = {
  pc: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  orizzontale: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  verticale: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
export async function avvia(motore = 'chrome') {
  if (motore === 'webkit') return pw.webkit.launch();
  return pw.chromium.launch({ channel: process.env.CI ? undefined : 'chrome', headless: true, args: ['--use-angle=metal', '--mute-audio', '--enable-gpu', '--disable-features=IsolateSandboxedIframes'] /* l'emulazione del telefono non raggiunge gli iframe in un altro processo */ });
}
export async function pagina(browser, url, disp, telaio = false) {
  const ctx = await browser.newContext({ ...DISPOSITIVI[disp], locale: 'it-IT' });
  const p = await ctx.newPage();
  // LENTO=90: ogni fotogramma tiene occupato il processore 90 ms in più, come su un dispositivo vecchio. Vale per tutti i motori e per l'iframe.
  if (process.env.LENTO) await p.addInitScript((ms) => { const vera = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => vera((t) => { const fine = performance.now() + ms; while (performance.now() < fine); f(t); }); }, +process.env.LENTO);
  const errori = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errori.push(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errori.push('ECCEZIONE ' + e.message));
  p.on('requestfailed', (r) => errori.push('RICHIESTA ' + r.url()));
  const fuori = [];
  p.on('request', (r) => { if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url())) fuori.push(r.url()); });
  await p.goto(url + (telaio ? '/telaio.html' : '/sotto/cartella/index.html'));
  const f = telaio ? (await (await p.waitForSelector('iframe')).contentFrame()) : p.mainFrame();
  await f.waitForFunction(() => window.__112?.I.caricato, null, { timeout: 60000 });
  return { ctx, p, f, errori, fuori };
}
/** La notte classica, sempre con le stesse 15 chiamate: le prove devono sapere chi telefona. */
export const classica = (f) => f.evaluate(() => { window.__112.prova.programma = [['farmacia','22:06'],['caduta','22:31'],['torace','23:04'],['arresto','23:48'],['scherzo','23:50'],['soffoca','00:37'],['regata','00:58'],['muta','01:18'],['incidente','01:56'],['ictus','02:44'],['convulsioni','03:21'],['alcol','03:23'],['anafilassi','04:12'],['ettore','04:49'],['parto','05:17']].map(([id,ora])=>({id,ora})); });
