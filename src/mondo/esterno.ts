import * as THREE from 'three';
import type { Meteo } from '../gioco/notti.ts';

/** Rettangolo su cui è resa la vista del paese (blender/paese.py): largo, alto, distanza dagli occhi. */
const W = 100, H = 33, DIST = 33;

const caso = (x: number) => { const s = Math.sin(x * 12.9898) * 43758.5453; return s - Math.floor(s); };
/** Nuvole, stelle, luna, lampi, botti, nebbia, pioggia e neve disegnati sul paese. `aloni` è il chiarore sfocato di lampioni e finestre: illumina le gocce, i fiocchi e la nebbia. */
const CIELO = /* glsl */ `uniform sampler2D giorno, aloni; uniform float alba, tt, acqua, lampo; uniform vec2 colpo; uniform vec4 aria;
float caso(float x){ return fract(sin(x * 12.9898) * 43758.5453); }
float caso2(vec2 a){ vec3 q = fract(vec3(a.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soffio(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(caso2(i), caso2(i + vec2(1, 0)), f.x), mix(caso2(i + vec2(0, 1)), caso2(i + vec2(1, 1)), f.x), f.y); }
// una fila di gocce che cadono: larghezza e lunghezza della cella, velocità
float scrosci(vec2 p, float fx, float fy, float v, float k){
  p.x += p.y * 0.055; float x = p.x * fx, col = floor(x), r = caso2(vec2(col, k)), y = p.y * fy + tt * v * fy * (0.85 + 0.3 * r) + r * 17.0, f = fract(y);
  return step(0.45, caso2(vec2(col + 0.5, floor(y) + k))) * smoothstep(0.16, 0.0, abs(fract(x) - 0.5 - (r - 0.5) * 0.6)) * smoothstep(0.0, 0.25, f) * smoothstep(1.0, 0.3, f); }
vec4 tempo(vec4 c, vec2 u){
  vec2 p = vec2(u.x * ${(W / H).toFixed(3)}, u.y); vec3 chiaro = texture2D(aloni, u).rgb; chiaro *= chiaro * mix(1.0, 0.25, alba);
  vec4 su = vec4(0.0); float cielo = 1.0 - c.a, sereno = max(aria.w, aria.z > 0.0 ? 1.0 : 0.0);
  // nuvole basse: di notte le accende il paese da sotto, all'alba il sole
  float n = soffio(p * vec2(2.2, 7.0) + vec2(tt * 0.006, 0.0)) * 0.55 + soffio(p * vec2(5.1, 15.0) + vec2(tt * 0.011, 3.0)) * 0.3 + soffio(p * vec2(13.0, 34.0) + vec2(tt * 0.017, 9.0)) * 0.15;
  float coperto = smoothstep(mix(0.30, 0.56, sereno), mix(0.75, 0.86, sereno), n) * mix(0.9, 0.55, sereno), basso = smoothstep(0.95, 0.45, u.y);
  vec3 nube = mix(vec3(0.014, 0.015, 0.021) + vec3(0.024, 0.016, 0.010) * basso * basso, mix(vec3(0.50, 0.49, 0.55), vec3(0.98, 0.72, 0.56), basso * (0.35 + 0.65 * smoothstep(0.75, 0.35, n))), alba);
  nube += vec3(0.50, 0.56, 0.78) * lampo * (0.18 + 0.9 * exp(-3.5 * length((p - colpo) * vec2(1.0, 1.6)))) * (0.5 + n);
  if (sereno > 0.0) { // stelle: poche, con il paese acceso
    vec2 q = p * 46.0, i2 = floor(q); float r = caso2(i2), d = length(fract(q) - 0.5 - (vec2(caso2(i2 + 4.1), caso2(i2 + 8.3)) - 0.5) * 0.7);
    float st = step(0.90, r) * smoothstep(0.075, 0.0, d) * (0.25 + 0.75 * caso2(i2 + 1.7)) * (0.8 + 0.2 * sin(tt * (2.0 + r * 5.0) + r * 40.0)) * (1.0 - alba) * smoothstep(0.42, 0.75, u.y) * (1.0 - coperto);
    su = mix(su, vec4(0.80, 0.86, 1.0, 1.0), st); }
  if (aria.w > 0.5) { // luna piena
    vec2 o = p - vec2(${((W / H) * 0.5).toFixed(3)} + 0.40, 0.60); float d = length(o), L = smoothstep(0.0158, 0.0150, d); vec2 q = o * 120.0;
    float mari = smoothstep(0.42, 0.66, soffio(q + 7.0) * 0.65 + soffio(q * 2.3) * 0.35); vec3 m = mix(vec3(0.98, 0.94, 0.84), vec3(0.50, 0.50, 0.50), mari * 0.75) * (1.0 - 0.25 * smoothstep(0.008, 0.0155, d));
    float al = 0.17 * exp(-d * 13.0) + 0.42 * exp(-d * 55.0);
    su = mix(mix(su, vec4(0.70, 0.77, 0.95, 1.0), al * (1.0 - alba)), vec4(m, 1.0), L * (1.0 - 0.8 * alba)); coperto *= mix(1.0, 0.6, L); c.rgb += vec3(0.010, 0.014, 0.024) * (1.0 - alba); }
  su = mix(su, vec4(nube, 1.0), coperto);
  c.rgb += vec3(0.10, 0.12, 0.17) * lampo;
  c = vec4(c.rgb * c.a + su.rgb * cielo, c.a + su.a * cielo); c.rgb /= max(c.a, 0.02); // dietro le case, il cielo
  if (aria.z > 0.0) for (int i = 0; i < 4; i++) { // fuochi d'artificio
    float k = float(i), dur = 2.6 + k * 0.83, x = (tt + k * 1.37) / dur, n = floor(x), e = fract(x) * dur;
    if (caso(n * 1.31 + k * 7.7) >= aria.z) continue;
    vec2 o = vec2(${((W / H) * 0.5).toFixed(3)} + (caso(n * 2.1 + k) - 0.5) * 1.1, 0.555 + 0.075 * caso(n * 5.3 + k)), s = p - o; float R = 0.03 + 0.035 * caso(n * 3.7 + k), a = e - 0.5;
    vec3 tinta = 0.5 + 0.5 * cos(6.283 * (caso(n * 9.1 + k) + vec3(0.0, 0.33, 0.67)));
    if (a < 0.0) { float y = o.y - 0.13 * (-a / 0.5); float f = smoothstep(0.004, 0.0, abs(p.x - o.x)) * smoothstep(0.02, 0.0, abs(p.y - y)); c.rgb = mix(c.rgb, vec3(1.6, 1.2, 0.7), f); c.a = max(c.a, f); continue; }
    float g = R * (1.0 - exp(-a * 3.4)); s.y += a * a * 0.02; float r = length(s), an = atan(s.y, s.x) / 6.283 * 26.0, raggio = floor(an), dv = abs(fract(an) - 0.5) * 6.283 / 26.0 * max(r, 0.01), lun = 0.72 + 0.28 * caso(raggio + n);
    float f = smoothstep(0.0036, 0.0008, dv) * smoothstep(g * lun + 0.003, g * lun, r) * smoothstep(g * lun * 0.35, g * lun, r) * exp(-a * 1.7) * 2.6 + exp(-r * 34.0) * exp(-a * 5.0) * 0.8;
    f += 0.05 * exp(-r * 7.0) * exp(-a * 3.0); // il bagliore sulle nuvole di fumo
    c.rgb = c.rgb * c.a + (tinta * 0.85 + 0.3) * f * 1.6; c.a = clamp(c.a + f, 0.0, 1.0); c.rgb /= max(c.a, 0.02); }
  if (aria.x > 0.0) { // nebbia: resta solo l'alone dei lampioni
    vec3 al = c.rgb * c.a; float b = soffio(p * vec2(3.0, 7.0) + vec2(tt * 0.03, 0.0)) * 0.5 + soffio(p * vec2(7.0, 15.0) - vec2(tt * 0.05, 0.0)) * 0.3 + soffio(p * vec2(1.3, 2.4) + vec2(tt * 0.018, 5.0)) * 0.3;
    float fitta = aria.x * mix(0.97, 0.80, smoothstep(0.50, 0.10, u.y)) * (0.92 + 0.10 * b); // in basso, più vicino, si intravede qualcosa
    vec3 grigio = mix(vec3(0.040, 0.041, 0.045), vec3(0.55, 0.55, 0.56), alba) * (0.65 + 0.65 * b) + chiaro * (0.75 + 0.5 * b);
    c.rgb = mix(al, grigio, fitta); c.a = mix(c.a, 1.0, fitta); }
  if (acqua > 0.5) { // pioggia: si vede dove c'è luce dietro
    float f = scrosci(p, 46.0, 3.2, 1.5, 1.0) * 0.55 + scrosci(p, 88.0, 6.5, 0.95, 5.0) * 0.5 + scrosci(p, 170.0, 13.0, 0.62, 9.0) * 0.45;
    vec3 l = mix(vec3(0.020, 0.023, 0.030), vec3(0.42, 0.42, 0.46), alba) + chiaro * 1.1 + c.rgb * c.a * 0.5 + vec3(0.25, 0.28, 0.36) * lampo; f = min(f, 1.0) * mix(0.55, 0.35, alba);
    c = vec4(mix(c.rgb * c.a + chiaro * 0.22, l, f), mix(max(c.a, 0.05), 1.0, f)); c.rgb /= c.a; }
  if (aria.y > 0.0) { float f = 0.0, velo = 0.0; // neve: pochi fiocchi grandi e sfocati vicino, tanti minuti lontano
    for (int i = 0; i < 5; i++) { float k = float(i), z = 9.0 + k * k * 4.2 + k * 7.0; vec2 q = p * z; q.y += tt * (1.35 + k * 0.42); q.x += sin(tt * (0.35 + k * 0.09) + floor(q.y) * 1.3) * 0.28 + tt * (0.30 + 0.05 * k); vec2 i2 = floor(q); float r = caso2(i2 + 3.3 + k * 11.0);
      float R = (0.075 + 0.055 * caso2(i2 + 6.1)) * (1.0 - 0.06 * k), d = length(fract(q) - 0.5 - (vec2(caso2(i2), caso2(i2 + 9.1)) - 0.5) * 0.7); f += smoothstep(R, R * (0.15 + 0.12 * k), d) * step(0.50, r) * (0.34 + 0.10 * k); }
    velo = 0.10 + 0.10 * soffio(p * vec2(2.0, 5.0) + vec2(tt * 0.10, tt * 0.22));
    vec3 l = mix(vec3(0.115, 0.125, 0.155), vec3(0.92, 0.93, 0.97), alba) + chiaro * 1.5; f = min(f, 1.0);
    c = vec4(mix(mix(c.rgb * c.a, l * 0.55, velo), l, f), mix(mix(c.a, 1.0, velo), 1.0, f)); c.rgb /= max(c.a, 0.02); }
  return c; }
`;

