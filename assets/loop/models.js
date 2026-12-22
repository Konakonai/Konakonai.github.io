import { Mesh, slice, box, lathe, smin, smax, ellipsoid, capsule, roundBox } from './contour.js';
import { WINDOWS, LOOP, BOARD, HOUSE, ROOM, FIRE, LAKE, TRACK, CHURCH, ground, plan } from './layout.js';

const mix = (a, b, t) => a + (b - a) * t;
const blend = (o, a, b, t) => { o[0] = mix(a[0], b[0], t); o[1] = mix(a[1], b[1], t); o[2] = mix(a[2], b[2], t); };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// ---------- the cat: a tabby, because tabby stripes are contour lines ----------
const GINGER = [0.90, 0.50, 0.20], STRIPE = [0.60, 0.25, 0.09], CREAM = [0.99, 0.91, 0.80], PINK = [0.93, 0.55, 0.52];

function bodySdf(x, y, z, bothLegs) {
  const ax = Math.abs(x);
  let d = ellipsoid(x, y - 0.60, z + 0.16, 0.56, 0.68, 0.60);
  d = smin(d, ellipsoid(x, y - 1.02, z - 0.06, 0.40, 0.56, 0.40), 0.3);
  d = smin(d, ellipsoid(ax - 0.40, y - 0.34, z - 0.12, 0.27, 0.36, 0.46), 0.12);
  d = smin(d, ellipsoid(ax - 0.46, y - 0.08, z - 0.52, 0.14, 0.10, 0.24), 0.07);
  if (x < 0 || bothLegs) {
    const s = x < 0 ? -1 : 1;
    d = smin(d, capsule(x, y, z, s * 0.19, 0.92, 0.26, s * 0.17, 0.10, 0.50, 0.15, 0.115), 0.08);
    d = smin(d, ellipsoid(x - s * 0.17, y - 0.08, z - 0.59, 0.135, 0.095, 0.18), 0.05);
  }
  return Math.max(d, -y);
}
function bodyColour(x, y, z, nx, ny, nz, o) {
  const ax = Math.abs(x);
  const s = Math.sin(y * 19 + 2.2 * Math.sin(z * 2.6 + 0.6) + ax * 3) * 0.5 + 0.5;
  blend(o, GINGER, STRIPE, smooth(0.62, 0.78, s) * 0.92);
  const chest = smooth(0.30, 0.16, ax) * smooth(0.12, 0.30, z) * smooth(0.45, 0.62, y);
  const sock = smooth(0.24, 0.17, y) * smooth(0.30, 0.42, z);
  const w = Math.max(chest, sock);
  o[0] = mix(o[0], CREAM[0], w); o[1] = mix(o[1], CREAM[1], w); o[2] = mix(o[2], CREAM[2], w); o[3] = 0; o[4] = 0;
}
export const EYE = { x: 0.195, y: 0.385, z: 0.415, r: 0.142 };
function headSdf(x, y, z) {
  const ax = Math.abs(x);
  let d = ellipsoid(x, y - 0.34, z - 0.10, 0.50, 0.41, 0.42);
  d = smin(d, ellipsoid(ax - 0.30, y - 0.22, z - 0.12, 0.22, 0.20, 0.28), 0.12);
  const u = (y - 0.52) / 0.52, w = 0.23 * (1 - u) + 0.012;
  const ear = Math.max(Math.abs(ax - 0.29 - u * 0.06) - w, Math.abs(z - 0.06 + u * 0.03) - 0.085 * (1 - u * 0.75), y - 1.04, 0.42 - y) * 0.9;
  const dish = Math.max(Math.abs(ax - 0.29 - u * 0.06) - w * 0.62, 0.075 - z - u * 0.03, y - 0.98, 0.58 - y);
  d = smin(d, smax(ear, -dish, 0.03), 0.05);
  d = smax(d, -(Math.hypot(ax - EYE.x, y - EYE.y, z - EYE.z - 0.02) - EYE.r * 1.02), 0.03);
  d = smin(d, ellipsoid(ax - 0.085, y - 0.19, z - 0.50, 0.115, 0.095, 0.10), 0.05);
  d = smin(d, ellipsoid(x, y - 0.11, z - 0.42, 0.11, 0.08, 0.12), 0.04);
  d = Math.min(d, ellipsoid(x, y - 0.268, z - 0.585, 0.052, 0.032, 0.036));
  return d;
}
function headColour(x, y, z, nx, ny, nz, o) {
  const ax = Math.abs(x);
  let s = Math.sin(ax * 46 + 0.6) * smooth(0.55, 0.62, y) * smooth(0.22, 0.17, ax);             // the M on the forehead
  s = Math.max(s, Math.sin(y * 34 + ax * 9) * smooth(0.36, 0.42, ax) * smooth(0.55, 0.45, y));   // cheeks
  s = Math.max(s, Math.sin(y * 24 + 1) * smooth(0.05, -0.08, z));                                // back of the head
  blend(o, GINGER, STRIPE, smooth(0.25, 0.6, s) * 0.92);
  const muzzle = smooth(0.23, 0.15, Math.hypot(ax * 0.95, (y - 0.155) * 1.25)) * smooth(0.26, 0.38, z);
  const lids = smooth(0.19, 0.155, Math.hypot(ax - EYE.x, y - EYE.y)) * smooth(0.2, 0.3, z) * 0.75;
  const w = Math.max(muzzle, lids);
  o[0] = mix(o[0], CREAM[0], w); o[1] = mix(o[1], CREAM[1], w); o[2] = mix(o[2], CREAM[2], w);
  const u = (y - 0.52) / 0.52;
  if (y > 0.57 && nz > -0.2 && z > 0.02 && Math.abs(ax - 0.29 - u * 0.06) < 0.23 * (1 - u) * 0.66) blend(o, PINK, CREAM, 0.15);
  if (z > 0.545 && y > 0.232 && y < 0.31 && ax < 0.06) { blend(o, PINK, STRIPE, 0.12); }
  if (z > 0.5 && y < 0.225 && y > 0.10 && ax < 0.012) blend(o, STRIPE, PINK, 0.1);
  o[3] = 0; o[4] = 0;
}
const catBody = m => slice(m, { sdf: (x, y, z) => bodySdf(x, y, z, false), box: [-0.72, 0.72, -0.86, 0.86], y0: 0, h: 0.036, n: 44, cell: 0.024, color: bodyColour, band: 0.012, reach: 0.4 });
const catHead = m => slice(m, { sdf: headSdf, box: [-0.6, 0.6, -0.42, 0.72], y0: -0.1, h: 0.028, n: 42, cell: 0.018, color: headColour, band: 0.009, reach: 0.22 });
// The same cat with its right leg on the ground; the other one is for when that leg is busy.
const catBodyRest = m => slice(m, { sdf: (x, y, z) => bodySdf(x, y, z, true), box: [-0.72, 0.72, -0.86, 0.86], y0: 0, h: 0.036, n: 44, cell: 0.024, color: bodyColour, band: 0.012, reach: 0.4 });
// Coarser copies for the world with too many cats.
const catBodyLow = m => slice(m, { sdf: (x, y, z) => bodySdf(x, y, z, true), box: [-0.72, 0.72, -0.86, 0.86], y0: 0, h: 0.06, n: 27, cell: 0.045, color: bodyColour, band: 0.018, reach: 0.4 });
const catHeadLow = m => slice(m, { sdf: headSdf, box: [-0.6, 0.6, -0.42, 0.72], y0: -0.1, h: 0.045, n: 26, cell: 0.034, color: headColour, band: 0.014, reach: 0.22 });
const villager = m => slice(m, {
  sdf: (x, y, z) => Math.min(bodySdf(x, y, z, true), headSdf(x, y - 1.42, z - 0.12)), box: [-0.72, 0.72, -0.86, 0.95], y0: 0, h: 0.11, n: 23, cell: 0.085, band: 0.03,
  color: (x, y, z, a, b, c, o) => y > 1.45 ? headColour(x, y - 1.42, z - 0.12, a, b, c, o) : bodyColour(x, y, z, a, b, c, o),
});
const RED = [0.80, 0.10, 0.13], WHITE = [0.97, 0.98, 1.0];
function santaHat(m) {
  // A cone that flops over, in layers, with a fur rim and a pompom.
  const at = t => [0.10 * t + 0.34 * t * t * t, 0.62 * t - 0.16 * t * t * t * t, -0.05 * t];
  slice(m, {
    sdf: (x, y, z) => {
      let d = Math.max(Math.hypot(x, z) - 0.37, Math.abs(y) - 0.07) - 0.02;
      for (let i = 0; i < 8; i++) { const a = at(i / 8), b = at((i + 1) / 8); d = smin(d, capsule(x, y, z, ...a, ...b, 0.33 * (1 - i / 8) + 0.03, 0.33 * (1 - (i + 1) / 8) + 0.03), 0.03); }
      const p = at(1); return Math.min(d, Math.hypot(x - p[0], y - p[1], z - p[2]) - 0.11);
    },
    box: [-0.5, 0.72, -0.5, 0.5], y0: -0.1, h: 0.03, n: 27, cell: 0.026, band: 0.012,
    color: (x, y, z, a, b, c, o) => { const p = at(1); const w = y < 0.075 || Math.hypot(x - p[0], y - p[1], z - p[2]) < 0.13; blend(o, w ? WHITE : RED, WHITE, 0); o[3] = 0; o[4] = 0; },
  });
}

