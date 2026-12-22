/*
 * Where things are. Shared by the mesh worker and the renderer.
 *
 * Three nested frames repeat forever:
 *   T  table frame: the sheet of the map is y = 0, 2.5 wide, the tree is 2.75 tall
 *   V  village frame: the inside of the glass bauble, a unit sphere, seen looking along -z
 *   T' the table frame of the next world, inside the main house of the village
 * One trip T -> T' shrinks everything by exactly LOOP, which is also the scale printed on the map.
 */
export const LOOP = 1225;
export const LEVELS = 49, HEIGHT = 2.75, DZ = HEIGHT / LEVELS, BOARD = 1.25;
export const GLOBE = { x: 0.1, y: 0.98, z: 1.04, r: 0.2 };
export const HOUSE = { x: 0, y: -0.392, z: 0, s: 1 / (LOOP * GLOBE.r) };
export const TURN = 1.60;                       // the village looks back at the cat, not at the tree
export const ROOM = { x: 11, z0: -8, z1: 9, y0: -3.2, y1: 9 };
/* How far the cat has leaned in to stare. It waits until the camera is inside the glass. */
export const peering = q => { const t = Math.min(1, Math.max(0, (q - 0.485) / 0.075)); return t * t * (3 - 2 * t); };
export const WINDOWS = {
  n: { x0: 2.5, x1: 6.9, y0: 0.4, y1: 5.4 }, s: { x0: -2.3, x1: 2.3, y0: -0.2, y1: 5.0 }, e: { x0: -3, x1: 2, y0: 0.2, y1: 4.8 }, w: { x0: 0, x1: 4.5, y0: 0.2, y1: 4.8 },
};
export const FIRE = { x: -5.6, y: -1.35, z: -7.3 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

// ---------- the hill and the tree ----------
const TRUNK = 3, TIER = 9, TIERS = [1, 0.83, 0.66, 0.49, 0.32, 0.04], BOUGHS = [19, 17, 14, 11, 8];
export function mapRadius(level, th) {
  const u = clamp(level / LEVELS, 0, 1);
  const base = 0.03 + 0.88 * Math.pow(1 - u, 0.95) + 0.012 * Math.sin(u * 5 * TAU);
  const spurs = 0.10 * Math.sin(th + 0.6) + 0.09 * Math.sin(2 * th + 1.9) + 0.09 * Math.sin(3 * th + 0.4 + u * 1.2)
    + 0.045 * Math.sin(5 * th + 2.2 - u * 0.8) + 0.02 * Math.sin(9 * th + u * 2);
  return base * (1 + spurs * (0.35 + 0.65 * (1 - u)));
}
export function treeRadius(level, th) {
  if (level < TRUNK) return 0.085;
  const i = clamp(Math.floor((level - TRUNK) / TIER), 0, 4), t = clamp((level - TRUNK - i * TIER) / TIER, 0, 1);
  const inner = i === 4 ? 0.03 : TIERS[i + 1] * 0.62, r = mix(TIERS[i], inner, Math.pow(t, 0.72));
  const point = 1 - Math.abs(Math.sin(BOUGHS[i] * th / 2 + i * 1.3));
  return r * (1 + 0.15 * Math.pow(1 - t, 1.3) * (point - 0.4));
}
export function coneRadius(level) {
  const f = clamp((level - TRUNK) / TIER, 0, 4.999), i = Math.floor(f);
  return mix(TIERS[i], TIERS[i + 1], f - i) + 0.015;
}
export const GARLAND_TURNS = 6.5;
export const garlandAt = f => ({ level: mix(3.4, 47.5, f), th: 0.4 + f * GARLAND_TURNS * TAU });

// ---------- the village ----------
export const LAKE = { x: -0.29, z: 0.35, r: 0.13 }, TRACK = 0.64, TRACK_Y = -0.405, CHURCH = { x: -0.34, z: -0.36 };
export function ground(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  let h = -0.44 + 0.012 * Math.sin(9 * x + 1) * Math.cos(8 * z);
  h += (0.10 + 0.05 * Math.sin(3 * a + 1) + 0.03 * Math.sin(7 * a)) * smooth(0.42, 0.95, r);
  h += 0.13 * Math.exp(-((x - CHURCH.x) ** 2 + (z - CHURCH.z) ** 2) / 0.022);
  h += 0.09 * Math.exp(-((x - 0.44) ** 2 + (z + 0.3) ** 2) / 0.02);
  h += 0.05 * Math.exp(-((x - 0.42) ** 2 + (z - 0.3) ** 2) / 0.015);
  const street = Math.exp(-((x / 0.05) ** 2)) * smooth(-0.02, 0.08, z);
  h = mix(h, -0.424, street);
  h = mix(h, -0.4065, Math.exp(-((r / 0.085) ** 4)));
  h = mix(h, -0.448, smooth(LAKE.r + 0.05, LAKE.r, Math.hypot(x - LAKE.x, z - LAKE.z)));
  h = mix(h, TRACK_Y - 0.004, Math.exp(-(((r - TRACK) / 0.028) ** 4)));
  h = mix(h, -0.31, Math.exp(-((Math.hypot(x - CHURCH.x, z - CHURCH.z) / 0.055) ** 4)));
  return h;
}
let seed = 1225;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export function plan() {
  seed = 1225;
  const houses = [], pines = [], lamps = [];
  const clear = (x, z, d) => houses.every(h => Math.hypot(h.x - x, h.z - z) > d) && Math.hypot(x, z) > 0.115
    && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 0.035 && Math.hypot(x - CHURCH.x, z - CHURCH.z) > 0.085 && Math.abs(Math.hypot(x, z) - TRACK) > 0.05;
  const tints = [[0.62, 0.16, 0.14], [0.86, 0.62, 0.24], [0.20, 0.36, 0.42], [0.80, 0.76, 0.68], [0.34, 0.44, 0.30], [0.70, 0.36, 0.20]];
  const house = (x, z, yaw, s) => houses.push({ x, z, y: ground(x, z), yaw, s: HOUSE.s * s, tint: tints[Math.floor(rand() * tints.length)] });
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {               // along the street
    const z = 0.15 + i * 0.105, x = side * (0.108 + rand() * 0.02);
    if (clear(x, z, 0.07)) house(x, z, side < 0 ? Math.PI / 2 + (rand() - 0.5) * 0.3 : -Math.PI / 2 + (rand() - 0.5) * 0.3, 0.62 + rand() * 0.22);
  }
  for (let n = 0; n < 900 && houses.length < 34; n++) {
    const a = rand() * TAU, r = 0.16 + Math.sqrt(rand()) * 0.62, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 0.1 && z > 0) continue;
    if (clear(x, z, 0.105)) house(x, z, Math.atan2(-x, -z) + (rand() - 0.5) * 0.9, 0.6 + rand() * 0.35);
  }
  for (let n = 0; n < 4000 && pines.length < 420; n++) {
    const a = rand() * TAU, r = 0.12 + Math.pow(rand(), 0.6) * 0.76, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 0.05 && z > 0) continue;
    if (!clear(x, z, 0.055) || (r < 0.5 && rand() < 0.72) || Math.hypot(x, ground(x, z), z) > 0.93) continue;
    pines.push({ x, z, y: ground(x, z) - 0.002, s: 0.035 + rand() * 0.045, yaw: rand() * TAU });
  }
  for (let i = 0; i < 6; i++) for (const side of [-1, 1]) { const z = 0.1 + i * 0.095, x = side * 0.034; lamps.push({ x, z, y: ground(x, z), s: HOUSE.s, yaw: 0 }); }
  return { houses, pines, lamps };
}
