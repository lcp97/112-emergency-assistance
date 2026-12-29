/** Suoni sintetizzati al momento (nessun file) e voce di sistema del dispositivo. Tutto parte dal primo tocco. */
export class Audio112 {
  private c: AudioContext | null = null;
  private uscita!: GainNode;
  private squillo: ReturnType<typeof setInterval> | null = null;
  private metro: ReturnType<typeof setInterval> | null = null;
  private pioggia: GainNode | null = null;
  volume = 0.7;
  voce = true;
  private voci: SpeechSynthesisVoice[] = [];

  avvia() {
    if (this.c) { void this.c.resume().catch(() => {}); return; }
    try {
      const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.c = new A();
      this.uscita = this.c.createGain();
      this.uscita.gain.value = this.volume;
      const comp = this.c.createDynamicsCompressor();
      this.uscita.connect(comp).connect(this.c.destination);
      this.ambiente();
      void this.c.resume().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.hidden) { void this.c?.suspend(); this.zitto(); } else void this.c?.resume(); });
    } catch { this.c = null; }
    try {
      const l = () => { this.voci = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('it')); };
      l();
      speechSynthesis.addEventListener?.('voiceschanged', l);
      if (this.voce) speechSynthesis.speak(new SpeechSynthesisUtterance('')); // sblocca la voce su iPhone
    } catch { /* voce non disponibile */ }
  }

  imposta(v: number) { this.volume = v; if (this.c) this.uscita.gain.setTargetAtTime(v, this.c.currentTime, 0.05); }

  private rumore(sec: number, f: (i: number) => number) {
    const c = this.c!, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = f(i);
    return b;
  }

  private ambiente() {
    const c = this.c!;
    let u = 0;
    const s = c.createBufferSource();
    s.buffer = this.rumore(4, () => (u = u * 0.985 + (Math.random() * 2 - 1) * 0.05));
    s.loop = true;
    const g = c.createGain(); g.gain.value = 0.16;
    s.connect(g).connect(this.uscita); s.start();
    const p = c.createBufferSource();
    p.buffer = this.rumore(3, () => (Math.random() * 2 - 1) * (Math.random() < 0.02 ? 0.9 : 0.12));
    p.loop = true;
    const h = c.createBiquadFilter(); h.type = 'bandpass'; h.frequency.value = 2600; h.Q.value = 0.5;
    this.pioggia = c.createGain(); this.pioggia.gain.value = 0.05;
    p.connect(h).connect(this.pioggia).connect(this.uscita); p.start();
  }

  private nota(f: number, da: number, dur: number, vol: number, tipo: OscillatorType = 'sine') {
    if (!this.c) return;
    const t = this.c.currentTime + da, o = this.c.createOscillator(), g = this.c.createGain();
    o.type = tipo; o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.uscita); o.start(t); o.stop(t + dur + 0.02);
  }

  private fruscio(dur: number, vol: number, freq: number) {
    if (!this.c) return;
    const s = this.c.createBufferSource(), f = this.c.createBiquadFilter(), g = this.c.createGain();
    s.buffer = this.rumore(dur, () => Math.random() * 2 - 1);
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.value = vol; g.gain.setTargetAtTime(0, this.c.currentTime + dur * 0.5, dur * 0.2);
    s.connect(f).connect(g).connect(this.uscita); s.start();
  }

  suona(n: 'clic' | 'aggancia' | 'radio' | 'arrivo' | 'errore' | 'preso' | 'urto' | 'tromba' | 'sorso' | 'bip' | 'due' | 'lungo' | 'fischio') {
    if (!this.c) return;
    if (n === 'clic') { this.fruscio(0.03, 0.25, 3000); this.nota(180, 0, 0.02, 0.12, 'square'); }
    else if (n === 'aggancia') { this.fruscio(0.06, 0.3, 1400); this.nota(420, 0.08, 0.07, 0.08); }
    else if (n === 'radio') { this.fruscio(0.16, 0.14, 1900); this.nota(1250, 0.14, 0.05, 0.05, 'square'); this.fruscio(0.1, 0.08, 2300); }
    else if (n === 'arrivo') { this.nota(660, 0, 0.12, 0.12); this.nota(880, 0.13, 0.2, 0.12); }
    else if (n === 'errore') { this.nota(190, 0, 0.16, 0.14, 'triangle'); this.nota(150, 0.14, 0.2, 0.14, 'triangle'); }
    else if (n === 'preso') { this.nota(740, 0, 0.07, 0.08, 'triangle'); this.nota(1110, 0.07, 0.12, 0.08, 'triangle'); }
    else if (n === 'urto') this.fruscio(0.4, 0.35, 300);
    else if (n === 'tromba') { this.nota(98, 0, 1.1, 0.2, 'sawtooth'); this.nota(147, 0, 1.1, 0.08, 'sawtooth'); }
    else if (n === 'due') { this.nota(980, 0, 0.14, 0.12); this.nota(980, 0.3, 0.14, 0.12); }
    else if (n === 'lungo') this.nota(980, 0, 0.7, 0.12);
    else if (n === 'fischio') { for (let i = 0; i < 9; i++) this.nota(i % 2 ? 3050 : 2880, i * 0.045, 0.05, 0.045); this.fruscio(0.4, 0.05, 3000); }
    else if (n === 'sorso') this.fruscio(0.25, 0.1, 900);
    else this.nota(980, 0, 0.14, 0.12);
  }

  suoneria(si: boolean) {
    if (si === !!this.squillo) return;
    if (!si) { clearInterval(this.squillo!); this.squillo = null; return; }
    const giro = () => { for (let i = 0; i < 9; i++) this.nota(i % 2 ? 1050 : 860, i * 0.07, 0.068, 0.1, 'triangle'); };
    giro();
    this.squillo = setInterval(giro, 1900);
  }

  /** Battito guida per il massaggio cardiaco: 110 al minuto. */
  metronomo(si: boolean) {
    if (si === !!this.metro) return;
    if (!si) { clearInterval(this.metro!); this.metro = null; return; }
    this.metro = setInterval(() => this.nota(520, 0, 0.05, 0.1, 'triangle'), 60000 / 110);
  }

  parla(testo: string, chi: string) {
    if (!this.voce || !this.voci.length || !chi) return;
    try {
      speechSynthesis.cancel();
      const pulito = testo.replace(/\([^)]*\)/g, '').trim();
      if (!pulito) return;
      const u = new SpeechSynthesisUtterance(pulito);
      const nomi: Record<string, string[]> = { uomo: ['Luca', 'Reed', 'Rocko', 'Eddy'], ragazzo: ['Eddy', 'Reed', 'Luca'], anziano: ['Grandpa', 'Luca'], anziana: ['Grandma', 'Alice'], donna: ['Federica', 'Alice', 'Shelley'], ragazza: ['Emma', 'Flo', 'Alice', 'Sandy'] };
      const trovata = (nomi[chi] ?? []).map((n) => this.voci.find((v) => v.name.includes(n))).find(Boolean);
      const base = trovata ?? this.voci[0];
      u.voice = base; u.lang = 'it-IT'; u.volume = Math.min(1, this.volume * 1.2);
      const maschio = ['uomo', 'ragazzo', 'anziano'].includes(chi), adatta = trovata !== undefined;
      u.pitch = adatta ? 1 : maschio ? 0.6 : 1;
      u.rate = chi.startsWith('anzian') ? 0.95 : /!/.test(testo) ? 1.22 : 1.08;
      speechSynthesis.speak(u);
    } catch { /* la voce è un di più */ }
  }
  zitto() { try { speechSynthesis.cancel(); } catch { /* niente */ } }
}
