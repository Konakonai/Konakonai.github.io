import { start } from './gl.js';
import { createWorld, BAUBLES } from './world.js';
import { shot, pace, ENTER, LEAVE, HUNG } from './camera.js';
import { GLOBE, HEIGHT, peering } from './layout.js';
import { clamp, mix, smooth, add, sub, dot, cross, norm, len, point, unpoint, rot, rotT, compose, invert } from './frames.js';
import { createSound } from './sound.js';

const root = document.documentElement, canvas = document.getElementById('hill');
const G = start(canvas);
if (!G) throw new Error('WebGL2 is not available');
const world = createWorld(G), sound = createSound();
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const NAMES = [['board', 'table', 'catHead', 'catBody', 'catBodyLow'], ['room', 'shell', 'panes', 'cottage', 'pine', 'lamp', 'church', 'loco', 'carriage', 'ears'], ['terrain', 'villager'], ['catBodyRest', 'santaHat', 'catHeadLow']];
let left = NAMES.length; const allHere = () => left === 0;
NAMES.forEach(list => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { world.add(e.data.name, e.data); if (--w.left === 0) { w.terminate(); left--; } }; w.left = list.length; w.postMessage(list); });

// ---------- state ----------
let p = 0, goal = 0, now = 0, last = 0, clock = 0, idle = 10, auto = 0, fade = 0, W = 0, H = 0, scale = 1;
let orbit = [0, 0], spin = [0, 0], snow = 41, snowClock = 0, ripple = 0, lens = null;
const bats = [], pulses = [], burst = [];
let lifts = 0, pointer = null, drag = null, frames = 0, slow = 0, info = null, cam = null, qNow = 0, nNow = 0;

function resize() {
  const box = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  const cap = Math.sqrt(2.6e6 / (box.width * box.height * dpr * dpr)); W = box.width; H = box.height;
  const k = dpr * Math.min(1, cap) * scale; canvas.width = Math.max(2, Math.round(W * k)); canvas.height = Math.max(2, Math.round(H * k));
  world.resize(canvas.width, canvas.height, scale < 0.8 ? 2 : 4);
}
function makeLens(q) {
  const aspect = W / H, tall = smooth(1.15, 0.55, aspect), fov = mix(36, 58, tall) * Math.PI / 180, fy = 1 / Math.tan(fov / 2);
  const side = (1 - tall) * smooth(1.0, 1.5, aspect) * smooth(-0.13, -0.02, q) * smooth(0.33, 0.22, q);
  return { fx: fy / aspect, fy, ox: 0.23 * side, oy: 0 };
}

// ---------- the paw ----------
const HIT = 0.30, ECHO = 1.35;
function strike(kind = 'cat') { if (bats.length && clock - bats[bats.length - 1].at < 0.9) return; bats.push({ at: clock, kind }); if (bats.length > 4) bats.shift(); sound.thump(HIT); snowClock = -2; }
/* Every knock comes round again: the room is inside the bauble that was knocked. */
function shaking() {
  let sway = 0, a = 0, b = 0, stir = 0;
  for (const x of bats) for (let k = 0; k < 4; k++) { const t = clock - x.at - HIT - k * ECHO, g = Math.pow(0.52, k); if (t < 0) continue; sway += g * Math.sin(t * 9) * Math.exp(-t * 2.2); a += g * Math.sin(t * 5.2) * Math.exp(-t * 0.95); b += g * Math.sin(t * 4.3 + 0.6) * Math.exp(-t * 0.9) - g * 0.56 * Math.exp(-t * 6); stir += g * Math.exp(-t * 0.55) * Math.min(1, t * 6); }
  const c = calm.matches ? 0.2 : 1; return { sway: sway * c, swing: [a * 0.30 * c, b * 0.13 * c], stir: Math.min(1.4, stir) * c };
}
function pawNow() {
  const x = bats[bats.length - 1]; if (!x || x.kind !== 'cat') return { k: 0, hit: 0 };
  const t = clock - x.at; return { k: smooth(0, 0.16, t) * smooth(0.85, 0.45, t), hit: smooth(0.17, HIT, t) };
}

