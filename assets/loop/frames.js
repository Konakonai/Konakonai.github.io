/* Double-precision similarity transforms: point -> s * R * point + t. R is row-major. */
export const identity = () => ({ R: [1, 0, 0, 0, 1, 0, 0, 0, 1], s: 1, t: [0, 0, 0] });
export const mulR = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return o; };
export const rot = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
export const rotT = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
export const Rx = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const Ry = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const Rz = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
export const point = (F, p) => { const q = rot(F.R, p); return [q[0] * F.s + F.t[0], q[1] * F.s + F.t[1], q[2] * F.s + F.t[2]]; };
export const unpoint = (F, p) => { const q = rotT(F.R, [p[0] - F.t[0], p[1] - F.t[1], p[2] - F.t[2]]); return [q[0] / F.s, q[1] / F.s, q[2] / F.s]; };
export const compose = (A, B) => ({ R: mulR(A.R, B.R), s: A.s * B.s, t: point(A, B.t) });
export const invert = F => { const R = [F.R[0], F.R[3], F.R[6], F.R[1], F.R[4], F.R[7], F.R[2], F.R[5], F.R[8]], s = 1 / F.s, q = rot(R, F.t); return { R, s, t: [-q[0] * s, -q[1] * s, -q[2] * s] }; };
export const frame = (t, R = [1, 0, 0, 0, 1, 0, 0, 0, 1], s = 1) => ({ R, s, t });
/* Column-major mat4 of a frame, optionally squashing y. */
export const mat4 = (F, sy = 1) => { const { R, s, t } = F; return new Float32Array([R[0] * s, R[3] * s, R[6] * s, 0, R[1] * s * sy, R[4] * s * sy, R[7] * s * sy, 0, R[2] * s, R[5] * s, R[8] * s, 0, t[0], t[1], t[2], 1]); };

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* A camera is { pos, right, up, back } in root coordinates; seen from a frame it is the same thing in that frame's units. */
export const camIn = (cam, F) => ({ pos: unpoint(F, cam.pos), right: rotT(F.R, cam.right), up: rotT(F.R, cam.up), back: rotT(F.R, cam.back) });
export function viewProjection(c, near, far, lens) {
  const { fx, fy, ox, oy } = lens, r = c.right, u = c.up, b = c.back;
  const tx = -dot(r, c.pos), ty = -dot(u, c.pos), tz = -dot(b, c.pos), A = (far + near) / (near - far), B = 2 * far * near / (near - far);
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) { m[i * 4] = fx * r[i] - ox * b[i]; m[i * 4 + 1] = fy * u[i] - oy * b[i]; m[i * 4 + 2] = A * b[i]; m[i * 4 + 3] = -b[i]; }
  m[12] = fx * tx - ox * tz; m[13] = fy * ty - oy * tz; m[14] = A * tz + B; m[15] = -tz;
  return m;
}
