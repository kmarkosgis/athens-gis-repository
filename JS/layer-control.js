// === Layer Control Module (Single Clean Implementation) ===
// Purpose: Render layer categories, handle loading/removal, info & legend updates, Terrain layer, search & zoom.

// 1. Category definitions
// Layers whose source file is at or above the tiling threshold (~1MB) render from a
// pre-tiled `.pmtiles` archive instead of the full `.geojson`/`.json` (see
// tools/build-pmtiles.mjs); `file` below is the render source for those and
// `geojson` is the original, kept only for the DOWNLOAD button (and, when present,
// AthensGIS.datasetManifest lookups) - see JS/pmtiles-loader.js and the toggle
// handler in createLayerRow() below. Layers under the threshold are unchanged: `file`
// is still the plain source, rendered exactly as before.
// `geom` ("point" | "line" | "polygon") picks the symbol drawn before the layer's name in
// the panel (see buildLayerGeomIcon below); rasters are marked by `type: "raster"` instead.
// Give every new layer one of these, or its row gets a blank slot where the symbol goes.
// This list is the backup. When data/layers.json loads and passes the checks in JS/layer-list.js, the map uses
// that list instead: AthensGIS.layersReady (end of this file) replaces everything in this object with it.
var layerCategories = {
  "Administrative Boundaries": {
    "_items": [
      { name: "Regions of Greece", file: "Boundaries/GrRegions.pmtiles", geojson: "Boundaries/GrRegions.geojson", geom: "polygon" }
    ],
    "Regional Units of Attica": [
      { name: "Center Sector", file: "Boundaries/AthensCenterSector.json", geom: "polygon" },
      { name: "North Sector", file: "Boundaries/AthensNorthSector.json", geom: "polygon" },
      { name: "South Sector", file: "Boundaries/AthensSouthSector.json", geom: "polygon" },
      { name: "West Sector", file: "Boundaries/AthensWestSector.json", geom: "polygon" },
      { name: "East Attica", file: "Boundaries/AthensEast.json", geom: "polygon" },
      { name: "Islands of Attica", file: "Boundaries/AthensIslands.json", geom: "polygon" },
      { name: "Piraeus", file: "Boundaries/Piraeus.json", geom: "polygon" },
      { name: "West Attica", file: "Boundaries/AthensWest.json", geom: "polygon" },
    ],
    "Municipalities": [
      { name: "Municipal Communities of Athens", file: "Boundaries/AthensCom.geojson", geom: "polygon" }
    ]
    },
  "Energy": {
    "Wind": [
      { name: "Wind Farms", file: "Energy/WindFarms.json", geom: "point" }
    ]
  },
  "Environment": {
    "Geology": [
      { name: "Soil Groups", file: "Environment/SoilGroups.pmtiles", geojson: "Environment/SoilGroups.geojson", geom: "polygon" }
    ],
    "Hydrology": [
      { name: "Rivers and Streams", file: "Environment/Rivers.pmtiles", geojson: "Environment/Rivers.geojson", geom: "line" },
    ],
    "Protection Zones": [
      { name: "Natura 2000 sites", file: "Environment/Natura.pmtiles", geojson: "Environment/Natura.geojson", geom: "polygon" },
    ],
    "Trees and Vegetation": [ 
      {name: "Dominant Leaf Type (2024)", file: "Environment/leaf_type.tif", type: "raster"},
      {name: "Trees (Points)", file : "Environment/attica_trees.pmtiles", geojson: "Environment/attica_trees.geojson", geom: "point"},
      { name: "Vegetation Index (Center Sector)", file: "Environment/AthensGreenCenter.pmtiles", geojson: "Environment/AthensGreenCenter.geojson", geom: "polygon" },
      { name: "Vegetation Index (North Sector)", file: "Environment/AthensGreenNorth.pmtiles", geojson: "Environment/AthensGreenNorth.geojson", geom: "polygon" },
      { name: "Vegetation Index (South Sector)", file: "Environment/AthensGreenSouth.pmtiles", geojson: "Environment/AthensGreenSouth.geojson", geom: "polygon" },
      { name: "Vegetation Index (West Sector)", file: "Environment/AthensGreenWest.pmtiles", geojson: "Environment/AthensGreenWest.geojson", geom: "polygon" },
      { name: "Vegetation Index (Piraeus)", file: "Environment/PiraeusGreen.pmtiles", geojson: "Environment/PiraeusGreen.geojson", geom: "polygon" }
    ]
  },
  "Natural Hazards": {
    "Wildfires": [
      { name: "Wildfires Attica 2015-2025", file: "Disasters/WildfiresAttica2015-2025.pmtiles", geojson: "Disasters/WildfiresAttica2015-2025.geojson", geom: "polygon" },
    ],
      "Earthquakes": [
        { name: "Earthquakes Attica 2006-2026", file: "Disasters/EarthquakesAttica2006-2026.json", geom: "point" },
        { name: "Seismic Hazard Zones", file: "Disasters/Seismiczones.json", geom: "polygon" }
      ],
      "Floods": [
        { name: "Flood Risk Zones 50T", file: "Disasters/Floods50T.pmtiles", geojson: "Disasters/Floods50T.geojson", geom: "polygon" },
        { name: "Flood Risk Zones 100T", file: "Disasters/Floods100T.pmtiles", geojson: "Disasters/Floods100T.geojson", geom: "polygon" },
        { name: "Flood Risk Zones 1000T", file: "Disasters/Floods1000T.pmtiles", geojson: "Disasters/Floods1000T.geojson", geom: "polygon" }
      ]
  },
  "Points of Interest": {
    "City Services": [
      { name: "Banks", file: "Amenities/Banks.geojson", geom: "point" },
      { name: "Police Stations", file: "Amenities/Police.geojson", geom: "point" },
    ],
    "Commerce": [
      { name : "Charging Stations", file: "Amenities/charging_stations.geojson", geom: "point" },
      { name: "Food Shops", file: "Amenities/foodshops.geojson", geom: "point" },
      { name: "Fuel Stations", file: "Amenities/Fuel.geojson", geom: "point" },
      { name: "Supermarkets", file: "Amenities/markets.geojson", geom: "point" }
    ],
    "Education": [
      { name: "Schools", file: "Amenities/Schools.pmtiles", geojson: "Amenities/Schools.geojson", geom: "point" },
      { name: "Universities", file: "Amenities/Universities.geojson", geom: "point" }
    ],
    "Entertainment and Leisure": [
      { name: "Cinemas", file: "Amenities/Cinemas.json", geom: "point" },
      { name: "Theaters", file: "Amenities/Theater.json", geom: "point" },
      { name: "Restaurants, Bars, and Cafe", file: "Amenities/RestBarCafe.pmtiles", geojson: "Amenities/RestBarCafe.json", geom: "point" }
    ],
    "Healthcare": [
      { name: "Hospitals", file: "Amenities/Hospitals.geojson", geom: "point" },
      { name: "Pharmacies", file: "Amenities/Pharmacies.geojson", geom: "point" },
    ],
  },
  "Population and social conditions": {
    "Population Census": [
      { name: "2021 Population Census", file: "Social/Population2021.json", geom: "polygon" },
      { name: "2021 Population Census Density", file: "Social/population_density_2021.tif", type: "raster" },
      { name: "2011 Population Census", file: "Social/Population2011.json", geom: "polygon" }
    ],
    "Employment": [
      { name: "2021 Employment Census", file: "Social/Employment2021.json", geom: "polygon" },
      { name: "2021 Employment Density", file: "Social/employment_density_2021.tif", type: "raster" },
      { name: "2021 Unemployment Census", file: "Social/Unemployment2021.json", geom: "polygon" },
      { name: "2021 Economically inactive", file: "Social/Inactive2021.json", geom: "polygon" }
    ]
  },
  "Urban Planning and Land Cover": {
    "KAEK": [
      { name: "KAEK Central Sector", file: "UrbanPlanning/KAEKcenter.pmtiles", geojson: "UrbanPlanning/KAEKcenter.geojson", geom: "polygon" },
      { name: "KAEK North Sector", file: "UrbanPlanning/KAEKnorth.pmtiles", geojson: "UrbanPlanning/KAEKnorth.geojson", geom: "polygon" },
      { name: "KAEK South Sector", file: "UrbanPlanning/KAEKsouth.pmtiles", geojson: "UrbanPlanning/KAEKsouth.geojson", geom: "polygon" },
      { name: "KAEK West Sector", file: "UrbanPlanning/KAEKwest.pmtiles", geojson: "UrbanPlanning/KAEKwest.geojson", geom: "polygon" },
      { name: "KAEK Piraeus", file: "UrbanPlanning/KAEKpiraeus.pmtiles", geojson: "UrbanPlanning/KAEKpiraeus.geojson", geom: "polygon" }
    ],
    "Land Cover": [
      { name: "Buildings height (2021)", file: "UrbanPlanning/Building_height.tif", type: "raster" },
      { name: "Land Cover and Land Use (2021)", file: "UrbanPlanning/Land_Cover_2021.pmtiles", geojson: "UrbanPlanning/Land_Cover_2021.json", geom: "polygon" },
      { name: "Land Cover and Land Use (2018)", file: "UrbanPlanning/AthensCorine2018.pmtiles", geojson: "UrbanPlanning/AthensCorine2018.json", geom: "polygon" },
      { name: "Municipality of Athens Urban Plan (2012)", file: "UrbanPlanning/Athens Urban Plan 2012.pmtiles", geojson: "UrbanPlanning/Athens Urban Plan 2012.geojson", geom: "polygon" },
      { name: "Street Trees (2021)", file: "UrbanPlanning/street_trees.tif", type: "raster" },
      { name: "Tree Cover Density (2024)", file: "UrbanPlanning/tree_density.tif", type: "raster" }
    ],
    "Public Spaces": [
      { name: "Archaeological Sites", file: "UrbanPlanning/Arch_sites.geojson", geom: "polygon" },
      { name: "Gardens", file: "UrbanPlanning/Gardens.geojson", geom: "polygon" },
      { name: "Parks", file: "UrbanPlanning/Parks.pmtiles", geojson: "UrbanPlanning/Parks.geojson", geom: "polygon" },
      { name: "Playgrounds", file: "UrbanPlanning/Playgrounds.geojson", geom: "polygon" }
    ]

  },
  "Transportation Systems": {
    "Road Network": [
      { name: "Avenues", file: "Transportation/AthensAvenues.pmtiles", geojson: "Transportation/AthensAvenues.json", geom: "line" },
      { name: "Highways (Greece)", file: "Transportation/GreeceHighways.pmtiles", geojson: "Transportation/GreeceHighways.geojson", geom: "line" },
      { name: "Street Network Central Sector", file: "Transportation/Streets_Center.pmtiles", geojson: "Transportation/Streets_Center.geojson", geom: "line" },
      { name: "Street Network North Sector", file: "Transportation/Streets_North.pmtiles", geojson: "Transportation/Streets_North.geojson", geom: "line" },
      { name: "Street Network South Sector", file: "Transportation/Streets_South.pmtiles", geojson: "Transportation/Streets_South.geojson", geom: "line" },
      { name: "Street Network West Sector", file: "Transportation/Streets_West.pmtiles", geojson: "Transportation/Streets_West.geojson", geom: "line" },
      { name: "Street Network Piraeus", file: "Transportation/Streets_Piraeus.pmtiles", geojson: "Transportation/Streets_Piraeus.geojson", geom: "line" }
    ],
    "Road Transport": [
      { name: "AI Traffic Cameras", file: "Transportation/AICameras.json", geom: "point" },
      { name: "OASA Bus Lanes", file: "Transportation/Bus_Lanes.geojson", geom: "line" },
      { name: "OASA Bus Routes", file: "Transportation/bus_lines.pmtiles", geojson: "Transportation/bus_lines.geojson", geom: "line" },
      { name: "OASA Bus Stops", file: "Transportation/AthensBusStops.pmtiles", geojson: "Transportation/AthensBusStops.geojson", geom: "point" },
      { name: "OASA TrolleyBus Routes", file: "Transportation/trolleybus_lines.geojson", geom: "line" },
      { name: "OASA TrolleyBus Stops", file: "Transportation/trolleybus_stops.geojson", geom: "point" },
      { name: "Toll Stations", file: "Transportation/TollStations.geojson", geom: "point" },
      { name: "Traffic Accidents 2023-2025", file: "Transportation/TrAccidents.pmtiles", geojson: "Transportation/TrAccidents.json", geom: "point" },
      { name: "Traffic Lights", file: "Transportation/TrLights.geojson", geom: "point" }
    ],
    "Rail Transport": [
      { name: "Metro Stations of Lines 1, 2 and 3", file: "Transportation/AthensMetro123.geojson", geom: "point" },
      { name: "Metro Stations of Line 4", file: "Transportation/AthensMetro4.geojson", geom: "point" },
      { name: "Metro Lines 1, 2 and 3", file: "Transportation/AthensMetroNet.geojson", geom: "line" },
      { name: "Extended Metro Lines network", file: "Transportation/AthensMetroExtended.json", geom: "line" },
      { name: "Metro Boarding Platforms of Line 1", file: "Transportation/MetroPlatforms.geojson", geom: "line" },
      { name: "Railway Network (Greece)", file: "Transportation/GreeceRail.pmtiles", geojson: "Transportation/GreeceRail.geojson", geom: "line" },
      { name: "Suburban Railway Stations", file: "Transportation/AthensTrain.geojson", geom: "point" },
      { name: "Tram Stations", file: "Transportation/TramStations.json", geom: "point" },
      { name: "Tram Lines", file: "Transportation/TramLines.geojson", geom: "line" },
      { name: "Tram Boarding Platforms", file: "Transportation/TramPlatforms.geojson", geom: "polygon" }
    ]
  }
};

// 2. Global state wiring
const AthensGIS = window.AthensGIS = window.AthensGIS || {};
AthensGIS.layerCategories = layerCategories;
AthensGIS.geojsonLayers = AthensGIS.geojsonLayers || {};
AthensGIS.rasterLayers = AthensGIS.rasterLayers || {};
AthensGIS.activeLayerInfos = AthensGIS.activeLayerInfos || {};
AthensGIS.layerMetadataScores = AthensGIS.layerMetadataScores || {}; // layer name -> score class, see recordMetadataScore()
AthensGIS.selectedFeature = null;
AthensGIS.layerOpacities  = AthensGIS.layerOpacities  || {};
AthensGIS.activeLayerOrder = AthensGIS.activeLayerOrder || [];
AthensGIS.layerKeyByName   = AthensGIS.layerKeyByName   || {};
AthensGIS.customLayerColors = AthensGIS.customLayerColors || {};
const GITHUB_SITE_ROOT_URL = 'https://athensgis.gr/';
const FIXED_ASSET_ROOTS = { data: 'data', info: 'info' };

// Precomputed per-dataset metadata (fields/attributeValues/featureCount/bbox, plus
// filterOptions for the two JS/layer-filter.js datasets) built offline by
// tools/build-pmtiles.mjs, keyed by the dataset's original geojson/json path. Loaded
// once at startup; JS/dataset-search.js and JS/layer-filter.js read it directly
// rather than waiting on/scanning a full in-memory feature cache. A missing manifest
// (not yet generated) degrades gracefully - consumers fall back to their older
// per-layer-load behavior, see each file's fallback path.
AthensGIS.datasetManifest = AthensGIS.datasetManifest || {};
AthensGIS.datasetManifestReady = fetchAssetWithFallback('data', 'dataset-manifest.json', function(resp){ return resp.json(); })
  .then(function(manifest){ AthensGIS.datasetManifest = manifest || {}; return AthensGIS.datasetManifest; })
  .catch(function(){ return AthensGIS.datasetManifest; });

function isPmtilesFile(file){
  return typeof file === 'string' && /\.pmtiles$/i.test(file);
}

function getMap(){ return AthensGIS.map; }

function encodePathSegments(path){
  return String(path || '')
    .split('/')
    .map(function(seg){ return encodeURIComponent(seg); })
    .join('/');
}

function normalizeRootUrl(input){
  try{
    var parsed = new URL(String(input || ''), window.location.href);
    parsed.hash = '';
    parsed.search = '';
    var path = (parsed.pathname || '/').replace(/\\/g, '/').replace(/\/{2,}/g, '/');
    if(path.toLowerCase().endsWith('/index.html')){
      path = path.slice(0, -'/index.html'.length);
    } else if(path && !path.endsWith('/')){
      var lastSeg = path.split('/').pop() || '';
      if(lastSeg.indexOf('.') !== -1){
        path = path.slice(0, path.lastIndexOf('/') + 1);
      }
    }
    if(!path.endsWith('/')) path += '/';
    parsed.pathname = path;
    return parsed.toString();
  }catch(e){
    return '';
  }
}

function getSiteRootUrl(){
  var host = String(window.location.hostname || '').toLowerCase();
  if(host === 'athensgis.gr'){
    return GITHUB_SITE_ROOT_URL;
  }
  var configured = AthensGIS && AthensGIS.siteRootUrl;
  var normalizedConfigured = normalizeRootUrl(configured);
  if(normalizedConfigured) return normalizedConfigured;
  var fallback = normalizeRootUrl(window.location.href);
  if(fallback) return fallback;
  return './';
}

function buildAssetUrl(kind, relativePath){
  var root = kind === 'data' ? FIXED_ASSET_ROOTS.data : FIXED_ASSET_ROOTS.info;
  var r2Base = window.CONFIG && window.CONFIG.R2_BASE_URL ? String(window.CONFIG.R2_BASE_URL).replace(/\/+$/, '') : null;
  if(r2Base){
    return r2Base + '/' + root + '/' + encodePathSegments(relativePath);
  }
  var runtimeBase = getSiteRootUrl();
  var url = new URL(root + '/' + encodePathSegments(relativePath), runtimeBase);
  url.pathname = url.pathname.replace(/(\/athens-gis-repository\/)+/ig, '/athens-gis-repository/');
  return url.toString();
}

// Name kept from when this tried several base URLs in turn; there is now exactly one.
function fetchAssetWithFallback(kind, relativePath, parser, signal){
  var url = buildAssetUrl(kind, relativePath);
  // 'no-cache' = always revalidate with the server (conditional request on the ETag), then
  // reuse the stored copy on a 304. The R2 objects carry no Cache-Control, so with the
  // default mode the browser reuses a stored copy for ~10% of the file's age (days to
  // weeks) and a layer re-uploaded under the same name keeps showing the old one.
  var opts = { cache: 'no-cache' };
  if(signal) opts.signal = signal;
  return fetch(url, opts).then(function(resp){
    if(!resp.ok){
      var httpErr = new Error(resp.status + ' ' + resp.statusText + ' @ ' + url);
      httpErr.status = resp.status; // lets a caller tell "no such file" (404) from a failed request
      throw httpErr;
    }
    return parser(resp);
  }).catch(function(err){
    if(err && err.name === 'AbortError') throw err;
    var wrapped = new Error('Failed to load "' + relativePath + '" from ' + ((err && err.message) ? err.message : String(err)));
    if(err && err.status) wrapped.status = err.status;
    throw wrapped;
  });
}

function loadLayerData(relativePath, signal){
  return fetchAssetWithFallback('data', relativePath, function(resp){ return resp.json(); }, signal);
}

function loadLayerInfo(relativePath, signal){
  return fetchAssetWithFallback('info', relativePath, function(resp){ return resp.text(); }, signal);
}

// What the Layer information box says when a layer's .txt did not arrive. A request that
// got no answer at all (offline, a dropped connection) or a server error (5xx) is a failed
// load, and saying "no info" there would be wrong. Any other answer (404, 403...) is taken
// as "this layer has no info file", as before.
function layerInfoFailureHtml(err){
  var status = err && err.status;
  if(!status || status >= 500) return '<em>Could not load this layer’s information. To retry, switch the layer off and on again.</em>';
  return '<em>No extra info available for this layer.</em>';
}

// Opens the category / subcategory a row sits in if either is folded, and brings the row
// into view. Same "is it open" test as locateLayer(): the header's .open class.
function revealLayerRow(row){
  // Narrow layout: the list is a sheet behind the menu button (JS/ui.js); open it.
  if(typeof AthensGIS.showLayersSheet === 'function') AthensGIS.showLayersSheet();
  var opened = false;
  ['categoryId', 'subcategoryId'].forEach(function(key){
    var content = row.dataset[key] ? document.getElementById(row.dataset[key]) : null;
    var header = content && content.previousElementSibling;
    if(header && !header.classList.contains('open')){ header.click(); opened = true; }
  });
  setTimeout(function(){ row.scrollIntoView({ block: 'nearest' }); }, opened ? 420 : 0);
}

// A layer whose DATA did not arrive. The row switches itself off through its own change
// handler (so the legend, info box, draw order and count badges are cleaned up exactly as
// for a manual switch-off) and then says what happened, with a Retry, in the row itself.
// The switch never stays on over an empty map, and the message cannot be overwritten by
// the info file, which is loaded separately.
function clearLayerLoadError(row){
  var el = row.querySelector('.layer-load-error');
  if(el) el.remove();
  row.classList.remove('load-failed');
}
function showLayerLoadError(row, cb){
  if(cb.checked){
    cb.checked = false;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  }
  clearLayerLoadError(row);
  var box = document.createElement('div');
  box.className = 'layer-load-error';
  box.setAttribute('role', 'alert');
  var msg = document.createElement('span');
  msg.textContent = (navigator.onLine === false)
    ? 'You appear to be offline. This layer could not be loaded.'
    : 'This layer could not be loaded.';
  var retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'layer-load-retry';
  retry.textContent = 'Retry';
  retry.setAttribute('aria-label', 'Retry loading ' + (cb.dataset.layername || 'this layer'));
  retry.addEventListener('click', function(e){
    e.stopPropagation(); // the row's own click handler would toggle the layer a second time
    cb.click();          // switching on clears this message (see the change handlers)
    cb.focus();          // the button is gone; keep keyboard focus on the row's switch
  });
  box.appendChild(msg);
  box.appendChild(retry);
  row.appendChild(box);
  row.classList.add('load-failed');
  // The group may have been folded while the layer was loading; a note inside a folded
  // group would be as silent as no note.
  revealLayerRow(row);
}

