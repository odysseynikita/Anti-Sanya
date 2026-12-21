# АНТИ САНЯ

Сайт с мемами, голосованиями и петициями. Cloudflare Pages (`public/_worker.js` — бэкенд) + база D1 + вход через Google.
Сайт открыт всем по ссылке; голосовать и подписывать — после входа через Google (один человек — один голос).

- Адрес: https://antisanya.pages.dev
- База D1 `sanya-db` уже создана и заполнена.
- Настройки — в `wrangler.toml`: `GOOGLE_CLIENT_ID` (не секрет) и `ALLOWED_EMAILS` (`*` — пускать всех).
- Каждый push в `main` Cloudflare Pages выкатывает сам.

## Локально
GOOGLE_CLIENT_SECRET=...
```
```bash
npm run db:init:local
npm run dev     # http://localhost:8788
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
