import * as THREE from 'three';
import { GUADAGNO } from './materiali.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Un posto della sala: `gradi` 0 = verso il videowall; `sonda` = luce calcolata in quel punto (9 coefficienti RGB). */
export interface Postazione { nome: string; posa: string; pos: number[]; gradi: number; sonda?: number[] }
export type Umore = 'scuote' | 'ride' | 'guarda';

const DURATE = { scrive: [12, 26], ascolta: [8, 18], parla: [9, 18], fermo: [18, 40] } as const;
type Ciclo = keyof typeof DURATE;
const ABITUDINI: Record<string, [Ciclo, number][]> = { seduto: [['scrive', 0.5], ['ascolta', 0.24], ['parla', 0.26]], 'in piedi': [['fermo', 0.7], ['parla', 0.3]] };
/** Le persone un po' più in luce della stanza: i volti si devono leggere anche da lontano. */
const SCHIARITA = 1.45;
const SU = new THREE.Vector3(0, 1, 0);
const caso = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Luce dei personaggi: si muovono, quindi niente lightmap. La sala in quel punto è riassunta in nove coefficienti, valutati sulla normale;
 * i riflessi si attenuano dove la persona fa ombra a sé stessa.
 */
function illumina(m: THREE.MeshStandardMaterial, sonda: THREE.Vector3[], pelle: boolean) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uSonda = { value: sonda };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uSonda[9];
vec3 luceSonda(vec3 n) {
  vec3 r = uSonda[0] * 0.886227;
  r += uSonda[1] * 1.023328 * n.y + uSonda[2] * 1.023328 * n.z + uSonda[3] * 1.023328 * n.x;
  r += uSonda[4] * 0.858086 * n.x * n.y + uSonda[5] * 0.858086 * n.y * n.z + uSonda[6] * (0.743125 * n.z * n.z - 0.247708);
  r += uSonda[7] * 0.858086 * n.x * n.z + uSonda[8] * 0.429043 * (n.x * n.x - n.y * n.y);
  return max(r, vec3(0.0));
}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
vec3 nMondo = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
vec3 luceQui = luceSonda(nMondo);
${pelle ? 'luceQui = mix(luceQui, luceSonda(normalize(nMondo + vec3(0.0, 0.35, 0.0))), vec3(0.45, 0.16, 0.08));' : ''}
irradiance += luceQui;`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular *= clamp(dot(luceQui, vec3(0.333)) * 1.2 + 0.08, 0.0, 1.0);');
  };
  m.customProgramCacheKey = () => 'sonda' + pelle;
}

class Collega {
  nome: string;
  private p: Postazione;
  private rig: THREE.Object3D;
  private miscela: THREE.AnimationMixer;
  private azioni = new Map<string, THREE.AnimationAction>();
  private ora: THREE.AnimationAction | null = null;
  private clip = '';
  private cambia = 0;
  private corpi: THREE.Mesh[] = [];
  private osso: Record<'busto' | 'collo' | 'testa', THREE.Object3D>;
  private avanti = new THREE.Vector3(); // direzione del viso nello spazio della testa
  private volto = { bocca: 0, occhi: 0, sorriso: 0, cipiglio: 0 };
  private batte = caso(1, 4);
  private sguardo = 0; // quanto guarda il giocatore, 0-1
  private prossimaOcchiata = caso(12, 40);
  private finoA = 0;
  private coda: { t: number; f: () => void }[] = [];
  private stirata = caso(50, 140);
  private t = 0;

  constructor(rig: THREE.Object3D, p: Postazione, clip: THREE.AnimationClip[], sonda: THREE.Vector3[]) {
    this.nome = p.nome;
    this.p = p;
    this.rig = rig;
    rig.position.fromArray(p.pos);
    rig.rotation.set(0, Math.PI + THREE.MathUtils.degToRad(p.gradi), 0);
    rig.updateMatrixWorld(true);
    const cerca = (n: string) => { let r: THREE.Object3D | undefined; rig.traverse((o) => { if (!r && (o as THREE.Bone).isBone && o.name.replace(/_\d+$/, '') === n) r = o; }); return r!; };
    let busto!: THREE.Object3D;
    rig.traverse((o) => { if ((o as THREE.Bone).isBone && /^spine_03/.test(o.name)) busto ??= o; });
    this.osso = { busto, collo: busto.children.find((o) => /^neck_01/.test(o.name)) ?? cerca('neck_01'), testa: cerca('head') };
    const q = this.osso.testa.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.avanti.set(0, 0, 1).applyQuaternion(rig.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(q);
    rig.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      if (m.morphTargetInfluences) this.corpi.push(m);
      const base = (m.material as THREE.MeshStandardMaterial).name.replace(/[._]?\d+$/, '');
      const k = (m.material as THREE.MeshStandardMaterial).clone();
      k.envMapIntensity = base === 'occhi' ? 1.2 : base === 'stoffa' ? 0.25 : 0.55;
      if (base === 'capelli') { k.side = THREE.DoubleSide; k.alphaTest = 0.38; k.transparent = false; }
      illumina(k, sonda, base === 'pelle');
      m.material = k;
      m.geometry.computeBoundingSphere();
      m.geometry.boundingSphere!.radius += 0.5;
      m.boundingSphere = m.geometry.boundingSphere!.clone();
    });
    this.miscela = new THREE.AnimationMixer(rig);
    for (const c of clip) {
      const [chi, che] = c.name.split('|');
      if (chi === p.nome) this.azioni.set(che, this.miscela.clipAction(c));
    }
    this.miscela.addEventListener('finished', () => this.abituale());
    this.abituale(true);
  }

  get posto() { return this.rig.position; }

  private suona(che: string, unaVolta: boolean, sfuma = 0.7) {
    const a = this.azioni.get(che);
    if (!a || (a === this.ora && !unaVolta)) return;
    a.reset();
    a.setLoop(unaVolta ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = unaVolta;
    if (!unaVolta) a.time = Math.random() * a.getClip().duration;
    a.fadeIn(this.ora ? sfuma : 0).play();
    if (this.ora && this.ora !== a) this.ora.fadeOut(sfuma);
    this.ora = a;
    this.clip = che;
  }

  private abituale(subito = false) {
    const scelte = ABITUDINI[this.p.posa] ?? ABITUDINI.seduto;
    let x = Math.random(), che = scelte[0][0];
    for (const [k, w] of scelte) { x -= w; if (x <= 0) { che = k; break; } }
    this.suona(che, false, 0.9);
    this.cambia = this.t + caso(DURATE[che][0], DURATE[che][1]) * (subito ? 0.6 : 1);
  }

  /** Reazione a qualcosa che succede: si gira, poi il gesto, poi torna al lavoro. */
  reagisce(u: Umore, tra: number, sec = 5) {
    this.coda.push({ t: this.t + tra, f: () => { this.finoA = this.t + sec; } });
    if (u === 'guarda') return;
    const che = u === 'ride' && !this.azioni.has('ride') ? 'scuote' : u;
    this.coda.push({ t: this.t + tra + 1.1, f: () => { this.suona(che, true, 0.35); this.cambia = Infinity; } });
  }

  aggiorna(dt: number, occhi: THREE.Vector3) {
    this.t += dt;
    const pronte = this.coda.filter((c) => c.t <= this.t);
    if (pronte.length) { this.coda = this.coda.filter((c) => c.t > this.t); pronte.forEach((c) => c.f()); }
    if (this.t > this.cambia) {
      if (this.t > this.stirata && this.azioni.has('stira')) { this.stirata = this.t + caso(110, 260); this.suona('stira', true, 0.6); this.cambia = Infinity; } else this.abituale();
    }
    if (this.t > this.prossimaOcchiata) { this.prossimaOcchiata = this.t + caso(35, 90); this.finoA = Math.max(this.finoA, this.t + caso(1.6, 3.2)); }
    this.miscela.update(dt);
    const gesto = this.clip === 'scuote' || this.clip === 'stira';
    this.sguardo += ((this.t < this.finoA ? (gesto ? 0.35 : 1) : 0) - this.sguardo) * (1 - Math.exp(-dt * 3.2));
    if (this.sguardo > 0.004) this.gira(occhi, this.sguardo);
    this.viso(dt);
  }

  private static v = { a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion(), p: new THREE.Quaternion(), d: new THREE.Quaternion(), i: new THREE.Quaternion() };
  /** Verso il giocatore con busto, collo e testa insieme, senza torcersi oltre il naturale. */
  private gira(occhi: THREE.Vector3, k: number) {
    const { a, b, q, p, d, i } = Collega.v;
    this.osso.testa.getWorldPosition(a);
    b.copy(occhi).sub(a).normalize();
    this.osso.testa.getWorldQuaternion(q);
    a.copy(this.avanti).applyQuaternion(q);
    let giro = Math.atan2(b.x, b.z) - Math.atan2(a.x, a.z);
    giro = Math.atan2(Math.sin(giro), Math.cos(giro));
    giro = THREE.MathUtils.clamp(giro, -1.75, 1.75) * k;
    const alza = THREE.MathUtils.clamp(Math.asin(b.y) - Math.asin(THREE.MathUtils.clamp(a.y, -1, 1)), -0.4, 0.5) * k;
    for (const [o, f, g] of [[this.osso.busto, 0.24, 0], [this.osso.collo, 0.34, 0.4], [this.osso.testa, 0.42, 0.6]] as const) {
      o.parent!.getWorldQuaternion(p);
      d.setFromAxisAngle(SU, giro * f);
      if (g) { a.copy(this.avanti).applyQuaternion(this.osso.testa.getWorldQuaternion(q)).cross(SU).normalize(); d.multiply(i.setFromAxisAngle(a, alza * g)); }
      // rotazione nel mondo riportata nello spazio del padre
      o.quaternion.premultiply(i.copy(p).invert().multiply(d).multiply(p));
      o.updateMatrixWorld(true);
    }
  }

  private viso(dt: number) {
    const v = this.volto, t = this.t, x = (this.ora?.time ?? 0) / (this.ora?.getClip().duration || 1), piena = this.sguardo;
    let bocca = 0, sorriso = 0.08, cipiglio = 0, occhi = 0;
    if (this.clip === 'parla') bocca = Math.max(0, Math.sin(t * 11.3) * 0.5 + Math.sin(t * 17.1 + 1) * 0.35 + 0.15) * (Math.sin(t * 0.9) > -0.55 ? 0.62 : 0);
    else if (this.clip === 'stira') { const s = Math.sin(Math.PI * THREE.MathUtils.smoothstep(x, 0.15, 0.85)); bocca = s; occhi = s * 0.9; } else if (this.clip === 'ride') { sorriso = 1; bocca = 0.25 + 0.15 * Math.sin(t * 25); occhi = 0.25; } else if (this.clip === 'scuote') { cipiglio = 1; sorriso = 0; occhi = x > 0.2 && x < 0.7 ? 0.75 : 0; } else if (piena > 0.5 && this.coda.length) cipiglio = 0.5;
    const l = 1 - Math.exp(-dt * 9);
    v.bocca += (bocca - v.bocca) * (1 - Math.exp(-dt * 22));
    v.sorriso += (sorriso - v.sorriso) * l;
    v.cipiglio += (cipiglio - v.cipiglio) * l;
    v.occhi += (occhi - v.occhi) * l;
    if (t > this.batte + 0.16) this.batte = t + caso(1.8, 5.5);
    const palpebra = t > this.batte ? Math.sin((Math.PI * (t - this.batte)) / 0.16) : 0;
    for (const m of this.corpi) {
      const w = m.morphTargetInfluences!, d = m.morphTargetDictionary!;
      w[d.bocca] = v.bocca; w[d.sorriso] = v.sorriso; w[d.cipiglio] = v.cipiglio; w[d.occhi] = Math.min(1, Math.max(v.occhi, palpebra));
    }
  }
}

/** I colleghi in sala: vivono da soli, ogni tanto danno un'occhiata, e reagiscono a quello che combini. */
export class Colleghi {
  gruppo = new THREE.Group();
  private tutti: Collega[] = [];

  async carica(glb: ArrayBuffer, posti: Postazione[], anisotropia: number) {
    const g = await new GLTFLoader().parseAsync(glb, '');
    const tex = new Set<THREE.Texture>();
    g.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.map) tex.add(m.map); });
    tex.forEach((t) => { t.anisotropy = anisotropia; });
    for (const p of posti) {
      const rig = g.scene.children.find((o) => o.name === p.nome);
      if (!rig) { console.warn('manca il collega', p.nome); continue; }
      const s = p.sonda ?? [], sonda = Array.from({ length: 9 }, (_, i) => (s.length === 27 ? new THREE.Vector3(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).multiplyScalar(GUADAGNO * SCHIARITA) : new THREE.Vector3().setScalar([0.42, 0.16][i] ?? 0)));
      this.gruppo.add(rig);
      this.tutti.push(new Collega(rig, p, g.animations, sonda));
      if (p.posa === 'in piedi') this.gruppo.add(this.ombra(p.pos));
    }
  }

  /** Sfumatura scura sotto chi sta in piedi: ancora i piedi al pavimento. */
  private ombra(pos: number[]) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!, r = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, 'rgba(0,0,0,.72)'); r.addColorStop(0.35, 'rgba(0,0,0,.42)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = r; x.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.85), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos[0], pos[1] + 0.006, pos[2]);
    m.renderOrder = 1;
    return m;
  }

  /** Tutta la sala si volta: due se la prendono, uno ride. */
  scandalo() { this.tutti.forEach((c, i) => c.reagisce(i % 4 === 2 ? 'ride' : 'scuote', 0.2 + i * 0.45 + Math.random() * 0.3, 6 + i * 0.5)); }
  /** Dove guardare per vederli: i due davanti a sinistra. */
  centro() { const v = ['sinistra', 'caposala'].map((n) => this.tutti.find((c) => c.nome === n)?.posto).filter((x) => !!x); return v.length ? v.reduce((a, p) => a.addScaledVector(p, 1 / v.length), new THREE.Vector3(0, 1.2, 0)) : null; }
  /** Qualcuno si volta e basta. */
  occhiate(quanti = 2) { [...this.tutti].sort(() => Math.random() - 0.5).slice(0, quanti).forEach((c, i) => c.reagisce('guarda', 0.3 + i * 0.6, 3)); }
  reagisce(nome: string, u: Umore, tra = 0) { this.tutti.find((c) => c.nome === nome)?.reagisce(u, tra); }

  aggiorna(dt: number, occhi: THREE.Vector3) { for (const c of this.tutti) c.aggiorna(dt, occhi); }
}
