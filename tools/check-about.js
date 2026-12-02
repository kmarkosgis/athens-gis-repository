// Checks the About page in a browser (Playwright MCP: browser_run_code_unsafe with this file).
// Inside its own browser context only, requests to https://athensgis.gr/ are answered from the local repo when the
// file exists, so the local about.html runs under the real origin and the live layer list / descriptions load.
// Reports: page errors, the live counts, layer names compared with the live layers.json, anchors, table rows.
async (page) => {
  const ROOT = 'c:/Users/k24ma/OneDrive/GIS/Repo/';
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.route('https://athensgis.gr/**', r => {
    const rel = decodeURIComponent(new URL(r.request().url()).pathname).replace(/^\//, '') || 'index.html';
    return r.fulfill({ path: ROOT + rel }).catch(() => r.continue());
  });
  const errs = [], warns = [];
  p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  p.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') warns.push(m.text().slice(0, 200)); });
  await p.goto('https://athensgis.gr/about.html', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelector('#layer-table-body time') || document.querySelector('#ms-status:not([hidden])'), null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const q = s => document.querySelector(s);
    const live = await fetch('https://data.athensgis.gr/data/layers.json', { cache: 'no-cache' }).then(x => x.json()).catch(() => null);
    const tableNames = [...document.querySelectorAll('#layer-table-body .layer-name')].map(e => e.textContent);
    const ids = ['main','top','introduction','what-it-is','about-me','story','repository-structure','how-its-built','whats-inside','using-the-map','search-and-athena','data-and-documentation','metadata-score','sources-and-citation','sources','licence-and-citation','limitations','viewer-3d','viewer-3d-basics','route-shade','contact'];
    return {
      stats: [...document.querySelectorAll('[data-stat]')].map(e => e.dataset.stat + '=' + e.textContent).join(' '),
      chartNote: q('#layer-chart-note') && q('#layer-chart-note').textContent,
      msStatus: q('#ms-status') && (q('#ms-status').hidden ? 'hidden' : q('#ms-status').textContent),
      appScore: q('#ms-app-score') && q('#ms-app-score').textContent,
      gauge: q('#ms-gauge') && q('#ms-gauge').getAttribute('aria-label'),
      tableRows: document.querySelectorAll('#layer-table-body tr').length,
      tableLayers: tableNames.length,
      datedLayers: document.querySelectorAll('#layer-table-body time').length,
      liveLayersJson: live ? (Array.isArray(live) ? live.length : JSON.stringify(live).length) : 'unavailable',
      liveShape: live ? Object.keys(live).slice(0, 4) : null,
      catPanels: [...document.querySelectorAll('#catsRow .cat-panel')].map(s => s.getAttribute('aria-label') + (s.querySelector('.pic-none') ? ' (no image)' : '') + ' ' + ((s.querySelector('.cat-meta') || {}).textContent || '')),
      missingIds: ids.filter(id => !document.getElementById(id)),
      tableSample: [...document.querySelectorAll('#layer-table-body tr')].slice(0, 2).map(tr => tr.innerText.replace(/\s+/g, ' ').slice(0, 220))
    };
  });
  await p.screenshot({ path: ROOT + '.playwright-mcp/chk-about-top.png' });
  r.errs = errs; r.warns = warns.slice(0, 8);
  await ctx.close();
  return r;
}
