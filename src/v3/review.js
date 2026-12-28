// Session review (V3.2, owner Nov 2: "bigger chunks", something to see in play): after a session, and for the last one from
// the home screen, every shot as a top-down drawing of the table with each ball's path, its before and after pictures
// and its clip; the session and each rack in numbers; and every session kept on the phone so progress shows over time.
// The numbers (stats, racks) are plain functions, tested in tests/review.test.js; the screens use the app's globals.
const REVIEW = (() => {
  const HIST = 'chalkline-v3-history';
  // balls in on a shot: object balls (an unknown ball counts; the cue ball is a scratch, not a ball in)
  const objIn = s => s.made.filter(m => m.num !== 0 && !(m.num != null && m.num === s.cue)).length;
  const scored = s => objIn(s) > 0 && !s.scratch;
  // a shot that was not one (V3.7: the cue ball pushed with the cue) stays in the list but counts nowhere
  const real = shots => shots.filter(s => !s.notShot);
  // runs: shots in a row in one rack that put a ball in without a scratch (the break counts when it does)
  function runs(shots) { let best = 0, cur = 0, rack = null; for (const s of shots) { if (s.rack !== rack) { cur = 0; rack = s.rack; } cur = scored(s) ? cur + 1 : 0; best = Math.max(best, cur); } return best; }
  function stats(shots) {
    shots = real(shots); const play = shots.filter(s => !s.break);
    return { shots: shots.length, ballsIn: shots.reduce((a, s) => a + objIn(s), 0), potted: play.filter(s => objIn(s) > 0).length, tries: play.length,
      potRate: play.length ? play.filter(s => objIn(s) > 0).length / play.length : null, scratches: shots.filter(s => s.scratch).length, bestRun: runs(shots),
      misses: play.filter(s => objIn(s) === 0 && !s.scratch).length };
  }
  function racks(shots) {
    const by = new Map(); for (const s of real(shots)) { const r = s.rack || 1; if (!by.has(r)) by.set(r, []); by.get(r).push(s); }
    return [...by.entries()].map(([rack, ss]) => Object.assign({ rack }, stats(ss)));
  }
  const pct = x => x == null ? '–' : Math.round(100 * x) + '%';
  // ---- the table drawing (table inches; y flipped so the near rail is at the bottom, as the camera sees it from the side)
  // (balls drawn a fifth larger than life, so their numbers read on a phone)
  // tries: several shots set up the same way, drawn on one table (each try's cue ball end marked with its number; a ball's
  // path solid when it went in, dashed when it did not)
  // V4.8 (owner, Dec 28 19:10: "the next time I look at a shot, there's a bunch of lines on the table that don't make sense
  // until I hit watch the shot"): the tracker's paths carry its misreads (a ball lost near a pocket read off the table, a
  // jump to another ball, the wobble of a ball on a cushion). A path for the drawing keeps the points on the cloth, drops a
  // point that jumps away and back, and is simplified to its shape (Douglas-Peucker, 0.7 in).
  function clean(pts, P) {
    const L = P.L, W = P.W, on = q => q[0] > -0.5 && q[0] < L + 0.5 && q[1] > -0.5 && q[1] < W + 0.5, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let a = pts.filter(on); if (a.length < 3) return a;
    const b = [a[0]]; for (let k = 1; k < a.length - 1; k++) { const p0 = b[b.length - 1], p1 = a[k], p2 = a[k + 1]; if (d(p0, p1) > 6 && d(p1, p2) > 6 && d(p0, p2) < 0.6 * d(p0, p1)) continue; b.push(p1); } b.push(a[a.length - 1]);
    const dp = (q, eps) => { if (q.length < 3) return q; const A0 = q[0], B0 = q[q.length - 1], ab = d(A0, B0) || 1e-9; let mi = 0, mx = -1;
      for (let k = 1; k < q.length - 1; k++) { const p = q[k], dd = Math.abs((B0[0] - A0[0]) * (A0[1] - p[1]) - (A0[0] - p[0]) * (B0[1] - A0[1])) / ab; if (dd > mx) { mx = dd; mi = k; } }
      return mx > eps ? dp(q.slice(0, mi + 1), eps).slice(0, -1).concat(dp(q.slice(mi), eps)) : [A0, B0]; };
    return dp(b, 0.7);
  }
  // the drawing of a shot from above. view 'you' (the default): every ball where it was, the cue ball's way, the ball it hit
  // and the balls that went in, cleaned; where the cue ball stopped. view 'coach': the same table with the coach's shot only
  // (the cue ball's way in gold, the ghost ball, the object ball to its pocket, where the cue ball would stop). Tries of one
  // shot: all on one drawing, each try's cue ball numbered.
  function diagram(s, ft, tries, view) {
    const T = tries || [s]; view = view || 'you';
    const P = makeP(ft || 7), L = P.L, W = P.W, R = P.R * 1.2, Y = y => (W - y).toFixed(2), X = x => x.toFixed(2), col = n => n == null ? '#9aa7ae' : BALLCOL[n % 10] || '#9aa7ae';
    const o = [`<svg viewBox="-5 -5 ${L + 10} ${W + 10}" class="tbl" role="img" aria-label="${tries ? 'Shots ' + T.map(x => x.n).join(', ') : 'Shot ' + s.n} from above">`,
      `<rect x="-5" y="-5" width="${L + 10}" height="${W + 10}" rx="3" fill="#3b2a1d"/><rect x="0" y="0" width="${L}" height="${W}" fill="#1c6fa8"/>`];
    for (let i = 1; i < 8; i++) if (i !== 4) o.push(`<circle cx="${X(L * i / 8)}" cy="-2.5" r=".45" fill="#e9e2d0"/><circle cx="${X(L * i / 8)}" cy="${W + 2.5}" r=".45" fill="#e9e2d0"/>`);
    for (let i = 1; i < 4; i++) o.push(`<circle cx="-2.5" cy="${X(W * i / 4)}" r=".45" fill="#e9e2d0"/><circle cx="${L + 2.5}" cy="${X(W * i / 4)}" r=".45" fill="#e9e2d0"/>`);
    const cv = !tries && s.coach && s.coach.rv, coachV = (view === 'coach' || view === 'coachbare') && cv;
    const inPk = coachV ? new Set(s.coach.plan && s.coach.plan.A != null ? [s.coach.plan.A] : []) : new Set([].concat(...T.map(x => x.made)).map(m => m.pocket).filter(p => p != null));
    P.pockets.forEach((p, i) => o.push(`<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.r}" fill="#05080a" ${inPk.has(i) ? `stroke="${coachV ? '#ffd27a' : '#ffb84d'}" stroke-width=".6"` : ''}/>`));
    const ball = (num, x, y, faint) => `<g opacity="${faint ? .35 : 1}"><circle cx="${X(x)}" cy="${Y(y)}" r="${R}" fill="${col(num)}" stroke="${num === 9 ? '#f4f1e8' : '#000'}" stroke-width="${num === 9 ? .4 : .15}"/>` +
      (num ? `<circle cx="${X(x)}" cy="${Y(y)}" r=".8" fill="#f4f1e8"/><text x="${X(x)}" y="${(W - y + .45).toFixed(2)}" font-size="1.25" font-weight="700" text-anchor="middle" fill="#111">${num}</text>` : '') + '</g>';
    const line = (pts, stroke, w, extra) => `<polyline points="${pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"${extra || ''}/>`;
    if (coachV) {
      // the coach's way: the balls as they were (the coach's own list), its cue ball path, the object ball to the pocket
      const bs = cv.balls || (s.before || []);
      const way = (cv.pre || []).concat(cv.pts || []); if (way.length > 1) o.push(line(way, '#ffd27a', .5, ' opacity=".95"'));
      const A = bs.find(b => b[0] === s.coach.An), pk = s.coach.plan && s.coach.plan.A != null ? P.pockets[s.coach.plan.A] : null;
      if (A && pk && s.coach.shot === 'pot') o.push(line([[A[1], A[2]], [pk.x, pk.y]], '#ffd27a', .3, ' stroke-dasharray="1 .8" opacity=".8"'));
      if (cv.ghost) o.push(`<circle cx="${X(cv.ghost[0])}" cy="${Y(cv.ghost[1])}" r="${P.R}" fill="none" stroke="#ffd27a" stroke-width=".25" stroke-dasharray=".5 .5"/>`);
      if (view === 'coach') for (const b of bs) o.push(ball(b[0], b[1], b[2]));
      if (cv.end) o.push(`<circle cx="${X(cv.end[0])}" cy="${Y(cv.end[1])}" r="${P.R * 1.6}" fill="none" stroke="#ffd27a" stroke-width=".35"/>`);
      o.push('</svg>'); return o.join('');
    }
    if (!tries) {
      // your shot: the balls where they were; only the cue ball, the ball it hit and the balls that went in have a line
      const madeN = new Set(s.made.map(m => m.num)), keep = p => p.num === 0 || (p.num != null && (madeN.has(p.num) || p.num === s.first || (s.coach && p.num === s.coach.An)));
      const lines = [], ends = [];
      for (const p of s.paths || []) { if (!keep(p)) continue; let pts = clean(p.p, P); const m = s.made.find(q => q.num === p.num);
        if (m && m.pocket != null) { const pk = P.pockets[m.pocket]; pts = pts.concat([[pk.x, pk.y]]); }
        if (pts.length < 2) continue; lines.push(line(pts, p.num === 0 ? '#ffffff' : col(p.num), p.num === 0 ? .55 : .45, ' opacity=".95"')); if (!m) ends.push([p.num, pts[pts.length - 1]]); }
      o.push(...lines);
      for (const b of s.before || []) o.push(ball(b[0], b[1], b[2], ends.some(e => e[0] === b[0]) || madeN.has(b[0])));
      for (const [num, e] of ends) o.push(num === 0 ? `<circle cx="${X(e[0])}" cy="${Y(e[1])}" r="${R}" fill="none" stroke="#ffffff" stroke-width=".4"/>` : ball(num, e[0], e[1]));
      o.push('</svg>'); return o.join('');
    }
    // tries of one shot
    const madeN = new Set(s.made.map(m => m.num)), moved = new Set((s.paths || []).map(p => p.num));
    for (const b of s.before || []) if (!moved.has(b[0]) && !madeN.has(b[0])) o.push(ball(b[0], b[1], b[2]));
    T.forEach((sh, k) => { for (const p of sh.paths || []) {
      const m = sh.made.find(q => q.num === p.num); let pts = clean(p.p, P);
      if (m && m.pocket != null) { const pk = P.pockets[m.pocket]; pts = pts.concat([[pk.x, pk.y]]); }
      if (pts.length < 2 || p.num == null) continue;
      if (k === 0) o.push(ball(p.num, pts[0][0], pts[0][1], true));
      o.push(line(pts, p.num === 0 ? '#ffffff' : col(p.num), p.num === 0 ? .55 : .45, ` opacity="${p.num === 0 ? .6 : .9}"` + (p.num !== 0 && !m ? ' stroke-dasharray="1 1"' : '')));
      const e = pts[pts.length - 1];
      if (p.num === 0 && !m) o.push(`<circle cx="${X(e[0])}" cy="${Y(e[1])}" r="${R * .8}" fill="#f4f1e8" opacity=".85"/><text x="${X(e[0])}" y="${(W - e[1] + .45).toFixed(2)}" font-size="1.25" font-weight="700" text-anchor="middle" fill="#111">${k + 1}</text>`);
    } });
    o.push('</svg>'); return o.join('');
  }
  // ---- what a session keeps for its review (on each shot, from the tracker's shot)
  const r1 = v => Math.round(v * 10) / 10;
  function shotDetail(sh) {
    return { before: (sh.before || []).filter(b => b.state !== 'moving' || b.num === 0).map(b => [b.num, r1(b.rx != null ? b.rx : b.x), r1(b.ry != null ? b.ry : b.y)]),
      paths: (sh.paths || []).map(p => ({ num: p.num, p: thin(p.p.map(q => [r1(q[1]), r1(q[2])])) })) };
  }
  // drop points closer than half an inch to the last kept one (a path stays its shape, a resting ball adds nothing)
  function thin(pts) { const o = []; for (const q of pts) { const e = o[o.length - 1]; if (!e || Math.hypot(q[0] - e[0], q[1] - e[1]) >= 0.5) o.push(q); } const z = pts[pts.length - 1]; if (z && o[o.length - 1] !== z) o.push(z); return o; }
  // ---- every session's numbers, kept on the phone
  // the drill tries whose shot still counts
  const drillTries = sess => { const no = new Set((sess.shots || []).filter(s => s.notShot).map(s => s.n)); return (sess.drillTries || []).filter(t => !no.has(t.n)); };
  function history() { try { return JSON.parse(localStorage.getItem(HIST) || '[]'); } catch (e) { return []; } }
  function remember(sess, mins) {
    if (!sess || !sess.shots || !sess.shots.length) return;
    const h = history().filter(x => x.t0 !== sess.t0), st = stats(sess.shots), bs = byShot(sess.shots, sess.ft);
    h.push({ t0: sess.t0, ft: sess.ft, mode: sess.mode || 'play', game: sess.game || null, mins, racks: racks(sess.shots).length, shots: st.shots, ballsIn: st.ballsIn, potted: st.potted, tries: st.tries, scratches: st.scratches, bestRun: st.bestRun, cuts: bs.cuts, drills: typeof DRILL !== 'undefined' ? DRILL.summary(drillTries(sess)).map(d => ({ id: d.id, name: d.name, tries: d.tries, made: d.made, best: d.best })) : [] });
    try { localStorage.setItem(HIST, JSON.stringify(h.slice(-300))); } catch (e) { }
  }
  // shots set up again: a shot whose cue ball starts within R in of the one before's, with every other ball within R in of
  // one of its balls (and as many): the same shot tried again (Nov 1, 20:06: shots 2 to 4). Names play no part (they can be
  // wrong as the cue strikes); balls rolling as the shot started are left out.
  function repeats(shots, R = 4) {
    const cueOf = s => (s.before || []).find(b => b[0] === 0), objs = s => (s.before || []).filter(b => b[0] !== 0), d = (p, q) => Math.hypot(p[1] - q[1], p[2] - q[2]);
    const same = (a, b) => { const ca = cueOf(a), cb = cueOf(b); if (!ca || !cb || d(ca, cb) > R) return false; const oa = objs(a), ob = objs(b);
      return oa.length > 0 && oa.length === ob.length && oa.every(p => ob.some(q => d(p, q) <= R)) && ob.every(p => oa.some(q => d(p, q) <= R)); };
    const out = []; let cur = null;
    for (const s of real(shots)) { if (cur && same(cur[0], s)) cur.push(s); else { if (cur && cur.length > 1) out.push(cur); cur = [s]; } }
    if (cur && cur.length > 1) out.push(cur); return out;
  }
  // ---- the shot itself (V3.5, owner Nov 2: in practice balls go to one pocket, then another; how the cuts and the pockets
  // go matters more than the same spot again): which ball was played, into which pocket, how thin a cut, how long.
  // From where the balls rested and the paths: the ball hit first (or the one that went in); the pocket it went into, or,
  // missed, the one it was sent toward (its own path, or the line of centres where the cue ball, going the way it set
  // off, meets it); the cut between the aim at the contact point and the line to the pocket. A cut over 75 degrees, or no
  // pocket within 20 degrees of the ball's way, is left unread (a bank, a kick, or the tracking was not good enough).
  const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), angD = (a, b) => Math.abs(((a - b) * 180 / Math.PI + 540) % 360 - 180);
  function aim(s, ft) {
    const P = makeP(ft || 7), R = P.R, before = s.before || [], paths = s.paths || [], cueP = paths.find(p => p.num === 0), cue = before.find(b => b[0] === 0);
    if (!cue || !cueP) return null;
    const C = [cue[1], cue[2]], c1 = cueP.p.find(q => hyp(q, C) >= 3); if (!c1) return null;
    const d0 = Math.atan2(c1[1] - C[1], c1[0] - C[0]), ux = Math.cos(d0), uy = Math.sin(d0), cand = [];
    const add = num => { if (num != null && num !== 0 && !cand.includes(num) && before.some(b => b[0] === num)) cand.push(num); };
    add(s.first); for (const m of s.made) add(m.num); for (const p of paths) add(p.num);
    for (const num of cand) {
      const b = before.find(x => x[0] === num), O = [b[1], b[2]], path = paths.find(p => p.num === num), m = s.made.find(q => q.num === num);
      // (a cue ball hit hard has turned off the object ball by the first look, so the way it set off is only roughly
      // toward the contact: a pass up to 3 in wider is let through, the contact then taken as the closest point)
      const fx = C[0] - O[0], fy = C[1] - O[1], bq = fx * ux + fy * uy, disc = bq * bq - (fx * fx + fy * fy - 4 * R * R), tc = -bq, miss = Math.sqrt(Math.max(0, fx * fx + fy * fy - bq * bq));
      let Cc = null; if (tc > 0 && disc >= 0) { const t = -bq - Math.sqrt(disc); Cc = [C[0] + t * ux, C[1] + t * uy]; } else if (tc > 0 && miss <= 2 * R + 3) Cc = [C[0] + tc * ux, C[1] + tc * uy];
      const far = path && path.p.find(q => hyp(q, O) >= 3), dir = far ? Math.atan2(far[1] - O[1], far[0] - O[0]) : Cc ? Math.atan2(O[1] - Cc[1], O[0] - Cc[0]) : null;
      // only a ball that went in, and where it went (owner, Nov 2: a miss may have been a thin cut, a bank, anything;
      // the open pocket is not what was being practised: a drill says it)
      const pk = m && m.pocket != null ? m.pocket : null;
      if (pk == null) continue;
      const Pk = [P.pockets[pk].x, P.pockets[pk].y], L = hyp(Pk, O), u = [(Pk[0] - O[0]) / L, (Pk[1] - O[1]) / L], G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]];
      const cut = angD(Math.atan2(u[1], u[0]), Math.atan2(G[1] - C[1], G[0] - C[0])); if (cut >= 90) continue;
      return { obj: num, pocket: pk, made: !!m && !s.scratch, cut: Math.round(cut), toObj: Math.round(hyp(C, O)), toPocket: Math.round(L), C, O, G, Pk };
    }
    return null;
  }
  const CUTS = [[0, 10, 'Straight in (under 10°)'], [10, 25, 'Small cut (10 to 25°)'], [25, 40, 'Medium cut (25 to 40°)'], [40, 60, 'Thin cut (40 to 60°)'], [60, 90, 'Very thin (60° and more)']];
  const LENS = [[0, 24, 'Short (under 2 ft to the pocket)'], [24, 48, 'Middle (2 to 4 ft)'], [48, 999, 'Long (over 4 ft)']];
  // the session's shots read, by pocket, by cut and by length: [label, made, tries] rows
  function byShot(shots, ft) {
    shots = real(shots); const P = makeP(ft || 7), rd = shots.filter(s => !s.break).map(s => aim(s, ft)).filter(a => a), row = (l, xs) => [l, xs.filter(a => a.made).length, xs.length];
    return { read: rd.length, of: shots.filter(s => !s.break).length,
      cuts: CUTS.map(([a, b, l]) => row(l, rd.filter(x => x.cut >= a && x.cut < b))).filter(r => r[2]),
      lens: LENS.map(([a, b, l]) => row(l, rd.filter(x => x.toPocket >= a && x.toPocket < b))).filter(r => r[2]) };
  }
  // the stroke in words (from the side only; else what is known)
  function strokeWords(st) {
    if (!st || st.none) return null; if (!st.side) return 'Stroke: the cue was not seen from the side on this shot.';
    const w = []; if (st.strokes != null) w.push(st.strokes + ' practice stroke' + (st.strokes !== 1 ? 's' : ''));
    if (st.back != null) w.push('backswing ' + Math.round(st.back) + ' in'); if (st.pause != null) w.push('pause ' + st.pause.toFixed(1) + ' s'); if (st.follow != null) w.push('follow-through ' + Math.round(st.follow) + ' in');
    return w.length ? 'Stroke: ' + w.join(' · ') : null;
  }
  // the session's strokes from the side, on average
  function strokeAvg(shots) {
    const ss = real(shots).map(s => s.stroke).filter(st => st && st.side), avg = k => { const v = ss.map(x => x[k]).filter(x => x != null); return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null; };
    return { n: ss.length, strokes: avg('strokes'), back: avg('back'), pause: avg('pause'), follow: avg('follow') };
  }
  return { objIn, stats, racks, runs, diagram, clean, shotDetail, thin, history, remember, pct, strokeWords, strokeAvg, repeats, scored, aim, byShot, real, drillTries };
})();

