// V4.9: the drill book (the well-known drills on X marks, scored by the app), Coach me's four starting choices with the
// coach choosing after that, runouts scored shot by shot, and a ball that goes in off a rail found gone (Dec 27 19:52).
const test = require('node:test'), assert = require('node:assert'), path = require('path');
const DRILL = require('../src/v3/drills.js'), { makeP, simulate } = require('../src/core.js'), { railRefs, sameAs } = require('../src/v3/cloth.js');
const P = makeP(7), dia = P.L / 8, view = (x, y) => [x * dia, y * dia], hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const book = DRILL.LIST.filter(d => d.lv);

test('the book: every level sets out on the table, its balls apart, the cue ball\'s way to the ball clear', () => {
  assert.ok(book.length >= 65, book.length + ' book drills');
  const ids = new Set(); for (const d of DRILL.LIST) { assert.ok(!ids.has(d.id), 'one id each: ' + d.id); ids.add(d.id); assert.ok(DRILL.CATS.some(c => c[0] === d.cat), d.id + ' has a category'); }
  for (const d of book) d.levels.forEach(l => {
    const st = DRILL.setup(d.id, l, P, view), tag = d.id + ' ' + l + ' (' + st.word + ')';
    assert.ok(typeof st.word === 'string' && st.word.length, tag);
    for (const m of st.marks) assert.ok(m.p[0] >= P.R && m.p[1] >= P.R && m.p[0] <= P.L - P.R && m.p[1] <= P.W - P.R, tag + ' mark on the table');
    st.marks.forEach((m, i) => st.marks.slice(0, i).forEach(q => assert.ok(hyp(m.p, q.p) >= 2 * P.R - 0.05, tag + ' marks overlap')));
    if (st.free) assert.strictEqual(st.marks.length, 0, tag); else if (st.run) assert.ok(st.n >= 2, tag);
    else if (d.kind === 'z') assert.ok(st.C && st.zone, tag);
    else { assert.ok(st.C && st.O, tag); if (st.G && d.kind === 'pot') for (const [i, q] of st.obs.entries()) if (q && i !== st.hit) { const dx = st.G[0] - st.C[0], dy = st.G[1] - st.C[1], L2 = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((q[0] - st.C[0]) * dx + (q[1] - st.C[1]) * dy) / L2)); assert.ok(Math.hypot(q[0] - st.C[0] - t * dx, q[1] - st.C[1] - t * dy) > 2 * P.R, tag + ' a ball in the cue ball\'s way'); } }
  });
});

test('the book: each drill can be done on the table (a stroke the physics model finds), spot checks', () => {
  // the whole book is checked this way when it is changed (slow); here one of each kind
  const can = (id, l) => { const st = DRILL.setup(id, l, P, view), init = [{ id: 0, x: st.C[0], y: st.C[1] }].concat(st.obs.map((p, i) => ({ id: i + 1, x: p[0], y: p[1] }))), tg = st.obs.indexOf(st.O) + 1;
    const a0 = Math.atan2(st.G[1] - st.C[1], st.G[0] - st.C[0]);
    for (let t = -1; t <= 1; t += 0.1) for (const sp of [2, 3, 4, 5, 6, 8, 10]) for (const b of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const r = simulate(init, { angle: a0 + t * Math.PI / 180, speed: sp * 17.6, a: 0, b }, P), pk = r.pocketed.find(q => q.id === tg); if (!pk || pk.pocket !== st.pocket || r.pocketed.some(q => q.id === 0)) continue;
      const c = r.final.find(q => q.id === 0); if (!st.zone || (st.zone.c && hyp([c.x, c.y], st.zone.c) <= st.zone.r)) return true; }
    return false; };
  for (const [id, l] of [['straight', 4], ['drawlad', 3], ['tangent', 1], ['bankcorner', 0], ['combo', 1], ['wagon', 0]]) assert.ok(can(id, l), id + ' ' + l);
});

