// Dev-only: make the web copies of a person's standing picture and face from the full-size sources (transparent sprite, square portrait).
//   node scripts/still-art.mjs <name> <height px of the standing picture> [srcdir=../painted-art-src]
// The standing picture is trimmed to the person (feet on the bottom edge), scaled to the height and saved as src/art/people/<name>.webp;
// the face as src/art/faces/<name>.webp, 256 x 256. Prints the SPRITE entry for src/scene/layout.ts.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const [name, hArg, srcArg] = process.argv.slice(2), H = +hArg, src = srcArg || path.resolve(root, '../painted-art-src');
fs.writeFileSync('/tmp/walk-blank.html', '<html></html>');
const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });
const p = await b.newPage(); await p.goto('file:///tmp/walk-blank.html');
const r = await p.evaluate(async ({ sprite, face, H }) => {
  const load = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; };
  const shrink = (img, sx, sy, sw, sh, w, h) => { // halve step by step, then the last bit: sharp and without moire
    let c = document.createElement('canvas'); c.width = sw; c.height = sh; c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    while (c.width > w * 2) { const d = document.createElement('canvas'); d.width = Math.round(c.width / 2); d.height = Math.round(c.height / 2); const g = d.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, d.width, d.height); c = d; }
    const o = document.createElement('canvas'); o.width = w; o.height = h; const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return o.toDataURL('image/png');
  };
  const img = await load(sprite), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 127) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const sw = x1 - x0 + 1, sh = y1 - y0 + 1, w = Math.round((sw * H) / sh), f = await load(face);
  return { w, stand: shrink(c, x0, y0, sw, sh, w, H), face: shrink(f, 0, 0, f.width, f.height, 256, 256) };
}, { sprite: `file://${src}/sprites/${name}.png`, face: `file://${src}/portraits/${name}.png`, H });
await b.close();
for (const [k, dir, q] of [['stand', 'people', '86'], ['face', 'faces', '82']]) {
  const tmp = `/tmp/still-${name}-${k}.png`, out = path.join(root, `src/art/${dir}/${name}.webp`);
  fs.writeFileSync(tmp, Buffer.from(r[k].split(',')[1], 'base64'));
  execFileSync('cwebp', ['-q', q, '-alpha_q', '95', '-m', '6', tmp, '-o', out], { stdio: 'ignore' });
  console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB');
}
console.log(`${name}: [${r.w}, ${H}],`);
