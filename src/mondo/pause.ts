import * as THREE from 'three';
import type { Audio112 } from '../audio.ts';
import type { Pausa } from '../gioco/bisogni.ts';
import type { Scena } from './scena.ts';

/** Un passo di una pausa: con `tocco` aspetta il giocatore, altrimenti dura `sec`. `durante` riceve 0-1. */
interface Passo { tocco?: string; sec?: number; inizio?: () => void; durante?: (k: number) => void }
interface Attrezzi { scena: Scena; audio: Audio112; buio: (k: number) => void; effetto: () => void; muovi: (nodo: string, k: number, come: (o: THREE.Object3D, k: number) => void) => void }

const dolce = (k: number) => k * k * (3 - 2 * k);
const fra = (k: number, a: number, b: number) => dolce(Math.min(1, Math.max(0, (k - a) / (b - a))));

/** Le scene delle pause. Una nuova pausa in data/bisogni.json senza voce qui usa quella semplice: arrivo, buio, ritorno. */
const SCENE: Record<string, (a: Attrezzi) => Passo[]> = {
  caffe: ({ audio, effetto, muovi, scena }) => {
    const bocca = scena.scatola('caffe_Macchina'), mano = new THREE.Vector3(), cialda = new THREE.Vector3(), su = (h: number) => new THREE.Vector3(0, h, 0);
    return [
      { tocco: 'Metti la cialda' },
      { sec: 2.5, inizio: () => {
        cialda.copy(scena.casa(scena.nodo('caffe_Cialda')!));
        scena.gesti?.accompagna('l', 1.75, () => cialda.clone().add(su(0.018)), { raggio: 0.006, dita: new THREE.Vector3(-0.35, -0.55, 0.8), palmo: new THREE.Vector3(-0.2, -0.9, -0.4), piega: 50, arriva: 0.45 });
        scena.gesti?.accompagna('r', 1.3, () => scena.scatola('caffe_Leva').getCenter(new THREE.Vector3()).add(su(0.01)), { raggio: 0.012, dita: new THREE.Vector3(0.25, -0.35, 1), palmo: new THREE.Vector3(0.1, -1, -0.25), piega: 34, arriva: 0.4 });
        setTimeout(() => audio.suona('clic'), 450); setTimeout(() => audio.suona('urto2'), 2150);
      }, durante: (k) => {
        muovi('caffe_Leva', fra(k, 0.16, 0.34) - fra(k, 0.80, 0.94), (o, q) => { o.rotation.x += q * 1.1; });
        muovi('caffe_Cialda', k, (o, q) => {
          const t = new THREE.Vector3((bocca.min.x + bocca.max.x) / 2, bocca.max.y + 0.012, (bocca.min.z + bocca.max.z) / 2), via = fra(q, 0.20, 0.66);
          o.position.lerp(t, via);
          o.position.y += Math.sin(Math.PI * via) * 0.08 - fra(q, 0.68, 0.78) * 0.05;
          o.visible = q < 0.80;
          if (q < 0.70) cialda.copy(o.position); else cialda.copy(o.position).setY(bocca.max.y + 0.03);
        });
      } },
      { tocco: 'Premi il pulsante' },
      { sec: 4.6, inizio: () => { const f = () => audio.suona('macchina'); if (scena.gesti) scena.gesti.preme('caffe_Led', 'r', { sec: 0.8, dita: new THREE.Vector3(0.12, -0.5, 0.85), dopo: f }); else f(); }, durante: (k) => {
        muovi('caffe_Led', k, (o, q) => { o.visible = q >= 1 || Math.floor(q * 14) % 2 === 0; });
        muovi('caffe_Liquido', k, (o, q) => { o.visible = q > 0.16; o.scale.multiplyScalar(0.72 + 0.28 * fra(q, 0.16, 0.95)); o.position.y += (fra(q, 0.16, 0.95) - 1) * 0.026; });
        muovi('caffe_Getto', k, (o, q) => { o.visible = q > 0.14 && q < 0.96; { const s = 0.85 + 0.15 * Math.sin(q * 160); o.scale.x *= s; o.scale.z *= s; } });
      } },
      { tocco: 'Bevi il caffè' },
      { sec: 3.0, inizio: () => {
        const c = new THREE.Vector3(), q = () => { const o = scena.nodo('caffe_Tazzina')!; c.copy(o.position); return c.clone().add(su(0.026)); };
        scena.gesti?.accompagna('r', 2.35, q, { raggio: 0.030, dita: new THREE.Vector3(0.45, 0.05, 0.9), palmo: new THREE.Vector3(0.9, 0.05, -0.4), piega: 46, arriva: 0.45 });
        setTimeout(() => audio.suona('sorso'), 1300); setTimeout(() => audio.suona('sorso'), 1950); }, durante: (k) => {
        const cam = scena.regia.camera, su = fra(k, 0.16, 0.44) - fra(k, 0.76, 0.97), t = scena.nodo('caffe_Tazzina');
        if (k >= 0.7) effetto();
        if (!t) return;
        mano.set(0.012, -0.10, -0.165).applyQuaternion(cam.quaternion).add(cam.position);
        const casa = scena.casa(t), delta = mano.clone().sub(casa).multiplyScalar(su);
        for (const n of ['caffe_Tazzina', 'caffe_Liquido']) muovi(n, k, (o, q) => { o.position.add(delta); if (n === 'caffe_Tazzina') o.rotation.x += su * 0.75 * fra(q, 0.40, 0.52); else o.visible = q < 0.42; });
      } },
      { sec: 0.5 },
    ];
  },
  bagno: ({ audio, buio, effetto, muovi, scena }) => [
    { sec: 0.7, durante: buio },
    { sec: 4.4, inizio: () => { audio.suona('getto'); setTimeout(() => audio.suona('scarico'), 2900); }, durante: (k) => { if (k > 0.8) effetto(); } },
    { sec: 2.6, inizio: () => { audio.suona('acqua'); scena.gesti?.lava(scena.scatola('bagno_Acqua').getCenter(new THREE.Vector3()), 2.4); }, durante: (k) => { buio(1 - fra(k, 0, 0.3)); muovi('bagno_Acqua', k, (o, q) => { o.visible = q > 0.05 && q < 0.9; }); } },
  ],
};
const SEMPLICE = ({ buio, effetto }: Attrezzi): Passo[] => [{ sec: 0.6, durante: buio }, { sec: 2, durante: (k) => { if (k > 0.8) effetto(); } }, { sec: 0.6, durante: (k) => buio(1 - k) }];

