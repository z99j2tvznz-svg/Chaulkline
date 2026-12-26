// The ball finder on the graphics chip (WebGPU), in headless Chromium's software WebGPU (SwiftShader, slow: about 20 s
// a look). V3.27: the finder's run is set up once and replayed every look ("graph capture"), so the runtime stops making
// new GPU bind groups each look; without that they piled up until Safari closed the page (Nov 22, about 125 looks).
// Checks: capture is on, no new bind groups after the first look, and the same balls as the processor on a real frame.
// Skipped where the browser offers no WebGPU.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { serve } = require('./lib/serve.js');

const ROOT = path.join(__dirname, '..'), FIX = path.join(ROOT, 'tests/fixtures/v3');
const jpg = fs.readdirSync(FIX).find(f => f.endsWith('.jpg') && f.startsWith('rec-20261018'));
const ARGS = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'];

async function run(page, srv, ep, n) {
  return page.evaluate(async ({ url, ep, n }) => {
    const gpu = []; DET.onGpu = m => gpu.push(m);
    await DET.load({ base: new URL('../', location.href).href, ep, finder: DET.pickShape(16, 9) });
    const im = new Image(); im.src = url; await im.decode();
    const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0);
    let spots = null; for (let i = 0; i < n; i++) spots = await DET.find(cv, cv.width, cv.height);
    return { ep: DET.ep, capture: DET.capture, gpu, spots: spots.map(s => [s.px, s.py, s.score]) };
  }, { url: srv.url + '/tests/fixtures/v3/' + encodeURIComponent(jpg), ep, n });
}

test('graphics chip: the finder replays one set-up run, no bind groups pile up, same balls as the processor', { timeout: 600000 }, async t => {
  const srv = await serve(ROOT), browser = await chromium.launch({ args: ARGS });
  try {
    const page = await browser.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(srv.url + '/check/index.html'); await page.waitForFunction(() => window.ort && window.DET);
    if (!await page.evaluate(async () => !!(navigator.gpu && await navigator.gpu.requestAdapter()))) { t.skip('no WebGPU in this browser'); return; }
    // DET counts per 50 looks; read the counters straight after a few looks instead
    const g = await run(page, srv, 'webgpu', 3);
    assert.strictEqual(g.ep, 'webgpu'); assert.strictEqual(g.capture, true, 'graph capture on: ' + JSON.stringify(g.gpu));
    const counts = await page.evaluate(async url => {
      const im = new Image(); im.src = url; await im.decode();
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0);
      const P = GPUDevice.prototype, bg = P.createBindGroup; let n = 0; P.createBindGroup = function () { n++; return bg.apply(this, arguments); };
      for (let i = 0; i < 2; i++) await DET.find(cv, cv.width, cv.height); P.createBindGroup = bg; return n;
    }, srv.url + '/tests/fixtures/v3/' + encodeURIComponent(jpg));
    assert.strictEqual(counts, 0, 'bind groups made in 2 replayed looks');
    const page2 = await browser.newPage(); await page2.goto(srv.url + '/check/index.html'); await page2.waitForFunction(() => window.ort && window.DET);
    const c = await run(page2, srv, 'wasm', 1);
    assert.ok(g.spots.length >= 5 && Math.abs(g.spots.length - c.spots.length) <= 1, 'balls: graphics chip ' + g.spots.length + ', processor ' + c.spots.length);
    let same = 0; for (const a of c.spots) if (g.spots.some(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5)) same++;
    assert.ok(same >= c.spots.length - 1, same + ' of ' + c.spots.length + ' balls in the same place');
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
