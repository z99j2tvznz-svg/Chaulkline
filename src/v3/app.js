// ===== V3 APP =====
// Watch: find the table, then every look runs the ball finder on the table strip, maps the balls to table inches and
// hands them to the tracker (src/track.js), which keeps each ball's name and calls the shots. The screen shows what the
// tracker knows; a tap on a ball renames it. Everything is written to the debug log for Save debug.
const VERSION = 'V4.9.0';
const $ = s => document.querySelector(s);
const KEY = 'chalkline.v3', BASE = new URL('./', location.href).href;
const BALLCOL = ['#f4f1e8', '#e8c11d', '#2a52c9', '#d03a2f', '#6a3fa0', '#e8782a', '#1f8a4c', '#8c2433', '#16181b', '#e8c11d', '#2a52c9', '#d03a2f', '#6a3fa0', '#e8782a', '#1f8a4c', '#8c2433'];
// focal length / longer picture side of the main camera at 1x, in video: measured from the owner's tables (Oct 29: the
// outlines of four sideways sessions come out exactly 2 to 1 at 0.71-0.72; the V2 value 0.86 made them 1.7 to 1)
const LENS = 0.72;
const SMALL = 800;          // the table is looked for on a copy of the picture this many pixels across
const BALL_PX_MAX = 23;     // the finder learned balls up to about this radius: the table strip is not enlarged past it
// The height a found ball's centre is read at (V3.24). The finder's box centre sits about a ball's radius low in the picture,
// near where the ball touches the cloth, not at its middle: on Nov 16 20:57 the four rail balls of BU F7, frozen against
// the cushions at diamonds, read 2 to 3.4 in toward the phone when taken at the ball's middle height (R), two of them on or
// past the near cushion, which no ball can be; taken at the cloth they are within half an inch (0.54 rms), at any lens
// setting. The X marks are drawn on the cloth and stay where they were. A table check with balls measures it again (see
// TCHK) and keeps what the checks agree on.
// (V3.24.2) That height goes with the height the outline was fitted at on the rail diamonds: the two trade off, both moving a
// ball along the line to the phone. Nov 16 20:57's rail balls come out just as true with the outline refitted with the diamonds
// 1.6 in up and read 0.8 in up (0.54 in rms) as with the diamonds 0.8 up and read at the cloth. The seven table-check spots of
// Nov 16 22:23, each held to the outline found on the cloth's colour, all put this table's diamonds 1.4 to 1.6 in up (the
// spots put together: 2.5 out, 1.6 up). So with the diamonds at 1.6 a ball is read 0.8 in up, a little under its middle: the
// finder's centre sits a third of an inch low, not a whole radius; the Nov 16 offsets were mostly the outline, fitted with the
// diamonds too low. An outline fitted with them lower is read lower by as much; one not fitted on them (too few seen, corners
// set by hand) is taken as right, 0.8.
// (V3.24.4) The outline found on the cloth sits 0.6 in outside the cushion noses. On Nov 17 22:43 the five balls, frozen
// against the cushions, read short of their cushions on every rail from all six spots that captured them (0.3 to 1 in): the
// table finder moves the cloth's corners out 0.7 in along each rail toward the pockets (growQuad), and that moves whole rails
// out with them. A ball's height moves it along the line to the phone (short of the far cushion, past the near one); the
// outline being out moves it toward the middle from every cushion, so the two can be told apart. The six spots together:
// the noses 0.6 in inside the outline and balls read 0.95 in up with the diamonds at 1.6 (each ball then 0.28 in rms from
// where it is, against 0.57 before and 0.59 with the height alone; each spot left out, the other five say 0.55 to 0.65 and
// 0.95, and that spot gets better by a third to four fifths). The cameras were rebuilt from the logged outline to within
// 0.03 in of what the phone read, once moved by the steady check's shift at the time. The diamond fit keeps its own frame (its
// offset is from the outline as found, 2.5 in, so 3.1 from the noses); everything that reads or draws on the table uses
// the noses. Corners set by hand go on the noses: no inset.
const BALL_ZH = 0.95, DIA_Z0 = 1.6, BALL_Z0 = BALL_ZH, EDGE_IN = 0.6;
// (V3.24.4: the ball checks are kept under a new name: the ones before were fitted without the inset)
const BZ_KEY = KEY + '.ballz2';
function bzGet() { try { const v = JSON.parse(localStorage.getItem(BZ_KEY) || 'null'); return v && v.n >= 2 && isFinite(v.h16) && isFinite(v.e) ? v : null; } catch (e) { return null; } }
function ballZ() {
  const z = A.diaFit && A.diaFit.d && A.diaFit.d.n >= 8 && isFinite(A.diaFit.d.z) ? A.diaFit.d.z : DIA_Z0, v = bzGet();
  // (ball checks from two or more spots, each turned to what it would be with the diamonds at 1.6)
  return Math.max(-0.5, Math.min(1.5, (v ? v.h16 : BALL_ZH) + z - DIA_Z0));
}
// how far inside the outline the cushion noses are: none for corners set by hand
function edgeIn(manual) { if (manual) return 0; const v = bzGet(); return v ? v.e : EDGE_IN; }
// the camera for an outline: its quad is the table grown by e all round (the noses e inside it)
function tableCam(quad, rot, W, H, e) {
  const { L, Wd } = tableDims(A.ft), tc = tableCornersFor(rot, L + 2 * e, Wd + 2 * e).map(([x, y]) => [x - e, y - e]);
  return makeCam(tc, quad, W, H, LENS * Math.max(W, H), [W / 2, H / 2]);
}
const A = { ft: 7, engine: 'cpu', live: false, stream: null, phase: 'home', W: 0, H: 0, quad: null, rot: 0, cam: null, P: null, tk: null, box: null, kmax: 1.5, shape: null,
  frame: document.createElement('canvas'), small: document.createElement('canvas'), fctx: null, looks: 0, errs: 0, nShots: 0, sess: null, lastSess: null,
  pics: new Map(), taps: [], stillPic: null, stillPicT: 0, pick: null, timing: [], camInfo: null, man: null, cand: null };
const REST_MS = { cpu: 200, gpu: 120 }; // the looks' pace while no shot runs (see runLoop)
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, sleep = ms => new Promise(r => setTimeout(r, ms));
const numName = n => n === 0 ? 'cue ball' : n == null ? 'unknown ball' : n + ' ball';

// ---------- settings and the last session ----------
// eng27: V3.27 makes the graphics chip the default once (the finder's run is now set up once and replayed, which stops
// the build-up that made Safari close the page); a crash there still switches back to the processor, and that sticks
function save() { try { localStorage.setItem(KEY, JSON.stringify({ ft: A.ft, lastSess: A.lastSess, engine: A.engine, game: A.game, view: A.view, coachTime: A.coachTime || 0, livePlan: !!A.livePlan, eng27: true })); } catch (e) { } }
try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d) { if ([7, 8, 9].includes(d.ft)) A.ft = d.ft; A.lastSess = d.lastSess || null; if (d.engine === 'gpu') A.engine = 'gpu'; if (d.game === 8) A.game = 8; if (d.view === 'top') A.view = 'top'; if ([0, 30, 60, 120].includes(d.coachTime)) A.coachTime = d.coachTime; if (d.livePlan === true) A.livePlan = true; }
  if ((!d || !d.eng27) && navigator.gpu) A.engine = 'gpu'; } catch (e) { }
// ---------- crash notes: a few words in the phone's storage after every step, so if Safari closes the page we know where ----------
// (V3.0 on the owner's iPhone: Safari closed the page seconds after the ball finder started on the graphics chip; the same
// happened on the check page, while the processor ran 188 looks without trouble. V3.27: the graphics chip is the default again, see eng27.)
const CRUMB = KEY + '.crumb';
function crumb(step, extra) {
  try { localStorage.setItem(CRUMB, JSON.stringify(Object.assign({ running: A.live, step, at: new Date().toISOString(), version: VERSION, engine: DET.ep, threads: DET.threads(), shape: A.shape, looks: A.looks,
    phase: A.tk ? A.tk.S.phase : null, balls: A.tk ? A.tk.balls().length : 0, ms: A.timing.slice(-5).map(Math.round), secs: Math.round((Date.now() - DBG.t0) / 1000) }, extra || {}))); } catch (e) { }
}
function endCrumb() { try { const c = JSON.parse(localStorage.getItem(CRUMB) || 'null'); if (c && c.running) { c.running = false; localStorage.setItem(CRUMB, JSON.stringify(c)); } } catch (e) { } }
let CRASH = null; try { const c = JSON.parse(localStorage.getItem(CRUMB) || 'null'); if (c && c.running && c.step !== 'hidden') CRASH = c; } catch (e) { }
if (CRASH && CRASH.engine === 'webgpu') { A.engine = 'cpu'; save(); } // it died on the graphics chip: back to the processor
window.addEventListener('pagehide', endCrumb);

// ---------- debug log: kept for the session, stored every few seconds so a crash does not lose it ----------
const DBG = { t0: Date.now(), ev: [], looks: [], drop: 0 };
function dbg(k, d) { DBG.ev.push(Object.assign({ t: Date.now() - DBG.t0, k }, d)); if (DBG.ev.length > 30000) { DBG.ev.splice(0, 3000); DBG.drop += 3000; } }
function dbgPersist() { try { localStorage.setItem(KEY + '.dbg', JSON.stringify({ t0: DBG.t0, ev: DBG.ev.slice(-2500), looks: DBG.looks.slice(-1500), drop: DBG.drop, hdr: header(), tracker: A.tk ? A.tk.S.events.slice(-1500) : null, shots: A.tk ? A.tk.S.shots.map(shotRow) : null })); } catch (e) { } }
let PREV = null; try { PREV = JSON.parse(localStorage.getItem(KEY + '.dbg') || 'null'); } catch (e) { }
window.addEventListener('error', e => dbg('error', { m: String(e.message || e).slice(0, 200), at: (e.filename || '').split('/').pop() + ':' + e.lineno }));
window.addEventListener('unhandledrejection', e => dbg('error', { m: 'promise: ' + String(e.reason && e.reason.message || e.reason).slice(0, 200) }));
document.addEventListener('visibilitychange', () => { dbg('vis', { s: document.visibilityState }); if (A.live) crumb(document.hidden ? 'hidden' : 'visible'); if (document.hidden) { dbgPersist(); if (A.sess) logStore(); } else if (A.live) wakeLock(); });
setInterval(() => { if (A.live) dbgPersist(); }, 10000);
// the whole log into the phone's storage every 20 s (and when the page is hidden or the session ends)
function logObject() {
  return { header: header(), events: DBG.ev, dropped: DBG.drop, tracker: A.tk ? A.tk.S.events : null, shots: A.tk ? A.tk.S.shots.map(shotRow) : [], looksFormat: ['ms', 'findMs', 'readMs', 'n', 'phase', '[x, y, num, kind, score, pNum, [num2, p2]]'], looks: DBG.looks,
    taps: A.taps.map(({ png, ...r }) => r), previous: PREV && PREV.t0 !== DBG.t0 ? PREV : null, crash: CRASH || (() => { try { return JSON.parse(localStorage.getItem(CRUMB) || 'null'); } catch (e) { return null; } })() };
}
function logStore() { try { return STORE.put(DBG.t0, 'log.json', new TextEncoder().encode(JSON.stringify(logObject()))); } catch (e) { return null; } }
setInterval(() => { if (A.live) logStore(); }, 20000);
// ---------- the session kept on the phone as it goes (V3.1.0; Oct 31: the battery died after 9 racks and only a small
// backup of the log survived, no pictures). Every picture, clip and the log go into the browser's own storage (IndexedDB)
// as soon as they are made, so Save debug gives the whole session even after Safari closed the page. Only the latest two
// sessions are kept. If the storage is not there, the pictures still live in memory as before.
const STORE = (() => {
  let db = null, dead = typeof indexedDB === 'undefined';
  const open = () => db ? Promise.resolve(db) : new Promise((res, rej) => {
    const r = indexedDB.open('chalkline-v3', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('sessions', { keyPath: 'sid' }); };
    r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => rej(r.error);
  });
  // one transaction: fn gets the object stores and returns a request (its result is the answer) or { value }
  const run = (names, mode, fn) => dead ? Promise.resolve(null) : open().then(d => new Promise((res, rej) => {
    const t = d.transaction(names, mode), q = fn(...[].concat(names).map(n => t.objectStore(n)));
    t.oncomplete = () => res(q instanceof IDBRequest ? q.result : q ? q.value : null); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  })).catch(e => { if (!STORE.err) { STORE.err = String(e && (e.message || e.name) || e).slice(0, 120); dbg('error', { m: 'storage ' + STORE.err }); } return null; });
  const range = sid => IDBKeyRange.bound(sid + '/', sid + '/\uffff');
  return {
    err: null,
    // a new session; older ones beyond the latest two are deleted
    begin(sid, meta) {
      return run(['sessions', 'files'], 'readwrite', (ss, fs) => { ss.put(Object.assign({ sid }, meta)); const q = ss.getAllKeys(); q.onsuccess = () => { for (const k of q.result.sort((a, b) => b - a).slice(2)) { ss.delete(k); fs.delete(range(k)); } }; return null; });
    },
    put(sid, name, data) { return run('files', 'readwrite', fs => fs.put(data, sid + '/' + name)); },
    putMany(sid, files) { return run('files', 'readwrite', fs => { for (const f of files) fs.put(f.data, sid + '/' + f.name); return null; }); },
    // the files of a session whose names start with pre (one shot's pictures, or its clip)
    prefix(sid, pre) {
      return run('files', 'readonly', fs => { const out = [], q = fs.openCursor(IDBKeyRange.bound(sid + '/' + pre, sid + '/' + pre + '\uffff')); q.onsuccess = () => { const c = q.result; if (c) { out.push({ name: c.key.slice(String(sid).length + 1), data: c.value }); c.continue(); } }; return { value: out }; }).then(r => r || []);
    },
    sessions() { return run('sessions', 'readonly', ss => ss.getAll()).then(r => (r || []).sort((a, b) => b.sid - a.sid)); },
    files(sid) {
      return run('files', 'readonly', fs => { const out = [], q = fs.openCursor(range(sid)); q.onsuccess = () => { const c = q.result; if (c) { out.push({ name: c.key.slice(String(sid).length + 1), data: c.value }); c.continue(); } }; return { value: out }; }).then(r => r || []);
    },
  };
})();
function header() {
  return { app: 'chalkline', build: VERSION, mode: A.mode || 'play', game: A.mode === 'play' ? (A.game || 9) : null, det: DET.VERSION, started: new Date(DBG.t0).toISOString(), ua: navigator.userAgent, screen: [screen.width, screen.height], dpr: window.devicePixelRatio || 1,
    gpu: !!navigator.gpu, engine: DET.ep, engineSetting: A.engine, threads: DET.threads(), isolated: !!window.crossOriginIsolated, cores: navigator.hardwareConcurrency || null, shape: A.shape, kmax: r2(A.kmax), ft: A.ft, picture: A.tableWH || [A.W, A.H], pictureNow: [A.W, A.H], quad: A.quad && A.quad.map(p => [r1(p[0]), r1(p[1])]), rot: A.rot, box: A.box && A.box.map(Math.round),
    camOk: A.cam ? A.cam.ok : null, cam: A.camInfo, lens: LENS };
}
function shotRow(sh) { return { n: sh.n, t0: r2(sh.t0), t1: r2(sh.t1), cue: sh.cueNum, first: sh.firstNum, made: sh.made.map(m => Object.assign({ num: m.num, pocket: m.pocket, sure: m.sure }, m.seen === false ? { seen: false } : {})), scratch: sh.scratch, break: sh.break, hidden: sh.hidden, before: sh.before, after: sh.after, paths: sh.paths, test: sh.test }; }

// ---------- home ----------
// A newer version on the site (V3.1.2; Nov 1: the page stayed open in Safari from an earlier test, and Start again and
// Home do not reload it, so a whole test ran on the old version): the home screen asks the site which version it has and
// offers it, at most once a minute.
let UPD_T = 0;
const verNum = v => String(v || '').replace(/^V/, '').split('.').map(Number);
const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function checkUpdate() {
  if (Date.now() - UPD_T < 60000) return; UPD_T = Date.now();
  try { const t = await (await fetch('index.html?u=' + Date.now(), { cache: 'no-store' })).text(), m = t.match(/const VERSION = '([^']+)'/);
    if (m && newer(m[1], VERSION)) { const b = $('#updBtn'); b.textContent = m[1] + ' is out: tap to load it'; b.hidden = false; dbg('update_seen', { v: m[1] });
      // (V3.26, Nov 22 22:27: after Safari closed the page it came back as a copy from Nov 13, V3.21.0, and ten minutes were
      // played on it. On the home screen, nothing running, the new one is loaded at once, past any cached copy; once per
      // version, so a copy that will not update does not loop)
      let tried = null; try { tried = sessionStorage.getItem('chalk.reloadFor'); } catch (e) { }
      if (A.phase === 'home' && !A.live && tried !== m[1]) { try { sessionStorage.setItem('chalk.reloadFor', m[1]); } catch (e) { } location.replace(location.pathname + '?v=' + encodeURIComponent(m[1])); } }
  } catch (e) { }
}
$('#updBtn').onclick = () => location.reload();
DET.onGpu = m => dbg('gpu', m);
function renderHome() {
  checkUpdate();
  $('#verTag').textContent = VERSION;
  const sf = $('#segFt'); sf.innerHTML = '';
  for (const f of [7, 8, 9]) { const b = document.createElement('button'); b.textContent = f + ' ft'; b.className = f === A.ft ? 'on' : ''; b.onclick = () => { A.ft = f; save(); renderHome(); }; sf.appendChild(b); }
  // the game for Play a rack (V3.9.0): 9-ball, or 8-ball (all fifteen balls; the rack is over when the 8 goes in)
  const sfg = $('#segFargo'); if (sfg) { sfg.innerHTML = ''; for (const v of [300, 400, 500, 600, 700]) { const b = document.createElement('button'); b.textContent = String(v); b.className = Math.abs(fargo() - v) < 50 ? 'on' : ''; b.onclick = () => { try { localStorage.setItem(FG_KEY, String(v)); } catch (e) { } renderHome(); }; sfg.appendChild(b); } }
  // (V4.1, owner Dec 27 20:15: a clean top view of the table for coaching, chosen here before play, no button during it)
  // (V4.7, owner Dec 28 00:42-00:49: "I've got an hour ... the coach builds that hour session"): how much time, picked here
  const sct = $('#segCoachTime'); if (sct) { sct.innerHTML = ''; for (const [v, l] of [[0, 'Just play'], [30, '30 min'], [60, '1 hour'], [120, '2 hours']]) { const b = document.createElement('button'); b.textContent = l; b.className = (A.coachTime || 0) === v ? 'on' : ''; b.onclick = () => { A.coachTime = v; save(); renderHome(); }; sct.appendChild(b); }
    // (V4.7.1, owner Dec 28 17:36: "instead of just watching me play": the coach watches and coaches in the review; the plan
    // before each shot only if he turns it on)
    const slp = $('#segLivePlan'); if (slp) { slp.innerHTML = ''; for (const [v, l] of [[false, 'Just watch me'], [true, 'Show its plan']]) { const b = document.createElement('button'); b.textContent = l; b.className = !!A.livePlan === v ? 'on' : ''; b.onclick = () => { A.livePlan = v; save(); renderHome(); }; slp.appendChild(b); } }
    const h = $('#coachTimeHint'); if (h) h.textContent = A.coachTime ? 'The coach builds the session: drills for what you are working on, then racks to try it in play. It keeps going if you do.' : 'Play racks; the coach watches and coaches you in the review after.'; }
  // (V4.8: the coach card leads with what he is working on and how it is going)
  if (typeof focusCard === 'function') focusCard(); // (review.js loads after this file; it draws the card itself then)
  const sv = $('#segView'); if (sv) { sv.innerHTML = ''; for (const [v, l] of [['cam', 'Camera picture'], ['top', 'Top view']]) { const b = document.createElement('button'); b.textContent = l; b.className = (A.view || 'cam') === v ? 'on' : ''; b.onclick = () => { A.view = v; save(); renderHome(); }; sv.appendChild(b); } }
  const sg = $('#segGame'); if (sg) { sg.innerHTML = ''; for (const g of [9, 8]) { const b = document.createElement('button'); b.textContent = g + '-ball'; b.className = g === (A.game || 9) ? 'on' : ''; b.onclick = () => { A.game = g; save(); renderHome(); }; sg.appendChild(b); } }
  const gb = $('#goBtn small'); if (gb) gb.textContent = (A.game === 8 ? '8-ball' : '9-ball') + ': just your numbers, no coaching';
  const se = $('#segEng'); if (se) { se.innerHTML = ''; for (const [v, l] of [['cpu', 'Processor'], ['gpu', 'Graphics chip']]) { const b = document.createElement('button'); b.textContent = l; b.className = v === A.engine ? 'on' : ''; b.onclick = () => { A.engine = v; save(); renderHome(); }; se.appendChild(b); } }
  const eh = $('#engHint'); if (eh) eh.textContent = A.engine === 'gpu' ? 'About 4 times faster. If Safari closes the page here, the app goes back to the processor by itself.' : 'Steady. ' + (window.crossOriginIsolated ? 'Uses several cores.' : 'One core: reload the page once if this stays.');
  if (CRASH) { $('#crashCard').hidden = false; $('#crashText').textContent = 'V' + String(CRASH.version || '').replace(/^V/, '') + ' stopped after ' + (CRASH.secs || 0) + ' s and ' + (CRASH.looks || 0) + ' looks, on the ' + (CRASH.engine === 'webgpu' ? 'graphics chip' : CRASH.engine === 'wasm' ? 'processor (' + (CRASH.threads || 1) + ' core' + ((CRASH.threads || 1) > 1 ? 's' : '') + ')' : 'way in') + ', while ' + ({ look: 'looking at the table', done: 'between looks', start: 'starting', camera: 'starting the camera', finder: 'starting the ball finder', table: 'finding the table' }[CRASH.step] || CRASH.step) + '.' + (CRASH.engine === 'webgpu' ? ' The processor is selected now.' : ''); }
  const ss = $('#strokeSub'); if (ss) { const s = strokeStatus(), done = ['power', 'spin', 'draw'].filter(k => /^Done/.test(s[k])).length;
    ss.textContent = (done ? done + ' of 3 tests done' : 'Three short tests: how hard your soft, medium and hard are, what a tip of side does on your table, your draw and follow') + (/^Learned/.test(s.learned) ? '. ' + s.learned : '.'); }
  const L = A.lastSess, card = $('#lastCard');
  card.hidden = !(L && L.shots && L.shots.length);
  if (typeof renderHistory === 'function') renderHistory(); // (review.js loads after this file; it draws the card itself then)
  if (!card.hidden) $('#lastList').innerHTML = L.shots.slice(-6).map(s => '<div class="srow"><b>' + s.n + '</b><span>' + shotWords(s) + '</span></div>').join('') + (L.shots.length > 6 ? '<div class="lbl">… ' + L.shots.length + ' shots in all</div>' : '');
}
const POCKETS = ['bottom-left', 'bottom side', 'bottom-right', 'top-left', 'top side', 'top-right'];
function shotWords(s) {
  const pk = (i, m) => i == null ? '' : ' (' + POCKETS[i] + (m && m.seen === false ? ', ⊘ not seen' : '') + ')';
  const made = s.made.filter(m => m.num !== s.cue && m.num !== 0);
  if (s.notShot) return 'not counted: ' + (s.notShot === 'move' ? 'the cue ball was pushed with the cue, not struck' : s.notShot === 'setup' ? 'setting up the drill' : 'not a shot');
  const w = [made.length ? made.map(m => (m.num == null ? 'a ball' : 'the ' + m.num) + pk(m.pocket, m)).join(', ') + ' in' : 'nothing in'];
  if (s.scratch) w.push('scratch'); if (s.break) w[0] = 'Break: ' + w[0]; else if (s.first != null) w.push('first hit the ' + (s.first === 0 ? 'cue' : s.first));
  return w.join(' · ');
}
// The tracking test (owner, Oct 28; goals revised with the owner Oct 31): how far the reviewed sessions are toward the
// targets for moving on to V3.1. The numbers come from data/v3-gate.json, which Claude updates after reviewing each
// session's debug file. Measured on one version only (the file's "measuring"), its latest 10 racks; sessions on earlier
// versions are shown as a line, not counted.
async function renderGate() {
  try {
    const g = await (await fetch('data/v3-gate.json?' + Date.now(), { cache: 'no-store' })).json(), T = g.target, ver = g.measuring || VERSION;
    const all = (g.sessions || []).filter(s => s.app === ver), S = []; let rk = 0;
    for (let i = all.length - 1; i >= 0 && rk < T.racks; i--) { S.unshift(all[i]); rk += all[i].racks || 0; }
    const sum = k => S.reduce((a, s) => a + (s[k] || 0), 0), shots = sum('shots'), balls = sum('balls'), racks = sum('racks'), pct = (a, b) => b ? (Math.round(1000 * a / b) / 10) + '%' : '–';
    const nSess = new Set(S.map(s => s.session || s.when)).size, spots = [...new Set(S.map(s => s.spot))];
    // (a share over the sessions that have the count: names are not checked on every session)
    const has = (k, n) => S.filter(s => s[k] != null).reduce((a, s) => a + (s[n] || 0), 0);
    const share = (k, n, need) => { n = has(k, n); return [pct(sum(k), n) + ' · need ' + Math.round(100 * need) + '%', n ? sum(k) / n / need : 0, n > 0 && sum(k) / n >= need]; };
    // a count with a limit (at most v per k): the bar is full at none, half at the limit
    const atMost = (n, per, lim, unit) => { const r = per ? n / per : 0; return [n + (per && n ? ' (' + (Math.round(10 * r * lim.k) / 10) + ')' : '') + ' · at most ' + lim.v + ' ' + unit, per ? 1 - Math.min(1, r * lim.k / lim.v / 2) : 0, per > 0 && r * lim.k <= lim.v]; };
    const rows = [
      ['Racks', racks + ' of ' + T.racks, racks / T.racks, racks >= T.racks],
      ['Sessions', nSess + ' of ' + T.sessions, nSess / T.sessions, nSess >= T.sessions],
      ['Camera spots', spots.length + ' of ' + T.spots + (spots.length ? ' (' + spots.join(', ') + ')' : ''), spots.length / T.spots, spots.length >= T.spots],
      ['Shots found', ...share('found', 'shots', T.found)],
      ['What went in, called right', ...share('madeRight', 'shots', T.madeRight)],
      ['False "in"', ...atMost(sum('falseIn'), shots, { k: 50, v: T.falseInPer50 }, 'per 50 shots')],
      ['False scratches', ...atMost(sum('falseScratch'), shots, { k: 50, v: T.falseScratchPer50 }, 'per 50 shots')],
      ['Cue ball and lowest ball named right after a shot', ...share('keyRight', 'shots', T.keyRight)],
      ['Balls named right', ...share('ballsRight', 'balls', T.ballsRight)],
      ['A wrong number shown', ...atMost(sum('wrongNum'), balls, { k: 200, v: T.wrongPer200 }, 'in 200 balls')],
      ['Counted as shots but not shots', ...atMost(sum('extraShots'), racks, { k: 1, v: T.extraPerRack }, 'per rack')]];
    $('#gateRows').innerHTML = rows.map(([l, v, f, ok]) => '<div class="grow' + (ok ? ' ok' : '') + '"><div class="gl"><span>' + l + '</span><span>' + v + '</span></div><div class="gb"><i style="width:' + Math.round(100 * Math.max(0, Math.min(1, f))) + '%"></i></div></div>').join('');
    const met = rows.filter(r => r[3]).length, old = (g.sessions || []).filter(s => s.app !== ver), oShots = old.reduce((a, s) => a + s.shots, 0);
    $('#gateNote').textContent = (S.length ? met + ' of ' + rows.length + ' met. Counting ' + ver + ' only, its latest ' + T.racks + ' racks: ' + S.map(s => s.when).join('; ') + '.' : 'No sessions on ' + ver + ' yet: it counts ' + ver + ' only, its latest ' + T.racks + ' racks.') +
      (old.length ? ' Earlier versions (not counted): ' + old.reduce((a, s) => a + s.racks, 0) + ' racks, ' + oShots + ' shots, ' + pct(old.reduce((a, s) => a + s.madeRight, 0), oShots) + ' called right.' : '') + ' Updated ' + g.updated + '.';
    $('#gateCard').hidden = false;
  } catch (e) { $('#gateCard').hidden = true; }
}
renderGate();
$('#goBtn').onclick = () => start('play');
$('#pracBtn').onclick = () => start('practice');
// V4.9 (owner, Dec 28 04:16: "when you start the coach me there are several drills that do the same thing ... the player
// gets 4 choices of what they want to start with but then the coach takes over from there so the player doesn't know what's
// next"): with a time picked, Coach me shows what the coach wants to work on tonight and four drills for it; he picks the
// one to start with, and from then on the coach chooses each block and says only the one he is on.
$('#coachBtn').onclick = () => { if (!A.coachTime) { start('coach'); return; } const g = coachGroup(), ch = startChoices(g); dbg('coach_choices', { grp: g.grp, why: g.why, ids: ch.map(d => d.id) });
  hsheet('<div><b>Tonight: ' + GROUP_WORD[g.grp] + '</b><p>' + g.why + ' Pick where to start; the coach takes it from there.</p></div><div class="dlist">' +
    ch.map(d => '<button class="btn" data-cstart="' + d.id + '"><b>' + d.name + '</b><small>' + d.about + '</small></button>').join('') + '</div><div class="row"><button class="btn" data-act="close">Not now</button></div>'); };
$('#tchkBtn').onclick = () => start('tablecheck');
// V4.0 (owner, Dec 27: rebuild the menus to reflect what the owner wants; Nov 3: the player says what they are doing in the
// menu first, then never has to touch the phone): a drill, the BU Exam or a stroke test is picked on the home screen; the
// session starts and the pick begins by itself once the table is found (A.pending, see acceptTable). Before, each was
// started from the Menu during the session.
function hsheet(html) { $('#hsheetIn').innerHTML = html; $('#hsheet').hidden = false; }
function hsheetClose() { $('#hsheet').hidden = true; }
$('#hsheet').addEventListener('click', e => {
  if (e.target.id === 'hsheet') { hsheetClose(); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act === 'close') { hsheetClose(); return; }
  if (b.dataset.act === 'bu_menu') { hsheet(buMenuHtml(true)); return; }
  if (b.dataset.drill) { hsheetClose(); A.pending = { kind: 'drill', id: b.dataset.drill, round: +(b.dataset.round || 0) }; start('practice'); return; }
  if (b.dataset.cstart) { hsheetClose(); A.pending = { kind: 'plan', mins: A.coachTime, first: b.dataset.cstart, grp: coachGroup().grp }; start('coach'); return; }
  if (b.dataset.bu) { hsheetClose(); A.pending = { kind: 'bu', which: b.dataset.bu }; start('practice'); return; }
  if (b.dataset.st) { hsheetClose(); A.pending = { kind: 'stest', test: b.dataset.st }; start('coach'); return; }
});
$('#drillsBtn').onclick = () => hsheet(drillMenuHtml(true));
$('#strokeBtn').onclick = () => hsheet(strokeMenuHtml());
// what the stroke tests found and how many coached shots the plan has learned the player's real stroke from
function strokeStatus() {
  const ps = ptScale(), st = stStore(), cg = coachGains(), r1 = v => (Math.round(v * 10) / 10).toFixed(1);
  return {
    power: ps ? 'Done: soft ' + r1(ps.soft) + ', medium ' + r1(ps.medium) + ', hard ' + r1(ps.hard) + ' mph' : 'Not done yet: the coaching uses a typical player\'s speeds',
    spin: st.spin && st.spin.tip ? 'Done: one of your tips is about ' + Math.round(st.spin.tip * 100) + '% of the ball\'s radius; your cushions grip ' + (st.spin.railMu || 0.25).toFixed(2) : 'Not done yet: the coaching takes one tip as 17% of the radius',
    draw: st.draw ? 'Done (kept for the review)' : 'Not done yet',
    learned: cg.nV ? 'Learned from ' + cg.nV + ' coached shot' + (cg.nV > 1 ? 's' : '') + ': you hit about ' + Math.round(cg.speedGain * 100) + '% of the planned speed' + (cg.nB ? ', and ' + Math.round(cg.tipGain * 100) + '% of the planned follow or draw' : '') + (cg.nV < 3 ? ' (used from 3 shots on)' : '') : 'Nothing learned from coached shots yet: each shot the app reads back clearly teaches it your real speed and spin'
  };
}
function strokeMenuHtml() {
  const s = strokeStatus(), row = (k, about) => '<button class="btn" data-st="' + k + '"><b>' + TESTS[k].name + '</b><small>' + about + '</small><small style="color:var(--accent)">' + s[k] + '</small></button>';
  return '<div><b>Your stroke</b><p>The coaching plans with your own stroke. Each test takes a few minutes at the table; the app tells you each shot at the bottom of the screen and moves on by itself.</p></div><div class="dlist">' +
    row('power', 'Roll the cue ball alone up the table at your soft, medium and hard, three of each.') +
    row('spin', 'From the foot spot into the middle of the short cushion with 1, 2 and 3 tips of left: what a tip of side does on your table.') +
    row('draw', 'A ball about two diamonds straight ahead: your soft, medium and hard draw, then follow.') +
    '</div><p class="lbl">' + s.learned + '</p><div class="row"><button class="btn" data-act="close">Close</button></div>';
}
// the pick made on the home screen, started once the table is found
function runPending() {
  tipHide(); const p = A.pending; A.pending = null;
  // (V4.8: Coach me opens with the one thing he is working on, a single cue, then the coach is quiet)
  if (A.mode === 'coach' && !p) { try { const fw = focusWords(); if (fw.cue) blockCard('Tonight: ' + fw.head.replace(/^Working on: /, '').toLowerCase().replace(/^./, c => c.toUpperCase()), fw.cue); } catch (e) { } }
  if (!p) return; dbg('pending', p);
  if (p.kind === 'plan') planBegin(p.mins, p.first, p.grp); else if (p.kind === 'drill') drillStart(p.id, p.round); else if (p.kind === 'bu') buStart(p.which); else if (p.kind === 'stest' && A.mode === 'coach') { stStart(p.test); toast(TESTS[p.test].name + ': ' + TESTS[p.test].say(TESTS[p.test].steps[0]), 6000); }
}
$('#dbgHome').onclick = () => saveDebug($('#dbgHome'));
function homeMsg(t, bad) { const m = $('#homeMsg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); }

// ---------- camera ----------
const vid = $('#vid'), ov = $('#ov');
let wl = null;
async function wakeLock() { try { if (navigator.wakeLock && A.live) wl = await navigator.wakeLock.request('screen'); } catch (e) { } }
async function openCamera() {
  const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false });
  A.stream = st; vid.srcObject = st; await vid.play();
  for (let i = 0; i < 60 && !vid.videoWidth; i++) await sleep(50);
  const tr = st.getVideoTracks()[0];
  if (tr) {
    // the main camera at 1x: below 1x the iPhone switches to the ultra-wide lens and the balls come out smeared (V2.3.1)
    try { const c = tr.getCapabilities ? tr.getCapabilities() : null; if (c && c.zoom) await tr.applyConstraints({ advanced: [{ zoom: 1 }] }); } catch (e) { }
    tr.addEventListener('ended', () => { dbg('cam_ended', {}); if (A.live) restartCamera(); });
    try { const s = tr.getSettings ? tr.getSettings() : {}; A.camInfo = { label: tr.label, w: s.width, h: s.height, fps: s.frameRate, zoom: s.zoom }; } catch (e) { }
  }
  dbg('camera', { w: vid.videoWidth, h: vid.videoHeight, info: A.camInfo });
}
async function restartCamera() {
  if (A.camBusy) return; A.camBusy = true;
  try { if (A.stream) A.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } }); await openCamera(); setStatus('Camera back on.'); }
  catch (e) { dbg('error', { m: 'camera restart: ' + String(e && (e.message || e.name) || e).slice(0, 120) }); setStatus('The camera is off. Tap Menu, then Home, and start again.'); }
  finally { A.camBusy = false; }
}
// the whole camera picture, every look (and the small copy the table is found on)
function grab() {
  if (A.frozen) return true; // the corners are being set on a still picture
  const W = vid.videoWidth, H = vid.videoHeight; if (!W || !H) return false;
  if (A.frame.width !== W || A.frame.height !== H) { A.frame.width = W; A.frame.height = H; A.fctx = A.frame.getContext('2d', { willReadFrequently: true }); }
  if (!A.fctx) A.fctx = A.frame.getContext('2d', { willReadFrequently: true });
  A.fctx.drawImage(vid, 0, 0, W, H);
  A.W = W; A.H = H;
  // the phone turned (upright <-> sideways): the outline no longer fits the picture, so the table is found again; the balls'
  // table positions and names stay
  if (A.phase === 'run' && A.tableWH && (A.tableWH[0] !== W || A.tableWH[1] !== H)) { dbg('picture_turned', { from: A.tableWH, to: [W, H] }); refind('The phone turned: finding the table again…'); return false; }
  return true;
}
function smallImg() {
  const k = Math.min(1, SMALL / Math.max(A.W, A.H)), w = Math.round(A.W * k), h = Math.round(A.H * k), c = A.small;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(A.frame, 0, 0, w, h); return { img: x.getImageData(0, 0, w, h), k };
}

// ---------- start ----------
// mode: 'play' (a rack at a time: racks done by themselves, runs) or 'practice' (balls set out and moved at will; owner Nov 2)
// practice reads all fifteen balls (V3.9.0); Play a rack is 9-ball, the cue ball and 1-9
const ALL15 = Array.from({ length: 16 }, (_, i) => i);
// the coaching test (V3.10): small runouts with the 9 always on, balls set out at will (as practice), the cue ball and 1-9
// the pockets of this table where a made ball lies in view (V3.17): learned from the player's "not a ball" taps, kept
const SH_KEY = () => KEY + '.shallow.' + A.ft;
function shallowGet() { try { return JSON.parse(localStorage.getItem(SH_KEY()) || '{}') || {}; } catch (e) { return {}; } }
function shallowSave() { if (!A.tk) return; try { localStorage.setItem(SH_KEY(), JSON.stringify(A.tk.S.shallow)); } catch (e) { } }
const TK_OPTS = mode => mode === 'practice' || mode === 'tablecheck' ? { practice: true, autoRack: false, rackNew: false, ids: ALL15 } : mode === 'coach' ? { practice: true, autoRack: false, rackNew: false } : A.game === 8 ? { ids: ALL15, eightEnds: true } : {};
async function start(mode) {
  homeMsg(''); A.mode = mode === 'practice' || mode === 'coach' || mode === 'tablecheck' ? mode : 'play'; CO.plan = null; CO.sig = ''; CO.atStart = null; A.tchk = null; if (A.mode === 'tablecheck') tcStart();
  if (!window.ort) { homeMsg('The ball finder did not load. Check the connection and reload the page.', true); return; }
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { homeMsg('This browser cannot reach the camera. Open the page in Safari from its https address.', true); return; }
  // the session before this one, for the debug file (V3.15: read only when the page loaded, so a second session in the same
  // page kept the one from before that: Nov 9 21:33, the power test session went home and its log never came along)
  if (A.sess && DBG.ev.length) dbgPersist(); try { PREV = JSON.parse(localStorage.getItem(KEY + '.dbg') || 'null'); } catch (e) { }
  DBG.t0 = Date.now(); DBG.ev = []; DBG.looks = []; DBG.drop = 0; A.pics.clear(); A.taps = []; A.nShots = 0; A.looks = 0;
  A.rackOver = false; A.rackStill = 0; A.rackBreak = false; A.plan = null; A.cool = 0;
  A.P = makeP(A.ft); A.tk = makeTracker(A.P, Object.assign(TK_OPTS(A.mode), { stance: stanceAt, shallow: shallowGet() })); A.sess = { t0: Date.now(), sid: DBG.t0, version: VERSION, ft: A.ft, mode: A.mode, game: A.mode === 'play' ? (A.game || 9) : null, shots: [], rack: 1, rackOpen: false }; $('#rackBtn').hidden = true; $('#rejectBtn').hidden = true; A.strokeCheck = false; A.drill = null; $('#drillTag').hidden = true; A.sess.drillTries = []; A.handsN = 0; A.handsT = 0; A.drillReadyOf = new Map(); A.drillStOf = new Map();
  STORE.begin(DBG.t0, { t0: DBG.t0, version: VERSION, ft: A.ft }); WATCH.nClips = 0; A.diaFit = null; A.ballZ = ballZ();
  $('#home').hidden = true; $('#sum').hidden = true; $('#cam').hidden = false; tipShow(); A.phase = 'boot'; A.frozen = false; A.findN = 0; A.live = true; setStatus('Starting the camera…');
  dbg('start', { mode: A.mode, ft: A.ft, version: VERSION, engine: A.engine, isolated: !!window.crossOriginIsolated, ballZ: A.ballZ }); CRASH = null; $('#crashCard').hidden = true; crumb('start');
  // the weights (10 MB) download while the table is found
  DET.prefetch(BASE, 'models/v3/finder-v1.weights', (g, t) => { A.dl = t ? g / t : 0; }).catch(e => dbg('error', { m: 'weights ' + String(e).slice(0, 100) }));
  try { await openCamera(); } catch (e) {
    A.live = false; $('#cam').hidden = true; $('#home').hidden = false;
    homeMsg(e && e.name === 'NotAllowedError' ? 'Camera access was blocked. In Safari tap aA, then Website Settings, then Camera, then Allow. Reload and try again.' : 'The camera could not start: ' + (e && (e.message || e.name) || e), true); return;
  }
  crumb('table'); wakeLock(); requestAnimationFrame(drawLoop); findTable();
}
function goHome() {
  tipHide(); A.plan = null;
  topPage(false); $('#drillTag').hidden = true; A.live = false; A.phase = 'home'; dbgPersist(); if (A.sess) logStore(); endSession(); endCrumb();
  if (A.stream) A.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } }); A.stream = null;
  try { if (wl) wl.release(); } catch (e) { } wl = null;
  $('#cam').hidden = true; $('#home').hidden = false; hideCard(); renderHome();
}
function endSession() { if (A.sess && A.sess.shots.length) { A.sess.mins = Math.max(1, Math.round((Date.now() - A.sess.t0) / 60000)); A.lastSess = A.sess; save(); REVIEW.remember(A.sess, A.sess.mins); } }
// a new rack: the next shot starts it (New rack pressed twice, or before any shot, is not another)
function rackOpen() { if (A.sess) A.sess.rackOpen = true; }
// End session (owner, Oct 28): the camera goes off and the session's numbers show, with Save debug, so the debug file is
// saved with the phone put down and the camera no longer watching (turning the phone upright to save used to count as a
// shot and send the app looking for the table again)
function endRun() {
  topPage(false); $('#drillTag').hidden = true;
  if (A.tk) { A.tk.finish(); flushShots(); }
  dbg('end_session', { shots: A.tk ? A.tk.S.shots.length : 0 });
  A.live = false; A.phase = 'done'; dbgPersist(); logStore(); endSession(); endCrumb();
  if (A.stream) A.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } }); A.stream = null;
  try { if (wl) wl.release(); } catch (e) { } wl = null;
  hideCard(); $('#cam').hidden = true; $('#sum').hidden = false; renderSummary();
}
function renderSummary() { renderReview(A.sess, true); $('#sumDbg').textContent = 'Save debug'; }
$('#endBtn').onclick = () => endRun();
$('#sumAgain').onclick = () => { $('#sum').hidden = true; start(A.mode); };
$('#sumHome').onclick = () => { closeShot(); $('#sum').hidden = true; $('#home').hidden = false; A.phase = 'home'; renderHome(); renderGate(); };
$('#lastOpen').onclick = () => { if (!A.lastSess) return; $('#home').hidden = true; $('#sum').hidden = false; renderReview(A.lastSess, false); };
$('#sumDbg').onclick = () => saveDebug($('#sumDbg'));

// ---------- the table ----------
async function findTable() {
  A.phase = 'find'; hideCard(); setStatus('Looking for the table…'); let best = null;
  for (let i = 0; i < 8 && A.live && A.phase === 'find'; i++) {
    if (!grab()) { await sleep(200); i--; continue; }
    const { img, k } = smallImg(), r = autoCalibrate(img, A.ft);
    if (r.quad && (!best || r.conf > best.conf)) best = Object.assign(r, { k });
    if (best && best.conf >= 0.85) break;
    await sleep(250);
  }
  if (!A.live || A.phase !== 'find') return;
  // the picture the table was looked for on, and the outline found, go into the debug file (Oct 28: upright, the outline
  // kept landing on the outer edge of the rails, and there was no picture to see why)
  const fn = 'find-' + String(++A.findN).padStart(2, '0') + '.jpg'; if (A.findN <= 20) jpeg(960).then(b => setPic(fn, b)).catch(() => { });
  dbg('table_find', best ? { conf: r2(best.conf), corners: best.corners, sides: best.sides, tips: best.tips, quad: best.quad.map(p => [r1(p[0] / best.k), r1(p[1] / best.k)]), pic: fn, wh: [A.W, A.H] } : { conf: 0, pic: fn, wh: [A.W, A.H] });
  if (best && best.quad) { const q = best.quad.map(p => [p[0] / best.k, p[1] / best.k]); A.cand = { quad: q, rot: tableRot(q, best.rot), conf: best.conf, tips: best.tips }; }
  else A.cand = null;
  // V4.2 (owner Dec 27 21:00: "we're not telling it, hey, that looks good anymore", but only if nothing that works gets
  // worse): a sure find (all four corners and both side pockets) is looked for again a second later; if the two agree within
  // 6 px the phone has stopped moving and the table goes on by itself, as long as the rail diamonds then confirm it (see
  // acceptTable). In 40 sessions since Nov 1 every outline the owner accepted would have passed and the one wrong one (Nov 2
  // 20:27, 7 diamonds, 14.8 px off) would not. Anything less sure shows the card as before. Not in a table check (its spots
  // are chosen by the player).
  const c = A.cand;
  if (c && A.mode !== 'tablecheck' && best.conf >= 0.99 && best.corners === 4 && best.sides === 2) {
    setStatus('Table found · holding still…'); await sleep(1000);
    if (!A.live || A.phase !== 'find') return;
    let again = null; if (grab()) { const { img, k } = smallImg(), r = autoCalibrate(img, A.ft); if (r.quad && r.conf >= 0.99) again = r.quad.map(p => [p[0] / k, p[1] / k]); }
    const d = again ? Math.max(...again.map((p, i) => Math.hypot(p[0] - c.quad[i][0], p[1] - c.quad[i][1]))) : null;
    dbg('table_auto', { agree: d != null ? r1(d) : null });
    if (d != null && d <= 6) { c.quad = again; c.auto = true; A.phase = 'verify'; acceptTable(); return; }
  }
  showVerify();
}
function showVerify() {
  A.phase = 'verify'; const c = A.cand, good = c && c.conf >= 0.7;
  const sizes = '<div class="row"><span class="lbl">Table</span>' + [7, 8, 9].map(f => '<button class="btn" data-ft="' + f + '"' + (f === A.ft ? ' style="border-color:var(--accent)"' : '') + '>' + f + ' ft</button>').join('') + '</div>';
  // an outline that is not twice as long as it is wide (seen through the lens) is off: often on the outer edge of the rails
  const ratio = A.shapeRatio ? Math.max(A.shapeRatio, 1 / A.shapeRatio) : 2, odd = c && (ratio < 1.6 || ratio > 2.5);
  const tip = c ? (odd ? 'This outline is not the shape of a table (' + ratio.toFixed(1) + ' to 1, a table is 2 to 1): it may be on the outer edge of the rails. Tap the rail points to set it by hand.' : good ? 'The teal outline should sit on the cushions, with a dot in each corner pocket.' : (c.tips && c.tips[0]) || 'Not sure about this one.') : 'The table was not found. Make sure the whole table is in view and the lights are on.';
  const tcHead = A.mode === 'tablecheck' ? 'Spot ' + ((A.tchk ? A.tchk.spots.length : 0) + 1) + ': move the phone until the outline sits on the cushions (Find again looks again), then Use this spot. ' : '';
  showCard('<div><b>' + (good ? 'Table found' : c ? 'Not sure about this table' : 'Table not found') + '</b><p>' + tcHead + tip + '</p></div>' + sizes +
    '<div class="row">' + (c ? '<button class="btn primary" data-act="accept">' + (A.mode === 'tablecheck' ? 'Use this spot' : 'Looks right') + '</button>' : '') + '<button class="btn" data-act="retry">' + (A.mode === 'tablecheck' ? 'Find again' : 'Try again') + '</button><button class="btn" data-act="manual">Tap the rail points</button></div>');
  setStatus(good ? 'Check the outline' : 'Table');
}
// Setting the corners by hand is done on a still picture (owner, Oct 28: a finger is not exact enough, and pressing the
// screen moved the phone): the picture is frozen, each corner can be dragged with a magnifier above the finger, and once
// the outline is accepted the steady check (see steady) measures how far the phone moved since that picture and moves the
// outline with it. A corner goes on the corner of the cloth, where the two cushion noses would meet.
// V3.25.1 (owner, Nov 18: "tap the points of the rails ... I'm trying to guess the position where those two rails
// intersect"): the corner is inside the pocket's mouth and has to be guessed; the cushion points either side of it can be
// seen. At each corner pocket the two points where the cushions end, eight in all, any order (vision.js
// quadFromRailPoints): each cushion is the straight line through its two points, each corner where two lines cross. The
// points are at the noses' height, 1.4 in up, not on the cloth: taken for the cloth, as the corners guessed before were,
// balls in the owner's usual view read 2.3 to 3.7 in toward the phone. So the outline is worked out at that height and
// brought down to the cloth (clothQuadFromNose).
const NOSE_Z = 1.4;
function beginManual() {
  if (!A.frozen) { grab(); A.frozen = true; } A.phase = 'manual'; A.man = []; A.drag = null; ov.style.touchAction = 'none';
  const n = 'manual-' + String(++A.findN).padStart(2, '0') + '.jpg'; jpeg(960).then(b => setPic(n, b)).catch(() => { }); A.manPic = n;
  manualCard();
}
function manualCard() {
  // the buttons only, small, in the bottom corner (a card in the middle covered the near pockets); what to do goes on top
  const n = A.man.length, ok = n === 8 && !!quadFromRailPoints(A.man);
  showCard('<div class="row">' + (ok ? '<button class="btn primary" data-act="useman">Use these points</button>' : '') + '<button class="btn" data-act="undo">Undo</button><button class="btn" data-act="retry">Automatic</button></div>', true);
  setStatus(n < 8 ? 'Corner pocket ' + (Math.floor(n / 2) + 1) + ' of 4, point ' + (n % 2 + 1) + ' of 2: touch and slide onto the tip of a cushion' : ok ? 'Drag any point to adjust, then Use these points' : 'These do not pair up into four pockets: drag each point onto a cushion tip',
    'The picture is still, so the phone can move. At each corner pocket, the two points where the cushions end; the magnifier shows the spot.');
}
function useManual() {
  if (!A.man || A.man.length < 8) return; const nose = quadFromRailPoints(A.man); if (!nose) { manualCard(); return; }
  const { img, k } = smallImg(), rot = tableRot(nose, pickRot(img, nose.map(p => [p[0] * k, p[1] * k]))), quad = clothQuadFromNose(nose, rot, A.ft, A.W, A.H, LENS, NOSE_Z) || nose;
  A.cand = { quad, rot, conf: 1, manual: true, rails: true }; dbg('table_manual', { pts: A.man.map(p => p.map(r1)), nose: nose.map(p => p.map(r1)), quad: quad.map(p => p.map(r1)), rot, pic: A.manPic }); A.man = null; A.drag = null; ov.style.touchAction = ''; showVerify();
}
const picAt = e => { const F = fit(), rc = ov.getBoundingClientRect(); return { x: (e.clientX - rc.left - F.x) / F.k, y: (e.clientY - rc.top - F.y) / F.k, F }; };
ov.addEventListener('pointerdown', e => {
  if (A.phase !== 'manual' || !A.man) return; e.preventDefault(); const q = picAt(e);
  // (a pocket's two points are close on the screen: while points are still being set, a touch picks one up only right on
  // it, else it sets the next; once all eight are set, the nearest within 40 px)
  let i = -1, bd = (A.man.length < 8 ? 12 : 40) / q.F.k; A.man.forEach((p, j) => { const d = Math.hypot(p[0] - q.x, p[1] - q.y); if (d < bd) { bd = d; i = j; } });
  if (i < 0) { if (A.man.length >= 8) return; A.man.push([q.x, q.y]); i = A.man.length - 1; }
  A.drag = { i, id: e.pointerId, fx: e.clientX, fy: e.clientY }; try { ov.setPointerCapture(e.pointerId); } catch (err) { }
});
ov.addEventListener('pointermove', e => { if (!A.drag || e.pointerId !== A.drag.id) return; const q = picAt(e); A.man[A.drag.i] = [q.x, q.y]; A.drag.fx = e.clientX; A.drag.fy = e.clientY; });
const dragEnd = e => { if (!A.drag || e.pointerId !== A.drag.id) return; A.drag = null; if (A.phase === 'manual') manualCard(); };
ov.addEventListener('pointerup', dragEnd); ov.addEventListener('pointercancel', dragEnd);
// (V3.1.3, owner Nov 1: a second, smaller magnifier came up over the app's: Safari's own press-and-hold one. A touch held
// on the picture does nothing of Safari's while the corners are set)
ov.addEventListener('touchstart', e => { if (A.phase === 'manual') e.preventDefault(); }, { passive: false });
ov.addEventListener('contextmenu', e => e.preventDefault());
// The rail diamonds (a V2 pillar, owner Nov 3: they sit at set distances and do not depend on the cloth's colour). On the
// still picture the table was found on: every small white mark round the rails, matched to where the diamonds should be,
// and the corners nudged until they land on them (vision.js, as V2 did). On Nov 2 18:04's still pictures 16 to 18 of the
// 18 were found; the outline as found was off them by a median of 4 to 7 px (half size; about an inch at the far rail),
// 1 px after. The marks found are kept for the steady check.
function diamondFit() {
  A.dia = null;
  try {
    if (!A.fctx || !A.W) return; const img = A.fctx.getImageData(0, 0, A.W, A.H), pp = [A.W / 2, A.H / 2];
    const med = d => { const e = d.found.map(f => Math.hypot(f.px - f.ex, f.py - f.ey)).sort((a, b) => a - b); return e.length ? e[e.length >> 1] : null; };
    // (V3.24: the table's own diamond offset and height once table checks from two or more phone spots have put them
    // together; in a table check the offset on a fine grid, a quarter inch at a time (WPA puts the diamonds' centres 3 11/16
    // in from the cushion nose; Nov 16 20:57 came out 2.5 on the coarse grid). The height stays on the coarse grid: the
    // diamonds cannot tell it, the corners make up for it (tried on made-up views from three spots: any height leaves the
    // same few hundredths of an inch), so it is not chased)
    const tab = diaGet(), grid = A.mode === 'tablecheck' ? { Ds: [...Array(21)].map((_, i) => 1.5 + i * 0.25), zs: [0, 0.8, 1.6] } : null, opt = tab ? { Ds: [tab.D], zs: [tab.z] } : grid;
    const d = findDiamonds(img, A.quad, A.rot, A.ft, LENS, pp, opt); let use = d, moved = 0; const q0 = A.quad.map(p => p.slice());
    if (d.n >= 8) { const rq = refineWithDiamonds(img, A.quad, A.rot, A.ft, LENS, d, pp);
      if (rq) { const d2 = findDiamonds(img, rq, A.rot, A.ft, LENS, pp, { Ds: [d.D], zs: [d.z], marks: d.allMarks }); if (d2.n >= d.n - 1 && med(d2) < med(d)) { moved = Math.max(...rq.map((q, i) => Math.hypot(q[0] - A.quad[i][0], q[1] - A.quad[i][1]))); A.quad = rq; use = d2; } } }
    A.dia = use.n >= 8 ? use.found.map(f => [f.px, f.py]) : null; A.diaFit = { d: use, q0, moved, tab: !!tab };
    dbg('diamonds', { n: d.n, off: d.n ? r1(med(d)) : null, after: r1(med(use) || 0), moved: r1(moved), D: use.D, z: use.z, tab: tab ? true : undefined });
  } catch (e) { dbg('error', { m: 'diamonds ' + String(e && e.message || e).slice(0, 100) }); }
}
async function acceptTable() {
  const my = A.acceptN = (A.acceptN || 0) + 1; // (the table found again while the finder starts: only the latest goes on)
  const c = A.cand; A.quad = c.quad; A.rot = c.rot; if (!c.manual) diamondFit(); else { A.dia = null; A.diaFit = null; }
  if (c.auto) { const d = A.diaFit && A.diaFit.d, med = d && d.n ? (e => e[e.length >> 1])(d.found.map(f => Math.hypot(f.px - f.ex, f.py - f.ey)).sort((a, b) => a - b)) : 99;
    const ok = d && d.n >= 14 && med <= 3.2; dbg('table_auto_check', { n: d ? d.n : 0, off: r1(med), ok });
    c.auto = false; if (!ok) { showVerify(); return; } toast('Table found'); }
  A.ballZ = ballZ(); A.edge = edgeIn(c.manual); dbg('ball_z', { z: r2(A.ballZ), dia: A.diaFit && A.diaFit.d ? A.diaFit.d.z : null, edge: A.edge });
  const { L, Wd } = tableDims(A.ft);
  A.cam = tableCam(A.quad, A.rot, A.W, A.H, A.edge);
  if (A.drill) drillSetup(); // (the rings follow the table found again)
  A.tableWH = [A.W, A.H];
  // the part of the picture the finder looks at: the table, its rails and the ball tops, with a little room
  const pts = [], m = 4, R = A.P.R;
  for (const [x, y] of [[-m, -m], [L / 2, -m], [L + m, -m], [L + m, Wd / 2], [L + m, Wd + m], [L / 2, Wd + m], [-m, Wd + m], [-m, Wd / 2]]) for (const z of [0, 2 * R]) pts.push(A.cam.proj(x, y, z));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 12;
  const x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad), x1 = Math.min(A.W, Math.max(...xs) + pad), y1 = Math.min(A.H, Math.max(...ys) + pad);
  A.box = [x0, y0, Math.max(32, x1 - x0), Math.max(32, y1 - y0)]; A.box0 = A.box.slice();
  let rmax = 0; for (const [x, y] of [[R, R], [L - R, R], [L - R, Wd - R], [R, Wd - R], [L / 2, R], [L / 2, Wd - R]]) rmax = Math.max(rmax, A.cam.ballRad(x, y, R, R));
  A.kmax = Math.max(0.5, Math.min(2, BALL_PX_MAX / Math.max(4, rmax)));
  dbg('table', { quad: A.quad.map(p => p.map(Math.round)), rot: A.rot, camOk: A.cam.ok, box: A.box.map(Math.round), rmax: r1(rmax), kmax: r2(A.kmax), manual: !!c.manual });
  hideCard();
  const sh = DET.pickShape(A.box[2], A.box[3]), need = !A.shape || A.shape[0] !== sh.w || A.shape[1] !== sh.h;
  if (need) {
    A.phase = 'load'; setStatus('Starting the ball finder…'); crumb('finder');
    try {
      await DET.load({ base: BASE, ep: A.engine === 'gpu' ? 'webgpu' : 'wasm', finder: sh, onProgress: t => setStatus(t) });
      A.shape = [sh.w, sh.h]; dbg('finder', { ep: DET.ep, shape: A.shape, threads: DET.threads(), isolated: !!window.crossOriginIsolated });
      DET.loadPose(BASE).then(() => dbg('pose_model', { ok: true })).catch(e => dbg('error', { m: 'pose model ' + String(e && e.message || e).slice(0, 120) }));
      if (A.engine === 'gpu' && DET.ep !== 'webgpu') toast('The graphics chip is not available: using the processor.');
    } catch (e) { if (my !== A.acceptN) return; dbg('error', { m: 'finder load ' + String(e && e.message || e).slice(0, 160) }); setStatus('The ball finder could not start: ' + String(e && e.message || e).slice(0, 80)); return; }
  }
  if (my !== A.acceptN) return;
  // (corners set on a still picture: the steady check's reference comes from that picture, so the outline follows the phone
  // if it moved since)
  steadyRef(); A.frozen = false; clothRef(); A.tk.setBags(pocketBags(A.cam, A.P, A.ballZ)); A.phase = 'run'; setStatus(A.mode === 'tablecheck' ? 'Table check' : 'Watching'); runLoop(); watchStart();
  if (A.mode === 'tablecheck') tcAccepted();
  runPending();
}
// the top view's colours (V4.1): the felt from many spots on the cloth, the rail from the wood beyond each cushion, the middle
// of each colour channel (a ball or a hand on a few spots does not move it); the app's own colours when the picture is not there
function topColours() {
  if (!A.fctx || !A.cam) return null; const im = A.fctx.getImageData(0, 0, A.W, A.H), P = A.P, px = (x, y, z) => { const p = A.cam.proj(x, y, z), i = Math.round(p[0]), j = Math.round(p[1]);
    if (i < 0 || j < 0 || i >= A.W || j >= A.H) return null; const k = (j * A.W + i) * 4; return [im.data[k], im.data[k + 1], im.data[k + 2]]; };
  const mid = a => [0, 1, 2].map(c => { const v = a.map(q => q[c]).sort((x, y) => x - y); return v[v.length >> 1]; }), felt = [], rail = [];
  for (let i = 1; i < 16; i++) for (let j = 1; j < 8; j++) { const q = px(P.L * i / 16, P.W * j / 8, 0); if (q) felt.push(q); }
  for (let i = 1; i < 12; i++) { const x = P.L * i / 12; if (Math.abs(x - P.L / 2) < 6) continue; for (const [y, z] of [[-4.5, 1.5], [P.W + 4.5, 1.5]]) { const q = px(x, y, z); if (q) rail.push(q); } }
  for (let j = 1; j < 6; j++) for (const x of [-4.5, P.L + 4.5]) { const q = px(x, P.W * j / 6, 1.5); if (q) rail.push(q); }
  return felt.length > 20 && rail.length > 6 ? { felt: mid(felt), rail: mid(rail) } : null;
}
// the cloth's colour, once the table is accepted: a hidden ball's spot that shows only this colour is bare (see bareCloth)
function clothRef() {
  try { grab(); A.cloth = sampleCloth(A.fctx.getImageData(0, 0, A.W, A.H), A.quad); dbg('cloth', A.cloth ? { h: Math.round(A.cloth.h), s: r2(A.cloth.s), v: r2(A.cloth.v) } : { none: true }); }
  catch (e) { A.cloth = null; dbg('error', { m: 'cloth ' + String(e && e.message || e).slice(0, 120) }); }
  try { A.topCol = topColours(); dbg('top_colours', A.topCol); } catch (e) { A.topCol = null; }
}
function emptyAt(x, y) {
  if (!A.cloth || !A.fctx || !A.cam) return null;
  const p = A.cam.proj(x, y, A.P.R), r = A.cam.ballRad(x, y, A.P.R, A.P.R), s = Math.ceil(r) + 2, x0 = Math.round(p[0]) - s, y0 = Math.round(p[1]) - s;
  if (x0 < 0 || y0 < 0 || x0 + 2 * s > A.W || y0 + 2 * s > A.H) return null;
  // next to a cushion: compared with the same rail either side (see railRefs in cloth.js)
  const refs = railRefs(x, y, A.P, (a, b) => A.tk.balls().some(o => o.state !== 'hidden' && Math.hypot(o.x - a, o.y - b) < 3.5 && Math.hypot(o.x - x, o.y - y) > 1));
  if (refs) {
    if (!refs.length) return null;
    const rp = refs.map(([a, b]) => { const q = A.cam.proj(a, b, A.P.R); return [q[0], q[1], A.cam.ballRad(a, b, A.P.R, A.P.R)]; });
    const xs = [p[0], ...rp.map(q => q[0])], ys = [p[1], ...rp.map(q => q[1])], m = s + 2;
    const bx = Math.max(0, Math.round(Math.min(...xs)) - m), by = Math.max(0, Math.round(Math.min(...ys)) - m), bw = Math.min(A.W, Math.round(Math.max(...xs)) + m) - bx, bh = Math.min(A.H, Math.round(Math.max(...ys)) + m) - by;
    if (bw <= 0 || bh <= 0) return null;
    return sameAs(A.fctx.getImageData(bx, by, bw, bh), p[0] - bx, p[1] - by, r, rp.map(q => [q[0] - bx, q[1] - by, q[2]]));
  }
  return bareCloth(A.fctx.getImageData(x0, y0, 2 * s, 2 * s), p[0] - x0, p[1] - y0, r, A.cloth);
}
// Which way the table runs: from the outline's shape through the lens (a table is twice as long as it is wide), else the
// side-pocket look. Oct 29: from the end of the table the side-pocket look took the short rails for the long ones, and
// every ball came out about 1.5 diamonds off.
function tableRot(quad, guess) {
  const r = rotByShape(quad, A.W, A.H, LENS * Math.max(A.W, A.H)); A.shapeRatio = r.ratio;
  if (r.rot != null && r.rot !== guess) dbg('rot_by_shape', { was: guess, rot: r.rot, ratio: r2(r.ratio) });
  return r.rot != null ? r.rot : guess;
}
function refind(msg) { A.frozen = false; ov.style.touchAction = ''; A.phase = 'find'; setStatus(msg || 'Looking for the table…'); findTable(); }

// ---------- watching ----------
async function runLoop() {
  if (A.looping) return; A.looping = true;
  try {
    while (A.live && A.phase === 'run') {
      const t0 = performance.now();
      if (!document.hidden) { try { await look(); A.errs = 0; } catch (e) { A.errs++; dbg('error', { m: 'look ' + String(e && e.message || e).slice(0, 160) }); if (A.errs > 5) setStatus('Something is wrong with the ball finder: ' + String(e && e.message || e).slice(0, 60)); await sleep(500); } }
      // the player's pose, between looks while no shot runs (V3.8.11)
      if (!document.hidden && A.tk.S.phase !== 'shot') { try { await poseLook(); } catch (e) { dbg('error', { m: 'pose ' + String(e && e.message || e).slice(0, 120) }); } }
      // during a shot as fast as the phone goes; otherwise about 5 looks a second on the processor (battery and heat), and
      // about 8 on the graphics chip (V3.28: 80 ms a look there, Dec 26; the start of a shot and a ball dropping are seen
      // sooner, and the bare-cloth checks after a shot come quicker). Rest rate chosen by REST_MS, checked on the next session.
      const gap = A.tk.S.phase === 'shot' ? 0 : (DET.ep === 'webgpu' ? REST_MS.gpu : REST_MS.cpu) - (performance.now() - t0);
      await sleep(Math.max(document.hidden ? 300 : 0, gap));
    }
  } finally { A.looping = false; }
}
// The player's pose (V3.8.11, owner Nov 8: what makes a shot is the player down on it, from any side): about every 0.8 s
// while no shot runs, on the picture of the last look, YOLO11n-pose (DET.pose) and the body-shape model (src/v3/pose.js)
// give how likely the biggest person is down on a shot. The tracker asks (O.stance) when a ball sets off: 'down' (0.6 or
// more in the last look within 1.5 s), 'up' (every look of the last 2 s upright, over the table, face seen: POSE.stance), else null.
const POSEST = { t: -9, hist: [], logT: 0 };
async function poseLook() {
  if (!DET.poseReady || !A.frame.width) return; const now = performance.now() / 1000; if (now - POSEST.t < 0.8) return; POSEST.t = now;
  const r = await DET.pose(A.frame, A.W, A.H); if (!r) return;
  const ps = POSE.decode(r.data, r.N, 0.4).map(p => ({ conf: p.conf, box: [...r.back(p.box[0], p.box[1]), ...r.back(p.box[2], p.box[3])], kp: p.kp.map(q => [...r.back(q[0], q[1]), q[2]]) }));
  const p = POSE.down(ps), big = ps.length ? ps.reduce((a, q) => (q.box[2] - q.box[0]) * (q.box[3] - q.box[1]) > (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) ? q : a) : null;
  const xs = A.quad.map(q => q[0]), ys = A.quad.map(q => q[1]), over = !!big && big.box[2] > Math.min(...xs) && big.box[0] < Math.max(...xs) && big.box[3] > Math.min(...ys) - 0.1 * A.H && big.box[1] < Math.max(...ys);
  POSEST.hist.push({ t: now, p, over, face: POSE.face(ps), n: ps.length }); while (POSEST.hist.length > 8) POSEST.hist.shift();
  if (now - POSEST.logT > 2) { POSEST.logT = now; dbg('pose', { p: p == null ? null : r2(p), over, n: ps.length }); }
}
function stanceAt(t) {
  const v = POSE.stance(POSEST.hist, t), h = POSEST.hist.filter(q => q.t <= t + 0.05).pop();
  if (v || (h && t - h.t <= 1.5)) dbg('stance', { v, p: h && h.p != null ? r2(h.p) : null, face: h && h.face, ago: h ? r2(t - h.t) : null }); return v;
}
async function look() {
  if (!grab() || A.phase !== 'run') return;
  crumb('look');
  steady();
  const t = performance.now() / 1000, t0 = performance.now(), tk = A.tk, P = A.P, R = P.R;
  preKeep(t);
  const found = await DET.find(A.frame, A.W, A.H, { box: A.box, kmax: A.kmax }), t1 = performance.now();
  const on = [];
  const bz = A.ballZ != null ? A.ballZ : BALL_Z0;
  for (const s of found) { const q = A.cam.unproj(s.px, s.py, bz); s.x = q[0]; s.y = q[1]; if (s.x > -3 && s.y > -3 && s.x < P.L + 3 && s.y < P.W + 3) on.push(s); }
  // the reader runs every look (about 10 ms against 220 for the finder on the owner's phone). During a shot its numbers
  // are not votes (the tracker votes on resting balls only), but white or not still tells the cue ball from the rest
  const read = true; await DET.read(A.fctx, on, tk.O.ids);
  const t2 = performance.now(), before = tk.S.phase;
  tk.update(t, on, { read, empty: emptyAt });
  try { folLook(t); } catch (e) { if (!FOL.err) { FOL.err = 1; dbg('error', { m: 'follow look ' + String(e && e.message || e).slice(0, 120) }); } }
  if (A.mode === 'coach') coachLook();
  for (const n of tk.S.notes.splice(0)) onLateMade(n);
  pathLook();
  A.looks++;
  DBG.looks.push([Date.now() - DBG.t0, Math.round(t1 - t0), Math.round(t2 - t1), on.length, tk.S.phase === 'shot' ? 'S' : tk.S.phase[0], on.map(s => [r1(s.x), r1(s.y), s.num == null ? null : s.num, s.kind ? s.kind[0] : '-', r2(s.score), s.p ? r2(s.p[s.num]) : null, s.p ? second(s.p, s.num) : null])]);
  if (DBG.looks.length > 40000) DBG.looks.splice(0, 4000); // (it was 4000: Oct 31, a 17-minute session lost its first 98 s)
  A.timing.push(t1 - t0); if (A.timing.length > 30) A.timing.shift();
  if (before !== 'shot' && tk.S.phase === 'shot') onShotStart();
  // hands on the table (not a shot): a clip of that too, at most one every 4 s
  if (before !== 'hands' && tk.S.phase === 'hands' && Date.now() - A.handsT > 4000) { A.handsT = Date.now(); const hn = 'hands-' + String(++A.handsN).padStart(3, '0'); clipStart(hn, 2000, 2000); preSave(hn, t); }
  if (tk.S.shots.length > A.nShots) { for (const sh of tk.S.shots.slice(A.nShots)) onShotEnd(sh); A.nShots = tk.S.shots.length; }
  toastWaitCheck();
  for (const s of tk.S.say.splice(0)) onSay(s);
  drillReadyLook(); buReadyLook(); tcLook();
  // in the stroke test the 1 is put back after every pot: no number stays counted in, so it is found and named again
  // (Nov 1: it showed ? every time it came back)
  // a picture of the still table every 1.5 s, kept as the "before" of the next shot
  if (tk.S.phase !== 'shot' && performance.now() - (A.colT || 0) > 1000) { A.colT = performance.now(); ballColours(); }
  if (tk.S.phase === 'still' && performance.now() - A.stillPicT > 1500) { A.stillPicT = performance.now(); jpeg(960).then(b => { A.stillPic = b; }).catch(() => { }); }
  statusRun(); crumb('done');
}
// the reader's second choice and its share (from V3.0.11, so a replay can rebuild how sure the reader was: Oct 30, a replay
// with every read made 90% sure scored 37 of 44 on a session that live got 42)
function second(p, k) { let b = -1; for (let i = 0; i < p.length - 1; i++) if (i !== k && (b < 0 || p[i] > p[b])) b = i; return b < 0 ? null : [b, r2(p[b])]; }
// The tracker's word on racks and hand moves (V3.0.15, owner Oct 31: for testing, said on screen; later done quietly)
function onSay(s) {
  if (s.k === 'rack_done') { flushShots(); PATH.clear(); rackOpen(); dbg('new_rack', { auto: true, eight: !!s.eight }); toast(s.eight ? 'The 8 is in: rack over' : 'Rack complete'); }
  else if (s.k === 'rack_new') { flushShots(); PATH.clear(); rackOpen(); dbg('new_rack', { auto: true, set: true }); toast('New rack: balls set out'); }
  else if (s.k === 'not_shot') { PATH.clear(); dbg('not_shot', { num: s.num }); toast('Not counted: hand move'); }
}
// The whole picture just before each move (V3.8.10, owner Nov 8: what makes a shot is the player down on it, the tip at
// the cue ball with a bridge hand out, from any side; a hand at the ball is not one). Each look keeps a 640 px copy of the
// picture for 2 s; when a move starts, the three looks before it are saved (shotNNN-pre1..3.jpg, or handsNNN-pre for a
// move taken for hands) for the player's pose to be measured on, before anything decides on it.
const PRE = { ring: [], free: [] };
function preKeep(t) {
  try {
    const c = PRE.free.pop() || document.createElement('canvas'); if (c.width !== 640) { c.width = 640; c.height = Math.round(640 * A.H / A.W); }
    c.getContext('2d').drawImage(A.frame, 0, 0, c.width, c.height); PRE.ring.push({ t, c });
    while (PRE.ring.length && (t - PRE.ring[0].t > 2.2 || PRE.ring.length > 9)) PRE.free.push(PRE.ring.shift().c);
  } catch (e) { }
}
function preSave(nm, t0) {
  const fr = PRE.ring.filter(f => f.t < t0 - 1e-3).slice(-3); dbg('pre_frames', { name: nm, n: fr.length, dt: fr.map(f => r2(f.t - t0)) });
  fr.forEach((f, i) => f.c.toBlob(b => { if (b) b.arrayBuffer().then(a => setPic(nm + '-pre' + (i + 1) + '.jpg', new Uint8Array(a))); }, 'image/jpeg', 0.7));
}
function onShotStart() {
  if (A.mode === 'coach') coachShotStart();
  PATH.clear(); A.pathClearAt = null; pathLook(); const sh = A.tk.S.shot; if (!sh) return; const nm = 'shot' + String(sh.n).padStart(3, '0');
  if (A.stillPic) setPic(nm + '-before.jpg', A.stillPic);
  preSave(nm, sh.t0);
  if (A.strokeCheck) sh.test = { check: true };
  if (A.drill) { A.drillReadyOf.set(sh.n, !!A.drill.ready || !!A.drill.inRun); A.drill.ready = false; A.drill.since = null; }
  if (A.bu && A.bu.lay && !A.bu.finished) { A.buReadyOf.set(sh.n, { ready: !!A.bu.ready, lay: A.bu.lay, id: A.bu.id, k: A.bu.stt.shot }); A.bu.ready = false; A.bu.since = null; }
  clipStart(nm, A.strokeCheck ? 4000 : 2000, 2000, sh.test || null); strokeShot(sh.n);
  dbg('shot_start', Object.assign({ n: sh.n, test: sh.test }, aroundCue(sh)));
}
// What is round the cue ball as a shot starts, for a rule on hands to come (owner, Oct 31: the cue ball rolled or pushed
// by hand counts as a shot; a cue lies behind the ball on a real shot too, so the rule waits for this from real sessions):
// 12 spots 3.5 in from where it rested, the first straight ahead of its roll, then round; 1 = not cloth (a hand, the cue,
// a ball), 0 = cloth, - = not known. And how fast it set off. Logged only.
function aroundCue(sh) {
  const cue = A.tk.S.tracks.find(x => x.key === sh.cueKey), st = (sh.before || []).find(q => q.key === sh.cueKey); if (!cue || !st || st.rx == null) return {};
  const a0 = Math.atan2(cue.vy, cue.vx); let s = '';
  for (let i = 0; i < 12; i++) { const a = a0 + i * Math.PI / 6, x = st.rx + 3.5 * Math.cos(a), y = st.ry + 3.5 * Math.sin(a), e = x < 0 || y < 0 || x > A.P.L || y > A.P.W ? null : emptyAt(x, y); s += e === true ? '0' : e === false ? '1' : '-'; }
  return { around: s, v0: r1(Math.hypot(cue.vx, cue.vy)) };
}
// New rack and End session settle the last shot's calls first (see finish in src/track.js): its line, and what went in late
function flushShots() {
  const tk = A.tk; if (!tk || !A.sess) return;
  if (tk.S.shots.length > A.nShots) { for (const sh of tk.S.shots.slice(A.nShots)) onShotEnd(sh); A.nShots = tk.S.shots.length; }
  for (const n of tk.S.notes.splice(0)) onLateMade(n);
  toastWaitCheck(true);
}
// A made ball whose pocket was not seen (V3.17, owner Nov 10: at 2 or 3 looks a second a fast ball is gone between looks):
// worked out from what was seen. Its way: its own path when it was seen moving, else from the cue ball's start through
// where it sat (the shot's line), else none. The pocket that way (within 40 degrees), else the nearest one. Marked not
// seen ("⊘") wherever it is said.
function guessPockets(sh) {
  const cue = (sh.paths || []).find(p => p.key === sh.cueKey);
  for (const m of sh.made) {
    if (m.pocket != null || m.key === sh.cueKey) continue;
    const mine = b => (m.key != null && b.key === m.key) || (m.key == null && m.num != null && b.num === m.num);
    const b0 = (sh.before || []).find(mine); if (!b0) continue; const o = [b0.rx != null ? b0.rx : b0.x, b0.ry != null ? b0.ry : b0.y];
    const own = (sh.paths || []).find(mine); let d = null;
    if (own && own.p.length > 1) { const q = own.p[own.p.length - 1]; d = [q[1] - own.p[0][1], q[2] - own.p[0][2]]; }
    if ((!d || Math.hypot(d[0], d[1]) < 1.5) && cue && cue.p.length && (sh.first === b0.key || (sh.firstNum != null && sh.firstNum === m.num) || (sh.first == null && sh.made.filter(q => q.key !== sh.cueKey).length === 1))) d = [o[0] - cue.p[0][1], o[1] - cue.p[0][2]];
    let best = null;
    A.P.pockets.forEach((pk, i) => { const v = [pk.x - o[0], pk.y - o[1]], dist = Math.hypot(v[0], v[1]); let ang = 0;
      if (d && Math.hypot(d[0], d[1]) > 0.5) ang = Math.acos(Math.max(-1, Math.min(1, (v[0] * d[0] + v[1] * d[1]) / (dist * Math.hypot(d[0], d[1]))))) * 180 / Math.PI;
      const sc = d ? (ang < 40 ? ang + dist / 20 : 1e3 + dist) : dist; if (!best || sc < best.sc) best = { i, sc }; });
    if (best) { m.pocket = best.i; m.seen = false; dbg('pocket_guess', { n: sh.n, num: m.num, pocket: best.i, way: !!d }); }
  }
}
function onShotEnd(sh) {
  guessPockets(sh);
  // (V3.26: what the follower saw: the first ball hit when the tracker has none, and for the debug file)
  try { const fs = folSummary(sh); if (fs) { sh.fol = fs; if (fs.first) sh.firstFol = fs.first.num; dbg('follow', Object.assign({ n: sh.n, tracker: sh.firstNum }, fs)); } } catch (e) { dbg('error', { m: 'follow sum ' + String(e && e.message || e).slice(0, 100) }); }
  A.pathClearAt = performance.now() + 1000; // (the shot ends 1.2 s after the balls rest: the paths go about 2 s after; owner, Nov 3)
  sh.paths = pathsRow(sh); try { clothAdd(sh); } catch (e) { } const row = shotRow(sh); if (A.sess.rackOpen) { A.sess.rackOpen = false; if (A.sess.shots.length) A.sess.rack++; }
  A.sess.shots.push(Object.assign({ n: sh.n, rack: A.sess.rack, cue: sh.cueNum, first: sh.firstNum, made: row.made, scratch: sh.scratch, break: sh.break, t: Date.now() }, REVIEW.shotDetail(sh), STK.of.has(sh.n) ? { stroke: STK.of.get(sh.n) } : {}));
  try { Object.assign(A.sess.shots[A.sess.shots.length - 1], shotTempo(sh)); } catch (e) { }
  dbg('shot_end', { n: sh.n, made: row.made, scratch: sh.scratch, first: sh.firstNum });
  if (A.bu && A.buReadyOf && A.buReadyOf.has(sh.n)) { const q = A.buReadyOf.get(sh.n); setTimeout(() => buScore(sh, q), 2500); }
  if (A.drill && A.drill.st) { const st = A.drill.st; A.drillStOf.set(sh.n, st); if (st.run && A.drillReadyOf.get(sh.n) && !A.drill.inRun) A.drill.inRun = { S: null, made: 0 }; setTimeout(() => drillScore(sh, st), 2500); }
  jpeg(960).then(b => setPic('shot' + String(sh.n).padStart(3, '0') + '-after.jpg', b)).catch(() => { });
  // (the move check, V3.7, only logs now: on Nov 2 18:04 it threw out 8 real bank shots, a cue seen end on read as a level
  // line; it had found 1 real push in all)
  const row1 = A.sess.shots[A.sess.shots.length - 1];
  // in a drill: moved before "Ready: shoot", or after it the cue ball nudged (under 6 in, nothing else moved, nothing in):
  // setting up, not a shot; not said, not scored
  if (A.bu && A.buReadyOf && A.buReadyOf.has(sh.n) && !A.buReadyOf.get(sh.n).ready) row1.notShot = 'setup'; // (moved before Ready in the exam: setting up)
  if (A.drill && A.drillReadyOf.has(sh.n)) {
    const cp = (sh.paths || []).find(p => p.key === sh.cueKey), far = cp ? Math.max(...cp.p.map(q => Math.hypot(q[1] - cp.p[0][1], q[2] - cp.p[0][2]))) : 0;
    // (V3.23: another ball's path under 3 in is flicker, not a hit: Nov 16 20:10, 3, the cue ball eased 2.3 in into place
    // and the ball beside it read 1.4 in off)
    const mv = q => Math.max(...q.p.map(z => Math.hypot(z[1] - q.p[0][1], z[2] - q.p[0][2])));
    const nudge = far < 6 && !(sh.paths || []).some(p => p.key !== sh.cueKey && mv(p) >= 3) && !row.made.length && !sh.scratch;
    if (!A.drillReadyOf.get(sh.n) || nudge) { row1.notShot = 'setup'; dbg('drill_setup_move', { n: sh.n, ready: A.drillReadyOf.get(sh.n), far: r1(far) }); }
  }
  const dt = (A.sess.drillTries || []).find(x => x.n === sh.n); if (dt) row1.drill = dt;
  // V4.5 (owner, Dec 28 00:19: "once the 9-ball is potted ... I'm moving them, getting the next set out ... to keep it
  // moving"): in Coach me, after the 9 drops, ball moves are the rack being set up, not shots, until the table has been still
  // for 3 s with the cue ball and a ball on it (rackCheck)
  if (A.mode === 'coach' && A.rackOver) { row1.notShot = 'rack'; dbg('rack_move', { n: sh.n }); }
  else if (A.mode === 'coach' && A.rackBreak) { A.rackBreak = false; row1.brk = true; dbg('rack_break', { n: sh.n }); }
  else if (A.mode === 'coach' && !A.stest) { coachShotEnd(sh, row, row1); try { tempoCheck(A.sess.shots.length); } catch (e) { } }
  if (A.mode === 'coach' && !A.rackOver && (row.made.some(m => m.num === 9) || (row.made.length && !A.tk.balls().some(b => b.num != null && b.num > 0)))) { A.rackOver = true; A.rackStill = 0; dbg('rack_over', { n: sh.n }); }
  const inTest = !!A.stest; if (inTest) stShot(sh, row);
  // (V3.28: while a ball of this shot is out of sight and not yet settled, the line waits for it, up to 2 s, so it is said
  // once and right instead of "nothing in" then "the 4 went in too" a second later: Dec 26 19:59, shots 5 and 7)
  if (row1.notShot !== 'setup' && row1.notShot !== 'rack' && !dt && !inTest && !A.drill && !A.bu) { if (lateOpen(sh)) A.toastWait = { n: sh.n, sh, row: row1, until: performance.now() + 2000 }; else shotToast(row1); } // (V3.22: a drill says Made or Missed itself, after the late check; Nov 16 18:11 it said "nothing in" first) // (a stroke test says its own words) // (a drill shot scored early has said its result already)
  if (A.plan) setTimeout(() => { try { planTick(); } catch (e) { dbg('error', { m: 'plan ' + String(e).slice(0, 100) }); } }, 3200);
  if (A.sess.shots.length % 3 === 0) { A.lastSess = A.sess; save(); }
}
// the shot's line (no tap to correct it: owner, Nov 3, no buttons while playing; what the app gets wrong is found in the
// debug files)
// the shot's words against the plan (V3.14, owner Nov 9: "30% off plan" said nothing): where the cue ball stopped against the
// perfect spot, long or short along the way it was going and to the side, in inches; and the angle off the object ball
function coachWords(c) {
  // (V4.1: one word for the speed and one for the shape, like the big words; no diamonds, owner Dec 27 20:15)
  if (!c || c.shot === 'safety') return ''; const tw = touchWord(c.compare ? c.compare.travel : null);
  return (tw ? ' · ' + tw.toLowerCase() : '') + (c.madeA && c.landed ? ' · ' + (c.landed === 'out' ? 'no shape' : 'shape') : '');
}
function lateOpen(sh) { return !!(A.tk && sh && A.tk.S.tracks.some(tr => tr.ok && tr.state === 'hidden' && tr.lostT != null && tr.lostT >= sh.t0 - 0.6)); }
function toastWaitCheck(force) { const w = A.toastWait; if (!w) return; if (force || A.tk.S.phase === 'shot' || !lateOpen(w.sh) || performance.now() > w.until) { A.toastWait = null; shotToast(w.row); } }
function shotToast(row) { toast('Shot ' + row.n + ': ' + shotWords(row) + coachWords(row.coach)); }
// Each ball's path in the shot: the tracker's positions from just before the shot started, kept after it ends (and for the
// balls that went in) until the next shot starts, so a quick look at the phone after the shot shows the whole of it.
const PATH = new Map(); // ball key -> { num, pts: [{ t, x, y }] }
function pathLook() {
  const tk = A.tk, sh = tk && (tk.S.shot || tk.S.shots[tk.S.shots.length - 1]); if (!sh) return;
  if (tk.S.phase !== 'shot' && !(tk.S.t - sh.t1 < 1)) return; // the last few looks after it ends: the balls settling
  for (const b of tk.balls()) {
    // a path starts where the ball rested when the shot started, even if its first moments were not seen (owner, Oct 28)
    let e = PATH.get(b.key);
    if (!e) { const st = (sh.before || []).find(q => q.key === b.key); e = { num: b.num, pts: st && st.rx != null ? [{ t: sh.t0 - 1e-3, x: st.rx, y: st.ry }] : [] }; }
    const lastT = e.pts.length ? e.pts[e.pts.length - 1].t : sh.t0 - 1e-3;
    for (const q of b.hist || []) if (q.t > lastT + 1e-3) e.pts.push({ t: q.t, x: q.x, y: q.y });
    // (V3.26: the follower's places when it saw this ball set off in the shot: 20 to 30 a second against the looks' 3,
    // from the moment it set off, which the looks see a third of a second late)
    const fp = folPath(b.key, sh.t0 - 1.2); if (fp) { const st = e.pts[0] && e.pts[0].t < fp[0].t ? [e.pts[0]] : []; e.pts = st.concat(fp); e.fol = true; }
    if (e.pts.length > 400) e.pts.splice(0, e.pts.length - 400);
    e.num = b.num; if (e.pts.length) PATH.set(b.key, e);
  }
}
const moved = pts => { let m = 0; for (const q of pts) m = Math.max(m, Math.hypot(q.x - pts[0].x, q.y - pts[0].y)); return m; };
// for the debug file: each ball that moved, its path in table inches, 0.1 in and 0.01 s from the shot's start (and f, the
// points the trail filled in where the ball was not seen, V3.23)
function pathsRow(sh) { const o = [], th = trailHit(sh);
  for (const [key, e] of PATH) if (moved(e.pts) > 1) { const r = { key, num: e.num, p: e.pts.map(q => [r2(q.t - sh.t0), r1(q.x), r1(q.y)]) };
    const f = TRAIL.fill(e.pts, A.P, key === sh.cueKey ? th : null).filter(q => q.fill); if (f.length) r.f = f.map(q => [r2(q.t - sh.t0), r1(q.x), r1(q.y)]); o.push(r); }
  return o; }
// The cue ball's first hit, for its trail through what was not seen (TRAIL, V3.23): the tracker's first ball, else the
// object ball seen moving first; where the cue ball met it (the ghost ball) and when that ball was first seen moving
function trailHit(sh) {
  if (!sh) return null; let key = sh.first; if (key == null && sh.fol && sh.fol.first) key = sh.fol.first.key;
  if (key == null) { let bt = Infinity; for (const [k, e] of PATH) { if (k === sh.cueKey || e.num === 0) continue; const st = (sh.before || []).find(q => q.key === k); if (!st || st.rx == null) continue;
    const t = TRAIL.movedAt([st.rx, st.ry], e.pts); if (t != null && t < bt) { bt = t; key = k; } } }
  if (key == null) return null; const st = (sh.before || []).find(q => q.key === key); if (!st || st.rx == null) return null;
  const e = PATH.get(key), m = (sh.made || []).find(q => q.key === key && q.pocket != null), ob = [st.rx, st.ry];
  const hit = TRAIL.hitOf(A.P, ob, e && e.pts, m ? A.P.pockets[m.pocket] : null); return hit ? { hit, hitT: TRAIL.movedAt(ob, e && e.pts) } : null;
}
// a ball found to have gone in after its shot ended (its spot is bare cloth now): the shot's line is corrected and said
function onLateMade(n) {
  const row = A.sess.shots.find(s => s.n === n.n), sh = A.tk.S.shots.find(s => s.n === n.n);
  if (sh) { guessPockets(sh); const m = sh.made.find(q => q.key === n.key || (n.num != null && q.num === n.num)); if (m && n.pocket == null && m.pocket != null) { n.pocket = m.pocket; n.seen = false; } }
  if (row && sh) { row.made = shotRow(sh).made; row.scratch = sh.scratch; if (row.notShot === 'move' && (row.made.length || row.scratch)) delete row.notShot; } // (something went in: it was a shot)
  dbg('late_made', n); renderDown(); drillLate(n.n, n); if (A.bu) buLate(n); coachLate(n);
  // (a drill or the exam says Made or Missed itself; in a table check the "shots" are the phone being moved: Nov 17 22:43
  // said balls went in five times)
  if (A.drill || A.bu || A.mode === 'tablecheck') return;
  if (A.toastWait && A.toastWait.n === n.n) return; // its shot's line has not been said yet: it says this ball too
  toast('Shot ' + n.n + ': ' + (n.num === 0 ? 'the cue ball went in too (scratch)' : 'the ' + (n.num == null ? 'ball' : n.num) + ' went in too') + (n.pocket != null ? ' (' + POCKETS[n.pocket] + (n.seen === false ? ', ⊘ not seen' : '') + ')' : ''));
}
// Each ball's own colour, read from the picture while it rests (sets differ: a pink 4, a teal 2, a black 9 with a yellow
// band), for its trail: the median of its coloured pixels, and whether it is mostly white, black or banded (white and a
// colour). Kept per ball and blended over time, so one bad look does not change it.
const BCOL = new Map();
function ballColours() {
  if (!A.fctx || !A.cloth) return;
  for (const b of A.tk.balls()) {
    if (b.state !== 'rest' || !b.sp || b.sp.px == null) continue;
    const r = Math.max(4, b.sp.r || 10), s = Math.ceil(r), x0 = Math.round(b.sp.px) - s, y0 = Math.round(b.sp.py) - s;
    if (x0 < 0 || y0 < 0 || x0 + 2 * s > A.W || y0 + 2 * s > A.H) continue;
    const d = A.fctx.getImageData(x0, y0, 2 * s, 2 * s).data, rs = [], gs = [], bs = []; let n = 0, wh = 0, bk = 0;
    for (let y = 0; y < 2 * s; y++) for (let x = 0; x < 2 * s; x++) {
      const dx = x - s, dy = y - s; if (dx * dx + dy * dy > 0.64 * r * r) continue;
      const o = (y * 2 * s + x) * 4, R = d[o], G = d[o + 1], B = d[o + 2], [h, sat, v] = rgb2hsv(R, G, B); n++;
      if (isCloth(h, sat, v, A.cloth)) continue;
      if (v < 0.22) { bk++; continue; } if (sat < 0.22 && v > 0.62) { wh++; continue; }
      rs.push(R); gs.push(G); bs.push(B);
    }
    if (n < 12) continue;
    const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; }, cs = rs.length / n;
    const now = { white: wh / n > 0.45 && cs < 0.15, black: bk / n > 0.35 && cs < 0.25, band: wh / n > 0.2 && cs > 0.15, rgb: cs > 0.08 ? [med(rs), med(gs), med(bs)] : null };
    const old = BCOL.get(b.key);
    if (old && old.rgb && now.rgb) now.rgb = old.rgb.map((v, i) => Math.round(0.7 * v + 0.3 * now.rgb[i])); else if (old && !now.rgb) now.rgb = old.rgb;
    BCOL.set(b.key, now);
  }
}
// Every picture goes into the phone's storage (all of them, from V3.1.0: Save debug splits the file when it is big); the
// copy in memory keeps the latest 400 shot pictures, for a phone where that storage is not there (the table-finding ones
// are always kept: Oct 29, the upright session's were thrown away first)
function setPic(name, data) { A.pics.set(name, data); trimPics(); STORE.put(DBG.t0, name, data); }
function trimPics() { const keys = [...A.pics.keys()].filter(k => k.startsWith('shot')).sort(); while (keys.length > 700) A.pics.delete(keys.shift()); } // (700: five pictures a shot from V3.8.10)
function jpeg(w) {
  const k = Math.min(1, w / Math.max(A.W, A.H)), c = document.createElement('canvas'); c.width = Math.round(A.W * k); c.height = Math.round(A.H * k);
  c.getContext('2d').drawImage(A.frame, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => b ? b.arrayBuffer().then(a => res(new Uint8Array(a))) : rej(new Error('jpeg')), 'image/jpeg', 0.7));
}

// ---------- steady: the outline follows the table when the phone sways ----------
// When the table is accepted, a small picture of each corner and side pocket is kept (the cloth's blue against the rails,
// at half size). A few times a second each one is looked for again within about 30 px; if they agree on a move, the
// outline (and with it every ball's table position) is moved to match. Always measured against the accepted outline, so
// small errors do not add up. A ball or a hand over a pocket only removes that one picture from the vote.
const STEADY = { ref: null, h: 20, S: 15, cv: document.createElement('canvas'), n: 0, last: null };
function feat(d, n, lum) { const o = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) o[i] = lum ? d[j] + d[j + 1] + d[j + 2] : d[j + 2] - d[j]; return o; } // blue minus red: cloth high, rails and pockets low; or brightness (a diamond: a white mark on the rail)
function steadyGrab() {
  const w = Math.round(A.W / 2), h = Math.round(A.H / 2), c = STEADY.cv; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(A.frame, 0, 0, w, h); return x;
}
function steadyPts() { const { L, Wd } = tableDims(A.ft); return [[0, 0], [L / 2, 0], [L, 0], [L, Wd], [L / 2, Wd], [0, Wd]].map(([x, y]) => A.cam.proj(x, y, 0)); }
function steadyRef() {
  try {
    const x = steadyGrab(), h = STEADY.h, ref = [];
    for (const [px, py] of steadyPts()) {
      const cx = Math.round(px / 2), cy = Math.round(py / 2); if (cx - h < 0 || cy - h < 0 || cx + h > STEADY.cv.width || cy + h > STEADY.cv.height) { ref.push(null); continue; }
      const f = feat(x.getImageData(cx - h, cy - h, 2 * h, 2 * h).data, 4 * h * h); let m = 0; for (const v of f) m += v; m /= f.length; let sd = 0; for (const v of f) sd += (v - m) ** 2; sd = Math.sqrt(sd / f.length);
      ref.push(sd > 8 ? { cx, cy, f, m, sd, h } : null); // a flat patch (no edge in it) cannot show a move
    }
    // and each diamond found (V3.8.4): a small patch of brightness round it, at half size
    for (const [px, py] of A.dia || []) {
      const hd = 7, cx = Math.round(px / 2), cy = Math.round(py / 2); if (cx - hd < 0 || cy - hd < 0 || cx + hd > STEADY.cv.width || cy + hd > STEADY.cv.height) continue;
      const f = feat(x.getImageData(cx - hd, cy - hd, 2 * hd, 2 * hd).data, 4 * hd * hd, true); let m = 0; for (const v of f) m += v; m /= f.length; let sd = 0; for (const v of f) sd += (v - m) ** 2; sd = Math.sqrt(sd / f.length);
      if (sd > 20) ref.push({ cx, cy, f, m, sd, h: hd, lum: true });
    }
    STEADY.ref = ref; STEADY.quad0 = A.quad.map(p => p.slice()); STEADY.n = 0; STEADY.last = null; STEADY.lost = false; STEADY.missT = 0;
    dbg('steady_ref', { patches: ref.filter(Boolean).length, diamonds: ref.filter(r => r && r.lum).length });
  } catch (e) { STEADY.ref = null; dbg('error', { m: 'steady ref ' + String(e).slice(0, 80) }); }
}
function ncc(f, m, sd, g, gw, ox, oy, h) {
  let s = 0, s2 = 0, sx = 0; const n = 4 * h * h;
  for (let y = 0; y < 2 * h; y++) { const row = (oy + y) * gw + ox; for (let x = 0; x < 2 * h; x++) { const v = g[row + x]; s += v; s2 += v * v; sx += v * f[y * 2 * h + x]; } }
  const gm = s / n, gsd = Math.sqrt(Math.max(1e-6, s2 / n - gm * gm)); return (sx / n - gm * m) / (gsd * sd);
}
function steady() {
  const R = STEADY.ref; if (!R || !A.cam) return;
  STEADY.n++; // every look, on the same picture the finder is about to see, so the balls and the outline move together
  const x = steadyGrab(), S = STEADY.S, found = [];
  R.forEach((r, i) => {
    if (!r) return; const h = r.h, gw = 2 * (h + S), x0 = r.cx - h - S, y0 = r.cy - h - S;
    if (x0 < 0 || y0 < 0 || x0 + gw > STEADY.cv.width || y0 + gw > STEADY.cv.height) return;
    const g = feat(x.getImageData(x0, y0, gw, gw).data, gw * gw, r.lum);
    let best = -2, bx = 0, by = 0;
    for (let dy = 0; dy <= 2 * S; dy += 2) for (let dx = 0; dx <= 2 * S; dx += 2) { const c = ncc(r.f, r.m, r.sd, g, gw, dx, dy, h); if (c > best) { best = c; bx = dx; by = dy; } }
    for (let dy = Math.max(0, by - 1); dy <= Math.min(2 * S, by + 1); dy++) for (let dx = Math.max(0, bx - 1); dx <= Math.min(2 * S, bx + 1); dx++) { const c = ncc(r.f, r.m, r.sd, g, gw, dx, dy, h); if (c > best) { best = c; bx = dx; by = dy; } }
    if (best >= 0.8) found.push({ i, x: r.cx * 2, y: r.cy * 2, dx: (bx - S) * 2, dy: (by - S) * 2, c: best });
  });
  // V4.2 (owner Dec 27 21:00: small moves followed, and "if it comes out of that area, say ... reset the camera"): the outline
  // already follows a sway of up to 30 px either way (Dec 27 20:52: 4 to 9 px, by itself). When for 4 s on end, with the
  // table still, fewer than 3 of the pockets and diamonds can be found near where they were, the phone has moved further
  // than that: the status says so. Only words: the outline and the tracking are left as they were. (A player in front
  // hides some of them, not the far rail as well.)
  const still = (!A.tk || A.tk.S.phase !== 'shot') && R.filter(Boolean).length >= 8, nowS = performance.now();
  if (found.length < 3 && still) { if (!STEADY.missT) STEADY.missT = nowS; if (!STEADY.lost && nowS - STEADY.missT > 4000) { STEADY.lost = true; dbg('steady_lost', { found: found.length, of: R.filter(Boolean).length }); } }
  else if (found.length >= 3) { STEADY.missT = 0; if (STEADY.lost) { STEADY.lost = false; dbg('steady_back', { found: found.length }); } }
  if (found.length < 3) return;
  // the move most of them agree on (median), then only the ones near it; a plain shift is what a sway on a tripod does
  const med = a => { const b = a.slice().sort((p, q) => p - q); return b[b.length >> 1]; };
  // (Nov 2, 18:04: the outline flipped 3 to 5 px from look to look while the shot pictures show the phone drifting only
  // 4 px in 20 minutes: patches half covered by the player still voted. Now a clear match, and 4 that agree within 2 px.)
  const mx = med(found.map(f => f.dx)), my = med(found.map(f => f.dy)), ok = found.filter(f => Math.hypot(f.dx - mx, f.dy - my) <= 2);
  if (ok.length < Math.min(4, R.filter(Boolean).length)) return;
  const dx = ok.reduce((a, f) => a + f.dx, 0) / ok.length, dy = ok.reduce((a, f) => a + f.dy, 0) / ok.length;
  const cur = A.quad[0], q0 = STEADY.quad0[0], moved = Math.hypot(q0[0] + dx - cur[0], q0[1] + dy - cur[1]);
  if (moved < 3) return; // no real change (the match is in 2 px steps; Nov 2 19:34, with the diamonds: x still flipped between
  // two readings 2.7 px apart, y held)
  A.quad = STEADY.quad0.map(p => [p[0] + dx, p[1] + dy]);
  A.cam = tableCam(A.quad, A.rot, A.W, A.H, A.edge || 0);
  if (A.tk) A.tk.setBags(pocketBags(A.cam, A.P, A.ballZ));
  A.box = [Math.max(0, A.box0[0] + dx), Math.max(0, A.box0[1] + dy), A.box0[2], A.box0[3]];
  STEADY.last = [r1(dx), r1(dy)]; dbgOnce('steady', 1000, { shift: STEADY.last, n: ok.length });
}
const dbgOnceT = {}; function dbgOnce(k, ms, d) { const t = Date.now(); if (dbgOnceT[k] && t - dbgOnceT[k] < ms) return; dbgOnceT[k] = t; dbg(k, d); }

// ---------- status ----------
function setStatus(t, sub) { const s = $('#status'); s.innerHTML = '<span>' + t + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '<div id="down"></div>'; renderDown(); }
function renderDown() { const d = $('#down'); if (!d || !A.tk) return; d.innerHTML = A.tk.S.gone.length ? A.tk.S.gone.map(n => '<span>' + (n === 0 ? 'cue' : n) + ' in</span>').join('') : ''; }
function rackCheck(tk, b) {
  if (!A.rackOver) return; const now = performance.now(), ok = tk.S.phase !== 'shot' && tk.S.phase !== 'hands' && b.some(x => x.num === 0) && b.some(x => x.num != null && x.num > 0);
  if (!ok) { A.rackStill = 0; return; } if (!A.rackStill) A.rackStill = now; if (now - A.rackStill > 3000) { A.rackOver = false; A.rackBreak = true; dbg('rack_ready', { balls: b.length }); }
}
function statusRun() {
  const tk = A.tk, b = tk.balls(); try { rackCheck(tk, b); } catch (e) { }
  const sure = b.filter(x => x.num != null && x.sure).length, uns = b.filter(x => x.num != null && !x.sure).length, none = b.filter(x => x.num == null).length, hid = b.filter(x => x.state === 'hidden').length;
  const ms = A.timing.length ? Math.round(A.timing.reduce((a, x) => a + x, 0) / A.timing.length) : 0;
  const head = tk.S.phase === 'shot' ? 'Shot ' + tk.S.shot.n + ' · rolling…' : tk.S.phase === 'hands' ? 'Hands on the table…' : b.length ? 'Ready · ' + b.length + ' ball' + (b.length === 1 ? '' : 's') : 'Put the balls on the table';
  const sub = [sure ? sure + ' named' : '', uns ? uns + ' unsure' : '', none ? none + ' not named yet' : '', hid ? hid + ' hidden' : '', ms ? ms + ' ms a look' + (DET.ep === 'webgpu' ? ' (graphics chip)' : ' (' + DET.threads() + ' core' + (DET.threads() > 1 ? 's' : '') + ')') : ''].filter(Boolean).join(' · ');
  if (STEADY.lost) { setStatus('The phone moved too far to follow', 'Set it back, or Menu, then Find the table again'); return; }
  // (V4.5, owner Dec 28: the tracking details are for the debug file, not the player, in Coach me)
  // (V4.7, owner Dec 28 00:57: the data he does not need is off the screen in every mode; it is all in the debug file)
  void sub; setStatus(A.rackOver ? 'Racking: the next shot counts once the table is still' : head, A.plan && A.plan.cur ? A.plan.cur.label : '');
}

// ---------- the watcher (V3.1.0): every camera frame, a small copy of the table and the space above it ----------
// The ball finder looks about 4 times a second; a stroke, or a ball dropping in a pocket, happens between looks. The
// watcher takes every frame the camera gives (about 30 a second) at 320 px across. For now it only measures, to see if
// the phone keeps up while the finder runs: how much of the table is not cloth (a hand, the cue, a ball) and how much
// changed since the frame before, logged once a second. It keeps the last 2 s of frames, so a short clip goes into the
// debug file around each shot (2 s before the shot was seen to start, 2 s after) and each hand move: the owner's real
// strokes, to build stroke detection from.
const WATCH = { on: false, cv: document.createElement('canvas'), ec: document.createElement('canvas'), w: 320, h: 0, box: null, mask: null, ring: [], prev: null,
  n: 0, ms: 0, nc: 0, ch: 0, t1: 0, clips: [], nClips: 0, enc: Promise.resolve() };
function watchStart() {
  if (WATCH.on || !A.quad || !A.cam) return;
  const W = WATCH, xs = A.quad.map(p => p[0]), ys = A.quad.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), bw = x1 - x0, bh = y1 - y0;
  // the table and what is beside and above it in the picture: the player and the cue
  const bx0 = Math.max(0, x0 - 0.08 * bw), bx1 = Math.min(A.W, x1 + 0.08 * bw), by0 = Math.max(0, y0 - 0.6 * bh), by1 = Math.min(A.H, y1 + 0.2 * bh);
  W.box = [Math.round(bx0), Math.round(by0), Math.max(16, Math.round(bx1 - bx0)), Math.max(16, Math.round(by1 - by0))];
  W.h = Math.max(16, Math.round(W.w * W.box[3] / W.box[2])); W.cv.width = W.ec.width = W.w; W.cv.height = W.ec.height = W.h;
  W.ctx = W.cv.getContext('2d', { willReadFrequently: true });
  // which of the sampled pixels (every other one) lie on the table, to count what is not cloth there
  const k = W.box[2] / W.w, q = A.quad, inQ = (x, y) => { let s0 = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (c !== 0) { if (s0 && Math.sign(c) !== s0) return false; s0 = Math.sign(c); } } return true; };
  W.mask = new Uint8Array((W.w * W.h) >> 1); W.nMask = 0;
  for (let i = 0, j = 0; i < W.w * W.h - 1; i += 2, j++) { const x = W.box[0] + ((i % W.w) + 0.5) * k, y = W.box[1] + (Math.floor(i / W.w) + 0.5) * k; if (inQ(x, y)) { W.mask[j] = 1; W.nMask++; } }
  W.prev = null; W.ring = []; W.n = W.ms = W.nc = W.ch = 0; W.t1 = performance.now(); W.on = true; folStart();
  dbg('watch_start', { box: W.box, size: [W.w, W.h], rvfc: !!vid.requestVideoFrameCallback });
  const next = () => { if (!W.on) return; if (vid.requestVideoFrameCallback) vid.requestVideoFrameCallback(frame); else requestAnimationFrame(frame); };
  const frame = () => { if (!A.live || A.phase !== 'run') { W.on = false; dbg('watch_stop', {}); return; } try { watchFrame(); } catch (e) { dbg('error', { m: 'watch ' + String(e && e.message || e).slice(0, 120) }); } next(); };
  next();
}
// ---------- the cue laid on the table (V4.3; V4.4 found in the full picture) ----------
// Owner, Dec 27 22:03: "if the cue is on the table and is steady, it should be at least drawn into the 2D view ... so I could
// see, okay, yes, I am seeing this in the same way that the coach is telling me". V4.3 looked in the watcher's small picture
// (320 px wide): on Dec 27 14:36 the table was 70 px tall there, a cue 1 to 3 px wide, and the two lines it found were the
// near cushion's edge. Now, twice a second while no shot runs: the table's box from the camera picture at 960 px wide; the
// pixels on the cloth at least 2 in from the cushions that are not cloth and not a ball; a vote over 120 directions for the
// line through most of them; a cue is an unbroken run of 18 in or more on that line, as thick as a cue (0.3 to 1.6 in, from
// the spread of the pixels across it), with little else not cloth beside it (an arm or a body is wide). Three finds in 1.2 s
// within 1.5 in and 3 degrees draw it in the top view at the height of a cue on the cloth; it goes 0.8 s after it is lost.
// Only drawn: it decides nothing.
const CUEL = { f: 0, hist: [], show: null, err: 0, cv: null, ctx: null, key: '', mask: null, t: 0, n: 0, ms: 0 };
function cueLieSetup() {
  const q = A.quad, xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.max(0, Math.min(...xs) - 4), x1 = Math.min(A.W, Math.max(...xs) + 4), y0 = Math.max(0, Math.min(...ys) - 4), y1 = Math.min(A.H, Math.max(...ys) + 4);
  const w = Math.min(960, Math.round(x1 - x0)), k = w / (x1 - x0), h = Math.max(16, Math.round((y1 - y0) * k)), key = [x0, y0, x1, y1].map(v => Math.round(v / 6)).join(',') + ',' + w;
  if (CUEL.key === key && CUEL.mask) return; CUEL.key = key; CUEL.box = [x0, y0, x1 - x0, y1 - y0]; CUEL.w = w; CUEL.h = h; CUEL.k = k;
  if (!CUEL.cv) CUEL.cv = document.createElement('canvas'); CUEL.cv.width = w; CUEL.cv.height = h; CUEL.ctx = CUEL.cv.getContext('2d', { willReadFrequently: true });
  // the cloth at least 2 in in from the cushions (every second pixel each way), and the size of an inch in this picture
  const P = A.P, m = new Uint8Array(w * h); let n = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const t = A.cam.unproj(x0 + (x + 0.5) / k, y0 + (y + 0.5) / k, 0.6); if (t[0] > 2 && t[0] < P.L - 2 && t[1] > 2 && t[1] < P.W - 2) { m[y * w + x] = 1; n++; } }
  CUEL.mask = m; CUEL.nMask = n;
  const c0 = A.cam.proj(P.L / 2, P.W / 2, 0.6), c1 = A.cam.proj(P.L / 2 + 1, P.W / 2, 0.6), c2 = A.cam.proj(P.L / 2, P.W / 2 + 1, 0.6);
  CUEL.pxIn = Math.max(1, k * (Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) + Math.hypot(c2[0] - c0[0], c2[1] - c0[1])) / 2);
  dbg('cue_lie_setup', { size: [w, h], pxIn: +CUEL.pxIn.toFixed(1), cloth: n });
}
function cueLie(t) {
  const tk = A.tk; if (!tk || !A.cam || !A.cloth || !A.quad || tk.S.phase === 'shot' || !vid.videoWidth) { CUEL.hist = []; return; }
  const t0 = performance.now(); cueLieSetup(); const { w, h, k, box, mask, pxIn } = CUEL, ctx = CUEL.ctx;
  ctx.drawImage(vid, box[0], box[1], box[2], box[3], 0, 0, w, h); const d = ctx.getImageData(0, 0, w, h).data;
  const bz = []; for (const b of tk.balls()) { const p = A.cam.proj(b.x, b.y, A.P.R); bz.push([(p[0] - box[0]) * k, (p[1] - box[1]) * k, A.cam.ballRad(b.x, b.y, A.P.R, A.P.R) * k * 1.25 + 3]); }
  const xs = [], ys = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x; if (!mask[i]) continue; const o = i * 4; if (clothOf(d[o], d[o + 1], d[o + 2])) continue; if (bz.some(b => (x - b[0]) ** 2 + (y - b[1]) ** 2 < b[2] * b[2])) continue; xs.push(x); ys.push(y); }
  const n = xs.length, keep = () => { CUEL.hist = CUEL.hist.filter(q => t - q.t < 1200); CUEL.ms += performance.now() - t0; CUEL.n++; };
  // (a cue 18 in long and 0.5 in wide is about 9 square in of pixels, sampled every second pixel each way)
  if (n < 2 * pxIn * pxIn || n > CUEL.nMask * 0.25) return keep();
  const NA = 120, RM = Math.ceil(Math.hypot(w, h)), acc = new Uint16Array(NA * (2 * RM + 1)), cs = [], sn = [];
  for (let a = 0; a < NA; a++) { cs.push(Math.cos(a * Math.PI / NA)); sn.push(Math.sin(a * Math.PI / NA)); }
  let bi = 0, bv = 0;
  for (let j = 0; j < n; j++) for (let a = 0; a < NA; a++) { const r = Math.round((xs[j] * cs[a] + ys[j] * sn[a]) / 2) * 2 + RM, q = a * (2 * RM + 1) + r; if (++acc[q] > bv) { bv = acc[q]; bi = q; } }
  const a = Math.floor(bi / (2 * RM + 1)), rho = bi % (2 * RM + 1) - RM, c = cs[a], s0 = sn[a], tol = Math.max(2, 0.8 * pxIn);
  // the pixels along the line, the longest unbroken run (gaps up to an inch and a half), and how thick it is
  const along = []; for (let j = 0; j < n; j++) { const dd = xs[j] * c + ys[j] * s0 - rho; if (Math.abs(dd) <= tol) along.push([-xs[j] * s0 + ys[j] * c, dd]); }
  along.sort((p, q) => p[0] - q[0]); let r0 = 0, best = [0, 0, 0, 0, 0];
  for (let j = 1; j <= along.length; j++) if (j === along.length || along[j][0] - along[j - 1][0] > 1.5 * pxIn) { const len = along[j - 1][0] - along[r0][0]; if (len > best[2]) best = [along[r0][0], along[j - 1][0], len, r0, j]; r0 = j; }
  if (best[2] < 18 * pxIn) return keep();
  const run = along.slice(best[3], best[4]), mid = run.map(q => q[1]).sort((p, q) => p - q)[run.length >> 1], spread = run.map(q => Math.abs(q[1] - mid)).sort((p, q) => p - q)[Math.floor(run.length * 0.9)], thick = 2 * spread / pxIn;
  let side = 0; for (let j = 0; j < n; j++) { const u = -xs[j] * s0 + ys[j] * c; if (u < best[0] || u > best[1]) continue; const dd = Math.abs(xs[j] * c + ys[j] * s0 - rho - mid); if (dd > tol + 0.5 * pxIn && dd <= tol + 3 * pxIn) side++; }
  // (V4.5: Dec 27 15:47 and 15:59, a low camera close behind the player, 7 px an inch: the cue was found 5 times, 19 to 32 in
  // long and 1.4 to 1.6 in thick with its shadow, and turned down each time for what was beside it. Now up to 2.2 in thick
  // and beside it up to one and a half times the line's own pixels; each one turned down keeps a small picture, up to 6)
  if (thick < 0.3 || thick > 2.2 || side > 1.5 * run.length) { dbgOnce('cue_lie_no', 4000, { len: +(best[2] / pxIn).toFixed(1), thick: +thick.toFixed(2), side, run: run.length });
    if ((CUEL.pics = (CUEL.pics || 0)) < 6 && performance.now() - (CUEL.picT || 0) > 8000) { CUEL.pics++; CUEL.picT = performance.now(); try { const k0 = CUEL.pics; CUEL.cv.toBlob(bl => { if (bl) bl.arrayBuffer().then(ab => setPic('cue-no-' + k0 + '.jpg', new Uint8Array(ab))); }, 'image/jpeg', 0.7); } catch (e) { } }
    return keep(); }
  const pt = u => [(rho + mid) * c - u * s0, (rho + mid) * s0 + u * c], toT = p => A.cam.unproj(box[0] + p[0] / k, box[1] + p[1] / k, 0.6);
  const e0 = toT(pt(best[0])), e1 = toT(pt(best[1])); if (![...e0, ...e1].every(Number.isFinite)) return keep();
  CUEL.hist.push({ t, a: e0, b: e1 }); keep();
  const H = CUEL.hist; if (H.length < 3) return;
  const md = q => [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], ang = q => Math.atan2(q.b[1] - q.a[1], q.b[0] - q.a[0]), m0 = md(H[H.length - 1]), a0 = ang(H[H.length - 1]);
  const dAng = q => { let x = Math.abs(ang(q) - a0) % Math.PI; return Math.min(x, Math.PI - x); };
  if (!H.every(q => Math.hypot(md(q)[0] - m0[0], md(q)[1] - m0[1]) < 1.5 && dAng(q) < 3 * Math.PI / 180)) return;
  if (!CUEL.show || performance.now() - CUEL.show.at > 3000) dbg('cue_lie', { a: e0.map(r1), b: e1.map(r1), len: +(best[2] / pxIn).toFixed(1), thick: +thick.toFixed(2), ms: Math.round(CUEL.ms / Math.max(1, CUEL.n)) });
  CUEL.show = { a: e0, b: e1, at: performance.now() };
}
const clothOf = (r, g, b) => { if (!A.cloth) return true; const [h, s] = rgb2hsv(r, g, b), d = Math.abs(((h - A.cloth.h) % 360 + 540) % 360 - 180); return s > 0.2 && d < 28; };
function watchFrame() {
  const W = WATCH, t0 = performance.now(); if (document.hidden || !vid.videoWidth) return;
  W.ctx.drawImage(vid, W.box[0], W.box[1], W.box[2], W.box[3], 0, 0, W.w, W.h);
  const img = W.ctx.getImageData(0, 0, W.w, W.h), d = img.data, n = W.w * W.h, cur = new Uint8Array(n >> 1), prev = W.prev;
  let nc = 0, ch = 0;
  for (let i = 0, j = 0; i < n - 1; i += 2, j++) {
    const o = i * 4, r = d[o], g = d[o + 1], b = d[o + 2], y = (r * 77 + g * 150 + b * 29) >> 8; cur[j] = y;
    if (prev && Math.abs(y - prev[j]) > 24) ch++;
    if (W.mask[j] && !clothOf(r, g, b)) nc++;
  }
  W.prev = cur;
  const t = Date.now() - DBG.t0, fr = { t, img, nc: W.nMask ? nc / W.nMask : 0, ch: ch / (n >> 1) };
  // in the stroke test every frame, 4 s back, and a close-up of the cue ball at the camera's full size (the end-on cue
  // toward the phone was a pixel or two wide in the table view); in play every other frame (15 a second), 2 s back, so a
  // session's debug file stays a size that uploads (about 0.5 MB a shot)
  W.fc = (W.fc || 0) + 1;
  if (A.strokeCheck || W.fc % 2 === 0) {
    if (A.strokeCheck) fr.cu = closeUp();
    W.ring.push(fr); const keep = A.strokeCheck ? 4100 : 2100; while (W.ring.length && t - W.ring[0].t > keep) W.ring.shift();
  }
  for (const c of W.clips) if (!c.done && t <= c.until && (A.strokeCheck || W.fc % 2 === 0)) c.frames.push(fr);
  for (const c of W.clips) if (!c.done && t > c.until) clipEnd(c);
  W.clips = W.clips.filter(c => !c.done);
  if (A.mode === 'coach' && A.view === 'top' && !coachQuiet() && performance.now() - CUEL.t > 500) { CUEL.t = performance.now(); try { cueLie(t); } catch (e) { if (!CUEL.err) { CUEL.err = 1; dbg('error', { m: 'cue lie ' + String(e && e.message || e).slice(0, 120) }); } } }
  try { strokeFrame(img, t); } catch (e) { if (!STK.err) { STK.err = 1; dbg('error', { m: 'stroke ' + String(e && e.message || e).slice(0, 120) }); } }
  try { folFrame(img, t0 / 1000); } catch (e) { if (!FOL.err) { FOL.err = 1; dbg('error', { m: 'follow ' + String(e && e.message || e).slice(0, 120) }); } }
  W.n++; W.ms += performance.now() - t0; W.nc += fr.nc; W.ch += fr.ch;
  const now = performance.now();
  if (now - W.t1 >= 1000) { const ms = A.timing.length ? A.timing.reduce((a, x) => a + x, 0) / A.timing.length : 0;
    dbg('watch', { fps: r1(W.n * 1000 / (now - W.t1)), ms: r1(W.ms / Math.max(1, W.n)), nc: r2(W.nc / Math.max(1, W.n)), ch: r2(W.ch / Math.max(1, W.n)), find: Math.round(ms), fol: r1(FOL.ms / Math.max(1, FOL.n)), folN: FOL.S ? FOL.S.balls.size : 0 });
    W.n = W.ms = W.nc = W.ch = 0; W.t1 = now; FOL.ms = FOL.n = 0; }
}
// ---------- following the balls between looks (V3.26, owner Dec 14; src/v3/follow.js) ----------
// Every watcher frame (20 to 30 a second), each ball the tracker has is found again in the small picture: at rest where it
// was, moving where its speed puts it. The tracker (the finder's looks, three a second) stays the authority on names and
// resting places: at each look a ball the follower lost, or one resting where the follower does not have it, is put back
// where the look found it, a new ball is added, a gone one dropped. A moving ball is left to the follower unless two looks
// running find it more than four radii away (the follower on something else). Its places, turned back into table inches,
// make each ball's path in the shot (trails, the debug file, the stroke read back after a coached shot), the first ball the
// cue ball hit, and the rings round moving balls between looks.
// Tried on the 56 shot clips of Nov 17 22:50 and Nov 22 22:27 (15 frames a second there, the clips keep every other frame):
// moving balls within 0.6 to 0.8 in of the finder's looks (median; 90% within 2.1 to 2.7 in), every shot's moving balls
// found but a few slow kisses at the clips' ends, and 8 of the 10 balls it saw move that the finder's looks did not were
// real: 7 into pockets that the app called late or the owner tapped in (Nov 17 shot 9).
const FOL = { S: null, mask: null, inner: null, k: 1, last: null, n: 0, ms: 0, err: 0, lastT: 0 };
function folStart() {
  const W = WATCH; FOL.k = W.w / W.box[2]; FOL.S = null; FOL.last = null;
  // the cloth in the small picture, pixel by pixel (an inch and a half spare round it, a ball at a cushion), and its middle
  // (4 in in from the cushions) for the cloth's colour
  const m = new Uint8Array(W.w * W.h), inner = new Uint8Array(W.w * W.h), L = A.P.L, Wd = A.P.W;
  for (let y = 0; y < W.h; y++) for (let x = 0; x < W.w; x++) { const q = A.cam.unproj(W.box[0] + (x + 0.5) / FOL.k, W.box[1] + (y + 0.5) / FOL.k, 0), i = y * W.w + x;
    if (q[0] > -1.5 && q[0] < L + 1.5 && q[1] > -1.5 && q[1] < Wd + 1.5) m[i] = 1; if (q[0] > 4 && q[0] < L - 4 && q[1] > 4 && q[1] < Wd - 4) inner[i] = 1; }
  FOL.mask = m; FOL.inner = inner;
}
const folBz = () => A.ballZ != null ? A.ballZ : BALL_Z0;
const folToSmall = (x, y) => { const W = WATCH, p = A.cam.proj(x, y, folBz()); return [(p[0] - W.box[0]) * FOL.k, (p[1] - W.box[1]) * FOL.k]; };
const folToTable = (u, v) => { const W = WATCH; return A.cam.unproj(W.box[0] + u / FOL.k, W.box[1] + v / FOL.k, folBz()); };
function folFrame(img, t) {
  if (!FOL.mask || !A.cam) return;
  // (every other frame while nothing moves, 15 a second as the owner's clips it was tried on: enough to catch the cue ball
  // struck; every frame once anything is moving. Half the work while the table is still, for the phone's battery and heat)
  FOL.fc = (FOL.fc || 0) + 1; if (FOL.S && FOL.fc % 2 && ![...FOL.S.balls.values()].some(b => b.moving && !b.lost)) return;
  const t0 = performance.now();
  if (!FOL.S) FOL.S = FOLLOW.create(FOLLOW.clothOf(img, FOL.inner));
  FOL.last = img; FOL.lastT = t; FOLLOW.frame(FOL.S, img, t, { mask: FOL.mask });
  FOL.n++; FOL.ms += performance.now() - t0;
}
// at each finder look: the tracker's balls into the follower (see above)
function folLook(t) {
  const S = FOL.S, tk = A.tk; if (!S || !tk || !A.cam) return; const keys = new Set();
  for (const b of tk.balls()) {
    if (b.state === 'hidden') { keys.add(b.key); continue; } keys.add(b.key);
    const p = folToSmall(b.x, b.y), q = folToSmall(b.x + A.P.R, b.y), r = Math.max(1.5, Math.hypot(q[0] - p[0], q[1] - p[1])), f = S.balls.get(b.key);
    if (!f) { if (b.state === 'rest' || b.state === 'still' || b.state == null) FOLLOW.add(S, b.key, b.num, p[0], p[1], r, t, FOL.last); continue; }
    f.num = b.num; f.r = r; const d = Math.hypot(f.x - p[0], f.y - p[1]);
    if (f.lost) { FOLLOW.anchor(S, b.key, b.num, p[0], p[1], t, FOL.last); f.t = FOL.lastT || t; f.dis = 0; continue; }
    if (!f.moving) { if (b.state !== 'moving' && d > 0.6 * r) FOLLOW.anchor(S, b.key, b.num, p[0], p[1], t, FOL.last); continue; }
    f.dis = d > 4 * r ? (f.dis || 0) + 1 : 0; if (f.dis >= 2) { FOLLOW.anchor(S, b.key, b.num, p[0], p[1], t, null); f.dis = 0; dbgOnce('fol_reset', 2000, { key: b.key, num: b.num }); }
  }
  for (const k of [...S.balls.keys()]) if (!keys.has(k)) S.balls.delete(k);
}
// a ball's followed places from t0 on, in table inches ({ t, x, y }), when the follower saw it set off then; else null
function folPath(key, t0) {
  const f = FOL.S && FOL.S.balls.get(key); if (!f || f.movedT == null || f.movedT < t0) return null;
  const from = f.movedT - 0.15, out = []; for (const q of f.hist) { if (q.t < from) continue; const p = folToTable(q.x, q.y); out.push({ t: q.t, x: p[0], y: p[1] }); }
  return out.length >= 3 ? out : null;
}
// the first ball the cue ball set moving in a shot (the follower's: the first to set off after the cue ball did)
function folFirst(sh) {
  const S = FOL.S; if (!S || !sh) return null; const cue = S.balls.get(sh.cueKey); if (!cue || cue.movedT == null || cue.movedT < sh.t0 - 1.2) return null; let best = null;
  for (const f of S.balls.values()) if (f !== cue && f.movedT != null && f.movedT >= cue.movedT - 0.02 && f.movedT <= sh.t0 + 6 && (!best || f.movedT < best.movedT)) best = f;
  return best ? { key: best.key, num: best.num, dt: r2(best.movedT - cue.movedT) } : null;
}
// what the follower saw in the shot, for the debug file: each ball that set off (when, from the shot's start; how many
// places; lost where, and the pocket there when within its mouth and 3 in)
function folSummary(sh) {
  const S = FOL.S; if (!S || !sh) return null; const out = [];
  for (const f of S.balls.values()) { if (f.movedT == null || f.movedT < sh.t0 - 1.2) continue; const h = f.hist.filter(q => q.t >= f.movedT - 0.15), e = h.length ? folToTable(h[h.length - 1].x, h[h.length - 1].y) : null;
    const pk = f.lost && e ? A.P.pockets.findIndex(k => Math.hypot(k.x - e[0], k.y - e[1]) < k.r + 3) : -1;
    out.push({ key: f.key, num: f.num, at: r2(f.movedT - sh.t0), n: h.length, end: e && e.map(r1), lost: !!f.lost, pocket: pk >= 0 ? pk : undefined }); }
  return { first: folFirst(sh), balls: out };
}

// ---------- drills (V3.6, see src/v3/drills.js) ----------
// diamonds as the phone sees the table (from the left end, from the near rail) to table inches
function viewXY(dx, dy) {
  const P = A.P, dia = P.L / 8, nearY = A.cam.proj(P.L / 2, 0, 0)[1] > A.cam.proj(P.L / 2, P.W, 0)[1] ? 0 : P.W, leftX = A.cam.proj(0, P.W / 2, 0)[0] < A.cam.proj(P.L, P.W / 2, 0)[0] ? 0 : P.L;
  return [leftX === 0 ? dx * dia : P.L - dx * dia, nearY === 0 ? dy * dia : P.W - dy * dia];
}
function drillMenu() { showCard(drillMenuHtml(false)); }
function drillMenuHtml(home) {
  // (V4.9: the drill book, by kind of skill; each heading opens its list)
  const btn = d => d.rounds ? '<div class="btn" style="cursor:default"><b>' + d.name + '</b><small>' + d.about + '</small><div class="row" style="margin-top:6px;flex-wrap:wrap;gap:6px">' + d.rounds.map((r, i) => '<button class="btn" data-drill="' + d.id + '" data-round="' + i + '" style="flex:1 1 30%;min-width:84px;padding:6px 4px;font-size:12px">' + DRILL.outWord(r) + '<br><small>' + d.roundWords[i] + '</small></button>').join('') + '</div></div>'
    : '<button class="btn" data-drill="' + d.id + '"><b>' + d.name + '</b><small>' + d.about + (d.src && d.src !== 'classic' ? ' <i>(' + d.src + ')</i>' : '') + '</small></button>';
  return ('<div><b>Drills</b><p>Each ball goes on its X: touch the X on the cloth with a wet finger, set the ball on the mark, wait for Ready, and shoot. Three shots at each step, then the next (runouts: two tries at each). Practice rules apply: move and pick up balls as you like.</p></div><div class="dlist">' +
    '<button class="btn" data-act="bu_menu"><b>BU Exam I: Fundamentals</b><small>Billiard University\'s eight fundamentals drills, laid out and scored by its rules (100 points). You can correct any shot the camera got wrong.</small></button>' +
    DRILL.CATS.map(([c, nm]) => { const ds = DRILL.LIST.filter(d => d.cat === c); return '<details class="dcat"><summary><b>' + nm + '</b> <small>' + ds.length + ' drills</small></summary>' + ds.map(btn).join('') + '</details>'; }).join('') +
    '</div><div class="row">' + (A.drill ? '<button class="btn" data-act="drill_stop">Stop the drill</button>' : '') + '<button class="btn" data-act="close">Close</button></div>');
}
function drillStart(id, round) {
  if (A.bu) buStop(true); if (A.stest) stStop();
  if (!A.tk || !A.cam) return; hideCard();
  Object.assign(A.tk.O, { practice: true, autoRack: false, rackNew: false }); A.mode = 'practice'; if (A.sess) A.sess.mode = 'practice'; $('#rackBtn').hidden = true;
  A.drill = { id, level: 0, n: 0, round: round || 0, from: A.tk.S.shots.length }; drillSetup(); dbg('drill_start', { id, round: round || undefined });
  toast(DRILL.byId(id).name + ': each ball on its X, wait for Ready, and shoot.', 5000);
}
function drillStop() { if (A.drill) dbg('drill_stop', { id: A.drill.id }); A.drill = null; $('#drillTag').hidden = true; hideCard(); }
function drillSetup() {
  const D = A.drill, dd = DRILL.byId(D.id); D.st = DRILL.setup(D.id, D.level, A.P, viewXY, D.round); const ts = (A.sess.drillTries || []).filter(t => t.id === D.id);
  const per = D.st.run ? DRILL.RUN_PER : DRILL.PER, what = D.st.run ? 'try ' : 'shot ';
  // (V4.9, owner Dec 28 04:16: in Coach me the coach takes over and he does not know what is next: no step count there)
  D.base = dd.name + (dd.rounds ? ' (' + dd.roundWords[D.round] + ')' : '') + ' · ' + D.st.word + ' · ' + what + ((D.n || 0) + 1) + ' of ' + per + (A.plan ? '' : ' · step ' + (D.level + 1) + ' of ' + dd.levels.length) + (ts.length ? (D.st.run ? ' · cleared ' : ' · made ') + ts.filter(t => t.made).length + ' of ' + ts.length : '');
  D.ready = false; D.since = null; $('#drillTag').hidden = false; drillTag();
}
// Ready to shoot (owner, Nov 3: moving a ball onto its ring was taken for a shot): both balls on their rings and still for
// 3 s, counted down at the bottom. Anything that moves before "Ready: shoot" is setting up, not a shot.
// (owner, Nov 3: in double time, 3, 2, 1 at half a second each, once both spots are green; and not while a hand is on a
// ball or anything moves)
const READY_S = 1.5;
function drillTag() {
  const D = A.drill; if (!D || !D.base) return; const left = D.since != null ? READY_S - (performance.now() - D.since) / 1000 : null;
  const setWord = D.st && D.st.free ? 'Spread or break the balls, cue ball anywhere' : D.st && D.st.gen && !D.st.C && D.st.run ? 'Set the balls on their X, cue ball anywhere' : 'Set the balls on their X';
  $('#drillTag').innerHTML = '<b>' + (D.inRun ? 'Keep going: ' + D.inRun.made + ' in' : D.ready ? 'Ready: shoot' : left != null ? 'Ready in ' + Math.max(1, Math.ceil(left * 3 / READY_S)) : setWord) + '</b><br>' + D.base;
}
// a hand at a ball while counting down: round each spot, 3.5 in out, something that is not cloth and not a ball
function handAtSpots(st) {
  const balls = A.tk.balls().filter(b => b.state !== 'hidden');
  for (const p of drillPts(st) || []) { if (!p) continue; let n = 0;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, x = p[0] + 3.5 * Math.cos(a), y = p[1] + 3.5 * Math.sin(a);
      const m = A.P.R + 3; // (the check looks at a ball's width round the point: kept off the cushions, which are not cloth)
      if (x < m || y < m || x > A.P.L - m || y > A.P.W - m || balls.some(b => Math.hypot(b.x - x, b.y - y) < 2.5)) continue;
      if (emptyAt(x, y) === false) n++; }
    if (n >= 2) { dbgOnce('drill_hand', 2000, { at: p.map(r1), n }); return true; } }
  return false;
}
function drillReadyLook() {
  const D = A.drill; if (!D || !D.st || A.phase !== 'run' || !A.tk) return;
  if (A.tk.S.phase === 'shot') { drillEarly(); return; } // (a shot running: it was ready or not as it started)
  // Ready holds until the shot (Nov 2, 19:34: a ball flickering at the other end of the table, and the shooter's hand and
  // cue over the balls at the address, dropped it, and real shots counted as setting up); only balls put down by hand
  // (the tracker's "hands") take it back
  if (D.ready) { if (A.tk.S.phase === 'hands') { D.ready = false; D.since = null; dbg('drill_unready', { why: 'hands' }); } drillTag(); return; }
  // (V4.9: a run keeps going from shot to shot once it has started; its balls are off their marks)
  if (D.inRun) { drillTag(); return; }
  const st = D.st, pts = drillPts(st), near = b => !pts || pts.some(p => p && Math.hypot(b.x - p[0], b.y - p[1]) < 10); // (only the drill's balls)
  const placed = st.gen ? (st.free ? A.tk.balls().some(b => b.state !== 'hidden' && b.num === 0) && A.tk.balls().some(b => b.state !== 'hidden' && b.num !== 0)
      : st.marks.every(m => drillTaken(m.p, m.cue)) && (st.C || A.tk.balls().some(b => b.state !== 'hidden' && b.num === 0 && !st.marks.some(m => Math.hypot(b.x - m.p[0], b.y - m.p[1]) < MARK_TOL))))
    : drillTaken(st.O, false) && drillTaken(st.C, true);
  const on = A.tk.S.phase === 'still' && !A.tk.balls().some(b => near(b) && (b.state === 'moving' || b.state === 'pending')) && placed && !(D.since != null && handAtSpots(st));
  if (!on) { D.since = null; D.ready = false; }
  else { if (D.since == null) D.since = performance.now(); if (!D.ready && performance.now() - D.since >= READY_S * 1000) { D.ready = true; dbg('drill_ready', { id: D.id, level: D.level }); } }
  drillTag();
}
// A ball resting on its target pocket's bag line (where a ball lying in that pocket shows up, cloth.js pocketBags) is in
// it (Nov 2 20:27, cut ladder shot 10: the 1 sat in the far right pocket's bowl, in view, scored a miss; the finder's 0.69
// for it was over the tracker's 0.6 for a ball in a pocket, which on all the recorded sessions cannot be raised without
// losing more than it gains. The drill knows the pocket, so it can look there.)
function onBag(pocket, x, y) { const b = (A.tk.O.bags || []).find(q => q.i === pocket); if (!b) return false; const dx = b.bx - b.ax, dy = b.by - b.ay, u = Math.max(0, Math.min(1, ((x - b.ax) * dx + (y - b.ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - b.ax - u * dx, y - b.ay - u * dy) <= 1.5; }
// A ball called in late on a drill shot (Nov 8 10:48: twice the object ball was called in just after the drill had set
// the shot aside as never touched, once after it was scored a miss): the shot is scored again
function drillLate(n, late) {
  const D = A.drill, st = A.drillStOf && A.drillStOf.get(n); let sh = A.tk && A.tk.S.shots.find(s => s.n === n); if (!D || !sh || !st) return;
  // a ball called in late whose last place was the drill's spot is the drill's ball, whatever the tracker called it (V3.22,
  // Nov 16 18:11 shot 32: a stale track sat on the spot and the late call went to another name; scored a miss)
  if (st.run) return; // (a runout's shot is scored 2.5 s after it ends, which covers a late call)
  if (late && late.at && st.O && Math.hypot(late.at[0] - st.O[0], late.at[1] - st.O[1]) < 3.5) { const ob = drillOb(sh, st); if (ob && !sh.made.some(m => m.key === ob.key)) sh = Object.assign({}, sh, { made: sh.made.concat([{ key: ob.key, num: ob.num, pocket: st.pocket, late: true }]) }); }
  const row = A.sess.shots.find(x => x.n === n), t = A.sess.drillTries.find(x => x.n === n);
  if (t) { if (t.made || DRILL.byId(st.id).kind === 'stop') return; const r = DRILL.score(st, sh, A.P); if (r.made) { Object.assign(t, { made: true, pocketed: true }); if (row) row.drill = t; dbg('drill_late', { n }); drillTag(); fx('ok'); toast('Shot ' + n + ': made after all'); } return; }
  if (row && row.untouched && D.st === st) { delete row.notShot; delete row.untouched; dbg('drill_late', { n, untouched: true }); drillScore(sh, st); }
}
// The drill's object ball in a shot: the ball resting nearest its spot when the shot started (within 8 in)
function drillOb(sh, st) { if (!st.O) return null; const at = b => [b.rx != null ? b.rx : b.x, b.ry != null ? b.ry : b.y]; return (sh.before || []).filter(b => b.num !== 0 && b.key !== sh.cueKey).map(b => ({ b, d: Math.hypot(at(b)[0] - st.O[0], at(b)[1] - st.O[1]) })).filter(x => x.d <= 8).sort((a, b) => a.d - b.d).map(x => x.b)[0] || null; }
// Scored as soon as the object ball is known (owner, Nov 3: the drill is about the object ball; he stops the cue ball and
// sets up the next one): called in, made; rolled and resting for 0.7 s away from the pockets, missed. The stop shot waits
// for the cue ball (that is what it tests); a ball never touched waits for the shot's end.
function drillEarly() {
  const D = A.drill, tk = A.tk, sh = tk.S.shot; if (!D || !D.st || !sh || !DRILL.early(D.st) || !A.drillReadyOf.get(sh.n) || D.early === sh.n) return;
  const st = D.st, ob = drillOb(sh, st); if (!ob) return;
  const tr = tk.S.tracks.find(x => x.key === ob.key), still = tr && tr.state === 'rest' && tr.restSince != null && tk.S.t - tr.restSince >= 0.7 && Math.hypot(tr.x - (ob.rx != null ? ob.rx : ob.x), tr.y - (ob.ry != null ? ob.ry : ob.y)) > 2;
  const bag = still && onBag(st.pocket, tr.x, tr.y), inn = sh.made.some(m => m.key === ob.key) || bag;
  const rested = still && !bag && !A.P.pockets.some(q => Math.hypot(q.x - tr.x, q.y - tr.y) < 6);
  if (!inn && !rested) return;
  D.early = sh.n; dbg('drill_early', { n: sh.n, made: inn, bag: bag || undefined });
  drillScore({ n: sh.n, cueKey: sh.cueKey, before: sh.before, made: sh.made.concat(bag ? [{ key: ob.key, num: ob.num, pocket: st.pocket, bag: true }] : []), scratch: false, after: [] }, st, true);
}
// the drill's marks (null: a drill with no marks, the whole table is its)
function drillPts(st) { return st.gen ? (st.free ? null : st.marks.map(m => m.p)) : [st.O, st.C].filter(Boolean); }
// a book drill's result in words
function drillWords(st, r) {
  if (r.made) return st.kind === 'safe' ? 'Good safety' : st.kind === 'kick' && !st.pot ? 'Good hit' : st.kind === 'z' ? 'On the spot' : 'Made';
  if (st.kind === 'z') return 'Missed the spot';
  if (st.contact && r.contact === false) return 'Hit the wrong ball first';
  if (st.kind === 'safe') return r.stopped === false ? 'The cue ball missed its spot' : r.objectOk === false ? 'The object ball missed its spot' : 'Not a safety';
  return r.pocketed && r.stopped === false ? 'In, but the cue ball missed its spot' : 'Missed';
}
// V4.9: one shot of a runout drill: it goes on while something of the drill's goes in; a miss, a scratch or (rotation) the
// wrong ball first ends the try. One try is one row in the drill's results: cleared or not, and how many went in.
function runScore(sh, st) {
  const D = A.drill; if (!D || D.st !== st) return; if (A.sess.drillTries.some(x => x.n === sh.n)) return;
  const q = DRILL.runStep(st, Object.assign({}, sh, { first: sh.firstNum }), D.inRun ? D.inRun.S : null);
  dbg('drill_run', { n: sh.n, made: q.S.made, of: q.S.total, over: q.over, foul: q.foul || undefined });
  if (!q.over) { D.inRun = { S: q.S, made: q.S.made }; fx('ok'); drillTag(); return; }
  D.inRun = null; const t = { id: D.id, level: D.level, value: st.value, made: q.cleared, run: q.S.made, of: q.S.total, n: sh.n }; A.sess.drillTries.push(t);
  const row = A.sess.shots.find(x => x.n === sh.n); if (row) row.drill = t;
  dbg('drill', t); try { famDrill(D.id, q.cleared); } catch (e) { } fx(q.cleared ? 'ok' : 'no');
  drillOn(q.cleared ? 'Cleared: all ' + q.S.made : q.S.made + ' in a row' + (q.foul ? ' (wrong ball first or a scratch)' : ''));
}
function drillScore(sh, st, early) {
  const D = A.drill; if (!D || D.st !== st) return; // (the drill was changed meanwhile)
  if (!early && A.sess.drillTries.some(x => x.n === sh.n)) return; // (scored already, as soon as the object ball was known)
  const r0 = A.sess.shots.find(x => x.n === sh.n); if (r0 && r0.notShot) { if (st.run && D.inRun && !D.inRun.S) D.inRun = null; return; } // (not a shot: setting up)
  if (st.run) return runScore(sh, st);
  const potKind = !st.gen || st.kind === 'pot' || st.pot;
  // the object ball never touched and nothing in: the cue ball moved by hand after Ready, not a try
  if (!early) { const ob = drillOb(sh, st), af = ob && (sh.after || []).find(b => b.key === ob.key);
    if (ob && af && !sh.made.length && Math.hypot(af.x - (ob.rx != null ? ob.rx : ob.x), af.y - (ob.ry != null ? ob.ry : ob.y)) < 1 && (potKind || st.kind !== 'z')) { if (potKind || !st.contact) { dbg('drill_untouched', { n: sh.n }); if (r0) { r0.notShot = 'setup'; r0.untouched = true; } return; } }
    // the object ball lost on its way to the pocket and not seen again: in (Nov 8 10:48, 20: the 8 dropped, lost an inch
    // from its spot, never called; the next ball was set on its spot before the cloth there was looked at)
    if (potKind && ob && (!af || af.state === 'hidden') && !sh.made.some(m => m.key === ob.key) && DRILL.byId(st.id).kind !== 'stop') { const p0 = [ob.rx != null ? ob.rx : ob.x, ob.ry != null ? ob.ry : ob.y];
      if (af && Math.hypot(af.x - p0[0], af.y - p0[1]) > 0.5) { const a1 = Math.atan2(af.y - p0[1], af.x - p0[0]), a2 = Math.atan2(st.Pk[1] - p0[1], st.Pk[0] - p0[0]);
        if (Math.abs(((a1 - a2) / Math.PI * 180 + 540) % 360 - 180) < 30) { sh = Object.assign({}, sh, { made: sh.made.concat([{ key: ob.key, num: ob.num, pocket: st.pocket, vanished: true }]) }); dbg('drill_vanished', { n: sh.n }); } } } }
  // (at the shot's end too: the object ball resting in its pocket's bowl, in view, is in)
  if (!early) { const ob = drillOb(sh, st), af = ob && (sh.after || []).find(b => b.key === ob.key); if (af && !sh.made.some(m => m.key === ob.key) && onBag(st.pocket, af.x, af.y)) { sh = Object.assign({}, sh, { made: sh.made.concat([{ key: ob.key, num: ob.num, pocket: st.pocket, bag: true }]) }); dbg('drill_bag', { n: sh.n }); } }
  const r = DRILL.score(st, sh, A.P);
  if (!r.scored) { if (st.kind === 'z') return; fx('unk'); toast('Not a drill shot: the object ball was not on its spot.'); return; }
  const t = Object.assign({ id: D.id, level: D.level, value: st.value, made: r.made, pocketed: r.pocketed, stopped: r.stopped, cut: r.cut, n: sh.n }, st.round != null ? { round: st.round, dist: st.dist } : {}); A.sess.drillTries.push(t);
  const row = A.sess.shots.find(x => x.n === sh.n); if (row) row.drill = t; // (scored early: the row gets it at the shot's end)
  // three at each step, in order, made or missed (owner, Nov 3: progressive kept him from getting on; it may come back
  // as a choice); after the last step the drill is done
  // (V3.22: the cut as the balls were really set, when it is off what the step asked)
  dbg('drill', t); try { famDrill(D.id, r.made); } catch (e) { } fx(r.made ? 'ok' : 'no'); const res = (st.gen ? drillWords(st, r) : r.made ? 'Made' : r.pocketed && r.stopped === false ? 'In, but the cue ball did not stop' : 'Missed') + (r.cut != null && DRILL.byId(D.id).kind !== 'bank' && DRILL.byId(D.id).kind !== 'stop' && Math.abs(r.cut - st.value) >= 3 ? ' (' + r.cut + '° as set)' : '');
  drillOn(res);
}
// after a scored try: the next shot, the next step, the next round (the cut ladder), or the end
function drillOn(res) {
  const D = A.drill; if (!D) return; const per = D.st && D.st.run ? DRILL.RUN_PER : DRILL.PER;
  D.n = (D.n || 0) + 1; if (D.n >= per) { D.n = 0; D.level++; }
  // (the cut ladder: after its last step, the next round, a diamond further out)
  const dd = DRILL.byId(D.id); if (dd.rounds && D.level >= dd.levels.length && D.round < dd.rounds.length - 1) {
    const ts = A.sess.drillTries.filter(x => x.id === D.id && x.round === D.round && x.n > (D.from || 0)); D.round++; D.level = 0; drillSetup();
    toast(res + ' · ' + DRILL.outWord(dd.rounds[D.round - 1]) + ' done: made ' + ts.filter(x => x.made).length + ' of ' + ts.length + ' · next: ' + D.st.word + ' (' + dd.roundWords[D.round] + ')', 6000); return; }
  // (in a Coach me plan the block runs on at the top step until the coach moves on)
  if (D.level >= DRILL.byId(D.id).levels.length && A.plan) { D.level = DRILL.byId(D.id).levels.length - 1; drillSetup(); toast(res + ' · again: ' + D.st.word, 4000); return; }
  if (D.level >= DRILL.byId(D.id).levels.length) { const ts = A.sess.drillTries.filter(x => x.id === D.id && x.n > (D.from || 0)); toast(res + ' · ' + DRILL.byId(D.id).name + ' done: made ' + ts.filter(x => x.made).length + ' of ' + ts.length + '.', 7000); drillStop(); return; }
  drillSetup(); toast(res + ' · next: ' + D.st.word + ' (' + (D.n + 1) + ' of ' + per + ')', 4000);
}
// the setup on the live view: rings where the balls go (green when a ball is on it), the cue ball's aim to where it
// meets the ball, the ball's line to the pocket (off the near cushion for the bank), the pocket ringed
// (V3.22: a ball counts as on its mark within 1.2 in, was 4: Nov 16 18:11 the balls sat 1-2.7 in off and Ready came anyway.
// V3.23, owner Nov 17: setting a ball within an inch takes longer than it should; on Nov 16 20:00 and 20:10 three made shots
// were not counted with a ball 2.0-2.4 in off. 2.5 in: the result gives the cut as really set when it is 3 degrees off.)
const MARK_TOL = 2.5;
function drillTaken(p, cue) { return A.tk.balls().some(b => b.state !== 'hidden' && Math.hypot(b.x - p[0], b.y - p[1]) < MARK_TOL && (cue ? b.num === 0 || b.num == null : b.num !== 0)); }
// the exam's marks: along the rail only, out to a diamond off it, for F2-F4 (BU.onMark)
function buBall(L, p, cue) { return A.tk.balls().filter(b => b.state !== 'hidden' && (cue ? b.num === 0 || b.num == null : b.num !== 0) && BU.onMark(L, p, [b.x, b.y], MARK_TOL)).sort((a, b) => Math.hypot(a.x - p[0], a.y - p[1]) - Math.hypot(b.x - p[0], b.y - p[1]))[0] || null; }
function buTaken(L, p, cue) { return !!buBall(L, p, cue); }
// where a ball goes: an X on the cloth, right under the ball's middle (V3.22, owner Nov 16: the player touches it with a
// wet finger and sets the ball on the mark; the old dashed outline was drawn at the ball's middle height and the rail lines
// crossed on the cloth, two different places on a slanted view, and balls were set 2 in off). Green once a ball is on it.
function drawX(c, S2, p, taken, label) {
  const R = A.P.R, a = 0.95 * R, seg = (x0, y0, x1, y1) => { const u = S2(A.cam.proj(x0, y0, 0)), v = S2(A.cam.proj(x1, y1, 0)); c.moveTo(u[0], u[1]); c.lineTo(v[0], v[1]); };
  c.save(); c.setLineDash([]); c.beginPath(); seg(p[0] - a, p[1] - a, p[0] + a, p[1] + a); seg(p[0] - a, p[1] + a, p[0] + a, p[1] - a);
  c.lineWidth = 3.4; c.strokeStyle = 'rgba(11,16,20,.5)'; c.stroke(); c.lineWidth = 1.7; c.strokeStyle = taken ? 'rgba(61,220,132,.95)' : 'rgba(244,241,232,.9)'; c.stroke();
  if (label) { const m = S2(A.cam.proj(p[0], p[1] - 2 * R, 0)); c.font = '500 9px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.fillStyle = 'rgba(244,241,232,.75)'; c.fillText(label, m[0], m[1] + 8); }
  c.restore();
}
function drillLine(c, S2, a, b) { const flat = (x, y) => S2(A.cam.proj(x, y, 0)), p = flat(a[0], a[1]), q = flat(b[0], b[1]); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); }
function drawDrill(c, S2) {
  // (owner, Nov 3: the marks as light as can be seen; where a ball goes shown by two faint lines in from the long rail and
  // the short rail, crossing at its spot; the spots and the ghost ball as dashed ball outlines, green once a ball is on)
  const D = A.drill; if (!D || !D.st || !A.cam) return; const st = D.st, P = A.P, flat = (x, y) => S2(A.cam.proj(x, y, 0));
  if (st.gen) return drawBook(c, S2, st);
  const seg = (a, b) => { const p = flat(a[0], a[1]), q = flat(b[0], b[1]); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); };
  const ring = (p, r, z) => { c.beginPath(); for (let i = 0; i <= 36; i++) { const a = i / 36 * Math.PI * 2, s = S2(A.cam.proj(p[0] + r * Math.cos(a), p[1] + r * Math.sin(a), z || 0)); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); } c.stroke(); };
  c.save(); c.lineWidth = 1;
  // the way: the cue ball to where it meets the object ball, and the object ball to the pocket (off the cushion for a bank)
  c.setLineDash([4, 6]); c.strokeStyle = 'rgba(244,241,232,.25)'; if (st.C) drillLine(c, S2, st.C, st.G);
  if (st.aimAt === st.Pk) drillLine(c, S2, st.O, st.Pk);
  else { const yc = st.aimAt[1] < 0 ? P.R : P.W - P.R, t = (yc - st.O[1]) / (st.aimAt[1] - st.O[1]), hit = [st.O[0] + t * (st.aimAt[0] - st.O[0]), yc]; drillLine(c, S2, st.O, hit); drillLine(c, S2, hit, st.Pk); }
  // the spots: an X each (the cue ball's labelled), the ghost ball a faint outline, the pocket ringed
  for (const [p, isCue] of [[st.O, false], [st.C, true]]) { if (p) drawX(c, S2, p, drillTaken(p, isCue), isCue ? 'cue' : null); }
  c.setLineDash([3, 3]); c.lineWidth = 1; c.strokeStyle = 'rgba(244,241,232,.25)'; ring(st.G, P.R, P.R); c.strokeStyle = 'rgba(255,184,77,.45)'; ring(st.Pk, P.pockets[st.pocket].r + 1);
  c.restore();
}

// V4.9: a book drill on the live view: every ball's X (labelled: the cue ball, the next ball, the ball in the way, the
// numbers of a rotation), the faint lines of the shot, the pocket ringed, and where the cue ball (green) or the object ball
// (orange) has to finish, drawn on the cloth. A runout once started, and a drill with no marks, show nothing.
function drawBook(c, S2, st) {
  const D = A.drill, P = A.P; if (D.inRun || st.free) return;
  const ring = (p, r, z) => { c.beginPath(); for (let i = 0; i <= 36; i++) { const a = i / 36 * Math.PI * 2, s = S2(A.cam.proj(p[0] + r * Math.cos(a), p[1] + r * Math.sin(a), z || 0)); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); } c.stroke(); };
  const box = b => { c.beginPath(); [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]].forEach((q, i) => { const s = S2(A.cam.proj(q[0], q[1], 0)); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); c.stroke(); };
  const zoneDraw = (z, col) => { if (!z || z.ob != null) return; c.setLineDash([5, 4]); c.lineWidth = 1.4; c.strokeStyle = col; if (z.box) box(z.box); else ring(z.c, z.r); };
  c.save(); c.lineWidth = 1; c.setLineDash([4, 6]); c.strokeStyle = 'rgba(244,241,232,.25)';
  const hitB = st.obs && st.obs[st.hit];
  if (st.C && st.G) drillLine(c, S2, st.C, st.G);
  if (hitB && st.O && hitB !== st.O) drillLine(c, S2, hitB, st.O); // (a combination or a carom: on to the target)
  if (st.O && st.Pk) { if (st.aimAt === st.Pk) drillLine(c, S2, st.O, st.Pk); else { const yx = Math.abs(st.aimAt[0] - st.Pk[0]) > 0.5 ? 'x' : 'y';
      if (yx === 'y') { const yc = st.aimAt[1] < 0 ? P.R : P.W - P.R, t = (yc - st.O[1]) / (st.aimAt[1] - st.O[1]), hit = [st.O[0] + t * (st.aimAt[0] - st.O[0]), yc]; drillLine(c, S2, st.O, hit); drillLine(c, S2, hit, st.Pk); }
      else { const xc = st.aimAt[0] < 0 ? P.R : P.L - P.R, t = (xc - st.O[0]) / (st.aimAt[0] - st.O[0]), hit = [xc, st.O[1] + t * (st.aimAt[1] - st.O[1])]; drillLine(c, S2, st.O, hit); drillLine(c, S2, hit, st.Pk); } } }
  for (const m of st.marks) drawX(c, S2, m.p, drillTaken(m.p, m.cue), m.lab);
  zoneDraw(st.zone, 'rgba(61,220,132,.7)'); zoneDraw(st.oz, 'rgba(255,184,77,.7)');
  c.setLineDash([3, 3]); c.lineWidth = 1; if (st.G) { c.strokeStyle = 'rgba(244,241,232,.25)'; ring(st.G, P.R, P.R); }
  if (st.Pk) { c.strokeStyle = 'rgba(255,184,77,.45)'; ring(st.Pk, P.pockets[st.pocket].r + 1); }
  c.restore();
}

// ---------- Table check (V3.24, owner Nov 17) ----------
// The owner's plan: set the phone where it should be, find the table and say OK; the app fine-tunes the outline on the rail
// diamonds (a fine grid of offsets and heights, then the corners nudged onto them) and shows how well it sits rail by rail and
// where the phone is; then the phone moves and turns and the table is found again from the next spot, as many as wanted.
// Each spot is kept on the phone and in the debug file. Optional at each spot: four balls frozen against the cushions at
// diamonds. Their distance from the cushion is exact whatever the camera thinks, so they show how far a ball reads from where
// it really is, across each cushion, and the height the finder's ball centres are best read at from there. With two or more
// spots: the diamond offset and height they agree on (the table's own: from then on every mode fits the outline with them)
// and the reading height the ball checks agree on (used from then on, see ballZ).
const TC_KEY = () => KEY + '.tchk.' + A.ft, DIA_KEY = () => KEY + '.dia.' + A.ft;
function tcHist() { try { return JSON.parse(localStorage.getItem(TC_KEY()) || '[]') || []; } catch (e) { return []; } }
function diaGet() { try { const v = JSON.parse(localStorage.getItem(DIA_KEY()) || 'null'); return v && v.n >= 2 && isFinite(v.D) && isFinite(v.z) ? v : null; } catch (e) { return null; } }
// the rails as the player sees the table (the phone behind the near rail): which side of the table coordinates each is
function railSide() {
  const P = A.P, nearY = A.cam.proj(P.L / 2, 0, 0)[1] > A.cam.proj(P.L / 2, P.W, 0)[1] ? 0 : P.W, leftX = A.cam.proj(0, P.W / 2, 0)[0] < A.cam.proj(P.L, P.W / 2, 0)[0] ? 0 : P.L;
  return { nearY, leftX, of: (sx, sy) => sy < 0 ? (nearY === 0 ? 'near' : 'far') : sy > P.W ? (nearY === 0 ? 'far' : 'near') : sx < 0 ? (leftX === 0 ? 'left end' : 'right end') : (leftX === 0 ? 'right end' : 'left end') };
}
const RAILS = ['far', 'near', 'left end', 'right end'];
// how the outline sits: each diamond seen against where the model puts it, in inches, by rail; how far the corners moved;
// where the phone is (behind the near rail, off its middle, above the cloth)
function tcReport() {
  const f = A.diaFit, P = A.P; if (!A.cam) return null; const rs = railSide(), C = A.cam.C;
  const phone = { back: r1(rs.nearY === 0 ? -C[1] : C[1] - P.W), side: r1(rs.leftX === 0 ? C[0] - P.L / 2 : P.L / 2 - C[0]), up: r1(C[2]) };
  if (!f || !f.d || !f.d.n) return { n: 0, rails: {}, phone, manual: !f };
  const d = f.d, { L, Wd } = tableDims(A.ft), spots = diamondSpots(L, Wd, d.D), per = {};
  for (const x of d.found) { const [sx, sy] = spots[x.si], k = A.cam.rad(sx, sy, d.z, 1) || 1, r = rs.of(sx, sy); (per[r] = per[r] || []).push(Math.hypot(x.px - x.ex, x.py - x.ey) / k); }
  const rails = {}; for (const r of RAILS) { const a = (per[r] || []).sort((p, q) => p - q); rails[r] = { n: a.length, med: a.length ? r2(a[a.length >> 1]) : null }; }
  return { n: d.n, D: d.D, z: d.z, rails, moved: r1(f.moved / (A.cam.rad(P.L / 2, P.W / 2, 0, 1) || 1)), phone, tab: f.tab, marks: d.found.map(x => [r1(x.px), r1(x.py), x.si]) };
}
const tcRail = r => r.n ? r.n + ' diamond' + (r.n > 1 ? 's' : '') + ', ' + (r.med < 0.3 ? 'within ' + r.med + ' in' : r.med + ' in off') : 'none seen';
function tcStart() { A.tchk = { spots: [], cur: null, balls: null }; }
// accepted at a spot: fine-tuned already (diamondFit), measured, shown
function tcAccepted() {
  if (!A.tchk) tcStart(); const T = A.tchk, rep = tcReport(), n = T.spots.length + 1, pic = 'check-' + String(n).padStart(2, '0') + '.jpg';
  T.cur = { n, rep, t: Date.now(), quad: A.quad.map(p => p.map(r1)), rot: A.rot, wh: [A.W, A.H], pic }; T.balls = null;
  jpeg(960).then(b => setPic(pic, b)).catch(() => { }); dbg('tchk_fit', { n, rep }); tcCard();
}
function tcCard() {
  const T = A.tchk, c = T.cur, rep = c.rep, ph = rep.phone, b = c.balls;
  const where = 'The phone is ' + Math.round(ph.back) + ' in behind the near rail, ' + Math.abs(Math.round(ph.side)) + ' in ' + (ph.side >= 0 ? 'right' : 'left') + ' of its middle, ' + Math.round(ph.up) + ' in above the cloth.';
  const fit = rep.n ? 'Fine-tuned on ' + rep.n + ' of 18 rail diamonds' + (rep.moved ? ' (the outline moved ' + rep.moved + ' in)' : '') + ':<br>' + RAILS.map(r => '&nbsp;· ' + r + ' rail: ' + tcRail(rep.rails[r] || { n: 0 })).join('<br>') : 'No rail diamonds were found to fine-tune on' + (rep.manual ? ' (set by hand)' : '') + '.';
  const balls = b ? '<br><br>The five balls say the phone is ' + b.side + '. How far each reads from its cushion:<br>' + b.map(x => '&nbsp;· the ' + x.num + ': ' + Math.abs(x.now).toFixed(1) + ' in ' + (x.now < 0 ? 'short of' : 'past') + ' it' + (Math.abs(x.along) >= 1 ? ' (set ' + Math.abs(x.along).toFixed(1) + ' in off its diamond, fine)' : '')).join('<br>') + '<br>From here balls read truest taken ' + b.hFit + ' in above the cloth (each then ' + b.map(x => Math.abs(x.atFit).toFixed(1)).join(' / ') + ' in); used from now on in this session.' : '';
  showCard('<div><b>Spot ' + c.n + '</b><p>' + fit + '<br><br>' + where + balls + '</p></div><div class="row">' +
    (b ? '' : '<button class="btn" data-act="tc_balls">Check with the 5 balls</button>') + '<button class="btn primary" data-act="tc_save">Save this spot</button><button class="btn" data-act="tc_again">Find again</button></div>');
}
// The five balls of the check (V3.24.3, owner Nov 17: "the balls don't ever move, it's just the camera"): set once, frozen
// against the cushions in line with diamonds, and left for every spot. Set from the owner's usual spot behind the near rail:
// the 1 and the 2 against the far rail at its 2nd and 6th diamonds from the left, the 3 against the near rail at its 3rd, the 4
// against the right end rail at its middle diamond, the 5 against the left end rail at its diamond nearest the far rail. Turned
// half round, the layout is a different one, so from any spot (either side, either end, upright or sideways) the app tells which
// way round it is from where the balls are and their numbers. Each ball's distance from its cushion is exact; along the rail it
// is where the owner set it, about at the diamond. "Capture the balls" reads them where they are (owner: "even if those balls
// aren't exactly where you think they should be").
const TC_BALLS = ['the 1 against the far rail, 2nd diamond from the left', 'the 2 against the far rail, 6th diamond from the left', 'the 3 against the near rail, 3rd diamond from the left', 'the 4 against the right end rail, middle diamond', 'the 5 against the left end rail, diamond nearest the far rail'];
function tcLayout(flip) {
  const P = A.P, R = P.R, d = P.L / 8, pts = [[2 * d, P.W - R, 1], [6 * d, P.W - R, 1], [3 * d, R, 1], [P.L - R, 2 * d, 0], [R, 3 * d, 0]];
  return pts.map(([x, y, ax], i) => ({ num: i + 1, w: TC_BALLS[i], ax, at: flip ? [P.L - x, P.W - y] : [x, y] }));
}
// which way round the layout is from the balls seen now (each found within 4 in of its cushion and 14 in of its diamond along
// it, its number counting 4 in. V3.24.4: on Nov 17 22:43 the 3 sat at the near rail's 2nd diamond at every spot, 9.5 in from
// the 3rd, and was missed from two of them at 10 in. A ball frozen on its cushion reads within an inch of it. Taken the
// other way round, that table leaves one ball unmatched and three a diamond off with the wrong numbers: about 45 against
// -10, still clearly told apart)
function tcMatch() {
  const bs = A.tk ? A.tk.balls().filter(b => b.state !== 'hidden') : [], cost = (b, g) => Math.hypot(b.x - g.at[0], b.y - g.at[1]) - (b.num === g.num ? 4 : 0); let best = null;
  const near = (b, g) => Math.abs(b[g.ax ? 'y' : 'x'] - g.at[g.ax]) < 4 && Math.abs(b[g.ax ? 'x' : 'y'] - g.at[1 - g.ax]) < 14;
  for (const flip of [false, true]) {
    const lay = tcLayout(flip), used = new Set(); let sc = 0;
    const pick = lay.map(g => { const c = bs.filter(b => !used.has(b.key) && near(b, g)).sort((a, b) => cost(a, g) - cost(b, g))[0]; if (c) { used.add(c.key); sc += cost(c, g); } else sc += 16; return c || null; });
    if (!best || sc < best.sc) best = { flip, lay, pick, sc, n: pick.filter(Boolean).length };
  }
  // (none seen yet: the way round that puts the near rail on the phone's side)
  if (!best.n && A.cam) { const flip = A.cam.C[1] > A.P.W / 2; best = { flip, lay: tcLayout(flip), pick: [null, null, null, null, null], sc: 60, n: 0 }; }
  return best;
}
// where the phone is, as the layout's sides
function tcSide(flip) { const P = A.P, C = A.cam.C, u = flip ? [P.L - C[0], P.W - C[1]] : [C[0], C[1]], out = [[-u[1], 'behind the near rail (the 3\'s), your usual side'], [u[1] - P.W, 'behind the far rail (the 1 and 2)'], [-u[0], 'at the left end (the 5\'s)'], [u[0] - P.L, 'at the right end (the 4\'s)']].sort((a, b) => b[0] - a[0]); return out[0][0] > 0 ? out[0][1] : 'over the table'; }
// (the list first, the first time; once most balls are seen, only the buttons in a corner so the table stays in view, with
// the numbered rings on it and the line at the bottom)
function tcBalls(list) {
  A.tchk.balls = { m: tcMatch() }; hideCard();
  if (list || (A.tchk.balls.m.n < 4 && !A.tchk.listed)) { A.tchk.listed = true;
    showCard('<div><b>The five balls</b><p>Set them once and leave them there for every spot: each touching its cushion, in line with its diamond. Said from your usual spot behind the near rail:<br>' + TC_BALLS.map(w => '&nbsp;· ' + w).join('<br>') + '</p></div><div class="row"><button class="btn primary" data-act="tc_rings">Show the rings</button><button class="btn" data-act="tc_nob">Not now</button></div>'); return; }
  $('#drillTag').hidden = false; $('#drillTag').innerHTML = '<b>The five balls on their numbered rings</b><br>then Capture the balls (they need not be exact)';
  showCard('<div class="row"><button class="btn primary" data-act="tc_capture">Capture the balls</button><button class="btn" data-act="tc_list">Where they go</button><button class="btn" data-act="tc_nob">Not now</button></div>', true);
}
// each look while the balls are being set: which way round, for the rings
function tcLook() { const T = A.tchk, B = T && T.balls; if (!B || A.phase !== 'run' || !A.tk) return; B.m = tcMatch(); }
function tcCapture() {
  const T = A.tchk, B = T && T.balls; if (!B || !A.cam) return; const m = tcMatch(); B.m = m;
  const miss = m.lay.filter((g, i) => !m.pick[i]); if (miss.length) { toast('Not seen yet: ' + miss.map(g => 'the ' + g.num).join(', ') + '. Check they are there and nothing is in the way, then Capture again.', 5000); return; }
  const bz = A.ballZ != null ? A.ballZ : BALL_Z0, pick = m.pick, lay = m.lay, img = pick.map(b => A.cam.proj(b.x, b.y, bz)), perp = (i, h) => A.cam.unproj(img[i][0], img[i][1], h)[lay[i].ax] - lay[i].at[lay[i].ax];
  // (signed: toward the table's middle is short of the cushion)
  const sgn = i => (lay[i].at[lay[i].ax] < (lay[i].ax ? A.P.W : A.P.L) / 2 ? -1 : 1);
  let best = null; for (let h = -1; h <= 1.5001; h += 0.05) { let s = 0; for (let i = 0; i < lay.length; i++) s += perp(i, h) ** 2; if (!best || s < best.s) best = { h, s }; }
  const res = lay.map((g, i) => ({ num: g.num, w: g.w, ax: g.ax, at: g.at.map(r1), read: [r1(pick[i].x), r1(pick[i].y)], readNum: pick[i].num, now: r2(sgn(i) * perp(i, bz)), atFit: r2(sgn(i) * perp(i, best.h)), along: r1(A.cam.unproj(img[i][0], img[i][1], best.h)[1 - g.ax] - g.at[1 - g.ax]), img: img[i].map(r2) }));
  res.zDia = A.diaFit && A.diaFit.d && A.diaFit.d.n >= 8 ? A.diaFit.d.z : DIA_Z0; res.flip = m.flip; res.side = tcSide(m.flip);
  // (V3.24.4: the outline as it is at the capture, which the steady check may have moved since the spot was taken, and the
  // inset it was read with, so the checks can be put together exactly; Nov 17 22:43's had to be worked back from the steady
  // check's log. And what this spot alone says of the height and the inset together)
  res.cq = A.quad.map(p => p.map(r2)); res.edge = A.edge || 0; res.shift = STEADY.last || null;
  const one = bcFit([{ cq: res.cq, rot: A.rot, wh: [A.W, A.H], lens: LENS, res }]); if (one) res.fitHE = { h16: one.h16, e: one.e, rms: one.rms };
  // (what the balls say is used at once for the rest of the session: the phone stays where it was checked)
  res.hFit = r2(best.h); T.cur.balls = res; T.balls = null; $('#drillTag').hidden = true; A.ballZ = res.hFit; if (A.tk) A.tk.setBags(pocketBags(A.cam, A.P, A.ballZ));
  dbg('tchk_balls', { n: T.cur.n, res, hFit: res.hFit, bz, flip: m.flip, side: res.side, cq: res.cq, edge: res.edge, shift: res.shift, fitHE: res.fitHE }); tcCard();
}
// The reading height and the inset together, from ball checks (V3.24.4): each check's camera rebuilt from its outline at the
// capture with each inset, each ball's distance from its cushion read at each height (the height turned to the diamonds at
// 1.6), and the pair that leaves the least. recs: [{ cq, rot, wh, lens, res: [{ img, at, ax }], zDia }]. A ball's height
// moves it along the line to the phone and the inset moves it out from the middle, so views from different sides tell them
// apart; one spot alone can leave them trading off (Nov 17 22:43's spot 4).
function bcFit(recs) {
  const { L, Wd } = tableDims(A.ft), P = A.P, es = [], hs = []; for (let e = -0.5; e <= 1.5001; e += 0.05) es.push(r2(e)); for (let h = -0.5; h <= 1.6001; h += 0.05) hs.push(r2(h));
  const rs = recs.filter(r => r && r.cq && r.res && r.res.length); if (!rs.length) return null;
  const sse = hs.map(() => es.map(() => 0)); let n = 0;
  for (const r of rs) {
    const zd = (r.zDia != null ? r.zDia : r.res.zDia != null ? r.res.zDia : DIA_Z0) - DIA_Z0, f = (r.lens || LENS) * Math.max(r.wh[0], r.wh[1]), pp = [r.wh[0] / 2, r.wh[1] / 2];
    es.forEach((e, j) => {
      const cam = makeCam(tableCornersFor(r.rot, L + 2 * e, Wd + 2 * e).map(([x, y]) => [x - e, y - e]), r.cq, r.wh[0], r.wh[1], f, pp); if (!cam.ok) { hs.forEach((h, i) => sse[i][j] += 1e3); return; }
      hs.forEach((h, i) => { for (const b of r.res) { const ax = b.ax != null ? b.ax : b.num <= 3 ? 1 : 0, u = cam.unproj(b.img[0], b.img[1], h + zd); sse[i][j] += (u[ax] - b.at[ax]) ** 2; } });
    });
    n += r.res.length;
  }
  let best = null; hs.forEach((h, i) => es.forEach((e, j) => { if (!best || sse[i][j] < best.s) best = { h16: h, e, s: sse[i][j] }; }));
  return { h16: best.h16, e: best.e, rms: r2(Math.sqrt(best.s / n)), n: rs.length };
}
function tcSave() {
  const T = A.tchk, c = T.cur; if (!c) return;
  const b = c.balls, rec = { t: c.t, v: VERSION, n: c.n, ft: A.ft, quad: c.quad, rot: c.rot, wh: c.wh, lens: LENS, rep: c.rep, balls: b ? { res: b, hFit: b.hFit, zDia: b.zDia, cq: b.cq, edge: b.edge, shift: b.shift, fitHE: b.fitHE } : null, pic: c.pic };
  T.spots.push(rec); const h = tcHist(); h.push(rec); try { localStorage.setItem(TC_KEY(), JSON.stringify(h.slice(-30))); } catch (e) { }
  dbg('tchk_spot', rec); T.cur = null;
  const all = tcHist(), withDia = all.filter(r => r.rep && r.rep.n >= 8).length;
  showCard('<div><b>Spot ' + rec.n + ' saved</b><p>' + all.length + ' spot' + (all.length > 1 ? 's' : '') + ' kept for the ' + A.ft + ' ft table. Move or turn the phone, then Next spot.' + (withDia >= 2 ? ' Or put the spots together: the table\'s own diamond offset and height, and the reading height, from all of them.' : '') + '</p></div><div class="row"><button class="btn primary" data-act="tc_next">Next spot</button>' + (withDia >= 2 ? '<button class="btn" data-act="tc_combine">Put the spots together</button>' : '') + '<button class="btn" data-act="tc_done">Done</button></div>');
}
function tcNext() { const n = (A.tchk ? A.tchk.spots.length : 0) + 1; A.tchk.cur = null; A.tchk.balls = null; $('#drillTag').hidden = true; refind('Spot ' + n + ': set the phone, then the table is looked for'); }
// all the spots kept for this table size: for each diamond offset and height, every spot's corners nudged onto its own
// diamonds with them, and the inches left over added up; the pair that leaves the least is the table's (a wrong pair can be
// hidden by moving the corners at one spot, not at all of them at once). Coarse, then fine; a step at a time so the screen
// keeps going.
async function tcCombine() {
  const recs = tcHist().filter(r => r.rep && r.rep.n >= 8 && r.rep.marks && r.quad && r.wh); if (recs.length < 2) return;
  const { L, Wd } = tableDims(A.ft), err = (r, D, z) => {
    const img = { width: r.wh[0], height: r.wh[1] }, pp = [r.wh[0] / 2, r.wh[1] / 2], found = r.rep.marks.map(m => ({ px: m[0], py: m[1], si: m[2] }));
    const q = refineWithDiamonds(img, r.quad, r.rot, A.ft, r.lens || LENS, { D, z, found }, pp) || r.quad, cam = makeCam(tableCornersFor(r.rot, L, Wd), q, r.wh[0], r.wh[1], (r.lens || LENS) * Math.max(r.wh[0], r.wh[1]), pp), spots = diamondSpots(L, Wd, D);
    if (!cam.ok) return 9; let s = 0; for (const f of found) { const [sx, sy] = spots[f.si], p = cam.proj(sx, sy, z); s += (Math.hypot(p[0] - f.px, p[1] - f.py) / (cam.rad(sx, sy, z, 1) || 1)) ** 2; } return Math.sqrt(s / found.length);
  };
  // (the height on the coarse grid only: see diamondFit)
  const tryAll = async (Ds, zs) => { let best = null, k = 0; for (const D of Ds) for (const z of zs) { const e = recs.map(r => err(r, D, z)), m = e.reduce((a, b) => a + b, 0) / e.length; if (!best || m < best.m) best = { D, z, m, e }; if (++k % 4 === 0) { setStatus('Putting ' + recs.length + ' spots together…'); await sleep(0); } } return best; };
  showCard('<div><b>Putting the spots together</b><p>Working through ' + recs.length + ' spots…</p></div>');
  const c1 = await tryAll([1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5], [0, 0.8, 1.6]);
  const c2 = await tryAll([-0.5, -0.25, 0, 0.25, 0.5].map(v => c1.D + v).filter(v => v >= 1), [c1.z]);
  const own = recs.map(r => r.rep.D + '/' + r.rep.z).join(', ');
  const out = { D: c2.D, z: r2(c2.z), n: recs.length, rms: r2(c2.m), each: c2.e.map(r2), t: Date.now() }; try { localStorage.setItem(DIA_KEY(), JSON.stringify(out)); } catch (e) { }
  // the ball checks (from V3.24.4, which keep the outline at the capture): the height and the inset together
  const bcs = tcHist().filter(r => r.balls && r.balls.cq && r.balls.res).map(r => ({ cq: r.balls.cq, rot: r.rot, wh: r.wh, lens: r.lens, res: r.balls.res, zDia: r.balls.zDia }));
  let hz = null; if (bcs.length >= 2) { await sleep(0); const f = bcFit(bcs); if (f) { hz = { h16: f.h16, e: f.e, rms: f.rms, n: f.n, t: Date.now(), each: bcs.map(r => { const g = bcFit([r]); return g ? [g.h16, g.e] : null; }) }; try { localStorage.setItem(BZ_KEY, JSON.stringify(hz)); } catch (e) { } A.ballZ = ballZ(); } }
  dbg('tchk_combine', { dia: out, own, ballz: hz });
  showCard('<div><b>' + recs.length + ' spots put together</b><p>The rail diamonds sit ' + out.D + ' in out from the outline on this table (each spot alone said ' + own + ', offset/height). With that, each spot\'s outline sits within ' + out.each.join(', ') + ' in of its diamonds. From now on the outline is fitted with it.' +
    (hz ? '<br><br>The ' + hz.n + ' ball checks together: the cushions ' + hz.e + ' in inside the outline found, and ball centres read ' + hz.h16 + ' in above the cloth (each ball then ' + hz.rms + ' in from where it is, typically); used from now on.' : bcs.length === 1 ? '<br><br>One ball check so far: a second from another spot sets the reading height and the cushions.' : '') + '</p></div><div class="row"><button class="btn primary" data-act="tc_next">Next spot</button><button class="btn" data-act="tc_done">Done</button></div>');
  setStatus('Table check');
}
function tcDone() {
  const all = tcHist(), dia = diaGet(), bz = bzGet();
  const rows = all.slice(-8).map(r => 'Spot ' + r.n + ' (' + new Date(r.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '): ' + (r.rep.n ? r.rep.n + ' diamonds, rails ' + RAILS.map(k => r.rep.rails[k] && r.rep.rails[k].med != null ? r.rep.rails[k].med : '-').join(' / ') + ' in' : 'no diamonds') + '; phone ' + Math.round(r.rep.phone.back) + ' in back, ' + Math.round(r.rep.phone.up) + ' in up' + (r.balls ? '; balls ' + r.balls.res.map(x => Math.abs(x.now).toFixed(1)).join(' / ') + ' in' : ''));
  showCard('<div><b>Table check</b><p>' + (rows.join('<br>') || 'No spots saved.') + '<br><br>' + (dia ? 'Diamonds: ' + dia.D + ' in out, ' + dia.z + ' in up (from ' + dia.n + ' spots).' : 'Diamonds: not put together yet (needs 2 spots).') + ' Reading height: ' + r2(A.ballZ != null ? A.ballZ : BALL_Z0) + ' in; cushions ' + (A.edge != null ? A.edge : edgeIn()) + ' in inside the outline found' + (bz ? ' (from ' + bz.n + ' ball checks)' : ' (from the Nov 17 ball checks)') + '.<br>Rails in the list: far / near / left end / right end.</p></div><div class="row"><button class="btn" data-act="tc_next">Next spot</button><button class="btn primary" data-act="home">Home</button></div>');
}
// on the live view: the outline at the cushion noses, each rail diamond where the model puts it (ring) and where it was seen
// (dot, joined), green within 0.3 in, yellow within 0.7, red past; the four balls' rings
function drawTC(c, S2) {
  if (A.mode !== 'tablecheck' || !A.tchk || !A.cam) return; const T = A.tchk, f = A.diaFit, P = A.P, { L, Wd } = tableDims(A.ft);
  c.save(); c.lineWidth = 1.2; c.strokeStyle = 'rgba(89,214,232,.8)'; c.beginPath(); [[0, 0], [L, 0], [L, Wd], [0, Wd], [0, 0]].forEach(([x, y], i) => { const p = S2(A.cam.proj(x, y, 1.4)); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.stroke();
  if ((T.cur || T.balls) && f && f.d && f.d.n) { const spots = diamondSpots(L, Wd, f.d.D);
    for (const x of f.d.found) { const [sx, sy] = spots[x.si], e = Math.hypot(x.px - x.ex, x.py - x.ey) / (A.cam.rad(sx, sy, f.d.z, 1) || 1), col = e < 0.3 ? '#3ddc84' : e < 0.7 ? '#ffb84d' : '#ff5a5a', a = S2([x.ex, x.ey]), b = S2([x.px, x.py]);
      c.strokeStyle = col; c.fillStyle = col; c.beginPath(); c.arc(a[0], a[1], 5, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.beginPath(); c.arc(b[0], b[1], 2, 0, Math.PI * 2); c.fill(); } }
  if (T.balls && T.balls.m) T.balls.m.lay.forEach((g, i) => { const got = T.balls.m.pick[i]; c.fillStyle = got ? 'rgba(61,220,132,.95)' : 'rgba(244,241,232,.9)'; const lp = S2(A.cam.proj(g.at[0], g.at[1], 2.6 * P.R)); c.font = '700 13px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.fillText(String(g.num), lp[0], lp[1]); });
  if (T.balls && T.balls.m) for (const g of T.balls.m.lay) { c.strokeStyle = 'rgba(244,241,232,.9)'; c.setLineDash([3, 3]); c.beginPath(); for (let i = 0; i <= 36; i++) { const a = i / 36 * Math.PI * 2, s2 = S2(A.cam.proj(g.at[0] + P.R * Math.cos(a), g.at[1] + P.R * Math.sin(a), P.R)); i ? c.lineTo(s2[0], s2[1]) : c.moveTo(s2[0], s2[1]); } c.stroke(); c.setLineDash([]); }
  c.restore();
}

// ---------- BU Exam I (V3.22, owner Nov 16; the rules and layouts in src/v3/bu.js) ----------
// Billiard University's eight fundamentals drills, one after another (or one on its own), each shot judged by the drill's
// rule from what the camera saw: the object ball in its pocket, where the cue ball stopped, the end rail touched, the rail
// ball hit. The balls go on X marks; with the cue ball in hand only the object ball needs its mark. Two and a half seconds
// after the balls stop (so a ball called in late counts) the result is said, with the next position; the line at the bottom
// keeps "Change last" for a shot the camera got wrong (owner: an option to take back a shot), which flips it and replays the
// drill from there. At the end, the score sheet and the Exam II level, kept on the phone.
const BU_KEY = KEY + '.bu';
function buHist() { try { return JSON.parse(localStorage.getItem(BU_KEY) || '[]') || []; } catch (e) { return []; } }
function buMenu() { showCard(buMenuHtml(false)); }
function buMenuHtml(home) {
  const h = buHist(), best = {}; for (const e of h) for (const id in (e.scores || {})) best[id] = Math.max(best[id] || 0, e.scores[id]);
  const last = h.filter(e => e.total != null).slice(-1)[0];
  return ('<div><b>BU Exam I: Fundamentals</b><p>Eight drills, 100 points, scored by Billiard University\'s rules. Each ball goes on its X (with the cue ball in hand, put it anywhere). After each shot the result shows at the bottom: tap "Change last" if the camera got it wrong.' + (last ? ' Last full exam: ' + last.total + ' of 100.' : '') + '</p></div><div class="dlist">' +
    '<button class="btn" data-bu="all"><b>The whole exam, F1 to F8</b><small>About 100 shots; the score sheet and your Exam II level at the end.</small></button>' +
    BU.DRILLS.map(d => '<button class="btn" data-bu="' + d.id + '"><b>' + d.id + ' ' + d.name + (best[d.id] != null ? ' · best ' + best[d.id] : '') + '</b><small>' + d.about + '</small></button>').join('') +
    '</div><div class="row"><button class="btn" data-act="close">Close</button></div>');
}
function buStart(which) {
  if (A.drill) drillStop(); if (A.stest) stStop();
  // practice rules, as a drill (Nov 16 20:10: started from Play, the rack was called complete during F6 and the tracks
  // dropped; 20:00, from the Coaching test, plans ran and the spin test was started over the exam)
  if (A.tk) Object.assign(A.tk.O, { practice: true, autoRack: false, rackNew: false }); A.mode = 'practice'; if (A.sess) A.sess.mode = 'practice'; $('#rackBtn').hidden = true;
  const list = which === 'all' ? BU.DRILLS.map(d => d.id) : [which];
  A.bu = { list, i: 0, res: {}, log: [], scores: {}, t0: Date.now() }; A.buReadyOf = new Map(); for (const id of list) A.bu.res[id] = [];
  hideCard(); dbg('bu_start', { list }); buSetup();
  toast('BU Exam I' + (list.length === 1 ? ' ' + which + ' ' + BU.byId(which).name : '') + ': each ball on its X, wait for Ready, and shoot.', 5000);
}
function buStop(quiet) { if (A.bu) dbg('bu_stop', { res: A.bu.res }); A.bu = null; $('#drillTag').hidden = true; if (!quiet) hideCard(); }
function buSetup() {
  const B = A.bu; if (!B) return;
  B.i = 0; while (B.i < B.list.length && BU.state(B.list[B.i], B.res[B.list[B.i]]).done) B.i++;
  for (const id of B.list) B.scores[id] = BU.state(id, B.res[id]).score;
  if (B.i >= B.list.length) { buFinish(); return; }
  const id = B.list[B.i], st = BU.state(id, B.res[id]); B.id = id; B.stt = st; B.lay = BU.layout(id, st, A.P, viewXY); B.finished = false;
  B.ready = false; B.since = null; $('#drillTag').hidden = false; buTag();
}
function buTag() {
  const B = A.bu; if (!B || !B.lay || B.finished) return; const d = BU.byId(B.id), st = B.stt, left = B.since != null ? READY_S - (performance.now() - B.since) / 1000 : null;
  const L = B.log[B.log.length - 1], fix = L ? '<br><button class="btn" data-bu-fix="1" style="pointer-events:auto;padding:3px 10px;font-size:12px;margin-top:4px">Change last (' + L.id + ' shot ' + (L.k + 1) + ': ' + (L.ok ? 'made' : 'missed') + ')</button>' : '';
  $('#drillTag').innerHTML = '<b>' + (B.ready ? 'Ready: shoot' : left != null ? 'Ready in ' + Math.max(1, Math.ceil(left * 3 / READY_S)) : B.lay.inHand ? 'Ball on its X, cue ball in hand' : 'Set the balls on their X') + '</b><br>BU ' + B.id + ' ' + d.name + ' · ' + B.lay.word + (st.kind === 'prog' ? ' · shot ' + (st.shot + 1) + ' of ' + d.shots : '') + ' · score ' + st.score + fix;
}
$('#drillTag').addEventListener('click', e => { if (e.target.closest('[data-bu-fix]')) buFix(); });
function buReadyLook() {
  const B = A.bu; if (!B || !B.lay || B.finished || A.phase !== 'run' || !A.tk) return;
  if (A.tk.S.phase === 'shot') { buEarly(); return; }
  if (B.ready) { if (A.tk.S.phase === 'hands') { B.ready = false; B.since = null; dbg('bu_unready', { why: 'hands' }); } buTag(); return; }
  const L = B.lay, marks = [L.O].concat(L.C ? [L.C] : []), near = b => marks.some(p => Math.hypot(b.x - p[0], b.y - p[1]) < (L.free ? 14 : 10));
  const cueStill = A.tk.balls().some(b => b.num === 0 && b.state === 'rest'), bo = buBall(L, L.O, false), bc = L.C ? buBall(L, L.C, true) : null;
  // (F7: the rail ball to hit must be seen on its mark too, or the hit cannot be judged: Nov 16 20:57, rail ball 1 was never
  // seen and both tries were "missed rail ball 1"; one was changed by hand)
  const tbOk = !L.tball || A.tk.balls().some(b => b.state !== 'hidden' && b.num !== 0 && Math.hypot(b.x - L.tball[0], b.y - L.tball[1]) < 4);
  const on = A.tk.S.phase === 'still' && cueStill && !A.tk.balls().some(b => near(b) && (b.state === 'moving' || b.state === 'pending')) && bo && (!L.C || bc) && tbOk && !(B.since != null && handAtSpots({ O: [bo.x, bo.y], C: bc ? [bc.x, bc.y] : null }));
  if (!on) { B.since = null; B.ready = false; }
  else { if (B.since == null) B.since = performance.now(); if (!B.ready && performance.now() - B.since >= READY_S * 1000) { B.ready = true; dbg('bu_ready', { id: B.id, shot: B.stt.shot }); } }
  buTag();
}
// what the camera saw of a shot, for the drill's rule
function buFacts(sh, lay) {
  const at = b => [b.rx != null ? b.rx : b.x, b.ry != null ? b.ry : b.y], dist = (b, p) => Math.hypot(at(b)[0] - p[0], at(b)[1] - p[1]);
  const ob = (sh.before || []).filter(b => b.key !== sh.cueKey && b.num !== 0 && (dist(b, lay.O) <= 4 || BU.onMark(lay, lay.O, at(b), MARK_TOL + 1))).sort((a, b) => dist(a, lay.O) - dist(b, lay.O))[0] || null;
  let m = ob && (sh.made || []).find(q => q.key === ob.key || (q.key == null && ob.num != null && q.num === ob.num));
  // the object ball lost on its way to the pocket and not seen again, or resting in the pocket's bowl in view: in
  if (ob && !m) { const af = (sh.after || []).find(b => b.key === ob.key), pth = (sh.paths || []).find(p => p.key === ob.key), pk = A.P.pockets[lay.pocket];
    const lastP = pth && pth.p.length ? [pth.p[pth.p.length - 1][1], pth.p[pth.p.length - 1][2]] : null;
    if ((!af || af.state === 'hidden') && lastP && Math.hypot(lastP[0] - pk.x, lastP[1] - pk.y) < 10) m = { key: ob.key, pocket: lay.pocket, vanished: true };
    else if (af && onBag(lay.pocket, af.x, af.y)) m = { key: ob.key, pocket: lay.pocket, bag: true };
    // (V3.24, Nov 16 20:57, F2 and F4: on a firm stop shot the object ball is in before the shot is seen, so it was "hidden"
    // when the shot started, and then showed lying in the far right pocket's bowl as a new ball: in. Or hidden and never seen
    // again, the cue ball sent at it and seen within 18 in of it (a draw is a foot back by the next look: F4 shot 2), its
    // spot bare cloth now: in, the pocket not known. Seen again anywhere, it was not in: F2 shot 9 went across the table, a
    // real miss the owner changed by hand to make up for the made shot before it that was set aside)
    else if (ob.state === 'hidden') {
      const fresh = (sh.after || []).filter(b => b.key !== sh.cueKey && b.num !== 0 && b.state !== 'hidden' && !(sh.before || []).some(q => q.key === b.key) && Math.hypot(b.x - pk.x, b.y - pk.y) < 9);
      const cpts = ((sh.paths || []).find(p => p.key === sh.cueKey) || { p: [] }).p, o = at(ob), c0 = cpts[0], c1 = cpts.find(q => c0 && Math.hypot(q[1] - c0[1], q[2] - c0[2]) > 4);
      const aimed = c0 && c1 && Math.abs(((Math.atan2(c1[2] - c0[2], c1[1] - c0[1]) - Math.atan2(o[1] - c0[2], o[0] - c0[1])) * 180 / Math.PI + 540) % 360 - 180) < 8;
      const reached = aimed && cpts.some(q => Math.hypot(q[1] - o[0], q[2] - o[1]) < 18);
      if (fresh.length) m = { key: ob.key, pocket: lay.pocket, bag: true, fresh: true };
      else if (reached && (!af || af.state === 'hidden') && emptyAt(o[0], o[1]) !== false) m = { key: ob.key, pocket: null, vanished: true };
    } }
  const ca = (sh.after || []).find(b => b.key === sh.cueKey), cp = (sh.paths || []).find(p => p.key === sh.cueKey);
  let targetMoved = false;
  if (lay.tball) { const tb = (sh.before || []).filter(b => b.key !== sh.cueKey && (!ob || b.key !== ob.key) && dist(b, lay.tball) <= 4).sort((a, b) => dist(a, lay.tball) - dist(b, lay.tball))[0];
    if (tb) { const af = (sh.after || []).find(b => b.key === tb.key), pth = (sh.paths || []).find(p => p.key === tb.key); targetMoved = !!pth || !af || Math.hypot(af.x - at(tb)[0], af.y - at(tb)[1]) > 1; } }
  const obMoved = ob && (!!m || !!(sh.paths || []).find(p => p.key === ob.key) || (() => { const af = (sh.after || []).find(b => b.key === ob.key); return !af || Math.hypot(af.x - at(ob)[0], af.y - at(ob)[1]) > 1; })());
  // (a late call's pocket, or one worked out for a ball not seen going in, is a guess: not held against the shot, as in
  // the drills. Nov 16 20:10: F5 shot 7, the 8 straight into the near side pocket, and F6 shot 4 were scored "wrong pocket"
  // on such guesses)
  // (the cue ball's start: its track at the shot's start, else the cue ball named before it, else where its path began;
  // Nov 16 20:57, F2 shot 4: the cue ball was found again as a new track, so the stop was measured from the X and the made
  // stop was scored a miss)
  const cb = (sh.before || []).find(b => b.key === sh.cueKey) || (sh.before || []).find(b => b.num === 0), far = cp && cp.p.length ? Math.max(...cp.p.map(q => Math.hypot(q[1] - cp.p[0][1], q[2] - cp.p[0][2]))) : 0;
  const cueAt = cb ? at(cb) : cp && cp.p.length ? [cp.p[0][1], cp.p[0][2]] : null;
  return { ob, obIn: !!m, obPocket: m && m.pocket != null && m.seen !== false && !m.late && !m.vanished && !m.bag ? m.pocket : null, scratch: !!sh.scratch, cueEnd: ca && ca.state !== 'hidden' ? [ca.x, ca.y] : null, cuePath: cp ? cp.p.map(q => [q[1], q[2]]) : [], targetMoved, obMoved,
    obAt: ob ? at(ob) : null, cueAt, cueFar: far };
}
function buScore(sh, q) {
  const B = A.bu; if (!B) return;
  if (B.early === sh.n) { buAfter(sh, q); return; } // (scored as soon as it was known)
  if (B.finished || B.id !== q.id || B.stt.shot !== q.k || !q.ready) return; // (not ready: setting up; or moved on or changed meanwhile)
  const f = buFacts(sh, q.lay);
  if (!f.ob) { fx('unk'); toast('BU: the ball was not on its X: not counted.'); return; }
  // the ball never touched (the cue ball moved by hand), or the cue ball nudged under 4 in with nothing in (Nov 16 20:10,
  // 3: the cue ball eased 2.3 in into place, the 5 beside it read 1.4 in off by flicker; after Ready it would have been a miss)
  // (a real stroke, the cue ball sent a foot or more, that still shows nothing: the app cannot tell, so it says so and the shot
  // is shot again; a nudge says nothing)
  if ((!f.obMoved && !f.obIn && !f.targetMoved) || (!f.obIn && f.cueFar < 4)) { dbg('bu_untouched', { n: sh.n, far: r1(f.cueFar) }); if (f.cueFar >= 12) { fx('unk'); toast('BU: could not tell what happened on that one: shoot it again.', 4500); } return; }
  buJudged(sh, q, f, false);
}
// Scored as soon as the result is known (V3.23, owner Nov 17: once the ball is in, pick up the cue ball, rolling or not, and
// set up the next shot): F1 (scratches allowed) and F6 when the object ball is in its pocket; the others when it is in and
// the cue ball has rested 0.7 s, since where it stops is the test. Missed when the object ball rests away from the pockets.
// F6 allows no scratch: if the cue ball is then seen going in, the shot is changed to missed at the shot's end (buAfter).
function buEarly() {
  const B = A.bu, tk = A.tk, sh = tk.S.shot; if (!B || B.finished || !sh) return;
  const q = A.buReadyOf && A.buReadyOf.get(sh.n); if (!q || !q.ready || B.early === sh.n || B.id !== q.id || B.stt.shot !== q.k) return;
  const L = q.lay, live = { n: sh.n, t0: sh.t0, cueKey: sh.cueKey, before: sh.before, made: sh.made.slice(), scratch: sh.made.some(m => m.key === sh.cueKey), after: tk.snapshot(), paths: pathsRow(sh) };
  const f = buFacts(live, L); if (!f.ob) return;
  const rest = x => x && x.state === 'rest' && x.restSince != null && tk.S.t - x.restSince >= 0.7, tr = tk.S.tracks.find(x => x.key === f.ob.key);
  if (!f.obIn && rest(tr) && onBag(L.pocket, tr.x, tr.y)) { f.obIn = true; f.obPocket = null; }
  // (not when the object ball was hidden as the shot started: what it did is worked out at the shot's end, see buFacts)
  const missed = !f.obIn && f.ob.state !== 'hidden' && rest(tr) && Math.hypot(tr.x - f.obAt[0], tr.y - f.obAt[1]) > 2 && !A.P.pockets.some(pk => Math.hypot(pk.x - tr.x, pk.y - tr.y) < 6);
  const cue = tk.S.tracks.find(x => x.key === sh.cueKey), cueRest = !live.scratch && rest(cue) && f.cueFar >= 4;
  if (!missed && !(f.obIn && (L.id === 'F1' || L.id === 'F6' || live.scratch || cueRest))) return;
  if (cueRest) f.cueEnd = [cue.x, cue.y];
  B.early = sh.n; dbg('bu_early', { n: sh.n, obIn: f.obIn, missed: missed || undefined }); buJudged(live, q, f, true);
}
function buJudged(sh, q, f, early) {
  const B = A.bu, j = BU.judge(q.lay, f); B.res[q.id].push(j.ok); fx(j.ok ? 'ok' : 'no');
  B.log.push({ n: sh.n, id: q.id, k: q.k, ok: j.ok, why: j.why, lay: q.lay, early, f: { obIn: f.obIn, obPocket: f.obPocket, scratch: f.scratch, cueEnd: f.cueEnd && f.cueEnd.map(r1), targetMoved: f.targetMoved } });
  dbg('bu_shot', { n: sh.n, id: q.id, shot: q.k, ok: j.ok, why: j.why, obIn: f.obIn, obPocket: f.obPocket, cueEnd: f.cueEnd && f.cueEnd.map(r1), scratch: f.scratch, target: f.targetMoved, early: early || undefined });
  buSay(q.id, q.k, j.ok, j.why); buSetup();
}
// after a shot scored early, at its end: F6's no-scratch rule (the cue ball picked up while rolling is not a scratch: in
// practice a cue ball gone without being seen going in was picked up, track.js)
function buAfter(sh, q) {
  const B = A.bu, L = B.log.find(x => x.n === sh.n); if (!L || q.id !== 'F6' || !L.ok || !sh.scratch || L.fixed) return;
  L.ok = false; L.why = 'scratch'; B.res[L.id][L.k] = false; dbg('bu_scratch', { n: sh.n, id: L.id, shot: L.k }); fx('no');
  if (B.finished && B.saved) { const h = buHist(); h.pop(); try { localStorage.setItem(BU_KEY, JSON.stringify(h)); } catch (e) { } B.saved = false; hideCard(); }
  B.finished = false; buSay(L.id, L.k, false, 'scratch', 'After all: '); buSetup();
}
function buSay(id, k, ok, why, pre) {
  const d = BU.byId(id), st = BU.state(id, A.bu.res[id]), head = (pre || '') + id + ' shot ' + (k + 1) + ': ' + (ok ? 'made' : 'missed') + (why && why !== 'made' && why !== 'missed' ? ' (' + why + ')' : '');
  if (st.done) toast(head + ' · ' + id + ' ' + d.name + ': ' + st.score + ' of ' + (d.kind === 'prog' ? 10 : d.n) + '.', 6000);
  else toast(head + ' · next: ' + BU.layout(id, st, A.P, viewXY).word + (d.kind === 'prog' ? ' · score ' + st.score : ''), 4500);
}
// the camera got the last shot wrong: flipped, and the drill replayed from there (after the exam's end too)
function buFix() {
  const B = A.bu; if (!B || !B.log.length) return; const L = B.log[B.log.length - 1];
  if (B.finished && B.saved) { const h = buHist(); h.pop(); try { localStorage.setItem(BU_KEY, JSON.stringify(h)); } catch (e) { } B.saved = false; hideCard(); }
  L.ok = !L.ok; L.fixed = !L.fixed; B.res[L.id][L.k] = L.ok; dbg('bu_fix', { n: L.n, id: L.id, shot: L.k, ok: L.ok }); fx(L.ok ? 'ok' : 'no');
  B.finished = false; buSay(L.id, L.k, L.ok, 'changed', 'Changed: '); buSetup();
}
// a ball called in after the result was said (the late check): the last shot judged again
function buLate(n) {
  const B = A.bu; if (!B || !B.log.length) return; const L = B.log[B.log.length - 1]; if (L.n !== n.n || L.ok || L.fixed) return;
  const sh = A.tk.S.shots.find(s => s.n === n.n); if (!sh) return; const f = buFacts(sh, L.lay);
  if (!f.obIn && !(n.at && Math.hypot(n.at[0] - L.lay.O[0], n.at[1] - L.lay.O[1]) < 3.5)) return;
  f.obIn = true; if (n.seen === false || f.obPocket == null) f.obPocket = null; const j = BU.judge(L.lay, f); if (!j.ok) return;
  L.ok = true; L.why = j.why; B.res[L.id][L.k] = true; dbg('bu_late', { n: n.n, id: L.id, shot: L.k }); fx('ok');
  if (B.finished && B.saved) { const h = buHist(); h.pop(); try { localStorage.setItem(BU_KEY, JSON.stringify(h)); } catch (e) { } B.saved = false; hideCard(); }
  B.finished = false; buSay(L.id, L.k, true, 'called in late', 'After all: '); buSetup();
}
function buFinish() {
  const B = A.bu; B.finished = true; $('#drillTag').hidden = true;
  const scores = {}; for (const id of B.list) scores[id] = BU.state(id, B.res[id]).score;
  const whole = B.list.length === BU.DRILLS.length, T = BU.total(scores);
  if (!B.saved) { const h = buHist(); h.push({ t: Date.now(), scores, total: whole ? T.total : null, place: whole ? T.place : null }); try { localStorage.setItem(BU_KEY, JSON.stringify(h.slice(-50))); } catch (e) { } B.saved = true; }
  dbg('bu_done', { scores, total: whole ? T.total : null });
  showCard('<div><b>BU Exam I' + (whole ? '' : ': ' + B.list[0] + ' ' + BU.byId(B.list[0]).name) + ' done</b><p>' + B.list.map(id => id + ' ' + BU.byId(id).name + ': <b>' + scores[id] + '</b>').join('<br>') + (whole ? '<br><br><b>' + T.total + ' of 100</b>: Exam II at the ' + T.place + ' level (BU: under 50 Bachelors, 50-69 Masters, 70 and up Doctorate).' : '') + '</p></div><div class="row"><button class="btn" data-act="bu_fix">Change the last shot</button><button class="btn primary" data-act="bu_close">Close</button></div>');
}
// the marks: an X for each ball (the cue ball's labelled; in hand, a word by the object ball), the ghost ball for the stop
// shot, the targets and the draw box on the cloth, the rail balls of the wagon wheel (the one to hit labelled), the way
// faint and dashed, the pocket ringed
function drawBU(c, S2) {
  const B = A.bu; if (!B || !B.lay || B.finished || !A.cam) return; const L = B.lay, P = A.P, flat = (x, y) => S2(A.cam.proj(x, y, 0));
  const ring = (p, r, z) => { c.beginPath(); for (let i = 0; i <= 36; i++) { const a = i / 36 * Math.PI * 2, s2 = S2(A.cam.proj(p[0] + r * Math.cos(a), p[1] + r * Math.sin(a), z || 0)); i ? c.lineTo(s2[0], s2[1]) : c.moveTo(s2[0], s2[1]); } };
  const box = r => { const a = flat(r.x0, r.y0), b = flat(r.x1, r.y0), d = flat(r.x1, r.y1), e = flat(r.x0, r.y1); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.lineTo(e[0], e[1]); c.closePath(); };
  c.save();
  for (const r of L.targets.concat(L.zone ? [L.zone] : [])) { box(r); c.fillStyle = 'rgba(61,220,132,.14)'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = 'rgba(61,220,132,.85)'; c.stroke(); }
  c.setLineDash([4, 6]); c.lineWidth = 1; c.strokeStyle = 'rgba(244,241,232,.3)';
  if (L.C) drillLine(c, S2, L.C, L.G);
  drillLine(c, S2, L.O, [P.pockets[L.pocket].x, P.pockets[L.pocket].y]);
  c.setLineDash([3, 3]); c.strokeStyle = L.id === 'F2' ? 'rgba(61,220,132,.8)' : 'rgba(244,241,232,.3)'; ring(L.G, P.R, P.R); c.stroke();
  c.strokeStyle = 'rgba(255,184,77,.45)'; ring([P.pockets[L.pocket].x, P.pockets[L.pocket].y], P.pockets[L.pocket].r + 1); c.stroke(); c.setLineDash([]);
  // (F2-F4: a faint line across the rail through each X, from the cushion out to a diamond: the ball may go anywhere on it)
  if (L.free) { c.setLineDash([2, 5]); c.lineWidth = 1; c.strokeStyle = 'rgba(244,241,232,.35)'; const sy = Math.sign(P.W / 2 - L.free.railY);
    for (const p of [L.O, L.C]) if (p) drillLine(c, S2, [p[0], L.free.railY + sy * P.R], [p[0], L.free.railY + sy * L.free.max]); c.setLineDash([]); }
  drawX(c, S2, L.O, buTaken(L, L.O, false));
  if (L.C) drawX(c, S2, L.C, buTaken(L, L.C, true), 'cue');
  else { const m = S2(A.cam.proj(L.O[0], L.O[1] + 2.4 * P.R, 0)); c.font = '500 10px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.fillStyle = 'rgba(244,241,232,.8)'; c.fillText('cue ball in hand', m[0], m[1]); }
  if (L.tball) { drawX(c, S2, L.tball, drillTaken(L.tball, false), 'hit ' + L.tnum); c.globalAlpha = 0.45; for (const p of L.others) drawX(c, S2, p, drillTaken(p, false)); c.globalAlpha = 1; }
  c.restore();
}

// ---------- the stroke (V3.2) ----------
// Every watcher frame while the cue ball rests: where the cue points and how far its tip is (src/stroke.js). The frames
// before a shot give its practice strokes, backswing, pause and strike; the second after it the follow-through. Measured
// from the side only (the cue within 25 degrees of level in the picture); toward or away from the phone the cue is too
// short to measure in the small picture (owner, Nov 2: "see it from the side for a bit").
const STK = { obs: [], rest0: null, rest: null, ball: null, ang: null, key: null, shotT: null, test: null, opt: null, of: new Map(), err: 0 };
function strokeFrame(img, t) {
  const tk = A.tk, W = WATCH; if (!tk || !A.cam || !A.cloth) return;
  if (!STK.test) STK.test = STROKE.clothTest(A.cloth, rgb2hsv);
  const inShot = STK.shotT != null && t - STK.shotT < 1500;
  if (tk.S.phase === 'shot' && !inShot) return;
  const k = W.w / W.box[2];
  if (!inShot) {
    const cue = tk.balls().find(b => b.num === 0 && b.sure && b.state === 'rest');
    if (cue) { const p = A.cam.proj(cue.x, cue.y, A.P.R), px = [(p[0] - W.box[0]) * k, (p[1] - W.box[1]) * k];
      if (!STK.rest0 || STK.key !== cue.key || Math.hypot(px[0] - STK.rest0[0], px[1] - STK.rest0[1]) > 3) {
        const rb = Math.max(2, A.cam.ballRad(cue.x, cue.y, A.P.R, A.P.R) * k);
        Object.assign(STK, { key: cue.key, rest0: px, rest: null, ball: px, ang: null, fb: null, fv: null, obs: [], shotT: null,
          opt: { rBall: Math.ceil(rb), reach: Math.max(4, rb * 1.6), inside: (x, y) => !!W.mask[(y * W.w + x) >> 1] } }); } }
    else if (!STK.rest0) return;
  }
  if (!STK.ball) return; // (no cue ball being followed: off the table, Nov 8 20:24)
  const o = STROKE.observe(img, W.w, W.h, { ball: STK.ball, ang: STK.ang, rest: STK.rest, fb: STK.fb, fv: STK.fv }, STK.test, STK.opt); STK.fb = o.fb; STK.fv = o.fv;
  if (o.ball && !o.lost) { STK.ball = o.ball; if (!STK.rest) STK.rest = o.ball; }
  if (o.ang != null) STK.ang = o.ang;
  STK.obs.push(Object.assign({ t }, o)); while (STK.obs.length && t - STK.obs[0].t > 6000) STK.obs.shift();
}
// a shot started: a second and a half later its stroke is summed up and kept with the shot
function strokeShot(n) {
  const t = Date.now() - DBG.t0, W = WATCH; STK.shotT = t;
  setTimeout(() => {
    const obs = STK.obs.filter(q => q.t >= t - 6000), k = W.w / W.box[2], toTable = (px, py) => A.cam.unproj(W.box[0] + px / k, W.box[1] + py / k, A.ballZ != null ? A.ballZ : BALL_Z0);
    let r = null; try { r = obs.length > 10 ? STROKE.summarize(obs, toTable) : null; } catch (e) { dbg('error', { m: 'stroke sum ' + String(e && e.message || e).slice(0, 100) }); }
    const pre = obs.filter(q => r && r.strike != null && q.t < r.strike), angs = pre.map(q => q.ang).filter(a => a != null).sort((a, b) => a - b), med = angs.length ? angs[angs.length >> 1] : null;
    const level = med != null && Math.min(Math.abs(((med + 180) % 180)), 180 - ((med + 180) % 180)) <= 25, seen = pre.length ? angs.length / pre.length : 0;
    const st = r && r.strike != null ? { early: r2((t - r.strike) / 1000), side: level && seen >= 0.6, strokes: r.strokes, back: r.backLen, pause: r.pause, follow: r.follow, seen: r2(seen), ang: med } : { none: true };
    dbg('stroke', Object.assign({ n }, st, r && r.curve ? { curve: r.curve.map(c => [c[0] - t, c[1]]) } : {}));
    // pushed with the cue rather than struck (see STROKE.moveCheck): logged only, for measuring (it decides nothing since V3.8.3)
    let mv = null; try { mv = obs.length > 10 ? STROKE.moveCheck(obs, t, toTable) : null; } catch (e) { dbg('error', { m: 'move ' + String(e && e.message || e).slice(0, 100) }); }
    if (mv) { st.move = mv.move; dbg('move_check', Object.assign({ n }, mv)); }
    STK.of.set(n, st); const row = A.sess && A.sess.shots.find(x => x.n === n); if (row) row.stroke = st;
    STK.shotT = null; STK.rest0 = null; STK.obs = [];
  }, 1600);
}
// the cue ball's surroundings at full size: 200 x 200 picture pixels on its spot (it rests there before the stroke)
const CU = 200;
function closeUp() {
  const W = WATCH, cb = A.tk && A.tk.balls().find(b => b.num === 0 && b.state !== 'hidden'); if (!cb || !A.cam) return null;
  const p = A.cam.proj(cb.x, cb.y, A.P.R), x0 = Math.max(0, Math.min(A.W - CU, Math.round(p[0] - CU / 2))), y0 = Math.max(0, Math.min(A.H - CU, Math.round(p[1] - CU / 2)));
  const c = W.cu || (W.cu = document.createElement('canvas')); if (c.width !== CU) { c.width = c.height = CU; W.cux = c.getContext('2d', { willReadFrequently: true }); }
  W.cux.drawImage(vid, x0, y0, CU, CU, 0, 0, CU, CU); return { img: W.cux.getImageData(0, 0, CU, CU), x0, y0 };
}
// a clip: the frames from pre ms ago to post ms on, written as small pictures with an index once it is over
function clipStart(name, pre, post, label) {
  const W = WATCH; if (!W.on || W.nClips >= 400) return; W.nClips++;
  const t = Date.now() - DBG.t0; W.clips.push({ name, label: label || null, t, until: t + post, frames: W.ring.filter(f => t - f.t <= pre) });
}
function clipEnd(c) {
  c.done = true; const W = WATCH, sid = DBG.t0, frames = c.frames; c.frames = null;
  W.enc = W.enc.then(async () => {
    const files = [], idx = [], cus = [], x = W.ec.getContext('2d');
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i]; if (f.img.width !== W.ec.width || f.img.height !== W.ec.height) continue; x.putImageData(f.img, 0, 0);
      // (toDataURL, not toBlob: Chromium makes toBlob wait for idle time, which a busy finder never leaves)
      const u = W.ec.toDataURL('image/jpeg', 0.6), bin = atob(u.slice(u.indexOf(',') + 1)), data = new Uint8Array(bin.length); for (let j = 0; j < bin.length; j++) data[j] = bin.charCodeAt(j);
      const nm = String(i).padStart(3, '0') + '.jpg'; files.push({ name: 'clips/' + c.name + '/' + nm, data }); idx.push([nm, f.t, r2(f.nc), r2(f.ch)]);
      if (f.cu) { const e2 = W.ecu || (W.ecu = document.createElement('canvas')); e2.width = e2.height = CU; e2.getContext('2d').putImageData(f.cu.img, 0, 0);
        const u2 = e2.toDataURL('image/jpeg', 0.7), b2 = atob(u2.slice(u2.indexOf(',') + 1)), d2 = new Uint8Array(b2.length); for (let j = 0; j < b2.length; j++) d2[j] = b2.charCodeAt(j);
        files.push({ name: 'clips/' + c.name + '/c' + nm, data: d2 }); cus.push(['c' + nm, f.t, f.cu.x0, f.cu.y0]); }
      if (i % 8 === 7) await sleep(0); // a breath for the looks between batches
    }
    files.push({ name: 'clips/' + c.name + '/index.json', data: new TextEncoder().encode(JSON.stringify({ name: c.name, label: c.label, at: c.t, box: WATCH.box, size: [W.w, W.h], frames: ['file', 'ms', 'notCloth', 'changed'], list: idx, closeUp: cus.length ? { size: [CU, CU], frames: ['file', 'ms', 'x0', 'y0'], list: cus } : null })) });
    await STORE.putMany(sid, files);
    dbg('clip', { name: c.name, frames: idx.length, kb: Math.round(files.reduce((a, f) => a + f.data.length, 0) / 1024), label: c.label });
  }).catch(e => dbg('error', { m: 'clip ' + String(e && e.message || e).slice(0, 100) }));
}

// ---------- drawing ----------
function fit() { const w = ov.clientWidth, h = ov.clientHeight, k = Math.min(w / (A.W || 1), h / (A.H || 1)); return { k, x: (w - A.W * k) / 2, y: (h - A.H * k) / 2, w, h }; }
function drawLoop() {
  if (!A.live) return; requestAnimationFrame(drawLoop);
  const dpr = window.devicePixelRatio || 1, F = fit(); if (!A.W) return;
  if (ov.width !== Math.round(F.w * dpr) || ov.height !== Math.round(F.h * dpr)) { ov.width = Math.round(F.w * dpr); ov.height = Math.round(F.h * dpr); }
  const c = ov.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, F.w, F.h);
  const S2 = p => [F.x + p[0] * F.k, F.y + p[1] * F.k];
  if (A.frozen && A.frame.width) c.drawImage(A.frame, F.x, F.y, A.W * F.k, A.H * F.k); // the still picture over the live one
  // the table (owner, Nov 3: the outline at cloth level looked off; it is the line on the cloth under the cushion noses,
  // which the near cushion hangs over). While checking it: the outline at the height of the cushion noses (1.4 in), which
  // runs along the edges one sees, with the corners. While watching: only a small dot at the mouth of each pocket.
  const q = A.phase === 'verify' && A.cand ? A.cand.quad : A.phase === 'run' || A.phase === 'load' ? A.quad : null;
  if (q) {
    const { L, Wd } = tableDims(A.ft), cm = A.phase === 'verify' ? (A.candCam && A.candCam.q === q ? A.candCam.cam : (A.candCam = { q, cam: tableCam(q, A.cand.rot, A.W, A.H, edgeIn(A.cand.manual)) }).cam) : A.cam;
    if (cm && cm.ok !== false) {
      const NOSE = 1.4, at = (x, y) => S2(cm.proj(x, y, NOSE));
      if (A.phase === 'verify') {
        c.strokeStyle = 'rgba(89,214,232,.95)'; c.lineWidth = 2.5; c.beginPath(); let k = 0;
        for (const [a0, b0] of [[[0, 0], [L, 0]], [[L, 0], [L, Wd]], [[L, Wd], [0, Wd]], [[0, Wd], [0, 0]]]) for (let i = 0; i <= 12; i++) { const t = i / 12, p = at(a0[0] + (b0[0] - a0[0]) * t, a0[1] + (b0[1] - a0[1]) * t); k++ ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
        c.closePath(); c.stroke();
        for (const [x, y] of [[0, 0], [L, 0], [L, Wd], [0, Wd]]) { const p = at(x, y); c.fillStyle = '#59d6e8'; c.beginPath(); c.arc(p[0], p[1], 6, 0, Math.PI * 2); c.fill(); }
      } else for (const pk of A.P.pockets) { const p = at(pk.x, pk.y); c.fillStyle = 'rgba(89,214,232,.55)'; c.beginPath(); c.arc(p[0], p[1], 2.5, 0, Math.PI * 2); c.fill(); }
    }
  }
  if (A.phase === 'manual' && A.man) drawManual(c, S2, F);
  // a drill's rings as soon as the table is accepted, while the ball finder starts (Nov 2, 16:55: it never started, and
  // the rings never showed)
  if ((A.phase === 'run' || A.phase === 'load') && A.cam) { drawDrill(c, S2); drawBU(c, S2); drawTC(c, S2); }
  if (A.pathClearAt && performance.now() > A.pathClearAt) { PATH.clear(); A.pathClearAt = null; }
  if (A.phase !== 'run' || !A.tk || !A.cam) { topPage(false); return; }
  const topNow = A.view === 'top' && !A.stest && (A.mode === 'coach' || !!(A.plan && A.drill)); topPage(topNow); // (V4.7.1: the top view stays through the plan's drill blocks)
  if (topNow) { drawTop(c, F); return; }
  if (A.mode === 'coach') drawCoach(c, S2, F);
  drawBalls(c, S2, F);
}
// ---------- the top view (V4.1, owner Dec 27 20:15) ----------
// Coach me can show a clean drawing of the table from above instead of the camera picture: the rail in the rail's own colour
// round the felt in the felt's (both from the picture when the table was found, topColours), the balls in their colours,
// and over it the same plan, lines and trails as on the camera picture. The ball finder keeps watching the camera behind it.
// The near rail is at the bottom and the ends are as the camera sees them, so the drawing turns the way the player looks.
function topCamFor(F) {
  // V4.2 (owner Dec 27 21:00: "I would prioritize the table before the text"): on a wide screen the table takes the whole
  // height and the left of the screen; the status, the stroke and the buttons share a narrow column at the right (at least
  // 150 px, at most a fifth of the screen). Upright, the table across the top under a slim status, the words under it.
  const P = A.P, B = 4, m = 6, side = F.w > F.h, colW = side ? Math.max(150, Math.min(230, F.w * 0.2)) : 0, top = side ? m : 46, room = side ? 0 : 170;
  const s = Math.min((F.w - 2 * m - colW - 10) / (P.L + 2 * B), (F.h - top - room - m) / (P.W + 2 * B));
  const w = (P.L + 2 * B) * s, h = (P.W + 2 * B) * s, ox = (side ? m : (F.w - w) / 2) + B * s, oy = top + Math.max(0, side ? (F.h - top - m - h) / 2 : 0) + B * s;
  const cx = side ? m + w + 10 : m, cw = side ? F.w - cx - m : F.w - 2 * m;
  A.topLay = { side, x: cx, w: cw, y: side ? m : top + h + 8 };
  const fx = A.cam.proj(P.L, P.W / 2, 0)[0] < A.cam.proj(0, P.W / 2, 0)[0], nearY0 = A.cam.proj(P.L / 2, 0, 0)[1] > A.cam.proj(P.L / 2, P.W, 0)[1];
  const X = x => ox + (fx ? P.L - x : x) * s, Y = y => oy + (nearY0 ? P.W - y : y) * s, cam = A.cam;
  // (V4.2: the camera's unproj stays the real one: the tracker's moving balls are turned into table inches with it while the
  // balls are drawn. V4.1 had none here, so every look with a ball rolling threw and the balls were not drawn: the flashing
  // and the mess the owner saw on Dec 27 20:52, 448 errors)
  return { ok: true, s, ox, oy, B, w, h, proj: (x, y) => [X(x), Y(y)], ballRad: (x, y, z, r) => r * s, unproj: (...a) => cam.unproj(...a), flipX: fx, nearY0 };
}
// the page around the top view: the status, buttons and words move into the column (CSS #cam.topv), placed from topLay
function topPage(on) {
  const cam = $('#cam'), L = A.topLay, was = cam.classList.contains('topv');
  if (!on) { if (was) { cam.classList.remove('topv', 'side'); document.body.classList.remove('topv'); } return; }
  if (!was) { cam.classList.add('topv'); document.body.classList.add('topv'); }
  cam.classList.toggle('side', !!(L && L.side));
  if (L) { const st = document.documentElement.style, k = L.x + 'px,' + L.w + 'px,' + L.y; if (A.topLayK !== k) { A.topLayK = k; st.setProperty('--colx', L.x + 'px'); st.setProperty('--colw', L.w + 'px'); st.setProperty('--coly', L.y + 'px'); } }
}
function drawTop(c, F) {
  const P = A.P, T = topCamFor(F), s = T.s, L = A.topLay, tr = $('#top').getBoundingClientRect(), orc = ov.getBoundingClientRect();
  A.topBox = L.side ? { x: L.x, y: Math.max(L.y, tr.bottom - orc.top + 8), w: L.w } : { x: L.x, y: L.y, w: L.w };
  const col = A.topCol || { felt: [40, 150, 200], rail: [70, 45, 30] }, rgb = (a, k = 1) => 'rgb(' + a.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join(',') + ')';
  c.fillStyle = '#0b1014'; c.fillRect(0, 0, F.w, F.h);
  const x0 = T.ox - T.B * s, y0 = T.oy - T.B * s;
  // the rail: its colour, a little lighter at the top edge, with a soft shadow under the table
  c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
  const gr = c.createLinearGradient(0, y0, 0, y0 + T.h); gr.addColorStop(0, rgb(col.rail, 1.18)); gr.addColorStop(1, rgb(col.rail, 0.82));
  c.fillStyle = gr; c.beginPath(); c.roundRect ? c.roundRect(x0, y0, T.w, T.h, 3.2 * s) : c.rect(x0, y0, T.w, T.h); c.fill(); c.restore();
  // the felt, brighter in the middle as under a lamp; the cushions a line of darker felt along its edge
  const fx0 = T.ox, fy0 = T.oy, fw = P.L * s, fh = P.W * s, rg = c.createRadialGradient(fx0 + fw / 2, fy0 + fh / 2, fh * 0.1, fx0 + fw / 2, fy0 + fh / 2, fw * 0.62);
  rg.addColorStop(0, rgb(col.felt, 1.12)); rg.addColorStop(1, rgb(col.felt, 0.86)); c.fillStyle = rg; c.fillRect(fx0, fy0, fw, fh);
  c.strokeStyle = rgb(col.felt, 0.7); c.lineWidth = Math.max(2, 1.2 * s); c.strokeRect(fx0 + c.lineWidth / 2, fy0 + c.lineWidth / 2, fw - c.lineWidth, fh - c.lineWidth);
  // the diamonds on the rail, and the pockets
  c.fillStyle = 'rgba(244,241,232,.85)';
  for (let i = 1; i < 8; i++) { if (i === 4) continue; for (const y of [-2.6, P.W + 2.6]) { const p = T.proj(P.L * i / 8, y); c.beginPath(); c.arc(p[0], p[1], Math.max(1.5, 0.35 * s), 0, Math.PI * 2); c.fill(); } }
  for (let j = 1; j < 4; j++) for (const x of [-2.6, P.L + 2.6]) { const p = T.proj(x, P.W * j / 4); c.beginPath(); c.arc(p[0], p[1], Math.max(1.5, 0.35 * s), 0, Math.PI * 2); c.fill(); }
  for (const pk of P.pockets) { const p = T.proj(pk.x, pk.y); c.fillStyle = '#050607'; c.beginPath(); c.arc(p[0], p[1], (pk.corner ? 2.5 : 2.2) * s, 0, Math.PI * 2); c.fill(); c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 1; c.stroke(); }
  // the plan and the balls, drawn by the same code as on the camera picture, with the top view as the camera
  const cam = A.cam, F2 = { k: 1, x: 0, y: 0, w: F.w, h: F.h }, S2 = p => p;
  // the cue laid on the table (cueLie), while it is held still: a light shaft with a dark edge, the tip end (the one nearer
  // the cue ball) blue like chalk
  const cl = CUEL.show; if (cl && performance.now() - cl.at < 1300 && A.tk.S.phase !== 'shot') {
    const cb = A.tk.balls().find(b => b.num === 0), dA = cb ? Math.hypot(cl.a[0] - cb.x, cl.a[1] - cb.y) : 0, dB = cb ? Math.hypot(cl.b[0] - cb.x, cl.b[1] - cb.y) : 1, tip = dA < dB ? cl.a : cl.b, butt = dA < dB ? cl.b : cl.a;
    const p0 = T.proj(tip[0], tip[1]), p1 = T.proj(butt[0], butt[1]); c.save(); c.lineCap = 'round';
    c.strokeStyle = 'rgba(20,14,8,.55)'; c.lineWidth = Math.max(4, 0.75 * s); c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke();
    const gq = c.createLinearGradient(p0[0], p0[1], p1[0], p1[1]); gq.addColorStop(0, '#f1e4c8'); gq.addColorStop(1, '#a8794a');
    c.strokeStyle = gq; c.lineWidth = Math.max(2.5, 0.5 * s); c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke();
    c.fillStyle = '#3d7bd9'; c.beginPath(); c.arc(p0[0], p0[1], Math.max(2, 0.3 * s), 0, Math.PI * 2); c.fill(); c.restore();
  }
  A.cam = T; A.topOn = true;
  try { if (A.drill) drawDrill(c, S2); drawCoach(c, S2, F2); drawBalls(c, S2, F2); } finally { A.cam = cam; A.topOn = false; }
}
// the stroke in the top view: the ball and the lines under it, in a column beside the table (wrapped to its width)
function coachStrokeCol(c, Bx, st, n, pa) {
  const R = 24, shot = pa && pa.shot || 'pot', what = { pot: 'Pot the ' + n, bank: 'Bank the ' + n, kick: 'Kick at the ' + n, kick2: 'Kick at the ' + n + ', 2 rails', safety: 'Safety on the ' + n }[shot] || 'The ' + n;
  const why = coachWhy(pa, st, n), note = pa && pa.safe ? 'Safe option: the thin blue line' : st.jacked ? 'cue raised: keep it simple' : st.cheat ? 'cheat the pocket: hit it a little ' + st.cheat : pa && pa.tight && pa.tight.length ? 'tight past the ' + pa.tight.join(' and the ') : bzGet() ? '' : 'table not checked: run Table check';
  const lines = [[what, '700 14px', 'rgba(244,241,232,.97)'], [coachTipWords(st), '700 14px', '#ffd27a'], [powerWord(st), '700 14px', '#ffd27a'], [why, '500 11px', 'rgba(244,241,232,.8)'], [note, '500 11px', 'rgba(255,210,122,.75)']].filter(l => l[0]);
  const wrap = (t, font) => { c.font = font + ' system-ui, -apple-system, sans-serif'; const out = []; let cur = ''; for (const wd of t.split(' ')) { const tr = cur ? cur + ' ' + wd : wd; if (c.measureText(tr).width > Bx.w - 16 && cur) { out.push(cur); cur = wd; } else cur = tr; } if (cur) out.push(cur); return out; };
  const rows = []; for (const [t, f, col] of lines) for (const r of wrap(t, f)) rows.push([r, f, col, parseInt(f.split(' ')[1])]);
  const h = 2 * R + 20 + rows.reduce((a, r) => a + r[3] + 4, 0);
  c.fillStyle = 'rgba(255,255,255,.04)'; c.beginPath(); c.roundRect ? c.roundRect(Bx.x, Bx.y, Bx.w, h, 14) : c.rect(Bx.x, Bx.y, Bx.w, h); c.fill();
  const x = Bx.x + 8 + R, y = Bx.y + 8 + R;
  c.fillStyle = 'rgba(244,241,232,.95)'; c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(11,16,20,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x - R, y); c.lineTo(x + R, y); c.moveTo(x, y - R); c.lineTo(x, y + R); c.stroke();
  for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(x, y, k * R / 6, 0, Math.PI * 2); c.setLineDash(k === 3 ? [3, 3] : []); c.strokeStyle = k === 3 ? 'rgba(208,58,47,.45)' : 'rgba(11,16,20,.2)'; c.stroke(); c.setLineDash([]); }
  const tv = st.tipsV != null ? st.tipsV : Math.round((st.tip || 0) / 0.17), tk = st.tips || 0;
  c.fillStyle = 'rgba(40,90,200,.85)'; c.beginPath(); c.arc(x + tk * R / 6, y - tv * R / 6, Math.max(4, R * 0.15), 0, Math.PI * 2); c.fill(); c.strokeStyle = 'rgba(11,16,20,.6)'; c.stroke();
  let ty = Bx.y + 2 * R + 16; c.textAlign = 'left'; c.textBaseline = 'top';
  for (const [t, f, col, px] of rows) { c.font = f + ' system-ui, -apple-system, sans-serif'; c.fillStyle = col; c.fillText(t, Bx.x + 8, ty); ty += px + 4; }
}
// the balls in the top view: each in its colour, a banded ball white with its colour round the middle, lit from above
function topBalls(c, items) {
  for (const it of items) {
    if (it.b.state === 'hidden' || it.b.state === 'pending') { c.globalAlpha = 0.35; }
    const n = it.b.num, r = it.r - 1, [x, y] = it.s, base = n == null ? '#9aa4aa' : BALLCOL[n];
    c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = r * 0.6; c.shadowOffsetY = r * 0.25;
    c.fillStyle = n != null && n > 8 ? '#f4f1e8' : base; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.restore();
    if (n != null && n > 8) { c.save(); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.clip(); c.fillStyle = base; c.fillRect(x - r, y - r * 0.55, 2 * r, r * 1.1); c.restore(); }
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    if (n !== 0) { c.fillStyle = 'rgba(250,248,240,.95)'; c.beginPath(); c.arc(x, y, r * 0.48, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#111'; c.font = '700 ' + Math.max(8, Math.round(r * 0.62)) + 'px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n == null ? '?' : String(n) + (it.b.sure ? '' : '?'), x, y + 0.5); }
    c.globalAlpha = 1;
  }
}

// ---------- coaching test (V3.10, owner Nov 9) ----------
// Small runouts with the 9 always on; the player shoots the lowest ball first whatever the plan says (the plan is being
// tested). While the balls rest: the planner (src/v3/coach.js, in a background worker) on the balls named for sure, and on
// the screen, lightly: a ring round the pocket for the ball to shoot, for the next and for the one after, each in that
// ball's colour; the zone for the next ball (green: the right side, red: the wrong side, grey: a ball in the way, yellow:
// harder); the cue ball's way from this shot into the green. After the shot: where the cue ball stopped against that zone,
// in the shot's row, the log (coach_plan, coach_shot) and the shot's words. No buttons.
const CO = { sig: '', plan: null, balls: null, busy: false, worker: null, id: 0, atStart: null, poly: null, fits: new Map() };
$('#rejectBtn').onclick = () => coachReject();
// the planner with the physics simulation (core.js) in a worker (V3.11); V3.25: the same code reads back each coached
// stroke (COACH.fitStroke), in a second worker so the next plan is not kept waiting
const coachSrc = () => 'const clamp=' + clamp.toString() + ';' + stepBall.toString() + cushion.toString() + simulate.toString() + 'const COACH=(' + coachFactory.toString() + ')(simulate);onmessage=e=>{const d=e.data;if(d.fit){let f=null;try{f=COACH.fitStroke(d.fit.balls,d.fit.P,d.fit.An,d.fit.plan,d.fit.obs,d.fit.opts);}catch(x){f={error:String(x)};}postMessage({id:d.id,fit:f});return;}let r=null;try{r=COACH.plan(d.balls,d.P,d.opts);}catch(x){r={error:String(x)};}postMessage({id:d.id,r});};';
function coachWorker() {
  if (CO.worker !== null) return CO.worker;
  try {
    CO.worker = new Worker(URL.createObjectURL(new Blob([coachSrc()], { type: 'text/javascript' })));
    CO.worker.onmessage = e => coachDone(e.data.id, e.data.r);
    CO.worker.onerror = e => { dbg('error', { m: 'coach worker ' + String(e && e.message || '').slice(0, 100) }); CO.worker = false; CO.busy = false; };
  } catch (e) { CO.worker = false; dbg('error', { m: 'coach worker ' + String(e).slice(0, 100) }); }
  return CO.worker;
}
function fitWorker() {
  if (CO.fitW !== undefined && CO.fitW !== null) return CO.fitW;
  try { CO.fitW = new Worker(URL.createObjectURL(new Blob([coachSrc()], { type: 'text/javascript' }))); CO.fitW.onmessage = e => fitDone(e.data.id, e.data.fit);
    CO.fitW.onerror = e => { dbg('error', { m: 'fit worker ' + String(e && e.message || '').slice(0, 100) }); CO.fitW = false; }; } catch (e) { CO.fitW = false; }
  return CO.fitW;
}
function coachLayout() {
  // the balls on the table: named for sure (the cue ball and 1-9) at rest; unnamed ones still count as balls in the way
  const bs = A.tk.balls().filter(b => b.state === 'rest' || b.state === 'hidden');
  const cue = bs.find(b => b.num === 0 && b.sure);
  // no cue ball on the table after a scratch: ball in hand (V3.11), planned with the cue ball placed
  if (!cue && !(CO.scratchT && A.tk.S.t - CO.scratchT < 120)) return null;
  const out = []; for (const b of bs) if (b.num !== 0) out.push({ n: b.num != null && b.sure ? b.num : 100 + b.key, x: +b.x.toFixed(1), y: +b.y.toFixed(1) }); else if (b === cue) out.push({ n: 0, x: +b.x.toFixed(1), y: +b.y.toFixed(1) });
  if (!out.some(b => b.n > 0 && b.n < 100)) return null;
  const nums = out.filter(b => b.n < 100).map(b => b.n); if (new Set(nums).size !== nums.length) return null; // a number twice: wait
  return out;
}
function coachLook() {
  // (V4.5: no plan while the rack is being set up, nor for the break that follows it)
  if (A.rackOver || A.rackBreak) return;
  const tk = A.tk; if (tk.S.phase !== 'still' || tk.balls().some(b => b.state === 'moving' || b.state === 'pending')) return;
  const bs = coachLayout(); if (!bs) return;
  // plan again only when the set of balls changed or one moved more than 1.2 in from where the plan had it (Nov 9, 19:32:
  // 145 plans in 25 shots, the positions' jitter crossing a rounding line)
  const sig = bs.map(b => b.n).sort((a, b) => a - b).join(',');
  if (CO.busy) return;
  if (sig === CO.sig && CO.pending && bs.every(b => CO.pending.some(q => q.n === b.n && Math.hypot(q.x - b.x, q.y - b.y) < 1.2))) return;
  CO.sig = sig; CO.busy = true; CO.pending = bs; const id = ++CO.id;
  const P = JSON.parse(JSON.stringify(A.P)); // the whole table: size, pockets, cloth and cushions (the physics needs them)
  const w = coachWorker();
  const opts = Object.assign({ inHand: !bs.some(b => b.n === 0) }, coachOpts());
  if (w) w.postMessage({ id, balls: bs, P, opts });
  else setTimeout(() => { let r = null; try { r = COACH.plan(bs, P, Object.assign({ step: 2 }, opts)); } catch (e) { r = { error: String(e) }; } coachDone(id, r); }, 0);
}
function coachDone(id, r) {
  CO.busy = false; if (id !== CO.id) return;
  if (!r || r.error) { if (r && r.error) dbg('error', { m: 'coach ' + r.error.slice(0, 120), balls: CO.pending, opts: coachOpts() }); CO.plan = null; return; }
  CO.plan = r; CO.balls = CO.pending; CO.poly = null; // (V4.8: no Reject plan button: the coach watches, and nothing is pressed in play)
  const cnt = { green: 0, red: 0, blocked: 0 }; if (r.cells) for (const v of r.cells) { if (v === 1) cnt.green++; else if (v === 3) cnt.red++; else if (v === 4) cnt.blocked++; }
  dbg('coach_plan', { posSd: coachOpts().posSd, order: r.order, A: r.A, B: r.B, C: r.C, inHand: !!r.inHand, noShot: r.noShot || null, spot: r.spot && r.spot.map(r1), path: r.path ? { shot: r.path.shot, kind: r.path.kind, cut: r.path.cut, stroke: r.path.stroke || null, make: r.path.make, next: r.path.next, legal: r.path.legal, opp: r.path.opp, alt: r.path.alt || null, alts: r.path.alts || null, n: (r.path.pts || []).length, end: r.path.p && r.path.p.map(r1) } : null, route: r.route ? { kind: r.route.kind, s: r.route.s } : null, fan: r.zoneFan ? { g: r.zoneFan.g, y: r.zoneFan.y, phi: r.zoneFan.phi, s: r.zoneFan.s, onLine: r.zoneFan.onLine, r0: r.zoneFan.r0, r1: r.zoneFan.r1, rm: r.zoneFan.rm, q0: r.zoneFan.q0, qmax: r.zoneFan.qmax } : null, target: r.target ? r.target.map(r1) : null, tight: r.path && r.path.tight || null, thin: r.path ? r.path.fanThin : null, cells: cnt, ms: r.ms, balls: CO.balls });
}
// the player rejects the plan on the screen (owner, Nov 9: "this isn't realistic"): everything the plan was made from and a
// picture of the table, for the review (was a ball or the table read wrong, or was the plan wrong); the next shot's row says so
function coachReject() {
  const p = CO.plan; if (!p) return; CO.rejected = (CO.rejected || 0) + 1; const nm = 'reject-' + String(CO.rejected).padStart(3, '0') + '.jpg';
  jpeg(960).then(b => setPic(nm, b)).catch(() => { });
  dbg('coach_reject', { pic: nm, order: p.order, A: p.A, B: p.B, C: p.C, inHand: !!p.inHand, noShot: p.noShot || null, spot: p.spot && p.spot.map(r1), path: p.path ? { shot: p.path.shot, stroke: p.path.stroke, make: p.path.make, next: p.path.next, legal: p.path.legal, opp: p.path.opp, ghost: p.path.ghost && p.path.ghost.map(r1), end: p.path.p && p.path.p.map(r1), alts: p.path.alts || null } : null, balls: CO.balls });
  CO.rejectedPlan = p; toast('Plan rejected: saved with a picture for the review');
}
function coachShotStart() { CO.atStart = CO.plan && CO.sig ? { plan: CO.plan, balls: CO.balls } : null; }
function coachShotEnd(sh, row, row1) {
  const st = CO.atStart; CO.atStart = null; if (!st) return;
  const p = st.plan, cueAfter = (sh.after || []).find(b => b.key === sh.cueKey) || (sh.after || []).find(b => b.num === 0);
  const madeA = row.made.find(m => m.num === p.A.n), at = cueAfter ? [cueAfter.rx != null ? cueAfter.rx : cueAfter.x, cueAfter.ry != null ? cueAfter.ry : cueAfter.y] : null;
  // (V3.25: where it stopped against the zone's fan, green or yellow side; the grid's band, cell, for the next shot's %)
  const c = { An: p.A.n, order: p.order, plan: { A: p.A.pocket, B: p.B && p.B.pocket, C: p.C && p.C.pocket }, lowestFirst: (sh.firstNum != null ? sh.firstNum : sh.firstFol) == null ? null : (sh.firstNum != null ? sh.firstNum : sh.firstFol) === p.A.n, madeA: !!madeA, pocketA: madeA ? madeA.pocket : null,
    cueAt: at && at.map(r1), zone: !!p.zoneFan, landed: at && p.zoneFan && madeA ? COACH.fanGrade(p.zoneFan, at[0], at[1]) || 'out' : null, cell: at && p.cells ? COACH.gradeAt(p, at[0], at[1]) : null, spot: p.spot && p.spot.map(r1), scratch: !!sh.scratch,
    stroke: p.path && p.path.stroke || null, shot: p.path && p.path.shot || null, make: p.path && p.path.make, next: p.path && p.path.next, rejected: CO.rejectedPlan === p };
  // the planned shot's geometry (for the player's own percentages later: cut, cue ball to object ball, object ball to pocket)
  { const a0 = st.balls && st.balls.find(b => b.n === p.A.n), cb = st.balls && st.balls.find(b => b.n === 0), pk = p.A.pocket != null ? A.P.pockets[p.A.pocket] : null, g = p.path && p.path.ghost;
    if (a0 && cb && pk && g) { const u = [pk.x - a0.x, pk.y - a0.y], v = [g[0] - cb.x, g[1] - cb.y], lu = Math.hypot(u[0], u[1]), lv = Math.hypot(v[0], v[1]);
      c.geo = { cut: Math.round(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv || 1)))) * 180 / Math.PI), d1: Math.round(lv), d2: Math.round(lu), pocket: p.A.pocket }; } }
  // the cue ball's real path against the planned one (owner, Nov 9): the angle it came off the object ball, how far it went,
  // where it stopped. Off by much with the ball made: the cut, the contact, the pocket cheated, the spin or the speed differed
  // from the plan (the table read wrong, or the stroke); in the log for the review and short in the shot's words
  const real = (sh.paths || []).find(q => q.key === sh.cueKey), plan = p.path && p.path.pts && p.path.pts.length > 3 ? p.path.pts : null;
  if (real && plan && real.p.length > 3) {
    const rp = real.p.map(q => [q[1], q[2]]), g = p.path.ghost, near = rp.reduce((bi, q, i) => Math.hypot(q[0] - g[0], q[1] - g[1]) < Math.hypot(rp[bi][0] - g[0], rp[bi][1] - g[1]) ? i : bi, 0);
    const along = (pts, i0, d) => { let s0 = 0; for (let i = i0 + 1; i < pts.length; i++) { s0 += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s0 >= d) return pts[i]; } return pts[pts.length - 1]; };
    const plen = pts => { let s0 = 0; for (let i = 1; i < pts.length; i++) s0 += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s0; };
    if (Math.hypot(rp[near][0] - g[0], rp[near][1] - g[1]) < 5) {
      const a1 = along(rp, near, 8), a0 = along(plan, 0, 8), ra = Math.atan2(a1[1] - rp[near][1], a1[0] - rp[near][0]), pa = Math.atan2(a0[1] - plan[0][1], a0[0] - plan[0][0]);
      let da = (ra - pa) * 180 / Math.PI; while (da > 180) da -= 360; while (da < -180) da += 360;
      const ratio = plen(rp.slice(near)) / Math.max(1, plen(plan)), end = p.path.p;
      c.compare = { angle: Math.round(da), travel: r2(ratio), stopOff: end && at ? r1(Math.hypot(at[0] - end[0], at[1] - end[1])) : null, powerSeen: p.path.stroke ? r1(p.path.stroke.power * Math.sqrt(ratio)) : null };
      dbg('coach_compare', Object.assign({ n: sh.n, made: !!madeA }, c.compare));
      // (V4.1, owner Dec 27 20:16: the coach learns the player's touch from where the cue ball really went: how far it
      // travelled after the object ball against the plan's way. Travel goes about with the speed squared, so the speed the
      // player's word really gave, in the simulation's terms, is the plan's speed times the root of the ratio; over the
      // speed that word has for a player of the simulation's own touch, it is the player's touch for that shot)
      const sk = p.path.stroke; // (V4.3: only a ball made in the plan's pocket: on Dec 27 13:35 misses and other pockets gave ratios of 4, from another shot)
      if (sk && sk.wordBase > 0 && sk.mph > 0 && plen(plan) >= 8 && !sh.scratch && madeA && madeA.pocket === p.A.pocket && ['pot', 'bank'].includes(p.path.shot)) coachTouchAdd(sh.n, sk.mph * Math.sqrt(ratio) / sk.wordBase, ratio);
    }
  }
  // where it stopped against the perfect spot: long or short along the way the plan had the cue ball going there, and to the side
  const tgt = p.path && p.path.p || p.target || p.spot; // (V4.1: against where the planned stroke ends, the ring drawn, not the zone's middle)
  if (at && tgt && !sh.scratch && p.path && p.path.shot !== 'safety') {
    const way = (p.path.pts || []).concat([tgt]); let u = null;
    for (let i = way.length - 2; i >= 0 && !u; i--) { const d = [tgt[0] - way[i][0], tgt[1] - way[i][1]], l = Math.hypot(d[0], d[1]); if (l > 3) u = [d[0] / l, d[1] / l]; }
    const d = [at[0] - tgt[0], at[1] - tgt[1]];
    c.stop = { off: r1(Math.hypot(d[0], d[1])), along: u ? r1(d[0] * u[0] + d[1] * u[1]) : null, side: u ? r1(d[1] * u[0] - d[0] * u[1]) : null };
  }
  if (sh.scratch) CO.scratchT = A.tk.S.t; // ball in hand next
  // V4.4 (owner, Dec 27 22:32: the coach does not lean toward the player's choices; it should "understand why the player did
  // something different, or understand if it was a mistake. It could be that the player tried to do what the coach suggested
  // and failed"): did the player play the plan's shot? The object ball's first way (or the pocket it went in) against the
  // pocket the plan chose: 'plan' when it went in that pocket or set off within 12 degrees of it, 'other' when it went in or
  // set off toward another pocket, or the first ball hit was not the plan's. Logged for the review; it changes nothing.
  if (p.path && p.path.shot !== 'safety' && p.A.pocket != null) {
    const obp = (sh.paths || []).find(q => q.num === p.A.n), pk0 = A.P.pockets[p.A.pocket]; let toward = null;
    if (madeA && madeA.pocket != null) toward = madeA.pocket;
    else if (obp && obp.p.length >= 3) { const a = obp.p[0], b = obp.p[Math.min(obp.p.length - 1, 3)], da = Math.atan2(b[2] - a[2], b[1] - a[1]); let bd = 1e9;
      A.P.pockets.forEach((pk, i) => { let d = Math.abs(Math.atan2(pk.y - a[2], pk.x - a[1]) - da) % (2 * Math.PI); d = Math.min(d, 2 * Math.PI - d); if (d < bd) { bd = d; toward = d < 12 * Math.PI / 180 ? i : null; } }); }
    if (p.path.shot !== 'pot' && !madeA) toward = null; // (a bank or kick's object ball sets off toward a cushion, not the pocket)
    c.tried = c.lowestFirst === false || (sh.firstNum != null && sh.firstNum !== p.A.n) ? 'other' : toward == null ? null : toward === p.A.pocket ? 'plan' : 'other';
    if (c.tried === 'other' && toward != null) c.otherPocket = toward;
    dbg('coach_diverge', { n: sh.n, tried: c.tried, plan: p.A.pocket, toward, made: !!madeA, landed: c.landed || null, shot: p.path.shot, name: p.path.stroke && p.path.stroke.name });
    if (madeA && madeA.pocket !== p.A.pocket) c.own = true; void pk0;
  }
  // for the review after the session (V4.3, owner Dec 27 22:03: "the coach looks at what it thinks you should have done versus
  // what you did. Give the why"): the balls before, the planned cue ball's way, the ghost ball, the why, kept small
  { const thin = (q, k) => { if (!q || !q.length) return null; const o = []; const st0 = Math.max(1, Math.ceil(q.length / k)); for (let i = 0; i < q.length; i += st0) o.push(q[i].map(r1)); const z = q[q.length - 1]; o.push(z.map(r1)); return o; };
    c.rv = { balls: (st.balls || []).map(b => [b.n, r1(b.x), r1(b.y)]), pts: thin(p.path && p.path.pts, 30), pre: thin(p.path && p.path.pre, 12), ghost: p.path && p.path.ghost ? p.path.ghost.map(r1) : null, end: p.path && p.path.p ? p.path.p.map(r1) : null,
      why: p.path && p.path.stroke ? coachWhy(p.path, p.path.stroke, p.A.n) : '', words: p.path && p.path.stroke ? coachTipWords(p.path.stroke) + ' · ' + powerWord(p.path.stroke) : '', B: p.B ? p.B.n : null,
      make: p.path ? p.path.make : null, next: p.path ? p.path.next : null, sim: p.path && p.path.sim || null, alts: p.path && p.path.alts || null, safe: !!(p.path && p.path.safe), missOpp: p.path ? p.path.missOpp : null }; }
  // (V4.4: a shot set up again from the review, "Set it up": the same balls within 3 in each, from the last 3 days)
  try { const rt = A.retry || JSON.parse(localStorage.getItem(KEY + '.retry') || 'null'), bs = st.balls || [];
    if (rt && Date.now() - rt.t < 3 * 864e5 && rt.balls.length === bs.length && rt.balls.every(q => bs.some(b => b.n === q[0] && Math.hypot(b.x - q[1], b.y - q[2]) < 3))) { c.retryOf = { sid: rt.sid, n: rt.n }; dbg('coach_retry', { n: sh.n, of: c.retryOf }); } } catch (e) { }
  // (V4.7: the shot's family: the coach's own, or for his own way the coach's best plan for the pocket he went for)
  try { const alt = c.tried === 'other' && c.otherPocket != null && p.path && p.path.alts ? p.path.alts.find(a => a.pocket === c.otherPocket && a.kind === 'pot') : null;
    c.fam = c.tried === 'plan' ? p.path && p.path.stroke && p.path.stroke.fam : alt ? alt.fam : null; if (c.fam && c.tried) famAdd(c.fam, c.madeA, c.tried === 'plan' && (c.landed === 'green' || c.landed === 'yellow'), 'game'); } catch (e) { }
  c.shown = !coachQuiet(); // (V4.8: whether he saw the plan; watched, his speed is not judged against a plan he never saw)
  row1.coach = c; dbg('coach_shot', Object.assign({ n: sh.n }, c)); setTimeout(() => coachSay(c), 2300);
  fitStart(sh, p, c, st.balls);
}
// V3.25 (owner, Nov 18): the stroke the player really played, read back from the balls' ways (COACH.fitStroke), against the
// plan's: overcut or undercut on a miss, too hard or soft, more or less draw or follow, said big after the shot. Only for a
// planned pot or bank on the ball planned, hit first, no scratch, the cue ball where the plan had it. Said once the shot's
// late calls are in (2.2 s after its end: a ball found in late changes a miss to a make).
function fitStart(sh, p, c, planBalls) {
  const st = p.path && p.path.stroke; if (!st || !['pot', 'bank'].includes(p.path.shot) || !c.lowestFirst || sh.scratch) return;
  const before = sh.before || [], seen = new Set(), balls = [];
  for (const b of before) { let n = b.num === 0 ? 0 : b.num != null ? b.num : 100 + b.key; if (seen.has(n)) n = 100 + b.key; seen.add(n); balls.push({ n, x: b.rx != null ? b.rx : b.x, y: b.ry != null ? b.ry : b.y }); }
  const cue = balls.find(b => b.n === 0), cueP = planBalls && planBalls.find(b => b.n === 0);
  if (!cue || !balls.some(b => b.n === p.A.n) || (cueP && Math.hypot(cue.x - cueP.x, cue.y - cueP.y) > 2.5)) { dbg('coach_fit', { n: sh.n, skip: !cue ? 'no cue ball' : 'not where planned' }); return; }
  const cb = (sh.paths || []).find(q => q.key === sh.cueKey) || (sh.paths || []).find(q => q.num === 0), ob = (sh.paths || []).find(q => q.num === p.A.n);
  if (!cb || cb.p.length < 2) return;
  const plan = { v: st.mph * 17.6, a: st.side || 0, b: st.tip || 0, pk: p.A.pocket, speed: st.speed }, made = c.madeA ? c.pocketA : null;
  const job = { balls, P: Object.assign(JSON.parse(JSON.stringify(A.P)), clothRoll() ? { rollDec: clothRoll() } : {}), An: p.A.n, plan, obs: { ob: ob ? ob.p.map(z => [z[1], z[2]]) : [], cb: cb.p.map(z => [z[1], z[2]]), cbT: cb.p.map(z => z[0]), made }, opts: { railMu: coachOpts().railMu } };
  const rec = { n: sh.n, t: Date.now(), c, plan, fan: p.zoneFan, job }; CO.fits.set(sh.n, rec); for (const k of CO.fits.keys()) if (k < sh.n - 4) CO.fits.delete(k);
  const w = fitWorker(); if (w) w.postMessage({ id: sh.n, fit: job });
  else setTimeout(() => { let f = null; try { f = COACH.fitStroke(job.balls, job.P, job.An, job.plan, job.obs, job.opts); } catch (e) { f = { error: String(e) }; } fitDone(sh.n, f); }, 50);
}
function fitDone(n, f) {
  const rec = CO.fits.get(n); if (!rec || rec.done) return; rec.fit = f;
  const wait = 2200 - (Date.now() - rec.t); if (wait > 0) { setTimeout(() => fitDone2(rec), wait); return; } fitDone2(rec);
}
function fitDone2(rec) {
  if (rec.done) return; rec.done = true; const f = rec.fit, c = rec.c;
  if (!f || f.error) { dbg('coach_fit', { n: rec.n, error: f && f.error ? f.error.slice(0, 120) : 'none' }); return; }
  // (a late call may have changed the miss to a make, and its pocket: the cut said only for a real miss)
  const w = COACH.strokeWords(c.madeA ? Object.assign({}, f, { cut: null }) : f, rec.plan, c.madeA, (coachOpts().speeds || [1.6, 3.2, 6]).map(v => v * ((c.stroke && c.stroke.sg) || 1)));
  c.fit = { v: f.v, mph: f.mph, b: f.b, aim: f.aim, err: f.err, obErr: f.obErr, cut: c.madeA ? null : f.cut, need: f.need, sure: f.sure, words: w.words };
  dbg('coach_fit', Object.assign({ n: rec.n, made: c.madeA, landed: c.landed, plan: { mph: +(rec.plan.v / 17.6).toFixed(1), b: rec.plan.b, a: rec.plan.a, speed: rec.plan.speed } }, f, { words: w.words }));
  coachCalAdd(rec, f);
  // (V4.1: the big words are said from coachShotEnd's timer; the read-back only adds the cut of a miss)
}
// said big (owner, Nov 17: words are hard to read from the TV): the first line where it ended, the second what the stroke did
// After the shot, big and short (V4.1, owner Dec 27 20:15-20:17: "nobody can read" quarter diamonds and percentages; say
// "way too hard", "a little soft", like a coach would, concise and brief): the pot, then the speed from how far the cue ball
// really went against the plan's way (c.compare.travel), then the position. Said 2.3 s after the shot, once late calls are in.
function touchWord(q) { return q == null ? null : q >= 1.6 ? 'Way too hard' : q >= 1.2 ? 'A little too hard' : q > 0.83 ? 'Good speed' : q > 0.6 ? 'A little soft' : 'Way too soft'; }
// V4.4 (owner, Dec 27 23:10: "you click coaching in the UI, and then you put live coach or coaching review. If it's coaching
// review, then you only get the 2D table view ... the balls on the table, and you get the result"): in Coaching review the
// coach plans every shot in the background and shows nothing during play; after the session each shot is reviewed
// (V4.7, owner Dec 28 00:34: one coach, not modes: the plan before each shot, and the review after; the quiet style is gone)
const coachQuiet = () => A.mode === 'coach' && !A.livePlan; // (V4.7.1: the coach watches by default; the live plan is a choice on the home screen)
function coachSay(c) {
  if (!c || A.mode !== 'coach' || A.stest || c.shot === 'safety' || coachQuiet()) return;
  const cut = c.fit && c.fit.cut, q = c.compare ? c.compare.travel : null, tw = c.madeA || cut ? touchWord(q) : null;
  const top = !c.madeA ? ['Missed' + (cut === 'overcut' ? ': hit it fuller' : cut === 'undercut' ? ': hit it thinner' : ''), 'no'] : c.landed === 'green' ? ['Good shape', 'ok'] : c.landed === 'yellow' ? ['Shape, just', 'mid'] : c.landed === 'out' ? ['Made, no shape', 'out'] : ['Made', 'ok'];
  const low = tw ? tw + (q >= 1.2 ? ': softer next time' : q <= 0.83 ? ': a bit more stroke' : '') : '';
  const el = $('#coachSay'); if (!el) return; el.className = top[1]; el.innerHTML = '<b>' + top[0] + '</b>' + (low ? '<span>' + low + '</span>' : ''); el.hidden = false;
  clearTimeout(CO.sayT); CO.sayT = setTimeout(() => { el.hidden = true; }, 5000);
}
// a ball found in late (V3.25: Nov 17 22:50 had five planned balls found in late, each first said "outside the zone"): the
// shot's coaching row made, and where the cue ball stopped graded
function coachLate(n) {
  if (A.mode !== 'coach') return;
  // (Dec 27 18:27 shot 19, flagged by the owner: the 5 went in on shot 18 but was found in 18 s late, after shot 19 was
  // played, and shot 19's plan kicked at a 5 that was gone): a later shot planned with that ball still on the table is
  // marked, and its review does not judge it
  if (n.num != null) for (const r of A.sess.shots) { const q = r.coach; if (r.n > n.n && q && q.rv && (q.rv.balls || []).some(b => b[0] === n.num)) { q.stale = n.num; dbg('coach_stale', { n: r.n, num: n.num }); } } const rec = CO.fits.get(n.n), row = A.sess && A.sess.shots.find(s => s.n === n.n), c = row && row.coach; if (!c || c.madeA || n.num !== c.An) return;
  c.madeA = true; c.pocketA = n.pocket != null ? n.pocket : null; const fan = rec ? rec.fan : null; if (fan && c.cueAt) c.landed = COACH.fanGrade(fan, c.cueAt[0], c.cueAt[1]) || 'out';
  dbg('coach_late', { n: n.n, landed: c.landed });
}
// the pockets for this ball, the next and the one after (V3.14.1, owner Nov 10: the rings were big and piled on the rest):
// a dot on the pocket and a short line out away from the table to the ball's number on its colour. Several balls on one
// pocket each get their own line, spread out and in shot order from left to right on the screen.
function coachPockets(c, S2, F, pk, bs) {
  const L = A.P.L, W = A.P.W, ox = pk.x < L * 0.25 ? -1 : pk.x > L * 0.75 ? 1 : 0, oy = pk.y < W / 2 ? -1 : 1;
  const o = S2(A.cam.proj(pk.x, pk.y, 0)), q = S2(A.cam.proj(pk.x + ox * 6, pk.y + oy * 6, 0));
  let ux = q[0] - o[0], uy = q[1] - o[1]; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
  const n = bs.length, spread = 34 * Math.PI / 180, len = 34, ends = [];
  for (let k = 0; k < n; k++) { const a = (k - (n - 1) / 2) * spread, ca = Math.cos(a), sa = Math.sin(a); ends.push([o[0] + (ux * ca - uy * sa) * len, o[1] + (ux * sa + uy * ca) * len]); }
  ends.sort((a, b) => a[0] - b[0]);
  if (F) for (const e of ends) { e[0] = Math.max(F.x + 10, Math.min(F.x + F.w - 10, e[0])); e[1] = Math.max(F.y + 10, Math.min(F.y + F.h - 10, e[1])); }
  bs.forEach((b, k) => {
    const e = ends[k], col = BALLCOL[b.n] || '#eaf1f4';
    c.beginPath(); c.moveTo(o[0], o[1]); c.lineTo(e[0], e[1]); c.lineWidth = 3.4; c.strokeStyle = 'rgba(11,16,20,.55)'; c.stroke(); c.lineWidth = 1.8; c.strokeStyle = col; c.stroke();
    c.beginPath(); c.arc(e[0], e[1], 8, 0, Math.PI * 2); c.fillStyle = col; c.fill(); c.lineWidth = 1.2; c.strokeStyle = 'rgba(11,16,20,.7)'; c.stroke();
    const h = parseInt(col.slice(1), 16), lum = 0.299 * (h >> 16) + 0.587 * (h >> 8 & 255) + 0.114 * (h & 255);
    c.font = '700 10px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = lum > 140 ? '#16181b' : '#f4f1e8'; c.fillText(String(b.n), e[0], e[1] + 0.5);
  });
  c.beginPath(); c.arc(o[0], o[1], 3.2, 0, Math.PI * 2); c.fillStyle = n === 1 ? (BALLCOL[bs[0].n] || '#eaf1f4') : '#f4f1e8'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = 'rgba(11,16,20,.7)'; c.stroke();
}
function drawCoach(c, S2, F) {
  // each part on its own: one bad number must not take the rest of the plan off the screen (Nov 8 20:24: the cone's radius was
  // not a number, the canvas threw every frame and the lines, the band and the stroke box never showed)
  try { drawCoach1(c, S2, F); } catch (e) { c.restore(); if (!CO.drawErr) { CO.drawErr = 1; dbg('error', { m: 'coach draw ' + String(e && e.message || e).slice(0, 120) }); } }
}
function drawCoach1(c, S2, F) {
  const p = CO.plan; if (!p || A.stest || coachQuiet()) return; // (a stroke test: nothing planned on the screen; V4.4 Coaching review: nothing during play)
  // the plan stays on the screen through the shot and until the next one is made, faint (owner, Nov 9: to see the cue ball's
  // real path against the planned one and the zone): full while the balls are still where the plan had them
  const now = A.tk.balls(), same = CO.balls && !CO.balls.some(b => b.n < 100 && !now.some(t => t.num === b.n && Math.hypot(t.x - b.x, t.y - b.y) < 1.5));
  const faint = A.tk.S.phase === 'shot' || !same; c.save(); c.globalAlpha = faint ? 0.42 : 1;
  const poly = (q, z = 0) => { c.beginPath(); q.forEach((v, i) => { const a = S2(A.cam.proj(v[0], v[1], z)); i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); }); c.closePath(); };
  const sh = p.shapes, safety = p.path && p.path.shot === 'safety';
  if (sh && !safety) { // (no zone for a safety: the next shot is the other player's)
    // the zone (V3.18, owner Nov 10: long, to show how good it is further out and how it narrows nearer the ball): a fan
    // from the next ball in rings along the good stretch of its line; no outlines. V3.25 (owner, Nov 18): the line is the
    // ideal one, green on its correct side (more angle on the next ball), yellow on the other (less angle, still workable,
    // to straight in); nothing past them. Each ring a little lighter further out. The target, where this stroke sends the
    // cue ball, is the white ring below.
    const fz = p.zoneFan, fin = q => q && q.length > 2 && q.every(v => isFinite(v[0]) && isFinite(v[1]));
    if (fz && fz.rings) {
      fz.rings.forEach((g, k) => { const a = (0.62 - 0.22 * k / Math.max(1, fz.rings.length - 1)).toFixed(2);
        if (fin(g.green)) { poly(g.green); c.fillStyle = 'rgba(46,204,113,' + a + ')'; c.fill(); }
        if (fin(g.yellow)) { poly(g.yellow); c.fillStyle = 'rgba(241,196,15,' + a + ')'; c.fill(); } });
      const l0 = S2(A.cam.proj(fz.line[0][0], fz.line[0][1], 0)), l1 = S2(A.cam.proj(fz.line[1][0], fz.line[1][1], 0));
      c.lineWidth = 2.6; c.strokeStyle = 'rgba(11,16,20,.35)'; c.beginPath(); c.moveTo(l0[0], l0[1]); c.lineTo(l1[0], l1[1]); c.stroke();
      c.lineWidth = 1.3; c.strokeStyle = 'rgba(244,241,232,.9)'; c.stroke();
    }
  }
  // (V3.22, owner Nov 16: the thin/thick band was too crowded and is gone: the aim line, the object ball's line, the cue
  // ball's line, and any other ball the stroke will move)
  // other balls the stroke moves (the cue ball or the object ball runs into them): each in its own colour, dashed, from where
  // it is to where it ends, a small ring there (or into the pocket)
  if (p.path && p.path.others && p.path.others.length) {
    for (const o of p.path.others) {
      if (!o.pts || o.pts.length < 2) continue; const col = BALLCOL[o.n] || '#eaf1f4';
      c.beginPath(); o.pts.forEach((q, i) => { const a = S2(A.cam.proj(q[0], q[1], A.P.R)); i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); });
      c.setLineDash([5, 4]); c.lineWidth = 2.6; c.strokeStyle = 'rgba(11,16,20,.45)'; c.stroke(); c.lineWidth = 1.3; c.strokeStyle = col; c.stroke(); c.setLineDash([]);
      const e = o.pts[o.pts.length - 1], a = S2(A.cam.proj(e[0], e[1], A.P.R)), r = Math.max(3, Math.abs(S2(A.cam.proj(e[0] + A.P.R, e[1], A.P.R))[0] - a[0]));
      if (!o.in) { c.beginPath(); c.arc(a[0], a[1], r, 0, Math.PI * 2); c.lineWidth = 1.3; c.strokeStyle = col; c.stroke(); }
    }
  }
  // ball in hand (after a scratch): where to put the cue ball, and its line to the ghost ball
  if (p.inHand && p.spot) {
    const a = S2(A.cam.proj(p.spot[0], p.spot[1], A.P.R));
    if (p.path && p.path.ghost) { const gh = S2(A.cam.proj(p.path.ghost[0], p.path.ghost[1], A.P.R)); c.setLineDash([4, 4]); c.lineWidth = 1.2; c.strokeStyle = 'rgba(244,241,232,.6)'; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(gh[0], gh[1]); c.stroke(); c.setLineDash([]); }
    c.font = '600 12px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.lineWidth = 3; c.strokeStyle = 'rgba(11,16,20,.7)'; const t = 'Ball in hand: cue ball here' + (p.path && p.path.make != null ? ' (' + Math.round(p.path.make * 100) + '% to make, ' + Math.round(p.path.next * 100) + '% next)' : ''); c.strokeText(t, a[0], a[1] - 12); c.fillStyle = '#f4f1e8'; c.fillText(t, a[0], a[1] - 12);
  }
  // the object ball's way to the pocket, off the cushions for a bank (V3.14, owner Nov 9): in its colour, every pot
  if (p.path && p.path.ob && p.path.ob.length > 1 && !safety) {
    c.beginPath(); p.path.ob.forEach((q, i) => { const a = S2(A.cam.proj(q[0], q[1], A.P.R)); i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); });
    c.lineWidth = 2.4; c.strokeStyle = 'rgba(11,16,20,.4)'; c.stroke(); c.lineWidth = 1.1; c.strokeStyle = BALLCOL[p.A.n] || '#eaf1f4'; c.stroke();
  }
  // the cue ball's way: dashed to the ghost ball, solid on from there to the spot (drawn from where the cue ball was)
  const cueNow = now.find(t => t.num === 0), cue0 = CO.balls && CO.balls.find(b => b.n === 0), cue = same && cueNow ? cueNow : cue0;
  if (p.path && cue && !p.inHand) {
    const gh = S2(A.cam.proj(p.path.ghost[0], p.path.ghost[1], A.P.R)), cp = S2(A.cam.proj(cue.x, cue.y, A.P.R));
    c.setLineDash([4, 4]); c.lineWidth = 1.2; c.strokeStyle = 'rgba(244,241,232,.6)'; c.beginPath();
    if (p.path.pre && p.path.pre.length > 1) p.path.pre.forEach((q, i) => { const a = S2(A.cam.proj(q[0], q[1], A.P.R)); i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); }); // a kick: off the cushions
    else { c.moveTo(cp[0], cp[1]); c.lineTo(gh[0], gh[1]); }
    c.stroke(); c.setLineDash([]);
    // (the cue ball's line after the hit: solid, a thin dark edge so it reads on the cloth)
    c.beginPath(); p.path.pts.forEach((q, i) => { const a = S2(A.cam.proj(q[0], q[1], A.P.R)); i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); }); c.lineWidth = 2.6; c.strokeStyle = 'rgba(11,16,20,.4)'; c.stroke(); c.lineWidth = 1.3; c.strokeStyle = 'rgba(244,241,232,.95)'; c.stroke();
    // (V4.4, owner Dec 27 23:02: on a hard shot, the safe option beside it, thin and blue, only when it is nearly as good: the
    // cue ball's way to the object ball, the object ball's way, and where the cue ball stops; "Safe option" in the words)
    const sf = p.path.safe; if (sf && sf.pre && sf.pre.length > 1) {
      const line = (q, w, col, dash) => { if (!q || q.length < 2) return; c.setLineDash(dash || []); c.beginPath(); q.forEach((z, i) => { const a = S2(A.cam.proj(z[0], z[1], A.P.R)); i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); }); c.lineWidth = w; c.strokeStyle = col; c.stroke(); c.setLineDash([]); };
      line(sf.pre, 1, 'rgba(120,180,255,.7)', [3, 4]); line(sf.pts, 1, 'rgba(120,180,255,.7)'); line(sf.ob, 1, 'rgba(120,180,255,.45)', [2, 3]);
      if (sf.p) { const e = S2(A.cam.proj(sf.p[0], sf.p[1], A.P.R)); c.beginPath(); c.arc(e[0], e[1], 5, 0, Math.PI * 2); c.strokeStyle = 'rgba(120,180,255,.85)'; c.lineWidth = 1.2; c.stroke(); }
    }
  }
  // V3.29: the two lines every player can check at the table, from the ghost ball: the stun line (the tangent line, where a
  // cue ball with no follow or draw at the hit goes, Dr. Dave's 90° rule) and the roll line (where a rolling one ends up, the
  // 30° rule at a half-ball hit; 5/7 of the tangent speed plus 2/7 of the forward roll), a diamond and a half long; and where
  // the cue ball ends up with a player's normal misses (the planner's runs), round the stop
  // (ball in hand: from the spot the plan puts the cue ball on, with the cue ball's way from there)
  const cueH = p.inHand && p.spot ? { x: p.spot[0], y: p.spot[1] } : null;
  if (cueH && p.path && p.path.pts && p.path.pts.length > 1) { c.beginPath(); p.path.pts.forEach((q, i) => { const a = S2(A.cam.proj(q[0], q[1], A.P.R)); i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); }); c.lineWidth = 2.6; c.strokeStyle = 'rgba(11,16,20,.4)'; c.stroke(); c.lineWidth = 1.3; c.strokeStyle = 'rgba(244,241,232,.95)'; c.stroke(); }
  if (p.path && p.path.ghost && (cue || cueH) && p.path.shot !== 'safety' && p.path.shot !== 'kick' && p.path.shot !== 'kick2') {
    const G = p.path.ghost, An = CO.balls && CO.balls.find(b => b.n === p.A.n);
    const cb = cueH || cue;
    if (An) { const vl = Math.hypot(G[0] - cb.x, G[1] - cb.y), v = [(G[0] - cb.x) / vl, (G[1] - cb.y) / vl], ul = Math.hypot(An.x - G[0], An.y - G[1]), u = [(An.x - G[0]) / ul, (An.y - G[1]) / ul];
      const vu = v[0] * u[0] + v[1] * u[1], tt = [v[0] - vu * u[0], v[1] - vu * u[1]], tl = Math.hypot(tt[0], tt[1]), len = 1.5 * A.P.L / 8;
      const seg = (d, lab) => { const e = [G[0] + d[0] * len, G[1] + d[1] * len], a = S2(A.cam.proj(G[0], G[1], A.P.R)), b = S2(A.cam.proj(e[0], e[1], A.P.R));
        c.setLineDash([3, 4]); c.lineWidth = 2.4; c.strokeStyle = 'rgba(11,16,20,.35)'; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.lineWidth = 1.2; c.strokeStyle = 'rgba(140,200,255,.85)'; c.stroke(); c.setLineDash([]);
        c.font = '600 10px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(140,200,255,.95)'; c.fillText(lab, b[0], b[1] - 8); };
      if (tl > 0.05) { const t = [tt[0] / tl, tt[1] / tl], sn = tl, w = [5 / 7 * sn * t[0] + 2 / 7 * v[0], 5 / 7 * sn * t[1] + 2 / 7 * v[1]], wl = Math.hypot(w[0], w[1]); seg(t, 'stun'); seg([w[0] / wl, w[1] / wl], 'roll'); }
      else seg(v, 'roll'); }
  }
  const ld = p.path && p.path.land;
  if (ld && ld.c && isFinite(ld.a) && isFinite(ld.b)) {
    const ca = Math.cos(ld.ang), sa = Math.sin(ld.ang), ra = Math.max(A.P.R, ld.a), rb = Math.max(A.P.R, ld.b); c.beginPath();
    for (let k = 0; k <= 32; k++) { const t = k / 32 * Math.PI * 2, X = ld.c[0] + ra * Math.cos(t) * ca - rb * Math.sin(t) * sa, Y = ld.c[1] + ra * Math.cos(t) * sa + rb * Math.sin(t) * ca, q = S2(A.cam.proj(X, Y, 0)); k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }
    c.closePath(); c.fillStyle = 'rgba(244,241,232,.10)'; c.fill(); c.setLineDash([4, 3]); c.lineWidth = 1.3; c.strokeStyle = 'rgba(244,241,232,.6)'; c.stroke(); c.setLineDash([]);
  }
  // the perfect spot: a ball-sized ring with a dot (V3.18: the middle of the zone's good stretch, where a little long or short
  // still leaves the cue ball good)
  // (V4.1: the ring is where the planned stroke sends the cue ball, p.path.p. It was p.target, the middle of the zone, which on
  // Dec 27 11:43 was 1 to 5 diamonds from where the stroke shown ends on 20 of 30 plans: the ring said one place and the
  // path another, and after the shot "short" was measured to the ring)
  const tg = p.path && p.path.p && p.path.pts && p.path.pts.length > 1 ? p.path.p : p.target || p.spot;
  if (tg) { const a = S2(A.cam.proj(tg[0], tg[1], A.P.R)), e = S2(A.cam.proj(tg[0] + A.P.R, tg[1], A.P.R)), r = Math.max(3, Math.abs(e[0] - a[0]));
    c.lineWidth = 3.5; c.strokeStyle = 'rgba(11,16,20,.45)'; c.beginPath(); c.arc(a[0], a[1], r, 0, Math.PI * 2); c.stroke(); c.lineWidth = 2; c.strokeStyle = 'rgba(244,241,232,.95)'; c.stroke();
    c.fillStyle = 'rgba(244,241,232,.95)'; c.beginPath(); c.arc(a[0], a[1], 2.2, 0, Math.PI * 2); c.fill(); }
  // the pockets: this ball, the next, the one after
  // (none for a pot that is not there)
  const byPk = new Map(); for (const b of [p.noShot ? null : p.A, p.B, p.C]) { if (!b || b.pocket == null) continue; if (!byPk.has(b.pocket)) byPk.set(b.pocket, []); byPk.get(b.pocket).push(b); }
  for (const [pi, bs] of byPk) coachPockets(c, S2, F, A.P.pockets[pi], bs);
  // the stroke: a cue ball with the tip where it should meet it, and the power (bottom left of the picture)
  if (p.path && p.path.stroke && F) coachStroke(c, F, p.path.stroke, p.A.n, p.path);
  else if (p.noShot && F) coachNoShot(c, F, p.noShot);
  c.restore();
}
function coachNoShot(c, F, ns) {
  if (A.topOn && A.topBox) { // (V4.2: in the top view, in the column beside the table, not on it)
    const Bx = A.topBox, lines = [['No clean pot on the ' + ns.n, '700 14px', 'rgba(255,184,77,.95)'], [(ns.why === 'blocked' ? 'Every pocket is blocked' : 'Blocked or too thin') + ': play it safe', '500 11px', 'rgba(244,241,232,.85)']];
    let ty = Bx.y + 4; c.textAlign = 'left'; c.textBaseline = 'top';
    for (const [t, f, col] of lines) { c.font = f + ' system-ui, -apple-system, sans-serif'; c.fillStyle = col; let cur = ''; const px = parseInt(f.split(' ')[1]);
      for (const wd of t.split(' ')) { const tr = cur ? cur + ' ' + wd : wd; if (c.measureText(tr).width > Bx.w - 16 && cur) { c.fillText(cur, Bx.x + 8, ty); ty += px + 4; cur = wd; } else cur = tr; }
      if (cur) { c.fillText(cur, Bx.x + 8, ty); ty += px + 6; } }
    return;
  }
  const x = F.x + 20, y = F.y + F.h - 30 - 70; c.fillStyle = 'rgba(11,16,20,.6)'; c.beginPath(); c.roundRect ? c.roundRect(x, y, 300, 58, 12) : c.rect(x, y, 300, 58); c.fill();
  c.font = '600 13px system-ui, -apple-system, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,184,77,.95)'; c.fillText('No clean pot on the ' + ns.n, x + 14, y + 19);
  c.font = '500 11px system-ui, -apple-system, sans-serif'; c.fillStyle = 'rgba(244,241,232,.85)'; c.fillText((ns.why === 'blocked' ? 'Every pocket is blocked' : 'Blocked or too thin') + ': no stroke found, play it safe', x + 14, y + 40);
}
// V3.29 (owner, Dec 27: "coach should specify always and the shot needs to actually be real"): the stroke spelled out in
// the player's own tips (follow or draw, and side), the speed in their own words, what it does in one line (the cue ball's
// state at the hit: stun, rolling or drawing, and so which of the lines it leaves on; where it goes and how far in
// diamonds), and how hard the pot is in a word. No percentages: they came from a guessed skill level never checked
// against the player's own makes ("Make 100%" was common).
function coachTipWords(st) {
  const tv = st.tipsV != null ? st.tipsV : Math.round((st.tip || 0) / 0.17), tk = st.tips || 0, n = k => (Math.abs(k) === 1 ? '1 tip' : Math.abs(k) + ' tips');
  // (V4.4, owner Dec 27 22:58: the common terms, named by what the cue ball does when it gets to the ball, then how to hit it:
  // "Stun: 1 tip low", "Rolling ball: center", "Draw: 2 tips low, 1 right")
  if (st.name) { const NM = { draw: 'Draw', 'stun-draw': 'Stun-draw', stun: 'Stun', 'stun-follow': 'Stun-follow', 'rolling ball': 'Rolling ball', follow: 'Follow' }[st.name] || st.name;
    return NM + ': ' + (tv > 0 ? n(tv) + ' high' : tv < 0 ? n(tv) + ' low' : 'center') + (tk ? ', ' + n(tk) + ' ' + (tk > 0 ? 'right' : 'left') : ''); }
  return (tv > 0 ? n(tv) + ' of follow' : tv < 0 ? n(tv) + ' of draw' : 'center ball') + (tk ? ', ' + n(tk) + ' ' + (tk > 0 ? 'right' : 'left') : '');
}
// the cue ball's state when it reaches the object ball (stun, rolling, still drawing, part follow), from the tip, the speed
// and the distance: it slides until its spin matches its speed (Dr. Dave, BD Jan 2004, the 90° rule for stun; Apr 2004, the
// 30° rule for a rolling ball)
function coachContact(st, dl) {
  const g = 386.09, mu = (A.P && A.P.muS) || 0.2, v = (st.mph || 3) * 17.6, b = st.tip || 0, slip0 = v * (1 - 2.5 * b); // the bottom's speed over the cloth
  const tRoll = Math.abs(slip0) / (3.5 * mu * g), dRoll = v * tRoll - 0.5 * mu * g * tRoll * tRoll;
  if (dl >= dRoll) return 'roll';
  // at the hit: the cloth has slowed the ball and worked on the spin for the time it took to get there
  const t = (v - Math.sqrt(Math.max(0, v * v - 2 * mu * g * dl))) / (mu * g), vc = v - mu * g * t, sc = slip0 - Math.sign(slip0) * 3.5 * mu * g * t, w = (vc - sc) / vc; // w: spin as a share of natural roll
  return w > 0.75 ? 'roll' : w > 0.2 ? 'part' : w > -0.2 ? 'stun' : 'draw';
}
function coachWhy(pa, st, n) {
  if (!pa || !pa.why || pa.shot === 'safety') return '';
  const cb = (CO.balls && CO.balls.find(b => b.n === 0)) || (CO.plan && CO.plan.inHand && CO.plan.spot ? { x: CO.plan.spot[0], y: CO.plan.spot[1] } : null), dl = cb && pa.ghost ? Math.hypot(pa.ghost[0] - cb.x, pa.ghost[1] - cb.y) : 30, k = coachContact(st, dl);
  // (V4.1: short, and no distance: the distance is in the speed word, learned from the player's own shots)
  const line = st.name ? { stun: 'Along the tangent line', 'stun-draw': 'A little back off the tangent line', draw: 'Back off the tangent line', 'stun-follow': 'Just forward of the tangent line', 'rolling ball': 'The natural rolling angle', follow: 'Forward past the natural angle' }[st.name]
    : { stun: 'Stun: off the stun line', roll: 'Rolling: off the roll line', part: 'Between the stun and roll lines', draw: 'Draw: back off the stun line' }[k];
  const nx = CO.plan && CO.plan.B ? CO.plan.B.n : null, rails = pa.why.rails ? ', ' + pa.why.rails + ' cushion' + (pa.why.rails > 1 ? 's' : '') : '';
  return line + rails + (nx != null && !pa.noShape ? (pa.why.crosses ? ', across the ' + nx + "'s line" : ', into line for the ' + nx) : '');
}
function coachStroke(c, F, st, n, pa) {
  // (V4.0, owner Dec 27: the tip drawing never looked bigger than about one tip. By the usual definition one tip is a tip's
  // width, and the most a tip can go out without a miscue, half way to the edge, is about a tip and a half (Dr. Dave, FAQ
  // "tips of english"); the planner's tips are the player's own, three of them to that limit: a ring for each tip, the
  // third dashed as the limit, the dot the size of a tip's chalk mark)
  // (V4.1, owner Dec 27 20:17: "when the coaching is happening, it needs to be concise and brief": the shot, the stroke and
  // one line of why; no percentages, legend or speed bars; a note only for a cheat, a tight ball or an unchecked table)
  if (A.topOn && A.topBox) return coachStrokeCol(c, A.topBox, st, n, pa);
  const R = 36, x = F.x + 20 + R, y = F.y + F.h - 24 - R;
  const shot = pa && pa.shot || 'pot', what = { pot: 'Pot the ' + n, bank: 'Bank the ' + n, kick: 'Kick at the ' + n, kick2: 'Kick at the ' + n + ', 2 rails', safety: 'Safety on the ' + n }[shot] || 'The ' + n;
  const stroke = coachTipWords(st) + ' · ' + powerWord(st), why = coachWhy(pa, st, n);
  const note = pa && pa.safe ? 'Safe option: the thin blue line' : st.jacked ? 'cue raised: keep it simple' : st.cheat ? 'cheat the pocket: hit it a little ' + st.cheat : pa && pa.tight && pa.tight.length ? 'tight past the ' + pa.tight.join(' and the ') : bzGet() ? '' : 'table not checked: run Table check';
  c.font = '700 15px system-ui, -apple-system, sans-serif'; const tw = Math.max(c.measureText(what).width, c.measureText(stroke).width, why ? c.measureText(why).width * 0.8 : 0, note ? c.measureText(note).width * 0.75 : 0);
  const w = Math.min(F.w - 40, 2 * R + 36 + tw), h = 2 * R + 24;
  c.fillStyle = 'rgba(11,16,20,.72)'; c.beginPath(); c.roundRect ? c.roundRect(x - R - 12, y - R - 12, w, h, 14) : c.rect(x - R - 12, y - R - 12, w, h); c.fill();
  c.fillStyle = 'rgba(244,241,232,.95)'; c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(11,16,20,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x - R, y); c.lineTo(x + R, y); c.moveTo(x, y - R); c.lineTo(x, y + R); c.stroke();
  for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(x, y, k * R / 6, 0, Math.PI * 2); c.setLineDash(k === 3 ? [3, 3] : []); c.strokeStyle = k === 3 ? 'rgba(208,58,47,.45)' : 'rgba(11,16,20,.2)'; c.stroke(); c.setLineDash([]); }
  const tv = st.tipsV != null ? st.tipsV : Math.round((st.tip || 0) / 0.17), tk = st.tips || 0;
  const tx = x + tk * R / 6, ty = y - tv * R / 6; c.fillStyle = 'rgba(40,90,200,.85)'; c.beginPath(); c.arc(tx, ty, Math.max(4, R * 0.15), 0, Math.PI * 2); c.fill(); c.strokeStyle = 'rgba(11,16,20,.6)'; c.lineWidth = 1; c.stroke();
  const X = x + R + 14; c.textAlign = 'left'; c.textBaseline = 'middle';
  c.font = '700 15px system-ui, -apple-system, sans-serif'; c.fillStyle = 'rgba(244,241,232,.97)'; c.fillText(what, X, y - 22);
  c.font = '700 15px system-ui, -apple-system, sans-serif'; c.fillStyle = '#ffd27a'; c.fillText(stroke, X, y - 1);
  c.font = '500 12px system-ui, -apple-system, sans-serif'; c.fillStyle = 'rgba(244,241,232,.85)'; if (why) c.fillText(why, X, y + 18);
  if (note) { c.font = '500 11px system-ui, -apple-system, sans-serif'; c.fillStyle = 'rgba(255,210,122,.8)'; c.fillText(note, X, y + 34); }
}
// ---------- the stroke tests (V3.11 power; V3.14 soft, medium, hard; V3.15 spin and draw/follow) ----------
// From the Menu in the Coaching test, the cue ball (and for the draw test one object ball) on the player's own table:
//  - power: the cue ball alone rolled up the table at the player's soft, medium and hard, three each; each roll's speed from
//    where it started, its first direction and how far it went, in the simulation (cushions included). Each word keeps the
//    middle of its three, so one odd roll does not move it.
//  - spin (owner, Nov 9 21:33): the cue ball from the foot spot (either end) straight at the middle diamond of the short
//    cushion with 1, 2 and 3 tips of left at soft, medium and hard; how far it turns off the cushion against no spin gives
//    the side spin the player's tips put on, in the simulation's terms (and how far it swerved on the way in).
//  - draw/follow: a straight shot at one object ball about 2 diamonds away, soft, medium and hard draw, then follow; where the
//    cue ball stopped gives the tip the player really gets (the hardest draw and follow bound the plan's tips).
// The plan then plans with the player's speeds, spin and draw (planner opts speeds, spinTip, tipRange) and says soft,
// medium or hard, and the side in tips. A move into place is not a roll: one that ends where the rolls start (the foot
// spot, or the first roll's start), one under 2 ft in the power test, one standing (the tracker's hand rule).
const PT_KEY = KEY + '.power2', ST_KEY = KEY + '.stroke', PT_LEVELS = ['soft', 'medium', 'hard'];
function ptScale() { try { const d = JSON.parse(localStorage.getItem(PT_KEY) || 'null'); return d && PT_LEVELS.every(L => d[L] > 0.2 && d[L] < 15) && d.soft < d.medium && d.medium < d.hard ? d : null; } catch (e) { return null; } }
function stStore() { try { return JSON.parse(localStorage.getItem(ST_KEY) || 'null') || {}; } catch (e) { return {}; } }
function stSave(k, v) { const d = stStore(); d[k] = v; try { localStorage.setItem(ST_KEY, JSON.stringify(d)); } catch (e) { } }
// the planner's options from the tests done so far
// V3.29 (owner, Dec 27: the plan's path "not even close"): how the player really hits each planned stroke, from the strokes
// read back with sure speed and tip (fitStroke): the speed against the plan's, the follow or draw against the plan's, the
// last 40 kept on the phone. The plan then uses the player's real stroke: the median ratio, pulled toward 1 while there
// are few (n/(n+4)), only from 3 reads on. Nov 17 22:50: most strokes 1.1-1.4 times the plan's speed.
// (Dec 27 review: a new key; the first one holds tip reads marked unsure, from before the fix in coachCalAdd)
const CAL_KEY = KEY + '.coachcal2';
function coachCal() { try { const a = JSON.parse(localStorage.getItem(CAL_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function coachCalAdd(rec, f) {
  // (Dec 27 11:43 session: the fit's v is already the ratio to the plan's speed, not a speed, so every speed read came out
  // near 0.01 and was thrown away; and f.sure is { speed, tip }, an object, so reads marked unsure were kept for the tip)
  const st = rec && rec.c && rec.c.stroke, su = f && f.sure || {}; if (!f || !st || !su.tip) return;
  const tg = st.tg > 0 ? st.tg : 1, e = { t: Date.now() };
  // (V4.1: the speed is learned from where the cue ball went instead, coachTouchAdd; the read-back's speed rests on the same
  // simulation, so it cannot tell a different stroke from the simulation being wrong)
  if (su.tip && Math.abs(rec.plan.b || 0) >= 0.1 && f.b != null) e.b = +(f.b / ((rec.plan.b || 0) / tg)).toFixed(3);
  if (e.b == null) return;
  const a = coachCal(); a.push(e); while (a.length > 40) a.shift(); try { localStorage.setItem(CAL_KEY, JSON.stringify(a)); } catch (x) { }
  dbg('coach_cal', Object.assign({ n: rec.n, b: e.b }, coachGains()));
}
function coachTouchAdd(n, g, q) {
  if (!(g > 0.2 && g < 5)) return; const a = coachCal(); a.push({ t: Date.now(), g: +g.toFixed(3), q: +q.toFixed(3), ok: 1, rd: clothRoll() || 4.5 }); while (a.length > 40) a.shift();
  try { localStorage.setItem(CAL_KEY, JSON.stringify(a)); } catch (x) { } dbg('coach_touch', Object.assign({ n, g: +g.toFixed(3), q: +q.toFixed(3) }, coachGains()));
}
// V4.4: the cloth, measured from balls rolling to a stop in play (COACH.rollFit), kept across sessions on this phone: the
// median of the last 60 runs once there are 8, used by the planner, the read-back and the review's replay
const CLOTH_KEY = KEY + '.cloth';
function clothList() { try { const a = JSON.parse(localStorage.getItem(CLOTH_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function clothRoll() { const a = clothList().map(e => e.a).filter(v => v > 0.5 && v < 15).sort((x, y) => x - y); if (a.length < 8) return null; const m = a.length >> 1; return +Math.max(1.5, Math.min(7, a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2)).toFixed(2); }
function clothAdd(sh) {
  if (!A.sess || ['drill'].includes(A.mode)) return; const got = COACH.rollFit(sh.paths || []); if (!got.length) return;
  const a = clothList(); for (const v of got) a.push({ a: v, t: Date.now() }); while (a.length > 60) a.shift();
  try { localStorage.setItem(CLOTH_KEY, JSON.stringify(a)); } catch (e) { } dbg('cloth_roll', { n: sh.n, got, now: clothRoll(), runs: a.length });
}
function coachGains() {
  const a = coachCal(), med = xs => { const q = xs.slice().sort((x, y) => x - y), m = q.length >> 1; return q.length % 2 ? q[m] : (q[m - 1] + q[m]) / 2; };
  const g = xs => xs.length < 3 ? 1 : 1 + (Math.min(1.6, Math.max(0.6, med(xs))) - 1) * xs.length / (xs.length + 4);
  const bs = a.map(e => e.b).filter(v => v != null && v > -0.5 && v < 2.5);
  // (V4.1: the speed is the touch learned from where the cue ball went, coachTouchAdd; from 2 shots, pulled toward the
  // simulation's own by n/(n+3), so one odd shot moves the words a little and a run of them moves them a lot)
  // (V4.4: only touch read against the cloth the planner uses now: before the cloth was measured, the planner's ball rolled
  // about 1.6 times too short on the owner's table, and the touch learned that as "you hit harder than you think")
  const rdNow = clothRoll() || 4.5, sameCloth = e => Math.abs(Math.log((e.rd || 4.5) / rdNow)) < 0.1;
  const gs = a.filter(sameCloth).map(e => e.g).filter(v => v != null && v > 0.2 && v < 5), gm = gs.length < 2 ? 1 : Math.exp(Math.log(Math.min(2.5, Math.max(0.4, med(gs)))) * gs.length / (gs.length + 3));
  // (V4.3: how much the player's speed varies, as a speed: the spread of the travel ratios' logs, halved (travel goes with
  // the speed squared), from 6 shots; the runs then miss by the player's own amount)
  const qs = a.filter(e => e.ok && sameCloth(e)).map(e => e.q).filter(v => v > 0.15 && v < 6).map(Math.log) /* (V4.3's, made on the plan's pocket only) */, qm = qs.reduce((x, y) => x + y, 0) / Math.max(1, qs.length);
  const ssd = qs.length >= 6 ? Math.min(0.25, Math.max(0.06, Math.sqrt(qs.reduce((x, y) => x + (y - qm) ** 2, 0) / (qs.length - 1)) / 2)) : null;
  return { speedGain: +gm.toFixed(3), tipGain: +g(bs).toFixed(3), nV: gs.length, nB: bs.length, speedSd: ssd != null ? +ssd.toFixed(3) : null };
}
function coachOpts() {
  const o = {}, ps = ptScale(), st = stStore(); if (ps) o.speeds = [ps.soft, ps.medium, ps.hard];
  // (V3.16: the cushion's grip and the tip from all the spin test's rolls together; a test kept before V3.16 is fitted once)
  if (st.spin && st.spin.res && st.spin.railMu == null) { const f = spinFit(st.spin.res); if (f) { Object.assign(st.spin, f); stSave('spin', st.spin); dbg('stroke_test', { kind: 'spin', refit: f }); } }
  if (st.spin && st.spin.tip > 0.05 && st.spin.tip < 0.4) o.spinTip = st.spin.tip;
  if (st.spin && st.spin.railMu > 0.05 && st.spin.railMu < 0.8) o.railMu = st.spin.railMu;
  // (V3.17, owner Nov 10: the coaching is billiard theory one level up, not the player's own game: the draw test no longer
  // bounds the plan's draw and follow, it is kept for the review; the plan is made for the player's Fargo plus 100)
  o.level = Math.min(800, fargo() + 100);
  const rd = clothRoll(); if (rd) o.rollDec = rd;
  const cg = coachGains(); o.speedGain = cg.speedGain; o.tipGain = cg.tipGain; if (cg.speedSd) o.speedSd = cg.speedSd;
  // (V4.0: how well the ball positions read on this table, from the table check with balls: the plan's leaves are judged
  // with that much doubt; without a check, about twice the checked figure)
  const bz = bzGet(); o.posSd = bz && bz.rms > 0.1 && bz.rms < 1 ? bz.rms : 0.55;
  try { o.fam = famOpts(); } catch (e) { }
  // (V4.7: after the frustration pattern, 4 shots planned as if his speed were 40% less sure)
  if (A.cool && A.sess && A.cool > A.sess.shots.length) o.speedSd = Math.min(0.28, (o.speedSd || 0.12) * 1.4);
  return o;
}
// ---------- shot families (V4.7, owner Dec 28 00:34-00:41) ----------
// Every coached shot played the coach's way (or his own way, read as the coach's best plan for the pocket he went for) is
// kept under its family (COACH.famOf). A family where he makes under half of his last 15 (10 at least) is being built:
// the planner counts its plans 8% less, so a forgiving plan nearly as good wins. Two in three made or better: pushed, the
// pro shot in full. A push that fails (under 45% of the 12 since) rolls back to building, and the review says which drill
// helps; drill results for the family (2 in 3 of the last 9) or his game results (the same rule) start the push again:
// drills are a shortcut, not a gate (owner, 00:41). A broad family with 25 shots at 70% splits by the cut (full, medium,
// thin); if the split family's last 20 fall under half it goes back to broad.
const FAM_KEY = KEY + '.fam', FAM_DRILL = { stun: 'stop', bank: 'bank' }, FAM_WORD = { stun: 'stun shots', draw: 'draw shots', follow: 'follow and rolling-ball shots', bank: 'banks and kicks', safety: 'safeties' };
const famWord = k => { const [b, c] = String(k).split('-'); return (FAM_WORD[b] || b) + (c ? ' (' + c + ' cuts)' : ''); };
function famGet() { try { const f = JSON.parse(localStorage.getItem(FAM_KEY) || 'null'); if (f && f.f && Array.isArray(f.split)) return f; } catch (e) { } return { f: {}, split: [] }; }
function famPut(F) { try { localStorage.setItem(FAM_KEY, JSON.stringify(F)); } catch (e) { } }
const famRate = (r, n) => { const q = (r || []).slice(-n); return q.length ? q.reduce((a, x) => a + x[1], 0) / q.length : null; };
function famState(F, k) {
  const e = F.f[k]; if (!e) return; const g = e.r || [], d = e.d || [], was = e.st || 'new';
  if (g.length >= 10) { const r15 = famRate(g, 15), since = e.pushQ != null ? g.filter(x => (x[3] || 0) >= e.pushQ) : [];
    if (was === 'push' && since.length >= 12 && famRate(since, 12) < 0.45) { e.st = 'build'; e.rb = Date.now(); e.rbQ = e.q || 0; }
    else if (was !== 'push' && r15 >= 0.65) { e.st = 'push'; e.pushAt = Date.now(); e.pushQ = e.q || 0; e.by = 'game'; }
    else if (was === 'new' && r15 < 0.5) e.st = 'build'; }
  if (e.st === 'build') { const dd = d.filter(x => e.rbQ == null || (x[3] || 0) >= e.rbQ); if (dd.length >= 6 && famRate(dd, 9) >= 0.67) { e.st = 'push'; e.pushAt = Date.now(); e.pushQ = e.q || 0; e.by = 'drill'; } }
  if (e.st !== was) dbg('fam_state', { fam: k, from: was, to: e.st, by: e.by || null, n: g.length, r15: famRate(g, 15) });
  // the split: a broad family he is steady in opens up by cut; back to broad when the split ones drop
  const b = k.split('-')[0];
  if (k === b && ['stun', 'draw', 'follow'].includes(b) && !F.split.includes(b) && g.length >= 25 && famRate(g, 20) >= 0.7) { F.split.push(b); dbg('fam_split', { fam: b }); }
  if (k !== b && F.split.includes(b)) { const all = Object.keys(F.f).filter(x => x.startsWith(b + '-')).flatMap(x => F.f[x].r || []).sort((x, y) => x[0] - y[0]); if (all.length >= 20 && famRate(all, 20) < 0.5) { F.split = F.split.filter(x => x !== b); dbg('fam_unsplit', { fam: b }); } }
}
function famAdd(k, made, shape, src) {
  if (!k) return; const F = famGet(), e = F.f[k] || (F.f[k] = { r: [], d: [], st: 'new' }); e.q = (e.q || 0) + 1; const row = [Date.now(), made ? 1 : 0, shape ? 1 : 0, e.q];
  (src === 'drill' ? e.d : e.r).push(row); if (e.r.length > 80) e.r = e.r.slice(-80); if (e.d.length > 60) e.d = e.d.slice(-60);
  // (a drill counts toward the families it trains: the stop shot for stun, the bank for banks, the cut drills for every
  // family being built)
  famState(F, k); famPut(F);
}
function famDrill(id, made) {
  // (V4.9: by what the drill trains: stun, draw or follow shots, banks and kicks, safeties; the others count toward every
  // family being built)
  const F = famGet(), fam = (DRILL.byId(id) || {}).fam, sp = ['stun', 'draw', 'follow'].includes(fam), ks = sp ? Object.keys(F.f).filter(k => k.split('-')[0] === fam) : fam === 'bank' || fam === 'safety' ? [fam] : Object.keys(F.f).filter(k => F.f[k].st === 'build' && !/bank|safety/.test(k));
  for (const k of ks.length ? ks : sp ? [fam] : []) { const e = F.f[k] || (F.f[k] = { r: [], d: [], st: 'new' }); e.q = (e.q || 0) + 1; e.d.push([Date.now(), made ? 1 : 0, 0, e.q]); if (e.d.length > 60) e.d = e.d.slice(-60); famState(F, k); }
  famPut(F);
}
function famOpts() { const F = famGet(), w = {}; for (const k in F.f) if (F.f[k].st === 'build') w[k] = 0.92; return { w, split: F.split.slice() }; }

// ---------- tempo (V4.7, owner Dec 28 00:51-00:53) ----------
// The time from the balls stopping to his next stroke, and how hard he hit (the cue ball's speed off the tip), from every
// shot. No questions during play: in Coach me, when the last 4 shots came quicker than his usual (under 0.7 of it), harder
// (over 1.2) and 3 of them missed, the frustration pattern he described, the coach treats his speed as less sure for the
// next 4 shots, so its plans are the forgiving ones. Quick with the balls going in is left alone (it may be rhythm).
function shotTempo(sh) {
  const prev = A.tk.S.shots.filter(x => x.n < sh.n && x.t1 != null).pop(), tempo = prev && sh.t0 != null ? sh.t0 - prev.t1 : null;
  const cp = (sh.paths || []).find(p => p.key === sh.cueKey), q = cp && cp.p; let pace = null;
  if (q && q.length >= 2) { const i = q.findIndex(z => z[0] - q[0][0] >= 0.3); if (i > 0) pace = Math.hypot(q[i][1] - q[0][1], q[i][2] - q[0][2]) / (q[i][0] - q[0][0]); }
  return { tempo: tempo != null && tempo > 0.8 && tempo < 120 ? +tempo.toFixed(1) : null, pace: pace != null && pace > 2 ? Math.round(pace) : null };
}
function tempoCheck(n) {
  const sh = A.sess.shots.filter(x => !x.notShot && x.coach && x.tempo != null && x.pace != null); if (sh.length < 6) return;
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; }, last = sh.slice(-4), base = sh.slice(0, -4);
  const prof = (() => { try { const a = JSON.parse(localStorage.getItem(KEY + '.profile') || '[]'); const t = a.map(x => x.tempo).filter(Boolean), p = a.map(x => x.pace).filter(Boolean); return { t: t.length >= 2 ? med(t) : null, p: p.length >= 2 ? med(p) : null }; } catch (e) { return {}; } })();
  const uT = base.length >= 6 ? med(base.map(x => x.tempo)) : prof.t, uP = base.length >= 6 ? med(base.map(x => x.pace)) : prof.p; if (!uT || !uP) return;
  const quick = med(last.map(x => x.tempo)) < 0.7 * uT, hard = med(last.map(x => x.pace)) > 1.2 * uP, miss = last.filter(x => x.coach && !x.coach.madeA).length >= 3;
  if (quick && hard && miss && !(A.cool > n)) { A.cool = n + 4; dbg('tempo_cool', { n, tempo: med(last.map(x => x.tempo)), usual: uT, pace: med(last.map(x => x.pace)), usualPace: uP }); }
}
// ---------- tips while it loads (V4.7, owner Dec 28 00:54: "like a loading screen for a game ... these little tips") ----------
// From his own data: the profile's lines, his families (pushed, rolled back, being built) and his tempo. A general tip
// only while there is nothing of his yet. Shown while the camera starts and the table is found; gone once play starts.
const TIPS_GEN = ['Pick the spot on the next ball you want, then the speed that gets there: position is speed first, spin second.', 'A rolling ball goes about a third of the way the cut sends it; stun sends it along the tangent line.', 'Play into the line of the next shot, not across it: being a little long or short still leaves a shot.', 'On a long shot, a softer stroke makes the pocket bigger.'];
function tipsMine() {
  const out = []; try { const F = famGet(); for (const k in F.f) { const e = F.f[k], r = famRate(e.r, 15);
      if (e.st === 'push') out.push('Your ' + famWord(k) + ' have come on' + (e.by === 'drill' ? ' in drills' : '') + ': the coach will give you the pro shot on those now.');
      else if (e.st === 'build' && e.rb) out.push('Your ' + famWord(k) + ' were pushed too soon, so the coach is playing them safer for now.' + (FAM_DRILL[k.split('-')[0]] ? ' The ' + DRILL.byId(FAM_DRILL[k.split('-')[0]]).name + ' drill brings the push back sooner.' : ''));
      else if (e.st === 'build' && r != null) out.push('The coach is building your ' + famWord(k) + ': forgiving plans first, the harder ones as your makes go up.'); }
    if (typeof profWords === 'function' && A.lastSess) out.push(...profWords(A.lastSess).lines.filter(l => !/^Tonight/.test(l))); } catch (e) { }
  return out;
}
function tipShow() { const el = $('#tipLine'); if (!el) return; const m = tipsMine(), all = m.length ? m : TIPS_GEN; el.innerHTML = '<b>' + (m.length ? 'From your game' : 'Tip') + '</b><br>' + all[Math.floor(Math.random() * all.length)]; el.hidden = false; dbg('tip', { mine: !!m.length }); }
function tipHide() { const el = $('#tipLine'); if (el) el.hidden = true; }
// (V4.7.1, owner Dec 28 17:36: the change from the cut drill to racks came unannounced as far as he could tell, a toast he
// missed): the next block in the middle of the screen for 8 s
let blockT = 0;
function blockCard(head, text) { const el = $('#tipLine'); if (!el) return; el.innerHTML = '<b>' + head + '</b><br>' + text; el.hidden = false; clearTimeout(blockT); blockT = setTimeout(() => { el.hidden = true; }, 8000); }

// ---------- the coach's session plan (V4.7, owner Dec 28 00:42-00:50) ----------
// "I've got an hour ... the coach builds that hour session": a queue of blocks, each 15 minutes or less (nobody wants an
// hour of one shot): drill blocks of 9 shots, and racks with the coach to test it in play. The coach decides the order:
// a warm-up first when he has not played for 12 hours (the cut ladder, close in), then the drill for the family it is
// building that is furthest behind, then racks; then the next drill, racks, and so on. It keeps going past the time he
// picked (it only says when the time is up), and puts the most useful work first in case he stops early. Each drill is
// set a little too hard: one level up after 2 in 3 made, one down after 1 in 3 or less (KEY.drlv). Inside a drill block,
// struggle that is getting somewhere (misses, but more made in the second half) keeps him there; 4 misses in a row with
// no improvement is pointless struggle: an easier version for 4 shots, then racks, and the drill comes back later.
// No buttons: the next block starts by itself, said on the screen.
const DRLV_KEY = KEY + '.drlv';
function drlv() { try { return JSON.parse(localStorage.getItem(DRLV_KEY) || '{}') || {}; } catch (e) { return {}; } }
function drlvSet(id, v) { const d = drlv(); d[id] = v; try { localStorage.setItem(DRLV_KEY, JSON.stringify(d)); } catch (e) { } }
// V4.9: drills in groups that train the same thing (groupOf). The coach picks tonight's group (coachGroup): what the focus
// is on, else the family being built that is furthest behind, else the group not worked on for longest. Coach me offers four
// of its drills to start with (the ones not played for longest); after that the coach mixes the group's other drills with
// one from each other group it wants, racks in between.
const GROUP_WORD = { pot: 'potting', stun: 'stun and stop shots', draw: 'draw', follow: 'follow', speed: 'speed control', bank: 'banks and kicks', safety: 'safeties', pos: 'position', run: 'runouts' };
const groupOf = d => ['stun', 'draw', 'follow', 'speed', 'bank', 'safety'].includes(d.fam) ? d.fam : d.cat;
const GROUP_NEAR = { stun: 'cb', draw: 'cb', follow: 'cb', speed: 'cb', bank: 'bk', safety: 'safe', pot: 'pot', pos: 'run', run: 'pos' };
const DLAST_KEY = KEY + '.dlast';
function dlast() { try { return JSON.parse(localStorage.getItem(DLAST_KEY) || '{}') || {}; } catch (e) { return {}; } }
function dlastSet(k) { const d = dlast(); d[k] = Date.now(); try { localStorage.setItem(DLAST_KEY, JSON.stringify(d)); } catch (e) { } }
function coachGroup() {
  let fw = null; try { fw = focusWords(); } catch (e) { }
  if (fw && fw.grp) return { grp: fw.grp, why: fw.head + '.' };
  const F = famGet(), bld = Object.keys(F.f).filter(k => F.f[k].st === 'build').sort((a, b) => (famRate(F.f[a].r, 15) || 0) - (famRate(F.f[b].r, 15) || 0));
  if (bld.length) { const b = bld[0].split('-')[0], g = ['stun', 'draw', 'follow', 'bank', 'safety'].includes(b) ? b : 'pot'; return { grp: g, why: 'Your ' + famWord(bld[0]) + ' are the ones letting you down most.' }; }
  const L = dlast(), gs = ['pot', 'stun', 'pos', 'draw', 'bank', 'run', 'follow', 'speed', 'safety'], g = gs.slice().sort((a, b) => (L['g:' + a] || 0) - (L['g:' + b] || 0))[0];
  return { grp: g, why: 'Nothing stands out in your game yet, so the coach rotates through every skill.' };
}
// the drills of a group, not played for longest first; filled from the near category when the group is small
function groupDrills(g) { const L = dlast(), by = (a, b) => (L[a.id] || 0) - (L[b.id] || 0);
  const own = DRILL.LIST.filter(d => groupOf(d) === g).sort(by), near = DRILL.LIST.filter(d => d.cat === GROUP_NEAR[g] && !own.includes(d)).sort(by); return own.concat(near); }
const startChoices = g => groupDrills(g.grp).slice(0, 4);
function planDrills(first, grp) {
  // the drills for the families being built, furthest behind first; then the ones that keep every family sharp
  const F = famGet(), want = Object.keys(F.f).filter(k => F.f[k].st === 'build').sort((a, b) => (famRate(F.f[a].r, 15) || 0) - (famRate(F.f[b].r, 15) || 0)).map(k => FAM_DRILL[k.split('-')[0]] || 'cut');
  if (!grp) { let fd = null; try { fd = focusWords().drill; } catch (e) { } // (V4.8: the drill for what he is working on comes first)
    return [...new Set((fd ? [fd] : []).concat(want, ['cut', 'stop', 'thin', 'bank']))]; }
  // V4.9: his first pick, then the rest of tonight's group mixed with one drill from each other group the coach wants
  const same = groupDrills(grp).filter(d => d.id !== first).slice(0, 5).map(d => d.id), other = [];
  for (const g of [...new Set(want.map(id => groupOf(DRILL.byId(id))).concat(['pot', 'pos', 'stun', 'run']))]) if (g !== grp) { const d = groupDrills(g)[0]; if (d) other.push(d.id); }
  const out = first ? [first] : []; for (let i = 0; i < Math.max(same.length, other.length); i++) { if (other[i]) out.push(other[i]); if (same[i]) out.push(same[i]); }
  return [...new Set(out)];
}
function planBegin(mins, first, grp) {
  if (!A.tk) return; let last = 0; try { last = Math.max(0, ...REVIEW.history().map(x => x.t0 || 0).filter(t => t < A.sess.t0)); } catch (e) { }
  const cold = !last || Date.now() - last > 12 * 3600e3;
  A.plan = { mins, t0: Date.now(), queue: [], done: [], drills: planDrills(first, grp), di: 0, said: false, grp: grp || null };
  if (grp) dlastSet('g:' + grp);
  // (a cold start: the first drill at its easiest step; without a pick, the cut ladder close in)
  if (cold) A.plan.queue.push(first ? { kind: 'drill', id: first, level: 0, round: 0, shots: blockShots(first) === 3 ? 2 : 6, warm: true } : { kind: 'drill', id: 'cut', round: 0, shots: 6, warm: true });
  else if (first) { A.plan.queue.push({ kind: 'drill', id: first, shots: blockShots(first) }); A.plan.di = 1; }
  if (cold && first) A.plan.di = 1;
  dbg('plan_begin', { mins, cold, first: first || null, grp: grp || null, drills: A.plan.drills }); planNext();
}
const RUNK_APP = { run: 1, rot: 1, free: 1, freerot: 1 };
const blockShots = id => { const d = DRILL.byId(id); return d && d.kind in RUNK_APP ? 3 : 9; };
function planFill() { const P = A.plan; if (P.queue.length) return; const last = P.done[P.done.length - 1];
  if (last && last.kind === 'drill') P.queue.push({ kind: 'racks', min: 12 });
  else { const id = P.back && P.back.length ? P.back.shift() : P.drills[P.di++ % P.drills.length]; P.queue.push({ kind: 'drill', id, shots: blockShots(id) }); } }
function planNext() {
  const P = A.plan; if (!P) return; if (P.cur) P.done.push(Object.assign({ end: Date.now() }, P.cur)); planFill(); const b = P.cur = P.queue.shift(); b.t0 = Date.now(); b.tries0 = (A.sess.drillTries || []).length;
  if (b.kind === 'drill') { const dd = DRILL.byId(b.id), lv = drlv()[b.id] || 0; const round = dd.rounds ? (b.round != null ? b.round : Math.min(dd.rounds.length - 1, lv)) : 0;
    drillStart(b.id, round); if (!dd.rounds && A.drill) { A.drill.level = Math.min(Math.max(0, dd.levels.length - 3), b.level != null ? b.level : lv); drillSetup(); }
    A.sess.mode = 'coach'; b.label = (b.warm ? 'Warm-up: ' : '') + dd.name + ', ' + b.shots + (dd.kind in RUNK_APP ? ' tries' : ' shots'); try { dlastSet(b.id); } catch (e) { }
    const prevD = P.done[P.done.length - 1], prevT = prevD && prevD.kind === 'drill' ? (A.sess.drillTries || []).slice(prevD.tries0).filter(t => t.id === prevD.id) : null;
    let fc = ''; if (!P.done.length) try { const fw = focusWords(); if (fw.cue) fc = fw.head + '. '; } catch (e) { }
    blockCard('Now: ' + b.label, fc + (prevT && prevT.length ? 'Done: made ' + prevT.filter(t => t.made).length + ' of ' + prevT.length + '. ' : '') + (b.warm ? 'You haven\'t played for a while, so an easy start.' : b.easy ? 'A little easier for a few shots, then back to it later.' : 'Set the balls on the X marks.')); }
  else { drillStop(); A.mode = 'coach'; A.sess.mode = 'coach'; CO.plan = null; CO.sig = ''; CO.atStart = null; Object.assign(A.tk.O, { practice: true, autoRack: false, rackNew: false }); b.label = 'Racks with the coach, about ' + b.min + ' min';
    const prevD = P.done[P.done.length - 1], prevT = prevD && prevD.kind === 'drill' ? (A.sess.drillTries || []).slice(prevD.tries0).filter(t => t.id === prevD.id) : null;
    blockCard('Now: ' + b.label, (prevT && prevT.length ? DRILL.byId(prevD.id).name + ' done: made ' + prevT.filter(t => t.made).length + ' of ' + prevT.length + '. ' : '') + (A.livePlan ? 'Rack the balls and play; the coach plans each shot.' : 'Rack the balls and play; the coach watches.')); }
  dbg('plan_block', { kind: b.kind, id: b.id || null, shots: b.shots || null, min: b.min || null, warm: !!b.warm, easy: !!b.easy });
}
function planTick() {
  const P = A.plan, b = P && P.cur; if (!b) return; const mins = (Date.now() - P.t0) / 60000;
  if (!P.said && P.mins && mins >= P.mins) { P.said = true; toast('That\'s your ' + (P.mins >= 60 ? P.mins / 60 + ' hour' + (P.mins > 60 ? 's' : '') : P.mins + ' minutes') + '. The coach keeps going if you do.', 6000); dbg('plan_time', { mins: Math.round(mins) }); }
  if (b.kind === 'drill') { const ts = (A.sess.drillTries || []).slice(b.tries0).filter(t => t.id === b.id); if (!ts.length) return;
    // a cold start that is going badly gets 3 more easy shots, once
    if (b.warm && ts.length === 4 && ts.filter(t => t.made).length <= 1 && !b.more) { b.more = true; b.shots += 3; dbg('plan_warm_more', {}); return; }
    const half = Math.floor(ts.length / 2), rate = a => a.length ? a.filter(t => t.made).length / a.length : 0;
    if (!b.easy && !b.warm && ts.length >= 6 && ts.slice(-4).every(t => !t.made) && rate(ts.slice(half)) <= rate(ts.slice(0, half))) {
      dbg('plan_struggle', { id: b.id, tries: ts.length, made: ts.filter(t => t.made).length }); P.back = (P.back || []).concat([b.id]);
      const dd = DRILL.byId(b.id), lv = drlv()[b.id] || 0; P.queue.unshift({ kind: 'drill', id: b.id, shots: 4, easy: true, round: dd.rounds ? Math.max(0, lv - 1) : undefined, level: dd.rounds ? undefined : 0 }, { kind: 'racks', min: 10 }); return planNext(); }
    if (ts.length >= b.shots) { const mk = ts.filter(t => t.made).length / ts.length, lv = drlv()[b.id] || 0, dd = DRILL.byId(b.id), top = dd.rounds ? dd.rounds.length - 1 : Math.max(0, dd.levels.length - 3); // (a block of 9 needs 3 steps left)
      if (!b.warm && !b.easy) drlvSet(b.id, mk >= 0.67 ? Math.min(top, lv + 1) : mk <= 0.34 ? Math.max(0, lv - 1) : lv);
      dbg('plan_drill_done', { id: b.id, made: ts.filter(t => t.made).length, of: ts.length }); return planNext(); } }
  else if (b.kind === 'racks') { const m = (Date.now() - b.t0) / 60000; if (m >= b.min && (A.rackOver || m >= b.min + 5)) return planNext(); }
}
const FG_KEY = KEY + '.fargo';
function fargo() { try { const v = +localStorage.getItem(FG_KEY); return v >= 200 && v <= 800 ? v : 500; } catch (e) { return 500; } }
const levelMph = L => { const ps = ptScale(); return ps ? ps[L] : { soft: 1.6, medium: 3.2, hard: 6 }[L]; };
// a draw is hit harder than a roll at the same word (owner, Nov 10: a soft draw is a little more than a stop shot, a medium
// one a much harder hit that comes back several diamonds, a hard one nearly break speed, to the short cushion and on): the
// draw test's speeds are the player's medium roll, hard roll and half again; follow is the rolls' own
const drawMph = (d, L) => d === 'draw' ? { soft: levelMph('medium'), medium: levelMph('hard'), hard: 1.5 * levelMph('hard') }[L] : levelMph(L);
const spinFit = res => { const f = COACH.fitSpinAll((res || []).filter(q => q.turn != null).map(q => ({ k: q.k, mph: levelMph(q.L), turn: q.turn })), A.P || makeP(A.ft)); return f && f.tip > 0.05 && f.tip < 0.4 ? f : null; };
// the plan's speed in words (before V3.15 plans gave power 1-10: nearest of the player's three)
function powerWord(st) {
  if (st.speed) return st.speed;
  const mph = st.mph || COACH.POWER_MPH[Math.max(0, Math.min(9, Math.round(st.power) - 1))], d = ptScale() || { soft: 1.6, medium: 3.2, hard: 6 };
  return PT_LEVELS.reduce((b, L) => Math.abs(Math.log(mph / d[L])) < Math.abs(Math.log(mph / d[b])) ? L : b, 'soft');
}
const TESTS = {
  power: { name: 'Power test', steps: [].concat(...PT_LEVELS.map(L => [L, L, L])).map(L => ({ L })), say: s => 'roll the cue ball alone up the table, your ' + s.L.toUpperCase() },
  spin: { name: 'Spin test', steps: [].concat(...[1, 2, 3].map(k => PT_LEVELS.map(L => ({ k, L })))), say: s => 'cue ball on the foot spot, aim at the middle diamond of the short cushion: ' + s.k + ' tip' + (s.k > 1 ? 's' : '') + ' LEFT, your ' + s.L.toUpperCase() },
  draw: { name: 'Draw test', steps: [].concat(...['draw', 'follow'].map(d => PT_LEVELS.map(L => ({ d, L })))), say: s => 'a ball about 2 diamonds straight ahead, hit it full: your ' + s.L.toUpperCase() + ' ' + s.d.toUpperCase() }
};
function stArm() { if (A.tk) A.tk.S.setup = false; } // every lone roll is a shot in the test, not the cue ball put in place
function stStart(kind) { if (A.drill) drillStop(); if (A.bu) buStop(true); A.stest = { kind, i: 0, res: [], start: null }; stArm(); stTag(); dbg('stroke_test', { kind, start: true }); }
function stStop() { const t = A.stest; A.stest = null; $('#drillTag').hidden = true; if (t) dbg('stroke_test', { kind: t.kind, stop: true }); }
function stTag() { const t = A.stest, el = $('#drillTag'); if (!t) return; stArm(); const T = TESTS[t.kind]; el.hidden = false; el.textContent = T.name + ': ' + T.say(T.steps[t.i]) + ' · ' + (t.i + 1) + ' of ' + T.steps.length; }
const footSpots = () => [[A.P.L / 4, A.P.W / 2], [A.P.L * 3 / 4, A.P.W / 2]];
function stShot(sh, row) {
  const t = A.stest; if (!t) return; const T = TESTS[t.kind], step = T.steps[t.i], nm = T.name;
  const real = (sh.paths || []).find(q => q.key === sh.cueKey), moved = (sh.paths || []).filter(q => q.key !== sh.cueKey && Math.hypot(q.p[q.p.length - 1][1] - q.p[0][1], q.p[q.p.length - 1][2] - q.p[0][2]) > 1.5);
  const again = m => { toast(nm + ': ' + m + '. Again, please'); dbg('stroke_test', { kind: t.kind, i: t.i, skip: m }); stTag(); };
  const pts = real ? real.p.map(q => [q[1], q[2]]) : [], len = (() => { let s0 = 0; for (let i = 1; i < pts.length; i++) s0 += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s0; })();
  // the cue ball hardly moved (an object ball put back by hand): setting up
  if (pts.length < 3 || len < 3) { dbg('stroke_test', { kind: t.kind, i: t.i, setup: true, len: r1(len) }); stTag(); return; }
  const p0 = pts[0], pe = pts[pts.length - 1], near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;
  // a move into place: it ends where the rolls start (and did not start there)
  const home = t.kind === 'spin' ? footSpots() : t.start ? [t.start] : [];
  if (home.some(h => near(pe, h, 8) && !near(p0, h, 8))) { toast(nm + ': set up, not counted'); dbg('stroke_test', { kind: t.kind, i: t.i, setup: true }); stTag(); return; }
  if (sh.scratch) return again('it went in a pocket, so it could not be measured');
  let res = null;
  if (t.kind === 'power' || t.kind === 'spin') {
    if (moved.length || row.made.length) return again('only the cue ball, please');
    if (t.kind === 'power' && len < 24) return again('too short to be a roll (under 2 ft)');
    if (t.kind === 'power') {
      let j = 1; while (j < pts.length - 1 && Math.hypot(pts[j][0] - p0[0], pts[j][1] - p0[1]) < 4) j++;
      const v = COACH.speedFor(p0, [pts[j][0] - p0[0], pts[j][1] - p0[1]], len, A.P); if (!v) return again('could not measure that one');
      res = { L: step.L, mph: r1(v / 17.6), len: Math.round(len) }; toast(nm + ': your ' + step.L + ' ' + res.mph + ' mph (' + Math.round(len / 12) + ' ft rolled)');
    } else {
      if (!footSpots().some(h => near(p0, h, 8))) return again('start from the foot spot');
      const f = COACH.fitSpin(pts, levelMph(step.L), A.P); if (!f) return again('it did not come straight back off the short cushion');
      // the swerve on the way in: how far the cue ball's way in is off straight at the middle diamond
      res = Object.assign({ k: step.k, L: step.L }, f); toast(nm + ': ' + step.k + ' tip' + (step.k > 1 ? 's' : '') + ' left, ' + step.L + ': came off ' + Math.abs(Math.round(f.turn)) + '° to the ' + ((f.rail === 'right') === (f.turn > 0) ? 'left' : 'right') + ' (' + Math.abs(Math.round(f.ain)) + '° in)');
    }
  } else {
    // the object ball: the one that moved; at a hard draw it is in the pocket before the next look and never seen moving
    // (Nov 9 22:20: both hard draws thrown out), so the ball that sat on the cue ball's line before the shot, taken as gone
    let ob = moved.length === 1 ? moved[0] : null, o0 = null, oEnd = null, oLen = 0, oIn = row.made.length > 0;
    if (moved.length > 1) return again('hit one object ball, straight');
    if (ob) { const oq = ob.p.map(q => [q[1], q[2]]); for (let i = 1; i < oq.length; i++) oLen += Math.hypot(oq[i][0] - oq[i - 1][0], oq[i][1] - oq[i - 1][1]); o0 = oq[0]; oEnd = oq[oq.length - 1]; }
    else {
      let j = 1; while (j < pts.length - 1 && Math.hypot(pts[j][0] - p0[0], pts[j][1] - p0[1]) < 2) j++;
      const d = [pts[j][0] - p0[0], pts[j][1] - p0[1]], dl = Math.hypot(d[0], d[1]) || 1, u = [d[0] / dl, d[1] / dl];
      // (the cue ball's first seen move can already be on its way back from the hit, so either way along that line: the
      // ball nearest the line, within 7 in of it)
      const cands = (sh.before || []).filter(b => b.key !== sh.cueKey).map(b => { const v = [b.x - p0[0], b.y - p0[1]], t = v[0] * u[0] + v[1] * u[1]; return { b, t: Math.abs(t), off: Math.abs(v[0] * u[1] - v[1] * u[0]) }; }).filter(q => q.t > 2 * A.P.R && q.off < 7).sort((a, b) => a.off - b.off);
      if (!cands.length) return again('hit one object ball, straight');
      o0 = [cands[0].b.x, cands[0].b.y]; oIn = true;
    }
    const f = COACH.fitDraw(p0, pe, o0, oEnd, oLen, oIn, drawMph(step.d, step.L), A.P, step.d); if (!f) return again('could not measure that one');
    res = Object.assign({ d: step.d, L: step.L }, f); toast(nm + ': your ' + step.L + ' ' + step.d + ': the cue ball ' + (f.along < 0 ? 'came back ' + Math.round(-f.along) : 'went on ' + Math.round(f.along)) + ' in');
  }
  if (!t.start) t.start = p0;
  t.res.push(res); dbg('stroke_test', Object.assign({ kind: t.kind, i: t.i }, res));
  if (++t.i < T.steps.length) return stTag();
  // done: what is kept
  const mid = xs => { const m = xs.slice().sort((a, b) => a - b); return m.length ? m[Math.floor(m.length / 2)] : null; };
  let words = '', kept = null;
  if (t.kind === 'power') {
    const d = { t: Date.now(), res: t.res }; for (const L of PT_LEVELS) d[L] = mid(t.res.filter(q => q.L === L).map(q => q.mph));
    const ok = d.soft < d.medium && d.medium < d.hard; if (ok) try { localStorage.setItem(PT_KEY, JSON.stringify(d)); } catch (e) { }
    kept = d; words = ok ? 'Your soft rolls ' + d.soft + ' mph, medium ' + d.medium + ', hard ' + d.hard + '. The plan now plans with your speeds.' : 'Your soft, medium and hard came out ' + d.soft + ', ' + d.medium + ' and ' + d.hard + ' mph: not in order, so not kept. Try it again from the Menu.';
  } else if (t.kind === 'spin') {
    // one tip in the simulation's side spin: the middle of each roll's spin over its tips (rolls that turned under 3 degrees
    // say little: left out)
    // (V3.16: the cushion's grip and one tip fitted to all the rolls together)
    const f = spinFit(t.res), tip = f ? f.tip : null;
    kept = Object.assign({ t: Date.now(), tip, res: t.res }, f || {}); if (f) stSave('spin', kept);
    words = t.res.map(q => q.k + ' tip' + (q.k > 1 ? 's' : '') + ' ' + q.L + ': ' + Math.abs(Math.round(q.turn)) + '°').join(', ') + '. ' + (f ? 'The plan now counts your tips and your cushions.' : 'Too little turn to measure your tips: not kept.');
  } else {
    // the most draw and the most follow measured (V3.16: any level, not only the hard one)
    const dr = t.res.filter(q => q.d === 'draw' && q.err < 8), fo = t.res.filter(q => q.d === 'follow' && q.err < 8);
    const draw = dr.length ? Math.min(-0.15, ...dr.map(q => q.b)) : null, follow = fo.length ? Math.max(0.15, ...fo.map(q => q.b)) : null;
    kept = { t: Date.now(), draw, follow, res: t.res }; stSave('draw', kept);
    words = t.res.map(q => q.L + ' ' + q.d + ': ' + (q.along < 0 ? Math.round(-q.along) + ' in back' : Math.round(q.along) + ' in on')).join(', ') + '. The plan now keeps to the draw and follow you have.';
  }
  dbg('stroke_test', { kind: t.kind, done: true, kept });
  A.stest = null; $('#drillTag').hidden = true;
  showCard('<div><b>' + nm + ' done</b><p>' + words + '</p></div><div class="row"><button class="btn" data-act="close">Close</button></div>');
}
function drawManual(c, S2, F) {
  // (V3.25.1: the cushion points; a pocket's two joined as they are set; all eight set, the cushions' lines through them to
  // the corners where they cross, each corner a dot)
  const m = A.man, q = m.length === 8 ? quadFromRailPoints(m) : null;
  if (q) { c.strokeStyle = 'rgba(255,184,77,.9)'; c.lineWidth = 1.2; c.beginPath(); q.forEach((p, i) => { const s = S2(p); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); c.closePath(); c.stroke();
    for (const p of q) { const s = S2(p); c.fillStyle = '#ffb84d'; c.beginPath(); c.arc(s[0], s[1], 3.5, 0, Math.PI * 2); c.fill(); } }
  else for (let i = 0; i + 1 < m.length; i += 2) { const a = S2(m[i]), b = S2(m[i + 1]); c.strokeStyle = 'rgba(255,184,77,.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  for (const p of m) { const s = S2(p); c.strokeStyle = '#ffb84d'; c.lineWidth = 1.5; c.beginPath(); c.arc(s[0], s[1], 6, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(s[0] - 10, s[1]); c.lineTo(s[0] + 10, s[1]); c.moveTo(s[0], s[1] - 10); c.lineTo(s[0], s[1] + 10); c.stroke(); }
  // the magnifier: 4x the picture around the corner being placed, above the finger so the finger does not hide it
  const d = A.drag; if (!d || !m[d.i]) return;
  const rc = ov.getBoundingClientRect(), p = m[d.i], R = 58, Z = 4, cx = d.fx - rc.left, cy = Math.max(R + 8, d.fy - rc.top - R - 46);
  c.save(); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
  const sw = 2 * R / (Z * F.k); c.drawImage(A.frame, p[0] - sw / 2, p[1] - sw / 2, sw, sw, cx - R, cy - R, 2 * R, 2 * R);
  c.strokeStyle = '#ffb84d'; c.lineWidth = 1; c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke(); c.restore();
  c.strokeStyle = 'rgba(234,241,244,.9)'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
}

// Each ball: a thin ring just outside it (dashed while hidden) and a small label above. A rolling ball is drawn where it
// should be by now (its last spot plus its speed times the time since that look, at most 0.3 s on and not past a
// cushion), so the ring moves with the ball between looks instead of jumping after it. Labels that would cover another
// label or ball try the other sides; in a tight bunch they go further out on a thin leader line. A label keeps the side it
// had while that side stays free, so labels do not jump from look to look.
const LAB = new Map(); // ball key -> side index it used last
const TAILV = new Map(); // ball key -> the speed its tail is drawn for
function drawBalls(c, S2, F) {
  const tk = A.tk, P = A.P, now = performance.now() / 1000, items = [];
  for (const b of tk.balls()) {
    let x = b.x, y = b.y;
    // (V3.26: a ball the follower has moving, seen in the last tenth of a second: where it saw it, 20 to 30 times a second)
    const f = FOL.S && b.state !== 'hidden' ? FOL.S.balls.get(b.key) : null;
    if (f && f.moving && !f.lost && !f.miss && now - f.t < 0.12) { const q = folToTable(f.x, f.y); x = q[0]; y = q[1]; }
    else if (b.state === 'moving') { const dt = Math.min(0.3, Math.max(0, now - tk.S.t)); x = Math.min(P.L - P.R, Math.max(P.R, x + b.vx * dt)); y = Math.min(P.W - P.R, Math.max(P.R, y + b.vy * dt)); }
    // (V4.3, top view: a ball the camera puts on or past a cushion is drawn on the cloth, against it, unless it is in a pocket's
    // mouth. Seen Dec 27 13:35: the 1 at the far side pocket drawn on the rail; the camera's place for a far ball can be an
    // inch or two out.)
    if (A.topOn && !P.pockets.some(pk => Math.hypot(x - pk.x, y - pk.y) < pk.r + 3)) { x = Math.min(P.L - P.R, Math.max(P.R, x)); y = Math.min(P.W - P.R, Math.max(P.R, y)); }
    const s = S2(A.cam.proj(x, y, P.R)), r = Math.max(5, A.cam.ballRad(x, y, P.R, P.R) * F.k) + 1;
    const col = b.num == null ? 'rgba(234,241,244,.75)' : b.sure ? '#59d6e8' : '#ffb84d';
    const t = b.num == null ? '?' : (b.num === 0 ? 'Q' : String(b.num)) + (b.sure ? '' : '?');
    items.push({ b, s, r, col, t, tx: x, ty: y });
  }
  // Trails, in each ball's own colour (a banded ball's alternates white and its colour), from the tracker's own positions,
  // so a jagged one means a tracking problem: a thin line for the whole of the ball's path in the shot, kept until the
  // next shot starts, and over it a tail behind a rolling ball, solid at the ball and fading and narrowing behind it,
  // longer the faster the ball goes and shrinking away as it stops.
  const pathCol = (key, num) => { const cl = BCOL.get(key), base = cl && cl.rgb ? 'rgb(' + cl.rgb.join(',') + ')' : num != null ? BALLCOL[num] : '#eaf1f4';
    return { col: cl && cl.white || num === 0 ? '#f4f1e8' : cl && cl.black || num === 8 ? '#0c0d0f' : base, band: cl ? cl.band : num === 9 }; };
  const line = (pts, w, a, pc) => { if (pts.length < 2) return; c.globalAlpha = a; c.lineWidth = w; c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]));
    c.setLineDash([]); c.strokeStyle = pc.band ? '#f4f1e8' : pc.col; c.stroke(); if (pc.band) { c.setLineDash([5, 5]); c.strokeStyle = pc.col; c.stroke(); c.setLineDash([]); } };
  c.lineCap = 'round'; c.lineJoin = 'round';
  const dtv = Math.min(0.1, Math.max(0, now - (A.tailT || now))); A.tailT = now;
  // (V3.23, owner Nov 17: where the ball was not seen, a hard shot's gaps, the trail goes the way it must have gone, off
  // the ball it hit and the cushions, rather than straight to where it was next found: src/v3/trail.js)
  const tsh = tk.S.shot || tk.S.shots[tk.S.shots.length - 1], thit = tsh ? trailHit(tsh) : null;
  for (const [key, e] of PATH) {
    if (e.pts.length < 2 || moved(e.pts) < 1) continue;
    const it = items.find(i => i.b.key === key), pc = pathCol(key, it ? it.b.num : e.num), proj = q => S2(A.cam.proj(q.x, q.y, P.R));
    const raw = e.pts.slice(); if (it && it.b.state !== 'hidden') raw.push({ t: tk.S.t, x: it.tx, y: it.ty });
    const pts = TRAIL.fill(raw, P, tsh && key === tsh.cueKey ? thit : null).map(q => ({ x: q.x, y: q.y }));
    line(pts.map(proj), 1.3, 0.6, pc);
    // a dot where the ball started, about half an inch across (a ball is 2 1/4 in)
    const s0 = proj(pts[0]), rd = Math.max(2, A.cam.ballRad(pts[0].x, pts[0].y, P.R, 0.25) * F.k);
    c.globalAlpha = 0.9; c.fillStyle = pc.col; c.strokeStyle = pc.col === '#0c0d0f' ? 'rgba(244,241,232,.8)' : 'rgba(11,16,20,.7)'; c.lineWidth = 1;
    c.beginPath(); c.arc(s0[0], s0[1], rd, 0, Math.PI * 2); c.fill(); c.stroke();
    // the tail: its length in inches follows the ball's speed (smoothed, so it grows and shrinks rather than jumps)
    const v = it && it.b.state === 'moving' ? Math.hypot(it.b.vx, it.b.vy) : 0, tv = TAILV.get(key) || 0, sv = tv + (v - tv) * Math.min(1, dtv * 5); TAILV.set(key, sv);
    let len = Math.min(40, sv * 0.45); if (len < 0.5 || !it) continue;
    const tail = [pts[pts.length - 1]];
    for (let i = pts.length - 2; i >= 0 && len > 0; i--) { const a = tail[tail.length - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y); if (d <= len) { tail.push(b); len -= d; } else { tail.push({ x: a.x + (b.x - a.x) * len / d, y: a.y + (b.y - a.y) * len / d }); len = 0; } }
    const sp = tail.map(proj), wMax = Math.max(2, it.r * 0.45), n = sp.length - 1;
    for (let i = 1; i <= n; i++) { const u = (i - 0.5) / n; line([sp[i - 1], sp[i]], wMax * (1 - u) + 1.3 * u, 0.95 * (1 - u) + 0.25 * u, pc); }
  }
  for (const k of [...TAILV.keys()]) if (!PATH.has(k)) TAILV.delete(k);
  c.globalAlpha = 1; c.setLineDash([]); c.lineCap = 'butt'; c.lineJoin = 'miter';
  if (A.topOn) { topBalls(c, items); return; }
  // (owner, Nov 3: no circle round the balls; the number small, on the ball itself, to the side only where balls are
  // bunched; in a drill only its two balls. A ball out of sight or about to be called in keeps a faint dashed outline.)
  if (A.drill && A.drill.st && drillPts(A.drill.st) && !A.drill.inRun) { const ps = drillPts(A.drill.st), near = it => ps.some(p => p && Math.hypot(it.tx - p[0], it.ty - p[1]) < 8); for (let i = items.length - 1; i >= 0; i--) if (!near(items[i])) items.splice(i, 1); }
  if (A.bu && A.bu.lay && !A.bu.finished) { const L = A.bu.lay, ps = [L.O, L.C, L.tball].concat(L.others || []).filter(Boolean), near = it => ps.some(p => Math.hypot(it.tx - p[0], it.ty - p[1]) < 8) || it.b.num === 0; for (let i = items.length - 1; i >= 0; i--) if (!near(items[i])) items.splice(i, 1); }
  c.lineWidth = 1; c.setLineDash([3, 3]); c.globalAlpha = 0.4;
  for (const it of items) if (it.b.state === 'hidden' || it.b.state === 'pending') { c.strokeStyle = it.col; c.beginPath(); c.arc(it.s[0], it.s[1], it.r, 0, Math.PI * 2); c.stroke(); }
  c.setLineDash([]); c.globalAlpha = 1;
  c.font = '600 10px system-ui, -apple-system, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const bunched = it => items.some(o => o !== it && Math.hypot(o.s[0] - it.s[0], o.s[1] - it.s[1]) < 2.6 * it.r);
  for (const it of items) if (!bunched(it)) { c.lineWidth = 2.5; c.strokeStyle = 'rgba(11,16,20,.55)'; c.strokeText(it.t, it.s[0], it.s[1] + 0.5); c.fillStyle = it.col; c.fillText(it.t, it.s[0], it.s[1] + 0.5); }
  const H = 14, placed = [], hit = (a, q) => a.x < q.x + q.w && q.x < a.x + a.w && a.y < q.y + q.h && q.y < a.y + a.h;
  const free = box => box.x >= 0 && box.y >= 0 && box.x + box.w <= F.w && box.y + box.h <= F.h && !placed.some(q => hit(box, q)) &&
    !items.some(o => { const cx = Math.max(box.x, Math.min(o.s[0], box.x + box.w)), cy = Math.max(box.y, Math.min(o.s[1], box.y + box.h)); return Math.hypot(cx - o.s[0], cy - o.s[1]) < o.r; });
  // sides: above, upper right, upper left, right, left, below; then the same further out (with a leader line)
  const DIRS = [[0, -1], [0.75, -0.75], [-0.75, -0.75], [1, 0], [-1, 0], [0, 1]];
  const at = (it, k) => { const far = k >= DIRS.length, [dx, dy] = DIRS[k % DIRS.length], w = c.measureText(it.t).width + 8, g = it.r + (far ? 2.6 * H : 2);
    const cx = it.s[0] + dx * (g + w / 2 * Math.abs(dx)), cy = it.s[1] + dy * (g + H / 2 * Math.abs(dy)); return { x: cx - w / 2, y: cy - H / 2, w, h: H, cx, cy, far }; };
  // bunched balls first, so they get first choice of the free sides
  const crowd = it => items.filter(o => o !== it && Math.hypot(o.s[0] - it.s[0], o.s[1] - it.s[1]) < 4 * it.r).length;
  for (const it of items.filter(bunched).sort((a, b) => crowd(b) - crowd(a))) {
    const last = LAB.get(it.b.key), order = [...Array(DIRS.length * 2).keys()]; if (last != null) { order.splice(order.indexOf(last), 1); order.unshift(last); }
    let box = null, k0 = 0; for (const k of order) { const q = at(it, k); if (free(q)) { box = q; k0 = k; break; } }
    if (!box) { box = at(it, 0); k0 = 0; } // nowhere free: above, as before
    LAB.set(it.b.key, k0); placed.push(box);
    if (box.far) { c.strokeStyle = it.col; c.lineWidth = 1; c.beginPath(); const a = Math.atan2(box.cy - it.s[1], box.cx - it.s[0]); c.moveTo(it.s[0] + Math.cos(a) * it.r, it.s[1] + Math.sin(a) * it.r); c.lineTo(box.cx - Math.cos(a) * Math.min(box.w / 2, H / 2), box.cy - Math.sin(a) * H / 2); c.stroke(); }
    c.fillStyle = 'rgba(11,16,20,.55)'; c.fillRect(box.x, box.y, box.w, box.h);
    c.fillStyle = it.col; c.fillText(it.t, box.cx, box.cy + 0.5);
  }
  for (const k of [...LAB.keys()]) if (!items.some(it => it.b.key === k)) LAB.delete(k);
}

// ---------- taps: name a ball ----------
// a finger on the screen shakes the phone a little: the tracker does not start a shot for a moment after one
ov.addEventListener('pointerdown', () => { if (A.tk) A.tk.touched(); });
ov.addEventListener('click', e => {
  const F = fit(), rc = ov.getBoundingClientRect(), x = (e.clientX - rc.left - F.x) / F.k, y = (e.clientY - rc.top - F.y) / F.k;
  if (A.phase !== 'run' || !A.tk) return;
  let best = null, bd = 1e9;
  for (const b of A.tk.balls()) { const p = A.cam.proj(b.x, b.y, A.P.R), d = Math.hypot(p[0] - x, p[1] - y), r = A.cam.ballRad(b.x, b.y, A.P.R, A.P.R); if (d < Math.max(30 / F.k, 2.6 * r) && d < bd) { bd = d; best = b; } }
  if (best) openPick(best);
});
function openPick(b) {
  A.pick = b.key; $('#pickTitle').textContent = b.num == null ? 'Which ball is this?' : 'This is the ' + (b.num === 0 ? 'cue ball' : b.num) + (b.sure ? '' : '?') + ' · which ball is it?';
  const g = $('#pickGrid'); g.innerHTML = '';
  for (const n of A.tk.O.ids) {
    const btn = document.createElement('button'); btn.className = 'chip' + (n === b.num ? ' on' : '');
    btn.innerHTML = '<i style="background:' + BALLCOL[n] + (n === 9 ? ';box-shadow:inset 0 0 0 3px #f4f1e8' : n === 0 ? ';background-image:radial-gradient(circle at 35% 35%, #d03a2f 0 2px, transparent 2.5px),radial-gradient(circle at 70% 65%, #d03a2f 0 2px, transparent 2.5px)' : '') + '"></i>' + (n === 0 ? 'Cue' : n);
    btn.onclick = () => pickBall(n); g.appendChild(btn);
  }
  $('#sheet').hidden = false;
}
function closePick() { $('#sheet').hidden = true; A.pick = null; }
function pickBall(n) {
  const b = A.tk.S.tracks.find(t => t.key === A.pick); closePick(); if (!b) return;
  const was = b.num; saveTap(b, n, was); A.tk.pin(b.key, n); dbg('tap', { key: b.key, num: n, was, at: [r1(b.x), r1(b.y)] });
  toast(n === was ? 'Kept: the ' + (n === 0 ? 'cue ball' : n) : 'Renamed: the ' + (n === 0 ? 'cue ball' : n) + (was != null ? ' (was ' + (was === 0 ? 'cue' : was) + ')' : ''));
}
// (V3.24: on a drill's or the exam's marks the spot is not remembered, only the track dropped: balls are set there again and
// again. Nov 16 20:57, F4: a stale track of the 3 on its mark was tapped away, the spot remembered as "not a ball", and the
// 3 set there for the next shots was never seen)
function onMarks(x, y) { const ps = [].concat(A.drill && A.drill.st ? drillPts(A.drill.st) || [] : [], A.bu && A.bu.lay ? [A.bu.lay.O, A.bu.lay.C, A.bu.lay.tball] : []).filter(Boolean); return ps.some(p => Math.hypot(p[0] - x, p[1] - y) < 6); }
$('#pickNot').onclick = () => { const k = A.pick, b = A.tk.S.tracks.find(t => t.key === k); closePick(); if (b) { saveTap(b, 'not', b.num); const was = JSON.stringify(A.tk.S.shallow), nAt = A.tk.S.notAt.length, mark = onMarks(b.x, b.y); A.tk.notBall(k); if (mark && A.tk.S.notAt.length > nAt) A.tk.S.notAt.length = nAt; const learnt = JSON.stringify(A.tk.S.shallow) !== was; if (learnt) shallowSave(); dbg('tap_not', { key: k, shallow: learnt ? A.tk.S.shallow : undefined, mark: mark || undefined }); toast(learnt ? 'Removed: a ball lying in the pocket. Remembered for this pocket' : 'Removed: not a ball'); } };
$('#pickPocket').onclick = () => { const k = A.pick; closePick(); A.tk.inPocket(k); dbg('tap_pocketed', { key: k }); toast('Marked as in a pocket'); };
$('#pickCancel').onclick = closePick;
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closePick(); });
// every tap is a labelled picture of one of the owner's balls: kept for retraining the reader
function saveTap(b, label, was) {
  const sp = b.sp; if (!sp || !A.fctx) return;
  try {
    const s = Math.ceil(3.2 * Math.max(3, sp.r)), x0 = Math.floor(sp.px - s / 2), y0 = Math.floor(sp.py - s / 2), c = document.createElement('canvas'); c.width = c.height = s;
    c.getContext('2d').drawImage(A.frame, x0, y0, s, s, 0, 0, s, s);
    c.toBlob(bl => bl && bl.arrayBuffer().then(a => { const t = { n: A.taps.length + 1, t: Date.now() - DBG.t0, label, was, px: r1(sp.px), py: r1(sp.py), r: r1(sp.r), p: sp.p ? sp.p.map(v => r2(v)) : null, png: new Uint8Array(a) }; A.taps.push(t); STORE.put(DBG.t0, tapName(t), t.png); if (A.taps.length > 400) A.taps.shift(); }), 'image/png');
  } catch (e) { }
}

// ---------- cards, menu, toast ----------
function showCard(html, mini, cls) { const c = $('#card'); c.innerHTML = html; c.hidden = false; c.classList.toggle('mini', !!mini); c.classList.toggle('tst', cls === 'tst'); $('#cam').classList.toggle('manual', !!mini); }
function hideCard() { $('#card').hidden = true; $('#cam').classList.remove('manual'); }
$('#card').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.drill) { drillStart(b.dataset.drill, +(b.dataset.round || 0)); return; }
  if (b.dataset.bu) { buStart(b.dataset.bu); return; }
  if (b.dataset.ft) { A.ft = +b.dataset.ft; save(); A.P = makeP(A.ft); A.tk = makeTracker(A.P, Object.assign(TK_OPTS(A.mode), { stance: stanceAt, shallow: shallowGet() })); A.nShots = 0; dbg('ft', { ft: A.ft }); refind('Table size ' + A.ft + ' ft: looking again…'); return; }
  const a = b.dataset.act;
  if (a === 'accept') acceptTable(); else if (a === 'retry') refind(); else if (a === 'manual') beginManual();
  else if (a === 'undo') { if (A.man && A.man.length) A.man.pop(); if (A.man) manualCard(); }
  else if (a === 'view') { A.view = A.view === 'top' ? 'cam' : 'top'; save(); dbg('view', { v: A.view }); hideCard(); } // (V4.2, owner Dec 27 21:00: switch during play, from the Menu)
  else if (a === 'home') goHome(); else if (a === 'close') hideCard(); else if (a === 'refind') { hideCard(); refind(); } else if (a === 'rack') { hideCard(); $('#rackBtn').onclick(); }
  else if (a === 'dbg') saveDebug(b); else if (a === 'useman') useManual();
  else if (a === 'drills') drillMenu(); else if (a === 'drill_stop') drillStop();
  else if (a === 'bu_menu') buMenu(); else if (a === 'bu_stop' || a === 'bu_close') buStop(); else if (a === 'bu_fix') buFix();
  else if (a === 'tc_balls') tcBalls(); else if (a === 'tc_capture') tcCapture(); else if (a === 'tc_rings') { A.tchk.listed = true; tcBalls(); } else if (a === 'tc_list') tcBalls(true); else if (a === 'tc_nob') { A.tchk.balls = null; $('#drillTag').hidden = true; tcCard(); } else if (a === 'tc_save') tcSave(); else if (a === 'tc_again') { A.tchk.cur = null; hideCard(); refind(); } else if (a === 'tc_next') { hideCard(); tcNext(); } else if (a === 'tc_combine') tcCombine(); else if (a === 'tc_done') tcDone();
  else if (a && a.startsWith('st_')) { hideCard(); const k = a.slice(3); if (A.stest) stStop(); else stStart(k); }
  // (Check my stroke taken out, V3.8.9, owner Nov 8: the stroke is read on every shot anyway, shown in the review; the
  // full-rate close-up clips it added were for checking the measure, done on Nov 2, and its message after each shot asked
  // the player to look at the phone. A.strokeCheck stays false.)
});
$('#menuBtn').onclick = () => showCard('<div><b>Menu</b><p>' + (A.tk ? A.tk.S.shots.length + ' shots so far.' : '') + '</p></div><div class="row">' + (A.stest ? '<button class="btn" data-act="st_stop">Stop the ' + TESTS[A.stest.kind].name.toLowerCase() + '</button>' : '') + (A.bu ? '<button class="btn" data-act="bu_stop">Stop the BU exam</button>' : '') + (A.mode === 'tablecheck' ? '<button class="btn" data-act="tc_next">Table check: next spot</button><button class="btn" data-act="tc_done">Table check: spots so far</button>' : '') + (A.drill ? '<button class="btn" data-act="drill_stop">Stop the drill: ' + DRILL.byId(A.drill.id).name + '</button>' : '') + (A.mode === 'coach' && !A.stest ? '<button class="btn" data-act="view">' + (A.view === 'top' ? 'Show the camera picture' : 'Show the top view') + '</button>' : '') + (A.mode === 'play' || A.mode === 'coach' ? '<button class="btn" data-act="rack">New rack (it is usually found by itself)</button>' : '') + '<button class="btn" data-act="refind">Find the table again</button><button class="btn" data-act="dbg">Save debug</button><button class="btn" data-act="home">Home</button><button class="btn" data-act="close">Close</button></div>');
// (pressed again after the rack was done by itself, or twice: no shot since, so it is not another rack)
$('#rackBtn').onclick = () => { if (!A.tk) return; const dup = A.tk.S.setup && A.tk.S.shots.length === A.tk.S.rackAt; A.tk.newRack(); flushShots(); PATH.clear(); rackOpen(); dbg('new_rack', dup ? { dup: true } : {}); toast('New rack. Names come once the break spreads the balls.'); };
let toastT = 0;
// A drill's or the exam's result as a picture in the middle of the screen (V3.24.1, owner Nov 17: the words are hard to read
// from the TV): a green check drawn in, with sparkles, for a make; a red X that slams in, shakes and sags, for a miss; a yellow
// question mark that wobbles when the app cannot tell. The words stay as well. (CSS in page.html, #fx)
let fxT = null;
function fx(kind) {
  const el = $('#fx'); if (!el) return; const star = 'M0 -9 L2.2 -2.2 L9 0 L2.2 2.2 L0 9 L-2.2 2.2 L-9 0 L-2.2 -2.2 Z'; let marks = '';
  if (kind === 'ok') { marks = '<path class="mark" d="M36 62 L53 78 L86 43" style="--l:72;animation-delay:.33s"/>';
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + 0.3, x = 60 + 50 * Math.cos(a), y = 60 + 50 * Math.sin(a);
      marks += '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"><path class="spark" d="' + star + '" style="fill:' + ['#fff3a0', '#b8ffcf', '#ffffff'][i % 3] + ';--dx:' + (30 * Math.cos(a)).toFixed(1) + 'px;--dy:' + (30 * Math.sin(a)).toFixed(1) + 'px;animation-delay:' + (0.48 + (i % 3) * 0.09).toFixed(2) + 's"/></g>'; } }
  else if (kind === 'no') marks = '<path class="mark" d="M41 41 L79 79" style="--l:54;animation-delay:.3s"/><path class="mark" d="M79 41 L41 79" style="--l:54;animation-delay:.42s"/>';
  else marks = '<path class="mark" d="M44 47 C44 31 76 31 76 47 C76 60 60 58 60 72" style="--l:82;animation-delay:.3s"/><circle class="dot" cx="60" cy="86" r="5.5"/>';
  el.className = kind; el.innerHTML = '<svg viewBox="0 0 120 120"><g class="disc"><circle class="ring" cx="60" cy="60" r="48"/>' + marks + '</g></svg>'; el.hidden = false;
  clearTimeout(fxT); fxT = setTimeout(() => { el.hidden = true; el.innerHTML = ''; }, 1800); dbg('fx', { kind });
}
function toast(t, ms) { dbg('toast', { s: t }); const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, ms || 3500); }

// ---------- Save debug: one zip (log, shot pictures, tapped balls). Two taps: iPhone only shares right after a tap. ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, crc = crc32(data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, name); off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + (b.byteLength || b.length), 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return new Blob(parts.concat(central, [e.buffer]), { type: 'application/zip' });
}
const tapName = t => 'taps/' + String(t.n).padStart(3, '0') + '-' + (t.label === 0 ? 'cue' : t.label) + '.png';
// Save debug (V3.1.0, owner Oct 31): the whole session from the phone's storage, in zip files small enough to upload (with
// the clips a session can be 60 MB or more): part 1 has the log and the first pictures, each part says which part of how
// many it is (part.json). All the parts go in one share (V3.1.3, owner Nov 1: one part at a time, the button did not
// offer the next), so Save to Files takes them together. With no session on this page (Home, after Safari closed it), it
// is the last session kept on the phone.
// (28 MB as Files counts, a million bytes: V3.1.2 counted 29 x 1,048,576, which Files showed as 30.4 MB, over the limit)
const PART_MAX = 28e6;
async function packDebug() {
  const enc = new TextEncoder(), here = !!A.sess && DBG.ev.length > 0;
  let sid = DBG.t0, files = [], logData = null;
  if (here) { dbgPersist(); logData = enc.encode(JSON.stringify(logObject())); await STORE.put(sid, 'log.json', logData); files = await STORE.files(sid); }
  else { const ss = await STORE.sessions(); if (ss.length) { sid = ss[0].sid; files = await STORE.files(sid); } }
  const lf = files.find(f => f.name === 'log.json'); files = files.filter(f => f.name !== 'log.json');
  if (!logData) logData = lf ? lf.data : enc.encode(JSON.stringify(logObject())); // nothing kept: this page's log (with the backup of the last one)
  if (!files.length) files = [...A.pics.entries()].map(([k, v]) => ({ name: k, data: v })).concat(A.taps.map(t => ({ name: tapName(t), data: t.png })));
  files.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const groups = []; let cur = [{ name: 'log.json', data: logData }], size = logData.length;
  for (const f of files) { const n = f.data.length + f.name.length + 80; if (size + n > PART_MAX) { groups.push(cur); cur = []; size = 0; } cur.push(f); size += n; }
  groups.push(cur);
  const d = new Date(sid), pad = n => String(n).padStart(2, '0'), stem = 'chalkline-v3-debug-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
  const parts = groups.map((g, i) => {
    if (groups.length > 1) g = g.concat([{ name: 'part.json', data: enc.encode(JSON.stringify({ session: d.toISOString(), part: i + 1, of: groups.length, files: g.length })) }]);
    const blob = makeZip(g), name = stem + (groups.length > 1 ? '-part' + (i + 1) + 'of' + groups.length : '') + '.zip';
    let file = null; try { file = new File([blob], name, { type: 'application/zip' }); } catch (e) { }
    return { blob, file, name, mb: blob.size / 1e6 };
  });
  dbg('export', { parts: parts.length, files: files.length + 1, mb: parts.map(p => r1(p.mb)), stored: !STORE.err, here });
  return parts;
}
let DBGZIP = null; // { parts, all, i, t }: parts packed; all: they can go in one share; else the next one to share
const mbText = mb => (mb < 0.1 ? '<0.1' : mb.toFixed(1)) + ' MB';
function shareLabel(z) {
  if (z.all) return 'Share debug file' + (z.parts.length > 1 ? 's (' + z.parts.length + ' parts, ' : ' (') + mbText(z.parts.reduce((a, p) => a + p.mb, 0)) + ')';
  const p = z.parts[z.i]; return z.parts.length > 1 ? 'Share part ' + (z.i + 1) + ' of ' + z.parts.length + ' (' + mbText(p.mb) + ')' : 'Share debug file (' + mbText(p.mb) + ')';
}
const canShare = files => !!(navigator.canShare && files.every(f => f) && navigator.canShare({ files }));
async function saveDebug(btn) {
  const z = DBGZIP;
  if (z && Date.now() - z.t < 10 * 60000) { // a tap: share at once, nothing awaited before it (Safari shares only straight after a tap)
    if (z.all) {
      DBGZIP = null; btn.textContent = 'Save debug';
      try { await navigator.share({ files: z.parts.map(p => p.file) }); return; }
      catch (e) { if (e && e.name === 'AbortError') { DBGZIP = z; btn.textContent = shareLabel(z); return; } z.all = false; z.i = 0; DBGZIP = z; btn.textContent = shareLabel(z); toast('They would not go together: tap to share them one at a time.'); return; }
    }
    if (z.i < z.parts.length) {
      const p = z.parts[z.i++]; if (z.i >= z.parts.length) { DBGZIP = null; btn.textContent = 'Save debug'; } else btn.textContent = shareLabel(z);
      if (canShare([p.file])) { try { await navigator.share({ files: [p.file] }); return; } catch (e) { if (e && e.name === 'AbortError') { z.i--; DBGZIP = z; btn.textContent = shareLabel(z); return; } } }
      download(p); return;
    }
  }
  DBGZIP = null; const label = btn.textContent; btn.textContent = 'Packing…';
  let parts; try { parts = await packDebug(); } catch (e) { btn.textContent = label; toast('Could not pack the debug file: ' + String(e && e.message || e).slice(0, 60)); return; }
  if (!canShare([parts[0].file])) { btn.textContent = 'Save debug'; for (const p of parts) download(p); return; }
  DBGZIP = { parts, all: canShare(parts.map(p => p.file)), i: 0, t: Date.now() }; btn.textContent = shareLabel(DBGZIP); dbg('export_share', { all: DBGZIP.all, parts: parts.length });
  toast('Ready: tap "Share", then Save to Files → Google Drive → Chalkline test uploads' + (parts.length > 1 && DBGZIP.all ? ' (all ' + parts.length + ' parts go together).' : '.'));
}
function download(z) { try { const a = document.createElement('a'); a.href = URL.createObjectURL(z.blob); a.download = z.name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 500); toast('Debug file saved'); } catch (e) { toast('Could not save the debug file on this phone.'); } }

renderHome();
window.__v3 = { A, DBG, DET, start, acceptTable, look, packDebug, goHome, WATCH, STORE, STK, buStart, buScore, buFix }; // for the browser tests
