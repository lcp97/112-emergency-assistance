import { BISOGNI, PAUSE, type Bisogni } from '../gioco/bisogni.ts';
import { ICO } from './icone.ts';

const passo = (l: number) => Math.round(l * 50) * 2; // a scatti: l'HTML cambia di rado
/** Le barre in sala: un tocco e si va. */
export const barre = (b: Bisogni) => BISOGNI.map((x) => {
  const p = PAUSE.find((k) => k.id === x.pausa)!, l = passo(b.livello(x.id));
  return `<button class="bisogno g${b.grado(x)}" data-a="pausa" data-v="${p.id}" aria-label="${x.nome} al ${l} per cento. Vai: ${p.nome}">${ICO[x.icona as keyof typeof ICO]}<span>${x.nome}<i><b style="width:${l}%"></b></i></span></button>`;
}).join('');
/** Le stesse, sottili, sotto l'orologio delle altre schermate. */
export const barrette = (b: Bisogni) => `<span class="barrette" aria-hidden="true">${BISOGNI.map((x) => `<i class="g${b.grado(x)}"><b style="width:${passo(b.livello(x.id))}%"></b></i>`).join('')}</span>`;

const NOMI: Record<string, [string, string]> = { caffe: ['caffè', 'caffè'], bagno: ['bagno', 'bagni'], sonno: ['pisolino', 'pisolini'], vescica: ['incidente', 'incidenti'] };
export const riassunto = (b: Bisogni) => ['caffe', 'bagno', 'sonno', 'vescica'].filter((k) => b.s.conti[k]).map((k) => `${b.s.conti[k]} ${NOMI[k][b.s.conti[k] === 1 ? 0 : 1]}`).join(', ');

/** Palpebre: battiti pesanti quando si ha sonno, chiuse quando ci si addormenta. */
export class Palpebre {
  el: HTMLElement;
  private chiuse = 0;
  private prossimo = 0;
  private inizio = -9;
  private scritta = -1;
  constructor(radice: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'palpebre';
    this.el.hidden = true;
    this.el.innerHTML = '<i></i><i></i><p></p>';
    radice.appendChild(this.el);
  }
  /** `sonno` 0-1 oltre la soglia di avviso; `piano` mentre si è al telefono. */
  aggiorna(t: number, dt: number, sonno: number, dorme: boolean, piano: boolean, testo: string) {
    let v = 0;
    if (dorme) v = 1;
    else if (sonno > 0) {
      const dura = 0.5 + sonno * 0.9;
      if (t > this.prossimo) { this.inizio = t; this.prossimo = t + dura + 10 - 6.5 * sonno + Math.random() * 3; }
      const k = (t - this.inizio) / dura;
      if (k < 1) v = Math.sin(Math.PI * k) ** 0.7 * (0.45 + 0.5 * sonno) * (piano ? 0.45 : 1);
      v = Math.max(v, sonno * 0.14);
    }
    this.chiuse += (v - this.chiuse) * (1 - Math.exp(-dt * (dorme ? 2.4 : v < this.chiuse ? 6 : 14)));
    if (this.chiuse < 0.004) { this.chiuse = 0; this.el.hidden = true; return; }
    this.el.hidden = false;
    this.el.classList.toggle('dorme', dorme || (this.chiuse > 0.12 && this.el.classList.contains('dorme'))); // l'ultimo tocco non deve cadere sulla sala
    const q = Math.round(this.chiuse * 500) / 500;
    if (q !== this.scritta) { this.scritta = q; this.el.style.setProperty('--c', String(q)); }
    const p = this.el.lastElementChild!;
    if (p.textContent !== testo) p.textContent = testo;
  }
}
