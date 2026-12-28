// The session review's numbers (src/v3/review.js): balls in, the share of shots that made a ball, runs, racks, and the
// table drawing. The screens themselves run in the browser test (tests/v3.test.js).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { makeP } = require('../src/core.js');
const src = fs.readFileSync(path.join(__dirname, '../src/v3/review.js'), 'utf8');
const REVIEW = new Function('makeP', 'BALLCOL', src.slice(0, src.indexOf('// ---------- the review screens')) + '\nreturn REVIEW;')(makeP, ['#fff', '#ee0', '#22c', '#d33', '#639', '#e72', '#184', '#823', '#111', '#ee0']);
const S = (n, rack, made, o = {}) => Object.assign({ n, rack, cue: 0, made: made.map(num => ({ num, pocket: 0 })), scratch: false, break: false }, o);

test('numbers: balls in, shots that made a ball (breaks left out), misses, scratches', () => {
  const sh = [S(1, 1, [3], { break: true }), S(2, 1, [1]), S(3, 1, []), S(4, 1, [2, 0], { scratch: true }), S(5, 1, [null])];
  const st = REVIEW.stats(sh);
  assert.strictEqual(st.ballsIn, 4); assert.strictEqual(st.tries, 4); assert.strictEqual(st.potted, 3); assert.strictEqual(st.misses, 1); assert.strictEqual(st.scratches, 1);
});

test('a run: shots in a row that made a ball without a scratch, counted within a rack', () => {
  const sh = [S(1, 1, [1], { break: true }), S(2, 1, [2]), S(3, 1, [3]), S(4, 1, []), S(5, 2, [1]), S(6, 2, [2]), S(7, 2, [4, 0], { scratch: true })];
  assert.strictEqual(REVIEW.runs(sh), 3);
  const rk = REVIEW.racks(sh); assert.deepStrictEqual(rk.map(r => [r.rack, r.shots, r.ballsIn, r.bestRun]), [[1, 4, 3, 3], [2, 3, 3, 2]]);
});

test('the drawing: every ball that moved has its path, a pocketed ball\'s path ends in its pocket, resting balls are drawn', () => {
  const s = S(4, 1, [3]); s.made[0].pocket = 2;
  s.before = [[0, 20, 10], [3, 60, 8], [5, 40, 30]];
  s.paths = [{ num: 0, p: [[20, 10], [40, 9], [55, 8.5]] }, { num: 3, p: [[60, 8], [70, 4]] }];
  const svg = REVIEW.diagram(s, 7);
  assert.strictEqual((svg.match(/<polyline/g) || []).length, 2);
  assert.ok(svg.includes('78.00,39.00'), 'the 3 runs into the bottom-right pocket (y flipped: 39 - 0)');
  assert.ok(/>5<\/text>/.test(svg), 'the 5, resting, is drawn with its number');
});

test('a path keeps its shape with far fewer points', () => {
  const pts = []; for (let i = 0; i <= 100; i++) pts.push([10 + i * 0.1, 5]);
  const t = REVIEW.thin(pts); assert.ok(t.length <= 22 && t.length >= 20, t.length); assert.deepStrictEqual(t[t.length - 1], [20, 5]);
});

