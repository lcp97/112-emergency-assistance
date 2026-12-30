import * as THREE from 'three';
import type { Meteo } from '../gioco/notti.ts';

/** Rettangolo su cui è resa la vista del paese (blender/paese.py): largo, alto, distanza dagli occhi. */
const W = 100, H = 33, DIST = 33;

const caso = (x: number) => { const s = Math.sin(x * 12.9898) * 43758.5453; return s - Math.floor(s); };
/** Nebbia, neve, botti e luna disegnati davanti al paese. */
const CIELO = /* glsl */ `uniform sampler2D giorno; uniform float alba, tt; uniform vec4 aria;
float caso(float x){ return fract(sin(x * 12.9898) * 43758.5453); }
float caso2(vec2 a){ vec3 q = fract(vec3(a.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soffio(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(caso2(i), caso2(i + vec2(1, 0)), f.x), mix(caso2(i + vec2(0, 1)), caso2(i + vec2(1, 1)), f.x), f.y); }
vec4 tempo(vec4 c, vec2 u){
  vec2 p = vec2(u.x * ${(W / H).toFixed(3)}, u.y);
  if (aria.w > 0.5) { // luna piena
    float d = length(p - vec2(${((W / H) * 0.5).toFixed(3)} + 0.40, 0.60)), L = smoothstep(0.023, 0.0218, d); vec2 q = p * 95.0;
    vec3 m = vec3(1.0, 0.95, 0.84) * (0.78 + 0.22 * smoothstep(0.3, 0.7, soffio(q))) * 1.5; float al = 0.20 * exp(-d * 16.0) + 0.5 * exp(-d * 60.0);
    c.rgb = mix(mix(c.rgb, vec3(0.75, 0.8, 0.95), al * (1.0 - alba)), m, L * (1.0 - c.a) ); c.a = max(c.a, max(L, al) * (1.0 - 0.8 * alba)); }
  if (aria.z > 0.0) for (int i = 0; i < 4; i++) { // fuochi d'artificio
    float k = float(i), dur = 2.6 + k * 0.83, x = (tt + k * 1.37) / dur, n = floor(x), e = fract(x) * dur;
    if (caso(n * 1.31 + k * 7.7) >= aria.z) continue;
    vec2 o = vec2(${((W / H) * 0.5).toFixed(3)} + (caso(n * 2.1 + k) - 0.5) * 1.1, 0.555 + 0.075 * caso(n * 5.3 + k)), s = p - o; float R = 0.03 + 0.035 * caso(n * 3.7 + k), a = e - 0.5;
    vec3 tinta = 0.5 + 0.5 * cos(6.283 * (caso(n * 9.1 + k) + vec3(0.0, 0.33, 0.67)));
    if (a < 0.0) { float y = o.y - 0.13 * (-a / 0.5); float f = smoothstep(0.004, 0.0, abs(p.x - o.x)) * smoothstep(0.02, 0.0, abs(p.y - y)); c.rgb = mix(c.rgb, vec3(1.6, 1.2, 0.7), f); c.a = max(c.a, f); continue; }
    float g = R * (1.0 - exp(-a * 3.4)); s.y += a * a * 0.02; float r = length(s), an = atan(s.y, s.x) / 6.283 * 26.0, raggio = floor(an), dv = abs(fract(an) - 0.5) * 6.283 / 26.0 * max(r, 0.01), lun = 0.72 + 0.28 * caso(raggio + n);
    float f = smoothstep(0.0036, 0.0008, dv) * smoothstep(g * lun + 0.003, g * lun, r) * smoothstep(g * lun * 0.35, g * lun, r) * exp(-a * 1.7) * 2.6 + exp(-r * 34.0) * exp(-a * 5.0) * 0.8;
    c.rgb = c.rgb * c.a + (tinta * 0.85 + 0.3) * f * 1.6; c.a = clamp(c.a + f, 0.0, 1.0); c.rgb /= max(c.a, 0.02); }
  if (aria.x > 0.0) { // nebbia: resta solo l'alone dei lampioni
    vec3 al = c.rgb * c.a; float b = soffio(p * vec2(3.0, 7.0) + vec2(tt * 0.03, 0.0)) * 0.5 + soffio(p * vec2(7.0, 15.0) - vec2(tt * 0.05, 0.0)) * 0.3;
    vec3 grigio = mix(vec3(0.050, 0.050, 0.052), vec3(0.55, 0.55, 0.56), alba) * (0.7 + 0.6 * b) + al * 0.16; float q = aria.x * (0.93 + 0.07 * b);
    c.rgb = mix(al, grigio, q); c.a = mix(c.a, 1.0, q); }
  if (aria.y > 0.0) { float f = 0.0; // neve su quattro distanze
    for (int i = 0; i < 4; i++) { float k = float(i), z = 26.0 + k * 17.0; vec2 q = p * z; q.y += tt * (3.4 - k * 0.35); q.x += sin(tt * (0.5 + k * 0.13) + floor(q.y) * 1.3) * 0.35 + tt * 0.35; vec2 i2 = floor(q); vec2 w = fract(q) - 0.5 - (vec2(caso2(i2), caso2(i2 + 9.1)) - 0.5) * 0.6;
      f += smoothstep(0.17, 0.05, length(w)) * step(0.52, caso2(i2 + 3.3 + k)) * (0.9 - k * 0.17); }
    f = min(f, 1.0) * 0.75; c.rgb = mix(c.rgb, mix(vec3(0.55, 0.58, 0.64), vec3(0.95), alba), f); c.a = max(c.a, f); }
  return c; }
`;

