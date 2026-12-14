// Following the balls between the ball finder's looks (V3.26, owner Dec 14: "if we're doing this tracker for the white ball
// because it's hit hard, the object ball would conceivably also have the same sort of speed limitation ... do the same thing
// for all the balls, or for a ball that it recognizes as moved"). On the processor Safari lets the finder look at the table
// about three times a second, and a ball struck hard covers 3 to 6 feet between looks. The watcher already takes every
// camera frame (20 to 30 a second) as a small picture of the table, 320 px across, where a ball is a disc 3 to 4 px in
// radius on the cloth. Each ball the finder has found is followed there from frame to frame: at rest its disc is found
// again where it was (a few hundred pixels); once it moves, where it should be by now from its speed, in a window that
// grows with that speed. The finder stays the authority on which ball is which and where it rests; the follower fills the
// frames between its looks.
// What a ball looks like is taken from the same small pictures while it rests (its pixels that are not cloth: their mean
// colour), so what is followed and what was learned come through the same camera, scaling and compression. A pixel's weight
// is how far it is from the cloth's colour, times how near it is to the ball's colour (not to nothing: a blurred ball's
// colour runs into the cloth). The place in the window whose disc carries the most weight, less a little for being far
// from where the ball should be, is the ball; its centre the weighted middle there. Not found (a hand or the cue over it,
// in a pocket, blurred past finding) for a few frames: carried on at its speed, then dropped until the finder sees it again.
// Pure functions on RGBA pixel arrays; tested in tests/follow.test.js on frames from the owner's shot clips.
const FOLLOW = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // the cloth's colour: the median of the table's pixels (mask: 1 where the cloth is), every third one
  function clothOf(img, mask) {
    const d = img.data, n = img.width * img.height, rs = [], gs = [], bs = [];
    for (let i = 0; i < n; i += 3) { if (mask && !mask[i]) continue; const o = i * 4; rs.push(d[o]); gs.push(d[o + 1]); bs.push(d[o + 2]); }
    const med = a => { a.sort((p, q) => p - q); return a.length ? a[a.length >> 1] : 0; };
    return [med(rs), med(gs), med(bs)];
  }
  // how far from the cloth, 0 (cloth) to 1 (clearly something else): 40 RGB units is cloth with shading, 110 a ball
  const off = (r, g, b, c) => clamp((Math.hypot(r - c[0], g - c[1], b - c[2]) - 40) / 70, 0, 1);
  // a ball's colour from its disc while it rests: the mean of its pixels that are clearly not cloth
  function model(img, x, y, r, cloth) {
    const d = img.data, W = img.width, H = img.height; let n = 0, sr = 0, sg = 0, sb = 0;
    for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++) for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H || (xx - x) ** 2 + (yy - y) ** 2 > r * r) continue; const o = (yy * W + xx) * 4;
      if (off(d[o], d[o + 1], d[o + 2], cloth) < 0.5) continue; n++; sr += d[o]; sg += d[o + 1]; sb += d[o + 2];
    }
    return n >= 3 ? [sr / n, sg / n, sb / n] : null;
  }
  // the follower's state: the cloth's colour, the balls being followed (key -> ball)
  function create(cloth) { return { cloth, balls: new Map() }; }
  // a ball to follow (from a finder look): where it is in the small picture (px), its radius there, its number if known
  function add(S, key, num, x, y, r, t, img) {
    const b = { key, num, x, y, vx: 0, vy: 0, r, t, rest: [x, y], moving: false, miss: 0, lost: false, model: img ? model(img, x, y, r * 0.9, S.cloth) : null, hist: [{ t, x, y, s: 1 }], restT: t };
    S.balls.set(key, b); return b;
  }
  // a finder look puts a ball back where it saw it (its number and place are the finder's; the speed is kept when the two
  // agree, so a ball rolling on is not stopped)
  function anchor(S, key, num, x, y, t, img) {
    const b = S.balls.get(key); if (!b) return null; b.num = num; const d = Math.hypot(x - b.x, y - b.y);
    if (b.lost || d > 2.5 * b.r) { b.vx = b.vy = 0; b.lost = false; } b.x = x; b.y = y; b.miss = 0;
    if (!b.moving && img && (!b.model || d > 0.5 * b.r)) { const m = model(img, x, y, b.r * 0.9, S.cloth); if (m) b.model = m; b.rest = [x, y]; }
    return b;
  }
  const segDist = (x, y, a, c) => { const dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy, u = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0; return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy); };
  const x0of = q => q.x0 + q.cx, y0of = q => q.y0 + q.cy;
  // the best place for ball b in a window of radius R round (px, py): the disc carrying the most weight, less a little for
  // being far from where it should be (o.flat: not that), never on a resting ball's disc, o.away: not within that of b's
  // own spot. Returns the place in the window's own pixels with the window's summed weights, or null
  function search(S, b, img, px, py, R, o) {
    const d = img.data, W = img.width, H = img.height, cl = S.cloth;
    const x0 = Math.max(0, Math.round(px - R)), x1 = Math.min(W - 1, Math.round(px + R)), y0 = Math.max(0, Math.round(py - R)), y1 = Math.min(H - 1, Math.round(py + R));
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    const ww = x1 - x0 + 1, hh = y1 - y0 + 1, I = new Float32Array((ww + 1) * (hh + 1)), m = b.model;
    for (let yy = 0; yy < hh; yy++) { let row = 0;
      for (let xx = 0; xx < ww; xx++) { const q = ((y0 + yy) * W + x0 + xx) * 4, r = d[q], g = d[q + 1], bl = d[q + 2]; let w = off(r, g, bl, cl);
        if (w > 0 && m) { const e = Math.hypot(r - m[0], g - m[1], bl - m[2]); w *= 0.3 + 0.7 * Math.exp(-(e * e) / (2 * 55 * 55)); }
        if (o.mask && !o.mask[(y0 + yy) * W + x0 + xx]) w *= 0.25; // (off the cloth: a ball is never there)
        row += w; I[(yy + 1) * (ww + 1) + xx + 1] = I[yy * (ww + 1) + xx + 1] + row; } }
    // (a ball is a small disc with cloth round it: the disc's mean weight less part of the ring round it, out to a little
    // over twice its radius, so a hand or an arm, wide and not round, does not pass for a ball)
    const k = Math.max(1, Math.round(b.r * 0.8)), k2 = Math.max(k + 2, Math.round(b.r * 2.2)), area = (2 * k + 1) ** 2;
    const sum = (cx, cy, h) => { const a0 = Math.max(0, cx - h), a1 = Math.min(ww - 1, cx + h), c0 = Math.max(0, cy - h), c1 = Math.min(hh - 1, cy + h);
      return [I[(c1 + 1) * (ww + 1) + a1 + 1] - I[c0 * (ww + 1) + a1 + 1] - I[(c1 + 1) * (ww + 1) + a0] + I[c0 * (ww + 1) + a0], (a1 - a0 + 1) * (c1 - c0 + 1)]; };
    const box = (cx, cy) => { const [si, ni] = sum(cx, cy, k), [so, no] = sum(cx, cy, k2); return si - area * 0.6 * Math.max(0, so - si) / Math.max(1, no - ni); };
    // (other balls' discs: a resting ball's is not this one)
    const others = []; for (const q of S.balls.values()) if (q !== b && !q.lost && !q.moving && Math.abs(q.x - px) < R + 2 * q.r && Math.abs(q.y - py) < R + 2 * q.r) others.push(q);
    let best = null;
    for (let cy = 0; cy < hh; cy++) for (let cx = 0; cx < ww; cx++) {
      const X = x0 + cx, Y = y0 + cy, dp = Math.hypot(X - px, Y - py); if (o.away && dp < o.away) continue;
      let s = box(cx, cy) / area; const raw = s; if (!o.flat) s -= 0.15 * dp / R;
      if (o.dir && o.from) { const vx = X - o.from[0], vy = Y - o.from[1], l = Math.hypot(vx, vy); if (l > b.r && (vx * o.dir[0] + vy * o.dir[1]) / l < Math.cos(Math.PI / 4)) s -= 0.2; }
      for (const q of others) if (Math.hypot(X - q.x, Y - q.y) < 1.1 * q.r) s -= 0.25;
      if (!best || s > best.s) best = { s, raw, cx, cy };
    }
    return best ? Object.assign(best, { I, ww, hh, x0, y0, k }) : null;
  }
  // one frame: every ball found again. img: the small picture; t: its time (s); mask: the cloth (optional, 1 per pixel)
  function frame(S, img, t, opts) {
    opts = opts || {}; const out = [];
    // (the moving balls first, so a resting one knows where they went this frame; each keeps where it was before)
    const order = [...S.balls.values()].filter(b => !b.lost).sort((a, c) => (c.moving ? 1 : 0) - (a.moving ? 1 : 0));
    for (const b of order) { b.prev = [b.x, b.y]; }
    for (const b of order) {
      const dt = clamp(t - b.t, 0.005, 0.5), sp = Math.hypot(b.vx, b.vy);
      // a resting ball other than the cue ball starts only when a moving ball reaches it (its way since the last frame
      // passing within two radii and a half): not found at rest otherwise, it is covered (an arm, the cue), and stays put
      // (Nov 17 22:50 shot 19: the 9 under the player's arm was carried off along it)
      const hitNow = b.num === 0 || [...S.balls.values()].some(o => o !== b && o.moving && !o.lost && segDist(b.x, b.y, o.prev || [o.x, o.y], [o.x, o.y]) < 2.5 * Math.max(b.r, o.r));
      const px = b.x + b.vx * dt, py = b.y + b.vy * dt, young = b.moving && b.movedT != null && t - b.movedT < 0.25;
      // the window: a ball's width round where it should be, more the faster it goes (more again just after it set off:
      // the first frame's move can be half a frame's, the strike falling between frames)
      const R = Math.round(clamp(2.2 * b.r + (young ? 1.3 : 0.8) * sp * dt + (b.moving ? 0 : 0.6 * b.r), 2.2 * b.r, opts.maxWin || 64));
      let best = search(S, b, img, px, py, R, opts);
      // a ball at rest not where it was: struck, it can be 30 px on by the next frame. Looked for all round, wide, away
      // from its spot (an empty spot is cloth), not on another ball's disc
      let launched = false;
      if (!b.moving && !hitNow && best && Math.hypot(x0of(best) - b.rest[0], y0of(best) - b.rest[1]) > 0.8 * b.r) best = null; // (covered: not moved)
      if (!b.moving && !hitNow && !best) { b.miss = 0; b.t = t; b.covered = (b.covered || 0) + 1; continue; }
      if (!b.moving && hitNow && (!best || best.raw < (opts.minScore || 0.32))) { const w = search(S, b, img, b.rest[0], b.rest[1], opts.maxWin || 64, Object.assign({}, opts, { away: 1.5 * b.r, flat: true }));
        if (w && w.raw >= (opts.minScore || 0.32) + 0.08) { best = w; launched = true; } }
      if (!b.moving && !hitNow && (!best || best.raw < (opts.minScore || 0.32))) { b.t = t; b.covered = (b.covered || 0) + 1; continue; }
      // a moving ball not where it should be: struck hard it runs on faster than its first frames said (the strike falls
      // between frames) and blurs into a streak (Nov 17 22:50 shot 24: 20 to 40 px a frame at 15 frames a second). Looked
      // for again ahead, out to twice and a half its last move (more after each frame missed), along its way (more than 45
      // degrees off it counts against), a blurred disc allowed a lower weight
      if (b.moving && (!best || best.raw < (opts.minScore || 0.32))) {
        const step = Math.max(sp * dt, 2 * b.r), Rw = Math.round(clamp(1.25 * step * (1 + b.miss) + 2 * b.r, 3 * b.r, opts.maxWide || 96)), u = sp > 1e-6 ? [b.vx / sp, b.vy / sp] : null;
        const w = search(S, b, img, b.x + (u ? u[0] * Rw * 0.6 : 0), b.y + (u ? u[1] * Rw * 0.6 : 0), Rw, Object.assign({}, opts, { flat: true, dir: u, from: [b.x, b.y] }));
        if (w && w.raw >= 0.8 * (opts.minScore || 0.32)) best = w;
      }
      if (!best || best.raw < (b.moving ? 0.8 : 1) * (opts.minScore || 0.32)) { b.miss++; b.x = px; b.y = py; b.vx *= 0.85; b.vy *= 0.85; b.t = t; if (b.miss > (opts.maxMiss || 6)) { b.lost = true; out.push({ key: b.key, lost: true }); } continue; }
      const { I, ww, hh, x0, y0, k } = best, raw = best.raw;
      // the centre: the weighted middle of the disc found
      let sw = 0, sx = 0, sy = 0; for (let yy = Math.max(0, best.cy - k - 1); yy <= Math.min(hh - 1, best.cy + k + 1); yy++) for (let xx = Math.max(0, best.cx - k - 1); xx <= Math.min(ww - 1, best.cx + k + 1); xx++) {
        const w = I[(yy + 1) * (ww + 1) + xx + 1] - I[yy * (ww + 1) + xx + 1] - I[(yy + 1) * (ww + 1) + xx] + I[yy * (ww + 1) + xx]; sw += w; sx += w * (x0 + xx); sy += w * (y0 + yy); }
      const nx = sw > 0 ? sx / sw : x0 + best.cx, ny = sw > 0 ? sy / sw : y0 + best.cy; b.covered = 0;
      const vx = (nx - b.x) / dt, vy = (ny - b.y) / dt, keep = b.miss || launched || young ? 0 : 0.35;
      b.vx = keep * b.vx + (1 - keep) * vx; b.vy = keep * b.vy + (1 - keep) * vy; b.x = nx; b.y = ny; b.t = t; b.miss = 0;
      // (moving once a ball's radius from where it rested; at rest again after a quarter second barely moving)
      const fromRest = Math.hypot(nx - b.rest[0], ny - b.rest[1]);
      if (!b.moving && (launched || fromRest > 1.2 * b.r)) { b.moving = true; b.movedT = t; }
      if (b.moving) { if (Math.hypot(b.vx, b.vy) * 0.25 < 0.4 * b.r) { if (b.slowT == null) b.slowT = t; else if (t - b.slowT > 0.25) { b.moving = false; b.rest = [nx, ny]; b.vx = b.vy = 0; b.slowT = null; } } else b.slowT = null; }
      else { b.vx *= 0.5; b.vy *= 0.5; } // (a ball at rest jitters a pixel: no speed from that)
      b.hist.push({ t, x: nx, y: ny, s: +raw.toFixed(2) }); if (b.hist.length > 600) b.hist.splice(0, b.hist.length - 600);
      out.push({ key: b.key, x: nx, y: ny, s: raw, moving: b.moving });
    }
    return out;
  }
  return { create, add, anchor, frame, search, clothOf, model };
})();
if (typeof module !== 'undefined') module.exports = FOLLOW;
