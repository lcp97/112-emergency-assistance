import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { illumina, sondaDa, type Sonda } from './sonde.ts';
import datiPrese from '../../data/prese.json';

/**
 * Le mani di chi gioca. Il modello (blender/mani.py) è solo pelle, maniche e ossa: qui si decide dove va il polso, come è girata la mano,
 * quanto si piega ogni giuntura, e il resto del braccio segue. I gesti sono file di `Tratto`: una posa da raggiungere e quanto metterci.
 *
 * Le prese (data/prese.json) non sono a occhio: blender/prese.py chiude ogni dito sull'oggetto vero finché la pelle lo tocca senza entrarci.
 */
export type Lato = 'l' | 'r';
/** Polso e rotazione della mano nel mondo, più 21 angoli in gradi: per indice, medio, anulare, mignolo apertura e tre pieghe; per il pollice opposizione, avvicinamento, torsione e due pieghe. */
export interface Posa { p: THREE.Vector3; q: THREE.Quaternion; a: number[] }
/** `a` si ricalcola a ogni fotogramma: così la mano segue anche un bersaglio che si muove. */
export interface Tratto {
  a: () => Posa; sec: number;
  /** quanto si alza a metà strada */ arco?: number;
  /** da che parte passa per non attraversare gli oggetti */ giro?: THREE.Vector3;
  /** parte del tempo dopo cui si passa al tratto seguente senza fermarsi: i gesti escono tondi, non a scatti */ fino?: number;
  /** quando si muovono le dita, come parte del tratto: si aprono presto, si chiudono tardi */ dita?: [number, number];
  /** la mano è già sull'oggetto e lo accompagna */ segue?: boolean;
  /** la durata non si allunga con la distanza: qualcos'altro aspetta questo tempo esatto */ esatto?: boolean;
  durante?: (k: number) => void; dopo?: () => void;
}
export type Presa = keyof typeof datiPrese.prese;

const DITA = ['index', 'middle', 'ring', 'pinky'] as const;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rad = THREE.MathUtils.degToRad;
export const dolce = (k: number) => k * k * (3 - 2 * k);
const copia = (p: Posa): Posa => ({ p: p.p.clone(), q: p.q.clone(), a: [...p.a] });

/** Angoli delle dita scritti a mano: quattro terne di pieghe e il pollice. */
export const angoli = (f: number[][], pollice: number[], apri = [-4, -1, 4, 12]) => [...f.flatMap((t, j) => (t.length === 4 ? t : [apri[j], ...t])), ...pollice];
/** Le stesse dita più aperte (k=1 quasi distese): così ci si avvicina a un oggetto prima di stringerlo. */
export const apri = (a: number[], k: number) => a.map((x, i) => (i < 16 ? (i % 4 === 0 ? x * (1 - k * 0.5) : x * (1 - k * (i % 4 === 1 ? 0.62 : 0.55))) : i === 17 ? x - k * 14 : i > 18 ? x * (1 - k * 0.7) : x));
export const mescola = (a: Posa, b: Posa, k: number): Posa => ({ p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k), a: a.a.map((x, i) => x + (b.a[i] - x) * k) });
/** Una presa calcolata, con l'oggetto al suo posto oppure spostato di `D`. */
export function presa(n: Presa, D?: THREE.Matrix4): Posa {
  const d = datiPrese.prese[n], o: Posa = { p: V().fromArray(d.p), q: new THREE.Quaternion().fromArray(d.q), a: [...d.a] };
  if (D) { o.p.applyMatrix4(D); o.q.premultiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(D))); }
  return o;
}
/** Angoli di un dito (0 indice … 3 mignolo) su un tasto della sua colonna. */
export const tasto = (l: Lato, dito: number, riga: string) => (datiPrese.tasti as Record<string, number[]>)[`${l}_${dito}_${riga}`];

