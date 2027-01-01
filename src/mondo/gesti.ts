import * as THREE from 'three';
import type { Audio112 } from '../audio.ts';
import { SFERE } from './materiali.ts';
import { angoli, apri, dolce, Mani, mescola, presa, tasto, type Lato, type Posa, type Presa, type Tratto } from './mani.ts';
import { Appunti, Avanzi, BANCO, Filo, Panno, Pozza } from './oggetti.ts';
import { illumina } from './sonde.ts';
import type { Scena } from './scena.ts';

/**
 * Che cosa fanno le mani e che cosa succede agli oggetti che toccano. Le pose sono scritte nel mondo della sala: x a destra, y in alto, -z verso il videowall.
 * Un gesto nuovo = una funzione qui, con la sua fila di `Tratto`, chiamata da interfaccia.ts quando il giocatore tocca qualcosa.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UNO = V(1, 1, 1);
/** Orientamento dei fogli e degli oggetti ruotati attorno alla verticale. */
const giro = (v: THREE.Vector3, gradi: number) => v.applyAxisAngle(V(0, 1, 0), THREE.MathUtils.degToRad(gradi));

/** Rotazione `q` attorno al punto `c`, che poi finisce in `a`. */
const sposta = (c: THREE.Vector3, q: THREE.Quaternion, a: THREE.Vector3) => new THREE.Matrix4().makeTranslation(a.x, a.y, a.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
/** Rotazione che porta la coppia di direzioni (a, b) su (c, d). */
const orienta = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
  const t = (x: THREE.Vector3, y: THREE.Vector3) => { const i = x.clone().normalize(), j = y.clone().addScaledVector(i, -y.dot(i)).normalize(); return new THREE.Matrix4().makeBasis(i, j, V().crossVectors(i, j)); };
  return new THREE.Quaternion().setFromRotationMatrix(t(c, d).multiply(t(a, b).transpose()));
};
/** L'indice teso che preme e la mano rilassata: le uniche pose scritte a mano, perché non stringono niente. */
const INDICE = angoli([[4, 14, 8], [48, 62, 30], [56, 70, 34], [60, 68, 32]], [18, 14, 0, 18, 24]), MOLLE = angoli([[20, 26, 14], [24, 30, 16], [28, 34, 18], [32, 36, 18]], [12, 18, 0, 10, 14]);

interface Preso { n: string[]; l: Lato; da: THREE.Matrix4 }
export interface Momento { telefono: boolean; dorme: boolean; pausa: boolean; giorno: number; caffe: number; righe: string[] }

export class Gesti {
  mani = new Mani(SFERE);
  gruppo = new THREE.Group();
  /** La cornetta è all'orecchio (o ci sta andando). */
  cornetta = false;
  /** Tazza: quanto caffè resta (0-1) e se è rovesciata. */
  sorso = 1;
  rovesciata = false;
  macchiati = false;
  private scena: Scena; private audio: Audio112;
  private preso = new Map<string, Preso>();
  private luce: THREE.Vector3[] = Array.from({ length: 9 }, () => V()); private luceCaffe: THREE.Vector3[] = Array.from({ length: 9 }, () => V());
  private filo!: Filo; private avanzi!: Avanzi; private pozza!: Pozza; private appunti!: Appunti;
  private fili = V();
  private t = 0;
  private modo: Record<Lato, string> = { l: '', r: '' };
  private batteFino = 0;
  private colpi: Record<Lato, { d: number; k: number; riga: string; dx: number; x: number; prossimo: number }> = { l: this.colpo(), r: this.colpo() };
  private penna = { c: V(), asse: V(), giro: 0, v: 0, libera: true };
  private pennaCasa = { c: V(), asse: V() };
  private pozzaK = 0; private pozzaResta = 1; private righe: string[] = []; private scrivi = 1;
  private tocca = { l: 0, r: 0 };
  private panno!: Panno; private straccio = 0;
  private ora: Momento = { telefono: false, dorme: false, pausa: false, giorno: 0, caffe: 0, righe: [] };

  constructor(scena: Scena, audio: Audio112) { this.scena = scena; this.audio = audio; this.gruppo.add(this.mani.gruppo); }
  private colpo() { return { d: 0, k: 1, riga: 'casa', dx: 0, x: 0, prossimo: 0 }; }

