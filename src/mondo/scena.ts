import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GIORNO, Materiali, stanzaPerRiflessi, type Luci } from './materiali.ts';
import type { Gesti, Momento } from './gesti.ts';
import { Rgb } from './rgb.ts';
import { Esterno } from './esterno.ts';
import type { Meteo } from '../gioco/notti.ts';
import { componiSala } from './sala.ts';
import { Regia } from './camera.ts';
import { fasciaTazza, paginaCalendario } from './vela.ts';
import { Colleghi } from './colleghi.ts';
import { LAYER_PROTAGONISTA, Protagonista } from './persona.ts';

/** Superfici che fanno luce: colore e intensità. */
const LUMI: Record<string, [number, number]> = { Plafoniere: [0xffc890, 5], Gola: [0xffa75c, 2.6], LuceCorridoio: [0xffe9cc, 2.4], LuceCaffe: [0xffb878, 4], LuceBagno: [0xeef7ff, 3] };

export type Qualita = 'alta' | 'leggera';
export const NOMI_SCHERMI = ['scheda', 'mappa', 'protocolli', 'portatile', 'videowall', 'centralino', 'telefono'] as const;
export type NomeSchermo = (typeof NOMI_SCHERMI)[number];
export type Bersaglio = { tipo: 'schermo'; nome: NomeSchermo } | { tipo: 'linea'; n: number } | { tipo: 'tasto'; nome: string }
  | { tipo: 'telefono' } | { tipo: 'lampada' } | { tipo: 'cuffie' } | { tipo: 'tazza' } | { tipo: 'fischietto' } | { tipo: 'penna' } | { tipo: 'barca' } | { tipo: 'calendario' } | { tipo: 'pausa'; id: string };

