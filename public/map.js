// Живой слой карты поверх рисованной подложки (map-terrain.jpg):
// базы, башни, крипы, лагеря, указатели, метки смертей, подписи, небо, герои с лицом Сани.
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const txt = (parent, text, attrs) => { const t = el("text", attrs, parent); t.textContent = text; return t; };
  const tip = (node, text) => { el("title", {}, node).textContent = text; node.classList.add("hov"); };
  const anim = (node, attrs) => el("animate", { repeatCount: "indefinite", ...attrs }, node);
  const animT = (node, attrs) => el("animateTransform", { attributeName: "transform", repeatCount: "indefinite", ...attrs }, node);

  const FACE = "faces/sanya.png";            // 300x396
  const FACE_GL = "faces/sanya-glasses.png"; // 300x418, в очках

  const svg = document.getElementById("map");
  if (!svg) return;
  const defs = svg.querySelector("defs");
  const decor = document.getElementById("decor");
  const fx = document.getElementById("disco");
  const labels = document.getElementById("labels");
  const sky = document.getElementById("sky");
  const pinsLayer = document.getElementById("pins");
  const flyers = document.getElementById("flyers");

  const river = document.getElementById("river");
  const riverLen = river.getTotalLength();
  const onRiver = (t) => { const p = river.getPointAtLength(riverLen * t); return { x: p.x, y: p.y }; };
  const riverAngle = (t) => {
    const a = river.getPointAtLength(riverLen * t), b = river.getPointAtLength(riverLen * t + 5);
    return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  };

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // ================= МЕТКИ С МЕМАМИ =================
  const PINS = [
    { id: "aqua", icon: "🪩", label: "АКВАДИСКОТЕКА", onRiver: 0.74, title: "Аквадискотека",
      text: [">be Саня", ">пикает Сларка", ">пишет в чат «изи катка»", ">8:59", ">9:00",
        ">на линию одновременно приходят пятеро", ">у них уже включена музыка",
        ">Саня жмёт Shadow Dance", ">ульта в кулдауне с 7-й минуты", ">мёртв",
        ">пишет в чат «саппорты где»", "", "Вход свободный. Дресс-код: мокрый. Каждую игру ровно в 9:00."] },
    { id: "lane", card: "slark", icon: "🐟", label: "САНЯ-СЛАРК", x: 1150, y: 872, title: "Саня-Сларк, на линии",
      text: ["Самое посещаемое место на карте.", "", ">посещаемость врагов: 5 из 5",
        ">посещаемость тиммейтов: 0 из 4", ">средняя продолжительность жизни: 9 минут",
        "", "Местные называют её «конечной»."] },
    { id: "toilet", hero: "toilet", label: "САНЯ ТУАЛЕТ", x: 360, y: 630, title: "Трон Сани Туалета",
      text: [">Саня заходит в туалет с подозрительным свёртком", ">через минуту выходит без свёртка",
        ">смыв слышали три этажа и один сейсмограф", ">спрашиваешь, что это было", ">«какая ещё Муму»",
        "", "Объект культурного наследия (петиция на рассмотрении)."] },
    { id: "hat", hero: "magician", label: "ГАРРИ ЛУДДИНИ", x: 1225, y: 310, title: "Гарри Луддини",
      text: ["Величайший фокусник современности.", "",
        ">трюк №1: исчезает с карты на 9-й минуте", ">трюк №2: исчезает из туалета вместе с уликами",
        ">трюк №3: заставляет исчезнуть ваш MMR", ">аплодисменты"] },
    { id: "storm", card: "storm", icon: "⚡", label: "САНЯ-ШТОРМ", x: 240, y: 385, title: "Саня-Шторм",
      text: [">пикает героя, который должен летать по всей карте", ">летает только в туалет",
        ">мана кончилась на 3-й минуте", ">над головой — личная грозовая туча",
        ">гром гремит каждый раз, когда он пишет «изи»", "", "Синоптики бессильны."] },
    { id: "am", card: "am", icon: "🗡", label: "САНЯ-АНТИМАГ", x: 960, y: 330, title: "Саня-Антимаг",
      text: [">фармит лес 40 минут", ">приходит, когда трон уже упал", ">«я же сплитпушил»", "", "Блинк есть. Совести нет."] },
    { id: "bh", card: "bh", icon: "💰", label: "САНЯ-БАУНТИ", x: 560, y: 720, title: "Саня-Баунти Хантер",
      text: [">ставит Трек на самого себя", ">всё золото за его голову уходит врагам", ">самый выгодный контракт в Белой Церкви"] },
    { id: "ghost", hero: "ghost", label: "ПРИЗРАК СЛАРКА", x: 800, y: 880, title: "Призрак Сларка",
      text: ["Душа одного из 4000 Сларков, пикнутых Саней.", "", ">не может упокоиться",
        ">по ночам шепчет «саппорты где»", ">до сих пор ждёт ульту из кулдауна"] },
    { id: "graves", icon: "🪦", label: "КЛАДБИЩЕ СЛАРКОВ", x: 600, y: 940, title: "Кладбище Сларков",
      text: ["Здесь покоятся все Сларки, которых пикнул Саня.", "",
        ">надгробий: 4000+", ">причина смерти: Саня", ">эпитафия на каждом: «изи катка»",
        "", "Сларк занесён в Красную книгу. Вид вымирает каждый раз, когда Саня нажимает «Pick»."] },
    { id: "rosh", icon: "🐉", label: "ЛОГОВО РОШАНА", x: 1340, y: 500, title: "Логово Рошана",
      text: ["Логово пустует.", "", ">Рошан ушёл на аквадискотеку",
        ">даже нейтральные крипы знают расписание", ">Саня — нет"] },
    { id: "turg", icon: "⚰️", label: "ГРОБ ТУРГЕНЕВА", x: 680, y: 190, title: "Гроб Тургенева",
      text: ["Вращается со скоростью 2400 об/мин с момента, когда появилось прозвище «Герасим».", "",
        ">учёные предлагают подключить его к генератору компьютерного клуба",
        ">Тургенев против, но его никто не спрашивал"] },
    { id: "fountain", icon: "⛲", label: "ФОНТАН САНИ", x: 120, y: 900, title: "Фонтан Сани",
      text: ["Здесь Саня проводит 60% каждой игры.", "", ">подозрительно журчит",
        ">подозрительно похож на унитаз", ">от фонтана к туалету натоптана тропа", ">совпадение? не думаю"] },
    { id: "throne", icon: "🏰", label: "ВРАЖЕСКИЙ ТРОН", x: 1490, y: 110, title: "Вражеский трон",
      text: ["Саня сюда ни разу не дошёл.", "", ">по данным разведки, трона не существует",
        ">по данным Сани, «ещё бы чуть-чуть»"] },
    { id: "shop", icon: "🏪", label: "ЛАВКА", x: 455, y: 790, title: "Лавка",
      text: ["Ассортимент для Сани:", "", ">Радианс — продаётся только после 40-й минуты",
        ">Бутылка — для аквадискотеки", ">Ботинки — чтобы быстрее бежать в туалет",
        ">Мозг — нет в наличии", "", "Скидка для Сани: 0%. Возврат MMR не предусмотрен."] },
    { id: "ward", icon: "👁", label: "ВАРД", x: 930, y: 610, small: true, title: "Вард «Здесь был Саня»",
      text: ["Стоит с 2019 года.", "", ">ни разу не заметил ни одного ганка", ">зато видно туалет",
        ">Саня уверен, что вард работает"] },
    { id: "trophy", icon: "🏆", label: "ТОП 1 НЕКР", x: 75, y: 690, small: true, title: "Кубок Белой Церкви",
      text: ["ТОП 1 НЕКР БЕЛОЙ ЦЕРКВИ", "", ">соперников в городе: 1", ">это был сам Саня с твинка",
        ">кубок вручил себе сам", ">на Некре, кстати, тоже умирает на 9-й минуте"] },
  ];
  for (const p of PINS) if (p.onRiver != null) Object.assign(p, onRiver(p.onRiver));

  // ================= ЛИНИИ =================
  const laneIds = ["lane-top", "lane-mid", "lane-bot"];
  const lanes = laneIds.map((id) => {
    const pts = document.getElementById(id).getAttribute("points").trim().split(/\s+/).map((s) => s.split(",").map(Number));
    const path = el("path", { d: "M" + pts.map((p) => p.join(",")).join(" L"), fill: "none", stroke: "none", id: id + "-path" }, defs);
    return { pts, path, len: path.getTotalLength() };
  });

  // ================= БАЗЫ =================
  function building(x, y, color, kind, title) {
    const g = el("g", { transform: `translate(${x},${y})` }, decor);
    el("ellipse", { cx: 3, cy: 6, rx: kind === "ancient" ? 30 : 16, ry: kind === "ancient" ? 10 : 6, fill: "#000", opacity: .4 }, g);
    if (kind === "ancient") {
      el("polygon", { points: "-22,4 -14,-34 0,-58 14,-34 22,4", fill: color, stroke: "#000", "stroke-width": 2 }, g);
      el("polygon", { points: "-8,0 0,-44 8,0", fill: "#fff", opacity: .35 }, g);
      const halo = el("circle", { cy: -30, r: 30, fill: color, opacity: .25, filter: "url(#glow)" }, g);
      anim(halo, { attributeName: "opacity", values: ".1;.4;.1", dur: "3s" });
    } else {
      el("rect", { x: -13, y: -16, width: 26, height: 20, fill: "#3a3530", stroke: "#000", "stroke-width": 1.5 }, g);
      el("polygon", { points: "-16,-16 0,-30 16,-16", fill: color, stroke: "#000", "stroke-width": 1.5 }, g);
      el("rect", { x: -4, y: -8, width: 8, height: 12, fill: "#1a120a" }, g);
      // дымок
      for (let i = 0; i < 3; i++) {
        const c = el("circle", { cx: 8, cy: -30, r: 3, fill: "#ccc", opacity: 0 }, g);
        anim(c, { attributeName: "cy", values: "-30;-60", dur: "3s", begin: `${i}s` });
        anim(c, { attributeName: "r", values: "3;8", dur: "3s", begin: `${i}s` });
        anim(c, { attributeName: "opacity", values: ".5;0", dur: "3s", begin: `${i}s` });
      }
    }
    tip(g, title);
  }
  building(60, 830, "#7fe36a", "ancient", "Древний тиммейтов. Держится на честном слове и на том, что Саня до него не дошёл");
  building(1545, 185, "#ff5a3a", "ancient", "Вражеский Древний. Саня видел его только на загрузочном экране");
  [[120, 780], [190, 790], [245, 850]].forEach(([x, y]) => building(x, y, "#5f9b3c", "rax", "Казармы. Отсюда крипы идут умирать вместо Сани"));
  [[1420, 175], [1395, 120], [1475, 230]].forEach(([x, y]) => building(x, y, "#a8402a", "rax", "Вражеские казармы"));

  // ================= БАШНИ =================
  lanes.forEach(({ path, len }) => {
    [[0.12, "#7fae4a"], [0.3, "#7fae4a"], [0.7, "#c2492f"], [0.88, "#c2492f"]].forEach(([t, color]) => {
      const p = path.getPointAtLength(len * t);
      const g = el("g", { transform: `translate(${p.x + 24},${p.y - 4})` }, decor);
      el("ellipse", { cx: 3, cy: 7, rx: 13, ry: 5, fill: "#000", opacity: .45 }, g);
      el("rect", { x: -8, y: -16, width: 16, height: 22, fill: "#4a4540", stroke: "#111", "stroke-width": 1.5 }, g);
      el("rect", { x: -10, y: -19, width: 20, height: 5, fill: "#5a554f", stroke: "#111", "stroke-width": 1 }, g);
      el("polygon", { points: "-10,-19 0,-32 10,-19", fill: color, stroke: "#111", "stroke-width": 1.5 }, g);
      const gem = el("circle", { cy: -36, r: 3, fill: color }, g);
      anim(gem, { attributeName: "r", values: "2.5;4;2.5", dur: "2s" });
      tip(g, color === "#7fae4a" ? "Башня тиммейтов. Плачет, когда Саня проходит мимо." : "Вражеская башня. Сане до неё не дойти.");
    });
  });

  // ================= КРИПЫ =================
  lanes.forEach(({ path }, li) => {
    [["#8fd14f", "0;0.5"], ["#e0533a", "1;0.5"]].forEach(([color, kp], side) => {
      for (let k = 0; k < 4; k++) {
        const c = el("circle", { r: k === 3 ? 6.5 : 4.5, fill: color, stroke: "#000", "stroke-width": 1.5 }, fx);
        const m = el("animateMotion", { dur: "26s", repeatCount: "indefinite", keyPoints: kp, keyTimes: "0;1",
          calcMode: "linear", begin: `${-(li * 3 + side * 7 + k * 0.5)}s` }, c);
        el("mpath", { href: `#${laneIds[li]}-path` }, m);
      }
    });
  });

  // ================= ЛАГЕРЯ НЕЙТРАЛОВ =================
  const CAMPS = window.SANYA_CAMPS = [
    [300, 470, "🦎", "Кобольды-саппорты", "Фармятся чаще, чем Саня. И полезнее."],
    [500, 530, "🐺", "Волки из соседнего клуба", "Пришли посмотреть на Саню. Ушли разочарованными."],
    [760, 760, "🐗", "Кабаны-хилеры", "Ни разу не похилили Саню. Принципиально."],
    [560, 290, "😈", "Сатиры-токсики", "Пишут Сане в чат. Справедливо."],
    [1000, 250, "🐎", "Кентавры-репортеры", "Кинули репорт ещё на пике."],
    [1180, 480, "👺", "Тролли с двача", "Это мы."],
  ];
  CAMPS.forEach(([x, y, icon, name, about]) => {
    const g = el("g", { transform: `translate(${x},${y})` }, decor);
    el("circle", { r: 30, fill: "#000", opacity: .18 }, g);
    el("circle", { r: 30, fill: "none", stroke: "#f6e7c1", "stroke-width": 1, "stroke-dasharray": "3 4", opacity: .45 }, g);
    [[-11, -4], [10, -6], [0, 9]].forEach(([dx, dy], i) => {
      const c = el("text", { x: dx, y: dy, "text-anchor": "middle", "dominant-baseline": "central", "font-size": i === 2 ? 17 : 13 }, g);
      c.textContent = icon;
      animT(c, { type: "translate", values: `0,0;0,-2;0,0`, dur: `${1 + i * .3}s` });
    });
    txt(g, name, { class: "map-small", "text-anchor": "middle", y: 44 });
    tip(g, `${name}. ${about}`);
  });

  // ================= УКАЗАТЕЛИ =================
  function sign(x, y, lines, rot = -4) {
    const g = el("g", { transform: `translate(${x},${y})` }, decor);
    el("rect", { x: -2, y: -6, width: 4, height: 26, fill: "#4a3218" }, g);
    el("ellipse", { cx: 2, cy: 20, rx: 8, ry: 3, fill: "#000", opacity: .4 }, g);
    const plank = el("g", { transform: `rotate(${rot})` }, g);
    const w = Math.max(...lines.map((l) => l.length)) * 5.9 + 16;
    const h = lines.length * 10 + 8;
    el("rect", { x: -w / 2, y: -6 - h, width: w, height: h, rx: 2, fill: "#c79a5b", stroke: "#4a3218", "stroke-width": 1.5 }, plank);
    lines.forEach((l, i) => txt(plank, l, { class: "sign-text", "text-anchor": "middle", y: -h + 5 + i * 10 }));
    tip(g, lines.join(" "));
  }
  sign(250, 800, ["🚽 ТУАЛЕТ  →", "200 м"]);
  sign(1040, 845, ["АКВАДИСКОТЕКА ↗", "КАЖДЫЙ ДЕНЬ 9:00"], 3);
  sign(700, 150, ["САНЯ ЗДЕСЬ", "НИ РАЗУ НЕ СТОЯЛ"]);
  sign(760, 590, ["МИД — НЕ ДЛЯ САНИ"], 5);
  sign(1320, 830, ["ЗА ДЕТЕЙ", "ВИЛЬНЮСА →"], -6);

  // ================= МЕТКИ СМЕРТЕЙ САНИ =================
  [[1060, 835, "9:00"], [1225, 850, "9:01"], [1270, 765, "18:00"], [1110, 700, "27:00"], [975, 890, "36:00"],
   [860, 860, "45:00"], [1395, 805, "GG"], [1300, 660, "9:00"], [1010, 760, "54:00"]].forEach(([x, y, t], i) => {
    const g = el("g", { transform: `translate(${x},${y})` }, decor);
    el("path", { d: "M-5,-5 L5,5 M5,-5 L-5,5", stroke: "#ff3b2f", "stroke-width": 3, "stroke-linecap": "round" }, g);
    txt(g, t, { class: "death-t", x: 8, y: -5 });
    anim(g, { attributeName: "opacity", values: "1;.45;1", dur: "2.5s", begin: `${i * .3}s` });
    tip(g, `Здесь умер Саня (${t})`);
  });

  // ================= РУНЫ =================
  [[0.2, "#3cf", "Руна невидимости. Саню всё равно видно."], [0.9, "#f6f", "Руна иллюзий. Три Сани, ноль пользы."]].forEach(([t, color, text]) => {
    const p = onRiver(t);
    const g = el("g", { transform: `translate(${p.x},${p.y})` }, fx);
    el("circle", { r: 20, fill: color, opacity: 0.35, filter: "url(#glow)" }, g);
    el("polygon", { points: "0,-12 9,0 0,12 -9,0", fill: color, stroke: "#fff", "stroke-width": 1.5 }, g);
    animT(g, { type: "rotate", additive: "sum", values: "0;10;0;-10;0", dur: "3s" });
    tip(g, text);
  });

  // ================= ТРОПА ФОНТАН → ТУАЛЕТ (анимированные следы) =================
  const trail = el("path", { d: "M175,855 Q230,760 330,690", fill: "none" }, defs);
  const tl = trail.getTotalLength();
  for (let i = 0; i < 14; i++) {
    const p = trail.getPointAtLength((tl * i) / 13), s = i % 2 ? 5 : -5;
    const f = el("ellipse", { cx: p.x + s, cy: p.y + s * .4, rx: 3.5, ry: 5.5, fill: "#2a1a0a", opacity: 0 }, fx);
    anim(f, { attributeName: "opacity", values: "0;.85;.85;0", keyTimes: "0;.1;.8;1", dur: "4s", begin: `${i * .25}s` });
  }

  // ================= АКВАДИСКОТЕКА =================
  const aqua = PINS.find((p) => p.id === "aqua");
  const dg = el("g", { transform: `translate(${aqua.x},${aqua.y})` }, fx);
  const beams = el("g", { opacity: ".33" }, dg);
  const colors = ["#ff2bd6", "#2bf0ff", "#fff12b", "#7cff2b", "#ff6a2b", "#8b5bff"];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, a2 = a + .12;
    el("polygon", { points: `0,0 ${Math.cos(a) * 260},${Math.sin(a) * 260} ${Math.cos(a2) * 260},${Math.sin(a2) * 260}`, fill: colors[i % 6] }, beams);
  }
  animT(beams, { type: "rotate", from: "0", to: "360", dur: "9s" });
  for (let i = 0; i < 3; i++) {
    const c = el("circle", { r: 30, fill: "none", stroke: "#bfefff", "stroke-width": 2 }, dg);
    anim(c, { attributeName: "r", from: "30", to: "130", dur: "3s", begin: `${i}s` });
    anim(c, { attributeName: "opacity", from: ".8", to: "0", dur: "3s", begin: `${i}s` });
  }
  txt(dg, "♪", { x: -60, y: -40, fill: "#ff9cf0", "font-size": 22 });
  txt(dg, "♫", { x: 55, y: -55, fill: "#9cf7ff", "font-size": 22 });

  const lane = PINS.find((p) => p.id === "lane");
  [[-120, -25], [-85, 35], [90, -40], [125, 20], [15, -75]].forEach(([dx, dy], i) => {
    const e = el("g", { transform: `translate(${lane.x + dx},${lane.y + dy})` }, fx);
    el("circle", { r: 10, fill: "#d33", stroke: "#300", "stroke-width": 2 }, e);
    txt(e, "😈", { "text-anchor": "middle", "dominant-baseline": "central", "font-size": 11 });
    animT(e, { type: "translate", additive: "sum", values: "0,0; 0,-5; 0,0", dur: `${.5 + i * .1}s` });
    tip(e, "Гость аквадискотеки");
  });

  // ================= БЛЕСК ВОДЫ, РЫБЫ =================
  for (let i = 0; i < 40; i++) {
    const p = onRiver(rnd()), off = (rnd() - .5) * 60;
    const s = el("circle", { cx: p.x + off * .4, cy: p.y + off, r: 1.4, fill: "#fff", opacity: 0 }, fx);
    anim(s, { attributeName: "opacity", values: "0;.9;0", dur: `${1.5 + rnd() * 2}s`, begin: `${rnd() * 3}s` });
  }
  [0.12, 0.45, 0.62, 0.85].forEach((t, i) => {
    const p = onRiver(t);
    const f = el("text", { x: p.x, y: p.y, "font-size": 14, opacity: 0 }, fx);
    f.textContent = "🐟";
    animT(f, { type: "translate", values: "0,0; 14,-22; 28,0", dur: "1.2s", begin: `${i * 2.3}s;${i * 2.3 + 6}s` });
    anim(f, { attributeName: "opacity", values: "0;1;1;0", dur: "6s", begin: `${i * 2.3}s` });
  });

  // ================= ЛАВА: ИСКРЫ, СВЕТЛЯЧКИ =================
  for (let i = 0; i < 25; i++) {
    const x = 1330 + rnd() * 160, y = 160 + rnd() * 160;
    const e = el("circle", { cx: x, cy: y, r: 1.6, fill: "#ffb347", opacity: 0 }, fx);
    anim(e, { attributeName: "cy", values: `${y};${y - 40}`, dur: `${2 + rnd() * 2}s`, begin: `${rnd() * 3}s` });
    anim(e, { attributeName: "opacity", values: "0;1;0", dur: `${2 + rnd() * 2}s`, begin: `${rnd() * 3}s` });
  }
  for (let i = 0; i < 45; i++) {
    const x = 170 + rnd() * 900, y = 430 + rnd() * 420;
    if (y < 0.55 * x + 250) continue; // только наша сторона
    const f = el("circle", { cx: x, cy: y, r: 1.8, fill: "#e8ff8a", opacity: 0, filter: "url(#glow)" }, fx);
    anim(f, { attributeName: "opacity", values: "0;1;0", dur: `${2 + rnd() * 3}s`, begin: `${rnd() * 4}s` });
    animT(f, { type: "translate", values: `0,0;${(rnd() - .5) * 20},${(rnd() - .5) * 20};0,0`, dur: `${4 + rnd() * 4}s` });
  }

  // ================= ПОДПИСИ ОБЛАСТЕЙ =================
  const label = (x, y, text, rot = 0, big = false) =>
    txt(labels, text, { class: "map-label" + (big ? " big" : ""), x, y, "text-anchor": "middle", transform: `rotate(${rot} ${x} ${y})` });
  label(905, 712, "ЛЕС ВЕЧНОГО ФИДА", -6, true);
  label(640, 690, "БОЛОТО ОТМАЗОК", -12);
  label(850, 335, "ДОЛИНА РЕПОРТОВ", 8, true);
  label(1090, 200, "ХОЛМ ТИЛЬТА", -4);
  label(1340, 570, "ЗДЕСЬ ВОДЯТСЯ РОШАНЫ", -3);
  label(450, 250, "ПУСТОШЬ ТОКСИКОВ", 10);
  label(640, 848, "РАВНИНА «ИЗИ КАТКА»", -2);
  { const p = onRiver(0.32), a = riverAngle(0.32); label(p.x, p.y + 6, "Р Е К А   С Л Ё З   Т И М М Е Й Т О В", a); }
  { const p = onRiver(0.6), a = riverAngle(0.6); label(p.x, p.y + 6, "П Л Я Ж   А К В А Д И С К О Т Е К И", a); }

  // сетка координат
  const gridG = el("g", { opacity: .9 }, labels);
  "АБВГДЕЖЗ".split("").forEach((c, i) => {
    const x = 100 + i * 200;
    el("line", { x1: x, y1: 0, x2: x, y2: 1000, stroke: "#f6e7c1", "stroke-width": .6, opacity: .07 }, gridG);
    txt(gridG, c, { class: "grid-t", x: x, y: 992, "text-anchor": "middle" });
  });
  [1, 2, 3, 4, 5].forEach((n, i) => {
    const y = 100 + i * 200;
    el("line", { x1: 0, y1: y, x2: 1600, y2: y, stroke: "#f6e7c1", "stroke-width": .6, opacity: .07 }, gridG);
    txt(gridG, String(n), { class: "grid-t", x: 10, y: y + 4 });
  });

  // компас
  {
    const g = el("g", { transform: "translate(1540,620)" }, labels);
    el("circle", { r: 30, fill: "#0e0b08", opacity: .55, stroke: "#d4a843", "stroke-width": 1.5 }, g);
    el("polygon", { points: "0,-26 5,0 0,26 -5,0", fill: "#d4a843" }, g);
    el("polygon", { points: "-26,0 0,5 26,0 0,-5", fill: "#8a6d2a" }, g);
    el("polygon", { points: "0,-26 5,0 -5,0", fill: "#ff4b3a" }, g);
    [["ТИЛЬТ", 0, -36], ["ФИД", 0, 44], ["WC", -44, 4], ["GG", 44, 4]].forEach(([t, x, y]) =>
      txt(g, t, { class: "map-small", x, y, "text-anchor": "middle" }));
    animT(g.children[1], { type: "rotate", values: "-8;8;-8", dur: "4s" });
    tip(g, "Компас Сани. Всегда показывает на туалет.");
  }
  // масштаб
  {
    const g = el("g", { transform: "translate(270,972)" }, labels);
    el("rect", { x: 0, y: 0, width: 50, height: 5, fill: "#f6e7c1" }, g);
    el("rect", { x: 50, y: 0, width: 50, height: 5, fill: "#1b1408", stroke: "#f6e7c1", "stroke-width": 1 }, g);
    txt(g, "0", { class: "map-small", x: 0, y: -4, "text-anchor": "middle" });
    txt(g, "1 смерть Сани", { class: "map-small", x: 100, y: -4, "text-anchor": "middle" });
  }

  // ================= НЕБО: облака, птицы =================
  [[200, 300, 160, 70], [900, 650, 200, 80], [1300, 250, 170, 60]].forEach(([x, y, rx, ry], i) => {
    const c = el("ellipse", { cx: x, cy: y, rx, ry, fill: "#000", opacity: .2, filter: "url(#blur30)" }, sky);
    animT(c, { type: "translate", values: `-300,-120; 1900,500`, dur: `${70 + i * 15}s`, begin: `${-i * 25}s` });
  });
  for (let f = 0; f < 2; f++) {
    const flock = el("g", {}, sky);
    for (let b = 0; b < 5; b++) {
      const bx = b * 12 - 24, by = Math.abs(b - 2) * 8;
      const bird = el("path", { d: `M${bx - 5},${by} Q${bx - 2},${by - 4} ${bx},${by} Q${bx + 2},${by - 4} ${bx + 5},${by}`,
        fill: "none", stroke: "#111", "stroke-width": 1.6 }, flock);
      animT(bird, { type: "scale", additive: "sum", values: "1,1;1,0.3;1,1", dur: ".5s", begin: `${b * .1}s` });
    }
    animT(flock, { type: "translate", values: f ? "1700,200; -100,700" : "-100,150; 1700,450", dur: f ? "34s" : "28s", begin: `${-f * 12}s` });
  }

  // ================= ГЕРОИ С ЛИЦОМ САНИ =================
  function head(g, href, x, y, w) {
    const h = href === FACE_GL ? w * 418 / 300 : w * 396 / 300;
    el("image", { href, x: x - w / 2, y, width: w, height: h }, g);
    return h;
  }
  function bubble(g, text, x, y) {
    const w = text.length * 9.4 + 22;
    const b = el("g", { transform: `translate(${x},${y})`, "data-bubble": "1" }, g);
    el("rect", { x: -w / 2, y: -22, width: w, height: 26, rx: 12, fill: "#fff", stroke: "#000", "stroke-width": 2 }, b);
    el("path", { d: "M-6,3 L-14,16 L4,3 Z", fill: "#fff", stroke: "#000", "stroke-width": 2, "stroke-linejoin": "round" }, b);
    el("rect", { x: -9, y: 0, width: 15, height: 4, fill: "#fff" }, b);
    txt(b, text, { class: "bubble-t", "text-anchor": "middle", y: -4 });
    anim(b, { attributeName: "opacity", values: "0;1;1;0;0", keyTimes: "0;.08;.6;.68;1", dur: "7s" });
    return b;
  }

  const HEROES = {
    slark(g) {
      el("path", { d: "M-26,-6 Q-34,-40 -14,-46 L14,-46 Q34,-40 26,-6 L18,26 L-18,26 Z", fill: "#1f2c57", stroke: "#0b1230", "stroke-width": 2 }, g);
      el("path", { d: "M-14,-46 L-22,-64 L-6,-48 M0,-48 L0,-70 L8,-48 M14,-46 L24,-62 L10,-46", fill: "#3b5bb8", stroke: "#0b1230", "stroke-width": 2 }, g);
      el("path", { d: "M-18,26 L-22,48 M18,26 L22,48", stroke: "#1f2c57", "stroke-width": 9, "stroke-linecap": "round" }, g);
      el("path", { d: "M24,-24 L48,-36", stroke: "#1f2c57", "stroke-width": 8, "stroke-linecap": "round" }, g);
      el("path", { d: "M46,-36 L64,-56", stroke: "#cfd8e8", "stroke-width": 4, "stroke-linecap": "round" }, g);
      el("path", { d: "M-24,-24 L-44,-8", stroke: "#1f2c57", "stroke-width": 8, "stroke-linecap": "round" }, g);
      [[-40, -60], [40, -70], [-46, 10]].forEach(([x, y], i) => {
        const d = el("path", { d: `M${x},${y} q4,7 0,10 q-4,-3 0,-10`, fill: "#7fc3df" }, g);
        animT(d, { type: "translate", values: "0,0;0,14", dur: "1.2s", begin: `${i * .4}s` });
      });
      head(g, FACE, 0, -104, 54);
      bubble(g, "ИЗИ КАТКА", 0, -112);
    },
    ghost(g) {
      g.setAttribute("opacity", ".6");
      el("path", { d: "M-24,-40 Q-30,-6 -24,22 Q-16,30 -10,20 Q-4,32 2,20 Q8,32 14,20 Q22,30 26,20 Q30,-6 24,-40 Z", fill: "#a9e7ff", stroke: "#5fb8d8", "stroke-width": 2 }, g);
      el("path", { d: "M-12,-40 L-18,-58 L-4,-42 M4,-42 L10,-60 L14,-40", fill: "#d4f4ff", stroke: "#5fb8d8", "stroke-width": 2 }, g);
      const h = el("g", { opacity: ".85" }, g); head(h, FACE, 0, -96, 44);
      animT(g, { type: "translate", values: "0,0;0,-8;0,0", dur: "3s" });
    },
    toilet(g) {
      el("rect", { x: -22, y: -52, width: 44, height: 30, rx: 4, fill: "#eef2f5", stroke: "#8a96a3", "stroke-width": 2 }, g);
      el("rect", { x: -6, y: -56, width: 12, height: 5, rx: 2, fill: "#c9d1d9" }, g);
      el("path", { d: "M-24,-20 Q-26,-50 0,-52 Q26,-50 24,-20 L22,6 L-22,6 Z", fill: "#2b49c9", stroke: "#15236a", "stroke-width": 2 }, g);
      el("ellipse", { cx: 0, cy: 10, rx: 34, ry: 14, fill: "#fff", stroke: "#8a96a3", "stroke-width": 2 }, g);
      el("path", { d: "M-20,18 Q-18,40 -6,44 L6,44 Q18,40 20,18", fill: "#f3f5f7", stroke: "#8a96a3", "stroke-width": 2 }, g);
      el("path", { d: "M-14,6 L-26,30 M14,6 L26,30", stroke: "#222", "stroke-width": 9, "stroke-linecap": "round" }, g);
      txt(g, "🧻", { x: 34, y: -50, "font-size": 20 });
      head(g, FACE_GL, 0, -106, 44);
    },
    magician(g) {
      el("path", { d: "M-34,30 L-14,-40 L14,-40 L34,30 Z", fill: "#120d18", stroke: "#000", "stroke-width": 2 }, g);
      el("path", { d: "M-14,-40 L-8,24 L8,24 L14,-40 Z", fill: "#7a1020" }, g);
      el("path", { d: "M20,-20 L52,-44", stroke: "#000", "stroke-width": 5, "stroke-linecap": "round" }, g);
      el("path", { d: "M47,-40 L53,-46", stroke: "#fff", "stroke-width": 5, "stroke-linecap": "round" }, g);
      const sp = txt(g, "✨", { x: 56, y: -50, "font-size": 18 });
      anim(sp, { attributeName: "opacity", values: "1;.2;1", dur: "1s" });
      head(g, FACE, 0, -96, 44);
      el("rect", { x: -26, y: -102, width: 52, height: 7, rx: 3, fill: "#111" }, g);
      el("rect", { x: -17, y: -138, width: 34, height: 38, fill: "#111" }, g);
      el("rect", { x: -17, y: -110, width: 34, height: 6, fill: "#7a1020" }, g);
      const m = txt(g, "-25 MMR", { x: 0, y: -140, "text-anchor": "middle", "font-size": 13, fill: "#f5c542", "font-weight": 700 });
      animT(m, { type: "translate", values: "0,0;0,-30", dur: "2.2s" });
      anim(m, { attributeName: "opacity", values: "1;0", dur: "2.2s" });
    },
    storm(g) {
      // Саня в банном халате + личная грозовая туча
      el("path", { d: "M-26,30 L-22,-36 Q0,-46 22,-36 L26,30 Z", fill: "#9fc7e8", stroke: "#3d6c92", "stroke-width": 2 }, g);
      el("path", { d: "M-10,-40 L0,-10 L10,-40", fill: "none", stroke: "#3d6c92", "stroke-width": 2 }, g);
      el("rect", { x: -24, y: -4, width: 48, height: 6, fill: "#3d6c92" }, g);
      el("path", { d: "M-22,-30 L-40,-6 M22,-30 L42,-50", stroke: "#9fc7e8", "stroke-width": 9, "stroke-linecap": "round" }, g);
      el("path", { d: "M-14,30 L-16,46 M14,30 L16,46", stroke: "#e8c9a0", "stroke-width": 7, "stroke-linecap": "round" }, g);
      el("path", { d: "M-24,46 L-8,46 M8,46 L24,46", stroke: "#e33", "stroke-width": 5, "stroke-linecap": "round" }, g); // тапки
      head(g, FACE, 0, -96, 44);
      const cloud = el("g", { transform: "translate(0,-128)" }, g);
      [[-20, 0, 16], [0, -8, 20], [20, 0, 15], [8, 6, 14], [-10, 6, 14]].forEach(([x, y, r]) =>
        el("circle", { cx: x, cy: y, r, fill: "#4b5160", stroke: "#2a2e38", "stroke-width": 1.5 }, cloud));
      for (let i = 0; i < 6; i++) {
        const d = el("line", { x1: -22 + i * 9, y1: 14, x2: -25 + i * 9, y2: 22, stroke: "#8fd3ff", "stroke-width": 1.5 }, cloud);
        animT(d, { type: "translate", values: "0,0;-4,60", dur: ".7s", begin: `${i * .12}s` });
        anim(d, { attributeName: "opacity", values: "1;0", dur: ".7s", begin: `${i * .12}s` });
      }
      const bolt = el("polygon", { points: "6,12 -4,40 4,40 -6,66 14,32 5,32 12,12", fill: "#fff35c", stroke: "#fff", "stroke-width": 1, opacity: 0 }, cloud);
      anim(bolt, { attributeName: "opacity", values: "0;0;1;0;1;0;0", keyTimes: "0;.7;.72;.75;.78;.82;1", dur: "3s" });
    },
  };

  const open = (p) => () => window.openMeme && window.openMeme(p);
  const bind = (node, p) => {
    node.addEventListener("click", open(p));
    node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(p)(); } });
  };
  const faceOf = (hero) => (hero === "toilet" || hero === "boat" ? FACE_GL : FACE);

  for (const p of PINS) {
    const pg = el("g", { class: "pin", transform: `translate(${p.x},${p.y})`, tabindex: "0", role: "button", "aria-label": p.title }, pinsLayer);
    el("title", {}, pg).textContent = p.title + " — нажми";
    if (p.hero) {
      el("ellipse", { cx: 0, cy: 50, rx: 40, ry: 10, fill: "#000", opacity: .45 }, pg);
      const ring = el("ellipse", { cx: 0, cy: 50, rx: 44, ry: 12, fill: "none", stroke: "#f5c542", "stroke-width": 2 }, pg);
      anim(ring, { attributeName: "opacity", values: "1;.2;1", dur: "2s" });
      const body = el("g", {}, pg);
      HEROES[p.hero](body);
      animT(body, { type: "translate", values: "0,0;0,-3;0,0", dur: "1.6s" });
      txt(pg, p.label, { class: "pin-label", "text-anchor": "middle", y: 78 });
      p.face = faceOf(p.hero);
    } else {
      const r = p.small ? 20 : 28;
      const ring = el("circle", { r, fill: "none", stroke: "#f5c542", "stroke-width": 2 }, pg);
      anim(ring, { attributeName: "r", values: `${r};${r + 12};${r}`, dur: "2.4s" });
      anim(ring, { attributeName: "opacity", values: "1;0;1", dur: "2.4s" });
      el("circle", { class: "pin-bg", r, fill: "#0e0b08", stroke: "#d4a843", "stroke-width": 3 }, pg);
      txt(pg, p.icon, { "text-anchor": "middle", "dominant-baseline": "central", "font-size": p.small ? 20 : 28, y: 1 });
      txt(pg, p.label, { class: "pin-label" + (p.small ? " small" : ""), "text-anchor": "middle", y: r + 24 });
    }
    bind(pg, p);
  }

  // ================= ЛЕТАЮЩИЕ: Герасим, Батрайдер на кресле, курьер =================
  // Герасим на лодке
  {
    const ger = { title: "Герасим", face: FACE_GL,
      text: ["Плавает по реке туда-сюда с 2019 года.", "", ">в лодке камень", ">зачем камень — не говорит",
        ">на вопрос «где Муму» отвечает «какая Муму»", ">на вопрос «где свёрток» отвечает «какой свёрток»", "", "Тургенев: 2400 об/мин."] };
    const boat = el("g", { class: "pin", tabindex: "0", role: "button", "aria-label": "Герасим" }, flyers);
    el("title", {}, boat).textContent = "Герасим — нажми";
    const b = el("g", {}, boat);
    el("ellipse", { cx: 0, cy: 22, rx: 52, ry: 8, fill: "#bfe9f7", opacity: .35 }, b);
    el("path", { d: "M-46,6 L46,6 L34,26 L-34,26 Z", fill: "#6b4423", stroke: "#3a220f", "stroke-width": 2 }, b);
    el("path", { d: "M-22,6 Q-24,-24 0,-26 Q24,-24 22,6 Z", fill: "#fff", stroke: "#999", "stroke-width": 2 }, b);
    el("path", { d: "M10,-10 L56,30", stroke: "#a07040", "stroke-width": 5, "stroke-linecap": "round" }, b);
    txt(b, "🪨", { x: -42, y: -6, "font-size": 18 });
    head(b, FACE_GL, 0, -80, 40);
    txt(b, "ГЕРАСИМ", { class: "pin-label", "text-anchor": "middle", y: 52 });
    const mv = el("animateMotion", { dur: "40s", repeatCount: "indefinite", keyPoints: "0.04;0.3;0.04", keyTimes: "0;0.5;1", calcMode: "linear" }, boat);
    el("mpath", { href: "#river" }, mv);
    animT(b, { type: "rotate", values: "-4;4;-4", dur: "3s" });
    bind(boat, ger);
  }

  // Саня-Батрайдер: летает на реактивном кресле из компьютерного клуба
  {
    const bat = { title: "Саня-Батрайдер", face: FACE,
      text: [">вместо летучей мыши — кресло из компьютерного клуба", ">реактивная тяга: доширак + энергетик",
        ">боевой клич: «ЗА ДЕТЕЙ ВИЛЬНЮСА!»", ">залетает в пятерых", ">вылетает в таверну", "", "Кресло, кстати, не оплачено."] };
    el("path", { id: "bat-route", d: "M 380,340 C 520,180 900,150 1080,280 S 1000,500 760,440 S 300,500 380,340 Z", fill: "none" }, defs);
    const fly = el("g", { class: "pin", tabindex: "0", role: "button", "aria-label": "Саня-Батрайдер" }, flyers);
    el("title", {}, fly).textContent = "Саня-Батрайдер — нажми";
    const c = el("g", {}, fly);
    el("ellipse", { cx: 10, cy: 70, rx: 30, ry: 7, fill: "#000", opacity: .3 }, c); // тень на земле
    // пламя
    const fl = el("path", { d: "M-6,30 Q0,62 6,30 Z", fill: "#ffb020" }, c);
    animT(fl, { type: "scale", values: "1,1;1.3,1.6;1,1", dur: ".25s" });
    el("path", { d: "M-3,30 Q0,46 3,30 Z", fill: "#fff6a0" }, c);
    // кресло
    el("rect", { x: -26, y: -40, width: 20, height: 52, rx: 6, fill: "#1a1a1a", stroke: "#c41a1a", "stroke-width": 2 }, c);
    el("rect", { x: -26, y: 8, width: 50, height: 12, rx: 5, fill: "#1a1a1a", stroke: "#c41a1a", "stroke-width": 2 }, c);
    el("rect", { x: -3, y: 20, width: 6, height: 10, fill: "#555" }, c);
    // Саня в синем свитшоте
    el("path", { d: "M-8,8 L-10,-28 Q4,-36 16,-26 L18,8 Z", fill: "#2b49c9", stroke: "#15236a", "stroke-width": 2 }, c);
    el("path", { d: "M14,-20 L36,-34", stroke: "#2b49c9", "stroke-width": 8, "stroke-linecap": "round" }, c);
    el("path", { d: "M4,14 L30,16", stroke: "#222", "stroke-width": 8, "stroke-linecap": "round" }, c);
    txt(c, "🍜", { x: 32, y: -32, "font-size": 16 });
    head(c, FACE, 4, -72, 40);
    txt(c, "САНЯ-БАТРАЙДЕР", { class: "pin-label", "text-anchor": "middle", y: 44 });
    bubble(c, "ЗА ДЕТЕЙ ВИЛЬНЮСА!", 6, -78);
    animT(c, { type: "rotate", values: "-6;6;-6", dur: "2s" });
    const m = el("animateMotion", { dur: "36s", repeatCount: "indefinite" }, fly);
    el("mpath", { href: "#bat-route" }, m);
    bind(fly, bat);
  }

  // курьер со свёртком: фонтан → туалет
  {
    const cour = el("g", {}, flyers);
    tip(cour, "Курьер Сани. Возит свёртки только в одну сторону.");
    const c = el("g", {}, cour);
    el("circle", { r: 11, fill: "#7a5a3a", stroke: "#000", "stroke-width": 1.5 }, c);
    txt(c, "📦", { x: -6, y: 5, "font-size": 11 });
    el("path", { d: "M-10,-4 Q-20,-14 -6,-10 M10,-4 Q20,-14 6,-10", fill: "#ddd", stroke: "#000", "stroke-width": 1 }, c);
    animT(c, { type: "translate", values: "0,0;0,-4;0,0", dur: ".6s" });
    const m = el("animateMotion", { dur: "8s", repeatCount: "indefinite", keyPoints: "0;1;1", keyTimes: "0;.85;1", calcMode: "linear" }, cour);
    el("mpath", { href: "#" + (trail.id = "trail-path") }, m);
  }

  // данные для 3D-версии карты (map3d.js)
  window.SANYA = { PINS, HEROES, CAMPS, FACE, FACE_GL, faceOf };
})();
