// «Пнуть Саню»: общий Сларк на 100 пинков, сапог, смерть и воскрешение.
(() => {
  const SAYS = ["ай!", "я сплитпушил", "это лаги", "репорт!", "саппорт не дал вард", "ну у них контрпик", "мама, я фидил", "за что?!", "в следующей катке зайдёт", "я на минутку", "ЗА ДЕТЕЙ ВИЛЬНЮСА"];
  const POWS = ["БАМ!", "БДЫЩ!", "ХРЯСЬ!", "ПЫЩ!", "ШМЯК!", "ТЫДЫЩ!"];
  let st = null, timer = 0, offset = 0;
  const fmtT = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const now = () => Date.now() + offset;
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };

  function apply(s) {
    st = s; offset = s.now ? s.now - Date.now() : offset;
    if (st.wait > 0) st.readyAt = now() + st.wait; else st.readyAt = 0;
    render();
  }
  function render() {
    if (!st) return;
    const dead = st.hp <= 0 && st.deadUntil > now();
    const pct = dead ? 0 : st.hp / st.max * 100;
    const bar = $("#kick-bar");
    bar.style.width = pct + "%";
    bar.className = pct <= 15 ? "low" : pct <= 50 ? "mid" : "";
    $("#kick-hptext").textContent = dead ? "💀 0 / " + st.max : "❤️ " + st.hp + " / " + st.max + (st.hp <= 10 ? " · Сларк при смерти" : " пинков до смерти");
    $("#kick-sub").textContent = dead
      ? "Смерть №" + st.deaths + " · добил: " + (st.killer || "кто-то")
      : "Пинков от тебя: " + st.mine + " · Всего: " + st.total.toLocaleString("ru-RU") + (st.deaths ? " · Сларк умирал " + st.deaths + " " + plural(st.deaths, "раз", "раза", "раз") : "");
    const sl = $("#kick-slark");
    sl.hidden = dead; $("#kick-grave").hidden = !dead; $("#kick-dead").hidden = !dead;
    sl.classList.toggle("hurt1", st.hp <= 70 && st.hp > 40);
    sl.classList.toggle("hurt2", st.hp <= 40 && st.hp > 10);
    sl.classList.toggle("hurt3", st.hp <= 10);
    $("#kick-title").innerHTML = dead ? "💀 СЛАРК <b>ПОГИБ</b>" : "🥾 ПНУТЬ <b>САНЮ</b>";
    $("#kick-graven").textContent = st.deaths + "-й раз";
    if (dead) $("#kick-dead").innerHTML = "Сларк возродится в таверне через <b>" + fmtT(st.deadUntil - now()) + "</b>.<br>Пока можно подписать запрет Сларка, чтобы он больше не возвращался.";
    const btn = $("#kick-btn"), wait = st.readyAt ? st.readyAt - now() : 0;
    btn.hidden = dead; $("#kick-pet").hidden = !dead;
    btn.disabled = wait > 0;
    btn.textContent = wait > 0 ? "🥾 Сапог перезаряжается: " + fmtT(wait) : st.hp <= 10 ? "🥾 ДОБИТЬ" : "🥾 ПНУТЬ";
    $("#kick-left").textContent = dead ? "· Сларк мёртв 🪦" : "· осталось " + st.hp + " " + plural(st.hp, "пинок", "пинка", "пинков");
    // таймер обратного отсчёта
    clearTimeout(timer);
    if ((dead || wait > 0) && !$("#kick-modal").hidden) timer = setTimeout(() => { if (dead && st.deadUntil <= now()) load(); else render(); }, 1000);
  }
  async function load() { try { apply(await api("/api/kick")); } catch {} }

  function fx(text, cls, x, y) {
    const d = document.createElement("div");
    d.className = "kick-fx" + (cls ? " " + cls : ""); d.textContent = text;
    d.style.left = x + "px"; d.style.top = y + "px";
    $("#kick-stage").appendChild(d);
    setTimeout(() => d.remove(), cls === "say" ? 1900 : 950);
  }
  let actx = null;
  function thud() {
    try {
      if (window.aquaMusic && !aquaMusic.playing) return; // звук только если музыка сайта включена
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.25);
    } catch {}
  }
  function animate(killed) {
    const boot = $("#kick-boot"), sl = $("#kick-slark");
    boot.classList.remove("go"); void boot.offsetWidth; boot.classList.add("go");
    setTimeout(() => {
      thud();
      sl.classList.remove("hit"); void sl.offsetWidth; sl.classList.add("hit");
      const w = $("#kick-stage").clientWidth;
      fx(POWS[Math.floor(Math.random() * POWS.length)], "", w / 2 - 90, 120);
      fx("−1", "dmg", w / 2 + 50, 60);
      fx(killed ? "передайте маме, что я фидил" : SAYS[Math.floor(Math.random() * SAYS.length)], "say", w / 2 - 40, 10);
    }, 200);
  }

  async function doKick() {
    if (!st || $("#kick-btn").disabled) return;
    const b = $("#kick-btn"); b.disabled = true;
    try {
      const r = await api("/api/kick", { method: "POST", body: "{}" });
      animate(r.killed);
      setTimeout(() => apply(r), r.killed ? 900 : 450);
      if (r.killed) notice("💀 Ты добил Саниного Сларка! Бот уже разнёс новость.");
    } catch (e) {
      notice(e.message);
      load();
    }
  }

  const modal = $("#kick-modal");
  const open = () => { modal.hidden = false; load(); };
  const close = () => { modal.hidden = true; clearTimeout(timer); };
  $("#kick-open").onclick = open;
  $("#kick-close").onclick = close;
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  $("#kick-btn").onclick = doKick;
  $("#kick-slark").addEventListener("click", doKick);
  $("#kick-pet").onclick = () => close();
  addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (e.key === "Escape") close();
    if (e.code === "Space") { e.preventDefault(); doKick(); }
  });
  if (location.hash === "#kick") open();
  load();
})();