/** Chiarore sfocato di tutto quello che è acceso nel paese: piccolo, si calcola una volta al caricamento. */
function aloni(img: CanvasImageSource) {
  const w = 384, h = 127, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), n = w * h, fuori = new Float32Array(n * 3);
  let a = new Float32Array(n * 3), b = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = d.data[i * 4] / 255, v = d.data[i * 4 + 1] / 255, z = d.data[i * 4 + 2] / 255, o = d.data[i * 4 + 3] / 255, k = Math.max(0, Math.max(r, v, z) - 0.38) * o * 2.2; a[i * 3] = r * k; a[i * 3 + 1] = v * k * 0.86; a[i * 3 + 2] = z * k * 0.68; }
  for (const [raggio, peso] of [[2, 0.9], [5, 1.6], [12, 3.0]]) { // tre aloni uno dentro l'altro
    for (const [passo, lungo, altro] of [[3, w, h], [w * 3, h, w], [3, w, h], [w * 3, h, w]]) {
      const salto = passo === 3 ? w * 3 : 3;
      for (let r = 0; r < altro; r++) for (let k = 0; k < 3; k++) {
        let s = 0; const da = r * salto + k, leggi = (i: number) => a[da + Math.min(lungo - 1, Math.max(0, i)) * passo];
        for (let i = -raggio; i <= raggio; i++) s += leggi(i);
        for (let i = 0; i < lungo; i++) { b[da + i * passo] = s / (raggio * 2 + 1); s += leggi(i + raggio + 1) - leggi(i - raggio); }
      }
      [a, b] = [b, a];
    }
    for (let i = 0; i < n * 3; i++) fuori[i] += a[i] * peso;
  }
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) d.data[i * 4 + k] = 255 * Math.sqrt(Math.min(1, fuori[i * 3 + k])); d.data[i * 4 + 3] = 255; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}

