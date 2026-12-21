# /sanya/ — Санечка-тред №9

Сайт с мемами, голосованиями и петициями. Стек: Cloudflare Worker + статика + база D1, вход через Google.

```
public/      фронт (index.html, style.css, app.js)
src/worker.js  бэкенд: /auth/* (Google), /api/* (голосования, петиции)
schema.sql   таблицы
seed.sql     стартовые голосования и петиции (тексты редактировать тут)
wrangler.toml  настройки Cloudflare
```

## Деплой: GitHub + Cloudflare (без консоли)

1. **GitHub** — репозиторий `anti-sanya` (приватный), в нём этот код.
2. **Cloudflare → Storage & Databases → D1 → Create** — имя `sanya-db`.
   Открой базу → **Console** → вставь содержимое `schema.sql` → Execute, потом так же `seed.sql`.
   Скопируй **Database ID** в `wrangler.toml` (`database_id`).
3. **Google Cloud Console** (console.cloud.google.com):
   - APIs & Services → OAuth consent screen → External → заполнить название и почту, в Test users добавить Gmail друзей.
   - Credentials → Create credentials → OAuth client ID → Web application.
     Authorized redirect URI: `https://anti-sanya.<твой-поддомен>.workers.dev/auth/callback`
   - Client ID → в `wrangler.toml` (`GOOGLE_CLIENT_ID`). Client secret — пока сохранить у себя.
4. В `wrangler.toml` → `ALLOWED_EMAILS`: Gmail друзей через запятую (`*` — пускать всех).
5. **Cloudflare → Workers & Pages → Create → Import a repository** → выбрать `anti-sanya`.
   Build command — пусто, Deploy command — `npx wrangler deploy`.
6. После первого деплоя: Worker → **Settings → Variables and Secrets → Add** →
   тип *Secret*, имя `GOOGLE_CLIENT_SECRET`, значение — секрет из шага 3.
7. Открыть `https://anti-sanya.<поддомен>.workers.dev` → «Войти через Google».

Каждый push в `main` дальше выкатывается сам.

## Локально
Создай файл `.dev.vars` (в git не коммить):
```
GOOGLE_CLIENT_SECRET=...
```
```bash
npm run db:init:local
npm run dev     # http://localhost:8787
```

## Что где менять
- Мемы и гринтекст: `public/index.html`
- Голосования и петиции по умолчанию: `seed.sql`. Новые петиции пользователи создают сами на сайте.
- Шутки в ошибках: `src/worker.js` и `public/app.js`

## Закрытый доступ
Весь сайт (карта, фото, мемы) отдаётся только тем, кто вошёл через Google и есть в `ALLOWED_EMAILS`.
Остальные видят страницу `public/login.html`. Фото по прямой ссылке без входа тоже не открываются.

## Фото и герои
- Лица лежат в `public/faces/` (`sanya.png`, `sanya-glasses.png`). Можно заменить на другие PNG с прозрачным фоном.
- Метки и герои карты: массив `PINS` в начале `public/map.js` (`hero: "slark" | "toilet" | "magician"`).

## Подложка карты
Рисованный рельеф лежит в `public/map-terrain.jpg`. Его генерирует `tools/gen_map.py`
(`pip install numpy opencv-python cairocffi`, затем `python3 tools/gen_map.py`).
Если двигаешь метки или героев в `map.js`, поправь список `PINS` и в скрипте: там вырубаются деревья под ними.

## 3D-карта
- `public/map3d.js` — сцена на Three.js (лежит локально в `public/vendor/`, CDN не нужен).
- Рельеф: `public/map-ground.jpg` (`python3 tools/gen_map.py --ground`), высоты считаются в `heightAt()`.
- Герои — те же рисунки из `map.js` (объект `HEROES`), превращённые в «картонные фигурки».
- Нет WebGL — автоматически показывается 2D-карта.
- На телефоне вращение пальцем выключено (палец листает страницу), карта крутится сама.
