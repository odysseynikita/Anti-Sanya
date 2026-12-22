// АНТИ САНЯ — бэкенд (Cloudflare Pages, режим _worker.js).
// Telegram: при каждой подписи петиции против Сларка бот пишет подписчикам (Сане); при накрутке — одно сообщение в минуту. Токен бота — секрет TG_BOT_TOKEN.
// Сайт открыт всем по ссылке. Голосовать и подписывать можно без входа:
// каждое устройство получает анонимный id (cookie) и голосует один раз.
// Статика берётся из этого репозитория на GitHub (raw), поэтому правки в public/ попадают на сайт сами.
function build() {
  const RAW = "https://raw.githubusercontent.com/odysseynikita/Anti-Sanya/main/public";
  const TYPES = {
    html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8",
    json: "application/json", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    svg: "image/svg+xml", woff2: "font/woff2", ico: "image/x-icon", txt: "text/plain; charset=utf-8",
  };
  const DEVICE_DAYS = 730;
  const NEW_DEVICES_PER_IP_PER_DAY = 20;

  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
  function cookies(req) {
    const out = {};
    for (const part of (req.headers.get("cookie") || "").split(";")) {
      const i = part.indexOf("=");
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
  }
  const setCookie = (n, v, age) => n + "=" + encodeURIComponent(v) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + age;
  function rnd(bytes) {
    const a = new Uint8Array(bytes); crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function sha(s) {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  const sameOrigin = (req, url) => { const o = req.headers.get("origin"); return !o || o === url.origin; };

  // ---------- анонимные устройства ----------
  async function getUser(req, env) {
    const did = cookies(req).did;
    if (!did || !/^[a-f0-9]{32}$/.test(did)) return null;
    return await env.DB.prepare("SELECT id, name FROM users WHERE email = ?").bind("device:" + did).first();
  }
  async function ensureUser(req, env) {
    const user = await getUser(req, env);
    if (user) return { user };
    const ip = await sha("antisanya:" + (req.headers.get("cf-connecting-ip") || "?"));
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE ip_hash = ? AND created_at > ?")
      .bind(ip, Date.now() - 86400000).first();
    if (n.n >= NEW_DEVICES_PER_IP_PER_DAY) return { error: "С этой сети сегодня уже голосовало слишком много «новых» устройств. Саня, это ты?" };
    const did = rnd(16);
    const created = await env.DB.prepare(
      "INSERT INTO users (email, name, picture, created_at, ip_hash) VALUES (?, ?, NULL, ?, ?) RETURNING id, name"
    ).bind("device:" + did, "Аноним #" + did.slice(0, 4).toUpperCase(), Date.now(), ip).first();
    return { user: created, cookie: setCookie("did", did, DEVICE_DAYS * 86400) };
  }
  async function write(req, env, handler) {
    const r = await ensureUser(req, env);
    if (r.error) return json({ error: r.error }, 429);
    const res = await handler(r.user);
    if (r.cookie) res.headers.append("set-cookie", r.cookie);
    return res;
  }

  // ---------- статика ----------
  async function serveStatic(req, env, ctx, url) {
    let path = url.pathname;
    if (path.endsWith("/")) path += "index.html";
    else if (!/\.[a-z0-9]+$/i.test(path)) path += ".html";
    if (path.includes("..") || path.includes("_worker")) return new Response("Не найдено", { status: 404 });
    if (env.ASSETS) {
      const a = await env.ASSETS.fetch(req);
      if (a.status !== 404) return a;
    }
    const cache = caches.default;
    const key = new Request(url.origin + path);
    const hit = await cache.match(key);
    if (hit) return hit;
    const r = await fetch(RAW + path, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!r.ok) return new Response("Не найдено", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    const ext = path.split(".").pop().toLowerCase();
    const res = new Response(r.body, { headers: { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": "public, max-age=300" } });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }

  // ---------- голосования ----------
  async function listPolls(env, user) {
    const [polls, options, mine] = await Promise.all([
      env.DB.prepare("SELECT id, question FROM polls ORDER BY id DESC").all(),
      env.DB.prepare("SELECT o.id, o.poll_id, o.text, (SELECT COUNT(*) FROM votes v WHERE v.option_id = o.id) AS votes FROM poll_options o ORDER BY o.id").all(),
      user ? env.DB.prepare("SELECT poll_id, option_id FROM votes WHERE user_id = ?").bind(user.id).all() : { results: [] },
    ]);
    const my = Object.fromEntries(mine.results.map((r) => [r.poll_id, r.option_id]));
    return json(polls.results.map((p) => ({ ...p, my_vote: my[p.id] ?? null, options: options.results.filter((o) => o.poll_id === p.id) })));
  }
  async function vote(req, env, user, pollId) {
    const body = await req.json().catch(() => ({}));
    const opt = await env.DB.prepare("SELECT id FROM poll_options WHERE id = ? AND poll_id = ?").bind(Number(body.option_id), pollId).first();
    if (!opt) return json({ error: "Такого варианта нет. Как и побед у Сани." }, 400);
    await env.DB.prepare(
      "INSERT INTO votes (poll_id, user_id, option_id, created_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(poll_id, user_id) DO UPDATE SET option_id = excluded.option_id, created_at = excluded.created_at"
    ).bind(pollId, user.id, opt.id, Date.now()).run();
    return json({ ok: true });
  }

  // ---------- петиции ----------
  async function listPetitions(env, user) {
    const { results } = await env.DB.prepare(
      "SELECT p.id, p.title, p.body, p.goal, p.created_at, COALESCE(u.name, 'Анонимный эксперт по Сларку') AS author, " +
      "(SELECT COUNT(*) FROM signatures s WHERE s.petition_id = p.id) AS signatures, " +
      "EXISTS(SELECT 1 FROM signatures s WHERE s.petition_id = p.id AND s.user_id = ?) AS signed " +
      "FROM petitions p LEFT JOIN users u ON u.id = p.author_id ORDER BY p.id DESC"
    ).bind(user ? user.id : -1).all();
    return json(results);
  }
  async function createPetition(req, env, user) {
    const b = await req.json().catch(() => ({}));
    const title = String(b.title || "").trim(), text = String(b.body || "").trim();
    if (title.length < 3 || title.length > 120) return json({ error: "Заголовок от 3 до 120 символов." }, 400);
    if (text.length < 3 || text.length > 2000) return json({ error: "Текст от 3 до 2000 символов." }, 400);
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM petitions WHERE author_id = ? AND created_at > ?").bind(user.id, Date.now() - 86400000).first();
    if (recent.n >= 5) return json({ error: "Не больше 5 петиций в день. Иди потрогай траву." }, 429);
    const row = await env.DB.prepare("INSERT INTO petitions (title, body, author_id, goal, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind(title, text, user.id, 10, Date.now()).first();
    await env.DB.prepare("INSERT OR IGNORE INTO signatures (petition_id, user_id, created_at) VALUES (?, ?, ?)").bind(row.id, user.id, Date.now()).run();
    return json({ ok: true, id: row.id });
  }
  async function sign(env, ctx, user, petitionId) {
    const p = await env.DB.prepare("SELECT id FROM petitions WHERE id = ?").bind(petitionId).first();
    if (!p) return json({ error: "Петиция утонула." }, 404);
    const r = await env.DB.prepare("INSERT OR IGNORE INTO signatures (petition_id, user_id, created_at) VALUES (?, ?, ?)").bind(petitionId, user.id, Date.now()).run();
    if (r.meta && r.meta.changes > 0) ctx.waitUntil(queueSignature(env, petitionId).catch((e) => console.error("tg", e)));
    return json({ ok: true });
  }


  // ---------- Telegram: сообщения Сане о новых подписях ----------
  const SITE = "https://antisanya-7ws.pages.dev";
  const TG_WINDOW = 60 * 1000; // обычные подписи — каждая отдельно; при накрутке — одно сообщение в минуту
  const SLARK_PETITION = 1; // «Запретить Сане пикать Сларка»
  function plural(n, a, b, c) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return a;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return b;
    return c;
  }
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  async function tgSecret(env) { return (await sha("tg:" + env.TG_BOT_TOKEN)).slice(0, 32); }
  async function tg(env, method, payload) {
    const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/" + method, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    });
    return r.json();
  }
  async function getState(env, k) { const r = await env.DB.prepare("SELECT v FROM tg_state WHERE k = ?").bind(k).first(); return r ? r.v : null; }
  async function setState(env, k, v) { await env.DB.prepare("INSERT INTO tg_state (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v).run(); }

  function messageFor(rows, pending) {
    const r = rows[0], n = pending[r.id], S = r.sig, G = r.goal, left = Math.max(0, G - S);
    let text;
    if (S >= G) {
      text = "✅ " + S + " из " + G + "! Петиция «Запретить Сане пикать Сларка» ПРИНЯТА. Саня, удаляй Сларка из избранного. Никита проконтролирует.";
    } else if (n > 1) {
      text = "🐟 Сларк-флешмоб! За минуту запрет твоего пика подписали ещё " + n + " " + plural(n, "человек", "человека", "человек") + ". Уже " + S + " из " + G + ". — Никита";
    } else {
      text = pick([
        "🐟 Сларк плачет от счастья: ещё кто-то подписал запрет твоего пика. Подписей: " + S + "/" + G + ". Никита передаёт: «сдай ключи от Сларка».",
        "🚨 ТРЕВОГА! Ещё один гражданин требует забрать у тебя Сларка. " + S + " из " + G + ". Valve уже в курсе. — Никита",
        "🤡 Пуп-пуп! Клоунская почта: запрет пика Сларка +1. Счёт " + S + "/" + G + ". Аквадискотека отменяется.",
        "📜 Никита докладывает: под запретом твоего Сларка уже " + S + " " + plural(S, "подпись", "подписи", "подписей") + ". Ещё " + left + " — и кнопка Pick для тебя станет серой.",
        "🪦 На кладбище Сларков минута молчания: уже " + S + " " + plural(S, "человек подписал", "человека подписали", "человек подписали") + ", чтобы новых могил не было. — Никита",
        "🧻 Герасим, всплывай: ещё одна подпись против твоего Сларка. " + S + "/" + G + ". Утопить её не получится.",
        "🎩 Гарри Луддини, фокус не удался: подпись не исчезла. Запрет Сларка — " + S + "/" + G + ". ЗА ДЕТЕЙ ВИЛЬНЮСА!",
        "⏱ 9:00, Саня. Пока ты шёл на аквадискотеку, ещё кто-то подписал запрет Сларка. " + S + "/" + G + ".",
      ]);
    }
    return text + "\n\n" + SITE;
  }
  async function flushTelegram(env) {
    if (!env.TG_BOT_TOKEN) return;
    const last = Number((await getState(env, "last_sent")) || 0);
    if (Date.now() - last < TG_WINDOW) return;
    const pending = JSON.parse((await getState(env, "pending")) || "{}");
    const ids = Object.keys(pending).map(Number);
    if (!ids.length) return;
    const subs = (await env.DB.prepare("SELECT chat_id FROM tg_subscribers").all()).results;
    if (!subs.length) return; // копим, пока Саня не нажмёт Start
    await setState(env, "last_sent", String(Date.now()));
    await setState(env, "pending", "{}");
    const rows = [];
    for (const id of ids) {
      const r = await env.DB.prepare("SELECT p.id, p.title, p.goal, (SELECT COUNT(*) FROM signatures s WHERE s.petition_id = p.id) AS sig FROM petitions p WHERE p.id = ?").bind(id).first();
      if (r) rows.push(r);
    }
    if (!rows.length) return;
    const text = messageFor(rows, pending);
    for (const s of subs) {
      const res = await tg(env, "sendMessage", { chat_id: s.chat_id, text, disable_web_page_preview: true });
      if (!res.ok && res.error_code === 403) await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(s.chat_id).run();
    }
  }
  async function queueSignature(env, petitionId) {
    if (!env.TG_BOT_TOKEN || petitionId !== SLARK_PETITION) return;
    const pending = JSON.parse((await getState(env, "pending")) || "{}");
    pending[petitionId] = (pending[petitionId] || 0) + 1;
    await setState(env, "pending", JSON.stringify(pending));
    await flushTelegram(env);
  }
  // ---------- кнопка «ЗАЕБАТЬ САНЮ» ----------
  const SANYA_TAG = ""; // юзернейм Сани для отметки, например "@username"
  const TROLL_DEVICE_GAP = 30 * 1000; // одно устройство — не чаще раза в 30 с
  const TROLL_GLOBAL_GAP = 5 * 1000;  // всем вместе — не чаще раза в 5 с
  const TROLLS = [
    "🚽 Саня, тебя вызывают в туалет. Срочно. Герасим ждёт.",
    "🐟 Сларк передаёт: «Отпусти меня, я хочу жить».",
    "⏱ Саня, уже почти 9:00. Ты знаешь, что это значит. Аквадискотека открывает двери.",
    "🎩 Гарри Луддини, покажи фокус: исчезни из пика Сларка.",
    "🪦 На кладбище Сларков освободилось место. Догадайся для кого.",
    "📉 Твой MMR только что позвонил. Спрашивал, когда ты перестанешь.",
    "🤡 Пуп-пуп! Клоунская доставка. Посылка: напоминание, что ты Саня Туалет.",
    "🧻 Герасим, свёрток всплыл. Объяснишься?",
    "🏆 Поздравляем! Ты всё ещё ТОП-1 НЕКР БЕЛОЙ ЦЕРКВИ. Конкурентов по-прежнему 0.",
    "👶 ЗА ДЕТЕЙ ВИЛЬНЮСА! (Саня, они просили больше не пикать Сларка.)",
    "🌊 Вражеская команда уже собирается у тебя на линии. Дресс-код: мокрый.",
    "📜 Valve рассмотрела твою заявку на Сларка. Ответ: нет.",
    "🔔 Динь-динь! Это просто чтобы ты знал: тебя тут обсуждают.",
    "🦎 Кобольды-саппорты нафармили больше тебя. Опять.",
    "🧠 Интеллект: NaN. Ловкость (в туалете): 99. Обновление профиля Сани.",
    "🚨 Внимание! Саня в сети. Всем держать кнопку Pick подальше от него.",
    "🐉 Рошан взял отгул, чтобы лично посмотреть, как ты фидишь.",
    "⚰️ Тургенев переворачивается в гробу каждый раз, когда ты нажимаешь Pick.",
  ];
  async function trollCount(env) { return Number((await getState(env, "troll_count")) || 0); }
  async function troll(env, user) {
    const now = Date.now();
    const mine = Number((await getState(env, "troll_dev_" + user.id)) || 0);
    if (now - mine < TROLL_DEVICE_GAP) return json({ error: "Не так часто, Саня ещё не отошёл. Подожди " + Math.ceil((TROLL_DEVICE_GAP - (now - mine)) / 1000) + " с." }, 429);
    const last = Number((await getState(env, "troll_last")) || 0);
    if (now - last < TROLL_GLOBAL_GAP) return json({ error: "Саню сейчас уже кто-то заёбывает. Попробуй через пару секунд." }, 429);
    await setState(env, "troll_dev_" + user.id, String(now));
    await setState(env, "troll_last", String(now));
    const count = (await trollCount(env)) + 1;
    await setState(env, "troll_count", String(count));
    let sent = false;
    if (env.TG_BOT_TOKEN) {
      const subs = (await env.DB.prepare("SELECT chat_id FROM tg_subscribers").all()).results;
      const text = (SANYA_TAG ? SANYA_TAG + " " : "") + pick(TROLLS) + "\n\n📣 Саню заебали уже " + count + " " + plural(count, "раз", "раза", "раз") + " · " + SITE;
      for (const s of subs) {
        const res = await tg(env, "sendMessage", { chat_id: s.chat_id, text, disable_web_page_preview: true });
        if (res.ok) sent = true;
        else if (res.error_code === 403) await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(s.chat_id).run();
      }
    }
    return json({ ok: true, sent, count });
  }

  // ---------- мини-игра «Симулятор Саниного Сларка» ----------
  const GAME_SPEED = 7.5;   // игровых секунд за одну реальную
  const GAME_MAX = 540;     // 9:00 — аквадискотека, дальше не живут
  const BAD = /(ху[йяеёию]|пизд|еб[аеилоу]|ёб|бля|сук[аи]|муда|пидо|пидр|залуп|гандон|шлюх|дроч)/gi;
  function cleanName(s) {
    s = String(s || "").replace(/https?:\S*|www\.\S*|t\.me\S*|\S+\.(com|ru|ua|net|org|me|io|dev)\S*|@\S*/gi, "");
    s = s.replace(/[^\p{L}\p{N} _.!\-#]/gu, "").replace(/\s+/g, " ").trim().slice(0, 20);
    s = s.replace(BAD, "***");
    return s.length >= 2 ? s : "";
  }
  const fmt = (sec) => Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
  async function gameTop(env, user) {
    const top = (await env.DB.prepare("SELECT name, best FROM game_scores ORDER BY best DESC, updated_at ASC LIMIT 10").all()).results;
    let me = null;
    if (user) {
      const row = await env.DB.prepare("SELECT name, best, updated_at FROM game_scores WHERE user_id = ?").bind(user.id).first();
      if (row) {
        const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM game_scores WHERE best > ? OR (best = ? AND updated_at < ?)").bind(row.best, row.best, row.updated_at).first();
        me = { name: row.name, best: row.best, rank: r.n + 1 };
      }
    }
    const deaths = Number((await getState(env, "slark_deaths")) || 0);
    return { top, me, deaths, record: top.length ? top[0].best : 0, defaultName: user ? user.name : null };
  }
  async function gameStart(env, user) {
    const last = await env.DB.prepare("SELECT started_at FROM game_runs WHERE user_id = ? ORDER BY started_at DESC LIMIT 1").bind(user.id).first();
    if (last && Date.now() - last.started_at < 3000) return json({ error: "Сларк ещё не воскрес. Секунду." }, 429);
    const id = rnd(12);
    await env.DB.prepare("INSERT INTO game_runs (id, user_id, started_at, finished) VALUES (?, ?, ?, 0)").bind(id, user.id, Date.now()).run();
    await env.DB.prepare("DELETE FROM game_runs WHERE started_at < ?").bind(Date.now() - 7 * 86400000).run();
    return json({ run: id });
  }
  async function gameFinish(req, env, user) {
    const b = await req.json().catch(() => ({}));
    const run = await env.DB.prepare("SELECT id, started_at, finished FROM game_runs WHERE id = ? AND user_id = ?").bind(String(b.run || ""), user.id).first();
    if (!run) return json({ error: "Такой катки не было. Как и побед у Сани." }, 404);
    if (run.finished) return json({ error: "Эта катка уже засчитана." }, 409);
    const maxSec = Math.min(GAME_MAX, Math.floor(((Date.now() - run.started_at) / 1000) * GAME_SPEED) + 8);
    const score = Math.max(0, Math.min(Math.floor(Number(b.sec) || 0), maxSec));
    await env.DB.prepare("UPDATE game_runs SET finished = 1, score = ? WHERE id = ?").bind(score, run.id).run();
    await setState(env, "slark_deaths", String(Number((await getState(env, "slark_deaths")) || 0) + 1));
    const name = cleanName(b.name) || user.name;
    await env.DB.prepare(
      "INSERT INTO game_scores (user_id, name, best, updated_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET name = excluded.name, " +
      "updated_at = CASE WHEN excluded.best > game_scores.best THEN excluded.updated_at ELSE game_scores.updated_at END, " +
      "best = MAX(game_scores.best, excluded.best)"
    ).bind(user.id, name, score, Date.now()).run();
    return json({ ok: true, score, ...(await gameTop(env, user)) });
  }
  async function gameName(req, env, user) {
    const b = await req.json().catch(() => ({}));
    const name = cleanName(b.name);
    if (!name) return json({ error: "Имя от 2 до 20 символов, без ссылок." }, 400);
    await env.DB.prepare("UPDATE game_scores SET name = ? WHERE user_id = ?").bind(name, user.id).run();
    return json({ ok: true, name });
  }
  function bragText(who, score, t) {
    const T = fmt(score), D = t.deaths;
    const place = t.me && t.me.rank <= 10 ? t.me.rank : 0;
    let list;
    if (score >= GAME_MAX) list = [
      "🪩 " + who + " дотянул за твоего Сларка до 9:00 и умер ровно на аквадискотеке. Даже в игре всё как у тебя, Саня.",
      "🪩 9:00. " + who + " пришёл на аквадискотеку за тебя. Диджей поставил клоунский трек, Сларк утонул. Узнаёшь сценарий?",
      "📅 " + who + " продержался все 9 минут, чтобы лично убедиться: на 9-й минуте Сларк умирает всегда. Спасибо, Саня, за лор.",
      "🤡 " + who + " отыграл твоего Сларка идеально: 9:00, аквадискотека, смерть. Valve просит прислать реплей как обучающий.",
    ];
    else if (score < 60) list = [
      "💀 " + who + " продержался за твоего Сларка " + T + ". Это рекорд даже по твоим меркам, Саня. Ой, нет, у тебя бывает быстрее.",
      "⚡ " + T + ". Ровно столько " + who + " прожил за Сларка. Твоя школа, Саня.",
      "🐟 " + who + " взял твоего Сларка и умер за " + T + ". Говорит, хотел почувствовать себя тобой. Почувствовал.",
      "🧻 " + who + " умер за " + T + " и даже не успел дойти до туалета. Герасим разочарован.",
    ];
    else if (score < 300) list = [
      "📉 " + who + " продержался за Сларка " + T + " и умер. Средний результат Сани на линии, только честнее.",
      "🚑 " + who + " прожил " + T + " за твоего Сларка. Кабан-хилер его не лечил. Тебя бы тоже не стал.",
      "🎩 Гарри Луддини, фокус повторили: " + who + " исчез с карты на " + T + ". Публика аплодирует.",
      "📜 Протокол: " + who + ", Сларк, " + T + ", смерть. Причина: играл как Саня.",
    ];
    else list = [
      "⏳ " + who + " продержался " + T + " за твоего Сларка. До аквадискотеки не хватило совсем чуть-чуть. Как и тебе каждую игру.",
      "🔥 " + T + "! " + who + " почти дожил до 9:00 и всё равно умер. Сларк в твоих руках обречён, даже когда это не твои руки.",
      "🏃 " + who + " бегал от врагов " + T + ", а потом прыгнул в Колдуна. Прыжок у Сларка, видимо, наследственный.",
      "👀 " + who + " прожил " + T + " за Сларка. Это дольше, чем ты держался в последних десяти играх. Подумай об этом.",
    ];
    let msg = pick(list);
    if (place === 1) msg += " 🥇 Теперь он первый в топе. Ты в топе не стоишь.";
    else if (place) msg += " 🏆 Это " + place + "-е место в топе.";
    msg += pick([
      " Сларков погибло на сайте: " + D + ".",
      " Общий счёт мёртвых Сларков: " + D + ". Каждый на твоей совести.",
      " Сайт похоронил уже " + D + " " + plural(D, "Сларка", "Сларков", "Сларков") + ".",
      " ЗА ДЕТЕЙ ВИЛЬНЮСА!",
      " ТОП-1 НЕКР БЕЛОЙ ЦЕРКВИ передаёт привет.",
    ]);
    return msg;
  }
  async function gameBrag(req, env, user) {
    const b = await req.json().catch(() => ({}));
    const run = await env.DB.prepare("SELECT score FROM game_runs WHERE id = ? AND user_id = ? AND finished = 1").bind(String(b.run || ""), user.id).first();
    if (!run) return json({ error: "Сначала умри. Это недолго." }, 400);
    const now = Date.now();
    const mine = Number((await getState(env, "brag_dev_" + user.id)) || 0);
    if (now - mine < TROLL_DEVICE_GAP) return json({ error: "Саня ещё читает прошлое. Подожди " + Math.ceil((TROLL_DEVICE_GAP - (now - mine)) / 1000) + " с." }, 429);
    const last = Number((await getState(env, "troll_last")) || 0);
    if (now - last < TROLL_GLOBAL_GAP) return json({ error: "Саню сейчас уже кто-то донимает. Попробуй через пару секунд." }, 429);
    await setState(env, "brag_dev_" + user.id, String(now));
    await setState(env, "troll_last", String(now));
    const t = await gameTop(env, user);
    const who = (t.me && t.me.name) || user.name;
    const text = (SANYA_TAG ? SANYA_TAG + " " : "") + bragText(who, run.score, t) + "\n\n🎮 Попробуй сам: " + SITE + "/game.html";
    let sent = false;
    if (env.TG_BOT_TOKEN) {
      const subs = (await env.DB.prepare("SELECT chat_id FROM tg_subscribers").all()).results;
      for (const s of subs) {
        const res = await tg(env, "sendMessage", { chat_id: s.chat_id, text, disable_web_page_preview: true });
        if (res.ok) sent = true;
        else if (res.error_code === 403) await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(s.chat_id).run();
      }
    }
    return json({ ok: true, sent });
  }

  async function tgWebhook(req, env) {
    if (!env.TG_BOT_TOKEN) return new Response("no bot", { status: 503 });
    if (req.headers.get("x-telegram-bot-api-secret-token") !== (await tgSecret(env))) return new Response("nope", { status: 403 });
    const upd = await req.json().catch(() => ({}));
    const mcm = upd.my_chat_member;
    if (mcm && mcm.chat && mcm.chat.type !== "private") {
      const st = mcm.new_chat_member && mcm.new_chat_member.status;
      if (st === "member" || st === "administrator") {
        await env.DB.prepare("INSERT INTO tg_subscribers (chat_id, name, created_at) VALUES (?, ?, ?) ON CONFLICT(chat_id) DO NOTHING")
          .bind(mcm.chat.id, mcm.chat.title || "group", Date.now()).run();
        await tg(env, "sendMessage", { chat_id: mcm.chat.id, text: "🤡 Всем привет! Я почта сайта «АНТИ САНЯ» от Никиты.\nКаждый раз, когда кто-то подписывает запрет Сане пикать Сларка, я сообщу сюда 🐟\n\n" + SITE, disable_web_page_preview: true });
        await flushTelegram(env);
      } else if (st === "left" || st === "kicked") {
        await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(mcm.chat.id).run();
      }
      return json({ ok: true });
    }
    const msg = upd.message;
    if (!msg || !msg.chat) return json({ ok: true });
    const chat = msg.chat.id, text = String(msg.text || "");
    const isPrivate = msg.chat.type === "private";
    let reply;
    if (text.startsWith("/start")) {
      await env.DB.prepare("INSERT INTO tg_subscribers (chat_id, name, created_at) VALUES (?, ?, ?) ON CONFLICT(chat_id) DO NOTHING")
        .bind(chat, (msg.from && msg.from.first_name) || "", Date.now()).run();
      reply = "🤡 Привет! Это почта сайта «АНТИ САНЯ» от Никиты.\nКаждый раз, когда кто-то подписывает запрет твоего пика Сларка, я сообщу 🐟\nНе хочешь получать — отправь /stop.\n\n" + SITE;
    } else if (text.startsWith("/stop")) {
      await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(chat).run();
      reply = "Ок, больше не пишу. Сларк грустит 🐟\nВернуться: /start";
    } else {
      if (!isPrivate) return json({ ok: true });
      reply = "Я только передаю новости с сайта 🤡\n/stop — отписаться\n" + SITE;
    }
    await tg(env, "sendMessage", { chat_id: chat, text: reply, disable_web_page_preview: true });
    return json({ ok: true });
  }
  async function tgSetup(env, url) {
    if (!env.TG_BOT_TOKEN) return json({ ok: false, error: "TG_BOT_TOKEN не задан" }, 503);
    const me = await tg(env, "getMe", {});
    const hook = await tg(env, "setWebhook", { url: url.origin + "/tg/webhook", secret_token: await tgSecret(env), allowed_updates: ["message", "my_chat_member"], drop_pending_updates: true });
    const subs = await env.DB.prepare("SELECT COUNT(*) AS n FROM tg_subscribers").first();
    return json({ ok: !!(me.ok && hook.ok), bot: me.result ? "@" + me.result.username : null, webhook: hook.description || null, subscribers: subs.n });
  }

  // ---------- роутер ----------
  return {
    async fetch(req, env, ctx) {
      const url = new URL(req.url);
      const path = url.pathname;
      try {
        if (path === "/tg/webhook" && req.method === "POST") return tgWebhook(req, env);
        if (path === "/tg/setup") return tgSetup(env, url);
        if (!path.startsWith("/api/")) return serveStatic(req, env, ctx, url);
        if (req.method !== "GET" && !sameOrigin(req, url)) return json({ error: "Чужой сайт. Не балуйся." }, 403);
        const user = await getUser(req, env);

        if (req.method === "GET") {
          if (path === "/api/me") return json({ user });
          if (path === "/api/polls") return listPolls(env, user);
          if (path === "/api/troll") return json({ count: await trollCount(env) });
          if (path === "/api/game/top") return json(await gameTop(env, user));
          if (path === "/api/petitions") { ctx.waitUntil(flushTelegram(env).catch(() => {})); return listPetitions(env, user); }
        }
        if (req.method === "POST") {
          let m = path.match(/^\/api\/polls\/(\d+)\/vote$/);
          if (m) return write(req, env, (u) => vote(req, env, u, Number(m[1])));
          m = path.match(/^\/api\/petitions\/(\d+)\/sign$/);
          if (m) return write(req, env, (u) => sign(env, ctx, u, Number(m[1])));
          if (path === "/api/petitions") return write(req, env, (u) => createPetition(req, env, u));
          if (path === "/api/troll") return write(req, env, (u) => troll(env, u));
          if (path === "/api/game/start") return write(req, env, (u) => gameStart(env, u));
          if (path === "/api/game/finish") return write(req, env, (u) => gameFinish(req, env, u));
          if (path === "/api/game/name") return write(req, env, (u) => gameName(req, env, u));
          if (path === "/api/game/brag") return write(req, env, (u) => gameBrag(req, env, u));
        }
        return json({ error: "404, как и скилл Сани" }, 404);
      } catch (e) {
        console.error(e);
        return json({ error: "Сервер утонул в туалете. Попробуй позже." }, 500);
      }
    },
  };
}
export default build();
