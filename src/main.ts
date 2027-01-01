import { CHIAMATE } from './gioco/radio.ts';
import './ui/stile.css';
import datiCasi from '../data/casi.json';
import datiNotte from '../data/casi_notte.json';
import datiCitta from '../data/citta.json';
import datiProt from '../data/protocolli.json';
import { porta, tocca, type Carriera } from './gioco/carriera.ts';
import { RUMORI, rumoriOra } from './linea.ts';
import datiGuida from '../data/guida.json';
import type { Caso, Citta, Stato } from './gioco/tipi.ts';
import { NOTTI, componi, notte, prepara, type Intensita } from './gioco/notti.ts';
import { orario, Turno, VERSIONE } from './gioco/turno.ts';
import { Audio112 } from './audio.ts';
import { Faro } from './ui/faro.ts';
import { Guida, type DatiGuida } from './ui/guida.ts';
import { Interfaccia, type Opzioni, type Protocollo } from './ui/interfaccia.ts';
import { Gesti } from './mondo/gesti.ts';
import { Scena, type Qualita } from './mondo/scena.ts';
import { Schermi } from './mondo/schermi.ts';
import { leggi, scrivi } from './salva.ts';

const casi = [...datiCasi, ...datiNotte] as unknown as Caso[], citta = datiCitta as unknown as Citta, prot = datiProt as Protocollo[];
const opz: Opzioni = { qualita: 'auto', volume: 0.7, voce: true, sensibilita: 1, mouse: false, bisogni: true, quanto: 'normale', ...leggi<Partial<Opzioni>>('opzioni', {}) };

/** Livello iniziale secondo il dispositivo; poi si adatta ai fotogrammi misurati. */
function qualitaAuto(): Qualita {
  const tocco = matchMedia('(pointer: coarse)').matches, poca = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4 || (navigator.hardwareConcurrency ?? 8) < 4;
  return tocco || poca ? 'leggera' : 'alta';
}
const vista = document.getElementById('vista')!, ui = document.getElementById('ui')!;
/** Il turno salvato, se è di questa versione: quelli più vecchi si scartano. */
const riprendi = (): Stato | null => {
  const x = leggi<Stato | null>('turno', null);
  return x?.versione === VERSIONE && x.chiamate?.every((c) => casi.some((k) => k.id === c.id)) && x.mezzi?.length === citta.mezzi.length && !x.finito && x.ora > 0 ? x : null;
};
const valido = riprendi();
if (valido?.radio?.attesa && !CHIAMATE.some((k) => k.id === valido.radio!.attesa!.id)) valido.radio.attesa = null;
/** Rimette in piedi il turno salvato: stessa notte, stesse chiamate, stessi orari. */
const daSalvato = (x: Stato | null) => {
  if (!x) return new Turno(prepara(NOTTI[0], casi, componi(NOTTI[0], casi, 1)), citta);
  const p = x.programma ?? (datiCasi as unknown as Caso[]).map((c) => ({ id: c.id, ora: c.ora }));
  return new Turno(prepara(notte(x.notte), casi, p), citta, x);
};
/** Una notte nuova: prima le chiamate mai sentite, poi le altre. */
function nuovaNotte(id: string, quanto: Intensita) {
  const ultima = leggi('ultimaNotte', ''), libere = NOTTI.filter((n) => n.id !== ultima), n = NOTTI.find((x) => x.id === id) ?? libere[Math.floor(Math.random() * libere.length)];
  const visti = leggi<Record<string, number>>('visti', {}), seme = Math.floor(Math.random() * 1e9), p = prova.programma ?? componi(n, casi, seme, visti, quanto);
  for (const x of p) visti[x.id] = (visti[x.id] ?? 0) + 1;
  scrivi('visti', visti); scrivi('ultimaNotte', n.id);
  const t = new Turno(prepara(n, casi, p), citta, null, n.id);
  t.s.seme = seme; t.s.intensita = quanto;
  return t;
}
let turno = daSalvato(valido);
export const prova: { velocita: number; programma?: { id: string; ora: string }[] } = { velocita: 1 }; // solo per i test automatici
let guida: Guida | null = null;
const salva = () => { if (!turno.guidata) scrivi('turno', turno.s); };
const audio = new Audio112();
audio.volume = opz.volume;
audio.voce = opz.voce;
const faro = new Faro(), schermi = new Schermi();
faro.record = leggi('faro', 0);
faro.recordRegata = leggi('regata', 0);
faro.suono = (n) => audio.suona(n);
faro.fineGioco = () => { scrivi('faro', faro.record); if (faro.recordRegata) scrivi('regata', faro.recordRegata); };
schermi.gioco = faro.tela;