// Works out a layer's metadata score (JS/metadata-score.js, the same one the About page shows) and
// keeps its class in AthensGIS.layerMetadataScores, where ensureInfoBoxUpdate() shows it under the
// layer's title in the Layer information box. The attribute report it reads is the one measured in the
// dashboard (data/attribute-report.json, fetched by AthensMetadataScore.reportReady as the page loads), or
// the backup JS/attribute-report.js until it arrives; a layer opened in the first moments may use the backup.
// Returns the description text unchanged and never throws: if scoring fails, the description
// is still shown, just without a score.
function recordMetadataScore(layer, text){
  var MS = window.AthensMetadataScore;
  if(MS){
    try{ AthensGIS.layerMetadataScores[layer.name] = MS.scoreLayer(layer, text).label; }catch(e){}
  }
  return text;
}

// Link to the "Metadata score" section of the About page, for the score line in the Layer information box.
// Reuses the header's "about" button, so it is the live /about on athensgis.gr and the local about.html
// anywhere else (index.html points the button at the local copy there).
function aboutMetadataScoreUrl(){
  var btn = document.getElementById('about-btn');
  var base = (btn && btn.getAttribute('href')) || 'https://athensgis.gr/about';
  return base.split('#')[0] + '#metadata-score';
}

function loadRasterArrayBuffer(relativePath, signal){
  return fetchAssetWithFallback('data', relativePath, function(resp){ return resp.arrayBuffer(); }, signal);
}

function loadRasterData(relativePath, signal){
  return loadRasterArrayBuffer(relativePath, signal).then(function(arrayBuffer){
    return parseGeoraster(arrayBuffer);
  });
}

// ── On-demand external script loader ────────────────────────────────────────
// Heavy third-party libs used by only some features (e.g. georaster) are
// no longer loaded eagerly on every page view - callers request them here the
// first time the relevant feature is actually used. Promises (not just the
// <script> tag) are cached per URL so concurrent/repeat calls for the same
// script share one load instead of racing - a plain "does the tag exist yet"
// DOM check would resolve early for the second caller while the first script
// is still mid-download.
var _externalScriptPromises = {};
function loadExternalScript(url){
  if(_externalScriptPromises[url]) return _externalScriptPromises[url];
  var existing = document.querySelector('script[src="' + url + '"]');
  var promise = existing ? Promise.resolve() : new Promise(function(resolve, reject){
    var s = document.createElement('script');
    s.src = url;
    s.onload = function(){ resolve(); };
    s.onerror = function(){ reject(new Error('Failed to load script: ' + url)); };
    document.head.appendChild(s);
  });
  _externalScriptPromises[url] = promise;
  return promise;
}

// ── Viewport-based rendering ──────────────────────────────────────────────────
// Pre-compute flat [minLng, minLat, maxLng, maxLat] for each feature once on load.
function _computeFeatureBbox(feature){
  var mn0=Infinity,mn1=Infinity,mx0=-Infinity,mx1=-Infinity;
  function v(c){ if(c[0]<mn0)mn0=c[0]; if(c[0]>mx0)mx0=c[0]; if(c[1]<mn1)mn1=c[1]; if(c[1]>mx1)mx1=c[1]; }
  function g(geom){
    if(!geom) return;
    var t=geom.type,co=geom.coordinates;
    if(t==='Point'){ v(co); }
    else if(t==='LineString'||t==='MultiPoint'){ co.forEach(v); }
    else if(t==='Polygon'||t==='MultiLineString'){ co.forEach(function(r){ r.forEach(v); }); }
    else if(t==='MultiPolygon'){ co.forEach(function(p){ p.forEach(function(r){ r.forEach(v); }); }); }
    else if(t==='GeometryCollection'){ (geom.geometries||[]).forEach(g); }
  }
  g(feature.geometry);
  return [mn0,mn1,mx0,mx1];
}

function indexLayerData(cacheKey, data){
  AthensGIS._layerCache = AthensGIS._layerCache || {};
  var features = (data && data.features) || [];
  AthensGIS._layerCache[cacheKey] = {
    features: features,
    bboxes: features.map(_computeFeatureBbox)
  };
}

function getViewportData(cacheKey, mapBounds){
  var cache = AthensGIS._layerCache && AthensGIS._layerCache[cacheKey];
  if(!cache) return { type:'FeatureCollection', features:[] };
  var sw=mapBounds.getSouthWest(), ne=mapBounds.getNorthEast();
  var wLng=sw.lng, eLng=ne.lng, sLat=sw.lat, nLat=ne.lat;
  var out=[], features=cache.features, bboxes=cache.bboxes;
  for(var i=0;i<features.length;i++){
    var b=bboxes[i];
    if(b[0]<=eLng && b[2]>=wLng && b[1]<=nLat && b[3]>=sLat) out.push(features[i]);
  }
  return { type:'FeatureCollection', features:out };
}

// Full (non-viewport-clipped) extent of a cached layer, reusing the per-feature
// bboxes indexLayerData() already computed. The rendered Leaflet layer for a
// vector dataset only ever contains the CURRENT viewport's slice of
// features (see getViewportData above), so its own .getBounds() would only
// cover what's presently visible, not the whole dataset - this is what
// "zoom to extent" (zoomSelectedBtn) needs instead.
function boundsForCachedLayer(cacheKey){
  var cache = AthensGIS._layerCache && AthensGIS._layerCache[cacheKey];
  if(cache && cache.bboxes && cache.bboxes.length){
    var minLng=Infinity, minLat=Infinity, maxLng=-Infinity, maxLat=-Infinity;
    cache.bboxes.forEach(function(b){
      if(b[0]<minLng) minLng=b[0]; if(b[2]>maxLng) maxLng=b[2];
      if(b[1]<minLat) minLat=b[1]; if(b[3]>maxLat) maxLat=b[3];
    });
    if(isFinite(minLng)&&isFinite(minLat)&&isFinite(maxLng)&&isFinite(maxLat)){
      return L.latLngBounds([[minLat,minLng],[maxLat,maxLng]]);
    }
  }
  // pmtiles-backed layers never populate _layerCache (they render tile-decoded
  // viewport slices, not a full in-memory dataset) - fall back to the build-time
  // manifest's precomputed bbox instead (AthensGIS.pmtilesDownloadSource maps the
  // .pmtiles cacheKey back to its manifest key; set in createLayerRow() below).
  var geojsonKey = AthensGIS.pmtilesDownloadSource && AthensGIS.pmtilesDownloadSource[cacheKey];
  var manifestEntry = geojsonKey && AthensGIS.datasetManifest && AthensGIS.datasetManifest[geojsonKey];
  var bb = manifestEntry && manifestEntry.bbox;
  if(Array.isArray(bb) && bb.length === 4 && bb.every(isFinite)){
    return L.latLngBounds([[bb[1],bb[0]],[bb[3],bb[2]]]);
  }
  return null;
}

// Async wrapper around boundsForCachedLayer() for "zoom to extent"
// (zoomSelectedBtn): a pmtiles-backed layer only has a bbox to report there once
// data/dataset-manifest.json has actually been generated and uploaded (see
// tools/build-pmtiles.mjs) - until then, boundsForCachedLayer() returns null for it
// and this falls back to reading the .pmtiles archive's OWN header bounds directly
// (a few bytes, no full download, no manifest dependency - works the moment the
// archive itself is uploaded). Only reached for a layer neither path covers; a
// raster layer (no cache, no manifest entry, not pmtiles) falls through to its own
// live getBounds() same as before.
function resolveExtentBounds(cacheKey){
  var sync = boundsForCachedLayer(cacheKey);
  if(sync) return Promise.resolve(sync);

  if(isPmtilesFile(cacheKey) && AthensGIS.pmtiles && typeof AthensGIS.pmtiles.getHeaderBounds === 'function'){
    var url = buildAssetUrl('data', cacheKey);
    return AthensGIS.pmtiles.getHeaderBounds(url).then(function(bb){
      if(!Array.isArray(bb) || bb.length !== 4 || !bb.every(isFinite)) return null;
      return L.latLngBounds([[bb[1],bb[0]],[bb[3],bb[2]]]);
    }).catch(function(){ return null; });
  }

  var lyr = AthensGIS.geojsonLayers[cacheKey];
  if(lyr && typeof lyr.getBounds === 'function'){
    try{
      var b = lyr.getBounds();
      return Promise.resolve((b && b.isValid()) ? b : null);
    }catch(e){ return Promise.resolve(null); }
  }
  return Promise.resolve(null);
}

// Full extents of the layers currently on the map (one LatLngBounds per layer whose extent is
// known), for "zoom to extent" and the map export's locator inset.
function activeLayerExtents(){
  var activeKeys = Object.keys(AthensGIS.geojsonLayers).filter(function(k){
    var lyr = AthensGIS.geojsonLayers[k];
    return !!(lyr && getMap().hasLayer(lyr));
  });
  return Promise.all(activeKeys.map(resolveExtentBounds)).then(function(boundsList){
    return boundsList.filter(function(b){ return !!(b && b.isValid()); });
  });
}
AthensGIS.activeLayerExtents = activeLayerExtents;

function setupViewportUpdateHandler(){
  if(AthensGIS._viewportHandlerBound) return;
  AthensGIS._viewportHandlerBound = true;
  getMap().on('moveend zoomend', function(){
    var bounds = getMap().getBounds();
    var vl = AthensGIS._viewportLayers || {};
    Object.keys(vl).forEach(function(cacheKey){
      var group = vl[cacheKey];
      if(group && typeof group.updateViewportData === 'function'){
        group.updateViewportData(getViewportData(cacheKey, bounds));
      }
    });
  });
}
// ── End viewport helpers ──────────────────────────────────────────────────────

// Resolve a legend class by exact match or numeric range (e.g. "2.5-3.5", "6.5+").
function getLegendClassForValue(legendConfig, value){
  if(!legendConfig || !legendConfig.classes) return null;
  var classes = legendConfig.classes;
  if(Object.prototype.hasOwnProperty.call(classes, value)) return classes[value];
  var num = Number(value);
  if(!Number.isFinite(num)) return null;
  for(var key in classes){
    if(!Object.prototype.hasOwnProperty.call(classes, key)) continue;
    var style = classes[key];
    if(!style) continue;
    var rangeMatch = key.match(/^\s*(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)\s*$/);
    if(rangeMatch){
      var min = parseFloat(rangeMatch[1]);
      var max = parseFloat(rangeMatch[2]);
      if(num >= min && num <= max) return style;
      continue;
    }
    var lowerMatch = key.match(/^\s*(-?\d+(?:\.\d+)?)\s*\+\s*$/);
    if(lowerMatch){
      var lower = parseFloat(lowerMatch[1]);
      if(num >= lower) return style;
    }
  }
  return null;
}

var DEFAULT_LAYER_FILL_COLOR = '#8392AA';
var DEFAULT_LAYER_BORDER_COLOR = '#55647C';

// Symbol shown before each layer's name in the panel: circle = points, line = lines,
// polygon = polygons, square with a cross (a tile) = rasters. Outline only - the fill is
// transparent - drawn in the default border color features fall back to on the map. An
// unknown/missing geometry gets an empty slot of the same width, so names stay aligned.
var LAYER_GEOM_LABELS = { point: 'Point layer', line: 'Line layer', polygon: 'Polygon layer', raster: 'Raster layer' };
function layerGeomOf(info){
  return info && (info.type === 'raster' ? 'raster' : info.geom);
}
function buildLayerGeomIcon(geom){
  var border = DEFAULT_LAYER_BORDER_COLOR;
  var shapes = {
    point: '<circle cx="8" cy="9" r="4" fill="none" stroke="' + border + '" stroke-width="1.6"/>',
    line: '<path d="M2 12.5 C5 3.5 9.5 13 14 3.5" fill="none" stroke="' + border + '" stroke-width="2" stroke-linecap="round"/>',
    polygon: '<polygon points="3,5 9,2.5 14,6 12.5,13 5,13.5" fill="none" stroke="' + border + '" stroke-width="1.6" stroke-linejoin="round"/>',
    raster: '<rect x="2" y="2" width="12" height="12" rx="1.5" fill="none" stroke="' + border + '" stroke-width="1.6"/>' +
            '<path d="M8 2v12M2 8h12" fill="none" stroke="' + border + '" stroke-width="1.6"/>'
  };
  var icon = document.createElement('span');
  icon.className = 'layer-geom-icon';
  if(shapes[geom]){
    icon.title = LAYER_GEOM_LABELS[geom];
    icon.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">' + shapes[geom] + '</svg>';
  }
  return icon;
}
// Fills a layer row's <label>: the geometry symbol, then the name as a plain text node
// (so label.textContent is still exactly the layer name).
function setLayerLabel(label, name, geom){
  label.appendChild(buildLayerGeomIcon(geom));
  label.appendChild(document.createTextNode(name));
}

// The "Relief" group above the categories: Terrain and Shaded Relief, the two layers drawn outside the list, under a
// soft title. Either row can be switched off in the admin dashboard, so the first row drawn makes the group.
function commonLayersWrap(panel){
  var wrap = document.getElementById('common-layers-wrap');
  if(wrap) return wrap;
  wrap = document.createElement('div');
  wrap.id = 'common-layers-wrap';
  wrap.setAttribute('role', 'group');
  var title = document.createElement('p');
  title.className = 'common-layers-title';
  title.id = 'commonLayersTitle';
  title.textContent = 'Relief';
  wrap.setAttribute('aria-labelledby', title.id);
  wrap.appendChild(title);
  panel.appendChild(wrap);
  return wrap;
}

// ── About a layer ───────────────────────────────────────────────────────────────────────────────────────
// What a row says about its layer before it is switched on (layer panel review, 2026-12-02): a muted line
// under the name with the data's source, and an i button that opens the layer's description and known
// fields under the row, without loading the layer. Both come from the layer's info/*.txt file, which
// JS/dataset-search.js reads for every layer once the page is idle and shares as AthensGIS.layerAbout
// (get(name), load(), loaded); its 'athensgis:layer-about-ready' event fills the lines of rows drawn
// before then. The i and the line sit outside the <label>, which names the layer's switch and stays the
// name alone. Everything from the file is set as text, never as markup.
var LAYER_ABOUT_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/></svg>';
var LAYER_ABOUT_FIELDS = [['source', 'Source'], ['coverage', 'Coverage'], ['uploaded', 'Uploaded'], ['updated', 'Updated']];

// The layer's lines once the files have been read, else null.
function layerAboutOf(name){
  var api = window.AthensGIS && window.AthensGIS.layerAbout;
  return api && api.loaded ? api.get(name) : null;
}

function fillLayerSource(line){
  var meta = layerAboutOf(line.dataset.layer);
  var source = meta && meta.source ? String(meta.source) : '';
  line.textContent = source;
  line.title = source ? 'Source: ' + source : '';
  line.hidden = !source;
}

function renderLayerAbout(panel, meta){
  panel.textContent = '';
  var known = LAYER_ABOUT_FIELDS.filter(function(f){ return meta && meta[f[0]]; });
  if(!meta || (!meta.description && !known.length)){
    var none = document.createElement('p');
    none.className = 'layer-about-empty';
    none.textContent = 'No description for this layer yet.';
    panel.appendChild(none);
    return;
  }
  if(meta.description){
    var desc = document.createElement('p');
    desc.className = 'layer-about-desc';
    desc.textContent = String(meta.description).replace(/<[^>]*>/g, '');
    panel.appendChild(desc);
  }
  if(known.length){
    var list = document.createElement('dl');
    known.forEach(function(f){
      var term = document.createElement('dt');
      term.textContent = f[1];
      var value = document.createElement('dd');
      value.textContent = String(meta[f[0]]);
      list.appendChild(term);
      list.appendChild(value);
    });
    panel.appendChild(list);
  }
}

// The row's head (its label, then the i), the source line and the closed description panel; the row puts
// them in after its switch, in that order.
function buildLayerAbout(switchLabel, name, id){
  var head = document.createElement('div');
  head.className = 'layer-item-head';
  head.appendChild(switchLabel);
  var panelId = id + '__about';
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'layer-about-btn';
  btn.title = 'About this layer';
  btn.setAttribute('aria-label', 'About ' + name);
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', panelId);
  btn.innerHTML = LAYER_ABOUT_ICON;
  head.appendChild(btn);
  var source = document.createElement('p');
  source.className = 'layer-source';
  source.dataset.layer = name;
  fillLayerSource(source);
  var panel = document.createElement('div');
  panel.className = 'layer-about-panel';
  panel.id = panelId;
  panel.hidden = true;
  // A press in the description is for reading it; it must not reach the row, which would switch the layer.
  panel.addEventListener('click', function(e){ e.stopPropagation(); });
  btn.addEventListener('click', function(e){
    e.preventDefault();
    e.stopPropagation();
    var open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    if(!open) return;
    var api = window.AthensGIS && window.AthensGIS.layerAbout;
    if(api && !api.loaded && typeof api.load === 'function'){
      panel.textContent = 'Loading…';
      var pending = api.load();
      (pending && typeof pending.then === 'function' ? pending : Promise.resolve()).then(function(){
        if(!panel.hidden) renderLayerAbout(panel, layerAboutOf(name));
      }, function(){
        if(!panel.hidden) renderLayerAbout(panel, null);
      });
      return;
    }
    renderLayerAbout(panel, layerAboutOf(name));
  });
  return { head: head, source: source, panel: panel };
}

document.addEventListener('athensgis:layer-about-ready', function(){
  Array.prototype.forEach.call(document.querySelectorAll('.layer-source'), fillLayerSource);
});

// The "Greece" tag after the name of a layer that covers all of Greece (set from the admin dashboard: greece: true
// in data/layers.json). It sits inside the label, between the name and the switch, but is hidden from screen readers
// there so the switch is still named by the layer name alone. The switch is described by a hidden sentence instead
// (a description is read from the text of what it points at, never from a title).
function addLayerGreeceTag(label, cb){
  var tag = document.createElement('span');
  tag.className = 'layer-greece-tag';
  tag.textContent = 'Greece';
  tag.title = 'Covers all of Greece';
  tag.setAttribute('aria-hidden', 'true');
  var said = document.createElement('span');
  said.id = cb.id + '__greece';
  said.hidden = true;
  said.textContent = 'Covers all of Greece';
  label.appendChild(tag);
  label.appendChild(said);
  cb.setAttribute('aria-describedby', said.id);
}

var LAYER_COLOR_SWATCHES = [
  { name: 'Red', hex: '#E53935' },
  { name: 'Orange', hex: '#FB8C00' },
  { name: 'Yellow', hex: '#FDD835' },
  { name: 'Green', hex: '#43A047' },
  { name: 'Cyan', hex: '#00ACC1' },
  { name: 'Blue', hex: '#1E88E5' },
  { name: 'Indigo', hex: '#3949AB' },
  { name: 'Purple', hex: '#8E24AA' },
  { name: 'Brown', hex: '#6D4C41' }
];

function clampChannel(value){
  return Math.max(0, Math.min(255, Math.round(value)));
}

function normalizeHexColor(hex){
  var raw = String(hex || '').trim();
  if(!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return null;
  if(raw.length === 4){
    return '#' + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3];
  }
  return raw.toUpperCase();
}

function lightenHexColor(hex, amount){
  var normalized = normalizeHexColor(hex);
  if(!normalized) return DEFAULT_LAYER_FILL_COLOR;
  var pct = Number(amount);
  if(!Number.isFinite(pct)) pct = 0.28;
  pct = Math.max(0, Math.min(1, pct));
  var r = parseInt(normalized.slice(1, 3), 16);
  var g = parseInt(normalized.slice(3, 5), 16);
  var b = parseInt(normalized.slice(5, 7), 16);
  var nr = clampChannel(r + (255 - r) * pct);
  var ng = clampChannel(g + (255 - g) * pct);
  var nb = clampChannel(b + (255 - b) * pct);
  return '#' + [nr, ng, nb].map(function(v){
    var s = v.toString(16).toUpperCase();
    return s.length === 1 ? '0' + s : s;
  }).join('');
}

function getLayerColorState(layerName){
  var store = AthensGIS.customLayerColors = AthensGIS.customLayerColors || {};
  var existing = store[layerName];
  if(existing && existing.border && existing.fill){
    return existing;
  }
  var state = {
    border: DEFAULT_LAYER_BORDER_COLOR,
    fill: DEFAULT_LAYER_FILL_COLOR
  };
  store[layerName] = state;
  return state;
}

function setLayerColorState(layerName, borderColor){
  var normalizedBorder = normalizeHexColor(borderColor) || DEFAULT_LAYER_BORDER_COLOR;
  var next = {
    border: normalizedBorder,
    fill: lightenHexColor(normalizedBorder, 0.34)
  };
  AthensGIS.customLayerColors = AthensGIS.customLayerColors || {};
  AthensGIS.customLayerColors[layerName] = next;
  return next;
}

