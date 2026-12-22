/* Draws one frame of the endless hill. All state comes in through render(s). */
import { Mesh } from './contour.js';
import { LEVELS, HEIGHT, DZ, BOARD, GLOBE, HOUSE, TURN, ROOM, FIRE, LAKE, TRACK, TRACK_Y, CHURCH, mapRadius, treeRadius, coneRadius, garlandAt, GARLAND_TURNS, ground, plan, peering } from './layout.js';
import { frame, compose, invert, point, unpoint, rot, rotT, mulR, Rx, Ry, Rz, mat4, camIn, viewProjection, identity, add, sub, dot, cross, norm, len, clamp, mix, mix3, smooth } from './frames.js';
import { HOME, HUNG, STEP, BACK, GLASS } from './camera.js';
import { PROGRAMS } from './shaders.js';
import { drawSheet, drawOverlay } from './sheet.js';
import { WINDOWS } from './layout.js';

const TAU = Math.PI * 2, mod = (a, n) => ((a % n) + n) % n;
const GINGER = [0.90, 0.50, 0.20], STRIPE = [0.60, 0.25, 0.09], CREAM = [0.99, 0.91, 0.80], RED = [0.80, 0.10, 0.13];
const EYE = { x: 0.195, y: 0.385, z: 0.415, r: 0.142 }, NECK = [0, 1.42, 0.12];
export const WORLDS = 6;                       // 0 plain, 1 hat, 2 fish, 3 ears, 4 many cats, 5 the tree and the cat trade places
/* Which joke a world tells. The world around the first one is plain too, so that a cat looks in at the window. */
const variant = n => mod(n < 0 ? n + 1 : n, WORLDS);
const COLOURS = [[0.82, 0.13, 0.24], [0.95, 0.72, 0.26], [0.50, 0.78, 0.93], [0.82, 0.13, 0.24], [0.90, 0.93, 0.95]];
const CHIMES = [60, 62, 65, 67, 69, 72, 74, 77, 79, 81, 84];

export const BAUBLES = [];
[[3.9, 6, 62], [12.4, 5, 36], [21.4, 5, 62], [30.4, 4, 38], [39.4, 3, 72]].forEach(([level, count, first], tier) => {
  for (let j = 0; j < count; j++) {
    const th = (first + j * 360 / count) * Math.PI / 180;
    if (tier === 1 && Math.abs(th - Math.PI / 2) < 0.4) continue;
    BAUBLES.push({ level: level + (j % 2) * 0.7, th, colour: COLOURS[(tier * 2 + j) % COLOURS.length], note: CHIMES[tier * 2 + j % 3], lit: 0 });
  }
});
const BULBS = [];
{
  const steps = 1600, lengths = [0], count = 128;
  for (let i = 1; i <= steps; i++) lengths.push(lengths[i - 1] + coneRadius(garlandAt(i / steps).level) * GARLAND_TURNS * TAU / steps + 0.0012);
  for (let n = 0, i = 0; n < count; n++) { while (lengths[i] < lengths[steps] * n / (count - 1) && i < steps) i++; const g = garlandAt(i / steps); BULBS.push({ ...g, map: mapRadius(g.level, g.th), cone: coneRadius(g.level), a: (n * 7.13) % TAU, s: 0.7 + (n * 0.618 % 1) * 1.5 }); }
}

