// node guida.mjs dist foto dispositivo [motore] [telaio]: gioca la Notte guidata toccando solo il riquadro illuminato.
// In più: tocchi sbagliati, ricarica a metà, salto, movimento ridotto, turno vero intatto.
import { avvia, pagina, servi } from './browser.mjs';
const [dist, out, disp, motore = 'chrome', telaio = ''] = process.argv.slice(2);
const s = await servi(dist, telaio ? 'allow-scripts' : undefined), b = await avvia(motore), t0 = Date.now(), problemi = new Set(), visti = new Set();
let { p, f, errori, fuori } = await pagina(b, s.url, disp, !!telaio);
const attesa = process.env.LENTO ? 25000 : 4000; // su una macchina lenta anche il robot ci mette di più
const tocco = disp !== 'pc', nome = `${disp}${motore === 'webkit' ? '-webkit' : ''}`, pausa = (ms) => p.waitForTimeout(ms);
const tocca = (x, y) => (tocco ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
const premi = (x) => { const l = f.locator(x).filter({ visible: true }).first(); return tocco ? l.tap({ timeout: attesa }) : l.click({ timeout: attesa }); };
const foto = (n) => p.screenshot({ path: `${out}/${nome}-g${n}.png` });
const stato = () => f.evaluate(() => {
  const g = window.__112, G = g.guida; if (!G) return null;
  const r = (q) => { const e = document.querySelector(q); if (!e || !e.checkVisibility()) return null; const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height]; };
  const testi = []; for (const e of document.querySelectorAll('.tutor *, #banco button, #hud button')) if (e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) < 16) testi.push(e.textContent.slice(0, 30));
  return { cap: G.capitolo, n: G.n, posto: g.I.posto, parla: g.turno.s.parla, corre: G.passo?.corre, libero: !!G.passo?.libero, luce: r('.faretto'), carta: r('.tutor'), testo: document.querySelector('.tutor p')?.textContent, extra: document.querySelector('.tutor .extra')?.textContent ?? '', piccoli: testi, w: innerWidth, h: innerHeight };
});
await foto('00-menu');
await premi('[data-a=guida]'); await pausa(700);
let sbagliati = 0, ricaricato = false, fermoDa = Date.now(), ultimo = '';
while (Date.now() - t0 < (process.env.LENTO ? 560000 : 280000)) {
  const q = await stato();
  if (!q) { problemi.add('la guida è sparita'); break; }
  if (q.posto === 'rapporto') break;
  const k = `${q.cap}-${q.n}`;
  if (k !== ultimo) { ultimo = k; fermoDa = Date.now(); await pausa(260); continue; }
  if (Date.now() - fermoDa > (q.corre ? 50000 : 20000)) { problemi.add(`bloccato al passo ${k}: ${q.testo}`); await foto('blocco'); break; }
  for (const x of q.piccoli) problemi.add('testo piccolo: ' + x);
  if (q.carta) { const [x, y, w, h] = q.carta; if (x < -1 || y < -1 || x + w > q.w + 1 || y + h > q.h + 1) problemi.add(`${k}: nuvoletta fuori schermo`); }
  if (q.luce && q.carta) { const [a, c, w, h] = q.luce, [x, y, W, H] = q.carta, cx = a + w / 2, cy = c + h / 2; if (cx > x && cx < x + W && cy > y && cy < y + H) { problemi.add(`${k}: la nuvoletta copre il comando`); await foto('coperto-' + k); } }
  if (!visti.has(k)) { visti.add(k); await foto(`${q.cap}${String(q.n).padStart(2, '0')}`); }
  if (q.cap === 0 && q.n === 0) { const v = p.viewportSize(), y = v.height * 0.7; await p.mouse.move(v.width * 0.6, y); await p.mouse.down(); await p.mouse.move(v.width * 0.6 - 170, y, { steps: 8 }); await p.mouse.up(); await pausa(500); continue; }
  // tocchi sbagliati: non devono cambiare nulla, solo dare un suggerimento
  if ([[1, 0], [1, 3], [1, 5], [1, 10]].some(([c, n]) => c === q.cap && n === q.n) && !visti.has('no' + k)) {
    visti.add('no' + k);
    const prima = await f.evaluate(() => JSON.stringify([window.__112.turno.s.chiamate.map((c) => [c.stato, c.scheda, c.mezzi]), [...window.__112.I.mezzi]]));
    const no = await f.evaluate((n) => { const x = [...document.querySelectorAll({ 0: '#hud [data-v=mappa]', 3: '.p-scheda [data-a=indirizzo][data-v="1"]', 5: '.p-scheda [data-a=codice][data-v=rosso]', 10: '.mezzo[data-v="ALFA 1"]' }[n])].find((y) => y.checkVisibility()); if (!x) return null; const r = x.getBoundingClientRect(), a = [r.left + r.width / 2, r.top + r.height / 2]; return x.contains(document.elementFromPoint(...a)) ? a : null; }, q.n);
    if (no) { const [fx, fy] = await f.evaluate(() => [0, 0]); await tocca(no[0] + fx, no[1] + fy); await pausa(300); const d = await stato(); sbagliati++; if (!/Quello dopo/.test(d.extra)) problemi.add(`${k}: nessun suggerimento dopo un tocco sbagliato`); if (sbagliati === 1) await foto('sbagliato'); }
    const dopo = await f.evaluate(() => JSON.stringify([window.__112.turno.s.chiamate.map((c) => [c.stato, c.scheda, c.mezzi]), [...window.__112.I.mezzi]]));
    if (prima !== dopo) problemi.add(`${k}: il tocco sbagliato ha cambiato la partita`);
  }
  if (q.cap === 2 && q.n === 2 && q.luce === null) { await pausa(400); }
  if (q.cap === 3 && q.n === 1 && !ricaricato && !telaio) { // ricarica: si riparte dal capitolo in corso
    ricaricato = true; await p.reload(); await f.waitForFunction(() => window.__112?.I.caricato, null, { timeout: 30000 });
    const testo = await f.locator('#menu [data-a=guida]').textContent(); if (!/capitolo 4/.test(testo)) problemi.add('ricarica: il menu propone «' + testo + '»'); await foto('ricarica');
    if (await f.evaluate(() => localStorage.getItem('112notte.turno'))) problemi.add('la guida ha scritto nel salvataggio della notte');
    await premi('#menu [data-a=guida]'); await pausa(700); continue;
  }
  if (q.parla > 0 && await f.locator('[data-a=salta]').filter({ visible: true }).count()) { await premi('[data-a=salta]').catch(() => {}); await pausa(120); continue; }
  if (!q.luce) { await f.evaluate(() => { window.__112.guida.da -= 11000; }); await pausa(250); if (!(await stato())?.luce) await pausa(300); else continue; continue; }
  await tocca(q.luce[0] + q.luce[2] / 2, q.luce[1] + q.luce[3] / 2); await pausa(320);
}
await pausa(500); await foto('90-rapporto');
if ((await stato())?.posto !== 'rapporto') problemi.add('non arriva al rapporto');
else { await premi('#rapporto [data-a=guida-notte]'); await pausa(900); const r = await f.evaluate(() => [window.__112.I.posto, !!window.__112.guida, window.__112.turno.s.chiamate.length]); if (r[0] !== 'sala' || r[1] || r[2] !== 15) problemi.add('la notte vera non parte: ' + r); await foto('91-notte'); }
// menu dopo la guida, poi salto a metà
await premi('[data-a=opzioni]'); await premi('[data-a=menu]'); await pausa(500); if (!/primo/.test(await f.locator('#menu [data-a=continua], #menu [data-a=nuovo]').first().getAttribute('class'))) problemi.add('a guida finita il turno vero deve essere il pulsante principale'); await foto('92-menu');
await premi('#menu [data-a=guida]'); await pausa(600); await premi('[data-a=guida-salta]'); await pausa(200); await foto('93-salta'); await premi('[data-a=guida-capitolo]'); await pausa(700);
const j = await stato(); if (j?.cap !== 1) problemi.add('salto del capitolo: ' + j?.cap); await premi('[data-a=guida-salta]'); await premi('[data-a=guida-menu]'); await pausa(400); if (await f.evaluate(() => window.__112.I.posto) !== 'menu') problemi.add('uscita dalla guida');
if (disp === 'verticale') { await p.emulateMedia({ reducedMotion: 'reduce' }); const m = await f.evaluate(() => { const x = document.createElement('div'); x.className = 'faretto forte'; document.querySelector('#ui').append(x); const n = getComputedStyle(x).animationName; x.remove(); return n; }); if (m !== 'none') problemi.add('movimento ridotto ignorato: ' + m); }
if (fuori.length) problemi.add('richieste esterne: ' + fuori);
console.log(`== guida ${nome}${telaio ? ' in iframe' : ''}${process.env.LENTO ? ' LENTA' : ''}: ${Math.round((Date.now() - t0) / 1000)} s, ${visti.size} passi, ${sbagliati} tocchi sbagliati`); console.log('problemi:', [...problemi].join('\n  ') || 'nessuno'); console.log('console:', [...new Set(errori)].filter((x) => !/404/.test(x)).join('\n  ') || 'pulita');
await b.close(); s.chiudi();