function resetLayerColorState(layerName){
  var next = {
    border: DEFAULT_LAYER_BORDER_COLOR,
    fill: DEFAULT_LAYER_FILL_COLOR
  };
  AthensGIS.customLayerColors = AthensGIS.customLayerColors || {};
  AthensGIS.customLayerColors[layerName] = next;
  return next;
}

// 3. Helper to build property table
function escHtml(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

// The name and value shown for each field come from AthensGIS.attributeName (JS/attribute-names.js:
// the dashboard's list, or the built-in one). layerKey is the layer's data file (see layerDataKeyByName),
// so a layer can have names of its own; without it only the main list applies.
function buildPropertyTable(feature, layerKey){
  if(!feature || !feature.properties) return '';
  var rows='';
  for(var key in feature.properties){
    if(!Object.prototype.hasOwnProperty.call(feature.properties,key)) continue;
    // Internal tag added to point features so the shared cluster pass can find its way
    // back to the owning layer (see createLayerFromGeoJSON) - not a real attribute.
    if(key === '__sourceLayer') continue;
    // A cached older page may not have JS/attribute-names.js: show the key and value as they are.
    var shown = (typeof AthensGIS.attributeName === 'function')
      ? AthensGIS.attributeName(layerKey || null, key, feature.properties[key])
      : { label: key, value: feature.properties[key] };
    // Escaped: values come from the datasets (many OSM-derived, i.e. publicly editable), labels
    // from the dashboard's file, and this table is injected with innerHTML.
    // An empty value (null, missing or blank text) reads as an em dash rather than an empty cell;
    // 0 and false are values and stay as they are.
    var value = shown.value;
    var empty = value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
    rows += '<tr><th>'+escHtml(shown.label)+'</th><td>'+(empty ? '—' : escHtml(value))+'</td></tr>';
  }
  return '<table class="feature-properties-table">'+rows+'</table>';
}

// The key a layer's own attribute names are filed under: its data file (the original .geojson of a
// tiled layer, else its file), found by the name shown in the layer panel. null when no layer has
// that name. A category holds _items and one list per subcategory (or is itself a list).
function layerDataKeyByName(layerName){
  var found = null;
  function scan(list){
    if(!Array.isArray(list)) return;
    list.forEach(function(item){
      if(found === null && item && item.name === layerName) found = item.geojson || item.file || null;
    });
  }
  Object.keys(layerCategories).forEach(function(category){
    var data = layerCategories[category];
    if(Array.isArray(data)) scan(data);
    else if(data && typeof data === 'object') Object.keys(data).forEach(function(group){ scan(data[group]); });
  });
  return found;
}
var _layerInfoBox = null;
var _layerInfoBoxListenerAttached = false;
var _infoBox = null;
var _infoContent = null;

// Fixed per-item width (px) for the title carousel track - kept in sync with the
// ".layer-title-item" width rule in style.css. Centering math (trackTransform below)
// relies on both sides agreeing on this number.
var LAYER_TITLE_ITEM_WIDTH = 108;

function ensureInfoBoxUpdate(opts){
  if(!_layerInfoBox) _layerInfoBox = document.getElementById('layerInfoBox');
  var infoBox = _layerInfoBox; if(!infoBox) return;
  var contentEl = document.getElementById('layerInfoContent'); if(!contentEl) contentEl = infoBox;

  // Attach delegated click handler once — survives innerHTML replacements
  if(!_layerInfoBoxListenerAttached){
    _layerInfoBoxListenerAttached = true;
    infoBox.addEventListener('click', function(e){
      var id = e.target && e.target.id;
      if(id === 'prevTabBtn'){
        if(AthensGIS.tabState && AthensGIS.tabState.currentTab > 0){
          var fromIdx = AthensGIS.tabState.currentTab;
          AthensGIS.tabState.currentTab--;
          ensureInfoBoxUpdate({ animateFrom: fromIdx });
        }
      } else if(id === 'nextTabBtn'){
        var names = Object.keys(AthensGIS.activeLayerInfos);
        if(AthensGIS.tabState && AthensGIS.tabState.currentTab < names.length - 1){
          var fromIdx2 = AthensGIS.tabState.currentTab;
          AthensGIS.tabState.currentTab++;
          ensureInfoBoxUpdate({ animateFrom: fromIdx2 });
        }
      }
    });
  }

  var layerNames = Object.keys(AthensGIS.activeLayerInfos);

  // A layer that was switched off no longer has a score to show (it is worked out again when it is switched on).
  Object.keys(AthensGIS.layerMetadataScores).forEach(function(name){
    if(layerNames.indexOf(name) === -1) delete AthensGIS.layerMetadataScores[name];
  });

  if(layerNames.length === 0){
    infoBox.style.display='none';
    // #map-scale-ratio (style.css) reads this to know whether to make room
    // for the (now hidden) layer info box or sit in its usual bottom-right spot.
    document.body.classList.remove('layer-info-open');
    return;
  }

  // Initialize tab state if not exists
  if(!AthensGIS.tabState){
    AthensGIS.tabState = { currentTab: 0 };
  }

  // Ensure current tab is within bounds
  if(AthensGIS.tabState.currentTab >= layerNames.length){
    AthensGIS.tabState.currentTab = layerNames.length - 1;
  }
  var toIdx = AthensGIS.tabState.currentTab;
  // Where the track should render BEFORE the animation kicks in. Defaults to its
  // final resting spot (no slide) for every ordinary re-render (layer added/removed,
  // info finished loading, etc.) - only the prev/next click handler above passes
  // animateFrom, so only a genuine carousel navigation actually slides.
  var fromIdx = (opts && typeof opts.animateFrom === 'number') ? opts.animateFrom : toIdx;

  // Centers item `idx` in the viewport: shift the track left by everything before
  // it plus half its own width, then recenter via the viewport's own 50%.
  function trackTransform(idx){
    return 'translateX(calc(50% - ' + (idx * LAYER_TITLE_ITEM_WIDTH + LAYER_TITLE_ITEM_WIDTH / 2) + 'px))';
  }

  // Build compact tabs container: arrows + a small title carousel (current title
  // centered and emphasized, neighbors peeking in on either side in a softer style -
  // see .layer-title-item / .active in style.css). Each arrow only renders when it
  // would actually do something - no prev at the first tab, no next at the last (and
  // neither when there's just one layer open, since both are false then).
  var canPrev = toIdx > 0;
  var canNext = toIdx < layerNames.length - 1;
  // flex-wrap + row-gap:0: the "Metadata score" line below is a full-width row of its own under the title row.
  var tabsHtml = '<div id="tabsContainer" style="position:sticky; top:55px; display:flex; flex-wrap:wrap; gap:8px; row-gap:0; align-items:center; padding:8px 10px; border-bottom:1px solid #ccc; background-color:white;">';
  if(canPrev){
    tabsHtml += '<button id="prevTabBtn" type="button" aria-label="Previous layer" title="Previous layer" style="background:rgba(55, 65, 81, 0.85); color:white; border:none; padding:6px 10px; border-radius:8px; cursor:pointer; font-size:14px; flex:0 0 auto;">❮</button>';
  }
  if(layerNames.length > 1){
    tabsHtml += '<div class="layer-titles-viewport">';
    tabsHtml += '<div id="layerTitlesTrack" style="transform:' + trackTransform(fromIdx) + ';">';
    // A layer name comes from the layer list file: escaped, it stays text (in the title attribute too).
    layerNames.forEach(function(name, idx){
      tabsHtml += '<div class="layer-title-item' + (idx===toIdx ? ' active' : '') + '" title="' + escHtml(name) + '">' + escHtml(name) + '</div>';
    });
    tabsHtml += '</div></div>';
  } else {
    tabsHtml += '<div style="flex:1; text-align:center; font-weight:500; font-size:14px; color:#222;">' + escHtml(layerNames[0] || '') + '</div>';
  }
  if(canNext){
    tabsHtml += '<button id="nextTabBtn" type="button" aria-label="Next layer" title="Next layer" style="background:rgba(55, 65, 81, 0.85); color:white; border:none; padding:6px 10px; border-radius:8px; cursor:pointer; font-size:14px; flex:0 0 auto;">❯</button>';
  }
  // The selected layer's metadata score, coloured by class (see .layer-info-score in style.css). It links to
  // the About page's "Metadata score" section, in a new tab like the header's "about" button so the map stays put.
  var scoreClass = AthensGIS.layerMetadataScores[layerNames[toIdx]];
  if(scoreClass){
    tabsHtml += '<div class="layer-info-score"><a href="' + aboutMetadataScoreUrl() + '" target="_blank" rel="noopener" title="How the metadata score is calculated (opens the About page)">Metadata score: <span data-class="' + scoreClass + '">' + scoreClass + '</span></a></div>';
  }
  tabsHtml += '</div>';

  // Build content areas (only show active tab)
  // No max-height here: #layerInfoBox is a flex column (style.css), which sizes this to the room left
  // under the title and tabs - a fixed value ignored those and pushed the end of the text out of view.
  var contentHtml = '<div id="contentContainer" style="padding:10px; overflow-y:auto;">';
  layerNames.forEach(function(name, idx){
    var isActive = idx === toIdx;
    var display = isActive ? 'block' : 'none';
    contentHtml += '<div class="layer-tab-content" data-tab-index="'+idx+'" style="display:'+display+';">'+AthensGIS.activeLayerInfos[name]+'</div>';
  });
  contentHtml += '</div>';

  // Combine all HTML
  var html = tabsHtml + contentHtml;
  contentEl.innerHTML = html;
  infoBox.style.display = 'flex'; // a flex column - see #layerInfoBox / #layerInfoContent in style.css
  document.body.classList.add('layer-info-open');

  // Slide the freshly-rendered track from its old position to its new one: it's
  // rendered above already at fromIdx with no transition, so forcing a layout flush
  // here before switching to toIdx makes the browser genuinely animate the move
  // instead of just snapping straight to the end state.
  if(fromIdx !== toIdx){
    var trackEl = document.getElementById('layerTitlesTrack');
    if(trackEl){
      void trackEl.offsetWidth; // force reflow so the starting transform above is committed
      trackEl.style.transition = 'transform 0.35s ease';
      trackEl.style.transform = trackTransform(toIdx);
    }
  }
}

  // 4. Factory for geojson options
var _highlightRenderer = null;
var _highlightOverlayLayer = null;

function applyHighlightOverlay(map, geojsonFeature, highlightStyle){
  if(_highlightOverlayLayer){ try{ _highlightOverlayLayer.remove(); }catch(_){} _highlightOverlayLayer = null; }
  if(!map || !geojsonFeature) return;
  if(!_highlightRenderer){
    try{
      if(!map.getPane('highlight-pane')){
        map.createPane('highlight-pane');
        map.getPane('highlight-pane').style.zIndex = 655;
        map.getPane('highlight-pane').style.pointerEvents = 'none';
      }
    }catch(e){}
    _highlightRenderer = L.svg({ pane: 'highlight-pane' });
  }
  var s = highlightStyle || {};
  // != null rather than ||: a layer at 0% opacity passes 0, which || would turn into 1.
  var hlOpacity = (s.opacity != null) ? s.opacity : 1;
  var hlFillOpacity = (s.fillOpacity != null) ? s.fillOpacity : 1;
  _highlightOverlayLayer = L.geoJSON(geojsonFeature, {
    renderer: _highlightRenderer,
    style: function(){ return { color: s.color||'#333', weight: s.weight||2, fillColor: s.fillColor||s.color||'#333', opacity: hlOpacity, fillOpacity: hlFillOpacity }; },
    pointToLayer: function(_f, latlng){
      return L.circleMarker(latlng, { renderer: _highlightRenderer, radius: s.radius||6, color: s.color||'#333', weight: s.weight||2, fillColor: s.fillColor||s.color||'#333', opacity: hlOpacity, fillOpacity: hlFillOpacity });
    }
  }).addTo(map);
  _highlightOverlayLayer.eachLayer(function(l){
    if(l._path) l._path.style.pointerEvents = 'none';
  });
  // The glow goes on the whole highlight PANE, not on each path individually - a
  // multi-fragment feature (findSiblingFragments() above passes all its fragments
  // in as one FeatureCollection) needs ONE shadow around their combined silhouette.
  // A per-path filter would instead shadow every fragment's own edges separately,
  // including the seam where two adjacent fragments touch - visible as a hard
  // vertical crease with a shadow cast right down the middle of one shape.
  try{
    var pane = map.getPane('highlight-pane');
    if(pane){
      pane.style.transition = 'filter 0.15s ease';
      pane.style.filter = 'drop-shadow(0 6px 18px rgba(0,0,0,0.65)) drop-shadow(0 2px 5px rgba(0,0,0,0.5))';
    }
  }catch(e){}
}

// A pmtiles-backed polygon/line feature that spans multiple tiles renders as several
// separate fragments (see tools/build-pmtiles.mjs / JS/pmtiles-loader.js's tile-edge
// clipping) that all share the original feature's id but are otherwise ordinary,
// independent Leaflet layers - clicking just one would only highlight/select that
// one fragment, making a single feature look "cut in half". This finds every
// currently-rendered sibling fragment (same layer, same geometry tier, same id) so
// the click handler can highlight/select all of them together instead. Returns null
// when there's nothing to merge (no id, or only one fragment) - the plain
// single-feature path.
function findSiblingFragments(layerName, feature){
  if(!feature || feature.id == null) return null;
  var key = AthensGIS.layerKeyByName[layerName] || layerName;
  var group = AthensGIS.geojsonLayers[key];
  if(!group) return null;
  var gt = feature.geometry && feature.geometry.type;
  var sub = (gt==='Polygon' || gt==='MultiPolygon') ? (group._polyLayer || group)
    : (gt==='LineString' || gt==='MultiLineString') ? (group._lineLayer || group)
    : (group._vecLayer || group);
  if(!sub || typeof sub.eachLayer !== 'function') return null;
  var matches = [];
  sub.eachLayer(function(sl){
    if(sl && sl.feature && sl.feature.id === feature.id) matches.push(sl);
  });
  return matches.length > 1 ? matches : null;
}

function resetFeatureHighlight(){
  if(_highlightOverlayLayer){ try{ _highlightOverlayLayer.remove(); }catch(_){} _highlightOverlayLayer = null; }
  if(AthensGIS.selectedFeature){
    var sf = AthensGIS.selectedFeature;
    AthensGIS.selectedFeature = null;
    Object.keys(AthensGIS.geojsonLayers).forEach(function(key){
      var lyr = AthensGIS.geojsonLayers[key];
      if(lyr && typeof lyr.resetStyle === 'function'){
        try{ lyr.resetStyle(sf); }catch(_){}
      }
    });
  }
}

// ── Raster (GeoTIFF) layer support ─────────────────────────────────────────────
function createRasterLayer(georaster, layerName, legendConfig){
  var map = getMap();
  if(!map || typeof GeoRasterLayer === 'undefined') return null;
  var opacity = (AthensGIS.layerOpacities && AthensGIS.layerOpacities[layerName] !== undefined) ? AthensGIS.layerOpacities[layerName] : 1;
  var hasNoData = georaster.noDataValue !== null && typeof georaster.noDataValue !== 'undefined';
  // Normally created by createLayerFromGeoJSON the first time a vector layer
  // loads - a raster opened before any vector layer needs it created here too.
  try{ if(!map.getPane('vector-bottom')){ map.createPane('vector-bottom'); map.getPane('vector-bottom').style.zIndex = 450; } }catch(e){}
  // Shares the polygon pane (rather than Leaflet's default tile pane) so
  // JS/draw-order.js can group and reorder rasters together with polygon
  // layers - see its explicit z-index handling for this pane, since a
  // GridLayer's own bringToFront()/bringToBack() doesn't actually compete
  // correctly against the polygon renderer's shared canvas.
  var layer = new GeoRasterLayer({
    georaster: georaster,
    opacity: opacity,
    resolution: 128,
    pane: 'vector-bottom',
    pixelValuesToColorFn: function(values){
      var v = values[0];
      if(v === null || typeof v === 'undefined') return null;
      if(hasNoData && v === georaster.noDataValue) return null;
      var cs = legendConfig ? getLegendClassForValue(legendConfig, v) : null;
      return (cs && cs.color) || DEFAULT_LAYER_FILL_COLOR;
    }
  });
  // georaster-layer-for-leaflet declares its rendered-tile cache (`cache: {}`) on the
  // class prototype, so every GeoRasterLayer instance shares ONE object, keyed only by
  // "x:y:z:resolution" - nothing in the key says which raster a tile belongs to. A second
  // raster opened after the first was closed (or alongside it) was therefore handed the
  // first raster's already-drawn tiles for every tile coordinate the first one had
  // visited, and only drew its own for new ones. clearCache() assigns `this.cache = {}`,
  // which gives this instance its own cache (shadowing the shared one), so tiles are still
  // cached within a layer but never leak between layers.
  if(typeof layer.clearCache === 'function') layer.clearCache();
  layer.addTo(map);
  return layer;
}

// Converts a map click (WGS84 lat/lng) into the raster's native pixel row/col and reads its value.
function getRasterPixelInfo(entry, latlng){
  var georaster = entry.georaster;
  var proj4fn = entry.layer && entry.layer.proj4;
  var projCode = 'EPSG:' + georaster.projection;
  var xy = (Number(georaster.projection) === 4326 || typeof proj4fn !== 'function')
    ? [latlng.lng, latlng.lat]
    : proj4fn('EPSG:4326', projCode, [latlng.lng, latlng.lat]);
  var x = xy[0], y = xy[1];
  if(x < georaster.xmin || x > georaster.xmax || y < georaster.ymin || y > georaster.ymax) return null;
  var col = Math.min(georaster.width - 1, Math.floor((x - georaster.xmin) / georaster.pixelWidth));
  var row = Math.min(georaster.height - 1, Math.floor((georaster.ymax - y) / georaster.pixelHeight));
  if(row < 0 || col < 0) return null;
  var value = georaster.values[0][row][col];
  var hasNoData = georaster.noDataValue !== null && typeof georaster.noDataValue !== 'undefined';
  if(hasNoData && value === georaster.noDataValue) return null;
  return { value: value, row: row, col: col, projCode: projCode, proj4fn: proj4fn };
}

// Builds a WGS84 polygon for the clicked pixel's footprint so it can reuse the standard highlight overlay.
function buildRasterCellFeature(georaster, row, col, projCode, proj4fn){
  var x0 = georaster.xmin + col * georaster.pixelWidth;
  var x1 = x0 + georaster.pixelWidth;
  var y1 = georaster.ymax - row * georaster.pixelHeight;
  var y0 = y1 - georaster.pixelHeight;
  var corners = [[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]];
  var isWgs84 = Number(georaster.projection) === 4326 || typeof proj4fn !== 'function';
  var ring = corners.map(function(c){ return isWgs84 ? c : proj4fn(projCode, 'EPSG:4326', c); });
  return { type:'Feature', properties:{}, geometry:{ type:'Polygon', coordinates:[ring] } };
}

function buildRasterPixelHTML(valueLabel, value){
  // valueLabel is a legend title from the legends file: text, never markup.
  return '<table class="feature-properties-table"><tr><th>' + escHtml(valueLabel) + '</th><td>' + escHtml(value) + '</td></tr></table>';
}

// Called from the map's global click handler before it resets the info box/highlight.
// Returns true if the click landed on an active raster layer's pixel, in which case the
// caller should skip its own reset logic (mirrors how vector feature clicks stop propagation).
function handleRasterClickIfAny(e){
  var registry = AthensGIS.rasterLayers || {};
  var keys = Object.keys(registry);
  for(var i=0;i<keys.length;i++){
    var entry = registry[keys[i]];
    if(!entry || !entry.layer || !entry.georaster) continue;
    var pixel = getRasterPixelInfo(entry, e.latlng);
    if(!pixel) continue;
    resetFeatureHighlight();
    AthensGIS.selectedFeature = null;
    if(!_infoBox) _infoBox = document.getElementById('infoBox');
    if(!_infoContent) _infoContent = document.getElementById('infoContent');
    if(_infoContent) _infoContent.innerHTML = buildRasterPixelHTML(entry.valueLabel, pixel.value);
    if(_infoBox) _infoBox.style.display = 'block';
    var cellFeature = buildRasterCellFeature(entry.georaster, pixel.row, pixel.col, pixel.projCode, pixel.proj4fn);
    var classStyle = entry.legendConfig ? getLegendClassForValue(entry.legendConfig, pixel.value) : null;
    var color = (classStyle && classStyle.color) || DEFAULT_LAYER_BORDER_COLOR;
    applyHighlightOverlay(getMap(), cellFeature, { color: color, weight: 2, fillColor: color, opacity: 1, fillOpacity: 0.35 });
    return true;
  }
  return false;
}
// ── End raster layer support ───────────────────────────────────────────────────

// ── Point clustering ─────────────────────────────────────────────────────────────
// Grid-based clustering, applied as a plain pre-processing step on the point-feature
// bucket right before it's rendered (see createLayerFromGeoJSON below) - a cluster
// bubble is just another Point feature (flagged via properties.__cluster) flowing
// through the exact same L.geoJSON/pointToLayer/onEachFeature pipeline as any real
// point, so it needs no special handling from panes, draw-order, opacity, or the
// viewport-refresh machinery; those already treat the whole point bucket uniformly.
// Deliberately not Leaflet.markercluster: that plugin manages its own pane/DOM layer
// outside this app's shared per-tier canvas panes, which JS/draw-order.js's
// bringToFront()-based reordering and JS/utils.js's opacity refresh both depend on.
var CLUSTER_MIN_FEATURES = 60;   // below this, clustering isn't worth the visual indirection
var CLUSTER_CELL_PX = 70;        // grid cell size in screen pixels at the render zoom
var CLUSTER_MAX_SCALE_DENOM = 30000; // stop clustering at scales larger than 1:30000 - points read fine unclustered by then

// Same scale-denominator formula used elsewhere in this file (geojsonOptions' Terrain/
// Relief styling, shouldShowReliefLabels) and in JS/map-init.js's scale-ratio label -
// not extracted into a shared helper, just following the existing convention of
// recomputing it inline wherever it's needed.
function getMapScaleDenominator(map, zoom){
  var center = map.getCenter();
  var latRad = (center.lat || 0) * Math.PI / 180;
  var metersPerPixel = 156543.03392 * Math.cos(latRad) / Math.pow(2, zoom);
  return metersPerPixel * 96 * 39.3700787; // dpi * inches-per-meter
}

function clusterPointFeatures(features){
  // JS/export.js sets this while a map export is rendered, so the exported map shows every point.
  if(AthensGIS.clusteringDisabled) return features;
  if(!features || features.length < CLUSTER_MIN_FEATURES) return features;
  var map = getMap();
  if(!map) return features;
  var zoom = map.getZoom();
  if(!Number.isFinite(zoom)) return features;
  var scaleDenominator = getMapScaleDenominator(map, zoom);
  // A smaller denominator (e.g. 1:10000) is a LARGER scale (more zoomed in) than a
  // bigger one (e.g. 1:100000) - clustering should stop once the scale is larger
  // than 1:30000, i.e. once the denominator drops below 30000.
  if(scaleDenominator < CLUSTER_MAX_SCALE_DENOM) return features;

  var cells = Object.create(null);
  var order = [];
  var passthrough = []; // MultiPoint / malformed geometry - not grid-bucketed, rendered as-is
  features.forEach(function(f){
    // Only plain Point features are grid-bucketed by [lng,lat]; anything else
    // passes through unclustered.
    if(!f || !f.geometry || f.geometry.type !== 'Point'){ if(f) passthrough.push(f); return; }
    var coords = f.geometry.coordinates;
    var lng = coords && coords[0], lat = coords && coords[1];
    if(!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    var px;
    try{ px = map.project(L.latLng(lat, lng), zoom); }catch(e){ return; }
    var key = Math.floor(px.x / CLUSTER_CELL_PX) + ':' + Math.floor(px.y / CLUSTER_CELL_PX);
    var cell = cells[key];
    if(!cell){
      cell = cells[key] = { count:0, sumLng:0, sumLat:0, minLng:Infinity, minLat:Infinity, maxLng:-Infinity, maxLat:-Infinity, feature:f, sources:Object.create(null) };
      order.push(key);
    }
    cell.count++;
    cell.sumLng += lng; cell.sumLat += lat;
    if(lng < cell.minLng) cell.minLng = lng;
    if(lng > cell.maxLng) cell.maxLng = lng;
    if(lat < cell.minLat) cell.minLat = lat;
    if(lat > cell.maxLat) cell.maxLat = lat;
    // Which dataset(s) this cell's points came from - see
    // AthensGIS._pointLayerRegistry below, which stamps this on every raw feature
    // before pooling several layers' points together. A cell fed by more than one
    // source layer becomes a shared/merged bubble instead of a per-layer one.
    cell.sources[(f.properties && f.properties.__sourceLayer) || ''] = true;
  });

  var out = passthrough;
  order.forEach(function(key){
    var cell = cells[key];
    if(cell.count === 1){ out.push(cell.feature); return; }
    out.push({
      type: 'Feature',
      properties: {
        __cluster: true,
        __clusterCount: cell.count,
        __clusterBBox: [cell.minLng, cell.minLat, cell.maxLng, cell.maxLat],
        __clusterSources: Object.keys(cell.sources)
      },
      geometry: { type: 'Point', coordinates: [cell.sumLng / cell.count, cell.sumLat / cell.count] }
    });
  });
  return out;
}

function zoomToClusterBBox(feature){
  var bb = feature && feature.properties && feature.properties.__clusterBBox;
  if(!bb) return;
  var map = getMap(); if(!map) return;
  try{ map.fitBounds(L.latLngBounds([[bb[1],bb[0]],[bb[3],bb[2]]]).pad(0.3), { maxZoom: 18 }); }catch(err){}
}

// ── Cross-layer point clustering ────────────────────────────────────────────────
// Point features from every currently-active point-producing layer are pooled and
// clustered TOGETHER (see recomputeSharedPointClusters), so two layers with points
// landing in the same screen cell merge into one bubble instead of each drawing its
// own overlapping one. A layer registers itself here (see createLayerFromGeoJSON)
// with its current raw (unclustered) point features plus an `apply` callback that
// pushes a rendered feature list into its own point sub-layer - individual points
// and any bubble made of just that layer's own points keep rendering there, with
// their normal per-layer color/legend/click behavior untouched. Bubbles made of
// more than one layer's points render once, generically, in the shared overlay
// layer below instead.
AthensGIS._pointLayerRegistry = AthensGIS._pointLayerRegistry || {};
var _sharedClusterLayer = null;

function ensureSharedClusterLayer(){
  if(_sharedClusterLayer) return _sharedClusterLayer;
  var map = getMap(); if(!map) return null;
  try{ if(!map.getPane('vector-top')){ map.createPane('vector-top'); map.getPane('vector-top').style.zIndex = 650; } }catch(e){}
  _sharedClusterLayer = L.layerGroup([], { pane:'vector-top' }).addTo(map);
  return _sharedClusterLayer;
}

function recomputeSharedPointClusters(){
  var registry = AthensGIS._pointLayerRegistry;
  var names = Object.keys(registry);
  var pooled = [];
  names.forEach(function(name){
    var entry = registry[name];
    if(entry && entry.rawFeatures && entry.rawFeatures.length) pooled = pooled.concat(entry.rawFeatures);
  });
  var clustered = clusterPointFeatures(pooled);
  var perLayerOut = Object.create(null);
  names.forEach(function(n){ perLayerOut[n] = []; });
  var mergedBubbles = [];
  clustered.forEach(function(f){
    if(!f || !f.properties) return;
    if(f.properties.__cluster){
      var sources = f.properties.__clusterSources || [];
      if(sources.length > 1){ mergedBubbles.push(f); return; }
      var only = sources[0];
      if(perLayerOut[only]) perLayerOut[only].push(f);
      return;
    }
    var src = f.properties.__sourceLayer;
    if(perLayerOut[src]) perLayerOut[src].push(f);
  });
  names.forEach(function(name){
    var entry = registry[name];
    if(entry && typeof entry.apply === 'function') entry.apply(perLayerOut[name]);
  });

  var shared = ensureSharedClusterLayer();
  if(shared){
    shared.clearLayers();
    if(mergedBubbles.length){
      shared.addLayer(L.geoJSON({ type:'FeatureCollection', features: mergedBubbles }, {
        pointToLayer: function(feature, latlng){ return makeClusterMarker(feature, latlng); },
        onEachFeature: function(feature, layer){
          layer.on('click', function(e){ L.DomEvent.stopPropagation(e); zoomToClusterBBox(feature); });
        }
      }));
    }
  }
}
// ── End cross-layer point clustering ────────────────────────────────────────────

function makeClusterMarker(feature, latlng){
  var count = feature.properties.__clusterCount || 0;
  var size = count < 10 ? 30 : (count < 100 ? 38 : 46);
  var fontSize = size <= 30 ? 12 : (size <= 38 ? 13 : 14);
  var html = '<div style="' +
    'width:' + size + 'px;height:' + size + 'px;line-height:' + size + 'px;' +
    'border-radius:50%;text-align:center;font-weight:600;font-size:' + fontSize + 'px;' +
    'color:#fff;background:rgba(55, 65, 81, 0.88);border:2px solid rgba(255,255,255,0.9);' +
    'box-shadow:0 2px 6px rgba(0,0,0,0.35);">' + count + '</div>';
  var icon = L.divIcon({ className: 'point-cluster-icon', html: html, iconSize: [size, size] });
  return L.marker(latlng, { icon: icon, pane: 'vector-top', interactive: true });
}
// ── End point clustering ────────────────────────────────────────────────────────

function geojsonOptions(layerName, legendConfig){
  return {
    style: function(feature){
      var baseWeight =1;
      var fillOpacity = (AthensGIS.layerOpacities && AthensGIS.layerOpacities[layerName] !== undefined) ? AthensGIS.layerOpacities[layerName] : 1;
      // The opacity slider only fades the fill; polygon/point outlines stay fully opaque.
      // Lines have no fill, so for them the slider drives the stroke itself (otherwise
      // it would do nothing on a line layer).
      var kind = feature && feature.geometry && feature.geometry.type;
      var strokeOpacity = (kind === 'LineString' || kind === 'MultiLineString') ? fillOpacity : 1;
      var layerColors = (!legendConfig) ? getLayerColorState(layerName) : null;
      // Special styling for Terrain: scale-aware contour visibility
      if(layerName==='Terrain'){
        try{
          var geomType = feature && feature.geometry && feature.geometry.type;
          var contourRaw = feature && feature.properties && (feature.properties.Contour || feature.properties.contour || feature.properties.CONTOUR);
          var contourVal = (typeof contourRaw !== 'undefined' && contourRaw !== null && contourRaw !== '') ? Number(contourRaw) : NaN;
          var terrainLegend = legendConfig || ((window.legendConfigs||{}).Terrain || null);
          if((typeof contourRaw === 'undefined' || contourRaw === null || contourRaw === '') && terrainLegend && terrainLegend.field && feature && feature.properties){
            contourRaw = feature.properties[terrainLegend.field];
          }
          var contourStyle = getLegendClassForValue(terrainLegend, contourRaw);
          var contourColor = contourStyle && contourStyle.color ? contourStyle.color : null;
          var heavyContours = [200,400,600,800,1000,1200,1400,1600];

          // approximate current map scale denominator
          var mapObj = getMap();
          var isLargeScale = true; // denominator < 100000
          if(mapObj){
            try{
              var center = mapObj.getCenter(); var zoom = mapObj.getZoom();
              var latRad = (center.lat || 0) * Math.PI / 180;
              var metersPerPixel = 156543.03392 * Math.cos(latRad) / Math.pow(2, zoom);
              var dpi = 96; var inchesPerMeter = 39.3700787;
              var scaleDenominator = metersPerPixel * dpi * inchesPerMeter;
              isLargeScale = (scaleDenominator > 130000);
            }catch(e){ isLargeScale = true; }
          }

          // Line geometries: enforce heavy-only visibility at large scales
          if(geomType === 'LineString' || geomType === 'MultiLineString'){
            var isHeavy = heavyContours.indexOf(contourVal) !== -1;
            if(isLargeScale){
              // At scales larger than 1:100000 (denominator < 100000): show only heavy contours
              if(isHeavy){
                var heavyStyle = { weight: baseWeight, opacity: fillOpacity, fillOpacity: fillOpacity };
                if(contourColor){ heavyStyle.color = contourColor; }
                return heavyStyle;
              }
              var hiddenStyle = { weight: baseWeight, opacity: 0, fillOpacity: 0 };
              if(contourColor){ hiddenStyle.color = contourColor; }
              return hiddenStyle;
            } else {
              // At smaller scales (denominator >= 100000): show all contours, heavy ones emphasised
              if(isHeavy){
                var emphStyle = { weight: baseWeight * 2, opacity: fillOpacity, fillOpacity: fillOpacity };
                if(contourColor){ emphStyle.color = contourColor; }
                return emphStyle;
              }
              var normalStyle = { weight: baseWeight, opacity: fillOpacity, fillOpacity: fillOpacity };
              if(contourColor){ normalStyle.color = contourColor; }
              return normalStyle;
            }
          }

          // Non-line geometries (polygons, points): render normally
          var terrainStyle = { weight: baseWeight, opacity: strokeOpacity, fillOpacity: fillOpacity };
          if(contourColor){ terrainStyle.color = contourColor; terrainStyle.fillColor = contourColor; }
          return terrainStyle;
        }catch(e){
          return { weight: baseWeight, opacity: strokeOpacity, fillOpacity: fillOpacity };
        }
      }
      if(legendConfig && feature.properties && legendConfig.field in feature.properties){
        var cv = feature.properties[legendConfig.field];
        var cs = getLegendClassForValue(legendConfig, cv);
        if(cs) return { color: cs.color, weight: baseWeight, fillColor: cs.color, opacity: strokeOpacity, fillOpacity: fillOpacity };
      }
      return {
        color: (layerColors && layerColors.border) || DEFAULT_LAYER_BORDER_COLOR,
        weight: baseWeight,
        fillColor: (layerColors && layerColors.fill) || DEFAULT_LAYER_FILL_COLOR,
        opacity: strokeOpacity,
        fillOpacity: fillOpacity
      };
    },
    pointToLayer: function(feature, latlng){
      if(feature.properties && feature.properties.__cluster){
        return makeClusterMarker(feature, latlng);
      }
      var radius = 4;
      var layerColors = (!legendConfig) ? getLayerColorState(layerName) : null;
      var fillColor = (layerColors && layerColors.fill) || DEFAULT_LAYER_FILL_COLOR;
      var color = (layerColors && layerColors.border) || DEFAULT_LAYER_BORDER_COLOR;
      if(legendConfig && feature.properties && legendConfig.field in feature.properties){
        var cvp = feature.properties[legendConfig.field];
        var csp = getLegendClassForValue(legendConfig, cvp);
        if(csp){
          if(Number.isFinite(csp.radius)) radius = csp.radius;
          if(csp.color){ fillColor = csp.color; color = csp.color; }
        }
      }
      var lyrOpacity = (AthensGIS.layerOpacities && AthensGIS.layerOpacities[layerName] !== undefined) ? AthensGIS.layerOpacities[layerName] : 1;
      return L.circleMarker(latlng,{ radius: radius, fillColor: fillColor, color: color, weight:1, opacity:1, fillOpacity:lyrOpacity });
    },
    onEachFeature: function(feature, layer){
      if(!_infoBox) _infoBox = document.getElementById('infoBox');
      if(!_infoContent) _infoContent = document.getElementById('infoContent');
      var infoParent = _infoBox;
      var infoContent = _infoContent;
      var isCluster = !!(feature.properties && feature.properties.__cluster);
      layer.on('click', function(e){
        L.DomEvent.stopPropagation(e);
        // A cluster bubble isn't a real feature (see clusterPointFeatures()) - it
        // has no properties table or highlight state of its own, just zoom in on
        // the area it summarizes, same as clicking a cluster on any other map.
        if(isCluster){
          zoomToClusterBBox(feature);
          return;
        }
        resetFeatureHighlight();
        AthensGIS.selectedFeature = e.target;
        var lc = (window.legendConfigs||{})[layerName];
        if(!lc && layerName==='Terrain') lc = (window.legendConfigs||{}).Terrain;
        var lyrHighlightOpacity = (AthensGIS.layerOpacities && AthensGIS.layerOpacities[layerName] !== undefined) ? AthensGIS.layerOpacities[layerName] : 1;
        var hlKind = feature.geometry && feature.geometry.type;
        var highlight = { weight: 2, opacity: (hlKind === 'LineString' || hlKind === 'MultiLineString') ? lyrHighlightOpacity : 1, fillOpacity: lyrHighlightOpacity };
        if(lc && feature.properties){
          var cv2 = (lc.field && lc.field in feature.properties) ? feature.properties[lc.field] : undefined;
          if((typeof cv2 === 'undefined' || cv2 === null || cv2 === '') && layerName==='Terrain'){
            cv2 = feature.properties.Contour || feature.properties.contour || feature.properties.CONTOUR;
          }
          var cs2 = getLegendClassForValue(lc, cv2);
          if(cs2){
            highlight.color = cs2.color;
            highlight.fillColor = cs2.color;
          } else {
            var fallbackLegendColors = getLayerColorState(layerName);
            highlight.color = fallbackLegendColors.border;
            highlight.fillColor = fallbackLegendColors.fill;
          }
        } else {
          var fallbackColors = getLayerColorState(layerName);
          highlight.color = fallbackColors.border;
          highlight.fillColor = fallbackColors.fill;
        }
        // If this feature was split into multiple fragments by tile clipping, treat
        // every fragment sharing its id as one feature - see findSiblingFragments().
        var siblings = findSiblingFragments(layerName, feature);
        if(siblings){
          siblings.forEach(function(sl){
            try{ sl.setStyle(highlight); }catch(err){}
            try{ sl.bringToFront(); }catch(err){}
          });
        } else {
          e.target.setStyle(highlight);
          e.target.bringToFront();
        }
        if(layerName !== 'Terrain' && e.target.feature){
          if(e.target.options && Number.isFinite(e.target.options.radius)) highlight.radius = e.target.options.radius;
          var highlightInput = siblings
            ? { type:'FeatureCollection', features: siblings.map(function(sl){ return sl.feature; }) }
            : e.target.feature;
          applyHighlightOverlay(getMap(), highlightInput, highlight);
        }
        // Built here, on click, rather than once per feature in onEachFeature: that ran
        // for every feature on every load and every pan/zoom re-render, and left one
        // HTML string per feature alive in this closure for as long as it was on the map.
        var html = (layerName !== 'Terrain') ? buildPropertyTable(feature, layerDataKeyByName(layerName)) : null;
        if(html && infoContent){
          infoContent.innerHTML = html;
          if(infoParent) infoParent.style.display = 'block';
        }
      });
    }
  };
}
// 5. Render Layer Control UI
// Helper: create map panes for vector ordering and build a layer (or layerGroup) that
// places polygon geometries in a lower pane and point/line geometries in a higher pane.
function createLayerFromGeoJSON(data, layerName, legendConfig){
  var map = getMap();
  if(!map) return null;
  function hasValidCoordinates(type, coordinates){
    function isPosition(pos){
      if(!Array.isArray(pos) || pos.length < 2) return false;
      var lon = Number(pos[0]);
      var lat = Number(pos[1]);
      return Number.isFinite(lon) && Number.isFinite(lat) && lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;
    }
    if(!type) return false;
    if(type === 'Point') return isPosition(coordinates);
    if(type === 'MultiPoint' || type === 'LineString'){
      return Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every(isPosition);
    }
    if(type === 'MultiLineString' || type === 'Polygon'){
      return Array.isArray(coordinates) && coordinates.length > 0 &&
        coordinates.every(function(segment){
          return Array.isArray(segment) && segment.length > 0 && segment.every(isPosition);
        });
    }
    if(type === 'MultiPolygon'){
      return Array.isArray(coordinates) && coordinates.length > 0 &&
        coordinates.every(function(polygon){
          return Array.isArray(polygon) && polygon.length > 0 &&
            polygon.every(function(ring){
              return Array.isArray(ring) && ring.length > 0 && ring.every(isPosition);
            });
        });
    }
    return false;
  }
  // Ensure panes exist. Three tiers give the default draw order requested for
  // JS/draw-order.js: polygons always render behind lines, which always render
  // behind points, regardless of which layer/dataset they belong to or which
  // order layers were opened in. This is a hard rule enforced by pane z-index -
  // the draw-order popup can only reorder layers that share the same tier (e.g.
  // two point datasets that overlap), never a polygon above a point.
  try{
    if(!map.getPane('vector-bottom')){ map.createPane('vector-bottom'); map.getPane('vector-bottom').style.zIndex = 450; }
    if(!map.getPane('vector-line')){ map.createPane('vector-line'); map.getPane('vector-line').style.zIndex = 550; }
    if(!map.getPane('vector-top')){ map.createPane('vector-top'); map.getPane('vector-top').style.zIndex = 650; }
  }catch(e){}

  // Factories (not just one-shot construction) so updateViewportData() below can
  // lazily create a sub-layer that didn't exist yet - e.g. a pure-point dataset
  // opened while the map view has zero of its features never gets a pointLayer at
  // construction time, and without a way to create one later, panning/flying to
  // the data afterward would still show nothing (clearLayers()/addData() on a
  // layer that was never created is a no-op).
  function makeSubLayer(featureCollection, pane){
    var baseOpts = geojsonOptions(layerName, legendConfig);
    var opts = Object.assign({}, baseOpts);
    var baseOnEach = baseOpts.onEachFeature;
    opts.onEachFeature = function(feature, layer){
      try{ if(layer && layer.options) layer.options.pane = pane; }catch(e){}
      if(typeof baseOnEach === 'function') baseOnEach(feature, layer);
    };
    opts.pane = pane;
    return L.geoJSON(featureCollection, opts);
  }
  function makePolyLayer(featureCollection){ return makeSubLayer(featureCollection, 'vector-bottom'); }
  function makeLineLayer(featureCollection){ return makeSubLayer(featureCollection, 'vector-line'); }
  function makePointLayer(featureCollection){ return makeSubLayer(featureCollection, 'vector-top'); }

  // Terrain only: repeated contour-value labels placed every 15 km along each
  // contour line. Rebuilt on every viewport change (see updateViewportData below)
  // because the tiled data is re-fetched per viewport - so it can only ever label
  // the contours currently loaded. Returns an L.layerGroup, or null when there's
  // nothing to label.
  function buildContourLabelLayer(lineFeats){
    if(layerName!=='Terrain' || typeof turf === 'undefined') return null;
    var lg = L.layerGroup();
    (lineFeats||[]).forEach(function(f){
      if(!f || !f.geometry) return;
      var contour = (f.properties && (f.properties.Contour || f.properties.contour || f.properties.CONTOUR)) || '';
      var lengthKm = 0;
      try{ lengthKm = turf.length(f, {units:'kilometers'}) || 0; }catch(e){ lengthKm = 0; }
      if(lengthKm<=0) return;
      for(var d=0; d<=lengthKm; d+=15){
        try{
          var pt = turf.along(f, d, {units:'kilometers'});
          if(pt && pt.geometry && pt.geometry.coordinates){
            var c = pt.geometry.coordinates;
            var html = '<div style="font-size:10px; color:white; background:rgba(55, 65, 81, 0.75); padding:2px 4px; border-radius:6px; border:none; z-index:9999; letter-spacing:0.5px; font-weight:500; display:inline-block;">'+String(contour)+'</div>';
            var ic = L.divIcon({className:'relief-label', html:html});
            lg.addLayer(L.marker([c[1], c[0]], {icon:ic, pane:'vector-top', interactive:false}));
          }
        }catch(e){}
      }
    });
    return lg.getLayers().length ? lg : null;
  }

  // Contour labels are only legible zoomed in close (~1:35000 or larger).
  function shouldShowContourLabels(){
    try{
      var mapCenter = map.getCenter(); var zoom = map.getZoom();
      var latRad = (mapCenter.lat || 0) * Math.PI / 180;
      var metersPerPixel = 156543.03392 * Math.cos(latRad) / Math.pow(2, zoom);
      var scaleDenominator = metersPerPixel * 96 * 39.3700787;
      return scaleDenominator < 35000;
    }catch(e){ return false; }
  }

  var features = (data && data.features) ? data.features.filter(function(f){
    return f && f.geometry && hasValidCoordinates(f.geometry.type, f.geometry.coordinates);
  }) : [];
  var polyFeatures = { type: 'FeatureCollection', features: features.filter(function(f){ return f && f.geometry && (f.geometry.type==='Polygon' || f.geometry.type==='MultiPolygon'); }) };
  var lineFeatures = { type: 'FeatureCollection', features: features.filter(function(f){ return f && f.geometry && (f.geometry.type==='LineString' || f.geometry.type==='MultiLineString'); }) };
  // Point features are pooled with every other active point layer and clustered
  // together instead of on their own - see AthensGIS._pointLayerRegistry /
  // recomputeSharedPointClusters below. __sourceLayer is how a pooled feature finds
  // its way back to this dataset's own sub-layer/style/legend after that shared pass.
  var rawPointFeatures = features.filter(function(f){ return f && f.geometry && (f.geometry.type==='Point' || f.geometry.type==='MultiPoint'); });
  rawPointFeatures.forEach(function(f){ if(f.properties) f.properties.__sourceLayer = layerName; });

  var layers = [];
  var polyLayer = null, lineLayer = null, pointLayer = null;
  if(polyFeatures.features.length){
    polyLayer = makePolyLayer(polyFeatures);
    layers.push(polyLayer);
  }
  if(lineFeatures.features.length){
    lineLayer = makeLineLayer(lineFeatures);
    layers.push(lineLayer);
  }
  var _preparedLabelLayer = buildContourLabelLayer(lineFeatures.features);
  // pointLayer is created lazily by applyPointRender() below, once the shared
  // cluster recompute knows what (if anything) this layer should render itself.

  var group = null;
  if(layers.length===1){
    group = layers[0];
    group.addTo(map);
  } else if(layers.length){
    group = L.layerGroup(layers).addTo(map);
  } else {
    // Pure point dataset (or empty) - still needs a group to hang the lazily-created
    // point sub-layer off of.
    group = L.layerGroup([]).addTo(map);
  }
  // Attach convenience references regardless of how the group was assembled, so
  // setLayerOpacity() (JS/utils.js), JS/draw-order.js, and updateViewportData()
  // below can always find (or lazily create) the poly/line/point sub-layers off
  // the group itself.
  group._polyLayer = polyLayer;
  group._lineLayer = lineLayer;
  group._vecLayer = pointLayer;

  // Terrain contour labels: attach the (possibly null) label layer and wire a
  // scale-gated visibility toggle. updateViewportData() rebuilds group._labelLayer
  // as the tiled data changes, then calls group._updateContourLabelVisibility().
  if(layerName==='Terrain'){
    group._labelLayer = _preparedLabelLayer || null;
    var updateLabelVisibility = function(){
      try{
        var ll = group._labelLayer;
        if(ll && shouldShowContourLabels()){
          if(!group.hasLayer(ll)) group.addLayer(ll);
        } else if(ll && group.hasLayer(ll)){
          group.removeLayer(ll);
        }
      }catch(e){}
    };
    updateLabelVisibility();
    map.on('zoomend moveend', updateLabelVisibility);
    group._updateContourLabelVisibility = updateLabelVisibility;
    group._detachContourLabels = function(){
      try{ map.off('zoomend moveend', updateLabelVisibility); }catch(e){}
      try{ if(group._labelLayer && group.hasLayer(group._labelLayer)) group.removeLayer(group._labelLayer); }catch(e){}
    };
  }

  // Capture native resetStyle references before overwriting (prevents infinite recursion when group===one of the sub-layers)
  var _polyReset  = (polyLayer  && typeof polyLayer.resetStyle  === 'function') ? polyLayer.resetStyle.bind(polyLayer)   : null;
  var _lineReset  = (lineLayer  && typeof lineLayer.resetStyle  === 'function') ? lineLayer.resetStyle.bind(lineLayer)   : null;
  var _pointReset = (pointLayer && typeof pointLayer.resetStyle === 'function') ? pointLayer.resetStyle.bind(pointLayer) : null;
  group.resetStyle = function(feature){
    if(_polyReset)  try{ _polyReset(feature);  }catch(_){}
    if(_lineReset)  try{ _lineReset(feature);  }catch(_){}
    if(_pointReset) try{ _pointReset(feature); }catch(_){}
  };

  // Pushes this layer's slice of the shared cluster recompute (its own individual
  // points, plus any bubble made purely of its own points) into its point
  // sub-layer, creating that sub-layer lazily the first time it actually has
  // something to draw - same lazy-create pattern updateViewportData below uses for
  // its poly/line sub-layers.
  function applyPointRender(feats){
    if(pointLayer){
      try{ pointLayer.clearLayers(); if(feats && feats.length) pointLayer.addData({type:'FeatureCollection',features:feats}); }catch(_){}
    } else if(feats && feats.length){
      try{
        pointLayer = makePointLayer({type:'FeatureCollection',features:feats});
        group.addLayer(pointLayer);
        group._vecLayer = pointLayer;
        _pointReset = pointLayer.resetStyle.bind(pointLayer);
      }catch(_){}
    }
  }
  AthensGIS._pointLayerRegistry[layerName] = { rawFeatures: rawPointFeatures, apply: applyPointRender };
  // Recompute now (synchronously) so this layer's own point sub-layer is already in
  // place by the time createLayerFromGeoJSON returns - and so any OTHER already-
  // active point layer whose bubbles now merge with this one's points gets redrawn
  // immediately too, not just on the next pan/zoom.
  recomputeSharedPointClusters();

  group.updateViewportData = function(filteredData){
    var fts = filteredData && filteredData.features || [];
    var pFts = fts.filter(function(f){ return f&&f.geometry&&(f.geometry.type==='Polygon'||f.geometry.type==='MultiPolygon'); });
    var lFts = fts.filter(function(f){ return f&&f.geometry&&(f.geometry.type==='LineString'||f.geometry.type==='MultiLineString'); });
    var vFts = fts.filter(function(f){ return f&&f.geometry&&(f.geometry.type==='Point'||f.geometry.type==='MultiPoint'); });
    vFts.forEach(function(f){ if(f.properties) f.properties.__sourceLayer = layerName; });
    if(polyLayer){
      try{ polyLayer.clearLayers(); if(pFts.length) polyLayer.addData({type:'FeatureCollection',features:pFts}); }catch(_){}
    } else if(pFts.length){
      // No polygon sub-layer existed yet (none were in view at construction time) - create
      // one now so panning/flying into the data afterward actually renders it.
      try{
        polyLayer = makePolyLayer({type:'FeatureCollection',features:pFts});
        group.addLayer(polyLayer);
        group._polyLayer = polyLayer;
        _polyReset = polyLayer.resetStyle.bind(polyLayer);
      }catch(_){}
    }
    if(lineLayer){
      try{ lineLayer.clearLayers(); if(lFts.length) lineLayer.addData({type:'FeatureCollection',features:lFts}); }catch(_){}
    } else if(lFts.length){
      try{
        lineLayer = makeLineLayer({type:'FeatureCollection',features:lFts});
        group.addLayer(lineLayer);
        group._lineLayer = lineLayer;
        _lineReset = lineLayer.resetStyle.bind(lineLayer);
      }catch(_){}
    }
    // Re-cluster across every active point layer, not just this one's fresh data -
    // see AthensGIS._pointLayerRegistry / recomputeSharedPointClusters above. This
    // both re-renders this layer's own point sub-layer (via applyPointRender) and
    // refreshes every other active point layer's bubbles, since panning/zooming can
    // change which cells merge across layers even when only this one's data changed.
    if(AthensGIS._pointLayerRegistry[layerName]) AthensGIS._pointLayerRegistry[layerName].rawFeatures = vFts;
    recomputeSharedPointClusters();
    // Terrain: rebuild contour labels for the features now in view.
    if(layerName==='Terrain'){
      try{
        if(group._labelLayer && group.hasLayer(group._labelLayer)) group.removeLayer(group._labelLayer);
        group._labelLayer = buildContourLabelLayer(lFts);
        if(typeof group._updateContourLabelVisibility === 'function') group._updateContourLabelVisibility();
      }catch(_){}
    }
    if(typeof AthensGIS.applyDrawOrder === 'function'){ try{ AthensGIS.applyDrawOrder(); }catch(_){} }
  };

  return group;
}
function startLoadingSpinner(label){
  var el = document.createElement('span');
  el.className = 'layer-loading-spinner';
  label.appendChild(el);
  var timer = setTimeout(function(){ el.classList.add('visible'); }, 1000);
  return function stopSpinner(){
    clearTimeout(timer);
    if(el.parentNode) el.parentNode.removeChild(el);
  };
}

// Terrain and Shaded Relief are drawn outside layerCategories, so the dashboard's switches
// (inactiveLayers in data/site-state.json) reach them through these two keys.
var COMMON_TERRAIN_KEY = 'Environment/Relief0.pmtiles';
var COMMON_SHADED_RELIEF_KEY = 'Environment/shadedrelief.pmtiles';
function isCommonLayerInactive(key){
  var inactive = AthensGIS._inactiveLayerSet || {};
  return Object.prototype.hasOwnProperty.call(inactive, key);
}

function countTotalLayers(){
  var count = 0;
  Object.keys(layerCategories).forEach(function(cat){
    var catData = layerCategories[cat];
    Object.keys(catData).forEach(function(key){
      var val = catData[key];
      if(Array.isArray(val)) count += val.length;
    });
  });
  // + the common layers (Terrain, Shaded Relief) that are switched on
  return count + (isCommonLayerInactive(COMMON_TERRAIN_KEY) ? 0 : 1) + (isCommonLayerInactive(COMMON_SHADED_RELIEF_KEY) ? 0 : 1);
}

function renderLayerControl(){
  if(!getMap()) return setTimeout(renderLayerControl,50);
  var controlDiv = document.getElementById('layerControl'); if(!controlDiv) return;

  if(!controlDiv.querySelector('#collapseAllBtn')){
    var wrap=document.createElement('div'); wrap.id='layerControlContainer'; wrap.style.display='flex'; wrap.style.flexDirection='column'; wrap.style.alignItems='center'; wrap.style.gap='6px';
    var title = document.createElement('div'); title.style.fontSize = '14px'; title.style.fontWeight = '500'; title.style.margin = '2px 0 0 0'; title.style.padding = '6px 10px'; title.style.background = 'rgba(55, 65, 81, 0.85)'; title.style.color = 'white'; title.style.borderRadius = '10px'; title.style.letterSpacing = '2px'; title.style.width='93%'; title.style.display='flex'; title.style.alignItems='center'; title.style.justifyContent='center'; title.style.position='relative';
    var titleText = document.createElement('span'); titleText.textContent = 'LAYERS';
    titleText.setAttribute('role','heading'); titleText.setAttribute('aria-level','2'); // same level as the other panel titles
    var countBadge = document.createElement('span'); countBadge.textContent = countTotalLayers(); countBadge.style.position='absolute'; countBadge.style.right='7px'; countBadge.style.fontSize='12px'; countBadge.style.fontWeight='500'; countBadge.style.letterSpacing='0'; countBadge.style.background='rgba(201,154,46,0.28)'; countBadge.style.border='1.5px solid #c99a2e'; countBadge.style.color='#f6f7f5'; countBadge.style.fontWeight='600'; /* Attic Ochre outline over a see-through ochre fill on the slate title bar; paper text (DESIGN.md) */ countBadge.style.borderRadius='6px'; countBadge.style.padding='1px 10px';
    title.appendChild(titleText); title.appendChild(countBadge);

    // Shared look for the panel's action buttons (colors/hover live in style.css
    // under .layer-panel-btn / .is-active); this only wires up the shared layout.
    function createLayerPanelButton(id, text){
      var btn=document.createElement('button'); btn.type='button'; btn.id=id; btn.className='layer-panel-btn'; btn.textContent=text;
      btn.style.width='93%'; btn.style.padding='3px 4px'; btn.style.marginBottom='6px'; btn.style.borderRadius='12px'; btn.style.fontSize='11px'; btn.style.fontWeight='500'; btn.style.letterSpacing='1px'; btn.style.cursor='pointer';
      return btn;
    }

    var collapseAllBtn = createLayerPanelButton('collapseAllBtn', 'COLLAPSE ALL');
    collapseAllBtn.style.marginBottom='0'; // spacing to the button below comes from wrap's own flex gap
    function updateCollapseAllButtonState(){
      var anyOpen = !!controlDiv.querySelector('.category-header.open, .subcategory-header.open');
      collapseAllBtn.classList.toggle('is-active', anyOpen);
      collapseAllBtn.setAttribute('aria-disabled', String(!anyOpen)); // nothing open: nothing to collapse
    }
    collapseAllBtn.addEventListener('click', function(){
      // Re-use each header's own click handler (which toggles + animates it closed)
      controlDiv.querySelectorAll('.category-header.open').forEach(function(h){ h.click(); });
      controlDiv.querySelectorAll('.subcategory-header.open').forEach(function(h){ h.click(); });
      updateCollapseAllButtonState();
    });
    // Any category/subcategory header click (expand or collapse, including the
    // programmatic ones dataset-search.js uses to reveal a row) can change whether
    // anything is open, so re-check the button's active state after every one.
    controlDiv.addEventListener('click', function(e){
      if(e.target.closest && e.target.closest('.category-header, .subcategory-header')){
        updateCollapseAllButtonState();
      }
    });
    updateCollapseAllButtonState();

    var closeAllLayersBtn = createLayerPanelButton('closeAllLayersBtn', 'CLOSE ALL LAYERS');
    function updateCloseAllLayersButtonState(){
      var anyActive = !!(AthensGIS.activeLayerOrder && AthensGIS.activeLayerOrder.length);
      closeAllLayersBtn.classList.toggle('is-active', anyActive);
      closeAllLayersBtn.setAttribute('aria-disabled', String(!anyActive)); // no layer on: nothing to close
    }
    closeAllLayersBtn.addEventListener('click', function(){
      // Uncheck + dispatch 'change' so each row's own handler does the real
      // cleanup (map layer removal, legend/info-box, activeLayerOrder, etc.)
      controlDiv.querySelectorAll('.layer-item input[type=checkbox]:checked').forEach(function(cb){
        cb.checked = false;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      });
      // "Could not be loaded" notes belong to layers that are already off; clear them too.
      controlDiv.querySelectorAll('.layer-item.load-failed').forEach(clearLayerLoadError);
      updateCloseAllLayersButtonState();
    });
    // Any layer checkbox toggling (manual or programmatic, e.g. dataset-search.js
    // checking a layer) can change whether anything is active - re-check after each.
    controlDiv.addEventListener('change', function(e){
      if(e.target && e.target.matches && e.target.matches('input[type=checkbox]')){
        updateCloseAllLayersButtonState();
      }
    });
    updateCloseAllLayersButtonState();

    // ── Recent layers ───────────────────────────────────────────────────────
    // The 5 layers most recently switched on, newest first, remembered in this browser
    // (localStorage). Rebuilt from the live layer list on every change, so a renamed or
    // removed layer simply drops out. Active layers read normally, closed ones lighter.
    // Clicking a name opens its category/subcategory, scrolls to the row and marks it
    // (.is-located) until that layer is switched on/off or its group is collapsed.
    var RECENT_KEY = 'athensgis.recentLayers';
    var RECENT_MAX = 5;
    var recentWrap = document.createElement('div');
    recentWrap.className = 'recent-layers';
    recentWrap.hidden = true;
    var recentLabel = document.createElement('p');
    recentLabel.className = 'recent-layers-label';
    recentLabel.id = 'recentLayersLabel';
    recentLabel.textContent = 'Recently opened';
    var recentList = document.createElement('ul');
    recentList.className = 'recent-layers-list';
    recentList.setAttribute('aria-labelledby', 'recentLayersLabel');
    recentWrap.appendChild(recentLabel);
    recentWrap.appendChild(recentList);

    function readRecent(){
      try { var v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v : []; }
      catch(e){ return []; }
    }
    function writeRecent(list){
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch(e){}
    }
    function findLayerCheckbox(name){
      var boxes = controlDiv.querySelectorAll('.layer-item input[type=checkbox]');
      for(var i = 0; i < boxes.length; i++){ if(boxes[i].dataset.layername === name) return boxes[i]; }
      return null;
    }
    function renderRecent(){
      var names = readRecent().filter(function(n){ return !!findLayerCheckbox(n); }).slice(0, RECENT_MAX);
      recentList.textContent = '';
      names.forEach(function(name){
        var cb = findLayerCheckbox(name);
        var li = document.createElement('li');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'recent-layer' + (cb && cb.checked ? ' is-on' : '');
        btn.textContent = name;
        btn.title = (cb && cb.checked ? 'Active' : 'Closed') + ' – show "' + name + '" in the list';
        btn.addEventListener('click', function(){ locateLayer(name); });
        li.appendChild(btn);
        recentList.appendChild(li);
      });
      recentWrap.hidden = names.length === 0;
    }

    var locatedRow = null;
    function clearLocated(){
      if(locatedRow) locatedRow.classList.remove('is-located');
      locatedRow = null;
    }
    function locateLayer(name){
      var cb = findLayerCheckbox(name);
      var row = cb && cb.closest('.layer-item');
      if(!row) return;
      clearLocated();
      var catContent = row.dataset.categoryId ? document.getElementById(row.dataset.categoryId) : null;
      var catHeader = catContent && catContent.previousElementSibling;
      // The header's .open class is the reliable "expanded" signal (a folded group's
      // content can still report display:block while its close animation runs).
      var openedCat = !!(catHeader && !catHeader.classList.contains('open'));
      if(openedCat) catHeader.click();
      var subContent = row.dataset.subcategoryId ? document.getElementById(row.dataset.subcategoryId) : null;
      var subHeader = subContent && subContent.previousElementSibling;
      var openedSub = !!(subHeader && !subHeader.classList.contains('open'));
      if(openedSub) subHeader.click();
      row.classList.add('is-located');
      locatedRow = row;
      // Centre the row in the part of the panel below its pinned header (title, buttons,
      // recent list). Done after the opened groups finish growing (0.3s), and once more
      // a moment later in case a layout shift moved it.
      function centreRow(){
        var pinned = document.getElementById('layerControlContainer');
        var panelBox = controlDiv.getBoundingClientRect();
        var topEdge = panelBox.top + (pinned ? pinned.offsetHeight : 0);
        var rowBox = row.getBoundingClientRect();
        var target = topEdge + Math.max(0, (panelBox.bottom - topEdge - rowBox.height) / 2);
        var calm = typeof AthensGIS.prefersReducedMotion === 'function' && AthensGIS.prefersReducedMotion();
        controlDiv.scrollBy({ top: rowBox.top - target, behavior: calm ? 'auto' : 'smooth' });
      }
      var wait = (openedCat || openedSub) ? 420 : 0;
      setTimeout(centreRow, wait);
      setTimeout(centreRow, wait + 450);
    }

    controlDiv.addEventListener('change', function(e){
      var cb = e.target;
      if(!(cb && cb.matches && cb.matches('.layer-item input[type=checkbox]'))) return;
      var name = cb.dataset.layername;
      if(cb.checked && name){
        writeRecent([name].concat(readRecent().filter(function(n){ return n !== name; })));
      }
      if(locatedRow && locatedRow.contains(cb)) clearLocated();
      renderRecent();
    });
    // Collapsing the group that holds the marked row (or Collapse All) ends the marking.
    controlDiv.addEventListener('click', function(e){
      if(!locatedRow || !e.target.closest) return;
      if(!e.target.closest('.category-header, .subcategory-header, #collapseAllBtn')) return;
      // Headers carry .open while expanded; if either group above the row is no
      // longer open after this click, the row is being folded away.
      setTimeout(function(){
        if(!locatedRow) return;
        var ids = [locatedRow.dataset.categoryId, locatedRow.dataset.subcategoryId];
        var folded = ids.some(function(id){
          var content = id && document.getElementById(id);
          var header = content && content.previousElementSibling;
          return header && !header.classList.contains('open');
        });
        if(folded) clearLocated();
      }, 0);
    });

    var panelBtnRow = document.createElement('div');
    panelBtnRow.className = 'layer-panel-btnrow';
    [collapseAllBtn, closeAllLayersBtn].forEach(function(b){
      b.style.width = 'auto';
      b.style.marginBottom = '0';
      panelBtnRow.appendChild(b);
    });

    wrap.appendChild(title);
    wrap.appendChild(panelBtnRow);
    wrap.appendChild(recentWrap);
    controlDiv.appendChild(wrap);
    // Layer rows are built after this point; draw the list once they exist.
    if(controlDiv.querySelector('.layer-item input[type=checkbox]')){
      renderRecent();
    } else if(window.MutationObserver){
      var recentObserver = new MutationObserver(function(){
        if(controlDiv.querySelector('.layer-item input[type=checkbox]')){
          recentObserver.disconnect();
          setTimeout(renderRecent, 0);
        }
      });
      recentObserver.observe(controlDiv, { childList: true, subtree: true });
    }
    window.AthensGISRecentLayers = { render: renderRecent, locate: locateLayer };
    // Attach the zoom-to-selected behavior to the toolbar button if present
    (function(){
      var extBtn = document.getElementById('zoomSelectedBtn');
      if(!extBtn) return;
      extBtn.addEventListener('click', function(){
        var anyActive = Object.keys(AthensGIS.geojsonLayers).some(function(k){
          var lyr = AthensGIS.geojsonLayers[k];
          return !!(lyr && getMap().hasLayer(lyr));
        });
        if(!anyActive) return;
        // Vector layers only ever render the current viewport's slice of features
        // (pmtiles-backed layers included - one that's toggled on but currently
        // outside the view can have ZERO features rendered right now), so this needs
        // each layer's true full extent, not the live layer's own (viewport-clipped,
        // possibly empty) getBounds() - see resolveExtentBounds() above. That can
        // require a tiny async read (manifest or archive header), hence Promise.all
        // instead of a plain synchronous loop.
        extBtn.style.pointerEvents = 'none';
        extBtn.style.opacity = '0.7';
        activeLayerExtents().then(function(boundsList){
          var combined = null;
          boundsList.forEach(function(b){
            combined = combined ? combined.extend(b) : L.latLngBounds(b.getSouthWest(), b.getNorthEast());
          });
          if(combined && combined.isValid()) getMap().fitBounds(combined.pad(0.05));
        }).finally(function(){
          extBtn.style.pointerEvents = '';
          extBtn.style.opacity = '';
        });
      });
    })();
  }

  while(controlDiv.children.length>1) controlDiv.removeChild(controlDiv.lastChild);

  function closeOpenColorPanels(exceptPanel){
    controlDiv.querySelectorAll('.layer-color-panel.open').forEach(function(panel){
      if(panel !== exceptPanel) panel.classList.remove('open');
    });
  }

  function refreshLayerStylesForKey(layerKey){
    if(!layerKey) return;
    var target = AthensGIS.geojsonLayers && AthensGIS.geojsonLayers[layerKey];
    if(!target) return;
    try{
      if(typeof target.setStyle === 'function' && target.options && typeof target.options.style === 'function'){
        target.setStyle(target.options.style);
      }
    }catch(e){}
    try{
      if(target._polyLayer && typeof target._polyLayer.setStyle === 'function' && target._polyLayer.options && typeof target._polyLayer.options.style === 'function'){
        target._polyLayer.setStyle(target._polyLayer.options.style);
      }
    }catch(e){}
    try{
      if(target._vecLayer && typeof target._vecLayer.setStyle === 'function' && target._vecLayer.options && typeof target._vecLayer.options.style === 'function'){
        target._vecLayer.setStyle(target._vecLayer.options.style);
      }
    }catch(e){}
  }

  function updateColorButtonPreview(buttonEl, layerName){
    if(!buttonEl || !layerName) return;
    var colors = getLayerColorState(layerName);
    // The button stays white (DOWNLOAD is the filled primary beside it); the layer's
    // colour shows as a dot before the label (.color-button::before in style.css).
    buttonEl.style.setProperty('--layer-swatch', colors.border);
  }

  function applyLayerRowColorSelection(layerName, layerKey, borderColor, colorButton, colorPanel){
    if(!layerName) return;
    setLayerColorState(layerName, borderColor);
    updateColorButtonPreview(colorButton, layerName);
    if(colorPanel) colorPanel.classList.remove('open');
    refreshLayerStylesForKey(layerKey);
  }

  function resetLayerRowColorSelection(layerName, layerKey, colorButton, colorPanel){
    if(!layerName) return;
    resetLayerColorState(layerName);
    updateColorButtonPreview(colorButton, layerName);
    if(colorPanel) colorPanel.classList.remove('open');
    refreshLayerStylesForKey(layerKey);
  }

  // Exposed so the AI assistant can set a layer's color by swatch name (Red, Orange,
  // Yellow, Green, Cyan, Blue, Indigo, Purple, Brown - matches LAYER_COLOR_SWATCHES
  // exactly, since those are the only choices the real color panel offers) or
  // "default"/"reset" to clear it. No colorButton/colorPanel is passed through -
  // both call sites null-guard on them, so the on-map restyle still happens; only
  // the button's own swatch preview stays stale until the panel is next opened.
  // Returns false (no-op) for a layer with no color state at all - i.e. one with a
  // legend config, which is styled by class instead of a single border/fill color.
  function setLayerColorByName(layerName, swatchName){
    if(!layerName) return false;
    var layerKey = AthensGIS.layerKeyByName[layerName] || layerName;
    var normalized = String(swatchName || '').trim().toLowerCase();
    if(normalized === 'default' || normalized === 'reset'){
      resetLayerRowColorSelection(layerName, layerKey, null, null);
      return true;
    }
    var swatch = LAYER_COLOR_SWATCHES.find(function(s){ return s.name.toLowerCase() === normalized; });
    if(!swatch) return false;
    applyLayerRowColorSelection(layerName, layerKey, swatch.hex, null, null);
    return true;
  }
  AthensGIS.setLayerColorByName = setLayerColorByName;

  if(!AthensGIS._layerColorPickerDocHandlerAdded){
    document.addEventListener('click', function(evt){
      var lc = document.getElementById('layerControl');
      if(!lc) return;
      if(lc.contains(evt.target)) return;
      lc.querySelectorAll('.layer-color-panel.open').forEach(function(panel){
        panel.classList.remove('open');
      });
    });
    AthensGIS._layerColorPickerDocHandlerAdded = true;
  }

  // Render Terrain as a common layer at the very top (outside categories)
  (function renderReliefCommon(){
    // The Terrain (elevation contour) layer renders exclusively from this pre-tiled
    // vector archive on R2 - fetched viewport-by-viewport like every other .pmtiles
    // layer (see the isPmtilesFile() branch in createLayerRow() and JS/pmtiles-loader.js).
    var TERRAIN_PMTILES = COMMON_TERRAIN_KEY;
    if(isCommonLayerInactive(TERRAIN_PMTILES)) return; // switched off in the admin dashboard
    // Matches the name.replace(/\s+/g,'_') convention every other layer's checkbox id
    // follows (see createLayerRow), so JS/dataset-search.js's
    // document.getElementById(entry.name.replace(...)) lookup finds this one too -
    // this "common" layer lives outside layerCategories, but its checkbox id doesn't
    // need to know that.
    var id='Terrain';
    var commonWrap = commonLayersWrap(controlDiv);
    var row=document.createElement('div'); row.className='layer-item'; row.title='Activate layer';
    var cb=document.createElement('input'); cb.type='checkbox'; cb.id=id;
    cb.dataset.layername='Terrain'; cb.dataset.filename=TERRAIN_PMTILES;
    cb.setAttribute('role','switch'); // focusable on/off switch, as in createLayerRow
    cb.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); cb.click(); } });
    var label=document.createElement('label'); label.htmlFor=id; setLayerLabel(label, 'Terrain', 'line'); // contour lines
    var about = buildLayerAbout(label, 'Terrain', id);
    row.appendChild(cb); row.appendChild(about.head); row.appendChild(about.source); row.appendChild(about.panel);
    commonWrap.appendChild(row);
    row.addEventListener('click', function(e){
      if(e.target===cb || e.target===label) return;
      cb.click();
    });

    cb.addEventListener('change', function(){
      var layerName=this.dataset.layername;
      row.title = this.checked ? 'Deactivate layer' : 'Activate layer';
      if(this.checked){
        row.classList.add('selected');
        clearLayerLoadError(row);
        var stopTerrainSpinner = startLoadingSpinner(label);
        row._stopSpinner = stopTerrainSpinner;
        var _terrainAbortCtrl = new AbortController();
        row._abortController = _terrainAbortCtrl;
        var _terrainSignal = _terrainAbortCtrl.signal;
        AthensGIS.activeLayerInfos[layerName]='<em>Loading info...</em>';
        ensureInfoBoxUpdate();
        // Show legend immediately
        if(typeof window.updateLegendBar==='function' && (window.legendConfigs||{})[layerName]){
          window.updateLegendBar(layerName);
        }
        var terrainUrl = buildAssetUrl('data', TERRAIN_PMTILES);
        var _reqBoundsT = getMap().getBounds(), _reqZoomT = getMap().getZoom();
        AthensGIS.pmtiles.getFeaturesForBounds(terrainUrl, _reqBoundsT, _reqZoomT)
          .then(function(fc){
            stopTerrainSpinner();
            // Same stale-load guard as the pmtiles branch in createLayerRow(): after a quick
            // uncheck + re-check, only the latest check's request may build the layer.
            if(!cb.checked || row._abortController !== _terrainAbortCtrl) return;
            var lc=(window.legendConfigs||{})[layerName];
            if(typeof window.updateLegendBar==='function') window.updateLegendBar(layerName);
            var lyr=createLayerFromGeoJSON(fc || {type:'FeatureCollection',features:[]}, layerName, lc);
            AthensGIS.geojsonLayers[TERRAIN_PMTILES]=lyr;
            AthensGIS._viewportLayers = AthensGIS._viewportLayers || {};
            // Re-fetch the tiles covering the new bounds/zoom on pan/zoom (debounced,
            // race-guarded by pmtiles-loader.js) instead of re-filtering an in-memory
            // array - same approach as the pmtiles branch in createLayerRow().
            var _applyTerrainViewport = lyr.updateViewportData.bind(lyr);
            var _terrainViewportDebounce = null;
            lyr.updateViewportData = function(){
              clearTimeout(_terrainViewportDebounce);
              _terrainViewportDebounce = setTimeout(function(){
                if(!cb.checked) return;
                AthensGIS.pmtiles.getFeaturesForBounds(terrainUrl, getMap().getBounds(), getMap().getZoom()).then(function(freshFc){
                  if(!freshFc || !cb.checked) return; // null = superseded by a newer pan/zoom
                  _applyTerrainViewport(freshFc);
                }).catch(function(err){ console.warn('Tile refresh failed for Terrain:', err); });
              }, 150);
            };
            AthensGIS._viewportLayers[TERRAIN_PMTILES] = lyr;
            setupViewportUpdateHandler();
            // Same as the pmtiles branch in createLayerRow(): re-sync if the view moved while loading.
            if(getMap().getZoom() !== _reqZoomT || !_reqBoundsT.equals(getMap().getBounds())) lyr.updateViewportData();
          }).catch(function(err){
            stopTerrainSpinner();
            if(err && err.name==='AbortError') return;
            if(!cb.checked || row._abortController !== _terrainAbortCtrl) return;
            console.error('Failed to load Terrain layer data:', err);
            showLayerLoadError(row, cb);
          });
        // Terrain is drawn outside layerCategories, so the attribute report has no entry for it (its "Empty attribute fields" factor is left out).
        loadLayerInfo('Environment/Relief.txt', _terrainSignal).then(function(t){ return recordMetadataScore({ name: layerName, file: TERRAIN_PMTILES, type: 'vector' }, t); }).then(function(t){ if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=t; ensureInfoBoxUpdate(); })
          .catch(function(err){ if(err && err.name==='AbortError') return; if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=layerInfoFailureHtml(err); ensureInfoBoxUpdate(); });
        if(AthensGIS.activeLayerOrder.indexOf(layerName)===-1) AthensGIS.activeLayerOrder.push(layerName);
        AthensGIS.layerKeyByName[layerName]=TERRAIN_PMTILES;
        if(typeof AthensGIS.refreshOpacityPopup==='function') AthensGIS.refreshOpacityPopup();
      } else {
        if(row._abortController){ row._abortController.abort(); row._abortController = null; }
        if(typeof row._stopSpinner==='function'){ row._stopSpinner(); row._stopSpinner=null; }
        resetFeatureHighlight();
        row.classList.remove('selected');
        var _terrainLyr = AthensGIS.geojsonLayers[TERRAIN_PMTILES];
        if(_terrainLyr){
          if(typeof _terrainLyr._detachContourLabels === 'function') _terrainLyr._detachContourLabels();
          getMap().removeLayer(_terrainLyr);
          delete AthensGIS.geojsonLayers[TERRAIN_PMTILES];
        }
        if(AthensGIS._viewportLayers) delete AthensGIS._viewportLayers[TERRAIN_PMTILES];
        if(AthensGIS._pointLayerRegistry && AthensGIS._pointLayerRegistry[layerName]){
          delete AthensGIS._pointLayerRegistry[layerName];
          if(typeof recomputeSharedPointClusters==='function') recomputeSharedPointClusters();
        }
        // Update legend to remove this layer's entry
        if(typeof window.updateLegendBar==='function') window.updateLegendBar(layerName,'remove');
        delete AthensGIS.activeLayerInfos[layerName];
        ensureInfoBoxUpdate();
        var idx=(AthensGIS.activeLayerOrder||[]).indexOf(layerName); if(idx!==-1) AthensGIS.activeLayerOrder.splice(idx,1);
        delete AthensGIS.layerKeyByName[layerName];
        if(typeof AthensGIS.refreshOpacityPopup==='function') AthensGIS.refreshOpacityPopup();
        if(!_infoBox) _infoBox = document.getElementById('infoBox'); if(_infoBox) _infoBox.style.display='none';
      }
    });
  })();

  // Render Shaded Relief as a common layer directly below Terrain (outside categories)
  (function renderHillshadeCommon(){
    // Coloured shaded-relief (hypsometric tint + hillshade), a PNG tile pyramid on
    // R2. Rendered in its own pane just above the basemap, so it always sits
    // beneath the Terrain contours and every other data layer - see
    // ensureHillshadePane() below.
    var SHADED_RELIEF_PMTILES = COMMON_SHADED_RELIEF_KEY;
    if(isCommonLayerInactive(SHADED_RELIEF_PMTILES)) return; // switched off in the admin dashboard
    // Matches 'Shaded Relief'.replace(/\s+/g,'_') - see the comment on Terrain's id above.
    var id='Shaded_Relief';
    var commonWrap = commonLayersWrap(controlDiv);
    var row=document.createElement('div'); row.className='layer-item'; row.title='Activate layer';
    var cb=document.createElement('input'); cb.type='checkbox'; cb.id=id;
    cb.dataset.layername='Shaded Relief'; cb.dataset.filename=SHADED_RELIEF_PMTILES;
    cb.setAttribute('role','switch'); // focusable on/off switch, as in createLayerRow
    cb.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); cb.click(); } });
    var label=document.createElement('label'); label.htmlFor=id; setLayerLabel(label, 'Shaded Relief', 'raster');
    var about = buildLayerAbout(label, 'Shaded Relief', id);
    row.appendChild(cb); row.appendChild(about.head); row.appendChild(about.source); row.appendChild(about.panel);
    commonWrap.appendChild(row); // appended after the Terrain row => sits below it
    row.addEventListener('click', function(e){
      if(e.target===cb || e.target===label) return;
      cb.click();
    });

    function ensureHillshadePane(){
      var map=getMap(); if(!map) return;
      try{
        if(!map.getPane('hillshade-pane')){
          map.createPane('hillshade-pane');
          // Above the basemap tilePane (z 200), below overlayPane (400) and every
          // vector pane (vector-bottom 450, vector-line 550, vector-top 650).
          map.getPane('hillshade-pane').style.zIndex = 250;
          map.getPane('hillshade-pane').style.pointerEvents = 'none';
        }
      }catch(e){}
    }

    cb.addEventListener('change', function(){
      var layerName=this.dataset.layername;
      row.title = this.checked ? 'Deactivate layer' : 'Activate layer';
      if(this.checked){
        row.classList.add('selected');
        clearLayerLoadError(row);
        var stopHsSpinner = startLoadingSpinner(label);
        row._stopSpinner = stopHsSpinner;
        var _hsAbortCtrl = new AbortController();
        row._abortController = _hsAbortCtrl;
        var _hsSignal = _hsAbortCtrl.signal;
        AthensGIS.activeLayerInfos[layerName]='<em>Loading info...</em>';
        ensureInfoBoxUpdate();
        // Show the elevation legend immediately (independent of tile loading).
        if(typeof window.updateLegendBar==='function' && (window.legendConfigs||{})[layerName]){
          window.updateLegendBar(layerName);
        }
        ensureHillshadePane();
        var hillshadeUrl = buildAssetUrl('data', SHADED_RELIEF_PMTILES);
        var hsOpacity = (AthensGIS.layerOpacities && AthensGIS.layerOpacities[layerName] !== undefined) ? AthensGIS.layerOpacities[layerName] : 1;
        // The raster bakes its out-of-DEM nodata as a flat opaque #aad3df (rgb 170,211,223);
        // knock that colour out so the basemap shows through around Attica and over the sea.
        AthensGIS.pmtiles.getRasterLayer(hillshadeUrl, { pane:'hillshade-pane', opacity:hsOpacity, attribution:'', transparentRGB:[170,211,223], transparentTolerance:10 })
          .then(function(lyr){
            stopHsSpinner();
            // Stale-load guard (see the Terrain row): a superseded request must not add a
            // second raster that uncheck can't remove.
            if(!cb.checked || row._abortController !== _hsAbortCtrl){ return; }
            lyr.addTo(getMap());
            AthensGIS.geojsonLayers[SHADED_RELIEF_PMTILES]=lyr;
          }).catch(function(err){
            stopHsSpinner();
            if(err && err.name==='AbortError') return;
            if(!cb.checked || row._abortController !== _hsAbortCtrl) return;
            console.error('Failed to load Shaded Relief layer data:', err);
            showLayerLoadError(row, cb);
          });
        loadLayerInfo('Environment/Hillshade.txt', _hsSignal).then(function(t){ return recordMetadataScore({ name: layerName, file: SHADED_RELIEF_PMTILES, type: 'raster' }, t); }).then(function(t){ if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=t; ensureInfoBoxUpdate(); })
          .catch(function(err){ if(err && err.name==='AbortError') return; if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=layerInfoFailureHtml(err); ensureInfoBoxUpdate(); });
        if(AthensGIS.activeLayerOrder.indexOf(layerName)===-1) AthensGIS.activeLayerOrder.push(layerName);
        AthensGIS.layerKeyByName[layerName]=SHADED_RELIEF_PMTILES;
        if(typeof AthensGIS.refreshOpacityPopup==='function') AthensGIS.refreshOpacityPopup();
      } else {
        if(row._abortController){ row._abortController.abort(); row._abortController = null; }
        if(typeof row._stopSpinner==='function'){ row._stopSpinner(); row._stopSpinner=null; }
        row.classList.remove('selected');
        var _hsLyr = AthensGIS.geojsonLayers[SHADED_RELIEF_PMTILES];
        if(_hsLyr){ getMap().removeLayer(_hsLyr); delete AthensGIS.geojsonLayers[SHADED_RELIEF_PMTILES]; }
        if(typeof window.updateLegendBar==='function') window.updateLegendBar(layerName,'remove');
        delete AthensGIS.activeLayerInfos[layerName];
        ensureInfoBoxUpdate();
        var idx=(AthensGIS.activeLayerOrder||[]).indexOf(layerName); if(idx!==-1) AthensGIS.activeLayerOrder.splice(idx,1);
        delete AthensGIS.layerKeyByName[layerName];
        if(typeof AthensGIS.refreshOpacityPopup==='function') AthensGIS.refreshOpacityPopup();
        if(!_infoBox) _infoBox = document.getElementById('infoBox'); if(_infoBox) _infoBox.style.display='none';
      }
    });
  })();

  function slugify(text){
    return String(text || '')
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-]/g, '');
  }

   function normalizeSubcategories(catData){
    if(Array.isArray(catData)) return { "General": catData };
    if(!catData || typeof catData !== 'object') return {};
    return Object.keys(catData).reduce(function(acc, key){
      if(key === '_items') return acc;
      acc[key] = catData[key];
      return acc;
    }, {});
  }

  // "Commerce · Education · Healthcare ..." - the subcategory names of a category, or its
  // layer names when it has no subcategories (a plain array is shown as one "General"
  // group, so list the layers instead of that placeholder name).
  function categorySummary(catData){
    var names;
    if(Array.isArray(catData)){
      names = catData.map(function(i){ return i && i.name; });
    } else {
      names = Object.keys(normalizeSubcategories(catData));
      if(!names.length) names = getCategoryItems(catData).map(function(i){ return i && i.name; });
    }
    return names.filter(Boolean).join(' · ');
  }

  function getCategoryItems(catData){
    if(!catData || typeof catData !== 'object' || Array.isArray(catData)) return [];
    return Array.isArray(catData._items) ? catData._items : [];
  }

  function countCheckedByDataset(key, value){
    return Array.from(controlDiv.querySelectorAll('.layer-item')).reduce(function(acc, r){
      try{
        if(r.dataset && r.dataset[key] === value){
          var cbx = r.querySelector('input[type=checkbox]');
          if(cbx && cbx.checked) return acc + 1;
        }
      }catch(e){}
      return acc;
    }, 0);
  }

  function updateCountBadge(countSpan, count, arrowEl){
    if(!countSpan) return;
    if(count > 0){
      countSpan.textContent = count;
      countSpan.style.display = 'inline-flex';
      if(arrowEl) arrowEl.style.marginLeft = '2px';
    } else {
      countSpan.textContent = '';
      countSpan.style.display = 'none';
      if(arrowEl) arrowEl.style.marginLeft = 'auto';
    }
  }

  // Category header fill: a faint wash of the brand slate (rgb 55, 65, 81) over the panel, so each
  // category reads as its own band. Alpha-based, so the difference holds on light and dark basemaps.
  // Subcategories are not a second card: they hang off a hairline rule inside their category
  // (.subcategory-section / .subcategory-header in style.css), which owns their fills.
  var CATEGORY_HEADER_BG = 'rgba(55, 65, 81, 0.05)';

  // Mark a subcategory header while at least one of its layers is on; style.css gives
  // .has-active-layer a soft ochre gradient so an active subcategory reads at a glance.
  function updateSubcategoryActiveState(subHeader, subContentId){
    if(!subHeader || !subContentId) return;
    var count = countCheckedByDataset('subcategoryId', subContentId);
    subHeader.classList.toggle('has-active-layer', count > 0);
  }

  function sanitizeDownloadFilePart(value){
    var cleaned = String(value || 'Layer').replace(/[\\/:*?"<>|]/g, '').trim();
    cleaned = cleaned.replace(/\s+/g, ' ');
    return cleaned || 'Layer';
  }

  function getLayerZipFileName(layerName){
    return 'AthensGISRepository_' + sanitizeDownloadFilePart(layerName) + '.zip';
  }

  function setDownloadButtonBusy(buttonEl, isBusy){
    if(!buttonEl) return;
    if(isBusy){
      if(!buttonEl.dataset.originalLabel) buttonEl.dataset.originalLabel = buttonEl.textContent || 'DOWNLOAD';
      buttonEl.textContent = 'PREPARING...';
      buttonEl.style.pointerEvents = 'none';
      buttonEl.style.opacity = '0.85';
      return;
    }
    buttonEl.textContent = buttonEl.dataset.originalLabel || 'DOWNLOAD';
    buttonEl.style.pointerEvents = '';
    buttonEl.style.opacity = '';
  }

  // Desktop only: after the first download in a month, highlight the CITE button and
  // show a short thank-you note beside it. The last-shown time is kept in localStorage.
  var CITE_REMINDER_KEY = 'athensgis_cite_reminder_shown';
  var citeReminderTimer = null;
  function showCitationReminder(layerName){
    var btn = document.getElementById('citation-btn');
    var box = document.getElementById('citation-box');
    if(!btn || !box || !window.matchMedia || !window.matchMedia('(min-width: 901px)').matches) return;
    try{
      var last = parseInt(localStorage.getItem(CITE_REMINDER_KEY), 10);
      if(last){
        var next = new Date(last);
        next.setMonth(next.getMonth() + 1);
        if(Date.now() < next.getTime()) return;
      }
      localStorage.setItem(CITE_REMINDER_KEY, String(Date.now()));
    }catch(e){ return; }

    var msg = document.getElementById('citation-reminder');
    if(!msg){
      msg = document.createElement('div');
      msg.id = 'citation-reminder';
      msg.setAttribute('role', 'status');
      box.insertBefore(msg, btn);
    }
    // Names the layer just downloaded and says where its provenance is: the .txt in the zip
    // holds its source, coverage and upload date (info/<Category>/<Layer>.txt).
    msg.textContent = (layerName ? layerName + ' downloaded. ' : 'Download complete. ') +
      'Its source, coverage and date are in the .txt file in the zip. To cite the repository, use CITE.';
    // Light note on the dark basemap, dark note otherwise.
    msg.classList.toggle('on-dark-basemap', !!(window.AthensGIS && window.AthensGIS.isDarkBasemap && window.AthensGIS.isDarkBasemap()));
    msg.hidden = false;
    btn.classList.add('citation-btn-highlight');

    function dismiss(){
      msg.hidden = true;
      btn.classList.remove('citation-btn-highlight');
      btn.removeEventListener('click', dismiss);
      clearTimeout(citeReminderTimer);
    }
    btn.addEventListener('click', dismiss);
    clearTimeout(citeReminderTimer);
    citeReminderTimer = setTimeout(dismiss, 15000);
  }

  function downloadLayerAsZip(info, categoryName, subcategoryName, buttonEl){
    if(!info || !info.file) return Promise.resolve();
    if(typeof JSZip === 'undefined'){
      console.error('JSZip is not available.');
      return Promise.resolve();
    }
    var isRaster = info.type === 'raster';
    // info.geojson (the original file) is the download source for pmtiles-backed
    // layers - info.file is the .pmtiles render source there, which loadLayerData()
    // (JSON-parses the response) can't read. Plain/raster layers have no .geojson
    // field, so this falls back to info.file exactly as before.
    var sourceFile = String(info.geojson || info.file);
    var sourceName = sourceFile.split('/').pop() || 'layer.geojson';
    var sourceExt = (sourceName.match(/\.[^/.]+$/) || ['.geojson'])[0];
    var baseName = sourceName.replace(/\.[^/.]+$/, '') || 'layer';
    var txtRelativePath = sourceFile.replace(/\.[^/.]+$/, '') + '.txt';
    var dataFilename = baseName + (isRaster ? sourceExt : '.geojson');
    var txtFilename = baseName + '.txt';
    var zipFilename = getLayerZipFileName(info.name);

    setDownloadButtonBusy(buttonEl, true);
    // Clear an earlier failure message for this row before trying again
    var prevRow = buttonEl && buttonEl.closest ? buttonEl.closest('.layer-item') : null;
    var prevErr = prevRow ? prevRow.querySelector('.layer-download-error') : null;
    if(prevErr) prevErr.hidden = true;
    return Promise.all([
      isRaster ? loadRasterArrayBuffer(sourceFile) : loadLayerData(sourceFile),
      loadLayerInfo(txtRelativePath)
    ]).then(function(results){
      var data = results[0];
      var infoText = results[1];
      var zip = new JSZip();
      zip.file(dataFilename, isRaster ? data : JSON.stringify(data, null, 2));
      zip.file(txtFilename, infoText || '');
      return zip.generateAsync({ type: 'blob' });
    }).then(function(blob){
      if(typeof saveAs === 'function'){
        saveAs(blob, zipFilename);
      } else {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = zipFilename;
        a.click();
        setTimeout(function(){ URL.revokeObjectURL(url); }, 1500);
      }
      trackLayerDownload({
        name: info.name,
        file: zipFilename,
        sourceFile: sourceFile
      }, categoryName, subcategoryName);
      showCitationReminder(info.name);
    }).catch(function(err){
      console.error('Failed to create zip for layer "' + (info.name || sourceFile) + '":', err);
      var failText = 'Could not create the zip for ' + (info.name || 'this layer') + '. Check your connection, then select DOWNLOAD again.';
      // In the row, under its buttons (no blocking dialog); a download started without a
      // row (the AI assistant passes no button) falls back to an alert.
      var rowEl = buttonEl && buttonEl.closest ? buttonEl.closest('.layer-item') : null;
      if(rowEl){
        var errEl = rowEl.querySelector('.layer-download-error');
        if(!errEl){
          errEl = document.createElement('p');
          errEl.className = 'layer-download-error';
          errEl.setAttribute('role', 'alert');
          rowEl.appendChild(errEl);
        }
        errEl.textContent = failText;
        errEl.hidden = false;
      } else {
        alert(failText);
      }
    }).then(function(){
      setDownloadButtonBusy(buttonEl, false);
    });
  }
  // Exposed so the AI assistant can trigger a download without a real click event -
  // buttonEl/categoryName/subcategoryName are optional (see null-guards above).
  AthensGIS.downloadLayerAsZip = downloadLayerAsZip;

  function trackLayerDownload(info, categoryName, subcategoryName){
    if(!info || !window.posthog || typeof window.posthog.capture !== 'function') return;
    var props = {
      layer_name: info.name,
      layer_file: info.file || getLayerZipFileName(info.name),
      download_type: 'zip'
    };
    if(info.sourceFile) props.source_layer_file = info.sourceFile;
    if(categoryName) props.category = categoryName;
    if(subcategoryName) props.subcategory = subcategoryName;
    try{ window.posthog.capture('layer_download', props); }catch(e){}
  }

  function createLayerRow(info, parentEl, categoryContent, countSpan, arrowEl, subcategoryContent, categoryName, subcategoryName, subHeaderEl){
    if(!info || !parentEl || !categoryContent) return;
    var id=info.name.replace(/\s+/g,'_');
    var hasLegend = !!((window.legendConfigs||{})[info.name]);
    var row=document.createElement('div'); row.className='layer-item'; row.title='Activate layer';
    var cb=document.createElement('input'); cb.type='checkbox'; cb.id=id; cb.dataset.layername=info.name; if(info.file) cb.dataset.filename=info.file;
    // The checkbox is the layer's real control: visually hidden (style.css) but focusable,
    // announced as an on/off switch named by its label. Space toggles natively; Enter too.
    cb.setAttribute('role','switch');
    cb.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); cb.click(); } });
    var label=document.createElement('label'); label.htmlFor=id; setLayerLabel(label, info.name, layerGeomOf(info));
    if(info.greece === true) addLayerGreeceTag(label, cb);
    var about = buildLayerAbout(label, info.name, id);
    var actions = null;
    var dl=document.createElement('a'); dl.href='#'; dl.innerHTML='DOWNLOAD'; dl.className='download-button'; dl.style.display='none'; dl.title='Download the selected layer as ZIP';
    dl.addEventListener('click', function(e){
      e.preventDefault();
      e.stopPropagation();
      downloadLayerAsZip(info, categoryName, subcategoryName, dl);
    });
    var colorBtn = null;
    var colorPanel = null;
    if(!hasLegend){
      getLayerColorState(info.name);
      colorBtn = document.createElement('button');
      colorBtn.type = 'button';
      colorBtn.className = 'color-button';
      colorBtn.textContent = 'COLOR';
      colorBtn.title = 'Choose layer color';
      colorPanel = document.createElement('div');
      colorPanel.className = 'layer-color-panel';
      var defaultBtn = document.createElement('button');
      defaultBtn.type = 'button';
      defaultBtn.className = 'layer-color-default';
      defaultBtn.textContent = 'DEFAULT';
      defaultBtn.title = 'Reset layer color to default';
      defaultBtn.addEventListener('click', function(e){
        e.preventDefault();
        e.stopPropagation();
        resetLayerRowColorSelection(info.name, info.file, colorBtn, colorPanel);
      });
      colorPanel.appendChild(defaultBtn);
      LAYER_COLOR_SWATCHES.forEach(function(swatchDef){
        var hex = swatchDef && swatchDef.hex ? swatchDef.hex : String(swatchDef || '');
        var colorName = (swatchDef && swatchDef.name) ? swatchDef.name : hex;
        var swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'layer-color-swatch';
        swatch.title = colorName + ' (' + hex + ')';
        swatch.setAttribute('aria-label', 'Set layer color ' + colorName);
        swatch.dataset.color = hex;
        swatch.style.backgroundColor = hex;
        swatch.addEventListener('click', function(e){
          e.preventDefault();
          e.stopPropagation();
          applyLayerRowColorSelection(info.name, info.file, hex, colorBtn, colorPanel);
        });
        colorPanel.appendChild(swatch);
      });
      colorBtn.addEventListener('click', function(e){
        e.preventDefault();
        e.stopPropagation();
        var willOpen = !colorPanel.classList.contains('open');
        closeOpenColorPanels(willOpen ? colorPanel : null);
        colorPanel.classList.toggle('open', willOpen);
      });
      colorPanel.addEventListener('click', function(e){ e.stopPropagation(); });
      updateColorButtonPreview(colorBtn, info.name);
    }
    var hasFilterConfig = !!(window.LayerFilter && window.LayerFilter.getConfig(info.name));
    if(dl || colorBtn || hasFilterConfig){
      actions = document.createElement('div');
      actions.className = 'layer-item-actions';
      if(dl) actions.appendChild(dl);
      if(colorBtn) actions.appendChild(colorBtn);
      if(hasFilterConfig) window.LayerFilter.buildButton(info.name, info.file || null, row, actions);
    }
    row.appendChild(cb);
    row.appendChild(about.head);
    row.appendChild(about.source);
    row.appendChild(about.panel);
    if(actions) row.appendChild(actions);
    if(colorPanel) row.appendChild(colorPanel);
    parentEl.appendChild(row);
    // Make the whole row toggle the layer, not just the label text - action buttons
    // (download/color/filter) and the color panel already call stopPropagation() in
    // their own click handlers, so clicks there never reach this listener. Skip the
    // checkbox/label themselves so a direct click on either isn't double-toggled (the
    // native <label for> click already fires one toggle on its own).
    row.addEventListener('click', function(e){
      // A click anywhere in the label (the name, its symbol or its Greece tag) already toggles the switch through the label.
      if(e.target===cb || label.contains(e.target)) return;
      cb.click();
    });
    // Tag category/subcategory for active-layer counting
    row.dataset.categoryId = categoryContent.id;
    if(subcategoryContent && subcategoryContent.id){
      row.dataset.subcategoryId = subcategoryContent.id;
    }
    if(categoryName) row.dataset.categoryName = categoryName;
    if(subcategoryName) row.dataset.subcategoryName = subcategoryName;
    cb.addEventListener('change', function(){
      var layerName=this.dataset.layername; var file=this.dataset.filename; var dEl=this.parentElement.querySelector('.download-button');
      row.title = this.checked ? 'Deactivate layer' : 'Activate layer';
      if(this.checked){
        // Visually mark row as selected so .layer-item.selected CSS applies
        row.classList.add('selected');
        clearLayerLoadError(row);
        if(dEl) dEl.style.display='inline-block';
        if(colorBtn) updateColorButtonPreview(colorBtn, layerName);
        var stopRowSpinner = startLoadingSpinner(label);
        row._stopSpinner = stopRowSpinner;
        var _abortCtrl = new AbortController();
        row._abortController = _abortCtrl;
        var _signal = _abortCtrl.signal;
        AthensGIS.activeLayerInfos[layerName]='<em>Loading info...</em>'; ensureInfoBoxUpdate();
        // Trigger legend update immediately (so user sees legend without waiting for fetch)
        if(typeof window.updateLegendBar==='function' && (window.legendConfigs||{})[layerName]){
          window.updateLegendBar(layerName);
        }
        if(info.type==='raster'){
          Promise.all([
            // Pinned: createRasterLayer()'s clearCache() fix depends on 4.1.2's internals.
            loadExternalScript('https://unpkg.com/georaster@1.6.0'),
            loadExternalScript('https://unpkg.com/georaster-layer-for-leaflet@4.1.2/dist/georaster-layer-for-leaflet.min.js')
          ]).then(function(){
            return loadRasterData(file, _signal);
          }).then(function(georaster){
            stopRowSpinner();
            if(!cb.checked) return;
            var lcRaster=(window.legendConfigs||{})[layerName];
            if(typeof window.updateLegendBar==='function') window.updateLegendBar(layerName);
            var rasterLyr=createRasterLayer(georaster, layerName, lcRaster);
            AthensGIS.geojsonLayers[file]=rasterLyr;
            AthensGIS.rasterLayers=AthensGIS.rasterLayers || {};
            AthensGIS.rasterLayers[file]={ layer: rasterLyr, georaster: georaster, legendConfig: lcRaster, layerName: layerName, valueLabel: (lcRaster && lcRaster.title) || layerName };
          }).catch(function(err){ stopRowSpinner(); if(err && err.name==='AbortError') return; if(!cb.checked || row._abortController !== _abortCtrl) return; console.error('Failed to load raster layer data for "' + layerName + '":', err); showLayerLoadError(row, cb); });
          var txtRaster=file.replace(/\.[^/.]+$/, '')+'.txt'; loadLayerInfo(txtRaster, _signal).then(function(t){ return recordMetadataScore(info, t); }).then(function(t){ if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=t; ensureInfoBoxUpdate(); }).catch(function(err){ if(err && err.name==='AbortError') return; if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=layerInfoFailureHtml(err); ensureInfoBoxUpdate(); });
        } else if(file && isPmtilesFile(file)){
          // Tiled rendering: fetch only the tiles covering the current viewport at
          // the current zoom (JS/pmtiles-loader.js), decode them to a GeoJSON
          // FeatureCollection, and hand that to the same createLayerFromGeoJSON()
          // used by the plain-file branch below - styling/click/legend/highlight are
          // identical either way. info.geojson (the original file) is untouched here;
          // it's only used for downloads and manifest lookups.
          var geojsonPath3 = info.geojson || null;
          // .pmtiles archives are fetched straight from R2 like any other data asset -
          // AthensGIS.pmtiles (JS/pmtiles-loader.js) needs the full resolved URL, not
          // the bare "Category/Name.pmtiles" path used elsewhere as a cache key.
          var fileUrl3 = buildAssetUrl('data', file);
          AthensGIS.pmtilesDownloadSource = AthensGIS.pmtilesDownloadSource || {};
          AthensGIS.pmtilesDownloadSource[file] = geojsonPath3;
          var _reqBounds3 = getMap().getBounds(), _reqZoom3 = getMap().getZoom();
          AthensGIS.pmtiles.getFeaturesForBounds(fileUrl3, _reqBounds3, _reqZoom3).then(function(fc){
            stopRowSpinner();
            // This branch isn't tied to the abort signal, so cb.checked alone can't tell a
            // stale load apart: after a quick uncheck + re-check the box is checked again,
            // and the first request would build a second layer that uncheck can never
            // remove. Each check gets its own controller, so compare against that.
            if(!cb.checked || row._abortController !== _abortCtrl) return;
            var lc3=(window.legendConfigs||{})[layerName];
            if(typeof window.updateLegendBar==='function') window.updateLegendBar(layerName);
            var lyr3=createLayerFromGeoJSON(fc || {type:'FeatureCollection',features:[]}, layerName, lc3);
            AthensGIS.geojsonLayers[file]=lyr3;
            AthensGIS._viewportLayers = AthensGIS._viewportLayers || {};
            // Re-bind updateViewportData to re-fetch tiles for the new bounds/zoom
            // (async) instead of re-filtering an in-memory array (sync) - debounced
            // so a fast sequence of pan/zoom events doesn't stack up overlapping
            // fetches, and guarded against races by pmtiles-loader.js itself
            // (a stale in-flight fetch resolves to null and is discarded there).
            var _applyViewport3 = lyr3.updateViewportData.bind(lyr3);
            var _viewportDebounce3 = null;
            lyr3.updateViewportData = function(){
              clearTimeout(_viewportDebounce3);
              _viewportDebounce3 = setTimeout(function(){
                if(!cb.checked) return;
                AthensGIS.pmtiles.getFeaturesForBounds(fileUrl3, getMap().getBounds(), getMap().getZoom()).then(function(freshFc){
                  if(!freshFc || !cb.checked) return; // null = superseded by a newer pan/zoom
                  _applyViewport3(freshFc);
                }).catch(function(err){ console.warn('Tile refresh failed for "' + layerName + '":', err); });
              }, 150);
            };
            AthensGIS._viewportLayers[file] = lyr3;
            setupViewportUpdateHandler();
            // The first fetch can take seconds (cold archive); if the user panned/zoomed
            // meanwhile, this layer was just built for a view that's no longer on screen and
            // nothing would refresh it until the next pan - leaving features missing.
            if(getMap().getZoom() !== _reqZoom3 || !_reqBounds3.equals(getMap().getBounds())) lyr3.updateViewportData();
            if(window.LayerFilter) window.LayerFilter.onLayerLoaded(layerName, file, null, geojsonPath3);
          }).catch(function(err){ stopRowSpinner(); if(!cb.checked || row._abortController !== _abortCtrl) return; console.error('Failed to load tiled layer data for "' + layerName + '":', err); showLayerLoadError(row, cb); });
          var txt3=file.replace(/\.[^/.]+$/, '')+'.txt'; loadLayerInfo(txt3, _signal).then(function(t){ return recordMetadataScore(info, t); }).then(function(t){ if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=t; ensureInfoBoxUpdate(); }).catch(function(err){ if(err && err.name==='AbortError') return; if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=layerInfoFailureHtml(err); ensureInfoBoxUpdate(); });
        } else if(file){
          loadLayerData(file, _signal).then(function(data){
            stopRowSpinner();
            if(!cb.checked) return;
            var lc2=(window.legendConfigs||{})[layerName];
            if(typeof window.updateLegendBar==='function') window.updateLegendBar(layerName);
            indexLayerData(file, data);
            var viewportData2 = getViewportData(file, getMap().getBounds());
            var lyr2=createLayerFromGeoJSON(viewportData2, layerName, lc2);
            AthensGIS.geojsonLayers[file]=lyr2;
            AthensGIS._viewportLayers = AthensGIS._viewportLayers || {};
            AthensGIS._viewportLayers[file] = lyr2;
            setupViewportUpdateHandler();
            if(window.LayerFilter) window.LayerFilter.onLayerLoaded(layerName, file, data);
          }).catch(function(err){ stopRowSpinner(); if(err && err.name==='AbortError') return; if(!cb.checked || row._abortController !== _abortCtrl) return; console.error('Failed to load layer data for "' + layerName + '":', err); showLayerLoadError(row, cb); });
          var txt=file.replace(/\.[^/.]+$/, '')+'.txt'; loadLayerInfo(txt, _signal).then(function(t){ return recordMetadataScore(info, t); }).then(function(t){ if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=t; ensureInfoBoxUpdate(); }).catch(function(err){ if(err && err.name==='AbortError') return; if(!cb.checked) return; AthensGIS.activeLayerInfos[layerName]=layerInfoFailureHtml(err); ensureInfoBoxUpdate(); });
        }
        if(AthensGIS.activeLayerOrder.indexOf(layerName)===-1) AthensGIS.activeLayerOrder.push(layerName);
        AthensGIS.layerKeyByName[layerName]=file||layerName;
        // Read by the map export, to draw the right symbol for a layer that has no legend config.
        (AthensGIS.layerGeomByName = AthensGIS.layerGeomByName || {})[layerName] = layerGeomOf(info);
        if(typeof AthensGIS.refreshOpacityPopup==='function') AthensGIS.refreshOpacityPopup();
      } else {
        if(row._abortController){ row._abortController.abort(); row._abortController = null; }
        if(typeof row._stopSpinner==='function'){ row._stopSpinner(); row._stopSpinner=null; }
        resetFeatureHighlight();
        // Remove selected visual style
        row.classList.remove('selected');
        if(dEl) dEl.style.display='none';
        if(colorPanel) colorPanel.classList.remove('open');
        if(file && AthensGIS.geojsonLayers[file]){
          getMap().removeLayer(AthensGIS.geojsonLayers[file]); delete AthensGIS.geojsonLayers[file];
          if(AthensGIS._viewportLayers) delete AthensGIS._viewportLayers[file];
          if(AthensGIS.rasterLayers) delete AthensGIS.rasterLayers[file];
        }
        // Release the parsed feature array + per-feature bboxes indexLayerData() built on
        // load. Nothing reads them while the layer is off, and re-enabling always
        // re-fetches and re-indexes (see the checked branch above), so keeping them only
        // pins the whole dataset in memory - large layers stay resident for the rest of
        // the session and slow every later GC pass.
        if(file && AthensGIS._layerCache) delete AthensGIS._layerCache[file];
        // Drop this layer's points from the shared cross-layer cluster pool and
        // recompute immediately, so any bubble it was merged into shrinks back down
        // (or un-merges entirely) right away instead of waiting for the next pan/zoom.
        if(AthensGIS._pointLayerRegistry && AthensGIS._pointLayerRegistry[layerName]){
          delete AthensGIS._pointLayerRegistry[layerName];
          if(typeof recomputeSharedPointClusters==='function') recomputeSharedPointClusters();
        }
        delete AthensGIS.activeLayerInfos[layerName]; ensureInfoBoxUpdate(); if(!_infoBox) _infoBox = document.getElementById('infoBox'); if(_infoBox) _infoBox.style.display='none';
        // Update legend to remove this layer's entry (after state updated)
        if(typeof window.updateLegendBar==='function') window.updateLegendBar(layerName,'remove');
        var idx2=(AthensGIS.activeLayerOrder||[]).indexOf(layerName); if(idx2!==-1) AthensGIS.activeLayerOrder.splice(idx2,1);
        delete AthensGIS.layerKeyByName[layerName];
        if(AthensGIS.layerGeomByName) delete AthensGIS.layerGeomByName[layerName];
        if(window.LayerFilter) window.LayerFilter.onLayerRemoved(layerName);
        if(typeof AthensGIS.refreshOpacityPopup==='function') AthensGIS.refreshOpacityPopup();
      }
      // Update category header count badge: show number of active layers in this category
      try{
        var catCount = countCheckedByDataset('categoryId', categoryContent.id);
        updateCountBadge(countSpan, catCount, arrowEl);
      }catch(e){}
      // Update subcategory header gradient: highlight when any of its layers are active
      try{
        if(subHeaderEl && subcategoryContent && subcategoryContent.id){
          updateSubcategoryActiveState(subHeaderEl, subcategoryContent.id);
        }
      }catch(e){}
    });
  }

  Object.keys(layerCategories).forEach(function(cat){
    // Category wrapper
    var section = document.createElement('div');
    section.className = 'category-section';

    // Header with title and arrow
    var header = document.createElement('div');
    header.className = 'category-header';
    header.tabIndex = 0; // keyboard focusable
    header.setAttribute('role','button');
    // Row layout so title and arrow are in the same line, arrow on the right
    header.style.display = 'flex';
    header.style.alignItems = 'center';
    // Grows with the summary line under the title (min 30px, as before).
    header.style.minHeight = '30px';
    header.style.padding = '5px 0 5px 6px';
    header.style.boxSizing = 'border-box';
    header.style.gap = '8px';
    header.style.marginTop = '10px';
    header.style.marginBottom = '10px';
    header.style.paddingLeft = '6px';
    header.style.cursor = 'pointer';
    header.style.border = '0px solid rgba(204, 204, 204, 0.4)';
    header.style.background = CATEGORY_HEADER_BG;
    header.style.borderRadius = '10px';
    header.style.boxShadow = '0 1px 4px rgba(0, 0, 0, 0.18)';
    

  var title = document.createElement('h4');
    // Read as level 3, under the panel's "LAYERS" title (level 2); the tag stays h4 for its styles.
    title.setAttribute('aria-level', '3');
    title.textContent = cat;
    // Balanced margins so vertical centering of the arrow looks correct
    title.style.fontWeight = '500';
    title.style.margin = '2px 0';

    var arrow = document.createElement('span');
    arrow.className = 'category-arrow';
    arrow.setAttribute('aria-hidden','true');
  // Use a down arrow by default; rotate to point up when expanded
  arrow.textContent = '❮';
  // The arrow should sit to the right of the count badge; badge will push it to the far right
  arrow.style.marginLeft = 'auto';
  arrow.style.paddingRight = '16px';
  arrow.style.transition = 'transform 0.2s ease';
  // Rotate around the right-center so the arrow hinges from the right edge
  arrow.style.transformOrigin = '20% 55%'; // vertical-horizontal tweak
  arrow.style.fontSize = '1.2em';
  // Ensure vertical centering relative to header height
  arrow.style.rotate = '-90deg';
  arrow.style.display = 'inline-flex';
  arrow.style.alignItems = 'top';


    // Title + a one-line summary of what the category holds (its subcategories, or its
    // layers when it has none). Built from the same layerCategories data as the panel,
    // so it stays in step automatically when categories or subcategories change.
    var titleWrap = document.createElement('div');
    titleWrap.className = 'category-title-wrap';
    titleWrap.appendChild(title);
    var summaryText = categorySummary(layerCategories[cat]);
    if(summaryText){
      var summary = document.createElement('p');
      summary.className = 'category-summary';
      summary.textContent = summaryText;
      summary.title = summaryText;
      titleWrap.appendChild(summary);
    }
    header.appendChild(titleWrap);
    // Active layers count badge (appears when any checkbox in the category is checked)
    var countSpan = document.createElement('span');
    countSpan.className = 'category-count';
    // Keep the arrow at the far right; place the count slightly left of the arrow
    countSpan.style.marginLeft = 'auto';
    countSpan.style.display = 'none';
    // A true circle for one digit (20x20) that grows into a pill for 10+; flex
    // centring with line-height 1 keeps the number in the middle, whatever its width.
    countSpan.style.boxSizing = 'border-box';
    countSpan.style.minWidth = '20px';
    countSpan.style.height = '20px';
    countSpan.style.padding = '0 6px';
    countSpan.style.alignItems = 'center';
    countSpan.style.justifyContent = 'center';
    countSpan.style.fontVariantNumeric = 'tabular-nums';
    countSpan.style.borderRadius = '9999px';
    countSpan.style.border = '1.5px solid #c99a2e';
    countSpan.style.fontSize = '11px';
    countSpan.style.fontWeight = '600';
    // Attic Ochre outline over a see-through ochre fill, ink text (DESIGN.md accent)
    countSpan.style.color = '#111827';
    countSpan.style.background = 'rgba(201, 154, 46, 0.2)';
    countSpan.style.textAlign = 'center';
    countSpan.style.lineHeight = '1';
    countSpan.setAttribute('aria-hidden','true');
    header.appendChild(countSpan);
    header.appendChild(arrow);

    // Content container (collapsed by default)
    var content = document.createElement('div');
    content.className = 'category-content';
    // Start collapsed: hidden, with smooth transition on expand/collapse
    content.style.display = 'none';
    content.style.overflow = 'hidden';
    content.style.maxHeight = '0';
    content.style.opacity = '0';
    content.style.transition = 'max-height 0.3s ease, opacity 0.2s ease';
    // Accessibility wiring
    var contentId = 'cat-content-' + slugify(cat);
    content.id = contentId;
    header.setAttribute('aria-controls', contentId);
    header.setAttribute('aria-expanded', 'false');

    var catData = layerCategories[cat];
    var rootItems = getCategoryItems(catData);
    if(rootItems.length){
      rootItems.forEach(function(info){
        createLayerRow(info, content, content, countSpan, arrow, null, cat, null);
      });
    }

    var subcategories = normalizeSubcategories(catData);
    Object.keys(subcategories).forEach(function(subcat){
      // Subcategory wrapper
      var subSection = document.createElement('div');
      subSection.className = 'subcategory-section';

      // Subcategory header
      var subHeader = document.createElement('div');
      subHeader.className = 'subcategory-header';
      subHeader.tabIndex = 0;
      subHeader.setAttribute('role','button');
      // Size, indent, fills and hover live in style.css (.subcategory-header)
      subHeader.style.display = 'flex';
      subHeader.style.alignItems = 'center';
      subHeader.style.height = '26px';
      subHeader.style.gap = '8px';
      subHeader.style.cursor = 'pointer';


      var subTitle = document.createElement('h5');
      subTitle.setAttribute('aria-level', '4'); // one level under its category (see the category title)
      subTitle.textContent = subcat;
      subTitle.style.fontSize = '13px';
      subTitle.style.fontWeight = '400';
      subTitle.style.fontStyle = 'italic';
      subTitle.style.letterSpacing = '0.5px';
      subTitle.style.margin = '2px 0';

      var subArrow = document.createElement('span');
      subArrow.className = 'subcategory-arrow';
      subArrow.setAttribute('aria-hidden','true');
      subArrow.textContent = arrow.textContent;
      subArrow.style.marginLeft = 'auto';
      subArrow.style.paddingRight = '12px';
      subArrow.style.transition = 'transform 0.2s ease';
      subArrow.style.transformOrigin = '20% 55%';
      subArrow.style.fontSize = '1.05em';
      subArrow.style.rotate = '-90deg';
      subArrow.style.display = 'inline-flex';
      subArrow.style.alignItems = 'top';

      subHeader.appendChild(subTitle);
      subHeader.appendChild(subArrow);

      // Subcategory content (collapsed by default)
      var subContent = document.createElement('div');
      subContent.className = 'subcategory-content';
      subContent.style.display = 'none';
      subContent.style.overflow = 'hidden';
      subContent.style.maxHeight = '0';
      subContent.style.opacity = '0';
      subContent.style.transition = 'max-height 0.3s ease, opacity 0.2s ease';
      var subContentId = 'subcat-content-' + slugify(cat) + '-' + slugify(subcat);
      subContent.id = subContentId;
      subHeader.setAttribute('aria-controls', subContentId);
      subHeader.setAttribute('aria-expanded', 'false');

      // Build rows into subcategory content
      (subcategories[subcat] || []).forEach(function(info){
        createLayerRow(info, subContent, content, countSpan, arrow, subContent, cat, subcat, subHeader);
      });

      var _subRafId = null;
      function setSubOpen(open){
        if(_subRafId !== null){ cancelAnimationFrame(_subRafId); _subRafId = null; }
        if(open){
          var _p = document.getElementById('layerControl');
          subContent.style.display = 'block';
          void subContent.offsetHeight;
          subContent.style.maxHeight = subContent.scrollHeight + '1px';
          subContent.style.opacity = '1';
          subHeader.classList.add('open');
          subArrow.style.transform = 'rotate(180deg)';
          subHeader.setAttribute('aria-expanded','true');
          subContent.setAttribute('aria-hidden','false');
          // Track expansion frame-by-frame: nudge panel scrollTop upward whenever
          // the growing content would overflow the panel's bottom edge.
          if(_p)(function _track(){
            var _pp = _p.getBoundingClientRect();
            var _cb = subContent.getBoundingClientRect().bottom;
            var _ht = subHeader.getBoundingClientRect().top;
            if(_cb > _pp.bottom - 4){
              var _budget = _ht - _pp.top - 4;
              if(_budget > 0) _p.scrollTop += Math.min(_cb - _pp.bottom + 4, _budget);
            }
            _subRafId = requestAnimationFrame(_track);
          })();
          var onSubExpandEnd = function(e){
            if(e.propertyName === 'max-height'){
              subContent.style.maxHeight = 'none';
              subContent.removeEventListener('transitionend', onSubExpandEnd);
              if(_subRafId !== null){ cancelAnimationFrame(_subRafId); _subRafId = null; }
            }
          };
          subContent.addEventListener('transitionend', onSubExpandEnd);
        } else {
          subContent.style.maxHeight = subContent.scrollHeight + 'px';
          subContent.style.opacity = '1';
          void subContent.offsetHeight;
          subContent.style.maxHeight = '0';
          subContent.style.opacity = '0';
          subHeader.classList.remove('open');
          subArrow.style.transform = 'rotate(0deg)';
          subHeader.setAttribute('aria-expanded','false');
          subContent.setAttribute('aria-hidden','true');
          var onSubEnd = function(e){
            if(e.propertyName === 'max-height'){
              subContent.style.display = 'none';
              subContent.removeEventListener('transitionend', onSubEnd);
            }
          };
          subContent.addEventListener('transitionend', onSubEnd);
        }
      }
      subHeader.addEventListener('click', function(){ setSubOpen(subContent.style.display==='none'); });
      subHeader.addEventListener('keydown', function(e){ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); setSubOpen(subContent.style.display==='none'); } });

      subSection.appendChild(subHeader);
      subSection.appendChild(subContent);
      content.appendChild(subSection);
    });

    // Toggle logic
    var _catRafId = null;
    function setOpen(open){
      if(_catRafId !== null){ cancelAnimationFrame(_catRafId); _catRafId = null; }
      if(open){
        var _p = document.getElementById('layerControl');
        content.style.display = 'block';
        void content.offsetHeight;
        content.style.maxHeight = content.scrollHeight + '1px';
        content.style.opacity = '1';
        header.classList.add('open');
        arrow.style.transform = 'rotate(180deg)';
        header.setAttribute('aria-expanded','true');
        content.setAttribute('aria-hidden','false');
        // Track expansion frame-by-frame: nudge panel scrollTop upward whenever
        // the growing content would overflow the panel's bottom edge.
        if(_p)(function _track(){
          var _pp = _p.getBoundingClientRect();
          var _cb = content.getBoundingClientRect().bottom;
          var _ht = header.getBoundingClientRect().top;
          if(_cb > _pp.bottom - 4){
            var _budget = _ht - _pp.top - 4;
            if(_budget > 0) _p.scrollTop += Math.min(_cb - _pp.bottom + 4, _budget);
          }
          _catRafId = requestAnimationFrame(_track);
        })();
        var onExpandEnd = function(e){
          if(e.propertyName === 'max-height'){
            content.style.maxHeight = 'none';
            content.removeEventListener('transitionend', onExpandEnd);
            if(_catRafId !== null){ cancelAnimationFrame(_catRafId); _catRafId = null; }
          }
        };
        content.addEventListener('transitionend', onExpandEnd);
      } else {
        // Animate from current height to 0, then hide display after transition
        content.style.maxHeight = content.scrollHeight + 'px';
        content.style.opacity = '1';
        // Force reflow then collapse
        void content.offsetHeight;
        content.style.maxHeight = '0';
        content.style.opacity = '0';
        header.classList.remove('open');
        // Default state is pointing down
        arrow.style.transform = 'rotate(0deg)';
        header.setAttribute('aria-expanded','false');
        content.setAttribute('aria-hidden','true');
        var onEnd = function(e){
          if(e.propertyName === 'max-height'){
            content.style.display = 'none';
            content.removeEventListener('transitionend', onEnd);
          }
        };
        content.addEventListener('transitionend', onEnd);
      }
    }
    header.addEventListener('click', function(){ setOpen(content.style.display==='none'); });
    header.addEventListener('keydown', function(e){ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); setOpen(content.style.display==='none'); } });

    // Append to control
    section.appendChild(header);
    section.appendChild(content);
    controlDiv.appendChild(section);
  });
}

