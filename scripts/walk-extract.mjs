// Dev-only: pull every frame out of the walking video with headless Chromium (no ffmpeg needed): seek to each frame time and
// copy it to a canvas. usage: node scripts/walk-extract.mjs <video.mp4> <outdir> [fps=24]
import { chromium } from 'playwright';
import fs from 'node:fs';
const [video, out, fpsArg] = process.argv.slice(2);
const fps = Number(fpsArg || 24);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync('/tmp/walk-blank.html', '<html></html>');
const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });; // local files only
const p = await b.newPage();
await p.goto('file:///tmp/walk-blank.html'); // a file page, so the browser may load a local video
await p.setContent(`<video id="v" muted preload="auto" src="file://${video}"></video><canvas id="c"></canvas>`);
await p.waitForFunction(() => document.getElementById('v').readyState >= 3);
const meta = await p.evaluate(() => { const v = document.getElementById('v'); return { w: v.videoWidth, h: v.videoHeight, d: v.duration }; });
console.log(meta);
const n = Math.floor(meta.d * fps + 0.5);
for (let i = 0; i < n; i++) {
  const data = await p.evaluate(async (t) => {
    const v = document.getElementById('v');
    await new Promise((res) => { v.addEventListener('seeked', res, { once: true }); v.currentTime = t; });
    const c = document.getElementById('c'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    return c.toDataURL('image/png');
  }, (i + 0.5) / fps);
  fs.writeFileSync(`${out}/f${String(i).padStart(3, '0')}.png`, Buffer.from(data.split(',')[1], 'base64'));
}
console.log('frames', n);
await b.close();
