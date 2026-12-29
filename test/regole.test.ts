/** Un controllo per ogni difetto trovato nel collegamento tra telefonate, eventi e mezzi. I numeri sono quelli di docs/prove.md. */
import { readFileSync } from 'node:fs';
import { DURATA, RITMO, Turno, VERSIONE } from '../src/gioco/turno.ts';
import type { Caso, Chiamata, Citta, Codice, Ente, Stato } from '../src/gioco/tipi.ts';

const leggi = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const casi: Caso[] = leggi('casi'), citta: Citta = leggi('citta');
let errori = 0, n = 0;
const ok = (v: unknown, msg: string) => { n++; if (!v) { errori++; console.error('  ERRORE', msg); } };
const nuovo = () => { const t = new Turno(casi, citta); t.guidata = true; t.s.ora = 60; return t; }; // telefonate a comando
const apri = (t: Turno, id: string) => { t.squilla(id); t.rispondi(id); t.salta(); return t.ch(id); };
const giusto = (t: Turno, id: string) => t.caso(id).indirizzi.findIndex((x) => x.ok);
const pronta = (t: Turno, id: string, codice: Codice = 'rosso', ind = giusto(t, id)) => { const c = apri(t, id); t.compila(id, 'indirizzo', ind); t.compila(id, 'codice', codice); t.compila(id, 'tipo', t.caso(id).soluzione.tipo); return c; };
/** Avanza finché f è vera; restituisce i secondi reali trascorsi. */
const finche = (t: Turno, f: () => boolean, max = 1200) => { let r = 0; while (!f() && r < max) { t.avanza(0.1); t.salta(); r += 0.1; } return r; };
const voce = (c: Chiamata, nome: string) => c.esito!.voci.find((v) => v.nome === nome)!;
const m = (t: Turno, id: string) => t.mezzo(id);
const radio = (t: Turno) => t.s.log.map((l) => l.testo).join('\n');

