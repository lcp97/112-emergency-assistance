import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { illumina, sondaDa, type Sonda } from './sonde.ts';

/**
 * Le mani di chi gioca. Il modello (blender/mani.py) è solo pelle, maniche e ossa: qui si decide dove va il polso, dove guardano dita e palmo,
 * quanto si piega ogni dito, e il resto del braccio segue. I gesti sono file di `Tratto`: una posa da raggiungere e quanto metterci.
 */
export type Lato = 'l' | 'r';
export interface Posa { polso: THREE.Vector3; /** direzione delle dita */ dita: THREE.Vector3; /** dove guarda il palmo */ palmo: THREE.Vector3; /** gradi per indice, medio, anulare, mignolo */ piega: number[]; pollice: number; apri: number }
/** `a` si ricalcola a ogni fotogramma: così la mano segue anche un bersaglio che si muove. */
export interface Tratto { a: () => Posa; sec: number; arco?: number; /** resta attaccata ad `a` invece di avvicinarsi: per accompagnare un oggetto */ segue?: boolean; durante?: (k: number) => void; dopo?: () => void }

const DITA = ['index', 'middle', 'ring', 'pinky'] as const;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rad = THREE.MathUtils.degToRad;
export const dolce = (k: number) => k * k * (3 - 2 * k);
export const posa = (polso: THREE.Vector3, dita: THREE.Vector3, palmo: THREE.Vector3, piega: number | number[] = 20, pollice = 14, apri = 2): Posa =>
  ({ polso, dita: dita.clone().normalize(), palmo: palmo.clone().normalize(), piega: typeof piega === 'number' ? [piega, piega, piega, piega] : piega, pollice, apri });
const copia = (p: Posa): Posa => ({ polso: p.polso.clone(), dita: p.dita.clone(), palmo: p.palmo.clone(), piega: [...p.piega], pollice: p.pollice, apri: p.apri });
function mescola(a: Posa, b: Posa, k: number): Posa {
  return { polso: a.polso.clone().lerp(b.polso, k), dita: a.dita.clone().lerp(b.dita, k).normalize(), palmo: a.palmo.clone().lerp(b.palmo, k).normalize(),
    piega: a.piega.map((x, i) => x + (b.piega[i] - x) * k), pollice: a.pollice + (b.pollice - a.pollice) * k, apri: a.apri + (b.apri - a.apri) * k };
}
/** Terna ortonormale da una direzione e da una normale approssimata. */
function base(d: THREE.Vector3, n: THREE.Vector3) {
  const x = d.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize();
  return new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y));
}
const Q = (m: THREE.Matrix4) => new THREE.Quaternion().setFromRotationMatrix(m);

/** Un braccio: la fila dei suoi gesti e lo scheletro che li esegue. */
class Braccio {
  lato: Lato;
  private ossa = new Map<string, THREE.Object3D>();
  private r = new Map<string, THREE.Quaternion>(); // rotazione a riposo nel corpo
  p0 = new Map<string, THREE.Vector3>(); // testa dell'osso a riposo
  private D0: THREE.Vector3; private N0: THREE.Vector3;
  private asse: THREE.Vector3; private opp: THREE.Vector3; private chiude: THREE.Vector3;
  private l1: number; private l2: number;
  coda: Tratto[] = [];
  ora: Posa;
  private da: Posa; private t = 0;
  /** Cosa fa la mano quando nessuno le chiede niente. */
  riposo: () => Posa;
  private torna = 1;
  /** Orientamento della mano nel mondo, per gli oggetti che la seguono. */
  mano = new THREE.Matrix4();
  /** Spalla che va avanti da sola: il primo pezzo di ogni gesto lungo, prima di muovere il busto. */
  spalla = V();

