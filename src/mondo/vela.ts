/**
 * Bandiere di segnalazione e pagina del calendario, disegnate al momento.
 * Significati in regata: Regolamento di Regata 2025-2028 (World Sailing), segnali di regata e regole 26 e 29.
 */
export type Bandiera = '1' | '2' | 'R' | 'P' | 'X' | 'L' | 'S';
const ROSSO = '#c3272f', BLU = '#1c3f94', GIALLO = '#f2c21a', BIANCO = '#f3f1ea', NERO = '#16181b';

/** Disegna una bandiera nel rettangolo dato. 1, 2 = pennelli numerici, R = Primo Ripetitore. */
export function bandiera(g: CanvasRenderingContext2D, b: Bandiera, x: number, y: number, w: number, h: number) {
  g.save(); g.translate(x, y);
  const r = (c: string, a: number, e: number, l: number, q: number) => { g.fillStyle = c; g.fillRect(a * w, e * h, l * w, q * h); };
  const disco = (c: string, a: number) => { g.fillStyle = c; g.beginPath(); g.arc(a * w, h / 2, h * 0.2, 0, 7); g.fill(); };
  if (b === '1' || b === '2') {
    g.fillStyle = b === '1' ? BIANCO : BLU; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h * 0.27); g.lineTo(w, h * 0.73); g.lineTo(0, h); g.closePath(); g.fill();
    if (b === '1') { g.strokeStyle = 'rgba(20,40,70,0.75)'; g.lineWidth = Math.max(0.6, h * 0.035); g.stroke(); }
    disco(b === '1' ? ROSSO : BIANCO, 0.36);
  } else if (b === 'R') {
    const t = (k: number) => { g.beginPath(); g.moveTo(w * k * 0.62, h * k); g.lineTo(w * (1 - k * 1.9), h / 2); g.lineTo(w * k * 0.62, h * (1 - k)); g.closePath(); g.fill(); };
    g.fillStyle = BLU; t(0); g.fillStyle = GIALLO; t(0.2);
  } else if (b === 'P') { r(BLU, 0, 0, 1, 1); r(BIANCO, 0.32, 0.32, 0.36, 0.36); }
  else if (b === 'X') { r(BIANCO, 0, 0, 1, 1); r(BLU, 0.39, 0, 0.22, 1); r(BLU, 0, 0.39, 1, 0.22); }
  else if (b === 'S') { r(BIANCO, 0, 0, 1, 1); r(BLU, 0.3, 0.3, 0.4, 0.4); }
  else { r(GIALLO, 0, 0, 1, 1); r(NERO, 0.5, 0, 0.5, 0.5); r(NERO, 0, 0.5, 0.5, 0.5); }
  if (b === 'X' || b === 'S') { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = Math.max(1, h * 0.03); g.strokeRect(0, 0, w, h); }
  g.restore();
}

/** Fascia della tazza: pennello 1, Primo Ripetitore (ripete il primo segno), pennello 2. Si legge 112. Tre volte, così si vede da ogni lato. */
export function fasciaTazza(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 176;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ece6d8'; g.fillRect(0, 0, 1024, 176);
  g.fillStyle = BLU; g.fillRect(0, 6, 1024, 7); g.fillRect(0, 163, 1024, 7);
  (['1', 'R', '2', '1', 'R', '2', '1', 'R', '2'] as Bandiera[]).forEach((b, i) => bandiera(g, b, 22 + i * 104 + Math.floor(i / 3) * 30, 44, 92, 88));
  return c;
}

/** Regate inventate. */
export const REGATE = [
  ['6', 'Trofeo della Nebbia', 'Arona'],
  ['13', 'Coppa delle Tre di Notte', 'Verbania'],
  ['20', 'Bolina d\'Inverno', 'Omegna'],
  ['27', 'Regata del Cambio Turno', 'Arona'],
] as const;

export function paginaCalendario(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = 768; c.height = 1075;
  const g = c.getContext('2d')!, W = 768;
  g.fillStyle = '#f1eee6'; g.fillRect(0, 0, W, 1075);
  // illustrazione: lago di notte, tre vele, il faro
  g.fillStyle = '#17354a'; g.fillRect(0, 0, W, 430);
  g.fillStyle = '#10283a'; g.beginPath(); g.moveTo(0, 250); for (const [x, y] of [[90, 190], [210, 235], [330, 150], [470, 225], [600, 170], [768, 240], [768, 300], [0, 300]]) g.lineTo(x, y); g.fill();
  g.fillStyle = '#23566f'; g.fillRect(0, 290, W, 140);
  g.strokeStyle = 'rgba(210,235,240,0.35)'; g.lineWidth = 4;
  for (let i = 0; i < 16; i++) { const x = (i * 197) % 720, y = 312 + ((i * 53) % 104); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40 + ((i * 31) % 40), y); g.stroke(); }
  for (const [x, y, s, col] of [[180, 372, 1, '#e4572e'], [400, 400, 1.35, '#f3f1ea'], [610, 360, 0.85, '#f2c21a']] as [number, number, number, string][]) {
    g.fillStyle = col; g.beginPath(); g.moveTo(x, y - 190 * s); g.quadraticCurveTo(x + 84 * s, y - 80 * s, x + 74 * s, y - 14 * s); g.lineTo(x, y - 14 * s); g.fill();
    g.globalAlpha = 0.8; g.beginPath(); g.moveTo(x - 7 * s, y - 165 * s); g.quadraticCurveTo(x - 28 * s, y - 70 * s, x - 62 * s, y - 14 * s); g.lineTo(x - 7 * s, y - 14 * s); g.fill(); g.globalAlpha = 1;
    g.fillStyle = '#0c1a26'; g.beginPath(); g.moveTo(x - 74 * s, y - 8 * s); g.lineTo(x + 86 * s, y - 8 * s); g.lineTo(x + 62 * s, y + 14 * s); g.lineTo(x - 52 * s, y + 14 * s); g.fill();
  }
  g.fillStyle = NERO; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.font = 'bold 76px "B612", sans-serif'; g.fillText('Dicembre', 48, 530);
  g.font = '34px "B612", sans-serif'; g.fillStyle = '#4b5359'; g.fillText('Le regate del circolo', 50, 582);
  (['P', 'X', 'S', 'L'] as Bandiera[]).forEach((b, i) => bandiera(g, b, 490 + i * 62, 482, 48, 48));
  REGATE.forEach(([n, nome, dove], i) => {
    const y = 680 + i * 98;
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(48, y - 62, W - 96, 2);
    g.fillStyle = ROSSO; g.font = 'bold 58px "B612", sans-serif'; g.fillText(n, 48, y);
    g.fillStyle = NERO; g.font = 'bold 34px "B612", sans-serif'; g.fillText(nome, 168, y - 16);
    g.fillStyle = '#4b5359'; g.font = '28px "B612", sans-serif'; g.fillText(dove, 168, y + 20);
  });
  // l'ultima è cerchiata a penna
  g.strokeStyle = '#1c3f94'; g.lineWidth = 6; g.beginPath(); g.ellipse(84, 952, 62, 46, -0.12, 0.3, 6.6); g.stroke();
  return c;
}
