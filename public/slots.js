// Слоты «Однорукий Саня». Результат считает сервер, здесь только анимация.
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtN = (n) => Number(n).toLocaleString("ru-RU");
  const fmtT = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60); return m + ":" + String(s % 60).padStart(2, "0"); };

  const SYMS = {
    wr: { img: "slots/wr.webp", name: "Виндрейнджер" },
    storm: { img: "slots/storm.webp", name: "Шторм Спирит" },
    am: { img: "slots/am.webp", name: "Антимаг" },
    necro: { img: "slots/necro.webp", name: "Некрофос" },
    slark: { img: "slots/slark.webp", name: "Сларк" },
    wc: { emoji: "🚽", name: "Туалет Герасима" },
    boot: { emoji: "🥾", name: "Сапог" },
  };
  const KEYS = Object.keys(SYMS);
  const WIN_TEXT = {
    wr: ["🏹 ДЖЕКПОТ! ТРИ ВИНДРЕЙНДЖЕРА!", "Хоть кому-то в этой компании везёт."],
    storm: ["⚡ ТРИ ШТОРМА! ⚡", "Залетел в пятерых и… выжил?!"],
    am: ["🗡 ТРИ АНТИМАГА!", "Фармил 40 минут и наконец пригодился."],
    necro: ["🏆 ТОП-1 НЕКР БЕЛОЙ ЦЕРКВИ!", "Конкурентов в городе: 0. Выплата тоже легендарная."],
    wc: ["🚽 ТРИ ТУАЛЕТА!", "Герасим нашёл свёрток. В нём были MMR."],
    boot: ["🥾 ТРИ САПОГА!", "Пинки окупились."],
  };
  const LOSE = ["Мимо. Как Саня по крипам.", "Ничего. Совсем как у Сани в нетворсе.", "Пусто. Саппорт опять не дал вард.", "Не зашло. «В следующей катке зайдёт»."];
  const PAIR = ["Пара! Ставка ×1.5.", "Два из трёх — уже лучше, чем винрейт Сани.", "Пара. Скромно, но в плюс."];

  let bet = "50", st = null, busy = false, timer = 0, offset = 0;

  function symHTML(k, hit) {
    const s = SYMS[k];
    return '<div class="sym' + (s.emoji ? " e" : "") + (hit ? " hit" : "") + '">' + (s.emoji ? s.emoji : '<img src="' + s.img + '" alt="' + esc(s.name) + '">') + "</div>";
  }
  const rnd = () => KEYS[Math.floor(Math.random() * KEYS.length)];
  const symH = () => document.querySelector(".sym").offsetHeight;

  // начальные барабаны
  document.querySelectorAll(".reel .strip").forEach((s) => { s.innerHTML = symHTML(rnd()) + symHTML(rnd()) + symHTML(rnd()); });
  $("#lights").innerHTML = "<i></i>".repeat(10);

  // таблица выплат
  const PT = [["wr", "Виндрейнджер — джекпот", "×25"], ["storm", "Шторм Спирит", "×10"], ["am", "Антимаг", "×7"], ["necro", "Некрофос — ТОП-1 НЕКР", "×7"], ["wc", "Туалет Герасима", "×4"], ["boot", "Сапог", "×3"]];
  const icon = (k) => SYMS[k].emoji ? "<span>" + SYMS[k].emoji + "</span>" : '<img src="' + SYMS[k].img + '" alt="">';
  $("#paytable").innerHTML = PT.map(([k, n, x]) => '<div class="pay"><div class="ic">' + icon(k).repeat(3) + '</div><div class="nm">' + n + '</div><div class="x">' + x + "</div></div>").join("") +
    '<div class="pay"><div class="nm">Любые 2 одинаковых</div><div class="x">×1.5</div></div>' +
    '<div class="pay bad"><div class="ic">' + icon("slark").repeat(3) + '</div><div class="nm"><b>САНЯ ПИКНУЛ СЛАРКА</b> — сгорает весь банк</div><div class="x">−всё</div></div>';

  async function api(path, body) {
    const res = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || "Ошибка " + res.status); e.data = data; throw e; }
    return data;
  }
  function notice(t) { const n = $("#notice"); n.textContent = t; n.hidden = false; clearTimeout(notice.h); notice.h = setTimeout(() => (n.hidden = true), 3800); }

  function apply(s, animateBank) {
    const prev = st ? st.bank : null;
    st = s; if (s.now) offset = s.now - Date.now();
    const b = $("#bank");
    b.textContent = fmtN(s.bank);
    if (animateBank && prev !== null && prev !== s.bank) { b.className = ""; void b.offsetWidth; b.className = s.bank > prev ? "up" : "down"; }
    $("#rank").textContent = s.bank <= 0 ? "🪦 банкрот" : s.rank ? "🏆 #" + s.rank + " в топе" : "🏆 —";
    const top = $("#top");
    top.innerHTML = s.top && s.top.length ? s.top.map((r, i) => '<div class="lr' + (i < 3 ? " top" : "") + '"><span class="n">' + (i + 1) + '</span><span class="nm">' + (["🥇 ", "🥈 ", "🥉 "][i] || "") + esc(r.name) + '</span><span class="tm">' + fmtN(r.bank) + "</span></div>").join("") : '<div class="empty">Пока никто не крутил. Будь первым.</div>';
    renderSpin();
  }
  function renderSpin() {
    const btn = $("#spin");
    clearTimeout(timer);
    if (busy) { btn.disabled = true; btn.textContent = "КРУТИТСЯ…"; return; }
    if (st && st.bank <= 0) {
      const left = st.refillAt ? st.refillAt - (Date.now() + offset) : 0;
      if (left > 0) { btn.disabled = true; btn.textContent = "🔄 Калибровка +500 через " + fmtT(left); timer = setTimeout(renderSpin, 1000); return; }
      if (st.refillAt) { load(); }
    }
    btn.disabled = false; btn.textContent = "🎰 КРУТИТЬ";
  }
  async function load() { try { apply(await api("/api/slots")); } catch {} }

  // звук: щелчок при остановке барабана, если включена музыка сайта
  let actx = null, sound = false;
  try { sound = localStorage.getItem("antisanya-slots-sound") === "1"; } catch {}
  $("#mute").textContent = sound ? "🔊" : "🔇";
  $("#mute").onclick = () => { sound = !sound; $("#mute").textContent = sound ? "🔊" : "🔇"; try { localStorage.setItem("antisanya-slots-sound", sound ? "1" : "0"); } catch {} };
  function beep(freq, dur, type) {
    if (!sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
      o.type = type || "square"; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch {}
  }
  function fanfare(good) {
    const notes = good ? [523, 659, 784, 1046] : [392, 370, 349, 262];
    notes.forEach((f, i) => setTimeout(() => beep(f, good ? 0.16 : 0.35, good ? "square" : "sawtooth"), i * (good ? 120 : 260)));
  }

  function spinReel(reel, final, dur, delay) {
    return new Promise((done) => {
      const strip = reel.querySelector(".strip"), h = symH(), n = 18 + Math.floor(Math.random() * 6);
      const cur = [...strip.children].slice(0, 3).map((c) => c.outerHTML).join("");
      let html = cur;
      for (let i = 0; i < n; i++) html += symHTML(rnd());
      html += symHTML(rnd()) + symHTML(final, false) + symHTML(rnd());
      strip.innerHTML = html;
      const total = strip.children.length;
      strip.style.transition = "none"; strip.style.transform = "translateY(0)";
      void strip.offsetHeight;
      setTimeout(() => {
        strip.classList.add("blur");
        strip.style.transition = "transform " + dur + "ms cubic-bezier(.15,.75,.25,1.04)";
        strip.style.transform = "translateY(" + -(total - 3) * h + "px)";
        setTimeout(() => strip.classList.remove("blur"), dur * 0.75);
        setTimeout(() => {
          // оставляем только видимые три символа
          const keep = [...strip.children].slice(total - 3).map((c) => c.outerHTML).join("");
          strip.style.transition = "none"; strip.innerHTML = keep; strip.style.transform = "translateY(0)";
          beep(220 + Math.random() * 60, 0.06);
          done();
        }, dur + 30);
      }, delay);
    });
  }
  function coins(n) {
    for (let i = 0; i < n; i++) {
      const c = document.createElement("div");
      c.className = "coin"; c.textContent = Math.random() < 0.8 ? "🪙" : "💰";
      c.style.left = Math.random() * 100 + "vw"; c.style.animationDelay = Math.random() * 0.6 + "s"; c.style.animationDuration = 1.1 + Math.random() * 0.8 + "s";
      document.body.appendChild(c); setTimeout(() => c.remove(), 2600);
    }
  }
  function showResult(r) {
    const box = $("#result"), m = $("#machine");
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    box.hidden = false;
    if (r.event === "slark") {
      box.className = "result slark"; m.classList.add("slark");
      box.innerHTML = "🐟 САНЯ ПИКНУЛ СЛАРКА 🐟<small>Аквадискотека забрала весь банк: −" + fmtN(-r.win) + " MMR. Бот уже сообщил в чат.</small>";
      fanfare(false);
    } else if (r.event === "triple" || r.event === "jackpot") {
      const t = WIN_TEXT[r.reels[0]];
      box.className = "result win"; m.classList.add("win");
      box.innerHTML = esc(t[0]) + "<small>+" + fmtN(r.win + r.bet) + " MMR. " + esc(t[1]) + (r.event === "jackpot" ? " Бот уже растрезвонил в чат." : "") + "</small>";
      coins(r.event === "jackpot" ? 40 : 18); fanfare(true);
    } else if (r.event === "pair") {
      box.className = "result win"; m.classList.add("win");
      box.innerHTML = "✨ ПАРА!<small>+" + fmtN(r.win + r.bet) + " MMR. " + esc(pick(PAIR)) + "</small>";
      coins(6); beep(784, 0.12);
    } else {
      box.className = "result lose";
      box.innerHTML = esc(pick(LOSE)) + " −" + fmtN(r.bet) + " MMR";
    }
    // подсветка выигрышных символов
    const mids = [...document.querySelectorAll(".reel .strip")].map((s) => s.children[1]);
    const [a, b, c] = r.reels;
    mids.forEach((el, i) => {
      const k = r.reels[i];
      const hit = (r.event !== "lose") && ((a === b && b === c) || r.reels.filter((x) => x === k).length >= 2);
      el.classList.toggle("hit", hit);
    });
  }

  async function spin() {
    if (busy || (st && st.bank <= 0)) return;
    busy = true; renderSpin();
    $("#result").hidden = true; $("#machine").classList.remove("win", "slark"); $("#machine").classList.add("spinning");
    const lever = $("#lever"); lever.classList.add("pull"); setTimeout(() => lever.classList.remove("pull"), 300);
    let r;
    try { r = await api("/api/slots/spin", { bet }); }
    catch (e) { busy = false; $("#machine").classList.remove("spinning"); if (e.data && e.data.bank !== undefined) apply(e.data); notice(e.message); renderSpin(); return; }
    const reels = [...document.querySelectorAll(".reel")];
    await Promise.all(r.reels.map((k, i) => spinReel(reels[i], k, 1100 + i * 450, i * 90)));
    $("#machine").classList.remove("spinning");
    busy = false;
    showResult(r);
    apply(r, true);
  }

  $("#bets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-bet]"); if (!b || busy) return;
    bet = b.dataset.bet;
    document.querySelectorAll("#bets button").forEach((x) => x.classList.toggle("on", x === b));
  });
  $("#spin").onclick = spin;
  $("#lever").onclick = spin;
  addEventListener("keydown", (e) => { if (e.code === "Space" && e.target.tagName !== "INPUT") { e.preventDefault(); spin(); } });
  load();
})();
