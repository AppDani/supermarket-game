// Dev-only: find loop points of the walk cycle by comparing keyed frames: the whole picture (legs, arms) plus the head (face, gaze) counted extra,
// so that the first and last frame of a loop match everywhere, also when the person changes expression during the clip.
// usage: node scripts/walk-loop.mjs <keydir> [minLen=20] [maxLen=40] [firstFrame=24] [lastFrame=all]
import { chromium } from 'playwright';
import fs from 'node:fs';
const [keyDir, minArg, maxArg, firstArg, lastArg] = process.argv.slice(2);
const minLen = +(minArg || 20), maxLen = +(maxArg || 40), first = +(firstArg || 24);
const boxes = JSON.parse(fs.readFileSync(keyDir + '/bbox.json', 'utf8'));
fs.writeFileSync('/tmp/walk-blank.html', '<html></html>');
const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });
const p = await b.newPage(); await p.goto('file:///tmp/walk-blank.html');
const files = fs.readdirSync(keyDir).filter((f) => f.endsWith('.png')).sort();
const small = [];
for (const f of files) {
  small.push(await p.evaluate(async (u) => {
    const img = new Image(); img.src = u; await img.decode();
    const S = 240, c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S); const d = g.getImageData(0, 0, S, S).data; const o = new Array(S * S * 4);
    for (let k = 0; k < S * S; k++) { const a = d[k * 4 + 3] / 255; o[k * 4] = d[k * 4] * a; o[k * 4 + 1] = d[k * 4 + 1] * a; o[k * 4 + 2] = d[k * 4 + 2] * a; o[k * 4 + 3] = 255 * a; }
    return o;
  }, 'file://' + keyDir + '/' + f));
}
const head = (i) => { const [x0, y0, x1, y1] = boxes[files[i]]; return [Math.floor(x0 / 4) - 4, Math.floor(y0 / 4) - 2, Math.ceil(x1 / 4) + 4, Math.floor((y0 + (y1 - y0) * 0.27) / 4) + 2]; };
const headDist = (a, b2, i) => { const [hx0, hy0, hx1, hy1] = head(i); let s = 0, n = 0; for (let y = hy0; y < hy1; y++) for (let x = hx0; x < hx1; x++) { const k = (y * 240 + x) * 4; for (let c = 0; c < 4; c++) { const d = a[k + c] - b2[k + c]; s += d * d; } n += 4; } return Math.sqrt(s / n); };
const dist = (a, b2) => { let s = 0; for (let k = 0; k < a.length; k++) { const d = a[k] - b2[k]; s += d * d; } return Math.sqrt(s / a.length); };
const res = [];
for (let i = first; i < files.length; i++) for (let L = minLen; L <= maxLen; L++) { const j = i + L; if (j >= files.length || (lastArg && j > +lastArg)) continue; { const dw = dist(small[i], small[j]), dh = headDist(small[i], small[j], i); res.push({ i, j, L, d: dw + 1.5 * dh, dw, dh }); } }
res.sort((x, y) => x.d - y.d);
console.log('best loops (frame i matches frame j; loop = frames i..j-1):');
for (const r of res.slice(0, 12)) console.log(r.i, r.j, 'len', r.L, '=', (r.L / 24).toFixed(2) + 's', 'score', r.d.toFixed(2), '(whole', r.dw.toFixed(2) + ', head', r.dh.toFixed(2) + ')');
// also: step-to-step motion size, to know what a "normal" neighbour difference is
let m = 0; for (let i = first; i < files.length - 1; i++) m += dist(small[i], small[i + 1]); console.log('mean neighbour diff', (m / (files.length - 1 - first)).toFixed(2));
await b.close();