// ---------- the review screens ----------
const RV = { sess: null, i: 0, urls: [], play: null, live: false };
function dateWords(t) { const d = new Date(t); return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
function renderReview(sess, live) {
  RV.sess = sess; RV.live = live; if (live) try { profSave(sess); } catch (e) { }
  const sh = sess.shots || [], st = REVIEW.stats(sh), rk = REVIEW.racks(sh);
  const prac = sess.mode === 'practice' || sess.mode === 'coach'; RV.reps = REVIEW.repeats(sh);
  $('#sumTitle').textContent = sess.mode === 'practice' ? (live ? 'Practice over' : 'Last practice') : live ? 'Session over' : 'Last session';
  $('#sumSub').textContent = (live ? '' : dateWords(sess.t0) + ' · ') + (sess.mins ? sess.mins + ' min · ' : '') + (sess.ft || 7) + ' ft table' + (sess.mode === 'practice' ? ' · practice' : sess.mode === 'coach' ? ' · with the coach' : ' · ' + rk.length + ' rack' + (rk.length !== 1 ? 's' : '')) + (sess.version ? ' · ' + sess.version : '');
  // (in practice a run means little: the tries of a shot set up again instead)
  $('#sumStats').innerHTML = [[st.shots, 'shots'], [st.ballsIn, 'balls in'], [REVIEW.pct(st.potRate), 'shots that made a ball'], prac ? [RV.reps.reduce((a, g) => a + g.length, 0), 'tries of a shot set up again'] : [st.bestRun, 'best run'], [st.misses, 'misses'], [st.scratches, 'scratches']]
    .map(([n, l]) => '<div><b>' + n + '</b><span>' + l + '</span></div>').join('');
  try { $('#sumHero').innerHTML = heroHtml(sess, st); if (live) countUp($('#sumStats')); } catch (e) { $('#sumHero').innerHTML = ''; }
  $('#sumRacks').innerHTML = rk.map(r => '<div class="rrow"><b>Rack ' + r.rack + '</b><span>' + r.shots + ' shot' + (r.shots !== 1 ? 's' : '') + ' · ' + r.ballsIn + ' in · ' + r.misses + ' missed' + (r.scratches ? ' · ' + r.scratches + ' scratch' + (r.scratches > 1 ? 'es' : '') : '') + (r.bestRun > 1 ? ' · run of ' + r.bestRun : '') + '</span></div>').join('');
  $('#sumRackCard').hidden = prac || rk.length < 2;
  const sa = REVIEW.strokeAvg(sh), f1 = v => v == null ? '–' : (Math.round(v * 10) / 10).toString();
  $('#sumStrokeCard').hidden = !sa.n;
  if (sa.n) $('#sumStroke').innerHTML = '<div class="stats">' + [[f1(sa.strokes), 'practice strokes'], [sa.back == null ? '–' : Math.round(sa.back) + '″', 'backswing'], [sa.pause == null ? '–' : sa.pause.toFixed(1) + ' s', 'pause'], [sa.follow == null ? '–' : Math.round(sa.follow) + '″', 'follow-through']].map(([n, l]) => '<div><b>' + n + '</b><span>' + l + '</span></div>').join('') + '</div><div class="lbl" style="margin-top:6px">Average of ' + sa.n + ' shot' + (sa.n !== 1 ? 's' : '') + ' where the cue was seen from the side.</div>';
  // the balls made, by cut and length (what went in, and where: a miss says nothing of what was meant)
  const bs = REVIEW.byShot(sh, sess.ft), mx = Math.max(1, ...bs.cuts.concat(bs.lens).map(r => r[1]));
  const rows = rr => rr.map(([l, mk]) => '<div class="brow"><span>' + l + '</span><b>' + mk + '</b><i><u style="width:' + Math.round(100 * mk / mx) + '%"></u></i></div>').join('');
  $('#sumShotsCard').hidden = bs.read < 3;
  if (bs.read >= 3) $('#sumShots').innerHTML = '<h3>By cut</h3>' + rows(bs.cuts) + '<h3>By length to the pocket</h3>' + rows(bs.lens) + '<div class="lbl" style="margin-top:6px">' + bs.read + ' balls made, read from where the balls were. For your make rate on a kind of shot, use a drill (Menu → Drills): it knows what each shot is for.</div>';
  // the drills: tries and makes at each level, and the level reached
  const ds = typeof DRILL !== 'undefined' ? DRILL.summary(REVIEW.drillTries(sess)) : [];
  $('#sumDrillCard').hidden = !ds.length;
  if (ds.length) $('#sumDrills').innerHTML = ds.map(d => '<h3>' + d.name + ' · made ' + d.made + ' of ' + d.tries + ''+ '</h3>' +
    d.levels.map(([l, mk, n]) => '<div class="brow"><span>' + l + '</span><b>' + mk + ' of ' + n + '</b><i><u style="width:' + Math.round(100 * mk / n) + '%"></u></i></div>').join('')).join('');
  // the same shot set up again: one line per set of tries, opening them on one drawing
  $('#sumRepeatCard').hidden = !RV.reps.length;
  $('#sumRepeats').innerHTML = RV.reps.map((g, i) => { const mk = g.filter(REVIEW.scored).length; return '<button class="srow sbtn" data-g="' + i + '"><b>' + g[0].n + '–' + g[g.length - 1].n + '</b><span>' + g.length + ' tries · ' + (mk ? 'made ' + mk + ' (' + g.map((x, k) => REVIEW.scored(x) ? k + 1 : null).filter(x => x).map(k => k + (k === 1 ? 'st' : k === 2 ? 'nd' : k === 3 ? 'rd' : 'th')).join(', ') + ')' : 'not made') + '</span><i>›</i></button>'; }).join('');
  for (const b of $('#sumRepeats').querySelectorAll('.sbtn')) b.onclick = () => openGroup(+b.dataset.g);
  // (setting up a drill: kept in the debug file, not listed)
  const cr = sess.mode === 'coach' && sh.some(x => x.coach && x.coach.rv), hb = cr ? coachHabit(sh) : null, nLook = cr ? sh.filter(x => { const m = coachMark(x); return m && m.k === 'look'; }).length : 0;
  // V4.8: the coach's part of the screen leads with what he is working on and how tonight went on it; a focus done or a new
  // one picked is said here first
  const fw = cr ? (() => { try { return focusWords(sess); } catch (e) { return null; } })() : null, fev = fw && fw.ev && fw.ev.sid === (sess.sid || sess.t0) ? fw.ev : null;
  const fname = k => FOCUS[k] ? FOCUS[k].name.toLowerCase() : k;
  const fhtml = fw ? '<div class="card glass coachHero" style="margin-bottom:8px">' + (fev && fev.done ? '<div class="badge">Done: ' + fname(fev.done) + ', from ' + oneIn(fev.from) + ' to ' + oneIn(fev.to) + '</div>' : '') + (fev && fev.parked ? '<div class="lbl">' + FOCUS[fev.parked].name + ' did not move in six sessions; the coach sets it aside for now and tries another.</div>' : '') +
    '<b>' + (fev && fev.picked ? 'New: ' : '') + fw.head + '</b><div class="lbl">' + fw.line + '</div>' + (fw.cue ? '<div class="lbl" style="font-style:italic;color:#eafcff">“' + fw.cue + '”</div>' : '') + '</div>' : '';
  const sameHb = hb && fw && fw.k && (hb.k === fw.k || (hb.k === 'over' && fw.k === 'thin') || (hb.k === 'under' && fw.k === 'thick'));
  $('#sumList').innerHTML = fhtml + (cr ? '<div class="card glass" style="margin-bottom:8px">' + (sameHb ? '<b>Tonight\'s worst examples of it</b><div class="row">' + hb.ex.map(i => '<button class="btn" data-ex="' + i + '">Shot ' + sh[i].n + '</button>').join('') + '</div>' : hb ? '<b>Tonight\'s one thing</b><div class="lbl">' + hb.text + '</div><div class="row">' + hb.ex.map(i => '<button class="btn" data-ex="' + i + '">Shot ' + sh[i].n + '</button>').join('') + '</div>' : '<b>Tonight\'s one thing</b><div class="lbl">Nothing stood out twice. Good session.</div>') +
      '<div class="lbl" style="margin-top:6px">' + (nLook ? nLook + ' shot' + (nLook > 1 ? 's' : '') + ' worth a look (!). ' : 'No shots that need coaching. ') + '★ really good, ✓ fine. Tap any shot.</div>' + (() => { try { const pw = profWords(sess); return '<details style="margin-top:8px"><summary><b>Your game, all sessions</b></summary><div class="lbl">' + (pw.lines.length ? pw.lines.join('<br>') : 'Your profile builds as you play: a few more coached sessions and it shows your speed, your misses and your strokes.') + '</div><div class="lbl" style="opacity:.7">From ' + pw.sessions + ' coached session' + (pw.sessions === 1 ? '' : 's') + '.</div></details>'; } catch (e) { return ''; } })() + '</div>' : '') +
    (sh.length ? sh.map((s, i) => s.notShot === 'setup' ? '' : (() => { const m = cr ? coachMark(s) : null; return '<button class="srow sbtn' + (s.notShot ? ' nots' : '') + '" data-i="' + i + '"><b>' + s.n + '</b><span>' + (m ? '<em style="font-style:normal;color:' + (m.k === 'look' ? '#ffb84d' : m.k === 'star' ? '#ffd27a' : '#9fe0a8') + '">' + MARK_ICON[m.k] + '</em> ' : '') + shotWords(s) + '</span><i>›</i></button>'; })()).join('') : '<div class="lbl">No shots.</div>');
  for (const b of $('#sumList').querySelectorAll('[data-ex]')) b.onclick = () => openShot(+b.dataset.ex);
  for (const b of $('#sumList').querySelectorAll('.sbtn')) b.onclick = () => openShot(+b.dataset.i);
  $('#sumDbg').hidden = !live; $('#sumAgain').hidden = !live;
}
function picUrl(data) { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'image/jpeg' })); RV.urls.push(u); return u; }
function dropUrls() { clearTimeout(RV.play); RV.play = null; for (const u of RV.urls) URL.revokeObjectURL(u); RV.urls = []; }
async function openShot(i) {
  const sh = RV.sess.shots; if (i < 0 || i >= sh.length) return; RV.i = i; dropUrls(); const s = sh[i];
  $('#shotView').hidden = false;
  $('#svTitle').textContent = 'Shot ' + s.n + (s.rack ? ' · rack ' + s.rack : '');
  const am = REVIEW.aim(s, RV.sess.ft), ftIn = v => v < 12 ? v + ' in' : (Math.round(v / 6) / 2) + ' ft';
  const dw = s.drill && typeof DRILL !== 'undefined' ? ' · drill: ' + DRILL.byId(s.drill.id).name + ', ' + DRILL.byId(s.drill.id).word(s.drill.value) + (s.drill.made ? ', made' : ', missed') : '';
  $('#svWords').textContent = shotWords(s) + dw + (!s.drill && am ? ' · ' + (am.cut < 3 ? 'straight in' : 'a ' + am.cut + '° cut') + ' to the ' + makeP(RV.sess.ft || 7).pocketNames[am.pocket] + ', ' + ftIn(am.toPocket) + ' from the pocket' : ''); const sw = REVIEW.strokeWords(s.stroke); $('#svStroke').textContent = sw || ''; $('#svStroke').hidden = !sw;
  // V4.8: one drawing at a time, his shot or the coach's way, never both piled on one table
  const vs = $('#svView'), hasC = !!(s.coach && s.coach.rv && s.coach.stale == null); vs.innerHTML = ''; vs.hidden = !hasC;
  const draw = v => { coachWatch.tok = (coachWatch.tok || 0) + 1; RV.view = v; $('#svTable').innerHTML = s.paths || s.before ? REVIEW.diagram(s, RV.sess.ft, null, v) : '<div class="lbl">No drawing for this shot (sessions before V3.2 kept none).</div>'; for (const b of vs.children) b.className = b.dataset.v === v ? 'on' : ''; };
  if (hasC) for (const [v, l] of [['you', 'Your shot'], ['coach', 'The coach\'s way']]) { const b = document.createElement('button'); b.textContent = l; b.dataset.v = v; b.onclick = () => draw(v); vs.appendChild(b); }
  RV.draw = draw; draw('you');
  coachReview(s);
  // (Prev and Next step over drill setup moves, as the list does)
  const listed = j => sh[j] && sh[j].notShot !== 'setup', pv = (() => { for (let j = i - 1; j >= 0; j--) if (listed(j)) return j; return -1; })(), nx = (() => { for (let j = i + 1; j < sh.length; j++) if (listed(j)) return j; return -1; })();
  $('#svPrev').disabled = pv < 0; $('#svNext').disabled = nx < 0; $('#svPrev').onclick = () => openShot(pv); $('#svNext').onclick = () => openShot(nx);
  const nm = 'shot' + String(s.n).padStart(3, '0'), seg = $('#svSeg'); seg.innerHTML = ''; const media = $('#svMedia'); media.innerHTML = '';
  // the pictures and the clip: in memory for the session just played, else from the phone's store (the latest two sessions)
  const sid = RV.sess.sid, files = {};
  for (const k of ['before', 'after']) { const d = RV.live && A.pics.get(nm + '-' + k + '.jpg'); if (d) files[k] = d; }
  if (sid && STORE) { for (const f of await STORE.prefix(sid, nm + '-')) { const k = f.name.slice(nm.length + 1, -4); if (!files[k]) files[k] = f.data; } }
  if (RV.i !== i) return;
  const clip = sid && STORE ? (await STORE.prefix(sid, 'clips/' + nm + '/')).filter(f => /^clips\/shot\d+\/\d+\.jpg$/.test(f.name)) : [];
  const ixf = sid && STORE ? (await STORE.prefix(sid, 'clips/' + nm + '/index.json'))[0] : null;
  if (RV.i !== i) return;
  const tabs = [];
  if (clip.length) tabs.push(['Clip', () => playClip(media, clip, ixf)]);
  if (files.before) tabs.push(['Before', () => { media.innerHTML = '<img alt="Before the shot" src="' + picUrl(files.before) + '">'; }]);
  if (files.after) tabs.push(['After', () => { media.innerHTML = '<img alt="After the shot" src="' + picUrl(files.after) + '">'; }]);
  if (!tabs.length) { media.innerHTML = '<div class="lbl">No pictures kept for this shot (the phone keeps them for the latest two sessions).</div>'; return; }
  tabs.forEach(([l, f], k) => { const b = document.createElement('button'); b.textContent = l; b.onclick = () => { clearTimeout(RV.play); for (const x of seg.children) x.className = ''; b.className = 'on'; f(); }; seg.appendChild(b); if (k === 0) b.click(); });
}
// the clip as a flip book at the pace it was taken, over and over with a pause at the end
function playClip(media, clip, ixf) {
  const fr = clip.sort((a, b) => a.name < b.name ? -1 : 1); let times = null;
  try { const ix = JSON.parse(new TextDecoder().decode(ixf.data)); const m = new Map(ix.list.map(r => [r[0], r[1]])); times = fr.map(f => m.get(f.name.split('/').pop())); if (times.some(t => t == null)) times = null; } catch (e) { }
  const urls = fr.map(f => picUrl(f.data)), img = new Image(); img.alt = 'The shot'; media.innerHTML = ''; media.appendChild(img);
  let k = 0; const step = () => { img.src = urls[k]; const gap = k === urls.length - 1 ? 1200 : times ? Math.max(15, Math.min(200, times[k + 1] - times[k])) : 66; k = (k + 1) % urls.length; RV.play = setTimeout(step, gap); };
  step();
}
// a set of tries of the same shot: all on one drawing, then each try in a line (tap one to see it on its own)
function openGroup(gi) {
  const g = RV.reps[gi]; if (!g) return; dropUrls(); RV.i = -1; $('#shotView').hidden = false;
  const mk = g.filter(REVIEW.scored).length;
  $('#svTitle').textContent = 'The same shot, ' + g.length + ' tries';
  $('#svWords').textContent = 'Shots ' + g.map(x => x.n).join(', ') + ' · ' + (mk ? 'made ' + mk + ' of ' + g.length : 'not made yet') + '. Each try\'s cue ball ends at its number; a ball\'s path is solid where it went in, dashed where it did not.';
  $('#svStroke').hidden = true; $('#svSeg').innerHTML = '';
  $('#svTable').innerHTML = REVIEW.diagram(g[0], RV.sess.ft, g);
  $('#svMedia').innerHTML = g.map((x, k) => { const sw = REVIEW.strokeWords(x.stroke); return '<button class="srow sbtn" data-i="' + RV.sess.shots.indexOf(x) + '"><b>' + (k + 1) + '</b><span>' + (REVIEW.scored(x) ? 'Made · ' : 'Missed · ') + shotWords(x) + (sw && x.stroke.side ? '<br><span class="lbl">' + sw.replace(/^Stroke: /, '') + '</span>' : '') + '</span><i>›</i></button>'; }).join('');
  for (const b of $('#svMedia').querySelectorAll('.sbtn')) b.onclick = () => openShot(+b.dataset.i);
  $('#svPrev').disabled = gi === 0; $('#svNext').disabled = gi === RV.reps.length - 1;
  $('#svPrev').onclick = () => openGroup(gi - 1); $('#svNext').onclick = () => openGroup(gi + 1);
}
function closeShot() { dropUrls(); $('#shotView').hidden = true; }
$('#svPrev').onclick = () => openShot(RV.i - 1); $('#svNext').onclick = () => openShot(RV.i + 1); $('#svClose').onclick = () => closeShot();
// home: every session's numbers, newest first, with the share of shots that made a ball as bars
function renderHistory() {
  const h = REVIEW.history().slice().reverse(), card = $('#histCard'); card.hidden = !h.length; if (!h.length) return;
  const last = h.slice(0, 12).reverse(), bw = 100 / Math.max(6, last.length);
  $('#histChart').innerHTML = '<svg viewBox="0 0 100 34" preserveAspectRatio="none" class="hbars" aria-hidden="true">' + last.map((x, i) => { const r = x.tries ? x.potted / x.tries : 0, hh = Math.max(1, 30 * r); return '<rect x="' + (i * bw + bw * .15).toFixed(2) + '" y="' + (32 - hh).toFixed(2) + '" width="' + (bw * .7).toFixed(2) + '" height="' + hh.toFixed(2) + '" rx="1" fill="var(--accent)" opacity="' + (i === last.length - 1 ? 1 : .55) + '"/>'; }).join('') + '</svg>';
  // every session's cuts added up: which cuts go in, over time
  // every session's drills added up: tries, makes, the best level reached
  const tot = {}; for (const x of h) for (const d of x.drills || []) { const o = tot[d.id] = tot[d.id] || { name: d.name, tries: 0, made: 0, best: -1 }; o.tries += d.tries; o.made += d.made; o.best = Math.max(o.best, d.best); }
  const tl = Object.keys(tot); $('#histCuts').hidden = !tl.length;
  if (tl.length) $('#histCuts').innerHTML = '<h3>Your drills, all sessions</h3>' + tl.map(k => { const o = tot[k], D = typeof DRILL !== 'undefined' && DRILL.byId(k); return '<div class="brow"><span>' + o.name + (D && o.best >= 0 ? ' · best ' + D.word(D.levels[o.best]) : '') + '</span><b>' + o.made + ' of ' + o.tries + '</b><i><u style="width:' + Math.round(100 * o.made / o.tries) + '%"></u></i></div>'; }).join('');
  $('#histList').innerHTML = h.slice(0, 8).map(x => '<div class="rrow"><b>' + dateWords(x.t0) + (x.mode === 'practice' ? ' · practice' : x.mode === 'coach' ? ' · coaching test' : x.game === 8 ? ' · 8-ball' : '') + '</b><span>' + x.shots + ' shots · ' + x.ballsIn + ' in · ' + REVIEW.pct(x.tries ? x.potted / x.tries : null) + ' made a ball · best run ' + x.bestRun + '</span></div>').join('');
}
renderHistory();
function focusCard() { try { const fw = focusWords(); $('#focusHead').textContent = fw.head; $('#focusLine').textContent = fw.line; const fc = $('#focusCue'); fc.hidden = !fw.cue; fc.textContent = fw.cue ? '“' + fw.cue + '”' : ''; } catch (e) { } }

