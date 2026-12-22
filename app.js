'use strict';

const $ = id => document.getElementById(id);
const {dist} = Geom;

const UNITS = {mm: 1, cm: 10, m: 1000, 'µm': 0.001, in: 25.4, ft: 304.8};
const SIZES = {card: [85.6, 53.98], a4: [297, 210], letter: [279.4, 215.9]};
// 0 = any number
const NEED = {length: 2, offset: 3, angle: 3, path: 0, circle: 0, line: 2, rect: 4};
const PIXELS = Geom.flat(1);
// assumed click error, px per axis
const CLICK = 0.7;

const TOOLS = [
  ['scale', 'R', 'M2.5 13.5 13.5 2.5l4 4-11 11zM5.5 10.5l1.8 1.8M8.2 7.8l2.6 2.6M11 5l1.8 1.8'],
  ['select', '1', 'M5 3v13l3.4-3.2 2.3 4.7 2-1-2.3-4.6H15z'],
  ['length', '2', 'M4 16 16 4M4 16l1-4.5M4 16l4.5-1M16 4l-1 4.5M16 4l-4.5 1'],
  ['path', '3', 'm3 15.5 4.5-8 4.5 5L17 4'],
  ['offset', '4', 'M2.5 16.5h15M9 3.5v13M6.8 6 9 3.5 11.2 6M9 13h3.5v3.5'],
  ['angle', '5', 'M17 16.5H3L12.5 3.5M10 16.5a7 7 0 0 0-2.9-5.7'],
  ['circle', '6', 'M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M10 10l4.6-4.6M8.5 10h3M10 8.5v3'],
  ['snap', 'S', 'M5 3.5v6.5a5 5 0 0 0 10 0V3.5h-3V10a2 2 0 0 1-4 0V3.5zM5 7h3M12 7h3'],
];

const stage = $('stage'), canvas = $('view'), ctx = canvas.getContext('2d');
const loupe = $('loupe'), lens = loupe.getContext('2d');
const probe = document.createElement('canvas').getContext('2d', {willReadFrequently: true});

const prefs = {lang: /^zh/i.test(navigator.language) ? 'zh' : 'en', theme: '', unit: 'mm', snap: true, size: 'card', w: 100, h: 50};
try { Object.assign(prefs, JSON.parse(localStorage.getItem('picruler'))); } catch { }
if (!UNITS[prefs.unit]) prefs.unit = 'mm';
if (!TEXT[prefs.lang]) prefs.lang = 'en';
function remember(change) {
  Object.assign(prefs, change);
  try { localStorage.setItem('picruler', JSON.stringify(prefs)); } catch { }
}

const touchy = matchMedia('(pointer: coarse)').matches;
const t = (key, vars) => (TEXT[prefs.lang][key] || key).replace(/\{(\w+)\}/g, (_, k) => ({Click: touchy ? 'Tap' : 'Click', click: touchy ? 'tap' : 'click', ...vars})[k]);

const blank = () => ({items: [], seq: 0, mode: 'line', line: null, rect: null});
let doc = blank(), pic = null, past = [], future = [];
let tool = 'select', draft = null, sel = null, grip = -1, cursor = null;
let view = {k: 1, x: 0, y: 0}, fitted = true, showGrid = false;
let scene = {plates: [], shapes: []};

const find = (id, d = doc) => d.items.find(i => i.id === id);
const refItem = d => d.mode === 'line' && d.line ? find(d.line.id, d) : null;
const asking = () => { const it = refItem(doc); return it && !doc.line.mm ? it : null; };
const pointsOf = id => id === 'rect' ? doc.rect && doc.rect.pts : (find(id) || {}).pts;

function measure(it, pts, pl) {
  const q = pts.map(pl.toPlane);
  if (it.type === 'length' || it.type === 'path') return Geom.pathLength(q);
  if (it.type === 'offset') return Geom.offset(...q);
  if (it.type === 'angle') return Geom.angle(...q);
  const c = Geom.fitCircle(q);
  return c ? c.r * (it.dia ? 2 : 1) : NaN;
}

function calibration(d) {
  if (d.mode === 'rect') return d.rect && {pts: d.rect.pts, make: p => Geom.rectPlane(p, d.rect.w, d.rect.h)};
  const it = refItem(d);
  if (!it || !d.line.mm) return null;
  return {pts: it.pts, make: p => { const v = measure(it, p, PIXELS); return v > 0 ? Geom.flat(d.line.mm / v) : null; }};
}

function plane(d) {
  const c = calibration(d);
  return c && c.make(c.pts);
}

const flatten = pts => pts.flatMap(p => [p.x, p.y]);
const pairs = v => Array.from({length: v.length / 2}, (_, i) => ({x: v[2 * i], y: v[2 * i + 1]}));

function reading(it, d = doc) {
  const cal = calibration(d), pl = cal && cal.make(cal.pts);
  const kind = it.type === 'angle' ? 'deg' : pl ? 'len' : 'px';
  if (pl && it === refItem(d)) return {v: d.line.mm, u: 0, kind};
  const n = it.pts.length * 2;
  const f = c => {
    const at = pl ? cal.make(pairs(c.slice(n))) : PIXELS;
    return at ? measure(it, pairs(c.slice(0, n)), at) : NaN;
  };
  return {v: measure(it, it.pts, pl || PIXELS), u: Geom.spread(f, flatten(it.pts).concat(pl ? flatten(cal.pts) : []), CLICK), kind};
}

function format(r) {
  const unit = r.kind === 'len' ? prefs.unit : r.kind === 'deg' ? '°' : 'px';
  if (!isFinite(r.v)) return {n: '?', unit: '', err: ''};
  const k = r.kind === 'len' ? UNITS[prefs.unit] : 1, v = r.v / k, u = r.u / k;
  if (!u) return {n: String(+v.toPrecision(5)), unit, err: ''};
  const p = Math.floor(Math.log10(u)), digits = r.kind === 'px' ? 1 : Math.min(5, Math.max(0, (u / 10 ** p < 3 ? 1 : 0) - p));
  return {n: v.toFixed(digits), unit, err: isFinite(u) ? '±' + u.toFixed(digits) : ''};
}

function label(it, d, short) {
  const f = format(reading(it, d));
  return (it.type === 'circle' ? it.dia ? 'Ø ' : 'R ' : '') + f.n + (f.unit === '°' ? '°' : short && f.unit !== 'px' ? '' : ' ' + f.unit);
}

const nameOf = it => it.name || t(it.key || it.type);

