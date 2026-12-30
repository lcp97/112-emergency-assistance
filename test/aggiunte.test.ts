/** Manovre al telefono, battute sarcastiche, radio con gli equipaggi, coerenza dei testi. */
import { readFileSync } from 'node:fs';
import { MANOVRE, avanzaManovra, datiManovra, nuovaManovra, premi, qualita, spinge, tocca } from '../src/gioco/manovre.ts';
import { NOTTI, aVoce, componi, prepara } from '../src/gioco/notti.ts';
import { CHIAMATE } from '../src/gioco/radio.ts';
import { GRADI, RIPOSI, chiudi, grado, nuovaCarriera, porta, riposa, sfinito, tocca as tocca2 } from '../src/gioco/carriera.ts';
import { NOMI_RUMORI, RUMORI, campione, rumoriOra } from '../src/linea.ts';
import { STORIE, storie } from '../src/gioco/storie.ts';
import { Turno } from '../src/gioco/turno.ts';
import type { Caso, Citta } from '../src/gioco/tipi.ts';

const leggi = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const casi: Caso[] = [...leggi('casi'), ...leggi('casi_notte')], citta: Citta = leggi('citta');
let errori = 0, n = 0;
const ok = (v: unknown, m: string) => { n++; if (!v) { errori++; console.error('  ERRORE', m); } };

