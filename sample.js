// everything in mm
const Sample = (() => {
'use strict';

// 22 gauge sheet, and an ID-1 card
const T = 0.76;

const RAD = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

function pose(x, y, deg, ox, oy) {
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
  return {
    out: (lx, ly) => ({x: x + (lx - ox) * c - (ly - oy) * s, y: y + (lx - ox) * s + (ly - oy) * c}),
    x: (X, Y) => (X - x) * c + (Y - y) * s + ox,
    y: (X, Y) => (Y - y) * c - (X - x) * s + oy,
  };
}

const SLOPE = 48 / Math.tan(60 * RAD);
const OUTLINE = [[0, 0, 8], [40, 0, 8], [40 + SLOPE, 48, 0], [120, 48, 8], [120, 80, 8], [0, 80, 8]];
const HOLES = [[18, 18, 5], [102, 64, 5], [28, 52, 13]];
const SLOT = [62, 82, 64, 4];

const corners = OUTLINE.map(([x, y, r], i) => {
  const [px, py] = OUTLINE[(i + 5) % 6], [nx, ny] = OUTLINE[(i + 1) % 6];
  const a = Math.hypot(px - x, py - y), b = Math.hypot(nx - x, ny - y);
  const ux = (px - x) / a, uy = (py - y) / a, vx = (nx - x) / b, vy = (ny - y) / b;
  const half = Math.acos(ux * vx + uy * vy) / 2, cut = r / Math.tan(half);
  const mx = ux + vx, my = uy + vy, m = Math.hypot(mx, my), d = r / Math.sin(half);
  return {r, x: x + mx / m * d, y: y + my / m * d, ix: x + ux * cut, iy: y + uy * cut, ox: x + vx * cut, oy: y + vy * cut};
});
const sides = OUTLINE.map(([bx, by], i) => {
  const [ax, ay] = OUTLINE[(i + 5) % 6], p = corners[(i + 5) % 6], q = corners[i];
  const ex = q.ix - p.ox, ey = q.iy - p.oy;
  return {ax, ay, by, lean: by === ay ? 0 : (bx - ax) / (by - ay), x: p.ox, y: p.oy, ex, ey, l2: ex * ex + ey * ey};
});
const arcs = corners.filter(c => c.r);

function bracket(x, y) {
  let d2 = 1e9, inside = false;
  for (let i = 0; i < 6; i++) {
    const s = sides[i];
    if ((s.ay > y) !== (s.by > y) && x < s.lean * (y - s.ay) + s.ax) inside = !inside;
    const px = x - s.x, py = y - s.y;
    let t = (px * s.ex + py * s.ey) / s.l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - t * s.ex, dy = py - t * s.ey, q = dx * dx + dy * dy;
    if (q < d2) d2 = q;
  }
  let d = Math.sqrt(d2);
  for (let i = 0; i < arcs.length; i++) {
    const c = arcs[i], dx = x - c.x, dy = y - c.y;
    if ((c.ix - c.x) * dy - (c.iy - c.y) * dx < 0 || dx * (c.oy - c.y) - dy * (c.ox - c.x) < 0) continue;
    const e = Math.sqrt(dx * dx + dy * dy) - c.r;
    if (e > 0) inside = false;
    if (Math.abs(e) < d) d = Math.abs(e);
  }
  if (inside) d = -d;
  for (let i = 0; i < 3; i++) {
    const h = HOLES[i], dx = x - h[0], dy = y - h[1], e = h[2] - Math.sqrt(dx * dx + dy * dy);
    if (e > d) d = e;
  }
  const dx = x - clamp(x, SLOT[0], SLOT[1]), dy = y - SLOT[2];
  return Math.max(d, SLOT[3] - Math.sqrt(dx * dx + dy * dy));
}

function box(x, y, w, h, r) {
  const qx = Math.abs(x - w / 2) - w / 2 + r, qy = Math.abs(y - h / 2) - h / 2 + r;
  return (qx > 0 && qy > 0 ? Math.sqrt(qx * qx + qy * qy) : Math.max(qx, qy)) - r;
}

const CARD = {w: 85.6, h: 53.98, r: 3.18};
const RULE = {from: -7, to: 300, w: 26};

const at = {
  bracket: pose(-52, -30, -3, 60, 40),
  card: pose(71, -36, 5, CARD.w / 2, CARD.h / 2),
  rule: pose(-107, 36, -1.4, 0, 0),
};

const PX = 9;
function print(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * PX); c.height = Math.ceil(h * PX);
  const g = c.getContext('2d', {willReadFrequently: true});
  g.scale(PX, PX);
  draw(g);
  return {w: c.width, h: c.height, px: g.getImageData(0, 0, c.width, c.height).data};
}

function printCard(g) {
  g.fillStyle = '#1d4a5f'; g.fillRect(0, 0, CARD.w, CARD.h);
  g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 0.22;
  for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(CARD.w + 6, CARD.h + 8, 14 + i * 2.6, 0, 7); g.stroke(); }
  g.fillStyle = '#c9b27a'; g.beginPath(); g.roundRect(8, 17.5, 12, 9.5, 1.4); g.fill();
  g.strokeStyle = 'rgba(40,30,0,.5)'; g.lineWidth = 0.25;
  g.beginPath(); g.moveTo(8, 22.2); g.lineTo(20, 22.2); g.moveTo(12, 17.5); g.lineTo(12, 27); g.moveTo(16, 17.5); g.lineTo(16, 27); g.stroke();
  g.fillStyle = '#eef3f4';
  g.font = '600 5px Bahnschrift, "DIN Alternate", Arial, sans-serif'; g.fillText('SAMPLE CARD', 8, 11);
  g.font = '4px Bahnschrift, "DIN Alternate", Arial, sans-serif';
  g.fillText('85.60 x 53.98 mm', 8, 40); g.fillText('ISO/IEC 7810 ID-1', 8, 46);
}

