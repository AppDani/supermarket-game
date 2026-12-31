// People keep a clear gap: over 5 simulated busy minutes (rushes, owner chores, a question open the whole time, seeded random) nobody who goes the same way
// as another is closer than GAP for long, nobody stands still outside a stand, the line or the asker spot for more than a few seconds (no deadlock), and the
// owner's trips take as long as with an empty shop. Rush groups arrive one after another. Steps the scene by hand (0.1 s a step).
// Usage: node e2e/flow.mjs [baseUrl] [staff]   (staff: the same with Tomás, Priya and Gus at work)
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const STAFF = process.argv.includes('staff');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
const sheetReqs = {}; page.on('request', (r) => { const m = /\/([a-z]+)-walk[^/]*\.webp/.exec(r.url()); if (m && m[1] !== 'owner' && r.resourceType() === 'image') sheetReqs[m[1]] = (sheetReqs[m[1]] ?? 0) + 1; }); // (as pictures: the dev server also fetches each file once as a module)
await page.goto(URL); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); h.show('shop'); });
if (STAFF) await page.evaluate(() => { const h = window.__shop, d = () => ({ days: 0, customers: 0, sales: 0, unpacked: 0, saved: 0, cleaned: 0, bags: 0 }); h.state.staff = ['tomas', 'priya', 'gus'].map((id) => ({ id, from: h.now() - 9e7, owed: 1, days: 1, mood: 70, why: [], low: 0, done: d() })); h.refresh(); });
await page.waitForTimeout(STAFF ? 9000 : 6000); // the walk sheets load after the shop is shown
const GAP = 30; // closer than this (art units) while going the same way counts as being on top of each other
const runs = [];
for (const seed of [1, 2, 3]) {
  runs.push(await page.evaluate(([seed, GAP]) => {
    let a = seed * 7919; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const sc = window.__shop.scene, h = window.__shop;
    sc.walkers.forEach((w) => w.el.remove()); sc.walkers.length = 0; h.state.questions = []; h.refresh();
    sc.update({ ...sc.lastOpts, perHour: 40, open: true });
    let t = 0;
    const jobs = { gus: new Set(), priya: new Set() }; let trips = 0;
    const out = { overlapSec: 0, overlapMax: 0, worstPair: '', stillMax: 0, stillWho: '', ownerSolo: {}, ownerCrowd: {}, ownerOverlap: 0, flips: 0, flicker: 0, shortFlip: '', slideSec: 0, maxWalkers: 0 };
    const seen = new Map(), lastHold = new Map(), lastWalk = new Map(), walksOn = sc.walksReady.size >= 6, prev = new Map(), pairRun = new Map(), still = new Map(); let ownerT = null, ownerKind = '', into = null;
    const tick = () => {
      sc.step(0.1); t += 0.1;
      const ws = sc.walkers.filter((w) => !(w.delay > 0));
      out.maxWalkers = Math.max(out.maxWalkers, ws.length);
      // heading and speed from how far each person really moved in this step (so the measure does not depend on how the scene works inside)
      for (const w of ws) { const pr = prev.get(w); if (pr) { const dx = w.x - pr[0], dy = w.y - pr[1], d = Math.hypot(dx, dy); w.mvSpeed = d / 0.1; if (d > 0.05) { w.mhx = dx / d; w.mhy = dy / d; } } else w.mvSpeed = 0; prev.set(w, [w.x, w.y]); }
      const mov = ws.filter((w) => w.hold <= 0 && w.mvSpeed > 8 && w.mhx !== undefined);
      const isOwner = (w) => w.stage === 'owner';
      const live = new Set();
      for (let i = 0; i < mov.length; i++) for (let j = i + 1; j < mov.length; j++) {
        const p = mov[i], q = mov[j]; if (p.mhx * q.mhx + p.mhy * q.mhy < 0.5) continue; // (opposite ways: they pass each other)
        if (Math.hypot(p.x - q.x, p.y - q.y) >= GAP) continue;
        if (isOwner(p) || isOwner(q)) { out.ownerOverlap += 0.1; continue; } // (the owner never gives way: counted apart)
        const key = p.sprite + '/' + q.sprite; live.add(key); const v = (pairRun.get(key) ?? 0) + 0.1; pairRun.set(key, v);
        out.overlapSec += 0.1; (out.log ??= []).push(`${t.toFixed(1)} ${key} ${Math.round(Math.hypot(p.x - q.x, p.y - q.y))} ${p.stage}/${q.stage} ${Math.round(p.x)},${Math.round(p.y)} v${Math.round(p.mvSpeed)}/${Math.round(q.mvSpeed)}`); if (v > out.overlapMax) { out.overlapMax = v; out.worstPair = `${key} at ${Math.round(p.x)},${Math.round(p.y)}`; }
      }
      for (const k of [...pairRun.keys()]) if (!live.has(k)) pairRun.delete(k);
      for (const w of ws) { // standing still while still on the way somewhere
        const idle = w.stage !== 'owner' && w.hold <= 0 && w.route.length > 0 && w.v < 2;
        const v = idle ? (still.get(w) ?? 0) + 0.1 : 0; still.set(w, v); if (v > out.stillMax) { out.stillMax = v; out.stillWho = `${w.sprite} ${w.stage} at ${Math.round(w.x)},${Math.round(w.y)}`; }
      }
      for (const w of ws) if (!seen.has(w)) seen.set(w, t);
      for (const w of ws) { // the walk layer and the standing picture: no quick back and forth, and nobody slides along while the standing picture shows
        if (w.stage === 'owner') continue;
        if (w.hold > 0) lastHold.set(w, t);
        const was = lastWalk.get(w); // (a flip within 0.8 s of the hidden half second at a door does not count)
        if (was && was[0] !== !!w.walking) { out.flips++; if (!seen.has(w)) seen.set(w, t);
          if (w.walking && t - was[1] < 0.3 && t - seen.get(w) > 1 && !(t - (lastHold.get(w) ?? -9) < 0.8)) { out.flicker++; out.shortFlip = `${w.sprite} at ${Math.round(w.x)},${Math.round(w.y)}`; } }
        if (!was || was[0] !== !!w.walking) lastWalk.set(w, [!!w.walking, t]);
        if (walksOn && !w.walking && w.mvSpeed > 12 && w.mvSpeed < 200 && w.hold <= 0) out.slideSec += 0.1;
      }
      for (const w of ws) if (jobs[w.sprite] && w.stage === 'staff' && !w.route.length && w.spot >= 0) jobs[w.sprite].add(`${w.tasks}:${w.spot}`);
      { const at = ws.filter((w) => !w.route.length && w.spot >= 0 && (w.stage === 'browse' || w.stage === 'staff')); if (new Set(at.map((w) => w.spot)).size !== at.length) out.shared = (out.shared ?? 0) + 1; }
      const ow = sc.walkers.find((w) => w.stage === 'owner');
      if (ow && ownerT === null) ownerT = t; if (!ow && ownerT !== null) { const d = t - ownerT; into[ownerKind] = Math.max(into[ownerKind] ?? 0, d); ownerT = null; }
    };
    const run = (s, each) => { for (let i = 0; i < s * 10; i++) { each?.(i / 10); tick(); } };
    // owner alone (empty shop, closed so nobody comes): the reference trip times
    if (sc.staff.length) { sc.spawn = () => null; for (let i = 0; i < 900 && !(sc.ownerAt === 'corner' && !sc.ownerOut); i++) tick(); } // (with staff: open but without customers, the owner starts from the coffee corner)
    else sc.update({ ...sc.lastOpts, open: false });
    run(1); ownerT = null;
    into = out.ownerSolo;
    for (const k of ['clean', 'garbage', 'unpack', 'serve']) { ownerKind = k; sc.ownerWalk(k); run(40); }
    delete sc.spawn; sc.update({ ...sc.lastOpts, perHour: 40, open: true }); run(1);
    // 5 busy minutes: rushes at 5, 150 and 210 s, owner chores every 25 s, a question open from 60 s on, a rush group timed
    into = out.ownerCrowd; const kinds = ['clean', 'unpack', 'garbage', 'serve']; let ki = 0, asked = false; const rushT = [5, 150, 210]; let ri = 0;
    sc.walkers.forEach((w) => w.el.remove()); sc.walkers.length = 0; still.clear();
    const t0 = t; const entry = [];
    run(300, (s) => {
      if (ri < rushT.length && s >= rushT[ri]) { ri++; const before = new Set(sc.walkers); sc.rush(8); sc.seedCustomers(3); if (ri === 1) { const rs = sc.walkers.filter((w) => !before.has(w) && w.stage === 'queue' && w.delay !== undefined); out.rushDelays = rs.map((w) => +(w.delay ?? 0).toFixed(1)); } }
      if (Math.abs(s % 60 - 20) < 0.05) sc.update({ ...sc.lastOpts, unpacked: ++trips });
      if (!asked && s >= 60) { asked = true; h.ask('lactosefree'); }
      if (Math.abs(s % 25) < 0.05 && !sc.walkers.some((w) => w.stage === 'owner')) { ownerKind = kinds[ki++ % 4]; sc.ownerWalk(ownerKind); }
    });
    out.sec = Math.round(t - t0); out.gus = jobs.gus.size; out.priya = jobs.priya.size; out.till = sc.till; out.ownerAt = sc.ownerAt;
    return out;
  }, [seed, GAP]));
}
console.log(JSON.stringify(runs.map((r) => ({ ...r, log: undefined }))));
const sum = (k) => runs.reduce((s, r) => s + r[k], 0), max = (k) => Math.max(...runs.map((r) => r[k]));
console.log('overlap with the owner (not counted, she never gives way):', runs.map((r) => r.ownerOverlap.toFixed(1) + ' s').join(', '));
check('the shop was busy (at least 6 people at once)', max('maxWalkers') >= 6, String(max('maxWalkers')));
check(`two people going the same way are never closer than ${GAP} units for more than 1 s in a row`, max('overlapMax') <= 1.0, `${max('overlapMax').toFixed(1)} s (${runs.map((r) => r.worstPair).join(' | ')})`);
// (brief crossings where ways meet; 11 people make 55 pairs instead of 28, so about twice the time)
check(`... and together less than ${STAFF ? 12 : 6} s in 15 busy minutes (${STAFF ? 11 : 8} people)`, sum('overlapSec') < (STAFF ? 12 : 6), `${sum('overlapSec').toFixed(1)} s`);
check('nobody on the way somewhere stands still for more than 4 s (nobody waits for somebody who waits)', max('stillMax') <= 4, `${max('stillMax').toFixed(1)} s ${runs.map((r) => r.stillWho).join(' | ')}`);
for (const k of ['clean', 'garbage', 'unpack', 'serve']) check(`the owner's ${k} trip is as quick in a busy shop as in an empty one`, runs.every((r) => (r.ownerCrowd[k] ?? 0) <= (r.ownerSolo[k] ?? 99) + 0.25), runs.map((r) => `${r.ownerSolo[k]?.toFixed(1)} vs ${r.ownerCrowd[k]?.toFixed(1)}`).join(' | '));
check('rush customers arrive one after another (gaps between 1.4 and 3.6 s, not all equal)', runs.some((r) => r.rushDelays?.length >= 3) && runs.every((r) => { const d = r.rushDelays ?? []; if (d.length < (STAFF ? 1 : 3)) return false; // (each look is in the shop once, so a rush can be small when customers are in already)
  const g = d.slice(1).map((x, i) => x - d[i]); return g.every((x) => x > 1.4 && x < 3.6) && (g.length < 2 || new Set(g.map((x) => Math.round(x * 5))).size > 1); }), runs.map((r) => JSON.stringify(r.rushDelays)).join(' | '));
