// Contact sheet of the 18 product icons at card size and at shelf-chip size. Usage: node e2e/icons.mjs [out.png]
import { chromium } from 'playwright';
const OUT = process.argv[2] || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v8/icons-contact-sheet.png';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 340 }, deviceScaleFactor: 2 });
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.evaluate(async () => {
  const { productIcon, PRODUCT_ICON_IDS } = await import('/supermarket-game/src/ui/icons.ts');
  const { PRODUCT_BY_ID } = await import('/supermarket-game/src/sim/data.ts');
  document.body.innerHTML = `<div style="background:#0f1a2e;color:#f1f4fb;font:600 13px -apple-system,sans-serif;padding:16px;width:900px;box-sizing:border-box"><div style="margin-bottom:8px">All 18 product icons. Top: card size (32px + plate). Bottom: shelf-chip size (20px).</div>
  <div style="display:grid;grid-template-columns:repeat(9,1fr);gap:14px 6px;text-align:center">${PRODUCT_ICON_IDS.map((id) => `<div><div style="display:flex;justify-content:center">${productIcon(id, 'big')}</div><div style="margin-top:4px">${PRODUCT_BY_ID[id].name}</div></div>`).join('')}</div>
  <div style="margin:18px 0 8px">Shelf-chip size on the painted shop (20px icon in a ring):</div>
  <div style="display:grid;grid-template-columns:repeat(9,1fr);gap:14px 6px;text-align:center">${PRODUCT_ICON_IDS.map((id) => `<div style="display:flex;justify-content:center"><div style="width:28px;height:28px;border-radius:50%;border:1.5px solid rgba(246,196,83,.75);background:rgba(255,241,214,.92);display:grid;place-items:center"><span style="width:20px;height:20px;display:block" class="chipic">${productIcon(id).replace('class="pic ', 'style="width:20px;height:20px;padding:0;border:0;background:none;box-shadow:none" class="pic ')}</span></div></div>`).join('')}</div></div>`;
});
await page.waitForTimeout(300);
await page.screenshot({ path: OUT }); console.log(OUT); await browser.close();
