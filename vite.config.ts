import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Chi apre la pagina da un link pubblico non riceve i file .glb: la build li sostituisce con lo stesso modello in glTF JSON, con il buffer incorporato. */
const salaInJson = (): Plugin => ({
  name: 'sala-in-json', apply: 'build',
  closeBundle() {
    const d = readFileSync('dist/mondo/sala.glb'), n = d.readUInt32LE(12), g = JSON.parse(d.toString('utf8', 20, 20 + n));
    const inizio = 28 + n;
    g.buffers[0].uri = 'data:application/octet-stream;base64,' + d.toString('base64', inizio, inizio + g.buffers[0].byteLength);
    writeFileSync('dist/mondo/sala.json', JSON.stringify(g));
    rmSync('dist/mondo/sala.glb');
  },
});

// Percorsi relativi: la build funziona in qualsiasi sottocartella e dentro un iframe.
// I font finiscono nel CSS come data URI, così non servono altri file.
export default defineConfig({
  base: './',
  plugins: [salaInJson()],
  build: { target: 'es2022', assetsInlineLimit: (f) => (/\.woff2?$/.test(f) ? true : undefined), chunkSizeWarningLimit: 1200 },
});
