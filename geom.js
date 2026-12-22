const Geom = (() => {
'use strict';

const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function pathLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  return s;
}

function foot(a, b, p) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  if (l2 < 1e-18) return {x: a.x, y: a.y};
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  return {x: a.x + t * dx, y: a.y + t * dy};
}

const offset = (a, b, p) => dist(foot(a, b, p), p);

function angle(a, v, b) {
  const ax = a.x - v.x, ay = a.y - v.y, bx = b.x - v.x, by = b.y - v.y;
  return Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by) * 180 / Math.PI;
}

// Taubin, plain least squares comes out too small on short arcs
function fitCircle(pts) {
  const n = pts.length;
  if (n < 3) return null;
  let mx = 0, my = 0;
  for (const p of pts) { mx += p.x / n; my += p.y / n; }
  let unit = 0;
  for (const p of pts) unit += Math.hypot(p.x - mx, p.y - my) / n;
  if (!(unit > 0)) return null;

  let xx = 0, yy = 0, xy = 0, xz = 0, yz = 0, zz = 0;
  for (const p of pts) {
    const x = (p.x - mx) / unit, y = (p.y - my) / unit, z = x * x + y * y;
    xx += x * x / n; yy += y * y / n; xy += x * y / n;
    xz += x * z / n; yz += y * z / n; zz += z * z / n;
  }
  const mz = xx + yy, cov = xx * yy - xy * xy;
  if (cov < 1e-9) return null;
  const a3 = 4 * mz, a2 = -3 * mz * mz - zz;
  const a1 = zz * mz + 4 * cov * mz - xz * xz - yz * yz - mz * mz * mz;
  const a0 = xz * xz * yy + yz * yz * xx - zz * cov - 2 * xz * yz * xy + mz * mz * cov;
  let r = 0, y = a0;
  for (let i = 0; i < 99; i++) {
    const next = r - y / (a1 + r * (2 * a2 + 3 * a3 * r));
    const v = a0 + next * (a1 + next * (a2 + next * a3));
    if (!isFinite(next) || next === r || Math.abs(v) >= Math.abs(y)) break;
    r = next; y = v;
  }
  const det = r * r - r * mz + cov;
  if (Math.abs(det) < 1e-12) return null;
  const cx = (xz * (yy - r) - yz * xy) / det / 2;
  const cy = (yz * (xx - r) - xz * xy) / det / 2;
  const c = {x: cx * unit + mx, y: cy * unit + my};
  const radius = Math.sqrt(cx * cx + cy * cy + mz) * unit;
  if (!(radius > 0) || !isFinite(radius)) return null;
  let e = 0;
  for (const p of pts) e += (dist(p, c) - radius) ** 2;
  return {x: c.x, y: c.y, r: radius, rms: Math.sqrt(e / n)};
}

function arcSpan(pts, c) {
  const a = pts.map(p => Math.atan2(p.y - c.y, p.x - c.x)).sort((p, q) => p - q);
  let gap = a[0] + 2 * Math.PI - a[a.length - 1];
  for (let i = 1; i < a.length; i++) gap = Math.max(gap, a[i] - a[i - 1]);
  return 2 * Math.PI - gap;
}

const flat = k => ({
  toPlane: p => ({x: p.x * k, y: p.y * k}),
  toImage: q => ({x: q.x / k, y: q.y / k}),
});

function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!det || !isFinite(det)) return null;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d]
    .map(v => v / det);
}

function project(m, x, y) {
  const w = m[6] * x + m[7] * y + m[8];
  // past the horizon
  if (!(w > 1e-9)) return {x: NaN, y: NaN};
  return {x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w};
}

function convex(q) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-6 * dist(a, b) * dist(b, c) || z * sign < 0) return false;
    sign = Math.sign(z);
  }
  return true;
}

// side 0-1 is w long, 1-2 is h
function rectPlane(q, w, h) {
  if (!(w > 0 && h > 0) || !convex(q)) return null;
  const [a, b, c, d] = q;
  const x1 = b.x - c.x, x2 = d.x - c.x, sx = a.x - b.x + c.x - d.x;
  const y1 = b.y - c.y, y2 = d.y - c.y, sy = a.y - b.y + c.y - d.y;
  const det = x1 * y2 - x2 * y1;
  const g = (sx * y2 - x2 * sy) / det, k = (x1 * sy - sx * y1) / det;
  const m = [
    (b.x - a.x + g * b.x) / w, (d.x - a.x + k * d.x) / h, a.x,
    (b.y - a.y + g * b.y) / w, (d.y - a.y + k * d.y) / h, a.y,
    g / w, k / h, 1,
  ];
  const inv = invert3(m);
  if (!inv) return null;
  return {
    toPlane: p => project(inv, p.x, p.y),
    toImage: p => project(m, p.x, p.y),
  };
}

