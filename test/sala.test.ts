// La sala riscritta in formati leggibili deve tornare identica, byte per byte, a public/mondo/sala.glb.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apriSala } from '../strumenti/apri_sala.ts';
import { componiSala } from '../src/mondo/sala.ts';
const c = mkdtempSync(join(tmpdir(), 'sala-'));
apriSala('public/mondo/sala.glb', c);
const nuova = Buffer.from(await componiSala(async (f) => new Uint8Array(readFileSync(join(c, f))).buffer)), vera = readFileSync('public/mondo/sala.glb');
rmSync(c, { recursive: true });
const bin = (d: Buffer) => { const n = d.readUInt32LE(12); return [JSON.stringify(JSON.parse(d.toString('utf8', 20, 20 + n))), d.subarray(28 + n)] as const; };
const [ga, ba] = bin(nuova), [gb, bb] = bin(vera);
let diversi = 0; for (let i = 0; i < Math.max(ba.length, bb.length); i++) if (ba[i] !== bb[i]) diversi++;
if (ga !== gb || diversi) { console.error(`Sala: struttura ${ga === gb ? 'uguale' : 'diversa'}, ${diversi} byte diversi`); process.exit(1); }
console.log('Sala: identica all\'originale');
