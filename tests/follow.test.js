// Following the balls between looks (src/v3/follow.js, V3.26): made-up frames (a ball at rest, struck hard and blurred, a
// ball hit by it, an arm over a resting ball), then two of the owner's real shot clips in the browser, against the finder's
// own looks during them
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const FOLLOW = require('../src/v3/follow.js'), ROOT = path.join(__dirname, '..');
const W = 320, H = 96, CLOTH = [40, 150, 215], R = 3.4;
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// a frame: the cloth with a little noise, then discs (a ball blurred along its move: the disc drawn along the segment)
function frame(items) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const n = (rnd() - 0.5) * 16; d[i * 4] = CLOTH[0] + n; d[i * 4 + 1] = CLOTH[1] + n; d[i * 4 + 2] = CLOTH[2] + n; d[i * 4 + 3] = 255; }
  for (const it of items) {
    const [ax, ay] = it.from || [it.x, it.y], bx = it.x, by = it.y, steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let cov = 0; for (let s = 0; s <= steps; s++) { const cx = ax + (bx - ax) * s / steps, cy = ay + (by - ay) * s / steps; if (it.blob ? Math.abs(x - cx) < it.blob[0] && Math.abs(y - cy) < it.blob[1] : Math.hypot(x - cx, y - cy) <= (it.r || R)) cov++; }
      if (!cov) continue; const a = Math.min(1, cov / ((steps + 1) * (it.from ? 0.35 : 1))), o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) d[o + c] = d[o + c] * (1 - a) + it.col[c] * a;
    }
  }
  return { width: W, height: H, data: d };
}
const WHITE = [235, 235, 230], RED = [200, 30, 35], SKIN = [225, 180, 160];

test('a ball at rest stays where it is; struck hard and blurred it is followed', () => {
  const S = FOLLOW.create(CLOTH); let x = 60, y = 50; const f0 = frame([{ x, y, col: WHITE }]);
  FOLLOW.add(S, 1, 0, x, y, R, 0, f0);
  for (let i = 1; i <= 8; i++) FOLLOW.frame(S, frame([{ x, y, col: WHITE }]), i / 15);
  const b = S.balls.get(1); assert.ok(!b.moving && Math.hypot(b.x - x, b.y - y) < 0.8, JSON.stringify([b.x, b.y, b.moving]));
  // struck: 14 px into the first frame (the strike between frames), then 28 px a frame slowing, blurred over the last 35%
  // of each move (the exposure: the streak's middle is where the frame has the ball, a little behind it)
  let t = 8 / 15, vx = 28, mid = x;
  for (let i = 0; i < 12; i++) { const mv = i === 0 ? 14 : vx; x += mv; vx *= 0.93; t += 1 / 15; mid = x - 0.175 * mv; FOLLOW.frame(S, frame([{ from: [x - 0.35 * mv, y], x, y, col: WHITE }]), t); }
  assert.ok(b.moving && !b.lost, 'followed: ' + JSON.stringify({ moving: b.moving, lost: b.lost }));
  const last = b.hist[b.hist.length - 1]; assert.ok(Math.abs(last.x - mid) < 2 && Math.abs(last.y - y) < 1.5, 'where it is: ' + last.x.toFixed(1) + ' against ' + mid.toFixed(1));
});

test('the ball it hits sets off and is followed; a resting ball under an arm does not move', () => {
  const S = FOLLOW.create(CLOTH), red = [150, 50], other = [100, 20]; let x = 80, y = 50;
  const still = (cx, extra) => [{ x: cx, y, col: WHITE }, { x: red[0], y: red[1], col: RED, r: R }, { x: other[0], y: other[1], col: RED }].concat(extra || []);
  const f0 = frame(still(x)); FOLLOW.add(S, 0, 0, x, y, R, 0, f0); FOLLOW.add(S, 3, 3, red[0], red[1], R, 0, f0); FOLLOW.add(S, 7, 7, other[0], other[1], R, 0, f0);
  // an arm (wide, skin) across the other red ball for six frames
  for (let i = 1; i <= 6; i++) FOLLOW.frame(S, frame(still(x, [{ x: other[0] - 10 + 4 * i, y: other[1], blob: [18, 6], col: SKIN }])), i / 15);
  const o = S.balls.get(7); assert.ok(!o.moving && Math.hypot(o.x - other[0], o.y - other[1]) < 1.5, 'the covered ball stays put: ' + JSON.stringify([o.x, o.y, o.moving]));
  // the cue ball rolls into the red one (12 px a frame), stops dead at the hit, the red one goes on at 12 px a frame
  let t = 6 / 15, rx = red[0];
  for (let i = 0; i < 14; i++) {
    t += 1 / 15; const px = x, pr = rx;
    if (x + 12 < red[0] - 2 * R) x += 12; else { if (x < red[0] - 2 * R) x = red[0] - 2 * R; else rx += 12; }
    const blur = (a, b) => a + 0.65 * (b - a); // (the exposure: the last 35% of the move)
    FOLLOW.frame(S, frame([{ from: [blur(px, x), y], x, y, col: WHITE }, { from: [blur(pr, rx), red[1]], x: rx, y: red[1], col: RED }, { x: other[0], y: other[1], col: RED }]), t);
  }
  const c = S.balls.get(0), r = S.balls.get(3);
  assert.ok(r.moving || r.movedT != null, 'the red ball set off'); assert.ok(r.movedT >= c.movedT, 'after the cue ball');
  assert.ok(Math.abs(r.x - (rx - 0.175 * 12)) < 2.5, 'followed: ' + r.x.toFixed(1) + ' against ' + (rx - 2.1));
  assert.ok(Math.abs(c.x - (red[0] - 2 * R)) < 2.5, 'the cue ball where it stopped: ' + c.x.toFixed(1));
  assert.ok(!S.balls.get(7).moving, 'the other ball never moved');
});

