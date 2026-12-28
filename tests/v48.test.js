// V4.8: the review's drawing one picture at a time with the tracker's misreads cleaned out, the coach's one thing to work
// on across sessions, shots watched (not shown a plan) judged by what they left, the new home screen, and the planner's
// side pockets.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const COACH = require('../src/v3/coach.js'), { makeP } = require('../src/core.js'), P = makeP(7);
const src = fs.readFileSync(path.join(__dirname, '../src/v3/review.js'), 'utf8');
const REVIEW = new Function('makeP', 'BALLCOL', src.slice(0, src.indexOf('// ---------- the review screens')) + '\nreturn REVIEW;')(makeP, ['#fff', '#ee0', '#22c', '#d33', '#639', '#e72', '#184', '#823', '#111', '#ee0']);

test('a path for the drawing: points off the cloth and a jump away and back are dropped, the shape kept', () => {
  const p = [[10, 10], [12, 10], [14, 10], [60, 30], [18, 10], [20, 10], [22, 10], [24, -3], [26, 10]];
  const c = REVIEW.clean(p, P);
  assert.ok(!c.some(q => q[0] === 60 || q[1] < 0), JSON.stringify(c));
  assert.deepStrictEqual(c[0], [10, 10]); assert.deepStrictEqual(c[c.length - 1], [26, 10]); assert.ok(c.length <= 3, 'a straight run is two points: ' + JSON.stringify(c));
});

test('the drawing: your shot has no coach lines and no unnamed paths; the coach\'s way has only the coach\'s', () => {
  const s = { n: 3, made: [{ num: 2, pocket: 2 }], first: 2, before: [[0, 20, 10], [2, 60, 8], [5, 40, 30]],
    paths: [{ num: 0, p: [[20, 10], [40, 9], [55, 8.5]] }, { num: 2, p: [[60, 8], [70, 4]] }, { num: null, p: [[5, 5], [30, 30]] }, { num: 5, p: [[40, 30], [41, 30]] }],
    coach: { An: 2, shot: 'pot', plan: { A: 2 }, rv: { balls: [[0, 20, 10], [2, 60, 8], [5, 40, 30]], pts: [[58, 9], [50, 20]], pre: [[20, 10], [58, 9]], ghost: [58, 8.5], end: [50, 20] } } };
  const you = REVIEW.diagram(s, 7), coach = REVIEW.diagram(s, 7, null, 'coach');
  assert.ok(!you.includes('#ffd27a'), 'no gold on your shot');
  assert.strictEqual((you.match(/<polyline/g) || []).length, 2, 'the cue ball and the 2 only');
  assert.ok(coach.includes('#ffd27a') && !coach.includes('stroke="#ffffff" stroke-width=".55"'), 'the coach\'s way: gold, not your cue ball\'s path');
});

test('the planner: a side pocket turns away a ball rolling in nearly along the rail (Dec 27 18:27 shot 43)', () => {
  const r = COACH.plan([{ n: 0, x: 60.1, y: 20.1 }, { n: 9, x: 71.2, y: 20.3 }], P, { rollDec: 3 });
  assert.ok(r.path, 'a plan');
  for (const a of [r.path].concat(r.path.alts || [])) if (a.kind === 'bank' || r.path.shot === 'bank') {
    // whatever it banks into, the drawn way must come into a side pocket within its opening
    const pk = P.pockets[a.pocket != null ? a.pocket : r.A.pocket]; if (pk.corner) continue;
    const res = COACH.plan([{ n: 0, x: 60.1, y: 20.1 }, { n: 9, x: 71.2, y: 20.3 }], P, { rollDec: 3 }); assert.ok(res.A.pocket !== 4 || res.path.make < 0.5, 'side bank along the rail: ' + JSON.stringify({ p: res.A.pocket, m: res.path.make }));
  }
});

