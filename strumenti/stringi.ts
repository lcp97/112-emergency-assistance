// Stringe i modelli per il gioco pubblicato, chiamato dalla build (vite.config.ts): nella repo restano i glb semplici, che leggono anche gli strumenti in Python.
//   nome.glb      dati compressi con meshoptimizer (EXT_meshopt_compression), il lettore è dentro il gioco
//   nome.glb.gz   lo stesso file passato da gzip: il server non lo fa da solo, e i browser recenti sanno aprirlo
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, quantize, reorder, resample, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const { QUANTIZE, FILTER } = EXTMeshoptCompression.EncoderMethod;

export async function stringi(file: string, animato: boolean): Promise<[number, number, number]> {
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const prima = readFileSync(file).length, d = await io.read(file);
  d.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error });
  // La stanza è già arrotondata da comprimi.mjs: qui i suoi numeri non si toccano più.
  if (animato) await d.transform(weld(), resample(), quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 12, quantizeWeight: 8 }));
  await d.transform(dedup({ keepUniqueNames: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: animato ? FILTER : QUANTIZE });
  const b = await io.writeBinary(d), z = gzipSync(b, { level: 9 });
  writeFileSync(file, b); writeFileSync(file + '.gz', z);
  return [prima, b.length, z.length];
}
