import { rmSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { apriSala } from './strumenti/apri_sala.ts';

/** La pagina ospitata accetta per il link pubblico solo formati leggibili: la build sostituisce sala.glb con JSON e immagini WebP. */
const salaAperta = (): Plugin => ({
  name: 'sala-aperta', apply: 'build',
  closeBundle() { apriSala('dist/mondo/sala.glb', 'dist/mondo/sala'); rmSync('dist/mondo/sala.glb'); },
});

// Percorsi relativi: la build funziona in qualsiasi sottocartella e dentro un iframe.
// I font finiscono nel CSS come data URI, così non servono altri file.
export default defineConfig({
  base: './',
  plugins: [salaAperta()],
  build: { target: 'es2022', assetsInlineLimit: (f) => (/\.woff2?$/.test(f) ? true : undefined), chunkSizeWarningLimit: 1200 },
});
