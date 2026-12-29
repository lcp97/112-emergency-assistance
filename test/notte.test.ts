/** Gioca notti intere senza grafica, con tre giocatori diversi, e controlla che la simulazione regga. */
import { readFileSync } from 'node:fs';
import { DURATA, Turno, orario, secondi } from '../src/gioco/turno.ts';
import { INTENSITA, NOTTI, componi, prepara, type Intensita } from '../src/gioco/notti.ts';
import { pagella, TITOLI } from '../src/gioco/titoli.ts';
import { spinge, datiManovra } from '../src/gioco/manovre.ts';
import type { Caso, Citta, Codice, Ente } from '../src/gioco/tipi.ts';

const leggi = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const casi: Caso[] = leggi('casi'), citta: Citta = leggi('citta');
let errori = 0;
const controlla = (ok: boolean, msg: string) => { if (!ok) { errori++; console.error('  ERRORE', msg); } };

type Stile = 'esperto' | 'maldestro' | 'assente' | 'solo AML' | 'sarcastico';
const tutti: Caso[] = [...casi, ...leggi('casi_notte')];
/** Guida la manovra come farebbe una persona attenta. */
let battito = 0;
function guidaManovra(t: Turno) {
  const m = t.manovra;
  if (!m) return;
  const d = datiManovra(m.id);
  if (d.tipo === 'ritmo' || d.tipo === 'serie') { if (m.t - battito > (d.tipo === 'ritmo' ? 0.5 : 0.6) || m.t < battito) { battito = m.t; t.batti(); } }
  else { const giu = d.tipo === 'tieni' || spinge(d, m.t); if (giu !== m.giu) t.tieni(giu); }
}