  constructor(lato: Lato, radice: THREE.Object3D, riposo: () => Posa) {
    this.lato = lato;
    const q = new THREE.Quaternion(), inv = radice.getWorldQuaternion(new THREE.Quaternion()).invert();
    radice.traverse((o) => {
      if (!(o as THREE.Bone).isBone || !o.name.endsWith('_' + lato)) return;
      const n = o.name.slice(0, -2);
      this.ossa.set(n, o);
      this.r.set(n, inv.clone().multiply(o.getWorldQuaternion(q)));
      this.p0.set(n, radice.worldToLocal(o.getWorldPosition(V())));
    });
    const p = (n: string) => this.p0.get(n)!;
    this.D0 = p('middle_01').clone().sub(p('hand')).normalize();
    this.N0 = V().crossVectors(this.D0, p('index_01').clone().sub(p('pinky_01'))).normalize();
    if (this.N0.y > 0) this.N0.negate(); // a riposo il palmo guarda in basso
    this.asse = V().crossVectors(this.D0, this.N0).normalize();
    const T = p('thumb_02').clone().sub(p('thumb_01')).normalize(), S = p('pinky_01').clone().sub(p('index_01')).normalize();
    this.opp = V().crossVectors(T, this.N0).normalize();
    this.chiude = V().crossVectors(T, S.addScaledVector(this.N0, 0.35)).normalize();
    this.l1 = p('lowerarm').distanceTo(p('upperarm'));
    this.l2 = p('hand').distanceTo(p('lowerarm'));
    this.casaSpalla = this.ossa.get('upperarm')!.position.clone();
    this.riposo = riposo;
    this.ora = this.da = riposo();
  }

  /** Aggiunge gesti in coda; `subito` butta via quelli in corso. */
  fai(tratti: Tratto[], subito = true) {
    if (subito) this.coda = [];
    if (!this.coda.length) { this.da = copia(this.ora); this.t = 0; }
    this.coda.push(...tratti);
  }
  /** Il riposo è cambiato (è arrivata una telefonata, ci si alza…): ci si arriva piano da dove si è. */
  cambia() { if (!this.coda.length) this.da = copia(this.ora); this.torna = 0; }
  get occupata() { return this.coda.length > 0; }

  avanza(dt: number) {
    const c = this.coda[0];
    if (!c) { // al posto di riposo ci si arriva piano, poi lo si segue
      this.torna = Math.min(1, this.torna + dt / 0.6);
      this.ora = this.torna < 1 ? mescola(this.da, this.riposo(), dolce(this.torna)) : this.riposo();
      return;
    }
    this.t = Math.min(1, this.t + dt / Math.max(0.01, c.sec));
    const k = dolce(this.t);
    c.durante?.(this.t);
    this.ora = c.segue ? mescola(this.da, c.a(), Math.min(1, this.t * c.sec * 12)) : mescola(this.da, c.a(), k);
    if (c.arco) this.ora.polso.y += Math.sin(Math.PI * k) * c.arco;
    if (this.t >= 1) {
      this.da = copia(this.ora); this.t = 0; this.torna = 0;
      this.coda.shift();
      c.dopo?.();
    }
  }

