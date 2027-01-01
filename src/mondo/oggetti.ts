import * as THREE from 'three';
import { illumina } from './sonde.ts';

/** Cose sul banco che il gioco costruisce e muove da sé: filo della cornetta, bicchieri, cialde usate, caffè rovesciato, blocco degli appunti. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BANCO = 0.7405;
/** Sempre lo stesso caso per lo stesso oggetto: chi ricarica la partita ritrova i bicchieri dov'erano. */
const sorte = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** Filo a spirale: una catena di punti con peso e attrito, disegnata come una molla. Si ferma da solo e allora non costa niente. */
export class Filo {
  maglia: THREE.Mesh;
  private p: THREE.Vector3[]; private v: THREE.Vector3[];
  private a = V(); private b: THREE.Vector3;
  private pos: Float32Array; private nor: Float32Array;
  private quieto = 0;
  private static N = 26; private static GIRI = 34; private static PASSI = 340; private static LATI = 5;

  constructor(a: THREE.Vector3, b: THREE.Vector3, m: THREE.Material) {
    const { N, PASSI, LATI } = Filo;
    this.b = b.clone(); this.a.copy(a);
    const pancia = a.clone().lerp(b, 0.5).add(V(-0.17, 0, 0.13)); // riposa in un'ansa larga, a sinistra del telefono
    this.p = Array.from({ length: N }, (_, i) => { const t = i / (N - 1), q = 1 - t; return V().addScaledVector(a, q * q).addScaledVector(pancia, 2 * q * t).addScaledVector(b, t * t); });
    this.v = this.p.map((x) => x.clone());
    const n = (PASSI + 1) * LATI, idx: number[] = [];
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3);
    for (let i = 0; i < PASSI; i++) for (let j = 0; j < LATI; j++) { const q = (j + 1) % LATI, x = i * LATI; idx.push(x + j, x + q, x + LATI + j, x + q, x + LATI + q, x + LATI + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.maglia = new THREE.Mesh(g, m);
    this.maglia.frustumCulled = false;
    for (let i = 0; i < 240; i++) this.passo(1 / 60);
    this.disegna();
  }

  /** `a`: dove sta l'attacco sulla cornetta in questo momento. */
  aggiorna(a: THREE.Vector3, dt: number) {
    if (a.distanceToSquared(this.a) > 1e-9) { this.a.copy(a); this.quieto = 0; }
    if (this.quieto > 1.2) return;
    const n = Math.min(4, Math.max(1, Math.round(dt * 90)));
    let mosso = 0;
    for (let i = 0; i < n; i++) mosso = Math.max(mosso, this.passo(Math.min(1 / 60, dt / n)));
    this.quieto = mosso < 2e-4 ? this.quieto + dt : 0;
    this.disegna();
  }

  private passo(dt: number) {
    const { p, v } = this, N = p.length, l = Math.max(0.27, this.a.distanceTo(this.b) * 1.06 + 0.05) / (N - 1), d = V();
    let mosso = 0;
    for (let i = 1; i < N - 1; i++) {
      d.copy(p[i]).sub(v[i]).multiplyScalar(0.968);
      v[i].copy(p[i]);
      d.y -= 5.5 * dt * dt;
      p[i].add(d);
    }
    for (let k = 0; k < 10; k++) {
      p[0].copy(this.a); p[N - 1].copy(this.b);
      for (let i = 0; i < N - 1; i++) {
        d.copy(p[i + 1]).sub(p[i]);
        const x = d.length(), s = ((x - l) / Math.max(1e-6, x)) * 0.5;
        if (x < l && k > 5) continue;
        d.multiplyScalar(s);
        if (i) p[i].add(d); if (i < N - 2) p[i + 1].sub(d);
      }
      for (const [salto, apre] of [[2, 1.96], [5, 4.3]]) for (let i = 0; i + salto < N; i++) { // la spirale non si piega a gomito: le curve restano larghe
        d.copy(p[i + salto]).sub(p[i]);
        const x = d.length(), m = l * apre;
        if (x >= m) continue;
        d.multiplyScalar(((x - m) / Math.max(1e-6, x)) * 0.25);
        if (i) p[i].add(d); if (i + salto < N - 1) p[i + salto].sub(d);
      }
      for (let i = 1; i < N - 1; i++) if (p[i].z < 2.06 && p[i].y < BANCO + 0.0065) { p[i].y = BANCO + 0.0065; v[i].lerp(p[i], 0.35); v[i].y = p[i].y; } // il banco lo ferma e lo frena
    }
    p[0].copy(this.a); p[N - 1].copy(this.b);
    for (let i = 1; i < N - 1; i++) mosso = Math.max(mosso, p[i].distanceTo(v[i]));
    return mosso;
  }

  private disegna() {
    const { PASSI, GIRI, LATI } = Filo, N = this.p.length, c = V(), t = V(), x = V(), y = V(), e = V(), n1 = V(), n2 = V(), prima = V(), o = V();
    const punto = (u: number, w: THREE.Vector3) => {
      const f = Math.min(N - 1.0001, u * (N - 1)), i = Math.floor(f), k = f - i;
      w.copy(this.p[i]).lerp(this.p[i + 1], k);
      t.copy(this.p[i + 1]).sub(this.p[i]);
      if (i < N - 2) t.lerp(o.copy(this.p[i + 2]).sub(this.p[i + 1]), k);
      t.normalize();
      x.set(-t.z, 0, t.x); if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize(); y.crossVectors(x, t);
      const a = u * GIRI * Math.PI * 2, r = 0.0048 * Math.min(1, u * 22, (1 - u) * 22);
      return w.addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r);
    };
    punto(0, prima);
    for (let i = 0; i <= PASSI; i++) {
      punto(i / PASSI, c); punto(Math.min(1, (i + 1) / PASSI), e);
      const d = e.sub(i < PASSI ? c : prima);
      if (d.lengthSq() < 1e-12) d.set(0, 0, 1);
      d.normalize();
      n1.set(-d.y, d.x, 0); if (n1.lengthSq() < 1e-3) n1.set(1, 0, 0); n1.normalize(); n2.crossVectors(d, n1);
      for (let j = 0; j < LATI; j++) {
        const a = (j / LATI) * Math.PI * 2, s = Math.sin(a), k = Math.cos(a), q = (i * LATI + j) * 3;
        for (const [h, w] of [[0, 'x'], [1, 'y'], [2, 'z']] as const) { const m = n1[w] * k + n2[w] * s; this.nor[q + h] = m; this.pos[q + h] = c[w] + m * 0.0014; }
      }
      prima.copy(c);
    }
    this.maglia.geometry.attributes.position.needsUpdate = this.maglia.geometry.attributes.normal.needsUpdate = true;
  }
}

