// V4.7: the coach that learns shot families, the tempo read, tips from his own data, the session screen's highlights, and a
// stress run: a long session, many stored sessions, and broken saved data, with no errors and in good time.
const test = require('node:test'), assert = require('node:assert'), path = require('path');
const COACH = require('../src/v3/coach.js'), { makeP } = require('../src/core.js'), P = makeP(7);

test('families: broad by the stroke, split by the cut once steady; banks and safeties their own', () => {
  assert.strictEqual(COACH.famOf('stun-draw', 'pot', 30), 'stun');
  assert.strictEqual(COACH.famOf('rolling ball', 'pot', 10), 'follow');
  assert.strictEqual(COACH.famOf('draw', 'pot', 60, ['draw']), 'draw-thin');
  assert.strictEqual(COACH.famOf('follow', 'bank', 0), 'bank');
  assert.strictEqual(COACH.famOf('stun', 'safety', 0), 'safety');
});

test('the planner: a family being built counts its plans less; every plan and alternative names its family', () => {
  const bs = [{ n: 0, x: 20, y: 20 }, { n: 1, x: 50, y: 12 }, { n: 2, x: 60, y: 28 }, { n: 9, x: 30, y: 30 }];
  const a = COACH.plan(bs, P, {}), fam = a.path && a.path.stroke && a.path.stroke.fam;
  assert.ok(fam, 'the plan names its family: ' + JSON.stringify(a.path && a.path.stroke));
  assert.ok((a.path.alts || []).every(x => x.fam), 'each alternative names its family');
  // building the plan's own family: its value drops 8%, so it is chosen only if still the best
  const b = COACH.plan(bs, P, { fam: { w: { [fam]: 0.92 }, split: [] } });
  assert.ok(b.path && b.path.stroke, 'still a plan');
  if (b.path.stroke.fam === fam) assert.ok(b.path.val <= a.path.val + 1e-9, 'the same family scores lower when built');
});