// 6. Init
// Ensure geojson styles update when the map zoom or moves (so contour visibility reacts live)
function refreshGeoJSONStyles(){
  var map = getMap(); if(!map) return;
  try{
    Object.keys(AthensGIS.geojsonLayers||{}).forEach(function(k){
      var lyr = AthensGIS.geojsonLayers[k]; if(!lyr) return;
      // If it's a GeoJSON/L.GeoJSON with a style function, call setStyle to re-evaluate styles
      try{ if(typeof lyr.setStyle==='function' && lyr.options && typeof lyr.options.style==='function'){ lyr.setStyle(lyr.options.style); } }catch(e){}
      // If group-like wrapper with internal poly/vec layers, refresh those
      try{ if(lyr._polyLayer && typeof lyr._polyLayer.setStyle==='function' && lyr._polyLayer.options && typeof lyr._polyLayer.options.style==='function'){ lyr._polyLayer.setStyle(lyr._polyLayer.options.style); } }catch(e){}
      try{ if(lyr._vecLayer && typeof lyr._vecLayer.setStyle==='function' && lyr._vecLayer.options && typeof lyr._vecLayer.options.style==='function'){ lyr._vecLayer.setStyle(lyr._vecLayer.options.style); } }catch(e){}
      // For generic LayerGroups, iterate child layers and refresh any with setStyle
      try{ if(typeof lyr.eachLayer==='function'){ lyr.eachLayer(function(s){ try{ if(s && typeof s.setStyle==='function'){ if(s.options && typeof s.options.style==='function') s.setStyle(s.options.style); else s.setStyle(s.options||{}); } }catch(e){} }); } }catch(e){}
    });
  }catch(e){}
}