/** Bicchierini del caffè portati al banco e cialde usate accanto alla macchinetta: uno in più a ogni pausa. */
export class Avanzi {
  gruppo = new THREE.Group();
  private bicchieri: THREE.Group[] = [];
  private cialde: THREE.Mesh[] = [];
  static MAX = 7;

  constructor(luce: THREE.Vector3[], luceCaffe: THREE.Vector3[]) {
    const m = (c: number, r: number, l = luce) => { const k = new THREE.MeshStandardMaterial({ color: c, roughness: r, envMapIntensity: 0.35, side: THREE.DoubleSide }); illumina(k, l, false); return k; };
    const carta = m(0xd9d2c4, 0.7), fondo = m(0x2a1408, 0.35), fascia = m(0x8a5a34, 0.75);
    const giro = (p: [number, number][], n = 28) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);
    const corpo = giro([[0, 0.002], [0.0205, 0.002], [0.0215, 0], [0.0225, 0.002], [0.0290, 0.058], [0.0302, 0.0592], [0.0302, 0.0606], [0.0290, 0.0612], [0.0281, 0.0600], [0.0218, 0.0035]]);
    const striscia = giro([[0.02455, 0.018], [0.02755, 0.044]]), resto = new THREE.CircleGeometry(0.0216, 20);
    for (let i = 0; i < Avanzi.MAX; i++) {
      const g = new THREE.Group(), a = new THREE.Mesh(corpo, carta), b = new THREE.Mesh(striscia, fascia), c = new THREE.Mesh(resto, fondo);
      c.rotation.x = -Math.PI / 2; c.position.y = 0.0042;
      g.add(a, b, c);
      // accanto al tappetino, a caso ma sempre uguali; il terzo e il sesto finiscono dentro un altro, l'ultimo si è ribaltato
      const posti = [[-0.045, 1.955], [0.010, 1.900], [-0.045, 1.955], [0.035, 1.968], [-0.030, 1.840], [0.010, 1.900], [0.075, 1.895]], [x, z] = posti[i];
      g.position.set(x, BANCO + (i === 2 || i === 5 ? 0.0095 : 0), z);
      g.rotation.y = sorte(i) * 6;
      if (i === 6) { g.position.y = BANCO + 0.0262; g.rotation.set(0.0, 2.2, Math.PI / 2 - 0.13, 'YXZ'); }
      g.visible = false;
      this.bicchieri.push(g);
      this.gruppo.add(g);
    }
    const guscio = giro([[0, 0], [0.0115, 0], [0.0125, 0.002], [0.0165, 0.020], [0.0182, 0.0215], [0.0182, 0.0225], [0.012, 0.0222], [0.004, 0.0195], [0, 0.0198]], 24);
    const colori = [0x6b3fa0, 0xb08a3c, 0x2e6b4a, 0x9a2f2b].map((c) => { const k = m(c, 0.32, luceCaffe); k.metalness = 0.75; k.envMapIntensity = 0.8; return k; });
    for (let i = 0; i < Avanzi.MAX; i++) {
      const c = new THREE.Mesh(guscio, colori[Math.floor(sorte(i + 40) * 4)]), a = i * 1.9;
      c.position.set(-3.40 + Math.cos(a) * 0.034 * Math.min(1, i) + (sorte(i + 9) - 0.5) * 0.02, 0.8955 + (i > 3 ? 0.019 : 0), 4.075 + Math.sin(a) * 0.036 * Math.min(1, i));
      if (sorte(i + 3) > 0.45) { c.rotation.set(Math.PI / 2 + 0.24, 0, sorte(i) * 6, 'YXZ'); c.position.y += 0.0165; } else c.rotation.y = i;
      c.visible = false;
      this.cialde.push(c);
      this.gruppo.add(c);
    }
  }
  quanti = -1;
  conta(n: number) {
    if (n === this.quanti) return false;
    this.quanti = n;
    this.bicchieri.forEach((b, i) => { b.visible = i < n; });
    this.cialde.forEach((c, i) => { c.visible = i < n; });
    return true;
  }
}

