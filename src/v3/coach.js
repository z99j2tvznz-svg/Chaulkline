// Coaching test (V3.10): the runout planner, three balls ahead. On the balls at rest (inches, P from core.js makeP): the ball
// to shoot (the lowest), the next and the one after. For the next ball, every spot of the table is graded as a place for the
// cue ball to shoot it from, for the pocket a player would choose: green (makeable with an angle, and the cue ball can be
// sent on to a good shot on the ball after), red (makeable, but the cue ball heads away from the ball after: the wrong side),
// grey (a ball in the way). The shot on the lowest ball from where the cue ball is, the stroke that brings the cue ball into
// that green, and from the zone's best spot the stroke on to the ball after. The cue ball after contact: 5/7 of the sliding
// speed along the tangent line plus 2/7 of the follow or draw along the shot line (standard cue-ball physics; with a natural
// roll at a half-ball hit, the 30-degree rule). Pure functions; tested in tests/coach.test.js.
// coachFactory: the whole planner in one function, so the app can also run it in a background worker (its source text)
function coachFactory(sim) {
  const D2R = Math.PI / 180;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = v => Math.hypot(v[0], v[1]), unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  function segDist(p, a, b) { const d = sub(b, a), l2 = dot(d, d), t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0; return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); }

  function plan(balls, P, opts) {
    const o0 = Object.assign({ step: 1.5, maxLen: 80 }, opts || {}), t0 = Date.now();
    P = Object.assign({}, P, { cushionRoll: P.cushionRoll == null ? 0.6 : P.cushionRoll }); // livelier cushions (see core.js cushion)
    const R = P.R, L = P.L, W = P.W, STEP = o0.step;
    // a ball read a little into the cushion (Nov 9 22:20: the 9 frozen on the rail read 0.3 in into it, so no pot along the
    // rail was found and the plan was a kick) is on the cloth, against the cushion
    balls = balls.map(b => Object.assign({}, b, { x: Math.max(R + 0.02, Math.min(L - R - 0.02, b.x)), y: Math.max(R + 0.02, Math.min(W - R - 0.02, b.y)) }));
    // the cushion's grip, from the player's spin test (V3.16; 0.25 measured on the owner's table, Nov 9 22:20)
    P = Object.assign({}, P, { railMu: o0.railMu > 0.05 && o0.railMu < 0.8 ? o0.railMu : P.railMu != null ? P.railMu : 0.25 });
    // a fast ball must come nearer the pocket's middle to drop (V3.22; Dr. Dave, BD Dec 2004: slower speed, bigger pockets; see
    // core.js): 0.012 in less per in/s over 3 mph, at most 0.8 in
    if (P.pocketSpeed == null) P.pocketSpeed = 0.012;
    // (V4.4: the cloth measured on this table from balls rolling to a stop in play, rollFit)
    if (o0.rollDec > 1.2 && o0.rollDec < 8) P.rollDec = o0.rollDec;
    // V4.3 (owner, Dec 27 22:03: "the side pockets are being underutilized"): Dr. Dave (BD Jan 2005, from his pocket
    // tolerance work, TP 3.5-3.7): the side pocket is the bigger pocket for a ball coming at it nearly head on, the corner the
    // bigger for a ball along the rail. Before, the side was taken as the smaller pocket at every angle (1.0 in of room
    // against the corner's 1.4, and a fifth off its ease) and closed to anything past 45 degrees, even a ball sitting just
    // beside it (13:35 shot 36: the 9 five inches from the side pocket at 48 degrees, planned as a kick; the player made it
    // in the side). Now its room is 1.6 in head on, shrinking faster with the angle (the square of its cosine: 1.2 at 30
    // degrees, 0.8 at 45, 0.5 at 55); the angle it takes opens from 45 degrees far away to 65 within 4 in (a ball at the mouth
    // drops from a steep angle). The corner as before, a little wider when close too.
    const entryMax = (pk, d) => (pk.corner ? 55 : 45) + (pk.corner ? 10 : 20) * Math.max(0, Math.min(1, (12 - d) / 8));
    // (V4.4, owner Dec 27 22:32: the coach does not lean toward the shots the player chose instead of its own: "it should be
    // questioning itself on why it suggested that shot, understand why the player did something different, or understand if
    // it was a mistake". V4.3's leanings (o0.prefs) are gone; what the player did is logged against the plan for the review)
    // objs: every ball but the cue ball (in the way); ord: the numbered ones in order (an unnamed ball comes as n 100 and up)
    const cue0 = balls.find(b => b.n === 0), objs = balls.filter(b => b.n !== 0), ord = objs.filter(b => b.n > 0 && b.n < 100).sort((a, b) => a.n - b.n);
    // ball in hand (after a scratch, V3.11): no cue ball on the table; the plan puts it where the shot on the lowest ball
    // gets on to the next (the zone is then the lowest ball's)
    const inHand = !cue0 && !!o0.inHand; if ((!cue0 && !inHand) || !ord.length) return null;
    const cue = cue0 || { n: 0, x: -99, y: -99 };
    const [A, B, C] = ord, pt = b => [b.x, b.y];
    const blockers = (a, b, skip) => objs.filter(o => !skip.includes(o.n) && segDist(pt(o), a, b) < 2 * R - 0.05);
    // the pockets a ball can go into: lane clear, and the pocket takes it from that side
    function pocketsFor(T, gone) {
      const out = [];
      P.pockets.forEach((pk, pi) => {
        const v = sub([pk.x, pk.y], pt(T)), vl = len(v); if (vl < 0.5) return;
        if (blockers(pt(T), [pk.x, pk.y], [T.n, ...gone]).length) return;
        const nx = pk.corner ? (pk.x < L / 2 ? -1 : 1) / Math.SQRT2 : 0, ny = pk.corner ? (pk.y < W / 2 ? -1 : 1) / Math.SQRT2 : (pk.y < W / 2 ? -1 : 1);
        const entry = Math.acos(Math.max(-1, Math.min(1, (v[0] * nx + v[1] * ny) / vl))) / D2R;
        if (entry > entryMax(pk, vl)) return;
        out.push({ pi, pk, u: unit(v), dist: vl, entry });
      });
      return out;
    }
    // a shot from X on ball T into pocket o: cut, ghost ball, balls in the way, how easy (0..1)
    // (V4.3, Dec 27 13:35 shot 11: the cue ball half an inch behind the 8, straight at the side pocket, the player made it; the
    // plan said a kick, because a cue ball within 2.5 in of the ghost ball was no shot. Now only one almost touching it)
    function shot(X, T, o, gone) {
      const G = [T.x - 2 * R * o.u[0], T.y - 2 * R * o.u[1]], aim = sub(G, X), dl = len(aim);
      if (dl < 0.3) return null;
      const v = unit(aim), cut = Math.acos(Math.max(-1, Math.min(1, dot(v, o.u)))) / D2R; if (cut > 70) return null;
      const ease = Math.cos(cut * D2R) ** 1.5 / (1 + (dl / 40) ** 1.3 + (o.dist / 45) ** 1.3);
      return { G, v, cut, dl, ease, blk: blockers(X, G, [T.n, ...gone]) };
    }
    // the chance of making a shot (V3.12, owner Nov 9: percentages, not scores): the cue ball's line off by a good amateur's
    // aim error, turned into the object ball's error through the cut (a thinner cut magnifies it) and set against the
    // pocket's width seen from the ball (corner about 2.8 in wide, side 2 in, narrower from a steep entry), plus 0.6 degrees
    // on the object ball for stroke and throw. V3.16 (owner, Nov 10: a typical Fargo 550 until the player's own misses say
    // otherwise): 0.09 degrees on the cue ball's line. In the simulation that makes a straight-in with 3 ft each way about
    // 81%, a 30-degree cut 2.5 ft each way 77%, 45 degrees 61%, 4 ft to a ball 2 ft from the pocket at 15 degrees 87%.
    // (Before, 0.2 degrees: those were 44%, 45%, 36% and 47%, a weak player, not a pro.)
    // V3.17 (owner, Nov 10: the coaching teaches the next level up, not the player's own game): o0.level is the Fargo the
    // plan is made for (the app sends the player's own plus 100); 0.09 degrees at 550, halved every 150 points up
    const LEVEL = o0.level > 150 && o0.level < 950 ? o0.level : 550, AIM_SD = 0.09 * Math.pow(2, (550 - LEVEL) / 150) * D2R, OB_SD = 0.6 * D2R;
    const DIFF_K = Math.pow(2, (550 - LEVEL) / 300) // (hard strokes cost a weaker player more)
    // V4.4 (owner, Dec 27 22:54: "at distance I have to hit it kind of hard to get the forced follow to actually take ...
    // otherwise it just turns into top roll"): the cue ball's spin when it reaches the object ball, as a share of natural roll
    // (1 a rolling ball, 0 stun, below 0 draw, above 1 follow), after the cloth has worked on it over the distance dl at
    // that speed: the same sliding friction as the simulation (core.js stepBall). Tip b in radii (natural roll at 0.4)
    const MU = P.muS || 0.2, GR = P.g || 386.09;
    function contactW(v, b, dl) {
      const slip0 = v * (1 - 2.5 * b), tR = Math.abs(slip0) / (3.5 * MU * GR);
      const t = Math.min(tR, (v - Math.sqrt(Math.max(0, v * v - 2 * MU * GR * dl))) / (MU * GR) || 0), vc = Math.max(1e-6, v - MU * GR * t);
      if (t >= tR) return 1;
      const sc = slip0 - Math.sign(slip0) * 3.5 * MU * GR * t; return (vc - sc) / vc;
    }
    // what the player calls the shot, from that spin at the hit (the common terms; Dr. Dave, Tom Ross): draw, a little draw
    // (stun-draw), stun, a little follow (stun-follow), a rolling ball (natural roll), follow (more than natural roll)
    const shotName = w => w <= -0.35 ? 'draw' : w < -0.08 ? 'stun-draw' : w <= 0.08 ? 'stun' : w < 0.75 ? 'stun-follow' : w <= 1.05 ? 'rolling ball' : 'follow';
    // V4.4 (owner, Dec 27 23:10: "if you're asking me to jack up and put low left on a shot where the cue ball is right against
    // the rail ... that's going to be difficult even for a professional"): how far the cushion is behind the cue ball along
    // the stroke; under about 4 in the cue is raised over the rail
    const railBack = ang => { const dx = -Math.cos(ang), dy = -Math.sin(ang); let t = 1e9;
      if (dx < -1e-6) t = Math.min(t, (R - cue.x) / dx); if (dx > 1e-6) t = Math.min(t, (L - R - cue.x) / dx); if (dy < -1e-6) t = Math.min(t, (R - cue.y) / dy); if (dy > 1e-6) t = Math.min(t, (W - R - cue.y) / dy); return Math.max(0, t); };
    function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
    function pMake(s, o) {
      const ce = Math.cos((o.entry || 0) * D2R), tol = o.pk.corner ? 1.4 * Math.max(0.35, ce) : 1.6 * Math.max(0.2, ce * ce), tolA = Math.atan(tol / Math.max(1, o.dist));
      const sd = Math.hypot(s.dl * AIM_SD / (2 * R * Math.max(0.25, Math.cos(s.cut * D2R))), OB_SD);
      return erf(tolA / (sd * Math.SQRT2));
    }
    function trace(p0, d0, ignore) {
      let p = p0.slice(), d = d0.slice(), left = o0.maxLen, bounces = 0; const pts = [p.slice()];
      while (left > 0 && bounces <= 2) {
        p = [p[0] + d[0], p[1] + d[1]]; left -= 1;
        if (p[0] < R) { p[0] = 2 * R - p[0]; d[0] = -d[0]; bounces++; left -= 6; } if (p[0] > L - R) { p[0] = 2 * (L - R) - p[0]; d[0] = -d[0]; bounces++; left -= 6; }
        if (p[1] < R) { p[1] = 2 * R - p[1]; d[1] = -d[1]; bounces++; left -= 6; } if (p[1] > W - R) { p[1] = 2 * (W - R) - p[1]; d[1] = -d[1]; bounces++; left -= 6; }
        if (P.pockets.some(pk => Math.hypot(pk.x - p[0], pk.y - p[1]) < pk.r + 0.3)) { pts.push(p.slice()); pts.scratch = true; break; }
        if (objs.some(q => !ignore.includes(q.n) && Math.hypot(q.x - p[0], q.y - p[1]) < 2 * R)) break;
        pts.push(p.slice());
      }
      return pts;
    }
    function exits(s, o, ignore) {
      const sn = Math.sin(s.cut * D2R), t0v = [s.v[0] - dot(s.v, o.u) * o.u[0], s.v[1] - dot(s.v, o.u) * o.u[1]], t = len(t0v) > 1e-6 ? unit(t0v) : [0, 0], out = [];
      for (let sp = -1.5; sp <= 1.21; sp += 0.225) {
        const w = [5 / 7 * sn * t[0] + 2 / 7 * sp * s.v[0], 5 / 7 * sn * t[1] + 2 / 7 * sp * s.v[1]], vf = len(w); if (vf < 0.04) continue;
        out.push({ kind: sp < -0.1 ? 'draw' : sp > 0.1 ? 'follow' : 'stun', s: +sp.toFixed(2), vf, pts: trace(s.G, unit(w), ignore) });
      }
      return out;
    }
    const spinF = r => r.kind === 'stun' ? 1 : r.kind === 'follow' ? (r.s <= 1.05 ? 0.97 : 0.85) : 1 - Math.abs(r.s) / 3;
    const speedF = (r, d) => { const q = Math.sqrt(d / 40) / (r.vf / 0.5); return q <= 1.6 ? 1 : Math.exp(-(q - 1.6) * 1.2); };
    // the grid of cue-ball spots (not on a ball)
    const nx = Math.floor((L - 2 * R) / STEP), ny = Math.floor((W - 2 * R) / STEP), cx = i => R + (i + 0.5) * STEP, cy = j => R + (j + 0.5) * STEP;
    const idx = p => { const i = Math.floor((p[0] - R) / STEP), j = Math.floor((p[1] - R) / STEP); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
    const free = (x, y) => !objs.some(o => Math.hypot(o.x - x, o.y - y) < 2 * R);
    // in hand the zone is the lowest ball's, with the next after it; otherwise the next ball's, with the one after
    const Zb = inHand ? A : B, Ub = inHand ? B : C, goneZ = inHand ? [] : [A.n], goneU = inHand ? [A.n] : B ? [A.n, B.n] : [A.n];
    // position on U from each spot (the balls before it gone)
    let cAt = () => 1, cDir = () => null;
    if (Ub) {
      const pC = pocketsFor(Ub, goneU), cv = new Float32Array(nx * ny), cu = new Array(nx * ny); let cBest = 1e-6;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const X = [cx(i), cy(j)]; if (!free(X[0], X[1])) continue; let b = 0, u = null;
        for (const o of pC) { const s = shot(X, Ub, o, goneU); if (s && !s.blk.length && s.cut <= 60 && s.ease > b) { b = s.ease; u = o.u; } }
        cv[j * nx + i] = b; cu[j * nx + i] = u; if (b > cBest) cBest = b;
      }
      cAt = p => { const k = idx(p); return k < 0 ? 0 : cv[k] / cBest; }; cDir = p => { const k = idx(p); return k < 0 ? null : cu[k]; };
    }
    // a cue-ball path's value for the ball after: how much of it runs through good spots for it, more when along that ball's
    // line than across it (the fat part of the zone), less the further it goes and for a harder stroke; full at 14 in
    function pathValue(r) {
      let g = 0;
      for (let i = 3; i < r.pts.length; i++) {
        const c = cAt(r.pts[i]); if (c < 0.55) continue;
        const d = unit(sub(r.pts[i], r.pts[i - 1])), u = cDir(r.pts[i]), along = u ? 0.55 + 0.45 * Math.abs(dot(d, u)) : 0.55;
        g += c * along * Math.exp(-i / 70) * speedF(r, i);
      }
      return Math.min(1, g * spinF(r) / 14);
    }
    // ---- the stroke on A, in the physics simulation (V3.11) ----
    // power 1-10 on Dr. Dave's speed scale (V3.11.1): 1-2 slow (1-2 mph), 3-5 medium (2-4), 6-8 fast (4-7), 9-10 a power shot (7-10)
    // V3.15 (owner, Nov 9 21:33: soft, medium, hard are what a player can repeat): five speeds, the player's own soft, medium
    // and hard from the power test (Dr. Dave's 1.6, 3.2 and 6 mph until then) and the two between; the tip from the player's
    // own hardest draw to their hardest follow (the draw test; half a radius each way until then); side spin in tips, a tip
    // being what the spin test measured (0.17 of the radius until then), up to two tips in the search and three for the best
    const SP = o0.speeds && o0.speeds.length === 3 && o0.speeds.every(v => v > 0.3 && v < 15) ? o0.speeds : [1.6, 3.2, 6];
    // (V3.17: and very hard, half again the hard roll: a draw near break speed, owner Nov 10)
    // (V3.29: o0.speedGain, how hard the player really hits each word against the plan, read back from their coached strokes)
    // (V4.1, owner Dec 27 20:16: the coach learns the player's touch from where the cue ball really goes and moves its words,
    // "if it says soft and it still goes too far, next time very soft, barely touch it". o0.speedGain is that touch: how far
    // the player's word sends the ball against the simulation's same word (as a speed). The planner searches the same
    // speeds in the simulation as before; only the word said for each speed moves: wordOf, on a ladder of eight words)
    const SG = o0.speedGain > 0.4 && o0.speedGain < 2.5 ? o0.speedGain : 1, TG = o0.tipGain > 0.4 && o0.tipGain < 1.6 ? o0.tipGain : 1;
    const MPH = [SP[0], Math.sqrt(SP[0] * SP[1]), SP[1], Math.sqrt(SP[1] * SP[2]), SP[2], 1.5 * SP[2]], TRY = [0, 1, 2, 3, 4, 5];
    const LAD = ladder(SP), wordOf = m => { let bi = 0; LAD.base.forEach((b, i) => { if (Math.abs(Math.log(m / (b * SG))) < Math.abs(Math.log(m / (LAD.base[bi] * SG)))) bi = i; }); return bi; };
    const SPEED_WORD = MPH.map(m => LAD.words[wordOf(m)]), WORD_I = MPH.map(m => wordOf(m));
    // V3.29 (owner, Dec 27: "it shows about 1 tip of top and says the ball should take a path and it's not even close"): the
    // follow and draw are planned in the player's own tips, the same unit as the side spin (the spin test measured what the
    // player's "one tip" does: about 0.17 of the radius until then), up to three tips each way (half the radius, the miscue
    // limit). Before, follow and draw were half and nearly the whole of the half radius (0.23 and 0.45), drawn as a dot the
    // player read as about one tip, while the simulation played two and a half of the player's tips. o0.tipGain: the
    // player's real follow and draw against the plan's, read back from their coached strokes (fitStroke), 1 until known
    const TIP = o0.spinTip > 0.05 && o0.spinTip < 0.4 ? o0.spinTip : 0.17, SIDES = [-1, 0, 1].map(k => k * TIP);
    const TIPV = TIP * (o0.tipGain > 0.4 && o0.tipGain < 1.6 ? o0.tipGain : 1), TIPS = [...new Set([-3, -2, -1, 0, 1, 2, 3].map(k => +Math.max(-0.5, Math.min(0.5, k * TIPV)).toFixed(3)))]; // (at most half the radius: the miscue limit)
    const init = () => [{ id: 0, x: cue.x, y: cue.y }].concat(objs.map(o => ({ id: o.n, x: o.x, y: o.y })));
    const run = (ang, v, a, b) => sim(init(), { angle: ang, speed: v, a, b }, P, { record: true, only: new Set([0]), maxT: 9 });
    const strokeOf = (p, a, b) => ({ tip: +b.toFixed(2), side: +a.toFixed(2), tips: Math.round(a / TIP), tipsV: Math.round(b / TIPV), sg: +SG.toFixed(3), tg: +TG.toFixed(3), power: p + 1, mph: +MPH[p].toFixed(1), speed: SPEED_WORD[p], word: WORD_I[p], wordBase: +LAD.base[WORD_I[p]].toFixed(2), kind: b < -0.1 ? 'draw' : b > 0.1 ? 'follow' : 'center' });
    function after(r) { const ht = r.hitAt ? r.hitAt.t : 0, pts = (r.paths[0] || []).filter(q => q[0] >= ht).map(q => [q[1], q[2]]); return pts; }
    // ---- the plan for A (V3.12): every kind of shot, with real percentages ----
    // Strokes run in the simulation; each candidate run again with a good amateur's errors (aim 0.2 degrees, speed 8%, tip
    // and side 0.05 of the radius) to count how often A goes in and where the cue ball ends: its percentage to make, and the
    // chance of the next shot from where it stops (the zone's percentages). Kinds: pot (straight at A), bank (A off one
    // cushion), kick (the cue ball off one or two cushions first) and safety (A hit, the cue ball and A left so the other
    // player has little). The best is shown first whatever its percentage (owner, Nov 9: there is always a shot); the best of
    // another kind is kept as the alternative. Jump shots are not planned.
    function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const gauss = r => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
    const runAll = (ang, v, a, b, balls) => sim(balls || init(), { angle: ang, speed: v, a, b }, P, { record: true, only: new Set([0, A.n]), maxT: 9 });
    // where the balls really are is known to about 0.3 in (V3.13, owner Nov 9: near straight in, a cut read left may be a cut
    // right, and follow then scratches). The player aims at the real balls, so in each repeated run of a pot or a bank the
    // balls are moved by that much and the aim taken to the moved ghost ball: the make hardly changes, the cut and so the cue
    // ball's way do, and a plan that only works with the positions exact loses its percentage
    // (V4.0: from the player's own table check with balls, its rms, when there is one: 0.28 in on Nov 17 22:43; without
    // one about twice that, 0.57 in on the same balls with the default outline, so the app sends 0.55)
    const POS_SD = o0.posSd > 0.1 && o0.posSd < 1 ? o0.posSd : 0.3;
    // V4.3: the speed error in the runs, from the player's own coached shots when there are enough (o0.speedSd: the spread of
    // how far their cue ball really went against the plan, as a speed); 8% until then. On Dec 27 13:35 the owner's made
    // shots on plan spread about 20% in speed: a leave that needs the speed exact (across the next shot's line) then counts
    // for less, and one that comes into the line for more, as the pattern-play books say (Kohler: "always come into the zone,
    // rather than across it")
    const SPEED_SD = o0.speedSd > 0.04 && o0.speedSd < 0.3 ? o0.speedSd : 0.08;
    const pathOf = (r, id, fromHit) => { const ht = fromHit && r.hitAt ? r.hitAt.t : -1, q = r.paths[id] || []; return q.filter(z => fromHit === false ? (!r.hitAt || z[0] <= r.hitAt.t) : z[0] >= ht).map(z => [z[1], z[2]]); };
    const mirror = (p, c) => c === 0 ? [2 * R - p[0], p[1]] : c === 1 ? [2 * (L - R) - p[0], p[1]] : c === 2 ? [p[0], 2 * R - p[1]] : [p[0], 2 * (W - R) - p[1]];
    // the other player's best chance after a safety: from where the cue ball stopped, on the lowest ball left, straight in
    function oppBest(r) {
      const fin = r.final, cb = fin.find(q => q.id === 0); if (!cb) return 1;
      const left = fin.filter(q => q.id !== 0 && ord.some(o => o.n === q.id)).sort((x, y) => x.id - y.id), T = left[0]; if (!T) return 0;
      const blk = (a, b, skip) => fin.some(q => !skip.includes(q.id) && segDist([q.x, q.y], a, b) < 2 * R - 0.05);
      let best = 0;
      P.pockets.forEach(pk => {
        const v = sub([pk.x, pk.y], [T.x, T.y]), vl = len(v); if (vl < 0.5 || blk([T.x, T.y], [pk.x, pk.y], [T.id])) return;
        const u = unit(v), G = [T.x - 2 * R * u[0], T.y - 2 * R * u[1]], aim = sub(G, [cb.x, cb.y]), dl = len(aim); if (dl < 2.2 * R || blk([cb.x, cb.y], G, [0, T.id])) return;
        const cut = Math.acos(Math.max(-1, Math.min(1, dot(unit(aim), u)))) / D2R; if (cut > 70) return;
        const nx = pk.corner ? (pk.x < L / 2 ? -1 : 1) / Math.SQRT2 : 0, ny = pk.corner ? (pk.y < W / 2 ? -1 : 1) / Math.SQRT2 : (pk.y < W / 2 ? -1 : 1), entry = Math.acos(Math.max(-1, Math.min(1, (v[0] * nx + v[1] * ny) / vl))) / D2R;
        if (entry > entryMax(pk, vl)) return;
        best = Math.max(best, pMake({ dl, cut }, { pk, dist: vl, entry }));
      });
      return best;
    }
    function searchA(out, zoneAt) {
      // (owner, Dec 28 18:27 shot 43, flagged for simulation review: the 9 banked off the end rail and rolled along the far
      // rail into the side pocket at about 68 degrees from straight in. The simulation drops any ball that comes near a
      // pocket's middle; a real side pocket turns away a ball that steep (its points stick out). So a ball that reaches a side
      // pocket must come in within entryMax of straight in, measured on its last straight run, as for direct pots)
      const sideOk = r => { const q = r.pocketed.find(z => z.id === A.n), pk = q && P.pockets[q.pocket]; if (!pk || pk.corner) return true;
        const ps = r.paths[A.n] || [], n = ps.length; let k = n - 2; while (k > 0 && Math.hypot(ps[k][1] - pk.x, ps[k][2] - pk.y) < 2.5) k--;
        let j = k - 1; while (j > 0 && Math.hypot(ps[k][1] - ps[j][1], ps[k][2] - ps[j][2]) < 3) j--; if (j < 0 || k < 1) return true;
        const u = unit([ps[k][1] - ps[j][1], ps[k][2] - ps[j][2]]); let h = j; while (h > 0 && dot(unit([ps[k][1] - ps[h - 1][1], ps[k][2] - ps[h - 1][2]]), u) > 0.997) h--;
        const ny = pk.y < W / 2 ? -1 : 1, entry = Math.acos(Math.max(-1, Math.min(1, u[1] * ny))) / D2R;
        return entry <= entryMax(pk, Math.hypot(pk.x - ps[h][1], pk.y - ps[h][2])); };
      const potted = r => r.pocketed.some(q => q.id === A.n) && !r.pocketed.some(q => q.id === 0) && r.firstHit === A.n && sideOk(r);
      // the next shot's chance from where the cue ball stopped (the zone), a little more coming in along the zone's line
      const nextQ = r => {
        const c = r.final.find(q => q.id === 0); if (!c) return 0;
        if (!zoneAt) { const rd = Math.min(c.x, L - c.x, c.y, W - c.y); return rd < 3 ? 0.9 : 1; }
        const z = zoneAt([c.x, c.y]), q = r.paths[0] || [], n = q.length; if (!z || n < 3) return z;
        const d = unit([q[n - 1][1] - q[n - 3][1], q[n - 1][2] - q[n - 3][2]]), rad = unit([c.x - Zb.x, c.y - Zb.y]);
        // into the line (owner, Nov 9), and not across it (V3.19, owner Nov 11: the pros rarely cross the next shot's line, even
        // on a hard shot; across it, the speed has to be exact)
        // (V4.4, owner Dec 27 23:10: the center of the table; from the middle most next shots are open, and a cue ball frozen on
        // a cushion means a raised cue: a little more for a stop near the middle, less against a cushion)
        const cen = Math.max(0, 1 - Math.hypot(c.x - L / 2, c.y - W / 2) / 30), rd = Math.min(c.x, L - c.x, c.y, W - c.y) - R;
        return Math.min(1, z * (0.75 + 0.25 * Math.abs(dot(d, rad))) * (crosses(r, [c.x, c.y]) ? 0.85 : 1) * (0.94 + 0.06 * cen) * (rd < 0.6 ? 0.85 : 1));
      };
      // the cue ball's way after the hit goes from one side of the next shot's line (its pocket through the next ball and on
      // back) to the other, more than 1.5 in each side
      const crosses = (r, stop) => {
        let zb = null, bv = 0; for (const z of zones) { const v = zv(z, stop); if (v > bv) { bv = v; zb = z; } } if (!zb) return false;
        const u = unit(sub([Zb.x, Zb.y], [zb.o.pk.x, zb.o.pk.y])), nn = [-u[1], u[0]], ht = r.hitAt ? r.hitAt.t : 0; let s0 = 0;
        for (const z of r.paths[0] || []) { if (z[0] < ht) continue; const v = [z[1] - Zb.x, z[2] - Zb.y]; if (dot(v, u) < -R) continue; const sd = dot(v, nn); if (Math.abs(sd) < 1.5) continue; const sg = Math.sign(sd); if (s0 && sg !== s0) return true; s0 = sg; }
        return false;
      };
      // simple strokes first: soft to medium, the tip near the middle, no side unless it pays; few cushions (Dr. Dave)
      // (V3.15: side spin and extra cushions cost a little, not a lot: coming into the line with spin or more rails is good
      // position play, owner Nov 9 21:33)
      // keep it simple (Dr. Dave's first pattern-play principle, BD Feb 2021: stop shots and natural roll first; avoid side
      // spin and extra cushions if you don't need them): a draw 3% less, each tip of side 3% less; extra cushions in railF.
      // Only a tie-breaker: when side, draw or cushions get better shape, the runs show it. (V3.19's own preference for soft
      // speeds is gone: the reason to play softer is that the pocket is bigger, which is in the make, see diff)
      // and minimize the cue ball's travel (Dr. Dave, BD June 2020: the further it goes, the harder it is to be accurate with
      // direction and distance): 3% less for every 4 ft it travels after the hit
      const travel = r => { const q = after(r); let d = 0; for (let i = 1; i < q.length; i++) d += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); return d; };
      const candFam = c => { const dl = c.s && c.s.dl ? c.s.dl : c.s && c.s.G ? len(sub(c.s.G, pt(cue))) : 20; return famOf(shotName(contactW(MPH[c.p] * 17.6, c.b, dl)), c.kind, c.s ? c.s.cut : null, o0.fam && o0.fam.split); };
      const simple = c => (c.b < -0.1 ? 0.97 : 1) * Math.pow(0.97, Math.abs(Math.round(c.a / TIP))) * (c.r ? Math.pow(0.97, travel(c.r) / 48) : 1);
      // a harder stroke is harder to make (V3.16, owner Nov 10: three tips of side with full draw on a thin cut is a hard make
      // even for a pro): the aim error grows with side spin (squirt and swerve the player has to allow for), with the tip far
      // from the middle and with speed past medium
      // (V3.19: a tip of side 0.18, was 0.3: the coached level uses some side for shape without it costing much of the make)
      // (V3.22: a bank or a kick multiplies the aim error, every cushion adding its own: Dr. Dave, avoid banks unless they are
      // the only option or very easy; Nov 16 18:02 rated a 2-rail kick at a ball frozen on the rail 76%)
      const KIND_D = { bank: 1.4, kick: 1.8, kick2: 2.5 };
      // (V4.4, owner Dec 27 23:10: low right across the whole table is a 600 player's shot, not a 300's: side spin costs more
      // the further the cue ball goes to the ball (squirt and swerve grow with distance), and a raised cue over a cushion makes
      // low, side and speed much harder; DIFF_K already makes hard strokes cost a weaker player more)
      const elev = c => { const d = c.rb != null ? c.rb : (c.rb = railBack(c.ang)); return Math.max(c.jk === 1 ? 0.6 : c.jk ? 0.3 : 0, Math.min(1, (4 - d) / 3)); };
      const diff = c => { const dl = c.s && c.s.dl ? c.s.dl : 30, e = elev(c), tk = Math.abs(Math.round(c.a / TIP));
        return (1 + DIFF_K * (0.18 * tk * (0.6 + dl / 45) + 1.2 * Math.max(0, Math.abs(c.b) - 0.25) + 0.12 * Math.max(0, c.p - 2) + e * (4 * Math.max(0, -c.b) + 0.35 * tk + 0.15 * Math.max(0, c.p - 2)))) * (KIND_D[c.kind] || 1); };
      const rails = pts => { let n = 0, on = false; for (const p of pts) { const at = p[0] < R + 0.25 || p[0] > L - R - 0.25 || p[1] < R + 0.25 || p[1] > W - R - 0.25; if (at && !on) n++; on = at; } return n; };
      // (V3.16, owner Nov 10: more cushions are good position play when they bring the cue ball into the line; their risk is
      // in the runs with the player's errors already, so no cost of their own)
      // (V3.20: extra cushions 3% each past the first, as a tie-breaker only: Dr. Dave, avoid extra rails if you don't need
      // them; Tom Ross, the best way to avoid a rail is often to hit it, and the cushion brakes the cue ball, which the runs
      // with the player's speed error reward)
      const railF = r => { const n = rails(after(r)); return n <= 1 ? 1 : Math.pow(0.97, n - 1); };
      // a candidate's percentages: N runs with the player's errors
      const mc = (c, N) => {
        let made = 0, q = 0, legal = 0, opp = 0;
        for (let i = 0; i < N; i++) {
          // (V3.29: the same errors for every candidate, run k of each drawing the same numbers: common random numbers, so two
          // strokes are compared on the same misses and the choice no longer turns on which got the luckier draws. Moving the
          // balls a quarter inch changed the stroke on 3 of 4 layouts before, Dec 27)
          const R0 = rng(7919 + 104729 * ((c.nN || 0) + i));
          // (the speed error grows past medium: shots near the top of the speed range are harder to control, Tom Ross)
          const ea = gauss(R0) * AIM_SD * diff(c), ev = 1 + gauss(R0) * SPEED_SD * (1 + 0.15 * Math.max(0, c.p - 2)), es = gauss(R0) * 0.05, et = gauss(R0) * 0.05;
          const r = runAll(c.ang + ea, MPH[c.p] * 17.6 * ev, c.a + es, Math.max(-0.55, Math.min(0.55, c.b + et)), c.init);
          if (c.kind === 'safety') { const ok = r.firstHit === A.n && !r.pocketed.some(z => z.id === 0) && (r.railAfter || r.pocketed.length); if (ok) { legal++; opp += oppBest(r); } continue; }
          // (V4.4, owner Dec 27 23:02: two-way shots, "if missed, would leave the object ball ... in position to be made by the
          // opponent, then you're selling out": after a miss, what the other player is left; a scratch is ball in hand)
          if (!potted(r)) { if (c.kind !== 'safety') { c.nMiss = (c.nMiss || 0) + 1; c.nMissOpp = (c.nMissOpp || 0) + (r.pocketed.some(z => z.id === 0) ? 1 : oppBest(r)); } continue; }
          made++;
          // the leave with the balls where they may really be (the make is the player's, who sees the real balls; the cut and
          // so the cue ball's way are what the app may have wrong): the same stroke on the moved balls, aimed at the moved ghost
          let rq = r;
          if ((c.kind === 'pot' || c.kind === 'bank') && c.o && c.o.pk) {
            const balls = (c.init || init()).map(q => ({ id: q.id, x: q.x + gauss(R0) * POS_SD, y: q.y + gauss(R0) * POS_SD })), a1 = balls.find(q => q.id === A.n), c1 = balls[0];
            const tgt = c.kind === 'bank' ? mirror([c.o.pk.x, c.o.pk.y], c.cu) : [c.o.pk.x, c.o.pk.y], u = unit(sub(tgt, [a1.x, a1.y])), G = [a1.x - 2 * R * u[0], a1.y - 2 * R * u[1]];
            const r2 = runAll(Math.atan2(G[1] - c1.y, G[0] - c1.x) + (c.da || 0) + ea, MPH[c.p] * 17.6 * ev, c.a + es, Math.max(-0.55, Math.min(0.55, c.b + et)), balls);
            rq = r2.pocketed.some(z => z.id === 0) ? null : r2; // a scratch there: no leave
          }
          // (V3.29: where the cue ball really ends up with the player's misses, for the landing area drawn round the stop)
          { const z = rq && rq.final.find(f => f.id === 0); if (z) { (c.stops || (c.stops = [])).push([z.x, z.y]); if (c.stops.length > 80) c.stops.shift(); } }
          q += rq ? nextQ(rq) : 0;
        }
        // (V3.15: runs added to the candidate's earlier ones, so the final check pools them rather than replacing them)
        c.nN = (c.nN || 0) + N; c.nMade = (c.nMade || 0) + made; c.nQ = (c.nQ || 0) + q; c.nLegal = (c.nLegal || 0) + legal; c.nOpp = (c.nOpp || 0) + opp;
        if (c.kind === 'safety') { c.legal = c.nLegal / c.nN; c.opp = c.nLegal ? c.nOpp / c.nLegal : 1; c.value = 0.35 * c.legal * (1 - c.opp) * simple(c); c.pMake = 0; c.pNext = 0; return c; }
        // offence first: a sure pot with a poor leave (0.6) still beats the best safety (0.5); a 50/50 pot does not
        // (V3.13, Nov 8 20:50: plans made the ball and left the cue ball out of the zone): the leave counts more
        // (V3.19, owner Nov 11: this is coaching, position first: the leave weighs 0.7, was 0.6; the make still multiplies all
        // of it, so a long shot at a low make is not taken for a good leave)
        // (V4.4, owner Dec 27 23:10: "if the shot is really easy, but the position is super hard ... that shot should become very
        // low": the leave's floor is 0.1, was 0.3; and a miss is worth what it leaves the other player, at a safety's weight)
        c.pMake = c.nMade / c.nN; c.pNext = c.nMade ? c.nQ / c.nMade : 0; c.missOpp = c.nMiss ? c.nMissOpp / c.nMiss : 1;
        c.value = c.pMake * (0.1 + 0.9 * c.pNext) * simple(c) * (c.rf || 1) + (1 - c.pMake) * 0.35 * (1 - c.missOpp) * simple(c);
        // V4.7: a family the player is still building (his makes in it low): its plans count a little less, so a forgiving
        // plan nearly as good is chosen instead; a family he is pushing counts in full (the pro shot)
        if (o0.fam && o0.fam.w) { const k = candFam(c), fw = o0.fam.w[k]; if (fw > 0.5 && fw < 1.2) c.value *= fw; }
        return c;
      };
      // the aim in the middle of the angles that pot it (V3.16: the first angle found that pots can sit at the edge, where
      // half the player's small errors miss; a player allows for throw by feel and aims at the middle)
      const centre = c => {
        const go = d => { const r = runAll(c.ang + d * D2R, MPH[c.p] * 17.6, c.a, c.b, c.init); return potted(r) ? r : null; };
        let lo = 0, hi = 0; for (let d = -0.05; d >= -0.8; d -= 0.05) { if (!go(d)) break; lo = d; } for (let d = 0.05; d <= 0.8; d += 0.05) { if (!go(d)) break; hi = d; }
        const m = (lo + hi) / 2; c.win = { lo: lo - m, hi: hi - m }; if (Math.abs(m) < 0.015) return c; const r = go(m); if (!r) return c;
        return Object.assign(c, { ang: c.ang + m * D2R, da: (c.da || 0) + m * D2R, r });
      };
      const all = [];
      // 1. straight at A: every pocket, tip, speed (the nominal stroke first; the aim nudged up to a degree for throw)
      const direct = [];
      for (const o of pA) {
        const s = shot(pt(cue), A, o, []); if (!s || s.cut > 75) continue;
        // a ball in the way by less than the doubt about where it is (0.45 in; Nov 9 20:32, the 1 "blocked" by the 4 by a
        // quarter inch, the player saw it clear): tried with that ball moved just clear, and the plan says "tight"
        let ini = null, tight = [];
        if (s.blk.length) {
          const a0 = pt(cue), b0 = s.G, d = unit(sub(b0, a0)), nrm = [-d[1], d[0]];
          if (s.blk.some(q => segDist(pt(q), a0, b0) < 2 * R - 0.45)) continue;
          ini = init(); for (const q of s.blk) { const side = Math.sign(dot(sub(pt(q), a0), nrm)) || 1, need = 2 * R + 0.05 - segDist(pt(q), a0, b0), z = ini.find(t => t.id === q.n); z.x += nrm[0] * side * need; z.y += nrm[1] * side * need; tight.push(q.n); }
        }
        const ang0 = Math.atan2(s.G[1] - cue.y, s.G[0] - cue.x);
        const back = [-Math.cos(ang0), -Math.sin(ang0)], side = q => { const d = [q.x - cue.x, q.y - cue.y], t = dot(d, back); return t > 0 && t < 9 ? Math.abs(d[0] * back[1] - d[1] * back[0]) : 99; };
        // (owner, Dec 28 02:19, of 17:21 shot 1: "I had full access to the cue ball. I didn't have to jack up": the pictures put
        // the 3 about 2.5 in off his cue line, the app 1.5 in, and near the far rail a ball's place is known to about an inch. A
        // ball clearly on the line (under 1.3 in, the shaft touches it) raises the cue; one just beside it (1.3 to 1.9 in) is a
        // maybe: nothing ruled out, a small cost for the bridge over or around it)
        const jackSide = Math.min(99, ...objs.map(side)), jack = jackSide < 1.3, jackSoft = !jack && jackSide < 1.9;
        if (jack) out.jacked = true;
        const rb0 = railBack(ang0); if (rb0 < 1.6) out.jacked = true;
        // (V4.4: a tip that changes nothing at the hit is not a different stroke: on a long soft shot extra follow or a little draw
        // has worn off into a rolling ball before the cue ball gets there, so "3 tips of follow" was a rolling ball; the plainer
        // tip is the same shot and is the one tried)
        const wasted = (v, b) => { if (Math.abs(b) < 1e-6) return false; const nb = Math.abs(b) <= TIPV + 1e-6 ? 0 : b - Math.sign(b) * TIPV; return Math.abs(contactW(v, b, s.dl) - contactW(v, nb, s.dl)) < 0.05; };
        // every speed, tip and side together (V3.15: side spin was tried only on the best three after the rest was chosen, so
        // spin to come into the line was hardly ever found). The aim that pots it (throw) found once for each speed and side
        // and tried first for the other tips
        for (const p of TRY) for (const a of SIDES) {
          let da0 = null;
          for (const b of TIPS) {
            // (cue raised over a ball behind: V4.7.1, Dec 28 17:21 shot 1, the 3 seven inches behind the cue ball ruled out every
            // draw, so the only plans rolled forward into the 4. Players do draw over a ball with a raised bridge; it is harder,
            // so it is allowed up to 1 tip at medium-hard and costed as a raised cue (elev); before, no draw and medium at most)
            if (jack && (b < -1.01 * TIPV || p > 3)) continue;
            if (rb0 < 1.6 && (b < -0.05 || Math.abs(a) > TIP + 1e-6 || p > 3)) continue; // (V4.4: frozen on a cushion, the same)
            if (wasted(MPH[p] * 17.6, b)) continue;
            if (p === 5 && Math.abs(b) < 1.5 * TIPV) continue; // (very hard only for a real draw or follow: two tips or more)
            for (const da of da0 == null ? [0, 0.5, -0.5, 1, -1, 1.5, -1.5] : [da0, da0 + 0.5, da0 - 0.5]) { const r = runAll(ang0 + da * D2R, MPH[p] * 17.6, a, b, ini); if (potted(r)) { da0 = da; direct.push({ kind: 'pot', o, s, ang: ang0 + da * D2R, da: da * D2R, p, a, b, r, init: ini, tight, jk: jack ? 1 : jackSoft ? 0.5 : 0, v0: nextQ(r) * railF(r) * (tight.length ? 0.9 : 1), rf: railF(r) * (tight.length ? 0.9 : 1) }); break; } }
          }
        }
      }
      const pre = c => c.v0 * simple(c);
      direct.sort((x, y) => pre(y) - pre(x));
      const top = direct.slice(0, 10).map(c => mc(centre(c), 10)); top.sort((x, y) => y.value - x.value);
      // cheating the pocket (V3.19, owner Nov 11): the best six also aimed at either side of the pocket, a quarter of the
      // window in from its edge: the cut a little thinner or fuller, the cue ball's way turned, less margin to make it
      const cutOfR = (r, ang) => { const q = pathOf(r, A.n, true); if (q.length < 2) return 0; const d = unit(sub(q[Math.min(q.length - 1, 3)], q[0])); return Math.acos(Math.max(-1, Math.min(1, dot(d, [Math.cos(ang), Math.sin(ang)])))); };
      for (const c of top.slice(0, 6)) {
        if (c.kind !== 'pot' || !c.win || c.win.hi - c.win.lo < 0.2) continue; const c0 = cutOfR(c.r, c.ang);
        for (const f of [0.25, 0.75]) {
          const d = c.win.lo + (c.win.hi - c.win.lo) * f, ang = c.ang + d * D2R, r = runAll(ang, MPH[c.p] * 17.6, c.a, c.b, c.init); if (!potted(r)) continue;
          top.push(mc({ kind: 'pot', o: c.o, s: c.s, ang, da: (c.da || 0) + d * D2R, p: c.p, a: c.a, b: c.b, r, init: c.init, tight: c.tight, rf: c.rf, cheat: cutOfR(r, ang) > c0 ? 'thinner' : 'fuller' }, 10));
        }
      }
      // the best three tried with a tip more side spin (three tips at most)
      for (const c of top.slice(0, 3)) { const k = Math.round(c.a / TIP); if (Math.abs(k) !== 2) continue; const a = Math.sign(k) * 3 * TIP;
        for (const da of [c.da / D2R, c.da / D2R + 0.5, c.da / D2R - 0.5, c.da / D2R + 1, c.da / D2R - 1]) { const ang = c.ang - c.da + da * D2R, r = runAll(ang, MPH[c.p] * 17.6, a, c.b, c.init); if (potted(r)) { top.push(mc({ kind: 'pot', o: c.o, s: c.s, ang, da: da * D2R, p: c.p, a, b: c.b, r, init: c.init, tight: c.tight, rf: railF(r) * (c.tight && c.tight.length ? 0.9 : 1) }, 12)); break; } }
      }
      all.push(...top);
      const bestPot = () => Math.max(0, ...all.filter(c => c.kind !== 'safety').map(c => c.value));
      // 2. banks: A off one cushion (the pocket mirrored in the cushion), the cue ball straight at its ghost
      if (bestPot() < 0.55) {
        const banks = [];
        P.pockets.forEach((pk, pi) => { for (let cu = 0; cu < 4; cu++) {
          if ((cu === 0 && pk.x < 1) || (cu === 1 && pk.x > L - 1) || (cu === 2 && pk.y < 1) || (cu === 3 && pk.y > W - 1)) continue;
          const m = mirror([pk.x, pk.y], cu), u = unit(sub(m, pt(A))), G = [A.x - 2 * R * u[0], A.y - 2 * R * u[1]];
          const tt = cu < 2 ? ((cu === 0 ? R : L - R) - A.x) / (m[0] - A.x) : ((cu === 2 ? R : W - R) - A.y) / (m[1] - A.y); if (!(tt > 0 && tt < 1)) continue;
          const hit = [A.x + (m[0] - A.x) * tt, A.y + (m[1] - A.y) * tt]; if (P.pockets.some(q => Math.hypot(q.x - hit[0], q.y - hit[1]) < 5)) continue;
          const aim = sub(G, pt(cue)); if (len(aim) < 2.5 * R || blockers(pt(cue), G, [A.n]).length) continue;
          if (Math.acos(Math.max(-1, Math.min(1, dot(unit(aim), u)))) / D2R > 60) continue;
          const ang0 = Math.atan2(aim[1], aim[0]);
          for (const p of [1, 2, 4]) for (const da of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) { const r = runAll(ang0 + da * D2R, MPH[p] * 17.6, 0, 0); if (potted(r)) { banks.push({ kind: 'bank', o: { pi, pk }, cu, s: { G, cut: 0 }, ang: ang0 + da * D2R, da: da * D2R, p, a: 0, b: 0, r, rf: railF(r) }); break; } }
        } });
        all.push(...banks.map(c => mc(centre(c), 10)));
      }
      // 3. kicks: the cue ball off one or two cushions to A's ghost (to pot it), or to A itself (to hit it)
      if (bestPot() < 0.4) {
        const targets = pA.map(o => ({ o, G: [A.x - 2 * R * o.u[0], A.y - 2 * R * o.u[1]] }));
        const kicks = [], tryKick = (Gm, o, k, rails2) => {
          const aim = sub(Gm, pt(cue)), ang0 = Math.atan2(aim[1], aim[0]);
          for (const p of [1, 2, 4]) for (const da of [0, 0.6, -0.6, 1.2, -1.2]) {
            const r = runAll(ang0 + da * D2R, MPH[p] * 17.6, 0, 0);
            if (potted(r)) { kicks.push({ kind: rails2 ? 'kick2' : 'kick', o, s: { G: Gm, cut: 0 }, ang: ang0 + da * D2R, p, a: 0, b: 0, r, rf: 1 }); return true; }
          }
          return false;
        };
        for (const t of targets) for (let cu = 0; cu < 4; cu++) tryKick(mirror(t.G, cu), t.o, cu, false);
        if (!kicks.length) for (const t of targets) for (const [c1, c2] of [[0, 2], [0, 3], [1, 2], [1, 3], [2, 0], [3, 0], [2, 1], [3, 1]]) tryKick(mirror(mirror(t.G, c1), c2), t.o, c1, true);
        all.push(...kicks.map(c => mc(centre(c), 10)));
      }
      // 4. safety: A hit softly, full or thin either side, straight or off a cushion when A cannot be seen; in the Coaching
      // test (runouts) only when no pot, bank or kick makes 40% (owner, Nov 9 20:32: three safeties rejected, a 70% pot there)
      // (V4.4, owner Dec 27 23:02: on a hard shot, show the safe option too: "here's the safe option ... but if I'm feeling
      // froggy ... it shows also what the bank would look like": safeties are tried when the best shot makes under 65%)
      const hardBest = Math.max(0, ...all.filter(c => c.kind !== 'safety').map(c => c.pMake || 0));
      if (hardBest < 0.65) {
        const safe = [], see = !blockers(pt(cue), pt(A), [A.n]).length;
        const aims = see ? [0, 1, -1].map(k => { const d = unit(sub(pt(A), pt(cue))), n = [-d[1], d[0]]; return [A.x + n[0] * k * 1.8, A.y + n[1] * k * 1.8]; }) : [0, 1, 2, 3].map(cu => mirror(pt(A), cu));
        for (const T of aims) { const aim = sub(T, pt(cue)), ang0 = Math.atan2(aim[1], aim[0]);
          for (const p of [0, 1, 2]) for (const b of [-0.2, 0, 0.2]) { const r = runAll(ang0, MPH[p] * 17.6, 0, b); if (r.firstHit === A.n && !r.pocketed.some(z => z.id === 0) && (r.railAfter || r.pocketed.length)) safe.push({ kind: 'safety', o: null, s: { G: T, cut: 0 }, ang: ang0, p, a: 0, b, r, v0: 1 - oppBest(r) }); } }
        safe.sort((x, y) => y.v0 - x.v0); all.push(...safe.slice(0, 4).map(c => mc(c, 8)));
      }
      if (!all.length) return null;
      all.sort((x, y) => y.value - x.value);
      // the best three again with more runs before one is picked (a small sample flatters the lucky one)
      // (V3.29: the best eight, so the near ties below are judged on the same number of runs)
      const fin = all.slice(0, 5).map(c => c.nN < 28 ? mc(c, 28 - c.nN) : c); fin.sort((x, y) => y.value - x.value); all.sort((x, y) => y.value - x.value);
      let w = fin[0];
      // the simplest stroke that does the job (V3.22, Nov 16 18:02: routine pots were planned at break speed round three or
      // four cushions, because simplicity was only a tie-breaker in a search for the best score). Dr. Dave's first pattern
      // play principle and Tom Ross: stop shots and natural roll first, more only when it is needed. Tiers: 0 stun, roll or
      // light draw up to medium-hard, no side, at most two cushions; 1 any draw or follow up to hard; 2 side spin, three
      // cushions; 3 anything. The simplest tier whose best is within 10% of the best of all is played.
      const tierOf = c => { if (c.kind !== 'pot') return 3; const tk = Math.abs(Math.round(c.a / TIP)), nr = rails(after(c.r));
        if (!tk && c.p <= 3 && c.b >= -1.5 * TIPV && nr <= 2) return 0; if (!tk && c.p <= 4 && nr <= 2) return 1; if (tk <= 2 && c.p <= 4 && nr <= 3) return 2; return 3; };
      if (w.kind === 'pot') {
        for (let t = 0; t < tierOf(w); t++) {
          const cs = all.filter(c => c.kind === 'pot' && tierOf(c) === t); if (!cs.length) continue;
          const b = cs.reduce((x, y) => (y.value > x.value ? y : x)); if (b.nN < 28) mc(b, 18);
          if (b.value >= 0.9 * w.value) { w = b; break; }
        }
      }
      // (V3.29: near ties go to the plainest stroke, in a fixed order: fewer tips of follow or draw, then of side, the speed
      // nearer medium, fewer cushions, no cheating the pocket. Strokes within 6% of each other are the same plan to a player;
      // which one scored a little higher turned on a quarter inch of where the balls were read, so the advice changed with it)
      if (w.kind === 'pot') {
        const tw = tierOf(w), cx = c => Math.abs(Math.round(c.b / TIPV)) + 1.5 * Math.abs(Math.round(c.a / TIP)) + 0.5 * Math.abs(c.p - 2) + 0.5 * Math.max(0, rails(after(c.r)) - 1) + (c.cheat ? 0.5 : 0);
        let best = w; for (const c of fin) { if (c.kind !== 'pot' || tierOf(c) > tw || c.value < 0.94 * w.value) continue; if (cx(c) < cx(best) - 1e-9) best = c; }
        w = best;
      }
      const tierW = tierOf(w);
      // (V3.18: of the strokes within 5% of the best, of its kind, the one whose stop is nearest the middle of the good stretch
      // of its line from the next ball: speed a little off either way still leaves it good)
      // (only strokes stopping within 14 in of the best one's stop: the same leave at a better speed, not another plan)
      if (zoneAt && w.kind !== 'safety') {
        const stopOf = c => { const z = c.r.final.find(q => q.id === 0); return z ? [z.x, z.y] : null; }, s0 = stopOf(w);
        // (along the zone of the pocket that leave is best for: the next ball's pocket stays the same)
        const zb = s0 ? zones.reduce((b, z) => (zv(z, s0) > zv(b, s0) ? z : b), zones[0]) : null;
        if (s0 && zb) { const cB = [Zb.x, Zb.y], run = lineRun(cB, Math.atan2(s0[1] - cB[1], s0[0] - cB[0]), p => zv(zb, p));
          if (run) { let bd = 1e9; for (const c of fin.concat(all)) { if (c.kind !== w.kind || c.value < 0.95 * w.value || tierOf(c) > tierW || Math.abs(c.b - w.b) > 1e-6 || Math.abs(c.a - w.a) > 1e-6) continue; const p = stopOf(c); if (!p || Math.hypot(p[0] - s0[0], p[1] - s0[1]) > 14) continue; const d = Math.hypot(p[0] - run.mid[0], p[1] - run.mid[1]); if (d < bd) { bd = d; w = c; } } } }
      }
      const alt = fin.concat(all).find(c => c.kind !== w.kind);
      // the safe option beside a hard shot: the best safety when it is within a fifth of the plan's value (shown as a thin line)
      const safeAlt = () => { if (w.kind === 'safety' || w.pMake >= 0.65) return null; const sf = all.filter(c => c.kind === 'safety').sort((x, y) => y.value - x.value)[0];
        if (!sf || sf.value < 0.8 * w.value) return null; const z = sf.r.final.find(q => q.id === 0), ob = pathOf(sf.r, A.n, true);
        return { pts: after(sf.r), pre: pathOf(sf.r, 0, false), ob, p: z ? [z.x, z.y] : null, stroke: strokeOf(sf.p, sf.a, sf.b), opp: +sf.opp.toFixed(2), value: +sf.value.toFixed(3) }; };
      // the band of the cue ball's path: the same stroke aimed to the inside and to the outside of the pocket (A still in)
      let lo = null, hi = null, dlo = 0, dhi = 0;
      if (w.kind !== 'safety') for (let d = -2; d <= 2.001; d += 0.25) { const r = runAll(w.ang + d * D2R, MPH[w.p] * 17.6, w.a, w.b, w.init); if (!potted(r)) continue; if (!lo) { lo = r; dlo = d; } hi = r; dhi = d; }
      // which edge is the thinner hit (V3.14, owner Nov 9: the labels read backwards): the run whose object ball leaves at the
      // bigger angle to the cue ball's line, the cut (thinner = overcut); the cue ball's own turn says nothing (with stun a
      // thinner hit turns it less)
      const cutOf = (r, ang) => { const q = pathOf(r, A.n, true); if (q.length < 3) return 0; const d = unit(sub(q[Math.min(q.length - 1, 4)], q[0])); return Math.acos(Math.max(-1, Math.min(1, dot(d, [Math.cos(ang), Math.sin(ang)])))); };
      const fanThin = lo && hi && lo !== hi ? (cutOf(lo, w.ang + dlo * D2R) > cutOf(hi, w.ang + dhi * D2R) ? 0 : 1) : null;
      const c0 = w.r.final.find(q => q.id === 0);
      // every other ball the stroke moves (V3.22, owner Nov 16: if the cue ball is going to hit another ball, show it): the
      // whole stroke once more with every ball's path kept
      const full = sim(w.init || init(), { angle: w.ang, speed: MPH[w.p] * 17.6, a: w.a, b: w.b }, P, { record: true, maxT: 9 }), others = [];
      for (const id of Object.keys(full.paths)) { const n = +id; if (n === 0 || n === A.n) continue; const q = full.paths[id]; if (q.length < 2) continue; const a0 = q[0], a1 = q[q.length - 1]; if (Math.hypot(a1[1] - a0[1], a1[2] - a0[2]) < 0.8) continue; others.push({ n, pts: q.map(z => [z[1], z[2]]), in: full.pocketed.some(z => z.id === n) }); }
      const alts = all.slice(0, 4).map(c => ({ kind: c.kind, pocket: c.o ? c.o.pi : null, tip: +c.b.toFixed(2), side: +c.a.toFixed(2), tips: Math.round(c.a / TIP), power: c.p + 1, speed: SPEED_WORD[c.p], make: +c.pMake.toFixed(2), next: +c.pNext.toFixed(2), value: +c.value.toFixed(3), fam: c.kind === 'safety' ? 'safety' : candFam(c) }));
      // (V3.29) where the cue ball ends with the player's misses (the made runs): an ellipse a standard deviation round the
      // middle, so the screen shows a place, not a line that only an exact stroke follows; and what the stroke is for, for the
      // words: how far the cue ball travels after the hit, how many cushions, and whether it crosses the next shot's line
      let land = null; if (w.stops && w.stops.length >= 6) { const n = w.stops.length, mx = w.stops.reduce((a, z) => a + z[0], 0) / n, my = w.stops.reduce((a, z) => a + z[1], 0) / n;
        let sxx = 0, syy = 0, sxy = 0; for (const z of w.stops) { sxx += (z[0] - mx) ** 2; syy += (z[1] - my) ** 2; sxy += (z[0] - mx) * (z[1] - my); } sxx /= n; syy /= n; sxy /= n;
        const tr = (sxx + syy) / 2, dt = Math.sqrt(Math.max(0, ((sxx - syy) / 2) ** 2 + sxy * sxy)); land = { c: [+mx.toFixed(1), +my.toFixed(1)], a: +Math.sqrt(tr + dt).toFixed(1), b: +Math.sqrt(Math.max(0, tr - dt)).toFixed(1), ang: +(0.5 * Math.atan2(2 * sxy, sxx - syy)).toFixed(3), n }; }
      const wStop = w.r.final.find(q => q.id === 0), why = w.kind === 'safety' ? null : { travel: Math.round(travel(w.r)), rails: rails(after(w.r)), crosses: !!(zoneAt && wStop && crosses(w.r, [wStop.x, wStop.y])) };
      return { land, why, kind: w.kind, val: w.value, pocket: w.o ? w.o.pi : null, cut: Math.round(w.s.cut || 0), ghost: w.s.G, pts: after(w.r), pre: w.kind === 'kick' || w.kind === 'kick2' ? pathOf(w.r, 0, false) : null, ob: w.kind !== 'safety' ? pathOf(w.r, A.n, true) : null, tight: w.tight && w.tight.length ? w.tight : null,
        stroke: Object.assign(strokeOf(w.p, w.a, w.b), { hard: w.kind === 'safety' ? false : w.pMake < 0.6 || w.pNext < 0.5, jacked: !!out.jacked }, w.cheat ? { cheat: w.cheat } : {}, (() => { const dl = w.s && w.s.dl ? w.s.dl : w.s && w.s.G ? len(sub(w.s.G, pt(cue))) : 20, wh = contactW(MPH[w.p] * 17.6, w.b, dl); return { name: shotName(wh), wHit: +wh.toFixed(2), fam: famOf(shotName(wh), w.kind, w.s ? w.s.cut : null, o0.fam && o0.fam.split) }; })()),
        safe: safeAlt(), missOpp: w.missOpp != null ? +w.missOpp.toFixed(2) : null,
        sim: { ang: +w.ang.toFixed(5), v: +(MPH[w.p] * 17.6).toFixed(2), a: w.a, b: w.b, railMu: P.railMu, rollDec: P.rollDec, cushionRoll: P.cushionRoll, pocketSpeed: P.pocketSpeed },
        fan: lo && hi && lo !== hi ? [after(lo), after(hi)] : null, fanThin, others, tier: tierW, p: c0 ? [c0.x, c0.y] : null, make: +w.pMake.toFixed(2), next: +w.pNext.toFixed(2), legal: w.legal != null ? +w.legal.toFixed(2) : null, opp: w.opp != null ? +w.opp.toFixed(2) : null,
        zone: +w.pNext.toFixed(2), robust: +w.pMake.toFixed(2), alts, alt: alt ? { kind: alt.kind, make: +alt.pMake.toFixed(2), value: +alt.value.toFixed(2) } : null };
    }
    // The good stretch of a line from the next ball (V3.18): every inch out from the ball to the cushion, the zone's value;
    // the run of good values (within 0.25 of the line's best and 60%+, or 80% of the best when that is under 60%) holding
    // the best one, and its middle: where to send the cue ball, so a little long or short still leaves it good (owner, Nov 10:
    // "pick the median")
    function lineRun(c, a0, q) {
      const at = r => [c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0)], rs = [];
      for (let r = 2 * R + 0.5; r <= 80; r += 1) { const p = at(r); if (p[0] < R || p[0] > L - R || p[1] < R || p[1] > W - R) break; rs.push([r, q(p)]); }
      if (!rs.length) return null; let bi = 0; rs.forEach((v, k) => { if (v[1] > rs[bi][1]) bi = k; }); const Qm = rs[bi][1]; if (Qm <= 0) return null;
      const T = Qm >= 0.6 ? Math.max(0.6, Qm - 0.25) : Qm * 0.8; let k0 = bi, k1 = bi;
      while (k0 > 0 && rs[k0 - 1][1] >= T) k0--; while (k1 < rs.length - 1 && rs[k1 + 1][1] >= T) k1++;
      const r0 = rs[k0][0], r1 = rs[k1][0], rm = (r0 + r1) / 2;
      return { r0, r1, rm, T, Qm, mid: at(rm), at };
    }
    // The zone as a fan from the next ball (V3.18, owner Nov 10: long, showing how good it is further out and how it narrows
    // nearer the ball), in rings along the good stretch of its line.
    // V3.25 (owner, Nov 18: "a line, and then there's green on both sides of that line. What I really would like is the ideal
    // line for potting the next object ball to get shape on the following object ball, but then green on the side where
    // you're still on the correct side of the ball, but it's a little more difficult, and yellow on the opposite side ... just
    // the yellow showing, this is still workable, but outside of that you're going to have to make a different shot"):
    //  - the line is the ideal one: of every direction from the next ball within 60 degrees of straight in (the line from its
    //    pocket through it and on back), the one whose good stretch is best (smoothed over 5 degrees); the planned leave's own
    //    direction when that is within 0.03 of it, so the line and the target agree;
    //  - green on the correct side: more angle on the next ball than the ideal, out to where the next shot stops being good.
    //    More angle is the safe side (billiard theory: stay on the correct side of the ball; with angle the cue ball moves
    //    naturally, a thinner pot is the cost);
    //  - yellow on the other side: less angle, toward straight in, where the shot still works but takes more stroke (draw or
    //    follow to move the cue ball), with a lower bar; it stops at straight in, past which is the wrong side;
    //  - when the ideal is about straight in (under 5 degrees), green goes on the side that is better.
    // Each ring at most 30 degrees each way. The target (the white ring) stays the middle of the good stretch on the planned
    // leave's own line: where this stroke sends the cue ball.
    function zoneFan(Bb, sp) {
      if (!sp || !bestZ || !Bb) return null;
      const c = [Bb.x, Bb.y], d0 = Math.hypot(sp[0] - c[0], sp[1] - c[1]), asp = Math.atan2(sp[1] - c[1], sp[0] - c[0]); if (d0 < 2 * R + 1) return null;
      const q = p => zv(bestZ, p), pAt = (a, r) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
      const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
      const pk = bestZ.o.pk, back = Math.atan2(Bb.y - pk.y, Bb.x - pk.x); // straight in, on back from the ball
      // (on the planned leave's side of straight in only, when it has one: the other side is another route to the ball after,
      // and the white ring would sit outside the fan; seen on Nov 17 22:50's layouts)
      const sideP = Math.abs(wrap(asp - back)) < 3 * D2R ? 0 : Math.sign(wrap(asp - back));
      const prof = []; for (let d = -60; d <= 60; d++) { const run = sideP && Math.sign(d) === -sideP ? null : lineRun(c, back + d * D2R, q); prof.push(run ? run.Qm : 0); }
      const sm = prof.map((v, i) => { let s0 = 0, n = 0; for (let k = -2; k <= 2; k++) if (prof[i + k] != null) { s0 += prof[i + k]; n++; } return s0 / n; });
      let bi = 0; sm.forEach((v, i) => { if (v > sm[bi]) bi = i; });
      const jsp = Math.round(wrap(asp - back) / D2R) + 60;
      const a0 = sm[bi] <= 0 || (jsp >= 0 && jsp < sm.length && sm[jsp] >= sm[bi] - 0.03) ? asp : back + (bi - 60) * D2R;
      const run = lineRun(c, a0, q), runSp = a0 === asp ? run : lineRun(c, asp, q); if (!run) return null;
      let { r0, r1 } = run; if (r1 - r0 < 4) { r0 = Math.max(2 * R + 0.5, r0 - 2); r1 += 2; }
      const phi = wrap(a0 - back); let s = Math.sign(phi) || 1;
      if (Math.abs(phi) < 5 * D2R) { let gp = 0, gm = 0; for (let k = 3; k <= 15; k += 3) { gp += q(pAt(a0 + k * D2R, run.rm)); gm += q(pAt(a0 - k * D2R, run.rm)); } s = gp >= gm ? 1 : -1; }
      const Tg = run.T, Ty = Math.max(0.5, Tg - 0.12), yMax = Math.abs(phi) < 5 * D2R ? 30 : Math.min(30, Math.floor(Math.abs(phi) / D2R));
      const N = Math.max(3, Math.min(10, Math.round((r1 - r0) / 4))), rings = []; let G = 0, Y = 0;
      for (let k = 0; k < N; k++) {
        const ra = r0 + (r1 - r0) * k / N, rb = r0 + (r1 - r0) * (k + 1) / N, rm = (ra + rb) / 2; let g = 0, y = 0;
        for (let d = 1; d <= 30; d++) { if (q(pAt(a0 + s * d * D2R, rm)) >= Tg) g = d; else break; }
        for (let d = 1; d <= yMax; d++) { if (q(pAt(a0 - s * d * D2R, rm)) >= Ty) y = d; else break; }
        g = Math.max(g, 1.5); G = Math.max(G, g); Y = Math.max(Y, y);
        rings.push({ green: sector(c, ra, rb, a0, a0 + s * g * D2R, L, W, R), yellow: y ? sector(c, ra, rb, a0 - s * y * D2R, a0, L, W, R) : null, q: +q(pAt(a0, rm)).toFixed(2), g, y, ra: +ra.toFixed(1), rb: +rb.toFixed(1), r: +rm.toFixed(1) });
      }
      return { rings, line: [pAt(a0, r0), pAt(a0, r1)], from: c, a0, s, back, phi: Math.round(phi / D2R), spot: sp, ideal: runSp ? runSp.mid : run.mid, g: G, y: Y, r0: +r0.toFixed(1), r1: +r1.toFixed(1), rm: +run.rm.toFixed(1), q0: +q(sp).toFixed(2), qmax: +run.Qm.toFixed(2), onLine: a0 === asp };
    }
    // no clean pot on the lowest ball at all (V3.11.2, Nov 8 20:24: every pocket blocked or the cut too thin; the screen
    // showed nothing and the player could not tell what the plan wanted): said so
    function noShot(out) { if (inHand || (out.path && out.path.stroke)) return; out.noShot = { n: A.n, why: pA.length ? 'thin' : 'blocked' }; }
    // no shape to play for (the last ball, or no zone): still the shot line and a stroke that makes it
    function finishA(out) {
      const o = pA.find(q => q.pi === out.A.pocket), s = o ? shot(pt(cue), A, o, []) : null;
      const pl = sim && !inHand ? searchA(out, null) : null; if (!pl && !s) return;
      out.path = pl ? { sim: pl.sim, safe: pl.safe || null, missOpp: pl.missOpp, land: pl.land, why: pl.why, shot: pl.kind, ghost: pl.ghost, pts: pl.pts, pre: pl.pre, ob: pl.ob, kind: pl.stroke.kind, s: pl.stroke.tip, cut: pl.cut, stroke: pl.stroke, fan: pl.fan, others: pl.others || [], tier: pl.tier, p: pl.p, make: pl.make, next: pl.next, legal: pl.legal, opp: pl.opp, alts: pl.alts, alt: pl.alt, noShape: true } : { ghost: s.G, pts: [], cut: Math.round(s.cut), noShape: true };
      if (pl && pl.pocket != null) out.A.pocket = pl.pocket;
    }
    const out = { L, W, R, order: ord.map(o => o.n), A: { n: A.n, pocket: null }, B: B ? { n: B.n, pocket: null } : null, C: C ? { n: C.n, pocket: null } : null, step: STEP, nx, ny, origin: [R, R], cells: null, path: null, spot: null, route: null };
    const pA = pocketsFor(A, []);
    const easiestA = () => { let best = null; for (const o of pA) { const s = shot(pt(cue), A, o, []); if (s && !s.blk.length && s.cut <= 70 && (!best || s.ease > best.e)) best = { e: s.ease, pi: o.pi }; } return best ? best.pi : pA.length ? pA[0].pi : null; };
    out.inHand = inHand;
    if (!B && !inHand) { out.A.pocket = easiestA(); finishA(out); noShot(out); out.ms = Date.now() - t0; return out; }
    // the zone, for each of the ball's pockets; keep the pocket with the biggest, best zone
    const pB = pocketsFor(Zb, goneZ); let bestZ = null; const zones = [];
    for (const o of pB) {
      const g = new Int8Array(nx * ny), sc = new Float32Array(nx * ny); let n = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const X = [cx(i), cy(j)]; if (!free(X[0], X[1])) continue;
        const s = shot(X, Zb, o, goneZ); if (!s) continue;
        if (s.blk.length) { g[j * nx + i] = 4; continue; } // grey: in the way
        if (s.cut > 60) continue;
        let posC = 1; if (Ub) { posC = 0; for (const r of exits(s, o, goneU)) { if (r.pts.scratch) continue; const v = pathValue(r); if (v > posC) posC = v; } }
        // the chance of making it and being on the next one: the make, times how well it leaves the ball after (the wrong side
        // about half), less straight in (no control of the cue ball) and on a cushion (the cue raised)
        const rd = Math.min(X[0], L - X[0], X[1], W - X[1]), rail = rd < 2.5 ? 0.8 : rd < 4.5 ? 0.93 : 1;
        // and closer is better (V3.18, owner Nov 10: plans left the cue ball 4-5 ft away, a 90% make at the coached level, so
        // near and far looked alike): up to 30 in from the ball is best, 6 ft away counts half (the next speed is harder to
        // judge from far), under 5 in is cramped
        // (and the object ball's own run: past 3 ft to the pocket the speed for the next position is harder to judge too)
        // (V3.20, from the sources, see DESIGN NOTES: no source gives a best distance; the next shot's margin shrinks with its
        // distances, which the make percentage carries (Dr. Dave, BD Nov 2004). Only a cue ball almost touching the next ball
        // is cramped: no room to stroke through, a double hit)
        const comfort = s.dl < 5 ? 0.8 : 1;
        const v = pMake(s, o) * (Ub ? 0.55 + 0.45 * posC : 1) * (s.cut < 6 ? 0.9 : 1) * rail * comfort;
        sc[j * nx + i] = v; g[j * nx + i] = 9; n++; // graded below
      }
      const worth = Array.from(sc).sort((a, b) => b - a).slice(0, Math.round(150 / (STEP * STEP))).reduce((a, b) => a + b, 0);
      const z = { o, g, sc, worth }; zones.push(z); if (!bestZ || worth > bestZ.worth) bestZ = z;
    }
    if (!bestZ) { if (!inHand) { out.A.pocket = easiestA(); finishA(out); noShot(out); } out.ms = Date.now() - t0; return out; }
    // every pocket's zone graded against the best spot of all (V3.11: position counts for whichever pocket the ball is then
    // played in; the plan's pocket for it is the one the planned stroke leaves it best for)
    // the owner's bands (Nov 9): 1 green 90%+, 5 light green 80-90, 2 yellow 60-80, 3 red 50-60, 6 under 50; 4 a ball in the way
    for (const z of zones) for (let k = 0; k < nx * ny; k++) if (z.g[k] === 9) { const q = z.sc[k]; z.g[k] = q >= 0.9 ? 1 : q >= 0.8 ? 5 : q >= 0.6 ? 2 : q >= 0.5 ? 3 : 6; }
    const zv = (z, p) => { const k = idx(p); if (k < 0) return 0; const g = z.g[k]; return g && g !== 4 ? z.sc[k] : 0; };
    const zoneAt = p => Math.max(0, ...zones.map(z => zv(z, p))); out.zoneAt = null;
    // A, the ball being shot (V3.11, owner Nov 9: the plans asked for strokes that could not be played): real strokes tried
    // in the physics simulation (core.js simulate: tip height, side spin, speed, throw, cushions), each pocket the ball can
    // go in, power 1-10; kept only when the ball goes in and the cue ball stays up; scored on where the cue ball stops in the
    // zone, the same stroke with small mistakes (aim, speed, tip), and how simple it is (soft to medium, near the middle)
    let pl = null;
    if (!inHand && sim) pl = searchA(out, zoneAt);
    else if (!inHand) { // (no simulation given: the old ray model)
      for (const o of pA) {
        const s = shot(pt(cue), A, o, []); if (!s || s.blk.length || s.cut > 60) continue;
        for (const r of exits(s, o, [A.n])) {
          if (r.pts.scratch) continue; let inG = 0, first = -1, last = -1, along = 0;
          r.pts.forEach((q, i) => { const k = idx(q); if (k >= 0 && bestZ.g[k] === 1) { if (first < 0) first = i; inG++; last = i;
            if (i) { const d = unit(sub(q, r.pts[i - 1])), rad = unit(sub(q, pt(B))); along += 0.35 + 0.65 * Math.abs(dot(d, rad)); } } });
          if (!inG) continue;
          const val = Math.min(along, 16) * (s.ease / 0.6) * spinF(r) * Math.exp(-first / 40) * speedF(r, (first + last) / 2);
          if (!pl || val > pl.val) pl = { val, pocket: o.pi, cut: Math.round(s.cut), kind: r.kind, s: r.s, vf: r.vf, ghost: s.G, pts: r.pts.slice(0, Math.round((first + last) / 2) + 1), stroke: stroke(r.s, r.vf, Math.round((first + last) / 2)) };
        }
      }
    }
    if (!inHand && pl && pl.p) { let bz = bestZ, bv = zv(bestZ, pl.p); for (const z of zones) { const v = zv(z, pl.p); if (v > bv + 1e-6) { bv = v; bz = z; } } bestZ = bz; }
    out.cells = bestZ.g; if (inHand) out.A.pocket = bestZ.o.pi; else out.B.pocket = bestZ.o.pi;
    if (!inHand) {
      out.A.pocket = pl ? pl.pocket : easiestA();
      if (pl) out.path = { sim: pl.sim, safe: pl.safe || null, missOpp: pl.missOpp, land: pl.land, why: pl.why, shot: pl.kind, ghost: pl.ghost, pts: pl.pts, pre: pl.pre, ob: pl.ob, kind: pl.stroke.kind, s: pl.stroke.tip, cut: pl.cut, stroke: pl.stroke, fan: pl.fan || null, fanThin: pl.fanThin, others: pl.others || [], tier: pl.tier, tight: pl.tight, p: pl.p, make: pl.make, next: pl.next, legal: pl.legal, opp: pl.opp, zone: pl.zone, robust: pl.robust, alts: pl.alts, alt: pl.alt };
      else finishA(out);
    }
    // the zone's spot the plan aims for, the shot on B from there and where the cue ball goes on to for C
    // the zone's good spots: green and light green (80%+), else the best there are (V3.12)
    let greens = []; for (let k = 0; k < nx * ny; k++) if (bestZ.g[k] === 1 || bestZ.g[k] === 5) greens.push([cx(k % nx), cy(Math.floor(k / nx)), bestZ.sc[k]]);
    if (!greens.length) { for (let k = 0; k < nx * ny; k++) if (bestZ.g[k] && bestZ.g[k] !== 4) greens.push([cx(k % nx), cy(Math.floor(k / nx)), bestZ.sc[k]]); greens = greens.sort((a, b) => b[2] - a[2]).slice(0, 30); }
    let sp = null;
    if (!inHand && pl && pl.p) sp = [pl.p[0], pl.p[1], 1]; // the perfect spot: where the planned stroke stops
    else if (inHand) { const d = q => Math.hypot(q[0] - A.x, q[1] - A.y); sp = greens.sort((a, b) => b[2] * Math.exp(-d(b) / 40) - a[2] * Math.exp(-d(a) / 40))[0]; }
    else if (pl) { // the best-graded spot within 6 in of where the planned path stops, inside the green
      const m = pl.pts[pl.pts.length - 1], d = q => Math.hypot(q[0] - m[0], q[1] - m[1]), inner = q => { const i = Math.floor((q[0] - R) / STEP), j = Math.floor((q[1] - R) / STEP); return [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => { const ii = i + a, jj = j + b; return ii >= 0 && jj >= 0 && ii < nx && jj < ny && bestZ.g[jj * nx + ii] === 1; }); };
      const close = greens.filter(q => d(q) <= 6 && inner(q)); sp = close.length ? close.sort((a, b) => b[2] - a[2])[0] : greens.sort((a, b) => d(a) - d(b))[0]; }
    else sp = greens.sort((a, b) => b[2] - a[2])[0];
    if (sp) {
      const X = [sp[0], sp[1]], s2 = shot(X, Zb, bestZ.o, goneZ); out.spot = X; if (s2) (inHand ? out.A : out.B).cut = Math.round(s2.cut);
      if (inHand && s2) out.path = { ghost: s2.G, pts: [], inHand: true, make: +pMake(s2, bestZ.o).toFixed(2), next: +zv(bestZ, X).toFixed(2) };
      if (Ub && s2) {
        let br = null, bv = -1; for (const r of exits(s2, bestZ.o, goneU)) { if (r.pts.scratch) continue; const v = pathValue(r); if (v > bv) { bv = v; br = r; } }
        if (br) {
          let stop = Math.min(3, br.pts.length - 1), sv = -1; br.pts.forEach((q, i) => { if (i < 3) return; const v = cAt(q) * Math.exp(-i / 70) * speedF(br, i); if (v > sv) { sv = v; stop = i; } });
          out.route = { ghost: s2.G, pts: br.pts.slice(0, stop + 1), kind: br.kind, s: br.s };
          const end = br.pts[stop]; let cl = null; // (Dec 27 19:52, twice: a route under four points had no point 3 and the plan stopped with an error)
          if (end) for (const o of pocketsFor(Ub, goneU)) { const s3 = shot(end, Ub, o, goneU); if (s3 && !s3.blk.length && (!cl || s3.ease > cl.e)) cl = { e: s3.ease, pi: o.pi, cut: Math.round(s3.cut) }; }
          if (cl) { const tgt = inHand ? out.B : out.C; tgt.pocket = cl.pi; tgt.cut = cl.cut; }
        }
      }
    }
    if (C && out.C.pocket == null) { const pC = pocketsFor(C, [A.n, B.n]); if (pC.length) out.C.pocket = pC.sort((a, b) => a.dist - b.dist)[0].pi; }
    if (inHand && B && out.B.pocket == null) { const pq = pocketsFor(B, [A.n]); if (pq.length) out.B.pocket = pq.sort((a, b) => a.dist - b.dist)[0].pi; }
    out.shapes = shapes(out, Zb);
    out.zoneFan = zoneFan(Zb, out.spot); out.target = out.zoneFan ? out.zoneFan.ideal : out.spot;
    noShot(out);
    // V3.29 (owner, Dec 27: the coach should always say the stroke): ball in hand gave the spot and no stroke. The same plan
    // again with the cue ball on that spot, for the stroke from there
    if (inHand && out.spot && sim && !o0.inner) {
      const r2 = plan(balls.filter(b => b.n !== 0).concat([{ n: 0, x: out.spot[0], y: out.spot[1] }]), P, Object.assign({}, o0, { inHand: false, inner: true }));
      if (r2 && r2.path && r2.path.stroke) { out.path = Object.assign({}, r2.path, { inHand: true, make: r2.path.make, next: r2.path.next }); out.A.pocket = r2.A.pocket; }
    }
    out.ms = Date.now() - t0;
    return out;
  }
  // The zones as straight-edged shapes for drawing (owner, Nov 9: natural straight lines, not squares): each area's connected
  // pieces of cells, and round them the convex outline of the cells' corners. Green: the piece holding the spot, with the
  // pieces near it; red: its biggest piece; in the way: each piece. In table inches.
  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (pts.length < 3) return pts;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function pieces(pl, want) {
    const { nx, ny, step, origin, cells } = pl, seen = new Uint8Array(cells.length), out = [];
    for (let k = 0; k < cells.length; k++) {
      if (seen[k] || !want.includes(cells[k])) continue; const q = [k], ks = []; seen[k] = 1;
      while (q.length) { const c = q.pop(); ks.push(c); const i = c % nx, j = Math.floor(c / nx);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj, n = b * nx + a; if (a < 0 || b < 0 || a >= nx || b >= ny || seen[n] || !want.includes(cells[n])) continue; seen[n] = 1; q.push(n); } }
      const corners = []; for (const c of ks) { const x = origin[0] + (c % nx) * step, y = origin[1] + Math.floor(c / nx) * step; corners.push([x, y], [x + step, y], [x, y + step], [x + step, y + step]); }
      const cx0 = corners.reduce((a, p) => a + p[0], 0) / corners.length, cy0 = corners.reduce((a, p) => a + p[1], 0) / corners.length;
      out.push({ n: ks.length, ks, poly: hull(corners), c: [cx0, cy0] });
    }
    return out;
  }
  // the stroke for a planned cue-ball path: where the tip meets the cue ball (up for follow, down for draw: a natural roll is
  // about 2/5 of the radius above the middle) and the power, 1-10 (4: a medium stroke, about 40 in of travel leaving at half
  // the hit's speed); from the spin s, the speed the cue ball leaves at (vf, of the hit's) and how far it travels (d, in)
  function stroke(sp, vf, d) {
    const tip = Math.max(-0.6, Math.min(0.6, sp * 0.4)), q = Math.sqrt(Math.max(4, d) / 40) / (Math.max(0.05, vf) / 0.5);
    return { tip: +tip.toFixed(2), side: 0, power: Math.max(1, Math.min(10, Math.round(q * 4))), kind: sp < -0.1 ? 'draw' : sp > 0.1 ? 'follow' : 'stun' };
  }
  // the zone as a cone fanning out from the next ball (owner, Nov 9): as wide as the green seen from that ball, from its
  // nearest to its far reach; the outer tenth on each side yellow (still good, but harder to make and to get on from), and
  // the ideal line down the middle through the spot. Clipped to the table.
  function clip(poly, x0, y0, x1, y1) {
    const edges = [[p => p[0] >= x0, (a, b) => [x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0])]], [p => p[0] <= x1, (a, b) => [x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0])]],
      [p => p[1] >= y0, (a, b) => [a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0]], [p => p[1] <= y1, (a, b) => [a[0] + (b[0] - a[0]) * (y1 - a[1]) / (b[1] - a[1]), y1]]];
    for (const [inside, cut] of edges) { const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], ia = inside(a), ib = inside(b); if (ia) out.push(a); if (ia !== ib) out.push(cut(a, b)); } poly = out; if (!poly.length) break; }
    return poly;
  }
  function sector(c, r0, r1, a0, a1, Lt, Wt, R) {
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (4 * D2R))), pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([c[0] + r1 * Math.cos(a), c[1] + r1 * Math.sin(a)]); }
    for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * i / n; pts.push([c[0] + r0 * Math.cos(a), c[1] + r0 * Math.sin(a)]); }
    return clip(pts, R, R, Lt - R, Wt - R);
  }
  function cone(pl, gp, B, Lt, Wt, R) {
    const c = [B.x, B.y], cells = [].concat(...gp.map(q => q.ks)).map(k => [pl.origin[0] + (k % pl.nx + 0.5) * pl.step, pl.origin[1] + (Math.floor(k / pl.nx) + 0.5) * pl.step]);
    if (cells.length < 3) return null;
    const ang = p => Math.atan2(p[1] - c[1], p[0] - c[0]);
    // the cone's middle: the spot's direction when the spot is in the green, else the green's own middle direction (V3.11.2:
    // the spot is where the planned stroke stops and can be outside the green; the cone came out empty and not a number)
    const mid = (() => { let sx = 0, sy = 0; for (const p of cells) { const a = ang(p); sx += Math.cos(a); sy += Math.sin(a); } return Math.atan2(sy, sx); })();
    const inGreen = pl.spot && cells.some(p => Math.abs(p[0] - pl.spot[0]) <= pl.step && Math.abs(p[1] - pl.spot[1]) <= pl.step);
    const ref = inGreen ? ang(pl.spot) : mid;
    const rel = p => { let a = ang(p) - ref; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    const BIN = 2 * D2R, NB = 90, cnt = new Array(2 * NB + 1).fill(0), bin = a => Math.round(a / BIN) + NB;
    const ar = cells.map(p => ({ a: rel(p), r: Math.hypot(p[0] - c[0], p[1] - c[1]) }));
    for (const q of ar) { const b = bin(q.a); if (b >= 0 && b < cnt.length) cnt[b]++; }
    let lo = NB, hi = NB; const has = b => b >= 0 && b < cnt.length && cnt[b] > 0;
    while (has(lo - 1) || has(lo - 2)) lo--; while (has(hi + 1) || has(hi + 2)) hi++;
    const a0 = (lo - NB - 0.5) * BIN, a1 = (hi - NB + 0.5) * BIN, rs = ar.filter(q => q.a >= a0 && q.a <= a1).map(q => q.r).sort((x, y) => x - y);
    if (rs.length < 2) return null;
    const r0 = 2 * R + 0.5, r1 = Math.max(r0 + 2, rs[Math.min(rs.length - 1, Math.floor(rs.length * 0.95))]);
    const w = a1 - a0, e = Math.max(w * 0.1, 1.5 * D2R), A0 = ref + a0, A1 = ref + a1;
    const core = sector(c, r0, r1, A0 + e, A1 - e, Lt, Wt, R), sides = [sector(c, r0, r1, A0, A0 + e, Lt, Wt, R), sector(c, r0, r1, A1 - e, A1, Lt, Wt, R)];
    const line = [[c[0] + r0 * Math.cos(ref), c[1] + r0 * Math.sin(ref)], [c[0] + r1 * Math.cos(ref), c[1] + r1 * Math.sin(ref)]];
    return { core, sides, line, from: c, r0: +r0.toFixed(1), r1: +r1.toFixed(1), width: Math.round(w / D2R) };
  }
  function shapes(pl, B) {
    if (!pl.cells) return null;
    const keyOf = p => { const i = Math.floor((p[0] - pl.origin[0]) / pl.step), j = Math.floor((p[1] - pl.origin[1]) / pl.step); return j * pl.nx + i; };
    const g = pieces(pl, [1, 5]).filter(q => q.n >= 3);
    let main = pl.spot ? g.find(q => q.ks.includes(keyOf(pl.spot))) : null; if (!main) main = g.sort((a, b) => b.n - a.n)[0];
    const near = (a, b) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) < 14;
    const gp = main ? g.filter(q => q === main || (q.n >= 6 && near(q, main))) : [], green = gp.length ? [hull([].concat(...gp.map(q => q.poly)))] : []; // one shape
    const red = pieces(pl, [3]).sort((a, b) => b.n - a.n).slice(0, 2).filter(q => q.n >= 6).map(q => q.poly), yellow = pieces(pl, [2]).sort((a, b) => b.n - a.n).slice(0, 3).filter(q => q.n >= 6).map(q => q.poly);
    const blocked = pieces(pl, [4]).filter(q => q.n >= 6).map(q => q.poly);
    // how far the green reaches from the next ball (for the fade: strongest near the ball, lighter further away)
    let far = 0; for (const poly of green) for (const p of poly) far = Math.max(far, Math.hypot(p[0] - B.x, p[1] - B.y));
    return { green, red, yellow, blocked, from: [B.x, B.y], far, cone: gp.length ? cone(pl, gp, B, pl.L, pl.W, pl.R) : null };
  }
  // the grade of a cue-ball spot in a plan's zone: 'green' | 'amber' | 'red' | 'blocked' | null
  function gradeAt(pl, x, y) {
    if (!pl || !pl.cells) return null; const i = Math.floor((x - pl.origin[0]) / pl.step), j = Math.floor((y - pl.origin[1]) / pl.step);
    if (i < 0 || j < 0 || i >= pl.nx || j >= pl.ny) return null; return ({ 1: 'green', 5: 'lightgreen', 2: 'yellow', 3: 'red', 6: 'low', 4: 'blocked' })[pl.cells[j * pl.nx + i]] || null;
  }
  // where a cue-ball spot is against the zone's fan (V3.25): 'green' (the correct side, out to the green's edge, an inch
  // spare), 'yellow' (the other side, to the yellow's edge), or null (outside it); its ring found by the distance from the
  // next ball, 3 in spare past the fan's ends
  function fanGrade(fz, x, y) {
    if (!fz || !fz.rings || !fz.rings.length) return null; const r = Math.hypot(x - fz.from[0], y - fz.from[1]);
    if (r < fz.r0 - 3 || r > fz.r1 + 3) return null; const ring = fz.rings.reduce((b, g) => Math.abs(g.r - r) < Math.abs(b.r - r) ? g : b, fz.rings[0]);
    let a = Math.atan2(y - fz.from[1], x - fz.from[0]) - fz.a0; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
    const d = fz.s * a / D2R, spare = Math.atan2(1, Math.max(1, r)) / D2R;
    if (d >= -spare && d <= ring.g + spare) return 'green'; if (d < 0 && ring.y && d >= -ring.y - spare) return 'yellow'; return null;
  }
  // ---- what the player's stroke really did (V3.25, owner Nov 18: "your instruction isn't translating well to my game ...
  // you could maybe tell from the result or how the ball is moving: hit the ball too hard, or too much spin, or undercut or
  // overcut the object ball") ----
  // At two or three looks a second the cue ball's way is seen only in pieces, but where it stopped and the pieces seen are
  // enough to find, in the same simulation the plan was made with, the stroke that puts the balls where they went:
  //  1. the aim, from the object ball's way (its first three places seen moving, and the pocket it went in), at the planned
  //     speed and tip: every quarter degree across the ball, then a twentieth round the best;
  //  2. the speed (0.4 to 2.6 times the plan's, 8% steps) and the tip (draw 0.6 to follow 0.6, a tenth at a time), from where
  //     the cue ball stopped and how near its way runs to the places it was seen; then finer round the best;
  //  3. for a miss, the aim that would have potted it in the planned pocket with that stroke (the middle of the window, a
  //     tenth of a degree at a time): thinner than played is undercut, fuller is overcut; within 0.15 degrees, just missed.
  // About 600 runs, a second on a phone, in a background worker. On Nov 17 22:50's coached shots it rebuilt where the cue ball
  // stopped to 0.5 to 2 in on ten of thirteen. The rest (the cue ball read wrong somewhere on its way) are left unsaid: err
  // over 3.5 in.
  // balls: [{ n, x, y }] as the shot started (cue ball n 0); An: the ball shot; plan: { v (in/s), a (side), b (tip), pk (the
  // pocket) }; obs: { ob: [[x, y]] the ball shot as seen, cb: [[x, y]] the cue ball as seen (its last place where it stopped),
  // made: the pocket it went in, or null; cbT: the times the cue ball was seen at those places, s from the shot's start) }
  function fitStroke(balls, P, An, plan, obs, opts) {
    if (!sim) return null; opts = opts || {};
    P = Object.assign({}, P, { cushionRoll: P.cushionRoll == null ? 0.6 : P.cushionRoll, pocketSpeed: P.pocketSpeed == null ? 0.012 : P.pocketSpeed, railMu: opts.railMu > 0.05 && opts.railMu < 0.8 ? opts.railMu : P.railMu != null ? P.railMu : 0.25 });
    const R = P.R, cue = balls.find(b => b.n === 0), Ab = balls.find(b => b.n === An); if (!cue || !Ab || !obs || !obs.cb || obs.cb.length < 2) return null;
    const init = balls.map(b => ({ id: b.n, x: b.x, y: b.y })), segD = (p, a, b) => { const d = sub(b, a), l2 = dot(d, d), t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0; return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
    const minD = (p, q) => { if (q.length === 1) return len(sub(p, q[0])); let m = 1e9; for (let i = 1; i < q.length; i++) m = Math.min(m, segD(p, q[i - 1], q[i])); return m; };
    let nRun = 0; const run = (ang, v, b) => { nRun++; return sim(init, { angle: ang, speed: v, a: plan.a || 0, b }, P, { record: true, only: new Set([0, An]), maxT: 9 }); };
    const path = (r, id) => (r.paths[id] || []).map(z => [z[1], z[2]]);
    const obPts = (obs.ob || []).filter(p => Math.hypot(p[0] - Ab.x, p[1] - Ab.y) > 1.5).slice(0, 3), stop = obs.cb[obs.cb.length - 1], cbPts = obs.cb.slice(1);
    const obErr = r => { const q = path(r, An); if (q.length < 2) return 99; let e = 0, n = 0; for (const p of obPts) { e += minD(p, q); n++; }
      if (obs.made != null) { const z = r.pocketed.find(w => w.id === An); e += z && z.pocket === obs.made ? 0 : 6; n++; } return n ? e / n : 99; };
    // (the cue ball's places with their times, when given: where a stroke puts the ball at each look tells a soft stroke from
    // a hard one that comes back off a cushion to the same stop. The clocks are lined up on the first place seen 3 in or more
    // from the start, where the simulated ball comes nearest it; the looks after are then compared at their own times)
    const cbT = obs.cbT && obs.cbT.length === obs.cb.length ? obs.cbT : null, t1i = cbT ? obs.cb.findIndex(p => Math.hypot(p[0] - cue.x, p[1] - cue.y) >= 3) : -1;
    const posAt = (q, t) => { if (t <= q[0][0]) return [q[0][1], q[0][2]]; for (let i = 1; i < q.length; i++) if (q[i][0] >= t) { const u = (t - q[i - 1][0]) / Math.max(1e-6, q[i][0] - q[i - 1][0]); return [q[i - 1][1] + u * (q[i][1] - q[i - 1][1]), q[i - 1][2] + u * (q[i][2] - q[i - 1][2])]; } const z = q[q.length - 1]; return [z[1], z[2]]; };
    const cbErr = r => { const f = r.final.find(z => z.id === 0); if (!f) return 99; const q = path(r, 0); let m = 0; for (const p of cbPts) m += minD(p, q); let e = Math.hypot(f.x - stop[0], f.y - stop[1]) + 0.5 * m / Math.max(1, cbPts.length);
      if (t1i > 0) { const qt = r.paths[0] || []; if (qt.length > 1) { const p1 = obs.cb[t1i]; let bk = 0, bd = 1e9; qt.forEach((z, k) => { const dd = Math.hypot(z[1] - p1[0], z[2] - p1[1]); if (dd < bd) { bd = dd; bk = k; } }); const off = qt[bk][0] - cbT[t1i];
        let s0 = 0, n = 0; for (let i = t1i + 1; i < obs.cb.length; i++) { const p = posAt(qt, cbT[i] + off); s0 += Math.hypot(p[0] - obs.cb[i][0], p[1] - obs.cb[i][1]); n++; } if (n) e += 0.7 * s0 / n; } }
      return e; };
    const ang0 = Math.atan2(Ab.y - cue.y, Ab.x - cue.x), dAB = Math.hypot(Ab.x - cue.x, Ab.y - cue.y); if (dAB < 2 * R + 0.2) return null;
    const half = Math.asin(Math.min(1, 2 * R / dAB)) / D2R;
    let aim = null;
    for (let da = -half + 0.05; da <= half - 0.05; da += 0.25) { const r = run(ang0 + da * D2R, plan.v, plan.b); if (r.firstHit !== An) continue; const e = obErr(r); if (!aim || e < aim.e) aim = { e, ang: ang0 + da * D2R }; }
    if (!aim) return null;
    for (let k = -5; k <= 5; k++) { const ang = aim.ang + k * 0.05 * D2R, r = run(ang, plan.v, plan.b); if (r.firstHit !== An) continue; const e = obErr(r); if (e < aim.e) aim = { e, ang }; }
    // (made and never seen on its way: every aim in the pocket's window fits, so the middle of it, where a player aims;
    // the edge would turn the cue ball's way by the window's width)
    if (obs.made != null && obPts.length < 2) { let lo = null, hi = null; for (let k = -30; k <= 30; k++) { const r = run(aim.ang + k * 0.1 * D2R, plan.v, plan.b), z = r.pocketed.find(w => w.id === An); if (r.firstHit === An && z && z.pocket === obs.made) { if (lo == null) lo = k; hi = k; } else if (lo != null) break; }
      if (lo != null) aim = { e: aim.e, ang: aim.ang + (lo + hi) / 2 * 0.1 * D2R }; }
    const both = r => cbErr(r) + 0.5 * obErr(r);
    let best = null; const grid = [];
    for (let fv = 0.4; fv <= 2.6; fv *= 1.08) for (let b = -0.6; b <= 0.601; b += 0.1) { const e = both(run(aim.ang, plan.v * fv, b)); grid.push({ e, fv, b }); if (!best || e < best.e) best = { e, fv, b }; }
    // (finer round the three best cells that are not next to each other: harder with less follow and softer with more make a
    // narrow slanting valley, and the true stroke can sit between the coarse cells, a neighbouring one in the valley winning)
    const seeds = []; for (const g of grid.slice().sort((p, q) => p.e - q.e)) { if (seeds.length >= 3) break; if (seeds.some(s0 => Math.abs(Math.log(s0.fv / g.fv)) < 0.1 && Math.abs(s0.b - g.b) < 0.15)) continue; seeds.push(g); }
    for (const sd of seeds) for (let fv = sd.fv / 1.08; fv <= sd.fv * 1.081; fv *= 1.02) for (let b = sd.b - 0.1; b <= sd.b + 0.101; b += 0.025) { const e = both(run(aim.ang, plan.v * fv, b)); grid.push({ e, fv, b }); if (e < best.e) best = { e, fv, b }; }
    const rB = run(aim.ang, plan.v * best.fv, best.b), f = rB.final.find(z => z.id === 0), cbE = cbErr(rB);
    // (sure only when every stroke that fits almost as well says the same: within an inch, or a quarter, of the best, about
    // what the places seen are good to. A harder stroke with less follow can stop where a softer one with more does; the
    // times seen do not always tell them apart)
    const vOf = fv => fv >= 1.12 ? 'hard' : fv <= 0.89 ? 'soft' : 'ok', tOf = b => b - (plan.b || 0) >= 0.2 ? 'higher' : b - (plan.b || 0) <= -0.2 ? 'lower' : 'ok';
    const near = grid.filter(g => g.e <= best.e + Math.max(1, 0.25 * best.e)).concat([best]), sure = { speed: new Set(near.map(g => vOf(g.fv))).size === 1, tip: new Set(near.map(g => tOf(g.b))).size === 1 };
    // a miss: the aim that would have potted it, with that stroke
    let cut = null, need = null;
    if (obs.made == null && plan.pk != null) {
      let lo = null, hi = null; for (let k = -60; k <= 60; k++) { const q = run(aim.ang + k * 0.1 * D2R, plan.v * best.fv, best.b), z = q.pocketed.find(w => w.id === An); if (q.firstHit === An && z && z.pocket === plan.pk && !q.pocketed.some(w => w.id === 0)) { if (lo == null) lo = k; hi = k; } }
      if (lo != null) { need = (lo + hi) / 2 * 0.1; const played = (aim.ang - ang0) / D2R; cut = Math.abs(need) < 0.15 ? 'just missed' : Math.abs(played) > Math.abs(played + need) ? 'overcut' : 'undercut'; }
    }
    return { aim: +((aim.ang - ang0) / D2R).toFixed(2), obErr: +aim.e.toFixed(1), v: +best.fv.toFixed(3), mph: +(plan.v * best.fv / 17.6).toFixed(1), b: +best.b.toFixed(3), err: +cbE.toFixed(1), sure, stop: f ? [+f.x.toFixed(1), +f.y.toFixed(1)] : null, cut, need: need != null ? +need.toFixed(2) : null, runs: nRun };
  }
  // the fit in a few words against the plan (V3.25): for a miss, overcut or undercut first; then the speed (12% harder,
  // about a quarter further, is too hard; 11% softer too soft) as the speed word it was, and the tip (0.2 of the radius off,
  // about a tip); nothing said of a stroke not read well (the cue ball's way rebuilt to over 3.5 in, or the object ball's
  // to over 2)
  const SPEED_WORDS = ['soft', 'soft to medium', 'medium', 'medium to hard', 'hard', 'very hard'];
  // the eight words the coach can say for a speed (V4.1), each with its speed for a player of exactly the simulation's touch
  function ladder(speeds) {
    const SP = speeds && speeds.length === 3 && speeds.every(v => v > 0.3 && v < 15) ? speeds : [1.6, 3.2, 6];
    return { words: ['barely touch it', 'very soft', 'soft', 'soft to medium', 'medium', 'medium to hard', 'hard', 'very hard'],
      base: [0.5 * SP[0], 0.72 * SP[0], SP[0], Math.sqrt(SP[0] * SP[1]), SP[1], Math.sqrt(SP[1] * SP[2]), SP[2], 1.5 * SP[2]] };
  }
  function speedWordOf(mph, speeds) {
    const SP = speeds && speeds.length === 3 ? speeds : [1.6, 3.2, 6], M = [SP[0], Math.sqrt(SP[0] * SP[1]), SP[1], Math.sqrt(SP[1] * SP[2]), SP[2], 1.5 * SP[2]];
    let bi = 0; M.forEach((m, i) => { if (Math.abs(Math.log(mph / m)) < Math.abs(Math.log(mph / M[bi]))) bi = i; }); return SPEED_WORDS[bi];
  }
  function strokeWords(fit, plan, made, speeds) {
    const out = { words: [], read: false, sure: false, speed: null, tip: null, cut: null };
    if (!fit) return out;
    if (!made && fit.cut && fit.obErr <= 2) { out.cut = fit.cut; out.words.push(fit.cut); }
    if (fit.err <= 3.5 && fit.obErr <= 2) {
      const sure = fit.sure || { speed: true, tip: true }; out.read = sure.speed || sure.tip; out.sure = sure.speed && sure.tip;
      const was = speedWordOf(fit.mph, speeds), said = plan.speed || speedWordOf(plan.v / 17.6, speeds);
      if (!sure.speed) { } else if (fit.v >= 1.12) { out.speed = 'hard'; out.words.push('too hard' + (was !== said ? ' (' + was + ', the plan said ' + said + ')' : '')); }
      else if (fit.v <= 0.89) { out.speed = 'soft'; out.words.push('too soft' + (was !== said ? ' (' + was + ', the plan said ' + said + ')' : '')); }
      const db = fit.b - (plan.b || 0), kind = plan.b < -0.1 ? 'draw' : plan.b > 0.1 ? 'follow' : 'center';
      if (sure.tip && Math.abs(db) >= 0.2) { out.tip = db > 0 ? 'higher' : 'lower';
        out.words.push(kind === 'draw' ? (db > 0 ? 'not enough draw' : 'too much draw') : kind === 'follow' ? (db > 0 ? 'too much follow' : 'not enough follow') : (db > 0 ? 'too much follow' : 'too much draw')); }
    }
    return out;
  }
  // the power scale (V3.11): power 1-10 as cue-ball speeds, mph
  const POWER_MPH =[0.9, 1.5, 2.1, 2.8, 3.5, 4.3, 5.3, 6.4, 7.8, 9.5]; // Dr. Dave's speeds (see plan)
  const powerOf = mph => { const m = POWER_MPH; if (mph <= m[0]) return mph / m[0]; for (let i = 1; i < m.length; i++) if (mph <= m[i]) return i + (mph - m[i - 1]) / (m[i] - m[i - 1]); return 10 + (mph - m[9]) / 2; };
  // the speed a lone cue ball was struck at, from where it started, its first direction and how far it went (in), in the
  // simulation (cushions included); for the power test
  function speedFor(start, dir, dist, P, b) {
    if (!sim) return null; let lo = 3, hi = 600; P = Object.assign({}, P, { pockets: [], cushionRoll: P.cushionRoll == null ? 0.6 : P.cushionRoll }); // (a roll into a pocket does not count)
    const len = v => { const r = sim([{ id: 0, x: start[0], y: start[1] }], { angle: Math.atan2(dir[1], dir[0]), speed: v, a: 0, b: b || 0 }, P, { record: true, maxT: 40 }), q = r.paths[0] || []; let s0 = 0; for (let i = 1; i < q.length; i++) s0 += Math.hypot(q[i][1] - q[i - 1][1], q[i][2] - q[i - 1][2]); return s0; };
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (len(m) < dist) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // ---- the stroke tests (V3.15, owner Nov 9 21:33): what the player's spin and draw do on their table, in the simulation's
  // own terms, so the plan asks for strokes the player has ----
  const pathLen = q => { let s0 = 0; for (let i = 1; i < q.length; i++) s0 += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); return s0; };
  // a direction from point i of a path to the first point at least d further along (null when there is none)
  const dirFrom = (q, i, d) => { for (let j = i + 1; j < q.length; j++) { const v = [q[j][0] - q[i][0], q[j][1] - q[i][1]], l = Math.hypot(v[0], v[1]); if (l >= d) return [v[0] / l, v[1] / l]; } return null; };
  // where a lone cue ball rolled up the table met the short cushion: its way in and its way out (pts [[x, y]...])
  function railBounce(q, P) {
    if (q.length < 3) return null; const din = dirFrom(q, 0, 4); if (!din || Math.abs(din[0]) < 0.8) return null; // up the table, not across
    // the first time it comes back off that cushion (a hard roll goes round the table and meets it again)
    let k = 0; for (let i = 1; i < q.length; i++) { const f = din[0] > 0 ? q[i][0] - q[k][0] : q[k][0] - q[i][0]; if (f > 0) k = i; else if (f < -2) break; }
    const rail = din[0] > 0 ? P.L - P.R : P.R; if (Math.abs(q[k][0] - rail) > 4 || k === q.length - 1) return null; // never reached it
    let j0 = 0; for (let i = 0; i < k; i++) if (Math.abs(q[i][0] - rail) > 5) j0 = i; // the last point clear of the cushion on the way in
    const vin = [q[j0][0] - q[0][0], q[j0][1] - q[0][1]], li = Math.hypot(vin[0], vin[1]), dout = dirFrom(q, k, 8);
    if (li < 6 || !dout) return null;
    const ain = Math.atan2(vin[1] / li, Math.abs(vin[0] / li)) / D2R, aout = Math.atan2(dout[1], Math.abs(dout[0])) / D2R;
    return { k, ain, aout, turn: aout - ain, rail: din[0] > 0 ? 'right' : 'left' };
  }
  // the spin test: the side spin (fraction of the radius, signed) that turns the simulated roll off the cushion as the real one
  // turned, at the player's speed for that roll
  function fitSpin(q, mph, P) {
    if (!sim) return null; const real = railBounce(q, P); if (!real) return null; P = Object.assign({}, P, { pockets: [], cushionRoll: P.cushionRoll == null ? 0.6 : P.cushionRoll });
    const ang = Math.atan2(q[Math.max(1, real.k - 1)][1] - q[0][1], q[Math.max(1, real.k - 1)][0] - q[0][0]); let best = null;
    for (let a = -0.8; a <= 0.801; a += 0.02) {
      const r = sim([{ id: 0, x: q[0][0], y: q[0][1] }], { angle: ang, speed: mph * 17.6, a, b: 0 }, P, { record: true, maxT: 20 }), sq = (r.paths[0] || []).map(z => [z[1], z[2]]), sb = railBounce(sq, P);
      if (!sb) continue; const e = Math.abs(sb.turn - real.turn); if (!best || e < best.e - 0.05) best = { a: +a.toFixed(2), e };
    }
    return best ? { a: best.a, err: +best.e.toFixed(1), ain: +real.ain.toFixed(1), aout: +real.aout.toFixed(1), turn: +real.turn.toFixed(1), rail: real.rail } : null;
  }
  // the draw test: a straight shot (cue ball at c0 to the object ball at o0); the tip (fraction of the radius, + follow, - draw)
  // that leaves the simulated cue ball where the real one stopped. The speed: from how far the object ball went when it
  // stayed on the table, else the player's speed for that stroke
  function fitDraw(c0, cEnd, o0, oEnd, oLen, oIn, mph, P, side) {
    if (!sim) return null; P = Object.assign({}, P, { cushionRoll: P.cushionRoll == null ? 0.6 : P.cushionRoll });
    const ang = Math.atan2(o0[1] - c0[1], o0[0] - c0[0]), run = (v, b) => sim([{ id: 0, x: c0[0], y: c0[1] }, { id: 1, x: o0[0], y: o0[1] }], { angle: ang, speed: v, a: 0, b }, P, { record: true, maxT: 30 });
    // (for each tip the speed that sends the object ball as far as it went: a drawn ball slides and slows more on its way)
    const speedAt = b => { if (oIn || !(oLen > 6)) return mph * 17.6; let lo = 10, hi = 500; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2, r = run(m, b), q = (r.paths[1] || []).map(z => [z[1], z[2]]); if (r.pocketed.some(z => z.id === 1) || pathLen(q) > oLen) hi = m; else lo = m; } return (lo + hi) / 2; };
    let best = null;
    // (V3.16: compared along the shot's line only: the real shot is never quite straight, so the cue ball ends a little to
    // one side, which no tip on a straight shot reproduces)
    const u = [Math.cos(ang), Math.sin(ang)], hit = [o0[0] - 2 * P.R * u[0], o0[1] - 2 * P.R * u[1]], alongOf = p => (p[0] - hit[0]) * u[0] + (p[1] - hit[1]) * u[1], want = alongOf(cEnd);
    // (side: 'draw' or 'follow', the stroke asked: a follow that comes back off a cushion can end where a stop shot does)
    for (let b = side === 'follow' ? -0.04 : -0.8; b <= (side === 'draw' ? 0.041 : 0.801); b += 0.04) { const v = speedAt(b), r = run(v, b), c = r.final.find(z => z.id === 0); if (!c) continue; const e = Math.abs(alongOf([c.x, c.y]) - want); if (!best || e < best.e - 0.05) best = { b: +b.toFixed(2), e, v }; }
    const v = best ? best.v : mph * 17.6;
    return best ? { b: best.b, err: +best.e.toFixed(1), mph: +(v / 17.6).toFixed(1), along: +((cEnd[0] - hit[0]) * u[0] + (cEnd[1] - hit[1]) * u[1]).toFixed(1) } : null;
  }
  // the spin test's rolls together (V3.16): the cushion's grip (railMu) and one tip's side spin that turn simulated rolls
  // off the cushion as the real ones turned (rolls: [{k tips, mph, turn degrees}]). On the owner's table (Nov 9 22:20,
  // 18 rolls): grip 0.25 and a tip 0.13 of the radius, within 6 degrees a roll on average, about the scatter between the
  // owner's own repeats
  function fitSpinAll(rolls, P) {
    if (!sim || !rolls || rolls.length < 3) return null; let best = null;
    const turnOf = (a, mph, mu) => { const Q = Object.assign({}, P, { pockets: [], cushionRoll: 0.6, railMu: mu }); const r = sim([{ id: 0, x: Q.L * 0.75, y: Q.W / 2 }], { angle: 0, speed: mph * 17.6, a, b: 0 }, Q, { record: true, maxT: 6 }); const b = railBounce((r.paths[0] || []).map(z => [z[1], z[2]]), Q); return b ? Math.abs(b.turn) : null; };
    for (const mu of [0.15, 0.2, 0.25, 0.3, 0.4]) for (let T = 0.08; T <= 0.241; T += 0.02) {
      let e = 0; for (const q of rolls) { const t = turnOf(T * q.k, q.mph, mu); e += t == null ? 15 : Math.min(15, Math.abs(t - Math.abs(q.turn))); }
      if (!best || e < best.e) best = { railMu: mu, tip: +T.toFixed(2), e };
    }
    return { railMu: best.railMu, tip: best.tip, err: +(best.e / rolls.length).toFixed(1) };
  }
  // V4.4: how fast this cloth slows a rolling ball, from balls seen rolling to a stop in play. Each path's last straight run
  // (no turn over 11 degrees) to rest, 0.6 s or longer and 6 in or more: its distance along the line against time fitted
  // with a steady slowing, s = v t - a t^2 / 2. A rolling ball slows at a steady rate set by the cloth (the simulation's
  // rollDec, 4.5 in/s^2 until then). Dec 27 on the owner's table: 2.7 in/s^2 (median of 23 runs at 13:35 and 14:36; 3.0 and
  // 3.2 at 11:39 and 11:43), a cloth on which a ball rolls about 1.6 times as far: the cue ball went 1.3 to 1.8 times the
  // plan's way on his coached shots (V4.1)
  function rollFit(paths) {
    const out = [];
    for (const pth of paths || []) {
      const p = pth.p || []; if (p.length < 8) continue; let end = p.length - 1;
      while (end > 3 && Math.hypot(p[end][1] - p[end - 1][1], p[end][2] - p[end - 1][2]) < 0.15) end--; if (end < 5) continue;
      const ref = Math.atan2(p[end][2] - p[end - 3][2], p[end][1] - p[end - 3][1]); let i = end - 3;
      while (i > 0) { const a = Math.atan2(p[end][2] - p[i - 1][2], p[end][1] - p[i - 1][1]); if (Math.abs(((a - ref + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) > 0.2) break; i--; }
      const seg = p.slice(i, Math.min(p.length, end + 2)), T = seg[seg.length - 1][0] - seg[0][0]; if (T < 0.6) continue;
      const ux = Math.cos(ref), uy = Math.sin(ref); let s11 = 0, s12 = 0, s22 = 0, b1 = 0, b2 = 0, sl = 0;
      for (const q of seg) { const t = q[0] - seg[0][0], d = (q[1] - seg[0][1]) * ux + (q[2] - seg[0][2]) * uy, x1 = t, x2 = -t * t / 2; s11 += x1 * x1; s12 += x1 * x2; s22 += x2 * x2; b1 += x1 * d; b2 += x2 * d; sl = d; }
      if (sl < 6) continue; const det = s11 * s22 - s12 * s12; if (Math.abs(det) < 1e-9) continue;
      const v = (b1 * s22 - b2 * s12) / det, a = (s11 * b2 - s12 * b1) / det; if (v > 0 && a > 0.5 && a < 15) out.push(+a.toFixed(2));
    }
    return out;
  }
  // V4.7 (owner, Dec 28 00:34-00:41: "there's only X amount of angles ... all of these things can be broken down" into
  // families; start broad, close them up as the player gets better, roll back when a push does not work): a shot's family.
  // Broad: by what the cue ball does at the hit (stun, incl. a little draw or follow; draw; follow, incl. a rolling ball),
  // banks and kicks, safeties. A broad family the player is steady in is split by the cut (full under 20 degrees, medium,
  // thin over 45), so smaller weaknesses show.
  function famOf(name, kind, cut, split) {
    if (kind === 'safety') return 'safety'; if (kind === 'bank' || kind === 'kick' || kind === 'kick2') return 'bank';
    const b = /draw/.test(name || '') && name !== 'stun-draw' ? 'draw' : /follow|rolling/.test(name || '') && name !== 'stun-follow' ? 'follow' : 'stun';
    if (!split || !split.includes(b) || cut == null) return b; return b + (cut < 20 ? '-full' : cut <= 45 ? '-medium' : '-thin');
  }
  return { famOf, rollFit, plan, gradeAt, fanGrade, fitStroke, strokeWords, speedWordOf, ladder, POWER_MPH, powerOf, speedFor, railBounce, fitSpin, fitSpinAll, fitDraw };
}
const COACH = coachFactory(typeof simulate !== 'undefined' ? simulate : typeof module !== 'undefined' ? require('../core.js').simulate : null);
if (typeof module !== 'undefined') module.exports = COACH;
