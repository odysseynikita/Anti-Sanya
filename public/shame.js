// Доска позора: скрины Саниных каток с подписями и помидорами.
(() => {
  const CATS = { slark: "🐟 Сларк", aqua: "🪩 Аквадискотека", wc: "🚽 Туалет", luddini: "🎩 Луддини", other: "🤷 Другое" };
  const MAX_SIDE = 1280, MAX_BYTES = 650 * 1024;
  let sort = "week", file = null, prepared = null, cat = "slark", busy = false;

  // админ-режим: ссылка вида /#admin=КЛЮЧ запоминается на этом устройстве
  const ADMIN_KEY = "antisanya-admin";
  const m = location.hash.match(/^#admin=([a-f0-9]{16,64})$/);
  if (m) { try { localStorage.setItem(ADMIN_KEY, m[1]); } catch {} history.replaceState(null, "", location.pathname + "#shame"); }
  addEventListener("hashchange", () => {
    const h = location.hash.match(/^#admin=([a-f0-9]{16,64})$/);
    if (h) { try { localStorage.setItem(ADMIN_KEY, h[1]); } catch {} location.replace(location.pathname + "#shame"); location.reload(); }
  });
  const adminKey = (() => { try { return localStorage.getItem(ADMIN_KEY); } catch { return null; } })();

  async function load() {
    const box = $("#shots");
    try {
      const r = await api("/api/shots?sort=" + sort);
      if (!r.shots.length) {
        box.innerHTML = '<div class="shots-empty">' + (sort === "week" && r.total ? "За неделю Саня никого не опозорил. Подозрительно. Загляни в «Свежие» 👆" : "Доска пока пустая. Саня что, хорошо играет?<br>Приложи первый скрин 👇") + "</div>";
        return;
      }
      box.innerHTML = r.shots.map((s) =>
        '<figure class="pol" data-id="' + s.id + '">' +
        (s.id === r.weekTop ? '<div class="stamp">ПОЗОР НЕДЕЛИ</div>' : "") +
        (adminKey ? '<button class="del" data-del="' + s.id + '">🗑 удалить</button>' : "") +
        '<img class="ph" loading="lazy" src="/shots/' + s.id + '" alt="Скрин: ' + esc(s.caption) + '" data-cap="' + esc(s.caption) + '">' +
        '<figcaption class="cap">' + esc(s.caption) + "</figcaption>" +
        '<div class="meta"><span class="who">' + esc(CATS[s.cat] || CATS.other) + " · " + esc(s.author) + "</span>" +
        '<button class="rep" data-rep="' + s.id + '" title="Это уже слишком"' + (s.reported ? " disabled" : "") + ">🚩</button>" +
        '<button class="tom' + (s.mine ? " mine" : "") + '" data-tom="' + s.id + '">🍅 ' + s.tomatoes + "</button></div>" +
        "</figure>"
      ).join("");
    } catch (e) { box.innerHTML = '<div class="shots-empty">' + esc(e.message) + "</div>"; }
  }

  $("#shame-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-sort]");
    if (!b) return;
    sort = b.dataset.sort;
    document.querySelectorAll("#shame-tabs button").forEach((x) => x.classList.toggle("on", x === b));
    load();
  });

  $("#shots").addEventListener("click", async (e) => {
    const img = e.target.closest("img.ph");
    if (img) { $("#lb-img").src = img.src; $("#lb-cap").textContent = img.dataset.cap; $("#lightbox").hidden = false; return; }
    const tom = e.target.closest("button[data-tom]");
    if (tom) {
      const pol = tom.closest(".pol");
      try {
        const r = await api("/api/shots/" + tom.dataset.tom + "/tomato", { method: "POST", body: "{}" });
        tom.textContent = "🍅 " + r.tomatoes; tom.classList.toggle("mine", r.mine);
        if (r.mine) splat(pol);
      } catch (err) { notice(err.message); }
      return;
    }
    const rep = e.target.closest("button[data-rep]");
    if (rep) {
      if (!confirm("Пожаловаться на скрин? После 5 жалоб он скроется.")) return;
      try {
        const r = await api("/api/shots/" + rep.dataset.rep + "/report", { method: "POST", body: "{}" });
        rep.disabled = true;
        notice(r.hidden ? "Скрин скрыт. Герасим смыл улики." : "Жалоба принята.");
        if (r.hidden) load();
      } catch (err) { notice(err.message); }
      return;
    }
    const del = e.target.closest("button[data-del]");
    if (del && adminKey) {
      if (!confirm("Удалить скрин навсегда?")) return;
      try { await api("/api/shots/" + del.dataset.del + "/delete", { method: "POST", body: "{}", headers: { "x-admin-key": adminKey } }); notice("Удалено."); load(); }
      catch (err) { notice(err.message); }
    }
  });
  function splat(pol) {
    const s = document.createElement("div");
    s.className = "splat"; s.textContent = "🍅";
    s.style.left = (20 + Math.random() * 60) + "%"; s.style.top = (15 + Math.random() * 35) + "%";
    pol.appendChild(s); setTimeout(() => s.remove(), 750);
  }
  $("#lightbox").onclick = () => { $("#lightbox").hidden = true; $("#lb-img").src = ""; };

  // ---------- загрузка ----------
  const modal = $("#shot-modal");
  const open = () => { modal.hidden = false; };
  const close = () => { modal.hidden = true; };
  $("#shot-add").onclick = open;
  $("#shot-close").onclick = close;
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); $("#lightbox").hidden = true; } });

  $("#shot-cats").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-cat]");
    if (!b) return;
    cat = b.dataset.cat;
    document.querySelectorAll("#shot-cats button").forEach((x) => x.classList.toggle("on", x === b));
  });
  $("#shot-cap").addEventListener("input", () => { $("#shot-n").textContent = $("#shot-cap").value.length; });
  $("#shot-file").addEventListener("change", (e) => { if (e.target.files[0]) pickFile(e.target.files[0]); });
  const drop = $("#shot-drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) pickFile(f); });
  document.addEventListener("paste", (e) => {
    const item = [...(e.clipboardData ? e.clipboardData.items : [])].find((i) => i.type.startsWith("image/"));
    if (!item) return;
    open(); pickFile(item.getAsFile());
  });

  async function pickFile(f) {
    if (!f || !f.type.startsWith("image/")) { notice("Это не картинка. Нужен скрин."); return; }
    file = f; prepared = null;
    try {
      prepared = await shrink(f);
      const prev = $("#shot-prev");
      prev.src = URL.createObjectURL(prepared.blob); prev.hidden = false; $("#shot-empty").hidden = true;
    } catch { notice("Не получилось открыть картинку. Попробуй другой скрин."); file = null; }
  }
  async function decode(f) {
    if (window.createImageBitmap) { try { return await createImageBitmap(f, { imageOrientation: "from-image" }); } catch {} }
    return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
  }
  async function shrink(f) {
    const img = await decode(f);
    const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
    for (const [side, q] of [[MAX_SIDE, 0.82], [MAX_SIDE, 0.7], [1024, 0.68], [880, 0.6]]) {
      const k = Math.min(1, side / Math.max(iw, ih)), w = Math.round(iw * k), h = Math.round(ih * k);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      let blob = await new Promise((r) => c.toBlob(r, "image/webp", q));
      if (!blob || blob.type !== "image/webp") blob = await new Promise((r) => c.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= MAX_BYTES) return { blob, w, h };
    }
    throw new Error("too big");
  }

  $("#shot-send").onclick = async () => {
    if (busy) return;
    const caption = $("#shot-cap").value.trim();
    if (!prepared) { notice("Сначала выбери скрин."); return; }
    if (caption.length < 3) { notice("Добавь подпись: хотя бы пару слов о позоре."); return; }
    busy = true; const b = $("#shot-send"); b.disabled = true; b.textContent = "Прикалываю…";
    try {
      const fd = new FormData();
      fd.append("image", prepared.blob, "shot." + (prepared.blob.type === "image/webp" ? "webp" : "jpg"));
      fd.append("caption", caption); fd.append("cat", cat);
      fd.append("w", prepared.w); fd.append("h", prepared.h);
      const res = await fetch("/api/shots", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Ошибка " + res.status);
      close();
      $("#shot-cap").value = ""; $("#shot-n").textContent = "0"; $("#shot-prev").hidden = true; $("#shot-empty").hidden = false; $("#shot-file").value = "";
      prepared = null; file = null;
      notice("📌 Приколото на доску позора!");
      sort = "new"; document.querySelectorAll("#shame-tabs button").forEach((x) => x.classList.toggle("on", x.dataset.sort === "new"));
      await load();
      $("#shame").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) { notice(e.message); }
    finally { busy = false; b.disabled = false; b.textContent = "📌 Приколоть на доску"; }
  };

  load();
})();
