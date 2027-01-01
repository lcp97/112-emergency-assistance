import * as THREE from 'three';
import TABELLA from './materiali.json';
import type { Postazione } from './colleghi.ts';
import { GUADAGNO, LUCE_SONDA, sondaDa, type Sonda } from './sonde.ts';

/**
 * Luce precalcolata. Le superfici grandi leggono l'irradianza da una lightmap (UV1), gli oggetti minuti dal colore dei vertici:
 * in entrambi c'è la radice cubica, così anche le ombre più scure hanno abbastanza gradini.
 * L'environment map serve ai riflessi: si riproietta sulla scatola della stanza, e dove la luce calcolata è poca i riflessi si spengono.
 */
const RISPOSTA = /* glsl */ `
  #if defined( USE_NORMALMAP ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    #define RILIEVO clamp( ( getIBLIrradiance( geometryNormal ) + 0.002 ) / ( getIBLIrradiance( nonPerturbedNormal ) + 0.002 ), 0.35, 1.9 )
  #else
    #define RILIEVO vec3( 1.0 )
  #endif`;
/** Modifica un pezzo di shader di three.js; se una nuova versione lo riscrive ce ne accorgiamo subito, non da una luce sbagliata. */
function ritocca(pezzo: keyof typeof THREE.ShaderChunk, cerca: string, metti: string) {
  if (!THREE.ShaderChunk[pezzo].includes(cerca)) throw new Error(`three.js è cambiato: in ${pezzo} manca «${cerca}»`);
  (THREE.ShaderChunk as Record<string, string>)[pezzo] = THREE.ShaderChunk[pezzo].replace(cerca, metti);
}
ritocca('lights_fragment_maps', 'lightMapTexel.rgb * lightMapIntensity', 'lightMapTexel.rgb * lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity * RILIEVO');
ritocca('lights_fragment_maps', 'irradiance += getIBLIrradiance( geometryNormal );', '/* il diffuso è già calcolato */');
THREE.ShaderChunk.lights_fragment_maps = RISPOSTA + '\n' + THREE.ShaderChunk.lights_fragment_maps;

export function stanzaPerRiflessi(min: number[], max: number[], centro: number[]) {
  const v = (a: number[]) => `vec3(${a.map((x) => x.toFixed(3)).join(',')})`, k = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );';
  if (!THREE.ShaderChunk.envmap_physical_pars_fragment.includes('SCATOLA')) ritocca('envmap_physical_pars_fragment', k, `${k}
      { // SCATOLA: il raggio riflesso colpisce le pareti vere, non l'infinito
        vec3 pm = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition;
        vec3 mi = ${v(min)}, ma = ${v(max)};
        if ( all( greaterThan( pm, mi - 0.3 ) ) && all( lessThan( pm, ma + 0.3 ) ) ) {
          pm = clamp( pm, mi + 0.01, ma - 0.01 );
          vec3 a = ( ma - pm ) / reflectVec, b = ( mi - pm ) / reflectVec, q = max( a, b );
          reflectVec = normalize( pm + reflectVec * min( min( q.x, q.y ), q.z ) - ${v(centro)} );
        }
      }`);
}

type Def = { c: string; medio?: string; r: number; m?: number; tex?: string; mappe?: string; scala?: number; nor?: number; riflessi?: number; uv?: string; luce?: number; speciale?: number };
const DEF = TABELLA as Record<string, Def>;
/** Le immagini di cui hanno bisogno i materiali. */
export const mappe = () => [...new Set(Object.values(DEF).filter((d) => d.tex).flatMap((d) => d.mappe!.split(' ').map((m) => `${d.tex}_${m}`))), 'plastica_ruv'];

export interface Luci { scalaLuce: number; scalaAlba?: number; scalaVertici: number; scalaAmbiente: number; tinte: string[]; occhi: number[]; scrivania: number[]; sedia: number[];
  stanza: { min: number[]; max: number[] }; centralino: { gradi: number; inclinazione: number };
  portatile: number[]; gradiPortatile: number; legende: string[]; celle: number;
  schermi: Record<string, { c: number[]; n: number[]; w: number; h: number }>;
  /** Luce nei punti dove si muovono le mani. */ sonde?: Record<string, Sonda>;
  postazioni: Postazione[]; /** 1 o -1: il verso in cui la porta del bagno si apre verso l'interno. */ versoPorta?: number;
  /** Centro del quadrante dell'orologio a muro, che guarda verso z minori. */ orologio?: number[];
  /** Ingombro di cose ferme che si possono toccare. */ scatole?: Record<string, number[][]>;
  luoghi?: Record<string, { occhi: number[]; guarda: number[]; via: number[][] }> }

/**
 * Cose che si muovono sopra il banco (mani, tazza, cornetta…): sfere xyz + raggio che tolgono luce a quello che hanno vicino.
 * Costa una manciata di somme, e solo per i punti attorno alla scrivania.
 */
