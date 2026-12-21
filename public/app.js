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
};
const closeModal = () => ($("#modal").hidden = true);
$("#modal-close").onclick = closeModal;
$("#modal").onclick = (e) => { if (e.target.id === "modal") closeModal(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

// ---------- вход через Google ----------
let me = null, clientId = null, pending = null, gis = null;

function loadGIS() {
  if (gis) return gis;
  gis = new Promise((res, rej) => {
    const sc = document.createElement("script");
    sc.src = "https://accounts.google.com/gsi/client"; sc.async = true;
    sc.onload = () => { google.accounts.id.initialize({ client_id: clientId, callback: onCredential, ux_mode: "popup", auto_select: false }); res(); };
    sc.onerror = () => { gis = null; rej(new Error("Не удалось загрузить вход Google")); };
    document.head.appendChild(sc);
  });
  return gis;
}
async function onCredential(r) {
  try {
    await api("/auth/google", { method: "POST", body: JSON.stringify({ credential: r.credential }) });
    $("#login-modal").hidden = true;
    await loadMe();
    await Promise.all([loadPolls(), loadPetitions()]);
    if (pending) { const f = pending; pending = null; await f(); }
  } catch (e) { notice(e.message); }
}
async function openLogin() {
  if (!clientId) { notice("Вход через Google ещё не настроен. Загляни чуть позже."); return; }
  $("#login-modal").hidden = false;
  try {
    await loadGIS();
    $("#gbtn").innerHTML = "";
    google.accounts.id.renderButton($("#gbtn"), { theme: "filled_black", size: "large", shape: "pill", text: "signin_with", locale: "ru", width: 280 });
  } catch (e) { notice(e.message); }
}
// выполнить действие; если не вошёл — сначала вход, потом действие само
async function requireLogin(action) {
  if (me) { try { await action(); } catch (e) { if (e.needLogin) { me = null; pending = action; openLogin(); } else notice(e.message); } return; }
  pending = action; openLogin();
}
$("#login-close").onclick = () => { $("#login-modal").hidden = true; pending = null; };
$("#login-modal").onclick = (e) => { if (e.target.id === "login-modal") { $("#login-modal").hidden = true; pending = null; } };

async function loadMe() {
  const r = await api("/api/me");
  me = r.user; clientId = r.clientId;
  const bar = $("#authbar");
  if (me) {
    bar.innerHTML = `${me.picture ? `<img class="avatar" src="${esc(me.picture)}" alt="" referrerpolicy="no-referrer">` : ""}` +
      `<b>${esc(me.name)}</b> <button class="btn small" id="logout">Выйти</button>`;
    $("#logout").onclick = async () => { await api("/auth/logout", { method: "POST" }); location.reload(); };
  } else {
    bar.innerHTML = `<button class="btn gold small" id="login-btn">Войти</button>`;
    $("#login-btn").onclick = openLogin;
  }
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
      await loadPolls();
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
  b.disabled = !!(me && p.signed);
  b.innerHTML = me && p.signed ? "✓ Ты подписал. Сларк благодарит" : "✍️ Подписать петицию";
  b.onclick = () => requireLogin(async () => {
    const fresh = (await api("/api/petitions")).find((x) => x.id === p.id);
    if (!fresh?.signed) { await api(`/api/petitions/${p.id}/sign`, { method: "POST" }); notice("Подпись принята. Саня уже в курсе."); }
    await loadPetitions();
  });
}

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

// ---------- старт ----------
(async () => {
  try {
    await loadMe();
    await Promise.all([loadPolls(), loadPetitions()]);
  } catch (e) { notice(e.message); }
})();
