// The "Arcade Basemap": a playful drawing of the street map in the bright daytime colours of a
// video-game map, the fifth row of the BASEMAPS menu (JS/map-init.js). Unlike the other basemaps
// it is not ready-made images: the browser draws OpenFreeMap's street data with MapLibre GL, in
// the colours below.
//
// Nothing here costs a visitor who never picks it. MapLibre GL (about 800 KB), its
// stylesheet and the small plugin that puts it inside the Leaflet map are added to the
// page by load(), the first time the row is chosen - never by index.html.
//
//   AthensGIS.arcadeBasemap.style()    the map style, a new object each call
//   AthensGIS.arcadeBasemap.load(map)   a promise of the one Leaflet layer (not yet on the map)
//   AthensGIS.arcadeBasemap.place(map)  the same, put on the map with its data in - or a failure
//                                       that leaves nothing of it there
//   AthensGIS.arcadeBasemap.exportPalms()  the palm trees for an export (JS/export.js)
(function(){
  'use strict';

  var MAPLIBRE = 'https://unpkg.com/maplibre-gl@4.7.1/dist/';   // the version 3d-viewer.html uses
  var URLS = {
    css: MAPLIBRE + 'maplibre-gl.css',
    maplibre: MAPLIBRE + 'maplibre-gl.js',
    plugin: 'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js'
  };
  var LOAD_TIMEOUT_MS = 15000;

  var ATTRIBUTION = '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; ' +
    '<a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from ' +
    '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

  // === The look ===
  // A bright daytime game map: blue sea, green country, light grey town, near-white roads
  // with cream highways, sand on the beaches. Flat colours, dark labels with a light halo.
  var LAND = '#74a08a';         // open country
  var BUILT = '#a9b0b8';        // built-up areas
  var BUILDING = '#c3c8d0';
  var PARK = '#7a9468';
  var SAND = '#dccfa3';
  var SEA = '#2f92b1';
  var INLAND = '#4fa3bd';       // lakes, rivers, ponds: turquoise
  var ROAD = '#f1f2f5';         // main roads
  var STREET = '#d6d8de';       // side streets
  var HIGHWAY = '#f0e4b4';      // motorways: cream
  var CASING = '#8a939e';       // the thin dark edge that lifts a road off the grey town
  var INK = '#1d2a33';
  var HALO = 'rgba(255, 255, 255, 0.85)';

  var MOTORWAY = ['==', ['get', 'class'], 'motorway'];
  var MAJOR = ['in', ['get', 'class'], ['literal', ['trunk', 'primary', 'secondary']]];
  var MINOR = ['in', ['get', 'class'], ['literal', ['tertiary', 'minor', 'service']]];
  var CASED = ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]];
  var ROUND = { 'line-cap': 'round', 'line-join': 'round' };

  function widthByZoom(at8, at12, at16, at20){
    return ['interpolate', ['exponential', 1.5], ['zoom'], 8, at8, 12, at12, 16, at16, 20, at20];
  }

  function style(){
    var src = 'openmaptiles';
    return {
      version: 8,
      name: 'Arcade',
      sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': LAND } },
        { id: 'landuse-built', type: 'fill', source: src, 'source-layer': 'landuse',
          filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail']]],
          paint: { 'fill-color': BUILT } },
        { id: 'park', type: 'fill', source: src, 'source-layer': 'landcover',
          filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood']]],
          paint: { 'fill-color': PARK } },
        { id: 'sand', type: 'fill', source: src, 'source-layer': 'landcover',
          filter: ['==', ['get', 'class'], 'sand'],
          paint: { 'fill-color': SAND } },
        { id: 'water', type: 'fill', source: src, 'source-layer': 'water',
          paint: { 'fill-color': ['case', ['==', ['get', 'class'], 'ocean'], SEA, INLAND] } },
        { id: 'waterway', type: 'line', source: src, 'source-layer': 'waterway',
          paint: { 'line-color': INLAND, 'line-width': widthByZoom(0.4, 1, 2.5, 6) } },
        { id: 'building', type: 'fill', source: src, 'source-layer': 'building', minzoom: 14,
          paint: { 'fill-color': BUILDING, 'fill-outline-color': '#b0b6bf' } },
        { id: 'road-casing', type: 'line', source: src, 'source-layer': 'transportation',
          filter: CASED, layout: ROUND,
          paint: { 'line-color': CASING, 'line-width': widthByZoom(1.4, 2.6, 8, 26) } },
        { id: 'road-minor', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 12,
          filter: MINOR, layout: ROUND,
          paint: { 'line-color': STREET, 'line-width': widthByZoom(0.3, 0.7, 3.5, 15) } },
        { id: 'road-major', type: 'line', source: src, 'source-layer': 'transportation',
          filter: MAJOR, layout: ROUND,
          paint: { 'line-color': ROAD, 'line-width': widthByZoom(0.8, 1.6, 6, 22) } },
        { id: 'road-motorway', type: 'line', source: src, 'source-layer': 'transportation',
          filter: MOTORWAY, layout: ROUND,
          paint: { 'line-color': HIGHWAY, 'line-width': widthByZoom(0.9, 1.9, 6.5, 23) } },
        { id: 'rail', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 11,
          filter: ['==', ['get', 'class'], 'rail'],
          paint: { 'line-color': '#6f7882', 'line-width': 1, 'line-dasharray': [3, 3] } },
        { id: 'road-label', type: 'symbol', source: src, 'source-layer': 'transportation_name', minzoom: 14,
          layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'],
                    'text-font': ['Noto Sans Regular'], 'text-size': 11 },
          paint: { 'text-color': INK, 'text-halo-color': HALO, 'text-halo-width': 1.5 } },
        { id: 'water-label', type: 'symbol', source: src, 'source-layer': 'water_name',
          layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'],
                    'text-size': 12, 'text-letter-spacing': 0.15 },
          paint: { 'text-color': '#eaf6fa', 'text-halo-color': 'rgba(24, 92, 120, 0.6)', 'text-halo-width': 1 } },
        { id: 'place-label', type: 'symbol', source: src, 'source-layer': 'place',
          layout: { 'text-field': ['get', 'name'],
                    'text-font': ['case', ['in', ['get', 'class'], ['literal', ['city', 'town']]],
                                  ['literal', ['Noto Sans Bold']], ['literal', ['Noto Sans Regular']]],
                    'text-size': ['case', ['==', ['get', 'class'], 'city'], 17,
                                  ['==', ['get', 'class'], 'town'], 14, 12],
                    'text-max-width': 8 },
          paint: { 'text-color': INK, 'text-halo-color': HALO, 'text-halo-width': 2 } }
      ]
    };
  }

  // === Loading, on first use ===
  var cssAdded = false;
  var layer = null;       // the one layer, once made
  var pending = null;     // the load under way, shared by every caller until it settles

  function addCss(){
    if(cssAdded) return;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = URLS.css;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
    cssAdded = true;
  }

  // Adds one script; a tag that failed or was given up on is taken out, so a retry starts clean.
  function addScript(url, tags){
    return new Promise(function(resolve, reject){
      var el = document.createElement('script');
      el.src = url;
      el.crossOrigin = 'anonymous';
      el.onload = function(){ resolve(); };
      el.onerror = function(){
        if(el.parentNode !== null) document.head.removeChild(el);
        reject(new Error('Could not load ' + url));
      };
      tags.push(el);
      document.head.appendChild(el);
    });
  }

  function start(){
    var tags = [];
    var timer = null;
    var done = false;

    var libraries = Promise.resolve().then(function(){
      addCss();
      return window.maplibregl ? null : addScript(URLS.maplibre, tags);
    }).then(function(){
      return (window.L && window.L.maplibreGL) ? null : addScript(URLS.plugin, tags);
    }).then(function(){
      if(done) return null;   // gave up meanwhile: do not build a layer nobody will get
      // MapLibre draws with WebGL and only finds out it is missing when the layer goes onto the
      // map. Ask first, so that a browser without it gets the ordinary "could not be loaded".
      if(!hasWebGL()) throw new Error('This browser cannot draw the Arcade basemap (no WebGL)');
      // preserveDrawingBuffer keeps the drawn picture readable, which the export needs.
      layer = window.L.maplibreGL({
        style: style(),
        attribution: ATTRIBUTION,
        interactive: false,
        // The map takes its upper zoom limit from the basemap on it: the Light and Dark basemaps'
        // own. No minZoom: every option here also reaches MapLibre, which the plugin drives one
        // zoom level under Leaflet's, so a floor of 0 would stop it following the map at zoom 0.
        maxZoom: 20,
        preserveDrawingBuffer: true
      });
      // The export waits while the active basemap's isLoading() is true, as Leaflet's own tile
      // layers have it; this layer answers from the MapLibre map inside it.
      var made = layer;
      made.isLoading = function(){
        var gl = made.getMaplibreMap && made.getMaplibreMap();
        if(!gl) return false;   // not on the map
        return !gl.loaded() || !gl.areTilesLoaded() || gl.isMoving();
      };
      // The plugin reads the credit from its MapLibre map, which is gone when Leaflet asks again
      // on removal - so the credit would never leave the footer. One fixed text, on and off the map.
      made.getAttribution = function(){ return ATTRIBUTION; };
      // Only Leaflet's own tile layers hand their zoom limits to the map; do the same here, so
      // zooming in stops at 20 as on the Light and Dark basemaps.
      var pluginRemove = made.onRemove;
      made.beforeAdd = function(leafletMap){
        if(leafletMap && leafletMap._addZoomLimit) leafletMap._addZoomLimit(made);
      };
      made.onRemove = function(leafletMap){
        if(leafletMap && leafletMap._removeZoomLimit) leafletMap._removeZoomLimit(made);
        return pluginRemove ? pluginRemove.apply(made, arguments) : undefined;
      };
      return layer;
    });

    var timeout = new Promise(function(resolve, reject){
      timer = setTimeout(function(){
        // Whatever is still downloading is dropped; a tag that did arrive stays (its library is usable).
        tags.forEach(function(el){
          el.onload = el.onerror = null;
          var arrived = (el.src === URLS.maplibre) ? !!window.maplibregl : !!(window.L && window.L.maplibreGL);
          if(!arrived) document.head.removeChild(el);
        });
        reject(new Error('The Arcade basemap took too long to load'));
      }, LOAD_TIMEOUT_MS);
    });

    return Promise.race([libraries, timeout]).then(function(result){
      done = true; clearTimeout(timer);
      return result;
    }, function(err){
      done = true; clearTimeout(timer);
      throw err;
    });
  }

  function load(/* map */){
    if(layer) return Promise.resolve(layer);
    if(pending) return pending;
    pending = start().then(function(result){
      pending = null;
      return result;
    }, function(err){
      pending = null;
      throw err;
    });
    return pending;
  }

  function hasWebGL(){
    try {
      var canvas = document.createElement('canvas');
      return !!(canvas.getContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
    } catch(e){
      return false;
    }
  }

  // === Onto the map, safely ===
  // place(map) resolves with the layer on the map and its data in, or rejects with nothing of
  // it left there. The caller (JS/map-init.js) takes the basemap under it off only afterwards.
  var DATA_TIMEOUT_MS = 15000;
  var shownOnce = false;   // its data has arrived at least once this visit
  var placing = null;      // the placing under way, shared by every caller until it settles

  // Takes the layer off the map - also one whose adding threw half-way - and forgets it, so
  // that the next try builds a new one.
  function discard(map){
    var gone = layer;
    layer = null;
    shownOnce = false;
    if(!gone || !map) return;
    try { if(map.hasLayer(gone)) map.removeLayer(gone); } catch(e){ /* a half-added layer cannot be removed the usual way */ }
    // What Leaflet had already done for a layer whose onAdd then threw:
    try { if(gone.getEvents) map.off(gone.getEvents(), gone); } catch(e){}
    try { var c = gone._container; if(c && c.parentNode) c.parentNode.removeChild(c); } catch(e){}
    try { if(map._layers && window.L && window.L.stamp) delete map._layers[window.L.stamp(gone)]; } catch(e){}
    try { if(map._removeZoomLimit) map._removeZoomLimit(gone); } catch(e){}
    try { if(map.attributionControl) map.attributionControl.removeAttribution(ATTRIBUTION); } catch(e){}
  }

  // Resolves when the street data has started to arrive and the map has drawn it. Rejects when
  // the data host does not answer: an error before its first answer, or no answer in time.
  // (A single tile failing later is not a failure of the basemap.)
  function dataArrived(gl){
    return new Promise(function(resolve, reject){
      var answered = false;
      var timer = null;
      function stop(){
        clearTimeout(timer);
        gl.off('sourcedata', onData);
        gl.off('error', onError);
        gl.off('idle', onIdle);
      }
      function onData(e){
        if(e && e.sourceId === 'openmaptiles' && e.sourceDataType === 'metadata') answered = true;
      }
      function onError(){
        if(answered) return;
        stop();
        reject(new Error('The map data could not be loaded'));
      }
      function onIdle(){
        if(!answered) return;
        stop();
        resolve();
      }
      gl.on('sourcedata', onData);
      gl.on('error', onError);
      gl.on('idle', onIdle);
      timer = setTimeout(function(){
        stop();
        reject(new Error('The map data took too long to arrive'));
      }, DATA_TIMEOUT_MS);
    });
  }

  function put(map, made){
    if(map.hasLayer(made)) return made;
    try {
      made.addTo(map);
    } catch(err){
      discard(map);
      throw err;
    }
    if(shownOnce) return made;
    // First time: under wraps until its data is in, so the basemap below stays in view.
    var box = made.getContainer && made.getContainer();
    var gl = made.getMaplibreMap && made.getMaplibreMap();
    if(!gl) return made;
    if(box) box.style.visibility = 'hidden';
    return dataArrived(gl).then(function(){
      shownOnce = true;
      if(box) box.style.visibility = '';
      return made;
    }, function(err){
      discard(map);
      throw err;
    });
  }

  // === The palm trees ===
  // A few palm trees that stand on the footer bar while Arcade is the basemap: a decoration,
  // drawn here (our own shapes), added to the page the first time Arcade is shown. style.css
  // places them and shows them only under body.basemap-arcade, the class JS/map-init.js sets.
  //
  // They move, by style.css alone (no script runs for it): each palm leans from its foot
  // (.palm-sway), its crown nods (.palm-crown), every frond has its own rhythm (.frond), and
  // now and then a gust bends them all (.palm-gust). --t is a part's time for one swing, --d
  // its head start, so that no two parts move in step.
  //
  // They are shaded to read as objects: a trunk that is darker at its foot, with a light edge,
  // a shaded edge and rings; fronds from a dark base to a light tip, each with a midrib; round
  // coconuts. The light comes from the left of the screen. Each picture has its own gradients
  // (ids end in the side), so no id is used twice in the page.
  var palmsAdded = false;
  var EDGE = '#1c4f2d';         // a thin dark edge, so the fronds read on the green map
  var TRUNK_PATH = 'M0 0 C-3 -30 4 -60 8 -86';
  var TRUNK_CURVE = [[0, 0], [-3, -30], [4, -60], [8, -86]];   // the same curve, for the rings

  var SWAY_TIMES = [5.2, 4.4, 5.8, 4.9];     // one per palm, seconds
  var CROWN_TIMES = [3.7, 3.1, 4.1, 3.4];
  var FROND_TIMES = [3.4, 2.9, 3.8, 3.1, 4.2, 3.6, 2.7];
  // The seven fronds, from the top of the trunk (8,-86): [outer curve's control point, tip,
  // inner curve's control point, which green]. The two low ones first, the upright one last.
  var FRONDS = [
    [-10, -84, -22, -64, -8, -78, 'frond-dark'],
    [26, -84, 38, -64, 24, -78, 'frond-dark'],
    [-18, -104, -38, -78, -18, -92, 'frond'],
    [34, -104, 54, -78, 34, -92, 'frond'],
    [-14, -116, -34, -106, -14, -106, 'frond-dark'],
    [30, -116, 50, -106, 30, -106, 'frond-dark'],
    [6, -116, 20, -124, 14, -108, 'frond']
  ];

  function rhythm(time, headStart){
    return ' style="--t:' + time + 's;--d:-' + headStart.toFixed(2) + 's"';
  }

  function stop(offset, colour){
    return '<stop offset="' + offset + '" stop-color="' + colour + '"/>';
  }

  // The gradients of one picture. Fronds: a circle of colour around the top of the trunk, dark
  // at the base of a frond and light at its tip. Trunk: darker at the foot. Coconut: a highlight.
  function defs(side){
    var around = ' gradientUnits="userSpaceOnUse" cx="8" cy="-86" r="62">';
    return '<defs>' +
      '<linearGradient id="arcade-palm-trunk-' + side + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="-86">' +
        stop(0, '#7d5226') + stop(0.55, '#ad7b40') + stop(1, '#c9975a') + '</linearGradient>' +
      '<radialGradient id="arcade-palm-frond-' + side + '"' + around +
        stop(0, '#24753d') + stop(0.5, '#43b061') + stop(1, '#7fe39a') + '</radialGradient>' +
      '<radialGradient id="arcade-palm-frond-dark-' + side + '"' + around +
        stop(0, '#17552b') + stop(0.5, '#2c8a48') + stop(1, '#4fbf6c') + '</radialGradient>' +
      '<radialGradient id="arcade-palm-nut-' + side + '" cx="0.35" cy="0.3" r="0.8">' +
        stop(0, '#a47a48') + stop(1, '#4a3018') + '</radialGradient>' +
      '</defs>';
  }

  // Six rings across the trunk: short strokes at right angles to its curve.
  function rings(){
    var c = TRUNK_CURVE, out = '';
    for(var k = 1; k <= 6; k++){
      var t = k / 7, u = 1 - t;
      var x = u*u*u*c[0][0] + 3*u*u*t*c[1][0] + 3*u*t*t*c[2][0] + t*t*t*c[3][0];
      var y = u*u*u*c[0][1] + 3*u*u*t*c[1][1] + 3*u*t*t*c[2][1] + t*t*t*c[3][1];
      var dx = 3*u*u*(c[1][0]-c[0][0]) + 6*u*t*(c[2][0]-c[1][0]) + 3*t*t*(c[3][0]-c[2][0]);
      var dy = 3*u*u*(c[1][1]-c[0][1]) + 6*u*t*(c[2][1]-c[1][1]) + 3*t*t*(c[3][1]-c[2][1]);
      var len = Math.sqrt(dx*dx + dy*dy) || 1;
      var nx = -dy / len * 2.9, ny = dx / len * 2.9;
      out += '<path class="palm-ring" d="M' + (x - nx).toFixed(1) + ' ' + (y - ny).toFixed(1) +
        ' L' + (x + nx).toFixed(1) + ' ' + (y + ny).toFixed(1) + '" stroke="rgba(70, 40, 12, 0.5)" stroke-width="1.1" stroke-linecap="round"/>';
    }
    return out;
  }

  // One palm, its foot at 0,0, about 125 tall. n: which of the four it is (its timings).
  // mirrored: it ends up mirrored on screen - the gust has to turn it the other way round, and
  // its light edge is on the other side of its own drawing.
  function palm(transform, n, mirrored, side){
    var lit = mirrored ? 1 : -1;
    var fronds = '';
    for(var i = 0; i < FRONDS.length; i++){
      var f = FRONDS[i];
      fronds += '<g class="frond"' + rhythm(FROND_TIMES[i] + n * 0.2, 0.3 + i * 0.47 + n * 0.21) + '>' +
        '<path d="M8 -86 Q' + f[0] + ' ' + f[1] + ' ' + f[2] + ' ' + f[3] + ' Q' + f[4] + ' ' + f[5] + ' 8 -86Z"' +
          ' fill="url(#arcade-palm-' + f[6] + '-' + side + ')" stroke="' + EDGE + '" stroke-width="1.2" stroke-linejoin="round"/>' +
        '<path class="frond-rib" d="M8 -86 Q' + ((f[0] + f[4]) / 2) + ' ' + ((f[1] + f[5]) / 2) + ' ' + f[2] + ' ' + f[3] + '"' +
          ' fill="none" stroke="rgba(230, 255, 225, 0.45)" stroke-width="0.9" stroke-linecap="round"/>' +
        '</g>';
    }
    var nut = ' r="3.2" fill="url(#arcade-palm-nut-' + side + ')" stroke="#3a2512" stroke-width="0.6"/>';
    return '<g class="palm' + (mirrored ? ' mirrored' : '') + '" transform="' + transform + '">' +
      '<g class="palm-gust" style="--d:' + (n * 0.18).toFixed(2) + 's">' +
      '<g class="palm-sway"' + rhythm(SWAY_TIMES[n], 0.5 + n * 1.3) + '>' +
      '<path d="' + TRUNK_PATH + '" fill="none" stroke="#5e3d1c" stroke-width="8.5" stroke-linecap="round"/>' +
      '<path d="' + TRUNK_PATH + '" fill="none" stroke="url(#arcade-palm-trunk-' + side + ')" stroke-width="6" stroke-linecap="round"/>' +
      '<path class="trunk-shade" transform="translate(' + (-lit * 1.7) + ' 0)" d="' + TRUNK_PATH + '" fill="none" stroke="rgba(60, 30, 5, 0.3)" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path class="trunk-light" transform="translate(' + (lit * 1.4) + ' 0)" d="' + TRUNK_PATH + '" fill="none" stroke="rgba(255, 236, 200, 0.42)" stroke-width="1.5" stroke-linecap="round"/>' +
      rings() +
      '<g class="palm-crown"' + rhythm(CROWN_TIMES[n], 0.2 + n * 0.9) + '>' +
      fronds +
      '<circle cx="5" cy="-84"' + nut + '<circle cx="11" cy="-82"' + nut +
      '</g></g></g></g>';
  }

  // Two palms of different heights, the second drawn mirrored. The right-hand group is the same
  // picture mirrored as a whole (by style.css in the page, by its own style in an export) -
  // which is why "mirrored on screen" swaps there. name: what the gradient ids end in.
  // style: an inline style for the picture, for the copy that style.css does not reach.
  function palmGroup(side, name, style){
    var right = side === 'right';
    var first = right ? 2 : 0;
    return '<svg class="palms-' + side + '"' + (style ? ' style="' + style + '"' : '') +
      ' viewBox="-45 -130 170 130" xmlns="http://www.w3.org/2000/svg" focusable="false">' +
      defs(name) +
      palm('translate(0 0)', first, right, name) +
      palm('translate(78 0) scale(-0.7 0.7)', first + 1, !right, name) + '</svg>';
  }

  // The palms for an export made on this basemap: a still copy that JS/export.js stands at the
  // foot of the map frame. Its own class, so none of the swaying rules reach it (an export is
  // a picture), and its own inline placement: the left group clear of the scale bar in the
  // frame's bottom-left corner, the right group in the bottom-right corner.
  function exportPalms(){
    var box = document.createElement('div');
    box.className = 'arcade-palms-export';
    box.setAttribute('aria-hidden', 'true');
    box.setAttribute('style', 'position:absolute;left:0;right:0;bottom:0;height:0;pointer-events:none');
    var stand = 'position:absolute;bottom:0;height:150px;';
    box.innerHTML = palmGroup('left', 'export-left', stand + 'left:250px') +
      palmGroup('right', 'export-right', stand + 'right:14px;transform:scaleX(-1)');
    return box;
  }

  function addPalms(){
    if(palmsAdded || !document.body) return;
    var box = document.createElement('div');
    box.className = 'arcade-palms';
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = palmGroup('left', 'left') + palmGroup('right', 'right');
    document.body.appendChild(box);
    palmsAdded = true;
  }

  function place(map){
    if(placing) return placing;
    placing = load(map).then(function(made){
      return put(map, made);
    }).then(function(made){
      placing = null;
      addPalms();
      return made;
    }, function(err){
      placing = null;
      throw err;
    });
    return placing;
  }

  window.AthensGIS = window.AthensGIS || {};
  window.AthensGIS.arcadeBasemap = { style: style, load: load, place: place, exportPalms: exportPalms, ATTRIBUTION: ATTRIBUTION, URLS: URLS };
})();
