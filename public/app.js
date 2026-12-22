// Лендинг /sanya/: авторизация, голосования, петиции, таймер, тикер, модалка мемов.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "content-type": "application/json", ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Ошибка ${res.status}`); e.needLogin = !!data.needLogin; throw e; }
  return data;
}

function notice(text) {
  const n = $("#notice");
  n.textContent = text;
  n.hidden = false;
  clearTimeout(notice.t);
  notice.t = setTimeout(() => (n.hidden = true), 5000);
}

// ---------- бегущая строка ----------
const NEWS = [
  "СРОЧНО: Саня снова пикнул Сларка",
  "Сейсмологи зафиксировали смыв магнитудой 6.2 в районе туалета Герасима",
  "Valve рассматривает удаление кнопки «Pick» для отдельных граждан",
  "Аквадискотека сегодня в 9:00, вход свободный, выход — через таверну",
  "Гарри Луддини снова исчез. Вместе с ним исчез MMR всей команды",
  "Тургенев выходит на 2400 об/мин",
  "Учёные: винрейт Сани на Сларке нельзя выразить в процентах",
  "Рошан взял отгул, чтобы успеть на аквадискотеку",
  "ЗА ДЕТЕЙ ВИЛЬНЮСА!",
  "Официально: Саня — ТОП 1 НЕКР БЕЛОЙ ЦЕРКВИ (конкурентов в городе: 0)",
  "Над Саней-Штормом снова гроза. Синоптики разводят руками",
  "Кресло Сани-Батрайдера замечено над вражеским лесом",
];
$("#ticker").innerHTML = NEWS.map((n) => `<b>●</b>&nbsp; ${esc(n)}`).join("&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;");

// ---------- таймер аквадискотеки: каждые 9 минут ----------
function tickAqua() {
  const cycle = 9 * 60;
  const left = cycle - (Math.floor(Date.now() / 1000) % cycle);
  const el = $("#aqua");
  if (left > cycle - 15) {
    el.textContent = "🪩 ИДЁТ";
    el.classList.add("party");
  } else {
    el.classList.remove("party");
    el.textContent = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  }
}
setInterval(tickAqua, 1000);
tickAqua();