function toMm(text) {
  const m = text.trim().replace(',', '.').match(/^(\d*\.?\d+)\s*(mm|cm|m|µm|um|in|ft|"|')?$/i);
  if (!m) return 0;
  const u = (m[2] || prefs.unit).toLowerCase();
  return m[1] * UNITS[{'"': 'in', "'": 'ft', um: 'µm'}[u] || u];
}
const fromMm = mm => String(+(mm / UNITS[prefs.unit]).toPrecision(5));

const snapshot = () => ({doc: JSON.stringify(doc), pic});
function save(state = snapshot()) {
  past.push(state);
  if (past.length > 100) past.shift();
  future = [];
}
function change(f) { notice = null; save(); f(); refresh(); }

function restore(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  const s = from.pop(), other = s.pic !== pic;
  doc = JSON.parse(s.doc); pic = s.pic; draft = null;
  if (sel !== 'rect' && !find(sel)) { sel = null; grip = -1; }
  if (other) fit();
  refresh();
}
function undo() {
  if (!draft) return restore(past, future);
  draft.pts.pop();
  if (!draft.pts.length) draft = null;
  refresh();
}
const redo = () => restore(future, past);

const toScreen = p => ({x: p.x * view.k + view.x, y: p.y * view.k + view.y});
const toImage = p => ({x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k});
const dpr = () => Math.min(3, window.devicePixelRatio || 1);

function fit() {
  if (!pic) return;
  const w = stage.clientWidth, h = stage.clientHeight, m = w < 600 ? 8 : 16;
  const k = Math.min((w - 2 * m) / pic.w, (h - 2 * m) / pic.h);
  view = {k, x: (w - pic.w * k) / 2, y: (h - pic.h * k) / 2};
  fitted = true;
  redraw();
}

function zoomAt(at, f) {
  const k = Math.min(40, Math.max(0.02, view.k * f));
  f = k / view.k;
  view = {k, x: at.x - (at.x - view.x) * f, y: at.y - (at.y - view.y) * f};
  fitted = false;
  redraw();
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight, r = dpr();
  canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
  if (fitted) fit(); else redraw();
}

function patch(from, x, y, w, h, scale = 1) {
  const W = Math.round(w * scale), H = Math.round(h * scale), c = probe.canvas;
  if (c.width < W || c.height < H) { c.width = Math.max(c.width, W); c.height = Math.max(c.height, H); }
  probe.drawImage(from.src, x, y, w, h, 0, 0, W, H);
  return {px: probe.getImageData(0, 0, W, H).data, w: W, h: H};
}

function snapEdge(p, reach, from = pic) {
  const x = Math.max(0, Math.floor(p.x - reach) - 4), y = Math.max(0, Math.floor(p.y - reach) - 4);
  const w = Math.min(from.w, Math.ceil(p.x + reach) + 4) - x, h = Math.min(from.h, Math.ceil(p.y + reach) + 4) - y;
  if (w < 6 || h < 6) return null;
  const a = patch(from, x, y, w, h), q = Geom.nearestEdge(Geom.contrast(a.px), a.w, a.h, p.x - x, p.y - y, reach);
  return q && {x: q.x + x, y: q.y + y};
}

function snap(p, free) {
  if (!prefs.snap || free) return p;
  for (const it of doc.items) for (const q of it.pts)
    if (dist(q, p) * view.k < 6 && !(sel === it.id && act && act.kind === 'point')) return {x: q.x, y: q.y};
  return snapEdge(p, Math.min(24, Math.max(3, 9 / view.k))) || p;
}

function fitCorners(pts, reach, from = pic) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), m = reach + 6;
  const x = Math.max(0, Math.floor(Math.min(...xs) - m)), y = Math.max(0, Math.floor(Math.min(...ys) - m));
  const w = Math.min(from.w, Math.ceil(Math.max(...xs) + m)) - x, h = Math.min(from.h, Math.ceil(Math.max(...ys) + m)) - y;
  if (w < 24 || h < 24) return null;
  const s = Math.min(1, Math.sqrt(6e6 / (w * h))), a = patch(from, x, y, w, h, s);
  const kx = a.w / w, ky = a.h / h;
  const q = Geom.fitQuad(a.px, a.w, a.h, pts.map(p => ({x: (p.x - x) * kx, y: (p.y - y) * ky})), reach * s);
  return q && q.map(p => ({x: p.x / kx + x, y: p.y / ky + y}));
}

const RED = '#ff5238', BLUE = '#37a0ff', INK = '#14181a';
const DIN = 'Bahnschrift, "DIN Alternate", Barlow, Roboto, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
const real = p => isFinite(p.x) && isFinite(p.y);

function stroke(g, s, pts, color, w, dash = []) {
  const line = new Path2D();
  let pen = false;
  for (const p of pts) {
    if (!real(p)) { pen = false; continue; }
    if (pen) line.lineTo(p.x, p.y); else line.moveTo(p.x, p.y);
    pen = true;
  }
  g.lineJoin = 'round'; g.lineCap = 'butt';
  g.setLineDash(dash.map(v => v * s));
  g.strokeStyle = 'rgba(8,12,14,.5)'; g.lineWidth = (w + 1.6) * s; g.stroke(line);
  g.strokeStyle = color; g.lineWidth = w * s; g.stroke(line);
  g.setLineDash([]);
}

function arrow(g, s, tip, from, color) {
  const L = dist(tip, from);
  if (!(L > 0)) return;
  const x = (tip.x - from.x) / L, y = (tip.y - from.y) / L, a = Math.min(11 * s, L * 0.45), b = a * 0.28;
  g.beginPath();
  g.moveTo(tip.x, tip.y); g.lineTo(tip.x - x * a - y * b, tip.y - y * a + x * b); g.lineTo(tip.x - x * a + y * b, tip.y - y * a - x * b);
  g.closePath();
  g.strokeStyle = 'rgba(8,12,14,.5)'; g.lineWidth = 1.6 * s; g.stroke();
  g.fillStyle = color; g.fill();
}

function ring(g, s, p, color, full) {
  g.beginPath(); g.arc(p.x, p.y, 5.5 * s, 0, 7);
  if (full) { g.fillStyle = color; g.fill(); }
  g.strokeStyle = 'rgba(8,12,14,.6)'; g.lineWidth = 3.4 * s; g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 1.5 * s; g.stroke();
}

