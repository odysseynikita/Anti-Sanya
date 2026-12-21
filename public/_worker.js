// АНТИ САНЯ — бэкенд (Cloudflare Pages, режим _worker.js).
// Сайт открыт всем по ссылке. Голосовать и подписывать — после входа через Google
// (кнопка «Sign in with Google»: сервер проверяет подпись токена Google, секрет не нужен).

const SESSION_DAYS = 60;
const GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs";

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path === "/auth/google" && req.method === "POST") return googleLogin(req, url, env);
      if (path === "/auth/logout" && req.method === "POST") return logout(req, url, env);

      if (path.startsWith("/api/")) {
        if (req.method !== "GET" && !sameOrigin(req, url)) return json({ error: "Чужой сайт. Не балуйся." }, 403);
        const user = await getUser(req, env);

        if (path === "/api/me" && req.method === "GET") return json({ user, clientId: env.GOOGLE_CLIENT_ID || null });
        if (path === "/api/polls" && req.method === "GET") return listPolls(env, user);
        if (path === "/api/petitions" && req.method === "GET") return listPetitions(env, user);

        if (!user) return json({ error: "Войди через Google, чтобы голосовать.", needLogin: true }, 401);
        let m = path.match(/^\/api\/polls\/(\d+)\/vote$/);
        if (m && req.method === "POST") return vote(req, env, user, Number(m[1]));
        if (path === "/api/petitions" && req.method === "POST") return createPetition(req, env, user);
        m = path.match(/^\/api\/petitions\/(\d+)\/sign$/);
        if (m && req.method === "POST") return sign(env, user, Number(m[1]));

        return json({ error: "404, как и скилл Сани" }, 404);
      }

      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(e);
      return json({ error: "Сервер утонул в туалете. Попробуй позже." }, 500);
    }
  },
};

// ---------- helpers ----------
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...extra } });
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const setCookie = (n, v, age) => `${n}=${encodeURIComponent(v)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes); crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameOrigin(req, url) { const o = req.headers.get("origin"); return !o || o === url.origin; }
function isAllowed(env, email) {
  const list = (env.ALLOWED_EMAILS || "*").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes("*") || list.includes(email.toLowerCase());
}
async function getUser(req, env) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  return await env.DB.prepare(
    `SELECT u.id, u.name, u.picture FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?`
  ).bind(token, Date.now()).first();
}

// ---------- вход через Google (проверка ID-токена) ----------
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
let certCache = { keys: null, until: 0 };
async function googleKeys() {
  if (certCache.keys && Date.now() < certCache.until) return certCache.keys;
  const r = await fetch(GOOGLE_CERTS);
  const maxAge = Number((r.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 3600);
  certCache = { keys: (await r.json()).keys, until: Date.now() + maxAge * 1000 };
  return certCache.keys;
}
async function verifyGoogleToken(cred, clientId) {
  const [h, p, s] = String(cred || "").split(".");
  if (!h || !p || !s) throw new Error("bad token");
  const header = JSON.parse(new TextDecoder().decode(b64u(h)));
  const payload = JSON.parse(new TextDecoder().decode(b64u(p)));
  const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== "RS256") throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new Error("bad signature");
  if (payload.aud !== clientId) throw new Error("wrong audience");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(payload.iss)) throw new Error("wrong issuer");
  if (payload.exp * 1000 < Date.now()) throw new Error("expired");
  if (!payload.email || payload.email_verified !== true) throw new Error("email not verified");
  return payload;
}
async function googleLogin(req, url, env) {
  if (!sameOrigin(req, url)) return json({ error: "nope" }, 403);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Вход через Google ещё не настроен." }, 503);
  const { credential } = await req.json().catch(() => ({}));
  let info;
  try { info = await verifyGoogleToken(credential, env.GOOGLE_CLIENT_ID); }
  catch (e) { return json({ error: "Google не подтвердил вход. Попробуй ещё раз." }, 401); }
  if (!isAllowed(env, info.email)) return json({ error: "Тебя нет в списке допущенных." }, 403);

  const user = await env.DB.prepare(
    `INSERT INTO users (email, name, picture, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET name = excluded.name, picture = excluded.picture RETURNING id, name, picture`
  ).bind(info.email.toLowerCase(), info.name || info.email.split("@")[0], info.picture || null, Date.now()).first();
  const sid = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(sid, user.id, Date.now() + SESSION_DAYS * 86400_000).run();
  return json({ user }, 200, { "set-cookie": setCookie("sid", sid, SESSION_DAYS * 86400) });
}
async function logout(req, url, env) {
  if (!sameOrigin(req, url)) return json({ error: "nope" }, 403);
  const sid = parseCookies(req).sid;
  if (sid) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(sid).run();
  return json({ ok: true }, 200, { "set-cookie": setCookie("sid", "", 0) });
}

// ---------- голосования ----------
async function listPolls(env, user) {
  const [polls, options, mine] = await Promise.all([
    env.DB.prepare("SELECT id, question FROM polls ORDER BY id DESC").all(),
    env.DB.prepare(`SELECT o.id, o.poll_id, o.text, (SELECT COUNT(*) FROM votes v WHERE v.option_id = o.id) AS votes FROM poll_options o ORDER BY o.id`).all(),
    user ? env.DB.prepare("SELECT poll_id, option_id FROM votes WHERE user_id = ?").bind(user.id).all() : { results: [] },
  ]);
  const my = Object.fromEntries(mine.results.map((r) => [r.poll_id, r.option_id]));
  return json(polls.results.map((p) => ({ ...p, my_vote: my[p.id] ?? null, options: options.results.filter((o) => o.poll_id === p.id) })));
}
async function vote(req, env, user, pollId) {
  const { option_id } = await req.json().catch(() => ({}));
  const opt = await env.DB.prepare("SELECT id FROM poll_options WHERE id = ? AND poll_id = ?").bind(Number(option_id), pollId).first();
  if (!opt) return json({ error: "Такого варианта нет. Как и побед у Сани." }, 400);
  await env.DB.prepare(
    `INSERT INTO votes (poll_id, user_id, option_id, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(poll_id, user_id) DO UPDATE SET option_id = excluded.option_id, created_at = excluded.created_at`
  ).bind(pollId, user.id, opt.id, Date.now()).run();
  return json({ ok: true });
}

// ---------- петиции ----------
async function listPetitions(env, user) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.title, p.body, p.goal, p.created_at,
            COALESCE(u.name, 'Анонимный эксперт по Сларку') AS author,
            (SELECT COUNT(*) FROM signatures s WHERE s.petition_id = p.id) AS signatures,
            EXISTS(SELECT 1 FROM signatures s WHERE s.petition_id = p.id AND s.user_id = ?) AS signed
       FROM petitions p LEFT JOIN users u ON u.id = p.author_id ORDER BY p.id DESC`
  ).bind(user ? user.id : -1).all();
  return json(results);
}
async function createPetition(req, env, user) {
  const b = await req.json().catch(() => ({}));
  const title = String(b.title || "").trim(), text = String(b.body || "").trim();
  if (title.length < 3 || title.length > 120) return json({ error: "Заголовок от 3 до 120 символов." }, 400);
  if (text.length < 3 || text.length > 2000) return json({ error: "Текст от 3 до 2000 символов." }, 400);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM petitions WHERE author_id = ? AND created_at > ?").bind(user.id, Date.now() - 86400_000).first();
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