export const SFERE = Array.from({ length: 18 }, () => new THREE.Vector4(0, -9, 0, 0.001));
/** Quanta luce entra dalle finestre: 0 notte, 1 mattina. */
export const GIORNO = { value: 0 };

export class Materiali {
  private cache = new Map<string, THREE.MeshStandardMaterial>();
  private tex = new Map<string, THREE.Texture>();
  private tavolozza!: { colore: THREE.DataTexture; resa: THREE.DataTexture; luce: THREE.DataTexture };
  private usura!: THREE.Texture;
  luci: Luci;
  lightmap: THREE.Texture;
  private alba: THREE.Texture | null;
  private ai: THREE.Vector3[][];
  private carica: (url: string) => Promise<THREE.Texture>;
  private aniso: number;

  constructor(luci: Luci, lightmap: THREE.Texture, alba: THREE.Texture | null, carica: (url: string) => Promise<THREE.Texture>, aniso: number) {
    this.luci = luci;
    this.lightmap = lightmap;
    this.alba = alba;
    // Per gli oggetti minuti l'alba si legge in due punti, vicino alle finestre e lontano, e si sfuma.
    this.ai = ['sinistra', 'destra'].map((n) => sondaDa(luci.postazioni.find((p) => p.nome === n)?.alba, 1));
    this.carica = carica;
    this.aniso = aniso;
  }