// ---------- the loop ----------
const fixed = new URLSearchParams(location.hash.slice(1)), frozen = fixed.has('p');
function step(dt) {
  clock += dt; idle += dt;
  auto += ((idle > 3.2 && !calm.matches && world.complete ? 1 : 0) - auto) * Math.min(1, dt * 1.6);
  const q0 = p - Math.floor(p - ENTER);
  // Until the whole village has been cut out of paper, stay in the room.
  goal += pace(q0) * dt * auto; goal = clamp(goal, p - 0.3, p + 0.3); if (!world.complete) goal = clamp(goal, -0.1, 0.24); p += (goal - p) * (1 - Math.exp(-dt * 5.5));
  const n = Math.floor(p - ENTER), q = p - n; 
  if (n !== nNow || q !== qNow) { if ((qNow < 0.47) !== (q < 0.47) && Math.abs(q - 0.47) < 0.2) { ripple = 1; sound.glass(); } }
  nNow = n; qNow = q; ripple *= Math.exp(-dt * 2.6);
  if (!drag) { for (const i of [0, 1]) { orbit[i] += spin[i] * dt; spin[i] *= Math.exp(-dt * 3); } const back = Math.exp(-dt * 0.5 * auto); orbit = [orbit[0] * back, orbit[1] * back]; }
  snowClock += dt; if (snowClock > 1.6 && snow > 14) { snowClock = 0; snow -= 1; }
  const x = bats[bats.length - 1];
  if (x && !x.landed && clock - x.at > HIT) { x.landed = true; loosen(q); }
  if (!calm.matches && !frozen && world.ready && clock - (x ? x.at : 0) > 17 && (q > 0.16 && q < 0.27 || q > 0.52 && q < 0.60)) strike();
  for (const f of burst) { f.v[1] -= 3.0 * dt; for (let i = 0; i < 3; i++) f.p[i] += f.v[i] * dt; } while (burst.length && burst[0].p[1] < 0.004) burst.shift();
  for (let i = burst.length - 1; i >= 0; i--) if (burst[i].p[1] < 0.004) burst.splice(i, 1);
  for (let i = pulses.length - 1; i >= 0; i--) if (clock - pulses[i].at > 2.5) pulses.splice(i, 1);
  for (const b of BAUBLES) b.lit *= Math.exp(-dt * 3);
}
function loosen(q) {
  if (q > 0.10 && q < 0.45) for (let i = 0; i < 170; i++) { const l = mix(Math.max(6, snow - 3), 47, Math.pow(Math.random(), 1.4)), a = Math.random() * 6.283, r = Math.max(0.05, (1 - l / 50) * 1.02), v = 0.2 + Math.random() * 0.7; burst.push({ p: [Math.cos(a) * r, l * HEIGHT / 49, Math.sin(a) * r], v: [Math.cos(a) * v, Math.random() * 0.9, Math.sin(a) * v], r: 0.008 + Math.random() * 0.018 }); }
  snow = 46;
}
function camera(q, shake) {
  let c = shot(q, W / H < 0.8 ? 1.24 : 1);
  // Turning around whatever is in focus, where there is room to turn.
  const w = Math.max(smooth(0.07, 0.13, q) * smooth(0.42, 0.34, q), smooth(0.49, 0.53, q) * smooth(0.68, 0.60, q), smooth(-0.17, -0.12, q) * smooth(-0.02, -0.06, q) * 0.4);
  if (w > 0.001 && (Math.abs(orbit[0]) + Math.abs(orbit[1]) > 1e-4)) {
    const focus = add(c.pos, c.back, -c.focus), yaw = orbit[0] * w, lift = Math.asin(clamp(c.back[1], -1, 1)), pitch = clamp(orbit[1] * w, -lift + 0.03, 1.2 - lift);
    const ys = v => [v[0] * Math.cos(yaw) + v[2] * Math.sin(yaw), v[1], -v[0] * Math.sin(yaw) + v[2] * Math.cos(yaw)];
    let b = ys(c.back), r = ys(c.right); const u0 = cross(b, r); b = norm(add([b[0] * Math.cos(pitch), b[1] * Math.cos(pitch), b[2] * Math.cos(pitch)], u0, Math.sin(pitch)));
    // Stay inside the room: come closer rather than back into the chimney or through a wall.
    let d = c.focus; if (c.focus > 1) for (const [i, lo, hi] of [[0, -9.6, 9.6], [1, 0.12, 8.4], [2, -5.2, 8.5]]) if (Math.abs(b[i]) > 1e-3) d = Math.min(d, Math.max(1.5, ((b[i] > 0 ? hi : lo) - focus[i]) / b[i]));
    c = { ...c, back: b, right: r, up: cross(b, r), pos: add(focus, b, mix(c.focus, d, smooth(0, 0.25, w * (Math.abs(orbit[0]) + Math.abs(orbit[1]))))), focus: c.focus };
  }
  const hold = smooth(0.41, 0.47, q);
  if (hold > 0) {
    // Inside the glass the camera swings along with it; it is the world outside that seems to tilt.
    const G1 = world.globeFrame({ swing: shake.swing }, 1), D = compose(G1, invert(HUNG)), k = hold;
    const m3 = (a, b) => a.map((v, i) => mix(v, b[i], k)), back = norm(m3(c.back, rot(D.R, c.back))), up = m3(c.up, rot(D.R, c.up)), right = norm(cross(up, back));
    c = { ...c, pos: m3(c.pos, point(D, c.pos)), back, right, up: cross(back, right) };
  }
  const j = shake.sway * 0.004 * c.focus; c.pos = add(c.pos, c.right, j);
  return c;
}
function frame(ms) {
  requestAnimationFrame(frame);
  now = ms / 1000; const raw = now - last, dt = clamp(raw, 0, 0.05); last = now;
  if (frozen) { p = goal = +fixed.get('p'); clock = +(fixed.get('t') || 3); auto = 0; if (fixed.has('bat')) { bats.length = 0; bats.push({ at: clock - +fixed.get('bat'), kind: 'cat', landed: true }); } nNow = Math.floor(p - ENTER); qNow = p - nNow; } else step(dt);
  fade += ((world.ready ? 1 : 0) - fade) * (frozen ? 1 : Math.min(1, dt * 1.8));
  if (!W || !world.ready) return;
  const shake = shaking(); lens = makeLens(qNow); cam = camera(qNow, shake);
  let pulse = 0; for (const x of pulses) if (clock > x.at) pulse += Math.exp(-(clock - x.at) * 4);
  const look = pointer ? E => { const d = ray(pointer), k = len(E) * 0.72; return add(cam.pos, d, k); } : null;
  info = world.render({ n: nNow, q: qNow, cam, lens, time: clock, dt: frozen ? 9 : dt, ...shake, bat: pawNow(), snow, flicker: 0.88 + 0.08 * Math.sin(clock * 11.3) + 0.07 * Math.sin(clock * 17.9 + 1) + 0.05 * Math.sin(clock * 5.1), pulses, pulse: Math.min(1.5, pulse), burst, look, ripple, fade, aperture: 0.62 * smooth(0.0, 0.1, Math.abs(qNow - 0.0)) + 0.10 });
  sound.at(p, qNow);
  root.style.setProperty('--away', smooth(0.24, 0.32, qNow) * smooth(1.2, 1.0, qNow) + smooth(-0.012, -0.05, qNow));
  if (frozen) { if (world.complete && allHere()) root.dataset.drawn = ++frames; return; }
  // Hold the frame rate by trading resolution, and win it back when the machine has a moment.
  if (raw > 0.25 || !world.complete) return;
  slow = slow * 0.95 + raw * 0.05; frames++;
  const down = frames > 70 && slow > 0.0225 && scale > 0.5, up = frames > 420 && slow < 0.0178 && scale < 1 && lifts < 4;
  if (down || up) { scale = Math.min(1, down ? scale * 0.84 : (lifts++, scale / 0.84)); world.quality.blur = scale > 0.55; frames = 0; slow = 0.016; resize(); }
}