function notte(stile: Stile, reazione = 2.5, scelti = casi, id = '', zitto = false) {
  const t = new Turno(scelti, citta, null, id);
  t.s.seme = scelti.length * 7 + id.length;
  let reale = 0, pausa = 0, massime = 0;
  const dt = 0.1;
  while (!t.s.finito && reale < 7200) {
    t.avanza(dt);
    if (stile !== 'assente' && stile !== 'maldestro') guidaManovra(t);
    if (t.s.radio!.attesa && stile === 'esperto' && !t.attiva) t.rispondiRadio(0);
    reale += dt;
    pausa -= dt;
    massime = Math.max(massime, t.con('squilla', 'attiva', 'attesa').length);
    if (Math.floor(reale / dt) % 3000 === 0) t.s = JSON.parse(JSON.stringify(t.s)); // salvataggio e ripresa
    if (stile === 'assente' || pausa > 0) continue;
    const a = t.attiva;
    if (!a) {
      const c = t.con('attesa')[0] ?? t.con('squilla')[0] ?? t.con('persa').find((x) => !x.esito);
      if (c) { t.rispondi(c.id); pausa = reazione; }
      continue;
    }
    const caso = t.caso(a.id), s = caso.soluzione, sc = a.scheda;
    if (caso.genere === 'soccorso' && !a.mezzi.length && stile !== 'maldestro' && ('indirizzo' in a.flag || stile === 'solo AML')) {
      t.compila(a.id, 'indirizzo', stile === 'solo AML' ? -1 : caso.indirizzi.findIndex((x) => x.ok));
      t.compila(a.id, 'tipo', s.tipo);
      const cod = Object.entries(s.codici!).sort((x, y) => y[1] - x[1])[0][0] as Codice;
      t.compila(a.id, 'codice', cod);
      t.compila(a.id, 'coscienza', s.coscienza!);
      t.compila(a.id, 'respiro', s.respiro!);
      const scelti: string[] = [];
      for (const r of [...s.mezzi!].sort((x, y) => x.length - y.length)) {
        const m = t.s.mezzi.filter((x) => r.includes(x.tipo) && !scelti.includes(x.id) && !t.puoPartire(x, a))
          .sort((x, y) => t.stima(x, a)! - t.stima(y, a)!)[0];
        if (m) scelti.push(m.id);
      }
      const e = t.invia(a.id, scelti).errore;
      controlla(!e, `${a.id}: invio rifiutato: ${e} (${orario(t.s.ora)})`);
      for (const x of s.enti ?? []) t.inoltra(a.id, x as Ente);
      pausa = reazione * 3; // tempo per compilare
      continue;
    }
    if (t.aspetta(a) === 'trasporto' && stile !== 'maldestro') {
      const m = t.s.mezzi.filter((x) => x.tipo !== 'AUTO' && !t.puoPartire(x, a)).sort((x, y) => t.stima(x, a)! - t.stima(y, a)!)[0];
      if (m) { t.invia(a.id, [m.id]); pausa = reazione; continue; }
    }
    const scelte = t.scelte();
    if (t.s.parla > 0) continue;
    const b = stile === 'maldestro' ? scelte.find((x) => (x.p ?? 0) < 0) ?? scelte[0] : (stile === 'sarcastico' && scelte.find((x) => x.sarcasmo)) || scelte.find((x) => (x.p ?? 0) >= 0 && !x.sarcasmo);
    if (t.manovra && t.manovra.id !== 'rcp' && !b) continue;
    if (b) { t.scegli(b.id); pausa = reazione; continue; }
    if (caso.genere === 'soccorso') {
      if (stile === 'maldestro') { t.chiudi(); continue; }
      if (t.con('squilla').length && a.mezzi.length) { t.attesa(); pausa = reazione; }
      else if ('arrivati' in a.flag) t.chiudi();
    } else {
      if (!sc.tipo) { t.compila(a.id, 'tipo', stile === 'maldestro' ? 'Trauma' : s.tipo); pausa = reazione; continue; }
      if (s.ente && stile !== 'maldestro') { t.compila(a.id, 'indirizzo', -1); t.trasferisci(s.ente); } else t.chiudi();
    }
  }
  const es = t.s.chiamate.map((c) => c.esito!);
  controlla(t.s.finito, `${stile}: la notte non finisce (${orario(t.s.ora)}) ${t.s.chiamate.filter((c) => !c.esito).map((c) => c.id + ':' + c.stato)}`);
  const media = es.reduce((a, e) => a + (e?.punti ?? 0), 0) / es.length;
  if (zitto) return { media, massime, t, reale };
  console.log(`\n${stile}: ${media.toFixed(0)}/100, ${(reale / 60).toFixed(1)} minuti reali, fine ${orario(t.s.ora)}, fino a ${massime} linee insieme`);
  for (const c of t.s.chiamate) {
    console.log(`  ${orario(secondi(t.caso(c.id).ora))} ${c.id.padEnd(12)} ${String(c.esito?.punti).padStart(3)} ${c.esito?.livello.padEnd(8)} arrivo ${c.esito?.arrivo ? (c.esito.arrivo / 60).toFixed(1) + "'" : '-'}`
      + ` ${c.mezzi.join(' ')} ${c.esito?.voci.filter((v) => v.punti < v.max).map((v) => `${v.nome} ${v.punti}/${v.max}`).join(', ')}`);
  }
  return { media, massime, t, reale };
}

const parte = process.argv[2]; // nessuna: notte classica; id di una notte: quella, in tutte le intensità
if (!parte) {
const e = notte('esperto'), m = notte('maldestro'), z = notte('assente'), aml = notte('solo AML');
controlla(e.media >= 88, 'un giocatore esperto deve ottenere un punteggio alto');
controlla(e.t.s.chiamate.every((c) => c.esito!.livello === 'bene'), 'con tutte le scelte giuste ogni caso deve finire bene');
controlla(m.media < 45, 'scelte sbagliate devono dare un punteggio basso');
controlla(z.media === 0, 'chi non risponde mai prende zero');
controlla(aml.media < e.media, 'la sola posizione del telefono deve valere meno dell\'indirizzo');
controlla(e.massime >= 2, 'servono chiamate sovrapposte');
controlla(e.t.s.ora < DURATA + 3600, 'il turno non deve sforare troppo');
for (const p of [e, m, z]) { const x = pagella(p.t); controlla(!!x.primo, 'pagella vuota'); console.log(`Pagella: «${x.primo?.nome}» e ${x.altri.map((y) => y.nome).join(', ')}`); }
}

