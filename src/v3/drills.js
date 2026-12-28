// Drills (V3.6, owner Nov 2): in free practice the app cannot know what a shot was for (a thin cut, a bank, the open
// pocket), so its rates were guesses. A drill says it: where the object ball and the cue ball go and the pocket, so a
// make, a miss and the cut are known. Each drill goes step by step, three shots at each (owner, Nov 3; it was
// progressive, as Bob Jewett's, made up a level and missed down one, which kept him from getting on). Placing the balls roughly is enough: the scoring uses where
// they really are. Pure functions: positions in table inches; view(dx, dy) turns diamonds as the phone sees the table
// (dx from the left end, dy from the near rail) into table inches. The app draws and feeds the shots; tests use it too.
const DRILL = (() => {
  const D2 = Math.PI / 180, rot = (u, a) => [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[0] * Math.sin(a) + u[1] * Math.cos(a)];
  const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), unit = (a, b) => { const d = hyp(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  // each drill: its levels, and for a level where the balls go (in diamonds as seen: x from the left end, y from the
  // near rail; a diamond is an eighth of the table's length) and the pocket (as seen: the far right corner, ...)
  // (owner, Nov 3: the phone stands behind the near rail at the middle; no drill may have the player shooting from there.
  // Cuts go the long way of the table, from the left end; the bank is shot from the far side.)
  const LIST = [
    // (V3.23, owner Nov 17: a ladder of cuts, 10 to 50 degrees, three shots at each, played at one distance from the pocket
    // and then again further out, round by round: 1 diamond out (easy) to 5 (expert), the round to start at chosen in the
    // menu. The object ball's line into the pocket and the cue ball's distance change a little from step to step, for a
    // different look. V3.22.1 had the cut and the distance growing together.)
    { id: 'cut', name: 'Cut ladder', about: 'Into the far right corner: 10°, 20°, 30°, 40° and 50° cuts, three shots at each, with the object ball a diamond from the pocket; then the same ladder 2, 3, 4 and 5 diamonds out. Start at any distance.',
      levels: [10, 20, 30, 40, 50], word: c => c + '° cut', kind: 'ladder', pocket: [8, 4],
      rounds: [1, 2, 3, 4, 5], roundWords: ['easy', 'medium', 'hard', 'very hard', 'expert'], thetas: [28, 22, 34, 25, 31], cueDs: [1.6, 1.9, 1.4, 1.8, 1.5] },
    { id: 'thin', name: 'Thin cuts', about: 'The object ball almost against the right end rail, a diamond and a quarter from the near right corner; the cue ball moves out for each cut, from 50° to 77°, shot from the far side.',
      levels: [50, 57, 63, 68, 73, 77], word: c => c + '° cut', kind: 'cut', ob: 'rail', obFrom: 1.25, pocket: [8, 0], cueDist: 2.5 },
    { id: 'bank', name: 'Cross-side bank', about: 'The object ball a diamond and a half off the near rail, a little right of the side pockets, banked off the near rail into the far side pocket, shot from the far side. Each step moves it a quarter diamond further right.',
      levels: [0.25, 0.5, 0.75, 1, 1.25, 1.5], word: o => o + ' diamond' + (o > 1 ? 's' : '') + ' right', kind: 'bank', ob: [4, 1.5], pocket: [4, 4], cueDist: 1.2 },
    { id: 'stop', name: 'Stop shot', about: 'Straight into the far right corner; the cue ball has to stop within two balls of where it hit. Each step puts the cue ball further back.',
      levels: [1.2, 2, 2.8, 3.6, 4.4], word: d => d + ' diamonds back', kind: 'stop', ob: [6.6, 3.3], pocket: [8, 4], cueDist: null },
  ];
  // ---------- V4.9 (owner, Dec 28 04:16: "There is tons of information online for drills. Grab the top 100") ----------
  // The drill book: the well-known drills from Bob Jewett's progressive practice, Dr. Dave Alciatore's drill pages and Billiard
  // University, Mike Page, Tom Ross, Jerry Briesath, Joe Tucker, the PBIA and the common pool-room ones, each set out on X
  // marks and scored by the app with no button. One format for all: object balls (o), the cue ball (c, or null for ball in
  // hand), the pocket (pk, or null for any), or the cue ball worked out from a cut angle (cut, k diamonds back); a bank off
  // a rail (bank); a combination (combo) or a carom off another ball (carom); where the cue ball has to finish (z) or the
  // object ball (oz); a ball in the way (blk: the cue ball must hit the target first). Positions in diamonds as the phone
  // sees the table (x from the left end, y from the near rail), like the drills above. Kinds:
  //   pot: the target ball in its pocket (and the cue ball in its zone when there is one)
  //   z: the cue ball alone, finishing in its zone (speed); kick: the target hit first (or potted, pot: true)
  //   safe: the target hit first, the balls where they should be; run: clear the balls in any order; rot: lowest first
  //   free / freerot: no marks, the balls spread or broken, ball in hand, run what is there (any order / lowest first)
  // Levels go from easier to harder; the coach sets each drill a little too hard (see planTick in app.js).
  const fz = 0.117, FR = [8, 4], FL = [0, 4], NR = [8, 0], NL = [0, 0], FS = [4, 4], NS = [4, 0];
  const al = (p, dir, d) => { const n = Math.hypot(dir[0], dir[1]); return [+(p[0] + dir[0] / n * d).toFixed(3), +(p[1] + dir[1] / n * d).toFixed(3)]; };
  const ghostBack = (t, pk, d) => al(t, [t[0] - pk[0], t[1] - pk[1]], 0.231 + d); // a ball d diamonds behind t's ghost, on t's line into pk
  const CATS = [['pot', 'Potting'], ['cb', 'Cue ball control and speed'], ['pos', 'Position'], ['bk', 'Banks and kicks'], ['safe', 'Safeties'], ['run', 'Runouts and patterns']];
  const zr = (base, rs) => rs.map((r, i) => Object.assign({}, base, { z: Object.assign({}, base.z, { r }), w: base.w + (i ? ', ' + ['', 'smaller target', 'small target', 'tiny target'][Math.min(3, i)] : '') }));
  const book = [];
  const B = (id, cat, name, src, kind, about, lv, more) => book.push(Object.assign({ id, cat, name, src, kind, about, lv, levels: lv.map((_, i) => i), word: i => (lv[i] || lv[0]).w }, more || {}));
  const dFR = [-0.97, -0.243], dFR30 = [-0.9, -0.43];
  // --- potting ---
  B('straight', 'pot', 'Straight-in ladder', 'Bob Jewett', 'pot', 'A straight-in shot into the far right corner, the object ball one diamond out, then two, up to five.',
    [1, 2, 3, 4, 5].map(d => ({ o: [al(FR, dFR, d)], pk: FR, cut: 0, k: 1.4, w: d + ' diamond' + (d > 1 ? 's' : '') + ' out' })));
  B('longstraight', 'pot', 'Long straight shot', 'Bob Jewett', 'pot', 'The object ball on the foot spot, straight into the near right corner; the cue ball moves back each step.',
    [1, 1.6, 2.2].map((k, i) => ({ o: [[6, 2]], pk: NR, cut: 0, k, w: ['close', 'further back', 'long'][i] })));
  B('spot', 'pot', 'Spot shot', 'classic', 'pot', 'Object ball on the foot spot, cue ball on the head spot: into a corner, then from further up and down the head string.',
    [{ o: [[6, 2]], c: [2, 2], pk: FR, w: 'head spot, far corner' }, { o: [[6, 2]], c: [2, 2], pk: NR, w: 'head spot, near corner' }, { o: [[6, 2]], c: [2, 3], pk: NR, w: 'from up the head string' }, { o: [[6, 2]], c: [2, 1], pk: FR, w: 'from down the head string' }]);
  B('sidecut', 'pot', 'Cut to the side', 'Bob Jewett', 'pot', 'The object ball in front of the far side pocket, cut in at 15° up to 60°.',
    [15, 30, 45, 60].map(c => ({ o: [[4.3, 3]], pk: FS, cut: c, k: 1.5, w: c + '° cut' })));
  B('sidenear', 'pot', 'Into the near side', 'classic', 'pot', 'Straight and cut shots into the near side pocket, shot from the far side of the table.',
    [[1, 0], [1.5, 0], [2, 0], [1.5, 20], [2, 30]].map(([d, c]) => ({ o: [al(NS, [0.34, 0.94], d)], pk: NS, cut: c, k: 1.3, w: d + ' diamond' + (d > 1 ? 's' : '') + ' out' + (c ? ', ' + c + '° cut' : ', straight') })));
  B('frozenrail', 'pot', 'Frozen on the rail', 'classic', 'pot', 'The object ball frozen on the far rail, cut down the rail into the far right corner.',
    [[1, 30], [2, 30], [3, 30], [3, 50]].map(([d, c]) => ({ o: [[8 - d, 4 - fz]], pk: FR, cut: c, k: 1.5, w: d + ' diamond' + (d > 1 ? 's' : '') + ' up, ' + c + '° cut' })));
  B('backcut', 'pot', 'Back cuts', 'classic', 'pot', 'Cuts into the far right corner with the cue ball on the pocket\'s side of the ball, the hardest look to aim.',
    [25, 35, 45, 55].map(c => ({ o: [[6.5, 2.4]], pk: FR, cut: c, k: 1.4, side: 'back', w: c + '° back cut' })));
  B('longcut', 'pot', 'Long cuts down the table', 'classic', 'pot', 'The object ball near the far left corner, cut in from the other end of the table.',
    [15, 25, 35, 45].map(c => ({ o: [[1.3, 3.2]], pk: FL, cut: c, k: 3, w: c + '° cut, long' })));
  B('hanger', 'pot', 'Sharp cuts near the pocket', 'classic', 'pot', 'The object ball half a diamond from the far right corner; sharper and sharper cuts.',
    [40, 55, 65, 75].map(c => ({ o: [al(FR, dFR30, 0.6)], pk: FR, cut: c, k: 1.4, w: c + '° cut' })));
  B('sidethin', 'pot', 'Thin cuts into the side', 'classic', 'pot', 'The object ball off the far side pocket, cut in thin.',
    [40, 50, 60].map(c => ({ o: [[3.6, 3.3]], pk: FS, cut: c, k: 1.4, w: c + '° cut' })));
  B('kitchen', 'pot', 'Long shots from the kitchen', 'classic', 'pot', 'The cue ball behind the head string, the object ball up by the far right corner.',
    [10, 20, 30, 40].map(c => ({ o: [[6.3, 3]], pk: FR, cut: c, k: 3.5, w: c + '° cut, long' })));
  B('cuerail', 'pot', 'Cue ball on the rail', 'classic', 'pot', 'The cue ball frozen on the far rail: a jacked-up bridge, the object ball into the near right corner.',
    [2.5, 3.5, 4.5].map((x, i) => ({ o: [[5.5, 2]], c: [x, 4 - fz], pk: NR, w: ['easy angle', 'more cut', 'most cut'][i] })));
  B('overball', 'pot', 'Shooting over a ball', 'classic', 'pot', 'A ball just behind the cue ball, so you bridge over it; the object ball into the far right corner.',
    [10, 20, 30].map(c => ({ o: [[6, 2.6]], pk: FR, cut: c, k: 1.2, bridge: true, w: c + '° cut' })));
  B('combo', 'pot', 'Combinations', 'Dr. Dave', 'pot', 'Drive the first ball into the second to pot it in the far right corner. Further apart and cut each step.',
    [[0.4, 0], [0.8, 0], [0.8, 15], [1.3, 15]].map(([d, c]) => { const t = al(FR, dFR30, 0.9); return { o: [ghostBack(t, FR, d), t], t: 1, combo: true, pk: FR, cut: c, k: 1.2, w: (d < 0.5 ? 'close' : d < 1 ? 'apart' : 'far apart') + (c ? ', cut' : ', straight') }; }));
  B('deadcombo', 'pot', 'Frozen combinations', 'classic', 'pot', 'Two balls frozen together, lined up at the far right corner: hit the first anywhere and the second goes in.',
    [1.2, 1.8].map(d => { const t = al(FR, dFR30, d); return { o: [ghostBack(t, FR, -0.0), t], t: 1, combo: true, pk: FR, cut: d > 2 ? 10 : 20, k: 1.2, w: d + ' diamonds out' }; }));
  B('carom', 'pot', 'Caroms off a ball', 'Dr. Dave', 'pot', 'Glance the cue ball off the first ball into the second to pot it (the 90° rule).',
    [[0.8, 35], [1.2, 40], [1.6, 45]].map(([L, th]) => ({ o: [null, al(FR, dFR30, 0.8)], t: 1, carom: { L, th }, pk: FR, k: 1.2, w: L + ' diamonds of carom' })));
  // --- cue ball control and speed ---
  const sfd = { o: [[6, 2]], pk: NR, cut: 0, k: 1.3 };
  B('drawlad', 'cb', 'Draw ladder', 'Bob Jewett', 'pot', 'Straight into the near right corner, drawing the cue ball back to a target half a diamond further each step.',
    [0.5, 1, 1.5, 2].map(d => Object.assign({}, sfd, { z: { back: d, r: 0.4 }, w: 'draw ' + d + ' diamond' + (d > 1 ? 's' : '') })), { fam: 'draw' });
  B('follad', 'cb', 'Follow ladder', 'Bob Jewett', 'pot', 'Straight into the far right corner, following the cue ball to a target further through each step.',
    [0.75, 1.25, 1.75].map(d => ({ o: [al(FR, dFR, 3)], pk: FR, cut: 0, k: 1.2, z: { fwd: d, r: 0.4 }, w: 'follow ' + d + ' diamonds' })), { fam: 'follow' });
  B('sfd', 'cb', 'Stop, follow and draw', 'Dr. Dave', 'pot', 'One straight shot, three results: stop the cue ball, follow it a diamond, draw it a diamond; then further.',
    [[{ r: 0.25 }, 'stop'], [{ fwd: 1, r: 0.4 }, 'follow 1 diamond'], [{ back: 1, r: 0.4 }, 'draw 1 diamond'], [{ fwd: 1.5, r: 0.4 }, 'follow 1½ diamonds'], [{ back: 1.75, r: 0.4 }, 'draw 1¾ diamonds']].map(([z, w]) => Object.assign({}, sfd, { z, w })), { fam: 'stun' });
  B('stunthru', 'cb', 'Stun through and stun back', 'classic', 'pot', 'Straight in: the cue ball a few inches past the contact point, then a few inches back.',
    [[{ fwd: 0.3, r: 0.25 }, 'stun through'], [{ back: 0.3, r: 0.25 }, 'stun back'], [{ fwd: 0.6, r: 0.25 }, 'a little more through'], [{ back: 0.6, r: 0.25 }, 'a little more back']].map(([z, w]) => Object.assign({}, sfd, { z, w })), { fam: 'stun' });
  const tan30 = { o: [al(FR, dFR30, 2)], pk: FR, cut: 30, k: 1.5 };
  B('tangent', 'cb', 'Stun along the tangent line', 'Dr. Dave', 'pot', 'A 30° cut: stun the cue ball so it goes straight out along the 90° line, to a target further out each step.',
    [1, 1.8, 2.6].map(d => Object.assign({}, tan30, { z: { tan: d, r: 0.45 }, w: 'out ' + d + ' diamonds' })), { fam: 'stun' });
  B('drawang', 'cb', 'Draw at an angle', 'Dr. Dave', 'pot', 'A 25° cut with draw: the cue ball comes back off the tangent line to a target.',
    [[0.6, -0.5], [0.9, -0.9], [1.1, -1.3]].map(([a, b], i) => Object.assign({}, tan30, { cut: 25, z: { tu: [a, b], r: 0.45 }, w: ['a little draw', 'more draw', 'lots of draw'][i] })), { fam: 'draw' });
  B('folang', 'cb', 'Follow at an angle', 'Dr. Dave', 'pot', 'A 25° cut with follow: the cue ball bends forward off the tangent line to a target.',
    [[0.6, 0.4], [0.8, 0.8], [0.9, 1.2]].map(([a, b], i) => Object.assign({}, tan30, { cut: 25, z: { tu: [a, b], r: 0.45 }, w: ['a little follow', 'more follow', 'lots of follow'][i] })), { fam: 'follow' });
  B('wagon', 'cb', 'Wagon wheel', 'Dr. Dave', 'pot', 'The same 30° cut into the far right corner every time; the cue ball goes to a different target, round the table like the spokes of a wheel.',
    [[5.2, 1.2], [3.8, 2], [6.6, 1], [2.6, 2.6], [5.2, 3.1], [2.2, 1.2]].map((p, i) => ({ o: [al(FR, dFR30, 1.2)], pk: FR, cut: 30, k: 2, z: { at: p, r: 0.6 }, w: 'spoke ' + (i + 1) })));
  B('target', 'cb', 'Target practice', 'Dr. Dave', 'pot', 'A gentle cut into the far right corner, sending the cue ball to targets around the table.',
    [[5, 1.8], [6.6, 1.1], [3.8, 2.6], [3, 1.4]].map((p, i) => ({ o: [[6, 2.6]], pk: FR, cut: 15, k: 1.5, z: { at: p, r: 0.5 }, w: 'target ' + (i + 1) })));
  B('updown', 'cb', 'Up and down the table', 'Dr. Dave', 'z', 'The cue ball alone from the left end: up to the right end rail and back, stopping on a target. Each step comes further back.',
    [6.5, 5, 3.5, 2].map(x => ({ c: [1, 2], z: { box: [x - 0.4, 0.5, x + 0.4, 3.5] }, via: 'right', w: 'back to ' + (8 - x) + ' diamonds from the end' })), { fam: 'speed' });
  B('lag', 'cb', 'Lag to the rail', 'classic', 'z', 'The cue ball up to the far end and back, as close as you can to the end rail you shot from.',
    [0.6, 0.4, 0.25].map((d, i) => ({ c: [0.7, 2], z: { box: [fz, 0.3, fz + d, 3.7] }, via: 'right', w: ['within ' + d + ' of a diamond', 'closer', 'closest'][i] })), { fam: 'speed' });
  B('speedlad', 'cb', 'Speed ladder', 'Bob Jewett', 'z', 'The cue ball alone, no rail: stop it in a box a diamond further up the table each step.',
    [3, 4, 5, 6, 7].map(x => ({ c: [1, 1.4], z: { box: [x - 0.35, 0.4, x + 0.35, 3.6] }, w: 'to the ' + x + 'th diamond' })), { fam: 'speed' });
  B('drawlong', 'cb', 'Power draw', 'classic', 'pot', 'Into the far left corner, drawing the cue ball back down the table.',
    [2.5, 3.5, 4.5].map(d => ({ o: [[1.5, 3.6]], pk: FL, cut: 0, k: 1.3, z: { back: d, r: 0.6 }, w: 'back ' + d + ' diamonds' })), { fam: 'draw' });
  // --- position: pot the ball and leave the cue ball where the next one is easy (a next ball on its mark shows it) ---
  const P1 = (id, name, src, about, base) => B(id, 'pos', name, src, 'pot', about, zr(base, [0.8, 0.6, 0.45]), { fam: 'shape' });
  P1('poscenter', 'Back to the middle', 'classic', 'A cut into the near right corner; the cue ball comes back to the middle of the table.', { o: [[6.9, 0.9]], pk: NR, cut: 30, k: 1.5, z: { at: [4.6, 2] }, w: 'middle' });
  P1('posside', 'Corner, then the side', 'classic', 'Pot into the far right corner and get the angle on the next ball, by the far side pocket.', { o: [[6.4, 3.1], [3.5, 3.3]], nx: 1, pk: FR, cut: 25, k: 1.4, z: { at: [3.3, 2.1] }, w: 'shape for the side' });
  P1('posend', 'Off the end rail', 'classic', 'Pot along the far rail and come off the end rail for the next ball.', { o: [[6.6, 3.6], [5.5, 1.2]], nx: 1, pk: FR, cut: 35, k: 1.4, side: 'back', z: { at: [6.9, 2] }, w: 'off the end rail' });
  P1('poscross', 'Across the table', 'classic', 'Pot into the far right corner and send the cue ball across the table to the near side.', { o: [al(FR, dFR30, 1.5), [5, 0.6]], nx: 1, pk: FR, cut: 40, k: 1.4, z: { at: [5.6, 1.2] }, w: 'across' });
  P1('poslong', 'Two rails for shape', 'classic', 'Pot into the far right corner; two rails bring the cue ball back up the table.', { o: [al(FR, dFR30, 1.2), [2.5, 2.8]], nx: 1, pk: FR, cut: 45, k: 1.4, z: { at: [3.6, 1.9] }, w: 'two rails' });
  P1('posshort', 'Stay short', 'classic', 'A soft cut: keep the cue ball on this side of the next ball.', { o: [[5.8, 2.8], [5.2, 1.4]], nx: 1, pk: FR, cut: 20, k: 1.3, z: { at: [5.6, 2.1] }, w: 'stay short' });
  P1('posdraw', 'Draw for shape', 'classic', 'Draw back from a straight-ish shot to the angle on the next ball.', { o: [[6.2, 2.9], [3, 1.4]], nx: 1, pk: FR, cut: 10, k: 1.3, z: { at: [4.9, 2.3] }, w: 'draw back' });
  P1('poskitchen', 'Out of the kitchen', 'classic', 'Pot from near the left end and bring the cue ball up the table past the side pockets.', { o: [[1.2, 3.1], [6, 2]], nx: 1, pk: FL, cut: 30, k: 1.4, z: { at: [4.8, 1.9] }, w: 'up table' });
  // --- banks and kicks ---
  B('bankcorner', 'bk', 'Cross-corner bank', 'Bob Jewett', 'pot', 'The object ball off the near rail into the far right corner. It moves further away each step, then with a cut.',
    [[5.5, 0], [5, 0], [4.5, 0], [5, 20]].map(([x, c]) => ({ o: [[x, 1.2]], pk: FR, bank: 'near', cut: c, k: 1.3, w: (8 - x) + ' diamonds from the corner' + (c ? ', cut' : '') })), { fam: 'bank' });
  B('banklong', 'bk', 'Long bank', 'classic', 'pot', 'The object ball off the right end rail, back the length of the table into the far left corner.',
    [4.5, 3.5, 2.5].map((x, i) => ({ o: [[x, 2.6]], pk: FL, bank: 'right', cut: 0, k: 1.3, w: ['short', 'longer', 'full length'][i] })), { fam: 'bank' });
  B('bankfar', 'bk', 'Bank into the near side', 'Bob Jewett', 'pot', 'The object ball off the far rail into the near side pocket.',
    [0, 15, 25].map(c => ({ o: [[5.4, 3]], pk: NS, bank: 'far', cut: c, k: 1.3, w: c ? c + '° cut' : 'straight' })), { fam: 'bank' });
  B('bankend', 'bk', 'Short bank off the end rail', 'classic', 'pot', 'The object ball off the right end rail into the far right corner.',
    [0, 15, 25].map(c => ({ o: [[6.8, 1.2]], pk: FR, bank: 'right', cut: c, k: 1.3, w: c ? c + '° cut' : 'straight' })), { fam: 'bank' });
  B('bankcut', 'bk', 'Cut banks to the side', 'Bob Jewett', 'pot', 'Like the cross-side bank, but the object ball is cut into the near rail.',
    [15, 25, 35].map(c => ({ o: [[4.5, 1.5]], pk: FS, bank: 'near', cut: c, k: 1.3, w: c + '° cut' })), { fam: 'bank' });
  B('kickone', 'bk', 'One-rail kick', 'Dr. Dave', 'kick', 'A ball blocks the way: kick off a rail and hit the target ball first.',
    [[[2, 2.4], [6, 3.2], [4, 2.8]], [[2, 1.2], [6, 3.2], [4, 2.2]], [[1.5, 3.3], [6.5, 1.2], [4, 2.25]]].map(([c, t, b], i) => ({ c, o: [t, b], blk: 1, w: ['easy kick', 'longer kick', 'across the table'][i] })), { fam: 'bank' });
  B('kickpot', 'bk', 'Kick in a hanger', 'classic', 'kick', 'A ball hanging in the far right corner and a ball in the way: kick it in.',
    [[[4, 2.2], [5.8, 3.1]], [[3, 1.4], [5.5, 2.6]], [[2, 2.6], [5, 3.3]]].map(([c, b], i) => ({ c, o: [[7.78, 3.8], b], blk: 1, pk: FR, pot: true, w: ['close', 'further', 'long'][i] })), { fam: 'bank' });
  B('kicktwo', 'bk', 'Two-rail kick', 'Dr. Dave', 'kick', 'Two rails round a blocking ball to hit the target first.',
    [[[6, 3.3], [2, 3.3], [4, 3.3]], [[6.5, 2.5], [1.5, 2.8], [4, 2.65]]].map(([c, t, b], i) => ({ c, o: [t, b], blk: 1, w: ['along the rail', 'across'][i] })), { fam: 'bank' });
  B('kickend', 'bk', 'Kick off the end rail', 'classic', 'kick', 'The target is past a blocking ball: off the right end rail and back into it.',
    [[[3, 2], [5.6, 1.2], [4.5, 2]], [[2.5, 2.8], [5.8, 3.2], [4.2, 2.9]]].map(([c, t, b], i) => ({ c, o: [t, b], blk: 1, w: ['straight back', 'at an angle'][i] })), { fam: 'bank' });
  // --- safeties ---
  B('safelag', 'safe', 'Lag safety', 'Dr. Dave', 'safe', 'Hit the object ball to the far end rail and keep the cue ball in the other half of the table.',
    [[7.3, 3.6], [7.5, 3.6], [7.6, 3.4]].map(([ox, cx], i) => ({ c: [2, 2], o: [[5.5, 2.2]], oz: { box: [ox, 0.3, 8 - fz, 3.7] }, z: { box: [fz, fz, cx, 4 - fz] }, w: ['to the rail', 'closer to it', 'tight'][i] })), { fam: 'safety' });
  B('safehide', 'safe', 'Hide behind a ball', 'classic', 'safe', 'Hit the target and leave the cue ball behind the blocking ball.',
    [0.7, 0.55, 0.4].map((r, i) => ({ c: [2, 1.4], o: [[3.4, 3], [6.4, 2]], z: { at: [7.1, 2], r }, w: ['big target', 'smaller', 'small'][i] })), { fam: 'safety' });
  B('safethin', 'safe', 'Thin-hit safety', 'classic', 'safe', 'Clip the object ball thin so it stays at this end while the cue ball runs to the far end.',
    [6, 6.6, 7.1].map((x, i) => ({ c: [2, 1.5], o: [[3.5, 3.2]], z: { box: [x, fz, 8 - fz, 4 - fz] }, oz: { box: [fz, fz, 4.5, 4 - fz] }, w: ['past the ' + x + 'th diamond', 'further', 'to the end'][i] })), { fam: 'safety' });
  B('safefreeze', 'safe', 'Stop on the ball', 'classic', 'safe', 'Roll the object ball softly and stop the cue ball close to where it ends up.',
    [0.6, 0.4, 0.25].map((r, i) => ({ c: [2, 2], o: [[5.5, 2.4]], z: { ob: true, r }, w: ['within ' + r + ' of a diamond', 'closer', 'touching'][i] })), { fam: 'safety' });
  // --- runouts and patterns (ball in hand to start) ---
  const line = (n, x0, x1, y) => Array.from({ length: n }, (_, i) => [+(x0 + (x1 - x0) * i / (n - 1)).toFixed(2), y]);
  B('lineup', 'run', 'Line-up', 'classic', 'run', 'Balls in a line down the middle of the table; ball in hand, run them all in any order.',
    [4, 6, 8].map(n => ({ o: line(n, 7.25 - (n - 1) * 0.55, 7.25, 2), w: n + ' balls' })), { fam: 'shape' });
  B('ldrill', 'run', 'L drill', 'classic', 'run', 'Balls in an L at the right end; ball in hand, run them all.',
    [{ o: [[6.5, 0.9], [6.5, 1.6], [6.5, 2.3], [6.5, 3]], w: '4 balls' }, { o: [[6.5, 0.9], [6.5, 1.6], [6.5, 2.3], [6.5, 3], [5.8, 3], [5.1, 3]], w: '6 balls' }], { fam: 'shape' });
  B('mightyx', 'run', 'Mighty X', 'Bert Kinister', 'run', 'Balls on the two diagonals of an X; ball in hand, run them all.',
    [{ o: [[6, 2], [5.4, 1.4], [6.6, 2.6], [5.4, 2.6], [6.6, 1.4]], w: '5 balls' }, { o: [[6, 2], [5.4, 1.4], [6.6, 2.6], [5.4, 2.6], [6.6, 1.4], [4.8, 0.8], [7.2, 3.2], [4.8, 3.2], [7.2, 0.8]], w: '9 balls' }], { fam: 'shape' });
  B('threeball', 'run', 'Three-ball runout', 'Dr. Dave', 'run', 'Three balls spread out; ball in hand, run them. A different layout each step.',
    [[[5, 1.5], [6.5, 3], [2.5, 2.5]], [[3, 3.4], [6, 1], [7, 2.5]], [[2, 1], [4.6, 2.8], [7.2, 3.2]], [[1.2, 2.8], [5.5, 2.2], [3.4, 0.8]]].map((o, i) => ({ o, w: 'layout ' + (i + 1) })), { fam: 'shape' });
  B('fiveball', 'run', 'Five-ball runout', 'classic', 'run', 'Five balls spread round the table; ball in hand, run them.',
    [[[2, 3], [3.5, 1.2], [5, 2.6], [6.5, 1], [7.2, 3.3]], [[1, 1.2], [2.8, 2.6], [4.6, 3.4], [6, 2], [7, 0.8]]].map((o, i) => ({ o, w: 'layout ' + (i + 1) })), { fam: 'shape' });
  B('circle', 'run', 'Circle drill', 'classic', 'run', 'Six balls in a ring round the middle of the right half; ball in hand, run them.',
    [{ o: Array.from({ length: 6 }, (_, i) => [+(6 + 0.8 * Math.cos(i * Math.PI / 3)).toFixed(2), +(2 + 0.8 * Math.sin(i * Math.PI / 3)).toFixed(2)]), w: '6 balls' }], { fam: 'shape' });
  B('railballs', 'run', 'Balls on the rails', 'classic', 'run', 'Balls frozen on the rails; ball in hand, run them all.',
    [{ o: [[2, 4 - fz], [6, 4 - fz], [8 - fz, 1.5], [6.5, fz]], w: '4 balls' }, { o: [[2, 4 - fz], [3, 4 - fz], [6, 4 - fz], [8 - fz, 1.5], [6.5, fz], [fz, 2.5]], w: '6 balls' }], { fam: 'shape' });
  B('aroundtable', 'run', 'Around the table', 'classic', 'run', 'A ball in front of every pocket; ball in hand, run them.',
    [{ o: [[0.5, 0.5], [7.5, 0.5], [0.5, 3.5], [7.5, 3.5], [4, 3.55], [4, 0.45]], w: '6 balls' }], { fam: 'shape' });
  B('twoball', 'run', 'Two-ball shape', 'classic', 'run', 'Two balls: pot one and get shape on the other. A different pair each step.',
    [[[6, 3], [2.5, 1.2]], [[5, 1], [5.5, 3.2]], [[2, 2.8], [7, 1.6]], [[3.6, 3.4], [6.8, 2.2]]].map((o, i) => ({ o, w: 'pair ' + (i + 1) })), { fam: 'shape' });
  B('rotpat', 'run', 'Rotation pattern', 'Dr. Dave', 'rot', 'Six numbered balls on their marks: run them in order, lowest first, ball in hand.',
    [{ o: [[6, 3], [2, 1], [5, 1.2], [3, 3.2], [7, 2], [4.6, 2.2]], w: '1 to 6' }], { fam: 'shape' });
  B('rot3', 'run', 'Three-ball rotation', 'Bob Jewett', 'rot', 'The 1, 2 and 3 on their marks: run them in order.',
    [[[2.5, 3.2], [6.5, 1], [5, 3.3]], [[6.5, 2.8], [1.5, 1.4], [4.6, 0.8]]].map((o, i) => ({ o, w: 'layout ' + (i + 1) })), { fam: 'shape' });
  B('eightpat', 'run', '8-ball pattern', 'Dr. Dave', 'run', 'Seven balls spread like an 8-ball rack after the break; ball in hand, run them all.',
    [{ o: [[1.4, 3], [2.6, 1.4], [3.4, 3.3], [4.8, 2.2], [5.6, 0.8], [6.6, 3.1], [7.2, 1.8]], w: '7 balls' }], { fam: 'shape' });
  const FREE = 'No marks: rack and break or spread the balls by hand, take ball in hand, and run as many as you can.';
  B('ghost9', 'run', 'Play the ghost: 9-ball', 'classic', 'freerot', 'Break the 9 balls, ball in hand, run them in order. Miss and the ghost wins the rack. ' + FREE, [{ w: '9-ball' }], { fam: 'shape' });
  B('ghost8', 'run', 'Play the ghost: 8-ball', 'classic', 'free', 'Break a full rack, ball in hand, run all the balls in any order. ' + FREE, [{ w: '8-ball' }], { fam: 'shape' });
  B('ghost10', 'run', 'Play the ghost: 10-ball', 'classic', 'freerot', 'Break 10 balls, ball in hand, run them in order. ' + FREE, [{ w: '10-ball' }], { fam: 'shape' });
  B('rot15', 'run', '15-ball rotation', 'Dr. Dave', 'freerot', 'All fifteen balls, lowest first, as far as you can go. ' + FREE, [{ w: '15 balls' }], { fam: 'shape' });
  B('equaloff', 'run', 'Equal Offense', 'Bob Jewett', 'free', 'Break a full rack, ball in hand, run as many as you can in any order; the count is your score. ' + FREE, [{ w: '15 balls' }], { fam: 'shape' });
  B('rds', 'run', 'Runout Drill System', 'Dr. Dave', 'free', 'Drop a handful of balls on the table at random, ball in hand, run them all. ' + FREE, [{ w: 'random layout' }], { fam: 'shape' });
  B('qskills', 'run', 'Q Skills', 'Allen Hopkins', 'free', 'Break 15 balls, ball in hand, run what you can. ' + FREE, [{ w: '15 balls' }], { fam: 'shape' });
  const byId = id => LIST.find(d => d.id === id);
  for (const d of LIST) d.cat = { cut: 'pot', thin: 'pot', bank: 'bk', stop: 'cb' }[d.id];
  LIST.find(d => d.id === 'bank').fam = 'bank'; LIST.find(d => d.id === 'stop').fam = 'stun';
  LIST.push(...book);
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const RUNK = { run: 1, rot: 1, free: 1, freerot: 1 };
  // where the balls go for a book drill's level: the same fields as setup above (O the target, C the cue ball, G where the
  // ball that is hit must be met, Pk the pocket, aimAt where the target is sent: the pocket, or its mirror in a rail for a
  // bank), plus marks (each ball's X: { p, cue, lab }), zone / oz (where the cue ball / object ball must finish: { c, r } or
  // { box } in inches, or { ob: r }: within r of where the object ball ends) and via (a rail the cue ball must reach)
  function gsetup(d, level, P, view) {
    const li = Math.max(0, Math.min(d.lv.length - 1, level || 0)), L = d.lv[li], dia = P.L / 8, R = P.R, T = p => view(p[0], p[1]);
    const pkOf = q => { const a = T(q); return P.pockets.reduce((b, k, i) => Math.hypot(k.x - a[0], k.y - a[1]) < Math.hypot(P.pockets[b].x - a[0], P.pockets[b].y - a[1]) ? i : b, 0); };
    const obs = (L.o || []).map(p => p ? T(p) : null), ti = L.t || 0, pocket = L.pk ? pkOf(L.pk) : null, Pk = pocket != null ? [P.pockets[pocket].x, P.pockets[pocket].y] : null;
    const on = p => p[0] > R + 0.4 && p[1] > R + 0.4 && p[0] < P.L - R - 0.4 && p[1] < P.W - R - 0.4, phone = T([4, 0]);
    // (owner, Nov 3: never have him shoot from behind the near rail's middle, where the phone stands)
    const stands = (C, w) => { let p = C.slice(); for (let i = 0; i < 500 && p[0] > 0 && p[1] > 0 && p[0] < P.L && p[1] < P.W; i++) p = [p[0] - w[0] * 0.5, p[1] - w[1] * 0.5]; return Math.hypot(p[0] - phone[0], p[1] - phone[1]) >= 2 * dia; };
    const free = (c, skip) => obs.every((q, i) => !q || i === skip || (Math.hypot(q[0] - c.C[0], q[1] - c.C[1]) > 3 * R && segD(q, c.C, c.G) > 2 * R + 0.2));
    const pick = (cands, side, must) => { const ok = cands.filter(c => on(c.C) && free(c, c.skip)), st = ok.filter(c => stands(c.C, c.w));
      return (st.length || must ? st : ok).sort(side === 'back' && Pk ? (a, b) => hyp(a.C, Pk) - hyp(b.C, Pk) : (a, b) => Math.abs(a.C[1] - P.W / 2) - Math.abs(b.C[1] - P.W / 2))[0] || null; };
    // (the cue ball as far back as asked, closer in if that leaves him at the phone or off the table; at the phone only if nothing else will do)
    const cutC = (G, u, cut, k0, skip) => { for (const must of [true, false]) for (let k = k0; k >= 0.6; k -= 0.1) { const c = pick([1, -1].map(s => { const w = rot(u, s * cut * D2); return { C: [G[0] - w[0] * k * dia, G[1] - w[1] * k * dia], w, G, skip }; }), L.side, must); if (c) return c; } return null; };
    let O = obs[ti] || null, aimAt = Pk, G = null, u = null, C = L.c ? T(L.c) : null, w = null;
    if (L.bank && Pk) { const e = T(L.bank === 'near' ? [4, 0] : L.bank === 'far' ? [4, 4] : L.bank === 'left' ? [0, 2] : [8, 2]);
      if (L.bank === 'near' || L.bank === 'far') { const yr = e[1] < P.W / 2 ? R : P.W - R; aimAt = [Pk[0], 2 * yr - Pk[1]]; } else { const xr = e[0] < P.L / 2 ? R : P.L - R; aimAt = [2 * xr - Pk[0], Pk[1]]; } }
    if (O && aimAt) { u = unit(O, aimAt); G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]]; }
    let hit = O, hitI = ti;
    // a combination: the cue ball sends ball 0 into the target's ghost
    if (L.combo && G) { hitI = 0; hit = obs[0]; const u1 = unit(hit, G); G = [hit[0] - 2 * R * u1[0], hit[1] - 2 * R * u1[1]]; u = u1; }
    // a carom: the cue ball glances off ball 0 (cut th degrees) and runs along the tangent line into the target's ghost
    if (L.carom && G) { const v = u, G1 = G, G0 = [G1[0] - v[0] * L.carom.L * dia, G1[1] - v[1] * L.carom.L * dia], th = L.carom.th * D2; const cands = [];
      for (const s of [1, -1]) { const n = [-v[1] * s, v[0] * s], O0 = [G0[0] + n[0] * 2 * R, G0[1] + n[1] * 2 * R], ww = [Math.cos(th) * n[0] + Math.sin(th) * v[0], Math.cos(th) * n[1] + Math.sin(th) * v[1]];
        if (on(O0)) cands.push({ C: [G0[0] - ww[0] * (L.k || 1.2) * dia, G0[1] - ww[1] * (L.k || 1.2) * dia], w: ww, G: G0, O0, skip: 0 }); }
      obs[0] = [0, 0]; const best = pick(cands.map(c => Object.assign({}, c))); if (best) { obs[0] = best.O0; C = best.C; w = best.w; G = G0; hitI = 0; hit = best.O0; } }
    if (!C && L.cut != null && G) { const c = cutC(G, u, L.cut, L.k || 1.5, hitI); if (c) { C = c.C; w = c.w; } }
    if (C && G && !w) w = unit(C, G);
    if (L.bridge && C && w) obs.push([C[0] - w[0] * 0.32 * dia, C[1] - w[1] * 0.32 * dia]);
    const zone = (z, ofOb) => { if (!z) return null; const r = (z.r || 0.5) * dia;
      if (z.box) { const a = T([z.box[0], z.box[1]]), b = T([z.box[2], z.box[3]]); return { box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] }; }
      if (z.at) return { c: T(z.at), r }; if (z.ob) return { ob: r }; if (ofOb || !G || !u) return null;
      const ww = w || u, t0 = [-u[1], u[0]], sg = Math.sign(t0[0] * ww[0] + t0[1] * ww[1]) || 1, t = [t0[0] * sg, t0[1] * sg];
      if (z.back != null) return { c: [G[0] - ww[0] * z.back * dia, G[1] - ww[1] * z.back * dia], r };
      const [a, b] = z.tu || (z.tan != null ? [z.tan, 0] : z.fwd != null ? [0, z.fwd] : [0, 0]);
      return { c: [G[0] + (t[0] * a + u[0] * b) * dia, G[1] + (t[1] * a + u[1] * b) * dia], r }; };
    let via = null; if (L.via) { const e = T(L.via === 'right' ? [8, 2] : L.via === 'left' ? [0, 2] : L.via === 'far' ? [4, 4] : [4, 0]); via = L.via === 'right' || L.via === 'left' ? { x: e[0] < P.L / 2 ? R : P.L - R } : { y: e[1] < P.W / 2 ? R : P.W - R }; }
    const isRun = !!RUNK[d.kind], rotK = d.kind === 'rot' || d.kind === 'freerot';
    const marks = obs.map((p, i) => ({ p, cue: false, lab: rotK ? String(i + 1) : i === L.blk ? 'in the way' : i === L.nx ? 'next' : L.bridge && i === obs.length - 1 ? 'behind' : null })).filter(m => m.p);
    if (C) marks.push({ p: C, cue: true, lab: 'cue' });
    return { id: d.id, gen: true, kind: d.kind, level: li, value: li, word: L.w, O: isRun ? null : O, C, G, pocket, aimAt, Pk, hit: hitI, obs, marks, zone: zone(L.z), oz: zone(L.oz, true), via,
      contact: d.kind === 'safe' || d.kind === 'kick', pot: d.kind === 'pot' || !!L.pot, run: isRun, rot: rotK, free: d.kind === 'free' || d.kind === 'freerot', n: obs.filter(Boolean).length, blk: L.blk != null ? obs[L.blk] : null };
  }
  const inZone = (z, p, obEnd) => !z || (!!p && (z.box ? p[0] >= z.box[0] && p[0] <= z.box[2] && p[1] >= z.box[1] && p[1] <= z.box[3] : z.ob != null ? !!obEnd && hyp(p, obEnd) <= z.ob : hyp(p, z.c) <= z.r));
  // a book drill's shot (not a run): { scored, made, pocketed, stopped (the cue ball in its zone, null without one), contact, cut }
  function gscore(st, shot, P) {
    const R = P.R, at = b => [b.rx != null ? b.rx : b.x, b.ry != null ? b.ry : b.y];
    const cue0 = (shot.before || []).find(b => (shot.cueKey != null && b.key === shot.cueKey) || b.num === 0);
    const cue1 = cue0 && (shot.after || []).find(b => b.key === cue0.key) || (shot.after || []).find(b => b.num === 0);
    const cueEnd = !shot.scratch && cue1 && cue1.state !== 'hidden' ? [cue1.x, cue1.y] : null;
    let viaOk = true; if (st.via && cue0) { const pth = (shot.paths || []).find(p => p.key === cue0.key);
      if (pth && pth.p && pth.p.length) viaOk = pth.p.some(q => st.via.x != null ? Math.abs(q[1] - st.via.x) < R + 1.5 : Math.abs(q[2] - st.via.y) < R + 1.5); }
    if (st.kind === 'z') { if (!cue0) return { scored: false }; const moved = cueEnd ? hyp(cueEnd, at(cue0)) : 99; if (moved < 4) return { scored: false };
      const zok = inZone(st.zone, cueEnd) && viaOk; return { scored: true, made: zok, pocketed: false, stopped: zok, contact: null, cut: null }; }
    const near = (p, skip) => (shot.before || []).filter(b => b !== cue0 && b.num !== 0 && !skip.includes(b)).map(b => ({ b, d: hyp(at(b), p) })).filter(x => x.d <= 8).sort((a, b) => a.d - b.d)[0];
    const tg = near(st.O, []); if (!tg) return { scored: false };
    const ob = tg.b, blk = st.blk ? near(st.blk, [ob]) : null, first = shot.first != null ? shot.first : shot.firstNum;
    const m = (shot.made || []).find(q => (q.key != null && q.key === ob.key) || (ob.num != null && q.num === ob.num));
    const pocketed = !!m && (st.pocket == null || m.pocket == null || m.pocket === st.pocket || !!m.late);
    const ob1 = (shot.after || []).find(b => b.key === ob.key), obEnd = ob1 && ob1.state !== 'hidden' && !m ? [ob1.x, ob1.y] : null;
    // the target hit first: by number when the first ball is known; otherwise it moved and the ball in the way did not
    let contact = null; if (st.contact) { if (first != null && ob.num != null) contact = first === ob.num; else { const mv = !!m || (obEnd && hyp(obEnd, at(ob)) > 1); const b1 = blk && (shot.after || []).find(b => b.key === blk.b.key); contact = mv && !(b1 && hyp([b1.x, b1.y], at(blk.b)) > 1); } }
    const zok = st.zone ? inZone(st.zone, cueEnd, obEnd) : null, ozok = st.oz ? inZone(st.oz, obEnd) : null;
    let made; if (st.kind === 'safe') made = !!contact && zok !== false && ozok !== false && !shot.scratch;
    else if (st.kind === 'kick') made = st.pot ? pocketed && contact !== false : !!contact && !shot.scratch;
    else made = pocketed && zok !== false;
    let cut = null;
    if (cue0 && st.kind === 'pot' && st.aimAt && st.hit === (st.obs || []).indexOf(st.O)) { const O = at(ob), C = at(cue0), u = unit(O, st.aimAt), G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]], a = Math.atan2(u[1], u[0]) - Math.atan2(G[1] - C[1], G[0] - C[0]); cut = Math.round(Math.abs(((a / D2) + 540) % 360 - 180)); }
    return { scored: true, made, pocketed, stopped: zok, contact, objectOk: ozok, cut };
  }
  // one shot of a run (run, rot, free, freerot): S is the run so far ({ made, total, shots }, null at its first shot).
  // Over when nothing of the drill's went in, on a scratch, or (rotation) when the lowest ball was not hit first;
  // cleared when no ball is left.
  function runStep(st, shot, S) {
    const before = (shot.before || []).filter(b => b.num !== 0 && b.key !== shot.cueKey && b.state !== 'hidden');
    if (!S) S = { made: 0, total: st.free ? before.length : Math.max(st.n || 0, before.length), shots: 0 };
    const mk = (shot.made || []).filter(m => m.num !== 0 && m.key !== shot.cueKey);
    let foul = !!shot.scratch;
    if (st.rot) { const nums = before.map(b => b.num).filter(n => n != null && n > 0), low = nums.length ? Math.min(...nums) : null, f = shot.first != null ? shot.first : shot.firstNum; if (low != null && f != null && f !== low) foul = true; }
    S = Object.assign({}, S, { shots: S.shots + 1 });
    if (!mk.length || foul) return { S, over: true, cleared: false, foul };
    S.made += mk.length; const left = before.length - mk.length;
    return { S, over: left <= 0, cleared: left <= 0, foul: false };
  }
  const isBook = id => { const d = byId(id); return !!(d && d.lv); };
  // scored as soon as the object ball is known (app.js drillEarly): only a plain pot with no cue ball target
  const early = st => !!st && (!st.gen ? st.id !== 'stop' : st.kind === 'pot' && !st.zone && st.hit === (st.obs || []).indexOf(st.O));

  const outWord = d => d + ' diamond' + (d > 1 ? 's' : '') + ' out';
  // where the balls go for a drill's level (and round, for the cut ladder): { O, C, G (where the cue ball meets it),
  // pocketAt, pocket (index), aimAt }
  function setup(id, level, P, view, round) {
    if (isBook(id)) return gsetup(byId(id), level, P, view);
    const d = byId(id), v = d.levels[Math.max(0, Math.min(d.levels.length - 1, level))], dia = P.L / 8, R = P.R, T = p => view(p[0], p[1]);
    const pkAt = T(d.pocket), pocket = P.pockets.reduce((b, q, i) => Math.hypot(q.x - pkAt[0], q.y - pkAt[1]) < Math.hypot(P.pockets[b].x - pkAt[0], P.pockets[b].y - pkAt[1]) ? i : b, 0);
    const Pk = [P.pockets[pocket].x, P.pockets[pocket].y];
    let O = d.ob === 'rail' ? null : d.ob ? T(d.ob) : null, aimAt = Pk;
    // the object ball almost against the end rail by the pocket (a hair off the cushion), obFrom diamonds along it
    if (d.ob === 'rail') { const e = T([d.pocket[0] ? 8 : 0, d.pocket[1] ? 4 - d.obFrom : d.obFrom]); O = [e[0] < P.L / 2 ? R + 0.3 : P.L - R - 0.3, e[1]]; }
    // the cut ladder: the object ball rd diamonds from the pocket on a line into the table theta degrees off the long rail;
    // the cue ball k diamonds back from the ghost ball at the cut, on the side that keeps it on the table and the player away
    // from the phone (the near rail's middle); theta and k vary a little by step, and give way if the table is too small
    if (d.kind === 'ladder') {
      const li = Math.max(0, Math.min(d.levels.length - 1, level)), ri = Math.max(0, Math.min(d.rounds.length - 1, round || 0)), rd = d.rounds[ri], m = R + 1;
      const on = p => p[0] > m && p[1] > m && p[0] < P.L - m && p[1] < P.W - m, phone = T([4, 0]), sx = Math.sign(d.pocket[0] - 4) || 1, sy = Math.sign(d.pocket[1] - 2) || 1;
      const stands = (C, w) => { let p = C.slice(); while (p[0] > 0 && p[1] > 0 && p[0] < P.L && p[1] < P.W) p = [p[0] - w[0], p[1] - w[1]]; return Math.hypot(p[0] - phone[0], p[1] - phone[1]) >= 2 * dia; };
      const th0 = d.thetas[(li + ri) % d.thetas.length], k0 = d.cueDs[(li + 2 * ri) % d.cueDs.length];
      for (const dth of [0, 4, -4, 8, -8, 12, -12, 16, -16, 20, 24, 28]) {
        const th = (th0 + dth) * D2, O = T([d.pocket[0] - sx * rd * Math.cos(th), d.pocket[1] - sy * rd * Math.sin(th)]); if (!on(O)) continue;
        const u = unit(O, Pk), G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]];
        for (let k = k0; k >= 0.9; k -= 0.1) { const cs = [1, -1].map(s => { const w = rot(u, s * v * D2); return { C: [G[0] - w[0] * k * dia, G[1] - w[1] * k * dia], w }; })
            .filter(c => on(c.C) && stands(c.C, c.w)).sort((a, b) => Math.abs(a.C[1] - P.W / 2) - Math.abs(b.C[1] - P.W / 2));
          if (cs.length) return { id, level, round: ri, value: v, dist: rd, word: d.word(v) + ', ' + outWord(rd), O, C: cs[0].C, G, pocket, aimAt: Pk, Pk }; }
      }
    }
    // the cue ball where it is set (cue); the object ball obDist diamonds from the pocket, turned round it until the cut is
    // right, on the side toward the end rail (the cut gets thinner as it comes round)
    if (d.kind === 'turn') {
      const li = Math.max(0, Math.min(d.levels.length - 1, level)), C0 = T(d.cues ? d.cues[li] : d.cue), m = R + 1; let best = null, rd = d.obDists ? d.obDists[li] : d.obDist;
      // (the distance comes down a quarter diamond at a time if that cut cannot be set out so far on this table)
      for (; !best && rd > 0.5; rd -= 0.25) { const r = rd * dia; for (let t = 0; t < 360; t += 0.25) {
        const o = [Pk[0] + r * Math.cos(t * D2), Pk[1] + r * Math.sin(t * D2)]; if (!(o[0] > m && o[1] > m && o[0] < P.L - m && o[1] < P.W - m)) continue;
        const u = unit(o, Pk), g = [o[0] - 2 * R * u[0], o[1] - 2 * R * u[1]], a = Math.atan2(u[1], u[0]) - Math.atan2(g[1] - C0[1], g[0] - C0[0]), cut = Math.abs(((a / D2) + 540) % 360 - 180);
        if (Math.abs(cut - v) > 0.4) continue; const side = Math.abs(o[0] - Pk[0]);
        if (!best || side < best.side) best = { o, side };
      } if (best) best.rd = rd; }
      O = best.o; const u = unit(O, Pk), G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]];
      const out = d.obDists ? ', ' + String(best.rd).replace('.5', '½').replace('.25', '¼').replace('.75', '¾') + ' diamond' + (best.rd > 1 ? 's' : '') + ' out' : '';
      return { id, level, value: v, word: d.word(v) + out, O, C: C0, G, pocket, aimAt: Pk, Pk, dist: best.rd };
    }
    if (d.kind === 'bank') { O = T([d.ob[0] + v, d.ob[1]]); const near = T([d.ob[0], 0]); aimAt = [Pk[0], 2 * near[1] + (near[1] < P.W / 2 ? R : -R) * 2 - Pk[1]]; } // the pocket's mirror in the near cushion
    if (d.kind === 'stop') { const u0 = unit(Pk, T([4, 2])); O = [Pk[0] + u0[0] * 1.4 * dia, Pk[1] + u0[1] * 1.4 * dia]; }
    const u = unit(O, aimAt), G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]];
    const inside = p => p[0] > 3 && p[1] > 3 && p[0] < P.L - 3 && p[1] < P.W - 3;
    let C = null;
    // (the cue ball as far back as the table allows, down to under a diamond for a thin cut near the rail; the side of
    // the line nearer the middle of the table)
    if (d.kind === 'cut') { let best = null; for (const s of [1, -1]) { const w = rot(u, s * v * D2); for (let k = d.cueDist; k >= 0.8; k -= 0.1) { const c = [G[0] - w[0] * k * dia, G[1] - w[1] * k * dia];
      if (inside(c)) { if (!best || k > best.k + 1e-6 || (Math.abs(k - best.k) < 1e-6 && Math.abs(c[1] - P.W / 2) < Math.abs(best.c[1] - P.W / 2))) best = { c, k }; break; } } } C = best && best.c; }
    else { const dist = d.kind === 'stop' ? v * dia : d.cueDist * dia; C = [G[0] - u[0] * dist, G[1] - u[1] * dist]; }
    return { id, level, value: v, word: d.word(v), O, C, G, pocket, aimAt, Pk };
  }
  // a shot taken on a setup: { scored, made, stopped, cut } (scored false: the balls were not set out for it). shot: the
  // tracker's shot (before / after with key, num, x, y, rx, ry; made with key, num, pocket; scratch)
  function score(st, shot, P) {
    if (st.gen) return gscore(st, shot, P);
    const R = P.R, at = b => [b.rx != null ? b.rx : b.x, b.ry != null ? b.ry : b.y];
    const obs = (shot.before || []).filter(b => b.num !== 0).map(b => ({ b, d: hyp(at(b), st.O) })).filter(x => x.d <= 8).sort((a, b) => a.d - b.d);
    if (!obs.length) return { scored: false };
    const ob = obs[0].b, O = at(ob), cue = (shot.before || []).find(b => b.num === 0), C = cue ? at(cue) : null;
    const m = (shot.made || []).find(q => (q.key != null && q.key === ob.key) || (ob.num != null && q.num === ob.num));
    // in the pocket it was for (a call without a pocket counts: the ball was set up for that one)
    // (a scratch does not matter: owner, Nov 17, "I'm not worried about the scratch"; he picks up the rolling cue ball to set up
    // the next shot. The stop shot needs the cue ball seen at rest, so a scratch misses it anyway)
    const made = !!m && (m.pocket == null || m.pocket === st.pocket || !!m.late); // (a late call's pocket is a guess from where the ball was last seen: Nov 8 10:48, 6)
    // the cut as really set out: from the cue ball to where it had to meet the ball, against the line the ball had to take
    let cut = null; if (C) { const u = unit(O, st.aimAt), G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]], a = Math.atan2(u[1], u[0]) - Math.atan2(G[1] - C[1], G[0] - C[0]); cut = Math.round(Math.abs(((a / D2) + 540) % 360 - 180)); }
    let stopped = null;
    if (byId(st.id).kind === 'stop') { const c2 = (shot.after || []).find(b => b.num === 0), u = unit(O, st.aimAt), G = [O[0] - 2 * R * u[0], O[1] - 2 * R * u[1]]; stopped = !!c2 && hyp([c2.x, c2.y], G) <= 2 * 2 * R; } // (2 balls, was 1.5: Nov 2 20:27, cue balls at 3.8 and 4 in looked in the pictures where one at 0.3 in did, by the far rail where the tracker's place wobbles an inch)
    return { scored: true, made: made && (stopped == null || stopped), pocketed: made, stopped, cut };
  }
  // the level after a shot: up on a make, down on a miss (Jewett's progressive practice)
  const PER = 3; // shots at each step (owner, Nov 3: static drills, three at each step)
  const next = (id, level, made) => Math.max(0, Math.min(byId(id).levels.length - 1, level + (made ? 1 : -1)));
  // a session's drill tries: [{ id, level, made }] -> per drill { id, name, tries, made, best (level index), levels: [made, tries] }
  function summary(tries) {
    const out = [];
    for (const d of LIST) { const ts = tries.filter(t => t.id === d.id); if (!ts.length) continue; const nr = d.rounds ? d.rounds.length : 1, ix = t => (t.round || 0) * d.levels.length + t.level;
      const steps = []; for (let r = 0; r < nr; r++) d.levels.forEach((v, i) => steps.push([d.word(v) + (d.rounds ? ', ' + outWord(d.rounds[r]) : ''), r, i]));
      out.push({ id: d.id, name: d.name, tries: ts.length, made: ts.filter(t => t.made).length, best: Math.max(...ts.map(t => t.made ? ix(t) : -1)),
        levels: steps.map(([w, r, i]) => [w, ts.filter(t => (t.round || 0) === r && t.level === i && t.made).length, ts.filter(t => (t.round || 0) === r && t.level === i).length]).filter(x => x[2]) }); }
    return out;
  }
  return { LIST, CATS, byId, setup, score, runStep, early, isBook, next, summary, PER, RUN_PER: 2, outWord };
})();
if (typeof module !== 'undefined') module.exports = DRILL;
