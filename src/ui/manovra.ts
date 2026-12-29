import { bonta, datiManovra, lunga, seguita, spinge, type StatoManovra } from '../gioco/manovre.ts';

const CUORE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5 15.6 2.5 12 2.5 8.6A4.9 4.9 0 0 1 12 6.8a4.9 4.9 0 0 1 9.5 1.8c0 3.4-2.5 7-9.5 11.9z"/></svg>';
/** Il riquadro resta uguale: a ogni fotogramma si spostano solo ago, barra e frase (muovi). */
export function riquadro(m: StatoManovra): string {
  const d = datiManovra(m.id), pos = (b: number) => ((b - 50) / 110) * 100;
  return `<div class="manovra ${d.tipo}"><button class="batti" data-m="${d.tipo}">${d.tipo === 'ritmo' ? CUORE : ''}<b>${d.tasto}</b></button>
    <div class="m-dati"><strong>${d.titolo}</strong><p class="m-voce">${d.frasi.inizio}</p>${d.tipo === 'ritmo' ? `<div class="m-scala"><i class="zona" style="left:${pos(d.zona![0])}%;right:${100 - pos(d.zona![1])}%"></i><i class="ago"></i></div>`
    : d.tipo === 'serie' ? `<div class="m-conta">${'<i></i>'.repeat(d.colpi!)}</div>` : '<div class="m-scala"><i class="pieno"></i></div>'}</div></div>`;
}

const scegli = (v: string[] | undefined, t: number) => v?.[Math.floor(t / 9) % v.length] ?? '';
export function muovi(radice: HTMLElement, m: StatoManovra | null, fermo: boolean) {
  if (!m) return;
  const d = datiManovra(m.id);
  for (const el of radice.querySelectorAll<HTMLElement>('.manovra')) {
    if (!el.offsetParent) continue;
    const q = (s: string) => el.querySelector<HTMLElement>(s), voce = q('.m-voce')!, tasto = q('.batti')!;
    let testo = d.frasi.inizio, bene = false;
    if (d.tipo === 'ritmo') {
      q('.ago')!.style.left = `${Math.max(0, Math.min(100, ((m.bpm - 50) / 110) * 100))}%`;
      bene = bonta(d, m.bpm) > 0.99;
      if (m.toccata) testo = `${Math.round(m.bpm)} al minuto. ${bene ? scegli(d.frasi.bene, m.t) : !seguita(m) ? 'Da solo si stanca: riprendi a dare il tempo.' : m.bpm < d.zona![0] ? scegli(d.frasi.piano, m.t) : scegli(d.frasi.forte, m.t)}`;
      tasto.style.transform = fermo ? '' : `scale(${1 + 0.07 * Math.max(0, Math.cos((m.t * m.bpm * Math.PI) / 30)) ** 3})`;
    } else if (d.tipo === 'serie') {
      el.querySelectorAll('.m-conta i').forEach((x, i) => x.classList.toggle('si', i < m.colpi));
      if (m.colpi) testo = scegli(d.frasi.bene, m.t);
      bene = m.colpi > 0;
    } else {
      q('.pieno')!.style.width = `${m.carica * 100}%`;
      if (d.tipo === 'onda') { const su = spinge(d, m.t); testo = m.toccata || m.t > 1.5 ? (su ? d.frasi.su! : d.frasi.giu!) : testo; bene = m.giu === su; tasto.classList.toggle('invita', su); } else { bene = m.giu; if (m.toccata) testo = m.giu ? scegli(d.frasi.bene, 0) : scegli(d.frasi.piano, 0); }
    }
    tasto.classList.toggle('giu', m.giu);
    el.classList.toggle('bene', bene && m.toccata);
    if (voce.textContent !== testo) voce.textContent = testo;
  }
}
export { lunga };