function printRule(g) {
  g.fillStyle = '#c9ccce'; g.fillRect(0, 0, RULE.to - RULE.from, RULE.w);
  g.translate(-RULE.from, 0);
  g.fillStyle = '#17191b';
  for (let i = 0; i < 296; i++) {
    const len = i % 10 === 0 ? 9 : i % 5 === 0 ? 7 : 5;
    g.fillRect(i - 0.09, 0, 0.18, len);
  }
  g.font = '4.2px Bahnschrift, "DIN Alternate", Arial, sans-serif'; g.textAlign = 'center';
  for (let i = 0; i < 296; i += 10) g.fillText(i, i, 13.6);
  g.font = '3px Bahnschrift, "DIN Alternate", Arial, sans-serif'; g.textAlign = 'left'; g.fillText('mm', 1, 21.5);
}

let faces = null;

const N = 256, rnd = new Float32Array(N * N);
{ let s = 7; for (let i = 0; i < rnd.length; i++) { s = Math.imul(s, 48271) % 2147483647; rnd[i] = Math.abs(s) / 2147483647; } }
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = i & 255, b = (i + 1) & 255, c = (j & 255) << 8, d = ((j + 1) & 255) << 8;
  return (rnd[a + c] * (1 - u) + rnd[b + c] * u) * (1 - v) + (rnd[a + d] * (1 - u) + rnd[b + d] * u) * v;
}

const LX = -0.62, LY = -0.78, REACH = 1.05;
// typed array because shared plain variables get boxed, 3x slower
const rgb = new Float64Array(3);
const set = (r, g, b) => { rgb[0] = r; rgb[1] = g; rgb[2] = b; };
const dim = k => { rgb[0] *= k; rgb[1] *= k; rgb[2] *= k; };

function desk(x, y, mm) {
  const u = x * 0.996 + y * 0.087, v = y * 0.996 - x * 0.087;
  const bend = noise(u * 0.011 + 9, v * 0.028) * 14 + noise(u * 0.03, v * 0.09 + 40) * 3;
  const ring = 0.5 + 0.5 * Math.sin((v + bend) * 0.82);
  const a = clamp(2 - mm * 5.8, 0, 1), b = clamp(2 - mm * 3.7, 0, 1);
  const fibre = noise(u * 0.09, v * 2.1), fine = a ? 0.5 + a * (noise(u * 0.35 + 70, v * 5.3) - 0.5) : 0.5;
  const pore = b ? b * ease(0.7, 0.88, noise(u * 0.13 + 31, v * 3.4 + 11)) : 0;
  const t = 0.42 * ring + 0.38 * fibre + 0.2 * fine, k = 1 - 0.3 * pore - 0.03 * (1 - b);
  set((176 - 52 * t) * k, (132 - 46 * t) * k, (93 - 37 * t) * k);
}

function steel(x, y, lx, ly) {
  const brush = noise(lx * 0.06, ly * 6.5) * 0.6 + noise(lx * 0.2 + 50, ly * 13) * 0.4;
  const glow = Math.exp(-(((x * 0.75 + y * 0.66 + 62) / 46) ** 2));
  const k = 158 + 40 * glow + 22 * (brush - 0.5) + 8 * noise(x * 0.03 + 5, y * 0.03);
  set(k * 0.985, k, k * 1.02);
}

