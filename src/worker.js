// /sanya/ — бэкенд: вход через Google, голосования, петиции.
// Cloudflare Worker + D1. Статика отдаётся из ./public через env.ASSETS.

const SESSION_DAYS = 30;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path === "/auth/login") return login(url, env);
      if (path === "/auth/callback") return callback(req, url, env);
      if (path === "/auth/logout" && req.method === "POST") return logout(req, url, env);

      if (path.startsWith("/api/")) {
        if (req.method !== "GET" && !sameOrigin(req, url)) {
          return json({ error: "Чужой Origin. Иди нахер, хакер." }, 403);
        }
        const user = await getUser(req, env);

        if (path === "/api/me" && req.method === "GET") return json({ user });
        if (!user) return json({ error: "Сначала войди через Google, анон." }, 401);

        if (path === "/api/polls" && req.method === "GET") return listPolls(env, user);
        let m = path.match(/^\/api\/polls\/(\d+)\/vote$/);
        if (m && req.method === "POST") return vote(req, env, user, Number(m[1]));

        if (path === "/api/petitions" && req.method === "GET") return listPetitions(env, user);
        if (path === "/api/petitions" && req.method === "POST") return createPetition(req, env, user);
        m = path.match(/^\/api\/petitions\/(\d+)\/sign$/);
        if (m && req.method === "POST") return sign(env, user, Number(m[1]));

        return json({ error: "404, как и скилл Сани" }, 404);
      }

      // Весь сайт (карта, лица, мемы) — только для тех, кто вошёл.
      // шрифты для страницы входа — публичные
      if (path === "/fonts.css" || path.startsWith("/fonts/")) return env.ASSETS.fetch(req);
      const user = await getUser(req, env);
      if (!user) {
        if (req.method !== "GET" && req.method !== "HEAD") return new Response("Сначала войди", { status: 401 });
        const page = await env.ASSETS.fetch(new Request(new URL("/login", url), req));
        return new Response(page.body, {
          status: path === "/" || path === "/login" ? 200 : 401,
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
        });
      }
      if (path === "/login" || path === "/login.html") return redirect("/");
      const res = await env.ASSETS.fetch(req);
      const out = new Response(res.body, res);
      out.headers.set("cache-control", "private, no-store");
      return out;
    } catch (e) {
      console.error(e);
      return json({ error: "Сервер утонул в туалете. Попробуй позже." }, 500);
    }
  },
};

// ---------- helpers ----------

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setCookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameOrigin(req, url) {
  const origin = req.headers.get("origin");
  return !origin || origin === url.origin;
}

function isAllowed(env, email) {
  const list = (env.ALLOWED_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes("*")) return true;
  return list.includes(email.toLowerCase());
}

async function getUser(req, env) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  return await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.picture
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ?`
  ).bind(token, Date.now()).first();
}

function redirect(location, cookies = []) {
  const h = new Headers({ location });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status: 302, headers: h });
}

// ---------- auth ----------

function login(url, env) {
  const state = randomToken(16);
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return redirect(
    "https://accounts.google.com/o/oauth2/v2/auth?" + params,
    [setCookie("oauth_state", state, 600)]
  );
}

async function callback(req, url, env) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== parseCookies(req).oauth_state) {
    return redirect("/?err=state");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/auth/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return redirect("/?err=token");
  const tok = await tokenRes.json();

  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${tok.access_token}` },
  });
  if (!infoRes.ok) return redirect("/?err=userinfo");
  const info = await infoRes.json();

  if (!info.email || !info.email_verified) return redirect("/?err=email");
  if (!isAllowed(env, info.email)) {
    return redirect("/?denied=1", [setCookie("oauth_state", "", 0)]);
  }

  const user = await env.DB.prepare(
    `INSERT INTO users (email, name, picture, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET name = excluded.name, picture = excluded.picture
     RETURNING id`
  ).bind(info.email.toLowerCase(), info.name || info.email, info.picture || null, Date.now()).first();

  const sid = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(sid, user.id, Date.now() + SESSION_DAYS * 86400_000).run();

  return redirect("/", [
    setCookie("sid", sid, SESSION_DAYS * 86400),
    setCookie("oauth_state", "", 0),
  ]);
}