// ---------- hands ----------
const ray = ([x, y]) => { const a = ((x / W) * 2 - 1 - lens.ox) / lens.fx, b = (1 - (y / H) * 2 - lens.oy) / lens.fy; return norm([0, 1, 2].map(i => cam.right[i] * a + cam.up[i] * b - cam.back[i])); };
const near = (d, c, r) => { const o = sub(c, cam.pos), t = dot(o, d); return t > 0 && len(sub(o, [d[0] * t, d[1] * t, d[2] * t])) < r ? t : 0; };
function touched(at) {
  if (!cam || !lens) return null; const d = ray(at), q = qNow, hits = [];
  if (q > 0.46) return { what: 'cat', t: 1 };
  const m = smooth(0.03, 0.125, q), peer = peering(q), c = [mix(-2.3, -1.6, peer), 0.7, mix(-0.3, 1.0, peer)];
  for (const [o, r] of [[c, 0.62], [add(c, [0.1, 1.0, 0.15]), 0.52]]) { const t = near(d, o, r); if (t) hits.push({ what: 'cat', t }); }
  if (info && info.G) { const t = near(d, info.G.t, GLOBE.r * 1.1); if (t) hits.push({ what: 'globe', t: t - 0.3 }); }
  if (m > 0.6) { for (const b of BAUBLES) { const t = b.at && near(d, b.at, 0.09); if (t) hits.push({ what: 'bauble', t: t - 0.12, b }); } for (let i = 0; i < 8; i++) { const t = near(d, [0, 0.2 + i * 0.33, 0], Math.max(0.12, 1.0 - i * 0.125)); if (t) hits.push({ what: 'tree', t }); } }
  return hits.sort((a, b) => a.t - b.t)[0] || null;
}
const dive = amount => { idle = 0; goal += amount; };
addEventListener('wheel', e => { e.preventDefault(); dive(clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -140, 140) * (e.ctrlKey ? -0.0022 : 0.00030)); }, { passive: false });
const fingers = new Map();
canvas.addEventListener('pointerdown', e => {
  if (e.button) return; canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()]; drag = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), moved: true }; return; }
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: e.timeStamp, moved: false, touch: e.pointerType === 'touch' }; spin = [0, 0];
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'touch') pointer = [e.clientX, e.clientY];
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (!drag) { const t = touched([e.clientX, e.clientY]); canvas.classList.toggle('on', !!t); return; }
  if (drag.pinch) { if (fingers.size < 2) return; const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); dive(Math.log(d / drag.pinch) * 0.12); drag.pinch = d; return; }
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
  drag.moved = true; canvas.classList.add('dragging'); idle = 0;
  const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly, dt = Math.max(8, e.timeStamp - drag.t) / 1000; drag.lx = e.clientX; drag.ly = e.clientY; drag.t = e.timeStamp;
  orbit[0] -= dx / W * 2.8; spin[0] = mix(spin[0], clamp(-dx / W * 2.8 / dt, -3, 3), 0.5);
  if (drag.touch) dive(-dy / H * 0.42); else { orbit[1] += dy / H * 2.0; orbit[1] = clamp(orbit[1], -0.6, 1.3); }
});
const release = e => {
  fingers.delete(e.pointerId); if (!drag) return; const d = drag; if (d.pinch && fingers.size) return; drag = null; canvas.classList.remove('dragging');
  if (d.moved || e.type === 'pointercancel') return;
  const t = touched([d.x, d.y]); if (!t) return;
  if (t.what === 'cat') strike(); else if (t.what === 'tree') strike('hand'); else if (t.what === 'globe') { idle = 9; auto = 1; goal += 0.12; }
  else { t.b.lit = 1.4; pulses.push({ at: clock, level: t.b.level }); sound.chime(t.b.note); }
};
canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => { pointer = null; });
canvas.addEventListener('keydown', e => {
  const k = { ArrowUp: () => dive(0.03), ArrowDown: () => dive(-0.03), ArrowLeft: () => { spin[0] = 1.2; idle = 0; }, ArrowRight: () => { spin[0] = -1.2; idle = 0; }, Enter: strike, ' ': strike }[e.key];
  if (k) { k(); e.preventDefault(); }
});

