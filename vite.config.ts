import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { stringi } from './strumenti/stringi.ts';

/** I modelli 3D della build sono compressi: meno da scaricare e meno da leggere sul telefono. */
let uscita = 'dist';
const modelliStretti = (): Plugin => ({
  name: 'modelli-stretti', apply: 'build',
  configResolved(c) { uscita = c.build.outDir; },
  async closeBundle() {
    for (const [nome, animato] of [['sala', false], ['colleghi', true], ['mani', true]] as const) {
      const [a, b, c] = (await stringi(`${uscita}/mondo/${nome}.glb`, animato)).map((x) => (x / 1e6).toFixed(2));
      console.log(`${nome}.glb  ${a} MB -> ${b} MB, gzip ${c} MB`);
    }
  },
});

/** Impronta dei file della stanza: cambia solo se cambiano loro. Nell'indirizzo evita che chi ha giocato poco fa si ritrovi i modelli nuovi con le luci vecchie. */
const edizione = () => {
  const h = createHash('sha1');
  for (const f of (readdirSync('public/mondo', { recursive: true }) as string[]).sort()) if (statSync(`public/mondo/${f}`).isFile()) h.update(f).update(readFileSync(`public/mondo/${f}`));
  return h.digest('hex').slice(0, 8);
};

// Percorsi relativi: la build funziona in qualsiasi sottocartella e dentro un iframe.
// I font finiscono nel CSS come data URI, così non servono altri file.
export default defineConfig({
  base: './',
  define: { __EDIZIONE__: JSON.stringify(edizione()) },
  plugins: [modelliStretti()],
  build: { target: 'es2022', assetsInlineLimit: (f) => (/\.woff2?$/.test(f) ? true : undefined), chunkSizeWarningLimit: 1200 },
});
