/** Nero che si apre e si chiude: il titolo della notte a inizio turno, l'alba alla fine. Un tocco lo salta. */
const e = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Sipario {
  private el = document.createElement('div');
  private attese: ReturnType<typeof setTimeout>[] = [];
  private dopo: (() => void) | null = null;
  /** Vero finché il nero copre la sala: il turno aspetta. */
  chiuso = false;

  constructor(radice: HTMLElement) {
    this.el.id = 'sipario'; this.el.hidden = true; this.el.setAttribute('role', 'status');
    radice.append(this.el);
    this.el.addEventListener('pointerdown', () => this.salta());
    addEventListener('keydown', (ev) => { if (this.dopo && (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Escape')) { ev.preventDefault(); ev.stopPropagation(); this.salta(); } }, true);
  }
  private scrivi(ora: string, titolo: string, sotto: string) { this.el.innerHTML = `<div><time>${e(ora)}</time>${titolo ? `<h2>${e(titolo)}</h2>` : ''}${sotto ? `<p>${e(sotto)}</p>` : ''}</div>`; }
  private tra(sec: number, f: () => void) { this.attese.push(setTimeout(f, sec * 1000)); }
  private ferma() { this.attese.forEach(clearTimeout); this.attese = []; }
  private salta() { const f = this.dopo; if (!f) return; this.ferma(); this.dopo = null; f(); }
  private via(sec: number) {
    this.chiuso = false;
    this.el.style.transition = `opacity ${sec}s ease`; this.el.style.opacity = '0'; this.el.style.pointerEvents = 'none';
    this.tra(sec, () => { this.el.hidden = true; });
  }

  /** Si parte dal nero con il titolo, poi la sala. */
  apri(ora: string, titolo: string, sotto: string, sec = 2.1) {
    this.ferma(); this.scrivi(ora, titolo, sotto);
    this.el.hidden = false; this.el.className = 'titolo'; this.chiuso = true;
    this.el.style.transition = 'none'; this.el.style.opacity = '1'; this.el.style.pointerEvents = 'auto';
    this.dopo = () => this.via(0.5);
    this.tra(sec, () => { this.dopo = null; this.via(1.3); });
  }
  /** La sala resta in vista qualche secondo con la scritta sopra, poi sfuma nel nero e si passa oltre. */
  chiudi(ora: string, titolo: string, sotto: string, fine: () => void) {
    this.ferma(); this.scrivi(ora, titolo, sotto);
    const poi = () => { fine(); this.via(0.7); };
    this.el.hidden = false; this.el.className = 'congedo'; this.el.style.transition = 'none'; this.el.style.opacity = '0'; this.el.style.pointerEvents = 'auto';
    void this.el.offsetWidth; // fa partire la dissolvenza da zero
    this.el.style.transition = 'opacity 1.2s ease'; this.el.style.opacity = '1';
    this.dopo = poi;
    this.tra(3.6, () => this.el.classList.add('nero'));
    this.tra(4.6, () => { this.dopo = null; poi(); });
  }
  annulla() { this.ferma(); this.dopo = null; this.chiuso = false; this.el.hidden = true; }
}