// the owner's clips, decoded in the browser as the app gets its frames (a canvas), against the finder's looks
test('Nov 17 22:50 shots 24 (struck hard, three balls) and 19 (an arm over the 9): followed within an inch of the finder', { timeout: 300000 }, async () => {
  const { chromium } = require('playwright'), { serve } = require('./lib/serve.js'), srv = await serve(ROOT), browser = await chromium.launch();
  try {
    const page = await browser.newPage(); await page.goto(srv.url + '/tests/fixtures/v3/follow/nov17-shot24/index.json'); await page.addScriptTag({ path: path.join(ROOT, 'src/v3/follow.js') });
    for (const [name, moved, still] of [['nov17-shot24', [0, 8, 6], []], ['nov17-shot19', [0, 2], [9, 6, 3, 4, 5, 7, 8]]]) {
      const r = await page.evaluate(async name => {
        const base = '/tests/fixtures/v3/follow/' + name + '/', fx = await (await fetch(base + 'index.json')).json(), [W, H] = fx.size, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true });
        const toMask = rows => { const m = new Uint8Array(W * H); for (const [y, a, b] of rows) for (let x = a; x <= b; x++) m[y * W + x] = 1; return m; }, mask = toMask(fx.mask), inner = toMask(fx.inner);
        const frames = []; for (const [f, ms] of fx.frames) { const bm = await createImageBitmap(await (await fetch(base + f)).blob()); cx.drawImage(bm, 0, 0); frames.push({ t: ms / 1000, img: cx.getImageData(0, 0, W, H) }); }
        const S = FOLLOW.create(FOLLOW.clothOf(frames[0].img, inner)); for (const b of fx.balls) FOLLOW.add(S, b.key, b.num, b.x, b.y, b.r, frames[0].t, frames[0].img);
        for (const f of frames) FOLLOW.frame(S, f.img, f.t, { mask });
        const at = (b, t) => { const h = b.hist; if (t < h[0].t || t > h[h.length - 1].t) return null; const j = h.findIndex(q => q.t >= t), a = h[Math.max(0, j - 1)], c = h[j], u = (t - a.t) / Math.max(1e-6, c.t - a.t); return [a.x + u * (c.x - a.x), a.y + u * (c.y - a.y)]; };
        const errs = []; for (const l of fx.looks) for (const b of S.balls.values()) { if (b.movedT == null || l.t / 1000 < b.movedT) continue; const m = l.balls.find(q => q.num === b.num); const p = m && at(b, l.t / 1000); if (p) errs.push(+(Math.hypot(p[0] - m.x, p[1] - m.y) * fx.inchesPerPx).toFixed(2)); }
        return { moved: [...S.balls.values()].filter(b => b.movedT != null).map(b => b.num), errs };
      }, name);
      const e = r.errs.slice().sort((a, b) => a - b), med = e[e.length >> 1];
      console.log(name, JSON.stringify(r));
      for (const n of moved) assert.ok(r.moved.includes(n), name + ': the ' + n + ' followed moving: ' + r.moved);
      for (const n of still) assert.ok(!r.moved.includes(n), name + ': the ' + n + ' never moved: ' + r.moved);
      assert.ok(e.length >= 4 && med < 1.2 && e[Math.floor(0.9 * (e.length - 1))] < 3, name + ': within an inch of the finder\'s looks (median ' + med + ', ' + e.join(' ') + ')');
    }
  } finally { await browser.close(); srv.close(); }
});