{ // 1. numero stabile
  const t = nuovo(), a = apri(t, 'convulsioni'); t.chiudi(); const b = apri(t, 'alcol');
  ok(a.linea === b.linea, '1: la linea si libera e si riusa'); ok(a.n === 1 && b.n === 2, '1: due eventi hanno numeri diversi');
  t.rispondi('convulsioni'); ok(a.n === 1 && a.linea !== b.linea, '1: il numero resta dopo il richiamo');
  t.compila('alcol', 'indirizzo', giusto(t, 'alcol')); t.compila('alcol', 'codice', 'giallo'); t.invia('alcol', ['BRAVO 2']);
  ok(/BRAVO 2.*evento 2, Domodossola, codice giallo/.test(radio(t)), '1: la radio dice evento e luogo');
}
{ // 2. minuti veri
  const t = nuovo(); pronta(t, 'caduta', 'verde'); const s = t.stima(m(t, 'BRAVO 1'), t.ch('caduta'))!; t.invia('caduta', ['BRAVO 1']);
  ok(Math.abs(t.mancano(m(t, 'BRAVO 1'))! - s) < 0.01, '2: i minuti dopo l\'invio coincidono con la stima');
  const da = t.s.ora; finche(t, () => t.ch('caduta').tArrivo > 0); ok(Math.abs((t.s.ora - da) / 60 - s) < 0.6, `2: arriva quando promesso (${s.toFixed(1)} contro ${((t.s.ora - da) / 60).toFixed(1)})`);
}
{ // 3. lavorare su un altro evento restando in linea
  const t = nuovo(); pronta(t, 'caduta', 'verde'); t.chiudi(); apri(t, 'torace');
  ok(!t.invia('caduta', ['BRAVO 1']).errore && t.attiva!.id === 'torace', '3: si invia per un evento mentre si parla con un altro'); ok(m(t, 'BRAVO 1').evento === 'caduta' && !t.ch('torace').mezzi.length, '3: il mezzo va all\'evento scelto');
}
{ // 4. richiamo e dirottamento
  const t = nuovo(), a = pronta(t, 'caduta', 'verde'); t.invia('caduta', ['BRAVO 1', 'INDIA 1']); finche(t, () => m(t, 'INDIA 1').stato === 'viaggio');
  const b = pronta(t, 'torace');
  ok(t.invia('torace', ['INDIA 1']).errore && m(t, 'INDIA 1').evento === 'caduta', '4: senza conferma non si sposta'); const pos = [...m(t, 'INDIA 1').pos];
  ok(!t.invia('torace', ['INDIA 1'], true).errore && m(t, 'INDIA 1').evento === 'torace', '4: con conferma si sposta'); ok(m(t, 'INDIA 1').pos[0] === pos[0] && !a.mezzi.includes('INDIA 1') && b.mezzi.includes('INDIA 1'), '4: riparte da dov\'è e cambia evento');
  ok(t.richiama('BRAVO 1') && a.mezzi.length === 0 && a.tInvio === 0, '4: richiamo'); ok(['rientro', 'libero'].includes(m(t, 'BRAVO 1').stato), '4: il richiamato rientra');
  ok(!t.puoPartire(m(t, 'BRAVO 1'), b), '4: chi rientra è di nuovo disponibile'); t.invia('torace', ['BRAVO 1']); finche(t, () => b.tArrivo > 0); ok(b.tArrivo > 0, '4: il mezzo dirottato arriva');
  ok(!t.richiama('ALFA 1'), '4: un mezzo in base non si richiama');
}
{ // 6. la radio nomina solo chi parte
  const t = nuovo(); pronta(t, 'torace'); t.invia('torace', ['ALFA 2']); pronta(t, 'soffoca'); t.s.log = [];
  const r = t.invia('soffoca', ['ALFA 2', 'BRAVO 1']); ok(r.partiti.join() === 'BRAVO 1' && r.esclusi.join() === 'ALFA 2', '6: esito dell\'invio'); ok(!/ALFA 2/.test(radio(t)), '6: la radio non annuncia chi non parte');
}
{ // 7. codice e indirizzo durante la missione
  const t = nuovo(), c = pronta(t, 'torace', 'verde'); t.invia('torace', ['ALFA 1']); const v = m(t, 'ALFA 1').vel; t.compila('torace', 'codice', 'rosso'); ok(m(t, 'ALFA 1').vel > v, '7: il codice cambia la velocità in corsa');
  t.compila('torace', 'codice', 'verde'); finche(t, () => c.tArrivo > 0); t.compila('torace', 'codice', 'rosso'); t.chiudi(); finche(t, () => !!c.esito); ok(voce(c, 'Codice').punti === 0, '7: correggere dopo l\'arrivo non dà punti');
  const u = nuovo(), d = pronta(u, 'torace', 'verde'); u.invia('torace', ['ALFA 1']); finche(u, () => m(u, 'ALFA 1').fatto > 150); u.compila('torace', 'codice', 'rosso'); finche(u, () => d.tArrivo > 0); u.chiudi(); finche(u, () => !!d.esito);
  ok(voce(d, 'Codice').punti > 0 && voce(d, 'Codice').punti < 10, '7: correggere in corsa dà punti parziali');
  const w = nuovo(), e = pronta(w, 'torace', 'rosso', 1); w.chiudi(); finche(w, () => !!e.esito); ok(voce(e, 'Localizzazione').punti === 0, '7: indirizzo sbagliato senza invio vale zero');
  const z = nuovo(), g = pronta(z, 'torace', 'rosso'); z.invia('torace', ['ALFA 1']); finche(z, () => g.tArrivo > 0); z.compila('torace', 'indirizzo', 1); ok(g.scheda.indirizzo === giusto(z, 'torace'), '7: dopo l\'arrivo la posizione è fissata');
}
for (const [id, auto] of [['torace', 'MIKE 2'], ['anafilassi', 'MIKE 3']]) { // 8. automedica
  const t = nuovo(), c = pronta(t, id); t.invia(id, [auto]); finche(t, () => c.tArrivo > 0); ok(t.aspetta(c) === 'trasporto' && /automedica non trasporta/.test(radio(t)), `8 ${id}: l'automedica chiede un'ambulanza`);
  t.chiudi(); finche(t, () => !!c.esito); ok(voce(c, 'Mezzi ed enti').punti <= 10 && c.esito!.livello !== 'bene' && /non trasporta/.test(voce(c, 'Mezzi ed enti').nota), `8 ${id}: da sola non basta`);
  const u = nuovo(), d = pronta(u, id); u.invia(id, [auto, 'BRAVO 1']); finche(u, () => d.tArrivo > 0); u.chiudi(); finche(u, () => !!d.esito); ok(voce(d, 'Mezzi ed enti').punti === 20, `8 ${id}: automedica e ambulanza vanno bene`);
}
{ // 9. un paziente, una sola ambulanza che trasporta
  const t = nuovo(), c = pronta(t, 'arresto'); t.invia('arresto', ['ALFA 1', 'BRAVO 1']); let insieme = 0; finche(t, () => { insieme = Math.max(insieme, t.s.mezzi.filter((x) => x.stato === 'trasporto' || x.stato === 'ospedale').length); return c.trasportati > 0 && ['ALFA 1', 'BRAVO 1'].every((x) => m(t, x).stato === 'libero'); });
  ok(insieme === 1 && c.trasportati === 1, '9: trasporta un mezzo solo'); ok(/ALFA 1: evento 1, paziente a bordo/.test(radio(t)) && !/BRAVO 1: evento 1, paziente/.test(radio(t)), '9: trasporta il più attrezzato');
  const u = nuovo(), d = pronta(u, 'incidente'); u.invia('incidente', ['BRAVO 3', 'ELI 1']); finche(u, () => d.trasportati === 2); ok(d.trasportati === 2, '9: due feriti, due trasporti');
}
{ // 10. elisoccorso
  const t = nuovo(), c = pronta(t, 'incidente'); t.invia('incidente', ['ELI 1']); finche(t, () => m(t, 'ELI 1').stato === 'trasporto'); ok(c.trasportati === 1 && m(t, 'ELI 1').vel === 0.61, '10: trasporta a velocità di volo');
  t.invia('incidente', ['BRAVO 3']); finche(t, () => m(t, 'ELI 1').stato === 'ospedale'); ok(m(t, 'ELI 1').pos[0] === citta.luoghi['h-Novara'][0], '10: arriva in ospedale');
}
{ // 11. il tempo rallenta quando serve una decisione
  const t = nuovo(), c = pronta(t, 'torace'); t.chiudi(); t.avanza(0.1); ok(t.ritmo() === RITMO.decisione && /Evento 1: nessun mezzo assegnato/.test(radio(t)), '11: rallenta e avvisa');
  const r = finche(t, () => !!c.esito); ok(r > 120, `11: restano ${r.toFixed(0)} s reali per rimediare`);
  const u = nuovo(), d = pronta(u, 'torace', 'rosso', 1); u.invia('torace', ['ALFA 1']); u.chiudi(); finche(u, () => m(u, 'ALFA 1').stato === 'cerca'); ok(u.aspetta(d) === 'indirizzo' && u.ritmo() === RITMO.decisione, '11: rallenta anche con l\'indirizzo sbagliato');
  u.compila('torace', 'indirizzo', giusto(u, 'torace')); ok(m(u, 'ALFA 1').stato === 'viaggio', '11: corretto l\'indirizzo il mezzo riparte'); finche(u, () => d.tArrivo > 0); ok(d.tArrivo > 0, '11: e arriva');
  const w = nuovo(), e = pronta(w, 'torace', 'rosso', 1); w.invia('torace', ['ALFA 1']); w.chiudi(); finche(w, () => e.tArrivo > 0); ok(e.tArrivo > 0 && e.indirizzoSbagliato, '11: senza correzione va alla posizione del telefono');
}
{ // 12. chiudere e richiamare
  const t = nuovo(), c = apri(t, 'torace'); ok(t.sospesi(c).length === 4, '12: elenca ciò che manca'); t.compila('torace', 'tipo', 'Non emergenza'); ok(!t.sospesi(c).length, '12: niente avvisi se è classificata non emergenza');
  t.compila('torace', 'tipo', 'Cardiaco'); t.chiudi(); ok(t.rispondi('torace') === '' && t.attiva === c && c.linea > 0, '12: si richiama finché l\'evento è aperto');
  const u = nuovo(), d = apri(u, 'farmacia'); u.compila('farmacia', 'tipo', 'Non emergenza'); u.chiudi(); finche(u, () => !!d.esito); u.rispondi('farmacia'); ok(!u.attiva, '12: a evento concluso non si richiama');
}
{ // 14. ordine degli indirizzi
  const t = nuovo(), piu = t.s.chiamate.filter((c) => t.caso(c.id).indirizzi.length > 1), primi = piu.filter((c) => t.indirizzi(c)[0].i === giusto(t, c.id)).length;
  ok(primi > 1 && primi < piu.length - 2, `14: il giusto è primo in ${primi} casi su ${piu.length}`); ok(piu.every((c) => JSON.stringify(t.indirizzi(c)) === JSON.stringify(nuovo().indirizzi(c)) && t.indirizzi(c).length === t.caso(c.id).indirizzi.length), '14: ordine stabile e completo');
}
{ // attesa, linea caduta, passaggi, schede
  const t = nuovo(), c = pronta(t, 'arresto'); t.attesa(); ok(c.stato === 'attesa', 'attesa'); t.rispondi('arresto'); ok(t.attiva === c, 'ripresa'); t.attesa(); finche(t, () => (c.stato as string) === 'persa'); ok(c.stato === 'persa' && c.linea > 0, 'linea caduta'); t.rispondi('arresto'); ok(t.attiva === c && c.richiami === 1, 'richiamata');
  for (const e of ['VVF', 'FFO'] as Ente[]) t.inoltra('arresto', e); t.inoltra('arresto', 'VVF'); ok(c.enti.length === 2 && /Vigili del fuoco: scheda dell'evento 1/.test(radio(t)), 'schede inoltrate una volta sola');
  const d = apri(t, 'muta'); t.trasferisci('FFO'); ok(d.stato === 'chiusa' && d.trasferita === 'FFO' && /evento 2/.test(radio(t)), 'trasferimento'); finche(t, () => !!d.esito); ok(voce(d, 'Centrale competente').punti === 35, 'trasferimento valutato');
}
{ // quattro linee piene
  const t = nuovo(); for (const id of ['farmacia', 'caduta', 'torace', 'arresto']) t.squilla(id); ok(!t.squilla('soffoca') && t.ch('soffoca').stato === 'futura', 'linee piene: la quinta aspetta');
  t.rispondi('farmacia'); t.chiudi(); ok(t.squilla('soffoca'), 'linee piene: entra quando se ne libera una'); ok(t.rispondi('farmacia') !== '' && t.ch('farmacia').stato === 'chiusa', 'linee piene: il richiamo avvisa');
}
{ // mezzi esauriti
  const t = nuovo(); pronta(t, 'incidente'); const tutti = t.s.mezzi.map((x) => x.id); ok(t.invia('incidente', tutti).partiti.length === tutti.length, 'partono tutti'); pronta(t, 'torace');
  ok(t.invia('torace', tutti).errore !== '' && !t.ch('torace').mezzi.length, 'mezzi esauriti: rifiuto chiaro'); ok(!t.invia('torace', ['ALFA 2'], true).errore, 'mezzi esauriti: si può dirottare');
}
{ // salvataggi: con mezzi in viaggio, e di una versione precedente
  const t = nuovo(); pronta(t, 'torace'); t.invia('torace', ['ALFA 1']); finche(t, () => m(t, 'ALFA 1').stato === 'viaggio');
  const u = new Turno(casi, citta, JSON.parse(JSON.stringify(t.s))); u.guidata = true; const q = u.mancano(m(u, 'ALFA 1')); ok(q === t.mancano(m(t, 'ALFA 1')), 'salvataggio: i minuti sono gli stessi'); finche(u, () => u.ch('torace').tArrivo > 0); ok(u.ch('torace').tArrivo > 0, 'salvataggio: il mezzo ripreso arriva');
  const vecchio = JSON.parse(JSON.stringify(t.s)) as Stato; vecchio.versione = VERSIONE - 1; for (const c of vecchio.chiamate) delete (c as Partial<Chiamata>).missione; const w = new Turno(casi, citta, vecchio); ok(w.s.ora === 0 && w.s.versione === VERSIONE, 'salvataggio vecchio scartato'); w.avanza(1);
}
{ // inizio graduale: nessuna sovrapposizione prima della terza telefonata
  const t = new Turno(casi, citta); let max = 0; while (t.s.ora < 4500) { t.avanza(0.1); if (t.ch('torace').stato !== 'futura') break; max = Math.max(max, t.con('squilla', 'attiva', 'attesa').length); if (t.con('squilla')[0]?.id === 'farmacia') t.rispondi('farmacia'); if (t.ch('farmacia').stato === 'attiva' && t.s.ora > 2600) t.chiudi(); }
  ok(max === 1, `inizio graduale: al massimo ${max} telefonata insieme`); ok(DURATA > 0, '');
}
console.log(errori ? `\n${errori} errori su ${n}` : `Regole: ${n} controlli a posto`);
process.exit(errori ? 1 : 0);
