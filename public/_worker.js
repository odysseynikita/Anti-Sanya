// АНТИ САНЯ — бэкенд (Cloudflare Pages, режим _worker.js).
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
  async function sign(env, user, petitionId) {
    const p = await env.DB.prepare("SELECT id FROM petitions WHERE id = ?").bind(petitionId).first();
    if (!p) return json({ error: "Петиция утонула." }, 404);
    await env.DB.prepare("INSERT OR IGNORE INTO signatures (petition_id, user_id, created_at) VALUES (?, ?, ?)").bind(petitionId, user.id, Date.now()).run();
    return json({ ok: true });
  }

  // ---------- роутер ----------
  return {
    async fetch(req, env, ctx) {
      const url = new URL(req.url);
      const path = url.pathname;
      try {
        if (!path.startsWith("/api/")) return serveStatic(req, env, ctx, url);
        if (req.method !== "GET" && !sameOrigin(req, url)) return json({ error: "Чужой сайт. Не балуйся." }, 403);
        const user = await getUser(req, env);

        if (req.method === "GET") {
          if (path === "/api/me") return json({ user });
          if (path === "/api/polls") return listPolls(env, user);
          if (path === "/api/petitions") return listPetitions(env, user);
        }
        if (req.method === "POST") {
          let m = path.match(/^\/api\/polls\/(\d+)\/vote$/);
          if (m) return write(req, env, (u) => vote(req, env, u, Number(m[1])));
          m = path.match(/^\/api\/petitions\/(\d+)\/sign$/);
          if (m) return write(req, env, (u) => sign(env, u, Number(m[1])));
          if (path === "/api/petitions") return write(req, env, (u) => createPetition(req, env, u));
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
