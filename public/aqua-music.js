// «Аквадискотека» — клоунская цирковая музыка на Web Audio (своя аранжировка, без файлов).
// Туба «умпа-умпа», каллиоп (цирковой орган) с хроматическими спусками, клаксон,
// слайд-свисток, тарелки и грустный тромбон «ва-ва-ва-вааа» в конце каждого круга.
(function () {
  const BPM = 168;
  const Q = 60 / BPM;        // четверть
  const BARQ = 2;            // размер 2/4
  const BARS = 16;
  const LOOP = BARS * BARQ * Q;
  const N = (n) => 440 * Math.pow(2, (n - 69) / 12);

  // аккорды по тактам: [бас-тоника, бас-квинта, ноты аккорда]
  const CH = {
    C: [48, 43, [60, 64, 67]], F: [41, 48, [60, 65, 69]],
    G7: [43, 50, [59, 62, 65]], E7: [40, 47, [62, 64, 68]],
  };
  const PROG = ["C", "C", "C", "F", "G7", "C", "G7", "C", "C", "E7", "F", "G7", "C", "G7", null, null];

  // мелодия каллиопа: [начало в четвертях, длительность, нота]
  const LEAD = [
    [0, .5, 79], [.5, .5, 78], [1, 1, 79],
    [2, .5, 76], [2.5, .5, 75], [3, 1, 76],
    [4, .5, 72], [4.5, .5, 71], [5, 1, 72],
    [6, .5, 69], [6.5, .5, 68], [7, .5, 69],
    [8, .25, 71], [8.25, .25, 72], [8.5, .25, 74], [8.75, .25, 76], [9, .25, 77], [9.25, .25, 79], [9.5, .25, 81], [9.75, .25, 83],
    [10, 1, 84], [11, 1, 79],
    [12, .5, 76], [12.5, .5, 74], [13, .5, 72], [13.5, .5, 71],
    [14, 1, 72],
    [16, .5, 76], [16.5, .5, 77], [17, .5, 78], [17.5, .5, 79],
    [18, .5, 80], [18.5, .5, 81], [19, .5, 82], [19.5, .5, 83],
    [20, .5, 84], [20.5, .5, 83], [21, .5, 81], [21.5, .5, 79],
    [22, .5, 77], [22.5, .5, 76], [23, .5, 74], [23.5, .5, 72],
  ];
  const HONKS = [7.5, 26, 26.5];
  const CYMBALS = [14, 24];
  // грустный тромбон: [начало, длительность, нота]
  const TROMBONE = [[28, .75, 67], [28.75, .75, 66], [29.5, .75, 65], [30.25, 1.75, 64]];

  let noiseBuf = null;
  function noise(ctx) {
    if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function env(g, t, a, peak, dur, rel = 0.04) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function osc(ctx, type, freq, t, dur) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    o.start(t); o.stop(t + dur + 0.05); return o;
  }

  // туба: «умпа»
  function tuba(ctx, out, t, note) {
    const dur = Q * 0.55, o = osc(ctx, "square", N(note), t, dur), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "lowpass"; f.frequency.value = 520; f.Q.value = 2;
    env(g, t, 0.01, 0.42, dur, 0.06); o.connect(f).connect(g).connect(out);
  }
  // органный «чпок» аккорда на слабую долю
  function stab(ctx, out, t, notes) {
    const dur = Q * 0.32, f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "lowpass"; f.frequency.value = 2600;
    env(g, t, 0.005, 0.11, dur, 0.03); f.connect(g).connect(out);
    for (const n of notes) { osc(ctx, "square", N(n), t, dur).connect(f); osc(ctx, "triangle", N(n + 12), t, dur).connect(f); }
  }
  // каллиоп: квадрат + синус октавой выше, вибрато
  function calliope(ctx, out, t, note, dur) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    f.type = "lowpass"; f.frequency.value = 3800;
    lfo.frequency.value = 6; lg.gain.value = N(note) * 0.012; lfo.connect(lg);
    const a = osc(ctx, "square", N(note), t, dur), b = osc(ctx, "sine", N(note + 12), t, dur);
    lg.connect(a.frequency); lg.connect(b.frequency);
    const ga = ctx.createGain(); ga.gain.value = 0.55; a.connect(ga).connect(f); b.connect(f);
    lfo.start(t); lfo.stop(t + dur + 0.05);
    env(g, t, 0.008, 0.24, dur * 0.92, 0.03); f.connect(g).connect(out);
  }
  // клаксон «пуп-пуп»
  function honk(ctx, out, t) {
    const dur = 0.2, f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "bandpass"; f.frequency.value = 950; f.Q.value = 1.4;
    for (const fr of [330, 415]) {
      const o = osc(ctx, "square", fr * 1.06, t, dur); o.frequency.exponentialRampToValueAtTime(fr * 0.94, t + dur); o.connect(f);
    }
    env(g, t, 0.004, 0.5, dur, 0.05); f.connect(g).connect(out);
  }
  // тарелка
  function cymbal(ctx, out, t) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise(ctx); f.type = "highpass"; f.frequency.value = 5000;
    env(g, t, 0.002, 0.28, 0.9, 0.7); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 1);
  }
  // малый барабан
  function snare(ctx, out, t, vol = 0.22) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise(ctx); f.type = "bandpass"; f.frequency.value = 2200; f.Q.value = 0.7;
    env(g, t, 0.001, vol, 0.09, 0.05); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 0.12);
  }
  // слайд-свисток: вверх и вниз
  function slideWhistle(ctx, out, t, dur) {
    const o = osc(ctx, "sine", N(67), t, dur), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.frequency.exponentialRampToValueAtTime(N(91), t + dur * 0.45);
    o.frequency.exponentialRampToValueAtTime(N(64), t + dur);
    lfo.frequency.value = 7; lg.gain.value = 14; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.05);
    env(g, t, 0.03, 0.3, dur, 0.08); o.connect(g).connect(out);
  }
  // грустный тромбон с «вау»-фильтром; последняя нота дрожит
  function trombone(ctx, out, t, note, dur, last) {
    const o = osc(ctx, "sawtooth", N(note), t, dur), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "lowpass"; f.Q.value = 5;
    f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(1500, t + 0.12); f.frequency.exponentialRampToValueAtTime(700, t + dur);
    if (last) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(N(note) * 0.04, t + dur * 0.6);
      lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.05);
      o.frequency.exponentialRampToValueAtTime(N(note) * 0.97, t + dur);
    }
    env(g, t, 0.03, 0.4, dur * 0.95, last ? 0.4 : 0.06); o.connect(f).connect(g).connect(out);
  }

  // расписать такт bar, начиная с времени t
  function scheduleBar(ctx, out, t, bar) {
    const ch = PROG[bar];
    if (ch) {
      const [root, fifth, notes] = CH[ch];
      tuba(ctx, out, t, root); stab(ctx, out, t + Q / 2, notes);
      tuba(ctx, out, t + Q, fifth); stab(ctx, out, t + Q * 1.5, notes);
      snare(ctx, out, t + Q, 0.12);
    }
    const q0 = bar * BARQ, q1 = q0 + BARQ, at = (q) => t + (q - q0) * Q;
    for (const [q, d, n] of LEAD) if (q >= q0 && q < q1) calliope(ctx, out, at(q), n, d * Q);
    for (const q of HONKS) if (q >= q0 && q < q1) honk(ctx, out, at(q));
    for (const q of CYMBALS) if (q >= q0 && q < q1) cymbal(ctx, out, at(q));
    for (const [q, d, n] of TROMBONE) if (q >= q0 && q < q1) trombone(ctx, out, at(q), n, d * Q, q === 30.25);
    if (bar === 12) slideWhistle(ctx, out, t, Q * 2);
    if (bar === 13) { snare(ctx, out, t + Q * 1.25); snare(ctx, out, t + Q * 1.5); }
  }

  // ---------- живое воспроизведение ----------
  const BARDUR = BARQ * Q;
  let ctx = null, master = null, timer = null, nextT = 0, bar = 0;
  function start() {
    if (timer) return;
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
    master.gain.exponentialRampToValueAtTime(0.65, ctx.currentTime + 0.2);
    nextT = ctx.currentTime + 0.08; bar = 0;
    const tick = () => {
      while (nextT < ctx.currentTime + 0.5) { scheduleBar(ctx, master, nextT, bar); nextT += BARDUR; bar = (bar + 1) % BARS; }
    };
    tick(); timer = setInterval(tick, 120);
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
  async function render(cycles = 1, sampleRate = 44100) {
    const len = Math.ceil((LOOP * cycles + 1) * sampleRate);
    const oc = new OfflineAudioContext(2, len, sampleRate);
    const g = oc.createGain(); g.gain.value = 0.65; g.connect(oc.destination);
    for (let c = 0; c < cycles; c++) for (let b = 0; b < BARS; b++) scheduleBar(oc, g, 0.05 + (c * BARS + b) * BARDUR, b);
    return oc.startRendering();
  }

  const resume = () => { if (ctx && ctx.state !== "running") return ctx.resume(); };
  window.aquaMusic = {
    start, stop, resume, render,
    toggle: () => (timer ? stop() : start()),
    get playing() { return !!timer; },
    // браузер ещё не разрешил звук (нужно первое касание)
    get blocked() { return !!timer && !!ctx && ctx.state !== "running"; },
  };
})();
