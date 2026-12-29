// Takes a 390x844 screenshot at 17:40 (shop open, a customer question showing) and puts it next to the design target.
import { chromium } from 'playwright';
import fs from 'node:fs';

const GAME_URL = process.env.URL || 'http://localhost:5199/supermarket-game/?q=high';
const HH = +(process.env.HOUR || 17), MM = +(process.env.MIN || 40), NAME = process.env.NAME || 'game-390x844-1740', ASK = process.env.ASK !== '0';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v2/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(({ __H, __M }) => {
  const R = Date; const base = new R(2026, 11, 29, __H, __M).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } }
  window.Date = D;
}, { __H: HH, __M: MM });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(GAME_URL);
await page.waitForTimeout(1500);
if (await page.locator('[data-act="open"]').count()) await page.locator('[data-act="open"]').click();
await page.waitForTimeout(800);
// a lactose-free milk question from Ms. Okafor, like the target
if (ASK) await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.ask && h.ask('lactosefree'); });
await page.waitForTimeout(3500);
const mine = OUT + NAME + '.png';
await page.screenshot({ path: mine });
const target = new URL('../docs/design/game-screen-target.jpg', import.meta.url).pathname;
const b64 = (f) => fs.readFileSync(f).toString('base64');
const p2 = await ctx.newPage();
await p2.setViewportSize({ width: 1200, height: 1100 });
await p2.setContent(`<body style="margin:0;background:#111;display:flex;gap:30px;padding:20px;color:#fff;font:20px sans-serif">
<div>Approved target<br><img style="height:1040px" src="data:image/jpeg;base64,${b64(target)}"></div>
<div>Game build<br><img style="height:1040px" src="data:image/png;base64,${b64(mine)}"></div></body>`);
await p2.screenshot({ path: OUT + (process.env.SBS || 'side-by-side') + '.png' });
console.log(mine, OUT + (process.env.SBS || 'side-by-side') + '.png', 'errors:', errors);
await browser.close();
