/*
 * Everything in this world is a stack of contour layers.
 * This file turns signed distance functions, boxes and lathes into such stacks.
 *
 * Vertex layout, 28 bytes:
 *   0  position   3 x f32
 *  12  normal     4 x i8   (w unused)
 *  16  colour     4 x u8   (a = how much it glows)
 *  20  misc       4 x u8   (distance to the layer edge, ambient occlusion, line strength, gloss)
 *  24  layer      f32      (runs 0..n up a wall; a contour line sits just below every integer)
 */
export const STRIDE = 28;

export class Mesh {
  constructor(vertices = 4096) {
    this.buffer = new ArrayBuffer(vertices * STRIDE);
    this.f = new Float32Array(this.buffer); this.u = new Uint32Array(this.buffer);
    this.index = new Uint32Array(vertices * 2);
    this.nv = 0; this.ni = 0;
  }
  vertex(x, y, z, nx, ny, nz, r, g, b, glow, edge, ao, line, gloss, layer) {
    if ((this.nv + 1) * STRIDE > this.buffer.byteLength) {
      const next = new ArrayBuffer(this.buffer.byteLength * 2);
      new Uint8Array(next).set(new Uint8Array(this.buffer));
      this.buffer = next; this.f = new Float32Array(next); this.u = new Uint32Array(next);
    }
    const o = this.nv * 7, i8 = v => (Math.max(-127, Math.min(127, Math.round(v * 127))) & 255), u8 = v => Math.max(0, Math.min(255, Math.round(v * 255)));
    this.f[o] = x; this.f[o + 1] = y; this.f[o + 2] = z;
    this.u[o + 3] = i8(nx) | i8(ny) << 8 | i8(nz) << 16;
    this.u[o + 4] = (u8(r) | u8(g) << 8 | u8(b) << 16 | u8(glow) << 24) >>> 0;
    this.u[o + 5] = (u8(edge) | u8(ao) << 8 | u8(line) << 16 | u8(gloss) << 24) >>> 0;
    this.f[o + 6] = layer;
    return this.nv++;
  }
  triangle(a, b, c) {
    if (this.ni + 3 > this.index.length) { const n = new Uint32Array(this.index.length * 2); n.set(this.index); this.index = n; }
    this.index[this.ni++] = a; this.index[this.ni++] = b; this.index[this.ni++] = c;
  }
  quad(a, b, c, d) { this.triangle(a, b, c); this.triangle(a, c, d); }
  pack() { return { vertices: this.buffer.slice(0, this.nv * STRIDE), index: this.index.slice(0, this.ni).buffer, count: this.ni }; }
}