test('scoring a book shot: in with the cue ball in its ring; in but out of it; the cue ball alone to its box off the end rail', () => {
  const st = DRILL.setup('drawlad', 1, P, view), c = st.zone.c, sh = (made, end) => ({ before: [{ key: 1, num: 0, x: st.C[0], y: st.C[1] }, { key: 2, num: 3, x: st.O[0], y: st.O[1] }], made: made ? [{ key: 2, num: 3, pocket: st.pocket }] : [], after: [{ key: 1, num: 0, x: end[0], y: end[1] }] });
  assert.ok(DRILL.score(st, sh(true, c), P).made); const r = DRILL.score(st, sh(true, [c[0] + 10, c[1]]), P); assert.ok(!r.made && r.pocketed && r.stopped === false);
  assert.ok(!DRILL.score(st, sh(false, c), P).made);
  const z = DRILL.setup('updown', 0, P, view), zc = [(z.zone.box[0] + z.zone.box[2]) / 2, (z.zone.box[1] + z.zone.box[3]) / 2];
  const zs = via => ({ before: [{ key: 1, num: 0, x: z.C[0], y: z.C[1] }], made: [], after: [{ key: 1, num: 0, x: zc[0], y: zc[1] }], paths: [{ key: 1, p: [[0, z.C[0], z.C[1]], [1, via ? P.L - P.R : 50, zc[1]], [2, zc[0], zc[1]]] }] });
  assert.ok(DRILL.score(z, zs(true), P).made, 'off the end rail and back to the box'); assert.ok(!DRILL.score(z, zs(false), P).made, 'never reached the end rail');
  assert.ok(!DRILL.score(z, { before: [{ key: 1, num: 0, x: z.C[0], y: z.C[1] }], made: [], after: [{ key: 1, num: 0, x: z.C[0] + 1, y: z.C[1] }] }, P).scored, 'a nudge is not a try');
});

test('kicks and safeties: the target must be hit first', () => {
  const st = DRILL.setup('kickone', 0, P, view), b = (first, oMove) => ({ first, before: [{ key: 1, num: 0, x: st.C[0], y: st.C[1] }, { key: 2, num: 4, x: st.O[0], y: st.O[1] }, { key: 3, num: 7, x: st.blk[0], y: st.blk[1] }], made: [], after: [{ key: 1, num: 0, x: 30, y: 20 }, { key: 2, num: 4, x: st.O[0] + oMove, y: st.O[1] }, { key: 3, num: 7, x: st.blk[0], y: st.blk[1] }] });
  assert.ok(DRILL.score(st, b(4, 5), P).made); assert.ok(!DRILL.score(st, b(7, 0), P).made); assert.strictEqual(DRILL.score(st, b(7, 0), P).contact, false);
  const sf = DRILL.setup('safefreeze', 0, P, view), s2 = d => ({ first: 5, before: [{ key: 1, num: 0, x: sf.C[0], y: sf.C[1] }, { key: 2, num: 5, x: sf.O[0], y: sf.O[1] }], made: [], after: [{ key: 1, num: 0, x: 60 - d, y: 20 }, { key: 2, num: 5, x: 60, y: 20 }] });
  assert.ok(DRILL.score(sf, s2(3), P).made, 'close behind it'); assert.ok(!DRILL.score(sf, s2(20), P).made, 'far off');
});

