// === Dataset Search Module ===
// Client-side fuzzy search over a manifest built at runtime from
// AthensGIS.layerCategories (JS/layer-control.js) plus each dataset's info/*.txt
// metadata file - no build step, so a new layer entry + its .txt is searchable
// immediately. Per-feature enrichment (attribute values, field names, feature
// count) is filled in lazily the first time a dataset is actually loaded onto
// the map, reusing data already fetched to render it - see enrichLoadedEntry().
// Selecting a result checks the matching layer checkbox (reusing the existing
// load path in layer-control.js), expands its category/subcategory panel, and
// flies the map to its extent.

(function () {

  var manifest = [];
  var entryByCheckboxId = {};
  var fuse = null;
  var input = null;
  var resultsEl = null;
  var lastMatches = [];
  var activeIndex = -1;
  var debounceTimer = null;
  var aiInFlight = false;
  var chatHistory = [];
  var pendingActions = [];
  var resultsMinimized = false;
  var mode = 'search'; // 'search' (fuzzy database search, the default) | 'athena' (ask the AI assistant) - see #datasetSearchModeToggle
  var modeToggleBtn = null;
  var MODE_STORAGE_KEY = 'datasetSearchMode';

  // Starts (once) the loading of every layer's description and resolves when it is done.
  // Set in init(); see startMetadataLoad() there.
  var ensureMetadata = function () { return Promise.resolve(); };

  function init() {
    input = document.getElementById('datasetSearchInput');
    resultsEl = document.getElementById('datasetSearchResults');
    if (!input || !resultsEl) return;

    manifest = buildManifest();
    manifest.forEach(function (entry) {
      entryByCheckboxId[entry.name.replace(/\s+/g, '_')] = entry;
    });
    manifest.forEach(enrichWithSearchableValues);
    rebuildFuseIndex();

    // .txt metadata never blocks search - name/category/tag matching already works from
    // the manifest built above. It is one request per layer (about 90), so it is kept out
    // of the page's first moments, when the basemap, the scripts and any layer's tiles are
    // competing for the same connections: it starts once the page has loaded and the
    // browser is idle, or at once if someone reaches for the search box first.
    var metadataPromise = null;
    function startMetadataLoad() {
      if (metadataPromise) return metadataPromise;
      metadataPromise = loadMetadataForEntries(manifest).then(function () {
        // The layer rows' source lines and i buttons (JS/layer-control.js) read the same files through this.
        AthensGIS.layerAbout.loaded = true;
        document.dispatchEvent(new CustomEvent('athensgis:layer-about-ready'));
        manifest.forEach(enrichWithSearchableValues);
        rebuildFuseIndex();
        // Someone already typing gets the fuller results without typing again.
        if (mode !== 'athena' && document.activeElement === input && input.value.trim()) runSearch(input.value.trim());
      });
      return metadataPromise;
    }
    // askAI() sends Athena each layer's description; it waits for them through this.
    ensureMetadata = startMetadataLoad;
    window.AthensGIS = window.AthensGIS || {};
    AthensGIS.layerAbout = layerAboutApi(function (id) { return entryByCheckboxId[id] || null; }, function () { return ensureMetadata(); });
    function startMetadataLoadWhenIdle() {
      if (window.requestIdleCallback) window.requestIdleCallback(startMetadataLoad, { timeout: 4000 });
      else setTimeout(startMetadataLoad, 1500);
    }
    if (document.readyState === 'complete') startMetadataLoadWhenIdle();
    else window.addEventListener('load', startMetadataLoadWhenIdle);
    var searchWidget = document.getElementById('datasetSearchWidget');
    if (searchWidget) {
      searchWidget.addEventListener('pointerdown', startMetadataLoad);
      searchWidget.addEventListener('focusin', startMetadataLoad);
    }

    // Fields/attributeValues/featureCount/bbox, precomputed offline over each
    // dataset's complete data by tools/build-pmtiles.mjs (data/dataset-manifest.json)
    // and loaded once at startup by JS/layer-control.js. Applying it here means every
    // dataset is searchable by attribute value from page load - including
    // ones never toggled on this session, and pmtiles-backed ones the render path no
    // longer fully downloads. enrichLoadedEntry() below remains as a fallback for
    // whatever the manifest doesn't cover (not yet regenerated, a brand-new layer).
    var ag = window.AthensGIS || {};
    (ag.datasetManifestReady || Promise.resolve({})).then(function (manifestData) {
      var any = false;
      manifest.forEach(function (entry) {
        if (applyManifestEntry(entry, manifestData)) any = true;
      });
      if (any) rebuildFuseIndex();
    });

    // Lazily enriches a dataset's fields/attributeValues/featureCount the first
    // time it's actually loaded onto the map (checked here, in the sidebar, or
    // via selectDataset below) - reusing data already fetched to render it, so
    // no dataset is ever fetched solely to build the search index. Skipped for any
    // entry the manifest above already covered.
    document.addEventListener('change', function (e) {
      var cb = e.target;
      if (!cb || cb.tagName !== 'INPUT' || cb.type !== 'checkbox' || !cb.checked) return;
      var entry = entryByCheckboxId[cb.id];
      if (entry) enrichLoadedEntry(entry);
    });

    input.addEventListener('input', function () {
      // Typing a new prompt always means the user wants to see what happens next
      // (suggestions/thinking/answer) - a minimized history would hide that, so
      // expand immediately rather than waiting on the search debounce below.
      if (resultsMinimized) setResultsMinimized(false);
      autoGrowInput();
      clearTimeout(debounceTimer);
      // Athena mode is for asking a question, not browsing dataset-name matches -
      // fuzzy suggestions would just be noise until Enter actually asks it, so
      // fall back to the same "nothing live yet" view an empty query gets.
      if (mode === 'athena') { showHistoryOnly(); return; }
      var q = input.value.trim();
      debounceTimer = setTimeout(function () { runSearch(q); }, 200);
    });
    input.addEventListener('keydown', onKeyDown);
    input.addEventListener('focus', function () {
      if (input.value.trim() && lastMatches.length) resultsEl.classList.add('open');
    });
    // Re-measure, not just re-place: the box changes size between the desktop and narrow layouts.
    window.addEventListener('resize', autoGrowInput);
    autoGrowInput();
    // Clicking outside the widget no longer auto-closes the results/history box
    // (search suggestions or Athena's reply) - it stays open until explicitly
    // dismissed: Escape (onKeyDown below), picking a result (selectDataset),
    // the clear button, or the minimize toggle.

    var clearBtn = document.getElementById('datasetSearchClear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function (e) {
        e.preventDefault();
        clearTimeout(debounceTimer);
        input.value = '';
        autoGrowInput();
        closeResults();
        input.focus();
      });
    }

    modeToggleBtn = document.getElementById('datasetSearchModeToggle');
    if (modeToggleBtn) {
      var storedMode = null;
      try { storedMode = localStorage.getItem(MODE_STORAGE_KEY); } catch (e) { /* private mode etc. - just default to 'search' */ }
      mode = (storedMode === 'athena') ? 'athena' : 'search';
      applyMode();

      modeToggleBtn.addEventListener('click', function (e) {
        e.preventDefault();
        mode = (mode === 'athena') ? 'search' : 'athena';
        try { localStorage.setItem(MODE_STORAGE_KEY, mode); } catch (e2) { /* not persisted this session - harmless */ }
        applyMode();
        // Reflect the new mode immediately rather than leaving a stale suggestions
        // list up (search -> athena) or the box sitting empty despite existing
        // text (athena -> search).
        var q = input.value.trim();
        if (mode === 'athena' || !q) showHistoryOnly();
        else runSearch(q);
        input.focus();
      });
    }
  }

  // ── Search / Athena mode toggle ─────────────────────────────────────────────
  // Updates everything that reflects the current mode: the toggle button's
  // icon/title/aria state, its "on" styling, and the input's placeholder.
  // Persisted across reloads via localStorage (best-effort - see the try/catch
  // around the read/write at each call site).
  function applyMode() {
    if (!modeToggleBtn) return;
    var athena = mode === 'athena';
    // Icon swap is pure CSS now (search-icon/athena-icon opacity keyed off
    // .athena-mode below) - toggling that one class handles it.
    modeToggleBtn.title = athena ? 'Switch to database search' : 'Switch to Athena assistant';
    modeToggleBtn.setAttribute('aria-label', modeToggleBtn.title);
    modeToggleBtn.setAttribute('aria-pressed', athena ? 'true' : 'false');
    modeToggleBtn.classList.toggle('athena-mode', athena);
    if (input) {
      input.placeholder = athena ? 'Ask Athena...' : 'Search database...';
      // The accessible name follows the mode; the arrow-key hint only applies to search.
      input.setAttribute('aria-label', athena ? 'Ask Athena' : 'Search database');
      if (athena) input.removeAttribute('aria-describedby');
      else input.setAttribute('aria-describedby', 'datasetSearchHint');
    }
  }

  // ── Growable input box ──────────────────────────────────────────────────────
  // A single-line input can't wrap long prompts, so #datasetSearchInput is a
  // <textarea> instead. Rather than following scrollHeight continuously (which
  // reflows on every keystroke), height is quantized to whole lines - it grows
  // one line at a time, up to LINE_LIMIT, then scrolls internally past that.
  // The line height and vertical padding are read from style.css each time, because the
  // box is a different size on desktop (22px lines, 18px padding) and at 900px and below
  // (20px lines, 14px padding). These two are only the fallback if that cannot be read.
  var LINE_HEIGHT = 20;
  var V_PADDING = 14;
  var LINE_LIMIT = 6;

  function autoGrowInput() {
    var cs = window.getComputedStyle ? window.getComputedStyle(input) : null;
    var lh = cs ? parseFloat(cs.lineHeight) : NaN;
    var pad = cs ? parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) : NaN;
    if (lh > 0) LINE_HEIGHT = lh;
    if (pad >= 0) V_PADDING = pad;
    input.style.height = (V_PADDING + LINE_HEIGHT) + 'px'; // collapse to 1 line to re-measure scrollHeight
    var neededLines = Math.max(1, Math.ceil((input.scrollHeight - V_PADDING) / LINE_HEIGHT));
    var lines = Math.min(neededLines, LINE_LIMIT);
    input.style.height = (V_PADDING + lines * LINE_HEIGHT) + 'px';
    input.style.overflowY = neededLines > LINE_LIMIT ? 'auto' : 'hidden';
    positionResults();
  }

  // Keeps the results/reply dropdown flush above the input regardless of how
  // many lines it has grown to. Minimized sits flush against the input's top
  // border (no gap); expanded keeps a small gap so it doesn't look glued to it.
  var RESULTS_GAP_OPEN = 6;
  function positionResults() {
    var gap = resultsMinimized ? 0 : RESULTS_GAP_OPEN;
    resultsEl.style.bottom = (input.offsetHeight + gap) + 'px';
  }

  // ── Manifest: built at runtime from AthensGIS.layerCategories ───────────────────
  // Mirrors the app's own category-flattening (JS/layer-control.js's
  // normalizeSubcategories()/getCategoryItems()): a category value that's an
  // array is a flat, subcategory-less list; an object's "_items" key is also
  // subcategory-less, and every other key names a subcategory holding its own
  // list of {name, file[, type]} entries.
  function flattenCategory(catData) {
    var entries = [];
    if (Array.isArray(catData)) {
      catData.forEach(function (info) { entries.push({ info: info, subcategory: null }); });
      return entries;
    }
    if (!catData || typeof catData !== 'object') return entries;
    Object.keys(catData).forEach(function (key) {
      if (key === '_items') {
        (catData[key] || []).forEach(function (info) { entries.push({ info: info, subcategory: null }); });
      } else {
        (catData[key] || []).forEach(function (info) { entries.push({ info: info, subcategory: key }); });
      }
    });
    return entries;
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  var TAG_STOPWORDS = { and: 1, of: 1, the: 1, in: 1, for: 1, '1': 1, '2': 1, '3': 1, '4': 1 };
  function buildTags(name, category, subcategory) {
    var words = (name + ' ' + category + ' ' + (subcategory || '')).toLowerCase().match(/[a-z0-9]+/g) || [];
    var seen = {};
    var tags = [];
    words.forEach(function (w) {
      if (TAG_STOPWORDS[w] || seen[w]) return;
      seen[w] = true;
      tags.push(w);
    });
    return tags;
  }

  // Shared by both the normal per-category layers below and the two "common" layers
  // (Terrain, Shaded Relief) - those are rendered outside layerCategories entirely,
  // by dedicated code in JS/layer-control.js (renderReliefCommon/renderHillshadeCommon),
  // so they'd otherwise be invisible to search/Athena - see buildManifest() below.
  function buildManifestEntry(info, catName, subcategory, usedIds) {
    var id = slugify(info.name) || slugify(info.file);
    if (usedIds[id]) {
      var n = 2;
      while (usedIds[id + '-' + n]) n++;
      id = id + '-' + n;
    }
    usedIds[id] = true;

    // colorable/filterField mirror the exact conditions layer-control.js uses to
    // decide whether to render a COLOR button (no legend config - legend-styled
    // layers are colored by class, not a single border/fill) and a FILTER button
    // (an entry in window.layerFilterConfigs - see JS/layer-filter.js). Read here
    // so the assistant only ever proposes these actions for a dataset the real UI
    // actually offers them for.
    var hasLegend = !!((window.legendConfigs || {})[info.name]);
    var filterCfg = (window.layerFilterConfigs || {})[info.name];

    return {
      id: id,
      name: info.name,
      description: null,
      category: catName,
      subcategory: subcategory,
      file: info.file,
      // Override for the metadata .txt path when it doesn't match txtPathForFile(file)
      // (e.g. a data file that got renamed but kept its old info .txt) - see COMMON_LAYERS.
      infoFile: info.infoFile || null,
      // Original .geojson/.json path, set only for pmtiles-backed layers (see
      // JS/layer-control.js's layerCategories). Used to look up this dataset's
      // AthensGIS.datasetManifest entry and as the download source - .file
      // is the .pmtiles render source there, not a fetchable JSON document.
      geojson: info.geojson || null,
      type: info.type === 'raster' ? 'raster' : 'vector',
      // Covers all of Greece (greece: true in data/layers.json): the result shows a Greece tag after the name.
      greece: info.greece === true,
      source: null,
      contributors: null,
      uploaded: null,
      updated: null,
      license: null,
      coverage: null,
      updateFrequency: null,
      keywords: [],
      bbox: null,
      fields: [],
      attributeValues: {},
      featureCount: null,
      tags: buildTags(info.name, catName, subcategory),
      colorable: !hasLegend,
      filterField: (filterCfg && filterCfg.filterField) || null
    };
  }

  // The two "common" layers rendered outside layerCategories - kept minimal and
  // matched exactly to what JS/layer-control.js actually renders (name, file, and
  // whether it's raster) so selectDataset()/closeDataset()'s
  // document.getElementById(name.replace(/\s+/g,'_')) lookup finds the real
  // checkbox: its id was aligned to that same convention ('Terrain', 'Shaded_Relief')
  // specifically so these need no special-case lookup.
  var COMMON_LAYERS = [
    { name: 'Terrain', file: 'Environment/Relief0.pmtiles', geojson: null, type: 'vector' },
    // infoFile: shadedrelief.pmtiles' metadata .txt kept its old pre-pmtiles name
    // (info/Environment/Hillshade.txt) rather than being renamed alongside it -
    // without this override txtPathForFile() below would derive the wrong
    // 'Environment/shadedrelief.txt' (404) from the .pmtiles filename.
    { name: 'Shaded Relief', file: 'Environment/shadedrelief.pmtiles', infoFile: 'Environment/Hillshade.txt', geojson: null, type: 'raster' }
  ];

  function isInactiveCommonLayer(key) {
    var inactive = (window.AthensGIS && AthensGIS._inactiveLayerSet) || {};
    return Object.prototype.hasOwnProperty.call(inactive, key);
  }

  function buildManifest() {
    var layerCategories = (window.AthensGIS && AthensGIS.layerCategories) || window.layerCategories || {};
    var usedIds = {};
    var entries = [];

    Object.keys(layerCategories).forEach(function (catName) {
      flattenCategory(layerCategories[catName]).forEach(function (flat) {
        var info = flat.info;
        if (!info || !info.name || !info.file) return;
        entries.push(buildManifestEntry(info, catName, flat.subcategory, usedIds));
      });
    });

    COMMON_LAYERS.forEach(function (info) {
      // Terrain / Shaded Relief the admin dashboard switched off are not drawn, so not searchable.
      if (isInactiveCommonLayer(info.file)) return;
      entries.push(buildManifestEntry(info, 'Relief', null, usedIds)); // under the panel's Relief title
    });

    return entries;
  }

  function rebuildFuseIndex() {
    if (typeof Fuse === 'undefined') {
      console.warn('[dataset-search] Fuse.js failed to load; search is disabled.');
      return;
    }
    fuse = new Fuse(manifest, {
      includeScore: true,
      includeMatches: true,
      threshold: 0.35,
      ignoreLocation: true,
      minMatchCharLength: 2,
      // Weighted in the same order searchDatasets() ranks its exact matches: title,
      // keywords, source, then the info .txt, then attribute values.
      keys: [
        { name: 'name', weight: 0.4 },
        { name: 'keywords', weight: 0.15 },
        { name: 'tags', weight: 0.1 },
        { name: 'source', weight: 0.12 },
        { name: 'description', weight: 0.06 },
        { name: '_fullText', weight: 0.04 },
        { name: '_searchValues', weight: 0.08 },
        { name: 'category', weight: 0.03 },
        { name: 'subcategory', weight: 0.02 }
      ]
    });
  }

  // What a layer row in the panel says about its layer (JS/layer-control.js): the lines of its info/*.txt file,
  // by the layer's name. get(name) gives them, or null for a layer the search does not list; load() starts the
  // reading of the files (once) and resolves when it is done; loaded is true from then on.
  function layerAboutApi(entryById, load) {
    return {
      loaded: false,
      get: function (name) {
        var entry = entryById(String(name).trim().replace(/\s+/g, '_'));
        if (!entry) return null;
        return { description: entry.description, source: entry.source, coverage: entry.coverage, uploaded: entry.uploaded, updated: entry.updated };
      },
      load: load
    };
  }

  // ── Manifest: description/source/contributors/uploaded from info/*.txt ─────────
  // Format (see e.g. info/Amenities/foodshops.txt): a free-text description line,
  // followed by "<p>Key: value<p/>" lines. Mirrors what info-box.js already
  // expects when it renders AthensGIS.activeLayerInfos.
  function txtPathForFile(relFile) {
    return relFile.replace(/\.[^/.]+$/, '') + '.txt';
  }

  function parseMetadataTxtContent(raw) {
    var result = {
      description: null, uploaded: null, updated: null, contributors: null, source: null,
      license: null, coverage: null, updateFrequency: null, keywords: []
    };
    var lines = String(raw || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l.length > 0; });
    var kvLines = [];
    lines.forEach(function (line) {
      if (result.description === null && line.indexOf('<') !== 0) {
        result.description = line;
      } else {
        kvLines.push(line);
      }
    });
    kvLines.forEach(function (line) {
      var stripped = line.replace(/<\/?[^>]*>/g, '').trim();
      if (!stripped) return;
      var idx = stripped.indexOf(':');
      if (idx === -1) return;
      var key = stripped.slice(0, idx).trim().toLowerCase().replace(/\s+/g, ' ');
      var value = stripped.slice(idx + 1).trim();
      if (!value) return;
      if (key === 'uploaded') result.uploaded = value;
      else if (key === 'updated') result.updated = value;
      else if (key === 'contributors') result.contributors = value;
      else if (key === 'source') result.source = value;
      else if (key === 'license') result.license = value;
      else if (key === 'coverage') result.coverage = value;
      else if (key === 'update frequency') result.updateFrequency = value;
      else if (key === 'keywords') {
        result.keywords = value.split(',').map(function (k) { return k.trim(); }).filter(function (k) { return k.length > 0; });
      }
    });
    return result;
  }

  function txtToPlainText(raw) {
    return String(raw || '').replace(/<\/?[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // Goes through the app's own CDN-aware asset loader (JS/layer-control.js) when
  // available, so metadata resolves the same way on athensgis.gr / R2 as it does
  // for the info box; falls back to a plain relative fetch otherwise.
  function loadMetadataForEntries(entries) {
    var loader = (typeof window.loadLayerInfo === 'function')
      ? window.loadLayerInfo
      : function (rel) {
        return fetch('info/' + rel).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        });
      };

    return Promise.all(entries.map(function (entry) {
      var txtPath = entry.infoFile || txtPathForFile(entry.file);
      return loader(txtPath).then(function (raw) {
        var meta = parseMetadataTxtContent(raw);
        entry.description = meta.description;
        entry.uploaded = meta.uploaded;
        entry.contributors = meta.contributors;
        entry.source = meta.source;
        entry.coverage = meta.coverage;
        entry.updated = meta.updated;
        entry.keywords = meta.keywords;
        // The whole file as plain text, so search reaches every line of it (coverage,
        // contributors, license...), not just the description and source parsed above.
        entry._fullText = txtToPlainText(raw);
      }).catch(function () {
        console.warn('[dataset-search] No metadata .txt found for "' + entry.name + '" (info/' + txtPath + ').');
      });
    }));
  }

  // ── Lazy per-feature enrichment ──────────────────────────────────────────────
  // Fields/attribute-values/feature-count require scanning a dataset's actual
  // GeoJSON, which is only ever fetched (by layer-control.js) once the layer is
  // checked. Rather than eagerly downloading every dataset up front just to
  // build the search index (data/ is over a gigabyte across ~100 files), this
  // reuses that same fetch the moment it happens, the first time each dataset
  // is opened - free, and it's when its attributes matter most anyway.
  var ATTR_VALUE_CARDINALITY_CAP = 40; // fields with more distinct values than this are free-text/IDs, not categories
  var FIELD_SAMPLE_LIMIT = 25; // features scanned to collect property names

  function sampleFieldNames(features) {
    var fieldSet = {};
    for (var i = 0; i < Math.min(features.length, FIELD_SAMPLE_LIMIT); i++) {
      var props = features[i] && features[i].properties;
      if (props && typeof props === 'object') {
        Object.keys(props).forEach(function (k) { fieldSet[k] = true; });
      }
    }
    return Object.keys(fieldSet).sort();
  }

  function getAttributeValues(features) {
    var valueSets = {};
    var disqualified = {};
    features.forEach(function (f) {
      var props = f && f.properties;
      if (!props || typeof props !== 'object') return;
      Object.keys(props).forEach(function (key) {
        if (disqualified[key]) return;
        var v = props[key];
        if (v === null || v === undefined || v === '') return;
        var set = valueSets[key] || (valueSets[key] = {});
        set[String(v)] = true;
        if (Object.keys(set).length > ATTR_VALUE_CARDINALITY_CAP) {
          disqualified[key] = true;
          delete valueSets[key];
        }
      });
    });
    var out = {};
    Object.keys(valueSets).forEach(function (key) {
      var values = Object.keys(valueSets[key]).sort();
      if (values.length) out[key] = values;
    });
    return out;
  }

  // Applies one data/dataset-manifest.json entry (see tools/build-pmtiles.mjs) to a
  // manifest entry built by buildManifest(). Returns true if there was anything to
  // apply, so callers only pay for a Fuse rebuild when something actually changed.
  function applyManifestEntry(entry, manifestData) {
    if (!entry || entry.type === 'raster') return false;
    var key = entry.geojson || entry.file;
    var m = manifestData && manifestData[key];
    if (!m) return false;
    entry._enriched = true;
    if (typeof m.featureCount === 'number') entry.featureCount = m.featureCount;
    if (Array.isArray(m.fields)) entry.fields = m.fields;
    if (m.attributeValues && typeof m.attributeValues === 'object') entry.attributeValues = m.attributeValues;
    if (Array.isArray(m.bbox) && m.bbox.length === 4) entry.bbox = m.bbox;
    enrichWithSearchableValues(entry);
    return true;
  }

  function enrichLoadedEntry(entry) {
    if (entry._enriched || entry.type === 'raster') return;
    if (typeof isPmtilesFile === 'function' && isPmtilesFile(entry.file)) {
      enrichLoadedEntryPmtiles(entry);
      return;
    }
    waitForLayerCache(entry.file, 20000).then(function (features) {
      entry._enriched = true;
      entry.featureCount = features.length;
      entry.fields = sampleFieldNames(features);
      entry.attributeValues = getAttributeValues(features);
      var bounds = bboxFromCachedFeatures(entry.geojson || entry.file);
      if (bounds && bounds.isValid()) {
        entry.bbox = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
      }
      enrichWithSearchableValues(entry);
      rebuildFuseIndex();
    }).catch(function () { /* load failed/timed out - next check attempt retries */ });
  }

  // pmtiles-backed layers never populate _layerCache - rendering only ever holds
  // whatever tiles cover the CURRENT viewport (JS/pmtiles-loader.js), not the full
  // dataset - so waitForLayerCache() above would just time out for these. This
  // samples fields/attributeValues from whatever's actually rendered right now
  // instead: same "reuse data already fetched to render it" spirit as the plain-
  // layer path, just scoped to the current view rather than the whole dataset. It's
  // a sample, not the truth - applyManifestEntry() (data/dataset-manifest.json,
  // exact, whole-dataset) is still tried first at init() and overrides this once it
  // exists; featureCount is deliberately left unset here rather than reporting the
  // in-view count as if it were the total. bbox comes from the archive's own header
  // instead (exact, a few bytes, no relation to what's currently in view).
  function enrichLoadedEntryPmtiles(entry) {
    var ag = window.AthensGIS || {};
    var fileUrl = (typeof buildAssetUrl === 'function') ? buildAssetUrl('data', entry.file) : null;
    var bboxPromise = (fileUrl && ag.pmtiles && typeof ag.pmtiles.getHeaderBounds === 'function')
      ? ag.pmtiles.getHeaderBounds(fileUrl).catch(function () { return null; })
      : Promise.resolve(null);

    waitForRenderedFeatures(entry.file, 20000).then(function (features) {
      return bboxPromise.then(function (bb) {
        entry._enriched = true;
        entry.fields = sampleFieldNames(features);
        entry.attributeValues = getAttributeValues(features);
        if (Array.isArray(bb) && bb.length === 4 && bb.every(isFinite)) entry.bbox = bb;
        enrichWithSearchableValues(entry);
        rebuildFuseIndex();
      });
    }).catch(function () { /* load failed/timed out - next check attempt retries */ });
  }

  // Every feature currently rendered for a layer, across whichever poly/line/point
  // sub-layer(s) it has (see createLayerFromGeoJSON in JS/layer-control.js) - the
  // pmtiles equivalent of scanning AthensGIS._layerCache, just necessarily limited to
  // the current viewport instead of the whole dataset.
  function collectRenderedFeatures(file) {
    var group = window.AthensGIS && AthensGIS.geojsonLayers && AthensGIS.geojsonLayers[file];
    if (!group) return [];
    var out = [];
    function collect(sub) {
      if (sub && typeof sub.eachLayer === 'function') {
        sub.eachLayer(function (sl) { if (sl && sl.feature) out.push(sl.feature); });
      }
    }
    if (group._polyLayer || group._lineLayer || group._vecLayer) {
      collect(group._polyLayer); collect(group._lineLayer); collect(group._vecLayer);
    } else {
      collect(group);
    }
    return out;
  }

  function waitForRenderedFeatures(file, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var waited = 0, interval = 150;
      (function poll() {
        var features = collectRenderedFeatures(file);
        if (features.length) { resolve(features); return; }
        waited += interval;
        if (waited >= timeoutMs) { reject(new Error('timeout')); return; }
        setTimeout(poll, interval);
      })();
    });
  }

  // Flattens attributeValues ({field: [values]}) plus, when a legend config
  // exists for this dataset, its class keys/labels, into one searchable array.
  // Lets a query like "bakery" match "Food Shops" even though "bakery" never appears
  // in that dataset's name/description - it only exists as a value of its "shop" field.
  function enrichWithSearchableValues(entry) {
    var out = [];
    var attrValues = entry.attributeValues;
    if (attrValues && typeof attrValues === 'object') {
      Object.keys(attrValues).forEach(function (field) {
        var vals = attrValues[field];
        if (Array.isArray(vals)) out = out.concat(vals);
      });
    }
    var legendConfig = (window.legendConfigs || {})[entry.name];
    if (legendConfig && legendConfig.classes) {
      Object.keys(legendConfig.classes).forEach(function (key) {
        out.push(key);
        var label = legendConfig.classes[key] && legendConfig.classes[key].label;
        if (label) out.push(label);
      });
    }
    entry._searchValues = out;
  }

  // ── Public API ───────────────────────────────────────────────────────────────
  window.searchDatasets = searchDatasets;

  // ── Ranked search ────────────────────────────────────────────────────────────
  // Results come in this order of where the query was found:
  //   1. title (the layer name)
  //   2. keywords (the info .txt's Keywords line, plus the tags built from the
  //      name, category and subcategory)
  //   3. source (and contributors)
  //   4. description - the whole info .txt file, every line of it
  //   5. attribute values (e.g. "bakery" in Food Shops' shop field), with a
  //      "matched: <value>" hint since the name may not explain the match
  //   6. Fuse's fuzzy matches (typos, near-misses), after every exact match
  // Within a tier, the query found as typed ranks above its words found
  // separately (all of them, in any order). Words also match their simple
  // English singular/plural ("bakeries" finds "bakery", "pharmacy" finds
  // "Pharmacies"). A dataset is listed once, under the best tier it reaches.
  // Short queries (down to one letter) work too: the exact passes don't depend
  // on Fuse's threshold, which is normalized against each field's length.
  var SEARCH_TIER = { title: 0, keywords: 1, source: 2, description: 3, values: 4, fuzzy: 5 };

  function lower(text) { return String(text || '').toLowerCase(); }

  // A word plus its simple English singular/plural forms, so the query's word
  // is found inside either form of the word in the text.
  function wordForms(word) {
    var forms = [word];
    if (/ies$/.test(word)) forms.push(word.slice(0, -3) + 'y');
    else if (/(s|x|z|ch|sh)es$/.test(word)) forms.push(word.slice(0, -2));
    else if (/[^s]s$/.test(word)) forms.push(word.slice(0, -1));
    if (/[^aeiou]y$/.test(word)) forms.push(word.slice(0, -1) + 'ie');
    return forms.filter(function (f) { return f.length >= 3 || f === word; });
  }

  function queryWords(q) {
    return (q.match(/[^\s,.;:!?'"()\/]+/g) || [])
      .filter(function (w) { return w.length >= 2; })
      .map(wordForms);
  }

  function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // wordStart: found only where a word begins ("eat" is not found in "theaters").
  // The search box matches anywhere, so a fragment like "bus" finds "TrolleyBus";
  // Athena's context search (buildAIContext) uses word starts, where a short word
  // from a sentence matching inside unrelated words would only add noise.
  function containsText(text, needle, wordStart) {
    if (!wordStart) return text.indexOf(needle) !== -1;
    return new RegExp('(^|[^a-z0-9Ͱ-Ͽ])' + escapeRegExp(needle)).test(text);
  }

  // 0 = the whole query found as typed, 1 = every word found (in any of its
  // forms) somewhere in the text, -1 = not a match.
  function matchStrength(text, q, words, wordStart) {
    if (!text) return -1;
    if (containsText(text, q, wordStart)) return 0;
    if (!words.length) return -1;
    var all = words.every(function (forms) {
      return forms.some(function (f) { return containsText(text, f, wordStart); });
    });
    return all ? 1 : -1;
  }

  function tierTexts(entry) {
    var keywords = [].concat(
      Array.isArray(entry.keywords) ? entry.keywords : [],
      Array.isArray(entry.tags) ? entry.tags : [],
      entry.category || [],
      entry.subcategory || []
    );
    return [
      { tier: SEARCH_TIER.title, text: lower(entry.name) },
      { tier: SEARCH_TIER.keywords, text: lower(keywords.join('  ')) },
      { tier: SEARCH_TIER.source, text: lower([entry.source, entry.contributors].filter(Boolean).join('  ')) },
      { tier: SEARCH_TIER.description, text: lower(entry._fullText || entry.description) }
    ];
  }

  function bestMatch(entry, q, words, wordStart) {
    var tiers = tierTexts(entry);
    for (var t = 0; t < tiers.length; t++) {
      var strength = matchStrength(tiers[t].text, q, words, wordStart);
      if (strength !== -1) return { score: tiers[t].tier * 10 + strength, matches: null };
    }
    // Checked one value at a time (not joined into one haystack) so the hit can
    // carry a "matched: <value>" hint, same as a genuine Fuse match.
    var values = Array.isArray(entry._searchValues) ? entry._searchValues : [];
    var best = null;
    for (var i = 0; i < values.length; i++) {
      if (typeof values[i] !== 'string') continue;
      var s = matchStrength(lower(values[i]), q, words, wordStart);
      if (s !== -1 && (!best || s < best.s)) best = { s: s, value: values[i] };
      if (best && best.s === 0) break;
    }
    if (best) return { score: SEARCH_TIER.values * 10 + best.s, matches: [{ key: '_searchValues', value: best.value }] };
    return null;
  }

  // options.wordStart: see containsText().
  function searchDatasets(query, limit, options) {
    if (!query) return [];
    var wordStart = !!(options && options.wordStart);
    var max = limit || 10;
    var q = lower(query).trim();
    if (!q) return [];
    var words = queryWords(q);
    var seen = {};
    var results = [];

    manifest.forEach(function (entry, order) {
      var m = bestMatch(entry, q, words, wordStart);
      if (!m) return;
      seen[entry.id] = true;
      results.push({ item: entry, score: m.score, matches: m.matches, order: order });
    });

    // Fuse only fills in what no exact pass found (typos, near-misses), always
    // after every exact match.
    if (fuse) {
      fuse.search(query, { limit: max }).forEach(function (fm, i) {
        if (seen[fm.item.id]) return;
        seen[fm.item.id] = true;
        results.push({ item: fm.item, score: SEARCH_TIER.fuzzy * 10 + (fm.score || 0), matches: fm.matches, order: i });
      });
    }

    // A tie keeps the layer panel's order (or, for fuzzy matches, Fuse's own ranking).
    results.sort(function (a, b) { return (a.score - b.score) || (a.order - b.order); });
    return results.slice(0, max);
  }

  // If a result matched via an attribute value rather than its name, surface which
  // value triggered the match (e.g. "matched: bakery") so it isn't a mystery why a
  // dataset with an unrelated-looking name showed up.
  function matchHintFor(fuseMatch) {
    if (!fuseMatch || !fuseMatch.matches) return null;
    for (var i = 0; i < fuseMatch.matches.length; i++) {
      var m = fuseMatch.matches[i];
      if (m.key === '_searchValues' && typeof m.value === 'string') return m.value;
    }
    return null;
  }

  // ── Search + render ──────────────────────────────────────────────────────────
  function runSearch(query) {
    if (!query) { showHistoryOnly(); return; }
    // The live list scrolls on its own (.dataset-live-scroll), so there's no
    // need to cap this hard the way buildAIContext() does for prompt size -
    // a common letter/word should be able to surface everything that has it.
    renderResults(searchDatasets(query, 50));
  }

  // Persistent log of this session's prior chat turns - always shown, capped to
  // the last few prompts, never persisted (chatHistory is a plain in-memory
  // array, so a reload clears it same as before). Pass excludeLatest=true when
  // the most recent turn is about to be rendered separately as the live
  // reply/confirm card, so it isn't shown twice.
  var HISTORY_MAX_PROMPTS = 5;

  function renderHistoryPreview(container, excludeLatest) {
    if (!chatHistory.length) return;
    var pairs = [];
    for (var i = 0; i < chatHistory.length; i += 2) {
      pairs.push({ user: chatHistory[i], assistant: chatHistory[i + 1] });
    }
    if (excludeLatest) pairs = pairs.slice(0, -1);

    pairs.slice(-HISTORY_MAX_PROMPTS).forEach(function (pair) {
      var card = document.createElement('div');
      card.className = 'dataset-ai-history-turn';

      var userLine = document.createElement('div');
      userLine.className = 'dataset-ai-history-line user';
      userLine.textContent = pair.user ? pair.user.content : '';
      userLine.title = userLine.textContent;
      card.appendChild(userLine);

      if (pair.assistant) {
        var aiLine = document.createElement('div');
        aiLine.className = 'dataset-ai-history-line assistant';
        aiLine.textContent = pair.assistant.content;
        aiLine.title = aiLine.textContent;
        card.appendChild(aiLine);
      }

      container.appendChild(card);
    });
  }

  // Sticky handle bar, re-added as the first child on every render (innerHTML
  // resets wipe it otherwise). Collapsing #datasetSearchResults to just this bar's
  // height (via the .minimized class in style.css) is what turns it into the "lip"
  // sitting on the input's top border - the box's bottom stays pinned just above
  // the input regardless of height, so shrinking it always collapses upward into
  // that lip rather than moving the input. Persists across re-renders (typing,
  // new replies) until explicitly toggled again - classList isn't touched by the
  // innerHTML resets that clear the rest of the box's content.
  function applyToggleLabel(btn) {
    btn.textContent = resultsMinimized ? '↗' : '−'; // expand (arrow) vs minimize (dash)
    btn.title = resultsMinimized ? 'Show chat history' : 'Minimize chat history';
  }

  // Shared by the toggle button's click handler and the "typing while minimized"
  // auto-expand below, so both stay in sync (class toggles, icon, input corners,
  // gap) instead of duplicating that logic in two places.
  function setResultsMinimized(minimized) {
    if (resultsMinimized === minimized) return;
    resultsMinimized = minimized;
    resultsEl.classList.toggle('minimized', resultsMinimized);
    input.classList.toggle('results-minimized', resultsMinimized); // squares the input's top corners to match the flush lip
    var btn = resultsEl.querySelector('.dataset-results-toggle');
    if (btn) applyToggleLabel(btn);
    positionResults(); // gap collapses to 0 (minimized) or reopens (expanded)
  }

  function renderResultsToggle() {
    // Only visible when #datasetSearchResults has .minimized (see style.css) -
    // always created so it's there the instant the box collapses, same reasoning
    // as the toggle button itself.
    var label = document.createElement('div');
    label.className = 'dataset-results-minimized-label';
    label.textContent = 'Chat history is minimized';
    resultsEl.appendChild(label);

    var btn = document.createElement('div');
    btn.className = 'dataset-results-toggle';
    applyToggleLabel(btn);
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      setResultsMinimized(!resultsMinimized);
    });
    resultsEl.appendChild(btn);
  }

  // The toggle button/label are appended directly to #datasetSearchResults (kept
  // outside both scrolling panes - see style.css), while chat history goes in
  // its own .dataset-history-scroll pane, created here. Whatever's "live" right
  // now (suggestions/thinking/reply/confirm) gets its own separate
  // .dataset-live-scroll pane via createLiveScroll() below, when there is any -
  // keeping the two apart is what lets a long suggestions list scroll on its
  // own without dragging chat history along with it, and vice versa. Keeping the
  // toggle out of both is what keeps it fixed in the same corner regardless.
  function resetResultsBox() {
    resultsEl.innerHTML = '';
    renderResultsToggle();
    var history = document.createElement('div');
    history.className = 'dataset-history-scroll';
    resultsEl.appendChild(history);
    return history;
  }

  // Called after resetResultsBox() only by renderers that have live content to
  // show alongside history (renderResults/renderThinking/renderAIMessage/
  // renderAIConfirm) - showHistoryOnly() never calls this, since it has nothing
  // live to show.
  function createLiveScroll() {
    var live = document.createElement('div');
    live.className = 'dataset-live-scroll';
    resultsEl.appendChild(live);
    return live;
  }

  // The latest history turn is always appended last, so scrolling the history
  // pane to its own bottom after every render is what keeps it in view instead
  // of leaving the user parked wherever they'd previously scrolled to. The live
  // pane deliberately does NOT get this treatment - suggestions are ordered by
  // relevance (best match first), so it should stay scrolled to its top.
  function scrollResultsToBottom(scroll) {
    scroll.scrollTop = scroll.scrollHeight;
  }

  // Resets the results box back to just the persistent history (dropping any
  // live search matches / AI reply) - used whenever the "active" interaction
  // ends (Escape, click-outside, picking a result), while keeping history
  // visible per its "always shown" behavior. Fully hides the box only if
  // there's no history yet either (nothing at all to show).
  function showHistoryOnly() {
    var history = resetResultsBox();
    history.classList.add('full'); // no live pane alongside it - let it use the full box height
    renderHistoryPreview(history, false);
    if (history.children.length > 0) {
      resultsEl.classList.add('open');
    } else {
      resultsEl.classList.remove('open');
    }
    scrollResultsToBottom(history);
  }

  // Says what the box is showing to screen readers, through the polite status line in
  // index.html (#datasetSearchStatus). The results themselves are plain elements chosen
  // from the text field with the arrow keys, so without this nothing would be read out.
  var statusEl = document.getElementById('datasetSearchStatus');
  function announce(text) {
    if (!statusEl) return;
    // Clear first, so the same text twice in a row ("No datasets found.") is read again.
    statusEl.textContent = '';
    setTimeout(function () { statusEl.textContent = text || ''; }, 50);
  }

  function renderResults(matches, emptyMsg) {
    lastMatches = matches;
    activeIndex = -1;
    announce(matches.length
      ? matches.length + (matches.length === 1 ? ' result.' : ' results.')
      : (emptyMsg || 'No datasets found.'));
    var history = resetResultsBox();
    renderHistoryPreview(history, false);
    if (history.children.length) history.classList.add('has-history');
    scrollResultsToBottom(history);

    var live = createLiveScroll();

    if (!matches.length) {
      var empty = document.createElement('div');
      empty.className = 'dataset-result-empty';
      empty.textContent = emptyMsg || 'No datasets found.';
      live.appendChild(empty);
      resultsEl.classList.add('open');
      return;
    }

    matches.forEach(function (m) {
      var entry = m.item;
      var el = document.createElement('div');
      el.className = 'dataset-result-item';

      var nameEl = document.createElement('div');
      nameEl.className = 'dataset-result-name';
      nameEl.textContent = entry.name;
      if (entry.greece) {
        var greeceTag = document.createElement('span');
        greeceTag.className = 'layer-greece-tag';
        greeceTag.textContent = 'Greece';
        greeceTag.title = 'Covers all of Greece';
        nameEl.appendChild(document.createTextNode(' '));
        nameEl.appendChild(greeceTag);
      }

      var metaEl = document.createElement('div');
      metaEl.className = 'dataset-result-meta';
      metaEl.textContent = entry.category + (entry.subcategory ? ' › ' + entry.subcategory : '');

      el.appendChild(nameEl);
      el.appendChild(metaEl);

      var hint = matchHintFor(m);
      if (hint) {
        var hintEl = document.createElement('div');
        hintEl.className = 'dataset-result-hint';
        hintEl.textContent = 'matched: ' + hint;
        el.appendChild(hintEl);
      }

      el.addEventListener('click', function () { selectDataset(entry); });
      live.appendChild(el);
    });
    resultsEl.classList.add('open');
  }

  function closeResults() {
    activeIndex = -1;
    showHistoryOnly();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') { closeResults(); input.blur(); return; }
    var items = resultsEl.querySelectorAll('.dataset-result-item');
    if (e.key === 'ArrowDown' && items.length) {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, items.length - 1);
      updateActive(items);
    } else if (e.key === 'ArrowUp' && items.length) {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      updateActive(items);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (mode === 'athena') {
        // This box is dedicated to asking Athena right now - always treat Enter
        // as the question, regardless of any leftover arrow-key selection.
        askAI(input.value.trim());
        return;
      }
      // Search mode: an explicit arrow-key selection picks that result; otherwise
      // Enter goes to the top suggestion, like a normal search box.
      if (activeIndex >= 0 && lastMatches[activeIndex]) {
        selectDataset(lastMatches[activeIndex].item);
      } else if (lastMatches.length) {
        selectDataset(lastMatches[0].item);
      }
    }
  }

  function updateActive(items) {
    items.forEach(function (it, i) { it.classList.toggle('active', i === activeIndex); });
    if (activeIndex >= 0 && items[activeIndex]) {
      items[activeIndex].scrollIntoView({ block: 'nearest' });
      var entry = lastMatches[activeIndex] && lastMatches[activeIndex].item;
      if (entry) {
        announce(entry.name + ', ' + entry.category + (entry.subcategory ? ', ' + entry.subcategory : '') +
          ', ' + (activeIndex + 1) + ' of ' + items.length);
      }
    }
  }

  // ── Selecting a result: load the layer, reveal its row, fly to its extent ─────
  function selectDataset(entry) {
    closeResults();
    input.value = entry.name;
    autoGrowInput();

    var cb = document.getElementById(entry.name.replace(/\s+/g, '_'));
    if (!cb) { console.warn('[dataset-search] No layer checkbox found for "' + entry.name + '".'); return; }

    revealRow(cb.closest('.layer-item'));

    if (!cb.checked) {
      cb.checked = true;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    flyToDataset(entry);
    // The guided tour (JS/tour.js) listens for this to finish its search step.
    document.dispatchEvent(new CustomEvent('athensgis:dataset-selected', { detail: { name: entry.name } }));
  }

  // Unchecks the layer's checkbox, reusing the exact same uncheck path as clicking it
  // manually (map layer removal, legend/info-box cleanup, activeLayerOrder update -
  // all handled by the existing change handler in layer-control.js).
  function closeDataset(entry) {
    var cb = document.getElementById(entry.name.replace(/\s+/g, '_'));
    if (!cb) { console.warn('[dataset-search] No layer checkbox found for "' + entry.name + '".'); return; }
    if (cb.checked) {
      cb.checked = false;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // ── The 6 newer action types - each just forwards to the real function the
  // matching button already calls, exposed on AthensGIS/LayerFilter for exactly
  // this purpose (see JS/layer-control.js, JS/layer-filter.js, JS/draw-order.js,
  // JS/export.js). All require the dataset to already be active - server-enforced,
  // same as close_dataset - so entry is guaranteed loaded already; no waiting needed.
  function downloadDatasetEntry(entry) {
    var ag = window.AthensGIS;
    if (!ag || typeof ag.downloadLayerAsZip !== 'function') return;
    ag.downloadLayerAsZip({ file: entry.file, geojson: entry.geojson, type: entry.type, name: entry.name }, entry.category, entry.subcategory, null);
  }

  function setOpacityForEntry(entry, percent) {
    var ag = window.AthensGIS;
    if (!ag || typeof ag.setLayerOpacity !== 'function') return;
    var pct = Math.max(0, Math.min(100, Number(percent)));
    ag.setLayerOpacity(entry.name, pct / 100);
    if (typeof ag.refreshOpacityPopup === 'function') ag.refreshOpacityPopup();
  }

  function setColorForEntry(entry, colorName) {
    var ag = window.AthensGIS;
    if (!ag || typeof ag.setLayerColorByName !== 'function') return;
    ag.setLayerColorByName(entry.name, colorName);
  }

  function filterEntryByValue(entry, value) {
    if (!window.LayerFilter || typeof window.LayerFilter.applyByValue !== 'function') return;
    window.LayerFilter.applyByValue(entry.name, value || null);
  }

  function reorderEntry(entry, direction) {
    var ag = window.AthensGIS;
    if (!ag || typeof ag.moveLayerInDrawOrder !== 'function') return;
    ag.moveLayerInDrawOrder(entry.name, direction === 'backward' ? -1 : 1);
  }

  function exportCurrentMap(format) {
    var ag = window.AthensGIS;
    if (!ag || typeof ag.exportMap !== 'function') return;
    ag.exportMap(format === 'a4-portrait' ? 'A4Portrait' : 'A4Landscape');
  }

  // European-style thousands separator, matching the "Scale 1 : 100.000" label
  // map-init.js already shows on the map itself.
  function formatScaleValue(value) {
    return String(Math.round(Number(value))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  // Inverse of the scale-denominator formula map-init.js uses for the on-map label
  // (metersPerPixel = 156543.034 * cos(lat) / 2^zoom; scale = metersPerPixel * 96 / 0.0254)
  // - solved for zoom given a target scale, at the map's current latitude.
  function zoomForScale(map, targetScale) {
    var lat = map.getCenter().lat;
    var metersPerPixelAtZ0 = 156543.03392804097 * Math.cos(lat * Math.PI / 180);
    var neededMetersPerPixel = (targetScale * 0.0254) / 96;
    return Math.log2(metersPerPixelAtZ0 / neededMetersPerPixel);
  }

  // value is "in"/"out" (one step, matching the +/- zoom buttons' own step in
  // map-init.js) or a target scale denominator (e.g. 5000 for a scale of 1:5,000).
  function zoomMap(value) {
    var map = window.AthensGIS && window.AthensGIS.map;
    if (!map) return;
    if (value === 'in') { map.zoomIn(0.3); return; }
    if (value === 'out') { map.zoomOut(0.3); return; }
    var target = Number(value);
    if (!Number.isFinite(target) || target <= 0) return;
    var min = map.getMinZoom ? map.getMinZoom() : 0;
    var max = map.getMaxZoom ? map.getMaxZoom() : 20;
    var zoom = Math.max(min, Math.min(max, zoomForScale(map, target)));
    map.setZoom(zoom);
  }

  // Expands the row's category/subcategory panels (via the existing header click
  // handlers in layer-control.js) if collapsed, then scrolls to and flashes the row.
  function revealRow(row) {
    if (!row) return;

    var catContent = row.dataset.categoryId ? document.getElementById(row.dataset.categoryId) : null;
    var catHeader = catContent && catContent.previousElementSibling;
    var openedCat = !!(catContent && catContent.style.display === 'none' && catHeader);
    if (openedCat) catHeader.click();

    var subContent = row.dataset.subcategoryId ? document.getElementById(row.dataset.subcategoryId) : null;
    var subHeader = subContent && subContent.previousElementSibling;
    var openedSub = !!(subContent && subContent.style.display === 'none' && subHeader);
    if (openedSub) subHeader.click();

    var delay = (openedCat || openedSub) ? 380 : 0;
    setTimeout(function () {
      row.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
      row.classList.add('dataset-search-highlight');
      setTimeout(function () { row.classList.remove('dataset-search-highlight'); }, 1400);
    }, delay);
  }

  // ── Flying to a dataset's extent ────────────────────────────────────────────────
  function boundsFromBBox(bbox) {
    if (!bbox) return null;
    return L.latLngBounds([[bbox[1], bbox[0]], [bbox[3], bbox[2]]]);
  }

  // Full (non-viewport-clipped) extent from the cached feature set — the rendered
  // layer may only contain features inside the current map view on first load.
  function bboxFromCachedFeatures(file) {
    var cache = window.AthensGIS && AthensGIS._layerCache && AthensGIS._layerCache[file];
    if (!cache || !cache.features || !cache.features.length) return null;

    var minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
    function walk(coords) {
      if (typeof coords[0] === 'number') {
        var lng = coords[0], lat = coords[1];
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      } else {
        for (var i = 0; i < coords.length; i++) walk(coords[i]);
      }
    }
    cache.features.forEach(function (f) {
      var g = f && f.geometry;
      if (!g) return;
      if (g.type === 'GeometryCollection') {
        (g.geometries || []).forEach(function (gg) { if (gg && gg.coordinates) walk(gg.coordinates); });
      } else if (g.coordinates) {
        walk(g.coordinates);
      }
    });
    if (!isFinite(minLng) || !isFinite(minLat) || !isFinite(maxLng) || !isFinite(maxLat)) return null;
    return L.latLngBounds([[minLat, minLng], [maxLat, maxLng]]);
  }

  function reducedMotion() {
    return !!(window.AthensGIS && typeof AthensGIS.prefersReducedMotion === 'function' && AthensGIS.prefersReducedMotion());
  }
  // The flight to a found layer, or a plain jump to it when the visitor asks for less motion.
  function moveMapTo(map, bounds) {
    if (reducedMotion()) map.fitBounds(bounds, { maxZoom: 17, animate: false });
    else map.flyToBounds(bounds, { maxZoom: 17 });
  }

  function flyToDataset(entry) {
    var map = typeof getMap === 'function' ? getMap() : (window.AthensGIS && AthensGIS.map);
    if (!map) return;

    // Fast path: entry.bbox is precomputed by the manifest for essentially every
    // vector dataset from page load (applyManifestEntry()), so this usually skips
    // the poll below entirely - important for pmtiles-backed layers, whose render
    // path never populates _layerCache with the full dataset the poll looks for.
    if (entry.type !== 'raster') {
      var fastBounds = boundsFromBBox(entry.bbox);
      if (fastBounds && fastBounds.isValid()) {
        moveMapTo(map, fastBounds.pad(0.1));
        return;
      }
    }

    var attempts = 0;
    var maxAttempts = 100; // ~15s at 150ms

    (function poll() {
      var bounds = null;
      if (entry.type === 'raster') {
        var lyr = AthensGIS.geojsonLayers && AthensGIS.geojsonLayers[entry.file];
        if (lyr && typeof lyr.getBounds === 'function') {
          try { bounds = lyr.getBounds(); } catch (e) { bounds = null; }
        }
      } else {
        bounds = bboxFromCachedFeatures(entry.geojson || entry.file);
      }

      if (bounds && bounds.isValid()) {
        moveMapTo(map, bounds.pad(0.1));
        return;
      }

      attempts++;
      if (attempts >= maxAttempts) {
        var fallback = boundsFromBBox(entry.bbox);
        if (fallback && fallback.isValid()) moveMapTo(map, fallback.pad(0.1));
        return;
      }
      setTimeout(poll, 150);
    })();
  }

  // Generic verbs/fillers in a natural-language prompt ("find bars", "show me the
  // bus routes") dilute Fuse's whole-string fuzzy match against short values like a
  // tag or attribute value ("bars"), since Fuse matches the query as one continuous
  // pattern. Stripping them and also searching each remaining word individually
  // (unioned with the full-phrase search) lets "find bars" still surface a dataset
  // whose only correspondence is the single word "bars".
  var AI_QUERY_FILLER_WORDS = ['find', 'show', 'me', 'open', 'load', 'display', 'get', 'search',
    'chart', 'graph', 'tell', 'about', 'give', 'the', 'a', 'an', 'is', 'are', 'what', 'which',
    'please', 'can', 'you', 'i', 'want', 'to', 'see', 'for', 'of', 'in', 'on', 'from', 'with',
    'by', 'near', 'and', 'that', 'this', 'layers', 'layer', 'dataset', 'datasets',
    // Question words and the region every dataset covers: as single words they match
    // most layers' descriptions ("...in the region of Attica") and crowd out real hits.
    'where', 'how', 'many', 'much', 'there', 'have', 'has', 'did', 'does', 'happen',
    'make', 'all', 'any', 'data', 'attica', 'region', 'greece'];

  // Resolves AthensGIS.activeLayerOrder (names of currently checked layers,
  // maintained by layer-control.js) to their manifest entries.
  function getActiveLayerEntries() {
    var names = (window.AthensGIS && AthensGIS.activeLayerOrder) || [];
    var out = [];
    names.forEach(function (name) {
      for (var i = 0; i < manifest.length; i++) {
        if (manifest[i].name === name) { out.push(manifest[i]); return; }
      }
    });
    return out;
  }

  function buildAIContext(query) {
    var seen = {};
    var combined = [];
    function addAll(matches) {
      matches.forEach(function (m) {
        if (!seen[m.item.id]) { seen[m.item.id] = true; combined.push(m.item); }
      });
    }

    var phraseMatches = searchDatasets(query, 15, { wordStart: true });
    addAll(phraseMatches);

    // Each word on its own, pooled and put in search-rank order (title, keywords,
    // source, description, values, fuzzy) rather than word by word - so a word found
    // in a dataset's title outranks a common word ("attica") found only in many
    // descriptions, and the 20-entry cap below cuts the weak matches, not the strong.
    var words = query.toLowerCase().match(/[a-z0-9]+/g) || [];
    var meaningful = words.filter(function (w) {
      return w.length >= 3 && AI_QUERY_FILLER_WORDS.indexOf(w) === -1;
    });
    var wordMatches = [];
    meaningful.forEach(function (word) { wordMatches = wordMatches.concat(searchDatasets(word, 8, { wordStart: true })); });
    wordMatches.sort(function (a, b) { return a.score - b.score; });
    addAll(wordMatches);
    // Only a match in a title, keywords, source or attribute value counts as the search
    // having understood the question. A word found only somewhere in a description
    // ("out" in "...outlines...") or a fuzzy guess is too weak to go on alone.
    var strongMatchCount = phraseMatches.concat(wordMatches).filter(function (m) {
      var tier = Math.floor(m.score / 10);
      return tier === SEARCH_TIER.title || tier === SEARCH_TIER.keywords ||
        tier === SEARCH_TIER.source || tier === SEARCH_TIER.values;
    }).length;

    // Always include currently-open layers regardless of fuzzy match strength, so a
    // request like "close all layers" (which has no dataset-specific keywords at all)
    // still has something for the model to act on.
    getActiveLayerEntries().forEach(function (entry) {
      if (!seen[entry.id]) { seen[entry.id] = true; combined.push(entry); }
    });

    var context = combined.slice(0, 20).map(trimForContext);
    // Open layers always go in full, even past the cap: the Worker checks colorable /
    // filterField on them before passing on set_color / filter_dataset.
    var inContext = {};
    context.forEach(function (c) { inContext[c.id] = true; });
    getActiveLayerEntries().forEach(function (entry) {
      if (!inContext[entry.id]) { inContext[entry.id] = true; context.push(trimForContext(entry)); }
    });

    // Every layer's metadata is in English, so a question in Greek matches nothing
    // above, and an English one in other words than the metadata's ("where can I eat?")
    // may have no strong match. Then Athena also gets every other dataset in short form
    // (name, source, keywords - no description or values, ~25KB for ~100
    // datasets) and matches them by meaning itself, in any language. Kept to these
    // cases because it roughly doubles the message's cost in Workers AI neurons.
    // Otherwise every other dataset still goes along by name only (~8KB): a question
    // worded unlike the metadata ("how many people live in each municipality?" vs the
    // census's "population ... by municipal district") can then still be answered from
    // the name, which the text search had no way to connect.
    var fullCatalogue = GREEK_RE.test(query) || strongMatchCount === 0;
    // Only what is actually in context counts as sent: a match cut by the 20-entry cap
    // above still goes along in short form.
    var sent = {};
    context.forEach(function (c) { sent[c.id] = true; });
    manifest.forEach(function (entry) {
      if (sent[entry.id]) return;
      sent[entry.id] = true;
      context.push(fullCatalogue ? compactForContext(entry) : { id: entry.id, name: entry.name, category: entry.category, subcategory: entry.subcategory });
    });
    return context;
  }

  var GREEK_RE = /[Ͱ-Ͽἀ-῿]/;

  // ── Answering without the AI ─────────────────────────────────────────────────
  // Words that only say "show it to me" (or "download it"). Anything else in the
  // question - "close", "near", "how many", "red", a second dataset - must be part of
  // one dataset's name, or the question goes to Athena as before.
  var LOCAL_FILLER_WORDS = ['show', 'me', 'us', 'open', 'load', 'display', 'see', 'view', 'find',
    'where', 'the', 'a', 'an', 'please', 'can', 'could', 'would', 'you', 'i', 'we',
    'want', 'to', 'like', 'let', 'put', 'add', 'turn', 'on', 'map', 'layer', 'dataset', 'data',
    'download', 'get', 'all', 'give', 'for', 'and', 'of', 'in', 'athens', 'attica', 'greece'];
  // Name words a question may leave out: place names every dataset shares and the
  // joining words. Acronyms (OASA, KAEK), numbers/years and words in brackets are
  // optional too - see nameWords().
  var LOCAL_OPTIONAL_WORDS = ['and', 'of', 'the', 'in', 'athens', 'attica', 'greece'];

  // A word's simple singular, so "pharmacies" meets "Pharmacy" and "stops" meets "Stops".
  function singular(w) {
    if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (/(x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (/[^su]s$/.test(w)) return w.slice(0, -1);
    return w;
  }

  // { all: every word of the name, required: the words a question must contain }.
  function nameWords(name) {
    var all = {}, required = {};
    var outside = String(name || '').replace(/\([^)]*\)/g, ' ');
    (String(name || '').match(/[A-Za-z0-9]+/g) || []).forEach(function (w) { all[singular(w.toLowerCase())] = true; });
    (outside.match(/[A-Za-z0-9]+/g) || []).forEach(function (w) {
      var lw = w.toLowerCase();
      if (/^[A-Z]{2,}$/.test(w) || /^\d/.test(w) || LOCAL_OPTIONAL_WORDS.indexOf(lw) !== -1) return;
      required[singular(lw)] = true;
    });
    return { all: all, required: Object.keys(required) };
  }

  // The answer for a question that names exactly one dataset and nothing else, in the
  // Worker's response shape; null sends the question to Athena. Only English (every
  // dataset name is English), only a dataset that isn't already open (Athena answers
  // "it's already open"), and only when no other dataset's name also contains every
  // word asked ("trees" fits both Trees (Points) and Street Trees, so Athena asks).
  function localAnswer(query) {
    if (GREEK_RE.test(query)) return null;
    // Athena just asked something ("Which one should I download?"): a bare name is
    // the answer to that, which only Athena can follow.
    var last = chatHistory.length ? chatHistory[chatHistory.length - 1] : null;
    if (last && last.role === 'assistant' && /[?;]\s*$/.test(last.content || '')) return null;
    var words = lower(query).match(/[a-z0-9]+/g) || [];
    if (!words.length || words.length > 10) return null;
    var download = words.indexOf('download') !== -1;
    // "is"/"are" are filler only in "where is/are ...": "is Pharmacies open?" is a
    // question about the map, not a request to open it.
    var whereQuestion = words.indexOf('where') !== -1;
    var content = words.filter(function (w) {
      if (w === 'is' || w === 'are') return !whereQuestion;
      return LOCAL_FILLER_WORDS.indexOf(w) === -1;
    }).map(singular);
    if (!content.length) return null;

    var containing = manifest.filter(function (entry) {
      var nw = nameWords(entry.name);
      return content.every(function (w) { return nw.all[w]; });
    });
    if (containing.length !== 1) return null;
    var entry = containing[0];
    var required = nameWords(entry.name).required;
    if (!required.length || !required.every(function (w) { return content.indexOf(w) !== -1; })) return null;
    if (!download && getActiveLayerEntries().indexOf(entry) !== -1) return null;

    return {
      reply: download ? 'Here is the ' + entry.name + ' dataset, ready to download.' : 'Here is the ' + entry.name + ' dataset.',
      actions: [{ type: download ? 'download_dataset' : 'load_dataset', datasetId: entry.id, value: null }]
    };
  }

  // ── AI chat fallback ─────────────────────────────────────────────────────────
  // Triggered on Enter when the user hasn't explicitly arrow-selected a fuzzy
  // match — lets a full natural-language request ("show me the bus routes")
  // reach the Worker backend, which decides what to load.
  function askAI(query) {
    if (!query || aiInFlight) return;

    // A question that is just one dataset's name needs no AI call (each costs part of
    // the daily Workers AI allowance) - answer it here, the same way Athena would.
    var local = localAnswer(query);
    if (local) {
      handleAIResponse(query, local);
      return;
    }

    var workerUrl = window.CONFIG && window.CONFIG.CHAT_WORKER_URL;
    if (!workerUrl) {
      renderAIMessage('AI chat is not configured yet.');
      return;
    }

    aiInFlight = true;
    renderThinking();

    // The descriptions Athena is sent load a little after the page does (see init()). A
    // question asked before they are in waits for them, but never more than 3 seconds:
    // after that it goes with the layer names and categories it has.
    var metadataOrTimeout = Promise.race([
      ensureMetadata().catch(function () {}),
      new Promise(function (resolve) { setTimeout(resolve, 3000); })
    ]);

    metadataOrTimeout.then(function () {
      var context = fuse ? buildAIContext(query) : [];
      var activeLayers = getActiveLayerEntries().map(function (e) { return e.id; });

      return fetch(workerUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          manifestContext: context,
          history: chatHistory.slice(-6),
          activeLayers: activeLayers
        })
      });
    })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (result) { handleAIResponse(query, result); })
      .catch(function (err) {
        console.warn('[dataset-search] AI request failed:', err);
        renderAIMessage("Sorry, I couldn't reach the assistant. Please try again.");
      })
      .finally(function () { aiInFlight = false; });
  }

  function trimForContext(entry) {
    return {
      id: entry.id,
      name: entry.name,
      description: entry.description,
      source: entry.source,
      category: entry.category,
      subcategory: entry.subcategory,
      type: entry.type,
      fields: entry.fields,
      attributeValues: entry.attributeValues,
      featureCount: entry.featureCount,
      keywords: entry.keywords,
      tags: entry.tags,
      colorable: entry.colorable,
      filterField: entry.filterField
    };
  }

  // The short form buildAIContext() sends for datasets the search didn't match:
  // enough for Athena to recognise one by meaning and to propose loading or
  // downloading it, at a fraction of the full entry's prompt size.
  function compactForContext(entry) {
    return {
      id: entry.id,
      name: entry.name,
      source: entry.source,
      category: entry.category,
      subcategory: entry.subcategory,
      type: entry.type,
      keywords: entry.keywords
    };
  }

  function handleAIResponse(query, result) {
    // The question just got answered - clear the box so it's ready for the next
    // one. Left alone on failure (see askAI's .catch) so the user can retry it.
    input.value = '';
    autoGrowInput();

    var actions = (result && Array.isArray(result.actions)) ? result.actions : [];
    // `choices`: alternatives Athena offers when several datasets could answer the
    // question. Shown unticked for the user to pick from, unlike `actions`
    // (proposals the user asked for, shown ticked).
    var choices = (result && Array.isArray(result.choices)) ? result.choices : [];
    var replyText = (result && result.reply) || "Sorry, I couldn't process that.";

    // Resolve datasetIds to manifest entries up front; only offer the ones that
    // actually exist. export_map is the one action type with no datasetId at all
    // (it acts on the whole current map view) - let it through with entry=null
    // rather than dropping it for failing to match anything.
    function resolveAction(action, isChoice) {
      if (!action || typeof action !== 'object') return null;
      if (!isChoice && (action.type === 'export_map' || action.type === 'zoom_map')) return { action: action, entry: null, checked: true };
      for (var j = 0; j < manifest.length; j++) {
        if (manifest[j].id === action.datasetId) return { action: action, entry: manifest[j], checked: !isChoice };
      }
      return null;
    }
    var resolved = [];
    actions.forEach(function (a) { var r = resolveAction(a, false); if (r) resolved.push(r); });
    choices.forEach(function (a) { var r = resolveAction(a, true); if (r) resolved.push(r); });
    // A single offered choice is just an ordinary proposal.
    if (resolved.length === 1) resolved[0].checked = true;

    // Keep the offered options in the conversation history, so a follow-up such as
    // "the second one" or "both" makes sense to Athena on the next turn.
    var offered = resolved.filter(function (r) { return !r.checked && r.entry; });
    var historyReply = (result && result.reply) || '';
    if (offered.length) {
      historyReply += ' Options offered: ' + offered.map(function (r) { return r.entry.name; }).join('; ') + '.';
    }
    chatHistory.push({ role: 'user', content: query });
    chatHistory.push({ role: 'assistant', content: historyReply });
    if (chatHistory.length > 12) chatHistory = chatHistory.slice(-12);

    if (!resolved.length) {
      renderAIMessage(replyText, true);
      return;
    }

    if (resolved.length > 1) renderAIChoices(replyText, resolved);
    else renderAIConfirm(replyText, resolved);
  }

  // One line describing a single resolved action, for the choice list.
  function describeAction(r) {
    var a = r.action, name = r.entry ? r.entry.name : '';
    switch (a.type) {
      case 'load_dataset': return 'Open ' + name;
      case 'close_dataset': return 'Close ' + name;
      case 'download_dataset': return 'Download ' + name;
      case 'set_opacity': return 'Set ' + name + ' opacity to ' + a.value + '%';
      case 'set_color': return 'Set ' + name + ' color to ' + a.value;
      case 'filter_dataset': return a.value ? ('Filter ' + name + ' to "' + a.value + '"') : ('Clear the filter on ' + name);
      case 'reorder_layer': return 'Move ' + name + ' ' + (a.value === 'backward' ? 'backward' : 'forward');
      case 'export_map': return 'Export the map as ' + (a.value === 'a4-portrait' ? 'Portrait (4:5)' : 'Landscape (5:4)');
      case 'zoom_map':
        if (a.value === 'in') return 'Zoom in';
        if (a.value === 'out') return 'Zoom out';
        return 'Zoom the map to a scale of 1:' + formatScaleValue(a.value);
      default: return name;
    }
  }

  // Shows the AI's reply plus a checklist when it proposes or offers two or more
  // things: requested actions start ticked, offered alternatives start unticked.
  // Nothing runs until the user presses the confirm button, and then only the
  // ticked rows run.
  function renderAIChoices(text, resolved) {
    pendingActions = resolved;
    var history = resetResultsBox();
    renderHistoryPreview(history, true);
    if (history.children.length) history.classList.add('has-history');
    scrollResultsToBottom(history);

    var live = createLiveScroll();
    var card = document.createElement('div');
    card.className = 'dataset-ai-card';

    var msgEl = document.createElement('div');
    msgEl.className = 'dataset-ai-message';
    msgEl.textContent = text;
    card.appendChild(msgEl);

    var confirmEl = document.createElement('div');
    confirmEl.className = 'dataset-ai-confirm';

    var hasOffered = resolved.some(function (r) { return !r.checked; });
    var fieldset = document.createElement('fieldset');
    fieldset.className = 'dataset-ai-choices';
    var legend = document.createElement('legend');
    legend.className = 'dataset-ai-confirm-text';
    legend.textContent = hasOffered ? 'Tick the ones you want:' : 'Untick anything you don\'t want:';
    fieldset.appendChild(legend);

    var types = resolved.map(function (r) { return r.action.type; });
    var allSame = types.every(function (t) { return t === types[0]; });
    var confirmLabel = allSame && types[0] === 'load_dataset' ? 'Open selected'
      : allSame && types[0] === 'download_dataset' ? 'Download selected'
      : allSame && types[0] === 'close_dataset' ? 'Close selected'
      : 'Apply selected';

    var yesBtn = document.createElement('button');
    var boxes = [];
    function syncButton() {
      var n = boxes.filter(function (b) { return b.checked; }).length;
      yesBtn.disabled = n === 0;
      yesBtn.textContent = confirmLabel + (n ? ' (' + n + ')' : '');
    }

    resolved.forEach(function (r) {
      var row = document.createElement('label');
      row.className = 'dataset-ai-choice';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !!r.checked;
      box.addEventListener('change', syncButton);
      boxes.push(box);
      var nameEl = document.createElement('span');
      nameEl.className = 'dataset-ai-choice-name';
      nameEl.textContent = describeAction(r);
      row.appendChild(box);
      row.appendChild(nameEl);
      if (r.entry && (r.entry.source || r.entry.category)) {
        var meta = document.createElement('span');
        meta.className = 'dataset-ai-choice-meta';
        meta.textContent = [r.entry.category, r.entry.source].filter(Boolean).join(' · ');
        row.appendChild(meta);
      }
      fieldset.appendChild(row);
    });
    confirmEl.appendChild(fieldset);

    var btnRow = document.createElement('div');
    btnRow.className = 'dataset-ai-confirm-actions';

    yesBtn.type = 'button';
    yesBtn.className = 'dataset-ai-confirm-btn yes';
    syncButton();
    yesBtn.addEventListener('click', function () {
      var toRun = pendingActions.filter(function (r, i) { return boxes[i] && boxes[i].checked; });
      if (!toRun.length) return;
      pendingActions = [];
      renderAIMessage(text, true);
      runPendingActions(toRun);
    });

    var noBtn = document.createElement('button');
    noBtn.type = 'button';
    noBtn.className = 'dataset-ai-confirm-btn no';
    noBtn.textContent = 'Cancel';
    noBtn.addEventListener('click', function () {
      pendingActions = [];
      renderAIMessage(text, true);
    });

    btnRow.appendChild(yesBtn);
    btnRow.appendChild(noBtn);
    confirmEl.appendChild(btnRow);
    card.appendChild(confirmEl);
    live.appendChild(card);
    resultsEl.classList.add('open');

    announce(text + ' ' + legend.textContent + ' ' + resolved.map(describeAction).join(', ') +
      '. The checkboxes and the ' + confirmLabel + ' and Cancel buttons are after the text field.');
  }

  // Runs the resolved actions the user confirmed with "Yes".
  function runPendingActions(resolved) {
    resolved.forEach(function (r) {
      var action = r.action, entry = r.entry;
      if (action.type === 'close_dataset') {
        closeDataset(entry);
      } else if (action.type === 'download_dataset') {
        downloadDatasetEntry(entry);
      } else if (action.type === 'set_opacity') {
        setOpacityForEntry(entry, action.value);
      } else if (action.type === 'set_color') {
        setColorForEntry(entry, action.value);
      } else if (action.type === 'filter_dataset') {
        filterEntryByValue(entry, action.value);
      } else if (action.type === 'reorder_layer') {
        reorderEntry(entry, action.value);
      } else if (action.type === 'export_map') {
        exportCurrentMap(action.value);
      } else if (action.type === 'zoom_map') {
        zoomMap(action.value);
      } else {
        selectDataset(entry);
      }
    });
  }

  function renderThinking() {
    var history = resetResultsBox();
    renderHistoryPreview(history, false); // the in-flight question isn't in chatHistory yet
    if (history.children.length) history.classList.add('has-history');
    scrollResultsToBottom(history);

    var live = createLiveScroll();
    var el = document.createElement('div');
    el.className = 'dataset-ai-message thinking';

    var owl = document.createElement('img');
    owl.className = 'dataset-ai-thinking-owl';
    owl.setAttribute('aria-hidden', 'true');
    owl.alt = '';
    owl.src = 'https://data.athensgis.gr/knowledge.gif'; // Athena's owl (replaces the emoji)
    el.appendChild(owl);

    var label = document.createElement('span');
    label.textContent = 'Thinking...';
    el.appendChild(label);
    announce('Athena is thinking.');

    live.appendChild(el);
    resultsEl.classList.add('open');
  }

  // excludeLatest: pass true when `text` is the reply to the pair just pushed
  // onto chatHistory, so the history preview above it doesn't repeat it.
  function renderAIMessage(text, excludeLatest) {
    pendingActions = [];
    var history = resetResultsBox();
    renderHistoryPreview(history, !!excludeLatest);
    if (history.children.length) history.classList.add('has-history');
    scrollResultsToBottom(history);

    var live = createLiveScroll();
    var el = document.createElement('div');
    el.className = 'dataset-ai-message';
    el.textContent = text;
    live.appendChild(el);
    resultsEl.classList.add('open');
    announce(text);
  }

  // Shows the AI's reply plus a Yes/No prompt describing what's about to happen
  // ("Open this layer?" / "Close these layers?" / a mix of both). Nothing is loaded
  // or closed until the user confirms with Yes.
  function renderAIConfirm(text, resolved) {
    pendingActions = resolved;
    var history = resetResultsBox();
    renderHistoryPreview(history, true); // this exchange is already in chatHistory - don't repeat it below
    if (history.children.length) history.classList.add('has-history');
    scrollResultsToBottom(history);

    var live = createLiveScroll();
    var card = document.createElement('div');
    card.className = 'dataset-ai-card';

    var msgEl = document.createElement('div');
    msgEl.className = 'dataset-ai-message';
    msgEl.textContent = text;
    card.appendChild(msgEl);

    var confirmEl = document.createElement('div');
    confirmEl.className = 'dataset-ai-confirm';

    var toOpen = resolved.filter(function (r) { return r.action.type === 'load_dataset'; }).map(function (r) { return r.entry.name; });
    var toClose = resolved.filter(function (r) { return r.action.type === 'close_dataset'; }).map(function (r) { return r.entry.name; });
    var toDownload = resolved.filter(function (r) { return r.action.type === 'download_dataset'; }).map(function (r) { return r.entry.name; });
    var toOpacity = resolved.filter(function (r) { return r.action.type === 'set_opacity'; });
    var toColor = resolved.filter(function (r) { return r.action.type === 'set_color'; });
    var toFilter = resolved.filter(function (r) { return r.action.type === 'filter_dataset'; });
    var toReorder = resolved.filter(function (r) { return r.action.type === 'reorder_layer'; });
    var toExport = resolved.filter(function (r) { return r.action.type === 'export_map'; });
    var toZoom = resolved.filter(function (r) { return r.action.type === 'zoom_map'; });

    var parts = [];
    if (toOpen.length) parts.push((toOpen.length > 1 ? 'Open these layers' : 'Open this layer') + '? (' + toOpen.join(', ') + ')');
    if (toClose.length) parts.push((toClose.length > 1 ? 'Close these layers' : 'Close this layer') + '? (' + toClose.join(', ') + ')');
    if (toDownload.length) parts.push('Download ' + toDownload.join(', ') + '?');
    toOpacity.forEach(function (r) { parts.push('Set ' + r.entry.name + ' opacity to ' + r.action.value + '%?'); });
    toColor.forEach(function (r) { parts.push('Set ' + r.entry.name + ' color to ' + r.action.value + '?'); });
    toFilter.forEach(function (r) { parts.push(r.action.value ? ('Filter ' + r.entry.name + ' to "' + r.action.value + '"?') : ('Clear the filter on ' + r.entry.name + '?')); });
    toReorder.forEach(function (r) { parts.push('Move ' + r.entry.name + ' ' + (r.action.value === 'backward' ? 'backward' : 'forward') + '?'); });
    if (toExport.length) parts.push('Export the map as ' + (toExport[0].action.value === 'a4-portrait' ? 'Portrait (4:5)' : 'Landscape (5:4)') + '?');
    toZoom.forEach(function (r) {
      var v = r.action.value;
      if (v === 'in') parts.push('Zoom in?');
      else if (v === 'out') parts.push('Zoom out?');
      else parts.push('Zoom the map to a scale of 1:' + formatScaleValue(v) + '?');
    });

    var q = document.createElement('div');
    q.className = 'dataset-ai-confirm-text';
    q.textContent = parts.join(' ');
    confirmEl.appendChild(q);
    announce(text + ' ' + q.textContent + ' Answer with the Yes or No button after the text field.');

    var btnRow = document.createElement('div');
    btnRow.className = 'dataset-ai-confirm-actions';

    var yesBtn = document.createElement('button');
    yesBtn.type = 'button';
    yesBtn.className = 'dataset-ai-confirm-btn yes';
    yesBtn.textContent = 'Yes';
    yesBtn.addEventListener('click', function () {
      var toRun = pendingActions;
      pendingActions = [];
      renderAIMessage(text, true);
      runPendingActions(toRun);
    });

    var noBtn = document.createElement('button');
    noBtn.type = 'button';
    noBtn.className = 'dataset-ai-confirm-btn no';
    noBtn.textContent = 'No';
    noBtn.addEventListener('click', function () {
      pendingActions = [];
      renderAIMessage(text, true);
    });

    btnRow.appendChild(yesBtn);
    btnRow.appendChild(noBtn);
    confirmEl.appendChild(btnRow);
    card.appendChild(confirmEl);
    live.appendChild(card);
    resultsEl.classList.add('open');
  }

  // waitForLayerCache() is also used by enrichLoadedEntry() above to fill in
  // search-manifest field/attribute data once a plain (non-pmtiles) dataset's
  // full render cache is available.
  function waitForLayerCache(file, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var waited = 0;
      var interval = 150;
      (function poll() {
        var cache = window.AthensGIS && AthensGIS._layerCache && AthensGIS._layerCache[file];
        if (cache && cache.features && cache.features.length) { resolve(cache.features); return; }
        waited += interval;
        if (waited >= timeoutMs) { reject(new Error('timeout')); return; }
        setTimeout(poll, interval);
      })();
    });
  }

  // The catalogue is built from AthensGIS.layerCategories, so init waits until JS/layer-control.js
  // has removed the layers the admin dashboard switched off (AthensGIS.layersReady). Without it
  // (script missing) it waits for the state itself, and with neither it starts straight away.
  function start() {
    var ag = window.AthensGIS || {};
    var ready = ag.layersReady || ag.siteStateReady || Promise.resolve();
    ready.then(init, init);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

})();