let scena: Scena;
try { scena = new Scena(vista, opz.qualita === 'auto' ? qualitaAuto() : opz.qualita); } catch (err) {
  ui.innerHTML = '<div class="velo"><h2>Questo browser non mostra la grafica 3D (WebGL2).</h2><p>Aggiornalo o prova con un altro browser.</p></div>';
  throw err;
}
scena.gesti = new Gesti(scena, audio);
const I = new Interfaccia(ui, {
  turno, scena, audio, faro, opz, prot, fatte: leggi<string[]>('fatte', []),
  azioni: {
    nuovo: (id, quanto) => { finisciGuida(); turno = nuovaNotte(id, quanto); scrivi('turno', null); entra(); I.apreNotte(); },
    carriera: () => {
      finisciGuida();
      const c = I.carriera!, q = tocca(c, NOTTI);
      turno = nuovaNotte(q.notte.id, q.quanto); turno.porta(porta(c), true);
      scrivi('turno', null); entra(); I.apreNotte();
    },
    salvaCarriera: () => { scrivi('carriera', I.carriera); scrivi('finali', [...I.finali]); },
    continua: () => { if (turno.guidata) turno = daSalvato(riprendi()); entra(); I.sipario.apri(orario(turno.s.ora), turno.notte.nome, 'Si riprende da dove eri rimasto.', 1.3); },
    guida: (capitolo) => {
      finisciGuida();
      guida = new Guida({ I, scena, faro, dati: datiGuida as unknown as DatiGuida, citta, capitolo, radice: ui,
        segna: (n) => { I.guidaCapitolo = n; scrivi('guida', n); if (n === datiGuida.capitoli.length - 1) { I.guidaFatta = true; scrivi('guidaFatta', true); I.guidaCapitolo = -1; scrivi('guida', -1); } },
        fine: (che) => { finisciGuida(); if (che === 'notte') { I.guidaFatta = true; scrivi('guidaFatta', true); if (riprendi()) I.vai('menu'); else { turno = nuovaNotte('qualunque', opz.quanto); entra(); I.apreNotte(); } } else I.vai('menu'); scena.regia.torna(); } });
      turno = guida.turno; I.guida = guida; entra(); guida.avvia();
    },
    salva,
    qualita: () => scena.impostaQualita(opz.qualita === 'auto' ? qualitaAuto() : opz.qualita),
  },
});
{ const c = leggi<Carriera | null>('carriera', null); I.carriera = c?.v === 1 && Array.isArray(c.notti) ? c : null; }
I.finali = new Set(leggi<string[]>('finali', []));
I.ripresa = !!valido;
I.oraSalvata = valido?.ora ?? 0;
I.guidaCapitolo = leggi('guida', -1);
I.guidaFatta = leggi('guidaFatta', false);

function finisciGuida() {
  if (!guida) return;
  guida.chiudi();
  guida = I.guida = null;
  const x = riprendi();
  I.ripresa = !!x;
  I.oraSalvata = x?.ora ?? 0;
}

/** Le righe sul blocco: una per telefonata chiusa, come le scriverebbe chi ha fretta. */
let righe: string[] = [];
function appunti() {
  const c = turno.s.chiamate.filter((x) => x.tChiusa > 0 && x.n);
  if (c.length !== righe.length || turno !== diChi) {
    diChi = turno;
    righe = c.sort((a, b) => a.tChiusa - b.tChiusa).map((x) => `${orario(x.tRisposta)}  ${turno.caso(x.id).titolo.toLowerCase()}`);
  }
  return righe;
}
let diChi: Turno | null = null;