// ---- tutte le notti, tutte le intensità, più sorteggi: chi fa tutto bene deve poter salvare tutti
if (parte) {
  const usati = new Set<string>(), titoli = new Set<string>();
  for (const n of NOTTI.filter((x) => x.id === parte)) for (const q of Object.keys(INTENSITA) as Intensita[]) for (let seme = 1; seme <= 4; seme++) {
    const p = componi(n, tutti, seme * 977, {}, q), nome = `${n.id} ${q} ${seme}`;
    controlla(JSON.stringify(p) === JSON.stringify(componi(n, tutti, seme * 977, {}, q)), `${nome}: stesso seme, notte diversa`);
    controlla(new Set(p.map((x) => x.id)).size === p.length, `${nome}: chiamate doppie`);
    controlla(p.every((x, i) => !i || secondi(p[i - 1].ora) <= secondi(x.ora)), `${nome}: orari fuori ordine`);
    controlla(tutti.find((c) => c.id === p[0].id)!.genere !== 'soccorso' || !!n.fisse?.[0].ora, `${nome}: comincia con un'emergenza`);
    for (const f of n.fisse ?? []) controlla(p.some((x) => x.id === f.id), `${nome}: manca ${f.id}`);
    for (const x of p) { usati.add(x.id); const c = tutti.find((y) => y.id === x.id)!; controlla(!c.notti || c.notti.includes(n.id), `${nome}: ${x.id} non è di questa notte`); }
    const g = notte('esperto', 2.5, prepara(n, tutti, p), n.id, true), male = g.t.s.chiamate.filter((c) => c.esito?.livello !== 'bene');
    controlla(male.length <= (q === 'pesante' ? 1 : 0), `${nome}: ${male.map((c) => `${c.id} ${c.esito?.punti} (${c.esito?.voci.filter((v) => v.punti < v.max * 0.6).map((v) => v.nome + ' ' + v.punti)})`).join('; ')}`);
    if (seme === 1) console.log(`${nome}: ${p.length} chiamate, ${g.media.toFixed(0)}/100, ${(g.reale / 60).toFixed(0)} min, fino a ${g.massime} insieme, radio ${g.t.s.radio!.n}`);
    titoli.add(pagella(g.t).primo?.nome ?? 'NESSUNO');
    if (seme === 1 && q === 'normale') { const x = notte('sarcastico', 2.5, prepara(n, tutti, p), n.id, true), k = x.t.s.stat!; console.log(`   sarcastico: ${x.media.toFixed(0)}/100, ${k.sarcasmi} battute, ${k.richiami ?? 0} richiami, «${pagella(x.t).primo.nome}»`); titoli.add(pagella(x.t).primo.nome); controlla(x.media > 75, `${nome}: il sarcasmo costa troppo`); controlla((k.sarcasmi ?? 0) >= 3, `${nome}: poche occasioni di sarcasmo`); }
  }
  if (parte === 'qualunque') { const v = new Set<string>(); for (const n of NOTTI) for (let i = 0, visti: Record<string, number> = {}; i < 12; i++) for (const x of componi(n, tutti, i * 31 + 5, visti)) { v.add(x.id); visti[x.id] = (visti[x.id] ?? 0) + 1; } controlla(v.size === tutti.length, 'chiamate mai uscite: ' + tutti.filter((c) => !v.has(c.id)).map((c) => c.id)); }
  controlla(!titoli.has('NESSUNO'), 'una pagella senza titolo');
  console.log(`${TITOLI.length} titoli, visti: ${[...titoli].join(', ')}`);
}
console.log(errori ? `\n${errori} errori` : '\nTutto a posto');
process.exit(errori ? 1 : 0);