// ---------- distance functions ----------
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const ellipsoid = (x, y, z, a, b, c) => {
  const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1;
};
export const capsule = (x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) => {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(px - dx * h, py - dy * h, pz - dz * h) - (ra + (rb - ra) * h);
};
export const roundBox = (x, y, z, hx, hy, hz, r) => {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

// ---------- the slicer ----------
/*
 * Cuts sdf into n flat layers of height h starting at y0 and extrudes each one.
 * color(x, y, z, nx, ny, nz, out) fills out with [r, g, b, glow, gloss].
 */
export function slice(mesh, { sdf, box, y0, h, n, cell, color, band = 0.03, line = 1, reach = 0.35, bottoms = true }) {
  const [x0, x1, z0, z1] = box;
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), w = nx + 1;
  const sample = k => {
    if (k < 0 || k >= n) return null;
    const g = new Float32Array(w * (nz + 1)), y = y0 + (k + 0.5) * h;
    for (let j = 0, i = 0; j <= nz; j++) for (let c = 0; c <= nx; c++) g[i++] = sdf(x0 + c * cell, y, z0 + j * cell);
    return g;
  };
  const occlusion = (x, y, z, ax, ay, az) => {
    let o = 0, weight = 0.62;
    for (let i = 1; i <= 4; i++) { const t = reach * i * i / 16 + 0.01; o += Math.max(0, t - sdf(x + ax * t, y + ay * t, z + az * t)) / t * weight; weight *= 0.62; }
    return Math.max(0.12, 1 - o * 0.72);
  };
  const out = [0, 0, 0, 0, 0];
  const put = (x, y, z, ax, ay, az, edge, layer) => {
    color(x, y, z, ax, ay, az, out);
    return mesh.vertex(x, y, z, ax, ay, az, out[0], out[1], out[2], out[3], edge, occlusion(x, y, z, ax, ay, az), line, out[4] || 0, layer);
  };
  const px = new Float64Array(8), pz = new Float64Array(8), pe = new Float64Array(8), cross = new Uint8Array(8), ids = new Int32Array(8);
  const cx = [0, 1, 1, 0], cz = [0, 0, 1, 1], val = [0, 0, 0, 0], e = cell * 0.5;

  let below = null, here = sample(0), above;
  for (let k = 0; k < n; k++) {
    above = sample(k + 1);
    const yb = y0 + k * h, yt = yb + h, ym = yb + h / 2;
    const covered = (g, i) => g && g[i] < -cell * 0.1 && g[i + 1] < -cell * 0.1 && g[i + w] < -cell * 0.1 && g[i + w + 1] < -cell * 0.1;
    for (let j = 0; j < nz; j++) {
      for (let c = 0; c < nx; c++) {
        const i = j * w + c;
        val[0] = here[i]; val[1] = here[i + 1]; val[2] = here[i + w + 1]; val[3] = here[i + w];
        if (val[0] > 0 && val[1] > 0 && val[2] > 0 && val[3] > 0) continue;
        const top = !covered(above, i), bot = bottoms && !covered(below, i);
        const full = val[0] <= 0 && val[1] <= 0 && val[2] <= 0 && val[3] <= 0;
        if (full && !top && !bot) continue;
        const gx = (val[1] + val[2] - val[0] - val[3]) / (2 * cell), gz = (val[2] + val[3] - val[0] - val[1]) / (2 * cell);
        const steep = Math.max(0.35, Math.hypot(gx, gz));
        let count = 0;
        for (let q = 0; q < 4; q++) {
          const r = (q + 1) & 3, a = val[q], b = val[r];
          if (a <= 0) { px[count] = x0 + (c + cx[q]) * cell; pz[count] = z0 + (j + cz[q]) * cell; pe[count] = Math.min(1, -a / steep / band); cross[count++] = 0; }
          if ((a <= 0) !== (b <= 0)) {
            const t = a / (a - b);
            px[count] = x0 + (c + cx[q] + (cx[r] - cx[q]) * t) * cell; pz[count] = z0 + (j + cz[q] + (cz[r] - cz[q]) * t) * cell;
            pe[count] = 0; cross[count++] = a <= 0 ? 1 : 2;            // 1 leaving the shape, 2 entering it
          }
        }
        if (top) {
          for (let q = 0; q < count; q++) ids[q] = put(px[q], yt, pz[q], 0, 1, 0, pe[q], 0.5);
          for (let q = 1; q < count - 1; q++) mesh.triangle(ids[0], ids[q + 1], ids[q]);
        }
        if (bot) {
          for (let q = 0; q < count; q++) ids[q] = put(px[q], yb, pz[q], 0, -1, 0, 1, 0.5);
          for (let q = 1; q < count - 1; q++) mesh.triangle(ids[0], ids[q], ids[q + 1]);
        }
        for (let q = 0; q < count; q++) {
          const r = (q + 1) % count;
          if (cross[q] !== 1 || cross[r] !== 2) continue;
          const wall = (ex, ez) => {
            let ax = sdf(ex + e, ym, ez) - sdf(ex - e, ym, ez), az = sdf(ex, ym, ez + e) - sdf(ex, ym, ez - e);
            const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
            return [put(ex, yb, ez, ax, 0, az, 1, k), put(ex, yt, ez, ax, 0, az, 1, k + 0.9999)];
          };
          const [ab, at] = wall(px[q], pz[q]), [bb, bt] = wall(px[r], pz[r]);
          mesh.quad(ab, at, bt, bb);
        }
      }
    }
    below = here; here = above;
  }
  return mesh;
}