test('the review screens in the page: the last session from home, a shot from above with its picture and its clip playing', { timeout: 120000 }, async () => {
  const { chromium } = require('playwright'), { serve } = require('./lib/serve.js');
  const srv = await serve(path.join(__dirname, '..')), browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 440, height: 956 } })).newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(srv.url + '/index.html'); await page.waitForFunction(() => window.crossOriginIsolated === true && window.__v3, null, { timeout: 30000 });
    await page.evaluate(async () => {
      const v = window.__v3, sid = 1730000000000, jpg = async (c) => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32; const x = cv.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 64, 32); return new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/jpeg'))).arrayBuffer()); };
      await v.STORE.begin(sid, { t0: sid });
      const files = [{ name: 'shot002-after.jpg', data: await jpg('#0a0') }, { name: 'clips/shot002/000.jpg', data: await jpg('#a00') }, { name: 'clips/shot002/001.jpg', data: await jpg('#00a') },
        { name: 'clips/shot002/index.json', data: new TextEncoder().encode(JSON.stringify({ list: [['000.jpg', 0], ['001.jpg', 66]] })) }];
      await v.STORE.putMany(sid, files);
      const mk = (n, made, o) => Object.assign({ n, rack: 1, cue: 0, first: made[0] || 1, made: made.map(num => ({ num, pocket: 2 })), scratch: false, break: false, before: [[0, 20, 10], [1, 60, 9], [5, 40, 30]], paths: [{ num: 0, p: [[20, 10], [50, 9]] }] }, o);
      v.A.lastSess = { t0: sid, sid, ft: 7, mins: 12, version: 'V3.2.0', shots: [mk(1, [], { break: true }), Object.assign(mk(2, [1]), { paths: [{ num: 0, p: [[20, 10], [55, 9]] }, { num: 1, p: [[60, 9], [70, 4]] }] }), mk(3, [], { rack: 2 })] };
      renderHome();
    });
    await page.click('#lastOpen'); await page.waitForSelector('#sum:not([hidden])');
    assert.match(await page.textContent('#sumStats'), /3\s*shots.*1\s*balls in.*50%/s);
    assert.match(await page.textContent('#sumRacks'), /Rack 1.*Rack 2/s);
    // V3.3: the three shots start from the same layout: one set of tries, on one drawing
    await page.click('#sumRepeats .sbtn'); await page.waitForSelector('#shotView:not([hidden])');
    assert.match(await page.textContent('#svTitle'), /The same shot, 3 tries/); assert.strictEqual(await page.locator('#svMedia .sbtn').count(), 3);
    await page.click('#svClose');
    await page.click('#sumList .sbtn[data-i="1"]'); await page.waitForSelector('#shotView:not([hidden])');
    assert.strictEqual(await page.locator('#svTable svg polyline').count(), 2);
    await page.waitForSelector('#svSeg button');
    assert.deepStrictEqual(await page.$$eval('#svSeg button', b => b.map(x => x.textContent)), ['Clip', 'After']);
    const a = await page.getAttribute('#svMedia img', 'src'); await page.waitForFunction(s => document.querySelector('#svMedia img').src !== s, a, { timeout: 5000 });
    await page.click('#svNext'); await page.waitForFunction(() => document.querySelector('#svTitle').textContent.includes('Shot 3'));
    await page.waitForFunction(() => /No pictures kept/.test(document.querySelector('#svMedia').textContent), null, { timeout: 5000 });
    // V3.7: a shot not counted (the cue ball pushed with the cue) is struck through in the list and out of the numbers
    await page.click('#svClose');
    const nc = await page.evaluate(() => { const v = window.__v3; v.A.lastSess.shots[2].notShot = 'move'; renderReview(v.A.lastSess, false);
      return { stats: document.querySelector('#sumStats').textContent, struck: document.querySelectorAll('#sumList .sbtn.nots').length, words: document.querySelector('#sumList .sbtn.nots').textContent }; });
    assert.match(nc.stats, /2\s*shots/); assert.strictEqual(nc.struck, 1); assert.match(nc.words, /not counted/);
    await page.evaluate(() => { const v = window.__v3; delete v.A.lastSess.shots[2].notShot; renderReview(v.A.lastSess, false); });
    assert.ok(await page.isHidden('#shotView'));
    // V3.4: the same session as practice: no racks, the tries of a shot set up again in place of the best run
    const pr = await page.evaluate(() => { const v = window.__v3; v.A.lastSess.mode = 'practice'; renderReview(v.A.lastSess, false);
      return { title: document.querySelector('#sumTitle').textContent, racks: document.querySelector('#sumRackCard').hidden, stats: document.querySelector('#sumStats').textContent, prac: !!document.querySelector('#pracBtn') }; });
    assert.deepStrictEqual([pr.title, pr.racks, pr.prac], ['Last practice', true, true]); assert.match(pr.stats, /3\s*tries of a shot set up again/);
    // V4.3: a coached shot: the plan in gold on the drawing, the plan's words and why, what he did, and the question
    await page.evaluate(() => { const v = window.__v3; v.A.lastSess.mode = 'coach'; v.A.lastSess.shots[1].coach = { An: 1, shot: 'pot', plan: { A: 2 }, madeA: true, pocketA: 2, landed: 'out', own: false,
      compare: { travel: 1.5 }, tried: 'plan', rv: { pre: [[20, 10], [45, 9.5]], pts: [[45, 9.5], [40, 20]], ghost: [58, 8.6], end: [40, 20], why: 'Stun keeps the cue ball short of the rail', words: 'centre, soft', make: 0.9, next: 0.3, B: 5,
        balls: [[0, 20, 10], [1, 60, 9], [5, 40, 30]], sim: { ang: Math.atan2(9 - 10, 57.75 - 20), v: 60, a: 0, b: 0, railMu: 0.25, rollDec: 3, cushionRoll: 0.6, pocketSpeed: 0.012 } } }; renderReview(v.A.lastSess, false); });
    // V4.5: the marks in the list, how many are worth a look, and tonight's one thing (none: lost shape once only)
    const sl = await page.textContent('#sumList'); assert.match(sl, /1 shot worth a look/); assert.match(sl, /Nothing stood out twice/); assert.match(sl, /! /);
    // V4.6: your game across sessions: speed tendency, least predictable stroke, miss side, a less steady night
    assert.match(sl, /Your game.*Your profile builds as you play/s);
    const pw = await page.evaluate(() => { const v = window.__v3, KEY = 'chalkline.v3', mk = (i, sp) => ({ sid: 'p' + i, t0: i, n: 8, miss: 2, over: 2, under: 0, trav: [1.3, 1.35, 1.4, 1.3 + sp, 1.4 - sp / 2], by: { draw: [1.9, 0.7, 1.6, 0.8], 'rolling ball': [1.3, 1.32, 1.3, 1.31] }, habit: { k: 'over', n: 2 } });
      localStorage.setItem(KEY + '.profile', JSON.stringify([mk(1, 0.02), mk(2, 0.03), mk(3, 0.02)]));
      const sess = { sid: 'now', mode: 'coach', shots: [0, 1, 2, 3, 4].map(n => ({ n, coach: { madeA: true, tried: 'plan', compare: { travel: [0.6, 2.4, 1, 3, 0.5][n] }, rv: { words: 'Draw: 1 tip low' } } })) };
      const r = profWords(sess); localStorage.removeItem(KEY + '.profile'); return r.lines.join(' | '); });
    assert.match(pw, /further than you mean/); assert.match(pw, /Least predictable stroke: draw/); assert.match(pw, /mostly on the thin side/); assert.match(pw, /less steady than usual/);
    await page.click('#sumList .sbtn[data-i="1"]'); await page.waitForSelector('#svCoach:not([hidden])');
    assert.match(await page.textContent('#svCoach'), /! Worth a look: the position needed a near-perfect hit/);
    // V4.7: the idea and the hit apart
    assert.match(await page.textContent('#svCoach'), /Your idea: the coach's own\. The hit: made, .*Right thinking; the hit let it down\./);
    assert.strictEqual(await page.locator('#svTable svg polyline[stroke="#ffd27a"]').count(), 0, 'V4.8: your shot first, no gold on it');
    await page.click('#svView button:nth-child(2)');
    assert.ok(await page.locator('#svTable svg polyline[stroke="#ffd27a"]').count() >= 1, 'the planned way in gold');
    assert.match(await page.textContent('#svCoach'), /Pot the 1.*Easy pot, hard position.*Why: Stun.*You played the coach's shot\. Made the 1.*No shape: a little too hard/s);
    // V4.5: the shot and the position asked apart; "the way I played it" asks why; his own words
    await page.click('#svCoach [data-q="shot"][data-k="other"]'); await page.click('#svCoach [data-q="shot"][data-k="mine"]');
    await page.click('#svCoach [data-q="why"][data-k="clear"]'); assert.match(await page.textContent('#svCoach'), /The shot: the way i played it \(to stay clear of other balls\)/);
    assert.match(await page.textContent('#svCoach'), /The position it leaves on the 5/);
    await page.click('#svCoach [data-q="pos"][data-k="other"]'); await page.click('#svCoach [data-q="pos"][data-k="middle"]');
    await page.fill('#cfText', 'above the side pocket line'); await page.click('#svCoach [data-q="text"]');
    assert.match(await page.textContent('#svCoach'), /The position: nearer the middle of the table\..*Your words: "above the side pocket line"/s);
    // V4.4: the answer does not lean the coach (no leanings kept); the coach's shot played out; the balls' places in diamonds
    assert.strictEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.endsWith('.coachpref')).length), 0);
    await page.click('#svCoach [data-cv="setup"]'); assert.match(await page.textContent('#cvSetup'), /Cue ball.*along.*up/s);
    await page.click('#svCoach [data-cv="watch"]'); await page.waitForTimeout(400);
    assert.ok(await page.locator('#svTable [data-b="0"]').getAttribute('transform'), 'the cue ball moves on the drawing');
    await page.click('#svCoach [data-q="flag"]'); assert.match(await page.textContent('#svCoach'), /Flagged for a simulation review/);
    await page.click('#svClose');
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('the stroke from the side on a real shot (Nov 1, 12:58, station 2): the strike, the backswing, the follow-through', () => {
  // seen by eye in the clip: the tip settles about 2 in from the ball, goes back about 10 in, pauses, strikes; the app saw
  // the shot start 0.33 s after the strike
  const { run } = require('../tools/v3/stroke.js'), r = run(path.join(__dirname, 'fixtures/v3/stroke-1258'))[0];
  assert.ok(r.early >= 0.2 && r.early <= 0.5, JSON.stringify(r)); assert.ok(r.backLen >= 8 && r.backLen <= 12, JSON.stringify(r));
  assert.ok(r.follow >= 4 && r.follow <= 10, JSON.stringify(r)); assert.strictEqual(r.strokes, 0);
});