function plate(g, s, c, no, text, o) {
  g.font = `600 ${13 * s}px ${DIN}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const h = 20 * s, a = no ? Math.max(18 * s, g.measureText(no).width + 9 * s) : 0, b = g.measureText(text).width + 13 * s;
  const w = a + b, x = c.x - w / 2, y = c.y - h / 2;
  g.beginPath(); g.roundRect(x - 1.5 * s, y - 1.5 * s, w + 3 * s, h + 3 * s, 3.5 * s);
  g.fillStyle = o.on ? o.color : 'rgba(8,12,14,.55)'; g.fill();
  g.beginPath(); g.roundRect(x, y, w, h, 2.5 * s); g.fillStyle = o.fill || '#fff'; g.fill();
  if (no) {
    g.beginPath(); g.roundRect(x, y, a, h, [2.5 * s, 0, 0, 2.5 * s]); g.fillStyle = o.on ? '#d63a20' : INK; g.fill();
    g.fillStyle = '#fff'; g.fillText(no, x + a / 2, y + h / 2 + 0.7 * s);
  }
  g.fillStyle = o.fill ? '#fff' : INK; g.fillText(text, x + a + b / 2, y + h / 2 + 0.7 * s);
  return {x, y, w, h};
}

const mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});

function figure(it, pts, pl, map, s) {
  const q = pts.map(pl.toPlane), p = pts.map(map), to = v => map(pl.toImage(v));
  const f = {main: [], thin: [], arrows: [], label: null, cross: null};
  const both = (a, b) => { f.main.push([a, b]); f.arrows.push([a, b], [b, a]); f.label = {at: mid(a, b), a, b}; };

  if (it.type === 'length') {
    if (p[1]) both(p[0], p[1]);
  } else if (it.type === 'path') {
    if (!p[1]) return f;
    const n = p.length;
    f.main.push(p); f.arrows.push([p[0], p[1]], [p[n - 1], p[n - 2]]);
    let i = 1;
    for (let j = 2; j < n; j++) if (dist(p[j - 1], p[j]) > dist(p[i - 1], p[i])) i = j;
    f.label = {at: mid(p[i - 1], p[i]), a: p[i - 1], b: p[i]};
  } else if (it.type === 'offset') {
    if (p[1]) f.thin.push([p[0], p[1]]);
    if (!p[2]) return f;
    const h = Geom.foot(q[0], q[1], q[2]), top = to(h), far = dist(h, q[2]), L = dist(q[0], q[1]);
    f.thin.push([dist(h, q[0]) < dist(h, q[1]) ? p[0] : p[1], top]);
    both(top, p[2]);
    const m = 9 * s * far / dist(top, p[2]), ex = (q[1].x - q[0].x) / L * m, ey = (q[1].y - q[0].y) / L * m;
    const nx = (q[2].x - h.x) / far * m, ny = (q[2].y - h.y) / far * m;
    f.thin.push([{x: h.x + ex, y: h.y + ey}, {x: h.x + ex + nx, y: h.y + ey + ny}, {x: h.x + nx, y: h.y + ny}].map(to));
  } else if (it.type === 'angle') {
    if (p[1]) f.thin.push([p[0], p[1]]);
    if (!p[2]) return f;
    f.thin.push([p[1], p[2]]);
    const leg = i => dist(q[i], q[1]), px = i => dist(p[i], p[1]);
    const r = Math.min(46 * s, px(0) * 0.6, px(2) * 0.6) * Math.min(leg(0) / px(0), leg(2) / px(2));
    const a = Math.atan2(q[0].y - q[1].y, q[0].x - q[1].x);
    let d = Math.atan2(q[2].y - q[1].y, q[2].x - q[1].x) - a;
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    const at = u => to({x: q[1].x + r * Math.cos(a + d * u), y: q[1].y + r * Math.sin(a + d * u)});
    const arc = Array.from({length: 33}, (_, i) => at(i / 32)), m = arc[16], out = dist(m, p[1]);
    f.main.push(arc); f.arrows.push([arc[0], arc[4]], [arc[32], arc[28]]);
    f.label = {at: {x: m.x + (m.x - p[1].x) / out * 24 * s, y: m.y + (m.y - p[1].y) / out * 18 * s}};
  } else {
    const c = Geom.fitCircle(q);
    if (!c) { f.thin.push(p); return f; }
    const at = (a, r = c.r) => to({x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a)});
    f.main.push(Array.from({length: 121}, (_, i) => at(i * Math.PI / 60)));
    const m = q[q.length >> 1], a = it.dia ? -0.6 : Math.atan2(m.y - c.y, m.x - c.x);
    const from = it.dia ? at(a, -c.r) : at(a, 0);
    f.main.push([from, at(a)]); f.arrows.push([at(a), from]);
    if (it.dia) f.arrows.push([from, at(a)]);
    f.label = {at: mid(from, at(a)), a: from, b: at(a)};
    f.cross = at(0, 0);
  }
  return f;
}

function drawGrid(g, d, pl, map, s) {
  const it = refItem(d), o = it ? pl.toPlane(it.pts[0]) : {x: 0, y: 0}, e = it ? pl.toPlane(it.pts[1]) : {x: 1, y: 0};
  const L = dist(o, e), ux = (e.x - o.x) / L, uy = (e.y - o.y) / L;
  const size = d.mode === 'rect' ? Math.max(d.rect.w, d.rect.h) : L;
  const at = (u, v) => map(pl.toImage({x: o.x + u * ux - v * uy, y: o.y + u * uy + v * ux}));
  const px = dist(at(0, 0), at(size, 0)) / size, gap = 14 * s;
  let step = 10 ** Math.ceil(Math.log10(gap / px));
  if (step / 5 * px > gap) step /= 5; else if (step / 2 * px > gap) step /= 2;
  const n = 90, a = map({x: 0, y: 0}), b = map({x: pic.w, y: pic.h});
  g.save();
  g.beginPath(); g.rect(a.x, a.y, b.x - a.x, b.y - a.y); g.clip();
  g.lineWidth = s;
  for (let i = -n; i <= n; i++) {
    g.strokeStyle = i % 10 ? 'rgba(130,200,255,.38)' : 'rgba(150,212,255,.85)';
    for (const f of [w => at(i * step, w * step), w => at(w * step, i * step)]) {
      g.beginPath();
      let pen = false;
      for (let w = -n; w <= n; w += 6) {
        const p = f(w), ok = real(p) && Math.abs(p.x) < 2e4 && Math.abs(p.y) < 2e4;
        if (ok) { if (pen) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }
        pen = ok;
      }
      g.stroke();
    }
  }
  g.restore();
}

function paint(g, d, map, s, o = {}) {
  const pl = plane(d), base = pl || PIXELS, ref = refItem(d), plates = [], shapes = [];
  if (o.grid && pl) drawGrid(g, d, pl, map, s);

  if (d.mode === 'rect' && d.rect) {
    const p = d.rect.pts.map(map), on = o.live && (sel === 'rect' || tool === 'scale');
    stroke(g, s, p.concat(p[0], p[1]), BLUE, on ? 2 : 1.6);
    if (!o.bare) {
      if (on) p.forEach((q, i) => ring(g, s, q, BLUE, sel === 'rect' && grip === i));
      plates.push([mid(p[0], p[1]), '', fromMm(d.rect.w) + ' ' + prefs.unit, {fill: '#0a63bd', id: 'rect'}],
        [mid(p[1], p[2]), '', fromMm(d.rect.h) + ' ' + prefs.unit, {fill: '#0a63bd', id: 'rect'}]);
    }
    shapes.push({id: 'rect', lines: [p.concat(p[0])]});
  }

  let no = 0;
  const one = (it, pts, live) => {
    const isRef = it === ref || it.type === 'line', on = o.live && (live || sel === it.id), color = isRef ? BLUE : RED;
    const f = figure(isRef && it.type === 'line' ? {type: 'length'} : it, pts, base, map, s);
    for (const l of f.thin) stroke(g, s, l, color, 1.1, [5, 3]);
    for (const l of f.main) stroke(g, s, l, color, on ? 2.2 : 1.6);
    for (const [a, b] of f.arrows) arrow(g, s, a, b, color);
    if (f.cross) { const {x, y} = f.cross, r = 5 * s; stroke(g, s, [{x: x - r, y}, {x: x + r, y}], color, 1.2); stroke(g, s, [{x, y: y - r}, {x, y: y + r}], color, 1.2); }
    if (on && !o.bare) pts.forEach((p, i) => ring(g, s, map(p), color, !live && grip === i));
    else if (it.type === 'circle' || it.type === 'path') pts.forEach(p => { const q = map(p); g.fillStyle = '#fff'; g.beginPath(); g.arc(q.x, q.y, 1.9 * s, 0, 7); g.fill(); });
    shapes.push({id: it.id, lines: f.main.concat(f.thin)});
    if (!f.label || o.bare || !real(f.label.at)) return;
    const waiting = isRef && !(d.line && d.line.mm);
    const text = it.type === 'line' || waiting ? '?' : label(live && it.type === 'circle' ? {...it, pts, dia: wide(pts, base)} : {...it, pts}, d, o.short);
    plates.push([f.label, isRef ? '' : String(live ? no + 1 : no), isRef && !waiting ? label(it, d) : text, {on, color, fill: isRef ? '#0a63bd' : '', id: it.id}]);
  };
  for (const it of d.items) { if (it !== ref) no++; one(it, it.pts); }
  if (o.live && draft) {
    const pts = cursor && !(NEED[draft.type] && draft.pts.length >= NEED[draft.type]) ? draft.pts.concat(cursor) : draft.pts;
    if (draft.type === 'rect') { const p = pts.map(map); stroke(g, s, p.length > 3 ? p.concat(p[0]) : p, BLUE, 1.6); p.forEach(q => ring(g, s, q, BLUE)); }
    else one(draft, pts, true);
  }

  const boxes = [], zoom = g.getTransform().a, W = g.canvas.width / zoom, H = g.canvas.height / zoom;
  g.font = `600 ${13 * s}px ${DIN}`;
  for (const [l, n, text, k] of plates) {
    const c = l.at || l, w = g.measureText(text).width + (n ? 31 : 13) * s, seen = c.x > 0 && c.y > 0 && c.x < W && c.y < H;
    const keep = p => seen ? {x: Math.max(w / 2 + 3 * s, Math.min(W - w / 2 - 3 * s, p.x)), y: Math.max(13 * s, Math.min(H - 13 * s, p.y))} : p;
    const clear = p => boxes.every(b => Math.abs(p.x - b.x - b.w / 2) > (w + b.w) / 2 + 3 * s || Math.abs(p.y - b.y - b.h / 2) > 23 * s);
    let spots;
    if (l.a) {
      const L = dist(l.a, l.b), ux = (l.b.x - l.a.x) / L, uy = (l.b.y - l.a.y) / L;
      const room = Math.min(w / Math.abs(ux || 1e-9), 20 * s / Math.abs(uy || 1e-9)) + 26 * s;
      spots = [0, .12, -.12, .24, -.24, .34, -.34].filter(t => L >= room && Math.abs(t) * L <= (L - room) / 2 + 1).map(t => ({x: c.x + ux * L * t, y: c.y + uy * L * t}));
      const off = (Math.abs(uy) * w / 2 + Math.abs(ux) * 10 * s + 9 * s) * (ux > 0 || (ux === 0 && uy < 0) ? 1 : -1);
      for (const far of [1, 1.8, 2.6]) for (const side of [far, -far]) spots.push({x: c.x + uy * side * off, y: c.y - ux * side * off});
    } else spots = [0, -24, 24, -48, 48].map(d => ({x: c.x, y: c.y + d * s}));
    spots = spots.map(keep);
    boxes.push({id: k.id, ...plate(g, s, spots.find(clear) || spots[0], n, text, k)});
  }
  return {plates: boxes, shapes};
}

function wide(pts, pl) {
  const q = pts.map(pl.toPlane), c = Geom.fitCircle(q);
  return !!c && Geom.arcSpan(q, c) > 3.6;
}

let queued = false;
function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
}

function draw() {
  const r = dpr();
  ctx.setTransform(r, 0, 0, r, 0, 0);
  ctx.clearRect(0, 0, stage.clientWidth, stage.clientHeight);
  if (!pic) { loupe.hidden = true; return; }
  ctx.imageSmoothingEnabled = view.k < 4;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(pic.src, view.x, view.y, pic.w * view.k, pic.h * view.k);
  scene = paint(ctx, doc, toScreen, 1, {live: true, grid: showGrid, short: stage.clientWidth < 520});
  $('pct').textContent = Math.round(view.k * 100) + '%';
  drawLoupe();
}

function drawLoupe() {
  const drawing = tool !== 'select' && !asking(), dragging = act && act.kind === 'point';
  const p = dragging ? pointsOf(act.h.id)[act.h.i] : cursor;
  const at = p && toScreen(p), W = stage.clientWidth, size = W < 600 ? 128 : 156;
  loupe.hidden = !p || !(dragging || drawing) || (act && (act.kind === 'pan' || act.kind === 'pinch'))
    || p.x < -20 || p.y < -20 || p.x > pic.w + 20 || p.y > pic.h + 20;
  if (loupe.hidden) return;
  const r = dpr(), z = Math.min(16, Math.max(2, view.k * 6)), c = size / 2;
  if (loupe.width !== size * r) { loupe.width = loupe.height = size * r; loupe.style.width = loupe.style.height = size + 'px'; }
  loupe.style.left = (at.x > W - size - 60 && at.y < size + 90 ? 14 : W - size - 14) + 'px';
  lens.setTransform(r, 0, 0, r, 0, 0);
  lens.save();
  lens.beginPath(); lens.arc(c, c, c, 0, 7); lens.clip();
  lens.fillStyle = '#0c0f10'; lens.fillRect(0, 0, size, size);
  lens.imageSmoothingEnabled = z < 4;
  lens.drawImage(pic.src, c - p.x * z, c - p.y * z, pic.w * z, pic.h * z);
  paint(lens, doc, q => ({x: (q.x - p.x) * z + c, y: (q.y - p.y) * z + c}), 0.9, {bare: true});
  lens.strokeStyle = '#fff'; lens.lineWidth = 3; lens.globalAlpha = .55;
  for (let pass = 0; pass < 2; pass++) {
    lens.beginPath();
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { lens.moveTo(c + x * 7, c + y * 7); lens.lineTo(c + x * c, c + y * c); }
    lens.stroke();
    lens.strokeStyle = '#111'; lens.lineWidth = 1; lens.globalAlpha = .9;
  }
  lens.restore();
}

function setTool(id) {
  if (id === tool && draft) return;
  tool = id; draft = null;
  if (id !== 'select' && id !== 'scale') { sel = null; grip = -1; }
  refresh();
}

function place(p, slack = 3) {
  const type = tool === 'scale' ? doc.mode === 'rect' ? 'rect' : 'line' : tool;
  if (!draft) draft = {type, pts: []};
  notice = null;
  const last = draft.pts[draft.pts.length - 1];
  if (last && dist(last, p) * view.k < slack) { if (!NEED[type]) finish(); return; }
  draft.pts.push({x: p.x, y: p.y});
  if (draft.pts.length === NEED[type]) finish(); else refresh();
}

function finish() {
  const {type, pts} = draft;
  if (pts.length < (NEED[type] || (type === 'circle' ? 3 : 2))) return;
  draft = null;
  if (type === 'rect') return setCorners(pts);
  const pl = plane(doc) || PIXELS;
  if (type === 'circle' && !Geom.fitCircle(pts.map(pl.toPlane))) return say('badCircle', true);
  change(() => {
    const it = {id: ++doc.seq, type: type === 'line' ? 'length' : type, pts};
    if (type === 'circle') it.dia = wide(pts, pl);
    if (type === 'line') {
      const old = doc.line && find(doc.line.id);
      if (old && old.key === 'scale') doc.items = doc.items.filter(i => i !== old);
      it.key = 'scale'; doc.line = {id: it.id, mm: 0};
    }
    doc.items.push(it); sel = it.id; grip = -1;
  });
}

function setCorners(pts) {
  const q = Geom.orderCorners(pts);
  if (!Geom.convex(q)) return say('badQuad', true);
  const better = prefs.snap && fitCorners(q, Math.min(40, Math.max(6, 12 / view.k)));
  const [w, h] = SIZES[prefs.size] || [prefs.w, prefs.h];
  const turn = Math.log(Geom.rectPose(better || q, pic.w, pic.h).ratio) * Math.log(w / h) < 0;
  const set = p => change(() => { doc.rect = {pts: turn ? [...p.slice(1), p[0]] : p, w, h}; sel = 'rect'; grip = -1; });
  set(q);
  if (better) set(better);
  setTool('length');
  if (better) say('fitted');
}

function setKnown(text) {
  const mm = toMm(text);
  if (!(mm > 0)) return false;
  change(() => { doc.line.mm = mm; });
  if (tool === 'scale') setTool('length');
  return true;
}

function remove(id) {
  if (!id) return;
  change(() => {
    if (id === 'rect') doc.rect = null;
    doc.items = doc.items.filter(i => i.id !== id);
    if (doc.line && doc.line.id === id) doc.line = null;
    if (sel === id) { sel = null; grip = -1; }
  });
}

let nudged = {};
function nudge(dx, dy) {
  const pts = pointsOf(sel);
  if (!pts) return;
  // a run of key presses is one undo step
  if (nudged.sel !== sel || nudged.grip !== grip || nudged.at !== past.length || Date.now() - nudged.time > 1000) save();
  nudged = {sel, grip, at: past.length, time: Date.now()};
  for (const p of grip >= 0 ? [pts[grip]] : pts) { p.x += dx; p.y += dy; }
  refresh();
}

const fingers = new Map();
let act = null;

function hit(at, r, only) {
  let best = null, near = r;
  let points = [...doc.items];
  if (doc.mode === 'rect' && doc.rect) points.push({id: 'rect', pts: doc.rect.pts});
  if (only) points = points.filter(it => it.id === sel);
  for (const it of points) it.pts.forEach((p, i) => {
    const d = dist(toScreen(p), at) - (it.id === sel ? 3 : 0);
    if (d < near) { near = d; best = {id: it.id, i}; }
  });
  return best;
}
function hitShape(at, r) {
  for (const b of scene.plates) if (at.x > b.x - 2 && at.x < b.x + b.w + 2 && at.y > b.y - 2 && at.y < b.y + b.h + 2) return b.id;
  let best = null;
  for (const {id, lines} of scene.shapes) for (const l of lines) for (let i = 1; i < l.length; i++) {
    const f = Geom.foot(l[i - 1], l[i], at), L = dist(l[i - 1], l[i]);
    if (dist(f, l[i - 1]) > L || dist(f, l[i]) > L) continue;
    if (dist(f, at) < r) { r = dist(f, at); best = id; }
  }
  return best;
}

canvas.addEventListener('pointerdown', e => {
  if (!pic) return;
  // touch sends a late mousedown that would take focus from the length box
  e.preventDefault();
  if (document.activeElement !== document.body) document.activeElement.blur();
  canvas.setPointerCapture(e.pointerId);
  const at = {x: e.offsetX, y: e.offsetY}, touch = e.pointerType === 'touch';
  fingers.set(e.pointerId, at);
  if (fingers.size > 1) {
    if (act && act.kind === 'point') drop();
    const [a, b] = fingers.values();
    act = {kind: 'pinch', d: dist(a, b), c: mid(a, b)};
    cursor = null; redraw();
    return;
  }
  const h = draft || e.button ? null : hit(at, touch ? 24 : 10, touch && tool !== 'select');
  act = {kind: 'press', at, h, touch, button: e.button, view: {...view}};
  if (h) {
    const p = toScreen(pointsOf(h.id)[h.i]);
    act.gap = {x: p.x - at.x, y: p.y - at.y};
  } else if (touch && tool !== 'select' && !asking()) act.kind = 'aim';
  if (act.kind === 'aim') { cursor = snap(toImage(at), e.altKey); redraw(); }
});

canvas.addEventListener('pointermove', e => {
  if (!pic) return;
  const at = {x: e.offsetX, y: e.offsetY};
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, at);
  if (act && act.kind === 'pinch') {
    if (fingers.size < 2) return;
    const [a, b] = fingers.values(), d = dist(a, b), c = mid(a, b);
    view.x += c.x - act.c.x; view.y += c.y - act.c.y;
    zoomAt(c, d / act.d);
    act.d = d; act.c = c;
    return;
  }
  if (act && act.kind === 'press' && dist(at, act.at) > (act.touch ? 8 : 4)) {
    act.kind = act.h ? 'point' : 'pan';
    if (act.h) { act.before = snapshot(); sel = act.h.id; grip = act.h.i; }
  }
  if (act && act.kind === 'pan') {
    view = {k: view.k, x: act.view.x + at.x - act.at.x, y: act.view.y + at.y - act.at.y};
    fitted = false; canvas.style.cursor = 'grabbing';
    return redraw();
  }
  if (act && act.kind === 'point') {
    const p = snap(toImage({x: at.x + act.gap.x, y: at.y + act.gap.y}), e.altKey);
    Object.assign(pointsOf(sel)[grip], {x: p.x, y: p.y});
    return refresh();
  }
  const h = !draft && hit(at, 10);
  cursor = tool === 'select' ? toImage(at) : h ? {...pointsOf(h.id)[h.i]} : snap(toImage(at), e.altKey);
  canvas.style.cursor = h ? 'move' : tool === 'select' ? hitShape(at, 7) ? 'pointer' : 'grab' : 'crosshair';
  redraw();
});

function drop() {
  if (act.before.doc !== JSON.stringify(doc)) save(act.before);
}

function lift(e, cancelled) {
  fingers.delete(e.pointerId);
  const a = act;
  if (!a) return;
  if (a.kind === 'pinch') { if (!fingers.size) act = null; return; }
  if (a.kind === 'point') { drop(); act = null; cursor = null; return refresh(); }
  act = null;
  if (cancelled || a.kind === 'pan') return redraw();
  const at = {x: e.offsetX, y: e.offsetY};
  if (a.button === 2) { draft = null; return refresh(); }
  if (asking()) return $('ask').focus();
  if (tool === 'select') {
    sel = a.h ? a.h.id : hitShape(at, a.touch ? 14 : 7); grip = a.h ? a.h.i : -1;
    return refresh();
  }
  const p = a.h && !a.touch ? pointsOf(a.h.id)[a.h.i] : a.kind === 'aim' ? cursor : snap(toImage(at), e.altKey);
  if (a.touch) cursor = null;
  place(p, a.touch ? 14 : 3);
}
canvas.addEventListener('pointerup', e => lift(e));
canvas.addEventListener('pointercancel', e => lift(e, true));
canvas.addEventListener('pointerleave', () => { if (!act) { cursor = null; redraw(); } });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  if (!pic) return;
  e.preventDefault();
  zoomAt({x: e.offsetX, y: e.offsetY}, Math.exp(-e.deltaY * (e.deltaMode ? 16 : 1) * (e.ctrlKey ? 0.01 : 0.0012)));
}, {passive: false});

document.addEventListener('keydown', e => {
  if (e.target.matches('input, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  const cmd = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  if (cmd && key === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (cmd && key === 'y') { e.preventDefault(); return redo(); }
  if (cmd || e.altKey || !pic) return;
  const step = e.shiftKey ? 0.25 : 1;
  const run = {
    escape: () => { if (draft) draft = null; else { sel = null; grip = -1; } refresh(); },
    enter: draft && (() => finish()),
    backspace: () => draft ? undo() : remove(sel),
    delete: () => remove(sel),
    arrowleft: sel && (() => nudge(-step, 0)), arrowright: sel && (() => nudge(step, 0)),
    arrowup: sel && (() => nudge(0, -step)), arrowdown: sel && (() => nudge(0, step)),
    f: fit, g: () => $('grid').click(), '+': () => $('in').click(), '=': () => $('in').click(), '-': () => $('out').click(),
  }[key];
  const pick = TOOLS.find(d => d[1].toLowerCase() === key);
  if (run) run(); else if (pick) $('tool-' + pick[0]).click(); else return;
  e.preventDefault();
});

function show(next, d) {
  const old = pic;
  if (pic) { save(); past = past.filter(s => s.pic === old); }
  pic = next; doc = d || blank(); sel = null; grip = -1; draft = null; cursor = null; showGrid = false; notice = null;
  document.body.classList.toggle('idle', !pic);
  resize(); fit(); refresh();
}

let opening = 0;

function openFile(file) {
  if (!file) return;
  const turn = ++opening, url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    if (turn !== opening) return;
    if (!img.naturalWidth) return say('badFile', true);
    show({src: img, w: img.naturalWidth, h: img.naturalHeight, name: file.name.replace(/\.\w+$/, '') || 'photo'});
    setTool('scale');
  };
  img.onerror = () => { URL.revokeObjectURL(url); say('badFile', true); };
  img.src = url;
}

function sampleDoc(kind, cam, tidy = p => p) {
  const d = blank(), to = p => Sample.project(cam, p);
  const add = (type, pts, key, more) => d.items.push({id: ++d.seq, type, pts, key, ...more});
  add('length', Sample.rule(0, 200).map(to), 'sampleRuler');
  d.line = {id: 1, mm: 200};
  for (const f of Sample.FEATURES) add(f.type, f.pts.map(to).map((p, i) => f.type === 'angle' && i === 1 ? p : tidy(p)), f.key, f.dia && {dia: true});
  d.rect = {pts: Sample.card.map(to), w: Sample.CARD.w, h: Sample.CARD.h};
  d.mode = kind === 'angle' ? 'rect' : 'line';
  return d;
}

const samples = {};

function sample(kind) {
  return samples[kind] = samples[kind] || (async () => {
    const {canvas: c, cam} = await Sample.draw(Sample.VIEWS[kind], 1600, 1200, true);
    const p = {src: await createImageBitmap(c), w: c.width, h: c.height, name: 'sample'};
    const near = q => ({x: Math.round(q.x), y: Math.round(q.y)});
    const d = sampleDoc(kind, cam, q => snapEdge(near(q), 5, p) || near(q));
    d.items[0].pts = d.items[0].pts.map(near);
    d.rect.pts = fitCorners(d.rect.pts.map(near), 8, p) || d.rect.pts;
    return {pic: p, doc: JSON.stringify(d)};
  })();
}

async function openSample(kind) {
  const turn = ++opening;
  say('loading');
  const s = await sample(kind);
  if (turn !== opening) return;
  show({...s.pic}, JSON.parse(s.doc));
  setTool('select');
}

let notice = null, timer = 0, tipKey = '';
function say(key, bad, vars) {
  notice = {key, bad, vars};
  clearTimeout(timer);
  timer = setTimeout(() => { notice = null; refresh(); }, bad ? 5000 : 3000);
  refresh();
}

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function sizeOptions(select) {
  select.replaceChildren(...[...Object.keys(SIZES), 'custom'].map(k => el('option', {value: k, textContent: SIZES[k] ? `${t(k)}, ${fromMm(SIZES[k][0])} x ${fromMm(SIZES[k][1])} ${prefs.unit}` : t(k)})));
  select.value = prefs.size;
}

function pickSize(size) {
  remember({size});
  if (!doc.rect) return refresh();
  const [w, h] = SIZES[size] || [prefs.w, prefs.h];
  change(() => { doc.rect.w = w; doc.rect.h = h; });
}

function renderTip() {
  const tip = $('tip'), ask = pic && asking(), rect = tool === 'scale' && doc.mode === 'rect';
  if (ask) notice = null;
  const key = [notice && notice.key, ask && ask.id, tool, draft && draft.pts.length, prefs.lang, prefs.unit, prefs.size, doc.mode, !pic].join();
  if (key === tipKey) return;
  tipKey = key;
  tip.className = 'tip' + (notice && notice.bad ? ' bad' : ask ? ' ask' : '');
  tip.replaceChildren();
  if (notice) return tip.append(t(notice.key, notice.vars));
  if (!pic) return;
  if (ask) {
    const input = el('input', {type: 'text', inputMode: 'decimal', autocomplete: 'off', id: 'ask'});
    const form = el('form', {onsubmit: e => {
      e.preventDefault();
      if (!setKnown(input.value)) { input.setAttribute('aria-invalid', 'true'); warn.textContent = t('badNumber'); input.focus(); }
    }}, el('label', {htmlFor: 'ask', textContent: t(ask.type !== 'circle' ? 'known' : ask.dia ? 'knownD' : 'knownR')}), input, prefs.unit, el('button', {className: 'primary', textContent: t('set')}));
    const warn = el('span', {className: 'warn'});
    form.append(warn);
    tip.append(form);
    input.focus({preventScroll: true});
    return;
  }
  const cap = tool[0].toUpperCase() + tool.slice(1);
  tip.append(t(rect ? 'hintRect' : tool === 'scale' ? 'hintLine' : 'hint' + cap) + (touchy && !draft && !rect && tool !== 'select' ? ' ' + t('hintTouch') : ''));
  if (rect) {
    const select = el('select', {onchange: () => pickSize(select.value)});
    select.setAttribute('aria-label', t('rectangle'));
    sizeOptions(select);
    tip.append(select);
    if (draft) tip.append(t('ofFour', {n: draft.pts.length}));
  }
  if (!draft) return;
  if (!NEED[draft.type] && draft.pts.length >= (draft.type === 'circle' ? 3 : 2)) tip.append(el('button', {className: 'primary', textContent: t('done'), onclick: finish}));
  tip.append(el('button', {textContent: t('cancel'), onclick: () => { draft = null; refresh(); }}));
}

function note() {
  if (doc.mode === 'line') return [t(!refItem(doc) ? 'noteNone' : doc.line.mm ? 'noteLine' : 'noteType')];
  if (!doc.rect) return [t('noteRectNone')];
  const {pts, w, h} = doc.rect, pose = Geom.rectPose(pts, pic.w, pic.h);
  if (!plane(doc)) return [t('badQuad'), true];
  if (Math.abs(Math.log(pose.ratio * h / w)) > 0.28) return [t('noteShape', {w: fromMm(w), h: fromMm(h)}), true];
  const known = Object.keys(SIZES).find(k => SIZES[k].includes(w) && SIZES[k].includes(h)), name = t(known || 'rectName');
  return [t(pose.tilt < 6 ? 'noteFlat' : 'noteRect', {tilt: Math.round(pose.tilt), name: prefs.lang === 'en' ? name.toLowerCase().replace('a4', 'A4') : name})];
}

function renderSide() {
  const line = doc.mode === 'line', ref = refItem(doc);
  $('modeLine').setAttribute('aria-pressed', line);
  $('modeRect').setAttribute('aria-pressed', !line);
  $('lineForm').hidden = !line; $('rectForm').hidden = line;
  document.querySelectorAll('.side .u').forEach(u => { u.textContent = prefs.unit; });
  const known = $('known');
  $('knownName').textContent = t(ref && ref.type === 'circle' ? ref.dia ? 'knownD' : 'knownR' : 'known');
  known.disabled = !ref;
  if (document.activeElement !== known) known.value = ref && doc.line.mm ? fromMm(doc.line.mm) : '';
  $('drawLine').textContent = t(ref ? 'redraw' : 'drawLine');
  $('mark').textContent = t(doc.rect ? 'remark' : 'mark');
  $('fitq').disabled = $('swap').disabled = !doc.rect;
  sizeOptions($('size'));
  $('custom').hidden = prefs.size !== 'custom';
  for (const [id, k] of [['cw', 'w'], ['ch', 'h']]) if (document.activeElement !== $(id)) $(id).value = fromMm(prefs[k]);
  const [text, bad] = pic ? note() : [''];
  $('note').textContent = text;
  $('note').classList.toggle('bad', !!bad);

  let no = 0;
  $('list').replaceChildren(...doc.items.map(it => {
    const isRef = it === ref, f = isRef && !doc.line.mm ? {n: '?', unit: '', err: ''} : format(reading(it));
    const name = el('input', {value: nameOf(it), spellcheck: false, onchange: () => change(() => { it.name = name.value.trim(); })});
    name.setAttribute('aria-label', t('name'));
    const row = el('li', {className: 'row' + (isRef ? ' ref' : '') + (sel === it.id ? ' on' : ''), onclick: e => { if (sel !== it.id && !e.target.closest('button')) { sel = it.id; grip = -1; refresh(); } }},
      el('span', {className: 'no', textContent: isRef ? '=' : ++no, title: isRef ? t('isScale') : ''}), name,
      el('span', {className: 'val'}, (it.type === 'circle' ? it.dia ? 'Ø ' : 'R ' : '') + f.n, el('small', {textContent: f.unit === '°' ? '°' : ' ' + f.unit})),
      el('span', {className: 'err', textContent: f.err}));
    if (sel === it.id) {
      const more = el('div', {className: 'more'}), add = (key, f) => more.append(el('button', {textContent: t(key), onclick: f}));
      if (!isRef && it.type !== 'angle') add('useAsScale', () => change(() => { doc.mode = 'line'; doc.line = {id: it.id, mm: 0}; }));
      if (it.type === 'circle') add(it.dia ? 'showR' : 'showD', () => change(() => { it.dia = !it.dia; if (isRef) doc.line.mm *= it.dia ? 2 : 0.5; }));
      add('remove', () => remove(it.id));
      row.append(more);
    }
    return row;
  }));
  if (!doc.items.length) $('list').append(el('li', {className: 'none', textContent: t('empty')}));
  $('clear').disabled = !doc.items.some(i => i !== ref);
  $('copy').disabled = !doc.items.length;
  $('gripScale').textContent = !plane(doc) ? t('noScale') : line ? `${fromMm(doc.line.mm)} ${prefs.unit}` : `${fromMm(doc.rect.w)} x ${fromMm(doc.rect.h)} ${prefs.unit}`;
  $('gripCount').textContent = t('count', {n: doc.items.length - (ref ? 1 : 0)});
}

function refresh() {
  document.body.classList.toggle('idle', !pic);
  document.body.classList.toggle('history', past.length + future.length > 0);
  $('undo').disabled = !past.length && !draft;
  $('redo').disabled = !future.length || !!draft;
  for (const [id] of TOOLS) $('tool-' + id).setAttribute('aria-pressed', id === 'snap' ? prefs.snap : id === tool);
  $('grid').setAttribute('aria-pressed', showGrid);
  $('grid').disabled = !plane(doc);
  renderTip();
  renderSide();
  redraw();
}

function setLanguage() {
  document.documentElement.lang = prefs.lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('title');
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  if (touchy) $('drop').textContent = t('stays');
  for (const [id, key] of [['home', 'home'], ['undo', 'undo'], ['redo', 'redo'], ['theme', 'theme'], ['lang', 'langName'], ['in', 'zoomIn'], ['out', 'zoomOut'], ['cw', 'width'], ['ch', 'height'], ['size', 'rectangle']]) {
    $(id).setAttribute('aria-label', t(key)); $(id).title = t(key);
  }
  $('tools').setAttribute('aria-label', t('tools'));
  for (const [id, key] of TOOLS) { const b = $('tool-' + id); b.lastChild.textContent = t(id); b.title = `${t(id)} (${key})`; }
  tipKey = '';
  refresh();
}

function setTheme() {
  if (prefs.theme) document.documentElement.dataset.theme = prefs.theme;
}

for (const [id, , d] of TOOLS) {
  const b = el('button', {id: 'tool-' + id, className: id === 'scale' ? 'cal-tool' : id === 'snap' ? 'toggle' : ''});
  b.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg><span></span>`;
  b.onclick = () => {
    if (id !== 'snap') return setTool(id);
    remember({snap: !prefs.snap});
    say(prefs.snap ? 'snapOn' : 'snapOff');
  };
  if (id === 'snap') $('tools').append(el('span', {className: 'sep'}));
  $('tools').append(b);
  if (id === 'scale') $('tools').append(el('span', {className: 'sep'}));
}
$('unit').append(...Object.keys(UNITS).map(u => el('option', {textContent: u})));
$('unit').value = prefs.unit;

