// The coach exam (V4.4, owner Dec 27 23:15: the coach must know how pool is played at a high level, not be corrected one
// shot at a time). Standard positions with the answer the teaching sources give (Dr. Dave Alciatore's Billiards Digest
// columns and "The Illustrated Principles of Pool and Billiards"; Tom Ross, "Position Play"; pattern-play rules). A release
// does not go out with a wrong answer here.
const test = require('node:test'), assert = require('node:assert');
const { makeP, simulate } = require('../src/core.js'), COACH = require('../src/v3/coach.js'), P = makeP(7);
const D = Math.PI / 180, ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const dirAfter = (pts, n = 2) => { const a = pts[0], b = pts[Math.min(pts.length - 1, n)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
const angDiff = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
// one stroke in the simulation: the cue ball's way after the first hit
function after(cue, ob, cutDeg, mph, tip) {
  const u = [Math.cos(0), Math.sin(0)], G = [ob[0] - 2 * P.R * Math.cos(cutDeg * D), ob[1] - 2 * P.R * Math.sin(cutDeg * D)], a = ang(cue, G);
  const r = simulate([{ id: 0, x: cue[0], y: cue[1] }, { id: 1, x: ob[0], y: ob[1] }], { angle: a, speed: mph * 17.6, a: 0, b: tip }, Object.assign({}, P, { pockets: [] }), { record: true, maxT: 6 });
  // (the way just after the hit, and once the cloth has bent it: 0.2 to 0.4 s after, before any cushion)
  const ht = r.hitAt ? r.hitAt.t : 0, win = (q, t0, t1) => { const z = q.filter(v => v[0] > ht + t0 && v[0] <= ht + t1); return Math.atan2(z[z.length - 1][2] - z[0][2], z[z.length - 1][1] - z[0][1]); };
  return { cue: win(r.paths[0], 0.015, 0.06), ob: win(r.paths[1], 0.015, 0.12), aim: a, late: win(r.paths[0], 0.2, 0.4) };
}
test('the 90-degree rule: a stunned cue ball leaves along the tangent line', () => {
  // the cue ball 3 in from the ghost ball, a touch below centre: it arrives sliding with no spin (stun; contactW about 0)
  for (const cut of [20, 35, 50]) { const ob = [40, 19.5], G = [ob[0] - 2 * P.R * Math.cos(cut * D), ob[1] - 2 * P.R * Math.sin(cut * D)], r = after([G[0] - 3, G[1]], ob, cut, 3, -0.1);
    const sep = angDiff(r.cue, r.ob) / D; assert.ok(Math.abs(sep - 90) < 12, cut + ' degree cut: ' + sep.toFixed(0)); }
});
test('the 30-degree rule: a rolling cue ball on a half-ball hit turns about 30 degrees off its line', () => {
  const ob = [40, 19.5], G = [ob[0] - 2 * P.R * Math.cos(30 * D), ob[1] - 2 * P.R * Math.sin(30 * D)], r = after([G[0] - 30, G[1]], ob, 30, 3, 0.4), turn = angDiff(r.late, r.aim) / D;
  assert.ok(turn > 24 && turn < 40, 'turn ' + turn.toFixed(0));
});
test('a long soft shot never asks for extra follow or draw that is gone before the hit', () => {
  const lay = [[{ n: 0, x: 10, y: 10 }, { n: 1, x: 50, y: 20 }, { n: 2, x: 30, y: 30 }], [{ n: 0, x: 12, y: 30 }, { n: 3, x: 55, y: 12 }, { n: 5, x: 20, y: 8 }], [{ n: 0, x: 70, y: 8 }, { n: 1, x: 30, y: 25 }, { n: 9, x: 60, y: 30 }]];
  for (const L of lay) { const r = COACH.plan(L, P); const st = r && r.path && r.path.stroke; if (!st || r.path.shot !== 'pot') continue;
    if (st.name === 'rolling ball') assert.ok(st.tip <= 0.4 + 1e-6, 'a rolling ball asked with ' + st.tip + ' of top');
    if (st.name === 'follow') assert.ok(st.wHit > 1.05);
    assert.ok(['draw', 'stun-draw', 'stun', 'stun-follow', 'rolling ball', 'follow'].includes(st.name), st.name); }
});
test('the cue ball frozen on a cushion: no draw, little side, not hard', () => {
  const r = COACH.plan([{ n: 0, x: 30, y: P.R + 0.05 }, { n: 1, x: 40, y: 12 }, { n: 2, x: 60, y: 25 }], P), st = r.path.stroke;
  assert.ok(st.tip >= -0.05 && Math.abs(st.tips) <= 1 && st.power <= 4 && st.jacked, JSON.stringify(st));
});
test('a ball near the side pocket, nearly straight in: the side pocket', () => {
  const r = COACH.plan([{ n: 0, x: 39.5, y: 22 }, { n: 4, x: 39.7, y: 31 }, { n: 6, x: 20, y: 20 }], P);
  assert.ok(r.path.shot === 'pot' && !P.pockets[r.A.pocket].corner, 'pocket ' + r.A.pocket);
});
test('a pot that is made but sells out the position is worth less than one with shape: the leave weighs nearly all', () => {
  // the 1 straight in either way; the 2 sits where only one side leaves a shot
  const r = COACH.plan([{ n: 0, x: 30, y: 19.5 }, { n: 1, x: 45, y: 19.5 }, { n: 2, x: 70, y: 6 }], P);
  assert.ok(r.path.next >= 0.4, 'shape on the 2: next ' + r.path.next);
});
test('a bank or kick is judged on what a miss leaves too (two-way)', () => {
  const r = COACH.plan([{ n: 0, x: 10, y: 30 }, { n: 1, x: 40, y: 6 }, { n: 7, x: 25, y: 18 }, { n: 8, x: 32, y: 12 }, { n: 9, x: 60, y: 30 }], P);
  assert.ok(r.path && (r.path.shot === 'pot' || r.path.missOpp != null || r.path.shot === 'safety'), JSON.stringify(r.path && { s: r.path.shot, m: r.path.missOpp }));
});
test('a ball behind the cue ball still allows a little draw with the cue raised: no rolling forward behind a blocker (Dec 28 17:21, shot 1)', () => {
  // the 3 seven inches behind the cue ball; rolling on puts the cue ball behind the 4 with no shot at the 2
  const b = [[4, 50.3, 9.8], [5, 16.4, 5.1], [1, 49.8, 20.6], [6, 62.5, 29.8], [2, 4.9, 9.1], [9, 10.4, 32.8], [0, 42.1, 26.9], [7, 38.6, 4.7], [8, 74.8, 12.3], [3, 35.4, 30.6]].map(a => ({ n: a[0], x: a[1], y: a[2] }));
  const r = COACH.plan(b, P, { rollDec: 3.42 });
  assert.ok(r.path.next >= 0.5 && COACH.gradeAt(r, r.path.p[0], r.path.p[1]) !== 'blocked', JSON.stringify({ next: r.path.next, end: r.path.p, name: r.path.stroke.name }));
});
