// Dev-only: key the green out of the extracted frames (soft alpha, despill on the edge only so the dark green apron is untouched).
// usage: node scripts/walk-key.mjs <rawdir> <outdir>   -> RGBA PNGs plus bbox.json
import { chromium } from 'playwright';
import fs from 'node:fs';
const [rawDir, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync('/tmp/walk-blank.html', '<html></html>');
const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });
const p = await b.newPage();
await p.goto('file:///tmp/walk-blank.html');
await p.addScriptTag({ content: `
window.keyFrame = async (url) => {
  const img = new Image(); img.src = url; await img.decode();
  const W = img.width, H = img.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, H), px = d.data;
  const gdOf = (i) => px[i + 1] - Math.max(px[i], px[i + 2]);
  const A = new Float32Array(W * H);
  const T0 = 45, T1 = 150; // greenness (g minus the larger of r, b): the apron stays well under T0, the screen is far above T1
  for (let k = 0; k < W * H; k++) { const gd = gdOf(k * 4); const a0 = gd <= T0 ? 1 : gd >= T1 ? 0 : 1 - (gd - T0) / (T1 - T0); A[k] = Math.max(0, Math.min(1, (a0 - 0.3) / 0.7)); } // the faintest 30% of the edge is mostly green: cut it
  // the screen is the area of faint pixels that is connected to the picture border; faint pixels elsewhere (a strap highlight, a hole
  // between arm and body) are only kept transparent when they are really screen-green
  const out = new Uint8Array(W * H), stack = [];
  const push = (x, y) => { const k = y * W + x; if (!out[k] && A[k] < 0.5) { out[k] = 1; stack.push(k); } };
  for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); } for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
  while (stack.length) { const k = stack.pop(), x = k % W, y = (k / W) | 0; if (x > 0) push(x - 1, y); if (x < W - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < H - 1) push(x, y + 1); }
  for (let k = 0; k < W * H; k++) if (!out[k] && A[k] < 1 && gdOf(k * 4) < 110) A[k] = 1;
  // despill only in a 2 px band next to the screen
  const near = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; if (out[k]) { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) near[yy * W + xx] = 1; } } }
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let k = 0; k < W * H; k++) {
    const i = k * 4;
    if (near[k]) { const m = Math.max(px[i] * 0.8, px[i + 2]); if (px[i + 1] > m) px[i + 1] = m; }
    const a = A[k]; px[i + 3] = Math.round(a * 255);
    if (a > 0.5) { const x = k % W, y = (k / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  g.putImageData(d, 0, 0);
  return { png: c.toDataURL('image/png'), bbox: [x0, y0, x1, y1] };
};` });
const files = fs.readdirSync(rawDir).filter((f) => f.endsWith('.png')).sort();
const boxes = {};
for (const f of files) {
  const url = 'file://' + rawDir + '/' + f;
  const r = await p.evaluate((u) => window.keyFrame(u), url);
  fs.writeFileSync(outDir + '/' + f, Buffer.from(r.png.split(',')[1], 'base64'));
  boxes[f] = r.bbox;
}
fs.writeFileSync(outDir + '/bbox.json', JSON.stringify(boxes));
console.log('keyed', files.length);
await b.close();