/** Porta il protagonista in un angolo della sala, gli fa fare una cosa e lo rimette a sedere. */
export class Pause {
  pausa: Pausa | null = null;
  fatta = false;
  private fase: 'va' | 'li' | 'torna' = 'va';
  private passi: Passo[] = [];
  private i = 0;
  private t = 0;
  private dopo: (() => void) | null = null;
  private scena: Scena;
  private audio: Audio112;
  private luce: (k: number) => void;
  private fineEffetto: (p: Pausa) => void;
  private uscita: (p: Pausa, fatta: boolean) => void;

  constructor(d: { scena: Scena; audio: Audio112; buio: (k: number) => void; effetto: (p: Pausa) => void; fine: (p: Pausa, fatta: boolean) => void }) {
    this.scena = d.scena; this.audio = d.audio; this.luce = d.buio; this.fineEffetto = d.effetto; this.uscita = d.fine;
  }

  /** Testo del pulsante grande; vuoto mentre qualcosa si muove da solo. */
  get invito() { return this.fase === 'li' ? this.passi[this.i]?.tocco ?? '' : ''; }
  get tornando() { return this.fase === 'torna'; }

  avvia(p: Pausa): boolean {
    const l = this.scena.luogo(p.luogo);
    if (this.pausa || !l) return false;
    this.pausa = p; this.fatta = false; this.fase = 'va'; this.dopo = null; this.i = 0; this.t = 0;
    this.passi = (SCENE[p.id] ?? SEMPLICE)({
      scena: this.scena, audio: this.audio, buio: this.luce, muovi: (n, k, f) => this.scena.muovi(n, k, f),
      effetto: () => { if (!this.fatta) { this.fatta = true; this.fineEffetto(p); } },
    });
    this.audio.suona('sedia');
    this.scena.regia.cammina(l.via, l.occhi, l.guarda, () => { if (this.fase === 'va') { this.fase = 'li'; this.passi[0]?.inizio?.(); } }, () => this.audio.suona('passo'));
    return true;
  }

  tocca() {
    if (!this.invito) return;
    this.avanti();
  }
  private avanti() {
    this.i++;
    this.t = 0;
    if (this.i >= this.passi.length) { this.torna(); return; }
    this.passi[this.i].inizio?.();
  }

  /** Si torna alla scrivania, anche a metà: `dopo` parte appena seduti. */
  torna(dopo?: () => void) {
    if (!this.pausa) { dopo?.(); return; }
    if (dopo) this.dopo = dopo;
    if (this.fase === 'torna') return;
    this.fase = 'torna';
    this.luce(0);
    this.audio.ferma();
    this.scena.regia.siediti(!!this.dopo, () => {
      const p = this.pausa!, f = this.dopo;
      this.pausa = null; this.dopo = null;
      this.scena.rimetti();
      this.uscita(p, this.fatta);
      f?.();
    });
  }

  aggiorna(dt: number) {
    if (!this.pausa) return;
    // La porta si apre quando ci si arriva davanti e si richiude alle spalle.
    if (this.pausa.luogo === 'bagno') { this.scena.muovi('bagno_Porta', this.scena.vicinanza('bagno_Porta'), (o, k) => { o.rotation.y += this.scena.versoPorta * k * 1.45; }); }
    if (this.fase !== 'li') return;
    const p = this.passi[this.i];
    if (!p || p.tocco) return;
    this.t += dt;
    p.durante?.(Math.min(1, this.t / p.sec!));
    if (this.t >= p.sec!) this.avanti();
  }

  /** Chiusura immediata, quando si esce dal turno. */
  annulla() { this.pausa = null; this.dopo = null; this.luce(0); this.audio.ferma(); this.scena.rimetti(); }
}
