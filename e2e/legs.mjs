// Legs check: a person is hidden only by painted pixels of an object really in front of them.
// (1) Static: labelled wall/floor points must not be hit by any occluder piece, labelled object points must be.
// (2) Moving: sample every person (owner on all trips, customers) every 100 ms; where their feet are on labelled bare floor, no occluder piece
//     with a higher z-index may be under their lower body (feet up to 26 units). Hit-testing respects clip-path, so this is the painted shape.
// Usage: node e2e/legs.mjs [baseUrl]   (default http://localhost:5199/supermarket-game/)
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 700, height: 940 }, deviceScaleFactor: 1, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
await page.addStyleTag({ content: '.stage .piece{pointer-events:auto!important} #tabs,#panel,#toast,.sheet{pointer-events:none!important}' });
await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.state.dirt = 80; h.state.garbage = 4; h.refresh(); h.show('shop'); h.scene.resetView(false); });
await page.waitForTimeout(800);

// art -> client
const toClient = `(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return (ax, ay) => [r.left + ax * r.width / 675, r.top + ay * r.height / 900]; })()`;
const hit = (pts) => page.evaluate(({ pts, toClient }) => { const f = eval(toClient);
  return pts.map(([ax, ay, minZ]) => { const [cx, cy] = f(ax, ay); return document.elementsFromPoint(cx, cy).filter((e) => e.classList.contains('piece') && Number(e.style.zIndex) >= minZ).length > 0; }); }, { pts, toClient });

// (1) static, only the four big occluders (z 40000..42000)
const WALL = [[514, 376], [480, 373], [560, 384], [600, 392]];
const FLOOR = [[436, 446], [440, 420], [444, 470], [440, 500], [445, 430], [436, 480], [300, 480], [330, 470], [500, 500], [540, 500], [460, 470], [445, 520]];
const OBJ = [[395, 470], [385, 500], [360, 480], [400, 430], [330, 400], [300, 410], [350, 380], [400, 350], [520, 410], [600, 440], [500, 440]];
const hw = await hit(WALL.map(([x, y]) => [x, y, 40000])), hf = await hit(FLOOR.map(([x, y]) => [x, y, 40000])), ho = await hit(OBJ.map(([x, y]) => [x, y, 40000]));
check('wall above the counter is not covered', hw.every((v) => !v), JSON.stringify(WALL.filter((_, i) => hw[i])));
check('bare floor is not covered', hf.every((v) => !v), JSON.stringify(FLOOR.filter((_, i) => hf[i])));
check('painted objects are covered', ho.every((v) => v), JSON.stringify(OBJ.filter((_, i) => !ho[i])));

// (2) moving people
const OPEN = [[440, 448, 420, 560], [250, 335, 470, 640], [455, 585, 496, 640], [300, 440, 540, 640]]; // x0 x1 y0 y1: floor with nothing in front of the feet
const inOpen = (x, y) => OPEN.some(([x0, x1, y0, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
const bad = []; let samples = 0, onOpen = 0;
const sampleAll = async () => {
  const ppl = await page.evaluate(() => [...document.querySelectorAll('.stage .pp')].filter((e) => !e.classList.contains('gone') && getComputedStyle(e).opacity > 0.5).map((e) => {
    const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(e.style.transform); return m ? { x: +m[1], y: +m[2], z: +e.style.zIndex, o: e.querySelector('.wk:not(.cw)') ? 'owner' : 'p' } : null; }).filter(Boolean));
  for (const p of ppl) { samples++; if (!inOpen(p.x, p.y)) continue; onOpen++;
    const probe = [[p.x, p.y - 3], [p.x, p.y - 9], [p.x - 6, p.y - 5], [p.x + 6, p.y - 5], [p.x, p.y - 16], [p.x, p.y - 26]];
    const h = await page.evaluate(({ probe, toClient, z }) => { const f = eval(toClient); return probe.some(([ax, ay]) => { const [cx, cy] = f(ax, ay); return document.elementsFromPoint(cx, cy).some((e) => e.classList.contains('piece') && Number(e.style.zIndex) > z); }); }, { probe, toClient, z: p.z });
    if (h) bad.push(`${p.o}@${Math.round(p.x)},${Math.round(p.y)}`); }
};
const trip = async (kind, ms) => { await page.evaluate((k) => window.__shop.scene.ownerWalk(k), kind); for (let t = 0; t < ms; t += 100) { await page.waitForTimeout(100); await sampleAll(); } };
for (const k of ['clean', 'garbage', 'unpack', 'serve']) await trip(k, 22000);
await page.evaluate(() => { window.__shop.scene.seedCustomers(6); window.__shop.scene.rush(5); });
for (let t = 0; t < 30000; t += 100) { await page.waitForTimeout(100); await sampleAll(); }
console.log(`samples ${samples}, on open floor ${onOpen}`);
check('people on open floor were really sampled', onOpen >= 40, String(onOpen));
check('nobody on open floor is covered by an object in front of nothing', bad.length === 0, [...new Set(bad)].slice(0, 12).join(' '));
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close(); process.exit(fails ? 1 : 0);
