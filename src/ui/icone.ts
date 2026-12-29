const s = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICO = {
  opzioni: s('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  indietro: s('<path d="M15 5l-7 7 7 7"/>'),
  aiuto: s('<path d="M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.1-1.5 2.3M12 18v.2"/>'),
  sonno: s('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'),
  vescica: s('<path d="M12 3.5c3.6 4.6 5.6 7.6 5.6 10.6a5.6 5.6 0 0 1-11.2 0c0-3 2-6 5.6-10.6z"/>'),
  radio: s('<path d="M8 9V3M7 9h10v12H7zM10 13h4M10 17h.1M14 17h.1"/>'),
  chiudi: s('<path d="M6 6l12 12M18 6L6 18"/>'),
};
