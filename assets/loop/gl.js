import { STRIDE } from './contour.js';

export function start(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const programs = {}, sizes = { [gl.FLOAT]: 1, [gl.FLOAT_VEC2]: 2, [gl.FLOAT_VEC3]: 3, [gl.FLOAT_VEC4]: 4, [gl.FLOAT_MAT4]: 16 };

  function program(name, [vs, fs]) {
    const p = gl.createProgram(), shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, text]) => {
      const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s;
    });
    gl.linkProgram(p);
    programs[name] = { p, shaders, name, ready: false };
  }
  function finish(q) {
    if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) throw new Error(q.name + ': ' + (gl.getProgramInfoLog(q.p) || '') + q.shaders.map(s => gl.getShaderInfoLog(s)).join('\n'));
    q.u = {}; let unit = 0;
    for (let i = 0; i < gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS); i++) {
      const { name, type, size } = gl.getActiveUniform(q.p, i), at = gl.getUniformLocation(q.p, name), key = name.replace('[0]', '');
      const n = sizes[type];
      q.u[key] = n === 16 ? v => gl.uniformMatrix4fv(at, false, v) : n === 1 ? (size > 1 ? v => gl.uniform1fv(at, v) : v => gl.uniform1f(at, v))
        : n ? v => gl[`uniform${n}fv`](at, v)
        : (slot => { gl.useProgram(q.p); gl.uniform1i(at, slot); return v => { gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, v); }; })(unit++);
    }
    q.ready = true;
  }
  function use(name, ...sets) {
    const q = programs[name]; if (!q.ready) finish(q);
    gl.useProgram(q.p);
    for (const set of sets) for (const k in set) if (q.u[k]) q.u[k](set[k]);
    return q;
  }
  const buffer = (data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; };

  function paperAttributes(vb) {
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    [[0, 3, gl.FLOAT, false, 0], [1, 4, gl.BYTE, true, 12], [2, 4, gl.UNSIGNED_BYTE, true, 16], [3, 4, gl.UNSIGNED_BYTE, true, 20], [4, 1, gl.FLOAT, false, 24]]
      .forEach(([i, n, type, normal, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, normal, STRIDE, at); });
  }
  function mesh({ vertices, index, count }) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = buffer(vertices); paperAttributes(vb);
    const ib = buffer(index, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
    return { vao, vb, ib, count, mode: gl.TRIANGLES };
  }
  // attribs: [[location, components, offset in floats]...], stride in floats
  function many(base, floats, stride, attribs, dynamic = false) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    base.attributes ? base.attributes() : paperAttributes(base.vb);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, base.ib);
    const b = buffer(floats, gl.ARRAY_BUFFER, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    for (const [i, n, at] of attribs) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    return { vao, count: base.count, n: floats.length / stride, b, stride, update(data, n) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); this.n = n ?? data.length / stride; } };
  }
  function shape(floats, index, attribs, stride) {
    const vb = buffer(floats), o = { vb, count: index.length };
    o.attributes = () => { gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const [i, n, at] of attribs) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); } };
    o.vao = gl.createVertexArray(); gl.bindVertexArray(o.vao); o.attributes(); o.ib = buffer(index, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
    return o;
  }
  // One reusable buffer for tails, paws and ribbons, rebuilt whenever they move.
  const loose = (() => {
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); paperAttributes(vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bindVertexArray(null);
    return m => {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.f.subarray(0, m.nv * 7), gl.STREAM_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index.subarray(0, m.ni), gl.STREAM_DRAW);
      return { vao, count: m.ni };
    };
  })();
  function draw(o) {
    if (!o.count) return; gl.bindVertexArray(o.vao);
    if (o.n === undefined) gl.drawElements(gl.TRIANGLES, o.count, gl.UNSIGNED_INT, 0);
    else if (o.n > 0) gl.drawElementsInstanced(gl.TRIANGLES, o.count, gl.UNSIGNED_INT, 0, o.n);
  }
  function texture(source) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    const set = s => { gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, s); gl.generateMipmap(gl.TEXTURE_2D); };
    set(source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return { t, set };
  }
  function target(w, h, { depth = false, samples = 0, colour = true, shadow = false } = {}) {
    const o = { w, h, fb: gl.createFramebuffer(), kill: [] }, fmt = half ? gl.RGBA16F : gl.RGBA8;
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb);
    const tex = (internal, format, type, filter) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); o.kill.push(() => gl.deleteTexture(t)); return t;
    };
    const rb = (f, at) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); o.kill.push(() => gl.deleteRenderbuffer(r)); };
    if (samples) { rb(fmt, gl.COLOR_ATTACHMENT0); rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT); }
    else {
      if (colour) { o.tex = tex(fmt, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, gl.LINEAR); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.tex, 0); }
      if (depth || shadow) {
        o.depth = tex(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, shadow ? gl.LINEAR : gl.NEAREST);
        if (shadow) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, o.depth, 0);
        if (!colour) { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
      }
    }
    o.free = () => { gl.deleteFramebuffer(o.fb); o.kill.forEach(f => f()); };
    return o;
  }
  return { gl, half, program, programs, finish, use, mesh, many, shape, loose, draw, texture, target };
}