test('in the page: families push, roll back and return by drills; tempo; tips; highlights; a stress run', { timeout: 180000 }, async () => {
  const { chromium } = require('playwright'), { serve } = require('./lib/serve.js');
  const srv = await serve(path.join(__dirname, '..')), browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 440, height: 956 } })).newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(srv.url + '/index.html'); await page.waitForFunction(() => window.crossOriginIsolated === true && window.__v3, null, { timeout: 30000 });
    // one coach: no style choice; how much time instead
    assert.strictEqual(await page.locator('#segCoachStyle').count(), 0); assert.strictEqual(await page.locator('#segCoachTime button').count(), 4); assert.strictEqual(await page.locator('#segLivePlan button.on').textContent(), 'Just watch me');
    const fam = await page.evaluate(() => {
      localStorage.removeItem(KEY + '.fam'); const out = {};
      for (let i = 0; i < 12; i++) famAdd('stun', i % 3 === 0, false, 'game'); out.a = famGet().f.stun.st; // 4 of 12: building
      out.w = famOpts().w.stun;
      for (let i = 0; i < 15; i++) famAdd('stun', i % 5 !== 0, true, 'game'); out.b = famGet().f.stun.st; // 12 of the last 15: pushed
      for (let i = 0; i < 12; i++) famAdd('stun', i % 4 === 0, false, 'game'); out.c = famGet().f.stun.st; out.rb = !!famGet().f.stun.rb; // the push fails: rolled back
      for (let i = 0; i < 9; i++) famDrill('stop', i % 4 !== 0); out.d = famGet().f.stun.st; out.by = famGet().f.stun.by; // drills bring it back
      localStorage.removeItem(KEY + '.fam');
      for (let i = 0; i < 30; i++) famAdd('follow', i % 10 !== 0, true, 'game'); out.split = famGet().split.slice(); out.tips = tipsMine();
      return out; });
    assert.deepStrictEqual([fam.a, fam.w, fam.b, fam.c, fam.rb, fam.d, fam.by], ['build', 0.92, 'push', 'build', true, 'push', 'drill']);
    assert.deepStrictEqual(fam.split, ['follow']); assert.ok(fam.tips.some(t => /follow and rolling-ball shots have come on/.test(t)), JSON.stringify(fam.tips));
    // tempo: quicker in practice, and in racks the slower shots make more
    const tw = await page.evaluate(() => { localStorage.removeItem(KEY + '.profile'); const sh = []; let n = 0;
      for (let i = 0; i < 40; i++) { const slow = i % 2 === 0; sh.push({ n: ++n, tempo: slow ? 30 : 12, pace: 50, made: slow || i % 4 === 1 ? [{ num: 1 }] : [], scratch: false }); }
      for (let i = 0; i < 12; i++) sh.push({ n: ++n, tempo: 8, pace: 50, made: [{ num: 1 }], drill: { id: 'cut', made: true } });
      const a = { t0: 1, sid: 'a', mode: 'play', shots: sh }, b = { t0: 2, sid: 'b', mode: 'play', shots: sh }; profSave(a); profSave(b);
      const r = profWords(b).lines; localStorage.removeItem(KEY + '.profile'); return r; });
    assert.ok(tw.some(l => /make more balls when you take your time.*quicker in practice/.test(l)), JSON.stringify(tw));
    // the frustration pattern: quicker, harder, missing: 4 shots planned as if his speed were less sure
    const cool = await page.evaluate(() => { const A = window.__v3.A, keep = A.sess; A.sess = { shots: [] }; A.cool = 0;
      for (let i = 0; i < 8; i++) A.sess.shots.push({ n: i, tempo: 20, pace: 40, coach: { madeA: true } });
      for (let i = 8; i < 12; i++) A.sess.shots.push({ n: i, tempo: 9, pace: 60, coach: { madeA: i === 8 } });
      tempoCheck(12); const o = coachOpts(), r = { cool: A.cool, sd: o.speedSd }; A.sess = keep; A.cool = 0; return r; });
    assert.strictEqual(cool.cool, 16); assert.ok(cool.sd > 0.12, JSON.stringify(cool));
    // stress: broken saved data does not stop the page
    const broke = await page.evaluate(() => { for (const k of ['.fam', '.profile', '.drlv']) localStorage.setItem(KEY + k, '{not json'); const r = { f: famOpts(), d: drlv(), p: profLoad(), t: tipsMine().length, drills: planDrills() };
      for (const k of ['.fam', '.profile', '.drlv']) localStorage.removeItem(KEY + k); return r; });
    assert.deepStrictEqual(broke.f, { w: {}, split: [] }); assert.deepStrictEqual(broke.p, []); assert.ok(broke.drills.includes('cut'));
    // stress: a 400-shot coached session and 300 stored sessions render the session screen fast, with highlights
    const big = await page.evaluate(() => { const v = window.__v3, h = [];
      for (let i = 0; i < 300; i++) h.push({ t0: 1e12 + i * 864e5, mode: 'coach', shots: 30, ballsIn: 10 + (i % 7), potted: 9, bestRun: 3 });
      localStorage.setItem('chalkline-v3-history', JSON.stringify(h));
      const shots = []; for (let n = 1; n <= 400; n++) shots.push({ n, rack: 1 + (n >> 4), cue: 0, first: 1, made: n % 3 ? [{ num: 1, pocket: 2 }] : [], scratch: false, break: false, tempo: 10 + n % 9, pace: 40,
        coach: { An: 1, shot: 'pot', plan: { A: 2 }, madeA: n % 3 !== 0, pocketA: 2, tried: n % 5 ? 'plan' : 'other', otherPocket: 3, landed: n % 2 ? 'green' : 'out', compare: { travel: 0.8 + (n % 7) / 5 }, fit: { cut: n % 2 ? 'overcut' : 'undercut' }, fam: 'stun',
          rv: { words: 'Stun: center', make: 0.7, next: 0.5, B: 2, alts: [{ kind: 'pot', pocket: 2, value: 0.6, make: 0.7 }, { kind: 'pot', pocket: 3, value: 0.4, make: 0.9 }], balls: [[0, 20, 10], [1, 60, 9]] } } });
      const sess = { t0: 1e12 + 300 * 864e5, sid: 'big', ft: 7, mode: 'coach', mins: 120, shots }; const t0 = performance.now(); renderReview(sess, false); const ms = performance.now() - t0;
      const r = { ms, hero: document.querySelector('#sumHero').textContent, rows: document.querySelectorAll('#sumList .sbtn').length, prof: (localStorage.getItem(KEY + '.profile') || '').length };
      localStorage.removeItem('chalkline-v3-history'); return r; });
    console.log('stress:', JSON.stringify(big).slice(0, 300));
    assert.ok(big.ms < 3000, 'renders in ' + big.ms + ' ms'); assert.strictEqual(big.rows, 400); assert.match(big.hero, /balls in.*days in a row/s);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