/** Oltre le finestre: un paese di notte sotto la pioggia che schiarisce verso l'alba. Sui vetri gocce che piegano la luce e il riflesso della sala. */
export class Esterno {
  gruppo = new THREE.Group();
  vetro: THREE.ShaderMaterial;
  private cielo: THREE.MeshBasicMaterial;
  private paese: THREE.MeshBasicMaterial;
  private uNotte: { value: THREE.Texture }; private uGiorno: { value: THREE.Texture }; private uAloni: { value: THREE.Texture };
  /** Le viste del paese: quella di sempre e, se serve, quella sotto la neve. */
  private viste: { asciutto: THREE.Texture[]; neve?: THREE.Texture[] };
  private alba = { value: 0 };
  private t = { value: 0 };
  /** x nebbia, y neve, z botti, w luna */
  private aria = { value: new THREE.Vector4() };
  private acqua = { value: 1 };
  private lampo = { value: 0 }; private colpo = { value: new THREE.Vector2() };
  private prossimo = -1; private quando = -9; private forza = 0;
  /** Un lampo lontano: `vicino` 0-1. */
  tuono: (vicino: number) => void = () => {};
  /** Niente lampi per chi ha chiesto meno movimento. */
  lampi = true;
  private tipo: Meteo = 'pioggia';
  private lanci = [-1, -1, -1, -1];
  /** Un fuoco d'artificio si apre: `vicino` 0-1. */
  scoppio: (vicino: number) => void = () => {};

