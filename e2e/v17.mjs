// v17 shots at 390x844: per person (1) the 12 keyed frames on a dark and a light background, (2) a strip of them walking in the shop at 2x zoom
// plus the standing-picture / walk-frame match (same place, same scale), (3) busy-shop shots. OUT = playable-test-shots-v17.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v17/';
const WORK = process.env.WORK || '/tmp/walk-work';
fs.mkdirSync(OUT, { recursive: true });
const NAMES = ['commuter', 'haddad', 'jules', 'lena', 'okafor', 'petrov'];
const browser = await chromium.launch({ args: ['--allow-file-access-from-files', '--disable-web-security'] });
// (1) keyed frames of the sheets
{
  const p = await browser.newPage({ viewport: { width: 2000, height: 900 } });
  for (const n of NAMES) {
    const sh = JSON.parse(fs.readFileSync(`${WORK}/${n}/sheet/sheet.json`, 'utf8'));
    const row = (bg) => `<div style="display:flex;background:${bg};margin-bottom:6px">${Array.from({ length: 12 }, (_, i) => `<div style="width:${sh.w}px;height:${sh.h}px;background:url(file://${WORK}/${n}/sheet/sheet.png) ${-i * sh.w}px 0"></div>`).join('')}</div>`;
    fs.writeFileSync('/tmp/v17-strip.html', `<body style="margin:6px;background:#777;color:#fff;font:14px sans-serif">${n}: loop ${sh.srcFrames[0]}..${sh.srcFrames[11]} of the video, ${sh.w}x${sh.h} px per frame${row('#1b1f27')}${row('#f1ece4')}</body>`);
    await p.setViewportSize({ width: sh.w * 12 + 12, height: sh.h * 2 + 60 });
    await p.goto('file:///tmp/v17-strip.html'); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}frames-${n}.png` });
  }
  await p.close();
}
// (2)(3) in the shop
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true });
await page.addStyleTag({ content: '#toast{display:none!important}' });
await page.waitForFunction(() => window.__shop.scene.walksReady.size === 6, null, { timeout: 30000 });
const sc = (f, a) => page.evaluate(f, a);
await sc(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.refresh(); h.show('shop'); document.querySelector('#tabs button.on')?.click(); });
await page.waitForTimeout(500);
const sheet = await ctx.newPage();
for (const n of NAMES) {
  await sc(() => { const s = window.__shop.scene; s.walkers.forEach((w) => w.el.remove()); s.walkers.length = 0; s.resetView(false); }, n);
  await sc((n) => { window.__shop.scene.spawn(false, undefined, n); }, n);
  const frames = [];
  for (let i = 0; i < 16; i++) {
    const o = await sc((n) => { const w = window.__shop.scene.walkers.find((x) => x.sprite === n); return w ? { x: w.x, y: w.y, inside: w.inside } : null; }, n);
    if (!o) break;
    await sc((o) => window.__shop.scene.focusArt(o.x, o.y - 40, 2.2), o); await page.waitForTimeout(280);
    const r = await sc((n) => { const w = window.__shop.scene.walkers.find((x) => x.sprite === n); const e = w.el.querySelector('.wk')?.style.display !== 'none' && w.el.querySelector('.wk') || w.el.querySelector('.bd img'); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.bottom }; }, n);
    const w = 150, h = 250, x = Math.max(0, Math.min(390 - w, r.x - w / 2)), y = Math.max(0, Math.min(844 - h, r.y - h * 0.85));
    frames.push((await page.screenshot({ clip: { x, y, width: w, height: h } })).toString('base64'));
    await page.waitForTimeout(i < 6 ? 120 : 380);
  }
  await sheet.setViewportSize({ width: Math.ceil(frames.length / 2) * 156 + 12, height: 2 * 256 + 12 });
  await sheet.setContent(`<body style="margin:6px;background:#0b1220;display:grid;grid-template-columns:repeat(${Math.ceil(frames.length / 2)},150px);gap:6px">${frames.map((f) => `<img style="width:150px;height:250px" src="data:image/png;base64,${f}">`).join('')}</body>`);
  await sheet.screenshot({ path: `${OUT}shop-walk-${n}.png` });
}
// standing picture next to the walk frame with the feet together, same place and scale
{
  const shots = [];
  for (const n of NAMES) {
    await sc(() => { const s = window.__shop.scene; s.walkers.forEach((w) => w.el.remove()); s.walkers.length = 0; s.resetView(false); });
    await sc((n) => { const s = window.__shop.scene; const w = s.spawn(false, { stand: 5 }, n); w.wait = -999; s.step = () => {}; window.__shop.scene.focusArt(w.x, w.y - 40, 2.6); }, n);
    await page.waitForTimeout(500);
    const clip = await sc((n) => { const w = window.__shop.scene.walkers.find((x) => x.sprite === n); const b = w.el.querySelector('.bd img').getBoundingClientRect(); return { x: Math.max(0, b.left + b.width / 2 - 90), y: Math.max(0, b.bottom - 270), width: 180, height: 290 }; }, n);
    const a = (await page.screenshot({ clip })).toString('base64');
    await sc((n) => { const s = window.__shop.scene; const w = s.walkers.find((x) => x.sprite === n); w.v = 30; s.place(w, 0); w.v = 30; s.place(w, 0); }, n);
    await sc((n) => { const w = window.__shop.scene.walkers.find((x) => x.sprite === n); w.cyc = 0; }, n);
    const b = (await page.screenshot({ clip })).toString('base64');
    shots.push([n, a, b]);
    await sc(() => { delete window.__shop.scene.step; });
  }
  await sheet.setViewportSize({ width: 6 * 372 + 12, height: 320 });
  await sheet.setContent(`<body style="margin:6px;background:#0b1220;color:#fff;font:12px sans-serif;display:flex;gap:6px">${shots.map(([n, a, b]) => `<div>${n}: standing | walking<br><img style="width:180px" src="data:image/png;base64,${a}"><img style="width:180px" src="data:image/png;base64,${b}"></div>`).join('')}</body>`);
  await sheet.screenshot({ path: `${OUT}match-standing-vs-walk.png` });
}
// busy shots
await sc(() => { const h = window.__shop; const s = h.scene; s.walkers.forEach((w) => w.el.remove()); s.walkers.length = 0; s.resetView(false); s.rush(8); s.seedCustomers(6); });
for (const [i, secs] of [[1, 12], [2, 20]]) {
  await page.waitForTimeout(secs * 1000);
  await page.screenshot({ path: `${OUT}busy-shop-${i}.png` });
}
console.log('errors', JSON.stringify(errors));
await browser.close();