// The coach's review of a shot (V4.3; V4.4, owner Dec 27 22:32 to 23:10). For a coached shot: the plan (gold on the drawing)
// with its why and its rating (how hard the pot, how hard the position), what the player did (the coach's shot or another,
// from coach_diverge), and how it went. "Watch the coach's shot" plays the plan out on the drawing, from the same
// simulation the coach planned with. "Set it up" gives the balls' places in diamonds to shoot it again: the next Coach me
// session knows the layout and keeps that try with this shot. The answers are kept for the review of the debug file; they
// do not move the coach's plans (owner, Dec 27 22:32: the coach does not lean toward the player's choices).
function coachReview(s) {
  const el = $('#svCoach'), c = s.coach; if (!c || !c.rv) { el.hidden = true; el.innerHTML = ''; return; }
  if (c.stale != null) { el.innerHTML = '<h3>The coach</h3><div class="lbl">The ' + c.stale + ' went in on the shot before, but the app only saw that after this shot, so the coach planned this one with the ' + c.stale + ' still on the table. This shot is not judged.</div>'; el.hidden = false; return; }
  const ft = RV.sess.ft || 7, P = makeP(ft), pn = i => i != null && P.pocketNames[i] ? P.pocketNames[i] : 'a pocket', esc = t => String(t || '').replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  const rv = c.rv, what = { pot: 'Pot the ', bank: 'Bank the ', kick: 'Kick at the ', kick2: 'Kick at the ', safety: 'Safety on the ' }[c.shot] || 'Shoot the ';
  const plan = what + c.An + (c.shot !== 'safety' && c.plan && c.plan.A != null ? ' in the ' + pn(c.plan.A) : '') + (rv.words ? ' · ' + rv.words : '');
  const lvl = (v, a, b) => v == null ? null : v >= a ? 'easy' : v >= b ? 'medium' : 'hard';
  const pot = lvl(rv.make, 0.85, 0.6), pos = rv.B != null ? lvl(rv.next, 0.7, 0.4) : null;
  const rating = pot ? (pot[0].toUpperCase() + pot.slice(1)) + ' pot' + (pos ? ', ' + pos + ' position' : '') + (rv.missOpp != null && c.shot !== 'pot' ? (rv.missOpp < 0.3 ? '; a miss leaves little' : rv.missOpp > 0.6 ? '; a miss sells out' : '') : '') : '';
  // what the player did, against the plan
  const alt = c.otherPocket != null && rv.alts ? rv.alts.find(a => a.pocket === c.otherPocket && a.kind === 'pot') : null, top = rv.alts && rv.alts[0];
  const poorAll = c.tried === 'other' && rv.B != null && rv.next != null && rv.next < 0.45, cmp = poorAll ? 'The coach found no easy position on this one either: its own plan leaves a hard shot on the ' + rv.B + '.' : alt && top && top.value > 0 ? (alt.value >= 0.9 * top.value ? 'The coach rates your shot about as good as its own.' : alt.value >= 0.7 * top.value ? 'The coach rates your shot a little below its own.' : 'The coach rates your shot clearly below its own.') : '';
  const did = c.tried === 'plan' ? 'You played the coach\'s shot' : c.tried === 'other' ? 'You played another shot' + (c.otherPocket != null ? ' (the ' + pn(c.otherPocket) + ')' : '') : '';
  const again = c.retryOf ? 'Set up again from shot ' + c.retryOf.n + ' of an earlier session. ' : '';
  const you = c.madeA ? 'Made the ' + c.An + ' in the ' + pn(c.pocketA) : 'The ' + c.An + ' missed';
  const tw = c.compare && c.madeA ? touchWord(c.compare.travel) : null;
  const how = !c.madeA ? (c.tried === 'plan' ? (c.fit && c.fit.cut === 'overcut' ? 'Hit it a little fuller next time.' : c.fit && c.fit.cut === 'undercut' ? 'Hit it a little thinner next time.' : 'The pot was missed; the plan stands.') : '')
    : c.landed === 'green' || c.landed === 'yellow' ? 'Shape on the next ball.' + (tw && tw !== 'Good speed' ? ' ' + tw + '.' : '')
    : c.landed === 'out' ? 'No shape: ' + (tw && tw !== 'Good speed' ? tw.toLowerCase() + '; ' : '') + 'the gold ring is where the coach\'s stroke stops.' : '';
  // V4.5 (owner, Dec 28 00:19: "makes sense" meant the stroke held up, not the position it left): two questions, the shot
  // and the position; "the way I played it" asks why, its choices ordered by what the shot showed, and takes his own words
  const mk = coachMark(s), mkLine = mk ? { star: '★ A really good shot.', ok: '✓ Nothing to coach here.', mishit: '✓ Right idea, ' + mk.why + '.', look: '! Worth a look: ' + mk.why + '.' }[mk.k] : '';
  const nx = rv.B != null ? 'the ' + rv.B : 'the next ball';
  const whyMine = [].concat(c.madeA && (c.landed === 'green' || c.landed === 'yellow') ? [['angle', 'The angle on ' + nx + ' looked easier from there']] : [],
    /[23] tips/.test(rv.words || '') ? [['trust', 'A stroke I trust more']] : [], [['clear', 'To stay clear of other balls'], ['after', 'Better for the ball after'], ['see', 'I saw the pocket or the angle differently'], ['feel', 'Honestly, feel']]);
  const seen = new Set(), WM = whyMine.filter(x => !seen.has(x[0]) && seen.add(x[0]));
  const shotQ = [['easier', 'An easier pot'], ['mine', 'The way I played it'], ['stroke', 'That stroke is hard for me'], ['see', 'The table looked different to me']];
  const posQ = [['angle', 'An easier angle on ' + nx], ['after', 'Better for the ball after'], ['clear', 'Less risk of balls in the way'], ['middle', 'Nearer the middle of the table']];
  const lab = (L, k) => (L.find(x => x[0] === k) || [0, k])[1];
  const said = [c.fbShot ? 'The shot: ' + (c.fbShot === 'ok' ? 'makes sense' : lab(shotQ, c.fbShot).toLowerCase()) + (c.fbWhy ? ' (' + lab(WM, c.fbWhy).toLowerCase() + ')' : '') + '.' : '', c.fbPos ? 'The position: ' + (c.fbPos === 'ok' ? 'makes sense' : lab(posQ, c.fbPos).toLowerCase()) + '.' : '', c.fbText ? 'Your words: "' + esc(c.fbText) + '"' : '', c.flag ? 'Flagged for a simulation review.' : ''].filter(Boolean).join(' ');
  const btns = (L, q) => L.map(x => '<button class="btn" data-q="' + q + '" data-k="' + x[0] + '">' + esc(x[1]) + '</button>').join('');
  const ask = !c.fbShot ? '<div class="lbl" style="margin-top:8px">The coach\'s shot</div><div class="row"><button class="btn" data-q="shot" data-k="ok">Makes sense</button><button class="btn" data-q="shot" data-k="other">I\'d play another shot</button></div><div class="row" data-more="shot" hidden>' + btns(shotQ, 'shot') + '</div>'
    : c.fbShot === 'mine' && !c.fbWhy ? '<div class="lbl" style="margin-top:8px">Why your way?</div><div class="row">' + btns(WM, 'why') + '</div>'
    : rv.B != null && !c.fbPos ? '<div class="lbl" style="margin-top:8px">The position it leaves on ' + nx + '</div><div class="row"><button class="btn" data-q="pos" data-k="ok">Makes sense</button><button class="btn" data-q="pos" data-k="other">I\'d leave it elsewhere</button></div><div class="row" data-more="pos" hidden>' + btns(posQ, 'pos') + '</div>' : '';
  const words = (c.fbShot && c.fbShot !== 'ok') || (c.fbPos && c.fbPos !== 'ok') ? (c.fbText ? '' : '<div class="row" style="margin-top:6px"><input id="cfText" maxlength="200" style="flex:1;min-width:0;font:inherit;padding:8px;border-radius:8px;border:1px solid #555;background:#111;color:#eee" placeholder="In your own words (optional)"><button class="btn" data-q="text">Save</button></div>') : '';
  el.innerHTML = '<h3>The coach</h3>' + (mkLine ? '<div class="lbl" style="color:' + (mk.k === 'look' ? '#ffb84d' : '#9fe0a8') + '"><b>' + esc(mkLine) + '</b></div>' : '') + '<div class="lbl" style="color:#ffd27a">' + esc(plan) + '</div>' + (rating ? '<div class="lbl">' + esc(rating) + '</div>' : '') + (rv.why ? '<div class="lbl">Why: ' + esc(rv.why) + '</div>' : '') +
    '<div class="lbl" style="margin-top:6px"><b>' + esc(again + (did ? did + '. ' : '') + you) + '.</b> ' + esc(how) + (cmp ? ' ' + esc(cmp) : '') + '</div>' +
    // V4.7 (owner, Dec 28 00:30: "the coach sees what I did and then can interpret what I was trying to do, even if it didn't
    // work ... this is the right thinking, or it's the wrong thinking because"): the idea and the hit judged apart, and his
    // record on that kind of shot
    (() => { const ok = c.tried === 'plan' || poorAll || (alt && top && alt.value >= 0.9 * top.value), mid = !ok && alt && top && alt.value >= 0.7 * top.value;
      const idea = c.tried === 'plan' ? 'the coach\'s own' : poorAll && c.tried === 'other' ? 'a fair choice: nothing here leaves an easy next shot' : c.tried === 'other' ? (alt ? (ok ? 'about as good as the coach\'s' : mid ? 'a little below the coach\'s' : 'clearly below the coach\'s') : 'one the coach had not weighed') : null;
      const cut = c.fit && c.fit.cut, shape = c.landed === 'green' || c.landed === 'yellow';
      const hit = !c.madeA ? (cut === 'overcut' ? 'missed on the thin side' : cut === 'undercut' ? 'missed on the thick side' : 'missed') : c.tried === 'plan' ? (shape ? 'made, with the position as planned' : tw && tw !== 'Good speed' ? 'made, ' + tw.toLowerCase() : 'made, position lost') : 'made';
      const good = c.madeA && (c.tried !== 'plan' || shape), so = !idea ? '' : ok && !good ? 'Right thinking; the hit let it down.' : ok && good ? 'Right thinking, and it came off.' : good ? 'It worked, but the thinking is worth a look: ' + (mid ? 'the coach\'s way was a little more forgiving.' : 'the coach\'s way was clearly more forgiving.') : 'Both the idea and the hit are worth a look.';
      let fr = ''; try { const e = c.fam && famGet().f[c.fam]; if (e && (e.r || []).length >= 5) { const q = e.r.slice(-15); fr = 'Your ' + famWord(c.fam) + ': made ' + q.filter(x => x[1]).length + ' of your last ' + q.length + '.' + (e.st === 'build' ? ' The coach is still building these with you, so this was a big ask today.' : e.st === 'push' ? ' These are coming on: this is the shot to own.' : ''); } } catch (e2) { }
      return idea ? '<div class="lbl" style="margin-top:6px">Your idea: ' + esc(idea) + '. The hit: ' + esc(hit) + '. <b>' + esc(so) + '</b>' + (fr ? '<br>' + esc(fr) : '') + '</div>' : ''; })() +
    '<div class="row" style="margin-top:8px">' + (rv.sim ? '<button class="btn" data-cv="watch">Watch the coach\'s shot</button>' : '') + '<button class="btn" data-cv="setup">Set it up</button>' + (c.flag ? '' : '<button class="btn" data-q="flag">Flag for simulation review</button>') + '</div><div class="lbl" id="cvSetup" hidden></div>' +
    (said ? '<div class="lbl" style="margin-top:6px">' + said + '</div>' : '') + ask + words;
  el.hidden = false;
  const log = (q, k, extra) => { dbg(q === 'flag' ? 'coach_flag' : 'coach_feedback', Object.assign({ n: s.n, sid: RV.sess.sid, q, ans: k, An: c.An, plan: c.plan && c.plan.A, made: c.madeA, pocket: c.pocketA, tried: c.tried || null, mark: mk && mk.k, cueAt: c.cueAt }, extra || {})); try { dbgPersist(); save(); } catch (e) { } coachReview(s); };
  for (const b of el.querySelectorAll('[data-q]')) b.onclick = () => {
    const q = b.dataset.q, k = b.dataset.k;
    if (k === 'other') { const m = el.querySelector('[data-more="' + q + '"]'); if (m) m.hidden = false; return; }
    if (q === 'shot') { c.fbShot = k; c.fb = k; return log(q, k); }
    if (q === 'why') { c.fbWhy = k; return log(q, k); }
    if (q === 'pos') { c.fbPos = k; return log(q, k); }
    if (q === 'text') { const t = ($('#cfText').value || '').trim().slice(0, 200); if (!t) return; c.fbText = t; return log(q, 'text', { text: t }); }
    if (q === 'flag') { c.flag = true; return log('flag', 'sim', { rv, paths: s.paths }); }
  };
  const bw = el.querySelector('[data-cv="watch"]'); if (bw) bw.onclick = () => coachWatch(s, ft);
  el.querySelector('[data-cv="setup"]').onclick = () => {
    const q = $('#cvSetup'), dia = (v, d) => { const k = Math.round(v / d * 4) / 4, w = Math.floor(k), f = k - w; return (w || (f ? '' : '0')) + (f === 0.25 ? '¼' : f === 0.5 ? '½' : f === 0.75 ? '¾' : ''); };
    q.innerHTML = 'On the drawing, diamonds from the left end and from the bottom rail:<br>' + rv.balls.map(b => '<b>' + (b[0] === 0 ? 'Cue ball' : 'The ' + b[0]) + '</b>: ' + dia(b[1], P.L / 8) + ' along, ' + dia(b[2], P.W / 4) + ' up').join('<br>') +
      '<br>Then start Coach me and shoot the coach\'s way. That try is kept with this shot.';
    q.hidden = false; A.retry = { sid: RV.sess.sid, n: s.n, balls: rv.balls, t: Date.now() }; try { localStorage.setItem(KEY + '.retry', JSON.stringify(A.retry)); } catch (e) { } dbg('coach_setup', { n: s.n, sid: RV.sess.sid });
  };
}
// the coach's shot played out on the drawing (V4.4, owner Dec 27 23:10: "it plays that shot as it would have played it. So
// you see the balls move on the table like the coach is explaining"): the plan's own stroke in the same simulation, its
// cloth, cushions and pockets, at the real speed
function coachWatch(s, ft) {
  const rv = s.coach.rv, sm = rv.sim, P = Object.assign(makeP(ft), { cushionRoll: sm.cushionRoll, railMu: sm.railMu, rollDec: sm.rollDec, pocketSpeed: sm.pocketSpeed });
  const balls = rv.balls.map(b => ({ id: b[0], x: b[1], y: b[2] })), r = simulate(balls, { angle: sm.ang, speed: sm.v, a: sm.a, b: sm.b }, P, { record: true, maxT: 14 });
  if (RV.draw) RV.draw('coach'); const svg = REVIEW.diagram({ n: s.n, made: [], before: [], paths: [], coach: s.coach }, ft, null, 'coachbare'), W = P.W, col = n => BALLCOL[n % 10] || '#9aa7ae';
  const gs = balls.map(b => `<g data-b="${b.id}"><circle r="${P.R * 1.2}" fill="${col(b.id)}" stroke="#000" stroke-width=".15"/>${b.id ? `<circle r=".8" fill="#f4f1e8"/><text y=".45" font-size="1.25" font-weight="700" text-anchor="middle" fill="#111">${b.id}</text>` : ''}</g>`).join('');
  $('#svTable').innerHTML = svg.replace('</svg>', gs + '</svg>');
  const el = id => $('#svTable').querySelector('[data-b="' + id + '"]'), pos = (q, t) => { if (!q || !q.length) return null; if (t <= q[0][0]) return q[0]; for (let i = 1; i < q.length; i++) if (q[i][0] >= t) { const a = q[i - 1], b = q[i], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]); return [t, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; } return q[q.length - 1]; };
  const inAt = new Map(r.pocketed.map(z => [z.id, z.t != null ? z.t : 1e9])), T = Math.max(...Object.values(r.paths).map(q => q.length ? q[q.length - 1][0] : 0)), t0 = performance.now(), tok = (coachWatch.tok = (coachWatch.tok || 0) + 1);
  const step = () => {
    if (tok !== coachWatch.tok || $('#shotView').hidden) return; const t = (performance.now() - t0) / 1000;
    for (const b of balls) { const g = el(b.id), q = r.paths[b.id], p = pos(q, t) || [0, b.x, b.y]; if (!g) continue; g.setAttribute('transform', `translate(${p[1].toFixed(2)},${(W - p[2]).toFixed(2)})`); g.setAttribute('opacity', inAt.has(b.id) && t >= inAt.get(b.id) ? '0' : '1'); }
    if (t <= T + 0.5) requestAnimationFrame(step);
  };
  requestAnimationFrame(step); dbg('coach_watch', { n: s.n });
}

