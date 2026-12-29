import * as THREE from 'three';

/** Città notturna oltre le finestre: dipinta una volta su canvas, il cielo schiarisce verso l'alba. Pioggia sui vetri via shader. */
export class Esterno {
  gruppo = new THREE.Group();
  private cielo: THREE.MeshBasicMaterial;
  private citta: THREE.MeshBasicMaterial;
  vetro: THREE.ShaderMaterial;

  constructor() {
    const cx = document.createElement('canvas');
    cx.width = 4; cx.height = 256;
    const g = cx.getContext('2d')!;
    const l = g.createLinearGradient(0, 0, 0, 256);
    l.addColorStop(0, '#5a6b86'); l.addColorStop(0.55, '#8e8f9c'); l.addColorStop(0.8, '#d8a988'); l.addColorStop(1, '#ffd2a0');
    g.fillStyle = l; g.fillRect(0, 0, 4, 256);
    const tc = new THREE.CanvasTexture(cx);
    tc.colorSpace = THREE.SRGBColorSpace;
    this.cielo = new THREE.MeshBasicMaterial({ map: tc, color: 0x0c1220, fog: false });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(120, 40), this.cielo);
    sky.position.set(-42, 12, 0);
    sky.rotation.y = Math.PI / 2;
    const ts = new THREE.CanvasTexture(this.dipingi());
    ts.colorSpace = THREE.SRGBColorSpace;
    ts.anisotropy = 4;
    this.citta = new THREE.MeshBasicMaterial({ map: ts, transparent: true, color: 0xffffff });
    const c = new THREE.Mesh(new THREE.PlaneGeometry(90, 22.5), this.citta);
    c.position.set(-34, 3.2, 0);
    c.rotation.y = Math.PI / 2;
    c.renderOrder = 1;
    this.gruppo.add(sky, c);

    this.vetro = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, alba: { value: 0 } },
      vertexShader: 'varying vec2 p; varying vec3 w; void main(){ vec4 q = modelMatrix*vec4(position,1.0); w=q.xyz; p=q.zy; gl_Position=projectionMatrix*viewMatrix*q; }',
      fragmentShader: `uniform float t, alba; varying vec2 p; varying vec3 w;
        float h(vec2 a){ return fract(sin(dot(a, vec2(127.1,311.7)))*43758.5453); }
        float gocce(vec2 u, float s, float v){
          u*=s; float col=floor(u.x); float r=h(vec2(col,3.0)); u.y+=t*v*(0.4+r)+r*17.0; vec2 c=floor(vec2(u.x,u.y)); vec2 f=fract(vec2(u.x,u.y))-0.5;
          float k=h(c); f.x+= (k-0.5)*0.6; f.y*=0.55+0.5*k; float d=length(f); float on=step(0.72,k);
          float g=smoothstep(0.17,0.05,d)*on; float luce=smoothstep(0.0,0.14,f.y+0.05)*g; 
          float scia=on*smoothstep(0.05,0.0,abs(f.x))*smoothstep(0.0,0.5,f.y)*0.25; return luce*0.8+scia; }
        void main(){ float g=gocce(p,26.0,0.12)+gocce(p+3.7,44.0,0.0)*0.7+gocce(p*1.0+9.1,15.0,0.35)*0.6;
          vec3 c=mix(vec3(0.62,0.55,0.48),vec3(0.8,0.85,0.95),alba); gl_FragColor=vec4(c*g*0.42+vec3(0.010,0.013,0.018),clamp(g*0.5+0.10,0.0,0.75)); }`,
    });
  }

  private dipingi() {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 512;
    const g = c.getContext('2d')!;
    let s = 11;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // colline lontane
    g.fillStyle = '#070a12';
    g.beginPath(); g.moveTo(0, 512);
    for (let x = 0; x <= 2048; x += 16) g.lineTo(x, 190 + Math.sin(x / 210) * 34 + Math.sin(x / 67 + 1) * 12 + Math.sin(x / 31) * 4);
    g.lineTo(2048, 512); g.fill();
    for (let i = 0; i < 260; i++) { // luci sulle colline
      g.fillStyle = `rgba(255,${190 + r() * 50},${120 + r() * 80},${0.25 + r() * 0.5})`;
      g.fillRect(r() * 2048, 225 + r() * 70, 1.6, 1.6);
    }
    for (const [y0, hmin, hmax, tono] of [[330, 60, 130, 10], [400, 70, 170, 15], [512, 90, 230, 21]] as const) {
      let x = -10;
      while (x < 2048) {
        const w = 40 + r() * 85, h = hmin + r() * (hmax - hmin), y = y0 - h;
        const l = g.createLinearGradient(0, y, 0, y0 + 40);
        l.addColorStop(0, `rgb(${tono * 0.6},${tono * 0.72},${tono})`); l.addColorStop(1, `rgb(${tono * 1.7},${tono * 1.3},${tono * 1.1})`);
        g.fillStyle = l; g.fillRect(x, y, w, 520);
        const pw = 5 + r() * 2, ph = 7;
        for (let wy = y + 9; wy < y0 + 60; wy += 16) for (let wx = x + 6; wx < x + w - 8; wx += 13) {
          const k = r();
          if (k < 0.12) { g.fillStyle = k < 0.02 ? '#bcd3ee' : `rgba(255,${176 + r() * 50},${96 + r() * 60},${0.45 + r() * 0.5})`; g.fillRect(wx, wy, pw, ph); }
          else if (k < 0.7) { g.fillStyle = 'rgba(120,140,170,0.05)'; g.fillRect(wx, wy, pw, ph); }
        }
        if (r() < 0.12) { g.fillStyle = '#ff4030'; g.fillRect(x + w / 2, y - 12, 3, 3); g.fillStyle = '#10131c'; g.fillRect(x + w / 2 + 1, y - 10, 1, 10); }
        x += w + (r() < 0.25 ? 14 + r() * 24 : 1);
      }
    }
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 26; i++) { // aloni dei lampioni
      const x = i * 82 + r() * 40, y = 455 + r() * 40, q = g.createRadialGradient(x, y, 0, x, y, 46);
      q.addColorStop(0, 'rgba(255,170,90,0.75)'); q.addColorStop(0.12, 'rgba(255,150,70,0.25)'); q.addColorStop(1, 'rgba(255,140,60,0)');
      g.fillStyle = q; g.fillRect(x - 46, y - 46, 92, 92);
    }
    return c;
  }

  /** ora in ore dall'inizio turno (0 = 22:00, 8 = 06:00) */
  aggiorna(t: number, ore: number) {
    const a = THREE.MathUtils.smoothstep(ore, 6.6, 8.1);
    this.vetro.uniforms.t.value = t % 1000;
    this.vetro.uniforms.alba.value = a;
    this.cielo.color.setRGB(0.012 + a * 0.75, 0.018 + a * 0.66, 0.036 + a * 0.62);
    this.citta.color.setRGB(1 + a * 1.2, 1 + a * 1.1, 1 + a * 1.4);
  }
}