/** Terna ortonormale da una direzione e da una normale approssimata. */
function base(d: THREE.Vector3, n: THREE.Vector3) {
  const x = d.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize();
  return new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y));
}
const Q = (m: THREE.Matrix4) => new THREE.Quaternion().setFromRotationMatrix(m);
/** Rotazione come vettore (asse per angolo), dalla parte corta. */
function comeVettore(q: THREE.Quaternion) {
  const s = q.w < 0 ? -1 : 1, v = V(q.x * s, q.y * s, q.z * s), n = v.length();
  return n < 1e-7 ? v.multiplyScalar(2) : v.multiplyScalar((2 * Math.atan2(n, q.w * s)) / n);
}
const daVettore = (v: THREE.Vector3) => { const n = v.length(); return n < 1e-7 ? new THREE.Quaternion() : new THREE.Quaternion().setFromAxisAngle(v.clone().divideScalar(n), n); };
/** Quanto resta di uno scarto dopo la frazione `s` del tempo, partendo e arrivando fermi (moto a strappo minimo, come le braccia vere). */
const resta = (s: number) => (s >= 1 ? 0 : s <= 0 ? 1 : 1 - s * s * s * (10 - s * (15 - 6 * s)));
/** Contributo della velocità iniziale: chi arriva in corsa non si ferma di colpo. */
const slancio = (s: number) => (s >= 1 ? 0 : s - s * s * s * (6 - s * (8 - 3 * s)));

/** Quanto ci mette una mano senza fretta: i movimenti lunghi durano di più, e il picco resta sotto i due metri al secondo. */
const conCalma = (metri: number, radianti: number) => Math.max(metri * 0.80 + 0.16 * Math.min(1, metri / 0.25), radianti * 0.36 + 0.12 * Math.min(1, radianti / 0.8));