function orderCorners(pts) {
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4, cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  const q = pts.slice().sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let first = 0;
  for (let i = 1; i < 4; i++) if (q[i].x + q[i].y < q[first].x + q[first].y) first = i;
  return q.slice(first).concat(q.slice(0, first));
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Zhang & He, "Whiteboard scanning and image enhancement"
// optical axis taken as the middle of the picture, 0.8 is a normal phone lens
function rectPose(q, width, height) {
  const long = Math.max(width, height);
  const [a, b, c, d] = q.map(p => [(p.x - width / 2) / long, (p.y - height / 2) / long, 1]);
  const ac = cross(a, c);
  const k2 = dot(ac, d) / dot(cross(b, c), d), k3 = dot(ac, b) / dot(cross(d, c), b);
  const u = b.map((v, i) => k2 * v - a[i]), v = d.map((t, i) => k3 * t - a[i]);
  const f2 = -(u[0] * v[0] + u[1] * v[1]) / (u[2] * v[2]);
  const f = f2 > 0.16 && f2 < 16 ? Math.sqrt(f2) : 0.8;
  const r1 = [u[0] / f, u[1] / f, u[2]], r2 = [v[0] / f, v[1] / f, v[2]];
  const n = cross(r1, r2);
  return {
    ratio: Math.sqrt(dot(r1, r1) / dot(r2, r2)),
    tilt: Math.acos(Math.min(1, Math.abs(n[2]) / Math.hypot(...n))) * 180 / Math.PI,
    f,
  };
}

// a blue card and its shadow can be equally dark, plain grey loses that edge
function contrast(px) {
  const n = px.length / 4, step = 4 * Math.max(1, Math.floor(n / 2e5)), m = [0, 0, 0], c = [0, 0, 0, 0, 0, 0];
  let k = 0;
  for (let i = 0; i < px.length; i += step, k++) for (let j = 0; j < 3; j++) m[j] += px[i + j];
  for (let j = 0; j < 3; j++) m[j] /= k;
  for (let i = 0; i < px.length; i += step) {
    const r = px[i] - m[0], g = px[i + 1] - m[1], b = px[i + 2] - m[2];
    c[0] += r * r; c[1] += r * g; c[2] += r * b; c[3] += g * g; c[4] += g * b; c[5] += b * b;
  }
  let v = [0.5, 0.7, 0.5];
  for (let i = 0; i < 24; i++) {
    const [r, g, b] = v, u = [c[0] * r + c[1] * g + c[2] * b, c[1] * r + c[3] * g + c[4] * b, c[2] * r + c[4] * g + c[5] * b];
    const l = Math.hypot(...u);
    if (!l) break;
    v = u.map(t => t / l);
  }
  const out = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) out[i] = px[j] * v[0] + px[j + 1] * v[1] + px[j + 2] * v[2];
  return out;
}

function sobel(g, w, x, y) {
  const o = y * w + x;
  const a = g[o - w - 1], b = g[o - w], c = g[o - w + 1], d = g[o - 1], e = g[o + 1];
  const f = g[o + w - 1], h = g[o + w], i = g[o + w + 1];
  const gx = c + 2 * e + i - a - 2 * d - f, gy = f + 2 * h + i - a - 2 * b - c;
  return {gx, gy, m: Math.hypot(gx, gy)};
}

function nearestEdge(g, w, h, px, py, reach) {
  let best = 0, bx = 0, by = 0;
  const cx = Math.floor(px), cy = Math.floor(py), R = Math.ceil(reach);
  for (let y = Math.max(2, cy - R); y <= Math.min(h - 3, cy + R); y++)
    for (let x = Math.max(2, cx - R); x <= Math.min(w - 3, cx + R); x++) {
      const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      if (d > reach) continue;
      const m = sobel(g, w, x, y).m * (1 - 0.55 * d / reach);
      if (m > best) { best = m; bx = x; by = y; }
    }
  if (best < 40) return null;
  const s = sobel(g, w, bx, by), nx = s.gx / s.m, ny = s.gy / s.m, at = o => g[o];
  const slope = t => {
    let v = 0;
    for (let k = -1; k <= 1; k++) {
      const x = bx + 0.5 - k * ny, y = by + 0.5 + k * nx;
      v += bilinear(at, w, h, x + (t + 1) * nx, y + (t + 1) * ny) - bilinear(at, w, h, x + (t - 1) * nx, y + (t - 1) * ny);
    }
    return Math.max(0, v);
  };
  let t = 0;
  for (let i = 0; i < 8; i++) {
    let sum = 0, at = 0;
    for (let d = -1.5; d <= 1.5; d += 0.5) { const m = slope(t + d); sum += m; at += m * d; }
    if (!sum) break;
    t += at / sum;
  }
  if (Math.abs(t) > 2) t = 0;
  const along = Math.max(-0.5, Math.min(0.5, (py - by - 0.5) * nx - (px - bx - 0.5) * ny));
  return {x: bx + 0.5 + t * nx - along * ny, y: by + 0.5 + t * ny + along * nx};
}

function bilinear(at, w, h, x, y) {
  x = Math.min(w - 1.001, Math.max(0, x - 0.5)); y = Math.min(h - 1.001, Math.max(0, y - 0.5));
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = j * w + i;
  return (at(o) * (1 - u) + at(o + 1) * u) * (1 - v) + (at(o + w) * (1 - u) + at(o + w + 1) * u) * v;
}