// ---------- sound and date ----------
const button = document.getElementById('music');
sound.onnote = (delay, level) => pulses.push({ at: clock + delay, level });
sound.onstate = on => { button.textContent = on ? 'Stop the music' : 'Play O Tannenbaum'; };
button.addEventListener('click', () => sound.toggle());
const today = new Date(), y = today.getFullYear(), mo = today.getMonth(), d = today.getDate(), days = Math.round((Date.UTC(y, 11, 25) - Date.UTC(y, mo, d)) / 864e5);
document.getElementById('count').textContent = mo === 11 && d === 25 ? 'Merry Christmas' : (mo === 11 && d > 25) || (mo === 0 && d < 7) ? 'Happy New Year' : days === 1 ? '1 day to Christmas' : `${days} days to Christmas`;

// A lost graphics context is worth one fresh start, not a loop of them.
canvas.addEventListener('webglcontextlost', () => { const last = +sessionStorage.getItem('lost') || 0; if (Date.now() - last > 60000) { sessionStorage.setItem('lost', Date.now()); location.reload(); } });
addEventListener('resize', resize); resize();
Promise.all(['italic 400 14px Grenze', '600 14px Grenze', '500 24px "Grenze Gotisch"'].map(f => document.fonts.load(f))).then(world.redrawSheet, () => {});
requestAnimationFrame(t => { last = t / 1000; frame(t); });
// For anyone reading this in the console: hill.p = 5.1
window.hill = { get p() { return p; }, set p(v) { p = goal = +v; } };
