/*
 * A hill that is also a Christmas tree.
 *
 * The same 49 contour layers (25 m apart, summit at 1,225 m) are drawn twice:
 *   m = 0  seen from straight above, a topographic map sheet
 *   m = 1  seen from the side, a layered tree standing on that sheet
 * Everything in between is a blend of the two radii plus an orthographic camera tilt.
 */
(() => {
  'use strict';

  // ---------- constants ----------
  const LEVELS = 49;
  const INTERVAL = 25;
  const SUMMIT = LEVELS * INTERVAL;
  const SEGMENTS = 144;
  const HEIGHT = 2.75;            // tree height in base radii
  const DZ = HEIGHT / LEVELS;
  const BOARD = 1.25;             // half the side of the map sheet
  const MAX_TILT = 76 * Math.PI / 180;
  const REST = -0.42;             // the tree stands with a corner of the sheet towards you
  const TAU = Math.PI * 2;

  const TRUNK = 3;                // the lowest layers form the trunk
  const TIER = 9;                 // layers per tier of boughs
  const TIER_RADIUS = [1, 0.83, 0.66, 0.49, 0.32, 0.04];
  const BOUGHS = [19, 17, 14, 11, 8];

  const C = {
    skyTop: [18, 48, 74], skyMid: [42, 88, 118], horizon: [78, 84, 118], ground: [27, 53, 80],
    paper: [233, 240, 242], sheet: [247, 250, 249], board: [158, 186, 204], boardSide: [74, 104, 130],
    spruceLow: [14, 62, 54], spruceHigh: [38, 118, 90], trunk: [86, 58, 44],
    snow: [243, 249, 251], snowShade: [168, 198, 215],
    woodland: [198, 224, 186], contour: [160, 103, 58], trail: [200, 50, 74], water: [38, 116, 172],
    bulb: [255, 216, 144], ink: [23, 54, 74],
  };
  const BAUBLES = [[208, 48, 78], [242, 193, 78], [140, 203, 234], [208, 48, 78], [230, 237, 240]];

  // ---------- helpers ----------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  let seed = 1225;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ---------- terrain ----------
  function mapRadius(level, th) {
    const u = clamp(level / LEVELS, 0, 1);
    const base = 0.03 + 0.88 * Math.pow(1 - u, 0.95) + 0.012 * Math.sin(u * 5 * TAU);
    const spurs = 0.10 * Math.sin(th + 0.6) + 0.09 * Math.sin(2 * th + 1.9) + 0.09 * Math.sin(3 * th + 0.4 + u * 1.2)
      + 0.045 * Math.sin(5 * th + 2.2 - u * 0.8) + 0.02 * Math.sin(9 * th + u * 2);
    return base * (1 + spurs * (0.35 + 0.65 * (1 - u)));
  }

  function treeRadius(level, th) {
    if (level < TRUNK) return 0.085;
    const i = clamp(Math.floor((level - TRUNK) / TIER), 0, 4);
    const t = clamp((level - TRUNK - i * TIER) / TIER, 0, 1);
    const inner = i === 4 ? 0.03 : TIER_RADIUS[i + 1] * 0.62;
    const r = lerp(TIER_RADIUS[i], inner, Math.pow(t, 0.72));
    const point = 1 - Math.abs(Math.sin(BOUGHS[i] * th / 2 + i * 1.3));
    return r * (1 + 0.15 * Math.pow(1 - t, 1.3) * (point - 0.4));
  }

  // The cone the garland and baubles hang on: it touches the tip of every tier.
  function coneRadius(level) {
    const f = clamp((level - TRUNK) / TIER, 0, 4.999);
    const i = Math.floor(f);
    return lerp(TIER_RADIUS[i], TIER_RADIUS[i + 1], f - i) + 0.015;
  }

  const angles = Array.from({ length: SEGMENTS }, (_, i) => i / SEGMENTS * TAU);
  const mapR = [], treeR = [];
  for (let k = 0; k < LEVELS; k++) {
    mapR.push(angles.map(a => mapRadius(k, a)));
    treeR.push(angles.map(a => treeRadius(k, a)));
  }
  const rings = Array.from({ length: 6 }, (_, j) => angles.map(a =>
    (1.06 + 0.15 * j) * (1 + 0.10 * Math.sin(a + 0.6) + 0.09 * Math.sin(2 * a + 1.9 - j * 0.12) + 0.08 * Math.sin(3 * a + 0.4 - j * 0.2))));

  // ---------- garland, baubles, snow ----------
  const TURNS = 6.5;
  const garlandAt = f => ({ level: lerp(3.4, 47.5, f), th: 0.4 + f * TURNS * TAU });
  const bulbs = [];
  {
    // Space bulbs evenly along the wire rather than evenly in angle.
    const steps = 1600, lengths = [0];
    for (let i = 1; i <= steps; i++) {
      const g = garlandAt(i / steps);
      lengths.push(lengths[i - 1] + coneRadius(g.level) * TURNS * TAU / steps + 0.0012);
    }
    const count = 118, total = lengths[steps];
    for (let n = 0, i = 0; n < count; n++) {
      while (lengths[i] < total * n / (count - 1) && i < steps) i++;
      bulbs.push({ ...garlandAt(i / steps), phase: rand() * TAU, speed: 0.7 + rand() * 1.5 });
    }
  }

  // Baubles hang from the tips of every tier, all the way round. Each one is also a chime: higher is higher.
  const CHIMES = [60, 62, 65, 67, 69, 72, 74, 77, 79, 81, 84];
  const baubles = [];
  [[3.9, 6, 62], [12.4, 5, 36], [21.4, 5, 62], [30.4, 4, 38], [39.4, 3, 72]].forEach(([level, count, first], tier) => {
    for (let j = 0; j < count; j++) {
      baubles.push({
        level: level + (j % 2) * 0.7, th: (first + j * 360 / count) * Math.PI / 180 - REST,
        colour: BAUBLES[(tier * 2 + j) % BAUBLES.length], note: CHIMES[tier * 2 + j % 3], x: 0, y: 0, r: 0, vis: 0, lit: 0, hot: false,
      });
    }
  });

  const drift = big => (Math.random() - 0.5) * (big ? 5.5 : 8.8);
  const flakes = Array.from({ length: 220 }, (_, i) => ({
    x: drift(i < 12), y: (rand() - 0.5) * 3, z: rand() * 3.9 - 0.4,
    v: 0.14 + rand() * 0.2, phase: rand() * TAU, size: i < 12 ? 7 + rand() * 6 : 0.8 + rand() * 1.7, big: i < 12,
  }));
  let burst = [];

  // ---------- state ----------
  const root = document.documentElement;
  const canvas = document.getElementById('hill');
  const ctx = canvas.getContext('2d');
  const still = document.createElement('canvas');   // the hill, redrawn only when it changes
  const sctx = still.getContext('2d');
  const sheet = document.getElementById('sheet');
  const intro = document.getElementById('intro');
  const panel = document.getElementById('panel');
  const flipButton = document.getElementById('flip');
  const musicButton = document.getElementById('music');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  let W = 0, H = 0, dpr = 1, view = null, stillKey = '';
  let m = reduced.matches ? 1 : 0;
  let rot = reduced.matches ? REST : 0, spin = 0, wobble = -10;
  let reveal = reduced.matches ? 1 : 0;
  let tween = null;               // { from, to, start, ms, rotFrom, rotTo }
  let target = reduced.matches ? 1 : 0;
  let snowLevel = 40, snowGoal = 40, snowClock = 0;
  let pulses = [];
  let now = 0, last = 0;

  // ---------- layout ----------
  function measure() {
    const box = sheet.getBoundingClientRect();
    W = box.width; H = box.height;
    dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of [canvas, still]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    // Landscape: text on the left, hill filling the rest. Portrait: hill between the title and the controls.
    let top = 28, bottom = H - 28, cx = W / 2, room = W;
    const a = intro.getBoundingClientRect(), b = panel.getBoundingClientRect();
    if (W >= 640 && W > H) {
      const left = Math.max(a.right, b.right) - box.left;
      room = W - left; cx = left + room / 2;
    } else {
      top = a.bottom - box.top + 12; bottom = b.top - box.top - 16;
    }
    const span = bottom - top, mid = (top + bottom) / 2;
    const sTree = Math.min(span / 3.42, room * 0.31);
    const sMap = Math.min(span / (BOARD * 2 + 0.06), room * 0.37);
    view = { cx, sTree, sMap, yTree: mid + 1.28 * sTree, yMap: mid };
    stillKey = '';
  }

  // ---------- camera ----------
  const cam = { cr: 1, sr: 0, ct: 1, st: 0, s: 1, cx: 0, cy: 0, e: 0 };
  function aim() {
    const e = smooth(0, 1, m), tilt = m * MAX_TILT;
    const sway = Math.exp(-(now - wobble) * 3.2);
    const r = rot + (sway > 0.01 ? 0.09 * Math.sin((now - wobble) * 19) * sway : 0);
    cam.cr = Math.cos(r); cam.sr = Math.sin(r);
    cam.ct = Math.cos(tilt); cam.st = Math.sin(tilt);
    cam.s = lerp(view.sMap, view.sTree, e);
    cam.cx = view.cx; cam.cy = lerp(view.yMap, view.yTree, e);
    cam.e = e; cam.r = r;
  }
  const project = (x, y, z) => {
    const d = x * cam.sr + y * cam.cr;
    return [cam.cx + cam.s * (x * cam.cr - y * cam.sr), cam.cy + cam.s * (d * cam.ct - z * cam.st), d];
  };
  // 1 when a point on the surface at this angle faces the camera, 0 when the hill hides it.
  const facing = th => smooth(-0.12, 0.22, (Math.cos(th) * cam.sr + Math.sin(th) * cam.cr) * cam.st + cam.ct * 0.95);

  // ---------- drawing: the hill ----------
  function trace(g, radii, radii2, z, scale = 1) {
    g.beginPath();
    for (let i = 0; i < SEGMENTS; i++) {
      const r = (radii2 ? lerp(radii[i], radii2[i], cam.e) : radii[i]) * scale;
      const p = project(Math.cos(angles[i]) * r, Math.sin(angles[i]) * r, z);
      i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]);
    }
    g.closePath();
  }

  function drawBoard(g) {
    const e = cam.e, half = lerp(BOARD, 1.15, e);
    const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
    const quad = z => { g.beginPath(); corners.forEach((c, i) => { const p = project(c[0], c[1], z); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); };
    const thick = 0.075 * e;
    g.fillStyle = rgb(C.boardSide);
    // Extruding a square: sweep it down in small steps so every rotation has clean sides.
    for (let z = -thick; z < 0; z += 0.004) { quad(z); g.fill(); }
    quad(0);
    g.fillStyle = rgb(mix(C.sheet, C.board, e));
    g.fill();
    g.save();
    g.clip();
    rings.slice().reverse().forEach((ring, j) => {
      trace(g, ring, null, 0);
      g.fillStyle = rgb(C.snow, 0.09 * e); g.fill();
      g.strokeStyle = rgb(mix(C.contour, C.snow, e), lerp(0.75, 0.6, e));
      g.lineWidth = j === 2 ? 1.5 : 0.8;
      g.stroke();
    });
    if (e > 0.3) {
      // Soft shade under the lowest boughs, and lamplight on the snow.
      const [sx, sy] = project(0, 0, 0);
      g.translate(sx, sy); g.scale(1, Math.max(cam.ct, 0.05));
      const shade = g.createRadialGradient(0, 0, 0, 0, 0, cam.s * 1.12);
      shade.addColorStop(0, rgb([16, 40, 62], 0.75 * e)); shade.addColorStop(0.72, rgb([30, 62, 88], 0.42 * e)); shade.addColorStop(1, rgb([30, 62, 88], 0));
      g.fillStyle = shade;
      g.fillRect(-cam.s * 2, -cam.s * 2, cam.s * 4, cam.s * 4);
    }
    g.restore();
    quad(0);
    g.strokeStyle = rgb(mix(C.ink, C.snow, e), lerp(0.9, 0.8, e)); g.lineWidth = 1.2; g.stroke();
  }

  function layerColours(k) {
    const e = cam.e, u = k / LEVELS;
    const t = k < TRUNK ? 0 : ((k - TRUNK) % TIER) / TIER;
    const snowy = k < TRUNK ? 0 : smooth(snowLevel - 3, snowLevel + 3, k);
    let base = k < TRUNK ? C.trunk : mix(C.spruceLow, C.spruceHigh, u * 0.75 + 0.25 * (1 - t));
    base = mix(base, [8, 34, 38], 0.42 * smooth(0.45, 1, t));
    const snowBase = mix(C.snow, C.snowShade, 0.75 * smooth(0.35, 1, t));
    const top = mix(mix(base, [120, 178, 150], k < TRUNK ? 0 : 0.16), snowBase, snowy);
    const wall = mix(base, mix(snowBase, C.snowShade, 0.55), snowy);
    const mapTop = mix(C.woodland, [255, 255, 255], smooth(0.18, 0.82, u));
    return { top: mix(mapTop, top, e), wall: mix(mapTop, wall, e), snowy };
  }

  function drawHill(g) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    drawBoard(g);
    const e = cam.e, rise = cam.s * DZ * cam.st, shown = Math.ceil(reveal * LEVELS);
    for (let k = 0; k < shown; k++) {
      const { top, wall, snowy } = layerColours(k);
      trace(g, mapR[k], treeR[k], k * DZ);
      if (rise > 0.5) {
        const r = lerp(mapR[k][0], treeR[k][0], e) * cam.s;
        const light = g.createLinearGradient(cam.cx - r, 0, cam.cx + r, 0);
        light.addColorStop(0, rgb(mix(wall, [190, 220, 232], 0.16 * e)));
        light.addColorStop(0.42, rgb(wall));
        light.addColorStop(1, rgb(mix(wall, [6, 26, 40], 0.42 * e)));
        g.fillStyle = light;
        // Orthographic extrusion is a pure screen translation, so re-tracing at small steps fills the wall.
        const step = clamp(r * cam.ct * 0.4, 0.8, 7);
        for (let y = 0; y < rise; y += step) { trace(g, mapR[k], treeR[k], k * DZ + y / (cam.s * cam.st)); g.fill(); }
      }
      trace(g, mapR[k], treeR[k], (k + 1) * DZ);
      g.fillStyle = rgb(top); g.fill();
      const index = (k + 1) % 5 === 0;
      g.strokeStyle = rgb(mix(C.contour, mix([150, 205, 178], C.snow, snowy), e), lerp(index ? 1 : 0.8, k < TRUNK ? 0.1 : lerp(index ? 0.75 : 0.36, 0.9, snowy), e));
      g.lineWidth = lerp(index ? 1.7 : 0.75, index ? 1.3 : 0.8, e);
      g.stroke();
    }
    drawTrail(g);
    if (e < 0.6) drawMapLettering(g, 1 - smooth(0, 0.35, m));
  }

  function surfacePoint(level, th, lift = 0) {
    const r = lerp(mapRadius(level, th), coneRadius(level), cam.e);
    return project(Math.cos(th) * r, Math.sin(th) * r, level * DZ + lift);
  }

  // On the map this is the footpath to the summit; on the tree it is the wire of the lights.
  function drawTrail(g) {
    const e = cam.e, steps = 900;
    g.beginPath();
    let pen = false;
    for (let i = 0; i <= steps * reveal; i++) {
      const { level, th } = garlandAt(i / steps);
      if (facing(th) < 0.45) { pen = false; continue; }
      const p = surfacePoint(level, th);
      pen ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]);
      pen = true;
    }
    g.setLineDash(e < 0.5 ? [6, 4] : []);
    g.strokeStyle = rgb(mix(C.trail, [10, 40, 38], e), lerp(0.95, 0.55, e));
    g.lineWidth = lerp(1.5, 1, e);
    g.stroke();
    g.setLineDash([]);
  }

  function drawMapLettering(g, a) {
    if (a <= 0 || reveal < 1) return;
    const small = Math.max(12, Math.min(15, cam.s * 0.05));
    const text = (str, x, y, font, colour, align = 'center') => {
      g.font = font; g.textAlign = align; g.textBaseline = 'middle';
      g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = rgb([250, 252, 250], 0.92 * a); g.strokeText(str, x, y);
      g.fillStyle = rgb(colour, a); g.fillText(str, x, y);
    };
    // Heights on the index contours.
    for (const k of [10, 20, 30, 40]) {
      const th = -Math.PI / 2 - 0.12, r = mapRadius(k - 1, th);
      const p = project(Math.cos(th) * r, Math.sin(th) * r, k * DZ);
      text(String(k * INTERVAL), p[0], p[1], `600 ${small - 1}px Grenze, Georgia, serif`, [138, 82, 38]);
    }
    // 66°33′N 25°12′E is a real spot on the Arctic Circle, in Finnish Lapland.
    g.strokeStyle = rgb(C.water, 0.75 * a); g.lineWidth = 1; g.setLineDash([10, 4, 2, 4]);
    const line = (x1, y1, x2, y2) => { const p = project(x1, y1, 0), q = project(x2, y2, 0); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
    line(-BOARD, 0.98, BOARD, 0.98);
    line(-1.02, -BOARD, -1.02, BOARD);
    g.setLineDash([]);
    const italic = `italic 400 ${small + 1}px Grenze, Georgia, serif`;
    const n = project(0.8, 1.07, 0), l = project(-1.02, -1.14, 0);
    text('Arctic Circle 66°33′N', n[0], n[1], italic, C.water);
    text('25°12′E', l[0] + 6, l[1], italic, C.water, 'left');
  }

  // ---------- drawing: things that move ----------
  function drawSky() {
    const e = cam.e;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(mix(C.paper, C.skyTop, e)));
    g.addColorStop(0.45, rgb(mix(C.paper, C.skyMid, e)));
    g.addColorStop(0.74, rgb(mix(C.paper, C.horizon, e)));
    g.addColorStop(0.84, rgb(mix(C.paper, [52, 84, 114], e)));
    g.addColorStop(1, rgb(mix(C.paper, C.ground, e)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  const glow = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,244,214,1)'); r.addColorStop(0.16, 'rgba(255,220,150,.75)'); r.addColorStop(0.45, 'rgba(255,190,100,.2)'); r.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return c;
  })();

  function drawBulbs() {
    const on = smooth(0.7, 1, m);
    if (on <= 0) return;
    ctx.save();
    for (const b of bulbs) {
      const v = facing(b.th);
      if (v < 0.05) continue;
      const p = surfacePoint(b.level, b.th, -0.01);
      let power = 0.72 + 0.28 * Math.sin(now * b.speed + b.phase);
      for (const q of pulses) {
        const age = now - q.at;
        if (age >= 0) power += 1.9 * Math.exp(-age * 3.2) * Math.exp(-Math.pow((b.level - q.level) / 4.2, 2));
      }
      const size = cam.s * (0.085 + 0.045 * power);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(0.62 * power, 0, 1) * v * on;
      ctx.drawImage(glow, p[0] - size, p[1] - size, size * 2, size * 2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = v * on;
      ctx.fillStyle = rgb(mix(C.bulb, [255, 255, 255], clamp(power - 0.55, 0, 1)));
      ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1.5, cam.s * 0.0105), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function placeBaubles() {
    for (const b of baubles) {
      const p = surfacePoint(b.level, b.th, -0.055 * cam.e);
      b.x = p[0]; b.y = p[1];
      b.vis = facing(b.th);
      b.lit += ((b.hot ? 1 : 0) - b.lit) * 0.2;
      b.r = lerp(Math.max(4.5, cam.s * 0.02), Math.max(6, cam.s * 0.058), cam.e) * (1 + 0.28 * b.lit);
    }
  }

  // Baubles past the edge are drawn before the hill, so the boughs cover them.
  function drawBaubles(front) {
    const e = cam.e;
    for (const b of baubles) {
      if ((b.vis >= 0.3) !== front || reveal < 0.75) continue;
      ctx.save();
      ctx.globalAlpha = smooth(0.75, 1, reveal);
      const { x, y, r } = b;
      if (e > 0.4) {
        ctx.fillStyle = rgb([224, 178, 92], smooth(0.4, 0.8, e));
        ctx.fillRect(x - r * 0.2, y - r * 1.28, r * 0.4, r * 0.4);
      }
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
      g.addColorStop(0, rgb(mix(b.colour, [255, 255, 255], 0.85 * e)));
      g.addColorStop(0.35, rgb(mix(b.colour, [255, 255, 255], 0.12 * e)));
      g.addColorStop(1, rgb(mix(b.colour, [20, 20, 50], 0.42 * e)));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      if (e < 0.6) { ctx.strokeStyle = rgb(C.ink, 1 - e); ctx.lineWidth = 1.4; ctx.stroke(); }
      if (b.lit > 0.02) { ctx.strokeStyle = rgb(mix(C.trail, C.bulb, e), b.lit); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
  }

  // The surveyor's triangulation mark becomes the star.
  function drawSummit() {
    if (reveal < 1) return;
    const [x, y] = project(0, 0, HEIGHT);
    const mark = 1 - smooth(0.05, 0.4, m), star = smooth(0.5, 1, m);
    if (mark > 0) {
      const r = Math.max(7, cam.s * 0.032);
      ctx.save(); ctx.globalAlpha = mark;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) ctx.lineTo(x + Math.sin(i * TAU / 3) * r, y - Math.cos(i * TAU / 3) * r);
      ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = rgb(C.ink); ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fillStyle = rgb(C.ink); ctx.fill();
      const size = clamp(cam.s * 0.085, 17, 27);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.92)';
      for (const [str, dy, font] of [['Mt Lilya', -size * 0.25, `500 ${size}px "Grenze Gotisch", Grenze, serif`], [SUMMIT.toLocaleString('en') + ' m', size * 0.62, `600 ${size * 0.62}px Grenze, serif`]]) {
        ctx.font = font; ctx.strokeText(str, x + r + 7, y + dy); ctx.fillText(str, x + r + 7, y + dy);
      }
      ctx.restore();
    }
    if (star > 0) {
      const R = cam.s * 0.17 * star, cy = y - R * 0.8;
      let power = 1 + 0.06 * Math.sin(now * 1.3);
      for (const q of pulses) if (now >= q.at) power += 0.22 * Math.exp(-(now - q.at) * 4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.75 * star;
      const h = R * 3.3 * power; ctx.drawImage(glow, x - h, cy - h, h * 2, h * 2);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8 - Math.PI / 2, len = i % 2 ? R * 0.56 : R, w = R * 0.27;
        for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(x, cy);
          ctx.lineTo(x + Math.cos(a) * len, cy + Math.sin(a) * len);
          ctx.lineTo(x + Math.cos(a + s * TAU / 16) * w, cy + Math.sin(a + s * TAU / 16) * w);
          ctx.closePath(); ctx.fillStyle = s < 0 ? '#fff1c9' : '#eeb04a'; ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  // "Nix" is Latin for snow, so the large flakes have six lambda-shaped arms.
  function lambdaFlake(x, y, r, a, alpha) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.strokeStyle = rgb(C.snow, alpha); ctx.lineWidth = Math.max(1, r * 0.13); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const c = Math.cos(i * TAU / 6), s = Math.sin(i * TAU / 6), pt = (u, v) => [r * (u * c - v * s), r * (u * s + v * c)];
      ctx.moveTo(...pt(0, 0.1)); ctx.lineTo(...pt(0, 1)); ctx.moveTo(...pt(0, 0.42)); ctx.lineTo(...pt(0.3, 0.74));
    }
    ctx.stroke(); ctx.restore();
  }

  function drawSnow(front) {
    const a = smooth(0.35, 0.9, m);
    if (a <= 0) return;
    ctx.fillStyle = rgb(C.snow);
    for (const f of flakes) {
      if ((f.y > 0) !== front) continue;
      // Flakes ignore the hill's rotation: turning the hill should not turn the weather.
      const x = cam.cx + cam.s * (f.x + 0.12 * Math.sin(now * 0.5 + f.phase));
      const y = cam.cy + cam.s * (f.y * cam.ct - f.z * cam.st);
      const alpha = a * (front ? 0.85 : 0.5) * smooth(-0.45, -0.1, f.z);
      if (f.big) lambdaFlake(x, y, f.size * (front ? 1.15 : 0.8), now * 0.25 + f.phase, alpha * 0.8);
      else { ctx.globalAlpha = alpha; ctx.beginPath(); ctx.arc(x, y, f.size * (front ? 1 : 0.75), 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    if (front) for (const f of burst) {
      const p = project(f.x, f.y, f.z);
      ctx.globalAlpha = a * clamp(f.z * 4, 0, 0.95); ctx.beginPath(); ctx.arc(p[0], p[1], f.size, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- frame ----------
  function step(dt) {
    if (tween) {
      const t = clamp((now - tween.start) / tween.time, 0, 1), k = ease(t);
      if (now >= tween.start) { m = lerp(tween.from, tween.to, k); rot = lerp(tween.rotFrom, tween.rotTo, k); }
      if (t >= 1) tween = null;
    } else if (!drag && Math.abs(spin) > 0.01) {
      rot += spin * dt; spin *= Math.exp(-dt * 3);
    }
    if (reveal < 1) reveal = Math.min(1, reveal + dt / 1.1);

    // The snow line creeps down one contour at a time while the page is open.
    snowClock += dt;
    if (snowClock > 2.6 && snowGoal > 13 && m > 0.9) { snowGoal -= 1; snowClock = 0; }
    if (snowLevel !== snowGoal) {
      const d = snowGoal - snowLevel;
      snowLevel = Math.abs(d) < 0.05 ? snowGoal : snowLevel + d * Math.min(1, dt * 5);
    }
    if (!reduced.matches) for (const f of flakes) { f.z -= f.v * dt; if (f.z < -0.45) { f.z = 3.4; f.x = drift(f.big); } }
    for (const f of burst) { f.x += f.vx * dt; f.y += f.vy * dt; f.vz -= 2.4 * dt; f.z += f.vz * dt; }
    burst = burst.filter(f => f.z > 0);
    pulses = pulses.filter(q => now - q.at < 2.5);
  }

  function render() {
    aim();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky();
    drawSnow(false);
    const key = [cam.r.toFixed(4), m.toFixed(4), snowLevel.toFixed(2), reveal.toFixed(3), W, H].join();
    if (key !== stillKey) { drawHill(sctx); stillKey = key; }
    placeBaubles();
    drawBaubles(false);
    ctx.drawImage(still, 0, 0, W, H);
    drawBulbs();
    drawBaubles(true);
    drawSummit();
    drawSnow(true);
    const flat = m < 0.5;
    if (root.classList.contains('map') !== flat) { root.classList.toggle('map', flat); root.classList.toggle('tree', !flat); }
    root.style.setProperty('--ground', rgb(mix(C.paper, C.ground, cam.e)));
  }

  function frame(ms) {
    now = ms / 1000;
    const dt = Math.min(0.05, now - last || 0);
    last = now;
    step(dt);
    render();
    requestAnimationFrame(frame);
  }

  // ---------- interaction ----------
  function turnTo(next, delay = 0) {
    const standing = next && !target;
    target = next;
    flipButton.textContent = next ? 'Lay it flat' : 'Stand it up';
    spin = 0;
    const rotTo = next ? rot + (standing ? REST : 0) : Math.round(rot / TAU) * TAU;     // maps are read north-up
    if (reduced.matches) { m = next; rot = rotTo; return; }
    tween = { from: m, to: next, start: now + delay, time: lerp(0.5, 2.1, Math.abs(next - m)), rotFrom: rot, rotTo };
  }

  function shake() {
    if (m < 0.9) return;
    const from = snowLevel;
    wobble = reduced.matches ? -10 : now;
    snowGoal = 48; snowClock = -1.5;
    if (reduced.matches) return;
    for (let i = 0; i < 170; i++) {
      const level = lerp(Math.max(from - 2, 4), 47, Math.pow(Math.random(), 1.3)), th = Math.random() * TAU, r = coneRadius(level), v = 0.15 + Math.random() * 0.55;
      burst.push({ x: Math.cos(th) * r, y: Math.sin(th) * r, z: level * DZ, vx: Math.cos(th) * v, vy: Math.sin(th) * v, vz: Math.random() * 0.7, size: 1 + Math.random() * 2.2 });
    }
  }

  let drag = null;
  const local = ev => { const b = canvas.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
  const baubleAt = (x, y) => baubles.find(b => b.vis > 0.5 && Math.hypot(b.x - x, b.y - y) < Math.max(b.r + 5, 16));
  const onHill = (x, y) => Math.abs(x - cam.cx) < cam.s * 1.1 && y < cam.cy + cam.s * 0.4 && y > cam.cy - cam.s * (HEIGHT + 0.4);

  canvas.addEventListener('pointerdown', ev => {
    if (ev.button) return;
    const [x, y] = local(ev);
    drag = { x, y, lastX: x, lastY: y, lastT: ev.timeStamp, moved: false };
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', ev => {
    const [x, y] = local(ev);
    if (!drag) {
      const hit = baubleAt(x, y);
      canvas.classList.toggle('on-bauble', !!hit);
      baubles.forEach(b => { b.hot = b === hit; });
      return;
    }
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 6) return;
    if (!drag.moved) { drag.moved = true; tween = null; reveal = 1; canvas.classList.add('dragging'); }
    const dx = x - drag.lastX, dy = y - drag.lastY, dt = Math.max(1, ev.timeStamp - drag.lastT) / 1000;
    rot -= dx / cam.s * 0.9;
    spin = lerp(spin, clamp(-dx / cam.s * 0.9 / dt, -6, 6), 0.5);
    m = clamp(m - dy / (H * 0.55), 0, 1);
    drag.lastX = x; drag.lastY = y; drag.lastT = ev.timeStamp;
  });
  const release = ev => {
    if (!drag) return;
    const d = drag; drag = null;
    canvas.classList.remove('dragging');
    if (d.moved) {
      if (ev.timeStamp - d.lastT > 80) spin = 0;
      if (reduced.matches) spin = 0;
      if (m > 0 && m < 1) {
        const next = target ? (m < 0.75 ? 0 : 1) : (m > 0.25 ? 1 : 0);
        turnTo(next);
      }
      return;
    }
    if (ev.type === 'pointercancel') return;
    const hit = baubleAt(d.x, d.y);
    if (hit) chime(hit);
    else if (onHill(d.x, d.y)) shake();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => { if (!drag) baubles.forEach(b => { b.hot = false; }); });
  canvas.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowLeft') spin = 1.4;
    else if (ev.key === 'ArrowRight') spin = -1.4;
    else if (ev.key === 'Enter' || ev.key === ' ') shake();
    else return;
    ev.preventDefault();
  });

  flipButton.addEventListener('click', () => { reveal = 1; turnTo(target ? 0 : 1); });

  // ---------- O Tannenbaum (traditional), on a music box ----------
  // [MIDI note, beats]. The pitch of a note picks the height at which the lights flare.
  const A = [[60, .5], [65, .75], [65, .25], [65, 1.5], [67, .5], [69, .75], [69, .25], [69, 1.5], [69, .5], [67, .5], [69, .5], [70, 1], [64, 1], [67, 1], [65, 1.5]];
  const B = [[72, .5], [72, .5], [69, .5], [74, 1.5], [72, .5], [72, .75], [70, .25], [70, 1.5], [70, .5], [70, .5], [67, .5], [72, 1.5], [70, .5], [70, .75], [69, .25], [69, 1.5]];
  const TUNE = [...A, ...A, ...B, ...A];
  let audio = null, playing = null;

  function stopMusic() {
    if (!playing) return;
    clearTimeout(playing.timer);
    playing.out.gain.setTargetAtTime(0, audio.currentTime, 0.05);
    playing = null;
    pulses = pulses.filter(q => q.at <= now);
    musicButton.textContent = 'Play O Tannenbaum';
  }
  // One tooth of the music box: a fundamental and two quickly fading partials.
  function pluck(note, t, out) {
    const f = 440 * Math.pow(2, (note + 12 - 69) / 12);
    for (const [ratio, level, decay] of [[1, 1, 1.5], [3.01, 0.22, 0.5], [6.2, 0.07, 0.18]]) {
      const osc = audio.createOscillator(), env = audio.createGain();
      osc.frequency.value = f * ratio;
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(level, t + 0.004); env.gain.exponentialRampToValueAtTime(0.0008, t + decay);
      osc.connect(env).connect(out); osc.start(t); osc.stop(t + decay + 0.05);
    }
  }
  async function openAudio() {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    await audio.resume();
    const out = audio.createGain(); out.gain.value = 0.22; out.connect(audio.destination);
    return out;
  }
  async function chime(b) {
    b.lit = 1.6;
    pulses.push({ at: now, level: b.level });
    const out = await openAudio();
    pluck(b.note, audio.currentTime + 0.01, out);
  }
  async function playMusic() {
    const out = await openAudio();
    const beat = 60 / 104, t0 = audio.currentTime + 0.12, shift = performance.now() / 1000 - audio.currentTime;
    let t = t0;
    for (const [note, beats] of TUNE) {
      pluck(note, t, out);
      pulses.push({ at: t + shift, level: lerp(5, 46, (note - 60) / 14) });
      t += beats * beat;
    }
    playing = { out, timer: setTimeout(stopMusic, (t - t0 + 1.2) * 1000) };
    musicButton.textContent = 'Stop the music';
    if (!target) turnTo(1);
  }
  musicButton.addEventListener('click', () => { playing ? stopMusic() : playMusic(); });

  // ---------- date ----------
  function countdown(today = new Date()) {
    const y = today.getFullYear(), mo = today.getMonth(), d = today.getDate();
    if (mo === 11 && d === 25) return 'Merry Christmas';
    if ((mo === 11 && d > 25) || (mo === 0 && d < 7)) return 'Happy New Year';
    const days = Math.round((Date.UTC(y, 11, 25) - Date.UTC(y, mo, d)) / 864e5);
    return days === 1 ? '1 day to Christmas' : `${days} days to Christmas`;
  }
  document.getElementById('count').textContent = countdown();

  // ---------- start ----------
  addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
  // Canvas text does not wait for web fonts, so fetch its styles and redraw.
  Promise.all(['italic 400 14px Grenze', '600 14px Grenze', '500 24px "Grenze Gotisch"'].map(f => document.fonts?.load(f))).then(measure, () => {});
  measure();
  now = last = performance.now() / 1000;
  if (!reduced.matches) turnTo(1, 2.1);
  requestAnimationFrame(frame);
})();
