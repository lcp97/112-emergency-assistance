import * as THREE from 'three';

/**
 * Telecamera della prima persona. È separata dal protagonista (vedi persona.ts): segue un punto "occhi",
 * così in futuro basterà un'altra modalità per passare alla terza persona.
 */
export type Vista = 'libera' | 'schermo' | 'terza' | 'cammino';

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
  private dolce = false; private calma = 5;
  /** Nel menu lo sguardo vaga piano per la sala. */
  deriva = false;
  private vaga = 0; private tVaga = 0;
  sensibilita = 1;
  movimentoRidotto = false;

  constructor(occhi: THREE.Vector3) { this.occhi = occhi; this.applica(0); }

  // ---- occhiate: lo sguardo accompagna un gesto e poi torna da solo dov'era
  private occh = { x: 0, y: 0, vx: 0, vy: 0, resta: 0 };
  /** Dà un'occhiata a un punto per `sec` secondi; `quanto` = parte dello scarto da coprire. Se il giocatore trascina, si annulla. */
  occhiata(c: THREE.Vector3, sec: number, quanto = 0.8) {
    if (this.vista !== 'libera' || this.movimentoRidotto || this.trascina) return;
    const d = c.clone().sub(this.occhi), i = Math.atan2(-d.x, -d.z), b = Math.atan2(d.y, Math.hypot(d.x, d.z)) + 0.10;
    this.occh.vx = THREE.MathUtils.clamp((i - this.imb) * quanto, -1.1, 1.1); this.occh.vy = THREE.MathUtils.clamp((b - this.bec) * quanto, -0.5, 0.3); this.occh.resta = sec;
  }
  /** Posizione della testa senza lo sporgersi del busto: da lì partono le spalle. */
  testa = new THREE.Vector3();
  /** Di quanto il corpo si sporge verso ciò che prende: la testa ne segue una parte. */
  sporge = new THREE.Vector3();
  get muove() { return this.k < 1; }

  /** Gira lo sguardo verso un punto, con calma (`calma` più basso, più piano). */
  verso(c: THREE.Vector3, calma = 5) {
    this.calma = calma;
    const d = c.clone().sub(this.occhi);
    this.imb = Math.atan2(-d.x, -d.z);
    this.bec = Math.atan2(d.y, Math.hypot(d.x, d.z)) + 0.08;
    this.vi = this.vb = 0;
    this.limita();
    this.dolce = !this.movimentoRidotto;
  }

  ruota(dx: number, dy: number) {
    this.dolce = false;
    this.occh.resta = 0;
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
    const v = this.vaga, t = this.tVaga, mi = this.mi + this.occh.x + v * 0.17 * Math.sin(t * 0.075), mb = this.mb + this.occh.y + v * 0.022 * Math.sin(t * 0.11 + 0.8);
    p.x += -Math.sin(mi) * 0.07;
    p.z += (1 - Math.cos(mi)) * 0.05;
    this.testa.copy(p);
    p.addScaledVector(this.sporge, 0.8);
    q.setFromEuler(new THREE.Euler(mb, mi, 0, 'YXZ'));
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
    this.via = null;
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

  private via: { c: THREE.CatmullRomCurve3; q0: THREE.Quaternion; q1: THREE.Quaternion; f0: number; f1: number; t: number; sec: number; passi: number; fine: () => void; passo?: () => void } | null = null;
  private cala = 0;
  /** Cammina da sola lungo `via` fino a `arrivo`, poi guarda `guarda`. */
  cammina(via: THREE.Vector3[], arrivo: THREE.Vector3, guarda: THREE.Vector3, fine: () => void, passo?: () => void, velocita = 1.9, stretto = true) {
    const c = new THREE.CatmullRomCurve3([this.camera.position.clone(), ...via, arrivo], false, 'centripetal');
    const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(arrivo, guarda, new THREE.Vector3(0, 1, 0)));
    this.via = { c, q0: this.camera.quaternion.clone(), q1, f0: this.camera.fov, f1: stretto ? Math.max(44, Math.min(this.fovLibero() * 0.8, 62)) : this.fovLibero(), t: 0, sec: this.movimentoRidotto ? 0.05 : Math.max(1.4, c.getLength() / velocita + 0.5), passi: 0, fine, passo };
    this.andata = via;
    this.vista = 'cammino';
    this.k = 1;
  }
  private inPiu = new THREE.Vector3();
  private andata: THREE.Vector3[] = [];
  /** Dal punto in cui si è fino alla sedia. */
  siediti(diCorsa: boolean, fine: () => void) {
    const io = this.camera.position, d = (p: THREE.Vector3) => p.distanceTo(this.occhi);
    this.imb = this.mi = 0; this.bec = this.mb = -0.1; this.vi = this.vb = 0;
    const via = this.andata.filter((p) => d(p) < d(io) - 0.4).reverse(), a = new THREE.Vector3(), q = new THREE.Quaternion();
    this.occh = { x: 0, y: 0, vx: 0, vy: 0, resta: 0 }; this.sporge.set(0, 0, 0);
    this.posa(a, q);
    this.cammina(via, a, a.clone().add(new THREE.Vector3(0, 0, -1).applyQuaternion(q)), () => { this.vista = 'libera'; fine(); }, undefined, diCorsa ? 3.6 : 2.2, false);
  }
  private procedi(dt: number) {
    const v = this.via!;
    v.t = Math.min(1, v.t + dt / v.sec);
    const e = v.t < 0.5 ? 2 * v.t * v.t : 1 - (-2 * v.t + 2) ** 2 / 2, p = this.camera.position, q = this.camera.quaternion;
    v.c.getPointAt(e, p);
    const l = v.c.getLength(), metri = e * l, vel = Math.min(1, Math.min(e, 1 - e) * l * 1.5);
    p.y += Math.abs(Math.sin((metri * Math.PI) / 0.72)) * 0.022 * vel;
    if (Math.floor(metri / 0.72) > v.passi && e < 0.98) { v.passi = Math.floor(metri / 0.72); v.passo?.(); }
    const avanti = v.c.getPointAt(Math.min(1, e + 0.9 / l)).sub(v.c.getPointAt(Math.max(0, Math.min(1, e + 0.9 / l) - 0.02)));
    avanti.y = -0.12 * Math.hypot(avanti.x, avanti.z);
    q.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), avanti, new THREE.Vector3(0, 1, 0)));
    const s = THREE.MathUtils.smoothstep;
    if (e < 0.4) q.copy(v.q0.clone().slerp(q, s(e, 0, 0.4)));
    if (e > 0.55) q.slerp(v.q1, s(e, 0.55, 1));
    this.camera.fov = THREE.MathUtils.lerp(v.f0, v.f1, e);
    this.camera.updateProjectionMatrix();
    if (v.t >= 1) { this.via = null; q.copy(v.q1); v.fine(); }
  }
  /** Testa che cade dal sonno (0-1) e gambe che non stanno ferme (0-1): solo in prima persona, da seduti. */
  corpo(sonno: number, fretta: number, t: number, dt: number) {
    this.cala += (sonno - this.cala) * (1 - Math.exp(-dt * (sonno > this.cala ? 1.6 : 7)));
    if (this.vista !== 'libera' || this.movimentoRidotto) return;
    if (this.cala > 0.001) { this.camera.rotateX(-this.cala * 0.42); this.camera.rotateZ(this.cala * 0.09); this.camera.position.y -= this.cala * 0.07; }
    if (fretta > 0) { this.camera.position.x += Math.sin(t * 13) * 0.0022 * fretta * Math.max(0, Math.sin(t * 0.9)); this.camera.position.y += Math.sin(t * 26) * 0.0012 * fretta * Math.max(0, Math.sin(t * 0.9)); }
  }

  get ferma() { return this.k >= 1 && !this.trascina && Math.abs(this.vi) + Math.abs(this.vb) < 1e-5 && Math.abs(this.imb - this.mi) + Math.abs(this.bec - this.mb) < 1e-5 && Math.abs(this.occh.x) + Math.abs(this.occh.y) < 1e-3; }

  applica(dt: number) {
    if (this.vista === 'cammino') {
      this.camera.position.sub(this.inPiu);
      if (this.via) this.procedi(dt);
      this.testa.copy(this.camera.position);
      this.camera.position.add(this.inPiu.copy(this.sporge).multiplyScalar(this.via ? 0 : 0.8));
      return;
    }
    this.inPiu.set(0, 0, 0);
    this.vaga += ((this.deriva && !this.movimentoRidotto ? 1 : 0) - this.vaga) * (1 - Math.exp(-dt * 1.4)); this.tVaga += dt;
    const oc = this.occh, w = 1 - Math.exp(-dt * (oc.resta > 0 ? 6.5 : 4));
    oc.resta -= dt;
    oc.x += ((oc.resta > 0 ? oc.vx : 0) - oc.x) * w; oc.y += ((oc.resta > 0 ? oc.vy : 0) - oc.y) * w;
    if (!this.trascina) { // inerzia
      this.imb += this.vi; this.bec += this.vb;
      const s = Math.exp(-dt * 9);
      this.vi *= s; this.vb *= s;
      this.limita();
    } else { this.vi *= 0.6; this.vb *= 0.6; }
    const l = 1 - Math.exp(-dt * (this.dolce ? this.calma : 22));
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
