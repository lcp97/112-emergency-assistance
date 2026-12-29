import * as THREE from 'three';
import type { Postazione } from './colleghi.ts';

/**
 * Luce precalcolata. Le superfici grandi leggono l'irradianza da una lightmap (UV1), gli oggetti minuti dal colore dei vertici.
 * L'environment map serve solo ai riflessi: il suo contributo diffuso è già nel calcolo di Cycles, quindi lo si toglie dallo shader.
 */
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(
  /iblIrradiance \+= getIBLIrradiance\([^;]*;/, '/* diffuso già in lightmap */',
);

type Def = { c?: number; r?: number; m?: number; tex?: string; mappe?: string; scala?: number; nor?: number; riflessi?: number };
const DEF: Record<string, Def> = {
  rovere: { c: 0xffffff, tex: 'rovere', mappe: 'col nor arm', scala: 1.6, r: 0.85, nor: 0.4 },
  intonaco: { c: 0xc4c7c8, tex: 'intonaco', mappe: 'col nor', scala: 0.5, r: 0.94, nor: 0.5 },
  moquette: { c: 0x4a4f58, tex: 'moquette', mappe: 'nor arm', scala: 1.1, r: 1, nor: 1.2, riflessi: 0.2 },
  pannello: { c: 0x4c5357, tex: 'pannello', mappe: 'nor', scala: 1.4, r: 0.96, nor: 1.5, riflessi: 0.3 },
  cemento: { c: 0xffffff, tex: 'cemento', mappe: 'col nor', scala: 0.6, r: 0.8 },
  soffitto: { c: 0xc9c9c4, r: 0.97, riflessi: 0.3 },
  plastica_nera: { c: 0x17181a, r: 0.46 }, plastica_grigia: { c: 0x6d7174, r: 0.5 },
  metallo: { c: 0xa9abad, r: 0.32, m: 1 }, metallo_nero: { c: 0x1d1e21, r: 0.42, m: 0.35 }, alluminio: { c: 0xb4b6b9, r: 0.36, m: 1 },
  tessuto_nero: { c: 0x1b1c20, r: 0.95, riflessi: 0.3 }, tessuto_blu: { c: 0x26374d, r: 0.95 }, pelle_nera: { c: 0x151517, r: 0.55 },
  tasto: { c: 0x2c2e31, r: 0.6 }, gomma: { c: 0x101011, r: 0.85 }, ceramica: { c: 0xd8d2c4, r: 0.22 }, caffe: { c: 0x1c0d06, r: 0.12 },
  porta: { c: 0x73787c, r: 0.55 }, pelle_umana: { c: 0xb98568, r: 0.6 }, capelli: { c: 0x1d130d, r: 0.7 }, divisa: { c: 0x1c2f4d, r: 0.9, riflessi: 0.35 },
  alta_vis: { c: 0xff8a1f, r: 0.6 }, foglia: { c: 0x3b5f35, r: 0.5 }, led: { c: 0xffffff, r: 0.5 },
  bandiere: { c: 0xffffff, r: 0.24 }, pagina: { c: 0xe4e2dc, r: 0.9, riflessi: 0.3 }, vela: { c: 0xf0ebdf, r: 0.85, riflessi: 0.4 }, scafo: { c: 0xa32a25, r: 0.25 }, fischietto: { c: 0xff7a18, r: 0.35 },
  scocca: { c: 0x1b1c20, r: 0.4, m: 0.3 },
};

export interface Luci { scalaLuce: number; scalaVertici: number; scalaAmbiente: number; occhi: number[]; scrivania: number[]; sedia: number[];
  portatile: number[]; gradiPortatile: number; legende: string[]; celle: number; postazioni: Postazione[]; luoghi?: Record<string, { occhi: number[]; guarda: number[]; via: number[][] }>; versoPorta?: number;
  schermi: Record<string, { c: number[]; n: number[]; w: number; h: number }> }

export class Materiali {
  private cache = new Map<string, THREE.MeshStandardMaterial>();
  private tex = new Map<string, THREE.Texture>();
  luci: Luci;
  lightmap: THREE.Texture;
  private carica: (url: string) => Promise<THREE.Texture>;
  private aniso: number;

  constructor(luci: Luci, lightmap: THREE.Texture, carica: (url: string) => Promise<THREE.Texture>, aniso: number) {
    this.luci = luci;
    this.lightmap = lightmap;
    this.carica = carica;
    this.aniso = aniso;
  }

  async prepara() {
    await Promise.all(Object.values(DEF).filter((d) => d.tex).flatMap((d) => d.mappe!.split(' ').map(async (m) => {
      const k = `${d.tex}_${m}`;
      const t = await this.carica(`mondo/tex/${k}.webp`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.setScalar(d.scala!);
      t.anisotropy = this.aniso;
      if (m === 'col') t.colorSpace = THREE.SRGBColorSpace;
      this.tex.set(k, t);
    })));
  }

  /** Materiale per nome Blender; `vertici` = luce nel colore dei vertici, altrimenti lightmap. */
  dai(nome: string, vertici: boolean, originale?: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const base = nome.replace(/\.\d+$/, ''), k = base + (vertici ? '|v' : '|l');
    const gia = this.cache.get(k);
    if (gia) return gia;
    const d = DEF[base];
    const m = new THREE.MeshStandardMaterial({ color: d?.c ?? 0xffffff, roughness: d?.r ?? 0.6, metalness: d?.m ?? 0 });
    m.name = base;
    m.envMapIntensity = d?.riflessi ?? 1;
    if (d?.tex) {
      const ha = (x: string) => this.tex.get(`${d.tex}_${x}`) ?? null;
      m.map = ha('col');
      m.normalMap = ha('nor');
      m.normalScale.setScalar(d.nor ?? 1);
      m.roughnessMap = ha('arm');
    } else if (!d && originale) {
      m.map = originale.map;
      m.color.copy(originale.color);
      m.roughness = 0.65;
      m.metalness = 0;
      m.side = originale.side;
    }
    if (vertici) this.luceSuiVertici(m);
    else {
      m.lightMap = this.lightmap;
      m.lightMapIntensity = Math.PI * this.luci.scalaLuce;
    }
    this.cache.set(k, m);
    return m;
  }

  private luceSuiVertici(m: THREE.MeshStandardMaterial) {
    m.vertexColors = true;
    const k = (Math.PI * this.luci.scalaVertici).toFixed(4);
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader
        .replace('#include <color_fragment>', '')
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nirradiance += vColor.rgb * ${k};`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.indirectSpecular *= clamp(dot(vColor.rgb, vec3(0.333)) * ${(+k * 1.4).toFixed(3)} + 0.12, 0.0, 1.0);`);
    };
    m.customProgramCacheKey = () => 'vertici' + k;
  }
}