// V4.5 (owner, Dec 28 00:19: "when the coaching is really working, it really should only show up the shots that need
// coaching"): a mark for each coached shot. ★ a hard shot pulled off; ✓ the coach's shot or one about as good; ✓ right idea,
// mis-hit (the coach's shot, missed or no shape, when it did not need a near-perfect hit); ! worth a look (another shot
// rated clearly below the coach's, his own way it had not weighed, or a plan that needed a near-perfect hit). The marks
// rest on the coach's own scores, so they only flag clear gaps (85% of its best), not close calls.
function coachMark(s) {
  const c = s.coach; if (!c || !c.rv || s.notShot || c.stale != null) return null; const rv = c.rv, al = rv.alts || [], top = al[0], shape = c.landed === 'green' || c.landed === 'yellow';
  // (V4.7.1, owner Dec 28 17:37: "it said I should have played it that way" of a plan that left him behind the 4: when the
  // coach's own leave is poor, it has nothing clearly better to offer and says so instead of marking his way)
  if (c.tried === 'other' && rv.next != null && rv.next < 0.45 && rv.B != null) return { k: 'ok', hardAll: true };
  if (c.tried === 'other') {
    const a = c.otherPocket != null ? al.find(x => x.pocket === c.otherPocket && x.kind === 'pot') : null;
    if (a && top && a.value >= 0.85 * top.value) return { k: c.madeA && shape && a.make < 0.65 ? 'star' : 'ok' };
    if (a) return { k: 'look', why: 'your shot was rated clearly below the coach\'s' };
    return { k: 'look', why: 'your own way, one the coach had not weighed: tell it why' };
  }
  if (c.madeA && shape) return { k: (rv.make != null && rv.make < 0.65) || (rv.next != null && rv.next < 0.45) ? 'star' : 'ok' };
  // (V4.8, owner Dec 28 18:20 shots 6 and 7: "Tried to hit harder to have the 6 to the lower left corner": with the coach
  // only watching he never saw its plan, so a made ball with other position is his own plan, not a mis-hit of the coach's;
  // it is judged by the next shot it left)
  if (c.madeA && c.shown === false) return rv.next != null && rv.next < 0.45 ? { k: 'ok' } : { k: 'look', why: 'the next shot was left harder than it had to be' };
  if (c.madeA) return rv.next != null && rv.next < 0.45 ? { k: 'look', why: 'the position needed a near-perfect hit' } : { k: 'mishit', why: 'the speed was off' };
  if (c.madeA === false || !c.madeA) { const ez = al.find(x => x.kind === 'pot' && rv.make != null && x.make >= rv.make + 0.2 && top && x.value >= 0.8 * top.value);
    return rv.make != null && rv.make < 0.6 && ez ? { k: 'look', why: 'a hard pot, and an easier one was nearly as good' + (ez.pocket != null ? ': the ' + ((makeP((RV.sess && RV.sess.ft) || 7).pocketNames || [])[ez.pocket] || 'other pocket') : '') } : { k: 'mishit', why: 'missed' }; }
  return null;
}
const MARK_ICON = { star: '★', ok: '✓', mishit: '✓', look: '!' };
// V4.5 (brainstorm, owner Dec 27 23:46): one thing per session, the costliest habit, with its three worst examples. From
// the coached shots: misses read as undercut or overcut (the read-back), speed past or short of the plan on the coach's
// shot made (the cue ball's travel against the plan's), shape lost after making the coach's shot, and shot choices
// marked worth a look. A miss costs a ball, lost shape a little less; the habit needs 2 shots or more.
function coachHabit(sh) {
  const H = { under: [], over: [], hard: [], soft: [], shape: [], choice: [] };
  sh.forEach((s, i) => { const c = s.coach; if (!c || s.notShot || c.stale != null) return; const q = c.compare && c.compare.travel, cut = c.fit && c.fit.cut;
    if (!c.madeA && cut === 'undercut') H.under.push([i, 1]); if (!c.madeA && cut === 'overcut') H.over.push([i, 1]);
    if (c.madeA && c.tried !== 'other' && c.shown !== false && q > 0.15 && q < 6) { if (q >= 1.3) H.hard.push([i, q]); if (q <= 0.75) H.soft.push([i, 1 / q]); }
    if (c.madeA && c.tried !== 'other' && c.landed === 'out') H.shape.push([i, (c.stop && c.stop.off) || 1]);
    const m = coachMark(s); if (m && m.k === 'look' && c.tried === 'other') H.choice.push([i, 1]); });
  const W = { under: 1, over: 1, hard: 0.6, soft: 0.6, shape: 0.6, choice: 0.8 }, T = { over: 'Misses on the thin side (overcut): hit them a little fuller.', under: 'Misses on the thick side (undercut): hit them a little thinner.',
    hard: 'Speed ran hard: the cue ball went past the plan. Soften the touch.', soft: 'Speed came up short of the plan. A little more pace.', shape: 'Made the ball, but left a hard next shot: pick the spot for the next ball before you get down.', choice: 'Shot choice: other shots the coach rates clearly lower.' };
  let best = null; for (const k of Object.keys(H)) { const n = H[k].length; if (n < 2) continue; const v = n * W[k]; if (!best || v > best.v) best = { k, v, n, ex: H[k].slice().sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) }; }
  return best ? Object.assign(best, { text: T[best.k] }) : null;
}