test('in the page: the one thing to work on is picked, said, and moves on when it fades; watched shots; the home screen; the review drawing', { timeout: 180000 }, async () => {
  const { chromium } = require('playwright'), { serve } = require('./lib/serve.js');
  const srv = await serve(path.join(__dirname, '..')), browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 440, height: 956 } })).newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(srv.url + '/index.html'); await page.waitForFunction(() => window.crossOriginIsolated === true && window.__v3, null, { timeout: 30000 });
    // the home screen: the coach first, two tiles; Practice, stroke tests and the rest folded under More
    assert.ok(await page.isVisible('#coachBtn')); assert.ok(await page.isVisible('#goBtn')); assert.ok(await page.isVisible('#drillsBtn'));
    assert.ok(!(await page.isVisible('#pracBtn')), 'Practice is under More'); assert.match(await page.textContent('#focusHead'), /Getting to know/);
    const r = await page.evaluate(() => {
      localStorage.removeItem(KEY + '.focus'); localStorage.removeItem(KEY + '.profile'); const out = {};
      // a session: 30 coached shots, 9 missed on the thin side, the rest made with shape
      const mk = (sid, thin, n) => ({ sid, t0: sid, mode: 'coach', shots: Array.from({ length: n }, (_, i) => ({ n: i + 1, made: [], coach: { An: 1, tried: 'plan', shown: false, madeA: i >= thin, fit: { cut: i < thin ? 'overcut' : null }, landed: 'green', rv: { B: 2, next: 0.8, make: 0.8, alts: [] } } })) });
      profSave(mk(1e12, 9, 30)); out.k1 = focusGet().k; out.w1 = focusWords().head;
      renderHome(); out.home = document.querySelector('#focusHead').textContent;
      // three more sessions with hardly a thin miss: done, and nothing else to pick
      profSave(mk(1e12 + 1, 1, 30)); profSave(mk(1e12 + 2, 1, 30)); profSave(mk(1e12 + 3, 0, 30)); const f = focusGet(); out.k2 = f.k; out.done = f.done.map(d => d.k);
      // a watched shot made with other position than the coach's: not a mis-hit of a plan he never saw
      out.markW = coachMark({ n: 1, made: [], coach: { An: 1, tried: 'plan', shown: false, madeA: true, landed: 'out', rv: { B: 2, next: 0.3, make: 0.8, alts: [] } } });
      out.markS = coachMark({ n: 1, made: [], coach: { An: 1, tried: 'plan', shown: true, madeA: true, landed: 'out', rv: { B: 2, next: 0.8, make: 0.8, alts: [] } } });
      out.stale = coachMark({ n: 1, made: [], coach: { An: 1, tried: 'plan', stale: 5, madeA: true, landed: 'out', rv: { B: 2, next: 0.8, make: 0.8, alts: [] } } });
      return out;
    });
    assert.strictEqual(r.k1, 'thin'); assert.match(r.w1, /Working on: Missing on the thin side/); assert.match(r.home, /Working on/);
    assert.strictEqual(r.k2, null); assert.deepStrictEqual(r.done, ['thin']);
    assert.strictEqual(r.markW.k, 'ok'); assert.strictEqual(r.markS.k, 'mishit'); assert.strictEqual(r.stale, null);
    // the review: one drawing at a time
    await page.evaluate(() => {
      const s = { n: 3, rack: 1, made: [{ num: 2, pocket: 2 }], first: 2, before: [[0, 20, 10], [2, 60, 8]], paths: [{ num: 0, p: [[20, 10], [40, 9], [55, 8.5]] }, { num: 2, p: [[60, 8], [70, 4]] }],
        coach: { An: 2, shot: 'pot', plan: { A: 2 }, madeA: true, tried: 'plan', landed: 'green', rv: { balls: [[0, 20, 10], [2, 60, 8]], pts: [[58, 9], [50, 20]], pre: [[20, 10], [58, 9]], ghost: [58, 8.5], end: [50, 20], words: 'Stun: center · medium', make: 0.8, next: 0.8, B: null, alts: [] } } };
      renderReview({ t0: Date.now(), sid: 1, mode: 'coach', ft: 7, shots: [s] }, false); openShot(0);
    });
    await page.waitForFunction(() => document.querySelectorAll('#svView button').length === 2);
    assert.ok(!(await page.innerHTML('#svTable')).includes('#ffd27a'));
    await page.click('#svView button:nth-child(2)'); assert.ok((await page.innerHTML('#svTable')).includes('#ffd27a'));
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
