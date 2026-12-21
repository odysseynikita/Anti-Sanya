// 3D-карта /sanya/ на Three.js. Если WebGL недоступен — остаётся 2D-карта (map.js).
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";

const S = window.SANYA;
const wrap = document.getElementById("map3d");
if (!S || !wrap) throw new Error("no data");

// ---------- проверка WebGL ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
} catch (e) {
  console.warn("WebGL недоступен, остаётся 2D", e);
  throw e;
}
const isTouch = matchMedia("(pointer: coarse)").matches;
const isSmall = innerWidth < 700;
renderer.setPixelRatio(Math.min(devicePixelRatio, isSmall ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
wrap.appendChild(renderer.domElement);
document.body.classList.add("has3d");

// ---------- координаты ----------
// карта 1600x1000 (как в 2D) → мир 160x100, Y — высота
const W2 = (mx) => (mx - 800) / 10;
const Z2 = (my) => (my - 500) / 10;

// ---------- геометрия карты (как в 2D) ----------
function bez(p0, p1, p2, p3, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
              u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  return out;
}
const RIVER = [...bez([-40, 110], [260, 260], [520, 380], [800, 500], 80), ...bez([800, 500], [1080, 620], [1330, 720], [1640, 900], 80).slice(1)];
const LANES = [
  [[150, 850], [150, 150], [1430, 130]],
  [[210, 820], [1400, 170]],
  [[210, 880], [1460, 870], [1470, 190]],
];
const BASE_R = [120, 900], BASE_D = [1490, 110];

function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
function polyAt(pts, f) {
  let L = polyLen(pts) * f;
  for (let i = 1; i < pts.length; i++) {
    const s = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (L <= s) { const k = L / s; return [pts[i - 1][0] + k * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + k * (pts[i][1] - pts[i - 1][1])]; }
    L -= s;
  }
  return pts[pts.length - 1];
}
function distPoly(x, y, pts) {
  let best = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
    if (d < best) best = d;
  }
  return best;
}
const dRiver = (x, y) => distPoly(x, y, RIVER);
const dLane = (x, y) => Math.min(...LANES.map((l) => distPoly(x, y, l)));
const riverAt = (f) => polyAt(RIVER, f);

// ---------- шум ----------
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1, y * 2.1) * .3 + vnoise(x * 4.3, y * 4.3) * .15;
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

const WATER = -0.25;
function heightAt(mx, my) {
  let h = 0.9 + (fbm(mx / 140, my / 140) - .5) * 2.2;
  const dl = dLane(mx, my);
  const db = Math.min(Math.hypot(mx - BASE_R[0], my - BASE_R[1]), Math.hypot(mx - BASE_D[0], my - BASE_D[1]));
  // в лесу — холмы повыше
  h += smooth(25, 90, dl) * fbm(mx / 60 + 7, my / 60) * 2.2;
  // линии ровные
  h = h + (0.7 - h) * (1 - smooth(16, 30, dl));
  // возвышенности баз
  h += 2.6 * (1 - smooth(225, 262, db));
  h = h + (3.3 - h) * (1 - smooth(128, 150, db));
  // русло реки
  const dr = dRiver(mx, my);
  const k = smooth(24, 58, dr);
  h = -2.3 + (h + 2.3) * k;
  return h;
}
const groundY = (mx, my) => Math.max(heightAt(mx, my), WATER);

// ---------- сцена ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color("#0d1410");
scene.fog = new THREE.Fog("#0d1410", 120, 260);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 600);
camera.position.set(0, 66, 78);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 4);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enableZoom = false;          // колесо мыши листает страницу
controls.enablePan = false;
controls.minPolarAngle = 0.35;
controls.maxPolarAngle = 1.18;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.35;
if (isTouch) { controls.enableRotate = false; }
controls.update();

// свет
scene.add(new THREE.HemisphereLight("#cfe6ff", "#3a2a18", 1.1));
const sun = new THREE.DirectionalLight("#fff1d6", 2.4);
sun.position.set(-60, 90, 40);
sun.castShadow = true;
sun.shadow.mapSize.set(isSmall ? 1024 : 2048, isSmall ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 70, bottom: -70, near: 10, far: 260 });
sun.shadow.bias = -0.0008;
scene.add(sun);

// ---------- рельеф ----------
const texLoader = new THREE.TextureLoader();
const groundTex = texLoader.load("map-ground.jpg");
groundTex.colorSpace = THREE.SRGBColorSpace;
groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

const SEG_X = isSmall ? 200 : 320, SEG_Y = isSmall ? 125 : 200;
const tg = new THREE.PlaneGeometry(160, 100, SEG_X, SEG_Y);
{
  const pos = tg.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const mx = x * 10 + 800, my = -y * 10 + 500;
    pos.setXYZ(i, x, heightAt(mx, my), -y);
  }
  tg.computeVertexNormals();
}
const terrain = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ map: groundTex }));
terrain.receiveShadow = true;
scene.add(terrain);