// V4.6 (brainstorm Dec 27 23:46, agreed for the next build; owner Dec 28 00:25: what is agreed goes in, nothing forgotten):
// the player's profile across sessions, from the coached shots only. Per session it keeps: the cue ball's travel against
// the plan on the coach's shot made (ratio, by the shot's name: stun, rolling ball, follow, draw...), misses thin
// (overcut) and thick (undercut), and the costliest habit's count. From it: his usual speed tendency and which stroke
// lands least where meant, which side he misses on, a less-steady-than-usual session (tonight's speed spread against his
// usual, from 3 sessions on), and whether tonight's habit is fading against his last sessions. Kept on the phone
// (KEY.profile, last 40 sessions); the planner already uses his speed spread (V4.3).
const PROF_KEY = KEY + '.profile';
function profLoad() { try { const a = JSON.parse(localStorage.getItem(PROF_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function profSess(sess) {
  const sh = (sess.shots || []).filter(s => s.coach && !s.notShot), r = { sid: sess.sid || sess.t0, t0: sess.t0, n: sh.length, miss: 0, over: 0, under: 0, trav: [], by: {} };
  for (const s of sh) { const c = s.coach, cut = c.fit && c.fit.cut;
    if (!c.madeA && c.tried !== 'other') { r.miss++; if (cut === 'overcut') r.over++; if (cut === 'undercut') r.under++; }
    const q = c.compare && c.compare.travel; if (c.madeA && c.tried !== 'other' && q > 0.15 && q < 6) { const v = Math.round(q * 100) / 100, nm = ((c.rv && c.rv.words) || '').split(':')[0].trim().toLowerCase() || 'other'; r.trav.push(v); (r.by[nm] = r.by[nm] || []).push(v); } }
  const hb = coachHabit(sess.shots || []); r.habit = hb ? { k: hb.k, n: hb.n } : null;
  // (V4.8 focus: each thing the coach can ask him to work on, as how often it happened and out of how many chances)
  const F = { thin: [0, 0], thick: [0, 0], shape: [0, 0], choice: [0, 0], hard: [0, 0], soft: [0, 0] };
  for (const x of sh) { const c = x.coach, rv = c.rv || {}; if (c.stale != null) continue; const cut = c.fit && c.fit.cut, q = c.compare && c.compare.travel;
    if (c.tried !== 'other' && c.fit) { F.thin[1]++; F.thick[1]++; if (!c.madeA && cut === 'overcut') F.thin[0]++; if (!c.madeA && cut === 'undercut') F.thick[0]++; }
    if (c.madeA && rv.B != null && rv.next != null && rv.next >= 0.6 && c.landed) { F.shape[1]++; if (c.landed === 'out') F.shape[0]++; }
    F.choice[1]++; try { const m = coachMark(x); if (m && m.k === 'look' && c.tried === 'other') F.choice[0]++; } catch (e) { }
    if (c.madeA && c.tried !== 'other' && c.shown !== false && q > 0.15 && q < 6) { F.hard[1]++; F.soft[1]++; if (q >= 1.3) F.hard[0]++; if (q <= 0.75) F.soft[0]++; } }
  r.f = F;
  // (V4.7: tempo for every session: the time to the next stroke and how hard, practice and drill shots apart from racks)
  const real = (sess.shots || []).filter(s => !s.notShot && s.tempo != null), prac = s => !!s.drill || sess.mode === 'practice', md = a => a.length ? med(a) : null;
  r.mode = sess.mode || 'play'; r.tempo = md(real.map(s => s.tempo)); r.pace = md(real.filter(s => s.pace != null).map(s => s.pace));
  r.tP = md(real.filter(prac).map(s => s.tempo)); r.tR = md(real.filter(s => !prac(s)).map(s => s.tempo));
  r.rk = real.filter(s => !prac(s)).slice(-60).map(s => [s.tempo, s.made && s.made.length && !s.scratch ? 1 : 0]); return r;
}
function profSave(sess) { if (!sess || !sess.shots || sess.shots.filter(s => !s.notShot).length < 5) return; const r = profSess(sess); const a = profLoad().filter(x => x.sid !== r.sid); a.push(r); try { localStorage.setItem(PROF_KEY, JSON.stringify(a.slice(-40))); } catch (e) { } try { focusStep(r); } catch (e) { } }

// V4.8 (owner, Dec 28 19:10: "It seems that it's also telling me the same thing every time ... the coach should be learning
// after some amount of racks. And then when I do the coaching thing again, at some point, it should be saying, okay, let's
// work on this, or let's work on that"): one thing to work on that lasts across sessions. Picked from his coached shots once
// there are enough (25 shots over 2 sessions or more): the costliest pattern over his last 3 sessions, a miss costing a
// ball, a lost position or a weaker choice less. Kept for 3 sessions at least, then judged on his last 2 against where it
// started: down by a third or more, it is done and the next one is picked; no better after 6 sessions, it is set aside for
// now and the next one tried. Said at the start of Coach me as one short cue (external focus, Wulf 2013), shown on the
// home screen with its progress, and in the review against tonight.
const FOCUS_KEY = KEY + '.focus';
const FOCUS = {
  thin: { name: 'Missing on the thin side', cue: 'Aim a touch fuller: pick the spot on the ball and stay on it through the stroke.', w: 1, grp: 'pot', drill: 'cut', what: 'misses on the thin side' },
  thick: { name: 'Missing on the thick side', cue: 'Aim a touch thinner: trust the cut angle.', w: 1, grp: 'pot', drill: 'cut', what: 'misses on the thick side' },
  shape: { name: 'Leaving yourself a hard next shot', cue: 'Before you get down, pick the spot for the next ball and the speed that gets there.', w: 0.6, grp: 'pos', drill: 'stop', what: 'made balls that left a hard next shot' },
  choice: { name: 'Shot choice', cue: 'Before each shot, look for the one that leaves the next ball easy, not only the pot.', w: 0.5, grp: 'run', drill: null, what: 'shots where the coach saw a clearly better one' },
  hard: { name: 'Speed running long', cue: 'Play the position a touch softer than feels right.', w: 0.6, grp: 'speed', drill: 'stop', what: 'cue balls that ran past the plan' },
  soft: { name: 'Speed coming up short', cue: 'A little more stroke: let the cue go through.', w: 0.6, grp: 'speed', drill: 'stop', what: 'cue balls that came up short' }
};
function focusGet() { try { const f = JSON.parse(localStorage.getItem(FOCUS_KEY) || 'null'); return f && typeof f === 'object' ? Object.assign({ k: null, hist: [], done: [] }, f) : { k: null, hist: [], done: [] }; } catch (e) { return { k: null, hist: [], done: [] }; } }
function focusPut(f) { try { localStorage.setItem(FOCUS_KEY, JSON.stringify(f)); } catch (e) { } }
const fRate = (rows, k) => { let a = 0, b = 0; for (const r of rows) { const v = r.f && r.f[k]; if (v) { a += v[0]; b += v[1]; } } return b ? { n: a, of: b, r: a / b } : null; };
function focusPick(rows, skip) {
  let best = null;
  for (const k of Object.keys(FOCUS)) { if (skip.includes(k)) continue; const x = fRate(rows, k); if (!x || x.n < 3 || x.of < 8) continue; const v = x.r * FOCUS[k].w * Math.min(1, x.of / 20); if (!best || v > best.v) best = { k, v, x }; }
  return best;
}
function focusStep(me) {
  if (!me || !me.f || me.n < 8) return null; const f = focusGet(), all = profLoad().filter(x => x.f && x.n >= 8), recent = all.slice(-3); let ev = null;
  if (f.k && FOCUS[f.k]) {
    if (!f.hist.some(h => h.sid === me.sid)) f.hist.push({ sid: me.sid, t0: me.t0, v: me.f[f.k] });
    const last2 = f.hist.slice(-2), now = last2.reduce((a, h) => [a[0] + h.v[0], a[1] + h.v[1]], [0, 0]), nr = now[1] ? now[0] / now[1] : null;
    if (f.hist.length >= 3 && nr != null && now[1] >= 10 && nr <= 0.67 * f.base) { f.done.push({ k: f.k, from: f.base, to: nr, t: Date.now(), ok: true }); ev = { done: f.k, from: f.base, to: nr }; f.k = null; }
    else if (f.hist.length >= 6) { f.done.push({ k: f.k, from: f.base, to: nr, t: Date.now(), ok: false }); ev = { parked: f.k }; f.k = null; }
  }
  if (!f.k && all.length >= 1 && all.reduce((a, x) => a + x.n, 0) >= 25) {
    const skip = f.done.filter(d => Date.now() - d.t < 14 * 864e5).map(d => d.k), b = focusPick(recent, skip);
    if (b) { f.k = b.k; f.base = b.x.r; f.since = me.t0; f.hist = []; ev = Object.assign(ev || {}, { picked: b.k }); }
  }
  f.ev = ev ? Object.assign({ sid: me.sid }, ev) : f.ev && f.ev.sid === me.sid ? f.ev : null; focusPut(f);
  try { if (typeof dbg === 'function') dbg('focus', { focus: f.k, base: f.base, hist: f.hist.length, ev }); } catch (e) { } return f;
}
const oneIn = r => r <= 0 ? 'never' : '1 in ' + Math.max(1, Math.round(1 / r));
// the focus in words: for the home screen (where it stands) and for the review (tonight against where it started)
function focusWords(sess) {
  const f = focusGet(), F = f.k && FOCUS[f.k], all = profLoad();
  if (!F) { const n = all.reduce((a, x) => a + (x.n || 0), 0); return { head: 'Getting to know your game', line: n ? 'After ' + Math.max(0, 25 - n) + ' more coached shots the coach picks the one thing to work on.' : 'Play racks with Coach me; after a couple of sessions the coach picks the one thing to work on.', cue: null, k: null, ev: f.ev }; }
  const h = f.hist, tonight = sess ? h.find(x => x.sid === (sess.sid || sess.t0)) : null, tr = tonight && tonight.v[1] ? tonight.v[0] / tonight.v[1] : null;
  const prog = h.length ? 'Session ' + (h.length + (sess && tonight ? 0 : 1)) + ' on it.' : 'New this session.';
  const line = F.what[0].toUpperCase() + F.what.slice(1) + ': ' + oneIn(f.base) + ' when it started' + (tr != null ? ', ' + oneIn(tr) + ' tonight' + (tr <= 0.67 * f.base ? ' (better)' : tr >= 1.3 * f.base ? ' (more than usual)' : '') : '') + '.';
  return { head: 'Working on: ' + F.name, line: line + ' ' + prog, cue: F.cue, k: f.k, drill: F.drill, grp: F.grp, ev: f.ev };
}
const med = a => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const spread = a => { if (a.length < 4) return null; const l = a.map(Math.log), m = med(l); return med(l.map(x => Math.abs(x - m))); };
function profWords(sess) {
  const me = profSess(sess), past = profLoad().filter(x => x.sid !== me.sid), all = past.concat([me]), out = [];
  const trav = all.flatMap(x => x.trav), mt = med(trav);
  if (trav.length >= 6) out.push(mt >= 1.25 ? 'Speed: the cue ball usually goes further than you mean. Play the position a touch softer than feels right.' : mt <= 0.8 ? 'Speed: the cue ball usually comes up short of where you mean. A little more pace.' : 'Speed: on average you get the distance about right.');
  const by = {}; for (const x of all) for (const k in x.by) (by[k] = by[k] || []).push(...x.by[k]);
  const st = Object.keys(by).filter(k => by[k].length >= 4).map(k => ({ k, m: med(by[k]), sp: spread(by[k]) })).sort((a, b) => (b.sp + Math.abs(Math.log(b.m))) - (a.sp + Math.abs(Math.log(a.m))));
  if (st.length >= 2) { const w = st[0]; out.push('Least predictable stroke: ' + w.k + (w.m >= 1.25 ? ' (it runs long)' : w.m <= 0.8 ? ' (it comes up short)' : ' (the distance varies)') + '. Steadiest: ' + st[st.length - 1].k + '.'); }
  const ov = all.reduce((a, x) => a + x.over, 0), un = all.reduce((a, x) => a + x.under, 0);
  if (ov + un >= 4) out.push(ov >= 2 * un ? 'Misses: mostly on the thin side. Aim a touch fuller.' : un >= 2 * ov ? 'Misses: mostly on the thick side. Aim a touch thinner.' : 'Misses: on both sides, no pattern yet.');
  const ps = past.map(x => spread(x.trav)).filter(v => v != null), mine = spread(me.trav);
  if (ps.length >= 3 && mine != null) { const u = med(ps); if (mine > 1.35 * u) out.push('Tonight was less steady than usual on speed. On nights like this, play for the bigger position zones and the simpler stroke.'); else if (mine < 0.75 * u) out.push('Tonight your speed was steadier than usual.'); }
  if (me.habit) { const rate = x => x.n ? (x.habit && x.habit.k === me.habit.k ? x.habit.n : 0) / x.n : 0, pr = past.slice(-5).filter(x => x.n >= 3);
    if (pr.length >= 2) { const was = pr.reduce((a, x) => a + rate(x), 0) / pr.length, now = rate(me); out.push(now < 0.7 * was ? 'Tonight\'s one thing is fading: it came up less than in your last sessions.' : now > 1.3 * was ? 'Tonight\'s one thing came up more than in your last sessions.' : 'Tonight\'s one thing came up about as often as in your last sessions.'); } }
  // V4.7 tempo (owner Dec 28 00:53: practice at one pace and racks at another may train the wrong rhythm; his own
  // numbers say which pace makes more balls)
  const tp = all.map(x => x.tP).filter(v => v != null), tr = all.map(x => x.tR).filter(v => v != null);
  const quickPrac = tp.length >= 2 && tr.length >= 2 && med(tp) < 0.75 * med(tr), slowPrac = tp.length >= 2 && tr.length >= 2 && med(tp) > 1.33 * med(tr);
  const rk = all.flatMap(x => x.rk || []); let pace = null;
  if (rk.length >= 30) { const m = med(rk.map(z => z[0])), sl = rk.filter(z => z[0] >= m), qu = rk.filter(z => z[0] < m), rt = a => a.reduce((s0, z) => s0 + z[1], 0) / a.length;
    if (sl.length >= 15 && qu.length >= 15) { const d = rt(sl) - rt(qu); pace = d >= 0.12 ? 'slow' : d <= -0.12 ? 'quick' : null; } }
  if (pace === 'slow') out.push('Tempo: in racks you make more balls when you take your time.' + (quickPrac ? ' You shoot quicker in practice, so practice is training the rhythm that works less well for you.' : ''));
  else if (pace === 'quick') out.push('Tempo: in racks your quicker rhythm makes more balls. Don\'t slow yourself down.' + (slowPrac ? ' You take longer in practice: try practising at your rack pace.' : ''));
  else if (quickPrac) out.push('Tempo: you shoot quicker in practice than in racks.'); else if (slowPrac) out.push('Tempo: you take more time in practice than in racks.');
  // V4.7 families: what the coach is pushing and building
  try { const F = famGet(), fl = Object.keys(F.f).filter(k => (F.f[k].r || []).length >= 5).map(k => { const e = F.f[k], q = e.r.slice(-15), mk = q.filter(x => x[1]).length;
      return (e.st === 'push' ? 'Pushing: ' : e.st === 'build' ? (e.rb ? 'Back to building: ' : 'Building: ') : 'Watching: ') + famWord(k) + ', made ' + mk + ' of your last ' + q.length + '.'; });
    if (fl.length) out.push(...fl.slice(0, 4)); } catch (e) { }
  return { lines: out, sessions: all.filter(x => x.n >= 3).length };
}

// V4.7 (owner, Dec 28 00:57: "the stat screen ... make all of this more fun. Because right now it's kind of just is"): the
// top of the session screen. Personal bests against every earlier session kept on the phone (best run, balls in, the
// share of shots that made a ball with 10 shots or more), days in a row at the table, against the last session of the same
// kind, the really good shots, and a bar for each of the last 10 sessions. The numbers count up.
function heroHtml(sess, st) {
  const h = REVIEW.history().filter(x => x.t0 !== sess.t0 && x.t0 < sess.t0), b = [], rate = x => x.shots ? (x.potted != null ? x.potted : x.ballsIn) / x.shots : 0;
  const mx = f => h.length ? Math.max(...h.map(f)) : null;
  if (h.length && st.bestRun >= 2 && st.bestRun > mx(x => x.bestRun || 0)) b.push('New best run: ' + st.bestRun + '!');
  if (h.length && st.ballsIn >= 5 && st.ballsIn > mx(x => x.ballsIn || 0)) b.push('Most balls in a session yet: ' + st.ballsIn);
  const r = st.shots ? st.potRate : 0; if (h.length >= 2 && st.shots >= 10 && r > mx(x => x.shots >= 10 ? rate(x) : 0)) b.push('Your best potting session yet');
  const day = t => { const d = new Date(t); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); }, days = [...new Set(h.map(x => day(x.t0)).concat([day(sess.t0)]))].sort((x, y) => y - x);
  let streak = 1; { let d = new Date(sess.t0); for (;;) { d = new Date(d.getTime() - 864e5); if (days.includes(day(d.getTime()))) streak++; else break; } } if (streak >= 2) b.push(streak + ' days in a row at the table');
  const prev = h.filter(x => (x.mode || 'play') === (sess.mode || 'play')).pop(); if (prev && st.ballsIn > prev.ballsIn) b.push('+' + (st.ballsIn - prev.ballsIn) + ' balls on last time');
  const stars = (sess.shots || []).filter(x => { try { const m = coachMark(x); return m && m.k === 'star'; } catch (e) { return false; } }).length; if (stars) b.push('★ ' + stars + ' really good shot' + (stars > 1 ? 's' : ''));
  const last = h.slice(-9).map(rate).concat([r]), W = 300, bw = W / 10;
  const bars = last.length >= 2 ? '<svg viewBox="0 0 ' + W + ' 56" preserveAspectRatio="none">' + last.map((v, i) => { const ht = Math.max(3, Math.round(48 * v)), me = i === last.length - 1; return '<rect x="' + (i * bw + 3) + '" y="' + (52 - ht) + '" width="' + (bw - 6) + '" height="' + ht + '" rx="4" fill="' + (me ? '#ffd27a' : 'rgba(255,255,255,.28)') + '"/>'; }).join('') + '</svg><div class="lbl">Shots that made a ball, your last ' + last.length + ' sessions (this one in gold)</div>' : '';
  return '<div class="hero"><div class="big">' + st.ballsIn + ' ball' + (st.ballsIn === 1 ? '' : 's') + ' in</div>' + (b.length ? b.map((t, i) => '<span class="badge" style="animation-delay:' + (0.15 * i) + 's">' + t + '</span>').join('') : '<div class="lbl">Every session counts. Here is how this one went.</div>') + bars + '</div>';
}
function countUp(el) {
  const bs = [...el.querySelectorAll('b')].map(e => ({ e, v: e.textContent, n: parseFloat(e.textContent) })).filter(x => isFinite(x.n) && /^\d+(\.\d+)?%?$/.test(x.v)); if (!bs.length) return;
  const t0 = performance.now(), go = t => { const k = Math.min(1, (t - t0) / 700), f = 1 - Math.pow(1 - k, 3); for (const x of bs) x.e.textContent = k >= 1 ? x.v : Math.round(x.n * f) + (x.v.endsWith('%') ? '%' : ''); if (k < 1) requestAnimationFrame(go); };
  requestAnimationFrame(go);
}
focusCard();
