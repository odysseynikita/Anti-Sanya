// «Аквадискотека» — оригинальная смешная музыка на Web Audio (без файлов и чужих песен).
// Диско-бит, прыгающий бас, «казу»-мелодия, бульки пузырей и тонущий слайд-свисток.
(function () {
  const BPM = 124;
  const BEAT = 60 / BPM;
  const BAR = BEAT * 4;
  const BARS = 8; // длина цикла

  const N = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI → Гц
  // бас по долям (восьмые): C, C, Eb, F — «туц-туц» вверх-вниз по октаве
  const BASS = [36, 36, 39, 41, 36, 36, 43, 41];
  // мелодия «казу»: [такт, доля(в восьмых), длительность(в восьмых), нота]
  const MELODY = [
    [0, 0, 2, 72], [0, 2, 1, 75], [0, 3, 1, 72], [0, 4, 2, 77], [0, 6, 2, 75],
    [1, 0, 1, 72], [1, 1, 1, 72], [1, 2, 2, 70], [1, 4, 4, 67],
    [2, 0, 2, 72], [2, 2, 1, 75], [2, 3, 1, 77], [2, 4, 2, 79], [2, 6, 2, 82],
    [3, 0, 6, 79],
    [4, 0, 1, 84], [4, 1, 1, 82], [4, 2, 1, 79], [4, 3, 1, 77], [4, 4, 2, 75], [4, 6, 2, 77],
    [5, 0, 2, 72], [5, 2, 2, 75], [5, 4, 4, 72],
    [6, 0, 1, 77], [6, 1, 1, 77], [6, 2, 1, 77], [6, 3, 1, 79], [6, 4, 2, 75], [6, 6, 2, 72],
  ]; // такт 7 — «тонущий» слайд-свисток

  let noiseBuf = null;
  function noise(ctx) {
    if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function env(g, t, a, peak, dur, rel = 0.05) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function kick(ctx, out, t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    env(g, t, 0.002, 0.9, 0.18); o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
  }
  function hat(ctx, out, t, open) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise(ctx); f.type = "highpass"; f.frequency.value = 7000;
    env(g, t, 0.001, open ? 0.18 : 0.12, open ? 0.12 : 0.04, 0.02);
    s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 0.15);
  }
  function clap(ctx, out, t) {
    for (let i = 0; i < 3; i++) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), tt = t + i * 0.012;
      s.buffer = noise(ctx); f.type = "bandpass"; f.frequency.value = 1500; f.Q.value = 0.8;
      env(g, tt, 0.001, 0.35, i === 2 ? 0.14 : 0.02, 0.01);
      s.connect(f).connect(g).connect(out); s.start(tt); s.stop(tt + 0.16);
    }
  }
  function bass(ctx, out, t, note, dur) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = N(note);
    f.type = "lowpass"; f.Q.value = 6;
    f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(220, t + dur * 0.9);
    env(g, t, 0.005, 0.32, dur * 0.9);
    o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + dur);
  }
  // «казу»: пила с вибрато через два формантных фильтра — гнусаво и смешно
  function kazoo(ctx, out, t, note, dur) {
    const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g = ctx.createGain(), mix = ctx.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(N(note) * 0.97, t); o.frequency.linearRampToValueAtTime(N(note), t + 0.04);
    lfo.frequency.value = 6.5; lg.gain.value = N(note) * 0.018; lfo.connect(lg).connect(o.frequency);
    f1.type = "bandpass"; f1.frequency.value = 700; f1.Q.value = 3;
    f2.type = "bandpass"; f2.frequency.value = 1400; f2.Q.value = 4;
    mix.gain.value = 1;
    o.connect(f1).connect(mix); o.connect(f2).connect(mix);
    env(g, t, 0.02, 0.5, dur * 0.95, 0.04);
    mix.connect(g).connect(out);
    o.start(t); lfo.start(t); o.stop(t + dur); lfo.stop(t + dur);
  }
  // буль: синус, резко взлетающий вверх
  function bubble(ctx, out, t, base) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 3.2, t + 0.07);
    env(g, t, 0.003, 0.22, 0.08, 0.02); o.connect(g).connect(out); o.start(t); o.stop(t + 0.1);
  }
  // тонущий слайд-свисток: вниз на две октавы, с бульками в конце
  function sinking(ctx, out, t, dur) {
    const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
    o.type = "triangle"; o.frequency.setValueAtTime(N(88), t); o.frequency.exponentialRampToValueAtTime(N(62), t + dur * 0.85);
    lfo.frequency.value = 9; lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    env(g, t, 0.03, 0.28, dur * 0.85, 0.1); o.connect(g).connect(out);
    o.start(t); lfo.start(t); o.stop(t + dur); lfo.stop(t + dur);
    for (let i = 0; i < 6; i++) bubble(ctx, out, t + dur * 0.8 + i * 0.07, 380 + Math.random() * 300);
  }

  // расписать один такт номер bar, начиная с времени t
  function scheduleBar(ctx, out, t, bar) {
    for (let b = 0; b < 4; b++) {
      const bt = t + b * BEAT;
      kick(ctx, out, bt);
      hat(ctx, out, bt + BEAT / 2, b % 2 === 1);
      if (b % 2 === 1) clap(ctx, out, bt);
    }
    for (let e = 0; e < 8; e++) bass(ctx, out, t + e * BEAT / 2, BASS[e] + (bar % 4 === 2 ? 5 : 0), BEAT / 2);
    if (bar === 7) { sinking(ctx, out, t, BAR); return; }
    for (const [mb, pos, len, note] of MELODY) if (mb === bar) kazoo(ctx, out, t + pos * BEAT / 2, note, len * BEAT / 2);
    if (bar % 2 === 1) for (let i = 0; i < 3; i++) bubble(ctx, out, t + BAR - BEAT + i * 0.09, 420 + i * 140);
  }

  // ---------- живое воспроизведение ----------
  let ctx = null, master = null, timer = null, nextT = 0, bar = 0;
  function start() {
    if (timer) return;
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
    master.gain.exponentialRampToValueAtTime(0.42, ctx.currentTime + 0.3);
    nextT = ctx.currentTime + 0.08; bar = 0;
    const tick = () => {
      while (nextT < ctx.currentTime + 0.6) { scheduleBar(ctx, master, nextT, bar); nextT += BAR; bar = (bar + 1) % BARS; }
    };
    tick(); timer = setInterval(tick, 150);
    document.dispatchEvent(new CustomEvent("aqua-music", { detail: true }));
  }
  function stop() {
    if (!timer) return;
    clearInterval(timer); timer = null;
    const m = master; m.gain.cancelScheduledValues(ctx.currentTime);
    m.gain.setValueAtTime(m.gain.value, ctx.currentTime); m.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    setTimeout(() => m.disconnect(), 400);
    document.dispatchEvent(new CustomEvent("aqua-music", { detail: false }));
  }

  // офлайн-рендер для проверки (cycles циклов по 8 тактов)
  async function render(cycles = 1, sampleRate = 44100) {
    const len = Math.ceil((BAR * BARS * cycles + 0.5) * sampleRate);
    const oc = new OfflineAudioContext(2, len, sampleRate);
    const g = oc.createGain(); g.gain.value = 0.42; g.connect(oc.destination);
    for (let c = 0; c < cycles; c++) for (let b = 0; b < BARS; b++) scheduleBar(oc, g, 0.05 + (c * BARS + b) * BAR, b);
    return oc.startRendering();
  }

  window.aquaMusic = { start, stop, toggle: () => (timer ? stop() : start()), get playing() { return !!timer; }, render };
})();
