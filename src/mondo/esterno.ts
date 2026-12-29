import * as THREE from 'three';

/** Rettangolo su cui è resa la vista del paese (blender/paese.py): largo, alto, distanza dagli occhi. */
const W = 100, H = 33, DIST = 33;

/** Oltre le finestre: un paese di notte sotto la pioggia che schiarisce verso l'alba. Sui vetri gocce che piegano la luce e il riflesso della sala. */
export class Esterno {
  gruppo = new THREE.Group();
  vetro: THREE.ShaderMaterial;
  private cielo: THREE.MeshBasicMaterial;
  private alba = { value: 0 };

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
      s.uniforms.alba = this.alba;
      s.fragmentShader = 'uniform sampler2D giorno; uniform float alba;\n' + s.fragmentShader.replace('#include <map_fragment>',
        'diffuseColor *= mix( texture2D( map, vMapUv ), texture2D( giorno, vMapUv ), alba );');
    };
    const c = new THREE.Mesh(new THREE.PlaneGeometry(W, H), paese);
    c.position.set(occhi[0] - DIST, occhi[1], occhi[2]);
    c.rotation.y = Math.PI / 2;
    c.renderOrder = 1;
    this.gruppo.add(sky, c);

    const v = (a: number[]) => new THREE.Vector3().fromArray(a);
    this.vetro = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { t: { value: 0 }, alba: this.alba, notte: { value: notte }, giorno: { value: giorno }, sala: { value: sala }, forza: { value: forzaSala }, occhi: { value: v(occhi) }, mi: { value: v(stanza.min) }, ma: { value: v(stanza.max) } },
      vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix*vec4(position,1.0); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
      fragmentShader: /* glsl */ `uniform float t, alba, forza; uniform sampler2D notte, giorno, sala; uniform vec3 occhi, mi, ma; varying vec3 w;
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
          return mix(mix(vec3(0.008, 0.011, 0.020), vec3(0.55, 0.50, 0.50), alba), c.rgb, c.a * step(u.y, 1.0)); }
        void main(){
          vec3 d = normalize(w - cameraPosition), n = vec3(1.0, 0.0, 0.0);
          vec2 p = w.zy;
          vec3 a = gocce(p + 3.7, 62.0, 0.42, 0.0), b = gocce(p, 25.0, 0.34, 0.0), c = gocce(p + 9.1, 13.0, 0.20, 0.55);
          vec3 g = c.z > 0.4 ? c : b.z > 0.3 ? b : a * 0.8;
          vec3 col = vec3(0.0); float al = 0.05;
          if (g.z > 0.02) { col = fuori(normalize(d + vec3(0.0, g.y * 0.34, g.x * 0.34))) * (0.75 + 0.5 * max(0.0, g.y)) * 1.15; al = 0.92 * clamp(g.z, 0.0, 1.0); col *= al; }
          else col = mix(vec3(0.010, 0.011, 0.014), vec3(0.05), alba) * 0.6; // velo di vapore
          // la sala riflessa nel vetro
          vec3 r = reflect(d, n), pm = clamp(w, mi + 0.01, ma - 0.01), q = max((ma - pm) / r, (mi - pm) / r);
          r = normalize(pm + r * min(min(q.x, q.y), q.z) - occhi);
          vec2 e = vec2(atan(r.z, r.x) * 0.15915494 + 0.5, asin(clamp(r.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          float fr = 0.055 + 0.75 * pow(1.0 - abs(d.x), 5.0);
          col += texture2D(sala, e).rgb * forza * fr * (1.0 - 0.6 * g.z) * 1.6;
          gl_FragColor = vec4(col, al);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  /** ora in ore dall'inizio turno (0 = 22:00, 8 = 06:00) */
  aggiorna(t: number, ore: number) {
    const a = THREE.MathUtils.smoothstep(ore, 6.6, 8.1);
    this.vetro.uniforms.t.value = t % 1000;
    this.alba.value = a;
    this.cielo.color.setRGB(0.012 + a * 0.75, 0.016 + a * 0.66, 0.030 + a * 0.62);
  }
}