const ALBA = 2.6;
/** Ultimo passaggio in alta qualità: grana leggera (toglie anche le bande nei toni scuri) e bordi appena più scuri. */
const PELLICOLA = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, sonno: { value: 0 }, passo: { value: new THREE.Vector2(1 / 1280, 1 / 720) } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float t; uniform float sonno; uniform vec2 passo; varying vec2 u;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main(){ vec3 c = texture2D(tDiffuse, u).rgb; vec2 d = u - 0.5;
      if (sonno > 0.01) { // occhi stanchi: ci si vede doppio, e i bordi vanno fuori fuoco per primi
        float r = sonno * (2.0 + 9.0 * smoothstep(0.02, 0.4, dot(d, d))), a = h(gl_FragCoord.xy) * 0.7; vec3 s = c * 1.5;
        for (int i = 0; i < 10; i++) { float g = a + float(i) * 2.39996, q = sqrt((float(i) + 0.5) / 10.0); s += texture2D(tDiffuse, u + passo * r * q * vec2(cos(g), sin(g))).rgb; }
        c = mix(s / 11.5, texture2D(tDiffuse, u + vec2(passo.x * sonno * 9.0, passo.y * sonno * 2.0)).rgb, 0.30 * sonno); }
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(vec3(l), c, 1.10); c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
      c *= 1.0 - 0.42 * smoothstep(0.18, 0.62, dot(d, d) * 1.25);
      c += (h(gl_FragCoord.xy + fract(t) * 917.0) - 0.5) * mix(0.022, 0.008, l); gl_FragColor = vec4(c, 1.0); }`,
};

export class Scena {
  renderer: THREE.WebGLRenderer;
  scena = new THREE.Scene();
  regia!: Regia;
  persona!: Protagonista;
  esterno!: Esterno;
  colleghi = new Colleghi();
  private rgb!: Rgb;
  schermi = new Map<NomeSchermo, THREE.CanvasTexture>();
  private nodi = new Map<string, THREE.Object3D>();
  private cliccabili: { o: THREE.Object3D; b: Bersaglio }[] = [];
  luci!: Luci;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private pellicola: ShaderPass | null = null;
  /** Vista che si annebbia per il sonno, 0-1. */
  private annebbia = 0; private sfoca = '';
  private lampada = new THREE.SpotLight(0xffc58a, 0, 2.6, 0.95, 0.75, 1.6);
  private spia = new THREE.PointLight(0xffa030, 0, 1.4, 1.8);
  private paralume: THREE.MeshStandardMaterial | null = null;
  private tasti = new Map<string, THREE.MeshStandardMaterial>();
  accesa = true;
  /** Come sta il protagonista: 1 = testa sul tavolo; 1 = gambe che ballano. */
  /** Mani e oggetti che si muovono (gesti.ts), e il momento della partita che raccontano. */
  gesti: Gesti | null = null;
  momento: Momento = { telefono: false, dorme: false, pausa: false, giorno: 0, caffe: 0, righe: [] };
  stanco = 0;
  /** Quanto si fatica a mettere a fuoco, 0-1: va e viene a ondate. */
  assonnato = 0;
  fretta = 0;
  perso = false;
  qualita: Qualita;
  private raggio = new THREE.Raycaster();
  private contenitore: HTMLElement;
  private ultimo = { w: 0, h: 0, r: 0 };
  scalaRis = 1;

  constructor(contenitore: HTMLElement, qualita: Qualita) {
    this.contenitore = contenitore;
    this.qualita = qualita;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = qualita === 'alta' ? 1.85 : 1.65;
    this.renderer.domElement.setAttribute('aria-label', 'Sala operativa');
    contenitore.appendChild(this.renderer.domElement);
    const c = this.renderer.domElement;
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.perso = true; document.body.classList.add('contesto-perso'); });
    c.addEventListener('webglcontextrestored', () => {
      this.perso = false;
      document.body.classList.remove('contesto-perso');
      this.renderer.shadowMap.needsUpdate = true;
      this.ultimo.w = 0;
      if (this.qualita === 'alta') { this.composer?.dispose(); this.composer = null; }
      this.ambiente();
    });
  }

  private panorama: THREE.Texture | null = null;
  private ambiente() {
    if (!this.panorama) return;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scena.environment = pm.fromEquirectangular(this.panorama).texture;
    this.scena.environmentIntensity = this.luci.scalaAmbiente;
    pm.dispose();
  }

  /** Caricamento con progresso reale, in byte. */
  async carica(tele: Record<NomeSchermo, HTMLCanvasElement>, progresso: (f: number) => void) {
    const pesi: Record<string, number> = { sala: import.meta.env.PROD ? 1.8e7 : 1.37e7, 'mondo/luce.webp': 1.2e6, 'mondo/ambiente.webp': 1.3e5, 'mondo/paese_notte.webp': 1e5, 'mondo/paese_alba.webp': 1e5, 'mondo/tex': 3.2e6, 'mondo/colleghi.glb': 6.7e6, 'mondo/mani.glb': 1.45e6, 'mondo/alba.webp': 1.5e5 };
    const fatti = new Map<string, number>();
    const totale = Object.values(pesi).reduce((a, b) => a + b, 0) + 1e6;
    const aggiorna = () => progresso(Math.min(0.99, [...fatti.values()].reduce((a, b) => a + b, 0) / totale));
    const scarica = async (url: string): Promise<ArrayBuffer> => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      if (!r.body) return r.arrayBuffer();
      const lettore = r.body.getReader(), pezzi: Uint8Array[] = [];
      let n = 0;
      for (;;) {
        const { done, value } = await lettore.read();
        if (done) break;
        pezzi.push(value);
        n += value.length;
        fatti.set(url, n);
        aggiorna();
      }
      const b = new Uint8Array(n);
      let o = 0;
      for (const p of pezzi) { b.set(p, o); o += p.length; }
      return b.buffer;
    };
    const texture = async (url: string) => {
      const blob = new Blob([await scarica(url)], { type: 'image/webp' });
      const u = URL.createObjectURL(blob);
      try {
        const img = new Image();
        img.src = u;
        await img.decode();
        const t = new THREE.Texture(img);
        t.needsUpdate = true;
        return t;
      } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); }
    };

    this.luci = JSON.parse(new TextDecoder().decode(await scarica('mondo/luci.json')));
    const aniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.qualita === 'alta' ? 8 : 4);
    const alta = this.qualita === 'alta';
    const [sala, luce, alba, pano, notte, giorno, gente, dita] = await Promise.all([import.meta.env.PROD ? componiSala((f) => scarica(`mondo/sala/${f}`)) : scarica('mondo/sala.glb'), texture(alta ? 'mondo/luce.webp' : 'mondo/luce_leggera.webp'), texture(alta ? 'mondo/alba.webp' : 'mondo/alba_leggera.webp'), texture('mondo/ambiente.webp'), texture('mondo/paese_notte.webp'), texture('mondo/paese_alba.webp'), scarica('mondo/colleghi.glb'), scarica('mondo/mani.glb')]);
    pano.colorSpace = THREE.SRGBColorSpace;
    for (const l of [luce, alba]) { l.channel = 1; l.flipY = false; l.generateMipmaps = false; l.minFilter = THREE.LinearFilter; }
    pano.mapping = THREE.EquirectangularReflectionMapping;
    this.panorama = pano;
    const { min, max } = this.luci.stanza;
    stanzaPerRiflessi(min, max, this.luci.occhi);
    this.esterno = new Esterno(notte, giorno, pano, this.luci.scalaAmbiente, this.luci.occhi, this.luci.stanza);
    this.esterno.meteo(this.tempo);
    const mat = new Materiali(this.luci, luce, alba, texture, aniso);
    await mat.prepara();
    this.ambiente();

    const gltf = await new GLTFLoader().parseAsync(sala, '');
    gltf.scene.updateMatrixWorld(true);
    this.rgb = new Rgb(this.luci, aniso);
    const spente = new THREE.MeshBasicMaterial({ color: 0x05070a });
    for (const [nome, t] of Object.entries(tele) as [NomeSchermo, HTMLCanvasElement][]) {
      const x = new THREE.CanvasTexture(t);
      x.colorSpace = THREE.SRGBColorSpace;
      x.anisotropy = aniso;
      x.flipY = false;
      this.schermi.set(nome, x);
    }
    const schermo = (nome: NomeSchermo, forza: number) => {
      const m = new THREE.MeshStandardMaterial({ color: 0x040506, roughness: 0.17, envMapIntensity: 0.85, emissive: 0xffffff, emissiveMap: this.schermi.get(nome)!, emissiveIntensity: forza });
      // Pannello opaco: lampada e spia si vedono appena, il testo resta leggibile.
      m.onBeforeCompile = (x) => { x.fragmentShader = x.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directSpecular = min( reflectedLight.directSpecular * 0.35, vec3( 0.02 ) );')
          .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          { // dentro il vetro: chi ci sta seduto davanti copre la sala, e all'alba arriva il chiarore delle finestre (parete x minima)
            vec3 pm = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition, nm = transformDirectionByInverseViewMatrix( normal, viewMatrix ), a = cameraPosition - pm, r = reflect( - normalize( a ), nm );
            vec3 w = a - r * dot( a, r ); float giu = w.y - 0.03;
            float testa = 1.0 - smoothstep( 0.80, 1.12, length( vec2( w.x / 0.088, giu / 0.128 ) ) ), busto = ( 1.0 - smoothstep( 0.17, 0.25, abs( w.x ) + max( 0.0, 0.26 - giu ) * 0.5 ) ) * smoothstep( 0.15, 0.24, giu );
            float io = max( testa, busto ) * smoothstep( 0.2, 0.6, dot( r, a ) );
            radiance = mix( radiance, vec3( 0.050, 0.058, 0.066 ) * ( 0.35 + testa ), io );
            radiance += luceGiorno * vec3( 0.21, 0.25, 0.30 ) * ( 0.10 + 0.9 * smoothstep( 0.1, 0.9, - r.x ) ) * ( 1.0 - 0.8 * io );
          }`)
          .replace('void main() {', 'uniform float luceGiorno;\nvoid main() {'); x.uniforms.luceGiorno = GIORNO; };
      m.customProgramCacheKey = () => 'schermo';
      return m;
    };
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // I nodi con più materiali diventano gruppi: il nome utile è quello del genitore.
      const nome = m.parent && m.parent !== gltf.scene && m.parent.name ? m.parent.name : m.name;
      const orig = m.material as THREE.MeshStandardMaterial;
      if (!this.nodi.has(nome)) this.nodi.set(nome, m.parent !== gltf.scene ? m.parent! : m);
      const [gioco, ruolo] = nome.split('_');
      if (ruolo === 'Schermo' || ruolo === 'Display') m.material = schermo(gioco as NomeSchermo, ruolo === 'Display' ? 0.5 : 0.62);
      else if (ruolo === 'Videowall') m.material = schermo('videowall', 0.62);
      else if (nome === 'SchermiAltri') m.material = schermo('mappa', 0.5);
      else if (ruolo === 'Vetri') { m.material = this.esterno.vetro; m.renderOrder = 3; }
      else if (ruolo in LUMI) m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(LUMI[ruolo][0]).multiplyScalar(LUMI[ruolo][1]) });
      else if (ruolo === 'Uscita') m.material = new THREE.MeshBasicMaterial({ map: mat.dai('carta', true).map, color: new THREE.Color(0xffffff).multiplyScalar(1.1) });
      else if (ruolo === 'Cristalli') { m.material = new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 0.06, transparent: true, opacity: 0.16, depthWrite: false }); m.renderOrder = 2; }
      else if (ruolo === 'Led') m.material = new THREE.MeshBasicMaterial({ color: 0x6fd6ff });
      else if (ruolo === 'Rgb') m.material = this.rgb.luce;
      else if (ruolo === 'Legende') { m.material = this.rgb.legende; m.renderOrder = 2; }
      else if (nome === 'lampada_Luce') { this.paralume = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc890, emissiveIntensity: 3 }); m.material = this.paralume; }
      else if (/^centralino_(Linea|Tasto)/.test(nome)) {
        const base = mat.dai('tinte', true), k = base.clone();
        k.onBeforeCompile = base.onBeforeCompile;
        k.customProgramCacheKey = base.customProgramCacheKey;
        k.emissiveMap = null; k.emissive.setHex(0);
        m.material = k;
        this.tasti.set(ruolo, k);
      } else if (ruolo === 'Bandiere' || ruolo === 'Pagina') {
        const base = mat.dai(orig.name, true, orig), k = base.clone(), t = new THREE.CanvasTexture(ruolo === 'Pagina' ? paginaCalendario() : fasciaTazza());
        k.onBeforeCompile = base.onBeforeCompile;
        k.customProgramCacheKey = () => base.customProgramCacheKey() + ruolo;
        t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = aniso;
        k.map = t; k.color.set(0xffffff);
        m.material = k;
      } else if (m.geometry.hasAttribute('color')) m.material = mat.dai(orig.name, true, orig);
      else if (m.geometry.hasAttribute('uv1')) m.material = mat.dai(orig.name, false);
      else m.material = spente;
      if (/^Fisso/.test(nome)) { m.receiveShadow = true; m.castShadow = nome === 'FissoV'; }
      if (nome.startsWith('tazza') || nome.startsWith('cuffie') || nome.startsWith('fischietto') || nome.startsWith('banco') || nome === 'telefono_Cornetta') { m.castShadow = true; m.receiveShadow = true; }
      m.matrixAutoUpdate = false;
      m.updateMatrix();
    });
    this.spezzaCuffie();
    this.scena.add(gltf.scene, this.esterno.gruppo, this.rgb.riflesso);
    for (const n of ['caffe_Getto', 'caffe_Liquido', 'bagno_Acqua']) { const o = this.nodi.get(n); if (o) { this.aCasa(o).v = false; o.visible = false; } } // compaiono solo quando servono
    this.etichette();
    this.bersagli();
    this.persona = new Protagonista(this.luci.sedia, this.luci.occhi);
    this.scena.add(this.persona.gruppo);
    this.regia = new Regia(this.persona.occhi);
    await this.colleghi.carica(gente, this.luci.postazioni, aniso);
    this.scena.add(this.colleghi.gruppo);
    if (this.gesti) { await this.gesti.carica(dita, aniso); this.scena.add(this.gesti.gruppo); }

    // Uniche luci in tempo reale: lampada da tavolo (ombra calcolata una volta) e bagliore del centralino.
    const lp = new THREE.Vector3();
    this.nodi.get('lampada_Luce')!.getWorldPosition(lp);
    const s = this.luci.scrivania;
    this.lampada.position.set(lp.x, 1.2, lp.z).add(new THREE.Vector3(-0.09, 0.0, 0.10));
    this.lampada.target.position.set(s[0] + 0.72, 0.74, s[2] + 0.06);
    this.lampada.castShadow = true;
    this.lampada.shadow.mapSize.setScalar(this.qualita === 'alta' ? 1024 : 512);
    this.lampada.shadow.camera.near = 0.08;
    this.lampada.shadow.camera.far = 2.4;
    this.lampada.shadow.bias = -0.0015;
    this.lampada.shadow.normalBias = 0.006;
    this.lampada.shadow.radius = 4;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.nodi.get('centralino_Linea2')!.getWorldPosition(this.spia.position);
    this.spia.position.y += 0.16;
    this.scena.add(this.lampada, this.lampada.target, this.spia);
    this.accendi(true);
    this.ridimensiona(true);
    await this.renderer.compileAsync(this.scena, this.regia.camera).catch(() => {});
    progresso(1);
  }

  /** Scritte sui tasti del centralino: un'unica texture, piccoli rettangoli appoggiati ai tasti. */
  private etichette() {
    for (const [k, testo] of [['Linea1', '1'], ['Linea2', '2'], ['Linea3', '3'], ['Linea4', '4'], ['TastoRispondi', 'RISPONDI'], ['TastoAttesa', 'ATTESA'],
      ['TastoTrasferisci', 'PASSA'], ['TastoChiudi', 'CHIUDI']] as const) {
      const n = this.nodi.get('centralino_' + k);
      if (!n) continue;
      const c = document.createElement('canvas');
      c.width = 256; c.height = 128;
      const g = c.getContext('2d')!;
      g.fillStyle = '#e8ecef';
      g.font = `bold ${testo.length > 1 ? 44 : 84}px "B612", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(testo, 128, 68);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.031), new THREE.MeshBasicMaterial({ map: t, transparent: true, color: 0x9a9a9a, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      const su = new THREE.Object3D();
      n.getWorldPosition(su.position);
      const rot = THREE.MathUtils.degToRad(this.luci.centralino.gradi), incl = this.luci.centralino.inclinazione;
      m.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2 + incl, rot, 0, 'YXZ'));
      m.position.copy(su.position).add(new THREE.Vector3(0, 0, 0.0030).applyQuaternion(m.quaternion));
      this.scena.add(m);
    }
  }

  private bersagli() {
    const box = new THREE.Box3(), dim = new THREE.Vector3(), cen = new THREE.Vector3();
    const agg = (nodo: string, b: Bersaglio, margine = 0.012) => {
      const n = this.nodi.get(nodo);
      if (!n) { console.warn('manca', nodo); return; }
      box.setFromObject(n);
      box.getSize(dim).addScalar(margine);
      box.getCenter(cen);
      const m = new THREE.Mesh(new THREE.BoxGeometry(dim.x, dim.y, dim.z));
      m.position.copy(cen);
      m.updateMatrixWorld();
      this.cliccabili.push({ o: m, b });
    };
    for (const s of ['scheda', 'mappa', 'protocolli', 'portatile'] as const) agg(s + '_Schermo', { tipo: 'schermo', nome: s });
    agg('sala_Videowall', { tipo: 'schermo', nome: 'videowall' });
    for (let i = 1; i <= 4; i++) agg('centralino_Linea' + i, { tipo: 'linea', n: i }, 0.004);
    for (const t of ['Rispondi', 'Attesa', 'Trasferisci', 'Chiudi']) agg('centralino_Tasto' + t, { tipo: 'tasto', nome: t }, 0.004);
    agg('telefono_Cornetta', { tipo: 'telefono' }, 0.05);
    agg('lampada_Luce', { tipo: 'lampada' }, 0.1);
    agg('cuffie_Cuffie', { tipo: 'cuffie' }, 0.01);
    agg('tazza_Tazza', { tipo: 'tazza' }, 0.02);
    agg('fischietto_Fischietto', { tipo: 'fischietto' }, 0.03);
    agg('banco_Penna', { tipo: 'penna' }, 0.03);
    agg('barca_Barca', { tipo: 'barca' }, 0.1);
    agg('calendario_Pagina', { tipo: 'calendario' }, 0.05);
    agg('caffe_Macchina', { tipo: 'pausa', id: 'caffe' }, 0.18);
    agg('bagno_Porta', { tipo: 'pausa', id: 'bagno' }, 0.05);
  }

  /** Cosa c'è sotto un punto dello schermo (coordinate CSS). */
  tocca(x: number, y: number): Bersaglio | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raggio.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.regia.camera);
    const colpi = this.raggio.intersectObjects(this.cliccabili.map((c) => c.o), false);
    return colpi.length ? this.cliccabili.find((c) => c.o === colpi[0].object)!.b : null;
  }

  /** Posizione sullo schermo di un oggetto interattivo: per le prove automatiche. */
  dove(prova: (b: Bersaglio) => boolean): [number, number] | null {
    const c = this.cliccabili.find((k) => prova(k.b));
    if (!c) return null;
    const v = c.o.position.clone().project(this.regia.camera), r = this.renderer.domElement.getBoundingClientRect();
    return v.z > 1 ? null : [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }

  /** Porta lo sguardo su un oggetto interattivo. */
  guarda(prova: (b: Bersaglio) => boolean) {
    const c = this.cliccabili.find((k) => prova(k.b));
    if (c) this.regia.verso(c.o.position);
  }

  zoom(nome: NomeSchermo, dopo: () => void) {
    const s = this.luci.schermi[nome === 'videowall' ? 'sala' : nome];
    if (!s) { dopo(); return; }
    this.regia.versoSchermo(new THREE.Vector3().fromArray(s.c), new THREE.Vector3().fromArray(s.n), s.w, s.h, dopo);
  }

  /** Il calendario si guarda da vicino: un tocco, o qualche secondo, e si torna seduti. */
  vicino = false;
  private ritorno: ReturnType<typeof setTimeout> | undefined;
  avvicina() {
    const n = this.nodi.get('calendario_Pagina');
    if (!n || this.regia.vista !== 'libera') return;
    const c = new THREE.Box3().setFromObject(n).getCenter(new THREE.Vector3());
    this.vicino = true;
    this.regia.versoSchermo(c, new THREE.Vector3(1, 0, 0), 0.42, 0.62, () => {});
    clearTimeout(this.ritorno);
    this.ritorno = setTimeout(() => this.lontano(), 9000);
  }
  lontano() { clearTimeout(this.ritorno); if (this.vicino) { this.vicino = false; this.regia.torna(); } }

  /** Che tempo fa oltre le finestre. */
  meteo(m: Meteo) { this.tempo = m; this.esterno?.meteo(m); }
  private tempo: Meteo = 'pioggia';
  /** Dopo un incidente: ti volti verso i colleghi, e loro verso di te. */
  scandalo() { this.colleghi.scandalo(); const c = this.colleghi.centro(); if (c) this.regia.verso(c); }

  // ---- pause: oggetti che si muovono e tornano al loro posto
  nodo(n: string) { return this.nodi.get(n) ?? null; }
  private case = new Map<THREE.Object3D, { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; v: boolean }>();
  private aCasa(o: THREE.Object3D) {
    let c = this.case.get(o);
    if (!c) this.case.set(o, c = { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible });
    return c;
  }
  casa(o: THREE.Object3D) { return this.aCasa(o).p; }
  casaGiro(o: THREE.Object3D) { return this.aCasa(o).q.clone(); }
  /** Applica `come` partendo sempre dalla posizione di riposo. */
  muovi(n: string, k: number, come: (o: THREE.Object3D, k: number) => void) {
    const o = this.nodi.get(n);
    if (!o) return;
    const c = this.aCasa(o);
    o.position.copy(c.p); o.quaternion.copy(c.q); o.scale.copy(c.s); o.visible = c.v;
    come(o, k);
    o.updateMatrix();
  }
  /** Sposta un oggetto di `D` (nel mondo) rispetto a dov'è di casa; `prima` lo ritocca sul posto. Con `null` torna a casa. */
  porta(n: string, D: THREE.Matrix4 | null, prima?: (o: THREE.Object3D) => void) {
    const o = this.nodi.get(n);
    if (!o) return;
    const c = this.aCasa(o);
    o.position.copy(c.p); o.quaternion.copy(c.q); o.scale.copy(c.s); o.visible = c.v;
    prima?.(o);
    o.updateMatrix();
    if (D) o.matrix.premultiply(D);
    o.matrixWorldNeedsUpdate = true;
  }
  rimetti() { for (const n of this.nodi.keys()) if (/^(caffe|bagno)/.test(n) && this.case.has(this.nodi.get(n)!)) this.muovi(n, 0, () => {}); }
  scatola(n: string) { const o = this.nodi.get(n); return o ? new THREE.Box3().setFromObject(o) : new THREE.Box3(new THREE.Vector3(), new THREE.Vector3()); }
  luogo(n: string) {
    const l = this.luci.luoghi?.[n], v = (a: number[]) => new THREE.Vector3().fromArray(a);
    return l ? { occhi: v(l.occhi), guarda: v(l.guarda), via: l.via.map(v) } : null;
  }
  get versoPorta() { return this.luci.versoPorta ?? 1; }
  /** 1 quando la telecamera è a un passo dall'oggetto, 0 da lontano. */
  vicinanza(n: string) { const o = this.nodi.get(n); if (!o) return 0; const c = this.aCasa(o).p, q = this.regia.camera.position; return 1 - THREE.MathUtils.smoothstep(Math.hypot(c.x - q.x, c.z - q.z), 1.0, 1.7); }

  accendi(si: boolean) {
    this.accesa = si;
    this.lampada.intensity = si ? 0.55 : 0;
    if (this.paralume) this.paralume.emissiveIntensity = si ? 3 : 0;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Il modello è un pezzo solo: qui si staccano il piedistallo, che resta sul banco, e il cavo, che si vede solo a cuffie appese. */
  private spezzaCuffie() {
    const n = this.nodi.get('cuffie_Cuffie'), v = new THREE.Vector3();
    n?.updateWorldMatrix(true, true);
    n?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry.index) return;
      const x = m.geometry.index, p = m.geometry.attributes.position, parti: [number[], number[], number[]] = [[], [], []];
      for (let i = 0; i < x.count; i += 3) {
        let gancio = true, cavo = true;
        for (let j = 0; j < 3; j++) {
          v.fromBufferAttribute(p, x.getX(i + j)).applyMatrix4(m.matrixWorld);
          if (!(v.y < 0.7535 || (v.y < 1.041 && Math.hypot(v.x + 2.1, v.z - 1.58) < 0.0075))) gancio = false;
          if (!(v.x > -2.027 && v.y < 0.931 && v.z < 1.552)) cavo = false;
        }
        (cavo ? parti[2] : gancio ? parti[1] : parti[0]).push(x.getX(i), x.getX(i + 1), x.getX(i + 2));
      }
      const pezzo = (q: number[]) => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(m.geometry.attributes)) g.setAttribute(k, a); g.setIndex(q); return g; };
      for (const [i, q] of [parti[1], parti[2]].entries()) {
        if (!q.length) continue;
        const f = new THREE.Mesh(pezzo(q), m.material); // fermi dove sono, qualunque cosa facciano le cuffie
        f.matrixAutoUpdate = false; f.matrix.copy(m.matrixWorld); f.castShadow = f.receiveShadow = true;
        this.scena.add(f);
        if (i === 1) this.cavoCuffie.push(f);
      }
      m.geometry = pezzo(parti[0]);
    });
  }
  cavoCuffie: THREE.Object3D[] = [];
  cuffieVisibili(si: boolean) { const n = this.nodi.get('cuffie_Cuffie'); if (n) n.visible = si; for (const f of this.cavoCuffie) f.visible = si; this.renderer.shadowMap.needsUpdate = true; }

  /** Spie delle linee: 'spenta' | 'squilla' | 'attiva' | 'attesa' | 'persa' */
  spie(stati: string[], t: number) {
    const lamp = Math.sin(t * 9) > 0, lento = Math.sin(t * 4) > 0;
    let squilla = false;
    stati.forEach((s, i) => {
      const m = this.tasti.get('Linea' + (i + 1));
      if (!m) return;
      const [col, f] = s === 'squilla' ? [0xff9a1f, lamp ? 1.1 : 0.12] : s === 'attiva' ? [0x35d07a, 0.8] : s === 'attesa' ? [0xffc23a, lento ? 0.9 : 0.15]
        : s === 'persa' ? [0xff4a3d, lento ? 1.1 : 0.35] : [0x000000, 0];
      m.emissive.setHex(col);
      m.emissiveIntensity = f;
      squilla ||= s === 'squilla';
    });
    this.spia.intensity = squilla && lamp ? 0.2 : 0;
  }

  async mostraTerza() {
    await this.persona.carica();
    this.regia.terza(this.persona.gruppo.position);
    this.regia.camera.layers[this.regia.vista === 'terza' ? 'enable' : 'disable'](LAYER_PROTAGONISTA);
  }

  impostaQualita(q: Qualita) {
    this.qualita = q;
    this.renderer.toneMappingExposure = q === 'alta' ? 1.85 : 1.65;
    this.composer?.dispose();
    this.composer = null;
    this.lampada.shadow.mapSize.setScalar(q === 'alta' ? 1024 : 512);
    this.lampada.shadow.map?.dispose();
    this.lampada.shadow.map = null;
    this.renderer.shadowMap.needsUpdate = true;
    this.ultimo.w = 0;
    this.ridimensiona(true);
  }

  ridimensiona(forza = false) {
    const w = Math.max(1, this.contenitore.clientWidth), h = Math.max(1, this.contenitore.clientHeight);
    // In alta un tetto ai pixel: gli schermi fitti ne chiederebbero quasi sei milioni, senza differenze visibili.
    const tetto = this.qualita === 'alta' ? Math.min(2, Math.sqrt(2.4e6 / (w * h))) : 1.5;
    const r = Math.min(window.devicePixelRatio || 1, tetto) * this.scalaRis;
    if (!forza && w === this.ultimo.w && h === this.ultimo.h && r === this.ultimo.r) return;
    this.ultimo = { w, h, r };
    this.renderer.setPixelRatio(r);
    this.renderer.setSize(w, h);
    this.regia?.ridimensiona(w, h);
    if (this.qualita === 'alta' && this.regia) {
      if (!this.composer) {
        const t = new THREE.WebGLRenderTarget(w * r, h * r, { type: THREE.HalfFloatType, samples: 4 });
        this.composer = new EffectComposer(this.renderer, t);
        this.composer.addPass(new RenderPass(this.scena, this.regia.camera));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.16, 0.5, 0.85);
        this.composer.addPass(this.bloom);
        this.composer.addPass(new OutputPass());
        this.pellicola = new ShaderPass(PELLICOLA);
        this.composer.addPass(this.pellicola);
      }
      this.composer.setPixelRatio(r);
      this.composer.setSize(w, h);
      this.bloom!.resolution.set(w / 2, h / 2);
    }
  }

  disegna(dt: number, t: number, ore: number) {
    if (this.perso) return;
    this.ridimensiona();
    this.regia.applica(dt);
    this.regia.corpo(this.stanco, this.fretta, t, dt);
    this.esterno.aggiorna(t, ore);
    GIORNO.value = this.momento.giorno = this.esterno.luce * ALBA; // il cielo calcolato in Blender è timido: chi ha passato la notte qui dentro lo vede così
    this.colleghi.giorno(GIORNO.value);
    if (this.gesti) { this.gesti.aggiorna(dt, this.momento); this.regia.sporge.copy(this.gesti.mani.sporge); }
    this.colleghi.aggiorna(dt, this.regia.camera.position);
    this.rgb.livello(!!this.composer);
    this.rgb.aggiorna(t);
    const onda = this.assonnato * (0.3 + 0.7 * Math.sin(t * 0.31) ** 2); this.annebbia += (onda - this.annebbia) * (1 - Math.exp(-dt * 1.6)); if (this.annebbia < 0.005) this.annebbia = 0;
    if (this.pellicola) { const u = this.pellicola.uniforms; u.t.value = t; u.sonno.value = this.annebbia; const k = this.renderer.getDrawingBufferSize(new THREE.Vector2()); u.passo.value.set(1 / (k.y * 1.6), 1 / k.y).multiplyScalar(k.y / 800); }
    if (!this.composer) { // sui telefoni basta la sfocatura del browser, a scatti di mezzo pixel
      const q = this.annebbia < 0.12 ? '' : `blur(${(Math.round(this.annebbia * 4) / 2).toFixed(1)}px)`;
      if (q !== this.sfoca) this.renderer.domElement.style.filter = this.sfoca = q;
    } else if (this.sfoca) this.renderer.domElement.style.filter = this.sfoca = '';
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scena, this.regia.camera);
  }
}