// ---------- boxes and lathes, for furniture and houses ----------
export function box(mesh, x, y, z, hx, hy, hz, c, { layer = 0.3, line = 1, glow = 0, gloss = 0, ao = 0.72, top = null, yaw = 0, skip = '' } = {}) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const T = top || c;
  const v = (px, py, pz, nx, ny, nz, col, edge, occ, l) => mesh.vertex(
    x + px * cs + pz * sn, y + py, z - px * sn + pz * cs, nx * cs + nz * sn, ny, -nx * sn + nz * cs,
    col[0], col[1], col[2], glow, edge, occ, line, gloss, l);
  const L = 2 * hy / layer;
  const side = (ax, az, bx, bz, nx, nz) => {
    const a = v(ax, -hy, az, nx, 0, nz, c, 1, ao, 0.001), b = v(bx, -hy, bz, nx, 0, nz, c, 1, ao, 0.001);
    const d = v(bx, hy, bz, nx, 0, nz, c, 1, 1, L - 0.001), e = v(ax, hy, az, nx, 0, nz, c, 1, 1, L - 0.001);
    mesh.quad(a, b, d, e);
  };
  if (!skip.includes('s')) side(-hx, hz, hx, hz, 0, 1);
  if (!skip.includes('n')) side(hx, -hz, -hx, -hz, 0, -1);
  if (!skip.includes('e')) side(hx, hz, hx, -hz, 1, 0);
  if (!skip.includes('w')) side(-hx, -hz, -hx, hz, -1, 0);
  const cap = (yy, ny, col, occ) => {
    // An inset ring lets the edge line keep a constant width.
    const i = Math.min(hx * 0.999, hz * 0.999, Math.max(0.03, Math.min(0.13, layer * 0.3))), o = [[-hx, hz], [hx, hz], [hx, -hz], [-hx, -hz]], n = [[-hx + i, hz - i], [hx - i, hz - i], [hx - i, -hz + i], [-hx + i, -hz + i]];
    const a = o.map(p => v(p[0], yy, p[1], 0, ny, 0, col, 0, occ, 0.5)), b = n.map(p => v(p[0], yy, p[1], 0, ny, 0, col, 1, occ, 0.5));
    for (let q = 0; q < 4; q++) { const r = (q + 1) % 4; ny > 0 ? mesh.quad(a[q], a[r], b[r], b[q]) : mesh.quad(a[r], a[q], b[q], b[r]); }
    ny > 0 ? mesh.quad(b[0], b[1], b[2], b[3]) : mesh.quad(b[3], b[2], b[1], b[0]);
  };
  if (!skip.includes('t')) cap(hy, 1, T, 1);
  if (!skip.includes('b')) cap(-hy, -1, c, ao * 0.7);
  return mesh;
}

// steps: [bottom, top, radius, colour, options]
export function lathe(mesh, x, z, steps, { sides = 24, layer = 0.1, line = 1, gloss = 0, ao = 0.75 } = {}) {
  for (const [yb, yt, r, c, o = {}] of steps) {
    const glow = o.glow || 0, T = o.top || c, L = Math.max(1, Math.round((yt - yb) / layer));
    const ring = [];
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * Math.PI * 2, nx = Math.cos(a), nz = Math.sin(a);
      ring.push([
        mesh.vertex(x + nx * r, yb, z + nz * r, nx, 0, nz, c[0], c[1], c[2], glow, 1, ao, line, gloss, 0.001),
        mesh.vertex(x + nx * r, yt, z + nz * r, nx, 0, nz, c[0], c[1], c[2], glow, 1, 1, line, gloss, L - 0.001),
        mesh.vertex(x + nx * r, yt, z + nz * r, 0, 1, 0, T[0], T[1], T[2], glow, 0, 1, line, gloss, 0.5),
        mesh.vertex(x + nx * r, yb, z + nz * r, 0, -1, 0, c[0], c[1], c[2], glow, 1, ao * 0.7, line, gloss, 0.5),
      ]);
    }
    const mt = mesh.vertex(x, yt, z, 0, 1, 0, T[0], T[1], T[2], glow, Math.min(1, r / 0.03), 1, line, gloss, 0.5);
    const mb = mesh.vertex(x, yb, z, 0, -1, 0, c[0], c[1], c[2], glow, 1, ao * 0.6, line, gloss, 0.5);
    for (let i = 0; i < sides; i++) {
      const a = ring[i], b = ring[i + 1];
      mesh.quad(a[0], a[1], b[1], b[0]); mesh.triangle(mt, b[2], a[2]); mesh.triangle(mb, a[3], b[3]);
    }
  }
  return mesh;
}
