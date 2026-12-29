// Scrive sala.glb in formati aperti e leggibili, chiamato dalla build (vite.config.ts):
//   modello.json    struttura glTF: oggetti, materiali, descrizione dei dati
//   forma-N.json    vertici e triangoli, un blocco per riga; ogni valore è la differenza dal precedente dello stesso asse
//   *.webp          le immagini dei materiali
// La lettura è in src/mondo/sala.ts. test/sala.test.ts controlla che torni identica all'originale.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { COMPONENTI, LETTURE, type Blocco, type Gltf } from '../src/mondo/sala.ts';

const PER_RIGA = 512, PESO_FILE = 1e6;

export function apriSala(glb: string, cartella: string) {
  const d = readFileSync(glb), n = d.readUInt32LE(12), g: Gltf = JSON.parse(d.toString('utf8', 20, 20 + n)), bin = d.subarray(28 + n);
  const v = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  rmSync(cartella, { recursive: true, force: true });
  mkdirSync(cartella, { recursive: true });
  const nomi = new Map<number, [string, string]>();
  for (const m of g.meshes) for (const p of m.primitives) {
    for (const [dato, a] of Object.entries(p.attributes)) nomi.set(a, [m.name, dato]);
    if (p.indices !== undefined) nomi.set(p.indices, [m.name, 'triangoli']);
  }
  const righe: string[] = [];
  g.accessors.forEach((a, i) => {
    const { leggi, byte } = LETTURE[a.componentType], c = COMPONENTI[a.type], b = g.bufferViews[a.bufferView];
    const passo = b.byteStride ?? byte * c, base = (b.byteOffset ?? 0) + (a.byteOffset ?? 0), reale = a.componentType === 5126;
    for (let da = 0; da < a.count; da += PER_RIGA) {
      const valori: number[] = [], prima = new Array(c).fill(0);
      for (let k = da; k < Math.min(a.count, da + PER_RIGA); k++) for (let j = 0; j < c; j++) {
        const x = leggi(v, base + k * passo + j * byte);
        if (reale) { let q = 5; while (Math.fround(+x.toPrecision(q)) !== x) q++; valori.push(+x.toPrecision(q)); }
        else { valori.push(x - prima[j]); prima[j] = x; }
      }
      const [oggetto, dato] = nomi.get(i)!;
      righe.push(JSON.stringify({ oggetto, dato, accessor: i, da, valori } satisfies Blocco));
    }
  });
  const file: string[][] = [[]];
  let peso = 0;
  for (const r of righe) { if (peso + r.length > PESO_FILE) { file.push([]); peso = 0; } file.at(-1)!.push(r); peso += r.length + 2; }
  const forme = file.map((f, i) => { const nome = `forma-${i + 1}.json`; writeFileSync(`${cartella}/${nome}`, `[\n${f.join(',\n')}\n]\n`); return nome; });
  const immagini = g.images.map((m) => {
    const b = g.bufferViews[m.bufferView], nome = `${m.name}.webp`;
    writeFileSync(`${cartella}/${nome}`, bin.subarray(b.byteOffset ?? 0, (b.byteOffset ?? 0) + b.byteLength));
    return nome;
  });
  if (new Set(immagini).size !== immagini.length) throw new Error('Immagini con lo stesso nome');
  writeFileSync(`${cartella}/modello.json`, JSON.stringify({ forme, immagini, gltf: g }, null, 1));
}
