import { Linea, type Rumore } from './linea.ts';

/** Suoni sintetizzati al momento (nessun file) e voce di sistema del dispositivo. Tutto parte dal primo tocco. */
export class Audio112 {
  private c: AudioContext | null = null;
  private uscita!: GainNode;
  private squillo: ReturnType<typeof setInterval> | null = null;
  private metro: ReturnType<typeof setTimeout> | null = null;
  private pioggia: GainNode | null = null;
  private linea: Linea | null = null;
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
      this.linea = new Linea(this.c, this.uscita);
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
    this.meteo(this.cielo);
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

  private lunghi = new Set<AudioScheduledSourceNode>();
  private tieni(s: AudioScheduledSourceNode) { this.lunghi.add(s); s.addEventListener('ended', () => this.lunghi.delete(s)); }
  /** Rumore filtrato che scorre da una frequenza all'altra: acqua, vapore, passi. */
  private flusso(dur: number, vol: number, da: number, a: number, q = 0.9, tra = 0) {
    const c = this.c!, t = c.currentTime + tra, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.rumore(dur, () => Math.random() * 2 - 1);
    f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(da, t); f.frequency.linearRampToValueAtTime(a, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.12, dur * 0.2)); g.gain.setValueAtTime(vol, t + dur * 0.72); g.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(f).connect(g).connect(this.uscita); s.start(t); this.tieni(s);
  }
  /** La pompa della macchinetta. */
  private ronzio(dur: number, vol: number) {
    const c = this.c!, t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = 100; f.type = 'lowpass'; f.frequency.value = 480;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.15); g.gain.setValueAtTime(vol, t + dur - 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f).connect(g).connect(this.uscita); o.start(t); o.stop(t + dur); this.tieni(o);
  }
  /** Interrompe i suoni lunghi quando si va via a metà. */
  ferma() { for (const s of this.lunghi) try { s.stop(); } catch { /* non ancora partito */ } this.lunghi.clear(); }

  suona(n: 'urto2' | 'tasto' | 'versa' | 'rotola' | 'scrive' | 'straccio' | 'clic' | 'aggancia' | 'radio' | 'arrivo' | 'errore' | 'preso' | 'urto' | 'tromba' | 'sorso' | 'bip' | 'due' | 'lungo' | 'fischio' | 'sedia' | 'passo' | 'macchina' | 'getto' | 'scarico' | 'acqua' | 'ops' | 'russa' | 'sobbalzo' | 'spinta' | 'gracchia') {
    if (!this.c) return;
    if (n === 'clic') { this.fruscio(0.03, 0.25, 3000); this.nota(180, 0, 0.02, 0.12, 'square'); }
    else if (n === 'tasto') this.fruscio(0.022, 0.05 + Math.random() * 0.05, 2300 + Math.random() * 1500);
    else if (n === 'urto2') { this.fruscio(0.05, 0.2, 700); this.nota(130, 0, 0.05, 0.12, 'triangle'); }
    else if (n === 'versa') { this.flusso(1.3, 0.16, 1500, 600, 1.4); this.nota(240, 0.02, 0.09, 0.14, 'triangle'); this.nota(1700, 0.03, 0.05, 0.05, 'triangle'); }
    else if (n === 'rotola') for (let i = 0; i < 9; i++) this.nota(900 - i * 18, i * i * 0.011 + i * 0.03, 0.012, 0.05 * (1 - i / 10), 'square');
    else if (n === 'scrive') for (let i = 0; i < 9; i++) this.flusso(0.11, 0.045, 3200, 4200, 0.7, i * 0.19);
    else if (n === 'straccio') for (let i = 0; i < 5; i++) this.flusso(0.2, 0.08, 700, 1100, 0.6, i * 0.24);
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
    else if (n === 'sedia') { this.flusso(0.5, 0.16, 420, 700); this.nota(96, 0.04, 0.1, 0.1, 'triangle'); }
    else if (n === 'passo') { this.flusso(0.1, 0.13, 220, 140); this.nota(74, 0, 0.06, 0.1); }
    else if (n === 'macchina') { this.flusso(4.2, 0.13, 260, 320, 6); this.ronzio(4.2, 0.05); this.flusso(3.4, 0.05, 1900, 2600, 1, 0.7); }
    else if (n === 'getto') { this.flusso(2.7, 0.10, 1500, 1050, 1.6); this.flusso(2.7, 0.07, 520, 380, 3); }
    else if (n === 'scarico') { this.flusso(1.9, 0.26, 900, 260, 0.7); }
    else if (n === 'acqua') this.flusso(2.2, 0.1, 2600, 2300, 0.6);
    else if (n === 'ops') { this.flusso(1.8, 0.10, 1300, 700, 1.6); [392, 370, 349, 262].forEach((f, i) => this.nota(f, 1.5 + i * 0.24, i === 3 ? 0.7 : 0.2, 0.1, 'triangle')); }
    else if (n === 'russa') { this.flusso(1.1, 0.13, 130, 210, 5); this.flusso(0.9, 0.05, 700, 500, 2, 1.5); }
    else if (n === 'spinta') this.nota(150, 0, 0.09, 0.2);
    else if (n === 'gracchia') { this.fruscio(0.22, 0.16, 1700); this.nota(990, 0.2, 0.06, 0.06, 'square'); this.nota(1320, 0.28, 0.08, 0.06, 'square'); }
    else if (n === 'sobbalzo') { this.fruscio(0.18, 0.3, 500); this.nota(620, 0.05, 0.08, 0.06); }
    else this.nota(980, 0, 0.14, 0.12);
  }

  suoneria(si: boolean) {
    if (si === !!this.squillo) return;
    if (!si) { clearInterval(this.squillo!); this.squillo = null; return; }
    const giro = () => { for (let i = 0; i < 9; i++) this.nota(i % 2 ? 1050 : 860, i * 0.07, 0.068, 0.1, 'triangle'); };
    giro();
    this.squillo = setInterval(giro, 1900);
  }

  /** Chi massaggia conta ad alta voce: si sente il suo ritmo, non quello giusto. 0 = silenzio. */
  metronomo(bpm: number) {
    this.bpm = bpm;
    if (!bpm || this.metro) return;
    const giro = () => {
      if (!this.bpm) { this.metro = null; return; }
      this.nota(this.bpm >= 100 && this.bpm <= 120 ? 540 : 400, 0, 0.05, 0.1, 'triangle');
      this.metro = setTimeout(giro, 60000 / Math.max(40, this.bpm));
    };
    giro();
  }
  private bpm = 0;

  prepara(rumori: Rumore[]) { this.linea?.prepara(rumori); }
  /** Quello che si sente nella cornetta oltre alla voce. */
  sottofondo(chi: string, rumori: Rumore[], mentreParla: boolean) { this.linea?.senti(chi, rumori, mentreParla); }

  /** Pioggia sui vetri, silenzio ovattato della neve e della nebbia, botti in lontananza. */
  meteo(m: string) {
    this.cielo = m;
    if (this.c && this.pioggia) this.pioggia.gain.setTargetAtTime(m === 'pioggia' ? 0.05 : m === 'neve' || m === 'nebbia' ? 0.006 : 0.002, this.c.currentTime, 0.4);
  }
  private cielo = 'pioggia';
  /** Il tuono arriva qualche secondo dopo il lampo: più è lontano, più tarda e più è cupo. */
  tuono(vicino: number) {
    if (!this.c) return;
    const c = this.c, t = c.currentTime + 1.2 + (1 - vicino) * 4.5, dur = 3.6 + Math.random() * 2.2, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    let u = 0, onda = 0, meta = 0.6;
    s.buffer = this.rumore(dur, (i) => { if (i % 4200 === 0) meta = 0.25 + Math.random() * 0.75; onda += (meta - onda) * 0.0006; u = u * 0.996 + (Math.random() * 2 - 1) * 0.09; return u * onda; });
    f.type = 'lowpass'; f.frequency.setValueAtTime(110 + vicino * 190, t); f.frequency.linearRampToValueAtTime(60, t + dur);
    const v = 0.16 + vicino * 0.32;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.12 + (1 - vicino) * 0.5); g.gain.setTargetAtTime(0, t + dur * 0.35, dur * 0.2);
    s.connect(f).connect(g).connect(this.uscita); s.start(t); this.tieni(s);
  }
  /** Un botto lontano; `vicino` da 0 a 1. */
  botto(vicino: number) { if (!this.c) return; this.fruscio(0.5 + vicino * 0.5, 0.05 + vicino * 0.16, 90 + Math.random() * 60); if (vicino > 0.5) this.fruscio(0.7, 0.02, 3200); }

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