  private qMano(p: Posa) { return Q(base(p.dita, p.palmo).multiply(base(this.D0, this.N0).transpose())); }
  private qDita(q: THREE.Quaternion, p: Posa) {
    const f = new Map<string, THREE.Quaternion>(), segno = this.lato === 'l' ? 1 : -1, g = new THREE.Quaternion();
    DITA.forEach((d, j) => {
      let w = q.clone().multiply(g.setFromAxisAngle(this.N0, rad((1.5 - j) * p.apri * segno)));
      [0.85, 1, 0.65].forEach((x, i) => { w = w.clone().multiply(g.setFromAxisAngle(this.asse, rad(p.piega[j] * x))); f.set(`${d}_0${i + 1}`, w); });
    });
    // il pollice prima si oppone al palmo, poi si chiude verso il mignolo
    let w = q.clone();
    [[this.opp, 0.95], [this.chiude, 0.55], [this.chiude, 0.75]].forEach(([asse, x], i) => { w = w.clone().multiply(g.setFromAxisAngle(asse as THREE.Vector3, rad(p.pollice * (x as number)))); f.set(`thumb_0${i + 1}`, w); });
    return f;
  }
  /** Dove finisce il polpastrello rispetto al polso, in una certa posa: serve a mettere il dito esattamente su un tasto. Spazio del corpo. */
  punta(p: Posa, dito: 'index' | 'middle' | 'thumb' = 'index') {
    const q = this.qMano(p), f = this.qDita(q, p), v = V(), t = (a: string, b: string, w: THREE.Quaternion) => v.add(this.p0.get(b)!.clone().sub(this.p0.get(a)!).applyQuaternion(w));
    t('hand', dito + '_01', q); t(dito + '_01', dito + '_02', f.get(dito + '_01')!); t(dito + '_02', dito + '_03', f.get(dito + '_02')!);
    return v.add(this.p0.get(dito + '_03')!.clone().sub(this.p0.get(dito + '_02')!).multiplyScalar(1.12).applyQuaternion(f.get(dito + '_03')!));
  }
  centroPalmo(p: Posa) { return p.dita.clone().multiplyScalar(0.085).addScaledVector(p.palmo, 0.028).add(p.polso); }

  /** Dalle direzioni alle ossa. `p` è già nello spazio del corpo. */
  applica(p: Posa) {
    const s0 = this.p0.get('upperarm')!, a = s0.clone().add(this.spalla), G0 = this.p0.get('lowerarm')!, P0 = this.p0.get('hand')!, { l1, l2 } = this, segno = this.lato === 'l' ? 1 : -1;
    const d = p.polso.clone().sub(a), dist = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.997), u = d.normalize();
    const k = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), verso = V(segno * 0.45, -0.75, -0.25);
    const w = verso.addScaledVector(u, -verso.dot(u)).normalize();
    const g = a.clone().addScaledVector(u, k).addScaledVector(w, Math.sqrt(Math.max(0, l1 * l1 - k * k))), m = a.clone().addScaledVector(u, dist);
    const o1 = G0.clone().sub(s0).normalize(), o2 = P0.clone().sub(G0).normalize(), n0 = V().crossVectors(o1, V(0, 0.15, 1)).normalize(), n1 = V().crossVectors(g.clone().sub(a), m.clone().sub(g)).normalize();
    const f = new Map<string, THREE.Quaternion>();
    f.set('upperarm', Q(base(g.clone().sub(a), n1).multiply(base(o1, n0).transpose())));
    let ava = Q(base(m.clone().sub(g), n1).multiply(base(o2, n0).transpose()));
    const mano = this.qMano(p);
    // più di metà della torsione del polso la fa l'avambraccio
    const rel = ava.clone().invert().multiply(mano);
    let t = 2 * Math.atan2(rel.x * o2.x + rel.y * o2.y + rel.z * o2.z, rel.w);
    t = Math.atan2(Math.sin(t), Math.cos(t));
    ava = ava.multiply(new THREE.Quaternion().setFromAxisAngle(o2, t * 0.6));
    f.set('lowerarm', ava); f.set('hand', mano);
    for (const [n, q] of this.qDita(mano, p)) f.set(n, q);
    this.ossa.get('upperarm')!.position.copy(this.casaSpalla).add(this.spalla.clone().applyQuaternion(this.fermo.clone().invert()));
    for (const [n, o] of this.ossa) {
      const padre = o.parent!.name.slice(0, -2), qp = f.get(padre), rp = this.r.get(padre);
      // nel corpo l'osso è ruotato di f * r; l'osso padre di fp * rp
      const mondo = f.get(n)!.clone().multiply(this.r.get(n)!);
      if (qp && rp) o.quaternion.copy(qp.clone().multiply(rp).invert().multiply(mondo)); else o.quaternion.copy(this.fermo.clone().invert().multiply(mondo));
    }
    this.mano.compose(m, mano, V(1, 1, 1));
  }
  /** Rotazione del nodo che regge le ossa, nel corpo. */
  fermo = new THREE.Quaternion();
  private casaSpalla: THREE.Vector3;
}