  constructor(notte: THREE.Texture, giorno: THREE.Texture, sala: THREE.Texture, forzaSala: number, occhi: number[], stanza: { min: number[]; max: number[] }) {
    this.viste = { asciutto: this.prepara(notte, giorno) };
    this.uNotte = { value: notte }; this.uGiorno = { value: giorno }; this.uAloni = { value: this.viste.asciutto[2] };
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
    const paese = this.paese = new THREE.MeshBasicMaterial({ map: notte, transparent: true });
    paese.onBeforeCompile = (s) => {
      s.uniforms.giorno = this.uGiorno;
      s.uniforms.alba = this.alba; s.uniforms.tt = this.t; s.uniforms.aria = this.aria; s.uniforms.acqua = this.acqua; s.uniforms.lampo = this.lampo; s.uniforms.colpo = this.colpo; s.uniforms.aloni = this.uAloni;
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
      uniforms: { t: this.t, acqua: this.acqua, lampo: this.lampo, aria: this.aria, alba: this.alba, notte: this.uNotte, giorno: this.uGiorno, sala: { value: sala }, forza: { value: forzaSala }, occhi: { value: v(occhi) }, mi: { value: v(stanza.min) }, ma: { value: v(stanza.max) } },
      vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix*vec4(position,1.0); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
      fragmentShader: /* glsl */ `uniform float t, alba, forza, acqua, lampo; uniform vec4 aria; uniform sampler2D notte, giorno, sala; uniform vec3 occhi, mi, ma; varying vec3 w;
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
          return mix(mix(mix(mix(vec3(0.026, 0.026, 0.031) * max(acqua, 0.4), vec3(0.095, 0.103, 0.128), aria.y) + vec3(0.34, 0.38, 0.52) * lampo, vec3(0.62, 0.58, 0.58), alba), c.rgb * 1.15 + lampo * 0.10, c.a * step(u.y, 1.0)), mix(vec3(0.045, 0.048, 0.052), vec3(0.5), alba), aria.x * 0.9); }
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

  private prepara(notte: THREE.Texture, giorno: THREE.Texture) {
    for (const t of [notte, giorno]) { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    return [notte, giorno, aloni(notte.image as CanvasImageSource)];
  }
  get manca() { return this.tipo === 'neve' && !this.viste.neve; }
  /** Il paese imbiancato arriva solo nelle notti di neve. */
  imbianca(notte: THREE.Texture, giorno: THREE.Texture) { this.viste.neve = this.prepara(notte, giorno); this.scegli(); }
  private scegli() {
    const [n, g, a] = (this.tipo === 'neve' && this.viste.neve) || this.viste.asciutto;
    this.uNotte.value = this.paese.map = n; this.uGiorno.value = g; this.uAloni.value = a;
  }

  meteo(m: Meteo) {
    this.tipo = m;
    this.scegli();
    this.acqua.value = m === 'pioggia' ? 1 : m === 'neve' ? 0.12 : 0;
    this.aria.value.set(m === 'nebbia' ? 1 : 0, m === 'neve' ? 1 : 0, 0, m === 'luna' ? 1 : 0);
  }

  /** Lampi dietro le nuvole, uno ogni minuto o due: due battiti deboli, mai uno sfarfallio. */
  private temporale(t: number, giorno: number) {
    if (this.tipo !== 'pioggia' || !this.lampi || giorno > 0.3) { this.lampo.value = 0; return; }
    if (this.prossimo < 0) this.prossimo = t + 25 + Math.random() * 40;
    else if (t > this.prossimo) {
      this.quando = t; this.prossimo = t + 55 + Math.random() * 90; this.forza = 0.35 + Math.random() * 0.65;
      this.colpo.value.set((W / H) * (0.25 + Math.random() * 0.5), 0.5 + Math.random() * 0.25);
      this.tuono(this.forza);
    }
    const e = t - this.quando, battito = (a: number, k: number) => (e > a ? Math.min(1, (e - a) * 14) * Math.exp(-(e - a) * k) : 0);
    this.lampo.value = e < 2.5 ? this.forza * Math.max(battito(0, 7) * 0.75, battito(0.42, 3.2)) : 0;
  }
  /** Quanto il lampo rischiara la sala. */
  get bagliore() { return this.lampo.value; }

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
    this.temporale(t, a);
    this.cielo.color.setRGB(0.012 + a * 0.75, 0.016 + a * 0.66, 0.030 + a * 0.62);
  }
}