// ---------- модалка для меток на карте ----------
window.openMeme = (p) => {
  const face = $("#modal-face");
  face.hidden = !p.face;
  if (p.face) face.src = p.face;
  $("#modal-icon").textContent = p.face ? "" : p.icon;
  $("#modal-title").textContent = p.title;
  $("#modal-body").innerHTML = p.text
    .map((line) => (line === "" ? "<br>" : line.startsWith(">")
      ? `<div class="q">${esc(line)}</div>` : `<div>${esc(line)}</div>`))
    .join("");
  $("#modal").hidden = false;
  // аквадискотека — с музыкой
  const mb = $("#modal-music");
  mb.hidden = p.id !== "aqua";
  $("#modal-game").hidden = p.id !== "lane";
  if (p.id === "aqua" && window.aquaMusic) { aquaMusic.start(); mb.textContent = "🔇 Выключить музыку"; }
};
$("#modal-music").onclick = () => {
  aquaMusic.toggle(); setMusicPref(aquaMusic.playing);
  $("#modal-music").textContent = aquaMusic.playing ? "🔇 Выключить музыку" : "🔊 Включить музыку";
};
const closeModal = () => { $("#modal").hidden = true; if (window.aquaMusic && !bgMusic) aquaMusic.stop(); };
$("#modal-close").onclick = closeModal;
$("#modal").onclick = (e) => { if (e.target.id === "modal") closeModal(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

// ---------- анонимное голосование ----------
// Входа нет: сервер сам выдаёт устройству анонимный id при первом голосе.
let me = null;
async function requireLogin(action) {
  try { await action(); } catch (e) { notice(e.message); }
}
async function loadMe() {
  const r = await api("/api/me");
  me = r.user;
  $("#authbar").innerHTML = `<span class="chip anon">🕶 ${me ? esc(me.name) : "Голосуешь анонимно"}</span>`;
}

// ---------- голосования ----------
async function loadPolls() {
  const polls = await api("/api/polls");
  $("#polls").innerHTML = polls.map((p) => {
    const total = p.options.reduce((s, o) => s + o.votes, 0);
    return `<div class="poll panel">
      <h3>${esc(p.question)}</h3>
      ${p.options.map((o) => {
        const pct = total ? Math.round((o.votes / total) * 100) : 0;
        return `<button class="opt ${p.my_vote === o.id ? "mine" : ""}" data-poll="${p.id}" data-opt="${o.id}">
          <div class="bar" style="width:${pct}%"></div>
          <span>${esc(o.text)}</span><span class="cnt">${pct}% · ${o.votes}</span>
        </button>`;
      }).join("")}
      <div class="meta">Всего голосов: ${total}. Голос можно перекинуть, как Саня перекидывает вину на саппортов.</div>
    </div>`;
  }).join("");

  document.querySelectorAll(".opt").forEach((b) => {
    b.onclick = () => requireLogin(async () => {
      await api(`/api/polls/${b.dataset.poll}/vote`, { method: "POST", body: JSON.stringify({ option_id: Number(b.dataset.opt) }) });
      await Promise.all([loadMe(), loadPolls()]);
    });
  });
}

// ---------- петиции ----------
function renderFeatured(list) {
  // главная петиция — №1 из seed.sql («ЗАПРЕТИТЬ САНЕ ПИКАТЬ СЛАРКА»)
  const p = list.find((x) => x.id === 1) || list[list.length - 1];
  if (!p) return;
  $("#feat-count").textContent = p.signatures;
  $("#feat-goal").textContent = p.goal;
  $("#feat-bar").style.width = Math.min(100, (p.signatures / p.goal) * 100) + "%";
  const left = p.goal - p.signatures;
  $("#feat-left").textContent = left > 0 ? `осталось ${left}` : "цель достигнута!";
  const b = $("#feat-sign");
  b.disabled = !!p.signed;
  b.innerHTML = p.signed ? "✓ Ты подписал. Сларк благодарит" : "✍️ Подписать петицию";
  b.onclick = () => requireLogin(async () => {
    const fresh = (await api("/api/petitions")).find((x) => x.id === p.id);
    if (!fresh?.signed) { await api(`/api/petitions/${p.id}/sign`, { method: "POST" }); notice("Подпись принята. Саня уже в курсе."); }
    await Promise.all([loadMe(), loadPetitions()]);
  });
}

// ---------- кнопка «ЗАЕБАТЬ САНЮ» ----------
function setTrollCount(n) { if (n) $("#troll-count").textContent = "· уже " + n + " раз"; }
async function loadTroll() { try { setTrollCount((await api("/api/troll")).count); } catch {} }
$("#troll-btn").onclick = () => requireLogin(async () => {
  const b = $("#troll-btn");
  b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake");
  const r = await api("/api/troll", { method: "POST" });
  setTrollCount(r.count);
  notice(r.sent ? "📣 Доставлено. Саня уже вздрогнул." : "📣 Принято! Саня получит, как только бот окажется в чате.");
});

async function loadPetitions() {
  const list = await api("/api/petitions");
  renderFeatured(list);
  $("#petitions").innerHTML = list.map((p) => {
    const pct = Math.min(100, Math.round((p.signatures / p.goal) * 100));
    const done = p.signatures >= p.goal;
    return `<div class="pet panel">
      <h3>${esc(p.title)}${done ? `<span class="stamp">ПРИНЯТО</span>` : ""}</h3>
      <p>${esc(p.body)}</p>
      <div class="progress"><div style="width:${pct}%"></div></div>
      <div class="row">
        <div class="meta">Подписей: <b>${p.signatures}</b> из ${p.goal} · автор: ${esc(p.author)}</div>
        <button class="btn ${p.signed ? "" : "gold"} small" data-sign="${p.id}" ${p.signed ? "disabled" : ""}>
          ${p.signed ? "✓ Подписано" : "Подписать"}</button>
      </div>
    </div>`;
  }).join("") || `<div class="panel locked">Петиций нет. Саня временно идеален (нет).</div>`;

  document.querySelectorAll("[data-sign]").forEach((b) => {
    b.onclick = () => requireLogin(async () => {
      await api(`/api/petitions/${b.dataset.sign}/sign`, { method: "POST" });
      await loadPetitions();
    });
  });
}

$("#petform").onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target, f = form.elements;
  requireLogin(async () => {
    await api("/api/petitions", { method: "POST", body: JSON.stringify({ title: f.title.value, body: f.body.value }) });
    form.reset();
    notice("Петиция вынесена. Саня уже нервничает.");
    await loadPetitions();
  });
};

// ---------- фоновая музыка: играет с открытия сайта ----------
const MUSIC_KEY = "antisanya-music";
let bgMusic = (() => { try { return localStorage.getItem(MUSIC_KEY) !== "off"; } catch (e) { return true; } })();
function setMusicPref(on) { bgMusic = on; try { localStorage.setItem(MUSIC_KEY, on ? "on" : "off"); } catch (e) {} }
function updateMusicUI() {
  const b = $("#music-btn"), on = aquaMusic.playing && !aquaMusic.blocked;
  b.textContent = on ? "🔊" : "🔇";
  b.classList.toggle("off", !on);
  $("#music-hint").hidden = !(bgMusic && aquaMusic.blocked);
}
document.addEventListener("aqua-music", updateMusicUI);
function unlockMusic(e) {
  if (e && e.target && e.target.closest && e.target.closest("#music-btn, #modal-music")) return;
  if (!bgMusic) return;
  if (!aquaMusic.playing) aquaMusic.start();
  Promise.resolve(aquaMusic.resume()).then(updateMusicUI);
  setTimeout(updateMusicUI, 300);
}
["pointerdown", "keydown", "touchend"].forEach((ev) => document.addEventListener(ev, unlockMusic, { capture: true, passive: true }));
$("#music-btn").onclick = () => {
  if (aquaMusic.playing && !aquaMusic.blocked) { aquaMusic.stop(); setMusicPref(false); }
  else { setMusicPref(true); aquaMusic.start(); aquaMusic.resume(); }
  setTimeout(updateMusicUI, 300);
};
if (bgMusic) { aquaMusic.start(); setTimeout(updateMusicUI, 600); } else updateMusicUI();

// ---------- старт ----------
(async () => {
  try {
    await loadMe();
    await Promise.all([loadPolls(), loadPetitions(), loadTroll()]);
  } catch (e) { notice(e.message); }
})();
