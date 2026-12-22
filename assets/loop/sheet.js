/* The printed map: one opaque drawing for the paper, one transparent drawing that lies on top of the hill. */
import { mapRadius, garlandAt, LEVELS, LOOP } from './layout.js';
const TAU = Math.PI * 2, SIZE = 2048, U = SIZE / 2.5;
const at = (x, z) => [(x + 1.25) * U, (z + 1.25) * U];

export function drawSheet() {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f3ea'; g.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(90,80,60,${Math.random() * 0.035})`; g.fillRect(Math.random() * SIZE, Math.random() * SIZE, 1 + Math.random() * 3, 1); }
  const inset = 0.075 * U;
  g.save(); g.beginPath(); g.rect(inset, inset, SIZE - 2 * inset, SIZE - 2 * inset); g.clip();
  g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, SIZE, SIZE);
  for (let j = 0; j < 9; j++) {
    g.beginPath();
    for (let i = 0; i <= 200; i++) {
      const a = i / 200 * TAU, r = (1.0 + 0.105 * j) * (1 + 0.10 * Math.sin(a + 0.6) + 0.09 * Math.sin(2 * a + 1.9 - j * 0.12) + 0.08 * Math.sin(3 * a + 0.4 - j * 0.2));
      const p = at(Math.cos(a) * r, Math.sin(a) * r); i ? g.lineTo(...p) : g.moveTo(...p);
    }
    g.strokeStyle = 'rgba(160,103,58,.8)'; g.lineWidth = j % 5 === 2 ? 5 : 2.4; g.stroke();
  }
  // 66°33′N 25°12′E lies on the Arctic Circle, in Finnish Lapland.
  g.strokeStyle = 'rgba(38,116,172,.85)'; g.lineWidth = 3; g.setLineDash([30, 12, 6, 12]);
  for (const [a, b] of [[at(-1.25, 0.98), at(1.25, 0.98)], [at(-1.0, -1.25), at(-1.0, 1.25)]]) { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
  g.setLineDash([]); g.fillStyle = '#2674ac'; g.font = 'italic 400 46px Grenze, Georgia, serif'; g.textBaseline = 'middle';
  g.textAlign = 'right'; g.fillText('Arctic Circle 66°33′N', ...at(1.12, 1.045)); g.textAlign = 'left'; g.fillText('25°12′E', ...at(-0.98, -1.08));
  // True to scale: the next hill is exactly this much smaller.
  g.fillStyle = '#17364a'; g.font = '600 58px Grenze, Georgia, serif'; g.fillText('1:' + LOOP.toLocaleString('en'), ...at(-1.13, 1.045));
  g.restore();
  g.strokeStyle = '#17364a'; g.lineWidth = 4; g.strokeRect(inset, inset, SIZE - 2 * inset, SIZE - 2 * inset);
  g.lineWidth = 9;
  for (let i = 0; i < 10; i++) if (i % 2) for (const s of [0, 1]) {
    const w = (SIZE - 2 * inset) / 10, a = inset + i * w, o = s ? SIZE - inset + 14 : inset - 14;
    g.beginPath(); g.moveTo(a, o); g.lineTo(a + w, o); g.moveTo(o, a); g.lineTo(o, a + w); g.stroke();
  }
  return c;
}

export function drawOverlay() {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d');
  g.beginPath();
  for (let i = 0; i <= 1400; i++) { const { level, th } = garlandAt(i / 1400), r = mapRadius(level, th), p = at(Math.cos(th) * r, Math.sin(th) * r); i ? g.lineTo(...p) : g.moveTo(...p); }
  g.strokeStyle = '#c8324a'; g.lineWidth = 4.6; g.setLineDash([17, 11]); g.stroke(); g.setLineDash([]);
  const text = (s, x, y, font, colour, align = 'center') => {
    g.font = font; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 15; g.strokeStyle = 'rgba(252,253,251,.95)'; g.strokeText(s, x, y); g.fillStyle = colour; g.fillText(s, x, y);
  };
  for (const k of [10, 20, 30, 40]) { const th = -Math.PI / 2 - 0.12, r = mapRadius(k - 1, th); text(String(k * 25), ...at(Math.cos(th) * r, Math.sin(th) * r), '600 40px Grenze, Georgia, serif', '#8a5226'); }
  const [x, y] = at(0, 0), r = 27;
  g.beginPath(); for (let i = 0; i < 3; i++) g.lineTo(x + Math.sin(i * TAU / 3) * r, y - Math.cos(i * TAU / 3) * r); g.closePath();
  g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#17364a'; g.lineWidth = 6; g.stroke(); g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fillStyle = '#17364a'; g.fill();
  text('Mt Lilya', x + 44, y - 16, '500 76px "Grenze Gotisch", Grenze, serif', '#17364a', 'left');
  text((LEVELS * 25).toLocaleString('en') + ' m', x + 46, y + 44, '600 44px Grenze, serif', '#17364a', 'left');
  return c;
}