test('the same shot set up again: tries grouped when the cue ball and every other ball start where they were (names play no part)', () => {
  const S = (n, cue, objs, made = []) => ({ n, made: made.map(num => ({ num })), scratch: false, before: [[0, ...cue], ...objs] });
  const sh = [S(1, [36, 11], [[9, 39, 11]]), S(2, [20.6, 13.1], [[8, 23.9, 22.6]]), S(3, [20.4, 12.9], [[8, 23.8, 22.7]]), S(4, [22.2, 14.4], [[null, 24, 22.6]], [9]),
    S(5, [38.7, 9.4], [[8, 23.8, 22.5]]), S(6, [38.5, 9.9], [[8, 23.8, 22.5], [3, 60, 30]])];
  const g = REVIEW.repeats(sh); assert.deepStrictEqual(g.map(x => x.map(s => s.n)), [[2, 3, 4]]);
  const svg = REVIEW.diagram(g[0][0], 7, g[0]); assert.ok(/Shots 2, 3, 4 from above/.test(svg));
});

test('a ball made, read: which ball, its pocket, the cut, the length; a miss is not read (it may have been a bank, anything)', () => {
  // the 6 by the far rail cut into the top-right corner (78, 39) from a cue ball across the table: about a 30 degree cut
  const made = { n: 1, first: 6, made: [{ num: 6, pocket: 5 }], scratch: false, before: [[0, 20, 20], [6, 48, 37]], paths: [{ num: 0, p: [[20, 20], [42, 31], [38, 26]] }, { num: 6, p: [[48, 37], [66, 37.5], [76, 38.5]] }] };
  const a = REVIEW.aim(made, 7); assert.ok(a && a.pocket === 5 && a.made && a.cut >= 20 && a.cut <= 40 && a.toPocket === 30, JSON.stringify(a));
  const miss = { n: 2, first: 6, made: [], scratch: false, before: [[0, 20, 20], [6, 48, 37]], paths: [{ num: 0, p: [[20, 20], [42, 31]] }, { num: 6, p: [[48, 37], [62, 37.6], [70, 37.9]] }] };
  assert.strictEqual(REVIEW.aim(miss, 7), null);
  const t = REVIEW.byShot([made, miss], 7); assert.deepStrictEqual([t.read, t.of], [1, 2]); assert.deepStrictEqual(t.cuts.map(r => r.slice(1)), [[1, 1]]);
});