function face(f, x, y) {
  x = clamp(x * PX - 0.5, 0, f.w - 1.01); y = clamp(y * PX - 0.5, 0, f.h - 1.01);
  const i = x | 0, j = y | 0, u = x - i, v = y - j, o = (j * f.w + i) * 4, q = o + f.w * 4, p = f.px;
  const a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v;
  for (let k = 0; k < 3; k++) rgb[k] = p[o + k] * a + p[o + k + 4] * b + p[q + k] * c + p[q + k + 4] * d;
}

function depth(k, x, y) {
  if (k === 0) {
    const lx = at.bracket.x(x, y), ly = at.bracket.y(x, y);
    return lx < -6 || ly < -6 || lx > 126 || ly > 86 ? 6 : bracket(lx, ly);
  }
  return k === 1 ? box(at.card.x(x, y), at.card.y(x, y), CARD.w, CARD.h, CARD.r)
    : box(at.rule.x(x, y) - RULE.from, at.rule.y(x, y), RULE.to - RULE.from, RULE.w, 0.4);
}

function nearest(x, y) {
  const d = [0, 1, 2].map(k => depth(k, x, y)), e = Math.min(...d);
  return {e, k: d.indexOf(e)};
}

function facing(k, x, y) {
  const e = 0.05, gx = depth(k, x + e, y) - depth(k, x - e, y), gy = depth(k, x, y + e) - depth(k, x, y - e);
  const m = Math.hypot(gx, gy) || 1;
  return (gx * LX + gy * LY) / m;
}

function camera(view, w, h) {
  const a = view.tilt * RAD, b = view.turn * RAD, c = Math.cos(view.roll * RAD), s = Math.sin(view.roll * RAD);
  const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
  const right = [cb, -sb, 0], down = [ca * sb, ca * cb, -sa];
  const mix = (p, q, u, v) => p.map((t, i) => t * u + q[i] * v);
  return {
    w, h, F: view.focal * w,
    C: [view.x + view.dist * sa * sb, view.y + view.dist * sa * cb, T + view.dist * ca],
    r: mix(right, down, c, s), d: mix(down, right, c, -s), f: [-sa * sb, -sa * cb, -ca],
  };
}

function project(cam, p) {
  const v = [p.x - cam.C[0], p.y - cam.C[1], T - cam.C[2]];
  const by = q => v[0] * q[0] + v[1] * q[1] + v[2] * q[2], z = by(cam.f);
  return {x: cam.w / 2 + cam.F * by(cam.r) / z, y: cam.h / 2 + cam.F * by(cam.d) / z};
}

const PARTS = ['bracket', 'card', 'rule'];
const HALO = 3.2;

function trace(cam, u, v, k, zone) {
  const C = cam.C, r = cam.r, d = cam.d, f = cam.f, a = (u - cam.w / 2) / cam.F, b = (v - cam.h / 2) / cam.F;
  const dx = f[0] + a * r[0] + b * d[0], dy = f[1] + a * r[1] + b * d[1], dz = f[2] + a * r[2] + b * d[2];
  const s = (T - C[2]) / dz, x = C[0] + s * dx, y = C[1] + s * dy, mm = s * (dx * dx + dy * dy + dz * dz) / (-dz * cam.F);
  const gx = x - T * dx / dz, gy = y - T * dy / dz;
  if (zone > 0) { desk(gx, gy, mm); return 99; }
  const e = zone < 0 ? -9 : depth(k, x, y);
  if (e < 0) {
    const p = at[PARTS[k]], lx = p.x(x, y), ly = p.y(x, y);
    if (k === 0) steel(x, y, lx, ly);
    else if (k === 1) face(faces.card, lx, ly);
    else { face(faces.rule, lx - RULE.from, ly); dim(0.97 + 0.06 * noise(lx * 0.05, ly * 9) + 0.05 * Math.exp(-(((x - 30) / 60) ** 2))); }
    if (e > -0.32) dim(1 + 0.34 * (1 + e / 0.32) * facing(k, x, y));
    return e / mm;
  }
  const lean = T * Math.sqrt(dx * dx + dy * dy) / -dz;
  if (e < lean) {
    const n = 1 + Math.ceil(lean / 0.12);
    for (let i = 1; i <= n; i++) {
      const wx = x + (gx - x) * i / n, wy = y + (gy - y) * i / n;
      if (depth(k, wx, wy) >= 0) continue;
      const g = k === 1 ? 1.12 + 0.24 * facing(k, wx, wy) : 0.62 + 0.3 * facing(k, wx, wy);
      set(150 * g, 153 * g, 156 * g);
      return 0;
    }
  }
  desk(gx, gy, mm);
  const halo = 1 - clamp(depth(k, gx, gy) / HALO, 0, 1);
  dim((1 - 0.5 * ease(0.55, -0.55, depth(k, gx + LX * REACH, gy + LY * REACH))) * (1 - 0.32 * halo * halo * halo));
  return e / mm;
}

