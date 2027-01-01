// I modelli compressi dalla build devono restare gli stessi: stessi oggetti, stessi triangoli, misure identiche a meno di mezzo millimetro.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { stringi } from '../strumenti/stringi.ts';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }), c = mkdtempSync(join(tmpdir(), 'modelli-'));
await MeshoptDecoder.ready;
/** Per ogni nodo: triangoli e ingombro nel mondo (senza pelle: quelli con le ossa si misurano nello spazio delle ossa). */
function misure(d: Document) {
  const r: Record<string, { n: number; min: number[]; max: number[] }> = {};
  for (const n of d.getRoot().listNodes()) {
    const m = n.getMesh(); if (!m) continue;
    const M = n.getSkin() ? null : n.getWorldMatrix(), min = [9e9, 9e9, 9e9], max = [-9e9, -9e9, -9e9], e: number[] = []; let t = 0;
    for (const p of m.listPrimitives()) {
      const a = p.getAttribute('POSITION')!; t += (p.getIndices()?.getCount() ?? a.getCount()) / 3;
      if (M) for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); for (let k = 0; k < 3; k++) { const x = M[k] * e[0] + M[k + 4] * e[1] + M[k + 8] * e[2] + M[k + 12]; min[k] = Math.min(min[k], x); max[k] = Math.max(max[k], x); } }
    }
    r[n.getName()] = { n: t, min, max };
  }
  return r;
}
let errori = 0; const no = (x: string) => { errori++; console.log('NO ', x); };
for (const [nome, animato] of [['sala', false], ['colleghi', true], ['mani', true]] as const) {
  const f = join(c, nome + '.glb'); copyFileSync(`public/mondo/${nome}.glb`, f);
  const [a, , z] = await stringi(f, animato), vero = await io.read(`public/mondo/${nome}.glb`), nuovo = await io.readBinary(gunzipSync(readFileSync(f + '.gz')));
  const x = misure(vero), y = misure(nuovo);
  if (z > a * 0.45) no(`${nome}: compresso troppo poco, ${z} su ${a}`);
  for (const [k, v] of Object.entries(x)) {
    const w = y[k];
    if (!w) { no(`${nome}: sparito ${k}`); continue; }
    if (w.n !== v.n) no(`${nome}/${k}: ${v.n} triangoli diventati ${w.n}`);
    if (v.min[0] < 9e8 && [0, 1, 2].some((i) => Math.abs(v.min[i] - w.min[i]) + Math.abs(v.max[i] - w.max[i]) > 5e-4)) no(`${nome}/${k}: misure cambiate`);
  }
  const anim = (d: Document) => d.getRoot().listAnimations().map((q) => q.getName()).sort().join();
  if (anim(vero) !== anim(nuovo)) no(`${nome}: animazioni diverse`);
}
rmSync(c, { recursive: true });
console.log(errori ? `${errori} errori nei modelli compressi` : 'modelli compressi uguali agli originali');
process.exit(errori ? 1 : 0);
