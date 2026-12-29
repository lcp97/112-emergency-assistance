import './ui/stile.css';
import datiCasi from '../data/casi.json';
import datiCitta from '../data/citta.json';
import datiProt from '../data/protocolli.json';
import datiGuida from '../data/guida.json';
import type { Caso, Citta, Stato } from './gioco/tipi.ts';
import { Turno, VERSIONE } from './gioco/turno.ts';
import { Audio112 } from './audio.ts';
import { Faro } from './ui/faro.ts';
import { Guida, type DatiGuida } from './ui/guida.ts';
import { Interfaccia, type Opzioni, type Protocollo } from './ui/interfaccia.ts';
import { Scena, type Qualita } from './mondo/scena.ts';
import { Schermi } from './mondo/schermi.ts';
import { leggi, scrivi } from './salva.ts';

const casi = datiCasi as unknown as Caso[], citta = datiCitta as unknown as Citta, prot = datiProt as Protocollo[];
const opz: Opzioni = { qualita: 'auto', volume: 0.7, voce: true, sensibilita: 1, mouse: false, bisogni: true, ...leggi<Partial<Opzioni>>('opzioni', {}) };

/** Livello iniziale secondo il dispositivo; poi si adatta ai fotogrammi misurati. */
function qualitaAuto(): Qualita {
  const tocco = matchMedia('(pointer: coarse)').matches, poca = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4 || (navigator.hardwareConcurrency ?? 8) < 4;
  return tocco || poca ? 'leggera' : 'alta';
}
const vista = document.getElementById('vista')!, ui = document.getElementById('ui')!;
/** Il turno salvato, se è di questa versione: quelli più vecchi si scartano. */
const riprendi = (): Stato | null => {
  const x = leggi<Stato | null>('turno', null);
  return x?.versione === VERSIONE && x.chiamate?.length === casi.length && x.mezzi?.length === citta.mezzi.length && !x.finito && x.ora > 0 ? x : null;
};
const valido = riprendi();
let turno = new Turno(casi, citta, valido);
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
const I = new Interfaccia(ui, {
  turno, scena, audio, faro, opz, prot, fatte: leggi<string[]>('fatte', []),
  azioni: {
    nuovo: () => { finisciGuida(); turno = new Turno(casi, citta); scrivi('turno', null); entra(); },
    continua: () => { if (turno.guidata) turno = new Turno(casi, citta, riprendi()); entra(); },
    guida: (capitolo) => {
      finisciGuida();
      guida = new Guida({ I, scena, faro, dati: datiGuida as unknown as DatiGuida, citta, capitolo, radice: ui,
        segna: (n) => { I.guidaCapitolo = n; scrivi('guida', n); if (n === datiGuida.capitoli.length - 1) { I.guidaFatta = true; scrivi('guidaFatta', true); I.guidaCapitolo = -1; scrivi('guida', -1); } },
        fine: (che) => { finisciGuida(); if (che === 'notte') { I.guidaFatta = true; scrivi('guidaFatta', true); if (riprendi()) I.vai('menu'); else { turno = new Turno(casi, citta); entra(); } } else I.vai('menu'); scena.regia.torna(); } });
      turno = guida.turno; I.guida = guida; entra(); guida.avvia();
    },
    salva,
    qualita: () => scena.impostaQualita(opz.qualita === 'auto' ? qualitaAuto() : opz.qualita),
  },
});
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

function entra() {
  I.cambiaTurno(turno);
  scena.regia.imb = 0;
  scena.regia.bec = -0.2;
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
export const prova = { velocita: 1 }; // solo per i test automatici

function giro(ms: number) {
  requestAnimationFrame(giro);
  const adesso = ms / 1000, dt = Math.min(0.1, Math.max(0, adesso - prima));
  prima = adesso;
  const inGioco = I.posto !== 'menu' && I.posto !== 'rapporto' && !I.opzioniAperte && !I.aiutoAperto;
  if (guida) turno = guida.turno; // un capitolo saltato riparte da un turno nuovo
  if (inGioco) {
    for (let r = dt * prova.velocita; r > 0; r -= 0.1) turno.avanza(Math.min(0.1, r));
    for (let i = 0; i < 4; i++) STATI[i] = turno.linea(i + 1)?.stato ?? '';
    if (I.posto === 'pc') { faro.passo(dt); faro.disegna(); }
    audio.suoneria(STATI.includes('squilla'));
    const a = turno.attiva;
    audio.metronomo(!!a && 'rcp' in a.flag && !('arrivati' in a.flag));
    if (adesso > prossimoSalvo) { prossimoSalvo = adesso + 4; salva(); }
  } else { audio.suoneria(false); audio.metronomo(false); }
  if (adesso > prossimaUi) { prossimaUi = adesso + 0.12; I.disegna(); }
  I.anima(adesso, inGioco ? dt : 0);
  guida?.aggiorna(adesso);
  // Con un'interfaccia a pieno schermo davanti la sala non si vede: niente 3D, il telefono ringrazia.
  if (I.posto !== 'banco' && I.posto !== 'pc') {
    scena.spie(STATI, adesso);
    scena.cornetta(!!turno.attiva && !I.cuffie);
    schermi.evento = I.corrente()?.id ?? '';
    schermi.protocollo = I.protocolloAttuale();
    schermi.aggiorna(turno, scena, adesso, scena.qualita === 'alta' ? 0.05 : 0.14);
    scena.disegna(dt, adesso, turno.s.ora / 3600);
    adatta(adesso, dt);
  }
}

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
void document.fonts?.load('700 20px "B612"').catch(() => {});
void document.fonts?.load('700 20px "B612 Mono"').catch(() => {});
scena.carica(schermi.tele, (f) => I.progresso(f)).then(() => {
  scena.cuffieVisibili(false); // l'operatore le indossa
  scena.regia.sensibilita = opz.sensibilita;
  scena.regia.movimentoRidotto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  schermi.aggiorna(turno, scena, 0, 0, true);
  I.caricato = true;
  I.disegna(true);
  requestAnimationFrame(giro);
}).catch((err: unknown) => { console.error(err); I.errore(err instanceof Error ? err.message : String(err)); });

(window as unknown as Record<string, unknown>).__112 = { I, scena, faro, misura, prova, get guida() { return guida; }, get turno() { return turno; } };
