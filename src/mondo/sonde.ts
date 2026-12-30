import * as THREE from 'three';

/** Quanto schiarire la luce calcolata rispetto a schermi e lampade, che restano come sono. */
export const GUADAGNO = 1.45;
export interface Sonda { notte: number[]; alba: number[] }
/** Irradianza da nove armoniche, valutata su una normale. */
export const LUCE_SONDA = /* glsl */ `vec3 luceSonda(vec3 n) {
  vec3 r = uSonda[0] * 0.886227;
  r += uSonda[1] * 1.023328 * n.y + uSonda[2] * 1.023328 * n.z + uSonda[3] * 1.023328 * n.x;
  r += uSonda[4] * 0.858086 * n.x * n.y + uSonda[5] * 0.858086 * n.y * n.z + uSonda[6] * (0.743125 * n.z * n.z - 0.247708);
  r += uSonda[7] * 0.858086 * n.x * n.z + uSonda[8] * 0.429043 * (n.x * n.x - n.y * n.y);
  return max(r, vec3(0.0));
}`;

/** Nove coefficienti RGB dai 27 numeri di luci.json. */
export const sondaDa = (s: number[] | undefined, k: number) => Array.from({ length: 9 }, (_, i) => (s?.length === 27 ? new THREE.Vector3(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).multiplyScalar(GUADAGNO * k) : new THREE.Vector3()));

/**
 * Luce dei personaggi: si muovono, quindi niente lightmap. La sala in quel punto è riassunta in nove coefficienti, valutati sulla normale;
 * i riflessi si attenuano dove la persona fa ombra a sé stessa.
 */
export function illumina(m: THREE.MeshStandardMaterial, sonda: THREE.Vector3[], pelle: boolean) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uSonda = { value: sonda };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uSonda[9];
${LUCE_SONDA}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
vec3 nMondo = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
vec3 luceQui = luceSonda(nMondo);
${pelle ? 'luceQui = mix(luceQui, luceSonda(normalize(nMondo + vec3(0.0, 0.35, 0.0))), vec3(0.45, 0.16, 0.08));' : ''}
irradiance += luceQui;`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular *= clamp(dot(luceQui, vec3(0.333)) * 1.2 + 0.08, 0.0, 1.0);');
  };
  m.customProgramCacheKey = () => 'sonda' + pelle;
}
