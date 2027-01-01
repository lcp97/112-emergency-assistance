// node interazioni.mjs dist foto dispositivo [motore] [telaio]: un controllo per ogni difetto delle interazioni, con tocchi veri.
// Le telefonate si fanno squillare a comando; tutto il resto passa da pulsanti e coordinate.
import { avvia, pagina, servi, classica } from './browser.mjs';
const [dist, out, disp, motore = 'chrome', telaio = ''] = process.argv.slice(2);
const s = await servi(dist), b = await avvia(motore), t0 = Date.now(), nome = `${disp}${motore === 'webkit' ? '-webkit' : ''}`;
const { p, f, errori } = await pagina(b, s.url, disp, !!telaio);
const tocco = disp !== 'pc', pausa = (ms) => p.waitForTimeout(ms), foto = (n) => p.screenshot({ path: `${out}/${nome}-i${n}.png` });
let male = 0, n = 0; const ok = (v, m) => { n++; if (!v) { male++; console.log('  NO ', m); } };
const vis = (x) => f.locator(x).filter({ visible: true }), c1 = async (x) => (await vis(x).count()) > 0;
const premi = async (x) => { const l = vis(x).first(); if (tocco) await l.tap({ timeout: 25000 }); else await l.click({ timeout: 25000 }); await pausa(170); };
const testo = async (x) => ((await vis(x).count()) ? (await vis(x).first().innerText()).replace(/\s+/g, ' ') : '');
const T = (fn, a) => f.evaluate(fn, a), punto = (x, y) => (tocco ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
const squilla = (id) => T((i) => { const t = window.__112.turno; t.guidata = true; t.squilla(i); }, id);
const zitti = async () => { for (let i = 0; i < 12 && await T(() => window.__112.turno.s.parla > 0); i++) await premi('[data-a=salta]').catch(() => pausa(100)); };
const tab = async (v) => { if (await c1(`#hud [data-a=apri][data-v=${v}]`)) { await premi(`#hud [data-a=apri][data-v=${v}]`); await f.waitForFunction(() => window.__112.I.posto === 'banco'); await pausa(150); } if (await c1(`#banco [data-a=tab][data-v=${v}]`)) await premi(`#banco [data-a=tab][data-v=${v}]`); };
const scelta = async (id) => { await zitti(); if (!(await c1(`.scelta[data-v=${id}]`))) await premi('[data-a=tel]'); await premi(`.scelta[data-v=${id}]`); await zitti(); };
const mezzo = (id) => T((i) => { const m = window.__112.turno.mezzo(i); return { stato: m.stato, evento: m.evento }; }, id);
const corsa = (fn, v = 60, max = 20000) => T((x) => { window.__112.prova.velocita = x; }, v).then(() => f.waitForFunction(fn, null, { timeout: max }).catch(() => ok(false, 'attesa scaduta: ' + fn))).then(() => T(() => { window.__112.prova.velocita = 1; }));
const comodo = async (dove) => { // comandi interi, abbastanza grandi, non coperti
  const r = await T(() => { const v = []; for (const e of document.querySelectorAll('#ui button')) { if (!e.checkVisibility()) continue; const q = e.getBoundingClientRect(); if (!q.width) continue; if (q.width < 43.5 || q.height < 43.5) v.push(`piccolo ${Math.round(q.width)}x${Math.round(q.height)} ${e.textContent.slice(0, 24)}`); if (q.right > innerWidth + 1 && !e.closest('.eventi') || q.left < -1) v.push('fuori: ' + e.textContent.slice(0, 24)); }
    for (const x of ['.invio', '.striscia', '.testa']) { const e = [...document.querySelectorAll(x)].find((y) => y.checkVisibility()); if (e && e.getBoundingClientRect().bottom > innerHeight + 1) v.push('sotto lo schermo: ' + x); } return v; });
  for (const x of new Set(r)) ok(false, `${dove}: ${x}`); n++;
};
await pausa(6000); await classica(f); await premi('[data-a=nuovo]'); await premi('[data-a=notte]'); await pausa(500);
await T(() => { window.__112.turno.s.ora = 3000; window.__112.turno.guidata = true; });
// prima telefonata: caduta
await squilla('caduta'); await pausa(300); await premi('.linea.squilla'); await tab('scheda'); await scelta('dove').catch(() => {});
if (!(await T(() => 'indirizzo' in window.__112.turno.ch('caduta').flag))) for (let i = 0; i < 6 && !(await T(() => 'indirizzo' in window.__112.turno.ch('caduta').flag)); i++) { const id = await T(() => window.__112.turno.scelte().find((x) => (x.p ?? 0) >= 0)?.id); if (id) await scelta(id); else await zitti(); }
ok(!(await c1('.p-scheda [data-a=coscienza]')), 'scheda: prima solo i campi indispensabili');
// 14: stradario mescolato (qui basta che i pulsanti ci siano tutti; l'ordine è nel test delle regole)
await tab('scheda'); ok((await vis('.p-scheda [data-a=indirizzo]').count()) === 3, '14: due indirizzi e la posizione del telefono');
// 15: posizione e codice si scelgono accanto a Invia
await tab('mappa'); ok(/manca/.test(await testo('.dato[data-v=posizione]')) && /manca/.test(await testo('.dato[data-v=codice]')), '15: accanto a Invia si vede che cosa manca'); await foto('1-manca'); await comodo('mappa');
await premi('.invio .primo'); await premi('.mezzi [data-a=indirizzo][data-v="0"]'); ok(await c1('.mezzi [data-a=codice]'), '15: dopo la posizione propone il codice'); await foto('2-codice'); await premi('.mezzi [data-a=codice][data-v=verde]');
ok(/Mostra|Scegli|tocca/i.test(await testo('.guida-invio')), 'aiuto al primo invio'); await premi('.mezzo[data-v="BRAVO 1"]');
ok((await testo('[data-a=invia]')) === "Invia BRAVO 1 all'evento 1, Novara, codice verde", '2: testo del pulsante: ' + await testo('[data-a=invia]')); await foto('3-invia');
await premi('[data-a=invia]'); ok(/all'?evento 1|per l'evento 1/.test(await testo('.mezzo.qui')) && /arriva tra \d+ min/.test(await testo('.mezzo.qui')), '2: dopo l\'invio dice evento e minuti: ' + await testo('.mezzo.qui')); ok(!(await c1('.guida-invio')), 'aiuto sparito dopo il primo invio');
await comodo('dopo invio');
if (disp === 'verticale') { const q = await T(() => { const r = (x) => [...document.querySelectorAll(x)].find((y) => y.checkVisibility()).getBoundingClientRect(); return [r('#banco .telefonata').height, r('.c2').height]; }); ok(q[1] > q[0] * 1.4, `15: sulla mappa la telefonata si riduce (${q.map(Math.round)})`); }
// 12: chiusura con conferma
await squilla('torace'); await pausa(400); ok(/Linea 2/.test(await testo('.striscia')), '13: lo squillo si vede nella striscia'); await premi('.striscia'); ok((await T(() => window.__112.turno.attiva?.id)) === 'torace', '13: toccare la striscia risponde');
await zitti(); await premi('.testa [data-a=chiudi]'); const av = await testo('[role=alertdialog]'); ok(/manca la posizione/.test(av) && /nessun mezzo/.test(av) && !/Cardiaco|rosso/.test(av), '12: chiede conferma: ' + av); await foto('4-conferma'); await premi('[data-a=no]'); ok((await T(() => window.__112.turno.attiva?.id)) === 'torace', '12: resta in linea');
// 3: lavorare sull'altro evento restando in linea
await tab('mappa'); await premi('.mezzo[data-v="ALFA 2"]'); await premi('.eventi [data-v=caduta]'); ok((await T(() => [window.__112.I.corrente().id, window.__112.turno.attiva.id, window.__112.I.mezzi.size].join())) === 'caduta,torace,0', '3: si cambia evento, la linea resta, la scelta dei mezzi si azzera');
ok(/Stai lavorando sull'evento 1\. Al telefono c'è l'evento 2/.test(await testo('.diverso')), '3: avviso di evento diverso'); await foto('5-diverso'); await comodo('due eventi');
await premi('.eventi [data-v=torace]'); for (let i = 0; i < 6 && !(await T(() => 'indirizzo' in window.__112.turno.ch('torace').flag)); i++) { const id = await T(() => window.__112.turno.scelte().find((x) => (x.p ?? 0) >= 0)?.id); if (id) await scelta(id); else await zitti(); }
await tab('scheda'); await premi('.p-scheda [data-a=indirizzo][data-v="0"]'); await premi('.p-scheda [data-a=codice][data-v=rosso]'); await premi('.p-scheda [data-a=tipo][data-v=Cardiaco]'); ok(await c1('.p-scheda [data-a=coscienza]'), 'scheda: poi compaiono gli altri campi');
// 4: dirottamento con conferma, poi richiamo
await tab('mappa'); if (!(await c1('.mezzo[data-v="BRAVO 1"]'))) await premi('[data-a=tutti-mezzi]'); await premi('.mezzo[data-v="BRAVO 1"]'); ok(/^Sposta BRAVO 1/.test(await testo('[data-a=invia]')), '4: il pulsante dice Sposta: ' + await testo('[data-a=invia]')); await premi('[data-a=invia]'); ok(/sta andando all'evento 1/.test(await testo('.sposta')) && (await mezzo('BRAVO 1')).evento === 'caduta', '4: chiede conferma'); await foto('6-sposta'); await comodo('sposta');
await premi('[data-a=sposta-si]'); ok((await mezzo('BRAVO 1')).evento === 'torace', '4: spostato'); await premi('.mezzo.qui [data-a=richiama]'); ok(/torna in base\?/.test(await testo('.conferma')), '4: conferma del richiamo'); await premi('[data-a=richiama-si]'); ok((await mezzo('BRAVO 1')).evento === '', '4: richiamato');
// 5: tocco sulla mappa, targhette di ALFA 2 e BRAVO 2 una sotto l'altra
await T(() => { const I = window.__112.I; I.mezzi.clear(); I.vm.mossa = false; }); await pausa(300);
for (const id of ['ALFA 2', 'BRAVO 2']) { const alta = await T(() => window.__112.I.mappaTela.clientHeight); await T(() => { window.__112.I.mezzi.clear(); }); await pausa(300); ok(Math.abs((await T(() => window.__112.I.mappaTela.clientHeight)) - alta) < 3, '5: scegliere un mezzo non sposta la mappa'); const q = await T((i) => { const I = window.__112.I, r = I.mappaTela.getBoundingClientRect(), x = I.targhe.find((y) => y.tipo === 'mezzo' && y.id === i); const a = [r.left + x.x + x.w / 2, r.top + x.y + x.h / 2]; return a[0] > r.left && a[0] < r.right && a[1] > r.top && a[1] < r.bottom ? a : null; }, id);
  if (!q) continue; await punto(...q); await pausa(250); const r = await T(() => [...window.__112.I.mezzi].join()); if (id === 'ELI 1') ok(r === '' || r === 'ELI 1', `5: la targhetta di ELI 1 non seleziona altro (${r})`); else ok(r === id, `5: la targhetta di ${id} seleziona ${r || 'niente'}`); }
{ const q = await T(() => { const I = window.__112.I, r = I.mappaTela.getBoundingClientRect(), x = I.targhe.find((y) => y.tipo === 'evento' && y.id === 'torace'); return [r.left + x.x + x.w / 2, r.top + x.y + 6]; }); await punto(...q); await pausa(200); ok((await T(() => window.__112.I.corrente().id)) === 'torace', '5: il segnaposto apre il suo evento'); }
// 8: automedica da sola, 11 e 13: decisioni visibili ovunque
await T(() => window.__112.I.mezzi.clear()); ok((await vis('button.mezzo').count()) === 5, 'elenco: i cinque mezzi più vicini'); const min5 = await T(() => [...document.querySelectorAll('button.mezzo em')].map((x) => parseInt(x.textContent))); ok(min5.every((x, i) => !i || x >= min5[i - 1]), 'elenco: in ordine di arrivo ' + min5); await premi('[data-a=tutti-mezzi]'); ok((await vis('button.mezzo').count()) === 21, 'elenco: poi tutti'); await premi('.mezzo[data-v="MIKE 2"]'); await premi('[data-a=invia]'); await corsa(() => window.__112.turno.ch('torace').tArrivo > 0); await zitti(); await pausa(300);
ok((await T(() => window.__112.turno.aspetta(window.__112.turno.ch('torace')))) === 'trasporto', '8: serve un\'ambulanza'); await premi('.testa [data-a=chiudi]').catch(() => {}); if (await c1('[data-a=chiudi-si]')) await premi('[data-a=chiudi-si]');
await pausa(300); await foto('7-trasporto'); await f.waitForFunction(() => /ambulanza/.test([...document.querySelectorAll('.striscia')].find((x) => x.checkVisibility())?.textContent ?? ''), null, { timeout: 12000 }).catch(() => ok(false, '13: la striscia dice che serve un\'ambulanza'));
await premi('[data-a=indietro]'); await pausa(800); await premi('#hud [data-a=apri][data-v=portatile]'); await pausa(900); await f.waitForFunction(() => /ambulanza/.test([...document.querySelectorAll('.striscia')].find((x) => x.checkVisibility())?.textContent ?? ''), null, { timeout: 12000 }).catch(() => {}); ok(/ambulanza/.test(await testo('.striscia')), '13: si legge anche sul portatile: ' + await testo('.striscia')); await foto('8-portatile'); await comodo('portatile');
await premi('.striscia'); ok((await T(() => [window.__112.I.posto, window.__112.I.corrente().id].join())) === 'banco,torace', '13: la striscia porta all\'evento giusto'); await premi('.mezzo[data-v="ALFA 2"]'); await premi('[data-a=invia]'); ok((await mezzo('ALFA 2')).evento === 'torace', '8: ambulanza aggiunta');
// 12: richiamare un evento chiuso ma aperto
if (disp === 'pc' || await c1('[data-a=richiamach]')) { await premi('[data-a=richiamach][data-v=torace]'); ok((await T(() => window.__112.turno.attiva?.id)) === 'torace', '12: Richiama riapre la telefonata'); await zitti(); }
// aiuto
await premi('[data-a=aiuto]'); ok((await vis('#aiuto li').count()) >= 3, 'aiuto «?»'); await foto('9-aiuto'); const o = await T(() => window.__112.turno.s.ora); await pausa(500); ok((await T(() => window.__112.turno.s.ora)) === o, 'aiuto: l\'orologio si ferma'); await premi('#aiuto .primo');
// quattro linee piene
for (const id of ['arresto', 'soffoca', 'ictus', 'parto']) await squilla(id); await pausa(500); await foto('10-linee'); await comodo('quattro linee');
{ const q = await T(() => [...document.querySelectorAll('.linea:not(.libera)')].filter((x) => x.checkVisibility()).map((x) => { const r = x.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.linea') === x; })); ok(q.length === 4 && q.every(Boolean), `quattro linee tutte toccabili (${q})`); }
// salvataggio vecchio: scartato senza errori
if (!telaio) { await T(() => { const g = window.__112; const v = JSON.parse(JSON.stringify(g.turno.s)); v.versione = 1; for (const c of v.chiamate) { delete c.missione; delete c.n; } window.addEventListener('pagehide', () => localStorage.setItem('112notte.turno', JSON.stringify(v))); }); await p.reload(); await f.waitForFunction(() => window.__112?.I.caricato, null, { timeout: 30000 }); ok(!(await c1('[data-a=continua]')), 'salvataggio vecchio scartato'); await pausa(4000); await premi('[data-a=nuovo]'); await premi('[data-a=notte]'); await pausa(500); ok((await T(() => window.__112.I.posto)) === 'sala', 'si gioca comunque'); }
const e = [...new Set(errori)].filter((x) => !/404|GPU stall|KHR_parallel_shader_compile/.test(x)); ok(!e.length, 'console: ' + e.join(' | '));
console.log(`== interazioni ${nome}${telaio ? ' in iframe' : ''}: ${n - male}/${n} a posto, ${Math.round((Date.now() - t0) / 1000)} s`); await b.close(); s.chiudi();
