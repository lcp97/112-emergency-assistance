const s = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICO = {
  opzioni: s('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  indietro: s('<path d="M15 5l-7 7 7 7"/>'),
  chiudi: s('<path d="M6 6l12 12M18 6L6 18"/>'),
};