/** Un braccio: la fila dei suoi gesti e lo scheletro che li esegue. */
class Braccio {
  lato: Lato;
  private ossa = new Map<string, THREE.Object3D>();
  private r = new Map<string, THREE.Quaternion>(); // rotazione a riposo nel corpo
  p0 = new Map<string, THREE.Vector3>(); // testa dell'osso a riposo
  private N0: THREE.Vector3; private H0: THREE.Matrix4;
  private assi: THREE.Vector3[]; private T: THREE.Vector3; private opp: THREE.Vector3; private acc: THREE.Vector3; private chiude: THREE.Vector3;
  private l1: number; private l2: number;
  coda: Tratto[] = [];
  ora!: Posa;
  /** Quella che si vede: `ora` più lo spostamento di chi segue il busto. */
  vista!: Posa;
  private vel = { p: V(), w: V() };
  /** Scarto dalla posa da raggiungere e velocità con cui si è partiti: si spengono lungo il tratto. */
  private sc = { p: V(), w: V(), a: [] as number[], vp: V(), vw: V(), b: V(), vb: V(), sec: 0 };
  private t = 0; private nuovo = true;
  /** Cosa fa la mano quando nessuno le chiede niente. */
  riposo: () => Posa;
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
    // stessi assi di blender/prese.py: gli angoli delle prese valgono solo così
    const p = (n: string) => this.p0.get(n)!, tra = (a: string, b: string) => p(b).clone().sub(p(a)).normalize(), D0 = tra('hand', 'middle_01');
    this.N0 = V().crossVectors(D0, p('index_01').clone().sub(p('pinky_01'))).normalize();
    if (this.N0.y > 0) this.N0.negate(); // a riposo il palmo guarda in basso
    this.H0 = new THREE.Matrix4().makeBasis(D0, this.N0, V().crossVectors(D0, this.N0)).transpose();
    this.assi = DITA.map((d) => V().crossVectors(tra(d + '_01', d + '_02'), this.N0).normalize());
    const T = this.T = tra('thumb_01', 'thumb_02'), S = tra('index_01', 'pinky_01');
    this.opp = V().crossVectors(T, this.N0).normalize();
    this.acc = V().crossVectors(T, S).normalize();
    this.chiude = V().crossVectors(T, S.clone().addScaledVector(this.N0, 0.35)).normalize();
    this.l1 = p('lowerarm').distanceTo(p('upperarm'));
    this.l2 = p('hand').distanceTo(p('lowerarm'));
    this.casaSpalla = this.ossa.get('upperarm')!.position.clone();
    this.riposo = riposo;
  }
  /** Posa scritta a mano: polso, dove puntano le dita, dove guarda il palmo. */
  posa(polso: THREE.Vector3, dita: THREE.Vector3, palmo: THREE.Vector3, a: number[]): Posa { return { p: polso.clone(), q: Q(base(dita, palmo).multiply(this.H0)), a: [...a] }; }

  /** Aggiunge gesti in coda; `subito` butta via quelli in corso. */
  fai(tratti: Tratto[], subito = true) {
    if (subito) this.coda = [];
    if (!this.coda.length) this.nuovo = true;
    this.coda.push(...tratti);
  }
  /** Il riposo è cambiato (è arrivata una telefonata, ci si alza…): ci si arriva piano da dove si è. */
  cambia(giro?: THREE.Vector3) { if (!this.coda.length) this.nuovo = true; this.giroRiposo = giro; }
  private giroRiposo?: THREE.Vector3;
  /** Tiene qualcosa anche da ferma: la cornetta all'orecchio. */
  tiene = false;
  /** 1 mentre fa un gesto, 0 a riposo; e quanto si tira dietro il busto. */
  attiva = 0; tira = V(); private vb = V();
  /** Di quanto il busto deve sporgersi perché la mano arrivi a una posa. */
  sporgi: (p: THREE.Vector3) => THREE.Vector3 = () => V();
  /** Da ferma va dietro al busto con un attimo di ritardo, come un peso morto. */
  segui = V(); private vs = V();
  seguiPiano(meta: THREE.Vector3, alza: number, dt: number) { const w = 26; dt = Math.min(dt, 0.05); this.segui.y += (alza - this.segui.y) * (1 - Math.exp(-dt * (alza > this.segui.y ? 24 : 6))); meta.y = this.segui.y; this.vs.addScaledVector(meta.clone().sub(this.segui), w * w * dt).multiplyScalar(1 / (1 + 2 * w * dt)); this.segui.addScaledVector(this.vs, dt); }
  /** Sta tornando al suo posto dopo un gesto. */
  get torna() { return this.t < Math.max(0.7, this.sc.sec); }
  get occupata() { return this.coda.length > 0; }

  avanza(dt: number) {
    const c = this.coda[0], b = c ? c.a() : this.riposo(), s = this.sc, busto = c || this.tiene ? this.sporgi(b.p) : V();
    if (!this.ora) { this.ora = copia(b); this.nuovo = false; this.t = 9; this.tira.copy(busto); }
    if (this.nuovo) {
      this.nuovo = false; this.t = 0;
      s.p.copy(this.ora.p).sub(b.p); s.w.copy(comeVettore(this.ora.q.clone().multiply(b.q.clone().invert()))); s.a = this.ora.a.map((x, i) => x - b.a[i]);
      s.vp.copy(this.vel.p); s.vw.copy(this.vel.w); s.b.copy(this.tira).sub(busto); s.vb.copy(this.vb);
      s.sec = c?.segue ? c.sec : Math.max(c ? c.sec : 0.7, c?.esatto ? 0 : conCalma(s.p.length(), s.w.length()));
    }
    this.t += dt;
    const tutto = Math.max(0.02, s.sec || c?.sec || 0.7), sec = c?.segue ? Math.min(0.14, tutto) : tutto, k = this.t / sec, ferma = this.sc.vp.lengthSq() < 0.0004, h = resta(ferma && !c?.segue ? (k - 0.06) / 0.94 : k), v = slancio(k) * sec, [d0, d1] = c?.dita ?? [0, 0.92];
    c?.durante?.(Math.min(1, this.t / tutto));
    const o: Posa = { p: b.p.clone().addScaledVector(s.p, h).addScaledVector(s.vp, v), q: b.q.clone().premultiply(daVettore(s.w.clone().multiplyScalar(h).addScaledVector(s.vw, v))),
      a: b.a.map((x, i) => x + (s.a[i] ? s.a[i] * resta((k - d0 - (i < 16 ? (i >> 2) * 0.02 : 0)) / (d1 - d0 - 0.06)) : 0)) };
    if (k < 1 && !c?.segue) {
      // chi parte da un piano prima si stacca e poi va; chi ci arriva scende per ultimo
      o.p.y += s.p.y * ((s.p.y < 0 ? resta(k * 1.5) : resta(Math.max(0, (k - 0.25) / 0.75))) - h);
      const arco = c ? c.arco ?? 0 : Math.min(0.07, Math.hypot(s.p.x, s.p.z) * 0.25 + s.w.length() * 0.035), x = dolce(Math.min(1, k / 0.36)) * dolce(Math.min(1, (1 - k) / 0.36)), giro = c ? c.giro : this.giroRiposo;
      o.p.y += arco * x;
      if (giro) o.p.addScaledVector(giro, x);
    }
    if (dt > 0) { this.vel.p.copy(o.p).sub(this.ora.p).divideScalar(dt); this.vel.w.copy(comeVettore(o.q.clone().multiply(this.ora.q.clone().invert()))).divideScalar(dt); }
    this.ora = o;
    // il busto parte insieme alla mano e arriva insieme a lei: non la rincorre
    const m = busto.addScaledVector(s.b, resta(k)).addScaledVector(s.vb, v);
    if (dt > 0) this.vb.copy(m).sub(this.tira).divideScalar(dt);
    this.tira.copy(m);
    if (c && this.t >= tutto * (c.fino ?? 1)) {
      if (!c.fino) { this.vel.p.set(0, 0, 0); this.vel.w.set(0, 0, 0); }
      this.coda.shift(); this.nuovo = true;
      c.dopo?.();
    }
  }

  private qDita(q: THREE.Quaternion, a: number[]) {
    const f = new Map<string, THREE.Quaternion>(), segno = this.lato === 'l' ? 1 : -1, g = new THREE.Quaternion(), gira = (w: THREE.Quaternion, asse: THREE.Vector3, gradi: number) => w.clone().multiply(g.setFromAxisAngle(asse, rad(gradi)));
    DITA.forEach((d, j) => {
      let w = gira(q, this.N0, a[4 * j] * segno);
      for (let i = 1; i < 4; i++) f.set(`${d}_0${i}`, w = gira(w, this.assi[j], a[4 * j + i]));
    });
    let w = gira(gira(gira(q, this.opp, a[16]), this.acc, a[17]), this.T, a[18] * segno);
    f.set('thumb_01', w); f.set('thumb_02', w = gira(w, this.chiude, a[19])); f.set('thumb_03', gira(w, this.chiude, a[20]));
    return f;
  }
  /** Dal polso al centro del polpastrello, nel mondo: serve a mettere il dito esattamente su un tasto. */
  punta(p: Posa, dito: 'index' | 'middle' | 'thumb' = 'index') {
    const f = this.qDita(p.q, p.a), v = V(), t = (a: string, b: string, w: THREE.Quaternion) => v.add(this.p0.get(b)!.clone().sub(this.p0.get(a)!).applyQuaternion(w));
    t('hand', dito + '_01', p.q); t(dito + '_01', dito + '_02', f.get(dito + '_01')!); t(dito + '_02', dito + '_03', f.get(dito + '_02')!);
    return v.add(V().fromArray((datiPrese.pad as Record<string, number[]>)[`${dito}_${this.lato}`]).applyQuaternion(f.get(dito + '_03')!));
  }

  private gw?: THREE.Vector3; private gv = 0;
  get lungo() { return this.l1 + this.l2; }
  /**
   * Da che parte sta il gomito. Spalla e mano ferme, il gomito può ancora girare attorno alla linea che le unisce: un corpo vero sceglie il punto
   * in cui il polso e l'avambraccio lavorano meno e il braccio pesa meno. Qui si provano tutti gli angoli e ci si va senza strappi.
   */
  private gomito(q: THREE.Quaternion, a: THREE.Vector3, u: THREE.Vector3, k: number, r: number, dist: number, dt: number, sotto: (y: number, z: number) => number) {
    const segno = this.lato === 'l' ? 1 : -1, G0 = this.p0.get('lowerarm')!, s0 = this.p0.get('upperarm')!, o1 = G0.clone().sub(s0).normalize(), o2 = this.p0.get('hand')!.clone().sub(G0).normalize();
    const M = new THREE.Matrix4().makeRotationFromQuaternion(q).multiply(this.H0.clone().transpose()), D = V(), N = V(), S = V(), f0 = o2.clone().applyMatrix4(this.H0), S0 = V().setFromMatrixColumn(this.H0.clone().transpose(), 2);
    M.extractBasis(D, N, S);
    const mignolo = Math.sign(S0.dot(this.p0.get('pinky_01')!.clone().sub(this.p0.get('index_01')!))), n0 = V().crossVectors(o1, V(0, 0.15, 1)).normalize();
    const tmp = V(), giraSu = (n: THREE.Vector3, s: THREE.Vector3, asse: THREE.Vector3) => Math.atan2(tmp.crossVectors(n, s).dot(asse), n.dot(s) - n.dot(asse) * s.dot(asse)), t0 = giraSu(n0, S0, o2);
    const gradi = (x: number) => THREE.MathUtils.radToDeg(Math.atan2(Math.sin(x), Math.cos(x))), fuori = (x: number, max: number) => { const y = (x / max) ** 2; return y * (1 + y * y); };
    // due assi perpendicolari alla linea spalla-polso; il primo è quello di prima, così il giro non ha mai salti
    const e0 = (this.gw ?? V(segno * 0.35, -1, -0.2)).clone(); e0.addScaledVector(u, -e0.dot(u));
    if (e0.lengthSq() < 1e-4) e0.set(segno, 0, 0).addScaledVector(u, -segno * u.x);
    e0.normalize();
    const e1 = V().crossVectors(u, e0), g = V(), f = V(), n = V(), w = V(), c1 = V();
    const costo = (x: number) => {
      w.copy(e0).multiplyScalar(Math.cos(x)).addScaledVector(e1, Math.sin(x));
      c1.copy(u).multiplyScalar(k).addScaledVector(w, r); g.copy(a).add(c1); f.copy(u).multiplyScalar(dist).sub(c1).normalize(); n.crossVectors(c1, f).normalize();
      const piega = -gradi(Math.atan2(f.dot(N), f.dot(D)) - Math.atan2(f0.y, f0.x)), lato = -mignolo * gradi(Math.asin(THREE.MathUtils.clamp(f.dot(S), -1, 1)) - Math.asin(f0.z)), torce = gradi(giraSu(n, S, f) - t0);
      this.sforzo = [piega, lato, torce];
      let c = fuori(piega, piega > 0 ? 62 : 58) + fuori(lato, lato > 0 ? 36 : 24) + 0.55 * fuori(torce, 80);
      c += 0.36 * (1 + w.y) + 0.10 * (1 - segno * w.x); // pende, un po' in fuori
      c += Math.max(0, (g.y - a.y + 0.05) / 0.07) ** 2; // sopra la spalla fa fatica
      if (g.z < s0.z + 0.16) c += Math.max(0, ((s0.x - g.x) * segno + 0.02) / 0.04) ** 2; // non entra nel busto
      for (let i = 0; i < 4; i++) { // e l'avambraccio non passa davanti agli occhi, se può farne a meno
        const j = this.l2 * i * 0.3, ey = g.y + f.y * j - s0.y - 0.265, ez = g.z + f.z * j - s0.z - 0.075;
        if (ez > -0.03 && ez < 0.35) c += 0.5 * Math.max(0, (0.22 - Math.hypot(g.x + f.x * j, ey * 0.8)) / 0.1) ** 2;
      }
      for (let i = 0; i < 3; i++) c += (sotto(g.y + f.y * this.l2 * i * 0.3, g.z + f.z * this.l2 * i * 0.3) / 0.025) ** 2; // né nel banco
      return c + 0.03 * x * x;
    };
    let x = 0, m = Infinity; const passo = Math.PI / 18;
    for (let i = -17; i <= 18; i++) { const c = costo(i * passo); if (c < m) { m = c; x = i * passo; } }
    const p = costo(x - passo), d = costo(x + passo), q2 = p + d - 2 * m; if (q2 > 1e-6) x += THREE.MathUtils.clamp((p - d) / (2 * q2), -0.5, 0.5) * passo;
    if (!this.gw || dt > 0.3) { this.gw = V(); this.gv = 0; } else if (dt > 0) {
      const h = Math.min(dt, 0.05), W = 18; this.gv = THREE.MathUtils.clamp((this.gv + W * W * x * h) / (1 + 2 * W * h + W * W * h * h), -7, 7); x = this.gv * h;
    } else x = 0;
    const c = costo(x); this.sforzo.push(c);
    return this.gw.copy(e0).multiplyScalar(Math.cos(x)).addScaledVector(e1, Math.sin(x)).clone();
  }

  /** Dalla posa alle ossa. `p` è già nello spazio del corpo. */
  applica(p: Posa, dt: number, sotto: (y: number, z: number) => number) {
    const s0 = this.p0.get('upperarm')!, a = s0.clone().add(this.spalla), G0 = this.p0.get('lowerarm')!, P0 = this.p0.get('hand')!, { l1, l2 } = this;
    const d = p.p.clone().sub(a), dist = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.997), u = d.normalize();
    const k = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), w = this.gomito(p.q, a, u, k, Math.sqrt(Math.max(0, l1 * l1 - k * k)), dist, dt, sotto);
    const g = a.clone().addScaledVector(u, k).addScaledVector(w, Math.sqrt(Math.max(0, l1 * l1 - k * k))), m = a.clone().addScaledVector(u, dist);
    const o1 = G0.clone().sub(s0).normalize(), o2 = P0.clone().sub(G0).normalize(), n0 = V().crossVectors(o1, V(0, 0.15, 1)).normalize(), n1 = V().crossVectors(g.clone().sub(a), m.clone().sub(g)).normalize();
    const f = new Map<string, THREE.Quaternion>();
    f.set('upperarm', Q(base(g.clone().sub(a), n1).multiply(base(o1, n0).transpose())));
    let ava = Q(base(m.clone().sub(g), n1).multiply(base(o2, n0).transpose()));
    // più di metà della torsione del polso la fa l'avambraccio
    const rel = ava.clone().invert().multiply(p.q);
    let t = 2 * Math.atan2(rel.x * o2.x + rel.y * o2.y + rel.z * o2.z, rel.w);
    t = Math.atan2(Math.sin(t), Math.cos(t));
    ava = ava.multiply(new THREE.Quaternion().setFromAxisAngle(o2, t * 0.72));
    this.piegaPolso = THREE.MathUtils.radToDeg(o2.clone().applyQuaternion(ava).angleTo(o2.clone().applyQuaternion(p.q)));
    f.set('lowerarm', ava); f.set('hand', p.q);
    for (const [n, q] of this.qDita(p.q, p.a)) f.set(n, q);
    this.ossa.get('upperarm')!.position.copy(this.casaSpalla).add(this.spalla.clone().applyQuaternion(this.fermo.clone().invert()));
    for (const [n, o] of this.ossa) {
      const padre = o.parent!.name.slice(0, -2), qp = f.get(padre), rp = this.r.get(padre);
      // nel corpo l'osso è ruotato di f * r; l'osso padre di fp * rp
      const mondo = f.get(n)!.clone().multiply(this.r.get(n)!);
      if (qp && rp) o.quaternion.copy(qp.clone().multiply(rp).invert().multiply(mondo)); else o.quaternion.copy(this.fermo.clone().invert().multiply(mondo));
    }
    this.mano.compose(m, p.q, V(1, 1, 1));
  }
  /** Gradi di flessione (palmo in dentro), di inclinazione verso il mignolo e di torsione dell'avambraccio, più la fatica totale: servono alle prove. */
  sforzo = [0, 0, 0];
  /** Gradi tra avambraccio e mano: serve alle prove, un polso vero non passa i 75. */
  piegaPolso = 0;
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
    o.p.sub(this.gruppo.position).applyQuaternion(q); o.q.premultiply(q);
    return o;
  }
  /** Altezza e bordo del piano della scrivania, quando ci si è seduti davanti: i gomiti non ci passano attraverso. */
  banco?: { y: number; z: number };
  private vettore(v: THREE.Vector3) { return v.applyQuaternion(this.gruppo.quaternion); }
  braccio(l: Lato) { return this[l]; }

  fai(l: Lato, tratti: Tratto[], subito = true) { if (this.pronte) this[l].fai(tratti, subito); }
  /** Posa che porta il polpastrello in un punto. */
  dito(l: Lato, punto: THREE.Vector3, dita: THREE.Vector3, palmo: THREE.Vector3, a: number[], quale: 'index' | 'middle' | 'thumb' = 'index'): Posa {
    const p = this[l].posa(V(), dita, palmo, a);
    p.p.copy(punto).sub(this[l].punta(p, quale));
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
    // ci si sporge quanto serve ad arrivare con il braccio più lontano: prima va avanti la spalla, poi il busto
    const oltre = (d: THREE.Vector3) => { const x = d.length() - 0.485; return x > 0.4 ? x : 0.02 * Math.log(1 + Math.exp(x / 0.02)); }, piatto = (d: THREE.Vector3) => d.setY(d.y * 0.35).normalize();
    const spalla = (b: Braccio) => this.vettore(b.p0.get('upperarm')!.clone()).add(fermo);
    for (const b of [this.l, this.r]) {
      b.sporgi = (p) => { const d = p.clone().sub(spalla(b)), t = oltre(d) - 0.17; return piatto(d).multiplyScalar(Math.max(0, t) * 1.1); };
      b.avanza(dt);
      b.attiva = THREE.MathUtils.clamp(b.attiva + (b.occupata || b.tiene || b.torna ? dt / 0.35 : -dt / 0.45), 0, 1);
    }
    this.sporge.copy(this.l.tira).add(this.r.tira); // di solito una mano sola è lontana
    for (const b of [this.l, this.r]) {
      // la mano che non fa niente segue il busto, invece di restare indietro inchiodata al tavolo
      const altra = b === this.l ? this.r : this.l, via = altra.tira.length(), f = THREE.MathUtils.smoothstep(via, 0.08, 0.24);
      b.seguiPiano(altra.tira.clone().multiplyScalar(f * 0.92), THREE.MathUtils.smoothstep(via, 0.008, 0.06) * 0.058, dt); // prima si stacca dal piano, poi si sposta
      b.vista = copia(b.ora); b.vista.p.addScaledVector(b.segui, 1 - dolce(b.attiva));
      const d = b.vista.p.clone().sub(spalla(b)).sub(this.sporge), t = oltre(d), n = piatto(d.clone()), sp = n.clone().multiplyScalar(Math.min(0.17, t));
      const manca = d.sub(sp).length() - b.lungo * 0.985; // il braccio è già teso: il resto lo mette il busto
      if (manca > 0 && b.attiva > 0.5) this.sporge.addScaledVector(n, manca * 1.1);
      b.spalla.copy(sp.applyQuaternion(su.quaternion.clone().invert())); // la posa è già morbida: seguirla in ritardo staccherebbe la mano dall'oggetto
    }
    su.position.copy(fermo).add(this.sporge);
    for (const b of [this.l, this.r]) b.applica(this.corpo(b.vista), dt, (y, z) => (this.banco && su.position.z - z * Math.cos(giro) < this.banco.z ? Math.max(0, this.banco.y - su.position.y - y) : 0));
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
