// Frame rate with a full shop. usage: node e2e/fps-full.mjs [baseUrl]   (390x844, plain and 4x CPU slowdown)
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:5199/supermarket-game/';
const b = await chromium.launch();
for (const rate of [1, 4]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto(base); await p.waitForFunction(() => window.__shop?.scene);
  await p.waitForTimeout(5000); // sheets load after the shop is shown
  await p.evaluate(() => { const s = window.__shop.scene; s.rush?.(8); s.seedCustomers?.(6); });
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => new Promise((res) => {
    const dts = []; let last = performance.now(), t0 = last;
    const f = (t) => { dts.push(t - last); last = t; if (t - t0 < 6000) requestAnimationFrame(f); else { dts.sort((a, b) => a - b); res({ fps: +(1000 * dts.length / (t - t0)).toFixed(1), p95: +dts[Math.floor(dts.length * 0.95)].toFixed(1), walkers: window.__shop.scene.walkers.length, walking: [...document.querySelectorAll('.bd.wk')].filter((e) => e.style.display !== 'none').length }); } };
    requestAnimationFrame(f);
  }));
  console.log(`cpu x${rate}`, JSON.stringify(r)); await ctx.close();
}
await b.close();