  async prepara() {
    await Promise.all(mappe().map(async (k) => {
      const t = await this.carica(`mondo/tex/${k}.webp`);
      t.flipY = false;
      t.wrapS = t.wrapT = k === 'carte_col' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      t.anisotropy = this.aniso;
      if (k.endsWith('_col')) t.colorSpace = THREE.SRGBColorSpace;
      this.tex.set(k, t);
    }));
    this.usura = this.tex.get('plastica_ruv')!;
    // Le tinte unite stanno tutte in una tavolozza: un solo materiale, un solo passaggio di disegno.
    const n = 128, colore = new Uint8Array(n * 4), resa = new Uint8Array(n * 4), luce = new Uint8Array(n * 4), c = new THREE.Color();
    this.luci.tinte.forEach((nome, i) => {
      const d = DEF[nome];
      const h = parseInt(d.c.slice(1), 16);
      colore.set([h >> 16, (h >> 8) & 255, h & 255, 255], i * 4);
      resa.set([0, d.r * 255, (d.m ?? 0) * 255, 255], i * 4);
      if (d.luce) { c.set(d.c); luce.set([h >> 16, (h >> 8) & 255, h & 255, 255], i * 4); }
    });
    const fai = (a: Uint8Array<ArrayBuffer>, srgb: boolean) => { const t = new THREE.DataTexture(a, n, 1); t.needsUpdate = true; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    this.tavolozza = { colore: fai(colore, true), resa: fai(resa, false), luce: fai(luce, true) };
  }

  /** Materiale per nome Blender; `vertici` = luce nel colore dei vertici, altrimenti lightmap. */
  dai(nome: string, vertici: boolean, originale?: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const base = nome.replace(/\.\d+$/, ''), k = base + (vertici ? '|v' : '|l');
    const gia = this.cache.get(k);
    if (gia) return gia;
    const d = DEF[base];
    const m = new THREE.MeshStandardMaterial({ color: d ? new THREE.Color(d.c) : 0xffffff, roughness: d?.r ?? 0.6, metalness: d?.m ?? 0 });
    m.name = base;
    m.envMapIntensity = d?.riflessi ?? 1;
    if (base === 'tinte') {
      m.map = this.tavolozza.colore;
      m.roughnessMap = m.metalnessMap = this.tavolozza.resa;
      m.emissiveMap = this.tavolozza.luce;
      m.emissive.set(0xffffff);
      m.emissiveIntensity = 5;
      m.roughness = m.metalness = 1;
    } else if (d?.tex) {
      const ha = (x: string) => {
        const t = this.tex.get(`${d.tex}_${x}`);
        if (!t) return null;
        const u = t.clone(); // la stessa immagine può servire a materiali con scale diverse
        u.repeat.setScalar(d.scala ?? 1);
        return u;
      };
      m.map = ha('col');
      m.normalMap = ha('nor');
      m.normalScale.setScalar(d.nor ?? 1);
      m.roughnessMap = ha('ruv');
    } else if (base === 'led') { m.color.set(0x101010); m.emissive.set(0x54d69a); m.emissiveIntensity = 0.9; }
    else if (!d && originale) {
      m.map = originale.map;
      m.color.copy(originale.color);
      m.roughness = 0.65;
      m.metalness = 0;
      m.side = originale.side;
      if (originale.transparent || originale.alphaTest) m.alphaTest = 0.5;
    }
    if (vertici) m.vertexColors = true;
    else {
      m.lightMap = this.lightmap;
      m.lightMapIntensity = Math.PI * this.luci.scalaLuce * GUADAGNO;
    }
    this.completa(m, vertici, base === 'tinte' || base === 'tasto' ? this.usura : null);
    this.cache.set(k, m);
    return m;
  }

  /** Luce dei vertici, riflessi spenti nelle zone buie, velo di impronte e usura su plastiche e metalli. */
  private completa(m: THREE.MeshStandardMaterial, vertici: boolean, usura: THREE.Texture | null) {
    const k = (Math.PI * this.luci.scalaVertici * GUADAGNO).toFixed(4);
    m.onBeforeCompile = (s) => {
      s.uniforms.sfere = { value: SFERE };
      s.uniforms.giorno = GIORNO;
      let testa = 'uniform vec4 sfere[' + SFERE.length + ']; uniform float giorno;\n';
      if (vertici) {
        s.uniforms.ai = { value: this.ai.flat() };
        testa += `uniform vec3 ai[18];\n${LUCE_SONDA.replaceAll('uSonda[', 'ai[ q + ').replace('vec3 n)', 'vec3 n, int q)')}\n`;
        s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          vec3 lv = clamp( vColor.rgb, 0.0, 1.0 ); lv = lv * lv * lv * ${k};
          if ( giorno > 0.002 ) { vec3 pm = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition, nm = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
            if ( pm.z < 4.5 && pm.x < 5.5 ) lv += giorno * 0.8 * mix( luceSonda( nm, 0 ), luceSonda( nm, 9 ), clamp( ( pm.x + 3.6 ) / 5.6, 0.0, 1.0 ) ); }
          irradiance += lv * RILIEVO;`);
      } else {
        testa += 'uniform sampler2D alba;\n';
        s.uniforms.alba = { value: this.alba };
        s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          vec3 lv = lightMapIrradiance;
          ${this.alba ? `if ( giorno > 0.002 ) { vec3 a = texture2D( alba, vLightMapUv ).rgb; a = a * a * a * giorno * ${(Math.PI * (this.luci.scalaAlba ?? 0) * GUADAGNO).toFixed(4)}; a /= 1.0 + 0.22 * max( a.r, max( a.g, a.b ) ); lv += a; irradiance += a * RILIEVO; }` : ''}`);
      }
      s.fragmentShader = testa + s.fragmentShader;
      const li = 'lv';
      s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>',
        `#include <aomap_fragment>
        reflectedLight.directSpecular = min( reflectedLight.directSpecular, vec3( 1.2 ) );
        { vec3 pm = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition;
          if ( pm.y > 0.7 && pm.y < 1.1 && pm.z > 1.05 && pm.z < 2.2 && abs( pm.x + 0.9 ) < 1.6 ) { // il banco: ombra delle mani e di ciò che si sposta
            vec3 nm = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ); float o = 1.0;
            for ( int i = 0; i < ${SFERE.length}; i ++ ) { vec3 d = sfere[ i ].xyz - pm; float l2 = dot( d, d ), r2 = sfere[ i ].w * sfere[ i ].w; if ( l2 < r2 * 40.0 ) o *= 1.0 - clamp( ( dot( nm, d ) * inversesqrt( l2 ) * 0.8 + 0.2 ) * r2 / max( l2, r2 ), 0.0, 0.92 ) * smoothstep( 40.0, 20.0, l2 / r2 ); }
            reflectedLight.directDiffuse *= o; reflectedLight.indirectDiffuse *= o; reflectedLight.indirectSpecular *= o; }
          if ( pm.z > ${(this.luci.stanza.max[2] + 0.05).toFixed(2)} || pm.x > ${(this.luci.stanza.max[0] + 0.05).toFixed(2)} ) { vec3 su = inverseTransformDirection( reflect( - geometryViewDir, normal ), viewMatrix ); reflectedLight.indirectSpecular = material.specularColorBlended * ${li} * 0.32 * ( 0.75 + 0.75 * smoothstep( -0.3, 0.9, su.y ) ); } }\nreflectedLight.indirectSpecular *= clamp(sqrt(dot(${li}, vec3(0.333))) * 1.9 + 0.05, 0.0, 1.15);`);
      if (usura) {
        s.uniforms.usura = { value: usura };
        s.fragmentShader = 'uniform sampler2D usura;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          { vec3 pm = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition, gx = dFdx( pm ), gy = dFdy( pm ), an = abs( cross( gx, gy ) );
            vec2 u, ux, uy;
            if ( an.y >= an.x && an.y >= an.z ) { u = pm.xz; ux = gx.xz; uy = gy.xz; } else if ( an.x >= an.z ) { u = pm.zy; ux = gx.zy; uy = gy.zy; } else { u = pm.xy; ux = gx.xy; uy = gy.xy; }
            roughnessFactor = clamp( roughnessFactor * ( 0.62 + 0.45 * textureGrad( usura, u * 3.3, ux * 3.3, uy * 3.3 ).g ), 0.04, 1.0 ); }`);
      }
    };
    m.customProgramCacheKey = () => `luce${vertici ? k : 'mappa'}${usura ? 'u' : ''}`;
  }
}
