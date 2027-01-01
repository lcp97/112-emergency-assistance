import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GIORNO, Materiali, mappe, stanzaPerRiflessi, type Luci } from './materiali.ts';
import type { Gesti, Momento } from './gesti.ts';
import { Rgb } from './rgb.ts';
import { Esterno } from './esterno.ts';
import type { Meteo } from '../gioco/notti.ts';
import { EDIZIONE, leggiModello, scaricaModello } from './modello.ts';
import { Regia } from './camera.ts';
import { fasciaTazza, paginaCalendario } from './vela.ts';
import { Colleghi } from './colleghi.ts';
import { Polvere, Vapore } from './particelle.ts';
import { LAYER_PROTAGONISTA, Protagonista } from './persona.ts';

/** Superfici che fanno luce: colore e intensità. */
const LUMI: Record<string, [number, number]> = { Plafoniere: [0xffc890, 5], Gola: [0xffa75c, 2.6], LuceCorridoio: [0xffe9cc, 2.4], LuceCaffe: [0xffb878, 4], LuceBagno: [0xeef7ff, 3] };

export type Qualita = 'alta' | 'leggera';
export const NOMI_SCHERMI = ['scheda', 'mappa', 'protocolli', 'portatile', 'videowall', 'centralino', 'telefono'] as const;
export type NomeSchermo = (typeof NOMI_SCHERMI)[number];
export type Bersaglio = { tipo: 'schermo'; nome: NomeSchermo } | { tipo: 'linea'; n: number } | { tipo: 'tasto'; nome: string }
  | { tipo: 'telefono' } | { tipo: 'lampada' } | { tipo: 'cuffie' } | { tipo: 'tazza' } | { tipo: 'fischietto' } | { tipo: 'penna' } | { tipo: 'barca' } | { tipo: 'calendario' } | { tipo: 'pausa'; id: string };

