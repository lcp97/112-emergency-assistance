/** Tutte le prove insieme, in parallelo: una riga per ognuna, il dettaglio solo se qualcosa non va. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
const qui = (f) => new URL(f, import.meta.url), notti = JSON.parse(readFileSync(qui('../data/notti.json'), 'utf8')).map((n) => n.id);
const prove = [['modelli'], ['geografia'], ['regole'], ['bisogni'], ['aggiunte'], ['notte'], ...notti.map((n) => ['notte', n])];
const esiti = await Promise.all(prove.map(([f, ...a]) => new Promise((si) => {
  const p = spawn(process.execPath, [qui(`./${f}.test.ts`).pathname.replace(/%20/g, ' '), ...a]); let t = '';
  p.stdout.on('data', (x) => { t += x; }); p.stderr.on('data', (x) => { t += x; });
  p.on('close', (c) => { const nome = [f, ...a].join(' '); console.log(c ? `NO  ${nome}\n${t}` : `ok  ${nome}: ${t.trim().split('\n').at(-1)}`); si(c); });
})));
process.exit(esiti.some(Boolean) ? 1 : 0);
