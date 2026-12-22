/*
 * The endless shot. q runs over one world: 0 is straight above the flat map, 0.13 the tree stands,
 * 0.47 the camera crosses the glass, 0.8 it passes through the window of the house, and at 1 it is
 * straight above the next map, 1,225 times smaller, which is q = 0 again.
 */
import { LOOP, GLOBE, HOUSE, TURN } from './layout.js';
import { frame, compose, invert, point, rot, Ry, mix, mix3, smooth, clamp, norm, cross, add } from './frames.js';

export const HUNG = compose(frame([GLOBE.x, GLOBE.y, GLOBE.z], Ry(TURN), GLOBE.r), frame([0, 0, 0]));   // V -> T, at rest
export const HOME = frame([HOUSE.x, HOUSE.y, HOUSE.z], undefined, HOUSE.s);                             // T' -> V
export const STEP = compose(HUNG, HOME), BACK = invert(STEP);                                        // T' -> T
export const ENTER = -0.2, LEAVE = 0.8, GLASS = 0.47;

const inV = (x, y, z) => point(HUNG, [x, y, z]), inNext = (x, y, z) => point(STEP, [x, y, z]);
const S = 1 / LOOP;
// q, focus point, distance, pitch, yaw
const KEYS = [
  [-0.20, [0, 1.5, 0], 10.4, 0.10, 0],
  [-0.12, [0, 0.7, 0], 7.4, 0.42, 0.10],
  [-0.05, [0, 0.1, 0], 5.0, 1.15, 0.05],
  [0.00, [0, 0, 0], 4.5, Math.PI / 2, 0],
  [0.03, [0, 0, 0], 4.5, Math.PI / 2, 0],
  [0.13, [-0.1, 1.42, 0], 7.6, 0.13, 0.02],
  [0.21, [-0.42, 1.24, 0], 6.7, 0.16, -0.18],
  [0.31, [GLOBE.x, GLOBE.y, GLOBE.z], 1.55, 0.10, 0.62],
  [0.41, [GLOBE.x, GLOBE.y - 0.01, GLOBE.z], 0.44, 0.07, 1.42],
  [0.47, [GLOBE.x, GLOBE.y - 0.01, GLOBE.z], 0.20, 0.06, TURN + 0.02],
  [0.56, inV(0, -0.20, 0), 0.145, 0.10, TURN + 0.12],
  [0.64, inV(0, -0.36, 0), 0.075, 0.24, TURN - 0.16],
  [0.72, inNext(0, 1.5, 0), 34 * S, 0.17, TURN],
  [0.80, inNext(0, 1.5, 0), 10.4 * S, 0.10, TURN],
];

function raw(q, tall) {
  if (q < ENTER) return through(BACK, raw(q + 1, tall));
  if (q >= LEAVE) return through(STEP, raw(q - 1, tall));
  let i = 0; while (i < KEYS.length - 2 && q >= KEYS[i + 1][0]) i++;
  const [q0, F0, D0, p0, y0] = KEYS[i], [q1, F1, D1, p1, y1] = KEYS[i + 1];
  const u = (q - q0) / (q1 - q0), v = u * u * (3 - 2 * u), D = Math.exp(mix(Math.log(D0), Math.log(D1), u));
  // While zooming, drift towards the next focus in proportion to the distance left, so the target never leaves the frame.
  const zoom = Math.abs(Math.log(D0 / D1)) > 0.35, w = zoom ? (D - D0) / (D1 - D0) : v;
  const F = mix3(F0, F1, w), pitch = mix(p0, p1, v), yaw = mix(y0, y1, v), cp = Math.cos(pitch);
  const k = q > -0.03 && q < 0.30 ? mix(1, tall, smooth(-0.03, 0, q) * smooth(0.30, 0.22, q)) : 1, room = Math.min(k, Math.max(1, 8.6 / D));
  const back = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp], right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  return { pos: add(F, back, D * room), right, up: cross(back, right), back, focus: D * room };
}
const through = (F, c) => ({ pos: point(F, c.pos), right: rot(F.R, c.right), up: rot(F.R, c.up), back: rot(F.R, c.back), focus: c.focus * F.s });

/* The keys leave corners in the path; averaging a few nearby samples rounds them off. */
const TAPS = [-0.02, -0.012, -0.005, 0, 0.005, 0.012, 0.02], WEIGHTS = [0.06, 0.14, 0.2, 0.2, 0.2, 0.14, 0.06];
export function shot(q, tall = 1) {
  const o = { pos: [0, 0, 0], back: [0, 0, 0], up: [0, 0, 0], focus: 0 };
  TAPS.forEach((d, i) => {
    const c = raw(q + d, tall), w = WEIGHTS[i];
    o.pos = add(o.pos, c.pos, w); o.back = add(o.back, c.back, w); o.up = add(o.up, c.up, w); o.focus += Math.log(c.focus) * w;
  });
  o.back = norm(o.back); o.right = norm(cross(o.up, o.back)); o.up = cross(o.back, o.right); o.focus = Math.exp(o.focus);
  return o;
}

/* Seconds the autopilot spends between marks. It lingers where there is something to look at. */
const PACE = [[-0.20, 0], [-0.10, 4.5], [0.0, 8.5], [0.03, 11], [0.13, 16], [0.21, 23], [0.31, 28], [0.41, 32], [0.47, 34.5], [0.56, 40], [0.64, 46], [0.72, 50], [0.80, 53.5]];
export function pace(q) {
  let i = 0; while (i < PACE.length - 2 && q >= PACE[i + 1][0]) i++;
  const v = j => { const a = PACE[clamp(j, 0, PACE.length - 2)], b = PACE[clamp(j, 0, PACE.length - 2) + 1]; return (b[0] - a[0]) / (b[1] - a[1]); };
  const u = (q - PACE[i][0]) / (PACE[i + 1][0] - PACE[i][0]);
  return u < 0.5 ? mix((v(i - 1) + v(i)) / 2, v(i), u * 2) : mix(v(i), (v(i) + v(i + 1)) / 2, u * 2 - 1);
}