// «юбка» по краям, чтобы карта выглядела как остров-макет
{
  // стенки по краю рельефа (как срез макета)
  const pos = tg.attributes.position, nx = SEG_X + 1, ny = SEG_Y + 1;
  const edges = [
    [...Array(nx).keys()].map((i) => i),                          // верх
    [...Array(ny).keys()].map((j) => j * nx + nx - 1),            // право
    [...Array(nx).keys()].map((i) => (ny - 1) * nx + (nx - 1 - i)), // низ
    [...Array(ny).keys()].map((j) => (ny - 1 - j) * nx),          // лево
  ];
  const verts = [], cols = [], idx = [];
  const top = new THREE.Color("#4a3622"), bot = new THREE.Color("#1a120b");
  for (const e of edges) {
    for (let k = 0; k < e.length - 1; k++) {
      const a = e[k], b = e[k + 1], base = verts.length / 3;
      const ax = pos.getX(a), ay = Math.max(pos.getY(a), WATER), az = pos.getZ(a);
      const bx = pos.getX(b), by = Math.max(pos.getY(b), WATER), bz = pos.getZ(b);
      verts.push(ax, ay, az, bx, by, bz, ax, -7, az, bx, -7, bz);
      cols.push(top.r, top.g, top.b, top.r, top.g, top.b, bot.r, bot.g, bot.b, bot.r, bot.g, bot.b);
      idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  sg.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  sg.setIndex(idx); sg.computeVertexNormals();
  scene.add(new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 100), new THREE.MeshBasicMaterial({ color: "#120c07" }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -7; scene.add(floor);
}

// вода
function rippleTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#2a78a0"; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(200,240,255,.35)"; g.lineWidth = 1.5;
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, w = 10 + Math.random() * 26;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 3, x + w, y); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 8);
  t.colorSpace = THREE.SRGBColorSpace; return t;
}
const waterTex = rippleTexture();
const water = new THREE.Mesh(new THREE.PlaneGeometry(159.8, 99.8),
  new THREE.MeshPhongMaterial({ map: waterTex, color: "#7fc8e8", transparent: true, opacity: .82, shininess: 90, specular: "#ffffff" }));
water.rotation.x = -Math.PI / 2;
water.position.y = WATER;
scene.add(water);

