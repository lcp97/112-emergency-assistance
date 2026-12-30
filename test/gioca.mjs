// node gioca.mjs dist foto dispositivo [motore] [telaio] : gioca con veri tocchi/clic una telefonata intera, poi tutta la notte.
// ERRORI=1: la stessa notte con errori voluti (indirizzo sbagliato, automedica da sola, chiusura affrettata, richiamo), poi corretti.
// Le azioni passano solo dall'interfaccia (coordinate e pulsanti visibili); lo stato interno serve a scegliere la mossa giusta.
import { readFileSync } from 'node:fs';
import { avvia, pagina, servi, classica } from './browser.mjs';
const [dist, out, disp, motore = 'chrome', telaio = ''] = process.argv.slice(2);
const casi = Object.fromEntries(JSON.parse(readFileSync(new URL('./casi.json', import.meta.url), 'utf8')).map((c) => [c.id, c]));
const s = await servi(dist), b = await avvia(motore), t0 = Date.now();
const { p, f, errori, fuori } = await pagina(b, s.url, disp, !!telaio);
const tocco = disp !== 'pc', nome = `${disp}${motore === 'webkit' ? '-webkit' : ''}`;
const foto = (n) => p.screenshot({ path: `${out}/${nome}-${n}.png` });
const pausa = (ms) => p.waitForTimeout(ms);
const problemi = [];
const premi = async (sel) => {
  const l = f.locator(sel).filter({ visible: true }).first();
  if (tocco) await l.tap({ timeout: 4000 }); else await l.click({ timeout: 4000 });
};
const stato = () => f.evaluate(() => {
  const g = window.__112, t = g.turno, a = t.attiva;
  return { posto: g.I.posto, scheda: g.I.scheda, largo: innerWidth >= 1100, finito: t.s.finito, ora: t.s.ora, parla: t.s.parla,
    attiva: a && { id: a.id, serve: t.aspetta(a), flag: Object.keys(a.flag), mezzi: a.mezzi, enti: a.enti, scheda: a.scheda },
    scelte: t.scelte().map((x) => ({ id: x.id, p: x.p ?? 0 })), coda: t.con('squilla', 'persa', 'attesa').filter((c) => !c.esito).map((c) => ({ id: c.id, linea: c.linea, stato: c.stato })),
    liberi: a ? t.s.mezzi.filter((m) => !t.puoPartire(m, a)).map((m) => ({ id: m.id, tipo: m.tipo, min: t.stima(m, a) })) : [] };
});
/** Nessun testo sotto i 16 px, nessun pulsante sotto i 44, niente che esca dai lati. */
const misura = async (dove) => {
  const r = await f.evaluate(() => {
    const v = [], vis = (e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0 && e.checkVisibility() ? q : null; };
    for (const e of document.querySelectorAll('#ui button')) { const q = vis(e); if (q && (q.height < 43.5 || q.width < 43.5)) v.push(`pulsante ${Math.round(q.width)}x${Math.round(q.height)}: ${e.textContent.slice(0, 20)}`); if (q && (q.right > innerWidth + 1 || q.left < -1)) v.push('fuori dai lati: ' + e.textContent.slice(0, 24)); if ((e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 3) && vis(e)) v.push('testo tagliato: ' + e.textContent.slice(0, 30)); }
    const w = document.createTreeWalker(document.querySelector('#ui'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.textContent.trim() && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 16) v.push('testo piccolo: ' + w.currentNode.textContent.slice(0, 24)); }
    if (document.documentElement.scrollWidth > innerWidth) v.push('scorrimento orizzontale');
    return [...new Set(v)];
  });
  for (const x of r) problemi.push(`${dove}: ${x}`);
};
const velocita = (n) => f.evaluate((v) => { window.__112.prova.velocita = v; }, n);
const pannello = async (v) => { let q = await stato(); if (q.posto === 'sala') { await premi(`#hud [data-a=apri][data-v=${v}]`); await f.waitForFunction(() => window.__112.I.posto === 'banco', null, { timeout: 5000 }); } if (!(q.largo && v === 'scheda')) await premi(`#banco [data-a=tab][data-v=${v}]`); };

