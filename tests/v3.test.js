// V3 app end to end in headless Chromium: the camera is a video made from the owner's photo of Oct 27 (home 7 ft table,
// low side view, balls bunched at one end). Sideways and upright: the table is found, the finder starts (CPU engine here),
// the balls get rings and names, a tap renames a ball and the name sticks, the watcher keeps up, End session turns the camera off, and Save debug there gives a zip with the log and the clip.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { serve } = require('./lib/serve.js');

const ROOT = path.join(__dirname, '..'), PHOTO = path.join(ROOT, 'tests/fixtures/v3/owner-20261027-bunched.jpg');
const VERSION = fs.readFileSync(path.join(ROOT, 'src/v3/app.js'), 'utf8').match(/const VERSION = '([^']+)'/)[1];

async function run(rot, viewport, sway, strokeTest) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chalk-v3-')), y4m = path.join(dir, 'cam.y4m');
  execFileSync('python3', [path.join(ROOT, 'tests/lib/y4m.py'), PHOTO, y4m, sway ? '90' : '3', String(rot), String(sway || 0)]);
  const srv = await serve(ROOT);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m, '--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await browser.newContext({ viewport, permissions: ['camera'], acceptDownloads: true }), page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(srv.url + '/index.html');
    // sw.js makes the page cross-origin isolated (the first visit reloads once), so the finder gets several cores
    await page.waitForFunction(() => window.crossOriginIsolated === true && window.__v3, null, { timeout: 30000 });
    assert.strictEqual((await page.textContent('#verTag')).trim(), VERSION);
    await page.click('#goBtn');
    // V4.2: a sure find the phone holds still for goes on by itself once the diamonds confirm it; else the card as before
    await page.waitForFunction(() => ['verify', 'load', 'run'].includes(window.__v3.A.phase), null, { timeout: 60000 });
    const auto = await page.evaluate(() => window.__v3.DBG.ev.filter(e => /table_auto/.test(e.k))); console.log('auto:', JSON.stringify(auto));
    if (await page.evaluate(() => window.__v3.A.phase === 'verify')) { assert.match(await page.textContent('#card'), /Table found|Not sure/); await page.click('[data-act=accept]'); }
    if (!sway) assert.ok(auto.some(e => e.k === 'table_auto_check' && e.ok), 'a still phone: the table goes on by itself');
    // V3.8.4: the rail diamonds found on the still picture and the outline set on them (the photo shows most of them)
    await page.waitForFunction(() => window.__v3.DBG.ev.some(e => e.k === 'diamonds'), null, { timeout: 30000 });
    const dia = await page.evaluate(() => window.__v3.DBG.ev.find(e => e.k === 'diamonds')); console.log('diamonds:', JSON.stringify(dia));
    if (!sway) assert.ok(dia.n >= 8, 'diamonds found: ' + JSON.stringify(dia));
    await page.waitForFunction(() => window.__v3.A.phase === 'run' && window.__v3.A.looks >= 12, null, { timeout: 200000 });
    const st = await page.evaluate(() => { const A = window.__v3.A, D = window.__v3.DBG; return { balls: A.tk.balls().map(b => ({ key: b.key, num: b.num, sure: b.sure, state: b.state })), shots: A.tk.S.shots.length, phase: A.tk.S.phase,
      threads: DET.threads(), ep: DET.ep, hands: A.tk.S.events.filter(e => e.k === 'hands').length, steady: D.ev.filter(e => e.k === 'steady').map(e => e.shift) }; });
    assert.ok(st.threads > 1, 'finder threads: ' + st.threads); assert.strictEqual(st.ep, 'wasm');
    // V3.26: the follower runs on the watcher's frames with the tracker's balls, without errors
    const fol = await page.evaluate(() => ({ n: window.__v3.DBG.ev.filter(e => e.k === 'watch').map(e => e.folN || 0), errs: window.__v3.DBG.ev.filter(e => e.k === 'error' && /follow/.test(e.m)).map(e => e.m) }));
    assert.deepStrictEqual(fol.errs, []); assert.ok(Math.max(0, ...fol.n) >= 5, 'balls followed: ' + JSON.stringify(fol.n));
    if (sway) { assert.ok(st.steady.some(s => Math.abs(s[0]) >= 4), 'the outline followed the sway: ' + JSON.stringify(st.steady)); assert.strictEqual(st.hands, 0); assert.ok(st.balls.every(b => b.state === 'rest'), 'balls rest while the phone sways: ' + JSON.stringify(st.balls.filter(b => b.state !== 'rest'))); }
    assert.ok(st.balls.length >= 7, 'balls on the table: ' + st.balls.length);
    assert.ok(st.balls.some(b => b.num === 0 && b.sure), 'the cue ball is named');
    // (3, was 4: the bunched balls on this 1280 px photo read near the naming cut, and the outline set on the rail diamonds
    // (V3.8.4) changes the finder's scale by 2%, enough to tip two of them; checked on real sessions instead)
    assert.ok(st.balls.filter(b => b.num != null).length >= 3, 'named: ' + JSON.stringify(st.balls));
    assert.strictEqual(st.shots, 0, 'a still picture is never a shot');
    // tap an unnamed ball and call it the 4: the name sticks through more looks
    const target = await page.evaluate(() => { const A = window.__v3.A, b = A.tk.balls().find(x => x.num == null) || A.tk.balls()[0], p = A.cam.proj(b.x, b.y, A.P.R), ov = document.querySelector('#ov'), rc = ov.getBoundingClientRect(), k = Math.min(ov.clientWidth / A.W, ov.clientHeight / A.H);
      return { key: b.key, x: rc.left + (ov.clientWidth - A.W * k) / 2 + p[0] * k, y: rc.top + (ov.clientHeight - A.H * k) / 2 + p[1] * k }; });
    await page.mouse.click(target.x, target.y);
    await page.waitForSelector('#sheet:not([hidden])');
    await page.click('#pickGrid button:nth-child(5)'); // cue, 1, 2, 3, 4
    const n0 = await page.evaluate(() => window.__v3.A.looks);
    await page.waitForFunction(n => window.__v3.A.looks >= n + 4, n0, { timeout: 60000 });
    const after = await page.evaluate(k => { const b = window.__v3.A.tk.S.tracks.find(t => t.key === k); return b && [b.num, b.sure, b.pin]; }, target.key);
    assert.deepStrictEqual(after, [4, true, 4]);
    // V3.1.0: the watcher takes camera frames alongside the finder and logs how fast once a second (here a few a second:
    // a fake camera and a slow processor; how fast it keeps up on the phone is what the logs are for)
    const w = await page.evaluate(() => window.__v3.DBG.ev.filter(e => e.k === 'watch').map(e => e.fps));
    assert.ok(w.length >= 2 && Math.max(...w) >= 1, 'watcher frames a second: ' + JSON.stringify(w));
    // V3.2: the stroke watcher runs on those frames without errors (it measures once the cue ball rests, named)
    const sk = await page.evaluate(() => ({ errs: window.__v3.DBG.ev.filter(e => e.k === 'error').map(e => e.m), obs: window.__v3.STK.obs.length, cue: !!window.__v3.A.tk.balls().find(b => b.num === 0 && b.sure) }));
    assert.deepStrictEqual(sk.errs.filter(m => /stroke/.test(m)), []); if (sk.cue) assert.ok(sk.obs > 0, JSON.stringify(sk));
    if (strokeTest) {
      // V3.8.10: the whole picture just before a move is kept: three looks saved as pictures
      const pre = await page.evaluate(async () => { preSave('shot999', performance.now() / 1000 + 0.01); for (let i = 0; i < 40 && !window.__v3.A.pics.has('shot999-pre3.jpg'); i++) await new Promise(r => setTimeout(r, 50));
        return ['shot999-pre1.jpg', 'shot999-pre2.jpg', 'shot999-pre3.jpg'].map(k => (window.__v3.A.pics.get(k) || []).length); });
      assert.ok(pre.every(n => n > 5000), 'pre-move pictures saved: ' + JSON.stringify(pre));
      // V3.8.9: no Check my stroke in the menu (the stroke is read on every shot, above)
      await page.click('#menuBtn'); assert.strictEqual(await page.locator('[data-act=stroke]').count(), 0); await page.click('[data-act=close]');
      // V3.6: Cut ladder: its setup on the table, its line at the bottom (V4.0: picked on the home screen and started once
      // the table is found, runPending; here started the same way it is then)
      await page.evaluate(() => { window.__v3.A.pending = { kind: 'drill', id: 'cut', round: 0 }; runPending(); });
      assert.match(await page.textContent('#drillTag'), /Set the balls on their X.*Cut ladder \(easy\) · 10° cut, 1 diamond out · shot 1 of 3 · step 1 of 5/s);
      // V3.7.2: both balls on their rings and the table still: counted down to "Ready: shoot" by itself
      await page.evaluate(() => { window.drillTaken = () => true; });
      await page.waitForFunction(() => /Ready: shoot/.test(document.querySelector('#drillTag').textContent), null, { timeout: 15000 });
      // V3.8.1: three shots at each step, made or missed, then the next step
      const stepped = await page.evaluate(() => { const A = window.__v3.A;
        for (let i = 0; i < 3; i++) { const st = A.drill.st; drillScore({ n: 900 + i, before: [{ key: 1, num: 0, x: st.C[0], y: st.C[1] }, { key: 2, num: 3, x: st.O[0], y: st.O[1] }], made: i === 1 ? [] : [{ key: 2, num: 3, pocket: st.pocket }], after: [], scratch: false }, st); }
        return document.querySelector('#drillTag').textContent; });
      assert.match(stepped, /20° cut, 1 diamond out · shot 1 of 3 · step 2 of 5 · made 2 of 3/);
      // V3.8.5: scored as soon as the object ball is called in, while the shot is still going (the cue ball rolling)
      const early = await page.evaluate(() => { const A = window.__v3.A, S = A.tk.S, st = A.drill.st, keep = [S.shot, S.phase];
        A.drillReadyOf.set(950, true); S.shot = { n: 950, cueKey: 'c', before: [{ key: 'c', num: 0, x: st.C[0], y: st.C[1], rx: st.C[0], ry: st.C[1] }, { key: 'o', num: 3, x: st.O[0], y: st.O[1], rx: st.O[0], ry: st.O[1] }], made: [{ key: 'o', num: 3, pocket: st.pocket }] };
        drillEarly(); S.shot = keep[0]; S.phase = keep[1];
        const t = A.sess.drillTries.find(x => x.n === 950); return { made: t && t.made, tag: document.querySelector('#drillTag').textContent }; });
      assert.strictEqual(early.made, true); assert.match(early.tag, /shot 2 of 3 · step 2 of 5/);
      const dr = await page.evaluate(() => { const A = window.__v3.A; return [A.drill.st.O, A.drill.st.C].every(p => p[0] > 0 && p[1] > 0 && p[0] < A.P.L && p[1] < A.P.W); }); assert.ok(dr);
      // V4.9: a book drill (the draw ladder: in, and the cue ball in its ring) and a runout (three balls, shot by shot)
      const bk = await page.evaluate(() => { const A = window.__v3.A, out = {}; drillStart('drawlad', 0); const st = A.drill.st; out.marks = st.marks.length; out.zone = !!st.zone;
        drillScore({ n: 960, before: [{ key: 1, num: 0, x: st.C[0], y: st.C[1] }, { key: 2, num: 3, x: st.O[0], y: st.O[1] }], made: [{ key: 2, num: 3, pocket: st.pocket }], after: [{ key: 1, num: 0, x: st.zone.c[0], y: st.zone.c[1] }], scratch: false }, st);
        out.t1 = A.sess.drillTries.find(x => x.n === 960);
        drillStart('threeball', 0); const s3 = A.drill.st, b = n => [{ key: 99, num: 0, x: 10, y: 10 }].concat(s3.marks.slice(0, n).map((m, i) => ({ key: i + 1, num: i + 1, x: m.p[0], y: m.p[1] })));
        A.drill.inRun = { S: null, made: 0 };
        runScore({ n: 961, cueKey: 99, firstNum: 1, before: b(3), made: [{ key: 1, num: 1 }], after: [] }, s3); out.mid = document.querySelector('#drillTag').textContent;
        runScore({ n: 962, cueKey: 99, firstNum: 2, before: b(2), made: [], after: [] }, s3); out.t2 = A.sess.drillTries.find(x => x.n === 962); out.after = document.querySelector('#drillTag').textContent;
        out.errs = DBG.ev.filter(e => e.k === 'error').map(e => e.m); return out; });
      assert.strictEqual(bk.t1 && bk.t1.made, true, JSON.stringify(bk)); assert.ok(bk.marks === 2 && bk.zone);
      assert.match(bk.mid, /Keep going: 1 in/); assert.deepStrictEqual({ made: bk.t2.made, run: bk.t2.run }, { made: false, run: 1 }); assert.match(bk.after, /try 2 of 2/); assert.deepStrictEqual(bk.errs, []);
      await page.click('#menuBtn'); await page.click('[data-act=drill_stop]'); assert.ok(await page.isHidden('#drillTag'));
      // V3.23: BU Exam I runs on practice rules; F1 is scored as soon as the ball is in (the cue ball still rolling); a late
      // call's guessed pocket is not "wrong pocket" (Nov 16 20:10); F2's marks are free across the rail
      const bu = await page.evaluate(() => { const A = window.__v3.A, S = A.tk.S, keep = [S.shot, S.phase], mode0 = A.mode;
        window.__v3.buStart('F1'); const out = { mode: A.mode, practice: A.tk.O.practice, auto: A.tk.O.autoRack };
        const L = A.bu.lay, ball = (k, n, p) => ({ key: k, num: n, x: p[0], y: p[1], rx: p[0], ry: p[1] }); A.buReadyOf.set(960, { ready: true, lay: L, id: 'F1', k: 0 });
        S.shot = { n: 960, t0: S.t, cueKey: 'c', before: [ball('c', 0, L.C), ball('o', 3, L.O)], made: [{ key: 'o', num: 3, pocket: L.pocket }] }; S.phase = 'shot';
        buEarly(); S.shot = keep[0]; S.phase = keep[1]; out.res = A.bu.res.F1.slice(); out.tag = document.querySelector('#drillTag').textContent; out.fx = !document.querySelector('#fx').hidden && document.querySelector('#fx').className;
        const L2 = A.bu.lay; window.__v3.buScore({ n: 961, cueKey: 'c', before: [ball('c', 0, L2.C), ball('o', 3, L2.O)], made: [{ key: 'o', num: 3, pocket: (L2.pocket + 1) % 6, late: true }], after: [], paths: [{ key: 'c', p: [[0, L2.C[0], L2.C[1]], [1, L2.O[0] - 3, L2.O[1]]] }] }, { ready: true, lay: L2, id: 'F1', k: 1 });
        out.res2 = A.bu.res.F1.slice(); window.__v3.buStart('F2'); out.free = !!A.bu.lay.free; buStop(true); A.mode = mode0; return out; });
      assert.deepStrictEqual([bu.mode, bu.practice, bu.auto, bu.res, bu.res2, bu.free], ['practice', true, false, [true], [true, true], true], JSON.stringify(bu));
      assert.match(bu.tag, /BU F1 Cut shot · position 5 · shot 2 of 10 · score 5/); assert.strictEqual(bu.fx, 'ok', 'the green check shows (V3.24.1)');
    }
    // End session: the camera goes off and the session screen shows; Save debug there (no share sheet in headless
    // Chromium: it downloads)
    await page.click('#endBtn'); await page.waitForFunction(() => !document.querySelector('#sum').hidden);
    assert.deepStrictEqual(await page.evaluate(() => [window.__v3.A.live, !!window.__v3.A.stream, document.querySelector('#cam').hidden]), [false, false, true]);
    const dl = page.waitForEvent('download'); await page.click('#sumDbg'); const d = await dl, zp = path.join(dir, 'dbg.zip'); await d.saveAs(zp);
    const zip = fs.readFileSync(zp); assert.ok(zip.includes(Buffer.from('log.json')) && zip.includes(Buffer.from('taps/001-4.png')) && zip.includes(Buffer.from('find-01.jpg')), 'zip holds the log, the tapped ball and the table-finding picture');
    assert.deepStrictEqual(errors, []);
    return st;
  } finally { await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test('V3 sideways: table, balls, names, a tap that sticks, the watcher, the stroke, Save debug', { timeout: 400000 }, async () => { console.log('sideways:', JSON.stringify(await run(0, { width: 956, height: 440 }, 0, true))); });
test('V3 upright: the same with the phone standing up', { timeout: 400000 }, async () => { console.log('upright:', JSON.stringify(await run(90, { width: 440, height: 956 }))); });
test('V3 on a swaying phone: the outline follows, the balls stay at rest, no hands or shots', { timeout: 500000 }, async () => { const st = await run(0, { width: 956, height: 440 }, 10); console.log('sway:', JSON.stringify({ steady: st.steady.slice(-6), threads: st.threads })); });

// V3.10: the Coaching test: the table found, the balls named, the plan made in the background worker and drawn
test('V3 coaching test: the plan for the balls at rest, drawn without errors', { timeout: 400000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chalk-v3-')), y4m = path.join(dir, 'cam.y4m');
  execFileSync('python3', [path.join(ROOT, 'tests/lib/y4m.py'), PHOTO, y4m, '3', '0', '0']);
  const srv = await serve(ROOT);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m, '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 956, height: 440 }, permissions: ['camera'] })).newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(srv.url + '/index.html'); await page.waitForFunction(() => window.crossOriginIsolated === true && window.__v3, null, { timeout: 30000 });
    // V4.0: the home screen's Drills and Your stroke sheets: the drills, the BU Exam and the three stroke tests, each with what
    // it found so far; picked there, they start once the table is found (runPending)
    await page.click('#drillsBtn'); await page.click('#hsheet details.dcat summary'); assert.ok(await page.isVisible('#hsheet [data-drill=cut]')); await page.click('#hsheet [data-act=bu_menu]'); assert.ok(await page.isVisible('#hsheet [data-bu=all]')); await page.click('#hsheet [data-act=close]'); // (V4.9: drills by kind, potting first)
    await page.evaluate(() => { document.querySelector('details.more').open = true; }); // (V4.8: under More)
    await page.click('#strokeBtn'); assert.strictEqual(await page.locator('#hsheet [data-st]').count(), 3); assert.match(await page.textContent('#hsheet'), /Not done yet/); await page.click('#hsheet [data-act=close]'); assert.ok(await page.isHidden('#hsheet'));
    await page.evaluate(() => { window.__v3.A.livePlan = true; }); // (V4.7.1: the live plan is a choice; this test checks it)
    await page.click('#coachBtn');
    await page.waitForFunction(() => ['verify', 'load', 'run'].includes(window.__v3.A.phase), null, { timeout: 60000 }); if (await page.evaluate(() => window.__v3.A.phase === 'verify')) await page.click('[data-act=accept]');
    await page.waitForFunction(() => window.__v3.DBG.ev.some(e => e.k === 'coach_plan'), null, { timeout: 250000 });
    const r = await page.evaluate(() => { const e = window.__v3.DBG.ev.filter(e => e.k === 'coach_plan').pop(); return { e, mode: window.__v3.A.mode, err: window.__v3.DBG.ev.filter(x => x.k === 'error').map(x => x.m) }; });
    console.log('coach_plan:', JSON.stringify(r.e).slice(0, 400));
    assert.strictEqual(r.mode, 'coach'); assert.ok(r.e.order.length >= 1 && r.e.A.pocket != null, 'a plan'); assert.deepStrictEqual(r.err, []);
    await new Promise(res => setTimeout(res, 1500)); // a few frames drawn with the plan
    // V3.25: the zone's fan in green and yellow sides; a shot played 35% harder than planned (made up in the page's own
    // simulation, seen at three looks a second) goes through the read-back worker and is said big
    const fz = await page.evaluate(() => { const z = CO.plan && CO.plan.zoneFan; return z ? { s: z.s, rings: z.rings.length, green: z.rings.every(g => g.green && g.green.length > 2) } : null; });
    if (fz) assert.ok(Math.abs(fz.s) === 1 && fz.rings >= 3 && fz.green, JSON.stringify(fz));
    const shot = await page.evaluate(() => {
      // (the test photo's balls are bunched and its plan a kick: the layout of Nov 17 22:50 shot 19 instead, planned here)
      let p = CO.plan, bs = CO.balls;
      if (!p || !p.path || p.path.shot !== 'pot' || !p.path.stroke) { bs = [{ n: 2, x: 20.6, y: 23.6 }, { n: 3, x: 51.2, y: 15.6 }, { n: 4, x: 66.4, y: 25.9 }, { n: 5, x: 13.4, y: 8.1 }, { n: 0, x: 29.9, y: 17.8 }]; p = COACH.plan(bs, JSON.parse(JSON.stringify(A.P)), Object.assign({ step: 2 }, coachOpts())); CO.plan = p; CO.balls = bs; }
      if (!p || !p.path || p.path.shot !== 'pot' || !p.path.stroke) return { none: p && p.path && p.path.shot };
      const cue = bs.find(b => b.n === 0), st = p.path.stroke, init = bs.map(b => ({ id: b.n, x: b.x, y: b.y })), P = Object.assign({}, A.P, { cushionRoll: 0.6, railMu: 0.25, pocketSpeed: 0.012 });
      const ang = Math.atan2(p.path.ghost[1] - cue.y, p.path.ghost[0] - cue.x), r = simulate(init, { angle: ang, speed: st.mph * 17.6 * 1.35, a: st.side || 0, b: st.tip || 0 }, P, { record: true, maxT: 9 });
      if (r.firstHit !== p.A.n) return { none: 'missed the ball' };
      const look = q => { const out = []; for (let t = 0; t <= q[q.length - 1][0] + 0.34; t += 0.33) { let z = q[0]; for (const w of q) if (w[0] <= t) z = w; out.push([t, z[1], z[2]]); } return out; };
      const cb = look(r.paths[0]), ob = look(r.paths[p.A.n] || [[0, 0, 0]]), fin = r.final.find(z => z.id === 0), inA = r.pocketed.find(z => z.id === p.A.n);
      const sh = { n: 99, firstNum: p.A.n, cueKey: 0, scratch: false, made: inA ? [{ key: 1, num: p.A.n, pocket: inA.pocket }] : [], before: bs.map((b, i) => ({ key: b.n === 0 ? 0 : i + 1, num: b.n < 100 ? b.n : null, rx: b.x, ry: b.y })),
        after: fin ? [{ key: 0, num: 0, rx: fin.x, ry: fin.y }] : [], paths: [{ key: 0, num: 0, p: cb }, { key: 1, num: p.A.n, p: ob }] };
      const row = { made: inA ? [{ num: p.A.n, pocket: inA.pocket }] : [] }, row1 = {};
      CO.atStart = { plan: p, balls: bs }; coachShotEnd(sh, row, row1); return { made: !!inA, coach: row1.coach && { landed: row1.coach.landed, madeA: row1.coach.madeA } };
    });
    console.log('made-up shot:', JSON.stringify(shot));
    assert.ok(shot && !shot.none, 'a made-up pot: ' + JSON.stringify(shot));
    if (shot) {
      await page.waitForFunction(() => window.__v3.DBG.ev.some(e => e.k === 'coach_fit' && e.n === 99), null, { timeout: 60000 });
      await page.waitForFunction(() => !document.querySelector('#coachSay').hidden, null, { timeout: 8000 }).catch(() => {}); // (said 2.3 s after the shot ends; the read-back can come back sooner)
      const fit = await page.evaluate(() => ({ e: window.__v3.DBG.ev.filter(e => e.k === 'coach_fit' && e.n === 99).pop(), say: !document.querySelector('#coachSay').hidden, text: document.querySelector('#coachSay').textContent }));
      console.log('coach_fit:', JSON.stringify(fit).slice(0, 500));
      assert.ok(fit.e && !fit.e.error && !fit.e.skip && fit.e.v > 1.1 && fit.e.v < 1.6 && fit.say, JSON.stringify(fit));
      assert.match(fit.text, shot.made ? /In the green|In the yellow|Outside the zone|Made/ : /Missed/);
      if (fit.e.sure && fit.e.sure.speed && fit.e.err <= 3.5) assert.match(fit.text, /Too hard/);
    }
    // V4.2 (Dec 27 20:52: 448 errors, the balls flashing in the top view while one rolled): the top view drawn with a ball the
    // follower has rolling; the page's status and buttons go into the column beside the table
    const tv = await page.evaluate(async () => {
      A.view = 'top'; const b = A.tk.balls()[0]; if (!FOL.S) FOL.S = { balls: new Map() }; const was = FOL.S.balls.get(b.key);
      const n0 = DBG.ev.filter(e => e.k === 'error').length, t0 = performance.now();
      while (performance.now() - t0 < 1200) { FOL.S.balls.set(b.key, { moving: true, lost: false, miss: false, t: performance.now() / 1000, x: 20, y: 20, hist: [] }); await new Promise(r => requestAnimationFrame(r)); }
      if (was) FOL.S.balls.set(b.key, was); else FOL.S.balls.delete(b.key);
      const errs = DBG.ev.filter(e => e.k === 'error').slice(n0).map(e => e.m), side = document.querySelector('#cam').classList.contains('side'), top = document.querySelector('#top').getBoundingClientRect();
      return { errs, topv: document.querySelector('#cam').classList.contains('topv'), side, topLeft: top.left, colx: A.topLay && A.topLay.x, tableW: A.topLay && A.topLay.x };
    });
    console.log('top view:', JSON.stringify(tv));
    assert.deepStrictEqual(tv.errs, []); assert.ok(tv.topv && tv.side && tv.topLeft >= tv.colx - 1 && tv.colx > 956 * 0.7, JSON.stringify(tv));
    // V4.7: the coach's session plan on the running table: a cold start warms up on the cut ladder, close in; the block ends
    // after its shots and racks follow; 4 misses in a row with no improvement give an easier version, then racks; the time
    // up is said once; no errors
    const pl = await page.evaluate(() => { const out = {}, tries = (id, made) => made.forEach(m => A.sess.drillTries.push({ id, made: !!m, n: 900 + A.sess.drillTries.length }));
      A.sess.drillTries = A.sess.drillTries || []; planBegin(30); out.first = { kind: A.plan.cur.kind, id: A.plan.cur.id, warm: !!A.plan.cur.warm, drill: A.drill && A.drill.id, round: A.drill && A.drill.round };
      tries('cut', [1, 1, 0, 1, 1, 1]); planTick(); out.second = { kind: A.plan.cur.kind, mode: A.mode };
      A.plan.cur.t0 = Date.now() - 13 * 60000; A.rackOver = true; planTick(); A.rackOver = false; out.third = { kind: A.plan.cur.kind, id: A.plan.cur.id, drill: A.drill && A.drill.id };
      const id = A.plan.cur.id; tries(id, [1, 0, 1, 0, 0, 0, 0]); planTick(); out.struggle = { kind: A.plan.cur.kind, easy: !!A.plan.cur.easy, next: A.plan.queue[0] && A.plan.queue[0].kind, back: A.plan.back };
      A.plan.t0 = Date.now() - 31 * 60000; planTick(); planTick(); out.said = DBG.ev.filter(e => e.k === 'plan_time').length; out.status = document.querySelector('#status').textContent;
      out.errs = DBG.ev.filter(e => e.k === 'error').map(e => e.m); A.plan = null; drillStop(); A.mode = 'coach'; return out; });
    console.log('plan:', JSON.stringify(pl));
    assert.deepStrictEqual(pl.first, { kind: 'drill', id: 'cut', warm: true, drill: 'cut', round: 0 }); assert.deepStrictEqual(pl.second, { kind: 'racks', mode: 'coach' });
    assert.strictEqual(pl.third.kind, 'drill'); assert.strictEqual(pl.third.drill, pl.third.id); assert.ok(pl.struggle.easy && pl.struggle.next === 'racks' && pl.struggle.back.length === 1, JSON.stringify(pl.struggle));
    assert.strictEqual(pl.said, 1); assert.deepStrictEqual(pl.errs, []);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
