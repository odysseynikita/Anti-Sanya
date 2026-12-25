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
  // Отметка Сани: у него нет юзернейма, поэтому отмечаем по ID (text_mention).
  // ID бот запоминает, когда в общем чате ответят на сообщение Сани командой /eto_sanya.
  const TAG_TEXT = "Саня";
  async function sanyaTag(env) {
    const id = Number(await getState(env, "sanya_id"));
    return id ? { id, prefix: TAG_TEXT + ", ", entity: { type: "text_mention", offset: 0, length: TAG_TEXT.length, user: { id, is_bot: false, first_name: TAG_TEXT } } } : null;
  }
  async function tg(env, method, payload) {
    if (method === "sendMessage" && payload.tag !== false && Number(payload.chat_id) < 0) {
      const t = await sanyaTag(env);
      if (t) {
        const shift = t.prefix.length;
        payload = { ...payload, text: t.prefix + payload.text, entities: [t.entity].concat((payload.entities || []).map((e) => ({ ...e, offset: e.offset + shift }))) };
      }
    }
    delete payload.tag;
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

  // ---------- доска позора: скрины ----------
  const SHOT_MAX_BYTES = 700 * 1024;
  const SHOTS_PER_DAY = 3;
  const SHOT_REPORTS_HIDE = 5;
  const SHOT_CATS = { slark: "🐟 Сларк", aqua: "🪩 Аквадискотека", wc: "🚽 Туалет", luddini: "🎩 Луддини", other: "🤷 Другое" };
  const TOMATO_MILESTONES = [25, 50, 100, 250];
  function cleanCaption(s) {
    s = String(s || "").replace(/https?:\S*|www\.\S*|t\.me\S*|@\S+/gi, "").replace(/[<>]/g, "");
    s = s.replace(/\s+/g, " ").trim().slice(0, 140);
    return s.replace(BAD, "***");
  }
  function imgKind(bytes) {
    const b = bytes;
    if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
    if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
    return null;
  }
  async function shotAuthor(env, user) {
    const g = await env.DB.prepare("SELECT name FROM game_scores WHERE user_id = ?").bind(user.id).first();
    return (g && g.name) || user.name;
  }
  async function listShots(env, user, sort) {
    const base = "SELECT s.id, s.caption, s.cat, s.author, s.w, s.h, s.mime, s.created_at, " +
      "(SELECT COUNT(*) FROM shot_tomatoes t WHERE t.shot_id = s.id) AS tomatoes, " +
      "EXISTS(SELECT 1 FROM shot_tomatoes t WHERE t.shot_id = s.id AND t.user_id = ?) AS mine, " +
      "EXISTS(SELECT 1 FROM shot_reports r WHERE r.shot_id = s.id AND r.user_id = ?) AS reported " +
      "FROM shots s WHERE s.hidden = 0";
    const uid = user ? user.id : -1;
    const weekAgo = Date.now() - 7 * 86400000;
    let q;
    if (sort === "new") q = env.DB.prepare(base + " ORDER BY s.created_at DESC LIMIT 40").bind(uid, uid);
    else if (sort === "fame") q = env.DB.prepare(base + " ORDER BY tomatoes DESC, s.created_at DESC LIMIT 40").bind(uid, uid);
    else q = env.DB.prepare(base + " AND s.created_at > ? ORDER BY tomatoes DESC, s.created_at DESC LIMIT 40").bind(uid, uid, weekAgo);
    const list = (await q.all()).results;
    const top = await env.DB.prepare(
      "SELECT s.id, (SELECT COUNT(*) FROM shot_tomatoes t WHERE t.shot_id = s.id) AS n FROM shots s WHERE s.hidden = 0 AND s.created_at > ? ORDER BY n DESC, s.created_at ASC LIMIT 1"
    ).bind(weekAgo).first();
    const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM shots WHERE hidden = 0").first();
    return json({ shots: list, weekTop: top && top.n > 0 ? top.id : null, total: total.n });
  }
  async function serveShot(env, ctx, url, id) {
    const cache = caches.default, key = new Request(url.origin + "/shots/" + id);
    const hit = await cache.match(key);
    if (hit) return hit;
    const row = await env.DB.prepare("SELECT img, mime FROM shots WHERE id = ? AND hidden = 0").bind(id).first();
    if (!row) return new Response("Скрин утонул", { status: 404 });
    const res = new Response(new Uint8Array(row.img), { headers: { "content-type": row.mime, "cache-control": "public, max-age=3600" } });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
  async function createShot(req, env, ctx, user) {
    let form;
    try { form = await req.formData(); } catch { return json({ error: "Не удалось прочитать картинку." }, 400); }
    const file = form.get("image");
    if (!file || typeof file === "string") return json({ error: "Приложи скрин." }, 400);
    if (file.size > SHOT_MAX_BYTES) return json({ error: "Скрин слишком большой (больше 700 КБ даже после сжатия)." }, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = imgKind(bytes);
    if (!mime) return json({ error: "Это не картинка. Нужен скрин: JPG, PNG или WebP." }, 400);
    const caption = cleanCaption(form.get("caption"));
    if (caption.length < 3) return json({ error: "Подпись от 3 до 140 символов, без ссылок." }, 400);
    const cat = SHOT_CATS[form.get("cat")] ? String(form.get("cat")) : "other";
    const w = Math.max(1, Math.min(4000, Number(form.get("w")) || 16)), h = Math.max(1, Math.min(4000, Number(form.get("h")) || 9));
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM shots WHERE user_id = ? AND created_at > ?").bind(user.id, Date.now() - 86400000).first();
    if (recent.n >= SHOTS_PER_DAY) return json({ error: "Не больше 3 скринов в день. Саня, конечно, даёт поводы чаще, но всё же." }, 429);
    const author = await shotAuthor(env, user);
    const row = await env.DB.prepare(
      "INSERT INTO shots (user_id, author, caption, cat, mime, w, h, img, created_at, hidden, reports, tg_milestone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0) RETURNING id"
    ).bind(user.id, author, caption, cat, mime, w, h, bytes, Date.now()).first();
    ctx.waitUntil(announceShot(env, row.id, bytes, mime, caption, cat, author).catch((e) => console.error("tg shot", e)));
    return json({ ok: true, id: row.id });
  }
  async function announceShot(env, id, bytes, mime, caption, cat, author) {
    if (!env.TG_BOT_TOKEN) return;
    const subs = (await env.DB.prepare("SELECT chat_id FROM tg_subscribers").all()).results;
    if (!subs.length) return;
    const head = pick([
      "📌 Саня, на доску позора повесили новое доказательство:",
      "📸 Вещдок №" + id + " приобщён к делу Сани:",
      "🚨 Срочно! Кто-то заскринил Саню в естественной среде обитания:",
      "🍅 Новая мишень для помидоров. Позирует Саня:",
      "🧻 Герасим, это уже не утопить. На доске позора новый скрин:",
      "🎩 Гарри Луддини не успел исчезнуть. Его заскринили:",
    ]);
    const text = head + "\n«" + caption + "»\n" + SHOT_CATS[cat] + " · " + author + "\n\n🍅 Кинуть помидор: " + SITE + "/#shame";
    for (const s of subs) {
      const fd = new FormData();
      fd.append("chat_id", String(s.chat_id));
      const t = Number(s.chat_id) < 0 ? await sanyaTag(env) : null;
      fd.append("caption", t ? t.prefix + text : text);
      if (t) fd.append("caption_entities", JSON.stringify([t.entity]));
      fd.append("photo", new Blob([bytes], { type: mime }), "shot." + mime.split("/")[1]);
      const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/sendPhoto", { method: "POST", body: fd });
      const res = await r.json().catch(() => ({}));
      if (!res.ok && res.error_code === 403) await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(s.chat_id).run();
    }
  }
  async function tomatoShot(env, ctx, user, id) {
    const s = await env.DB.prepare("SELECT id, caption, tg_milestone FROM shots WHERE id = ? AND hidden = 0").bind(id).first();
    if (!s) return json({ error: "Скрин уже смыли." }, 404);
    const had = await env.DB.prepare("SELECT 1 AS x FROM shot_tomatoes WHERE shot_id = ? AND user_id = ?").bind(id, user.id).first();
    if (had) await env.DB.prepare("DELETE FROM shot_tomatoes WHERE shot_id = ? AND user_id = ?").bind(id, user.id).run();
    else await env.DB.prepare("INSERT OR IGNORE INTO shot_tomatoes (shot_id, user_id, created_at) VALUES (?, ?, ?)").bind(id, user.id, Date.now()).run();
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM shot_tomatoes WHERE shot_id = ?").bind(id).first()).n;
    const ms = TOMATO_MILESTONES.filter((m) => n >= m).pop() || 0;
    if (!had && ms > s.tg_milestone) {
      await env.DB.prepare("UPDATE shots SET tg_milestone = ? WHERE id = ?").bind(ms, id).run();
      const short = s.caption.length > 60 ? s.caption.slice(0, 57) + "…" : s.caption;
      const text = "🍅".repeat(Math.min(5, ms / 25 + 2)) + " " + pick([
        "Скрин «" + short + "» закидали уже " + ms + " помидорами. Саня, это уже не позор, это наследие.",
        ms + " помидоров в скрин «" + short + "». Овощебаза Белой Церкви объявила дефицит.",
        "«" + short + "» — " + ms + " помидоров. Музей Сани просит оригинал для экспозиции.",
        "Счёт " + ms + ":0 в пользу помидоров. Скрин «" + short + "» официально стал классикой.",
      ]) + "\n\n" + SITE + "/#shame";
      ctx.waitUntil(tgBroadcast(env, text).catch(() => {}));
    }
    return json({ ok: true, tomatoes: n, mine: !had });
  }
  async function reportShot(env, url, user, id) {
    const s = await env.DB.prepare("SELECT id FROM shots WHERE id = ? AND hidden = 0").bind(id).first();
    if (!s) return json({ ok: true, hidden: true });
    await env.DB.prepare("INSERT OR IGNORE INTO shot_reports (shot_id, user_id, created_at) VALUES (?, ?, ?)").bind(id, user.id, Date.now()).run();
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM shot_reports WHERE shot_id = ?").bind(id).first()).n;
    const hidden = n >= SHOT_REPORTS_HIDE;
    await env.DB.prepare("UPDATE shots SET reports = ?, hidden = ? WHERE id = ?").bind(n, hidden ? 1 : 0, id).run();
    if (hidden) await caches.default.delete(new Request(url.origin + "/shots/" + id));
    return json({ ok: true, hidden });
  }
  async function adminDeleteShot(req, env, url, id) {
    const key = await getState(env, "admin_key");
    if (!key || req.headers.get("x-admin-key") !== key) return json({ error: "Только для Никиты." }, 403);
    await env.DB.prepare("DELETE FROM shot_tomatoes WHERE shot_id = ?").bind(id).run();
    await env.DB.prepare("DELETE FROM shot_reports WHERE shot_id = ?").bind(id).run();
    await env.DB.prepare("DELETE FROM shots WHERE id = ?").bind(id).run();
    await caches.default.delete(new Request(url.origin + "/shots/" + id));
    return json({ ok: true });
  }
  async function tgBroadcast(env, text) {
    if (!env.TG_BOT_TOKEN) return;
    const subs = (await env.DB.prepare("SELECT chat_id FROM tg_subscribers").all()).results;
    for (const s of subs) {
      const res = await tg(env, "sendMessage", { chat_id: s.chat_id, text, disable_web_page_preview: true });
      if (!res.ok && res.error_code === 403) await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(s.chat_id).run();
    }
  }

  // ---------- «Пнуть Саню»: общий Сларк на 100 пинков ----------
  const KICK_HP = 100;
  const KICK_COOLDOWN = 5 * 60 * 1000;
  const KICK_RESPAWN = 5 * 60 * 1000;
  async function kickState(env, ctx, user) {
    let hp = await getState(env, "kick_hp");
    if (hp === null) { await setState(env, "kick_hp", String(KICK_HP)); hp = KICK_HP; }
    hp = Number(hp);
    const deadUntil = Number((await getState(env, "kick_dead_until")) || 0);
    if (hp <= 0 && deadUntil && Date.now() >= deadUntil) {
      // воскрешение: срабатывает один раз, у того запроса, который первым его заметил
      const r = await env.DB.prepare("UPDATE tg_state SET v = ? WHERE k = 'kick_hp' AND CAST(v AS INTEGER) <= 0 RETURNING v").bind(String(KICK_HP)).first();
      if (r) {
        await setState(env, "kick_dead_until", "0");
        if (ctx) ctx.waitUntil(tgBroadcast(env, pick([
          "🔄 Сларк Сани воскрес в таверне. 100 жизней, 0 выводов. Сапоги наготове 🥾",
          "🧟 Сларк Сани снова с нами. Помнит всё, не исправил ничего. Можно пинать.",
          "🔔 Респавн! Саня опять взял Сларка. Очередь на пинки открыта 🥾",
        ]) + "\n\n" + SITE).catch(() => {}));
      }
      hp = KICK_HP;
    }
    const st = {
      hp: Math.max(0, hp), max: KICK_HP,
      deaths: Number((await getState(env, "kick_deaths")) || 0),
      total: Number((await getState(env, "kick_total")) || 0),
      deadUntil: hp <= 0 ? Number((await getState(env, "kick_dead_until")) || 0) : 0,
      killer: await getState(env, "kick_killer"),
      mine: 0, wait: 0, now: Date.now(),
    };
    if (user) {
      st.mine = Number((await getState(env, "kick_n_" + user.id)) || 0);
      const last = Number((await getState(env, "kick_dev_" + user.id)) || 0);
      st.wait = Math.max(0, last + KICK_COOLDOWN - Date.now());
    }
    return st;
  }
  async function kick(env, ctx, user) {
    const st = await kickState(env, ctx, user);
    if (st.hp <= 0) return json({ error: "Сларк уже мёртв. Пинать трупы — это уже к Сане на линию.", ...st }, 409);
    if (st.wait > 0) return json({ error: "Сапог перезаряжается. Следующий пинок через " + fmt(Math.ceil(st.wait / 1000)) + ".", ...st }, 429);
    const r = await env.DB.prepare("UPDATE tg_state SET v = CAST(CAST(v AS INTEGER) - 1 AS TEXT) WHERE k = 'kick_hp' AND CAST(v AS INTEGER) > 0 RETURNING v").first();
    if (!r) return json({ error: "Не успел: Сларка только что добили.", ...st }, 409);
    const hp = Number(r.v), now = Date.now();
    await setState(env, "kick_dev_" + user.id, String(now));
    const mine = st.mine + 1;
    await setState(env, "kick_n_" + user.id, String(mine));
    const total = st.total + 1;
    await setState(env, "kick_total", String(total));
    const who = await shotAuthor(env, user);
    let text, deaths = st.deaths, killer = st.killer, deadUntil = 0;
    if (hp <= 0) {
      deaths += 1; killer = who; deadUntil = now + KICK_RESPAWN;
      await setState(env, "kick_deaths", String(deaths));
      await setState(env, "kick_killer", who);
      await setState(env, "kick_dead_until", String(deadUntil));
      text = pick([
        "💀 Сларк Сани запинан насмерть! 100-й пинок нанёс " + who + ". Это уже " + deaths + "-я смерть. Воскреснет через 5 минут.",
        "🪦 ЗДЕСЬ ЛЕЖИТ СЛАРК САНИ. Причина смерти: 100 пинков. Добил: " + who + ". Смерть №" + deaths + ". Респавн через 5 минут.",
        "🥾💀 " + who + " добил Саниного Сларка. Смерть №" + deaths + ". Саня, ты даже в виде пиналки фидишь.",
      ]);
    } else {
      const left = hp + " " + plural(hp, "пинок", "пинка", "пинков");
      text = pick([
        "🥾 " + who + " пнул Саню. Сларку осталось " + left + ".",
        "🥾 БАМ! " + who + " отвесил Сане пинка. До смерти Сларка " + left + ".",
        "🥾 Пинок №" + total + " от " + who + ". Сларк держится, но плохо: " + left + ".",
        "🥾 " + who + " пнул Саню прямо в сплитпуш. Осталось " + left + ".",
        "🥾 Саня получил сапогом от " + who + ". Сларк просит передать маме, что фидил. Осталось " + left + ".",
        "🥾 " + who + ": +1 пинок в копилку. Сларку осталось " + left + ". ЗА ДЕТЕЙ ВИЛЬНЮСА!",
      ]);
      if (hp <= 10) text += " Сларк при смерти 🩹";
    }
    ctx.waitUntil(tgBroadcast(env, (SANYA_TAG ? SANYA_TAG + " " : "") + text + "\n\n🥾 Пнуть: " + SITE + "/#kick").catch(() => {}));
    return json({ ok: true, hp, max: KICK_HP, deaths, total, mine, killer, deadUntil, wait: KICK_COOLDOWN, now, killed: hp <= 0 });
  }

  // ---------- слоты «Однорукий Саня» ----------
  const SLOT_START = 1000, SLOT_REFILL = 500, SLOT_REFILL_AFTER = 60 * 60 * 1000;
  const SLOT_SYMS = [["wr", 1], ["storm", 3], ["am", 4], ["necro", 4], ["slark", 5], ["wc", 6], ["boot", 8]];
  const SLOT_PAY = { wr: 25, storm: 10, am: 7, necro: 7, wc: 4, boot: 3 };
  const SLOT_FORCE_TRIPLE = 0.07; // + естественные совпадения ≈ 10% троек
  const SLOT_TRIPLE_W = [["wr", 1], ["storm", 3], ["am", 4], ["necro", 4], ["slark", 2], ["wc", 6], ["boot", 8]];
  const SLOT_NAMES = { wr: "Виндрейнджера", storm: "Шторма", am: "Антимага", necro: "Некрофоса", slark: "Сларка", wc: "туалета", boot: "сапога" };
  function slotRoll() {
    const total = SLOT_SYMS.reduce((a, s) => a + s[1], 0);
    const r = new Uint32Array(1); crypto.getRandomValues(r);
    let x = r[0] % total;
    for (const [k, w] of SLOT_SYMS) { if (x < w) return k; x -= w; }
    return "boot";
  }
  async function slotRow(env, user) {
    let row = await env.DB.prepare("SELECT bank, broke_at, best, spins FROM slot_banks WHERE user_id = ?").bind(user.id).first();
    if (!row) {
      await env.DB.prepare("INSERT INTO slot_banks (user_id, name, bank, broke_at, best, spins, updated_at) VALUES (?, ?, ?, 0, ?, 0, ?) ON CONFLICT(user_id) DO NOTHING")
        .bind(user.id, await shotAuthor(env, user), SLOT_START, SLOT_START, Date.now()).run();
      row = { bank: SLOT_START, broke_at: 0, best: SLOT_START, spins: 0 };
    }
    if (row.bank <= 0 && row.broke_at && Date.now() - row.broke_at >= SLOT_REFILL_AFTER) {
      await env.DB.prepare("UPDATE slot_banks SET bank = ?, broke_at = 0, updated_at = ? WHERE user_id = ? AND bank <= 0").bind(SLOT_REFILL, Date.now(), user.id).run();
      row = { ...row, bank: SLOT_REFILL, broke_at: 0, refilled: true };
    }
    return row;
  }
  async function slotInfo(env, user, row) {
    const top = (await env.DB.prepare("SELECT name, bank FROM slot_banks ORDER BY bank DESC, updated_at ASC LIMIT 10").all()).results;
    let rank = null;
    if (user && row) rank = (await env.DB.prepare("SELECT COUNT(*) AS n FROM slot_banks WHERE bank > ?").bind(row.bank).first()).n + 1;
    return {
      top, rank,
      bank: row ? row.bank : SLOT_START,
      refillAt: row && row.bank <= 0 && row.broke_at ? row.broke_at + SLOT_REFILL_AFTER : 0,
      now: Date.now(),
    };
  }
  async function slotState(env, user) {
    if (!user) return json(await slotInfo(env, null, null));
    const row = await slotRow(env, user);
    return json(await slotInfo(env, user, row));
  }
  async function slotSpin(req, env, ctx, user) {
    const b = await req.json().catch(() => ({}));
    const row = await slotRow(env, user);
    if (row.bank <= 0) return json({ error: "MMR кончился. Калибровка через " + fmt(Math.ceil((row.broke_at + SLOT_REFILL_AFTER - Date.now()) / 1000)) + ".", ...(await slotInfo(env, user, row)) }, 409);
    const bet = b.bet === "all" ? row.bank : Math.floor(Number(b.bet));
    if (![25, 50, 100].includes(bet) && b.bet !== "all") return json({ error: "Ставка 25, 50, 100 или ва-банк." }, 400);
    if (bet > row.bank) return json({ error: "Столько MMR у тебя нет. Ставь меньше или ва-банк." }, 400);
    let reels;
    const fr = new Uint32Array(2); crypto.getRandomValues(fr);
    if (fr[0] / 4294967296 < SLOT_FORCE_TRIPLE) {
      const tot = SLOT_TRIPLE_W.reduce((a, x) => a + x[1], 0);
      let x = fr[1] % tot, k = "boot";
      for (const [kk, w] of SLOT_TRIPLE_W) { if (x < w) { k = kk; break; } x -= w; }
      reels = [k, k, k];
    } else reels = [slotRoll(), slotRoll(), slotRoll()];
    const [a, c, d] = reels;
    let win = 0, event = "lose", label = "";
    if (a === "slark" && c === "slark" && d === "slark") { event = "slark"; win = -row.bank; label = "САНЯ ПИКНУЛ СЛАРКА"; }
    else if (a === c && c === d) { win = bet * SLOT_PAY[a] - bet; event = a === "wr" ? "jackpot" : "triple"; label = "x" + SLOT_PAY[a]; }
    else if (a === c || c === d || a === d) { win = Math.round(bet * 0.5); event = "pair"; label = "x1.5"; }
    else win = -bet;
    const bank = Math.max(0, row.bank + win);
    const broke = bank <= 0 ? Date.now() : 0;
    await env.DB.prepare("UPDATE slot_banks SET bank = ?, broke_at = ?, best = MAX(best, ?), spins = spins + 1, name = ?, updated_at = ? WHERE user_id = ?")
      .bind(bank, broke, bank, await shotAuthor(env, user), Date.now(), user.id).run();
    const who = await shotAuthor(env, user);
    if (event === "slark") {
      const lost = row.bank;
      ctx.waitUntil(tgBroadcast(env, pick([
        "🐟🐟🐟 " + who + " выбил трёх Сларков и потерял " + lost + " MMR. Даже в слотах твой Сларк — минус.",
        "🐟🐟🐟 САНЯ ПИКНУЛ СЛАРКА! У " + who + " сгорело " + lost + " MMR. Аквадискотека работает и в казино.",
        "🎰🐟 Три Сларка у " + who + ": −" + lost + " MMR. Санин Сларк стабилен: забирает всё у всех.",
      ]) + "\n\n🎰 Крутить: " + SITE + "/slots.html").catch(() => {}));
    } else if (event === "jackpot") {
      ctx.waitUntil(tgBroadcast(env, pick([
        "🎰 ДЖЕКПОТ! " + who + " выбил трёх Виндрейнджеров: +" + (bet * SLOT_PAY.wr) + " MMR. Хоть кому-то в этой компании везёт.",
        "🏹🏹🏹 " + who + " сорвал джекпот: +" + (bet * SLOT_PAY.wr) + " MMR. Саня, учись: вот так выглядит победа.",
      ]) + "\n\n🎰 Крутить: " + SITE + "/slots.html").catch(() => {}));
    }
    const info = await slotInfo(env, user, { bank, broke_at: broke });
    return json({ ok: true, reels, bet, win, event, label, ...info });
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
    } else if (/^\/eto_?sanya(@\w+)?\b/i.test(text)) {
      // кто Саня: отметка в самой команде (работает всегда) → ответ на его сообщение → «внешний» ответ
      const ment = (msg.entities || []).find((e) => e.type === "text_mention" && e.user && !e.user.is_bot);
      const ext = msg.external_reply && msg.external_reply.origin && msg.external_reply.origin.sender_user;
      const target = (ment && ment.user) || (msg.reply_to_message && msg.reply_to_message.from) || ext || null;
      if (isPrivate) reply = "Это работает только в общем чате с Саней.";
      else if (!target || target.is_bot) reply = "Не понял, кто тут Саня 🕵️ Напиши /eto_sanya@anti_sanya_tualet_bot, потом поставь пробел, набери @ и выбери Саню из списка участников.";
      else {
        await setState(env, "sanya_id", String(target.id));
        await setState(env, "sanya_name", String(target.first_name || ""));
        await tg(env, "sendMessage", { chat_id: chat, text: "🫡 Принято. Теперь я буду отмечать тебя в каждом сообщении. Отключить: /ne_sanya", disable_web_page_preview: true });
        return json({ ok: true });
      }
    } else if (/^\/ne_?sanya(@\w+)?\b/i.test(text)) {
      await setState(env, "sanya_id", "0");
      reply = "Ок, больше не отмечаю Саню. Пусть спит спокойно 😴";
    } else if (text.startsWith("/stop")) {
      await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(chat).run();
      reply = "Ок, больше не пишу. Сларк грустит 🐟\nВернуться: /start";
    } else {
      if (!isPrivate) return json({ ok: true });
      reply = "Я только передаю новости с сайта 🤡\n/stop — отписаться\n" + SITE;
    }
    await tg(env, "sendMessage", { chat_id: chat, text: reply, disable_web_page_preview: true, tag: false });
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
        const shotImg = path.match(/^\/shots\/(\d+)$/);
        if (shotImg && req.method === "GET") return serveShot(env, ctx, url, Number(shotImg[1]));
        if (!path.startsWith("/api/")) return serveStatic(req, env, ctx, url);
        if (req.method !== "GET" && !sameOrigin(req, url)) return json({ error: "Чужой сайт. Не балуйся." }, 403);
        const user = await getUser(req, env);

        if (req.method === "GET") {
          if (path === "/api/me") return json({ user });
          if (path === "/api/polls") return listPolls(env, user);
          if (path === "/api/troll") return json({ count: await trollCount(env) });
          if (path === "/api/game/top") return json(await gameTop(env, user));
          if (path === "/api/shots") return listShots(env, user, url.searchParams.get("sort"));
          if (path === "/api/kick") return json(await kickState(env, ctx, user));
          if (path === "/api/slots") return slotState(env, user);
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
          if (path === "/api/shots") return write(req, env, (u) => createShot(req, env, ctx, u));
          if (path === "/api/kick") return write(req, env, (u) => kick(env, ctx, u));
          if (path === "/api/slots/spin") return write(req, env, (u) => slotSpin(req, env, ctx, u));
          m = path.match(/^\/api\/shots\/(\d+)\/(tomato|report|delete)$/);
          if (m && m[2] === "tomato") return write(req, env, (u) => tomatoShot(env, ctx, u, Number(m[1])));
          if (m && m[2] === "report") return write(req, env, (u) => reportShot(env, url, u, Number(m[1])));
          if (m && m[2] === "delete") return adminDeleteShot(req, env, url, Number(m[1]));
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