/** Corpo invisibile che porta le due braccia: sta sulla sedia, si sporge verso quello che prende, cammina con la telecamera. */
export class Mani {
  gruppo = new THREE.Group();
  l!: Braccio; r!: Braccio;
  pronte = false;
  /** Quanto ci si sta sporgendo: la telecamera ne segue una parte. */
  sporge = V();
  private modello!: THREE.Object3D;
  private spalle = V();
  private luce: THREE.Vector3[] = Array.from({ length: 9 }, () => V());
  private sonde: { p: THREE.Vector3; notte: THREE.Vector3[]; alba: THREE.Vector3[] }[] = [];
  /** Sfere che fanno ombra sul banco (vedi materiali.ts): qui le prime 14. */
  sfere: THREE.Vector4[];
  constructor(sfere: THREE.Vector4[]) { this.sfere = sfere; this.gruppo.name = 'Mani'; }

  async carica(glb: ArrayBuffer, sonde: Record<string, Sonda>, dove: Record<string, number[]>, anisotropia: number, riposo: (l: Lato) => Posa) {
    const g = await new GLTFLoader().parseAsync(glb, '');
    this.modello = g.scene;
    for (const [k, s] of Object.entries(sonde)) this.sonde.push({ p: V().fromArray(dove[k]), notte: sondaDa(s.notte, 1.12), alba: sondaDa(s.alba, 1.12) });
    g.scene.updateMatrixWorld(true);
    this.l = new Braccio('l', g.scene, () => riposo('l'));
    this.r = new Braccio('r', g.scene, () => riposo('r'));
    for (const b of [this.l, this.r]) {
      const o = g.scene.getObjectByName('upperarm_' + b.lato)!;
      b.fermo.copy(o.parent!.getWorldQuaternion(new THREE.Quaternion()));
      this.spalle.addScaledVector(b.p0.get('upperarm')!, 0.5);
    }
    g.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      const k = m.material as THREE.MeshStandardMaterial, pelle = k.name.startsWith('pelle');
      for (const t of [k.map, k.normalMap]) if (t) t.anisotropy = anisotropia;
      k.envMapIntensity = pelle ? 0.6 : 0.2;
      illumina(k, this.luce, pelle);
      if (!pelle) { // la manica vicino alla spalla, se finisce davanti agli occhi, non si disegna
        const prima = k.onBeforeCompile.bind(k);
        k.onBeforeCompile = (x, r) => { prima(x, r); x.fragmentShader = x.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  if ( vMapUv.y > 0.42 && length( vViewPosition ) < 0.30 ) discard;'); };
        k.customProgramCacheKey = () => 'manica';
        k.side = THREE.DoubleSide;
      }
      m.frustumCulled = false;
    });
    this.gruppo.add(g.scene);
    this.pronte = true;
  }

  /** Le pose sono scritte nel mondo; le ossa lavorano nello spazio del corpo, che guarda +Z mentre la sala guarda -Z. */
  corpo(p: Posa): Posa {
    const q = this.gruppo.quaternion.clone().invert(), o = copia(p);
    o.polso.sub(this.gruppo.position).applyQuaternion(q); o.dita.applyQuaternion(q); o.palmo.applyQuaternion(q);
    return o;
  }
  private vettore(v: THREE.Vector3) { return v.applyQuaternion(this.gruppo.quaternion); }
  braccio(l: Lato) { return this[l]; }

  fai(l: Lato, tratti: Tratto[], subito = true) { if (this.pronte) this[l].fai(tratti, subito); }
  /** Posa che porta il polpastrello in un punto. */
  dito(l: Lato, punto: THREE.Vector3, dita: THREE.Vector3, palmo: THREE.Vector3, piega: number[], pollice = 20, quale: 'index' | 'middle' | 'thumb' = 'index', apri = 2): Posa {
    const p = posa(V(), dita, palmo, piega, pollice, apri), v = this.vettore(this[l].punta(this.corpo({ ...p, polso: this.gruppo.position.clone() }), quale));
    p.polso.copy(punto).sub(v);
    return p;
  }
  /** Trasformazione della mano nel mondo in questo momento. */
  presa(l: Lato) { return new THREE.Matrix4().compose(this.gruppo.position, this.gruppo.quaternion, V(1, 1, 1)).multiply(this[l].mano); }

  /** `occhi`: posizione della testa; `giro`: imbardata del corpo; `giorno`: 0 notte, 1 alba. */
  aggiorna(dt: number, occhi: THREE.Vector3, giro: number, giorno: number) {
    if (!this.pronte) return;
    const su = this.gruppo;
    su.quaternion.setFromAxisAngle(V(0, 1, 0), Math.PI + giro);
    const fermo = V(0, -0.265, 0.075).applyAxisAngle(V(0, 1, 0), giro).add(occhi).sub(this.vettore(this.spalle.clone()));
    // ci si sporge quanto serve ad arrivare con il braccio più lontano
    let tira = V();
    for (const b of [this.l, this.r]) {
      b.avanza(dt);
      const a = this.vettore(b.p0.get('upperarm')!.clone()).add(fermo), d = b.ora.polso.clone().sub(a), troppo = d.length() - 0.485, sp = V();
      if (troppo > 0) {
        d.setY(d.y * 0.35).normalize();
        sp.copy(d).multiplyScalar(Math.min(0.17, troppo));
        const x = d.multiplyScalar(Math.max(0, troppo - 0.17) * 1.1);
        if (x.length() > tira.length()) tira = x;
      }
      b.spalla.lerp(sp.applyQuaternion(su.quaternion.clone().invert()), 1 - Math.exp(-dt * 16));
    }
    this.sporge.lerp(tira, 1 - Math.exp(-dt * 14));
    su.position.copy(fermo).add(this.sporge);
    for (const b of [this.l, this.r]) b.applica(this.corpo(b.ora));
    su.updateMatrixWorld(true);
    this.illumina(giorno);
    this.ombre();
  }

  private illumina(giorno: number) { this.luceIn(this.vettore(V(0, 0, 0.35)).add(this.gruppo.position), giorno, this.luce); }
  /** La luce calcolata nel punto `d`, sfumata tra le sonde vicine. */
  luceIn(d: THREE.Vector3, giorno: number, luce: THREE.Vector3[]) {
    let tot = 0;
    const pesi = this.sonde.map((s) => { const w = 1 / (0.04 + (s.p.x - d.x) ** 2 + (s.p.z - d.z) ** 2) ** 1.5; tot += w; return w; });
    luce.forEach((v, i) => { v.setScalar(0); this.sonde.forEach((s, j) => { v.addScaledVector(s.notte[i], pesi[j] / tot).addScaledVector(s.alba[i], (giorno * pesi[j]) / tot); }); });
  }

  /** Palmo, dita e avambraccio come sfere: bastano a scurire il banco dove la mano si appoggia. */
  private ombre() {
    let i = 0;
    for (const b of [this.l, this.r]) {
      const m = (n: string, r: number, k = 0, verso = '') => {
        const o = this.nodo(n + '_' + b.lato), v = o.getWorldPosition(V());
        if (verso) v.lerp(this.nodo(verso + '_' + b.lato).getWorldPosition(V()), k);
        this.sfere[i++].set(v.x, v.y, v.z, r);
      };
      m('hand', 0.032, 0.6, 'middle_01'); m('hand', 0.028); m('lowerarm', 0.042, 0.72, 'hand');
      m('index_03', 0.0095); m('middle_03', 0.0095); m('ring_03', 0.009); m('thumb_03', 0.0105);
    }
  }
  private noti = new Map<string, THREE.Object3D>();
  private nodo(n: string) { let o = this.noti.get(n); if (!o) this.noti.set(n, o = this.modello.getObjectByName(n)!); return o; }
}