test('a shot or a move (V3.7): the cue ball pushed sideways with the cue is not a shot; real shots, one 38 degrees off the cue, are', () => {
  // Nov 1 21:18, trimmed: shot 10 the cue ball pushed with the cue (seen in the clip), 22 and 30 real shots
  const { run } = require('../tools/v3/stroke.js'), r = run(path.join(__dirname, 'fixtures/v3/move-2118')), by = n => r.find(x => x.shot === n).move;
  assert.strictEqual(by(10).move, true, JSON.stringify(by(10))); assert.ok(Math.abs(by(10).off) >= 45 && Math.abs(by(10).off) <= 110);
  assert.strictEqual(by(22).move, false, JSON.stringify(by(22))); assert.strictEqual(by(30).move, false, JSON.stringify(by(30)));
  assert.ok(Math.abs(by(30).off) <= 10, 'a real shot leaves along the cue: ' + JSON.stringify(by(30)));
});

test('a shot or a move: made-up frames (the ball off along the cue, sideways, back toward the butt = the ferrule)', () => {
  global.D2R = Math.PI / 180; const STROKE = require('../src/stroke.js'), toTable = (x, y) => [x * 0.4, y * 0.4];
  // the cue lies level to the left of the ball (pointing 180 from it); the ball rests 1 s, then moves 1 px a frame
  const frames = (dx, dy) => { const o = []; for (let i = 0; i < 60; i++) { const k = Math.max(0, i - 30); o.push({ t: i * 33, fb: [100 + dx * k, 50 + dy * k], ang: 180 }); } return o; };
  assert.strictEqual(STROKE.moveCheck(frames(1, 0), 1000, toTable).move, false, 'along the cue: a shot');
  assert.strictEqual(STROKE.moveCheck(frames(0, 1), 1000, toTable).move, true, 'sideways: pushed');
  assert.notStrictEqual(STROKE.moveCheck(frames(-1, 0), 1000, toTable).why, 'side', 'back toward the butt: the ferrule, looked past');
  const steep = frames(0, 1).map(q => Object.assign(q, { ang: 200 })); assert.strictEqual(STROKE.moveCheck(steep, 1000, toTable).move, false, 'a cue 20 degrees off level is not read');
});

test('not a shot (V3.7): left out of every number, kept in the list', () => {
  const sh = [S(1, 1, [1]), S(2, 1, [], { notShot: 'move' }), S(3, 1, [2]), S(4, 1, [], { notShot: 'move' })];
  const st = REVIEW.stats(sh); assert.strictEqual(st.shots, 2); assert.strictEqual(st.misses, 0); assert.strictEqual(st.bestRun, 2, 'a move does not break a run');
  assert.deepStrictEqual(REVIEW.racks(sh).map(r => r.shots), [2]);
  assert.deepStrictEqual(REVIEW.drillTries({ shots: sh, drillTries: [{ n: 1 }, { n: 2 }, { n: 3 }] }).map(t => t.n), [1, 3]);
});
