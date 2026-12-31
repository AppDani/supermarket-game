// Dev-only: build the owner walk sprite sheet from keyed frames. usage:
//   node scripts/walk-sheet.mjs <keydir> <outdir> <loopStart> <loopLen> <frames=12> <frameHeightPx=360>
// Picks `frames` evenly from loopStart..loopStart+loopLen-1, crops all to the same box (union bbox + margin), scales, writes
// sheet.png (one row) and sheet.json (frame size, count, anchor). Convert with: cwebp -q 78 -alpha_q 85 -m 6 sheet.png -o owner-walk.webp
import { chromium } from 'playwright';
import fs from 'node:fs';
const [keyDir, outDir, startA, lenA, nA, hA] = process.argv.slice(2);
const start = +startA, len = +lenA, n = +(nA || 12), outH = +(hA || 360);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync('/tmp/walk-blank.html', '<html></html>');
const boxes = JSON.parse(fs.readFileSync(keyDir + '/bbox.json', 'utf8'));
const picks = Array.from({ length: n }, (_, k) => start + Math.round((k * len) / n));
const name = (i) => 'f' + String(i).padStart(3, '0') + '.png';
let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
for (let i = start; i < start + len; i++) { const b = boxes[name(i)]; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
const M = 10; x0 -= M; y0 -= M; x1 += M; y1 += M;
const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = outH / ch, fw = Math.round(cw * k), fh = Math.round(ch * k);
const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });
const p = await b.newPage(); await p.goto('file:///tmp/walk-blank.html');
const png = await p.evaluate(async ({ urls, x0, y0, cw, ch, fw, fh }) => {
  const c = document.createElement('canvas'); c.width = fw * urls.length; c.height = fh; const g = c.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  for (const [i, u] of urls.entries()) { const img = new Image(); img.src = u; await img.decode(); g.drawImage(img, x0, y0, cw, ch, i * fw, 0, fw, fh); }
  return c.toDataURL('image/png');
}, { urls: picks.map((i) => 'file://' + keyDir + '/' + name(i)), x0, y0, cw, ch, fw, fh });
fs.writeFileSync(outDir + '/sheet.png', Buffer.from(png.split(',')[1], 'base64'));
// the ground anchor: between the feet of the standing pose at the start of the loop, in the cropped, scaled frame
const feet = { x: 512, y: 893 }; // measured on frame 38 (feet tips at x 498 and 526, lowest y 897)
const meta = { frames: n, w: fw, h: fh, anchorX: Math.round((feet.x - x0) * k), anchorY: Math.round((feet.y - y0) * k), srcFrames: picks, cropBox: [x0, y0, x1, y1], scale: k, personHeightPx: Math.round((y1 - M - (y0 + M)) * k) };
fs.writeFileSync(outDir + '/sheet.json', JSON.stringify(meta, null, 1));
console.log(meta);
await b.close();