// ---------- the house ----------
const BRICK = [0.52, 0.26, 0.20], TRIM = [0.93, 0.92, 0.88], WOOD = [0.42, 0.25, 0.15], DARKWOOD = [0.24, 0.14, 0.09], WALL = [0.115, 0.215, 0.30], SNOW = [0.93, 0.97, 1.0];
// A wall with one hole: four boxes. axis 'x' runs along x at depth z.
function wall(m, axis, at, half, a0, a1, y0, y1, hole, c, o) {
  const put = (p0, p1, q0, q1) => axis === 'x'
    ? box(m, (p0 + p1) / 2, (q0 + q1) / 2, at, (p1 - p0) / 2, (q1 - q0) / 2, half, c, o)
    : box(m, at, (q0 + q1) / 2, (p0 + p1) / 2, half, (q1 - q0) / 2, (p1 - p0) / 2, c, o);
  put(a0, hole.x0, y0, y1); put(hole.x1, a1, y0, y1); put(hole.x0, hole.x1, y0, hole.y0); put(hole.x0, hole.x1, hole.y1, y1);
}
function trim(m, axis, at, half, h, cross) {
  const t = 0.16, put = (p0, p1, q0, q1, k = half) => axis === 'x'
    ? box(m, (p0 + p1) / 2, (q0 + q1) / 2, at, (p1 - p0) / 2, (q1 - q0) / 2, k, TRIM, { layer: 9, line: 0.3 })
    : box(m, at, (q0 + q1) / 2, (p0 + p1) / 2, k, (q1 - q0) / 2, (p1 - p0) / 2, TRIM, { layer: 9, line: 0.3 });
  put(h.x0 - t, h.x0 + t, h.y0 - t, h.y1 + t); put(h.x1 - t, h.x1 + t, h.y0 - t, h.y1 + t);
  put(h.x0, h.x1, h.y0 - t, h.y0 + t); put(h.x0, h.x1, h.y1 - t, h.y1 + t);
  put(h.x0 - 0.4, h.x1 + 0.4, h.y0 - t - 0.12, h.y0 - t, half + 0.25);
  if (cross) { const cx = (h.x0 + h.x1) / 2, cy = mix(h.y0, h.y1, 0.62); put(cx - 0.06, cx + 0.06, h.y0, h.y1, 0.08); put(h.x0, h.x1, cy - 0.06, cy + 0.06, 0.08); }
}
function shell(m, tinted) {
  const { x, z0, z1, y0, y1 } = ROOM, paint = tinted ? [1, 1, 1] : [0.60, 0.13, 0.12];
  const out = { layer: 0.45, line: 0.7 }, W = WINDOWS, b = y0 - 0.4;
  wall(m, 'x', z1 + 0.42, 0.22, -x - 0.6, x + 0.6, b, y1, W.s, paint, out);
  wall(m, 'x', z0 - 0.42, 0.22, -x - 0.6, x + 0.6, b, y1, W.n, paint, out);
  wall(m, 'z', x + 0.42, 0.22, z0 - 0.6, z1 + 0.6, b, y1, W.e, paint, out);
  wall(m, 'z', -x - 0.42, 0.22, z0 - 0.6, z1 + 0.6, b, y1, W.w, paint, out);
  for (const sx of [-1, 1]) for (const z of [z0 - 0.5, z1 + 0.5]) box(m, sx * (x + 0.5), (b + y1) / 2, z, 0.35, (y1 - b) / 2, 0.35, TRIM, { layer: 9, line: 0.3 });
  trim(m, 'x', z1 + 0.42, 0.34, W.s, false); trim(m, 'x', z0 - 0.42, 0.34, W.n, true);
  trim(m, 'z', x + 0.42, 0.34, W.e, true); trim(m, 'z', -x - 0.42, 0.34, W.w, true);
  const shutter = [0.16, 0.34, 0.30];
  for (const s of [-1, 1]) box(m, s * 3.75, 2.4, z1 + 0.75, 1.1, 2.6, 0.09, shutter, { layer: 0.52, line: 0.8 });
  const mid = (z0 + z1) / 2, deep = (z1 - z0) / 2 + 1.7, steps = 18;
  for (let i = 0; i < steps; i++) {
    const hz = deep * (1 - i / steps) + 0.15, y = y1 + 0.27 + i * 0.5;
    box(m, 0, y, mid, x + 1.5, 0.25, hz, i ? SNOW : DARKWOOD, { layer: 0.5, line: 1, top: SNOW, ao: 0.8, skip: i ? 'b' : '' });
    if (hz > 1.4) for (const s of [-1, 1]) box(m, s * (x + 1.52), y, mid, 0.08, 0.25, hz - 1.2, paint, { layer: 0.5, line: 0.6, skip: 'b' });
  }
  box(m, FIRE.x, 13.5, z0 + 1.2, 1.1, 5.2, 1.0, BRICK, { layer: 0.5, line: 0.7 });
  box(m, FIRE.x, 19.0, z0 + 1.2, 1.4, 0.35, 1.3, SNOW, { layer: 0.35 });
  // Front door, lantern and a string of lights under the eaves.
  box(m, -7.2, -0.7, z1 + 0.72, 1.35, 2.8, 0.1, [0.20, 0.33, 0.30], { layer: 0.8, line: 0.7 });
  box(m, -7.2, -3.45, z1 + 1.7, 1.9, 0.18, 1.1, SNOW, { layer: 0.36 });
  box(m, -6.2, -0.6, z1 + 0.86, 0.09, 0.09, 0.08, [1, 0.8, 0.4], { glow: 0.2 });
  box(m, -5.1, 1.5, z1 + 0.95, 0.24, 0.36, 0.24, [1, 0.78, 0.42], { glow: 1, layer: 9 });
  const bulbs = [[1, 0.75, 0.35], [1, 0.25, 0.2], [0.35, 0.75, 1], [0.4, 1, 0.5]];
  for (let i = 0; i < 25; i++) box(m, -11.6 + i * 0.967, 8.55 - 0.28 * Math.abs(Math.sin(i * Math.PI / 6)), z1 + 1.75, 0.13, 0.17, 0.13, bulbs[i % 4], { glow: 0.95, layer: 9 });
  if (!tinted) slice(m, {
    sdf: (px, py, pz) => { const q = Math.hypot(px + 7.2, py - 0.55) - 0.78; return Math.hypot(q, pz - z1 - 0.95) - 0.24; },
    box: [-8.4, -6, z1 + 0.6, z1 + 1.3], y0: -0.55, h: 0.14, n: 16, cell: 0.09,
    color: (px, py, pz, a, b2, c, o) => { const t = hash(Math.floor(Math.atan2(py - 0.55, px + 7.2) * 5)); blend(o, t > 0.72 ? RED : [0.13, 0.36, 0.22], WHITE, 0); o[3] = 0; o[4] = 0; },
  });
}
// Panes that glow from outside. The main house fades them out as you come close enough to see the room.
function panes(m) {
  const { x, z0, z1 } = ROOM, W = WINDOWS, c = [1, 0.74, 0.38], o = { glow: 0.85, layer: 99, line: 0 };
  // One-sided, so nobody inside the room ever sees a glowing pane.
  for (const [h, z, skip] of [[W.s, z1 + 0.3, 'newtb'], [W.n, z0 - 0.3, 'sewtb']]) box(m, (h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, z, (h.x1 - h.x0) / 2, (h.y1 - h.y0) / 2, 0.02, c, { ...o, skip });
  for (const [h, px, skip] of [[W.e, x + 0.3, 'nswtb'], [W.w, -x - 0.3, 'nsetb']]) box(m, px, (h.y0 + h.y1) / 2, (h.x0 + h.x1) / 2, 0.02, (h.y1 - h.y0) / 2, (h.x1 - h.x0) / 2, c, { ...o, skip });
}

function room(m) {
  const { x, z0, z1, y0, y1 } = ROOM, W = WINDOWS, inner = { layer: 0.6, line: 0.28, ao: 0.55 };
  wall(m, 'x', z1 + 0.1, 0.1, -x, x, y0, y1, W.s, WALL, inner); wall(m, 'x', z0 - 0.1, 0.1, -x, x, y0, y1, W.n, WALL, inner);
  wall(m, 'z', x + 0.1, 0.1, z0, z1, y0, y1, W.e, WALL, inner); wall(m, 'z', -x - 0.1, 0.1, z0, z1, y0, y1, W.w, WALL, inner);
  for (let i = 0; i < 17; i++) {
    const t = hash(i + 3) * 0.10; box(m, 0, y0 - 0.1, z0 + 0.5 + i, x, 0.1, 0.485, [0.34 + t, 0.20 + t * 0.7, 0.12 + t * 0.5], { layer: 9, line: 0.35, gloss: 0.12 });
  }
  box(m, 0, y1 + 0.05, 0.5, x, 0.05, 8.5, [0.16, 0.13, 0.13], { layer: 9 });
  for (let i = 0; i < 5; i++) box(m, 0, y1 - 0.3, z0 + 1.6 + i * 3.4, x, 0.32, 0.3, DARKWOOD, { layer: 0.32, line: 0.5 });
  for (const s of [-1, 1]) box(m, s * (x - 0.05), y0 + 0.3, 0.5, 0.06, 0.3, 8.5, DARKWOOD, { layer: 0.3 });
  box(m, 0, y0 + 0.3, z0 + 0.06, x, 0.3, 0.06, DARKWOOD, { layer: 0.3 });

  // Rug: a hill seen from above, naturally.
  const rug = [[0.55, 0.13, 0.14], [0.90, 0.82, 0.68], [0.17, 0.35, 0.33], [0.90, 0.82, 0.68], [0.55, 0.13, 0.14], [0.86, 0.62, 0.26]];
  rug.forEach((c, i) => lathe(m, -0.4, 0.3, [[y0, y0 + 0.03 + i * 0.012, 7.6 - i * 1.05, c]], { sides: 48, layer: 1 }));

  // Fireplace, raised so the fire shows over the table.
  const stone = i => { const t = hash(i) * 0.10; return [0.40 + t, 0.37 + t, 0.37 + t]; }, fx = FIRE.x, fz = z0 + 0.9;
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) box(m, fx + s * (2.05 + (i % 2) * 0.05), y0 + 0.25 + i * 0.5, fz, 0.55, 0.24, 0.95, stone(i * 2 + s), { layer: 0.5, line: 0.5 });
  for (let i = 0; i < 4; i++) box(m, fx, y0 + 0.24 + i * 0.44, fz + 0.12, 1.5, 0.22, 0.95 + 0.1 * (3 - i) * 0.4, stone(i + 40), { layer: 0.44 });
  box(m, fx, 2.45, fz, 1.55, 0.5, 0.95, stone(70), { layer: 0.5 });
  box(m, fx, 0.6, z0 + 0.12, 1.55, 2.4, 0.08, [0.06, 0.04, 0.04], { layer: 0.4, line: 0.1 });
  box(m, fx, 3.1, fz + 0.15, 3.1, 0.14, 1.2, WOOD, { layer: 0.28 });
  for (let i = 0; i < 12; i++) box(m, fx, 3.5 + i * 0.5, z0 + 0.55, 1.9 - Math.min(i, 5) * 0.12, 0.24, 0.5, stone(i + 90), { layer: 0.5, line: 0.5 });
  for (const [dx, dz, r, yaw] of [[-0.35, 0, 0.2, 0.25], [0.4, 0.1, 0.18, -0.3], [0, 0.32, 0.2, 0.05]]) box(m, fx + dx, FIRE.y - 0.0, FIRE.z + dz - 0.1, 0.85, r, r, [0.20, 0.11, 0.07], { layer: 0.1, yaw });
  [[-1.9, RED], [-0.65, [0.17, 0.42, 0.36]], [0.65, [0.86, 0.62, 0.26]], [1.9, RED]].forEach(([dx, c]) => {
    box(m, fx + dx, 2.35, fz + 1.05, 0.24, 0.5, 0.09, c, { layer: 0.12 }); box(m, fx + dx + 0.13, 1.8, fz + 1.05, 0.37, 0.15, 0.09, c, { layer: 0.12 });
    box(m, fx + dx, 2.88, fz + 1.05, 0.28, 0.11, 0.12, WHITE, { layer: 0.11 });
  });
  for (const [dx, h] of [[-2.5, 0.9], [-2.05, 0.6], [2.4, 0.75]]) {
    lathe(m, fx + dx, fz + 0.2, [[3.24, 3.24 + h, 0.14, [0.95, 0.90, 0.80]]], { sides: 12, layer: 0.15 });
    lathe(m, fx + dx, fz + 0.2, [[3.3 + h, 3.42 + h, 0.05, [1, 0.8, 0.4], { glow: 1 }], [3.42 + h, 3.54 + h, 0.03, [1, 0.7, 0.3], { glow: 1 }]], { sides: 8, line: 0 });
  }
  for (let i = 0; i < 26; i++) box(m, fx - 1.6 + i * 0.13, 3.36 + 0.06 * hash(i), fz + 0.7, 0.1, 0.12, 0.22, hash(i + 5) > 0.8 ? RED : [0.12, 0.34, 0.22], { layer: 0.08, yaw: hash(i + 9) * 3 });

  // Bookshelf and frames on the back wall.
  const sx = 9.4, sw = 1.5;
  for (const s of [-1, 1]) box(m, sx + s * sw, 1.2, z0 + 0.7, 0.1, 4.4, 0.7, WOOD, { layer: 0.6, line: 0.5 });
  box(m, sx, 1.2, z0 + 0.08, sw, 4.4, 0.05, DARKWOOD, { layer: 9 });
  const covers = [[0.62, 0.16, 0.16], [0.16, 0.34, 0.40], [0.84, 0.62, 0.26], [0.88, 0.84, 0.76], [0.22, 0.40, 0.28], [0.36, 0.22, 0.38]];
  for (let r = 0; r < 6; r++) {
    const y = y0 + 0.2 + r * 1.5; box(m, sx, y, z0 + 0.7, sw, 0.08, 0.7, WOOD, { layer: 9 });
    if (r === 5) break;
    for (let px = sx - sw + 0.2, i = r * 20; px < sx + sw - 0.25; i++) {
      const w = 0.07 + hash(i) * 0.09, h = 0.42 + hash(i + 7) * 0.24;
      if (hash(i + 3) > 0.1) box(m, px + w, y + 0.08 + h, z0 + 0.72, w, h, 0.45, covers[Math.floor(hash(i + 11) * 6)], { layer: h * 0.7, line: 0.7 });
      px += w * 2 + 0.02;
    }
  }
  const frame = (px, py, w, h, c, rings) => {
    box(m, px, py, z0 + 0.1, w + 0.14, h + 0.14, 0.09, [0.72, 0.53, 0.26], { layer: 9, gloss: 0.4 }); box(m, px, py, z0 + 0.18, w, h, 0.03, [0.90, 0.88, 0.82], { layer: 9 });
    for (let i = 0; i < rings; i++) { const t = 0.8 * (1 - i / rings); box(m, px, py - h * 0.1, z0 + 0.22 + i * 0.03, w * t, h * t * 0.8, 0.015, [mix(c[0], 1, i / rings), mix(c[1], 1, i / rings), mix(c[2], 1, i / rings)], { layer: 9 }); }
  };
  frame(-0.9, 5.6, 0.75, 0.95, [0.24, 0.48, 0.36], 5); frame(0.95, 5.1, 0.6, 0.6, [0.80, 0.42, 0.24], 4); frame(0.9, 6.9, 0.55, 0.45, [0.24, 0.44, 0.60], 4);

  // Armchair by the window and presents by the fire.
  const chair = (px, py, pz) => {
    const X = (px - 7.4) * 0.8 - (pz + 3.4) * 0.6, Z = (px - 7.4) * 0.6 + (pz + 3.4) * 0.8, Y = py - y0;
    let d = roundBox(X, Y - 0.95, Z, 1.35, 0.55, 1.2, 0.3);
    d = smin(d, roundBox(X, Y - 1.62, Z + 0.1, 0.95, 0.24, 1.05, 0.2), 0.06);
    d = Math.min(d, roundBox(X, Y - 2.4, Z + 1.05, 1.3, 1.9, 0.36, 0.34));
    d = Math.min(d, roundBox(Math.abs(X) - 1.28, Y - 1.45, Z, 0.3, 0.85, 1.2, 0.28));
    return Math.min(d, Math.max(Math.abs(Math.abs(X) - 1.05) - 0.1, Math.abs(Math.abs(Z) - 0.9) - 0.1, Math.abs(Y - 0.25) - 0.25));
  };
  slice(m, { sdf: chair, box: [5, 9.9, -5.8, -1], y0, h: 0.11, n: 41, cell: 0.085, band: 0.04, reach: 0.7, color: (px, py, pz, a, b, c, o) => { blend(o, py - y0 < 0.45 ? DARKWOOD : [0.78, 0.40, 0.22], DARKWOOD, 0); o[3] = 0; o[4] = 0; } });
  [[-9.3, -5.6, 0.9, 0.8, RED, [0.95, 0.86, 0.5]], [-8.2, -4.3, 0.65, 0.5, [0.17, 0.42, 0.36], WHITE], [-9.6, -3.6, 0.7, 1.15, [0.88, 0.84, 0.74], RED], [-2.4, -6.7, 0.7, 0.75, [0.22, 0.40, 0.55], [0.95, 0.86, 0.5]], [-1.1, -6.9, 0.5, 0.45, [0.86, 0.62, 0.26], RED]]
    .forEach(([gx, gz, r, h, c, ribbon], i) => {
      const yaw = i * 0.7;
      box(m, gx, y0 + h, gz, r, h, r, c, { layer: 0.16, yaw }); box(m, gx, y0 + h, gz, r + 0.02, h + 0.02, 0.1, ribbon, { layer: 9, yaw }); box(m, gx, y0 + h, gz, 0.1, h + 0.02, r + 0.02, ribbon, { layer: 9, yaw });
      for (const s of [-1, 1]) box(m, gx + s * 0.16, y0 + 2 * h + 0.12, gz, 0.15, 0.1, 0.1, ribbon, { layer: 0.05, yaw: yaw + s * 0.5 });
    });
}