{ // ritmo: chi va a tempo fa bene, chi smette rallenta, chi corre sbaglia
  const suona = (bpm: number, sec = 40) => { const m = nuovaManovra('rcp'); let p = 0; for (let t = 0; t < sec; t += 1 / 60) { if (bpm && t - p >= 60 / bpm) { p = t; tocca(m); } avanzaManovra(m, 1 / 60); } return m; };
  ok(qualita(suona(110)) > 0.85, `ritmo giusto: ${qualita(suona(110)).toFixed(2)}`);
  ok(qualita(suona(0)) < 0.3, 'nessuno guida: il ritmo si perde'); ok(qualita(suona(160)) < 0.4, 'troppo veloce');
  const m = suona(110); for (let t = 0; t < 30; t += 0.1) avanzaManovra(m, 0.1); ok(m.bpm < 80, 'senza guida ci si stanca');
}
{ // serie, pressione, contrazioni
  const s = nuovaManovra('colpi'); for (let i = 0; i < 5; i++) { for (let k = 0; k < 6; k++) avanzaManovra(s, 0.1); tocca(s); } ok(s.finita && qualita(s) > 0.95, 'cinque colpi decisi');
  const f = nuovaManovra('colpi'); for (let i = 0; i < 5; i++) { avanzaManovra(f, 0.15); tocca(f); } ok(f.finita && qualita(f) < 0.7, 'cinque colpetti di fretta valgono meno');
  const p = nuovaManovra('premi'); premi(p, true); for (let t = 0; t < 8; t += 0.1) avanzaManovra(p, 0.1); ok(p.finita && qualita(p) > 0.95 && !p.giu, 'pressione tenuta');
  const o = nuovaManovra('soffi'), d = datiManovra('soffi'); for (let t = 0; t < 15; t += 0.05) { if (o.giu !== spinge(d, o.t)) premi(o, spinge(d, o.t)); avanzaManovra(o, 0.05); } ok(o.finita && qualita(o) > 0.9, `spinte a tempo: ${qualita(o)}`);
  for (const k of MANOVRE) if (k.tipo !== 'ritmo') { const m = nuovaManovra(k.id); for (let t = 0; t < 60; t += 0.1) avanzaManovra(m, 0.1); ok(m.finita, `${k.id}: senza giocatore non finisce mai`); }
}
{ // testi: ogni riferimento esiste
  const nomi = MANOVRE.map((m) => m.id), voci = new Set(casi.map((c) => c.id));
  ok(voci.size === casi.length, 'casi doppi'); ok(new Set(casi.map((c) => c.chiamante)).size >= casi.length - 1, 'chiamanti doppi');
  for (const c of casi) for (const b of c.battute) { ok(!b.manovra || nomi.includes(b.manovra), `${c.id}: manovra ${b.manovra}`); ok(!((b.p ?? 0) < 0 && b.sarcasmo), `${c.id}: ${b.id} è sia battuta sia errore`); ok(b.op.length < 122, `${c.id}: ${b.id} è troppo lunga per un telefono (${b.op.length})`); }
  for (const x of NOTTI) for (const f of x.fisse ?? []) ok(voci.has(f.id), `${x.id}: ${f.id} non esiste`);
  ok(aVoce('03:23') === 'le tre e ventitré' && aVoce('00:10') === 'mezzanotte e dieci' && aVoce('01:01') === "l'una e un minuto" && aVoce('04:48') === 'le quattro e quarantotto' && aVoce('22:00') === 'le dieci', 'ora a voce');
  for (const x of NOTTI) for (const c of prepara(x, casi, componi(x, casi, 5))) ok(!/\{ora\}/.test(JSON.stringify(c.battute)), `${c.id}: ora non detta`);
}
const apri = (id: string) => { const t = new Turno([casi.find((c) => c.id === id)!], citta); t.s.ora = 60; t.squilla(id); t.rispondi(id); t.salta(); return t; };
{ // battute: tolgono sonno, non tolgono punti; al massimo una per volta, mai più di quattro frasi
  const t = apri('gatto'); t.bisogni.s.livelli.sonno = 0.5; t.scegli('ferito'); t.salta();
  const b = t.scelte().find((x) => x.sarcasmo)!; ok(b, 'manca la battuta'); t.scegli(b.id); t.salta();
  ok(t.s.stat!.sarcasmi === 1 && t.bisogni.livello('sonno') < 0.5 && !t.attiva!.errori.length, 'la battuta non sveglia, o costa');
  for (const c of casi) ok(c.battute.filter((x) => x.sarcasmo).length <= 1, `${c.id}: troppe battute`);
  for (const c of casi) { const t = apri(c.id); for (let i = 0; i < 12; i++) { const s = t.scelte(); ok(s.length <= 4, `${c.id}: ${s.length} frasi`); if (!s.length) break; t.scegli(s[i % s.length].id); t.salta(); } }
}
{ // chi viene liquidato riattacca, ma si può richiamare
  const t = apri('suocera'); t.scegli('niente_male'); for (let i = 0; i < 100; i++) t.avanza(0.1);
  ok(t.ch('suocera').stato === 'persa', 'non ha riattaccato'); t.rispondi('suocera'); t.salta(); ok(t.attiva?.id === 'suocera' && t.scelte().length > 0, 'non si può richiamare');
}
{ // manovra nel turno: le frasi aspettano, poi tornano
  const t = apri('soffoca'); t.scegli('tosse'); t.salta(); t.scegli('colpi'); t.salta(); ok(t.manovra?.id === 'colpi' && !t.scelte().length, 'colpi: le frasi non aspettano');
  for (let i = 0; i < 5; i++) { for (let k = 0; k < 6; k++) t.avanza(0.1); t.batti(); } t.avanza(0.1); ok(!t.manovra && t.scelte().some((x) => x.id === 'heimlich'), 'dopo i colpi non si prosegue');
  const a = apri('arresto'); for (const x of ['sveglio', 'respira', 'rcp']) { a.scegli(x); a.salta(); } ok(a.manovra?.id === 'rcp' && a.scelte().length > 0, 'durante il massaggio si continua a parlare');
}
{ // radio: ogni domanda ha risposte, gli effetti arrivano ai mezzi
  for (const k of CHIAMATE) ok(k.risposte.length >= 2 && k.risposte.every((r) => r.op.length < 70), `${k.id}: risposte`);
  const t = apri('caduta'); t.scegli('dove'); t.salta(); t.compila('caduta', 'indirizzo', 0); t.compila('caduta', 'codice', 'verde'); t.invia('caduta', ['BRAVO 9']);
  const m = t.mezzo('BRAVO 9'), prima = t.mancano(m)!; ok(t.chiedi('BRAVO 9', 'svelti').length > 5 && t.mancano(m)! < prima, 'muovetevi non accorcia');
  while (m.stato !== 'viaggio') t.avanza(0.5);
  t.avanza(5); const q = t.mancano(m)!; t.s.radio!.attesa = { mezzo: 'BRAVO 9', id: 'livello', da: t.s.ora }; t.rispondiRadio(1); ok(t.mancano(m)! > q, 'aspettare al passaggio a livello non costa'); ok(!t.s.radio!.attesa, 'la radio resta aperta');
  m.stato = 'rientro'; t.s.radio!.attesa = { mezzo: 'BRAVO 9', id: 'pausa', da: t.s.ora }; t.rispondiRadio(0); ok(/pausa/.test(t.puoPartire(m, t.ch('caduta'))), 'durante la pausa il mezzo è disponibile'); t.s.ora += 700; ok(!t.puoPartire(m, t.ch('caduta')) || /già/.test(t.puoPartire(m, t.ch('caduta'))), 'la pausa non finisce mai');
}
{ // carriera: le notti girano, la stanchezza pesa ma non blocca, la fiducia si guadagna e si perde
  for (const seme of [1, 77, 4242, 999999]) {
    let c = nuovaCarriera(seme); const ids: string[] = [];
    for (let i = 0; i < 21; i++) { const q = tocca2(c, NOTTI); ids.push(q.notte.id); c = { ...c, notti: [...c.notti, { id: q.notte.id, punti: 70, bene: 9, parziale: 4, male: 2, titolo: '', fiducia: 4 }] }; }
    ok(ids[0] === 'qualunque' && !ids.slice(0, 3).includes('maxi') && ids.every((x, i) => x !== ids[i - 1]) && new Set(ids.slice(0, 7)).size === 7, `giro delle notti ${seme}: ${ids.join(' ')}`);
  }
  const gioca = (c: ReturnType<typeof nuovaCarriera>, livello: 'bene' | 'male', punti: number) => { const t = new Turno(casi.slice(0, 5), citta, null, 'luna'); t.porta(porta(c), true); t.s.finito = true; for (const x of t.s.chiamate) x.esito = { punti, livello, testo: '', voci: [], errori: [], risposta: 5, invio: 60, arrivo: 600 }; return chiudi(c, t); };
  let b = nuovaCarriera(5), m = nuovaCarriera(5), s = nuovaCarriera(5);
  for (let i = 0; i < 16; i++) { b = riposa(gioca(b, 'bene', 92), i % 2 ? 'casa' : 'dormi'); m = riposa(gioca(m, 'male', 20), 'dormi'); }
  ok(grado(b) === GRADI.at(-1) && b.stanchezza < 75, `chi lavora bene arriva in cima: ${grado(b).nome}, ${b.stanchezza}`); ok(grado(m) === GRADI[0] && m.fiducia === 0, 'chi lascia sole le persone resta in prova');
  for (let i = 0; i < 4 && !sfinito(s); i++) s = i ? gioca(riposa(s, 'cambio'), 'bene', 80) : gioca(s, 'bene', 80); ok(sfinito(s) && riposa(s, 'cambio').stanchezza === 20, 'chi non dorme mai viene mandato a casa');
  ok(RIPOSI.every((r) => r.testi.length >= 3), 'giorni a casa');
  const c = casi.find((x) => x.id === 'torace')!, prova = (f: number) => { const t = new Turno([{ ...c, ora: '22:05' }], citta, null, 'luna'); t.porta({ stanchezza: 80, fiducia: f, coperte: f >= 60 ? 1 : 0 }, true); let via = 0; for (let i = 0; i < 9000 && !via; i++) { t.avanza(0.2); if (t.s.chiamate[0].stato === 'persa') via = t.s.ora; } return { via, t }; };
  const si = prova(70), no = prova(40); ok(si.via > no.via + c.pazienza * 0.9 && si.t.s.carriera!.coperte === 0, `il collega tiene viva la linea: ${Math.round(no.via)} e ${Math.round(si.via)}`);
  ok(si.t.bisogni.livello('sonno') > 0.3 && si.t.bisogni.scorcia < 1 && new Turno([c], citta, si.t.s, 'luna').bisogni.stanco === 0.8, 'la stanchezza si porta dietro, anche dopo una ricarica');
}
{ // rumori al telefono: si possono calcolare tutti, finiscono quando devono, e chi li coglie risparmia domande
  for (const n of NOMI_RUMORI) { const y = campione(n); let e = 0; for (const x of y) e += x * x; e = Math.sqrt(e / y.length); ok(y.every((x) => Number.isFinite(x) && Math.abs(x) <= 1) && e > 0.02 && y.length / 22050 < 9.5, `${n}: volume ${e.toFixed(3)}`); }
  for (const k of casi) {
    const r = RUMORI[k.id]; ok(r?.every((x) => NOMI_RUMORI.includes(x.s) && x.v > 0 && x.v <= 1), `${k.id}: rumori`);
    const flag = new Set([...k.battute, ...(k.eventi ?? [])].flatMap((b) => b.da ?? [])); ok(r.every((x) => [x.se, x.no].every((f) => !f || flag.has(f))), `${k.id}: rumore legato a un fatto che non esiste`);
    for (const b of k.battute.filter((x) => x.suono)) { ok(r.some((x) => x.s === b.suono && x.dice), `${k.id}: la frase nasce da un rumore che non c'è`); ok(k.battute.some((x) => x !== b && !x.suono && x.da?.some((f) => b.da!.includes(f))), `${k.id}: senza il rumore non si può sapere`); }
  }
  const t = apri('arresto'); ok(t.scelte().some((b) => b.suono), 'il rantolo si può cogliere'); t.scegli('sento'); t.salta(); const c = t.attiva!;
  ok('non_respira' in c.flag && !t.scelte().some((b) => b.id === 'sveglio' || b.id === 'respira') && t.scelte().some((b) => b.id === 'rcp'), 'colto il rantolo si passa al massaggio');
  ok(rumoriOra('arresto', {}).length === 1 && !rumoriOra('arresto', { rcp: 1 }).length, 'il rantolo finisce');
}
{ // com'è andata a finire: ogni caso ha tre seguiti diversi, e chi non ha avuto risposta lo si dice
  for (const k of casi) { const s = STORIE[k.id]; ok(s && (['bene', 'parziale', 'male'] as const).every((l) => s[l]?.length === 2 && s[l][1].length > 25 && s[l][1].length < 260 && s[l][1] !== k.esiti[l]), `${k.id}: seguito`); }
  ok(Object.keys(STORIE).every((x) => x === '_nessuno' || casi.some((k) => k.id === x)), 'storie senza caso');
  ok(!JSON.stringify(STORIE).includes('—'), 'lineette nelle storie');
  const t = new Turno(casi.slice(0, 5), citta, null, 'luna'); for (let i = 0; i < 40000 && !t.s.finito; i++) t.avanza(1);
  const s = storie(t); ok(t.s.finito && s.length === 5 && s.every((x) => x.livello === 'male' ? x.parte.includes('risposta') : true), 'storie di una notte senza risposte'); ok(s.findIndex((x) => !x.grave) >= s.filter((x) => x.grave).length, 'prima i casi gravi');
}
console.log(errori ? `${errori} errori su ${n}` : `Aggiunte: ${n} controlli a posto`);
process.exit(errori ? 1 : 0);