/** Gocce che si allargano una dentro l'altra: la stessa macchia serve sul banco e sulla carta. */
function chiazza(g: CanvasRenderingContext2D, gocce: [number, number, number][], k: number, riempi: (r: number) => string | CanvasGradient) {
  g.beginPath();
  for (const [i, [x, y, r]] of gocce.entries()) {
    const q = Math.min(1, Math.max(0, k * (gocce.length * 0.5 + 1) - i * 0.5)), s = r * q * (2 - q);
    if (s > 0.5) { g.moveTo(x + s, y); g.arc(x, y, s, 0, 7); }
  }
  g.fillStyle = riempi(1);
  g.fill();
}

/** Il caffè rovesciato: una pozza lucida dalla tazza verso gli appunti. */
export class Pozza {
  maglia: THREE.Mesh;
  k = 0;
  private g: CanvasRenderingContext2D; private t: THREE.CanvasTexture; private scritto = -1;
  private gocce: [number, number, number][] = [];
  constructor(luce: THREE.Vector3[]) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    this.g = c.getContext('2d')!; this.t = new THREE.CanvasTexture(c);
    this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: this.t, transparent: true, roughness: 0.07, envMapIntensity: 1.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    illumina(m, luce, false);
    this.maglia = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), m);
    this.maglia.rotation.x = -Math.PI / 2;
    this.maglia.position.set(-0.235, BANCO + 0.0006, 1.855);
    this.maglia.renderOrder = 1;
    this.maglia.visible = false;
    for (let i = 0; i < 13; i++) { const t = i / 12; this.gocce.push([120 + Math.sin(t * 4 + 0.6) * 22 + (sorte(i) - 0.5) * 34, 176 - t * 118 + (sorte(i + 5) - 0.5) * 20, 15 + sorte(i + 2) * 20 + Math.sin(t * Math.PI) * 10]); }
    for (let i = 0; i < 9; i++) this.gocce.push([40 + sorte(i + 60) * 180, 30 + sorte(i + 80) * 200, 1.5 + sorte(i + 70) * 4]);
  }
  /** `k`: 0 pulito, 1 tutto rovesciato; `resta`: quanto ne rimane mentre si asciuga. */
  mostra(k: number, resta = 1) {
    this.maglia.visible = k > 0.01 && resta > 0.01;
    (this.maglia.material as THREE.MeshStandardMaterial).opacity = resta;
    if (Math.abs(k - this.scritto) < 0.02 && k < 1) return;
    if (this.scritto === k) return;
    this.scritto = k; this.k = k;
    const g = this.g;
    g.clearRect(0, 0, 256, 256);
    g.save(); g.shadowColor = 'rgba(40,18,6,.55)'; g.shadowBlur = 5;
    chiazza(g, this.gocce, k, () => 'rgba(42,20,8,.93)');
    g.restore();
    this.t.needsUpdate = true;
  }
}