const speck = (x, y) => { let s = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263); s = Math.imul(s ^ (s >>> 13), 1274126177); return ((s ^ (s >>> 16)) >>> 0) / 4294967296; };

const TILE = 8;
function tile(cam, img, x0, y0) {
  const w = cam.w, h = cam.h, px = img.data, x1 = Math.min(w, x0 + TILE), y1 = Math.min(h, y0 + TILE);
  const a = (x0 + TILE / 2 - w / 2) / cam.F, b = (y0 + TILE / 2 - h / 2) / cam.F;
  const q = cam.f.map((t, i) => t + a * cam.r[i] + b * cam.d[i]), s = (T - cam.C[2]) / q[2];
  const {e, k} = nearest(cam.C[0] + s * q[0], cam.C[1] + s * q[1]);
  const reach = TILE * 0.8 * s * (q[0] ** 2 + q[1] ** 2 + q[2] ** 2) / (-q[2] * cam.F);
  const zone = e > reach + HALO + T * Math.hypot(q[0], q[1]) / -q[2] ? 1 : e < -reach - 0.32 ? -1 : 0;

  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const n = Math.abs(trace(cam, x + 0.5, y + 0.5, k, zone)) < 1.3 ? 4 : zone < 1 && k > 0 ? 2 : 1;
    let r = rgb[0], g = rgb[1], b = rgb[2];
    if (n > 1) {
      const wide = n > 2 ? 1.5 : 1, t = 1 / (n * n);
      r = g = b = 0;
      for (let i = 0; i < n * n; i++) {
        trace(cam, x + 0.5 + ((i % n + 0.5) / n - 0.5) * wide, y + 0.5 + (((i / n | 0) + 0.5) / n - 0.5) * wide, k, zone);
        r += rgb[0] * t; g += rgb[1] * t; b += rgb[2] * t;
      }
    }
    const u = x / w - 0.5, v = y / h - 0.5;
    const light = (1.09 - 0.16 * (u + v)) * (1 - 0.42 * (u * u + v * v)), grain = (speck(x, y) + speck(x + 7919, y) - 1) * 5;
    const o = (y * w + x) * 4;
    px[o] = r * light + grain; px[o + 1] = g * light + grain; px[o + 2] = b * light + grain; px[o + 3] = 255;
  }
}

const VIEWS = {
  above: {tilt: 0, turn: 0, roll: 0, focal: 1.05, dist: 262, x: -3, y: -12},
  angle: {tilt: 43, turn: 24, roll: -3, focal: 1.05, dist: 284, x: 3, y: -3},
};

async function draw(view, w, h, slices) {
  faces = faces || {card: print(CARD.w, CARD.h, printCard), rule: print(RULE.to - RULE.from, RULE.w, printRule)};
  const cam = camera(view, w, h), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently: true}), img = g.createImageData(w, h);
  let t = performance.now();
  for (let y = 0; y < h; y += TILE) {
    for (let x = 0; x < w; x += TILE) tile(cam, img, x, y);
    if (slices && performance.now() - t > 14) { await new Promise(r => setTimeout(r)); t = performance.now(); }
  }
  g.putImageData(img, 0, 0);
  return {canvas: c, cam};
}

const on = (part, pts) => pts.map(([x, y]) => at[part].out(x, y));
const ring = (x, y, r, from, to, n) => Array.from({length: n}, (_, i) => {
  const a = (from + (to - from) * i / (n - 1)) * RAD;
  return [x + r * Math.cos(a), y + r * Math.sin(a)];
});

const FEATURES = [
  {key: 'sampleWidth', type: 'length', want: 120, pts: on('bracket', [[0, 71], [120, 71]])},
  {key: 'sampleHeight', type: 'offset', want: 80, pts: on('bracket', [[24, 80], [104, 80], [9.5, 0]])},
  {key: 'sampleSlope', type: 'angle', want: 120, pts: on('bracket', [[108, 48], [40 + SLOPE, 48], [44.2, 4.2 / SLOPE * 48]])},
  {key: 'sampleBore', type: 'circle', dia: true, want: 26, pts: on('bracket', ring(28, 52, 13, 20, 335, 8))},
  {key: 'sampleCorner', type: 'circle', want: 8, pts: on('bracket', ring(112, 72, 8, 4, 86, 6))},
];

return {
  T, VIEWS, CARD, FEATURES, camera, project, draw, bracket,
  rule: (a, b) => on('rule', [[a, 5], [b, 5]]),
  card: on('card', [[0, 0], [CARD.w, 0], [CARD.w, CARD.h], [0, CARD.h]]),
};
})();
