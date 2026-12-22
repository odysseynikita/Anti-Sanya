// Симулятор Саниного Сларка: продержись до 9:00. Не продержишься.
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const fmt = (sec) => Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  async function api(path, body) {
    const res = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Ошибка " + res.status);
    return data;
  }
  function notice(text) {
    const n = $("#notice"); n.textContent = text; n.hidden = false;
    clearTimeout(notice.t); notice.t = setTimeout(() => (n.hidden = true), 4000);
  }

  // ---------- константы ----------
  const SPEED = 7.5;          // игровых секунд в реальной
  const AQUA = 540;           // 9:00
  const P_MAX = 440;

  const IMG = {};
  for (const k of ["satyr", "centaur", "boar", "troll", "warlock", "dj"]) { IMG[k] = new Image(); IMG[k].src = "game/" + k + ".svg"; }
  IMG.slark = new Image(); IMG.slark.src = "art/slark.webp";
  IMG.bg = new Image(); IMG.bg.onload = () => { if (!G || !G.running) draw(); }; IMG.bg.src = "game/arena.jpg";

  const DEF = {
    satyr:   { name: "Сатир-токсик",     hp: 110, speed: 95,  r: 38, size: 100,  dmg: 16, says: ["ИЗИ", "ИЗИ ИЗИ", "РЕПОРТ САНЮ", "GG", "?"] },
    centaur: { name: "Кентавр-репортёр", hp: 260, speed: 90,  r: 46, size: 120,  dmg: 42, says: ["РЕПОРТ", "кинул репорт ещё на пике", "в боты иди"] },
    boar:    { name: "Кабан-хилер",      hp: 230, speed: 85,  r: 42, size: 108,  dmg: 9,  says: ["хилю всех кроме тебя", "+хил", "принципиально"] },
    troll:   { name: "Тролль с двача",   hp: 200, speed: 100, r: 40, size: 104,  dmg: 11, says: [">сажа", ">саня", ">сларк", "бамп"] },
    warlock: { name: "Колдун-фармила",   hp: 900, speed: 52,  r: 52, size: 132, dmg: 34, says: ["я сплитпушил", "40:00 фарма", "ещё одна пачка"] },
    dj:      { name: "Диджей аквадискотеки", hp: 1e9, speed: 210, r: 80, size: 230, dmg: 9999, says: ["🪩 ВХОД СВОБОДНЫЙ", "ВЫХОД ЧЕРЕЗ ТАВЕРНУ", "СЛЕДУЮЩИЙ ТРЕК — ТВОЙ"] },
  };
  // [игровая секунда, кто приходит]
  const WAVES = [
    [2, ["satyr"]], [55, ["satyr"]], [95, ["centaur"]], [150, ["satyr", "boar"]], [205, ["troll"]],
    [260, ["warlock"]], [315, ["centaur", "satyr"]], [370, ["troll", "boar"]], [420, ["satyr", "satyr"]],
    [470, ["centaur", "warlock"]], [505, ["troll", "satyr"]],
  ];
  const TOASTS = [
    [95, "🐎 Пришёл Кентавр-репортёр. Репорт уже в пути", "info"],
    [150, "🐗 Кабан-хилер будет лечить всех, кроме тебя", "info"],
    [205, "👺 Тролль с двача: сейчас будет сажа", "info"],
    [260, "🧙 Колдун-фармила. Фармил 40 минут, пришёл за тобой", "info"],
    [420, "⏳ До аквадискотеки 2 минуты"],
    [480, "🪩 9:00 БЛИЗКО! НА ЛИНИЮ ИДУТ ВСЕ"],
    [520, "🪩 АКВАДИСКОТЕКА ЧЕРЕЗ 20 СЕКУНД"],
  ];
  const WHY = {
    satyr: ["Сатир-токсик написал «ИЗИ» 40 раз, и Саня поверил.", "Затоксичили капслоком. Сларк ушёл в мут навсегда."],
    centaur: ["Кентавр-репортёр затоптал. Репорт уже в пути.", "Кентавр разогнался. Сларк не успел даже написать «лаги»."],
    boar: ["Кабан лечил врагов, пока они тебя били. Тебя не лечил. Принципиально.", "Умер от кабана-хилера. Да, от хилера."],
    troll: ["Ничего не видел из-за постов «>сажа». Умер на ощупь.", "Тролль с двача победил. Это мы."],
    warlock: ["Прыгнул в Колдуна-фармилу. Колдун даже не заметил.", "Колдун фармил 40 минут, и последней пачкой был ты."],
    dj: ["Пришёл на аквадискотеку без приглашения. Диджей поставил клоунский трек, и Сларк утонул в танцполе.", "9:00. Аквадискотека. Всё по расписанию."],
    pact: ["Тёмный пакт сработал. По Сане, как всегда."],
    gerasim: ["Прятался в углу. Приплыл Герасим и смыл Сларка.", "Герасим заметил подозрительный свёрток в углу. Свёртком был ты."],
  };
  const ACH = [
    (s) => "«Кормушка». Отдал врагам " + Math.round(s.sec * 0.9 + 120) + " золота за " + fmt(s.sec),
    () => "«Сплитпушер». Ни разу не помог команде",
    () => "«ТОП-1 НЕКР БЕЛОЙ ЦЕРКВИ». Конкурентов: 0",
    () => "«Мокрое дело». Сларк снова в Красной книге",
    () => "«Гарри Луддини». Исчез, но не вовремя",
    (s) => s.kills ? "«Случайность». Убил " + s.kills + " и сам удивился" : "«Пацифист». Не убил никого",
    () => "«Герасим одобряет». Утонул красиво",
  ];

  // ---------- холст ----------
  const cv = $("#cv"), ctx = cv.getContext("2d");
  let W = 720, H = 1120, scale = 1, dpr = 1;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    const aspect = innerWidth / innerHeight;
    H = 1000; W = Math.max(560, Math.min(1700, Math.round(H * aspect)));
    scale = Math.min(cv.width / W, cv.height / H);
    if (G && G.p) { G.p.x = Math.min(G.p.x, W - 40); G.p.y = Math.min(G.p.y, H - 40); }
    if (!G || !G.running) draw();
  }
  addEventListener("resize", resize);

  // ---------- ввод ----------
  const keys = new Set();
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    keys.add(k);
    if (!G || !G.running) return;
    if (k === "q" || k === "й" || k === " ") { jump(); e.preventDefault(); }
    if (k === "e" || k === "у") pact();
    if (k === "r" || k === "к") dance();
  });
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => keys.clear());

  // во время игры страница не должна ни скроллиться, ни масштабироваться, ни «оттягиваться»
  const blockTouch = (e) => { if (G && G.running && e.cancelable) e.preventDefault(); };
  for (const ev of ["touchstart", "touchmove", "touchend"]) document.addEventListener(ev, blockTouch, { passive: false });
  for (const ev of ["gesturestart", "gesturechange", "dblclick", "contextmenu"]) document.addEventListener(ev, blockTouch, { passive: false });

  const keepScrolled = () => { if (window.scrollY < 1) window.scrollTo(0, 1); };
  addEventListener("scroll", () => { if (G && G.running) keepScrolled(); }, { passive: true });
  // открыто как мини-приложение Telegram: разворачиваем и выключаем «свайп вниз — закрыть»
  const TG = window.Telegram && window.Telegram.WebApp;
  if (TG && TG.initData) {
    try { TG.ready(); TG.expand(); TG.disableVerticalSwipes && TG.disableVerticalSwipes(); TG.setHeaderColor && TG.setHeaderColor("#07090c"); } catch {}
  }

  const joy = { id: null, x: 0, y: 0, dx: 0, dy: 0 };
  const joyEl = $("#joy"), knob = joyEl.querySelector("i");
  cv.addEventListener("pointerdown", (e) => {
    if (!G || !G.running || joy.id !== null || e.pointerType === "mouse") return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch {}
    joy.id = e.pointerId; joy.x = e.clientX; joy.y = e.clientY; joy.dx = joy.dy = 0;
    joyEl.classList.add("float");
    joyEl.style.left = (e.clientX - 60) + "px"; joyEl.style.top = (e.clientY - 60) + "px"; joyEl.style.bottom = "auto";
  });
  addEventListener("pointermove", (e) => {
    if (e.pointerId !== joy.id) return;
    if (e.cancelable) e.preventDefault();
    let dx = e.clientX - joy.x, dy = e.clientY - joy.y;
    const d = Math.hypot(dx, dy), m = 50;
    if (d > m) { dx = dx / d * m; dy = dy / d * m; }
    joy.dx = dx / m; joy.dy = dy / m;
    knob.style.transform = "translate(" + dx + "px," + dy + "px)";
  });
  const joyEnd = (e) => {
    if (e.pointerId !== joy.id) return;
    joy.id = null; joy.dx = joy.dy = 0; knob.style.transform = "";
    joyEl.classList.remove("float"); joyEl.style.left = ""; joyEl.style.top = ""; joyEl.style.bottom = "";
  };
  addEventListener("pointerup", joyEnd); addEventListener("pointercancel", joyEnd);
  const bindAb = (id, fn) => $(id).addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
  bindAb("#ab-jump", () => jump()); bindAb("#ab-pact", () => pact()); bindAb("#ab-dance", () => dance());

  // ---------- состояние ----------
  let G = null, raf = 0, last = 0;
  function newGame() {
    G = {
      running: true, t: 0, sec: 0, kills: 0, wave: 0, toastI: 0,
      p: { x: W / 2, y: H * 0.55, hp: P_MAX, face: 1, slowT: 0, stunT: 0, invisT: 0, atk: 0, hitT: 0, lastBy: "satyr", edgeT: 0 },
      en: [], shots: [], fx: [], cd: { jump: 0, dance: 0 }, pactUsed: false, pactT: -1,
      aqua: false, aquaT: 0, gerasim: null, run: null, dead: false,
    };
  }

  function spawn(type) {
    const d = DEF[type], side = Math.floor(Math.random() * 4);
    let x, y;
    if (side === 0) { x = rand(40, W - 40); y = -60; }
    else if (side === 1) { x = W + 60; y = rand(80, H - 80); }
    else if (side === 2) { x = rand(40, W - 40); y = H + 60; }
    else { x = -60; y = rand(80, H - 80); }
    if (type === "dj") { x = W / 2; y = -120; }
    G.en.push({ type, x, y, hp: d.hp, max: d.hp, atk: rand(0.3, 1.2), say: null, sayT: rand(1, 4), charge: 0, cdx: 0, cdy: 0, chargeCd: rand(1, 2.5), flash: 0 });
  }
  function toast(text, kind) {
    const t = $("#toast"); t.textContent = text; t.className = "toast" + (kind ? " " + kind : ""); t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), kind ? 2600 : 3200);
  }
  function floater(x, y, text, color, size) { G.fx.push({ x, y, text, color: color || "#ff4d4d", size: size || 30, t: 0 }); }
  function hurt(dmg, by) {
    const p = G.p;
    if (G.dead) return;
    const mult = (1 + G.sec / 160) * (p.invisT > 0 ? 1.5 : 1);
    const v = Math.round(dmg * mult);
    p.hp -= v; p.hitT = 0.15; p.lastBy = by;
    floater(p.x + rand(-30, 30), p.y - 50, "−" + v);
    if (p.hp <= 0) die(by);
  }

  // ---------- способности (все во вред) ----------
  function jump() {
    if (!G || !G.running || G.dead || G.cd.jump > 0 || G.p.stunT > 0) return;
    const p = G.p;
    let target = null;
    for (const e of G.en) if (e.type !== "dj" && (!target || e.max > target.max)) target = e;
    G.cd.jump = 4;
    if (!target) { floater(p.x, p.y - 70, "прыгнул в пустоту", "#5ec8ff", 22); return; }
    const a = Math.atan2(p.y - target.y, p.x - target.x), r = DEF[target.type].r + 10;
    p.x = target.x + Math.cos(a) * r; p.y = target.y + Math.sin(a) * r;
    p.stunT = 0.6; target.hp -= 40; target.flash = 0.15;
    floater(p.x, p.y - 80, "Прыжок прямо в " + (target.type === "warlock" ? "Колдуна!" : DEF[target.type].name + "!"), "#5ec8ff", 22);
    checkKill(target);
  }
  function pact() {
    if (!G || !G.running || G.dead) return;
    if (G.pactUsed) { toast("Тёмный пакт: кулдаун ∞", "info"); return; }
    G.pactUsed = true; G.pactT = 0.9;
    $("#ab-pact").classList.add("cd"); $("#ab-pact em").textContent = "∞";
    floater(G.p.x, G.p.y - 80, "пакт заключён…", "#c9a8ff", 22);
  }
  function dance() {
    if (!G || !G.running || G.dead || G.cd.dance > 0) return;
    G.cd.dance = 14; G.p.invisT = 3;
    toast("🌑 Танец теней! Саню всё равно видно", "info");
  }
  function checkKill(e) {
    if (e.hp > 0) return;
    G.en.splice(G.en.indexOf(e), 1); G.kills++;
    floater(e.x, e.y - 40, pick(["случайно", "как?!", "+1 убийство", "это баг"]), "#ffdf7e", 24);
  }

  // ---------- игровой цикл ----------
  function update(dt) {
    const p = G.p;
    G.t += dt; G.sec = Math.min(AQUA, G.t * SPEED);

    while (G.wave < WAVES.length && G.sec >= WAVES[G.wave][0]) { for (const k of WAVES[G.wave][1]) spawn(k); G.wave++; }
    while (G.toastI < TOASTS.length && G.sec >= TOASTS[G.toastI][0]) { toast(TOASTS[G.toastI][1], TOASTS[G.toastI][2]); G.toastI++; }
    if (!G.aqua && G.sec >= AQUA) {
      G.aqua = true;
      for (const k of ["dj", "satyr", "centaur", "boar", "troll", "warlock"]) spawn(k);
      toast("🪩 9:00. АКВАДИСКОТЕКА ОТКРЫТА");
      try { window.aquaMusic && aquaMusic.start(); } catch {}
    }

    // таймеры
    G.cd.jump = Math.max(0, G.cd.jump - dt); G.cd.dance = Math.max(0, G.cd.dance - dt);
    p.slowT = Math.max(0, p.slowT - dt); p.stunT = Math.max(0, p.stunT - dt); p.invisT = Math.max(0, p.invisT - dt); p.hitT = Math.max(0, p.hitT - dt);
    if (G.pactT > 0) {
      G.pactT -= dt;
      if (G.pactT <= 0) {
        const v = Math.ceil(p.hp * 0.5); p.hp -= v; p.slowT = 0;
        document.querySelectorAll(".post").forEach((n) => n.remove());
        floater(p.x, p.y - 60, "−" + v + " пакт ударил по тебе", "#c9a8ff", 24);
        if (p.hp <= 0) die("pact");
      }
    }

    // движение
    let mx = joy.dx, my = joy.dy;
    if (keys.has("a") || keys.has("ф") || keys.has("arrowleft")) mx -= 1;
    if (keys.has("d") || keys.has("в") || keys.has("arrowright")) mx += 1;
    if (keys.has("w") || keys.has("ц") || keys.has("arrowup")) my -= 1;
    if (keys.has("s") || keys.has("ы") || keys.has("arrowdown")) my += 1;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    if (p.stunT <= 0 && ml > 0.05) {
      const sp = 250 * (p.slowT > 0 ? 0.5 : 1);
      p.x += mx * sp * dt; p.y += my * sp * dt;
      if (Math.abs(mx) > 0.1) p.face = mx > 0 ? 1 : -1;
    }
    p.x = Math.max(36, Math.min(W - 36, p.x)); p.y = Math.max(60, Math.min(H - 36, p.y));

    // Герасим смывает тех, кто прячется у края
    const nearEdge = p.x < 95 || p.x > W - 95 || p.y < 120 || p.y > H - 95;
    p.edgeT = nearEdge ? p.edgeT + dt : Math.max(0, p.edgeT - dt * 2);
    if (p.edgeT > 1.6 && !G.gerasim) { G.gerasim = { t: 0 }; toast("🚣 Герасим заметил свёрток в углу…", "info"); }
    if (G.gerasim) {
      G.gerasim.t += dt;
      if (!nearEdge && G.gerasim.t < 2.2) { G.gerasim = null; p.edgeT = 0; }
      else if (G.gerasim && G.gerasim.t >= 2.2) { die("gerasim"); return; }
    }

    // автоатака Сларка
    p.atk -= dt;
    if (p.atk <= 0 && p.stunT <= 0) {
      let best = null, bd = 125;
      for (const e of G.en) { if (e.type === "dj") continue; const d = Math.hypot(e.x - p.x, e.y - p.y) - DEF[e.type].r; if (d < bd) { bd = d; best = e; } }
      if (best) { p.atk = 0.5; best.hp -= 26; best.flash = 0.12; floater(best.x, best.y - 30, "−26", "#ffffff", 20); checkKill(best); }
    }

    // враги
    for (const e of G.en.slice()) {
      const d = DEF[e.type];
      const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
      e.flash = Math.max(0, e.flash - dt);
      e.sayT -= dt;
      if (e.sayT <= 0) { e.say = pick(d.says); e.sayT = rand(3, 7); e.sayLeft = 1.8; }
      if (e.sayLeft) e.sayLeft = Math.max(0, e.sayLeft - dt);
      let vx = 0, vy = 0;
      if (e.type === "satyr") {
        // держит дистанцию и кидается капслоком
        const want = 230;
        const s = dist > want + 30 ? 1 : dist < want - 30 ? -1 : 0;
        vx = dx / dist * d.speed * s; vy = dy / dist * d.speed * s;
        vx += -dy / dist * 40; vy += dx / dist * 40;
        e.atk -= dt;
        if (e.atk <= 0 && e.y > 0 && e.y < H && e.x > 0 && e.x < W) {
          e.atk = 1.5;
          G.shots.push({ x: e.x, y: e.y - 10, vx: dx / dist * 330, vy: dy / dist * 330, ch: pick(["И", "З", "Р", "П", "G", "?", "!"]), by: "satyr", dmg: d.dmg, life: 3 });
        }
      } else if (e.type === "centaur") {
        if (e.charge > 0) {
          e.charge -= dt; vx = e.cdx * 560; vy = e.cdy * 560;
          if (dist < d.r + 34 && !e.hitDone) { e.hitDone = true; hurt(d.dmg, "centaur"); p.slowT = 1.6; floater(p.x, p.y - 90, "РЕПОРТ", "#ff8a7a", 22); }
        } else {
          e.chargeCd -= dt;
          vx = dx / dist * d.speed; vy = dy / dist * d.speed;
          if (e.chargeCd <= 0 && dist < 360) { e.charge = 0.7; e.cdx = dx / dist; e.cdy = dy / dist; e.chargeCd = rand(2.2, 3.4); e.hitDone = false; }
        }
      } else if (e.type === "boar") {
        // держится рядом с союзниками и лечит их
        let ally = null, ad = 1e9;
        for (const o of G.en) { if (o === e || o.type === "dj" || o.hp >= o.max) continue; const od = Math.hypot(o.x - e.x, o.y - e.y); if (od < ad) { ad = od; ally = o; } }
        const tx = ally ? ally.x : p.x, ty = ally ? ally.y : p.y, tdx = tx - e.x, tdy = ty - e.y, td = Math.hypot(tdx, tdy) || 1;
        if (td > 90) { vx = tdx / td * d.speed; vy = tdy / td * d.speed; }
        for (const o of G.en) if (o !== e && o.type !== "dj" && Math.hypot(o.x - e.x, o.y - e.y) < 190) o.hp = Math.min(o.max, o.hp + 22 * dt);
        e.healFx = (e.healFx || 0) + dt;
        e.atk -= dt; if (dist < d.r + 40 && e.atk <= 0) { e.atk = 1; hurt(d.dmg, "boar"); }
      } else if (e.type === "troll") {
        vx = dx / dist * d.speed; vy = dy / dist * d.speed;
        if (dist < 160) { vx *= -0.3; vy *= -0.3; }
        e.atk -= dt;
        if (e.atk <= 0) { e.atk = rand(3.2, 4.5); sazha(); }
        if (dist < d.r + 40 && e.melee === undefined) e.melee = 0;
        if (dist < d.r + 40) { e.melee -= dt; if (e.melee <= 0) { e.melee = 1; hurt(d.dmg, "troll"); } }
      } else if (e.type === "warlock") {
        vx = dx / dist * d.speed; vy = dy / dist * d.speed;
        e.atk -= dt; if (dist < d.r + 42 && e.atk <= 0) { e.atk = 1.2; hurt(d.dmg, "warlock"); }
      } else if (e.type === "dj") {
        vx = dx / dist * d.speed; vy = dy / dist * d.speed;
        G.aquaT += dt;
        // затягивает в танцпол
        if (p.stunT <= 0) { p.x -= dx / dist * 90 * dt; p.y -= dy / dist * 90 * dt; }
        if (dist < d.r + 30 || G.aquaT > 3.2) { die("dj"); return; }
      }
      e.x += vx * dt; e.y += vy * dt;
      if (e.type !== "dj") { e.x = Math.max(-80, Math.min(W + 80, e.x)); e.y = Math.max(-80, Math.min(H + 80, e.y)); }
    }
    // враги не слипаются
    for (let i = 0; i < G.en.length; i++) for (let j = i + 1; j < G.en.length; j++) {
      const a = G.en[i], b = G.en[j], ra = DEF[a.type].r, rb = DEF[b.type].r;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ov = ra + rb - d;
      if (ov > 0) { const k = ov / d / 2; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; }
    }

    // снаряды
    for (const s of G.shots.slice()) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      if (Math.hypot(s.x - p.x, s.y - p.y) < 36) { hurt(s.dmg, s.by); G.shots.splice(G.shots.indexOf(s), 1); continue; }
      if (s.life <= 0) G.shots.splice(G.shots.indexOf(s), 1);
    }
    for (const f of G.fx.slice()) { f.t += dt; if (f.t > 1.1) G.fx.splice(G.fx.indexOf(f), 1); }
    hud();
  }

  const POSTS = [
    "<b>Аноним</b> №" , ">сажа", ">саня опять пикнул сларка", ">аквадискотека в 9:00", ">тред не читал", ">герасим, всплывай", ">бамп", ">ЗА ДЕТЕЙ ВИЛЬНЮСА",
  ];
  function sazha() {
    const box = $("#sazha");
    if (box.childElementCount >= 4) return;
    const n = document.createElement("div");
    n.className = "post";
    n.innerHTML = "<b>Аноним</b> №" + Math.floor(rand(100000, 999999)) + "<br><span class='g'>" + esc(pick(POSTS.slice(1))) + "</span><br>" + esc(pick(["слабо?", "ору", "сажи", "Сларк не кормушка", "лол"]));
    n.style.left = rand(4, Math.max(8, innerWidth - 220)) + "px";
    n.style.top = rand(innerHeight * 0.18, innerHeight * 0.62) + "px";
    n.style.transform = "rotate(" + rand(-6, 6) + "deg)";
    box.appendChild(n);
    setTimeout(() => n.remove(), 3200);
  }

  function hud() {
    const p = G.p;
    $("#h-time").textContent = "⏱ " + fmt(G.sec);
    $("#h-kills").textContent = "💀 " + G.kills;
    const hp = Math.max(0, p.hp), pct = hp / P_MAX * 100;
    const bar = $("#h-hp"); bar.style.width = pct + "%"; bar.classList.toggle("low", pct < 35);
    $("#h-hptext").textContent = "HP " + Math.ceil(hp) + " / " + P_MAX;
    setCd("#ab-jump", G.cd.jump); setCd("#ab-dance", G.cd.dance);
  }
  function setCd(sel, v) {
    const b = $(sel), on = v > 0;
    b.classList.toggle("cd", on);
    if (on) b.querySelector("em").textContent = Math.ceil(v);
  }

  // ---------- отрисовка ----------
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0b1a10"; ctx.fillRect(0, 0, cv.width, cv.height);
    const ox = (cv.width - W * scale) / 2, oy = (cv.height - H * scale) / 2;
    // фон на весь экран
    if (IMG.bg.complete && IMG.bg.naturalWidth) {
      const iw = IMG.bg.naturalWidth, ih = IMG.bg.naturalHeight, k = Math.max(cv.width / iw, cv.height / ih);
      ctx.drawImage(IMG.bg, (cv.width - iw * k) / 2, (cv.height - ih * k) / 2, iw * k, ih * k);
    }
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    if (!G) return;
    const p = G.p;
    // граница арены
    ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = 3; ctx.setLineDash([14, 12]);
    ctx.strokeRect(8, 8, W - 16, H - 16); ctx.setLineDash([]);
    // танцпол аквадискотеки
    if (G.aqua) {
      const t = G.t;
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = "hsla(" + ((t * 140 + i * 50) % 360) + ",90%,60%,.13)";
        ctx.beginPath(); ctx.arc(W / 2 + Math.cos(t * 2 + i) * 200, H / 2 + Math.sin(t * 1.6 + i * 2) * 260, 160, 0, 7); ctx.fill();
      }
    }
    // предупреждение Герасима
    if (p.edgeT > 0.4) {
      ctx.fillStyle = "rgba(60,140,255," + Math.min(0.35, p.edgeT * 0.15) + ")";
      ctx.fillRect(0, 0, W, 120); ctx.fillRect(0, H - 95, W, 95); ctx.fillRect(0, 0, 95, H); ctx.fillRect(W - 95, 0, 95, H);
    }
    const items = G.en.map((e) => ({ y: e.y, e })).concat([{ y: p.y, me: true }]).sort((a, b) => a.y - b.y);
    for (const it of items) it.me ? drawMe() : drawEnemy(it.e);
    // снаряды-буквы
    ctx.font = "900 26px Unbounded, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const s of G.shots) { ctx.fillStyle = "#1b1020"; ctx.fillText(s.ch, s.x + 2, s.y + 2); ctx.fillStyle = "#fff200"; ctx.fillText(s.ch, s.x, s.y); }
    // Герасим
    if (G.gerasim) {
      const k = Math.min(1, G.gerasim.t / 2.2);
      const gx = p.x < W / 2 ? -80 + (p.x + 40) * k : W + 80 - (W - p.x + 40) * k;
      ctx.font = "84px serif"; ctx.fillText("🚣", gx, p.y + 10);
      ctx.font = "800 18px Manrope, sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText("Герасим", gx, p.y - 50);
    }
    // всплывающие цифры
    for (const f of G.fx) {
      ctx.globalAlpha = Math.max(0, 1 - f.t / 1.1);
      ctx.font = "900 " + f.size + "px Unbounded, sans-serif";
      ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.75)"; ctx.strokeText(f.text, f.x, f.y - f.t * 50);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - f.t * 50);
      ctx.globalAlpha = 1;
    }
  }
  function drawMe() {
    const p = G.p, s = 112;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.ellipse(0, 40, 38, 11, 0, 0, 7); ctx.fill();
    if (p.invisT > 0) ctx.globalAlpha = 0.5;
    if (p.stunT > 0) ctx.rotate(Math.sin(G.t * 40) * 0.08);
    ctx.scale(p.face, 1);
    ctx.shadowColor = p.hitT > 0 ? "rgba(255,40,40,1)" : "rgba(94,200,255,.9)"; ctx.shadowBlur = 18;
    if (IMG.slark.complete) ctx.drawImage(IMG.slark, -s / 2, -s / 2 - 6, s, s);
    ctx.restore();
    ctx.globalAlpha = 1;
    // полоска HP
    const w = 70, pct = Math.max(0, p.hp) / P_MAX;
    ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(p.x - w / 2, p.y + 50, w, 8);
    ctx.fillStyle = pct < 0.35 ? "#ff4d4d" : "#2ee66b"; ctx.fillRect(p.x - w / 2, p.y + 50, w * pct, 8);
    if (p.invisT > 0) label(p.x, p.y - 74, "Саню всё равно видно", "#5ec8ff");
    if (p.stunT > 0) label(p.x, p.y - 74, "застрял", "#ffdf7e");
    else if (p.slowT > 0) label(p.x, p.y - 74, "замедлен репортом", "#ff8a7a");
  }
  function drawEnemy(e) {
    const d = DEF[e.type], s = d.size;
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.type === "dj") ctx.rotate(Math.sin(G.t * 6) * 0.12);
    if (e.flash > 0) ctx.filter = "brightness(2)";
    const img = IMG[e.type];
    if (img.complete && img.naturalWidth) ctx.drawImage(img, -s / 2, -s / 2, s, s);
    ctx.filter = "none";
    ctx.restore();
    if (e.type === "boar") { ctx.strokeStyle = "rgba(61,220,110,.35)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(e.x, e.y, 190, 0, 7); ctx.stroke(); }
    if (e.type !== "dj") {
      const w = 64, pct = Math.max(0, e.hp) / e.max;
      ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(e.x - w / 2, e.y + s / 2 - 2, w, 7);
      ctx.fillStyle = "#ff4d4d"; ctx.fillRect(e.x - w / 2, e.y + s / 2 - 2, w * pct, 7);
    }
    if (e.sayLeft > 0 && e.say) bubble(e.x, e.y - s / 2 - 12, e.say);
    else label(e.x, e.y - s / 2 - 8, d.name, e.type === "dj" ? "#ff8ab0" : "#ffd0c8", 15);
  }
  function label(x, y, text, color, size) {
    ctx.font = "800 " + (size || 17) + "px Manrope, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(0,0,0,.8)"; ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }
  function bubble(x, y, text) {
    ctx.font = "800 17px Manrope, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width + 18;
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 15, w, 30, 10); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 6, y + 14); ctx.lineTo(x + 6, y + 14); ctx.lineTo(x, y + 22); ctx.fill();
    ctx.fillStyle = "#111"; ctx.fillText(text, x, y + 1);
  }

  function loop(now) {
    if (!G || !G.running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    update(dt);
    draw();
    if (G && G.running) raf = requestAnimationFrame(loop);
  }

  // ---------- экраны ----------
  const show = (id) => { for (const s of ["#scr-start", "#scr-dead", "#scr-top"]) $(s).hidden = s !== id; };
  let topCache = null;
  async function loadTop() {
    try {
      topCache = await api("/api/game/top");
      $("#st-record").textContent = topCache.record ? fmt(topCache.record) : "—";
      $("#st-deaths").textContent = topCache.deaths.toLocaleString("ru-RU");
      const mine = Math.max(Number(store.get("slark-best") || 0), topCache.me ? topCache.me.best : 0);
      $("#st-mine").textContent = mine ? fmt(mine) : "—";
      if (!store.get("slark-name") && topCache.me) store.set("slark-name", topCache.me.name);
    } catch {}
  }
  function renderTop(t) {
    const list = $("#top-list");
    if (!t || !t.top.length) { list.innerHTML = '<div class="empty">Пока никто не умер. Будь первым.</div>'; return; }
    const medals = ["🥇 ", "🥈 ", "🥉 "];
    let html = t.top.map((r, i) => {
      const me = t.me && t.me.rank === i + 1;
      return '<div class="lr' + (i < 3 ? " top" : "") + (me ? " me" : "") + '"><span class="n">' + (i + 1) + '</span><span class="nm">' + (medals[i] || "") + esc(r.name) + (me ? " (ты)" : "") + '</span><span class="tm">' + fmt(r.best) + "</span></div>";
    }).join("");
    if (t.me && t.me.rank > 10) html += '<div class="lr me"><span class="n">' + t.me.rank + '</span><span class="nm">' + esc(t.me.name) + ' (ты)</span><span class="tm">' + fmt(t.me.best) + "</span></div>";
    list.innerHTML = html;
  }
  async function openTop(from) {
    show("#scr-top"); topBack = from;
    renderTop(topCache);
    try { topCache = await api("/api/game/top"); renderTop(topCache); } catch (e) { notice(e.message); }
  }
  let topBack = "#scr-start";

  async function start() {
    try { window.aquaMusic && aquaMusic.stop(); } catch {}
    document.querySelectorAll(".post").forEach((n) => n.remove());
    resize();
    newGame();
    show(null);
    $("#hud").hidden = false; $("#controls").hidden = false; $("#toast").hidden = true;
    document.body.classList.add("playing"); keepScrolled();
    $("#ab-pact").classList.remove("cd");
    toast("Продержись до 9:00. Удачи (не поможет)", "info");
    const g = G;
    api("/api/game/start", {}).then((r) => { g.run = r.run; }).catch(() => {});
    last = performance.now();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }

  let lastRun = null;
  async function die(by) {
    if (!G || G.dead) return;
    G.dead = true; G.running = false; cancelAnimationFrame(raf);
    draw();
    const sec = Math.floor(G.sec), kills = G.kills;
    $("#hud").hidden = true; $("#controls").hidden = true;
    document.body.classList.remove("playing");
    setTimeout(() => document.querySelectorAll(".post").forEach((n) => n.remove()), 300);
    $("#d-why").textContent = pick(WHY[by] || WHY.satyr);
    $("#d-time").textContent = fmt(sec);
    $("#d-kills").textContent = kills;
    $("#d-ach").textContent = pick(ACH)({ sec, kills });
    $("#d-rank").textContent = "";
    $("#d-name").value = store.get("slark-name") || (topCache && topCache.defaultName) || "";
    $("#btn-brag").disabled = true;
    const prevBest = Number(store.get("slark-best") || 0);
    if (sec > prevBest) store.set("slark-best", String(sec));
    setTimeout(() => show("#scr-dead"), by === "dj" ? 900 : 500);
    if (by !== "dj") setTimeout(() => { try { window.aquaMusic && aquaMusic.stop(); } catch {} }, 1500);
    // засчитать
    const g = G;
    for (let i = 0; i < 20 && !g.run; i++) await new Promise((r) => setTimeout(r, 150));
    lastRun = g.run;
    if (!g.run) { $("#d-rank").textContent = "Результат не сохранился: нет связи с сайтом."; return; }
    try {
      const r = await api("/api/game/finish", { run: g.run, sec, name: $("#d-name").value });
      topCache = r;
      if (r.me) {
        $("#d-rank").textContent = r.me.rank <= 10 ? "🏆 Ты на " + r.me.rank + "-м месте в топе!" : "Место в топе: " + r.me.rank + ". Твой рекорд: " + fmt(r.me.best);
        if (!$("#d-name").value) $("#d-name").value = r.me.name;
      }
      $("#btn-brag").disabled = false;
      loadTop();
    } catch (e) { $("#d-rank").textContent = e.message; }
  }

  $("#btn-play").onclick = start;
  $("#btn-again").onclick = start;
  $("#btn-top1").onclick = () => openTop("#scr-start");
  $("#btn-top2").onclick = () => openTop("#scr-dead");
  $("#btn-topback").onclick = () => show(topBack);
  $("#btn-name").onclick = async () => {
    const name = $("#d-name").value.trim();
    try { const r = await api("/api/game/name", { name }); store.set("slark-name", r.name); $("#d-name").value = r.name; notice("Имя сохранено: " + r.name); loadTop(); }
    catch (e) { notice(e.message); }
  };
  $("#btn-brag").onclick = async () => {
    if (!lastRun) return;
    const b = $("#btn-brag"); b.disabled = true;
    try {
      const r = await api("/api/game/brag", { run: lastRun });
      notice(r.sent ? "📣 Отправлено! Саня уже в курсе." : "Бот ещё не добавлен в чат с Саней.");
    } catch (e) { notice(e.message); b.disabled = false; }
  };

  resize();
  keepScrolled();
  loadTop();
  // для отладки и проверки: window.__slark
  window.__slark = { get G() { return G; }, start, die, spawn: (k) => spawn(k) };
})();
