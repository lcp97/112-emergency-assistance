import * as THREE from 'three';

const RUMORE = /* glsl */ `float h(vec2 a){ vec3 q = fract(vec3(a.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soffio(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
`;
const SOMMA = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const FINE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/** Il vapore che sale da una tazza: un velo solo, sempre girato verso chi guarda, che si arriccia salendo. */
export class Vapore {
  maglia: THREE.Mesh;
  private u: { t: { value: number }; forza: { value: number }; seme: { value: number }; luce: { value: THREE.Color } };
  private k = 0;
  constructor(largo: number, alto: number, luce: THREE.Color, seme: number) {
    this.u = { t: { value: 0 }, forza: { value: 0 }, seme: { value: seme }, luce: { value: luce } };
    const m = new THREE.ShaderMaterial({ ...SOMMA, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'varying vec2 u; varying float lontano; void main(){ u = uv; vec3 c = modelMatrix[3].xyz, v = cameraPosition - c; lontano = smoothstep(0.20, 0.60, length(v)); v.y = 0.0; vec3 d = normalize(vec3(v.z, 0.0, -v.x)); gl_Position = projectionMatrix * viewMatrix * vec4(c + d * position.x + vec3(0.0, position.y, 0.0), 1.0); }',
      fragmentShader: RUMORE + `uniform float t, forza, seme; uniform vec3 luce; varying vec2 u; varying float lontano; // a un palmo dal naso non si vede più
        void main(){ float y = u.y, s = t * 0.42, x = (u.x - 0.5) * 2.0;
          x += ((soffio(vec2(y * 2.2 - s * 1.3, seme)) - 0.5) * 1.1 + (soffio(vec2(y * 5.0 - s * 2.1, seme + 7.0)) - 0.5) * 0.35) * y;
          float largo = mix(0.30, 0.62, y), d = smoothstep(largo, largo * 0.1, abs(x));
          float n = soffio(vec2(x * 1.9 + seme, y * 2.3 - s * 1.7)) * 0.6 + soffio(vec2(x * 4.3 - s * 0.3, y * 5.1 - s * 2.9 + seme)) * 0.4;
          d *= smoothstep(0.34, 0.78, n) * smoothstep(0.0, 0.14, y) * smoothstep(1.0, 0.25, y) * forza * lontano;
          gl_FragColor = vec4(luce * 4.0, 1.0);
          ${FINE}
          float a = d * 0.25;
          #ifdef TONE_MAPPING
          a *= 1.5; // senza effetti finali si mescola direttamente sullo schermo, dove i velami pesano meno
          #endif
          gl_FragColor = vec4(gl_FragColor.rgb * a, a); }` });
    this.maglia = new THREE.Mesh(new THREE.PlaneGeometry(largo, alto).translate(0, alto / 2, 0), m);
    this.maglia.renderOrder = 4; this.maglia.visible = false; this.maglia.frustumCulled = false;
  }
  /** `quanto`: 0 freddo, 1 appena versato. */
  aggiorna(dt: number, t: number, quanto: number, dove?: THREE.Vector3) {
    this.k += (quanto - this.k) * (1 - Math.exp(-dt * 1.8));
    this.maglia.visible = this.k > 0.02;
    if (!this.maglia.visible) return;
    if (dove) this.maglia.position.copy(dove);
    this.u.t.value = t % 1000; this.u.forza.value = this.k;
  }
}

/** Pulviscolo nella luce della lampada: pochi granelli che si vedono solo dentro il cono. Solo in alta qualità. */
export class Polvere {
  punti: THREE.Points;
  private u = { t: { value: 0 }, forza: { value: 0 }, alto: { value: 720 }, lampada: { value: new THREE.Vector3() } };
  constructor(lampada: THREE.Vector3, quanti = 70) {
    this.u.lampada.value.copy(lampada);
    const p = new Float32Array(quanti * 3), s = new Float32Array(quanti);
    for (let i = 0; i < quanti; i++) { p[i * 3] = Math.random(); p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = Math.random(); s[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('sorte', new THREE.BufferAttribute(s, 1));
    const m = new THREE.ShaderMaterial({ ...SOMMA, uniforms: this.u,
      vertexShader: `uniform float t, alto; uniform vec3 lampada; attribute float sorte; varying float l;
        void main(){ float f = sorte * 6.283; vec3 q = fract(position + vec3(t * 0.0023 * (sorte - 0.5), -t * 0.0036 * (0.4 + sorte), t * 0.0019 * (position.x - 0.5)));
          vec3 w = vec3(0.66, 0.20, 0.52) * (q - vec3(0.5, 1.0, 0.45)) + lampada + vec3(sin(t * 0.31 + f), sin(t * 0.23 + f * 2.0), cos(t * 0.27 + f)) * 0.006;
          float giu = lampada.y - w.y, r = length(w.xz - lampada.xz), cono = smoothstep(0.06 + giu * 1.5, giu * 0.7, r);
          l = cono * (0.35 + 0.65 * sorte) * smoothstep(0.0, 0.03, giu) * smoothstep(0.0, 0.06, q.y) * (0.65 + 0.35 * sin(t * (0.7 + sorte) + f * 3.0)) / (1.0 + giu * 14.0);
          vec4 v = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * v; float d = alto * projectionMatrix[1][1] * 0.0011 * (0.6 + 0.7 * sorte) / max(0.15, -v.z); l *= min(1.0, d * d / 1.7); gl_PointSize = max(1.3, d); }`,
      fragmentShader: `uniform float forza; varying float l; void main(){ float d = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * l * forza; gl_FragColor = vec4(vec3(1.0, 0.86, 0.68) * d, 0.0); ${FINE} }` });
    this.punti = new THREE.Points(g, m);
    this.punti.frustumCulled = false; this.punti.renderOrder = 4;
  }
  aggiorna(t: number, accesa: boolean, alto: number) {
    this.punti.visible = accesa;
    this.u.t.value = t % 5000; this.u.forza.value = 1.7; this.u.alto.value = alto;
  }
}
