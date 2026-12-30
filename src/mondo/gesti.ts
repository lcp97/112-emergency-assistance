import * as THREE from 'three';
import type { Audio112 } from '../audio.ts';
import { SFERE } from './materiali.ts';
import { dolce, Mani, posa, type Lato, type Posa, type Tratto } from './mani.ts';
import { Appunti, Avanzi, BANCO, Filo, Pozza } from './oggetti.ts';
import { illumina } from './sonde.ts';
import type { Scena } from './scena.ts';

/**
 * Che cosa fanno le mani e che cosa succede agli oggetti che toccano. Le pose sono scritte nel mondo della sala: x a destra, y in alto, -z verso il videowall.
 * Un gesto nuovo = una funzione qui, con la sua fila di `Tratto`, chiamata da interfaccia.ts quando il giocatore tocca qualcosa.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TASTIERA = V(-0.85, 0.762, 1.845), TOPO = V(-0.48, 0.782, 1.835);
const UNO = V(1, 1, 1);
/** Orientamento dei fogli e degli oggetti ruotati attorno alla verticale. */
const giro = (v: THREE.Vector3, gradi: number) => v.applyAxisAngle(V(0, 1, 0), THREE.MathUtils.degToRad(gradi));

interface Preso { n: string[]; l: Lato; da: THREE.Matrix4; k: number; giu: boolean }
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
  private colpi: Record<Lato, { d: number; k: number; dx: number; dz: number; x: number; z: number; prossimo: number }> = { l: this.colpo(), r: this.colpo() };
  private penna = { c: V(), asse: V(), giro: 0, v: 0, libera: true };
  private pennaCasa = { c: V(), asse: V() };
  private pozzaK = 0; private pozzaResta = 1; private righe: string[] = []; private scrivi = 1;
  private tocca = { l: 0, r: 0 };
  private ora: Momento = { telefono: false, dorme: false, pausa: false, giorno: 0, caffe: 0, righe: [] };

  constructor(scena: Scena, audio: Audio112) { this.scena = scena; this.audio = audio; this.gruppo.add(this.mani.gruppo); }
  private colpo() { return { d: 0, k: 1, dx: 0, dz: 0, x: 0, z: 0, prossimo: 0 }; }

  async carica(glb: ArrayBuffer, aniso: number) {
    const L = this.scena.luci;
    if (!L.sonde) return;
    const dove = { io: [-0.9, 0.98, 1.98], telefono: [-1.75, 1.02, 1.95], caffe: [-3.7, 1.22, 3.8], bagno: [4.3, 1.2, 6.6] };
    await this.mani.carica(glb, L.sonde, dove, aniso, (l) => this.riposo(l));
    const gomma = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, envMapIntensity: 0.4 });
    illumina(gomma, this.luce, false);
    // attacchi del filo: sotto il microfono della cornetta e sul retro della base (stesse misure di telefono() in blender/postazione.py)
    const base = (x: number, y: number, z: number) => giro(V(x, z, -y), 32).add(V(-1.83, 0.74, 1.77));
    this.fili = base(-0.074, -0.0925, 0.040);
    this.filo = new Filo(this.fili, base(-0.088, 0.055, 0.012), gomma);
    this.avanzi = new Avanzi(this.luce, this.luceCaffe);
    this.pozza = new Pozza(this.luce);
    this.appunti = new Appunti(this.luce);
    this.gruppo.add(this.filo.maglia, this.avanzi.gruppo, this.pozza.maglia, this.appunti.maglia);
    this.pennaCasa.c.copy(this.casa('banco_Penna')); this.pennaCasa.asse.set(Math.cos(1.082), 0, -Math.sin(1.082));
    this.penna.c.copy(this.pennaCasa.c); this.penna.asse.copy(this.pennaCasa.asse);
    void document.fonts?.load('500 33px Caveat').then(() => this.appunti.ridisegna()).catch(() => {});
  }
  get pronti() { return this.mani.pronte; }
  private casa(n: string) { const o = this.scena.nodo(n); return o ? this.scena.casa(o).clone() : V(); }

  // ------------------------------------------------------------ pose
  /** Punto e direzione rispetto alla testa: x a destra, y su, z indietro. */
  private viso(x: number, y: number, z: number) { const c = this.scena.regia.camera; return V(x, y, z).applyQuaternion(c.quaternion).add(c.position); }
  private verso(x: number, y: number, z: number) { return V(x, y, z).applyQuaternion(this.scena.regia.camera.quaternion).normalize(); }
  /** Mano chiusa attorno a un cilindro di raggio `r` con il centro in `c`. */
  private attorno(c: THREE.Vector3, dita: THREE.Vector3, palmo: THREE.Vector3, r: number, piega: number | number[], pollice = 34) {
    const d = dita.clone().normalize(), p = palmo.clone().normalize();
    return posa(c.clone().addScaledVector(d, -0.078).addScaledVector(p, -(0.022 + r)), d, p, piega, pollice, 1);
  }

  private riposo(l: Lato): Posa {
    const s = l === 'l' ? -1 : 1, t = this.t, o = this.ora, m = this.modo[l], cam = this.scena.regia.camera, respiro = Math.sin(t * 1.1) * 0.0012;
    if (m === 'giu') { // braccia lungo i fianchi, camminando
      const g = giro(V(s * 0.27, 0, 0.02), THREE.MathUtils.radToDeg(this.imbardata())), a = Math.sin(t * 5.2) * 0.04 * s;
      return posa(V(cam.position.x + g.x, cam.position.y - 0.80, cam.position.z + g.z + a), V(0, -1, -0.12), V(-s, 0, 0), 24, 16, 1);
    }
    if (m === 'orecchio') return posa(this.viso(-0.188, -0.185 + respiro, -0.105), this.verso(0.10, 0.78, -0.55), this.verso(0.96, 0.02, 0.30), [44, 46, 48, 48], 30, 2);
    if (m === 'sonno') return posa(V(-0.9 + s * 0.20, 0.768, 1.93), V(-s * 0.55, -0.10, -1), V(0, -1, 0), [26, 28, 30, 32], 10, 3);
    if (m === 'scrive') {
      const c = this.colpi[l], una = this.cornetta, x = l === 'l' ? -0.090 : una ? 0.02 : 0.075;
      const piega = [27, 31, 30, 24].map((p, i) => p + (i === c.d ? Math.sin(Math.PI * Math.min(1, c.k)) * -9 : 0));
      const giuK = Math.max(0, Math.sin(Math.PI * Math.min(1, c.k)));
      const p = this.mani.dito(l, V(TASTIERA.x + x + c.x, TASTIERA.y + 0.004 - giuK * 0.0035 + respiro, TASTIERA.z - 0.006 + c.z), V(-s * 0.16, -0.05, -1), V(0, -1, -0.06), piega, 12, 'middle', 4);
      return p;
    }
    if (l === 'r') { // sul mouse, con un movimento ogni tanto
      const g = this.topo();
      return posa(V(TOPO.x + 0.012 + g.x, TOPO.y + 0.002 + respiro, TOPO.z + 0.094 + g.z), V(-0.10, -0.10, -1), V(0.04, -1, -0.12), [15 + this.tocca.r * 7, 17, 25, 30], 10, 3.4);
    }
    // sinistra ferma vicino alla tastiera; se la notte è lunga tamburella
    const tamburo = o.telefono ? 0 : Math.max(0, Math.sin(t * 0.21) - 0.86) * 7;
    const piega = [20, 22, 24, 26].map((p, i) => p - Math.max(0, Math.sin(t * 9 - i * 0.8)) * 11 * tamburo);
    return posa(V(-1.115, 0.7665 + respiro, 1.985), V(0.20, -0.07, -1), V(-0.05, -1, 0), piega, 8, 3.5);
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
  private prende(chiave: string, n: string[], l: Lato) { this.preso.set(chiave, { n, l, da: this.mani.presa(l).invert(), k: 0, giu: false }); }
  private lascia(chiave: string) { const p = this.preso.get(chiave); if (p) { this.preso.delete(chiave); for (const n of p.n) this.scena.porta(n, null); if (chiave === 'tazza') this.disponiTazza(); } this.scena.renderer.shadowMap.needsUpdate = true; }
  private spostamento(p: Preso) {
    const d = this.mani.presa(p.l).multiply(p.da);
    if (p.k <= 0) return d;
    const a = V(), q = new THREE.Quaternion(), s = V(), k = dolce(p.k);
    d.decompose(a, q, s);
    // tornando a posto lo scarto si annulla attorno all'oggetto, non attorno all'origine
    const c = this.casa(p.n[0]), ora = c.clone().applyMatrix4(d).lerp(c, k);
    q.slerp(new THREE.Quaternion(), k);
    return new THREE.Matrix4().makeTranslation(ora.x, ora.y, ora.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  }

  // ------------------------------------------------------------ telefono
  private suCornetta(alto = 0) { const c = this.casa('telefono_Cornetta'); return this.attorno(c.add(V(0.004, 0.010 + alto, 0.004)), V(-0.80, -0.30, -0.50), V(-0.20, -1, 0.12), 0.010, [46, 48, 48, 46], 34); }
  /** Prende la cornetta e la porta all'orecchio. */
  alza() {
    if (this.cornetta || !this.pronti) return;
    this.cornetta = true;
    this.scena.regia.occhiata(this.casa('telefono_Cornetta'), 0.95);
    this.mani.fai('l', [
      { a: () => this.suCornetta(0.055), sec: 0.42, arco: 0.03 },
      { a: () => this.suCornetta(), sec: 0.14, dopo: () => { this.prende('cornetta', ['telefono_Cornetta'], 'l'); this.audio.suona('aggancia'); } },
      { a: () => this.riposoIn('l', 'orecchio'), sec: 0.62, arco: 0.05 },
    ]);
  }
  /** La rimette giù. */
  posa() {
    if (!this.cornetta) return;
    this.cornetta = false;
    const p = () => this.preso.get('cornetta');
    if (!p()) { this.mani.l.fai([]); return; }
    this.scena.regia.occhiata(this.casa('telefono_Cornetta'), 0.8);
    this.mani.fai('l', [
      { a: () => this.suCornetta(0.045), sec: 0.55, arco: 0.03, durante: (k) => { const x = p(); if (x) x.k = Math.max(0, k * 1.6 - 0.8); } },
      { a: () => this.suCornetta(), sec: 0.14, durante: () => { const x = p(); if (x) x.k = 0.8; }, dopo: () => { this.lascia('cornetta'); this.audio.suona('urto2'); } },
      { a: () => this.suCornetta(0.05), sec: 0.16 },
    ]);
  }
  private riposoIn(l: Lato, m: string) { const v = this.modo[l]; this.modo[l] = m; const p = this.riposo(l); this.modo[l] = v; return p; }

  // ------------------------------------------------------------ tasti
  /** Un dito preme un oggetto: tasti del centralino, lampada, macchinetta. */
  preme(n: string, l: Lato = 'l', o: { normale?: THREE.Vector3; affonda?: number; sec?: number; dita?: THREE.Vector3; dopo?: () => void; guarda?: boolean } = {}) {
    if (!this.pronti) { o.dopo?.(); return; }
    if (l === 'l' && this.cornetta) l = 'r';
    const b = this.scena.scatola(n), c = b.getCenter(V()), centralino = n.startsWith('centralino'), L = this.scena.luci.centralino;
    const su = o.normale ?? (centralino ? giro(V(0, Math.cos(L.inclinazione), Math.sin(L.inclinazione)), L.gradi) : V(0, 1, 0));
    if (!centralino) c.y = b.max.y;
    const s = l === 'l' ? 1 : -1, dita = o.dita ?? V(s * 0.16, -0.62, -0.78), palmo = V(0, -0.72, 0.55);
    const punto = (h: number) => this.mani.dito(l, c.clone().addScaledVector(su, h), dita, palmo, [7, 52, 60, 62], 30);
    const sec = o.sec ?? 1, giuK = o.affonda ?? 0.003;
    if (o.guarda !== false && this.scena.regia.vista === 'libera') this.scena.regia.occhiata(c, 0.55, 0.55);
    this.mani.fai(l, [
      { a: () => punto(0.032), sec: 0.34 * sec, arco: 0.02 },
      { a: () => punto(0.001), sec: 0.10 * sec, dopo: () => { this.audio.suona('clic'); if (centralino) this.scena.muovi(n, 1, (x) => { x.position.addScaledVector(su, -giuK); }); o.dopo?.(); } },
      { a: () => punto(-giuK), sec: 0.07 * sec, dopo: () => { if (centralino) this.scena.muovi(n, 0, () => {}); } },
      { a: () => punto(0.035), sec: 0.16 * sec },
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
      c.k += dt / 0.105;
      c.x += (c.dx - c.x) * (1 - Math.exp(-dt * 16)); c.z += (c.dz - c.z) * (1 - Math.exp(-dt * 16));
      if (!batte || this.modo[l] !== 'scrive' || this.mani[l].occupata) { c.k = Math.max(c.k, 1); continue; }
      if (this.t > c.prossimo) {
        c.prossimo = this.t + 0.12 + Math.random() * (Math.random() < 0.12 ? 0.45 : 0.14);
        c.k = 0; c.d = Math.floor(Math.random() * 4);
        c.dx = (Math.random() - 0.5) * (this.cornetta ? 0.13 : 0.045); c.dz = (Math.random() - 0.5) * 0.034;
        this.audio.suona('tasto');
      }
    }
  }

  // ------------------------------------------------------------ tazza
  private centroTazza() { return this.casa('tazza_Tazza').add(V(0, 0.048, 0)); }
/** Dal centro della tazza al manico, che guarda verso chi beve. */
  private static MANICO = V(0.0567, 0.010, 0.0476);
  /** Il pugno attorno al manico; `gira` porta la presa dal banco alla bocca. */
  private presaTazza(c: THREE.Vector3, gira: (v: THREE.Vector3) => THREE.Vector3) {
    return this.attorno(c.clone().add(gira(Gesti.MANICO.clone())), gira(V(-0.42, -0.04, -0.90)), gira(V(-0.90, 0.02, 0.36)), 0.020, [68, 68, 68, 68], 55);
  }
  private suTazza() { return this.presaTazza(this.centroTazza(), (v) => v); }
  /** Un sorso. Torna falso se non si può: tazza vuota, rovesciata o mano occupata. */
  beve(dopo?: () => void): boolean {
    if (!this.pronti || this.rovesciata || this.sorso <= 0.02 || this.mani.r.occupata) return false;
    const N = ['tazza_Tazza', 'tazza_Bandiere', 'tazza_Liquido'], x = () => this.preso.get('tazza');
    const bocca = (g: number): Posa => {
      const cam = this.scena.regia.camera.quaternion, q = cam.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), g));
      return this.presaTazza(this.viso(-0.004, -0.080, -0.165), (v) => v.applyQuaternion(q));
    };
    this.scena.regia.occhiata(this.centroTazza(), 0.5, 0.45);
    this.mani.fai('r', [
      { a: () => this.suTazza(), sec: 0.45, arco: 0.05, dopo: () => this.prende('tazza', N, 'r') },
      { a: () => bocca(0.05), sec: 0.75, arco: 0.03 },
      { a: () => bocca(0.62), sec: 0.35, dopo: () => { this.audio.suona('sorso'); this.sorso = Math.max(0, this.sorso - 0.2); dopo?.(); } },
      { a: () => bocca(0.70), sec: 0.45 },
      { a: () => this.suTazza(), sec: 0.80, arco: 0.06, durante: (k) => { const p = x(); if (p) p.k = Math.max(0, k * 2 - 1); }, dopo: () => { this.lascia('tazza'); this.audio.suona('urto2'); } },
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
  /** Dove sta la tazza quando nessuno la tiene: dritta, in caduta o sdraiata. */
  private disponiTazza() {
    const c = this.casa('tazza_Tazza'), k = this.rovesciata ? Math.min(1, this.cade) : 0, e = k * k, r = 0.041, g = -e * 1.50;
    const D = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z - r).multiply(new THREE.Matrix4().makeRotationX(g + (k >= 1 ? Math.sin(Math.min(1, (this.cade - 1) * 1.4) * Math.PI) * 0.10 : 0))).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -(c.z - r)));
    if (k) D.premultiply(new THREE.Matrix4().makeTranslation(0, e * 0.0035, 0));
    for (const n of ['tazza_Tazza', 'tazza_Bandiere', 'tazza_Liquido']) this.scena.porta(n, k ? D : null, n === 'tazza_Liquido' ? (o) => this.liquido(o) : undefined);
    if (k) SFERE[14].set(c.x, c.y + 0.04, c.z - r - 0.04 * e, 0.040); else SFERE[14].set(0, -9, 0, 0.001);
  }
  private liquido(o: THREE.Object3D) { o.visible = this.sorso > 0.02; o.position.y -= (1 - this.sorso) * 0.055; o.scale.x *= 0.985; o.scale.z *= 0.985; }
  /** Fazzoletti, due passate e la tazza torna in piedi (vuota). */
  asciuga(dopo?: () => void): boolean {
    if (!this.rovesciata || this.mani.r.occupata || this.cade < 1.5) return false;
    const c = this.centroTazza(), sdraiata = V(c.x, BANCO + 0.045, c.z - 0.09), presa = (p: THREE.Vector3) => this.attorno(p, V(-0.55, -0.25, -0.80), V(-0.35, -0.92, 0.1), 0.036, [38, 40, 42, 42], 32);
    const passata = (x: number, z: number) => posa(V(x, 0.7665, z + 0.09), V(-0.25, -0.05, -1), V(0, -1, 0), [6, 6, 8, 10], 6, 4);
    this.scena.regia.occhiata(V(-0.24, 0.75, 1.82), 1.6, 0.6);
    this.mani.fai('r', [
      { a: () => presa(sdraiata), sec: 0.5, arco: 0.05 },
      { a: () => presa(V(c.x, BANCO + 0.075, c.z)), sec: 0.55, durante: (k) => { this.cade = 1 - k; this.disponiTazza(); }, dopo: () => { this.rovesciata = false; this.disponiTazza(); this.audio.suona('urto2'); } },
      { a: () => passata(-0.17, 1.90), sec: 0.4, arco: 0.04, dopo: () => this.audio.suona('straccio') },
      ...[[-0.31, 1.88], [-0.17, 1.84], [-0.32, 1.81], [-0.18, 1.79], [-0.27, 1.86]].map(([x, z], i): Tratto => ({ a: () => passata(x, z), sec: 0.24, durante: () => { this.pozzaResta = Math.max(0, this.pozzaResta - 0.018); }, dopo: () => { this.pozzaResta = 1 - (i + 1) / 5; } })),
    ]);
    setTimeout(() => dopo?.(), 2400);
    return true;
  }

  // ------------------------------------------------------------ penna e appunti
  /** Una spinta con il dito: la penna rotola via dal blocco. */
  spingiPenna() {
    if (!this.pronti || !this.penna.libera || this.mani.r.occupata || Math.abs(this.penna.v) > 0.001) return false;
    const lontana = this.penna.c.distanceTo(this.pennaCasa.c) > 0.03, n = V(-this.penna.asse.z, 0, this.penna.asse.x);
    if (lontana) { this.mani.fai('r', this.portaPenna(this.pennaCasa.c, this.pennaCasa.asse)); return true; }
    const p = this.penna.c.clone().addScaledVector(n, -0.012);
    this.mani.fai('r', [
      { a: () => this.mani.dito('r', p.clone().add(V(0, 0.02, 0)), V(-0.2, -0.45, -0.85), V(0, -0.85, 0.4), [12, 40, 50, 55], 25), sec: 0.45, arco: 0.03 },
      { a: () => this.mani.dito('r', p.clone().addScaledVector(n, 0.02), V(-0.2, -0.45, -0.85), V(0, -0.85, 0.4), [6, 40, 50, 55], 25), sec: 0.12, dopo: () => { this.penna.v = 0.36; this.audio.suona('rotola'); } },
      { a: () => this.mani.dito('r', p.clone().add(V(0.02, 0.05, 0.02)), V(-0.2, -0.45, -0.85), V(0, -0.85, 0.4), [10, 40, 50, 55], 25), sec: 0.3 },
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
  /** Presa a tre dita vicino alla punta: la mano segue la penna. */
  private suPenna(): Posa {
    const p = this.penna, dritta = Math.abs(p.asse.y), punto = p.c.clone().addScaledVector(p.asse, -0.034), dita = V(-0.42, -0.50 - 0.15 * (1 - dritta), -0.76), palmo = V(-0.62 * dritta - 0.1, -0.70, 0.10);
    return this.mani.dito('r', punto.add(V(0.004, 0.006, 0.004)), dita, palmo, [26, 34, 44, 50], 40);
  }
  private portaPenna(c: THREE.Vector3, asse: THREE.Vector3): Tratto[] {
    const da = V(), a0 = V();
    return [
      { a: () => this.suPenna(), sec: 0.5, arco: 0.04, dopo: () => { this.penna.libera = false; da.copy(this.penna.c); a0.copy(this.penna.asse); } },
      { a: () => this.suPenna(), sec: 0.55, segue: true, durante: (k) => this.muoviPenna(da, a0, c, asse, k), dopo: () => { this.penna.libera = true; this.penna.v = 0; this.penna.giro = 0; } },
    ];
  }
  private muoviPenna(da: THREE.Vector3, a0: THREE.Vector3, c: THREE.Vector3, asse: THREE.Vector3, k: number) {
    const q = dolce(Math.min(1, k)), p = this.penna;
    p.c.copy(da).lerp(c, q); p.c.y += Math.sin(Math.PI * q) * 0.035; p.asse.copy(a0).lerp(asse, q).normalize(); p.giro *= 1 - q;
    this.disponiPenna();
  }
  /** Prende la penna e scrive l'ultima riga sul blocco. */
  annota() {
    if (!this.pronti || this.mani.r.occupata || this.rovesciata) { this.scrivi = 1; return; }
    this.scrivi = 0;
    const da = V(), a0 = V(), riga = Math.min(14, this.righe.length - 1), asse = V(0.42, 0.80, 0.30).normalize();
    // punta sulla riga giusta: il blocco è ruotato di -13 gradi
    const sulFoglio = (u: number, tremo: number) => giro(V(-0.053 + u * 0.115, 0, -0.105 + ((94 + riga * 40) / 716) * 0.2098), -13).add(this.appunti.maglia.position).add(V(0, 0.001 + tremo, 0)).addScaledVector(asse, 0.071);
    this.mani.fai('r', [
      { a: () => this.suPenna(), sec: 0.5, arco: 0.04, dopo: () => { this.penna.libera = false; this.penna.v = 0; da.copy(this.penna.c); a0.copy(this.penna.asse); } },
      { a: () => this.suPenna(), sec: 0.45, segue: true, durante: (k) => this.muoviPenna(da, a0, sulFoglio(0, 0), asse, k), dopo: () => this.audio.suona('scrive') },
      { a: () => this.suPenna(), sec: 1.7, segue: true, durante: (k) => {
        this.scrivi = k; this.penna.c.copy(sulFoglio(k, Math.max(0, Math.sin(k * 44)) * 0.0022)).add(V(Math.sin(k * 90) * 0.0012, 0, Math.cos(k * 71) * 0.0022)); this.penna.asse.copy(asse); this.disponiPenna();
      }, dopo: () => { this.scrivi = 1; da.copy(this.penna.c); a0.copy(this.penna.asse); } },
      { a: () => this.suPenna(), sec: 0.5, segue: true, durante: (k) => this.muoviPenna(da, a0, this.pennaCasa.c, this.pennaCasa.asse, k), dopo: () => { this.penna.libera = true; this.penna.giro = 0; this.disponiPenna(); this.audio.suona('urto2'); } },
    ]);
  }

  // ------------------------------------------------------------ altri oggetti del banco
  /** Porta qualcosa al viso e lo rimette dov'era: fischietto. */
  alViso(n: string, l: Lato, effetto: () => void) {
    if (!this.pronti || this.mani[l].occupata || (l === 'l' && this.cornetta)) { effetto(); return; }
    const c = this.scena.scatola(n).getCenter(V()), s = l === 'l' ? 1 : -1, x = () => this.preso.get(n);
    const presa = (h = 0) => this.mani.dito(l, c.clone().add(V(0, 0.012 + h, 0)), V(s * 0.25, -0.55, -0.80), V(0, -0.8, 0.5), [34, 44, 52, 56], 44);
    this.scena.regia.occhiata(c, 0.5, 0.4);
    this.mani.fai(l, [
      { a: () => presa(0.03), sec: 0.42, arco: 0.03 }, { a: () => presa(), sec: 0.12, dopo: () => this.prende(n, [n], l) },
      { a: () => this.mani.dito(l, this.viso(0.004, -0.128, -0.145), this.verso(s * 0.55, 0.45, 0.35), this.verso(s * 0.2, -0.3, 0.9), [40, 46, 52, 56], 44), sec: 0.6, arco: 0.03, dopo: effetto },
      { a: () => this.mani.dito(l, this.viso(0.004, -0.129, -0.143), this.verso(s * 0.55, 0.45, 0.35), this.verso(s * 0.2, -0.3, 0.9), [40, 46, 52, 56], 44), sec: 0.55 },
      { a: () => presa(), sec: 0.65, arco: 0.04, durante: (k) => { const p = x(); if (p) p.k = Math.max(0, k * 2 - 1); }, dopo: () => this.lascia(n) },
    ]);
  }
  /** Le cuffie: dal gancio alla testa, o indietro. */
  cuffie(si: boolean) {
    const n = 'cuffie_Cuffie', o = this.scena.nodo(n);
    if (!this.pronti || !o || (this.mani.l.occupata && !this.cornetta)) { this.scena.cuffieVisibili(!si); return; }
    const c = this.scena.scatola(n).getCenter(V()), testa = () => posa(this.viso(-0.13, 0.02, -0.12), this.verso(0.35, 0.80, 0.30), this.verso(0.95, -0.1, 0.2), 30, 26, 3);
    const presa = (h = 0) => this.attorno(c.clone().add(V(0.02, 0.05 + h, 0.02)), V(-0.7, -0.15, -0.7), V(-0.25, -1, 0), 0.02, 36, 30);
    this.scena.regia.occhiata(c, 0.7);
    if (si) this.mani.fai('l', [
      { a: () => presa(0.03), sec: 0.45, arco: 0.04 }, { a: () => presa(), sec: 0.12, dopo: () => this.prende(n, [n], 'l') },
      { a: testa, sec: 0.7, arco: 0.06, dopo: () => { this.lascia(n); this.scena.cuffieVisibili(false); this.audio.suona('clic'); } },
    ]);
    else this.mani.fai('l', [
      { a: testa, sec: 0.35, dopo: () => { this.scena.cuffieVisibili(true); this.prende(n, [n], 'l'); this.comeSe(n, presa()); } },
      { a: () => presa(), sec: 0.75, arco: 0.06, durante: (k) => { const p = this.preso.get(n); if (p) p.k = Math.max(0, k * 1.5 - 0.5); }, dopo: () => { this.lascia(n); this.audio.suona('clic'); } },
    ]);
  }
  /** L'oggetto compare già in mano, come se la presa fosse stata fatta al suo posto. */
  private comeSe(n: string, presa: Posa) {
    const p = this.preso.get(n)!, b = this.mani[p.l], ora = b.ora;
    b.applica(this.mani.corpo(presa)); p.da = this.mani.presa(p.l).invert();
    b.applica(this.mani.corpo(ora));
  }

  // ------------------------------------------------------------ pause
  /** La mano accompagna un oggetto che si muove da solo (cialda, tazzina): `centro` è letto a ogni fotogramma. */
  accompagna(l: Lato, sec: number, centro: () => THREE.Vector3, o: { raggio: number; dita: THREE.Vector3; palmo: THREE.Vector3; piega?: number; arriva?: number; dopo?: () => void }) {
    if (!this.pronti) return;
    const p = () => this.attorno(centro(), o.dita, o.palmo, o.raggio, o.piega ?? 40, 36);
    this.mani.fai(l, [{ a: p, sec: o.arriva ?? 0.4, arco: 0.03 }, { a: p, sec, segue: true, dopo: o.dopo }]);
  }
  /** Tutte e due sotto il rubinetto. */
  lava(acqua: THREE.Vector3, sec: number) {
    if (!this.pronti) return;
    for (const l of ['l', 'r'] as const) {
      const s = l === 'l' ? 1 : -1; // si guarda verso +z: la sinistra è a +x
      const a = () => { const w = this.t * 7; return posa(acqua.clone().add(V(s * 0.055 + Math.sin(w) * 0.008, 0.035 + Math.cos(w) * 0.006 * s, -0.10 + Math.sin(w + 1) * 0.014 * s)), V(-s * 0.35, -0.25, 1), V(-s, -0.25, 0), 16, 14, 2); };
      this.mani.fai(l, [{ a, sec: 0.35 }, { a, sec: sec - 0.35, segue: true }]);
    }
  }

  // ------------------------------------------------------------ ogni fotogramma
  /** Il momento della partita; chiamata prima di disegnare. */
  aggiorna(dt: number, m: Momento) {
    if (!this.pronti) return;
    this.t += dt;
    const o = this.ora = m, r = this.scena.regia;
    for (const l of ['l', 'r'] as const) {
      const n = this.scegli(l);
      if (n !== this.modo[l]) { if (this.modo[l]) this.mani[l].cambia(); this.modo[l] = n; }
    }
    this.digita(dt);
    this.tocca.r += ((Math.sin(this.t * 0.9) > 0.985 ? 1 : 0) - this.tocca.r) * (1 - Math.exp(-dt * 20));
    const occhi = V().copy(r.testa), guarda = r.vista === 'cammino' || o.pausa ? this.imbardata() : THREE.MathUtils.clamp(r.imb, -0.5, 0.5) * 0.3;
    this.mani.gruppo.visible = r.vista !== 'schermo' || r.muove;
    this.mani.aggiorna(dt, occhi, guarda, m.giorno);
    // oggetti in mano
    for (const p of this.preso.values()) { const D = this.spostamento(p); for (const n of p.n) this.scena.porta(n, D, n === 'tazza_Liquido' ? (x) => this.liquido(x) : undefined); }
    const c = this.preso.get('cornetta'), capo = this.fili.clone();
    if (c) capo.applyMatrix4(this.spostamento(c));
    this.filo.aggiorna(capo, dt);
    this.filo.maglia.visible = !o.pausa || r.vista !== 'cammino';
    if (!this.mani.r.occupata && this.modo.r === 'fermo') { const g = this.topo(); this.scena.porta('banco_Topo', new THREE.Matrix4().makeTranslation(g.x, 0, g.z)); }
    this.rotola(dt);
    // tazza che cade e caffè che corre
    if (this.rovesciata && !this.mani.r.occupata) { if (this.cade < 2) { this.cade += dt * 2.6; this.disponiTazza(); } }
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
    this.cornetta = this.rovesciata = this.macchiati = false; this.sorso = 1; this.cade = 1; this.piena = 0; this.pozzaK = 0; this.pozzaResta = 1; this.scrivi = 1; this.righe = righe;
    this.penna.c.copy(this.pennaCasa.c); this.penna.asse.copy(this.pennaCasa.asse); this.penna.v = this.penna.giro = 0; this.penna.libera = true;
    this.avanzi.conta(Math.min(Avanzi.MAX, caffe));
    this.disponiTazza();
  }
}
