// Reproduction for the stacked-canvas click bug (main map). Run with the Playwright MCP
// browser_run_code_unsafe tool (filename). Inside this test browser only, requests to
// https://athensgis.gr/ are answered from the local repo when the file exists (so the local
// index.html + JS run under the real origin and data.athensgis.gr's CORS accepts them); anything
// else goes to the network. Then checks that clicking a wildfire polygon opens its attributes:
//   1. wildfires only, 2. with Rivers and Streams (a line layer) on, 3. after rivers is off again,
//   4. with a point layer (Hospitals) on. Also checks a map click on empty ground still closes the box.
async (page) => {
  const ROOT = 'c:/Users/k24ma/OneDrive/GIS/Repo/';
  const WITH_FIX = true;   // set false to serve an empty JS/canvas-pane-events.js (the pre-fix behaviour)
  const r0 = {};
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const local = [];
  await p.route('https://athensgis.gr/**', route => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\//, '') || 'index.html';
    if (!WITH_FIX && rel === 'JS/canvas-pane-events.js') return route.fulfill({ body: '/* disabled */', contentType: 'text/javascript' });
    return route.fulfill({ path: ROOT + rel }).then(() => local.push(rel)).catch(() => route.continue());
  });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('https://athensgis.gr/index.html', { waitUntil: 'networkidle' });
  await p.getByText('EXPLORE THE MAP').click({ timeout: 8000 }).catch(() => {});
  await p.getByRole('button', { name: 'Reject' }).click({ timeout: 3000 }).catch(() => {});
  await p.mouse.click(848, 96); await p.waitForTimeout(400);   // close the News box (it covers the map)
  r0.newsOpen = await p.evaluate(() => { const e = document.elementFromPoint(560, 250); return !!e.closest('.announcement-box'); });
  async function toggle(id) {
    await p.evaluate((id) => { const it = document.getElementById(id).closest('.layer-item'); for (const c of [it.dataset.categoryId, it.dataset.subcategoryId]) { const hd = document.querySelector('[aria-controls="' + c + '"]'); if (hd && hd.getAttribute('aria-expanded') !== 'true') hd.click(); } }, id);
    await p.waitForTimeout(400); await p.locator('label[for="' + id + '"]').click(); await p.waitForTimeout(4000);
  }
  async function view() { await p.evaluate(() => { AthensGIS.map.setView([38.13, 23.86], 11, { animate: false }); AthensGIS.map.panBy([-150, 60], { animate: false }); return 1; }); await p.waitForTimeout(2500); }
  const shown = () => p.evaluate(() => getComputedStyle(document.getElementById('infoBox')).display !== 'none');
  const EMPTY = [560, 250];   // open ground near Skourta at this view: no fire, river or hospital
  async function clickFire() { await p.mouse.click(EMPTY[0], EMPTY[1]); await p.waitForTimeout(600); await p.mouse.click(950, 470); await p.waitForTimeout(1500); return shown(); }
  const r = Object.assign({ withFix: WITH_FIX }, r0);
  await toggle('Wildfires_Attica_2015-2025'); await view();
  r.firesOnly = await clickFire();
  await toggle('Rivers_and_Streams'); await view();
  r.withLineOn = await clickFire();
  await toggle('Rivers_and_Streams');
  r.afterLineOff = await clickFire();
  await toggle('Hospitals'); await view();
  r.withPointsOn = await clickFire();
  r.emptyPointHasFeature = await p.evaluate(([x, y]) => { const map = AthensGIS.map, pt = map.containerPointToLayerPoint(map.mouseEventToContainerPoint({ clientX: x, clientY: y })); let hit = false; map.eachLayer(l => { if (l._containsPoint && l.options.interactive && l._containsPoint(pt)) hit = true; }); return hit; }, EMPTY);
  await p.mouse.click(EMPTY[0], EMPTY[1]); await p.waitForTimeout(800);   // empty ground: box should close
  r.emptyClickCloses = !(await shown());
  r.cursorOverFire = await p.evaluate(() => { const e = document.elementFromPoint(950, 470); return getComputedStyle(e).cursor; });
  await p.mouse.move(950, 470); await p.waitForTimeout(400); await p.mouse.move(952, 471); await p.waitForTimeout(400);
  r.cursorOverFire = await p.evaluate(() => getComputedStyle(document.elementFromPoint(952, 471)).cursor);
  await p.mouse.move(EMPTY[0], EMPTY[1], { steps: 6 }); await p.waitForTimeout(400); await p.mouse.move(EMPTY[0] + 2, EMPTY[1] + 1); await p.waitForTimeout(400);
  r.cursorAfterLeaving = await p.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [EMPTY[0] + 2, EMPTY[1] + 1]);
  r.errors = errs;
  r.servedLocally = local.filter(x => /\.(html|js)$/.test(x)).length + ' html/js files, e.g. ' + local.filter(x => /canvas|map-init|index/.test(x)).join(', ');
  await ctx.close();
  return r;
}
