import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

declare const __EDIZIONE__: string | undefined;
/** In coda agli indirizzi di public/mondo: modelli, luci e texture sono sempre della stessa edizione (vedi vite.config.ts). */
export const EDIZIONE = typeof __EDIZIONE__ === 'undefined' ? '' : `?e=${__EDIZIONE__}`;

/** Legge un modello glb, semplice (dalla repo) o compresso (dalla build, vedi strumenti/stringi.ts). */
export const leggiModello = (glb: ArrayBuffer) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');

/** Scarica un modello: nel gioco pubblicato passato da gzip, se il browser lo sa aprire. */
export async function scaricaModello(nome: string, scarica: (url: string) => Promise<ArrayBuffer>): Promise<ArrayBuffer> {
  const url = `mondo/${nome}.glb`;
  if (!import.meta.env.PROD || typeof DecompressionStream === 'undefined') return scarica(url);
  const b = await scarica(url + '.gz');
  if (new DataView(b).getUint16(0) !== 0x1f8b) return b; // un server zelante l'ha già aperto
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