check('the walking and standing pictures rarely swap quickly back (at most 3 standing spells shorter than 0.3 s between two walks in 5 busy minutes) and nobody moves faster than a slow shuffle on the standing picture', runs.every((r) => r.flicker <= 3 && r.slideSec < 1), runs.map((r) => `${r.flicker} flicker (${r.shortFlip}), ${r.slideSec.toFixed(1)} s sliding, ${r.flips} changes`).join(' | '));
check('every walk sheet is requested once only, however many walkers come and go (no extra download, no blank first frame)', Object.keys(sheetReqs).length >= 6 && Object.keys(sheetReqs).length <= (STAFF ? 9 : 6) && Object.values(sheetReqs).every((n) => n === 1), JSON.stringify(sheetReqs));
if (STAFF) {
  check('Tomás has the till and the owner stands in the coffee corner', runs.every((r) => r.till === 'tomas' && r.ownerAt === 'corner'), runs.map((r) => `${r.till}/${r.ownerAt}`).join(' '));
  check('Gus and Priya keep going round (at least 10 and 8 stands each in 5 busy minutes)', runs.every((r) => r.gus >= 10 && r.priya >= 8), runs.map((r) => `${r.gus}/${r.priya}`).join(' '));
}
check('never two people at one stand', runs.every((r) => !r.shared), runs.map((r) => r.shared ?? 0).join(' '));
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close(); process.exit(fails ? 1 : 0);