function ensureGeoJSONStyleRefreshListener(){
  var map = getMap(); if(!map) return;
  if(AthensGIS._layerStyleRefresherAdded) return; AthensGIS._layerStyleRefresherAdded = true;
  map.on('zoomend moveend', function(){ try{ refreshGeoJSONStyles(); }catch(e){} });
}

// Layers the admin dashboard switched off (data/site-state.json, loaded by JS/site-state.js) are
// removed from layerCategories before anything reads it: AthensGIS.layerCategories is the same
// object, so dataset search and the rest see the filtered list too. If the state cannot be read
// (missing file, bad JSON, or nothing within 3 s) siteStateReady gives null and every layer stays.
// AthensGIS.layersReady resolves once this has run; JS/dataset-search.js waits for it.
AthensGIS.layersReady = Promise.all([
  AthensGIS.siteStateReady || Promise.resolve(null),
  AthensGIS.legendsReady || Promise.resolve(false),
  // JS/layer-list.js never rejects; if it ever did, the list counts as missing (the code's list stays) and the
  // switched-off layers below are still removed, instead of the catch below showing every layer, held ones included.
  Promise.resolve(AthensGIS.layerListReady || null).catch(function(){ return null; })
]).then(function(results){
  var state = results[0];
  var list = results[2];
  // The layer list file replaces the list in the code, in the same object, before the layers that are
  // switched off are removed from it. No file, or one that failed the checks, gives null: the code's list stays.
  if(list && typeof AthensGIS.replaceLayerCategories === 'function') AthensGIS.replaceLayerCategories(layerCategories, list);
  var inactive = typeof AthensGIS.inactiveLayerSet === 'function' ? AthensGIS.inactiveLayerSet(state) : {};
  AthensGIS._inactiveLayerSet = inactive;
  if(typeof AthensGIS.filterLayerCategories === 'function') AthensGIS.filterLayerCategories(layerCategories, inactive);
}).catch(function(err){
  console.warn('Layer state not applied, showing every layer:', err);
});

AthensGIS.layersReady.then(function(){
  function start(){ renderLayerControl(); ensureGeoJSONStyleRefreshListener(); }
  if(document.readyState==='loading'){ document.addEventListener('DOMContentLoaded', start); } else { start(); }
});

// === End Layer Control Module ===
