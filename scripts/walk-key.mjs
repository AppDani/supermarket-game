// Dev-only: key the green out of the extracted frames (soft alpha, despill on the edge only so the dark green apron is untouched).
// usage: node scripts/walk-key.mjs <rawdir> <outdir> [t0=45] [t1=150] [kill=85]   -> RGBA PNGs plus bbox.json
// (t0/t1: the greenness band that is faded out; raise t0 for a person who wears green. Works for every person: the screen colour is measured per frame.)
import { chromium } from 'playwright';
import fs from 'node:fs';
const [rawDir, outDir, t0Arg, t1Arg, killArg] = process.argv.slice(2);
const KILLv = +(killArg || 85);
const T0v = +(t0Arg || 45), T1v = +(t1Arg || 150);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync('/tmp/walk-blank.html', '<html></html>');
const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });
const p = await b.newPage();
await p.goto('file:///tmp/walk-blank.html');
await p.addScriptTag({ content: `
window.keyFrame = async (url, T0, T1, KILL) => {
  const img = new Image(); img.src = url; await img.decode();
  const W = img.width, H = img.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, H), px = d.data;
  const gdOf = (i) => px[i + 1] - Math.max(px[i], px[i + 2]);
  const A = new Float32Array(W * H);
  // greenness (g minus the larger of r, b): the apron stays well under T0, the screen is far above T1
  for (let k = 0; k < W * H; k++) { const gd = gdOf(k * 4); const a0 = gd <= T0 ? 1 : gd >= T1 ? 0 : 1 - (gd - T0) / (T1 - T0); A[k] = Math.max(0, Math.min(1, (a0 - 0.3) / 0.7)); } // the faintest 30% of the edge is mostly green: cut it
  // the screen is the area of faint pixels that is connected to the picture border; faint pixels elsewhere (a strap highlight, a hole
  // between arm and body) are only kept transparent when they are really screen-green
  const out = new Uint8Array(W * H), stack = [];
  const push = (x, y) => { const k = y * W + x; if (!out[k] && A[k] < 0.5) { out[k] = 1; stack.push(k); } };
  for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); } for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
  while (stack.length) { const k = stack.pop(), x = k % W, y = (k / W) | 0; if (x > 0) push(x - 1, y); if (x < W - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < H - 1) push(x, y + 1); }
  // holes in the subject that show the screen (between the wires of a basket, between arm and body): small enclosed areas that are
  // really screen-green count as screen too, so their edges get the same soft keying and despill as the outer edge
  const seen = new Uint8Array(W * H);
  for (let k0 = 0; k0 < W * H; k0++) {
    if (out[k0] || seen[k0] || A[k0] >= 0.5) continue;
    const comp = [k0]; seen[k0] = 1; let sg = 0;
    for (let q = 0; q < comp.length; q++) { const k = comp[q], x = k % W, y = (k / W) | 0; sg += gdOf(k * 4);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const kk = yy * W + xx; if (!out[kk] && !seen[kk] && A[kk] < 0.5) { seen[kk] = 1; comp.push(kk); } } }
    if (sg / comp.length > 100) for (const k of comp) out[k] = 1;
  }
  for (let k = 0; k < W * H; k++) if (!out[k] && A[k] < 1 && gdOf(k * 4) < 110) A[k] = 1;
  // despill only in a 2 px band next to the screen
  const near = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; if (out[k]) { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) near[yy * W + xx] = 1; } } }
  // the screen colour of this frame (mean of the pure screen pixels), used to take the green out of soft edges properly:
  // a soft pixel is  a*subject + (1-a)*screen, so subject = (pixel - (1-a)*screen) / a
  let GR = 0, GG = 0, GB = 0, gn = 0;
  for (let k = 0; k < W * H; k++) if (out[k] && A[k] === 0) { GR += px[k * 4]; GG += px[k * 4 + 1]; GB += px[k * 4 + 2]; gn++; }
  GR /= gn; GG /= gn; GB /= gn;
  // solid subject: opaque and not green-tinted. Soft or tinted pixels that are not next to solid subject are leftovers of the screen
  // (the green-tinted shadow under the feet, specks): they go
  const solid = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) if (A[k] >= 0.98 && gdOf(k * 4) < 30) solid[k] = 1;
  const nearSolid = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (solid[y * W + x]) { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) nearSolid[yy * W + xx] = 1; } }
  for (let k = 0; k < W * H; k++) if (A[k] > 0 && A[k] < 1 && !nearSolid[k]) A[k] = 0;
  let sy0 = H, sy1 = 0; for (let k = 0; k < W * H; k++) if (A[k] > 0.5) { const y = (k / W) | 0; if (y < sy0) sy0 = y; if (y > sy1) sy1 = y; }
  const feetY = sy1 - Math.round((sy1 - sy0) * 0.07); // the lowest 7%: shadows live here
  for (let k = 0; k < W * H; k++) if (((k / W) | 0) > feetY && A[k] < 1 && gdOf(k * 4) > 6) { // a tinted, not fully solid pixel at the feet: shadow
    const x = k % W, y = (k / W) | 0; let nb = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (solid[(y + dy) * W + (x + dx)]) nb++;
    if (nb < 4) A[k] = 0;
  }
  for (let k = 0; k < W * H; k++) if (A[k] > 0 && gdOf(k * 4) > KILL) A[k] = 0; // nothing in a subject is as green as the screen: specks of it go
  // everything within 10 px of the screen loses its green cast: the screen's light spills onto shoes, trousers and shadowed parts (a motion-blurred
  // foot comes out green-grey otherwise). Not applied to an outfit's own green: that sits well inside the person, not at the edge.
  const rowMax = new Uint8Array(W * H), near10 = new Uint8Array(W * H), R10 = 10;
  for (let y = 0; y < H; y++) { let last = -1e9; for (let x = 0; x < W; x++) { if (out[y * W + x]) last = x; if (x - last <= R10) rowMax[y * W + x] = 1; } last = 1e9; for (let x = W - 1; x >= 0; x--) { if (out[y * W + x]) last = x; if (last - x <= R10) rowMax[y * W + x] = 1; } }
  for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (rowMax[y * W + x]) last = y; if (y - last <= R10) near10[y * W + x] = 1; } last = 1e9; for (let y = H - 1; y >= 0; y--) { if (rowMax[y * W + x]) last = y; if (last - y <= R10) near10[y * W + x] = 1; } }
  for (let k = 0; k < W * H; k++) if (near10[k] && A[k] > 0) { const i = k * 4, cap = Math.max(px[i], px[i + 2]) + 8; if (px[i + 1] > cap) px[i + 1] = cap; }
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let k = 0; k < W * H; k++) {
    const i = k * 4;
    const a = A[k];
    if (a > 0 && a < 1) { // soft edge: take the screen out of the colour
      px[i] = Math.max(0, Math.min(255, (px[i] - (1 - a) * GR) / a)); px[i + 1] = Math.max(0, Math.min(255, (px[i + 1] - (1 - a) * GG) / a)); px[i + 2] = Math.max(0, Math.min(255, (px[i + 2] - (1 - a) * GB) / a));
    }
    if (near[k]) { const m = Math.max(px[i] * (a < 1 ? 0.5 : 0.8), px[i + 2]); if (px[i + 1] > m) px[i + 1] = m; } px[i + 3] = Math.round(a * 255); // (soft edge pixels, e.g. loose hair, get the harder despill)
    if (a > 0.5) { const x = k % W, y = (k / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  g.putImageData(d, 0, 0);
  return { png: c.toDataURL('image/png'), bbox: [x0, y0, x1, y1] };
};` });
const files = fs.readdirSync(rawDir).filter((f) => f.endsWith('.png')).sort();
const boxes = {};
for (const f of files) {
  const url = 'file://' + rawDir + '/' + f;
  const r = await p.evaluate(([u, a, b2, c2]) => window.keyFrame(u, a, b2, c2), [url, T0v, T1v, KILLv]);
  fs.writeFileSync(outDir + '/' + f, Buffer.from(r.png.split(',')[1], 'base64'));
  boxes[f] = r.bbox;
}
fs.writeFileSync(outDir + '/bbox.json', JSON.stringify(boxes));
console.log('keyed', files.length);
await b.close();