function table(m) {
  const plank = [0.37, 0.235, 0.155];
  for (let i = 0; i < 6; i++) {
    const t = hash(i + 21) * 0.07; box(m, -0.5, -0.24, -2.25 + i * 0.93, 4.35, 0.14, 0.455, [plank[0] + t, plank[1] + t * 0.75, plank[2] + t * 0.5], { layer: 0.14, line: 0.55, gloss: 0.22, ao: 0.6 });
  }
  box(m, -0.5, -0.62, 0.08, 3.9, 0.26, 2.3, [0.30, 0.17, 0.10], { layer: 0.26, line: 0.4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m, -0.5 + sx * 3.7, -1.9, 0.08 + sz * 2.1, 0.2, 1.35, 0.2, [0.30, 0.17, 0.10], { layer: 0.3 });
  // Cocoa, a candle, a pencil, a ruler and a ball of wool.
  const cx = 2.35, cz = 1.35;
  lathe(m, cx, cz, [[-0.1, -0.06, 0.48, WHITE], [-0.06, -0.03, 0.40, WHITE]], { sides: 32, layer: 0.04, gloss: 0.4 });
  lathe(m, cx, cz, [[-0.03, 0.06, 0.24, RED], [0.06, 0.40, 0.28, RED], [0.40, 0.46, 0.29, WHITE], [0.46, 0.462, 0.245, [0.26, 0.13, 0.07]]], { sides: 32, layer: 0.07, gloss: 0.4 });
  for (const [dx, dz] of [[0.06, 0.04], [-0.09, 0.07], [-0.02, -0.1]]) box(m, cx + dx, 0.49, cz + dz, 0.05, 0.035, 0.05, WHITE, { layer: 0.035, yaw: dx * 9 });
  slice(m, { sdf: (px, py, pz) => { const q = Math.hypot(px - cx - 0.3, py - 0.2) - 0.13; return Math.hypot(q, pz - cz) - 0.038; }, box: [cx + 0.1, cx + 0.5, cz - 0.08, cz + 0.08], y0: 0.0, h: 0.035, n: 12, cell: 0.025, band: 0.012, color: (a, b, c, d, e, f, o) => { blend(o, RED, RED, 0); o[3] = 0; o[4] = 0.4; } });
  lathe(m, 2.6, -1.25, [[-0.1, -0.05, 0.36, [0.72, 0.53, 0.26]], [-0.05, 0.62, 0.16, [0.95, 0.90, 0.80]], [0.62, 0.66, 0.13, [0.98, 0.93, 0.8], { glow: 0.12 }]], { sides: 24, layer: 0.09, gloss: 0.2 });
  box(m, 0.55, -0.055, 1.62, 1.15, 0.045, 0.05, [0.92, 0.66, 0.22], { layer: 0.09, yaw: 0.16 }); box(m, 1.72, -0.055, 1.42, 0.09, 0.035, 0.035, [0.90, 0.78, 0.62], { layer: 9, yaw: 0.16 });
  box(m, -0.72, -0.055, 1.62, 0.08, 0.045, 0.05, PINK, { layer: 9, yaw: 0.16 });
  slice(m, { sdf: (px, py, pz) => Math.hypot(px - 1.9, py - 0.17, pz + 0.05) - 0.27, box: [1.58, 2.22, -0.4, 0.3], y0: -0.1, h: 0.03, n: 19, cell: 0.03, band: 0.012, color: (a, b, c, d, e, f, o) => { blend(o, RED, STRIPE, 0.12); o[3] = 0; o[4] = 0; } });
}
const board = m => { box(m, 0, -0.052, 0, BOARD, 0.05, BOARD, [0.86, 0.90, 0.92], { layer: 0.034, skip: 't' }); };

// ---------- the village ----------
function terrain(m) {
  const { houses, lamps } = plan();
  const sdf = (x, y, z) => Math.max((y - ground(x, z)) * 0.8, Math.hypot(x, y, z) - 0.982);
  const warm = (x, z) => {
    let w = 0;
    for (const h of houses) { const d = (x - h.x - Math.sin(h.yaw) * 0.045) ** 2 + (z - h.z - Math.cos(h.yaw) * 0.045) ** 2; w += Math.exp(-d / 0.0011); }
    for (const l of lamps) w += 0.7 * Math.exp(-((x - l.x) ** 2 + (z - l.z) ** 2) / 0.00035);
    return Math.min(1, w + 0.9 * Math.exp(-(x * x + (z - 0.058) ** 2) / 0.0009));
  };
  slice(m, {
    sdf, box: [-0.96, 0.96, -0.96, 0.96], y0: -0.62, h: 0.0095, n: 48, cell: 0.0115, band: 0.0018, reach: 0.09, bottoms: false,
    color: (x, y, z, nx, ny, nz, o) => {
      const w = warm(x, z), lake = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r && ny > 0.5, r = Math.hypot(x, z);
      const road = Math.exp(-((x / 0.02) ** 4)) * smooth(0.045, 0.06, z) * smooth(0.85, 0.8, r);
      blend(o, [0.86, 0.92, 0.99], [0.62, 0.72, 0.86], ny > 0.5 ? road * 0.7 : 0.35);
      if (lake) blend(o, [0.42, 0.66, 0.82], [0.7, 0.85, 0.95], 0.2);
      if (Math.abs(r - TRACK) < 0.0065 && ny > 0.5) blend(o, [0.30, 0.26, 0.28], SNOW, Math.sin(Math.atan2(z, x) * 420) > 0 ? 0.0 : 0.45);
      if (r > 0.9 || y < -0.5) blend(o, [0.55, 0.68, 0.84], [0.40, 0.55, 0.76], smooth(-0.45, -0.6, y));
      o[0] = mix(o[0], 1.0, w * 0.5); o[1] = mix(o[1], 0.72, w * 0.45); o[2] = mix(o[2], 0.42, w * 0.6); o[3] = w * 0.16; o[4] = lake ? 0.5 : 0;
    },
  });
  lathe(m, 0, 0, [[-0.80, -0.70, 0.58, [0.36, 0.50, 0.72]], [-0.70, -0.62, 0.70, [0.42, 0.56, 0.78]]], { sides: 64, layer: 0.0095 });
}
function church(m) {
  const C = [0.88, 0.86, 0.82], o = { layer: 0.45, line: 0.7 };
  box(m, 0, 2.5, -4, 3.2, 3.5, 6, C, o);
  for (let i = 0; i < 10; i++) box(m, 0, 6.2 + i * 0.5, -4, 4 * (1 - i / 10) + 0.15, 0.25, 6.6, SNOW, { layer: 0.5, skip: 'b' });
  box(m, 0, 5, 3.4, 1.9, 6, 1.9, C, o);
  for (let i = 0; i < 16; i++) box(m, 0, 11.2 + i * 0.6, 3.4, 2.3 * (1 - i / 16) + 0.05, 0.3, 2.3 * (1 - i / 16) + 0.05, i % 5 === 4 ? SNOW : [0.20, 0.34, 0.40], { layer: 0.6, top: SNOW, skip: 'b' });
  lathe(m, 0, 3.4, [[20.9, 22.2, 0.07, [1, 0.8, 0.4], { glow: 0.5 }], [21.5, 21.8, 0.35, [1, 0.8, 0.4], { glow: 0.9 }]], { sides: 8 });
  const w = { glow: 0.9, layer: 9, line: 0 }, wc = [1, 0.72, 0.34];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(m, s * 3.22, 2.8, -7.4 + i * 3.4, 0.04, 1.5, 0.6, wc, w);
  box(m, 0, 8.6, 5.32, 0.6, 1.0, 0.04, wc, w); box(m, 0, 0.6, 5.32, 0.9, 1.7, 0.05, DARKWOOD, { layer: 0.4 });
}
function pine(m) {
  const G = [0.10, 0.30, 0.23];
  lathe(m, 0, 0, [[0, 0.12, 0.05, DARKWOOD]], { sides: 6 });
  for (let i = 0; i < 9; i++) { const t = i / 9, r = 0.36 * (1 - t) * (1 - 0.22 * ((i + 1) % 3 === 0 ? 1 : 0)) + 0.02; lathe(m, 0, 0, [[0.1 + t * 0.9, 0.1 + t * 0.9 + 0.1, r, G, { top: SNOW }]], { sides: 9, layer: 0.1, ao: 0.5 }); }
}
function lamp(m) {
  lathe(m, 0, 0, [[0, 4.2, 0.12, [0.16, 0.20, 0.24]], [4.2, 5.1, 0.42, [1, 0.76, 0.40], { glow: 1 }], [5.1, 5.35, 0.6, SNOW]], { sides: 8, layer: 0.9 });
}
function loco(m) {
  box(m, 0, 0.55, 0, 0.42, 0.3, 1.0, [0.70, 0.12, 0.13], { layer: 0.12 }); box(m, 0, 1.15, -0.6, 0.42, 0.42, 0.36, [0.14, 0.26, 0.30], { layer: 0.12 });
  box(m, 0, 1.62, -0.6, 0.5, 0.06, 0.46, SNOW, { layer: 0.12 }); lathe(m, 0, 0.62, [[0.8, 1.35, 0.13, [0.16, 0.18, 0.2]], [1.35, 1.5, 0.2, [0.16, 0.18, 0.2]]], { sides: 10 });
  box(m, 0, 0.6, 1.02, 0.16, 0.16, 0.04, [1, 0.9, 0.6], { glow: 1, layer: 9 }); for (const s of [-1, 1]) box(m, s * 0.425, 1.2, -0.6, 0.02, 0.18, 0.2, [1, 0.76, 0.4], { glow: 1, layer: 9 });
}
function carriage(m) {
  box(m, 0, 0.75, 0, 0.42, 0.5, 1.05, [1, 1, 1], { layer: 0.16 }); box(m, 0, 1.3, 0, 0.5, 0.06, 1.1, SNOW, { layer: 0.12 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) box(m, s * 0.425, 0.92, -0.72 + i * 0.48, 0.02, 0.17, 0.15, [1, 0.76, 0.4], { glow: 1, layer: 9 });
}
// Ears and eyes for houses, for the world in which houses are cats.
function ears(m) {
  const GREEN = [0.52, 0.78, 0.16], K = [0.02, 0.02, 0.03];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const t = i / 12; box(m, s * (7.0 + t * 0.8), 14.6 + i * 0.72, 1.6, 3.6 * (1 - t) + 0.12, 0.36, 1.5 * (1 - t * 0.6), GINGER, { layer: 0.72, skip: 'b' });
      if (i > 1 && i < 10) box(m, s * (7.0 + t * 0.8), 14.6 + i * 0.72, 1.6 + 1.5 * (1 - t * 0.6), 2.3 * (1 - t) + 0.05, 0.36, 0.08, PINK, { layer: 0.72, skip: 'b' });
    }
    // Eyes on the front slope of the roof: stacked bars make a round one.
    for (let i = 0; i < 9; i++) {
      const v = (i - 4) / 4.6, w = Math.sqrt(1 - v * v), y = 12.3 + (i - 4) * 0.5, z = 0.5 + 10.2 * (1 - (y - 9.02) / 9) + 0.55;
      box(m, s * 4.2, y, z, 2.35 * w, 0.25, 0.5, GREEN, { layer: 0.5, glow: 0.30, skip: 'nb' });
      if (i > 0 && i < 8) box(m, s * 4.0, y, z + 0.12, 0.62 * w, 0.25, 0.5, K, { layer: 0.5, line: 0.1, skip: 'nb' });
      if (i === 6) box(m, s * 4.0 - 0.75, y, z + 0.2, 0.42, 0.25, 0.5, [1, 1, 1], { layer: 9, glow: 1, skip: 'nb' });
    }
  }
  box(m, 0, 10.4, 9.35, 0.7, 0.4, 0.5, PINK, { layer: 0.4 });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(m, s * 9.4, 9.9 + i * 0.7, 9.6 - i * 0.5, 4.2, 0.07, 0.07, [1, 0.98, 0.94], { layer: 9, line: 0, yaw: s * (0.12 - i * 0.03) });
}

export const MODELS = { board, table, catBody, catBodyRest, catHead, catBodyLow, catHeadLow, santaHat, room, shell: m => shell(m, false), cottage: m => shell(m, true), panes, terrain, church, pine, lamp, villager, loco, carriage, ears };
export function build(name) { const m = new Mesh(); MODELS[name](m); return m.pack(); }