async function logout(req, url, env) {
  if (!sameOrigin(req, url)) return json({ error: "nope" }, 403);
  const sid = parseCookies(req).sid;
  if (sid) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(sid).run();
  return json({ ok: true }, 200, { "set-cookie": setCookie("sid", "", 0) });
}

// ---------- polls ----------

async function listPolls(env, user) {
  const [polls, options, mine] = await Promise.all([
    env.DB.prepare("SELECT id, question FROM polls ORDER BY id DESC").all(),
    env.DB.prepare(
      `SELECT o.id, o.poll_id, o.text,
              (SELECT COUNT(*) FROM votes v WHERE v.option_id = o.id) AS votes
         FROM poll_options o ORDER BY o.id`
    ).all(),
    env.DB.prepare("SELECT poll_id, option_id FROM votes WHERE user_id = ?").bind(user.id).all(),
  ]);
  const myVotes = Object.fromEntries(mine.results.map((r) => [r.poll_id, r.option_id]));
  return json(
    polls.results.map((p) => ({
      ...p,
      my_vote: myVotes[p.id] ?? null,
      options: options.results.filter((o) => o.poll_id === p.id),
    }))
  );
}

async function vote(req, env, user, pollId) {
  const { option_id } = await req.json().catch(() => ({}));
  const opt = await env.DB.prepare("SELECT id FROM poll_options WHERE id = ? AND poll_id = ?")
    .bind(Number(option_id), pollId).first();
  if (!opt) return json({ error: "Такого варианта нет. Как и побед у Сани." }, 400);

  // Голос можно менять: последний выбор перезаписывает предыдущий
  await env.DB.prepare(
    `INSERT INTO votes (poll_id, user_id, option_id, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(poll_id, user_id) DO UPDATE SET option_id = excluded.option_id, created_at = excluded.created_at`
  ).bind(pollId, user.id, opt.id, Date.now()).run();
  return json({ ok: true });
}

// ---------- petitions ----------

async function listPetitions(env, user) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.title, p.body, p.goal, p.created_at,
            COALESCE(u.name, 'Анонимный эксперт по Сларку') AS author,
            (SELECT COUNT(*) FROM signatures s WHERE s.petition_id = p.id) AS signatures,
            EXISTS(SELECT 1 FROM signatures s WHERE s.petition_id = p.id AND s.user_id = ?) AS signed
       FROM petitions p LEFT JOIN users u ON u.id = p.author_id
      ORDER BY p.id DESC`
  ).bind(user.id).all();
  return json(results);
}

async function createPetition(req, env, user) {
  const body = await req.json().catch(() => ({}));
  const title = String(body.title || "").trim();
  const text = String(body.body || "").trim();
  if (title.length < 3 || title.length > 120) return json({ error: "Заголовок от 3 до 120 символов." }, 400);
  if (text.length < 3 || text.length > 2000) return json({ error: "Текст от 3 до 2000 символов." }, 400);

  const dayAgo = Date.now() - 86400_000;
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM petitions WHERE author_id = ? AND created_at > ?"
  ).bind(user.id, dayAgo).first();
  if (recent.n >= 5) return json({ error: "Не больше 5 петиций в день. Иди потрогай траву." }, 429);

  const row = await env.DB.prepare(
    "INSERT INTO petitions (title, body, author_id, goal, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id"
  ).bind(title, text, user.id, 10, Date.now()).first();

  // автор автоматически подписывает свою петицию
  await env.DB.prepare("INSERT OR IGNORE INTO signatures (petition_id, user_id, created_at) VALUES (?, ?, ?)")
    .bind(row.id, user.id, Date.now()).run();
  return json({ ok: true, id: row.id });
}

async function sign(env, user, petitionId) {
  const p = await env.DB.prepare("SELECT id FROM petitions WHERE id = ?").bind(petitionId).first();
  if (!p) return json({ error: "Петиция утонула." }, 404);
  await env.DB.prepare("INSERT OR IGNORE INTO signatures (petition_id, user_id, created_at) VALUES (?, ?, ?)")
    .bind(petitionId, user.id, Date.now()).run();
  return json({ ok: true });
}