// ---------- канвас-текстуры: подписи, эмодзи ----------
await Promise.all([document.fonts.load("800 72px Manrope"), document.fonts.load("900 72px Unbounded")]).catch(() => {});
function textSprite(text, { size = 2.2, color = "#fff", stroke = null, font = "Manrope, system-ui, sans-serif", weight = "800", bg = "rgba(10,12,16,.84)", pad = 26 } = {}) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  const fs = 72; g.font = `${weight} ${fs}px ${font}`;
  const w = Math.ceil(g.measureText(text).width) + pad * 2;
  c.width = w; c.height = fs + pad * 1.4;
  g.font = `${weight} ${fs}px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
  if (bg) { g.fillStyle = bg; roundRect(g, 2, 2, w - 4, c.height - 4, (c.height - 4) / 2); g.fill(); g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.22)"; g.stroke(); }
  if (stroke) { g.lineWidth = 12; g.strokeStyle = stroke; g.lineJoin = "round"; g.strokeText(text, w / 2, c.height / 2 + 3); }
  g.fillStyle = color; g.fillText(text, w / 2, c.height / 2 + 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.scale.set(size * w / c.height, size, 1);
  return sp;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function iconSprite(emoji, { size = 4, ring = "#d4a843", bg = "#0e0b08" } = {}) {
  const c = document.createElement("canvas"); c.width = c.height = 160; const g = c.getContext("2d");
  if (bg) { g.beginPath(); g.arc(80, 80, 70, 0, 7); g.fillStyle = bg; g.fill(); g.lineWidth = 10; g.strokeStyle = ring; g.stroke(); }
  g.font = "86px 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(emoji, 80, 86);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.scale.set(size, size, 1); return sp;
}

// ---------- подписи: всегда поверх, без наложений ----------
const LABELS = [];
function regLabel(sp, prio = 1) {
  sp.renderOrder = 20; sp.material.depthTest = false; sp.userData.prio = prio; sp.userData.vis = 1;
  LABELS.push(sp); return sp;
}

// ---------- кликабельность ----------
const clickables = [];
const addClick = (obj, data) => { obj.traverse((o) => { o.userData.hit = data; }); clickables.push(obj); };

// ---------- герои из SVG (те же, что в 2D) ----------
const NS = "http://www.w3.org/2000/svg";
const dataUrls = {};
async function toDataURL(src) {
  if (dataUrls[src]) return dataUrls[src];
  const blob = await (await fetch(src)).blob();
  return (dataUrls[src] = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }));
}
async function heroSprite(kind, height = 15) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("xmlns", NS);
  svg.setAttribute("viewBox", "-90 -160 180 220");
  svg.setAttribute("width", "540"); svg.setAttribute("height", "660");
  const g = document.createElementNS(NS, "g"); svg.appendChild(g);
  S.HEROES[kind](g);
  svg.querySelectorAll("[data-bubble], title, animate, animateTransform, animateMotion").forEach((n) => n.remove());
  for (const im of svg.querySelectorAll("image")) im.setAttribute("href", await toDataURL(im.getAttribute("href")));
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const c = document.createElement("canvas"); c.width = 540; c.height = 660;
  c.getContext("2d").drawImage(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, alphaTest: 0.08 }));
  sp.scale.set(height * 540 / 660, height, 1);
  sp.center.set(0.5, 0.06);   // опора у ног
  return sp;
}

async function svgSprite(inner, vb, pw, ph, height, cy = .08) {
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("xmlns", NS);
  svg.setAttribute("viewBox", vb); svg.setAttribute("width", pw); svg.setAttribute("height", ph);
  svg.innerHTML = inner;
  for (const im of svg.querySelectorAll("image")) im.setAttribute("href", await toDataURL(im.getAttribute("href")));
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  const img = await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = url; });
  const c = document.createElement("canvas"); c.width = pw; c.height = ph; c.getContext("2d").drawImage(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, alphaTest: .08 }));
  s.scale.set(height * pw / ph, height, 1); s.center.set(.5, cy); return s;
}

// ---------- объекты ----------
const anims = [];   // функции (t) => void

function groundRing(x, z, y, r = 3) {
  const g = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .05; g.add(shadow);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.1, .12, 8, 48), new THREE.MeshBasicMaterial({ color: "#f5c542" }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .15; g.add(ring);
  g.position.set(x, y, z);
  anims.push((t) => { ring.scale.setScalar(1 + .08 * Math.sin(t * 3)); ring.material.opacity = 1; });
  scene.add(g); return g;
}

const memeOf = (p) => ({ title: p.title, text: p.text, icon: p.icon, face: p.hero ? S.faceOf(p.hero) : null });

// --- герои и метки ---
const pinPos = {};
for (const p of S.PINS) {
  const mx = p.x, my = p.y;
  const x = W2(mx), z = Z2(my), y = groundY(mx, my);
  pinPos[p.id] = { x, y, z };
  if (p.card) {
    groundRing(x, z, y, 3.4);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: .12 }));
    sp.center.set(.5, .03); sp.position.set(x, y, z); scene.add(sp);
    texLoader.load(`art/${p.card}.webp`, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; sp.material.map = tex; sp.material.needsUpdate = true;
      const H = 13.5; sp.scale.set(H * tex.image.width / tex.image.height, H, 1);
    });
    const lab = regLabel(textSprite(p.label, { size: 2.2 }), 3); lab.position.set(x, y + 15.4, z); scene.add(lab);
    const ph = Math.random() * 6;
    anims.push((t) => { const d = Math.abs(Math.sin(t * 1.8 + ph)) * .35; sp.position.y = y + d; lab.position.y = y + 15.4 + d; });
    addClick(sp, { title: p.title, text: p.text, icon: p.icon, face: S.FACE });
  } else if (p.hero) {
    groundRing(x, z, y, 3);
    const sp = await heroSprite(p.hero, p.hero === "ghost" ? 13 : 15);
    sp.position.set(x, y + (p.hero === "ghost" ? 2 : 0), z);
    scene.add(sp);
    const lab = regLabel(textSprite(p.label, { size: 2.2 }), 3); lab.position.set(x, y + (p.hero === "ghost" ? 15.5 : 16.6), z); scene.add(lab);
    const LOFF = { slark: 13.4, toilet: 12.6, magician: 14.6, storm: 15.4, ghost: 11.5 }[p.hero] || 14;
    anims.push((t) => { lab.position.y = sp.position.y + LOFF; });
    const base = sp.position.y, ph = Math.random() * 6;
    anims.push((t) => { sp.position.y = base + Math.abs(Math.sin(t * 2 + ph)) * .5 + (p.hero === "ghost" ? Math.sin(t) * 1.2 : 0); });
    addClick(sp, memeOf(p));
  } else {
    const grp = new THREE.Group(); grp.position.set(x, y, z); scene.add(grp);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, 7, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: "#f5c542", transparent: true, opacity: .25, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.position.y = 3.5; grp.add(beam);
    const head = new THREE.Group(); head.position.y = 8; grp.add(head);
    const isz = p.small ? 3 : 3.8, lsz = p.small ? 1.55 : 1.9;
    const ic = iconSprite(p.icon, { size: isz }); ic.renderOrder = 15; head.add(ic);
    const lab = regLabel(textSprite(p.label, { size: lsz }), 1); lab.position.y = -(isz / 2 + lsz / 2 + .35); head.add(lab);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, .1, 8, 32), new THREE.MeshBasicMaterial({ color: "#f5c542", transparent: true }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .2; grp.add(ring);
    const ph = Math.random() * 6;
    anims.push((t) => { head.position.y = 8 + Math.sin(t * 2 + ph) * .4; const k = (t * .6 + ph) % 1; ring.scale.setScalar(1 + k * 1.6); ring.material.opacity = 1 - k; });
    addClick(ic, memeOf(p));
  }
}

// ---------- лес (instanced) ----------
const blockers = [
  ...S.PINS.map((p) => [p.x, p.y, p.hero || p.card ? 90 : 50]),
  ...S.CAMPS.map((c) => [c[0], c[1], 40]),
  [250, 800, 25], [1040, 845, 25], [700, 150, 25], [760, 590, 25], [1320, 830, 25],
];
function free(mx, my) {
  if (dLane(mx, my) < 24 || dRiver(mx, my) < 56) return false;
  if (Math.hypot(mx - BASE_R[0], my - BASE_R[1]) < 165 || Math.hypot(mx - BASE_D[0], my - BASE_D[1]) < 165) return false;
  for (const [bx, by, r] of blockers) if (Math.hypot(mx - bx, my - by) < r) return false;
  return true;
}
const treesWanted = isSmall ? 2000 : 5200;
const spots = []; const grid = new Map();
const key = (x, y) => `${Math.floor(x / 20)},${Math.floor(y / 20)}`;
function crowded(x, y, r) {
  const gx = Math.floor(x / 20), gy = Math.floor(y / 20);
  for (let i = gx - 1; i <= gx + 1; i++) for (let j = gy - 1; j <= gy + 1; j++) {
    for (const [a, b] of grid.get(`${i},${j}`) || []) if ((a - x) ** 2 + (b - y) ** 2 < r * r) return true;
  }
  return false;
}
for (let i = 0; i < treesWanted * 14 && spots.length < treesWanted; i++) {
  const mx = Math.random() * 1600, my = Math.random() * 1000;
  if (!free(mx, my)) continue;
  if (fbm(mx / 90 + 3, my / 90) < .33) continue;  // поляны
  if (crowded(mx, my, 10.5)) continue;
  spots.push([mx, my]);
  const k = key(mx, my); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([mx, my]);
}
const isDire = (mx, my) => my < (() => { // выше реки = вражеская сторона
  for (let i = 1; i < RIVER.length; i++) if (RIVER[i][0] >= mx) return RIVER[i][1];
  return 900;
})();

const pineGeo = new THREE.ConeGeometry(.78, 2.5, 7); pineGeo.translate(0, 1.85, 0);
const roundGeo = new THREE.IcosahedronGeometry(.95, 0); roundGeo.translate(0, 1.75, 0);
const trunkGeo = new THREE.CylinderGeometry(.14, .2, 1, 6); trunkGeo.translate(0, .5, 0);
const leafMat = new THREE.MeshLambertMaterial({ flatShading: true });
const trunkMat = new THREE.MeshLambertMaterial({ color: "#4a3220" });
const pines = new THREE.InstancedMesh(pineGeo, leafMat, spots.length);
const rounds = new THREE.InstancedMesh(roundGeo, leafMat.clone(), spots.length);
const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), col = new THREE.Color();
let np = 0, nr = 0;
const RAD = ["#1f4d1c", "#2a6022", "#356f28", "#1b4220", "#3f7a2c"], DIRE = ["#4a4a1e", "#5a3a18", "#6b2e14", "#3b3a22", "#7a4a1a", "#2f2a1c"];
spots.forEach(([mx, my], i) => {
  const y = heightAt(mx, my);
  const s = .7 + Math.random() * .55;
  ps.set(W2(mx), y, Z2(my)); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28); sc.set(s, s * (.85 + Math.random() * .4), s);
  m4.compose(ps, q, sc);
  trunks.setMatrixAt(i, m4);
  const dire = isDire(mx, my);
  col.set((dire ? DIRE : RAD)[(Math.random() * (dire ? 6 : 5)) | 0]).offsetHSL(0, 0, (Math.random() - .5) * .06);
  if (Math.random() < (dire ? .35 : .55)) { pines.setMatrixAt(np, m4); pines.setColorAt(np++, col); }
  else { rounds.setMatrixAt(nr, m4); rounds.setColorAt(nr++, col); }
});
pines.count = np; rounds.count = nr;
for (const m of [pines, rounds, trunks]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }

// камни у реки
{
  const geo = new THREE.DodecahedronGeometry(.6, 0);
  const rocks = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: "#8a8478", flatShading: true }), 260);
  let n = 0;
  for (let i = 0; i < 6000 && n < 260; i++) {
    const mx = Math.random() * 1600, my = Math.random() * 1000, dr = dRiver(mx, my);
    if (dr < 40 || dr > 60 || dLane(mx, my) < 22) continue;
    const s = .5 + Math.random() * 1.2;
    m4.compose(ps.set(W2(mx), heightAt(mx, my), Z2(my)), q.setFromEuler(new THREE.Euler(Math.random(), Math.random() * 6, Math.random())), sc.set(s, s * .6, s));
    rocks.setMatrixAt(n++, m4);
  }
  rocks.count = n; rocks.castShadow = rocks.receiveShadow = true; scene.add(rocks);
}

// ---------- башни, казармы, Древние ----------
const stoneMat = new THREE.MeshLambertMaterial({ color: "#6e6a64" });
function tower(mx, my, color) {
  const g = new THREE.Group(); g.position.set(W2(mx), heightAt(mx, my), Z2(my));
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.9, 1.2, 4.2, 8), stoneMat); body.position.y = 2.1;
  const top = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2, 8), new THREE.MeshLambertMaterial({ color })); top.position.y = 5.2;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.5), new THREE.MeshBasicMaterial({ color })); gem.position.y = 6.8;
  for (const m of [body, top]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
  g.add(gem); scene.add(g);
  anims.push((t) => { gem.rotation.y = t * 2; gem.position.y = 6.8 + Math.sin(t * 2 + mx) * .2; });
  g.userData.tip = color === "#7fae4a" ? "Башня тиммейтов. Плачет, когда Саня проходит мимо." : "Вражеская башня. Сане до неё не дойти.";
  clickables.push(g); g.traverse((o) => (o.userData.tip = g.userData.tip));
}
LANES.forEach((l) => {
  [[.12, "#7fae4a"], [.3, "#7fae4a"], [.7, "#c2492f"], [.88, "#c2492f"]].forEach(([f, c]) => {
    const [mx, my] = polyAt(l, f); tower(mx + 26, my - 4, c);
  });
});
function rax(mx, my, color) {
  const g = new THREE.Group(); g.position.set(W2(mx), heightAt(mx, my), Z2(my));
  const b = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2, 2.6), stoneMat); b.position.y = 1;
  const r = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.6, 4), new THREE.MeshLambertMaterial({ color })); r.position.y = 2.8; r.rotation.y = Math.PI / 4;
  for (const m of [b, r]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  scene.add(g);
}
[[120, 780], [190, 790], [245, 850]].forEach(([x, y]) => rax(x, y, "#5f9b3c"));
[[1420, 175], [1395, 120], [1475, 230]].forEach(([x, y]) => rax(x, y, "#a8402a"));
function ancient(mx, my, color, tip) {
  const g = new THREE.Group(); g.position.set(W2(mx), heightAt(mx, my), Z2(my));
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.4), new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: .6, flatShading: true, shininess: 100 }));
  crystal.scale.y = 2; crystal.position.y = 6; crystal.castShadow = true;
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 1.6, 8), stoneMat); ped.position.y = .8; ped.receiveShadow = ped.castShadow = true;
  const light = new THREE.PointLight(color, 40, 30); light.position.y = 6;
  g.add(crystal, ped, light); scene.add(g);
  anims.push((t) => { crystal.rotation.y = t * .6; crystal.position.y = 6 + Math.sin(t * 1.5) * .4; });
  g.traverse((o) => (o.userData.tip = tip)); clickables.push(g);
}
ancient(60, 830, "#6cf06a", "Древний тиммейтов. Держится на честном слове и на том, что Саня до него не дошёл");
ancient(1545, 185, "#ff4a2a", "Вражеский Древний. Саня видел его только на загрузочном экране");

// фонтан: чаша + столб воды
{
  const p = pinPos.fountain;
  const bowl = new THREE.Mesh(new THREE.TorusGeometry(2.6, .5, 8, 24), stoneMat); bowl.rotation.x = -Math.PI / 2; bowl.position.set(p.x, p.y + .4, p.z);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(.4, 1, 3, 12, 1, true), new THREE.MeshBasicMaterial({ color: "#9fe3ff", transparent: true, opacity: .6 }));
  jet.position.set(p.x, p.y + 1.5, p.z);
  scene.add(bowl, jet);
  anims.push((t) => { jet.scale.y = 1 + Math.sin(t * 6) * .15; });
}

// ---------- лагеря нейтралов ----------
for (const [mx, my, icon, name, about] of S.CAMPS) {
  const x = W2(mx), z = Z2(my), y = groundY(mx, my);
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  [[-1.2, 0, 2.2], [1.2, -.4, 2.2], [0, 1, 2.8]].forEach(([dx, dz, s], i) => {
    const sp = iconSprite(icon, { size: s, bg: null }); sp.position.set(dx, s / 2, dz); g.add(sp);
    anims.push((t) => { sp.position.y = s / 2 + Math.abs(Math.sin(t * 3 + i)) * .4; });
  });
    g.traverse((o) => (o.userData.tip = `${name}. ${about}`)); clickables.push(g);
}

// ---------- указатели ----------
function sign(mx, my, text) {
  const x = W2(mx), z = Z2(my), y = groundY(mx, my);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, 3.4, 6), new THREE.MeshLambertMaterial({ color: "#4a3218" }));
  post.position.set(x, y + 1.7, z); post.castShadow = true; scene.add(post);
  const lab = textSprite(text, { size: 1.8, color: "#2a1d02", bg: "#f5c542" });
  lab.position.set(x, y + 4.4, z); scene.add(lab); regLabel(lab, 0);
  lab.userData.tip = text; post.userData.tip = text; clickables.push(lab);
}
sign(250, 800, "🚽 ТУАЛЕТ → 200 м");
sign(1320, 830, "ЗА ДЕТЕЙ ВИЛЬНЮСА →");

// ---------- метки смертей ----------
[[1060, 835, "9:00"], [1225, 850, "9:01"], [1270, 765, "18:00"], [1110, 700, "27:00"], [975, 890, "36:00"],
 [860, 860, "45:00"], [1395, 805, "GG"], [1300, 660, "9:00"], [1010, 760, "54:00"]].forEach(([mx, my, t], i) => {
  const sp = textSprite("✖", { size: 1.4, color: "#ff5a4a", stroke: "#2a0000", bg: null });
  sp.position.set(W2(mx), groundY(mx, my) + 1.2, Z2(my)); scene.add(sp);
  sp.userData.tip = `Здесь умер Саня (${t})`; clickables.push(sp);
  anims.push((tt) => { sp.material.opacity = .55 + .45 * Math.sin(tt * 2.5 + i); });
});

// ---------- крипы ----------
{
  const geo = new THREE.SphereGeometry(.55, 10, 8);
  const mats = [new THREE.MeshLambertMaterial({ color: "#8fd14f" }), new THREE.MeshLambertMaterial({ color: "#e0533a" })];
  LANES.forEach((l, li) => [0, 1].forEach((side) => {
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(geo, mats[side]); m.castShadow = true; scene.add(m);
      const off = li * .13 + side * .27 + k * .012;
      anims.push((t) => {
        const ph = ((t / 26 + off) % 1) * .5;
        const [mx, my] = polyAt(l, side ? 1 - ph : ph);
        m.position.set(W2(mx), heightAt(mx, my) + .55 + Math.abs(Math.sin(t * 8 + k)) * .25, Z2(my));
      });
    }
  }));
}

// ---------- аквадискотека ----------
{
  const p = pinPos.aqua;
  const g = new THREE.Group(); g.position.set(p.x, WATER, p.z); scene.add(g);
  const ballGeo = new THREE.SphereGeometry(2, 18, 12).toNonIndexed();
  const cols = []; for (let i = 0; i < ballGeo.attributes.position.count / 3; i++) { const v = .6 + Math.random() * .4; for (let j = 0; j < 3; j++) cols.push(v, v, v * 1.05); }
  ballGeo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  const ball = new THREE.Mesh(ballGeo, new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 150, specular: "#ffffff", emissive: "#333" }));
  ball.position.y = 13; g.add(ball);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 10), new THREE.MeshBasicMaterial({ color: "#ccc" })); string.position.y = 20; g.add(string);
  const beams = new THREE.Group(); beams.position.y = 13; g.add(beams);
  const colors = ["#ff2bd6", "#2bf0ff", "#fff12b", "#7cff2b", "#ff6a2b", "#8b5bff"];
  for (let i = 0; i < 10; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 18, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: colors[i % 6], transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    cone.geometry.translate(0, -9, 0);
    cone.rotation.z = .7 + Math.random() * .3; cone.rotation.y = 0;
    const holder = new THREE.Group(); holder.rotation.y = (i / 10) * Math.PI * 2; holder.add(cone); beams.add(holder);
  }
  const lights = colors.slice(0, 3).map((c) => { const l = new THREE.PointLight(c, 120, 40); g.add(l); return l; });
  // когда играет музыка аквадискотеки — шар и лучи крутятся быстрее, свет ярче
  let spin = 0, last = 0, boost = 1;
  anims.push((t) => {
    const party = window.aquaMusic && aquaMusic.playing;
    boost += ((party ? 3.2 : 1) - boost) * .05;
    spin += (t - last) * boost; last = t;
    ball.rotation.y = spin * .8; beams.rotation.y = -spin * .7;
    beams.children.forEach((h) => (h.children[0].material.opacity = party ? .3 : .16));
    lights.forEach((l, i) => { l.position.set(Math.cos(spin * 1.3 + i * 2.1) * 9, 4, Math.sin(spin * 1.3 + i * 2.1) * 9); l.intensity = party ? 260 : 120; });
  });
}
// враги танцуют вокруг Сани-Сларка
{
  const p = pinPos.lane;
  for (let i = 0; i < 5; i++) {
    const sp = iconSprite("😈", { size: 2.4, ring: "#300", bg: "#d33" }); scene.add(sp);
    sp.userData.tip = "Гость аквадискотеки"; clickables.push(sp);
    anims.push((t) => {
      const a = t * .5 + (i / 5) * Math.PI * 2;
      sp.position.set(p.x + Math.cos(a) * 7, p.y + 1.6 + Math.abs(Math.sin(t * 5 + i)) * 1, p.z + Math.sin(a) * 5);
    });
  }
}

// ---------- руны ----------
[[0.2, "#33ccff", "Руна невидимости. Саню всё равно видно."], [0.9, "#ff66ff", "Руна иллюзий. Три Сани, ноль пользы."]].forEach(([f, c, tip]) => {
  const [mx, my] = riverAt(f);
  const r = new THREE.Mesh(new THREE.OctahedronGeometry(.9), new THREE.MeshBasicMaterial({ color: c }));
  r.position.set(W2(mx), WATER + 1.6, Z2(my)); scene.add(r);
  const l = new THREE.PointLight(c, 25, 12); l.position.copy(r.position); scene.add(l);
  anims.push((t) => { r.rotation.y = t * 2; r.position.y = WATER + 1.6 + Math.sin(t * 2) * .3; });
  r.userData.tip = tip; clickables.push(r);
});

// ---------- Герасим на лодке ----------
{
  const boat = new THREE.Group(); scene.add(boat);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 2.4), new THREE.MeshLambertMaterial({ color: "#6b4423" }));
  hull.position.y = .3; hull.castShadow = true; boat.add(hull);
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(.6), new THREE.MeshLambertMaterial({ color: "#777", flatShading: true })); rock.position.set(-2.2, 1.2, 0); boat.add(rock);
  const oar = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 5), new THREE.MeshLambertMaterial({ color: "#a07040" })); oar.rotation.z = 1; oar.position.set(1.8, 1.2, 1.2); boat.add(oar);
  const ger = await svgSprite(`<path d="M-22,30 Q-24,-4 0,-6 Q24,-4 22,30 Z" fill="#fff" stroke="#999" stroke-width="2"/>
      <image href="${S.FACE_GL}" x="-20" y="-60" width="40" height="56"/>`, "-35 -64 70 100", 280, 400, 7, .02);
  ger.position.y = .4; boat.add(ger);
  const lab = regLabel(textSprite("ГЕРАСИМ", { size: 2.1 }), 2); lab.position.set(0, 8.6, 0); boat.add(lab);
  addClick(ger, { title: "Герасим", face: S.FACE_GL,
    text: ["Плавает по реке туда-сюда с 2019 года.", "", ">в лодке камень", ">зачем камень — не говорит",
      ">на вопрос «где Муму» отвечает «какая Муму»", ">на вопрос «где свёрток» отвечает «какой свёрток»", "", "Тургенев: 2400 об/мин."] });
  anims.push((t) => {
    const k = (t / 40) % 1, f = .04 + (k < .5 ? k * 2 : 2 - k * 2) * .26;
    const [mx, my] = riverAt(f), [nx, ny] = riverAt(f + .002);
    boat.position.set(W2(mx), WATER, Z2(my));
    boat.rotation.y = -Math.atan2(ny - my, nx - mx);
    boat.rotation.z = Math.sin(t * 1.7) * .05;
  });
}

// ---------- Саня-Батрайдер на реактивном кресле ----------
{
  const fly = new THREE.Group(); scene.add(fly);
  const chairMat = new THREE.MeshLambertMaterial({ color: "#1a1a1a" }), red = new THREE.MeshLambertMaterial({ color: "#c41a1a" });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, .5, 2.4), chairMat); seat.position.y = 0;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, .4), chairMat); back.position.set(0, 1.6, -1.1);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(.5, 3.22, .42), red); stripe.position.copy(back.position);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.6, 2.6, 10), new THREE.MeshBasicMaterial({ color: "#ffb020" }));
  flame.rotation.x = Math.PI; flame.position.y = -1.8;
  const fl = new THREE.PointLight("#ff9a20", 30, 14); fl.position.y = -2;
  for (const m of [seat, back, stripe]) m.castShadow = true;
  fly.add(seat, back, stripe, flame, fl);
  // сам Саня: из двухмерного кресла-героя нет, поэтому лицо + свитшот
  const sp = await svgSprite(`<path d="M-16,10 L-18,-30 Q0,-40 18,-30 L16,10 Z" fill="#2b49c9" stroke="#15236a" stroke-width="2"/>
      <path d="M14,-22 L32,-40" stroke="#2b49c9" stroke-width="8" stroke-linecap="round"/>
      <text x="26" y="-40" font-size="16">🍜</text>
      <image href="${S.FACE}" x="-21" y="-88" width="42" height="55"/>`, "-40 -90 80 110", 320, 440, 8, .1);
  sp.position.y = .1; fly.add(sp);
  const lab = regLabel(textSprite("САНЯ-БАТРАЙДЕР", { size: 2.1 }), 2); lab.position.y = 8.6; fly.add(lab);
  const bub = textSprite("ЗА ДЕТЕЙ ВИЛЬНЮСА!", { size: 2.2, color: "#111", bg: "#ffffff" }); bub.position.y = 11.2; fly.add(bub); regLabel(bub, 2);
  addClick(sp, { title: "Саня-Батрайдер", face: S.FACE,
    text: [">вместо летучей мыши — кресло из компьютерного клуба", ">реактивная тяга: доширак + энергетик",
      ">боевой клич: «ЗА ДЕТЕЙ ВИЛЬНЮСА!»", ">залетает в пятерых", ">вылетает в таверну", "", "Кресло, кстати, не оплачено."] });
  // тень на земле
  const sh = new THREE.Mesh(new THREE.CircleGeometry(2, 20), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .3, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; scene.add(sh);
  anims.push((t) => {
    const a = t * .17;
    const x = Math.cos(a) * 40 - 8, z = Math.sin(a * 2) * 10 - 10;
    fly.position.set(x, 16 + Math.sin(t * 1.3) * 1.2, z);
    fly.rotation.y = -a;
    flame.scale.set(1, 1 + Math.random() * .5, 1);
    sh.position.set(x, groundY(x * 10 + 800, z * 10 + 500) + .1, z);
    bub.userData.off = (t % 7) >= 4.5;
  });
}

// ---------- курьер: фонтан → туалет ----------
{
  const cour = iconSprite("📦", { size: 2.2, bg: "#7a5a3a", ring: "#000" }); scene.add(cour);
  cour.userData.tip = "Курьер Сани. Возит свёртки только в одну сторону."; clickables.push(cour);
  const trail = bez([175, 855], [212, 791], [263, 737], [330, 690], 40);
  anims.push((t) => { const k = Math.min(1, ((t % 8) / 8) / .85); const [mx, my] = polyAt(trail, k); cour.position.set(W2(mx), groundY(mx, my) + 3 + Math.sin(t * 8) * .3, Z2(my)); });
}

// ---------- облака, светлячки, искры ----------
function softTex(color) {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, color); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
{
  const ct = softTex("rgba(255,255,255,.9)");
  for (let i = 0; i < 9; i++) {
    const cl = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, opacity: .22, depthWrite: false }));
    const s = 18 + Math.random() * 16; cl.scale.set(s * 1.8, s, 1); scene.add(cl);
    const ox = Math.random() * 220, z = -50 + Math.random() * 100, y = 42 + Math.random() * 8;
    anims.push((t) => { cl.position.set(((ox + t * 2.2) % 220) - 110, y, z); });
  }
  function points(n, color, size, area, rise) {
    const geo = new THREE.BufferGeometry(), arr = new Float32Array(n * 3), base = [];
    for (let i = 0; i < n; i++) { const [x, y, z] = area(); base.push([x, y, z, Math.random() * 6]); }
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({ color, size, map: softTex("rgba(255,255,255,1)"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat); scene.add(pts);
    anims.push((t) => {
      base.forEach(([x, y, z, ph], i) => {
        const k = rise ? ((t * .4 + ph) % 1) : 0;
        arr[i * 3] = x + Math.sin(t * .7 + ph) * .8; arr[i * 3 + 1] = y + (rise ? k * rise : Math.sin(t + ph) * .6); arr[i * 3 + 2] = z + Math.cos(t * .6 + ph) * .8;
      });
      geo.attributes.position.needsUpdate = true;
      mat.opacity = rise ? .9 : .6 + .4 * Math.sin(t * 3);
    });
  }
  points(140, "#e8ff8a", 1.1, () => { let mx, my; do { mx = 160 + Math.random() * 1000; my = 420 + Math.random() * 460; } while (isDire(mx, my)); return [W2(mx), heightAt(mx, my) + 2 + Math.random() * 3, Z2(my)]; });
  points(80, "#ffb347", .9, () => { const mx = 1330 + Math.random() * 200, my = 120 + Math.random() * 200; return [W2(mx), heightAt(mx, my) + .5, Z2(my)]; }, 8);
  const lava = new THREE.PointLight("#ff6a20", 60, 40); lava.position.set(W2(1420), 6, Z2(240)); scene.add(lava);
  anims.push((t) => { lava.intensity = 50 + Math.sin(t * 4) * 15; });
}

// ---------- HUD: подсказка, кнопки ----------
const tipEl = document.getElementById("map-tip");
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let down = null;
function pick(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(clickables, true);
  for (const h of hits) {
    let o = h.object; while (o && !o.userData.hit && !o.userData.tip) o = o.parent;
    if (o) return o;
  }
  return null;
}
const el3 = renderer.domElement;
el3.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; controls.autoRotate = false; clearTimeout(resumeT); });
let resumeT;
el3.addEventListener("pointerup", (e) => {
  resumeT = setTimeout(() => (controls.autoRotate = autoOn), 6000);
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const o = pick(e);
  if (o && o.userData.hit && window.openMeme) window.openMeme(o.userData.hit);
});
el3.addEventListener("pointermove", (e) => {
  if (e.buttons) { tipEl.hidden = true; return; }
  const o = pick(e);
  el3.style.cursor = o ? "pointer" : "grab";
  if (o) {
    tipEl.textContent = o.userData.hit ? `${o.userData.hit.title} — нажми` : o.userData.tip;
    tipEl.style.left = e.clientX + 14 + "px"; tipEl.style.top = e.clientY + 14 + "px"; tipEl.hidden = false;
  } else tipEl.hidden = true;
});
let autoOn = true;
const zoomTo = (k) => { const v = camera.position.clone().sub(controls.target); const L = Math.min(190, Math.max(45, v.length() * k)); camera.position.copy(controls.target).add(v.setLength(L)); };
document.getElementById("zin").onclick = () => zoomTo(.8);
document.getElementById("zout").onclick = () => zoomTo(1.25);
document.getElementById("zrot").onclick = (e) => { autoOn = !autoOn; controls.autoRotate = autoOn; e.currentTarget.classList.toggle("off", !autoOn); };
document.getElementById("map-hud").hidden = false;

// ---------- расчистка подписей ----------
const _v = new THREE.Vector3();
function declutter() {
  const k = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  const items = [];
  for (const sp of LABELS) {
    if (!sp.parent || !sp.parent.visible || sp.userData.off) { sp.userData.want = 0; continue; }
    sp.getWorldPosition(_v);
    const dist = _v.distanceTo(camera.position);
    _v.project(camera);
    if (_v.z > 1 || Math.abs(_v.x) > 1.2 || Math.abs(_v.y) > 1.2) { sp.userData.want = 0; continue; }
    const w = sp.scale.x / dist * k, h = sp.scale.y / dist * k;
    const cx = (_v.x + 1) / 2 * innerWidth, cy = (1 - _v.y) / 2 * innerHeight;
    items.push({ sp, r: [cx - w / 2 - 4, cy - h / 2 - 3, cx + w / 2 + 4, cy + h / 2 + 3], d: dist });
  }
  items.sort((a, b) => b.sp.userData.prio - a.sp.userData.prio || a.d - b.d);
  const placed = [];
  for (const it of items) {
    const [a, b, c, d] = it.r;
    const hit = placed.some(([e, f, g, h]) => a < g && c > e && b < h && d > f);
    it.sp.userData.want = hit ? 0 : 1;
    if (!hit) placed.push(it.r);
  }
  for (const sp of LABELS) {
    const want = sp.userData.want ?? 1;
    sp.userData.vis += (want - sp.userData.vis) * .18;
    sp.material.opacity = sp.userData.vis;
    sp.visible = sp.userData.vis > .02;
  }
}

// ---------- цикл ----------
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
const clock = new THREE.Clock();
let visible = true;
document.addEventListener("visibilitychange", () => (visible = !document.hidden));
renderer.setAnimationLoop(() => {
  if (!visible) return;
  const t = clock.getElapsedTime();
  waterTex.offset.set(t * .01, -t * .006);
  for (const f of anims) f(t);
  controls.update();
  declutter();
  renderer.render(scene, camera);
});
window.__map3dReady = true;