test('runouts: on while a ball goes in; a miss, a scratch or (rotation) the wrong ball first ends the try; cleared when none is left', () => {
  const st = DRILL.setup('threeball', 0, P, view), bal = n => [{ key: 9, num: 0, x: 10, y: 10 }].concat(Array.from({ length: n }, (_, i) => ({ key: i + 1, num: i + 1, x: 20 + 10 * i, y: 20 })));
  let q = DRILL.runStep(st, { cueKey: 99, before: bal(3), made: [{ key: 1, num: 1 }] }, null); assert.ok(!q.over); assert.strictEqual(q.S.made, 1);
  q = DRILL.runStep(st, { cueKey: 99, before: bal(2), made: [{ key: 2, num: 2 }] }, q.S); assert.ok(!q.over);
  q = DRILL.runStep(st, { cueKey: 99, before: bal(1), made: [{ key: 1, num: 1 }] }, q.S); assert.ok(q.over && q.cleared); assert.strictEqual(q.S.made, 3);
  const m = DRILL.runStep(st, { cueKey: 99, before: bal(3), made: [] }, null); assert.ok(m.over && !m.cleared);
  const sc = DRILL.runStep(st, { cueKey: 99, before: bal(3), made: [{ key: 1, num: 1 }], scratch: true }, null); assert.ok(sc.over && !sc.cleared && sc.foul);
  const rt = DRILL.setup('rot3', 0, P, view); assert.ok(rt.rot);
  assert.ok(DRILL.runStep(rt, { cueKey: 99, first: 2, before: bal(3), made: [{ key: 2, num: 2 }] }, null).foul, 'the 2 hit before the 1');
  assert.ok(!DRILL.runStep(rt, { cueKey: 99, first: 1, before: bal(3), made: [{ key: 2, num: 2 }] }, null).over, 'the 1 first, the 2 in: on');
  const fr = DRILL.setup('ghost9', 0, P, view); assert.ok(fr.free && fr.rot && !fr.marks.length);
  assert.strictEqual(DRILL.runStep(fr, { cueKey: 99, first: 1, before: bal(9), made: [{ key: 1, num: 1 }] }, null).S.total, 9);
});

test('a ball gone off a rail: its spot is compared with the same rail either side, so the cushion\'s shadow is not taken for a ball', () => {
  // a picture: felt, the far cushion face and its dark shadow band across the top; a purple ball against it, or not
  const W = 200, H = 60, img = ball => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4;
    let c = y < 16 ? [20, 110, 160] : y < 20 ? [10, 60, 120] : [40, 170, 230]; if (ball && Math.hypot(x - 100, y - 18) < 7) c = [110, 40, 140]; d.set([...c, 255], o); } return { width: W, height: H, data: d }; };
  const refs = [[60, 18, 7], [140, 18, 7]];
  assert.strictEqual(sameAs(img(false), 100, 18, 7, refs), true, 'gone: the spot looks like the rail beside it');
  assert.strictEqual(sameAs(img(true), 100, 18, 7, refs), false, 'there: it does not');
  assert.strictEqual(railRefs(39, 20, P, () => false), null, 'the middle of the table: the felt check as before');
  const r = railRefs(62.6, 37.8, P, () => false); assert.ok(r && r.length >= 2 && r.every(q => Math.abs(q[1] - 37.8) < 1e-9), 'along the far rail');
  assert.ok(railRefs(62.6, 37.8, P, (x) => Math.abs(x - 67.1) < 1).every(q => Math.abs(q[0] - 67.1) > 1), 'not where another ball is');
});

test('in the page: the drill menu by kind; Coach me offers four drills for tonight; the coach takes over with his pick first', { timeout: 180000 }, async () => {
  const { chromium } = require('playwright'), { serve } = require('./lib/serve.js');
  const srv = await serve(path.join(__dirname, '..')), browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 440, height: 956 } })).newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(srv.url + '/index.html'); await page.waitForFunction(() => window.crossOriginIsolated === true && window.__v3, null, { timeout: 30000 });
    await page.click('#drillsBtn'); await page.waitForSelector('#hsheet:not([hidden]) details.dcat');
    const cats = await page.$$eval('#hsheet details.dcat', ds => ds.map(d => d.querySelectorAll('[data-drill]').length));
    assert.strictEqual(cats.length, 6); assert.ok(cats.reduce((a, b) => a + b, 0) >= 70, JSON.stringify(cats));
    await page.click('#hsheet [data-act="close"]');
    const r = await page.evaluate(() => { const A = window.__v3.A, out = {};
      A.coachTime = 30; document.querySelector('#coachBtn').click(); out.n = document.querySelectorAll('#hsheet [data-cstart]').length; out.head = document.querySelector('#hsheetIn b').textContent;
      const g = coachGroup(); out.grp = g.grp; out.same = [...document.querySelectorAll('#hsheet [data-cstart]')].map(b => b.dataset.cstart);
      out.plan = planDrills(out.same[2], g.grp); hsheetClose(); return out; });
    assert.strictEqual(r.n, 4); assert.match(r.head, /^Tonight: /); assert.strictEqual(r.plan[0], r.same[2], 'his pick first'); assert.ok(r.plan.length >= 4);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