function entra() {
  I.cambiaTurno(turno);
  scena.meteo(turno.guidata ? 'pioggia' : turno.notte.meteo);
  audio.meteo(turno.guidata ? 'pioggia' : turno.notte.meteo);
  scena.regia.imb = 0;
  scena.regia.bec = -0.24;
  scena.gesti?.azzera(appunti(), turno.bisogni.s.conti.caffe ?? 0);
  I.vai('sala');
}

// ---------------------------------------------------------------- sguardo: trascinamento, tocco, mouse bloccato
let dito = -1, px = 0, py = 0, mosso = 0;
const blocca = () => { try { const r = vista.requestPointerLock?.() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* negato nell'iframe */ } };
vista.addEventListener('pointerdown', (e) => {
  audio.avvia();
  if (I.posto !== 'sala' || dito !== -1) return;
  dito = e.pointerId; px = e.clientX; py = e.clientY; mosso = 0;
  try { vista.setPointerCapture(dito); } catch { /* puntatore simulato */ }
});
vista.addEventListener('pointermove', (e) => {
  if (document.pointerLockElement === vista) { scena.regia.ruota(-e.movementX, -e.movementY); return; }
  if (e.pointerId === dito) {
    const dx = e.clientX - px, dy = e.clientY - py;
    mosso += Math.abs(dx) + Math.abs(dy);
    if (mosso > 7) { scena.regia.trascina = true; vista.classList.add('trascina'); scena.regia.ruota(dx, dy); }
    px = e.clientX; py = e.clientY;
  } else if (e.pointerType === 'mouse' && I.posto === 'sala' && scena.regia) vista.classList.toggle('mira', !!scena.tocca(e.clientX, e.clientY));
});
const lascia = (e: PointerEvent) => {
  if (e.pointerId !== dito) return;
  dito = -1;
  scena.regia.trascina = false;
  vista.classList.remove('trascina');
  if (e.type !== 'pointerup' || I.posto !== 'sala') return;
  if (mosso <= 7) {
    const bloccato = document.pointerLockElement === vista, r = vista.getBoundingClientRect();
    const b = bloccato ? scena.tocca(r.left + r.width / 2, r.top + r.height / 2) : scena.tocca(e.clientX, e.clientY);
    if (I.pause.pausa) { I.pause.tocca(); I.disegna(true); return; }
    if (scena.vicino) { scena.lontano(); return; }
    if (b) { if (bloccato && b.tipo === 'schermo') document.exitPointerLock(); I.tocco(b); } else if (opz.mouse && e.pointerType === 'mouse' && !bloccato) blocca();
  } else I.disegna(true);
};
vista.addEventListener('pointerup', lascia);
vista.addEventListener('pointercancel', lascia);
document.addEventListener('gesturestart', (e) => e.preventDefault()); // zoom accidentale su Safari
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------------------------------------------------------------- ciclo
const STATI = ['', '', '', ''];
let prima = 0, prossimaUi = 0, prossimoSalvo = 0;
const misura = { n: 0, da: 0, fps: 60 };


function giro(ms: number) {
  requestAnimationFrame(giro);
  const adesso = ms / 1000, dt = Math.min(0.1, Math.max(0, adesso - prima));
  prima = adesso;
  const inGioco = I.posto !== 'menu' && I.posto !== 'rapporto' && !I.opzioniAperte && !I.aiutoAperto && !I.sipario.chiuso;
  scena.regia.deriva = I.posto === 'menu';
  sveglio(I.posto !== 'menu' && I.posto !== 'rapporto');
  if (guida) turno = guida.turno; // un capitolo saltato riparte da un turno nuovo
  if (inGioco) {
    for (let r = dt * prova.velocita; r > 0; r -= 0.1) turno.avanza(Math.min(0.1, r));
    for (let i = 0; i < 4; i++) STATI[i] = turno.linea(i + 1)?.stato ?? '';
    if (I.posto === 'pc') { faro.passo(dt); faro.disegna(); }
    audio.suoneria(STATI.includes('squilla'));
    const m = turno.manovra;
    audio.metronomo(m && m.bpm ? m.bpm : 0);
    if (adesso > prossimaUi) { const c = turno.attiva; audio.sottofondo(c?.id ?? '', c && !turno.guidata ? rumoriOra(c.id, c.flag) : [], turno.s.parla > 0); if (!turno.guidata) for (const x of turno.con('squilla')) audio.prepara(RUMORI[x.id] ?? []); }
    if (adesso > prossimoSalvo) { prossimoSalvo = adesso + 4; salva(); }
  } else { audio.suoneria(false); audio.metronomo(0); audio.sottofondo('', [], false); }
  if (adesso > prossimaUi) { prossimaUi = adesso + 0.12; I.disegna(); }
  I.anima(adesso, inGioco ? dt : 0);
  guida?.aggiorna(adesso);
  // Con un'interfaccia a pieno schermo davanti la sala non si vede: niente 3D, il telefono ringrazia.
  if (I.posto !== 'banco' && I.posto !== 'pc') {
    scena.spie(STATI, adesso);
    const m = scena.momento;
    m.telefono = !!turno.attiva; m.dorme = turno.bisogni.dorme > 0; m.pausa = !!I.pause.pausa; m.caffe = turno.bisogni.s.conti.caffe ?? 0; m.righe = appunti();
    schermi.evento = I.corrente()?.id ?? '';
    schermi.protocollo = I.protocolloAttuale();
    schermi.aggiorna(turno, scena, adesso, scena.qualita === 'alta' ? 0.05 : 0.14);
    scena.disegna(dt, adesso, turno.s.ora / 3600);
    adatta(adesso, dt);
  }
}

/** Durante il turno lo schermo del telefono non si spegne da solo: si ascolta e si legge anche senza toccare. */
let veglia: { release(): Promise<void>; released: boolean } | null = null, vuoleVeglia = false;
function sveglio(si: boolean) {
  if (si === vuoleVeglia) return;
  vuoleVeglia = si;
  if (si) void chiediVeglia(); else { void veglia?.release().catch(() => {}); veglia = null; }
}
async function chiediVeglia() {
  try { const v = await navigator.wakeLock?.request('screen'); if (!v) return; if (vuoleVeglia) veglia = v; else void v.release(); } catch { /* batteria bassa o permesso negato: si gioca lo stesso */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && vuoleVeglia && (!veglia || veglia.released)) void chiediVeglia(); });

/** Se i fotogrammi scendono, prima cala la risoluzione, poi (in automatico) il livello. */
function adatta(adesso: number, dt: number) {
  if (dt >= 0.1) { misura.n = 0; misura.da = adesso; return; }
  misura.n++;
  if (adesso - misura.da < 2) return;
  misura.fps = misura.n / (adesso - misura.da);
  misura.n = 0; misura.da = adesso;
  const soglia = scena.qualita === 'alta' ? 48 : 28;
  if (misura.fps < soglia) {
    if (scena.scalaRis > 0.7) scena.scalaRis = Math.max(0.65, scena.scalaRis - 0.12);
    else if (opz.qualita === 'auto' && scena.qualita === 'alta') { scena.scalaRis = 1; scena.impostaQualita('leggera'); }
  }
}

I.disegna(true);
void document.fonts?.load('500 33px Caveat').catch(() => {});
void document.fonts?.load('700 20px "B612"').catch(() => {});
void document.fonts?.load('700 20px "B612 Mono"').catch(() => {});
scena.carica(schermi.tele, (f) => I.progresso(f)).then(() => {
  scena.meteo(turno.notte.meteo);
  scena.esterno.lampi = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  scena.esterno.tuono = (v) => { if (I.posto === 'sala' || I.posto === 'banco') audio.tuono(v); };
  scena.esterno.scoppio = (v) => { if (I.posto === 'sala' || I.posto === 'banco') audio.botto(v); };
  scena.cuffieVisibili(!I.cuffie);
  scena.regia.sensibilita = opz.sensibilita;
  scena.regia.movimentoRidotto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  schermi.aggiorna(turno, scena, 0, 0, true);
  I.caricato = true;
  I.disegna(true);
  requestAnimationFrame(giro);
}).catch((err: unknown) => { console.error(err); I.errore(err instanceof Error ? err.message : String(err)); });

(window as unknown as Record<string, unknown>).__112 = { I, scena, faro, misura, prova, get guida() { return guida; }, get turno() { return turno; } };
