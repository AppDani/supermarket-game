// Dev-only: build one walk sprite sheet from keyed frames (any person). usage:
//   node scripts/walk-sheet.mjs <keydir> <outdir> <loopStart> <loopLen> [frames=12] [q=0.8] [xfade=0] [spritePath] [dark]
// Picks `frames` evenly from loopStart..loopStart+loopLen-1, crops all to the same box (union of the loop and of the standing frame 0, plus a
// margin), scales so that the standing frame is q times the size of the person's standing picture (spritePath; q < 1 saves weight, the game
// scales the sheet back up), writes sheet.png (one row) and sheet.json. The ground anchor is the middle of the bottom of the standing frame:
// the standing picture is trimmed to the person, so it sits on the same point and nothing jumps when she or he stops.
// xfade=N (frames): the first N sheet frames are blended from the frames just after the loop end into the loop start, so a loop whose
// first and last frame differ a little (a changing expression) closes without a jump.
// dark: only solid dark patches count as feet when the step length is measured (Gus: black boots next to a pale mop).
// Convert with: cwebp -q 78 -alpha_q 85 -m 6 sheet.png -o <name>-walk.webp
import { chromium } from 'playwright';
import fs from 'node:fs';
const [keyDir, outDir, startA, lenA, nA, qA, xA, spriteA, feetA] = process.argv.slice(2);
const start = +startA, len = +lenA, n = +(nA || 12), q = +(qA || 0.8), xf = +(xA || 0);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync('/tmp/walk-blank.html', '<html></html>');
const boxes = JSON.parse(fs.readFileSync(keyDir + '/bbox.json', 'utf8'));
const name = (i) => 'f' + String(i).padStart(3, '0') + '.png';
const srcOf = (k) => start + Math.round((k * len) / n);
const picks = Array.from({ length: n }, (_, k) => srcOf(k));
const tails = Array.from({ length: n }, (_, k) => Math.min(Object.keys(boxes).length - 1, srcOf(k) + len)); // the same step one loop later (for the blend)
const used = new Set([0, ...picks, ...(xf ? tails.slice(0, xf) : [])]);
let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
for (const i of used) { const b = boxes[name(i)]; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
const M = 8; x0 -= M; y0 -= M; x1 += M; y1 += M;
const b0 = boxes[name(0)], standH = b0[3] - b0[1] + 1;
const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });
const p = await b.newPage(); await p.goto('file:///tmp/walk-blank.html');
let spriteH = standH; // (the walking video and the standing picture are the same size when no sprite is given)
if (spriteA) spriteH = await p.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); return i.naturalHeight; }, 'file://' + spriteA);
const k = (q * spriteH) / standH; // sheet px per video px
const cw = x1 - x0 + 1, ch = y1 - y0 + 1, fw = Math.round(cw * k), fh = Math.round(ch * k);
const png = await p.evaluate(async ({ urls, tailUrls, xf, x0, y0, cw, ch, fw, fh }) => {
  const c = document.createElement('canvas'); c.width = fw * urls.length; c.height = fh; const g = c.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const load = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; };
  for (const [i, u] of urls.entries()) {
    const img = await load(u);
    if (i < xf) { // blend: the frame one loop later fades into this one
      const t = await load(tailUrls[i]); const a = i / xf;
      const tmp = document.createElement('canvas'); tmp.width = fw; tmp.height = fh; const tg = tmp.getContext('2d'); tg.imageSmoothingQuality = 'high';
      tg.drawImage(t, x0, y0, cw, ch, 0, 0, fw, fh); tg.globalAlpha = a; tg.drawImage(img, x0, y0, cw, ch, 0, 0, fw, fh); // (a=0: the tail frame alone, close to the last frame of the loop)
      g.drawImage(tmp, i * fw, 0);
    } else g.drawImage(img, x0, y0, cw, ch, i * fw, 0, fw, fh);
  }
  return c.toDataURL('image/png');
}, { urls: picks.map((i) => 'file://' + keyDir + '/' + name(i)), tailUrls: tails.map((i) => 'file://' + keyDir + '/' + name(i)), xf, x0, y0, cw, ch, fw, fh });
fs.writeFileSync(outDir + '/sheet.png', Buffer.from(png.split(',')[1], 'base64'));
// the sheet frame with the feet closest together (calm): where the walk hands over to the standing picture.
// how far the feet spread during the loop (width of the lowest fifth of the person, as a fraction of the standing height): the step length
const spread = await p.evaluate(async ({ urls, boxes, dark }) => {
  const out = [];
  for (const [i, u] of urls.entries()) { const img = new Image(); img.src = u; await img.decode(); const [bx0, by0, bx1, by1] = boxes[i]; const h = Math.round((by1 - by0) * 0.2);
    const c = document.createElement('canvas'); c.width = bx1 - bx0 + 1; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, bx0, by1 - h, c.width, h, 0, 0, c.width, h);
    const d = g.getImageData(0, 0, c.width, h).data; const shoe = (x, y) => { for (let k = -6; k <= 6; k++) { const j = (y * c.width + Math.max(0, Math.min(c.width - 1, x + k))) * 4; if (d[j + 3] < 129 || Math.max(d[j], d[j + 1]) > 100) return false; } return true; }; let lo = c.width, hi = 0; for (let y = 0; y < h; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 128 && !(dark && !shoe(x, y))) { if (x < lo) lo = x; if (x > hi) hi = x; }
    out.push(hi - lo); }
  return out;
}, { urls: picks.map((i) => 'file://' + keyDir + '/' + name(i)), boxes: picks.map((i) => boxes[name(i)]), dark: feetA === 'dark' });
const stride = (Math.max(...spread) - Math.min(...spread)) / standH;
const ax = (b0[0] + b0[2]) / 2, ay = b0[3]; // the standing frame's middle-bottom
const meta = { frames: n, w: fw, h: fh, anchorX: Math.round((ax - x0) * k), anchorY: Math.round((ay + 1 - y0) * k), q, srcFrames: picks, cropBox: [x0, y0, x1, y1], scale: k, standH: Math.round(standH * k), spriteH, stride: +stride.toFixed(4), calm: spread.indexOf(Math.min(...spread)) };
fs.writeFileSync(outDir + '/sheet.json', JSON.stringify(meta, null, 1));
console.log(meta);
await b.close();