$('home').onclick = () => { if (pic) show(null); };
$('open').onclick = $('pick').onclick = () => $('file').click();
$('file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
$('undo').onclick = undo;
$('redo').onclick = redo;
$('lang').onclick = () => { remember({lang: prefs.lang === 'zh' ? 'en' : 'zh'}); setLanguage(); };
$('theme').onclick = () => {
  const dark = prefs.theme ? prefs.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  remember({theme: dark ? 'light' : 'dark'}); setTheme();
};
$('fit').onclick = fit;
$('in').onclick = () => zoomAt({x: stage.clientWidth / 2, y: stage.clientHeight / 2}, 1.4);
$('out').onclick = () => zoomAt({x: stage.clientWidth / 2, y: stage.clientHeight / 2}, 1 / 1.4);
$('grid').onclick = () => { showGrid = !showGrid && !!plane(doc); refresh(); };
$('grip').onclick = () => { const open = $('side').classList.toggle('open'); $('grip').setAttribute('aria-expanded', open); };

$('unit').onchange = e => { remember({unit: e.target.value}); refresh(); };
$('modeLine').onclick = () => { if (doc.mode !== 'line') change(() => { doc.mode = 'line'; draft = null; if (!doc.line) tool = 'scale'; }); };
$('modeRect').onclick = () => { if (doc.mode !== 'rect') change(() => { doc.mode = 'rect'; draft = null; if (!doc.rect) tool = 'scale'; }); };
$('drawLine').onclick = $('mark').onclick = () => { draft = null; tool = 'scale'; refresh(); };
$('known').onchange = e => { if (!setKnown(e.target.value)) say('badNumber', true); };
$('known').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('size').onchange = e => pickSize(e.target.value);
for (const [id, k] of [['cw', 'w'], ['ch', 'h']]) $(id).onchange = e => {
  const mm = toMm(e.target.value);
  if (!(mm > 0)) { e.target.value = fromMm(prefs[k]); return say('badNumber', true); }
  remember({[k]: mm});
  if (doc.rect) change(() => { doc.rect.w = prefs.w; doc.rect.h = prefs.h; }); else refresh();
};
$('swap').onclick = () => change(() => { const p = doc.rect.pts; doc.rect.pts = [...p.slice(1), p[0]]; });
$('fitq').onclick = () => {
  const q = fitCorners(doc.rect.pts, Math.min(40, Math.max(6, 12 / view.k)));
  if (!q) return say('badFit', true);
  change(() => { doc.rect.pts = q; });
  say('fitted');
};
$('clear').onclick = () => change(() => { const ref = refItem(doc); doc.items = doc.items.filter(i => i === ref); sel = null; grip = -1; });

function table() {
  const rows = doc.items.map(it => {
    const f = format(reading(it));
    return [nameOf(it), f.n, f.err.slice(1), f.unit];
  });
  return [[t('name'), t('value'), t('error'), t('units')], ...rows].map(r => r.join('\t')).join('\n');
}
$('copy').onclick = () => navigator.clipboard.writeText(table()).then(() => say('copied', false, {n: doc.items.length}), () => say('copyFail', true));

function annotated() {
  const k = Math.min(1, 4096 / Math.max(pic.w, pic.h)), c = document.createElement('canvas');
  c.width = Math.round(pic.w * k); c.height = Math.round(pic.h * k);
  const g = c.getContext('2d');
  g.drawImage(pic.src, 0, 0, c.width, c.height);
  paint(g, doc, p => ({x: p.x * k, y: p.y * k}), Math.max(1, Math.max(c.width, c.height) / 1100));
  return c;
}
$('save').onclick = () => annotated().toBlob(b => {
  const a = el('a', {href: URL.createObjectURL(b), download: pic.name + '-measured.png'});
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
});

const hasFile = e => [...e.dataTransfer.types].includes('Files');
addEventListener('dragover', e => { if (hasFile(e)) { e.preventDefault(); $('veil').hidden = false; } });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('veil').hidden = true; });
addEventListener('drop', e => { if (hasFile(e)) { e.preventDefault(); $('veil').hidden = true; openFile(e.dataTransfer.files[0]); } });
addEventListener('paste', e => {
  const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
  if (f) openFile(f);
});

setTheme();
setLanguage();
new ResizeObserver(resize).observe(stage);
document.fonts.ready.then(redraw);

(async () => {
  for (const b of document.querySelectorAll('.try')) b.onclick = () => openSample(b.dataset.sample);
  const small = [...document.querySelectorAll('.try canvas')];
  for (const c of small) {
    const {canvas} = await Sample.draw(Sample.VIEWS[c.parentNode.dataset.sample], c.width, c.height, true);
    c.getContext('2d').drawImage(canvas, 0, 0);
  }
  for (const c of small) {
    const s = await sample(c.parentNode.dataset.sample), d = JSON.parse(s.doc), k = c.width / s.pic.w;
    d.items = d.items.filter(i => !/Height|Corner/.test(i.key));
    paint(c.getContext('2d'), d, p => ({x: p.x * k, y: p.y * k}), 1.6);
  }
})();
