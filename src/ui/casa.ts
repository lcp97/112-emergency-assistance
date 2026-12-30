import { NOTTI, INTENSITA } from '../gioco/notti.ts';
import { RIPOSI, grado, prossimoGrado, sfinito, tocca, type Carriera } from '../gioco/carriera.ts';

const e = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const barra = (nome: string, v: number, che: string, tono: string) => `<div class="misura"><p><b>${nome}</b> <span>${v} su 100</span></p><div class="barrette ${tono}" role="meter" aria-label="${nome}" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100"><b style="width:${v}%"></b></div><p>${che}</p></div>`;

/** La schermata della carriera: che punto è, com'è passato il giorno, che notte tocca. `conferma` = si sta per ricominciare da capo. */
export function casa(c: Carriera | null, indietro: string, conferma: boolean, aMeta: boolean): string {
  const testa = (t: string) => `<header><button class="icona" data-a="carriera-no" aria-label="Torna al menu">${indietro}</button><h2>${t}</h2></header>`;
  if (!c) return `<div class="notti casa">${testa('Carriera')}
    <p class="grande">Una notte dopo l'altra, con le stesse persone intorno.</p>
    <p>La stanchezza si porta dietro: chi dorme poco di giorno ha sonno prima. I colleghi si fanno un'idea di te, e se si fidano danno una mano quando le linee sono piene.</p>
    ${aMeta ? '<p class="nota">Cominciare cancella il turno lasciato a metà.</p>' : ''}<button class="tasto primo" data-a="carriera-nuova">Comincia dalla prima notte</button></div>`;
  const g = grado(c), p = prossimoGrado(c), n = c.notti.length, u = c.notti.at(-1), q = tocca(c, NOTTI);
  const stanco = c.stanchezza >= 85 ? 'Non stai in piedi. Marta se n\'è accorta.' : c.stanchezza >= 55 ? 'Il sonno arriva presto. Parti già con gli occhi pesanti.' : c.stanchezza >= 28 ? 'Un po\' si sente, dopo le due.' : 'In forma.';
  const fid = c.fiducia >= 80 ? 'Due volte a notte tengono viva una linea al posto tuo. Se ti addormenti ti svegliano.' : c.fiducia >= 60 ? 'Una volta a notte tengono viva una linea al posto tuo. Se ti addormenti ti svegliano.' : c.fiducia >= 30 ? 'Ti osservano. Da 60 in su cominciano a coprirti.' : 'Se ti addormenti, ti lasciano dormire.';
  const giorno = c.casa
    ? `<section class="giorno"><h3>${u && u.fiducia > 2 ? 'Le sei e un quarto. È andata.' : 'Le sei e un quarto.'}</h3><p>${e(c.sala)}</p>${sfinito(c)
      ? '<p>Non ti reggi in piedi. Stavolta non decidi tu.</p><button class="tasto primo" data-a="carriera-riposo" data-v="dormi">Vai a casa</button>'
      : `<p>Come passi il giorno?</p><div class="elenco">${RIPOSI.map((r) => `<button class="notte" data-a="carriera-riposo" data-v="${r.id}"><b>${r.nome}</b><span>${r.sotto}. Stanchezza ${r.stanchezza > 0 ? '+' : '−'}${Math.abs(r.stanchezza)}${r.fiducia ? `, fiducia +${r.fiducia}` : ''}</span></button>`).join('')}</div>`}</section>`
    : `<section class="giorno">${c.giorno ? `<p>${e(c.giorno)}</p>` : ''}<h3>Stanotte: ${q.notte.nome}</h3><p>${q.notte.sotto} ${INTENSITA[q.quanto].sotto}.</p>${aMeta ? '<p class="nota">Cominciare cancella il turno lasciato a metà.</p>' : ''}<button class="tasto primo" data-a="carriera-notte">${n ? `Inizia la notte ${n + 1}` : 'Inizia la prima notte'}</button></section>`;
  const tot = c.notti.reduce((a, x) => ({ b: a.b + x.bene, t: a.t + x.bene + x.parziale + x.male }), { b: 0, t: 0 });
  return `<div class="notti casa">${testa(g.nome)}<p class="grande">${e(g.testo)}</p>${giorno}
    <div class="misure">${barra('Stanchezza', c.stanchezza, stanco, c.stanchezza >= 55 ? 'g1' : '')}${barra('Fiducia dei colleghi', c.fiducia, fid, 'fiducia')}</div>
    ${p ? `<p class="nota">Prossimo passo, ${p.nome.toLowerCase()}: ${p.notti > n ? `${p.notti} notti fatte (sei a ${n})` : 'le notti bastano'}, fiducia ${p.fiducia}.</p>` : ''}
    ${n ? `<details><summary>Le notti fatte (${n}), ${tot.b} telefonate su ${tot.t} finite bene</summary><ol class="fatte">${[...c.notti].reverse().map((x, i) => `<li><span>${n - i}. ${NOTTI.find((y) => y.id === x.id)?.nome ?? ''}</span><b>${x.punti}/100</b><em>${e(x.titolo)}</em></li>`).join('')}</ol></details>` : ''}
    ${conferma ? '<div class="passa" role="alertdialog"><p>Ricominci dalla prima notte e perdi tutto quello che hai fatto?</p><button class="tasto primo" data-a="carriera-azzera" data-v="no">No, tieni tutto</button><button class="tasto chiude" data-a="carriera-azzera" data-v="si">Sì, da capo</button></div>'
      : n ? '<button class="tasto sobrio" data-a="carriera-azzera">Ricomincia da capo</button>' : ''}</div>`;
}
