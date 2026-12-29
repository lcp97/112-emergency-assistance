import { defineConfig } from 'vite';

// Percorsi relativi: la build funziona in qualsiasi sottocartella e dentro un iframe.
// I font finiscono nel CSS come data URI, così non servono altri file.
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: (f) => (/\.woff2?$/.test(f) ? true : undefined), chunkSizeWarningLimit: 1200 },
});