await foto('01-menu'); await misura('menu');
await classica(f);
await premi('[data-a=nuovo]'); await premi('[data-a=notte]');
await pausa(900); await foto('02-sala'); await misura('sala');
// guardarsi intorno trascinando
const vp = p.viewportSize(), cx = vp.width / 2, cy = vp.height * 0.45, prima = await f.evaluate(() => window.__112.scena.regia.imb);
await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 160, cy, { steps: 8 }); await p.mouse.up(); await pausa(700);
const dopo = await f.evaluate(() => window.__112.scena.regia.imb);
if (Math.abs(dopo - prima) < 0.15) problemi.push('trascinamento: lo sguardo non si muove');
await f.evaluate(() => { const r = window.__112.scena.regia; r.imb = 0; r.bec = -0.2; }); await pausa(500);
// toccare un monitor nella scena 3D
const m = await f.evaluate(() => window.__112.scena.dove((x) => x.nome === 'scheda'));
if (tocco) await p.touchscreen.tap(...m); else await p.mouse.click(...m);
await f.waitForFunction(() => window.__112.I.posto === 'banco', null, { timeout: 5000 }).catch(() => problemi.push('il tocco sul monitor non apre la scheda'));
await foto('03-banco-vuoto');
await premi('[data-a=indietro]'); await pausa(800);
// gioco sul portatile, interrotto dalla prima chiamata; l'orologio rallenta perché gli scatti non mangino il tempo di gioco
await velocita(0.2);
await premi('#hud [data-a=apri][data-v=portatile]');
await f.waitForFunction(() => window.__112.I.posto === 'pc'); await premi('[data-a=faro]');
for (let i = 0; i < 60; i++) { // mira alla barca più vicina; almeno sei secondi, poi finché arriva il primo punto
  if (i > 23 && await f.evaluate(() => window.__112.faro.punti > 0)) break;
  const q = await f.evaluate(() => { const r = window.__112.faro, c = r.tela.getBoundingClientRect(), x = r.barche.filter((y) => y.salva === 0).sort((a, d) => Math.hypot(a.x - 320, a.y - 180) - Math.hypot(d.x - 320, d.y - 180))[0]; return x && [c.left + x.x / 640 * c.width, c.top + x.y / 360 * c.height]; });
  if (q && q[1] > 0) { await p.mouse.move(...q); await p.mouse.down(); await p.mouse.up(); }
  if (i === 14) { await foto('04-faro'); await misura('faro'); }
  await pausa(250);
}
if (await f.evaluate(() => { const r = window.__112.faro.tela.getBoundingClientRect(); return r.width < 200 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < 0; })) problemi.push('minigioco: campo tagliato');
const faro = await f.evaluate(() => [window.__112.faro.stato, window.__112.faro.punti]);
if (faro[1] === 0) problemi.push(`minigioco: nessun punto (${faro})`);
await velocita(4);
await f.waitForFunction(() => window.__112.turno.con('squilla').length > 0, null, { timeout: 60000 });
await velocita(1); await pausa(300);
if (await f.evaluate(() => window.__112.faro.stato) === 'gioco') problemi.push('il minigioco non si ferma allo squillo');
await foto('05-squilla');
await premi('[data-a=indietro]'); await pausa(700); await foto('06-sala-squilla');
const sbagli = !!process.env.ERRORI, corretti = new Set();
const mezzo = async (id) => { const x = `.mezzo[data-v="${id}"]`; if (!(await f.locator(x).filter({ visible: true }).count())) await premi('[data-a=tutti-mezzi]'); await premi(x); };
const rispondi = async (id) => { if (!(await f.locator(`[data-a=scelta][data-v="${id}"]`).filter({ visible: true }).count())) await premi('[data-a=tel]').catch(() => {}); await premi(`[data-a=scelta][data-v="${id}"]`); };
/** Quando il telefono tace e una barra sale: ci si alza davvero, con i pulsanti, e si torna al posto. Vero se qualcosa è successo. */
const pause = { caffe: 0, bagno: 0 };
const inPausa = async () => {
  const q = await f.evaluate(() => { const g = window.__112, b = g.turno.bisogni; return { dorme: b.dorme > 0, posto: g.I.posto, cosa: b.livello('vescica') > 0.6 ? 'bagno' : b.livello('sonno') > 0.55 ? 'caffe' : '' }; });
  if (q.dorme) { problemi.push('addormentato nonostante le pause'); await velocita(12); await pausa(300); return true; }
  if (!q.cosa) return false;
  await velocita(1);
  if (q.posto !== 'sala') await premi('[data-a=indietro]').catch(() => {});
  await f.waitForFunction(() => { const g = window.__112; return g.turno.con('squilla').length || (g.I.posto === 'sala' && g.scena.regia.vista === 'libera'); }, null, { timeout: 5000 });
  if ((await stato()).coda.length) return true;
  const eraA = await f.evaluate((c) => window.__112.turno.bisogni.livello(c === 'bagno' ? 'vescica' : 'sonno'), q.cosa);
  await premi(`[data-a=pausa][data-v=${q.cosa}]`);
  await pausa(200);
  for (let i = 0; i < 160; i++) {
    const w = await f.evaluate(() => ({ p: !!window.__112.I.pause.pausa, q: window.__112.turno.con('squilla').length }));
    if (!w.p) { if (await f.evaluate((c) => window.__112.turno.bisogni.livello(c === 'bagno' ? 'vescica' : 'sonno'), q.cosa) >= eraA) problemi.push(`${q.cosa}: nessun effetto`); else pause[q.cosa]++; break; }
    if (w.q) break; // squilla: si risponde da dove si è
    if (await f.locator('[data-a=pausa-fai]').filter({ visible: true }).count()) { await scatta(`21-${q.cosa}`); await premi('[data-a=pausa-fai]').catch(() => {}); }
    await pausa(150);
  }
  return true;
};
let fatte = new Set(), scatti = new Set(), giri = 0;
const scatta = async (n) => { if (!scatti.has(n)) { scatti.add(n); await foto(n); await misura(n); } };
while (giri++ < 20000 && Date.now() - t0 < 400000) {
  const q = await stato();
  if (q.finito) break;
  if (process.env.TRACCIA) console.log(giri, Math.round((Date.now() - t0) / 1000), Math.round(q.ora), q.attiva?.id, q.parla.toFixed(1), q.coda.map((x) => x.id + ':' + x.stato).join(), q.scelte.length);
  if (!q.attiva) {
    const c = q.coda.find((x) => x.stato === 'squilla') ?? q.coda.find((x) => x.stato === 'attesa') ?? q.coda[0];
    if (!c) { if (await inPausa()) continue; await velocita(12); await pausa(80); continue; }
    await velocita(1);
    await premi(`.linea[data-v="${c.linea}"]`).catch(() => {}); await pausa(250);
    fatte.add(c.id);
    continue;
  }
  const a = q.attiva, c = casi[a.id], so = c.soluzione, prova1 = a.id === 'farmacia' || a.id === 'caduta';
  await velocita(prova1 ? 1 : 3);
  if (q.posto === 'sala' && a.id === 'farmacia') { await scatta('07-telefonata-sala'); }
  if (q.parla > 0) { if (prova1) await scatta(`08-${a.id}-parla`); await premi('[data-a=salta]').catch(() => {}); continue; }
  if (a.serve === 'indirizzo') { corretti.add('indirizzo'); await scatta('19-indirizzo-sbagliato'); await premi('.striscia'); if (await f.locator('.mezzi [data-a=indirizzo]').count() === 0) await premi('.dato[data-v=posizione]'); await premi(`.mezzi [data-a=indirizzo][data-v="${c.indirizzi.findIndex((x) => x.ok)}"]`); continue; }
  if (a.serve === 'trasporto') { corretti.add('trasporto'); await pannello('mappa'); const z = (await stato()).liberi.filter((x) => x.tipo !== 'AUTO').sort((x, y) => x.min - y.min)[0]; if (z) { await mezzo(z.id); await premi('[data-a=invia]'); } continue; }
  if (sbagli && a.id === 'arresto' && !corretti.has('chiudi')) { corretti.add('chiudi'); await premi('.testa [data-a=chiudi]'); await scatta('20-conferma'); await premi('[data-a=no]'); if ((await stato()).attiva?.id !== 'arresto') problemi.push('chiusura affrettata non fermata'); continue; }
  if (sbagli && a.id === 'ictus' && a.mezzi.length && !corretti.has('richiama')) { corretti.add('richiama'); await pannello('mappa'); await premi('.mezzo.qui [data-a=richiama]'); await premi('[data-a=richiama-si]'); if ((await stato()).attiva?.mezzi.length) problemi.push('richiamo non riuscito'); continue; }
  if (c.genere === 'soccorso' && a.flag.includes('indirizzo') && !a.mezzi.length) {
    await scatta(`09-${a.id}-scelte`);
    await pannello('scheda');
    const cod = Object.entries(so.codici).sort((x, y) => y[1] - x[1])[0][0];
    for (const [k, v] of [['indirizzo', sbagli && a.id === 'caduta' ? c.indirizzi.findIndex((x) => !x.ok) : c.indirizzi.findIndex((x) => x.ok)], ['codice', cod], ['tipo', so.tipo], ['coscienza', so.coscienza], ['respiro', so.respiro]]) await premi(`.p-scheda [data-a=${k}][data-v="${v}"]`);
    for (const e of so.enti ?? []) await premi(`.p-scheda [data-a=inoltra][data-v=${e}]`);
    if (prova1 || a.id === 'incidente') await scatta(`10-${a.id}-scheda`);
    await pannello('mappa');
    const usati = [];
    for (const r of sbagli && a.id === 'torace' ? [['AUTO']] : [...so.mezzi].sort((x, y) => x.length - y.length)) { const z = (await stato()).liberi.filter((x) => r.includes(x.tipo) && !usati.includes(x.id)).sort((x, y) => x.min - y.min)[0]; if (z) { usati.push(z.id); await mezzo(z.id); } }
    if (prova1 || a.id === 'incidente') await scatta(`11-${a.id}-mezzi`);
    await premi('[data-a=invia]');
    if (!(await stato()).attiva?.mezzi.length) problemi.push(`${a.id}: invio non riuscito`);
    if (prova1 || a.id === 'incidente') { await pausa(1200); await scatta(`12-${a.id}-inviati`); }
    if (a.id === 'torace') { await pannello('protocolli'); await scatta('13-protocolli'); }
    continue;
  }
  const g = q.scelte.find((x) => x.p >= 0);
  if (g) { if (a.id === 'arresto') await scatta('14-arresto'); await rispondi(g.id); continue; }
  if (c.genere === 'soccorso') {
    if (a.flag.includes('arrivati')) await premi('[data-a=chiudi]');
    else if (q.coda.some((x) => x.stato === 'squilla')) { await scatta('15-due-linee'); await premi('.testa [data-a=attesa]'); }
    else { await velocita(14); await pausa(100); }
    continue;
  }
  if (!a.scheda.tipo) { await pannello('scheda'); await premi(`.p-scheda [data-a=tipo][data-v="${so.tipo}"]`); if (so.ente) await premi('.p-scheda [data-a=indirizzo][data-v="-1"]'); continue; }
  if (so.ente) { await premi('.testa [data-a=passa]'); await scatta('16-passa'); await premi(`[data-a=trasferisci][data-v=${so.ente}]`); } else await premi('[data-a=chiudi]');
}
await f.waitForFunction(() => window.__112.I.posto === 'rapporto', null, { timeout: 8000 }).catch(() => problemi.push('il rapporto non si apre'));
console.log('giri', giri);
await pausa(300); await foto('16-finali'); await misura('finali'); await premi('#rapporto [data-a=storie]'); await pausa(300); await foto('17-rapporto'); await misura('rapporto');
await f.locator('details.caso summary').nth(3).click(); await pausa(200); await foto('18-rapporto-caso');
const es = await f.evaluate(() => window.__112.turno.s.chiamate.map((c) => [c.id, c.esito?.punti, c.esito?.livello]));
console.log(`\n== ${nome}${telaio ? ' in iframe sandbox' : ''}: ${Math.round((Date.now() - t0) / 1000)} s, faro ${faro}`);
console.log(es.map((x) => x.join(' ')).join(', '));
if (sbagli) { for (const x of ['indirizzo', 'trasporto', 'chiudi', 'richiama']) if (!corretti.has(x)) problemi.push('errore voluto non provato: ' + x); if (es.find((x) => x[0] === 'caduta')[1] >= 100) problemi.push('l\'indirizzo sbagliato non è costato nulla'); } else if (es.some((x) => x[2] !== 'bene')) problemi.push('casi non finiti bene');
if (fatte.size !== 15) problemi.push(`risposte ${fatte.size}/15`);
if (!pause.caffe || !pause.bagno) problemi.push(`pause fatte: ${JSON.stringify(pause)}`);
console.log('pause:', JSON.stringify(pause));
if (fuori.length) problemi.push('richieste esterne: ' + fuori);
console.log('problemi:', [...new Set(problemi)].join('\n  ') || 'nessuno'); console.log('console:', [...new Set(errori)].join('\n  ') || 'pulita');
await b.close(); s.chiudi();
