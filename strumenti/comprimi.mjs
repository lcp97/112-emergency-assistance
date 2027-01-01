// Riduce sala.glb senza decoder da caricare nel browser: vertici uniti e quantizzati (KHR_mesh_quantization).
// Uso: node strumenti/comprimi.mjs ingresso.glb uscita.glb   una volta sola sul file appena calcolato: ripeterlo peggiora le misure
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const req = createRequire(pathToFileURL(process.cwd() + '/'));
const imp = (m) => import(pathToFileURL(req.resolve(m)).href);
const { NodeIO } = await imp('@gltf-transform/core');
const { ALL_EXTENSIONS } = await imp('@gltf-transform/extensions');
const { weld, quantize, prune, dedup } = await imp('@gltf-transform/functions');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const r = doc.getRoot();
for (const n of r.listNodes()) {
  const m = n.getMesh();
  if (!m) continue;
  for (const p of m.listPrimitives()) {
    const nome = n.getName();
    if (nome !== 'FissoL') p.setAttribute('TEXCOORD_1', null);
    if (/_(Bandiere|Pagina|Foglio)$/.test(nome)) continue;
    const mat = p.getMaterial()?.getName() ?? '';
    // Le UV servono solo dove c'è una texture
    if (nome !== 'FissoL' && !/schermo|legenda|tinte|rovere|pannello|tessuto_sedia|carta|vernice|piano/.test(mat) && !p.getMaterial()?.getBaseColorTexture()) p.setAttribute('TEXCOORD_0', null);
  }
}
for (const m of r.listMaterials()) { m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); m.setEmissiveTexture(null); } // resta solo il colore
// La quantizzazione porta l'origine del nodo al centro dell'oggetto: a chi si muove serve il perno vero, quindi lo si rimette alla fine.
const perni = new Map(r.listNodes().filter((n) => /^(caffe|bagno|banco|tazza|fischietto|cuffie)_|_Cornetta$/.test(n.getName())).map((n) => [n, n.getTranslation()]));
await doc.transform(dedup({ keepUniqueNames: true }), weld(), quantize({ quantizePosition: 16, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 16, quantizationVolume: 'mesh' }), prune({ keepAttributes: true }));
for (const [n, t] of perni) {
  const [x, y, z] = n.getTranslation(), s = n.getScale();
  for (const p of n.getMesh().listPrimitives()) {
    const a = p.getAttribute('POSITION'), v = new Float32Array(a.getCount() * 3), e = [];
    for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); v.set([e[0] * s[0] + x - t[0], e[1] * s[1] + y - t[1], e[2] * s[2] + z - t[2]], i * 3); }
    p.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(v).setBuffer(r.listBuffers()[0]));
  }
  n.setTranslation(t).setScale([1, 1, 1]);
}
await doc.transform(prune({ keepAttributes: true }));
for (const n of r.listNodes()) if (n.getMesh()) for (const p of n.getMesh().listPrimitives()) console.log(n.getName().padEnd(24), (p.getMaterial()?.getName() ?? '').padEnd(28), p.getAttribute('POSITION').getCount(), p.listSemantics().join(' '));
await io.write(process.argv[3], doc);