/** Il fazzoletto di carta con cui si asciuga: sta sotto la mano e la segue, piatto sul banco. */
export class Panno {
  maglia: THREE.Mesh;
  private d = new THREE.Vector3();
  constructor(luce: THREE.Vector3[]) {
    const g = new THREE.PlaneGeometry(0.155, 0.175, 22, 24), p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), bordo = Math.min(1, Math.hypot(x / 0.077, y / 0.087) ** 3), onda = Math.sin(x * 95 + y * 40) + Math.sin(y * 120 - x * 60 + 1) + Math.sin((x + y) * 170 + 2) * 0.6;
      p.setXYZ(i, x * (1 - bordo * 0.06 * onda), y * (1 - bordo * 0.05 * Math.sin(x * 130)), 0.0045 + onda * 0.0011 + bordo * (0.004 + onda * 0.0028));
    }
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.95, envMapIntensity: 0.4, side: THREE.DoubleSide });
    illumina(m, luce, false);
    this.maglia = new THREE.Mesh(g, m);
    this.maglia.rotation.order = 'YXZ'; this.maglia.rotation.x = -Math.PI / 2;
    this.maglia.visible = false;
  }
  mostra(si: number, mano: THREE.Matrix4, avanti: THREE.Vector3) {
    this.maglia.visible = si > 0;
    if (!si) return;
    this.maglia.position.setFromMatrixPosition(mano).add(this.d.copy(avanti).setY(0).setLength(0.115));
    this.maglia.position.y = Math.max(BANCO + 0.0008, this.maglia.position.y - 0.047);
    this.maglia.rotation.y = Math.atan2(-avanti.x, -avanti.z);
  }
}

/** Blocco degli appunti: una riga per telefonata, con la penna di chi gioca. Il caffè ci lascia l'alone. */
export class Appunti {
  maglia: THREE.Mesh;
  private g: CanvasRenderingContext2D; private t: THREE.CanvasTexture;
  private righe: string[] = []; private macchia = false; private fatte = 0; private chiave = '';
  constructor(luce: THREE.Vector3[]) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 716;
    this.g = c.getContext('2d')!; this.t = new THREE.CanvasTexture(c);
    this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map: this.t, roughness: 0.85, envMapIntensity: 0.2 });
    m.color.setScalar(1.75); // le sonde stanno sopra il banco: qui sotto il faretto arriva più luce
    illumina(m, luce, false);
    // segue la piega del foglio modellato (`carta` in blender/postazione.py), appena sopra
    const f = new THREE.PlaneGeometry(0.150, 0.2098, 12, 12), p = f.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.002 * ((p.getX(i) / 0.150 + 0.5) ** 2 + (p.getY(i) / 0.2098 + 0.5) ** 3));
    f.computeVertexNormals();
    this.maglia = new THREE.Mesh(f, m);
    this.maglia.rotation.set(-Math.PI / 2, 0, THREE.MathUtils.degToRad(-13));
    this.maglia.position.set(-0.235, 0.7493, 1.720);
    this.scrivi([], false);
  }
  /** `quanto`: parte già scritta dell'ultima riga, 0-1. */
  scrivi(righe: string[], macchia: boolean, quanto = 1) {
    const chiave = righe.join('|') + macchia + quanto.toFixed(2);
    if (chiave === this.chiave) return;
    this.chiave = chiave; this.righe = righe; this.macchia = macchia; this.fatte = quanto;
    const g = this.g, W = 512, H = 716;
    g.fillStyle = '#e9e5da'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(70,110,150,.28)';
    for (let y = 96; y < H; y += 40) g.fillRect(0, y, W, 1.6);
    g.fillStyle = 'rgba(190,60,60,.35)'; g.fillRect(58, 0, 1.6, H);
    g.fillStyle = '#2a3446'; g.textBaseline = 'alphabetic';
    g.font = '600 38px Caveat, "Segoe Print", "Bradley Hand", cursive'; g.fillText('Stanotte', 72, 62);
    const mostra = righe.slice(-15);
    mostra.forEach((r, i) => {
      const ultima = i === mostra.length - 1, y = 90 + i * 40, s = righe.length - mostra.length + i;
      g.save();
      g.translate(70 + sorte(s) * 6, y); g.rotate((sorte(s + 1) - 0.5) * 0.02);
      g.font = '500 33px Caveat, "Segoe Print", "Bradley Hand", cursive'; g.fillStyle = '#1c3f86';
      g.fillText(ultima ? r.slice(0, Math.ceil(r.length * quanto)) : r, 0, 0, W - 86);
      g.restore();
    });
    if (macchia) {
      const gocce: [number, number, number][] = [[210, 690, 120], [300, 610, 92], [170, 560, 70], [330, 705, 110], [250, 500, 46], [90, 650, 60]];
      g.save(); g.globalCompositeOperation = 'multiply';
      chiazza(g, gocce, 1, () => 'rgba(150,100,56,.62)');
      g.lineWidth = 7; g.strokeStyle = 'rgba(110,62,26,.5)';
      g.restore();
      g.save(); g.globalCompositeOperation = 'multiply'; g.beginPath(); g.lineWidth = 5; g.strokeStyle = 'rgba(120,72,34,.55)'; g.arc(392, 130, 62, 0.4, 6.0); g.stroke(); g.restore(); // il segno del fondo della tazza
    }
    this.t.needsUpdate = true;
  }
  ridisegna() { this.chiave = ''; this.scrivi(this.righe, this.macchia, this.fatte); }
}
