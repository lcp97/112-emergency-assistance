/** Gioca notti intere senza grafica, con tre giocatori diversi, e controlla che la simulazione regga. */
import { readFileSync } from 'node:fs';
import { DURATA, Turno, orario, secondi } from '../src/gioco/turno.ts';
import type { Caso, Citta, Codice, Ente } from '../src/gioco/tipi.ts';

const leggi = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const casi: Caso[] = leggi('casi'), citta: Citta = leggi('citta');
let errori = 0;
const controlla = (ok: boolean, msg: string) => { if (!ok) { errori++; console.error('  ERRORE', msg); } };

type Stile = 'esperto' | 'maldestro' | 'assente' | 'solo AML';

function notte(stile: Stile, reazione = 2.5) {
  const t = new Turno(casi, citta);
  let reale = 0, pausa = 0, massime = 0;
  const dt = 0.1;
  while (!t.s.finito && reale < 7200) {
    t.avanza(dt);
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
    const b = stile === 'maldestro' ? scelte.find((x) => (x.p ?? 0) < 0) ?? scelte[0] : scelte.find((x) => (x.p ?? 0) >= 0);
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
  console.log(`\n${stile}: ${media.toFixed(0)}/100, ${(reale / 60).toFixed(1)} minuti reali, fine ${orario(t.s.ora)}, fino a ${massime} linee insieme`);
  for (const c of t.s.chiamate) {
    console.log(`  ${orario(secondi(t.caso(c.id).ora))} ${c.id.padEnd(12)} ${String(c.esito?.punti).padStart(3)} ${c.esito?.livello.padEnd(8)} arrivo ${c.esito?.arrivo ? (c.esito.arrivo / 60).toFixed(1) + "'" : '-'}`
      + ` ${c.mezzi.join(' ')} ${c.esito?.voci.filter((v) => v.punti < v.max).map((v) => `${v.nome} ${v.punti}/${v.max}`).join(', ')}`);
  }
  return { media, massime, t };
}

const e = notte('esperto'), m = notte('maldestro'), z = notte('assente'), aml = notte('solo AML');
controlla(e.media >= 88, 'un giocatore esperto deve ottenere un punteggio alto');
controlla(e.t.s.chiamate.every((c) => c.esito!.livello === 'bene'), 'con tutte le scelte giuste ogni caso deve finire bene');
controlla(m.media < 45, 'scelte sbagliate devono dare un punteggio basso');
controlla(z.media === 0, 'chi non risponde mai prende zero');
controlla(aml.media < e.media, 'la sola posizione del telefono deve valere meno dell\'indirizzo');
controlla(e.massime >= 2, 'servono chiamate sovrapposte');
controlla(e.t.s.ora < DURATA + 3600, 'il turno non deve sforare troppo');
console.log(errori ? `\n${errori} errori` : '\nTutto a posto');
process.exit(errori ? 1 : 0);