/** Oltre le finestre: un paese di notte sotto la pioggia che schiarisce verso l'alba. Sui vetri gocce che piegano la luce e il riflesso della sala. */
export class Esterno {
  gruppo = new THREE.Group();
  vetro: THREE.ShaderMaterial;
  private cielo: THREE.MeshBasicMaterial;
  private alba = { value: 0 };
  private t = { value: 0 };
  /** x nebbia, y neve, z botti, w luna */
  private aria = { value: new THREE.Vector4() };
  private acqua = { value: 1 };
  private tipo: Meteo = 'pioggia';
  private lanci = [-1, -1, -1, -1];
  /** Un fuoco d'artificio si apre: `vicino` 0-1. */
  scoppio: (vicino: number) => void = () => {};

  constructor(notte: THREE.Texture, giorno: THREE.Texture, sala: THREE.Texture, forzaSala: number, occhi: number[], stanza: { min: number[]; max: number[] }) {
    for (const t of [notte, giorno]) { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    const cx = document.createElement('canvas');
    cx.width = 4; cx.height = 256;
    const g = cx.getContext('2d')!;
    const l = g.createLinearGradient(0, 0, 0, 256);
    l.addColorStop(0, '#5a6b86'); l.addColorStop(0.42, '#8e8f9c'); l.addColorStop(0.62, '#d8a988'); l.addColorStop(0.75, '#ffd2a0'); l.addColorStop(1, '#ffd2a0');
    g.fillStyle = l; g.fillRect(0, 0, 4, 256);
    const tc = new THREE.CanvasTexture(cx);
    tc.colorSpace = THREE.SRGBColorSpace;
    this.cielo = new THREE.MeshBasicMaterial({ map: tc, fog: false });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(140, 46), this.cielo);
    sky.position.set(occhi[0] - DIST - 4, 11, occhi[2]);
    sky.rotation.y = Math.PI / 2;
    const paese = new THREE.MeshBasicMaterial({ map: notte, transparent: true });
    paese.onBeforeCompile = (s) => {
      s.uniforms.giorno = { value: giorno };
      s.uniforms.alba = this.alba; s.uniforms.tt = this.t; s.uniforms.aria = this.aria;
      s.fragmentShader = CIELO + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= mix( texture2D( map, vMapUv ), texture2D( giorno, vMapUv ), alba ); diffuseColor = tempo( diffuseColor, vMapUv );');
    };
    const c = new THREE.Mesh(new THREE.PlaneGeometry(W, H), paese);
    c.position.set(occhi[0] - DIST, occhi[1], occhi[2]);
    c.rotation.y = Math.PI / 2;
    c.renderOrder = 1;
    this.gruppo.add(sky, c);

    const v = (a: number[]) => new THREE.Vector3().fromArray(a);
    this.vetro = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { t: this.t, acqua: this.acqua, aria: this.aria, alba: this.alba, notte: { value: notte }, giorno: { value: giorno }, sala: { value: sala }, forza: { value: forzaSala }, occhi: { value: v(occhi) }, mi: { value: v(stanza.min) }, ma: { value: v(stanza.max) } },
      vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix*vec4(position,1.0); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
      fragmentShader: /* glsl */ `uniform float t, alba, forza, acqua; uniform vec4 aria; uniform sampler2D notte, giorno, sala; uniform vec3 occhi, mi, ma; varying vec3 w;
        float h(vec2 a){ vec3 q = fract(vec3(a.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        // una griglia di gocce: xy = quanto piegano la luce, z = copertura
        vec3 gocce(vec2 u, float densita, float soglia, float corsa){
          u *= vec2(densita, densita * 0.62); float col = floor(u.x), r = h(vec2(col, 3.0 + densita));
          float s = t * corsa * (0.35 + r) + r * 31.0; u.y += s + corsa * 0.35 * sin(s * 1.7);
          vec2 c = floor(u), f = fract(u) - 0.5; float k = h(c + densita);
          if (k > soglia) return vec3(0.0);
          float k2 = h(c + 7.7); f -= (vec2(k2, h(c + 2.3)) - 0.5) * 0.45; f.y /= 1.0 + 0.5 * step(0.001, corsa);
          float R = 0.12 + 0.22 * k2, d = length(f * vec2(1.0, 0.78)); vec3 g = vec3(f / R, 1.0) * smoothstep(R, R * 0.72, d);
          if (corsa > 0.0) { float scia = smoothstep(R * 0.55, 0.0, abs(f.x)) * step(0.0, f.y) * smoothstep(0.6, 0.0, f.y); g += vec3(f.x / R * 0.4, 0.0, 0.35) * scia * (1.0 - g.z); }
          return g; }
        vec3 fuori(vec3 d){ // dove finisce un raggio che esce dalla finestra
          vec3 p = w + d * ((occhi.x - ${DIST.toFixed(1)} - w.x) / min(d.x, -0.02)); vec2 u = vec2(0.5 - (p.z - occhi.z) / ${W.toFixed(1)}, 0.5 + (p.y - occhi.y) / ${H.toFixed(1)});
          vec4 c = mix(texture2D(notte, clamp(u, 0.002, 0.998)), texture2D(giorno, clamp(u, 0.002, 0.998)), alba);
          return mix(mix(mix(vec3(0.008, 0.011, 0.020), vec3(0.55, 0.50, 0.50), alba), c.rgb, c.a * step(u.y, 1.0)), mix(vec3(0.045, 0.048, 0.052), vec3(0.5), alba), aria.x * 0.9); }
        void main(){
          vec3 d = normalize(w - cameraPosition), n = vec3(1.0, 0.0, 0.0);
          vec2 p = w.zy;
          vec3 a = gocce(p + 3.7, 85.0, 0.20 * max(acqua, 0.6 * aria.x), 0.0), b = gocce(p, 38.0, 0.13 * acqua, 0.0), c = gocce(p + 9.1, 21.0, 0.10 * acqua, 0.75);
          vec3 g = c.z > 0.4 ? c : b.z > 0.3 ? b : a * 0.8;
          vec3 col = vec3(0.0); float al = 0.04;
          if (g.z > 0.02) { col = fuori(normalize(d + vec3(0.0, g.y * 0.34, g.x * 0.34))) * (0.75 + 0.5 * max(0.0, g.y)) * 1.15; al = 0.92 * clamp(g.z, 0.0, 1.0); col *= al; }
          else col = mix(vec3(0.004, 0.005, 0.007), vec3(0.03), alba) * 0.6; // velo di vapore
          // la sala riflessa nel vetro
          vec3 r = reflect(d, n), pm = clamp(w, mi + 0.01, ma - 0.01), q = max((ma - pm) / r, (mi - pm) / r);
          r = normalize(pm + r * min(min(q.x, q.y), q.z) - occhi);
          vec2 e = vec2(atan(r.z, r.x) * 0.15915494 + 0.5, asin(clamp(r.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          float fr = 0.035 + 0.7 * pow(1.0 - abs(d.x), 5.0);
          col += texture2D(sala, e).rgb * forza * fr * (1.0 - 0.6 * g.z) * 0.9;
          gl_FragColor = vec4(col, al);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  meteo(m: Meteo) {
    this.tipo = m;
    this.acqua.value = m === 'pioggia' ? 1 : m === 'neve' ? 0.12 : 0;
    this.aria.value.set(m === 'nebbia' ? 1 : m === 'neve' ? 0.28 : 0, m === 'neve' ? 1 : 0, 0, m === 'luna' ? 1 : 0);
  }

  /** Quanto è giorno fuori, 0-1. */
  get luce() { return this.alba.value; }
  /** ora in ore dall'inizio turno (0 = 22:00, 8 = 06:00) */
  aggiorna(t: number, ore: number) {
    const a = THREE.MathUtils.smoothstep(ore, 6.6, 8.1);
    this.t.value = t % 1000;
    if (this.tipo === 'botti') { // a mezzanotte il finimondo, poi sempre meno
      const q = ore > 1.97 && ore < 2.5 ? 1 : ore > 1.2 && ore < 4 ? 0.3 : ore < 5.5 ? 0.08 : 0;
      this.aria.value.z = q;
      for (let i = 0; i < 4; i++) { // gli stessi conti del disegno, per far partire il suono
        const d = 2.6 + i * 0.83, n = Math.floor((this.t.value + i * 1.37) / d);
        if (n === this.lanci[i]) continue;
        this.lanci[i] = n;
        if (q > 0 && caso(n * 1.31 + i * 7.7) < q) { const v = caso(n * 3.7 + i); setTimeout(() => this.scoppio(v), 500 + v * 500); }
      }
    }
    this.alba.value = a;
    this.cielo.color.setRGB(0.012 + a * 0.75, 0.016 + a * 0.66, 0.030 + a * 0.62);
  }
}
