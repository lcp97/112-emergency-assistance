// Lettura della sala 3D scritta da strumenti/apri_sala.ts: struttura, blocchi di numeri e immagini WebP tornano un GLB in memoria.
interface Accessor { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }
export interface Gltf {
  accessors: Accessor[]; bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[]; buffers: { byteLength: number }[];
  images: { name: string; bufferView: number }[]; meshes: { name: string; primitives: { attributes: Record<string, number>; indices?: number }[] }[];
}
export interface Blocco { oggetto: string; dato: string; accessor: number; da: number; valori: number[] }
interface Modello { forme: string[]; immagini: string[]; gltf: Gltf }

export const COMPONENTI: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export const LETTURE: Record<number, { byte: number; leggi(v: DataView, o: number): number; scrivi(v: DataView, o: number, x: number): void }> = {
  5120: { byte: 1, leggi: (v, o) => v.getInt8(o), scrivi: (v, o, x) => v.setInt8(o, x) },
  5121: { byte: 1, leggi: (v, o) => v.getUint8(o), scrivi: (v, o, x) => v.setUint8(o, x) },
  5122: { byte: 2, leggi: (v, o) => v.getInt16(o, true), scrivi: (v, o, x) => v.setInt16(o, x, true) },
  5123: { byte: 2, leggi: (v, o) => v.getUint16(o, true), scrivi: (v, o, x) => v.setUint16(o, x, true) },
  5125: { byte: 4, leggi: (v, o) => v.getUint32(o, true), scrivi: (v, o, x) => v.setUint32(o, x, true) },
  5126: { byte: 4, leggi: (v, o) => v.getFloat32(o, true), scrivi: (v, o, x) => v.setFloat32(o, x, true) },
};

export async function componiSala(scarica: (nome: string) => Promise<ArrayBuffer>): Promise<ArrayBuffer> {
  const json = async <T>(nome: string): Promise<T> => JSON.parse(new TextDecoder().decode(await scarica(nome)));
  const { forme, immagini, gltf: g } = await json<Modello>('modello.json');
  const testa = new TextEncoder().encode(JSON.stringify(g)), n = Math.ceil(testa.length / 4) * 4, m = Math.ceil(g.buffers[0].byteLength / 4) * 4;
  const b = new Uint8Array(28 + n + m), v = new DataView(b.buffer), inizio = 28 + n;
  [0x46546c67, 2, b.length, n, 0x4e4f534a].forEach((x, i) => v.setUint32(i * 4, x, true));
  b.fill(32, 20, 20 + n);
  b.set(testa, 20);
  v.setUint32(20 + n, m, true);
  v.setUint32(24 + n, 0x004e4942, true);
  await Promise.all([
    ...forme.map(async (f) => {
      for (const { accessor, da, valori } of await json<Blocco[]>(f)) {
        const a = g.accessors[accessor], w = g.bufferViews[a.bufferView], c = COMPONENTI[a.type], { byte, scrivi } = LETTURE[a.componentType];
        const passo = w.byteStride ?? byte * c, base = inizio + (w.byteOffset ?? 0) + (a.byteOffset ?? 0) + da * passo, reale = a.componentType === 5126;
        const prima = new Array<number>(c).fill(0);
        for (let i = 0; i < valori.length; i++) {
          const j = i % c;
          prima[j] = reale ? valori[i] : prima[j] + valori[i];
          scrivi(v, base + Math.floor(i / c) * passo + j * byte, prima[j]);
        }
      }
    }),
    ...immagini.map(async (f, i) => b.set(new Uint8Array(await scarica(f)), inizio + (g.bufferViews[g.images[i].bufferView].byteOffset ?? 0))),
  ]);
  return b.buffer;
}