function fitLine(pts) {
  let use = pts, line = null;
  for (let round = 0; round < 6; round++) {
    const n = use.length;
    if (n < 8) return null;
    let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (const p of use) { mx += p.x / n; my += p.y / n; }
    for (const p of use) { xx += (p.x - mx) ** 2; yy += (p.y - my) ** 2; xy += (p.x - mx) * (p.y - my); }
    const t = Math.atan2(2 * xy, xx - yy) / 2, nx = -Math.sin(t), ny = Math.cos(t);
    line = {nx, ny, c: nx * mx + ny * my};
    const err = p => Math.abs(p.x * nx + p.y * ny - line.c);
    const mid = use.map(err).sort((a, b) => a - b)[n >> 1];
    const keep = pts.filter(p => err(p) <= Math.max(0.6, 2.5 * mid));
    line.rms = Math.sqrt(use.reduce((s, p) => s + err(p) ** 2, 0) / n);
    line.n = keep.length;
    if (keep.length === use.length && round > 0) break;
    use = keep;
  }
  return line;
}

function meet(a, b) {
  const det = a.nx * b.ny - b.nx * a.ny;
  return Math.abs(det) < 1e-6 ? null
    : {x: (a.c * b.ny - b.c * a.ny) / det, y: (a.nx * b.c - b.nx * a.c) / det};
}

function unlike(px, w, h, a, b, ix, iy, R) {
  const m = [0, 0, 0];
  let n = 0;
  for (let k = 0; k < 40; k++) for (const s of [1.2, 1.6, 2]) {
    const t = 0.15 + 0.7 * k / 39;
    const x = Math.floor(a.x + (b.x - a.x) * t + s * R * ix), y = Math.floor(a.y + (b.y - a.y) * t + s * R * iy);
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    for (let j = 0; j < 3; j++) m[j] += px[4 * (y * w + x) + j];
    n++;
  }
  const [r, g, u] = m.map(v => v / n);
  return o => Math.hypot(px[4 * o] - r, px[4 * o + 1] - g, px[4 * o + 2] - u);
}

function fitSides(px, w, h, q, reach) {
  const lines = [], around = Math.sign((q[1].x - q[0].x) * (q[2].y - q[1].y) - (q[1].y - q[0].y) * (q[2].x - q[1].x));
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], L = dist(a, b);
    if (L < 24) return null;
    const ix = -(b.y - a.y) / L * around, iy = (b.x - a.x) / L * around;
    const R = Math.min(reach, L * 0.12), step = 0.5, half = Math.ceil(R / step);
    const count = Math.min(160, Math.max(24, Math.round(L / 4))), hits = [], far = unlike(px, w, h, a, b, ix, iy, R);
    for (let k = 0; k < count; k++) {
      const t = 0.13 + 0.74 * k / (count - 1), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const at = s => bilinear(far, w, h, x + ix * s, y + iy * s);
      const rise = [];
      for (let j = -half - 1; j <= half + 1; j++) rise.push(at((j - 1.6) * step) - at((j + 1.6) * step));
      let top = 0, ti = -1;
      for (let j = 1; j < rise.length - 1; j++) {
        // or a shadow or printed band nearby wins
        const v = rise[j] * Math.exp(-(((j - 1 - half) / half / 0.35) ** 2));
        if (v > top) { top = v; ti = j; }
      }
      if (top < 8) continue;
      const l = rise[ti - 1], m = rise[ti], r = rise[ti + 1], den = l - 2 * m + r;
      const s = (ti - 1 - half + (den < 0 ? Math.max(-1, Math.min(1, (l - r) / (2 * den))) : 0)) * step;
      hits.push({x: x + ix * s, y: y + iy * s});
    }
    const line = hits.length >= count * 0.5 && fitLine(hits);
    if (!line || line.n < count * 0.45 || line.rms > 1.2) return null;
    lines.push(line);
  }
  const out = [];
  for (let i = 0; i < 4; i++) {
    const p = meet(lines[(i + 3) % 4], lines[i]);
    if (!p || dist(p, q[i]) > reach * 3) return null;
    out.push(p);
  }
  return convex(out) ? out : null;
}

function fitQuad(px, w, h, q, reach) {
  const once = fitSides(px, w, h, q, reach);
  return once && (fitSides(px, w, h, once, reach) || once);
}

function spread(f, coords, s) {
  const v = coords.slice(), h = 0.25;
  let sum = 0;
  for (let i = 0; i < v.length; i++) {
    v[i] = coords[i] + h; const a = f(v);
    v[i] = coords[i] - h; const b = f(v);
    v[i] = coords[i];
    sum += ((a - b) / (2 * h) * s) ** 2;
  }
  return Math.sqrt(sum);
}

return {dist, pathLength, foot, offset, angle, fitCircle, arcSpan, flat, rectPlane, convex, orderCorners,
  rectPose, contrast, nearestEdge, fitQuad, spread};
})();
