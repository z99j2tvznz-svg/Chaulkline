// ---------- V3: what the picture says about a spot (bare cloth; a ball lying in a pocket) ----------
// Uses rgb2hsv and isCloth from src/vision.js (loaded before this file in the page; required at the bottom in Node).
// V3: is a ball's spot bare cloth? Samples a disc of 0.7 ball radii around the spot (picture px, k = picture scale) and
// counts the cloth-coloured pixels: true if nearly all are cloth (no ball, no arm, no cue there), false if most are not,
// null in between. A pocket mouth is never cloth, so a ball there is never cleared this way.
function bareCloth(img, px, py, rpx, cl) {
  if (!cl) return null; const r = Math.max(2, rpx * 0.7), st = Math.max(1, r / 4); let n = 0, c = 0;
  for (let dy = -r; dy <= r; dy += st) for (let dx = -r; dx <= r; dx += st) {
    if (dx * dx + dy * dy > r * r) continue; const x = Math.round(px + dx), y = Math.round(py + dy);
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return false; // off the picture: cannot tell, so not bare
    const o = (y * img.width + x) * 4, [h, s2, v] = rgb2hsv(img.data[o], img.data[o + 1], img.data[o + 2]); n++; if (isCloth(h, s2, v, cl)) c++;
  }
  if (!n) return null; const f = c / n; return f >= 0.8 ? true : f <= 0.5 ? false : null; // a cushion shadow or a chalk mark can take a few pixels
}

// V4.9: a spot next to a cushion. There the disc above also takes in the cushion's face and the dark band of its shadow,
// which are never felt-coloured, so a ball frozen on a rail was never found gone (Dec 27 19:52: the 4 went in off the far
// rail at shot 56 and stayed on the table, and in the coach's plans, for six shots). With a low camera nearly all of the
// ball's picture is cushion once the ball is gone, so no part of the disc can be judged against the felt alone. Instead the
// spot is compared with the same rail a few inches either side, which shows what that stretch looks like with no ball:
// railRefs picks those places (null when the spot is not near a cushion), sameAs compares the pictures.
function railRefs(x, y, P, busy) {
  const near = 2.2, out = [], sidePk = P.L / 2;
  const dy = Math.min(y, P.W - y), dx = Math.min(x, P.L - x);
  if (Math.min(dx, dy) > near) return null;
  for (const o of [4.5, -4.5, 8, -8]) {
    if (dy <= dx) { const x2 = x + o; if (x2 < 6 || x2 > P.L - 6 || Math.abs(x2 - sidePk) < 5.5) continue; if (!busy(x2, y)) out.push([x2, y]); }
    else { const y2 = y + o; if (y2 < 6 || y2 > P.W - 6) continue; if (!busy(x, y2)) out.push([x, y2]); }
  }
  return out;
}
// the spot (px, py, ball radius rpx) against each reference place ([qx, qy, qr], same picture): true when nearly every
// pixel matches the same place in one of them, false when it matches none, null in between or with nothing to compare
function sameAs(img, px, py, rpx, refs) {
  if (!refs || !refs.length) return null;
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= img.width || y >= img.height) return null; const o = (y * img.width + x) * 4; return rgb2hsv(img.data[o], img.data[o + 1], img.data[o + 2]); };
  const hd = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  const r = Math.max(2, rpx * 0.9), st = Math.max(1, r / 4); let best = 0;
  for (const [qx, qy, qr] of refs) {
    const k = qr / rpx; let n = 0, m = 0;
    pix: for (let dy = -r; dy <= r; dy += st) for (let dx = -r; dx <= r; dx += st) {
      if (dx * dx + dy * dy > r * r) continue; const a = at(px + dx, py + dy), b = at(qx + dx * k, qy + dy * k); if (!a || !b) { n = -1; break pix; }
      n++; const sat = a[1] > 0.2 && b[1] > 0.2;
      if ((!sat || hd(a[0], b[0]) <= 14) && Math.abs(a[1] - b[1]) <= 0.15 && a[2] <= 1.25 * b[2] + 0.03 && b[2] <= 1.25 * a[2] + 0.03) m++;
    }
    if (n > 0) best = Math.max(best, m / n);
  }
  return best >= 0.8 ? true : best <= 0.5 ? false : null;
}

// V3: where a ball lying in a pocket shows up. The camera sees down into the far pockets; a ball there, 1 to 4 in below
// the cloth, is found by the ball finder (weakly, part of it hidden by the rim) and maps onto the table 4 to 10 in in
// front of the pocket (Oct 27: the 7 in the far right corner came out at 76, 33 and looked like it rolled back out).
// One line per pocket, in table inches, from a ball 0.5 in down to 4 in down; only the pockets whose line lands on the cloth.
function pocketBags(cam, P, bz) {
  // (read at the height found balls are read at, V3.24: the cloth; the finder's centre of a ball sits about a radius below
  // its middle, so a ball lying in the pocket shows that much lower too, dz)
  const out = [], z = bz != null ? bz : P.R, dz = P.R - z;
  P.pockets.forEach((pk, i) => {
    const a = cam.proj(pk.x, pk.y, -0.5 - dz), b = cam.proj(pk.x, pk.y, -4 - dz); if (!a || !b) return;
    const ua = cam.unproj(a[0], a[1], z), ub = cam.unproj(b[0], b[1], z);
    if (ub[0] < 0 || ub[1] < 0 || ub[0] > P.L || ub[1] > P.W) return;
    out.push({ i, ax: ua[0], ay: ua[1], bx: ub[0], by: ub[1] });
  });
  return out;
}

// V3: which way the table runs in an outline, from its shape. With the lens known (focal length f in picture px, centre in
// the middle of the picture), the four corners of a rectangle seen in perspective give its true length-to-width ratio
// (the two sides of the homography from a unit square, taken back through the lens, are as long as the rectangle's
// sides). A pool table is twice as long as it is wide, so the long rails are plain from the outline alone. Returns 0 when
// corners 0-1 are a long rail, 1 when corners 1-2 are, null when the outline cannot tell (Oct 29: from the end of the
// table the side-pocket look (pickRot) took the short rails for the long ones, the dark floor beyond them looking like
// pockets, and every ball came out 1.5 diamonds off).
function rotByShape(quad, W, H, f) {
  const Hm = homography([[0, 0], [1, 0], [1, 1], [0, 1]], quad), cx = W / 2, cy = H / 2;
  const back = (a, b, c) => Math.hypot((a - cx * c) / f, (b - cy * c) / f, c);
  const r = back(Hm[0], Hm[3], Hm[6]) / back(Hm[1], Hm[4], Hm[7]);
  return { rot: r > 1.4 ? 0 : r < 1 / 1.4 ? 1 : null, ratio: r };
}

if (typeof module !== 'undefined') { var { rgb2hsv, isCloth } = require('../vision.js'), { homography } = require('../core.js'); module.exports = { rotByShape, bareCloth, railRefs, sameAs, pocketBags }; }
