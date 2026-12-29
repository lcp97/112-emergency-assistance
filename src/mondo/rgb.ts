import * as THREE from 'three';
import type { Luci } from './materiali.ts';

/**
 * Luci colorate del portatile da gioco: un arcobaleno che scorre lentamente, calcolato dalla posizione e uguale per tasti,
 * strisce e riflesso sul tavolo. Nessuna luce in tempo reale: il riflesso è un solo rettangolo additivo.
 * Con "riduci movimento" attivo nel sistema i colori restano fermi.
 */
const TINTA = `
uniform float tempo; uniform vec2 asse; uniform vec2 centro;
vec3 arcobaleno(vec2 xz) {
  float h = dot(xz - centro, asse) * 1.9 - tempo * 0.07;
  vec3 c = 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.333, 0.667)));
  return mix(c * c, c, 0.25);
}`;
const VERTICE = `varying vec2 vXZ; varying vec2 vUv2;
void main() { vec4 p = modelMatrix * vec4(position, 1.0); vXZ = p.xz; vUv2 = uv; gl_Position = projectionMatrix * viewMatrix * p; }`;
const FINE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

export class Rgb {
  private u: Record<string, THREE.IUniform>;
  private fermo = matchMedia('(prefers-reduced-motion: reduce)');
  private luci: Luci;
  private forza = { value: 0.42 };
  luce: THREE.ShaderMaterial;
  legende: THREE.ShaderMaterial;
  riflesso: THREE.Mesh;

  constructor(luci: Luci, aniso: number) {
    this.luci = luci;
    const a = THREE.MathUtils.degToRad(-luci.gradiPortatile), [x, y, z] = luci.portatile;
    this.u = { tempo: { value: 0 }, asse: { value: new THREE.Vector2(Math.cos(a), Math.sin(a)) }, centro: { value: new THREE.Vector2(x, z) } };
    this.luce = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERTICE,
      fragmentShader: `varying vec2 vXZ;${TINTA} void main() { gl_FragColor = vec4(arcobaleno(vXZ) * 1.15, 1.0);${FINE}` });
    this.legende = new THREE.ShaderMaterial({ uniforms: { ...this.u, tavola: { value: this.tavola(aniso) } }, vertexShader: VERTICE, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1,
      fragmentShader: `varying vec2 vXZ; varying vec2 vUv2; uniform sampler2D tavola;${TINTA} void main() { float k = texture2D(tavola, vUv2).a; if (k < 0.02) discard; gl_FragColor = vec4(mix(arcobaleno(vXZ), vec3(1.0), 0.35) * 1.5, k);${FINE}` });
    // Riflesso: sfuma con la distanza dalla scocca e si ferma al bordo del piano.
    const s = luci.scrivania;
    const m = new THREE.ShaderMaterial({ uniforms: { ...this.u, forza: this.forza, piano: { value: new THREE.Vector4(s[0] - 1.35, s[2] - 0.46, s[0] + 1.35, s[2] + 0.46) } },
      vertexShader: VERTICE, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false,
      fragmentShader: `varying vec2 vXZ; uniform vec4 piano; uniform float forza;${TINTA} void main() {
        if (vXZ.x < piano.x || vXZ.y < piano.y || vXZ.x > piano.z || vXZ.y > piano.w) discard;
        vec2 d = vXZ - centro, l = vec2(dot(d, asse), dot(d, vec2(-asse.y, asse.x)));
        float r = length(max(abs(l) - vec2(0.178, 0.130), 0.0));
        float k = exp(-r * 26.0) * smoothstep(0.17, 0.05, r);
        gl_FragColor = vec4(arcobaleno(vXZ) * vec3(0.62, 0.47, 0.36) * k * forza, 1.0);
        #include <colorspace_fragment>
      }` });
    this.riflesso = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.64).rotateX(-Math.PI / 2), m);
    this.riflesso.position.set(x, y + 0.0012, z);
    this.riflesso.rotation.y = -a;
    this.riflesso.renderOrder = 1;
  }

  /** Scritte dei tasti, una casella ciascuna, nell'ordine deciso dallo script di Blender. */
  private tavola(aniso: number) {
    const n = this.luci.celle, q = 64, c = document.createElement('canvas');
    c.width = c.height = n * q;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    this.luci.legende.forEach((t, i) => {
      const x = (i % n + 0.5) * q, y = (n - 1 - Math.floor(i / n) + 0.5) * q;
      g.font = `bold ${t.length > 4 ? 17 : t.length > 2 ? 24 : t.length > 1 ? 34 : 46}px "B612", sans-serif`;
      g.fillText(t, x, y + 2, q - 4);
    });
    const t = new THREE.CanvasTexture(c);
    t.flipY = false;
    t.anisotropy = aniso;
    return t;
  }

  /** Senza composer la somma avviene su colori già codificati per lo schermo: serve molta meno luce. */
  livello(alta: boolean) { this.forza.value = alta ? 0.42 : 0.055; }

  aggiorna(t: number) { this.u.tempo.value = this.fermo.matches ? 0 : t; }
}