export function createWorld(G) {
  const { gl, use, draw, many, shape, loose, target } = G;
  for (const k in PROGRAMS) G.program(k, PROGRAMS[k]);
  const M = {}, tube = new Mesh(8192);
  let T = {}, targets = null, size = [0, 0], samples = 4, shadowT, shadowV, villageShadowReady = false, hasAll = false, canStart = false;
  const quality = { blur: true, bloom: 5 };

  // ---------- shapes built here ----------
  const quad = shape(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), new Uint32Array([0, 1, 2, 0, 2, 3]), [[0, 2, 0]], 2);
  const flat = shape(new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), new Uint32Array([0, 1, 2, 0, 2, 3]), [[0, 2, 0]], 2);
  const globe = (a, b) => {
    const v = [], ix = [];
    for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const p = j / b * Math.PI, t = i / a * TAU; v.push(Math.sin(p) * Math.cos(t), Math.cos(p), Math.sin(p) * Math.sin(t)); }
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const o = j * (a + 1) + i; ix.push(o, o + 1, o + a + 1, o + 1, o + a + 2, o + a + 1); }
    return shape(new Float32Array(v), new Uint32Array(ix), [[0, 3, 0]], 3);
  };
  const ball = globe(48, 30), bead = globe(20, 13), seed = globe(7, 5);
  const tree = (() => {
    // Each layer is a ring that reaches just under the next one; the topmost comes first so that it hides the rest early.
    const S = 224, v = [], ix = []; let n = 0;
    for (let k = LEVELS - 1; k >= 0; k--) {
      const base = n;
      for (let i = 0; i <= S; i++) {
        const a = i / S * TAU, h = 1e-3, m = mapRadius(k, a), t = treeRadius(k, a), dm = (mapRadius(k, a + h) - mapRadius(k, a - h)) / (2 * h), dt = (treeRadius(k, a + h) - treeRadius(k, a - h)) / (2 * h);
        for (const [kind, inset] of [[0, 0], [1, 0], [2, 0], [2, 0.035]]) { v.push(a, m, t, k, dm, dt, kind, inset); n++; }
        v.push(a, k === LEVELS - 1 ? 0 : Math.max(0, Math.min(mapRadius(k + 1, a) - 0.012, m - 0.036)), k === LEVELS - 1 ? 0 : Math.max(0, Math.min(treeRadius(k + 1, a) - 0.012, t - 0.036)), k, 0, 0, 2, 9); n++;
      }
      for (let i = 0; i < S; i++) { const p = base + i * 5, q = p + 5; ix.push(p, p + 1, q + 1, p, q + 1, q, p + 2, p + 3, q + 3, p + 2, q + 3, q + 2, p + 3, p + 4, q + 4, p + 3, q + 4, q + 3); }
    }
    return shape(new Float32Array(v), new Uint32Array(ix), [[0, 4, 0], [1, 4, 4]], 8);
  })();
  const small = new Mesh(4096);                 // the star, the bauble cap and the whiskers never change shape
  M.star = (() => {
    const m = new Mesh(256), z = 0.30;
    for (let i = 0; i < 16; i++) for (const f of [1, -1]) {
      const tip = i >> 1, a = tip * TAU / 8 + Math.PI / 2, side = i & 1 ? 1 : -1, R = tip & 1 ? 0.56 : 1, w = 0.26;
      const A = [0, 0, f * z], B = [Math.cos(a) * R, Math.sin(a) * R, 0], C = [Math.cos(a + side * TAU / 16) * w, Math.sin(a + side * TAU / 16) * w, 0];
      let nn = norm(cross(sub(B, A), sub(C, A))); const flip = nn[2] * f < 0; if (flip) nn = nn.map(q => -q);
      const c = side > 0 ? [1, 0.93, 0.74] : [0.95, 0.66, 0.24];
      const id = [A, B, C].map(p => m.vertex(...p, ...nn, ...c, side > 0 ? 0.6 : 0.34, 1, 1, 0, 0.5, 0.5)); flip ? m.triangle(id[0], id[2], id[1]) : m.triangle(...id);
    }
    return G.mesh(m.pack());
  })();
  const paint = (p, c) => [...p, c];
  /* A stack of discs threaded along a curve: tails, paws, ribbons, whiskers. */
  function thread(m, pts, radii, colours, { sides = 12, glow = 0, line = 1 } = {}) {
    let ref = [0, 0, 1];
    for (let i = 0; i < pts.length - 1; i++) {
      const A = pts[i], B = pts[i + 1], t = norm(sub(B, A)); if (Math.abs(dot(ref, t)) > 0.94) ref = Math.abs(t[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
      const u = norm(cross(t, ref)), v = cross(t, u); ref = cross(u, t);
      const r = radii[i], c = colours[i], L = [];
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * TAU, n = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a)), p = add(A, n, r), q = add(B, n, r), s = [-t[0], -t[1], -t[2]];
        L.push([m.vertex(...p, ...n, ...c, glow, 1, 0.85, line, 0, i), m.vertex(...q, ...n, ...c, glow, 1, 0.95, line, 0, i + 0.999),
          m.vertex(...q, ...t, ...c, glow, 0.1, 0.8, line, 0, 0.5), m.vertex(...p, ...s, ...c, glow, 0.1, 0.6, line, 0, 0.5)]);
      }
      const ma = m.vertex(...A, -t[0], -t[1], -t[2], ...c, glow, 1, 0.5, line, 0, 0.5), mb = m.vertex(...B, ...t, ...c, glow, 1, 0.7, line, 0, 0.5);
      for (let k = 0; k < sides; k++) { const a = L[k], b = L[k + 1]; m.quad(a[0], a[1], b[1], b[0]); m.triangle(mb, a[2], b[2]); m.triangle(ma, b[3], a[3]); }
    }
  }
  M.whiskers = (() => {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const P = [], R = [], C = [], y = 0.215 - i * 0.03; for (let k = 0; k <= 7; k++) { const t = k / 7; P.push([s * (0.14 + t * 0.52), y + (0.09 - i * 0.075) * t - 0.10 * t * t, 0.56 - 0.24 * t * t]); R.push(0.0045 * (1 - t * 0.7)); C.push([1, 0.98, 0.94]); }
      thread(small, P, R, C, { sides: 4, line: 0 });
    }
    return G.mesh(small.pack());
  })();

  // ---------- things that arrive from the worker ----------
  const village = plan();
  function add_(name, data) {
    M[name] = G.mesh(data);
    const inst = (list, dyn) => many(M[name], new Float32Array(list), 8, [[5, 4, 0], [6, 4, 4]], dyn);
    if (name === 'cottage') T.cottages = inst(village.houses.flatMap(h => [h.x, h.y + 3.5 * h.s, h.z, h.s, ...h.tint, h.yaw]));
    if (name === 'panes') T.panes = inst(village.houses.flatMap(h => [h.x, h.y + 3.5 * h.s, h.z, h.s, -1, 0, 0, h.yaw]));
    if (name === 'ears') T.ears = inst(village.houses.flatMap(h => [h.x, h.y + 3.5 * h.s, h.z, h.s, -1, 0, 0, h.yaw]));
    if (name === 'pine') T.pines = inst(village.pines.flatMap(p => [p.x, p.y, p.z, p.s, -1, 0, 0, p.yaw]));
    if (name === 'lamp') T.lamps = inst(village.lamps.flatMap(p => [p.x, p.y, p.z, p.s, -1, 0, 0, 0]));
    if (name === 'church') T.church = inst([CHURCH.x, ground(CHURCH.x, CHURCH.z) + 0.003, CHURCH.z, 0.0046, -1, 0, 0, 0.75]);
    if (name === 'villager') T.skaters = inst(new Array(8 * 9).fill(0), true);
    if (name === 'loco') T.loco = inst(new Array(8).fill(0), true);
    if (name === 'carriage') T.cars = inst(new Array(8 * 5).fill(0), true);
    canStart = ['table', 'board', 'room', 'catHead', 'catBodyRest'].every(k => M[k]);
    hasAll = ['room', 'terrain', 'cottage', 'pine', 'catHead', 'catBody', 'church', 'shell', 'panes'].every(k => M[k]);
  }
  const balls = many(bead, new Float32Array(8), 8, [[5, 4, 0], [6, 4, 4]], true), bulbs = many(seed, new Float32Array(8), 8, [[5, 4, 0], [6, 4, 4]], true);
  const sprites = many(quad, new Float32Array(12), 12, [[5, 4, 0], [6, 4, 4], [7, 4, 8]], true);
  let snowSeed = 7; const rnd = () => { snowSeed = (snowSeed * 16807) % 2147483647; return snowSeed / 2147483647; };
  const snow = many(quad, new Float32Array(Array.from({ length: 1500 * 4 }, rnd)), 4, [[5, 4, 0]]);
  const sheetTex = G.texture(drawSheet()), overTex = G.texture(drawOverlay());
  const redrawSheet = () => { sheetTex.set(drawSheet()); overTex.set(drawOverlay()); };
  shadowT = target(2048, 2048, { colour: false, shadow: true }); shadowV = target(2048, 2048, { colour: false, shadow: true });

  function resize(w, h, ms) {
    samples = Math.min(ms, gl.getParameter(gl.MAX_SAMPLES));
    if (targets) for (const t of [targets.ms, targets.sharp, targets.blur, ...targets.mips]) t.free();
    const mips = []; let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); mips.push(target(a, b)); }
    targets = { ms: target(w, h, { samples: Math.max(1, samples) }), sharp: target(w, h, { depth: true }), blur: target(Math.max(2, w >> 1), Math.max(2, h >> 1)), mips };
    size = [w, h];
  }

  // ---------- light ----------
  const KEY_T = norm([-0.42, 0.80, 0.46]), KEY_V = norm([-0.55, 0.62, 0.50]);
  function ortho(dir, centre, half, depth) {
    const back = dir, right = norm(cross([0, 1, 0], back)), up = cross(back, right), pos = add(centre, back, depth), m = new Float32Array(16);
    for (let i = 0; i < 3; i++) { m[i * 4] = right[i] / half; m[i * 4 + 1] = up[i] / half; m[i * 4 + 2] = -back[i] / depth; }
    m[12] = -dot(right, pos) / half; m[13] = -dot(up, pos) / half; m[14] = dot(back, pos) / depth - 1; m[15] = 1; return m;
  }
  const LIGHT_T = ortho(KEY_T, [-0.4, 1.2, 0], 4.4, 9), LIGHT_V = ortho(KEY_V, [0, -0.25, 0], 1.02, 2);
  function rigT(s, m, shadows, v = 0) {
    const f = s.flicker, day = 1 - m, g = m * (v === 5 ? 0.3 : 1);
    return {
      uKeyDir: KEY_T, uKey: mix3([0.98, 0.80, 0.60], [0.66, 0.58, 0.47], day), uSky: mix3([0.15, 0.20, 0.33], [0.20, 0.21, 0.25], day), uFloor: mix3([0.10, 0.07, 0.07], [0.12, 0.09, 0.08], day),
      uPt: [FIRE.x, FIRE.y + 0.6, FIRE.z + 1.2, 3.6, 0, 1.25, 0, 0.95, 4.7, 3.4, ROOM.z0 + 0.9, 4.0],
      uPtCol: [2.9 * f, 1.12 * f, 0.30 * f, 1.10 * g, 0.62 * g, 0.24 * g, 0.22, 0.40, 0.85], uHaze: [0.02, 0.025, 0.05, 0.004],
      uShadowM: LIGHT_T, uShadow: shadowT.depth, uShadowOn: shadows, uShadowPx: 8.8 / 2048, uFire: f, uTime: s.time, uTint: [1, 1, 1], uGlow: 2.6, uAlpha: 1, uDim: 1, uPool: [-0.4, 0.6, 0.2, 6.2],
    };
  }
  function rigV(s, unit) {                      // unit: how many frame units one village unit is
    const o = unit === 1 ? [0, 0, 0] : HOME.t, k = p => p.map((v, i) => (v - o[i]) * unit);
    return {
      uKeyDir: KEY_V, uKey: [0.62, 0.76, 1.20], uSky: [0.20, 0.29, 0.56], uFloor: [0.11, 0.13, 0.27],
      uPt: [...k([0, HOUSE.y + 0.012, 0.062]), 0.03 * unit, ...k([CHURCH.x + 0.03, -0.27, CHURCH.z + 0.05]), 0.03 * unit, ...k([0, -0.38, 0.35]), 0.05 * unit],
      uPtCol: [0.95, 0.50, 0.19, 1.2, 0.66, 0.25, 0.55, 0.32, 0.14], uHaze: [0.040, 0.042, 0.090, 0.42 / unit],
      uShadowM: unit === 1 ? LIGHT_V : homeLight, uShadow: shadowV.depth, uShadowOn: 1, uShadowPx: 2.04 / 2048 * unit, uTime: s.time, uTint: [1, 1, 1], uGlow: 2.4, uAlpha: 1, uDim: 1, uPool: [0, 0, 0, 1e6],
    };
  }
  const homeLight = (() => { const a = LIGHT_V, h = mat4(HOME), o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * h[c * 4 + k]; return o; })();

  // ---------- the cat ----------
  const looks = new Map();
  /* where: 0 sitting by the tree, 1 leaning in until its nose touches the glass. eyes: the point it watches, in table units. */
  function catPose(key, s, { pos, yaw, scale = 1, bend = [0, 0, 0], eyes, wide = 0, hello = 0, dt = s.dt, limit = 1.05 }) {
    const base = frame(pos, Ry(yaw), scale), neck = add(NECK, bend), pivot = point(base, neck);
    const d = rotT(base.R, sub(eyes, point(base, add(neck, [0, 0.36, 0.1])))), flatLen = Math.hypot(d[0], d[2]);
    let hy = clamp(Math.atan2(d[0], d[2]), -limit, limit), hp = clamp(Math.atan2(d[1], flatLen), -0.55, 0.75);
    // Greeting whoever looks straight down: face up, chin towards the bottom of the screen.
    hy = mix(hy, 0.12, hello); hp = mix(hp, 1.22, hello);
    const old = looks.get(key), k = old ? 1 - Math.exp(-dt * 5) : 1; if (old) { hy = mix(old[0], hy, k); hp = mix(old[1], hp, k); } looks.set(key, [hy, hp]);
    const roll = 0.10 * Math.sin(s.time * 0.37 + key) * (1 - wide * 0.6) + wide * 0.05, breathe = 0.012 * Math.sin(s.time * 1.9 + key);
    const head = frame(point(base, add(neck, [0, breathe, 0])), mulR(base.R, mulR(Ry(hy), mulR(Rx(-hp), Rz(roll)))), scale);
    const gaze = [-1, 1].map(e => { const g = norm(rotT(head.R, sub(eyes, point(head, [e * EYE.x, EYE.y, EYE.z])))), a = 0.62; const flatg = Math.hypot(g[0], g[1]), lim = Math.sin(a); return g[2] > 0 && flatg < lim ? g : norm([g[0] / (flatg || 1) * lim, g[1] / (flatg || 1) * lim, Math.cos(a)]); });
    const beat = mod(s.time + key * 1.7, 5.3), lid = Math.max(mix(0.16, 0.02, wide), beat < 0.16 ? Math.sin(beat / 0.16 * Math.PI) : 0);
    return { base, head, bend, gaze, lid, pupil: clamp(0.35 + wide * 0.5 + 0.06 * Math.sin(s.time * 0.8), 0, 1), pivot };
  }
  function drawCat(c, view, rig, { hat = false, low = false, paw = null, fine = 14, sy = 1, dim = 1, tail = 1, veil = 1, s }) {
    const busy = paw && paw.k > 0.02, body = low ? M.catBodyLow : busy ? M.catBody : M.catBodyRest || M.catBody, head = low ? M.catHeadLow : M.catHead; if (!body || !head) return;
    const U = { ...view, ...rig, uDim: dim, uAlpha: veil };
    use('paperBend', U, { uModel: mat4(c.base, sy), uBend: [...c.bend, 1.45] }); draw(body);
    const H = sy === 1 ? c.head : c.head, hm = mat4(H, 1); if (sy !== 1) { hm[4] *= sy; hm[5] *= sy; hm[6] *= sy; hm[13] *= sy; hm[1] *= sy; hm[9] *= sy; }
    use('paper', U, { uModel: hm }); draw(head); if (!low) draw(M.whiskers);
    if (hat && M.santaHat) { use('paper', { uModel: mat4(compose(H, frame([0.04, 0.70, 0.02], mulR(Rz(-0.14), Rx(-0.10)), 0.96))) }); draw(M.santaHat); }
    [-1, 1].forEach((e, i) => { const em = mat4(compose(H, frame([e * EYE.x, EYE.y, EYE.z], undefined, EYE.r))); if (sy !== 1) for (const j of [1, 5, 9, 13]) em[j] *= sy; use('eye', U, { uModel: em, uGaze: c.gaze[i], uLid: c.lid, uPupil: c.pupil, uIris: [0.55, 0.66, 0.10], uLidCol: GINGER, uShine: c.shine || 0 }); draw(ball); });
    if (sy < 0.98) return;
    // Tail and paw are rebuilt every frame.
    tube.nv = tube.ni = 0;
    if (tail) {
      const P = [], R = [], C = []; let p = [-0.10, 0.13, -0.66], n = low ? 18 : 34, az = 3.7, el = 0.05;
      for (let i = 0; i <= n; i++) { const t = i / n; P.push(point(c.base, p)); R.push(c.base.s * 0.105 * (1 - 0.35 * t) * (i === n - 1 ? 0.7 : 1)); C.push(t > 0.86 ? CREAM : Math.sin(t * 46) > 0.35 ? STRIPE : GINGER);
        az += (1.55 / n) * (0.4 + 0.9 * Math.sin(s.time * 0.9 - t * 2.6 + c.base.t[0])); el = mix(0.02, 1.35 + 0.35 * Math.sin(s.time * 1.3 - t * 3), smooth(0.25, 1, t)); const q = 1.75 / n; p = add(p, [Math.sin(az) * Math.cos(el) * q, Math.sin(el) * q, Math.cos(az) * Math.cos(el) * q]); }
      thread(tube, P, R, C, { sides: low ? 8 : 14 });
    }
    if (busy && !low) {
      const rest = point(c.base, [0.17, 0.10, 0.50]), sh = point(c.base, add([0.19, 0.95, 0.24], c.bend, 0.55)), hand = mix3(rest, paw.at, paw.k);
      const mid = add(mix3(sh, hand, 0.5), rot(c.base.R, [0.12 * c.base.s, -0.20 * paw.k * c.base.s, 0.17 * c.base.s]), 1), P = [], R = [], C = [], n = fine > 20 ? 54 : 30;
      for (let i = 0; i <= n; i++) { const t = i / n, a = mix3(sh, mid, t), b = mix3(mid, hand, t); P.push(mix3(a, b, t)); R.push(c.base.s * (t > 0.86 ? 0.135 - Math.abs(t - 0.94) * 0.35 : mix(0.165, 0.112, t / 0.86))); C.push(t > 0.74 ? CREAM : Math.sin(t * 30) > 0.3 ? STRIPE : GINGER); }
      thread(tube, P, R, C, { sides: fine });
    }
    use('paper', U, { uModel: mat4(identity()) }); draw(loose(tube));
  }

  // ---------- the table and everything on it ----------
  function globeFrame(s, m) {
    const a = s.swing[0] * m, b = s.swing[1] * m, pivot = [GLOBE.x, GLOBE.y + 0.42, GLOBE.z - 0.12], R = mulR(Rz(a), Rx(b));
    const hung = add(pivot, rot(R, [0, -0.42, 0.12])), lying = [0.86, GLOBE.r + 0.002, 0.90], k = smooth(0.12, 1, m), at = mix3(lying, hung, k);
    return frame([at[0], at[1] + Math.sin(k * Math.PI) * 0.10, at[2]], mulR(R, Ry(TURN)), GLOBE.r);
  }
  function sprite(list, x, y, z, r, c, a, kind, spin = 0, aspect = 1, sd = 0) { list.push(x, y, z, r, c[0], c[1], c[2], a, kind, spin, aspect, sd); }
  function pushSprites(list, view, s, blend) {
    if (!list.length) return; sprites.update(new Float32Array(list)); use('sprite', view, { uTime: s.time }); draw(sprites);
  }
  function viewOf(cam, F, lens, near, far) { const c = camIn(cam, F); return { uVP: viewProjection(c, near / F.s, far / F.s, lens), uEye: c.pos, uRight: c.right, uUp: c.up, cam: c }; }

  /* Where whoever sits at the table is sitting: upright, craning over the flat map, or with its nose against the glass. */
  function seatAt(q) {
    const peer = peering(q), hello = smooth(-0.10, -0.03, q) * smooth(0.11, 0.035, q);
    return { peer, hello, pos: mix3(mix3([-2.30, -0.1, -0.30], [-1.86, -0.1, -0.30], hello), [-1.86, -0.04, 1.02], peer), yaw: mix(mix(0.42, 0.06, hello), 1.53, peer), bend: [0.40 * hello, -0.66 * peer - 0.10 * hello, 0.66 * peer + 0.48 * hello], wide: Math.max(peer, 0.6 * hello) };
  }
  /* Everything in one table frame. outer: this world is only scenery behind the glass or outside a window. */
  function drawTable(s, n, q, F, near, far, { outer = false, shadows = 1, room = true }) {
    const v = variant(n), view = viewOf(s.cam, F, s.lens, near, far), m = smooth(0.03, 0.125, q), rig = rigT(s, m, shadows, v), E = view.cam.pos, dim = outer ? 0.9 : 1, veil = outer ? mix(1, 0.34, s.open ?? 1) : 1;
    const lights = m * m * (0.86 + 0.14 * Math.sin(s.time * 1.7)) * (1 + s.pulse * 0.8);
    gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const I = mat4(identity());
    // Nearest things first: what they cover is then never shaded.
    const lean = frame([0, 0, 0], mulR(Rz(-s.sway * 0.075), Rx(s.sway * 0.03)));
    const treeSet = { uE: m, uRise: m, uSnow: s.snow, uLights: lights, uOver: overTex.t, uDim: dim };
    gl.disable(gl.CULL_FACE); if (v !== 5) { use('tree', view, rig, treeSet, { uModel: mat4(lean), uBend: [0, 0, 0, 9] }); draw(tree); }

    // Who sits at the table, and where. It leans in when the camera is about to enter the glass.
    const sit = seatAt(q), { peer } = sit, watch = outer || q > 0.44 ? mix3([GLOBE.x, GLOBE.y, GLOBE.z], E, 0.92) : s.look && Math.abs(q) < 0.3 ? s.look(E) : E;
    const seat = { ...sit, eyes: watch }, own = z => frame(seat.pos, Ry(seat.yaw + (z ? 0.1 * Math.sin(s.time * 1.1) : 0)), 0.74), nod = [0, -0.75 * peer, 1.05 * peer];
    const treeEye = e => { const k = smooth(0.05, 2.6, 1.62) ** 2; return [e * 0.20 + nod[0] * k, 1.62 + nod[1] * k, 0.44 + nod[2] * k]; };
    // Someone is looking in at the window. One eye is all that fits.
    if (s.spy) {
      const face = norm(sub(E, s.spy.at)); seat.yaw += s.spy.k * mod(Math.atan2(face[0], face[2]) - seat.yaw + Math.PI, TAU) - s.spy.k * Math.PI; seat.dt = 9;
      const from = seat.pos; for (let i = 0; i < 4; i++) { const at = v === 5 ? point(own(), treeEye(1)) : point(catPose(n * 10, s, seat).head, [EYE.x, EYE.y, EYE.z]); seat.pos = add(seat.pos, sub(s.spy.at, at)); }
      seat.pos = mix3(from, seat.pos, s.spy.k);
    }
    const bat = s.bat, tap = mix3([-0.62, 1.32, 0.42], [GLOBE.x - 0.24, GLOBE.y + 0.08, GLOBE.z + 0.02], peer), paw = bat.k > 0.001 ? { at: mix3(add(tap, [-0.45, 0.55, 0.1]), tap, bat.hit), k: bat.k } : null;
    gl.enable(gl.CULL_FACE);
    if (v !== 5) { const c = catPose(n * 10, s, seat); c.shine = outer ? 0.9 : 0; drawCat(c, view, rig, { hat: v === 1, paw, fine: outer ? 44 : 18, veil, dim, s }); }
    if (v === 4) {
      [[[7.2, -1.42, -3.2], -0.65, 1.7], [[-7.4, 3.24, -6.9], 0.5, 0.85], [[-3.7, 3.24, -6.9], 0.15, 0.85], [[4.7, 0.42, -7.7], -0.2, 0.9], [[9.3, 5.65, -7.2], -0.6, 0.9], [[-3.6, -0.1, 1.5], 0.9, 0.62], [[1.75, -0.1, -1.7], -0.35, 0.8], [[2.95, -0.1, 0.35], -0.9, 0.55]]
        .forEach(([pos, yaw, scale], i) => { if (i < 5 && !room) return; drawCat(catPose(n * 10 + 1 + i, s, { pos, yaw, scale, eyes: E }), view, rig, { low: true, dim, s }); });
    }
    // Houses are cats here, and so is everything else that has a front.
    if (v === 3 && M.ears) for (const [x, y, z, k, turn] of [[0, 0.34 * m, 0, 0.078 * m, 0], [1.9, -0.055, -0.10, 0.031, -0.12], [2.35, 0.02, 1.35, 0.029, -0.3]]) {
      if (k > 0.004) { use('paper', view, rig, { uModel: mat4(compose(x ? identity() : lean, frame([x, y, z], Ry(turn), k))), uDim: dim, uGlow: 1.6 }); draw(M.ears); }
    }
    if (v === 5) {
      // The cat is the tree. The tree is the cat.
      const cat = catPose(n * 10, s, { pos: [0, 0, -0.18], yaw: 0, scale: 1.42, eyes: E }); cat.base.R = mulR(lean.R, cat.base.R);
      drawCat(cat, view, rig, { sy: Math.max(m, 0.012), dim, s });
      const t = catPose(n * 10 + 1, s, { ...seat, pos: add(seat.pos, [0.05, 0, 0]), scale: 0.72, bend: [0, 0, 0] });
      const me = own(!s.spy);
      gl.disable(gl.CULL_FACE); use('tree', view, rig, { ...treeSet, uE: 1, uRise: 1, uLights: 0.25, uSnow: 44, uModel: mat4(me), uAlpha: veil, uBend: [...nod, 2.6] }); draw(tree); gl.enable(gl.CULL_FACE);
      for (const e of [-1, 1]) {
        const at = point(me, treeEye(e)), Ry_ = frame(at, me.R, 0.155), g = norm(rotT(me.R, sub(watch, at)));
        use('eye', view, rig, { uModel: mat4(Ry_), uGaze: g[2] > 0.3 ? g : [0, 0, 1], uLid: t.lid * 0.9, uPupil: 1, uIris: [0.75, 0.72, 0.62], uLidCol: [0.12, 0.33, 0.25], uShine: outer ? 1.5 : 0.6, uAlpha: veil, uDim: dim }); draw(ball);
      }
      const k2 = smooth(0.05, 2.6, 2.7) ** 2, tip = point(me, [nod[0] * k2, 2.82 + nod[1] * k2, nod[2] * k2]);
      use('paper', view, rig, { uModel: mat4(frame(tip, me.R, 0.13)), uGlow: 2, uDim: dim }); draw(M.star);
      if (paw) { tube.nv = tube.ni = 0; const a = point(me, [0.3, 1.1, 0.3]), P = [], R = [], C = []; for (let i = 0; i <= 16; i++) { const t2 = i / 16; P.push(mix3(a, mix3(a, paw.at, paw.k), t2)); R.push(0.03 + 0.13 * Math.abs(Math.sin(t2 * 9)) * (1 - t2 * 0.4)); C.push([0.13, 0.38, 0.28]); } thread(tube, P, R, C); use('paper', view, rig, { uModel: I, uDim: dim }); draw(loose(tube)); }
    }

    // Baubles, star, bulbs. On the map they are beads lying on the footpath.
    const list = [], catR = l => mix(1.02, 0.60, smooth(0.15, 0.95, l / 49));
    const place = (level, th, map, cone) => { const r = v === 5 ? mix(map, catR(level) * 0.99, m) : mix(map, cone, m), y = level * DZ * m * (v === 5 ? 0.70 : 1); return point(lean, [Math.cos(th) * r, y, Math.sin(th) * r]); };
    if (!outer || v !== 5) for (const b of BAUBLES) {
      const r = mix(0.026, 0.066, m) * (1 + 0.25 * b.lit), p = place(b.level, b.th, mapRadius(b.level, b.th), coneRadius(b.level) + 0.02);
      const sw = s.sway * 0.05 * m; b.at = [p[0] + sw * Math.cos(b.th * 3), p[1] - 0.075 * m + r * (1 - m) + 0.034 * (1 - m), p[2] + sw]; b.r = r;
      list.push(...b.at, r, ...b.colour, b.lit * 1.5);
      if (m > 0.5) list.push(b.at[0], b.at[1] + r * 1.02, b.at[2], r * 0.24, 0.85, 0.65, 0.28, 0);
    }
    const tiny = []; for (const b of BULBS) { const p = place(b.level, b.th, b.map, b.cone + 0.01); b.at = p; if (m > 0.03) tiny.push(p[0], p[1], p[2], 0.0125 * m, 1, 0.86, 0.55, 1.5 * lights * b.power); }
    use('ball', view, rig, { uModel: I, uDim: dim }); if (list.length) { balls.update(new Float32Array(list)); draw(balls); } if (tiny.length) { bulbs.update(new Float32Array(tiny)); draw(bulbs); }
    const G_ = globeFrame(s, m), top = v === 5 ? point(lean, [0, mix(0.05, 3.45, m), 0.1]) : point(lean, [0, HEIGHT * m + 0.15 * smooth(0.4, 1, m), 0]);
    if (m > 0.35) { use('paper', view, rig, { uModel: mat4(frame(top, Ry(Math.sin(s.time * 0.5) * 0.35), 0.20 * smooth(0.35, 1, m))), uGlow: 2.6, uDim: dim }); draw(M.star); }

    // The glass bauble hangs on a ribbon.
    if (!outer) {
      tube.nv = tube.ni = 0; const up = p => point(G_, p), gold = [0.86, 0.66, 0.30];
      thread(tube, [up([0, 0.975, 0]), up([0, 1.10, 0]), up([0, 1.19, 0])], [0.036, 0.022], [gold, gold], { sides: 20 });
      if (m > 0.4) { const a = up([0, 1.17, 0]), b = v === 5 ? [GLOBE.x - 0.02, 1.52, 0.72] : point(lean, [GLOBE.x * 0.8, 1.44, 0.60]), P = [], R = [], C = []; for (let i = 0; i <= 10; i++) { P.push(mix3(a, b, i / 10)); R.push(0.0075); C.push(RED); } thread(tube, P, R, C, { sides: 6, line: 0.4 }); }
      use('paper', view, rig, { uModel: I }); draw(loose(tube));
    }

    gl.disable(gl.CULL_FACE); use('sheet', view, rig, { uModel: I, uRect: [0, 0, BOARD, BOARD], uOver: sheetTex.t, uE: m, uLights: lights, uDim: dim }); draw(flat); gl.enable(gl.CULL_FACE);
    if (M.table) { use('paper', view, rig, { uModel: I, uDim: dim }); draw(M.board); draw(M.table); if (room && M.room) { use('paper', { uDim: 1 }); draw(M.room); } }

    // Light that has no surface.
    const add_ = [], fire = s.flicker;
    if (m > 0.02) for (const b of BULBS) { const far_ = 1; sprite(add_, ...b.at, 0.085 * (0.8 + 0.5 * b.power), [1, 0.60, 0.24], 0.55 * lights * b.power * far_, 0); }
    if (m > 0.35) sprite(add_, top[0], top[1], top[2], 0.62, [1, 0.72, 0.34], 0.62 * smooth(0.35, 1, m) * (1 + 0.4 * s.pulse), 0);
    if (room) {
      for (let i = 0; i < 5; i++) sprite(add_, FIRE.x + (i - 2) * 0.36, FIRE.y + 0.95 + 0.1 * (i % 2), FIRE.z + 0.35 + (i % 3) * 0.12, 0.50, [1, 1, 1], 0.62, 3, 0, 1.55, i * 0.37 + 0.1);
      sprite(add_, FIRE.x, FIRE.y + 0.8, FIRE.z + 0.9, 3.4, [1, 0.42, 0.13], 0.16 * fire, 0);
      for (const [dx, h] of [[-2.5, 0.9], [-2.05, 0.6], [2.4, 0.75]]) sprite(add_, FIRE.x + dx, 3.44 + h, -6.9, 0.42, [1, 0.62, 0.25], 0.7 * fire, 0);
    }
    sprite(add_, 2.6, 0.80, -1.25, 0.10, [1, 1, 1], 2.4, 3, 0, 1.9, 0.77); sprite(add_, 2.6, 0.82, -1.25, 0.5, [1, 0.6, 0.25], 0.5 * fire, 0);
    const soft = [];
    for (let i = 0; i < 4; i++) { const t = mod(s.time * 0.16 + i / 4, 1); sprite(soft, 2.35 + 0.06 * Math.sin(t * 7 + i), 0.5 + t * 0.8, 1.35, 0.10 + t * 0.16, [0.55, 0.58, 0.66], 0.20 * Math.sin(t * Math.PI), 4, t * 2, 1, i * 0.3); }
    if (!outer) for (const f of s.burst) sprite(soft, ...f.p, f.r, [0.95, 0.98, 1], clamp(f.p[1] * 4 + 0.4, 0, 0.95), 1);
    return { view, G: G_, soft, add: add_, m, fish: v === 2 };
  }
  function glowing(s, o) {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    pushSprites(o.soft, o.view, s);
    // In the world where it snows fish, it snows them indoors as well.
    if (o.fish) { use('snow', o.view, { uTime: s.time * 1.6, uStir: s.stir * 0.6, uFish: 1, uBall: [-0.4, 1.9, -0.6, 4.6], uSize: [0.017, 0, 0.02], uBoxC: [0, 0, 0], uBoxH: [0, 0, 0], uFloorY: 0.42 }); snow.n = 420; draw(snow); snow.n = 1500; }
    pushSprites(o.add, o.view, s); gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ---------- the village ----------
  function moveVillage(s) {
    if (T.skaters) { const a = []; for (let i = 0; i < 9; i++) { const t = s.time * (0.32 + 0.05 * (i % 3)) * (i % 4 === 3 ? -1 : 1) + i * 0.7, r = LAKE.r * (0.35 + 0.5 * ((i * 0.618) % 1)), e = 0.85; const x = LAKE.x + Math.cos(t) * r, z = LAKE.z + Math.sin(t) * r * e, d = i % 4 === 3 ? -1 : 1; a.push(x, -0.447, z, 0.0072, -1, 0, 0, Math.atan2(-Math.sin(t) * d, Math.cos(t) * e * d)); } T.skaters.update(new Float32Array(a)); }
    if (T.loco && T.cars) {
      const on = (t, k, c) => [Math.cos(t) * TRACK, TRACK_Y + 0.002, Math.sin(t) * TRACK, k, ...c, Math.atan2(Math.sin(t), -Math.cos(t)) + Math.PI / 2 + Math.PI], t = -s.time * 0.10;
      T.loco.update(new Float32Array(on(t, 0.0135, [1, 1, 1]))); const a = []; [[0.80, 0.24, 0.16], [0.88, 0.66, 0.26], [0.20, 0.42, 0.40], [0.80, 0.24, 0.16], [0.88, 0.66, 0.26]].forEach((c, i) => a.push(...on(t + 0.0475 * (i + 1), 0.0135, c))); T.cars.update(new Float32Array(a));
    }
  }
  function villageSolids(use_, many_, set, v) {
    const I = mat4(identity());
    use_('paper', set, { uModel: I }); if (M.terrain) draw(M.terrain);
    use_('paperMany', set, { uModel: I }); for (const k of ['cottages', 'pines', 'lamps', 'church', 'loco', 'cars']) if (T[k]) draw(T[k]);
    if (v === 3 && T.ears) draw(T.ears);
    if (T.skaters) draw(T.skaters);
  }
  function drawVillage(s, n, F, near, far, { inside }) {
    const v = variant(n), view = viewOf(s.cam, F, s.lens, near, far), rig = rigV(s, 1);
    gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    villageSolids(use, null, { ...view, ...rig }, v);
    if (T.panes) { use('paperMany', view, rig, { uModel: mat4(identity()) }); draw(T.panes); }
    const H = compose(F, HOME), hv = viewOf(s.cam, H, s.lens, near, far), hr = rigV(s, 1 / HOUSE.s), d = len(sub(hv.cam.pos, [0, 1.5, 4]));
    use('paper', hv, hr, { uModel: mat4(identity()) }); if (M.shell) draw(M.shell); if (v === 3 && M.ears) draw(M.ears);
    return { v, view, H, hv, hr, d, F, inside };
  }
  function villageAir(s, o) {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const pane = smooth(26, 75, o.d); if (pane > 0.004 && M.panes) { gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); use('paper', o.hv, o.hr, { uModel: mat4(identity()), uAlpha: pane }); draw(M.panes); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    const soft = [], add_ = [];
    const smoke = (x, y, z, k, id) => { for (let i = 0; i < 4; i++) { const t = mod(s.time * 0.11 + i / 4 + id * 0.37, 1); sprite(soft, x + (0.8 * t * t + 0.1 * Math.sin(t * 9 + id)) * 14 * k, y + t * 16 * k, z, (0.7 + t * 2.6) * k, [0.20, 0.23, 0.33], 0.34 * Math.sin(Math.PI * Math.sqrt(t)), 4, t * 3 + id, 1, (id * 0.21) % 1); } };
    village.houses.forEach((h, i) => { if (i % 3) return; const p = [FIRE.x, 22.5, ROOM.z0 + 1.2], c = Math.cos(h.yaw), n = Math.sin(h.yaw); smoke(h.x + (p[0] * c + p[2] * n) * h.s, h.y + p[1] * h.s, h.z + (-p[0] * n + p[2] * c) * h.s, h.s, i); });
    if (o.d > 14) smoke(HOUSE.x + FIRE.x * HOUSE.s, HOUSE.y + 19.5 * HOUSE.s, HOUSE.z + (ROOM.z0 + 1.2) * HOUSE.s, HOUSE.s, 5);
    if (o.d > 14) for (const l of village.lamps) sprite(add_, l.x, l.y + 4.6 * l.s, l.z, 0.013, [1, 0.62, 0.26], 0.42, 0);
    pushSprites(soft, o.view, s); pushSprites(add_, o.view, s);
    const c = o.view.cam.pos;
    use('snow', o.view, { uTime: s.time, uStir: s.stir, uFish: o.v === 2 ? 1 : 0, uBall: [0, 0, 0, 1], uSize: o.inside ? [0.0034, 0.0009, 0.0085] : [0.0040, 0, 0.0085], uBoxC: [HOUSE.x, HOUSE.y + 0.018, HOUSE.z + 0.002], uBoxH: [0.053, 0.052, 0.046], uFloorY: 0.5 }); draw(snow);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  function dome(s, F, near, far, mode, open = 1) {
    const view = viewOf(s.cam, F, s.lens, near, far); gl.enable(gl.CULL_FACE); gl.cullFace(mode === 2 ? gl.BACK : gl.FRONT); gl.enable(gl.BLEND);
    // What stands behind the glass left word, in the alpha channel, of how much sky it lets through.
    gl.blendFunc(mode ? gl.ONE : gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA); if (mode !== 1) gl.depthMask(false);
    use('globe', view, { uModel: mat4(identity()), uMode: mode, uTime: s.time, uOpen: open, uFire: s.flicker, uRipple: s.ripple }); draw(ball);
    gl.depthMask(true); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
  }

  // ---------- shadows ----------
  function shadows(s, n, q) {
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); gl.disable(gl.CULL_FACE);
    if (!villageShadowReady && hasAll) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowV.fb); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT);
      villageSolids((name, a, b) => use(name === 'paper' ? 'shade' : 'shadeMany', a, b), null, { uVP: LIGHT_V }, 0); use('shade', { uVP: homeLight, uModel: mat4(identity()) }); draw(M.shell); villageShadowReady = true;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowT.fb); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT);
    const v = variant(n), m = smooth(0.03, 0.125, q), I = mat4(identity());
    const U = { uVP: LIGHT_T, uModel: I }; use('shade', U); if (M.table) draw(M.table);
    const lean = frame([0, 0, 0], mulR(Rz(-s.sway * 0.075), Rx(s.sway * 0.03)));
    const { pos, yaw, bend } = seatAt(q);
    if (v !== 5) { use('shadeTree', U, { uE: m, uRise: m, uModel: mat4(lean), uBend: [0, 0, 0, 9] }); draw(tree); }
    else { use('shadeTree', U, { uE: 1, uRise: 1, uModel: mat4(frame(pos, Ry(yaw), 0.74)), uBend: [0, 0, 0, 9] }); draw(tree); }
    const base = v === 5 ? frame([0, 0, -0.18], undefined, 1.42) : frame(pos, Ry(yaw)), look = looks.get(n * 10) || [0, 0], sy = v === 5 ? Math.max(m, 0.012) : 1;
    if (M.catBody && M.catHead) {
      use('shadeBend', U, { uModel: mat4(base, sy), uBend: [...(v === 5 ? [0, 0, 0] : bend), 1.45] }); draw(M.catBody);
      const H = mat4(compose(base, frame(add(NECK, v === 5 ? [0, 0, 0] : bend), mulR(Ry(look[0]), Rx(-look[1]))))); if (sy !== 1) for (const j of [1, 5, 9, 13]) H[j] *= sy; use('shade', { uModel: H }); draw(M.catHead);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  // ---------- the frame ----------
  /* The part of the screen that can show the outdoors: a box around the windows in view, or nothing. */
  function windowsOnScreen(cam, lens, w, h) {
    let a = 1, b = 1, c = -1, d = -1;
    for (const k in WINDOWS) {
      const W = WINDOWS[k], z = k === 'n' ? ROOM.z0 : k === 's' ? ROOM.z1 : 0, x = k === 'e' ? ROOM.x : k === 'w' ? -ROOM.x : 0, pts = [];
      for (const s of [W.x0 - 0.3, W.x1 + 0.3]) for (const y of [W.y0 - 0.3, W.y1 + 0.3]) { const v = sub(z ? [s, y, z] : [x, y, s], cam.pos); pts.push([dot(v, cam.right), dot(v, cam.up), -dot(v, cam.back)]); }
      if (pts.every(p => p[2] < 0.05)) continue; if (pts.some(p => p[2] < 0.05)) return [0, 0, w, h];
      const X = pts.map(p => p[0] / p[2] * lens.fx + lens.ox), Y = pts.map(p => p[1] / p[2] * lens.fy + lens.oy), l = Math.min(...X), r = Math.max(...X), u = Math.min(...Y), o = Math.max(...Y);
      if (l > 1 || r < -1 || u > 1 || o < -1) continue; a = Math.min(a, l); b = Math.min(b, u); c = Math.max(c, r); d = Math.max(d, o);
    }
    if (c <= a || d <= b) return null; const px = (v, n) => Math.round((clamp(v, -1, 1) * 0.5 + 0.5) * n);
    const L = px(a, w), B = px(b, h), R = px(c, w), O = px(d, h); return R > L && O > B ? [L, B, R - L, O - B] : null;
  }
  let info = {};
  function render(s) {
    const { q, n, cam } = s, inside = q >= GLASS, [w, h] = size;
    for (const b of BULBS) { let k = 0.75 + 0.25 * Math.sin(s.time * b.s + b.a); for (const p of s.pulses) { const a = s.time - p.at; if (a > 0) k += 2.2 * Math.exp(-a * 3.2) * Math.exp(-(((b.level - p.level) / 4.2) ** 2)); } b.power = k; }
    moveVillage(s);
    const next = q > 0.6; shadows(s, next ? n + 1 : n, next ? q - 1 : q);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.ms.fb); gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clearColor(0.010, 0.013, 0.026, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const D = cam.focus, root_ = identity(), wipe = () => { gl.clear(gl.DEPTH_BUFFER_BIT); };
    let near, far;
    if (!inside) {
      near = clamp(D * 0.02, 0.012, 0.09); far = 760;
      const out = compose(root_, invert(HOME)), V0 = out;                    // our own room sits in the parent's village
      const hole = M.shell && M.terrain && windowsOnScreen(cam, s.lens, w, h);     // everything out there is seen through a window
      if (hole) {
        gl.enable(gl.SCISSOR_TEST); gl.scissor(...hole);
        const P = compose(V0, invert(globeFrame(s, 1))); const far0 = 40 * P.s, near0 = 0.03 * P.s;
        const inP = camIn(cam, P), way = norm(rotT(P.R, sub([4.55, 4.05, ROOM.z0], cam.pos))), spy = { k: smooth(-0.19, -0.11, q), at: add(inP.pos, way, 1.5) };
        const o = drawTable({ ...s, burst: [], spy }, n - 1, q + 1, P, near0, far0, { outer: true, shadows: 0, room: false }); glowing(s, o); wipe();
        dome(s, V0, near, far, 0); const vill = drawVillage(s, n - 1, V0, near, far, { inside: true }); villageAir(s, vill); gl.disable(gl.SCISSOR_TEST);
      }
      const o = drawTable(s, n, q, root_, near, far, {});
      info = o;
      const px = GLOBE.r / Math.max(0.01, len(sub(cam.pos, o.G.t))) * s.lens.fy * h * 0.5;
      dome(s, o.G, near, far, 1);
      if (px > 9 && hasAll) { const vill = drawVillage(s, n, o.G, near, far, { inside: false }); villageAir(s, vill); }
      glowing(s, o); dome(s, o.G, near, far, 2);
    } else {
      // From outside the night in the glass is solid; from inside, the room slowly shows through it.
      const open = smooth(GLASS, GLASS + 0.075, q), o = drawTable({ ...s, open }, n, q, root_, 0.03, 60, { outer: true, shadows: 0, room: true }); glowing(s, o); info = o; wipe();
      const GV = globeFrame(s, 1); near = D * 0.009; far = 0.52;
      dome(s, GV, near, far, 0, open);
      const vill = drawVillage(s, n, GV, near, far, { inside: true });
      if (vill.d < 90) { const r = drawTable({ ...s, burst: [] }, n + 1, q - 1, vill.H, near, far, {}); dome(s, compose(vill.H, r.G), near, far, 1); glowing(s, r); dome(s, compose(vill.H, r.G), near, far, 2); }
      villageAir(s, vill);
    }
    post(s, near, far);
    return info;
  }

  function post(s, near, far) {
    const [w, h] = size; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.sharp.fb);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    const pass = (t, name, set, x = t ? t.w : w, y = t ? t.h : h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, x, y); use(name, set); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    let src = targets.sharp; targets.mips.forEach((t, i) => { pass(t, 'down', { uTex: src.tex, uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); src = t; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = targets.mips.length - 1; i > 0; i--) pass(targets.mips[i - 1], 'up', { uTex: targets.mips[i].tex, uPx: [1 / targets.mips[i].w, 1 / targets.mips[i].h], uGain: 0.62 });
    gl.disable(gl.BLEND);
    if (quality.blur) pass(targets.blur, 'blur', { uTex: targets.sharp.tex, uDepth: targets.sharp.depth, uPx: [1 / w, 1 / h], uClip: [near, far], uFocus: s.cam.focus, uMax: h * 0.0125, uAper: s.aperture });
    pass(null, 'final', { uTex: targets.sharp.tex, uBloom: targets.mips[0].tex, uBlur: targets.blur.tex, uUseBlur: quality.blur ? 1 : 0, uTime: s.time, uFade: s.fade, uWarp: s.ripple * 0.10, uAspect: w / h });
  }
  return { add: add_, render, resize, redrawSheet, quality, get ready() { return canStart; }, get complete() { return hasAll; }, globeFrame };
}