  async carica(glb: ArrayBuffer, aniso: number) {
    const L = this.scena.luci;
    if (!L.sonde) return;
    const dove = { io: [-0.9, 0.98, 1.98], telefono: [-1.75, 1.02, 1.95], caffe: [-3.7, 1.22, 3.8], bagno: [4.3, 1.2, 6.6] };
    await this.mani.carica(glb, L.sonde, dove, aniso, (l) => this.riposo(l));
    const gomma = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, envMapIntensity: 0.4 });
    illumina(gomma, this.luce, false);
    // attacchi del filo: in fondo alla cornetta e sul fianco della culla (misure di blender/apparecchi.py)
    const centro = this.casa('telefono_Cornetta');
    this.fili = centro.clone().addScaledVector(Gesti.LUNGO, -0.101).addScaledVector(Gesti.DORSO, -0.016);
    this.filo = new Filo(this.fili, centro.clone().add(V(-0.040, -0.128, 0.050)), gomma);
    this.avanzi = new Avanzi(this.luce, this.luceCaffe);
    this.pozza = new Pozza(this.luce); this.panno = new Panno(this.luce);
    this.appunti = new Appunti(this.luce);
    this.gruppo.add(this.filo.maglia, this.avanzi.gruppo, this.pozza.maglia, this.panno.maglia, this.appunti.maglia);
    this.pennaCasa.c.copy(this.casa('banco_Penna')); this.pennaCasa.asse.set(Math.cos(1.082), 0, -Math.sin(1.082));
    this.penna.c.copy(this.pennaCasa.c); this.penna.asse.copy(this.pennaCasa.asse);
    this.disponiTazza();
    void document.fonts?.load('500 33px Caveat').then(() => this.appunti.ridisegna()).catch(() => {});
  }
  get pronti() { return this.mani.pronte; }
  private casa(n: string) { const o = this.scena.nodo(n); return o ? this.scena.casa(o).clone() : V(); }

  // ------------------------------------------------------------ pose
  /** Punto e direzione rispetto alla testa: x a destra, y su, z indietro. */
  private viso(x: number, y: number, z: number) { const c = this.scena.regia.camera; return V(x, y, z).applyQuaternion(c.quaternion).add(c.position); }
  private verso(x: number, y: number, z: number) { return V(x, y, z).applyQuaternion(this.scena.regia.camera.quaternion).normalize(); }
  /** Ci si avvicina a una presa: la stessa mano, più aperta e spostata di `via` (nello spazio dell'oggetto). */
  private verso_(n: Presa, via: THREE.Vector3, quanto = 1, D?: THREE.Matrix4): Posa { const p = presa(n); p.p.add(via); p.a = apri(p.a, quanto); if (D) { const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(D)); p.p.applyMatrix4(D); p.q.premultiply(q); } return p; }

  private riposo(l: Lato): Posa {
    const s = l === 'l' ? -1 : 1, t = this.t, o = this.ora, m = this.modo[l], cam = this.scena.regia.camera, respiro = Math.sin(t * 1.1) * 0.0006 + 0.0006, b = this.mani[l];
    if (m === 'giu') { // braccia lungo i fianchi, camminando
      const y = this.imbardata(), g = giro(V(s * 0.27, 0, 0.02), THREE.MathUtils.radToDeg(y)), a = Math.sin(t * 5.2) * 0.04 * s, v = (x: number, h: number, z: number) => V(x, h, z).applyAxisAngle(V(0, 1, 0), y);
      return b.posa(V(cam.position.x + g.x, cam.position.y - 0.80, cam.position.z + g.z + a), v(0, -1, -0.18), v(-s, 0, 0.15), MOLLE);
    }
    if (m === 'orecchio') { const p = presa('cornetta', this.allOrecchio()); p.p.y += respiro; return p; }
    if (m === 'sonno') { // le stesse mani posate sul banco, ai lati della tastiera, con la testa in mezzo
      const p = presa(l === 'l' ? 'riposo' : 'riposo_r'), q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s * 0.12);
      p.p.set(-0.880 + s * 0.290, p.p.y, 2.0); p.q.premultiply(q); return p;
    }
    if (m === 'scrive') {
      const c = this.colpi[l], p = presa(l === 'l' ? 'casa_l' : 'casa_r'), k = Math.min(1, c.k), su = Math.sin(Math.PI * k), giu = Math.max(0, 1 - Math.abs(k - 0.5) / 0.14);
      for (let j = 0; j < 4; j++) if (j !== c.d) p.a[4 * j + 1] -= 1.6 + su * 1.4; // le altre dita sfiorano i tasti
      if (c.d < 4) { // va sul suo tasto dall'alto, batte e torna
        const a = tasto(l, c.d, c.riga), va = dolce(Math.min(1, k / 0.42)) * (1 - dolce(Math.max(0, (k - 0.58) / 0.42)));
        for (let i = 0; i < 4; i++) p.a[4 * c.d + i] += (a[i] - p.a[4 * c.d + i]) * va;
        p.a[4 * c.d + 1] -= (k < 1 ? su * 11 * (1 - dolce(giu)) : 1.6);
      } else p.a[19] += su * -9 * (1 - dolce(giu)); // il pollice sulla barra
      p.p.x += c.x; p.p.y += respiro + 0.0006 + su * 0.0008;
      return p;
    }
    if (l === 'r') { // sul mouse, con un movimento ogni tanto
      const g = this.topo(), p = presa('topo');
      p.p.add(V(g.x, 0, g.z)); p.a[1] += this.tocca.r * 2.5 - Math.max(0, Math.sin(this.t * 0.9 - 0.12) - 0.985) * 300 * (1 - this.tocca.r);
      return p;
    }
    // sinistra ferma vicino alla tastiera; se la notte è lunga tamburella
    const tamburo = o.telefono ? 0 : Math.min(1, Math.max(0, Math.sin(t * 0.21) - 0.86) * 12), p = presa('riposo');
    for (let i = 0; i < 4; i++) p.a[4 * i + 1] -= Math.max(0, Math.sin(t * 7 + i * 0.85)) ** 2 * 15 * tamburo;
    return p;
  }
  private topo() { const t = this.t, w = Math.max(0, Math.sin(t * 0.37) - 0.35); return { x: Math.sin(t * 2.3) * 0.006 * w, z: Math.sin(t * 1.7 + 1) * 0.005 * w }; }
  private imbardata() { const e = new THREE.Euler().setFromQuaternion(this.scena.regia.camera.quaternion, 'YXZ'); return e.y; }

  private scegli(l: Lato) {
    const o = this.ora;
    if (o.pausa) return 'giu';
    if (l === 'l' && this.cornetta) return 'orecchio';
    if (o.dorme) return 'sonno';
    if (o.telefono || this.t < this.batteFino) return 'scrive';
    return 'fermo';
  }

  // ------------------------------------------------------------ oggetti in mano
  /** Da adesso gli oggetti seguono la mano. */
  private prende(chiave: string, n: string[], l: Lato, come: Presa) {
    const p = presa(come), D = this.mani.presa(l).multiply(new THREE.Matrix4().compose(p.p, p.q, UNO).invert());
    // la mano è già al suo posto: si tiene la presa calcolata, senza lo scarto di arrotondamento
    this.preso.set(chiave, { n, l, da: D.elements.every((x, i) => Math.abs(x - (i % 5 === 0 ? 1 : 0)) < 0.02) ? new THREE.Matrix4().compose(p.p, p.q, UNO).invert() : this.mani.presa(l).invert() });
  }
  private lascia(chiave: string) { const p = this.preso.get(chiave); if (p) { this.preso.delete(chiave); for (const n of p.n) this.scena.porta(n, null); if (chiave === 'tazza') this.disponiTazza(); } this.scena.renderer.shadowMap.needsUpdate = true; }
  private spostamento(p: Preso) { return this.mani.presa(p.l).multiply(p.da); }

  // ------------------------------------------------------------ telefono
  /** La cornetta nella culla: asse dal microfono all'altoparlante, e dorso verso chi siede (62 gradi di inclinazione, 6 di imbardata). */
  private static LUNGO = V(0.0491, 0.8829, -0.4669); private static DORSO = V(-0.0923, 0.4695, 0.8781);
  /** Dove finisce la cornetta all'orecchio: dalla culla al viso. */
  private allOrecchio(x = 0, y = 0, z = 0) {
    return sposta(this.casa('telefono_Cornetta'), orienta(Gesti.LUNGO, Gesti.DORSO, this.verso(-0.20, 0.64, 0.74), this.verso(-0.93, -0.11, -0.16)), this.viso(-0.140 + x, -0.105 + y, -0.135 + z));
  }
  private static SOPRA = V(-0.025, 0.030, 0.085);
  /** Prende la cornetta e la porta all'orecchio. */
  alza() {
    if (this.cornetta || !this.pronti) return;
    this.cornetta = true;
    this.scena.regia.occhiata(this.casa('telefono_Cornetta'), 0.95);
    this.mani.fai('l', [
      { a: () => this.verso_('cornetta_base', Gesti.SOPRA), sec: 0.62, arco: 0.03, fino: 0.8, dita: [0, 0.8] },
      { a: () => presa('cornetta_base'), sec: 0.30, dita: [0.25, 1], dopo: () => { this.prende('cornetta', ['telefono_Cornetta'], 'l', 'cornetta'); this.audio.suona('aggancia'); } },
      { a: () => presa('cornetta', new THREE.Matrix4().makeTranslation(-0.01, 0.05, 0.09)), sec: 0.34, fino: 0.55 },
      { a: () => presa('cornetta', this.allOrecchio(-0.06, -0.05, -0.17)), sec: 0.55, fino: 0.62 }, // prima girata davanti alla spalla, poi all'orecchio
      { a: () => presa('cornetta', this.allOrecchio()), sec: 0.40 },
    ]);
  }
  /** La rimette giù. */
  posa() {
    if (!this.cornetta) return;
    this.cornetta = false;
    if (!this.preso.has('cornetta')) { this.mani.l.fai([]); return; }
    this.scena.regia.occhiata(this.casa('telefono_Cornetta'), 0.95);
    this.mani.fai('l', [
      { a: () => presa('cornetta', new THREE.Matrix4().makeTranslation(-0.005, 0.035, 0.065)), sec: 0.72, arco: 0.03, fino: 0.86 },
      { a: () => presa('cornetta_base'), sec: 0.26, dopo: () => { this.lascia('cornetta'); this.audio.suona('urto2'); } },
      { a: () => this.verso_('cornetta_base', Gesti.SOPRA), sec: 0.34, fino: 0.6, dita: [0, 0.6] },
    ]);
  }

  private riposoIn(l: Lato, m: string) { const v = this.modo[l]; this.modo[l] = m; const p = this.riposo(l); this.modo[l] = v; return p; }

  // ------------------------------------------------------------ tasti
  /** Un dito preme un oggetto: tasti del centralino, lampada, macchinetta. */
  preme(n: string, l: Lato = 'r', o: { normale?: THREE.Vector3; affonda?: number; sec?: number; dita?: THREE.Vector3; /** il punto, se non è il centro dell'oggetto */ dove?: THREE.Vector3; dopo?: () => void; guarda?: boolean } = {}) {
    if (!this.pronti) { o.dopo?.(); return; }
    if (l === 'r' && this.mani.r.occupata && !this.mani.l.occupata) l = 'l'; // il centralino è a destra: ci va la destra, se è libera
    if (l === 'l' && this.cornetta) l = 'r';
    const b = this.scena.scatola(n), c = b.getCenter(V()), centralino = n.startsWith('centralino'), L = this.scena.luci.centralino;
    const su = o.normale ?? (centralino ? giro(V(0, Math.cos(L.inclinazione), Math.sin(L.inclinazione)), L.gradi) : V(0, 1, 0));
    if (o.dove) c.copy(o.dove); else if (!centralino) c.y = b.max.y;
    const s = l === 'l' ? 1 : -1, dita = o.dita ?? (centralino ? V(s * 0.20, -0.35, -0.92) : V(s * 0.20, -0.50, -0.84)), palmo = V(-s * (centralino ? 0.20 : 0.10), -0.86, dita.z < 0 ? 0.50 : -0.50);
    const punto = (h: number) => this.mani.dito(l, c.clone().addScaledVector(su, h), dita, palmo, INDICE);
    const sec = o.sec ?? 1, giuK = o.affonda ?? 0.003;
    if (o.guarda !== false && this.scena.regia.vista === 'libera') this.scena.regia.occhiata(c, 0.55, 0.55);
    this.mani.fai(l, [
      { a: () => punto(0.030), sec: 0.46 * sec, arco: 0.02, fino: 0.84, dita: [0, 0.8] },
      { a: () => punto(0.0005), sec: 0.13 * sec, dopo: () => { this.audio.suona('clic'); if (centralino) this.scena.muovi(n, 1, (x) => { x.position.addScaledVector(su, -giuK); }); o.dopo?.(); } },
      { a: () => punto(-giuK), sec: 0.08 * sec, dopo: () => { if (centralino) this.scena.muovi(n, 0, () => {}); } },
      { a: () => punto(0.035), sec: 0.26 * sec, fino: 0.7 },
    ]);
  }

  // ------------------------------------------------------------ tastiera
  /** Batte sui tasti per un po'. */
  batti(sec: number) { this.batteFino = Math.max(this.batteFino, this.t + sec); this.attivo = Math.max(this.attivo, this.t + sec); }
  private attivo = 0;
  private digita(dt: number) {
    const batte = this.t < this.attivo && !this.ora.dorme;
    for (const l of ['l', 'r'] as const) {
      const c = this.colpi[l];
      c.k += dt / 0.17;
      c.x += (c.dx - c.x) * (1 - Math.exp(-dt * 9));
      if (!batte || this.modo[l] !== 'scrive' || this.mani[l].occupata) { c.k = Math.max(c.k, 1); continue; }
      if (this.t > c.prossimo && c.k >= 1) {
        // due mani si alternano; una sola va a cercare i tasti spostandosi, sempre lungo la fila
        c.prossimo = this.t + 0.19 + Math.random() * (Math.random() < 0.14 ? 0.5 : 0.13);
        c.k = 0; c.d = Math.random() < 0.16 ? 4 : Math.floor(Math.random() * 4); c.riga = ['casa', 'alto', 'alto', 'basso'][Math.floor(Math.random() * 4)];
        if (this.cornetta && Math.random() < 0.3) c.dx = [-0.076, -0.038, 0, 0.019][Math.floor(Math.random() * 4)]; else if (!this.cornetta) c.dx = 0;
        this.audio.suona('tasto');
      }
    }
  }

  // ------------------------------------------------------------ tazza
  private centroTazza() { return this.casa('tazza_Tazza').add(V(0, 0.048, 0)); }
  /** La presa è calcolata con il manico girato di 40 gradi; sul banco sta a 5, dove il braccio destro arriva con il polso dritto. */
  private giraTazza(gradi: number) { return sposta(this.casa('tazza_Tazza'), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), THREE.MathUtils.degToRad(gradi)), this.casa('tazza_Tazza')); }
  private tazzaGirata() { return this.giraTazza(5); }
  /** La mano sul manico, con la tazza spostata di `D` da dove sta di solito. */
  private suTazza(D = new THREE.Matrix4()) { return presa('tazza', D.clone().multiply(this.giraTazza(-35))); }
  private versoTazza(via: THREE.Vector3, D = new THREE.Matrix4()) { return this.verso_('tazza', via, 0.6, D.clone().multiply(this.giraTazza(-35))); }
  private prendeTazza() { const p = this.suTazza(); this.preso.set('tazza', { n: ['tazza_Tazza', 'tazza_Bandiere', 'tazza_Liquido'], l: 'r', da: new THREE.Matrix4().compose(p.p, p.q, UNO).invert() }); }
  private static DIETRO = V(0.055, 0.030, 0.050); private static LARGO = V(0.03, 0.05, 0.16); private static ATTORNO = V(0.02, 0, 0.13);
  /** Un sorso. Torna falso se non si può: tazza vuota, rovesciata o mano occupata. */
  beve(dopo?: () => void): boolean {
    if (!this.pronti || this.rovesciata || this.sorso <= 0.02 || this.mani.r.occupata) return false;
    const bocca = (g: number, x = 0, y = 0, z = 0) => {
      const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.imbardata() + 0.95); // il manico tutto a destra: il gomito si apre e il polso resta dritto
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(V(Math.cos(this.imbardata()), 0, -Math.sin(this.imbardata())), g));
      return this.suTazza(sposta(this.centroTazza(), q, this.viso(-0.002 + x, -0.088 + y, -0.158 + z)));
    };
    this.scena.regia.occhiata(this.centroTazza(), 0.75, 0.45);
    this.mani.fai('r', [
      { a: () => this.versoTazza(Gesti.DIETRO), sec: 0.66, arco: 0.05, giro: Gesti.ATTORNO, fino: 0.86, dita: [0, 0.6] },
      { a: () => this.suTazza(), sec: 0.36, dita: [0.45, 1], dopo: () => this.prendeTazza() },
      { a: () => this.suTazza(new THREE.Matrix4().makeTranslation(-0.01, 0.07, 0.01)), sec: 0.36, fino: 0.55 },
      { a: () => bocca(0.06, 0, -0.012, -0.012), sec: 0.80, fino: 0.92 },
      { a: () => bocca(0.60), sec: 0.55, dopo: () => { this.audio.suona('sorso'); this.sorso = Math.max(0, this.sorso - 0.2); dopo?.(); } },
      { a: () => bocca(0.70), sec: 0.50 },
      { a: () => bocca(0.08, 0.01, -0.02, -0.02), sec: 0.42, fino: 0.7 },
      { a: () => this.suTazza(new THREE.Matrix4().makeTranslation(-0.005, 0.035, 0.005)), sec: 0.80, arco: 0.03, fino: 0.86 },
      { a: () => this.suTazza(), sec: 0.26, dopo: () => { this.lascia('tazza'); this.audio.suona('urto2'); } },
      { a: () => this.versoTazza(Gesti.DIETRO), sec: 0.36, fino: 0.8, dita: [0, 0.55] },
      { a: () => this.versoTazza(Gesti.LARGO), sec: 0.42, fino: 0.6 },
    ]);
    return true;
  }
  /** La tazza si ribalta sul blocco degli appunti. */
  rovescia() {
    if (this.rovesciata || !this.pronti || this.preso.has('tazza')) return false;
    this.rovesciata = true; this.cade = 0; this.pozzaK = 0; this.pozzaResta = 1;
    this.piena = this.sorso; this.sorso = 0;
    this.audio.suona('urto'); this.audio.suona('versa');
    if (this.piena > 0.1) this.macchiati = true;
    return true;
  }
  private cade = 1; private piena = 0;
  /** Di quanto è ribaltata, attorno al bordo dietro del fondo: 0 dritta, 1 sdraiata. */
  private caduta(k: number, dondola = 0) {
    const c = this.casa('tazza_Tazza'), e = k * k, a = V(c.x, c.y, c.z - 0.041);
    return sposta(a, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), e * 0.32).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -e * 1.50 + dondola)), a.clone().add(V(0, e * 0.0035, 0)));
  }
  /** Dove sta la tazza quando nessuno la tiene: dritta, in caduta o sdraiata. */
  private disponiTazza() {
    const k = this.rovesciata ? Math.min(1, this.cade) : 0;
    const D = this.caduta(k, k >= 1 ? Math.sin(Math.min(1, (this.cade - 1) * 1.4) * Math.PI) * 0.10 : 0).multiply(this.tazzaGirata());
    for (const n of ['tazza_Tazza', 'tazza_Bandiere', 'tazza_Liquido']) this.scena.porta(n, D, n === 'tazza_Liquido' ? (o) => this.liquido(o) : undefined);
  }
  /** L'ombra a contatto va con la tazza, anche quando è in mano o sdraiata. */
  private ombraTazza() {
    const o = this.scena.nodo('tazza_Tazza')!, p = V(), q = new THREE.Quaternion(); o.matrix.decompose(p, q, V());
    const c = V(0, 0.034, 0).applyQuaternion(q.multiply(this.scena.casaGiro(o).invert())).add(p);
    SFERE[14].set(c.x, c.y, c.z, 0.037);
  }
  /** Il caffè della tazza è caldo solo a inizio turno: quanto fuma, e da dove. */
  fumo(dove: THREE.Vector3) {
    const o = this.pronti ? this.scena.nodo('tazza_Liquido') : null;
    if (!o || !o.visible || this.rovesciata || this.ora?.dorme) return 0;
    dove.set(0, 0.079, 0).applyMatrix4(o.matrix);
    return Math.exp(-this.caldo / 170) * Math.min(1, this.sorso * 2);
  }
  private caldo = 0;
  private liquido(o: THREE.Object3D) { o.visible = this.sorso > 0.02; o.position.y -= (1 - this.sorso) * 0.055; o.scale.x *= 0.985; o.scale.z *= 0.985; }
  /** Fazzoletti, due passate e la tazza torna in piedi (vuota). */
  asciuga(dopo?: () => void): boolean {
    if (!this.rovesciata || this.mani.r.occupata || this.cade < 1.5) return false;
    const piatta = presa('riposo_r'), sdraiata = this.caduta(1);
    // la mano passa a sinistra della tazza, con le dita verso il fondo del banco a destra: `x`, `z` è dove stanno le dita
    const gira = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), THREE.MathUtils.degToRad(-69));
    const passata = (x: number, z: number, h = 0): Posa => ({ p: V(x - 0.101, piatta.p.y + 0.020 + h, z + 0.087), q: piatta.q.clone().premultiply(gira), a: piatta.a });
    this.scena.regia.occhiata(V(-0.24, 0.75, 1.82), 2.0, 0.6);
    this.mani.fai('r', [
      { a: () => this.versoTazza(Gesti.DIETRO, sdraiata), sec: 0.55, arco: 0.05, fino: 0.84, dita: [0, 0.7] },
      { a: () => this.suTazza(sdraiata), sec: 0.34, dita: [0.4, 1], dopo: () => this.prendeTazza() },
      { a: () => this.suTazza(), sec: 0.62, arco: 0.015, dopo: () => { this.rovesciata = false; this.cade = 0; this.lascia('tazza'); this.audio.suona('urto2'); } },
      { a: () => this.versoTazza(Gesti.DIETRO), sec: 0.34, fino: 0.6, dita: [0, 0.6] },
      { a: () => passata(-0.345, 1.79, 0.03), sec: 0.72, arco: 0.13, fino: 0.86, dopo: () => { this.straccio = 1; this.audio.suona('straccio'); } },
      ...[[-0.22, 1.772], [-0.32, 1.82], [-0.23, 1.768], [-0.31, 1.79], [-0.22, 1.775]].map(([x, z], i): Tratto => ({ a: () => passata(x, z), sec: 0.36, fino: 0.78, durante: () => { this.pozzaResta = Math.max(0, this.pozzaResta - 0.018); }, dopo: () => { this.pozzaResta = 1 - (i + 1) / 5; } })),
      { a: () => passata(-0.30, 1.84, 0.05), sec: 0.4, fino: 0.6, dopo: () => { this.straccio = 0; } },
    ]);
    setTimeout(() => dopo?.(), 3200);
    return true;
  }

  // ------------------------------------------------------------ penna e appunti
  /** Una spinta con il dito: la penna rotola via dal blocco. */
  spingiPenna() {
    if (!this.pronti || !this.penna.libera || this.mani.r.occupata || Math.abs(this.penna.v) > 0.001) return false;
    const lontana = this.penna.c.distanceTo(this.pennaCasa.c) > 0.03, n = V(-this.penna.asse.z, 0, this.penna.asse.x);
    if (lontana) { this.mani.fai('r', this.portaPenna(this.pennaCasa.c, this.pennaCasa.asse)); return true; }
    const p = this.penna.c.clone().addScaledVector(n, -0.012);
    const tocco = (d: THREE.Vector3) => this.mani.dito('r', p.clone().add(d), V(-0.20, -0.42, -0.88), V(0, -0.88, 0.42), INDICE);
    this.mani.fai('r', [
      { a: () => tocco(n.clone().multiplyScalar(-0.02).add(V(0, 0.018, 0))), sec: 0.55, arco: 0.03, fino: 0.85, dita: [0, 0.8] },
      { a: () => tocco(V()), sec: 0.14, fino: 0.8 },
      { a: () => tocco(n.clone().multiplyScalar(0.03)), sec: 0.16, fino: 0.6, dopo: () => { this.penna.v = 0.36; this.audio.suona('rotola'); } },
      { a: () => tocco(n.clone().multiplyScalar(0.04).add(V(0, 0.05, 0.02))), sec: 0.36, fino: 0.7 },
    ]);
    return true;
  }
  private rotola(dt: number) {
    const p = this.penna, r = 0.0046;
    if (!p.libera) return;
    if (Math.abs(p.v) > 0.0005) {
      const n = V(-p.asse.z, 0, p.asse.x);
      p.c.addScaledVector(n, p.v * dt); p.giro += (p.v * dt) / r;
      p.v *= Math.exp(-dt * 1.5); p.v -= Math.sign(p.v) * Math.min(Math.abs(p.v), 0.035 * dt);
      if (Math.abs(p.v) < 0.008) p.v = 0;
      if (p.c.x > 0.02 || p.c.z > 2.0) p.v *= -0.25; // il pacchetto di biscotti la ferma
      const a = p.c.clone().sub(this.appunti.maglia.position); giro(a, 13);
      const sulBlocco = Math.abs(a.x) < 0.078 && Math.abs(a.z) < 0.108, h = sulBlocco ? this.pennaCasa.c.y : BANCO + r;
      p.c.y += (h - p.c.y) * (1 - Math.exp(-dt * 26));
    }
    this.disponiPenna();
  }
  private disponiPenna() {
    const p = this.penna, k = this.pennaCasa, q = new THREE.Quaternion().setFromUnitVectors(k.asse, p.asse).premultiply(new THREE.Quaternion().setFromAxisAngle(p.asse, p.giro));
    this.scena.porta('banco_Penna', new THREE.Matrix4().compose(p.c, q, UNO).multiply(new THREE.Matrix4().makeTranslation(-k.c.x, -k.c.y, -k.c.z)));
  }
  /** La mano sulla penna: `k` = 0 la pizzica dall'alto, 1 la impugna per scrivere. In mezzo le dita si risistemano, come si fa davvero. */
  private suPenna(k = this.impugna, su = 0): Posa {
    const p = this.penna, c = this.pennaCasa, D = sposta(c.c, new THREE.Quaternion().setFromUnitVectors(c.asse, p.asse), p.c), o = mescola(presa('penna_presa', D), presa('penna_scrive', D), k);
    if (su) { o.p.add(V(0.03, su, 0.03)); o.a = apri(o.a, 0.8); }
    return o;
  }
  private impugna = 0;
  private suLibera(): Tratto[] {
    this.impugna = 0;
    return [{ a: () => this.suPenna(0, 0.06), sec: 0.55, arco: 0.03, fino: 0.82, dita: [0, 0.7] }, { a: () => this.suPenna(0), sec: 0.30, dita: [0.2, 1] }];
  }
  private portaPenna(c: THREE.Vector3, asse: THREE.Vector3): Tratto[] {
    const da = V(), a0 = V(), [su, stringe] = this.suLibera();
    return [su,
      { ...stringe, dopo: () => { this.penna.libera = false; da.copy(this.penna.c); a0.copy(this.penna.asse); } },
      { a: () => this.suPenna(0), sec: 0.70, segue: true, durante: (k) => this.muoviPenna(da, a0, c, asse, k), dopo: () => { this.penna.libera = true; this.penna.v = 0; this.penna.giro = 0; } },
      { a: () => this.suPenna(0, 0.05), sec: 0.3, fino: 0.6, dita: [0, 0.7] },
    ];
  }
  private muoviPenna(da: THREE.Vector3, a0: THREE.Vector3, c: THREE.Vector3, asse: THREE.Vector3, k: number, alto = 0.035) {
    const q = dolce(Math.min(1, k)), p = this.penna, g = dolce(THREE.MathUtils.clamp((k - 0.15) / 0.7, 0, 1));
    p.c.copy(da).lerp(c, q); p.c.y += Math.sin(Math.PI * q) * alto; p.asse.copy(a0).lerp(asse, g).normalize(); p.giro *= 1 - q;
    this.disponiPenna();
  }
  /** Prende la penna e scrive l'ultima riga sul blocco. */
  annota() {
    if (!this.pronti || this.mani.r.occupata || this.rovesciata) { this.scrivi = 1; return; }
    this.scrivi = 0;
    const da = V(), a0 = V(), riga = Math.min(14, this.righe.length - 1), asse = V(0.42, 0.80, 0.30).normalize(), [su, stringe] = this.suLibera();
    // punta sulla riga giusta: il blocco è ruotato di -13 gradi
    const sulFoglio = (u: number, tremo: number) => giro(V(-0.053 + u * 0.115, 0, -0.105 + ((94 + riga * 40) / 716) * 0.2098), -13).add(this.appunti.maglia.position).add(V(0, 0.001 + tremo, 0)).addScaledVector(asse, 0.071);
    this.mani.fai('r', [su,
      { ...stringe, dopo: () => { this.penna.libera = false; this.penna.v = 0; da.copy(this.penna.c); a0.copy(this.penna.asse); } },
      { a: () => this.suPenna(), sec: 0.80, segue: true, durante: (k) => { this.impugna = dolce(THREE.MathUtils.clamp((k - 0.2) / 0.65, 0, 1)); this.muoviPenna(da, a0, sulFoglio(0, 0), asse, k, 0.05); }, dopo: () => this.audio.suona('scrive') },
      { a: () => this.suPenna(1), sec: 1.7, segue: true, durante: (k) => {
        const via = Math.min(1, k * 12, (1 - k) * 12);
        this.scrivi = k; this.penna.c.copy(sulFoglio(k, Math.max(0, Math.sin(k * 44)) * 0.0022 * via)).add(V(Math.sin(k * 90) * 0.0012 * via, 0, Math.cos(k * 71) * 0.0022 * via)); this.penna.asse.copy(asse); this.disponiPenna();
      }, dopo: () => { this.scrivi = 1; da.copy(this.penna.c); a0.copy(this.penna.asse); } },
      { a: () => this.suPenna(), sec: 0.80, segue: true, durante: (k) => { this.impugna = 1 - dolce(THREE.MathUtils.clamp((k - 0.15) / 0.65, 0, 1)); this.muoviPenna(da, a0, this.pennaCasa.c, this.pennaCasa.asse, k, 0.05); }, dopo: () => { this.penna.libera = true; this.penna.giro = 0; this.disponiPenna(); this.audio.suona('urto2'); } },
      { a: () => this.suPenna(0, 0.05), sec: 0.3, fino: 0.6, dita: [0, 0.7] },
    ]);
  }

  // ------------------------------------------------------------ altri oggetti del banco
  /** Porta qualcosa al viso e lo rimette dov'era: fischietto. */
  alViso(n: string, l: Lato, effetto: () => void) {
    if (!this.pronti || this.mani[l].occupata || (l === 'l' && this.cornetta)) { effetto(); return; }
    const c = V(0.010, 0.756, 1.510), su = V(0.02, 0.05, 0.02), via = V(0.015, 0.045, 0.01); // c: il bocchino
    const bocca = (d = 0) => presa('fischietto', sposta(c, orienta(V(0.92, 0, -0.39), V(0, 1, 0), this.verso(-0.34, -0.12, -0.94), this.verso(0.85, 0.5, -0.12)), this.viso(0.002, -0.082 + d, -0.075)));
    this.scena.regia.occhiata(this.scena.scatola(n).getCenter(V()), 0.6, 0.4);
    this.mani.fai(l, [
      { a: () => this.verso_('fischietto', su), sec: 0.55, arco: 0.03, fino: 0.84, dita: [0, 0.7] },
      { a: () => presa('fischietto'), sec: 0.26, dita: [0.2, 1], dopo: () => this.prende(n, [n], l, 'fischietto') },
      { a: () => presa('fischietto', new THREE.Matrix4().makeTranslation(via.x, via.y, via.z)), sec: 0.28, fino: 0.5 },
      { a: () => bocca(), sec: 0.72, dopo: effetto },
      { a: () => bocca(-0.001), sec: 0.55 },
      { a: () => presa('fischietto', new THREE.Matrix4().makeTranslation(via.x, via.y, via.z)), sec: 0.72, arco: 0.04, fino: 0.86 },
      { a: () => presa('fischietto'), sec: 0.24, dopo: () => this.lascia(n) },
      { a: () => this.verso_('fischietto', su), sec: 0.3, fino: 0.6, dita: [0, 0.6] },
    ]);
  }
  /** Le cuffie: dal banco alla testa, o indietro. Le tiene la destra, per il padiglione destro. */
  cuffie(si: boolean) {
    const n = 'cuffie_Cuffie', o = this.scena.nodo(n);
    if (!this.pronti || !o || this.mani.r.occupata) { this.scena.cuffieVisibili(!si); return; }
    const c = V(0.1495, 0.7765, 1.7653), su = V(0.01, 0.07, 0.03); // il padiglione destro
    // posate di piatto: l'archetto verso il fondo del banco, il davanti in basso
// b: quanto l'archetto pende indietro; i venti gradi di lato e di piega lasciano dritto il polso
    const testa = (x: number, y: number, z: number, b: number) => {
      const gira = (v: THREE.Vector3) => { v.applyAxisAngle(V(0, 1, 0), 0.35).applyAxisAngle(V(0, 0, 1), 0.35); return this.verso(v.x, v.y, v.z); };
      return sposta(c, orienta(V(0.342, 0, -0.940), V(0, 1, 0), gira(V(0, 1, b)), gira(V(0, -b, 1))), this.viso(x, y, z));
    };
    const alzata = new THREE.Matrix4().makeTranslation(-0.06, 0.13, 0.08);
    const guarda = () => this.scena.regia.occhiata(c, 1.1, 0.6);
    if (si) guarda();
    if (si) this.mani.fai('r', [
      { a: () => this.verso_('cuffie', su, 0.8), sec: 0.62, arco: 0.03, fino: 0.84, dita: [0, 0.7] },
      { a: () => presa('cuffie'), sec: 0.28, dita: [0.2, 1], dopo: () => this.prende(n, [n], 'r', 'cuffie') },
      { a: () => presa('cuffie', alzata), sec: 0.40, fino: 0.6 },
      { a: () => presa('cuffie', testa(0.13, 0.00, -0.20, 0.5)), sec: 0.80, fino: 0.8 },
      { a: () => presa('cuffie', testa(0.10, -0.01, 0.03, 0.9)), sec: 0.42, dopo: () => { this.lascia(n); this.scena.cuffieVisibili(false); this.audio.suona('clic'); } },
      { a: () => { const p = mescola(this.verso_('cuffie', V(), 1, testa(0.10, -0.01, 0.03, 0.9)), this.riposo('r'), 0.35); p.p.copy(this.viso(0.27, -0.12, -0.10)); return p; }, sec: 0.45, fino: 0.6, dita: [0, 0.5] },
    ]);
    else this.mani.fai('r', [
      { a: () => presa('cuffie', testa(0.10, -0.01, 0.03, 0.9)), sec: 0.60, dita: [0.3, 1], dopo: () => { this.scena.cuffieVisibili(true); this.prende(n, [n], 'r', 'cuffie'); const p = presa('cuffie'); this.preso.get(n)!.da = new THREE.Matrix4().compose(p.p, p.q, UNO).invert(); } },
      { a: () => presa('cuffie', testa(0.13, 0.00, -0.20, 0.5)), sec: 0.45, fino: 0.75, dopo: guarda },
      { a: () => presa('cuffie', alzata), sec: 0.80, fino: 0.84 },
      { a: () => presa('cuffie'), sec: 0.36, dopo: () => { this.lascia(n); this.audio.suona('urto2'); } },
      { a: () => this.verso_('cuffie', su, 0.8), sec: 0.32, fino: 0.6, dita: [0, 0.6] },
    ]);
  }

  // ------------------------------------------------------------ pause
  /** Di quanto un oggetto è spostato da casa sua in questo momento; `quanto` smorza la rotazione, per ciò che scivola tra le dita (la leva). */
  private spostato(n: string, quanto: number, perno?: THREE.Vector3) {
    const o = this.scena.nodo(n)!, c = this.scena.casa(o), q = new THREE.Quaternion().slerp(o.quaternion.clone().multiply(this.scena.casaGiro(o).invert()), 1);
    if (quanto >= 1 || !perno) return sposta(c, q, o.position);
    return sposta(perno, new THREE.Quaternion().slerp(q, quanto), perno.clone().sub(c).applyQuaternion(q).add(o.position));
  }
  /** La mano prende un oggetto che si muove da solo (cialda, leva, tazzina) e lo segue: `n` è il suo nodo. */
  accompagna(l: Lato, come: Presa, n: string, o: { arriva: number; sec: number; via: THREE.Vector3; quanto?: number; perno?: THREE.Vector3; /** gradi di cui la mano si raddrizza salendo, girando attorno all'oggetto */ alza?: number; /** quanto si aprono le dita arrivando e lasciando */ apre?: number }) {
    if (!this.pronti) return;
    const D = () => {
      const d = this.spostato(n, o.quanto ?? 1, o.perno), x = this.scena.nodo(n)!, su = x.position.y - this.scena.casa(x).y;
      return o.alza ? sposta(x.position, new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -THREE.MathUtils.degToRad(o.alza) * dolce(THREE.MathUtils.clamp(su / 0.2, 0, 1))), x.position).multiply(d) : d;
    }, indietro = V(0, 0.02, -0.12);
    this.mani.fai(l, [
      { a: () => this.verso_(come, o.via, o.apre ?? 1, D()), sec: o.arriva * 0.78, giro: indietro, fino: 0.88, dita: [0, 0.8] },
      { a: () => presa(come, D()), sec: o.arriva * 0.38, dita: [0.2, 1] },
      { a: () => presa(come, D()), sec: o.sec, segue: true },
      { a: () => this.verso_(come, o.via, o.apre ?? 1, D()), sec: 0.32, fino: 0.8, dita: [0, 0.6] },
      { a: () => { const p = this.riposoIn(l, 'giu'), q = this.verso_(come, o.via, o.apre ?? 1, D()); q.p.lerp(p.p, 0.35).add(V(0, 0, -0.12)); return q; }, sec: 0.42, fino: 0.7 },
    ]);
  }
  /** Tutte e due sotto il rubinetto: i palmi si strofinano, le dita passano le une sulle altre. */
  lava(acqua: THREE.Vector3, sec: number) {
    if (!this.pronti) return;
    for (const l of ['l', 'r'] as const) {
      const s = l === 'l' ? 1 : -1, g = V(0, -0.2, 0.98);
      const a = () => { const w = this.t * 6.5, p = presa(l === 'l' ? 'lava_l' : 'lava_r'); p.p.add(acqua).add(V(0, 0.028, -0.115)).addScaledVector(g, Math.sin(w) * 0.011 * s).add(V(Math.sin(w * 0.5) * 0.004, Math.cos(w * 0.5) * 0.004, 0)); return p; };
      this.mani.fai(l, [{ a, sec: 0.4 }, { a, sec: sec - 0.4, segue: true }]);
    }
  }

  // ------------------------------------------------------------ ogni fotogramma
  /** Il momento della partita; chiamata prima di disegnare. */
  aggiorna(dt: number, m: Momento) {
    if (!this.pronti) return;
    this.t += dt; this.caldo += dt;
    const o = this.ora = m, r = this.scena.regia;
    for (const l of ['l', 'r'] as const) {
      const n = this.scegli(l);
      if (n !== this.modo[l]) { // alzandosi e sedendosi si gira attorno al bordo del tavolo
        if (this.modo[l]) this.mani[l].cambia(n === 'giu' || this.modo[l] === 'giu' ? V(0, 0.06, 0.24) : undefined);
        this.modo[l] = n; this.mani[l].tiene = n === 'orecchio';
      }
    }
    this.digita(dt);
    this.tocca.r += ((Math.sin(this.t * 0.9) > 0.985 ? 1 : 0) - this.tocca.r) * (1 - Math.exp(-dt * 20));
    const occhi = V().copy(r.testa), guarda = r.vista === 'cammino' || o.pausa ? this.imbardata() : THREE.MathUtils.clamp(r.imb, -0.5, 0.5) * 0.3;
    this.mani.gruppo.visible = r.vista !== 'schermo' || r.muove;
    this.mani.banco = o.pausa || r.vista === 'cammino' ? undefined : { y: 0.7405 + 0.038, z: 2.06 };
    this.mani.aggiorna(dt, occhi, guarda, m.giorno);
    { const f = this.scena.filoCuffie; if (f) f.visible = !this.preso.has('cuffie_Cuffie') && !!this.scena.nodo('cuffie_Cuffie')?.visible; }
    // oggetti in mano
    for (const [k, p] of this.preso) { const D = this.spostamento(p); if (k === 'tazza') D.multiply(this.tazzaGirata()); for (const n of p.n) this.scena.porta(n, D, n === 'tazza_Liquido' ? (x) => this.liquido(x) : undefined); }
    const c = this.preso.get('cornetta'), capo = this.fili.clone();
    if (c) capo.applyMatrix4(this.spostamento(c));
    this.filo.aggiorna(capo, dt);
    this.filo.maglia.visible = !o.pausa || r.vista !== 'cammino';
    this.panno.mostra(this.straccio, this.mani.presa('r'), V(0.756, 0, -0.655));
    if (!this.mani.r.occupata && this.modo.r === 'fermo') { const g = this.topo(); this.scena.porta('banco_Topo', new THREE.Matrix4().makeTranslation(g.x, 0, g.z)); }
    this.rotola(dt);
    // tazza che cade e caffè che corre
    if (this.rovesciata && !this.mani.r.occupata) { if (this.cade < 2) { this.cade += dt * 2.6; this.disponiTazza(); } }
    this.ombraTazza();
    if (this.macchiati || this.pozzaK > 0) this.pozzaK = Math.min(1, this.pozzaK + dt * 0.75);
    this.pozza.mostra(this.piena > 0.1 && (this.rovesciata || this.pozzaResta > 0) ? this.pozzaK : 0, this.pozzaResta);
    if (this.righe.length !== m.righe.length) { this.righe = m.righe; }
    this.appunti.scrivi(this.righe, this.macchiati && this.pozzaK > 0.7, this.scrivi);
    if (this.avanzi.conta(Math.min(Avanzi.MAX, m.caffe))) this.scena.renderer.shadowMap.needsUpdate = true;
    this.mani.luceIn(V(-0.45, 0.85, 1.85), m.giorno, this.luce); this.mani.luceIn(V(-3.5, 1.0, 4.0), m.giorno, this.luceCaffe);
  }
  /** Nuovo turno o ripresa: tutto com'era all'inizio. */
  azzera(righe: string[], caffe: number) {
    if (!this.pronti) return;
    for (const k of [...this.preso.keys()]) this.lascia(k);
    this.mani.l.fai([]); this.mani.r.fai([]);
    this.cornetta = this.rovesciata = this.macchiati = false; this.sorso = 1; this.caldo = caffe || righe.length ? 1e3 : 0; this.cade = 1; this.piena = 0; this.pozzaK = 0; this.pozzaResta = 1; this.scrivi = 1; this.straccio = this.impugna = 0; this.righe = righe;
    this.penna.c.copy(this.pennaCasa.c); this.penna.asse.copy(this.pennaCasa.asse); this.penna.v = this.penna.giro = 0; this.penna.libera = true;
    this.avanzi.conta(Math.min(Avanzi.MAX, caffe));
    this.disponiTazza();
  }
}