/** Quanto sono luminosi gli schermi: quelli a fondo bianco stanno bassi, di notte abbagliano. */
const FORZA: Record<string, number> = { scheda: 0.34, mappa: 0.34, portatile: 0.62, centralino: 0.5, telefono: 0.5 };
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
  private tasti = new Map<string, THREE.MeshBasicMaterial>();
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
    const pesi = { sala: 3.1e6, colleghi: 1.35e6, mani: 0.41e6, luci: this.qualita === 'alta' ? 0.93e6 : 0.28e6, cielo: 0.27e6, tex: 2.62e6 };
    const fatti = new Map<string, number>();
    const totale = Object.values(pesi).reduce((a, b) => a + b, 0) * 1.04; // il resto è la preparazione
    const aggiorna = () => progresso(Math.min(0.99, [...fatti.values()].reduce((a, b) => a + b, 0) / totale));
    // Col telefono in movimento un file ogni tanto si perde: due altri tentativi prima di arrendersi. Se il file non c'è, si dice subito.
    const scarica = async (url: string): Promise<ArrayBuffer> => {
      for (let volta = 1; ; volta++) {
        try { return await prendi(url); } catch (x) {
          if (volta > 2 || /: 4\d\d$/.test(String(x))) throw x;
          await new Promise((si) => setTimeout(si, 900 * volta));
        }
      }
    };
    const prendi = async (url: string): Promise<ArrayBuffer> => {
      const r = await fetch(url + EDIZIONE);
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
    const tessere = new Map(mappe().map((k) => `mondo/tex/${k}.webp`).map((u) => [u, texture(u)])); // partono subito, insieme al resto
    const [sala, luce, alba, pano, notte, giorno, gente, dita] = await Promise.all([
      scaricaModello('sala', scarica), texture(alta ? 'mondo/luce.webp' : 'mondo/luce_leggera.webp'), texture(alta ? 'mondo/alba.webp' : 'mondo/alba_leggera.webp'),
      texture('mondo/ambiente.webp'), texture('mondo/paese_notte.webp'), texture('mondo/paese_alba.webp'), scaricaModello('colleghi', scarica), scaricaModello('mani', scarica), ...tessere.values()]);
    pano.colorSpace = THREE.SRGBColorSpace;
    for (const l of [luce, alba]) { l.channel = 1; l.flipY = false; l.generateMipmaps = false; l.minFilter = THREE.LinearFilter; }
    pano.mapping = THREE.EquirectangularReflectionMapping;
    this.panorama = pano;
    const { min, max } = this.luci.stanza;
    stanzaPerRiflessi(min, max, this.luci.occhi);
    this.esterno = new Esterno(notte, giorno, pano, this.luci.scalaAmbiente, this.luci.occhi, this.luci.stanza);
    this.esterno.meteo(this.tempo);
    const mat = new Materiali(this.luci, luce, alba, (k) => tessere.get(k) ?? texture(k), aniso);
    await mat.prepara();
    this.ambiente();

    const gltf = await leggiModello(sala);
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
    const { gradi, inclinazione } = this.luci.centralino, fuori = new THREE.Vector3(0, Math.cos(inclinazione), Math.sin(inclinazione)).applyAxisAngle(new THREE.Vector3(0, 1, 0), gradi * Math.PI / 180);
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // I nodi con più materiali diventano gruppi: il nome utile è quello del genitore.
      const nome = m.parent && m.parent !== gltf.scene && m.parent.name ? m.parent.name : m.name;
      const orig = m.material as THREE.MeshStandardMaterial;
      if (!this.nodi.has(nome)) this.nodi.set(nome, m.parent !== gltf.scene ? m.parent! : m);
      const [gioco, ruolo] = nome.split('_');
      if (ruolo === 'Display' || gioco === 'centralino') m.position.addScaledVector(fuori, 0.0006); // il vetro è a tre decimi: con le misure arrotondate del modello sfarfalla
      if (ruolo === 'Schermo' || ruolo === 'Display') m.material = schermo(gioco as NomeSchermo, FORZA[gioco] ?? 0.5);
      else if (ruolo === 'Videowall') m.material = schermo('videowall', 0.62);
      else if (nome === 'SchermiAltri') m.material = schermo('mappa', FORZA.mappa);
      else if (/^TelefoniAltri/.test(nome)) m.material = schermo(nome.endsWith('2') ? 'telefono' : 'centralino', 0.3); // le linee sono le stesse per tutta la sala
      else if (ruolo === 'Vetri') { m.material = this.esterno.vetro; m.renderOrder = 3; }
      else if (ruolo in LUMI) m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(LUMI[ruolo][0]).multiplyScalar(LUMI[ruolo][1]) });
      else if (ruolo === 'Uscita') m.material = new THREE.MeshBasicMaterial({ map: mat.dai('carta', true).map, color: new THREE.Color(0xffffff).multiplyScalar(1.1) });
      else if (ruolo === 'Cristalli') { m.material = new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 0.06, transparent: true, opacity: 0.16, depthWrite: false }); m.renderOrder = 2; }
      else if (ruolo === 'Led') m.material = new THREE.MeshBasicMaterial({ color: 0x6fd6ff });
      else if (ruolo === 'Rgb') m.material = this.rgb.luce;
      else if (ruolo === 'Legende') { m.material = this.rgb.legende; m.renderOrder = 2; }
      else if (nome === 'lampada_Luce') { this.paralume = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc890, emissiveIntensity: 3 }); m.material = this.paralume; }
      else if (/^centralino_(Linea|Tasto)/.test(nome)) {
        const k = new THREE.MeshBasicMaterial({ color: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); // un velo di luce sopra lo schermo
        m.material = k; m.renderOrder = 2;
        this.tasti.set(ruolo, k);
      } else if (ruolo === 'Bandiere' || ruolo === 'Pagina' || ruolo === 'Foglio') {
        const base = mat.dai(orig.name, true, orig), k = base.clone(), t = ruolo === 'Foglio' ? this.schermi.get('protocolli')! : new THREE.CanvasTexture(ruolo === 'Pagina' ? paginaCalendario() : fasciaTazza());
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
    this.scena.add(gltf.scene, this.esterno.gruppo, this.rgb.riflesso);
    for (const [n, [a, b]] of Object.entries(this.luci.scatole ?? {})) { // cose ferme, fuse con la stanza: qui resta solo il loro ingombro
      const d = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)), o = new THREE.Mesh(new THREE.BoxGeometry(d.x, d.y, d.z));
      o.position.fromArray(a).addScaledVector(d, 0.5); o.updateMatrixWorld(); this.nodi.set(n, o);
    }
    for (const n of ['caffe_Getto', 'caffe_Liquido', 'bagno_Acqua']) { const o = this.nodi.get(n); if (o) { this.aCasa(o).v = false; o.visible = false; } } // compaiono solo quando servono
    if (this.luci.orologio) this.orologio();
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
    this.lampada.position.copy(lp).y += 0.03; // sotto la testa piatta, verso il banco
    this.lampada.target.position.set(lp.x + 0.03, 0.74, lp.z + 0.05);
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
    this.polvere = new Polvere(this.lampada.position);
    this.scena.add(this.polvere.punti, ...this.fumi.map((f) => f.maglia));
    this.accendi(true);
    this.ridimensiona(true);
    await this.renderer.compileAsync(this.scena, this.regia.camera).catch(() => {});
    progresso(1);
  }

  private polvere: Polvere | null = null;
  /** Vapore: dalla tazza sul banco a inizio turno, e dalla tazzina della macchinetta. */
  private fumi = [new Vapore(0.075, 0.17, new THREE.Color(0.30, 0.27, 0.24), 3.1), new Vapore(0.055, 0.12, new THREE.Color(0.22, 0.18, 0.14), 11.7)];
  private posto = new THREE.Vector3();
  private vapore(dt: number, t: number) {
    const l = this.nodi.get('caffe_Liquido');
    this.fumi[0].aggiorna(dt, t, this.gesti?.fumo(this.posto) ?? 0, this.posto);
    this.fumi[1].aggiorna(dt, t, l?.visible ? 1 : 0, l?.visible ? this.posto.copy(l.position) : undefined);
    this.polvere?.aggiorna(t, this.accesa && this.qualita === 'alta', this.ultimo.h * this.ultimo.r);
  }
  private lancette: THREE.Mesh[] = [];
  /** Le lancette dell'orologio a muro: segnano l'ora del turno, come gli schermi. */
  private orologio() {
    const nero = new THREE.MeshBasicMaterial({ color: 0x08090b });
    for (const [lungo, largo, z] of [[0.072, 0.010, 0.004], [0.112, 0.0065, 0.006]]) {
      const f = new THREE.Shape([[-largo / 2, -0.022], [largo / 2, -0.022], [largo * 0.32, lungo], [-largo * 0.32, lungo]].map(([x, y]) => new THREE.Vector2(x, y)));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(f), nero);
      m.rotation.order = 'YXZ'; m.rotation.y = Math.PI;
      m.position.fromArray(this.luci.orologio!); m.position.z -= z;
      this.lancette.push(m);
    }
    const perno = new THREE.Mesh(new THREE.CircleGeometry(0.008, 20), nero);
    perno.rotation.y = Math.PI; perno.position.fromArray(this.luci.orologio!); perno.position.z -= 0.007;
    this.scena.add(perno, ...this.lancette);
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
    for (const s of ['scheda', 'mappa', 'portatile'] as const) agg(s + '_Schermo', { tipo: 'schermo', nome: s });
    agg('protocolli_Foglio', { tipo: 'schermo', nome: 'protocolli' }, 0.03);
    agg('sala_Videowall', { tipo: 'schermo', nome: 'videowall' });
    // I tasti del telefono stanno su un vetro inclinato: zone inclinate come lui, una contro l'altra, così il dito non finisce sul monitor dietro.
    const { gradi, inclinazione } = this.luci.centralino, giro = new THREE.Euler(inclinazione - Math.PI / 2, gradi * Math.PI / 180, 0, 'YXZ'), alto = new THREE.Vector3(0, 1, 0).applyEuler(giro);
    const tasto = (nodo: string, b: Bersaglio, sopra = 0, h = 0) => {
      const s = this.scatola(nodo); s.getSize(dim); s.getCenter(cen);
      const m = new THREE.Mesh(new THREE.BoxGeometry(dim.x + 0.004, h || dim.y / Math.sin(inclinazione) + 0.002, 0.008));
      m.position.copy(cen).addScaledVector(alto, sopra); m.rotation.copy(giro); m.updateMatrixWorld();
      this.cliccabili.push({ o: m, b });
    };
    for (let i = 1; i <= 4; i++) tasto('centralino_Linea' + i, { tipo: 'linea', n: i });
    for (const t of ['Rispondi', 'Attesa', 'Trasferisci', 'Chiudi']) tasto('centralino_Tasto' + t, { tipo: 'tasto', nome: t });
    tasto('centralino_Linea1', { tipo: 'linea', n: 1 }, 0.029, 0.034); // anche l'intestazione vale come prima linea
    agg('telefono_Cornetta', { tipo: 'telefono' }, 0.014);
    agg('lampada_Luce', { tipo: 'lampada' }, 0.02);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 0.10)); // la base con il tasto fa parte del modello fisso
    base.position.copy(this.tastoLampada).add(new THREE.Vector3(0, 0.03, -0.03)); base.updateMatrixWorld();
    this.cliccabili.push({ o: base, b: { tipo: 'lampada' } });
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

  /** Fine turno: uno sguardo lento verso le finestre. */
  allaFinestra() { this.regia.verso(new THREE.Vector3(this.luci.stanza.min[0], 1.45, 0.4), 0.9); }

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
  meteo(m: Meteo) {
    this.tempo = m; this.esterno?.meteo(m);
    if (!this.esterno?.manca || this.nevica) return;
    this.nevica = true;
    const t = new THREE.TextureLoader();
    Promise.all([t.loadAsync('mondo/paese_neve_notte.webp' + EDIZIONE), t.loadAsync('mondo/paese_neve_alba.webp' + EDIZIONE)]).then(([n, g]) => this.esterno.imbianca(n, g)).catch(() => { this.nevica = false; });
  }
  private nevica = false;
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

  /** Il tasto sulla base della lampada, dalla parte di chi siede. */
  readonly tastoLampada = new THREE.Vector3(-1.155, 0.7545, 1.5438);

  accendi(si: boolean) {
    this.accesa = si;
    this.lampada.intensity = si ? 0.26 : 0;
    if (this.paralume) this.paralume.emissiveIntensity = si ? 3 : 0;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Il primo tratto del filo sta sul banco solo quando ci stanno anche le cuffie. */
  get filoCuffie() { return this.nodi.get('cuffie_FiloCuffie'); }
  cuffieVisibili(si: boolean) { for (const n of [this.nodi.get('cuffie_Cuffie'), this.filoCuffie]) if (n) n.visible = si; this.renderer.shadowMap.needsUpdate = true; }

  /** Spie delle linee: 'spenta' | 'squilla' | 'attiva' | 'attesa' | 'persa' */
  spie(stati: string[], t: number) {
    const lamp = Math.sin(t * 9) > 0, lento = Math.sin(t * 4) > 0;
    let squilla = false;
    stati.forEach((s, i) => {
      const m = this.tasti.get('Linea' + (i + 1));
      if (!m) return;
      const [col, f] = s === 'squilla' ? [0xffb35a, lamp ? 0.2 : 0] : s === 'attesa' ? [0xffd870, lento ? 0.14 : 0] : s === 'persa' ? [0xff7a66, lento ? 0.25 : 0] : [0x000000, 0];
      m.color.setHex(col).multiplyScalar(f);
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
        this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.16, 0.5, 2.2); // soglia sopra il piano chiaro della scrivania: brillano solo le luci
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
    if (this.lancette.length) { const o = 22 + ore; this.lancette[0].rotation.z = -(o % 12) / 12 * Math.PI * 2; this.lancette[1].rotation.z = -(o % 1) * Math.PI * 2; }
    GIORNO.value = this.momento.giorno = this.esterno.luce * ALBA + this.esterno.bagliore * 0.35; // il cielo calcolato in Blender è timido: chi ha passato la notte qui dentro lo vede così
    this.colleghi.giorno(GIORNO.value);
    if (this.gesti) { this.gesti.aggiorna(dt, this.momento); this.regia.sporge.copy(this.gesti.mani.sporge); }
    this.colleghi.aggiorna(dt, this.regia.camera.position);
    this.vapore(dt, t);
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
