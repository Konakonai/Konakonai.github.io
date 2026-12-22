/*
 * A music box that rises forever. Every note is plucked in several octaves at once under a fixed
 * loudness curve, and the whole tune is transposed by the depth of the shot: one world deeper is
 * one octave up, which under that curve sounds exactly like where it started (a Shepard scale).
 */
const A = [[60, .5], [65, .75], [65, .25], [65, 1.5], [67, .5], [69, .75], [69, .25], [69, 1.5], [69, .5], [67, .5], [69, .5], [70, 1], [64, 1], [67, 1], [65, 1.5]];
const B = [[72, .5], [72, .5], [69, .5], [74, 1.5], [72, .5], [72, .75], [70, .25], [70, 1.5], [70, .5], [70, .5], [67, .5], [72, 1.5], [70, .5], [70, .75], [69, .25], [69, 1.5]];
const TUNE = [...A, ...A, ...B, ...A], BEAT = 60 / 100;

export function createSound() {
  let ctx = null, out = null, room = null, noise = null, on = false, next = 0, i = 0, timer = 0, depth = 0, q = 0;
  const me = { onnote() {}, onstate() {} };
  function open() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      out = ctx.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 9000;
      const master = ctx.createGain(); master.gain.value = 0.5; const squash = ctx.createDynamicsCompressor(); out.connect(master).connect(squash).connect(ctx.destination);
      // A short synthetic room.
      const n = ctx.sampleRate * 1.9, buf = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / n, 3.2); }
      room = ctx.createConvolver(); room.buffer = buf; const wet = ctx.createGain(); wet.gain.value = 0.16; room.connect(wet).connect(out);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
    }
    return ctx.resume();
  }
  function tooth(f, t, gain) {
    for (const [ratio, level, decay] of [[1, 1, 1.6], [3.01, 0.20, 0.5], [6.2, 0.06, 0.18]]) {
      if (f * ratio > 11000) continue; const o = ctx.createOscillator(), e = ctx.createGain(); o.frequency.value = f * ratio;
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(level * gain, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0006 * gain, t + decay); o.connect(e); e.connect(out); e.connect(room); o.start(t); o.stop(t + decay + 0.05);
    }
  }
  function pluck(note, t, gain = 0.20) {
    const shift = ((depth % 1) + 1) % 1 * 12;
    for (let o = -2; o <= 3; o++) { const m = note + shift + o * 12, loud = Math.exp(-(((m - 77) / 11) ** 2)); if (loud > 0.02) tooth(440 * Math.pow(2, (m - 69) / 12), t, gain * loud); }
  }
  function schedule() {
    // A page in the background is only woken once a second, so it has to plan further ahead.
    while (next < ctx.currentTime + (document.hidden ? 2.5 : 0.25)) {
      if (i >= TUNE.length) { i = 0; next += BEAT * 2; }
      const [note, beats] = TUNE[i++]; pluck(note, next); if (!document.hidden) me.onnote(next - ctx.currentTime, 5 + (note - 60) / 14 * 41); next += beats * BEAT;
    }
  }
  me.toggle = async () => {
    if (on) { on = false; clearInterval(timer); me.onstate(false); return; }
    await open(); on = true; i = 0; next = ctx.currentTime + 0.12; schedule(); timer = setInterval(schedule, 80); me.onstate(true);
  };
  document.addEventListener('visibilitychange', () => { if (on) schedule(); });
  me.at = (p, now) => { depth = p; q = now; if (out) out.frequency.setTargetAtTime(q > 0.44 && q < 0.8 ? 2600 : 9000, ctx.currentTime, 0.25); };
  me.chime = async note => { await open(); pluck(note, ctx.currentTime + 0.01, 0.26); };
  me.glass = () => { if (!on) return; for (const [n, d] of [[96, 0], [103, 0.05], [108, 0.11]]) tooth(440 * Math.pow(2, (n - 69) / 12), ctx.currentTime + d, 0.035); };
  me.thump = delay => {
    if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), e = ctx.createGain(); s.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.2);
    e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.5, t + 0.008); e.gain.exponentialRampToValueAtTime(0.0006, t + 0.32); s.connect(f).connect(e).connect(out); s.start(t); s.stop(t + 0.4);
    for (let k = 0; k < 5; k++) tooth(1800 + k * 531, t + 0.03 + k * 0.045, 0.018);
  };
  return me;
}
