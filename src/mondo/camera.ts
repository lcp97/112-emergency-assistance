import * as THREE from 'three';

/**
 * Telecamera della prima persona. È separata dal protagonista (vedi persona.ts): segue un punto "occhi",
 * così in futuro basterà un'altra modalità per passare alla terza persona.
 */
export type Vista = 'libera' | 'schermo' | 'terza';

export class Regia {
  camera = new THREE.PerspectiveCamera(60, 1, 0.03, 120);
  vista: Vista = 'libera';
  imb = 0; // imbardata, 0 = verso il videowall
  bec = -0.1;
  private vi = 0;
  private vb = 0;
  private mi = 0; // valori mostrati, smussati
  private mb = -0.1;
  private occhi: THREE.Vector3;
  private da = { p: new THREE.Vector3(), q: new THREE.Quaternion(), f: 60 };
  private a = { p: new THREE.Vector3(), q: new THREE.Quaternion(), f: 60 };
  private k = 1;
  private durata = 0.6;
  private fine: (() => void) | null = null;
  trascina = false;
  private dolce = false;
  sensibilita = 1;
  movimentoRidotto = false;

  constructor(occhi: THREE.Vector3) { this.occhi = occhi; this.applica(0); }

  /** Gira lo sguardo verso un punto, con calma. */
  verso(c: THREE.Vector3) {
    const d = c.clone().sub(this.occhi);
    this.imb = Math.atan2(-d.x, -d.z);
    this.bec = Math.atan2(d.y, Math.hypot(d.x, d.z)) + 0.08;
    this.vi = this.vb = 0;
    this.limita();
    this.dolce = !this.movimentoRidotto;
  }

  ruota(dx: number, dy: number) {
    this.dolce = false;
    if (this.vista !== 'libera') return;
    const s = 0.0032 * this.sensibilita * (this.camera.fov / 60);
    this.imb += dx * s;
    this.bec += dy * s;
    this.vi = dx * s;
    this.vb = dy * s;
    this.limita();
  }

  private limita() {
    this.imb = THREE.MathUtils.clamp(this.imb, -2.5, 2.5);
    this.bec = THREE.MathUtils.clamp(this.bec, -1.0, 0.85);
  }

  /** Campo visivo: su schermi stretti si allarga in verticale per non perdere la scrivania. */
  private fovLibero() {
    const a = this.camera.aspect;
    if (a >= 1.5) return 56;
    const h = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(56) / 2) * 1.5);
    return Math.min(84, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.min(h, 1.15) / 2) / a)));
  }

  ridimensiona(w: number, h: number) {
    this.camera.aspect = w / h;
    if (this.vista === 'libera') this.camera.fov = this.fovLibero();
    this.camera.updateProjectionMatrix();
  }

  private posa(p: THREE.Vector3, q: THREE.Quaternion) {
    p.copy(this.occhi);
    // la testa ruota attorno al collo: piccolo spostamento naturale
    p.x += -Math.sin(this.mi) * 0.07;
    p.z += (1 - Math.cos(this.mi)) * 0.05;
    q.setFromEuler(new THREE.Euler(this.mb, this.mi, 0, 'YXZ'));
  }

  private vai(dopo: (() => void) | null) {
    this.da.p.copy(this.camera.position);
    this.da.q.copy(this.camera.quaternion);
    this.da.f = this.camera.fov;
    this.k = 0;
    this.durata = this.movimentoRidotto ? 0.01 : 0.55;
    this.fine = dopo;
  }

  versoSchermo(c: THREE.Vector3, n: THREE.Vector3, w: number, h: number, dopo: () => void) {
    const f = 42, t = Math.tan(THREE.MathUtils.degToRad(f) / 2);
    const d = Math.max(h / t, w / (t * this.camera.aspect)) * 0.5 * 1.04;
    this.a.p.copy(c).addScaledVector(n, d);
    const m = new THREE.Matrix4().lookAt(this.a.p, c, new THREE.Vector3(0, 1, 0));
    this.a.q.setFromRotationMatrix(m);
    this.a.f = f;
    this.vista = 'schermo';
    this.vai(dopo);
  }

  torna() {
    if (this.vista === 'libera') return;
    this.vista = 'libera';
    this.vai(null);
  }

  terza(protagonista: THREE.Vector3) {
    if (this.vista === 'terza') { this.torna(); return; }
    this.vista = 'terza';
    this.a.p.set(protagonista.x + 1.5, 1.95, protagonista.z + 1.9);
    const m = new THREE.Matrix4().lookAt(this.a.p, new THREE.Vector3(protagonista.x, 1.05, protagonista.z - 0.5), new THREE.Vector3(0, 1, 0));
    this.a.q.setFromRotationMatrix(m);
    this.a.f = 52;
    this.vai(null);
  }

  get ferma() { return this.k >= 1 && !this.trascina && Math.abs(this.vi) + Math.abs(this.vb) < 1e-5 && Math.abs(this.imb - this.mi) + Math.abs(this.bec - this.mb) < 1e-5; }

  applica(dt: number) {
    if (!this.trascina) { // inerzia
      this.imb += this.vi; this.bec += this.vb;
      const s = Math.exp(-dt * 9);
      this.vi *= s; this.vb *= s;
      this.limita();
    } else { this.vi *= 0.6; this.vb *= 0.6; }
    const l = 1 - Math.exp(-dt * (this.dolce ? 5 : 22));
    if (this.dolce && Math.abs(this.imb - this.mi) + Math.abs(this.bec - this.mb) < 0.01) this.dolce = false;
    this.mi += (this.imb - this.mi) * l;
    this.mb += (this.bec - this.mb) * l;
    if (this.vista === 'libera') { this.posa(this.a.p, this.a.q); this.a.f = this.fovLibero(); }
    if (this.k < 1) {
      this.k = Math.min(1, this.k + dt / this.durata);
      const e = this.k < 0.5 ? 4 * this.k ** 3 : 1 - (-2 * this.k + 2) ** 3 / 2;
      this.camera.position.lerpVectors(this.da.p, this.a.p, e);
      this.camera.quaternion.slerpQuaternions(this.da.q, this.a.q, e);
      this.camera.fov = THREE.MathUtils.lerp(this.da.f, this.a.f, e);
      this.camera.updateProjectionMatrix();
      if (this.k >= 1) { const f = this.fine; this.fine = null; f?.(); }
    } else {
      this.camera.position.copy(this.a.p);
      this.camera.quaternion.copy(this.a.q);
      if (this.camera.fov !== this.a.f) { this.camera.fov = this.a.f; this.camera.updateProjectionMatrix(); }
    }
  }
}
