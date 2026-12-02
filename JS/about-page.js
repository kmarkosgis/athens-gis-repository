// About page (about.html): the scroll pieces, the How it's built stepper, the categories row, Using the map and the
// 3D Viewer / Route shade figures. Built from the design mockup v10 (docs/superpowers/mockups/about-redesign/).
function readData(n){ return Promise.resolve(window.ABOUT_DATA[n]); }

(function(){
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function clamp(v,a,b){ return Math.min(b===undefined?1:b, Math.max(a===undefined?0:a, v)); }
  function ease(t){ return t<.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2; }
  function seg(p,a,b){ return clamp((p-a)/(b-a)); }
  function trackP(el){ var r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); }

  var bar = document.getElementById('bar'), track = document.getElementById('top'),
      media = document.getElementById('heroMedia'), copy = document.getElementById('heroCopy'),
      cue = document.getElementById('cue');
  var brand = bar.querySelector('.brand'), acts = bar.querySelector('.actions');
  function compactW(){ return brand.offsetWidth + acts.offsetWidth + 28 + 16 + 11 + 2; }
  // Wordmark: spread line 2 so its visible width equals line 1 (fonts and breakpoints change widths).
  var wm1 = brand.querySelector('.wm-1'), wm2 = brand.querySelector('.wm-2');
  function fitWordmark(){
    if (!wm1 || !wm2) return;
    wm2.style.removeProperty('--ls');
    var lsA = parseFloat(getComputedStyle(wm1).letterSpacing) || 0,
        lsB = parseFloat(getComputedStyle(wm2).letterSpacing) || 0,
        visA = wm1.getBoundingClientRect().width - lsA,
        visB = wm2.getBoundingClientRect().width - lsB,
        gaps = wm2.textContent.length - 1;
    if (gaps > 0) wm2.style.setProperty('--ls', (lsB + (visA - visB) / gaps) + 'px');
  }
  fitWordmark();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function(){ fitWordmark(); dispatchEvent(new Event('resize')); });
  addEventListener('resize', fitWordmark);
  // Keyboard users who tab into the compact bar get the full section nav straight away.
  var barFocus = false;
  // Only keyboard focus opens it (:focus-visible); a mouse click or tap on the compact bar must not.
  bar.addEventListener('focusin', function(e){
    var kb = true;
    try { kb = e.target.matches(':focus-visible'); } catch (err) {}
    if (kb && !barFocus) { barFocus = true; onScroll(); }
  });
  bar.addEventListener('focusout', function(e){ if (!bar.contains(e.relatedTarget)) { barFocus = false; onScroll(); } });

  /* ---------- statement words ---------- */
  var w = document.getElementById('words');
  (function split(node){
    Array.from(node.childNodes).forEach(function(n){
      if (n.nodeType === 3) {
        var frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(function(t){
          if (!t || /^\s+$/.test(t)) frag.appendChild(document.createTextNode(t));
          else { var s = document.createElement('span'); s.className = 'w'; s.textContent = t; frag.appendChild(s); }
        });
        n.replaceWith(frag);
      } else split(n);
    });
  })(w);
  var words = w.querySelectorAll('.w'), maxLit = 0;

  /* ---------- THE CITY: scroll-driven map ---------- */
  var city = { el: document.getElementById('the-city'), ready:false, rings:[] };
  var cityMap = new maplibregl.Map({
    container:'cityMap', interactive:false, attributionControl:false, fadeDuration:0,
    style:{version:8, sources:{esri:{type:'raster', tileSize:256, maxzoom:19,
      tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}']}},
      layers:[{id:'bg',type:'background',paint:{'background-color':'#0b1d3a'}},{id:'esri',type:'raster',source:'esri',paint:{'raster-brightness-max':.92,'raster-saturation':-.05}}]},
    center:[24.2,38.3], zoom:5.5
  });
  var cityFill = document.getElementById('cityFill'), cityLine = document.getElementById('cityLine'),
      marker = document.getElementById('cityMarker'), lblG = document.getElementById('lblGreece'), lblA = document.getElementById('lblAttica');
  var ACROPOLIS = [23.7257, 37.9715];
  function cams(){
    var pad = isNarrow() ? {top:80, bottom:Math.round(innerHeight * 0.5), left:24, right:24} : {top:90, bottom:50, right:50, left: Math.min(560, innerWidth*0.42)};
    return {
      greece: cityMap.cameraForBounds([[19.4,34.8],[29.7,41.8]], {padding:pad}),
      attica: cityMap.cameraForBounds([[22.85,35.82],[24.15,38.40]], {padding:pad}),
      athens: cityMap.cameraForBounds([[23.64,37.92],[23.82,38.03]], {padding:pad})
    };
  }
  function lerpCam(a,b,t){
    if (!a || !b) return undefined;   // a camera can be undefined while the canvas is too small to fit its bounds
    var z = a.zoom + (b.zoom-a.zoom)*t, S = Math.pow(2, b.zoom-a.zoom);
    var u = Math.abs(S-1) < 1e-6 ? t : (Math.pow(2, z-a.zoom)-1)/(S-1);
    var A = maplibregl.MercatorCoordinate.fromLngLat(a.center), B = maplibregl.MercatorCoordinate.fromLngLat(b.center);
    var c = new maplibregl.MercatorCoordinate(A.x+(B.x-A.x)*u, A.y+(B.y-A.y)*u).toLngLat();
    return {center:c, zoom:z};
  }
  var cityState = {draw:0, line:1, fill:0, gDraw:0, gOp:1, gFill:0};
  var greeceLine = document.getElementById('greeceLine'), greeceFill = document.getElementById('greeceFill');
  city.grings = [];
  function ringsPath(rings){
    var d = '';
    rings.forEach(function(r){ r.forEach(function(c,i){ var pt = cityMap.project(c); d += (i?'L':'M') + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1); }); d += 'Z'; });
    return d;
  }
  function drawOutline(){
    if (city.grings.length) {
      var gd = cityState.gOp > 0 ? ringsPath(city.grings) : '';
      greeceLine.setAttribute('d', gd); greeceFill.setAttribute('d', gd);
      if (gd) {
        var GL = greeceLine.getTotalLength();
        greeceLine.style.strokeDasharray = GL; greeceLine.style.strokeDashoffset = (GL * (1 - cityState.gDraw)).toFixed(1);
        greeceLine.style.opacity = cityState.gDraw > 0 ? cityState.gOp : 0;
        greeceFill.style.fillOpacity = (0.10 * cityState.gFill * cityState.gOp).toFixed(3);
      }
    }
    if (!city.rings.length) return;
    var d = '';
    city.rings.forEach(function(r){ r.forEach(function(c,i){ var pt = cityMap.project(c); d += (i?'L':'M') + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1); }); d += 'Z'; });
    cityFill.setAttribute('d', d); cityLine.setAttribute('d', d);
    var L = cityLine.getTotalLength();
    cityLine.style.strokeDasharray = L; cityLine.style.strokeDashoffset = (L * (1 - cityState.draw)).toFixed(1);
    cityLine.style.opacity = cityState.draw > 0 ? cityState.line : 0;
    cityFill.style.fillOpacity = (0.16 * cityState.fill).toFixed(3);
    var m = cityMap.project(ACROPOLIS); marker.style.left = m.x + 'px'; marker.style.top = m.y + 'px';
    var g = cityMap.project([22.3, 39.4]); lblG.style.left = g.x + 'px'; lblG.style.top = g.y + 'px';
    var a = cityMap.project([23.35, 38.25]); lblA.style.left = a.x + 'px'; lblA.style.top = a.y + 'px';
  }
  cityMap.on('move', drawOutline);
  cityMap.on('load', function(){
    readData('attica').then(function(gj){
      city.rings = gj.geometry.coordinates.map(function(poly){ return poly[0]; });
      city.ready = true; updateCity();
    });
    readData('greece').then(function(gj){
      city.grings = gj.geometry.coordinates.map(function(poly){ return poly[0]; });
      updateCity();
    });
    city.ready = true; updateCity();
  });
  function updateCity(){
    if (!city.ready) return;
    var p = trackP(city.el);
    if (reduce) p = [0, .34, .67, 1].reduce(function(best,v){ return Math.abs(v-p) < Math.abs(best-p) ? v : best; }, 0);
    var C = cams(), cam;
    // Greece: the country's outline traces itself as the section slides in and finishes while the first card is read
    var rt = city.el.getBoundingClientRect(), q = clamp((innerHeight - rt.top) / innerHeight);
    cityState.gDraw = reduce ? 1 : ease(clamp(seg(q, .35, 1) * .7 + seg(p, 0, .07) * .3));
    cityState.gFill = seg(p, .03, .08);
    cityState.gOp = 1 - seg(p, .12, .22);
    if (p < .10) cam = C.greece;
    else if (p < .26) cam = lerpCam(C.greece, C.attica, ease(seg(p,.10,.26)));
    else if (p < .50) cam = C.attica;
    else if (p < .76) cam = lerpCam(C.attica, C.athens, ease(seg(p,.50,.76)));
    else cam = C.athens;
    cityState.draw = reduce ? (p >= .34 && p < .9 ? 1 : 0) : ease(seg(p,.24,.46));
    cityState.fill = seg(p,.40,.48) * (1 - seg(p,.56,.68));
    cityState.line = 1 - seg(p,.62,.74);
    // cameraForBounds returns undefined while the canvas is too small to fit a bound (mid-resize).
    if (cam) cityMap.jumpTo(cam);
    marker.style.opacity = seg(p,.72,.80).toFixed(2);
    lblG.style.opacity = (cityState.gDraw * (1 - seg(p,.10,.16))).toFixed(2);
    lblA.style.opacity = (seg(p,.40,.46) * (1 - seg(p,.52,.58))).toFixed(2);
    drawOutline();
  }

  /* ---------- STORY: scattered sources -> one map ---------- */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent){ var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  var ICON = {
    db:'<ellipse cx="18" cy="8" rx="12" ry="4.5" fill="#fff" stroke="#374151" stroke-width="1.6"/><path d="M6 8v20c0 2.5 5.4 4.5 12 4.5s12-2 12-4.5V8" fill="none" stroke="#374151" stroke-width="1.6"/><path d="M6 15c0 2.5 5.4 4.5 12 4.5s12-2 12-4.5M6 22c0 2.5 5.4 4.5 12 4.5s12-2 12-4.5" fill="none" stroke="#374151" stroke-width="1.2"/>',
    raster:'<g stroke="#fff" stroke-width="1"><rect x="4" y="4" width="9" height="9" fill="#3f7d33"/><rect x="13" y="4" width="9" height="9" fill="#8a6d00"/><rect x="22" y="4" width="9" height="9" fill="#3f7d33" opacity=".6"/><rect x="4" y="13" width="9" height="9" fill="#c99a2e"/><rect x="13" y="13" width="9" height="9" fill="#3f7d33" opacity=".8"/><rect x="22" y="13" width="9" height="9" fill="#4682b4"/><rect x="4" y="22" width="9" height="9" fill="#4682b4" opacity=".7"/><rect x="13" y="22" width="9" height="9" fill="#c99a2e" opacity=".7"/><rect x="22" y="22" width="9" height="9" fill="#3f7d33"/></g>',
    svc:'<circle cx="18" cy="18" r="13" fill="#fff" stroke="#374151" stroke-width="1.6"/><ellipse cx="18" cy="18" rx="6" ry="13" fill="none" stroke="#374151" stroke-width="1.2"/><path d="M5 18h26M7.5 11h21M7.5 25h21" stroke="#374151" stroke-width="1.2"/>',
    sheet:'<rect x="5" y="4" width="26" height="28" rx="3" fill="#fff" stroke="#3f7d33" stroke-width="1.6"/><path d="M5 11h26M5 18h26M5 25h26M14 4v28M23 4v28" stroke="#3f7d33" stroke-width="1"/>',
    doc:'<path d="M8 3h14l7 7v23H8z" fill="#fff" stroke="#b3261e" stroke-width="1.6"/><path d="M22 3v7h7" fill="none" stroke="#b3261e" stroke-width="1.4"/><text x="18.5" y="26" text-anchor="middle" font-size="8" font-weight="700" fill="#b3261e">PDF</text>',
    feed:'<circle cx="9" cy="27" r="3" fill="#374151"/><path d="M6 17a13 13 0 0 1 13 13M6 9a21 21 0 0 1 21 21" fill="none" stroke="#374151" stroke-width="2.2" stroke-linecap="round"/>',
    zip:'<path d="M4 9h11l3 3h14v18H4z" fill="#f8f0dc" stroke="#b08420" stroke-width="1.6"/><path d="M18 14v14" stroke="#b08420" stroke-width="2" stroke-dasharray="2 2"/>',
    api:'<text x="18" y="25" text-anchor="middle" font-size="20" font-weight="700" fill="#4682b4" font-family="Consolas,monospace">{ }</text>'
  };
  var SRC = [
    {n:'OpenStreetMap',        f:'PBF · Overpass',     crs:'WGS 84',    t:'db',     x:180, y:92,  r:-6},
    {n:'Copernicus Land',      f:'GeoTIFF',            crs:'EPSG:3035', t:'raster', x:520, y:64,  r:4},
    {n:'Hellenic Cadastre',    f:'WMS',                crs:'EGSA87',    t:'svc',    x:890, y:96,  r:-3},
    {n:'RAE',                  f:'web GIS',            crs:'EGSA87',    t:'svc',    x:1075,y:178, r:5},
    {n:'ELSTAT · Eurostat',    f:'XLSX tables',        crs:'no geometry', t:'sheet', x:1050,y:300, r:-4},
    {n:'Ministry of Environment', f:'WMS · SHP',       crs:'EGSA87',    t:'svc',    x:350, y:180, r:5},
    {n:'OASA · STASY',         f:'GTFS feed',          crs:'WGS 84',    t:'feed',   x:150, y:318, r:3},
    {n:'Region of Attica',     f:'PDF plans · SHP',    crs:'EGSA87',    t:'doc',    x:240, y:520, r:-4},
    {n:'USGS',                 f:'GeoJSON API',        crs:'WGS 84',    t:'api',    x:600, y:565, r:2},
    {n:'EEA · Natura 2000',    f:'GeoPackage',         crs:'EPSG:3035', t:'db',     x:870, y:548, r:-5},
    {n:'EFFIS',                f:'Shapefile (zip)',    crs:'WGS 84',    t:'zip',    x:1020,y:440, r:6}
  ];
  var sc = document.getElementById('scatter'), scTrack = document.getElementById('scatterTrack'), scCap = document.getElementById('scatterCap');
  var CX = 600, CY = 318;
  var gLines = el('g', {}, sc), gItems = el('g', {}, sc);
  SRC.forEach(function(s){
    s.line = el('path', {fill:'none', stroke:'#b08420', 'stroke-width':1.6, 'stroke-opacity':.8}, gLines);
    var g = el('g', {}, gItems); s.g = g;
    el('rect', {x:-118, y:-31, width:236, height:62, rx:12, fill:'#fff', stroke:'rgba(55,65,81,.22)', filter:'drop-shadow(0 2px 4px rgba(0,0,0,.12))'}, g);
    var ic = el('g', {transform:'translate(-108,-18)'}, g); ic.innerHTML = ICON[s.t];
    var t1 = el('text', {x:-62, y:-5, 'font-size':14, 'font-weight':600, fill:'#111827'}, g); t1.textContent = s.n;
    var t2 = el('text', {x:-62, y:15, 'font-size':12.5, fill:'#4b5563', 'class':'fmt-t'}, g); t2.textContent = s.f + ' · ' + s.crs;
  });
  // The destination: a simplified map of Attica (the repository's own boundary). Each source lands on the part of
  // the region its data describes and leaves a dot behind.
  var hub = el('g', {}, sc);
  sc.insertBefore(hub, gLines);
  var hubPath = el('path', {fill:'#374151', stroke:'#c99a2e', 'stroke-width':2.2, 'stroke-linejoin':'round'}, hub);
  var hubInset = el('g', {}, hub);
  var hubLab = el('text', {x:CX, y:600, 'text-anchor':'middle', fill:'#111827'}, sc);
  var gDots = el('g', {}, sc);
  var TGT = [[23.735,37.985],[23.90,37.92],[23.70,38.005],[23.32,38.08],[23.645,37.945],[23.70,38.17],[23.77,38.00],[23.82,38.05],[23.58,38.13],[23.80,37.945],[23.93,38.20]];
  var proj = null;
  SRC.forEach(function(s, i){ s.tx = CX; s.ty = CY; s.dot = el('circle', {r:6, fill:'#c99a2e', stroke:'#fff', 'stroke-width':2, opacity:0}, gDots); });
  // After landing, four well-spread sources keep a name beside their dot (the cards themselves fade as they land,
  // so they never pile up on the map).
  var DOT_LABEL = { 'OpenStreetMap': 1, 'RAE': 1, 'USGS': 1, 'EFFIS': 1 };
  SRC.forEach(function(s){
    if (!DOT_LABEL[s.n]) return;
    s.lab = el('text', {'font-size':13, 'font-weight':600, fill:'#111827', opacity:0, 'paint-order':'stroke', stroke:'#fff', 'stroke-width':4, 'stroke-linejoin':'round'}, gDots);
    s.lab.textContent = s.n;
  });
  readData('attica').then(function(gj){
    // Mainland, Saronic islands and Hydra at full size; Kythira and Antikythera (far to the south) in an inset at the same scale.
    var all = gj.geometry.coordinates.map(function(pl){ return pl[0]; });
    var rings = all.filter(function(r){ return r.every(function(c){ return c[1] > 37.0; }); });
    var south = all.filter(function(r){ return r.every(function(c){ return c[1] <= 37.0; }); });
    function bbox(rs){ var b = [1e9, 1e9, -1e9, -1e9]; rs.forEach(function(r){ r.forEach(function(c){ b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); }); }); return b; }
    var k = Math.cos(38 * Math.PI / 180), B = bbox(rings), x0 = B[0], y1 = B[3];
    var W = 500, H = 400, s = Math.min(W / ((B[2] - B[0]) * k), H / (B[3] - B[1])), mw = (B[2] - B[0]) * k * s, mh = (B[3] - B[1]) * s;
    var ox = CX + 60 - mw / 2, oy = 262 - mh / 2;
    proj = function(c){ return [ox + (c[0] - x0) * k * s, oy + (y1 - c[1]) * s]; };
    function pathOf(rs, pj){ return rs.map(function(r){ return r.map(function(c, i){ var p = pj(c); return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('') + 'Z'; }).join(''); }
    hubPath.setAttribute('d', pathOf(rings, proj));
    if (south.length) {
      var SB = bbox(south), iw = (SB[2] - SB[0]) * k * s, ih = (SB[3] - SB[1]) * s, ix = ox - iw - 70, iy = oy + mh - ih - 6;
      var ipj = function(c){ return [ix + (c[0] - SB[0]) * k * s, iy + (SB[3] - c[1]) * s]; };
      el('rect', {x:(ix - 14).toFixed(1), y:(iy - 14).toFixed(1), width:(iw + 28).toFixed(1), height:(ih + 28).toFixed(1), rx:10, fill:'none', stroke:'rgba(55,65,81,.35)', 'stroke-dasharray':'4 4'}, hubInset);
      el('path', {d:pathOf(south, ipj), fill:'#374151', stroke:'#c99a2e', 'stroke-width':2.2, 'stroke-linejoin':'round'}, hubInset);
      var it = el('text', {x:(ix + iw / 2).toFixed(1), y:(iy - 22).toFixed(1), 'text-anchor':'middle', 'font-size':12, fill:'#4b5563'}, hubInset); it.textContent = 'Kythira · Antikythera';
    }
    var ly = oy + mh + 40;
    hubLab.innerHTML = '<tspan x="' + CX + '" y="' + ly.toFixed(0) + '" font-size="17" font-weight="600" letter-spacing="5">ATTICA</tspan><tspan x="' + CX + '" dy="24" font-size="16">All data on one map</tspan>';
    SRC.forEach(function(src, i){
      var p = proj(TGT[i]); src.tx = p[0]; src.ty = p[1]; src.dot.setAttribute('cx', p[0].toFixed(1)); src.dot.setAttribute('cy', p[1].toFixed(1));
      if (src.lab) { var left = p[0] < CX + 20; src.lab.setAttribute('x', (p[0] + (left ? -11 : 11)).toFixed(1)); src.lab.setAttribute('y', (p[1] + 4).toFixed(1)); src.lab.setAttribute('text-anchor', left ? 'end' : 'start'); }
    });
    updateScatter();
  });
  function updateScatter(){
    var p = (reduce || isNarrow()) ? 1 : trackP(scTrack);
    var gather = ease(seg(p, .32, .80)), lineDraw = seg(p, .16, .42), hubIn = ease(seg(p, .10, .40));
    SRC.forEach(function(s, i){
      var jitter = (1 - seg(p, 0, .3)) * 6 * Math.sin(i * 1.7 + p * 9);
      var x = s.x + (s.tx - s.x) * gather, y = s.y + (s.ty - s.y) * gather + jitter;
      var sc2 = 1 - 0.8 * gather, rot = s.r * (1 - gather);
      s.g.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') rotate(' + rot.toFixed(2) + ') scale(' + sc2.toFixed(3) + ')');
      s.g.setAttribute('opacity', (1 - seg(p, .50, .64)).toFixed(2));   // gone before the cards reach the map
      var mx = (x + s.tx) / 2, my = (y + s.ty) / 2 - 30;
      s.line.setAttribute('d', 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + s.tx.toFixed(1) + ' ' + s.ty.toFixed(1));
      var L = s.line.getTotalLength(); s.line.style.strokeDasharray = L; s.line.style.strokeDashoffset = (L * (1 - lineDraw)).toFixed(1);
      s.line.setAttribute('stroke-opacity', (0.8 * (1 - seg(p, .52, .66))).toFixed(2));
      s.dot.setAttribute('opacity', seg(p, .54 + i * .01, .62 + i * .01).toFixed(2));
      if (s.lab) s.lab.setAttribute('opacity', seg(p, .66, .74).toFixed(2));
    });
    hub.setAttribute('opacity', (0.25 + 0.75 * hubIn).toFixed(2));
    hubLab.setAttribute('opacity', seg(p, .72, .82).toFixed(2));
    scCap.innerHTML = p < .5 ? '<b>Before:</b> eleven publishers, ten formats, three coordinate systems.' : '<b>After:</b> all data on one map of Attica, with one description for every layer.';
  }

  /* ---------- HOW IT'S BUILT: scroll-driven swim lanes ---------- */
  var N = [
    {id:'repo',  x:144,y:72, w:200,h:50, lane:'admin', t:'GitHub repository', s:'The site’s code', c:'index.html · JS/ · tools/', d:'The code of the main map, the About page, the 3D Viewer and the build tools. Changes pushed here go live through GitHub Pages.', k:'athens-gis-repository · branch main'},
    {id:'admin', x:144,y:241,w:200,h:80, lane:'admin', t:'Admin dashboard', s:'Where the owner runs the site', c:'writes to R2 · starts jobs', d:'The owner uploads layer files, writes the news, switches layers off and edits legends here. The map never calls the dashboard: it only reads the files the dashboard leaves on R2.', k:'separate app · writes site-state.json, legends.json, data files'},
    {id:'actions',x:144,y:550,w:200,h:50, lane:'admin', t:'GitHub Actions', s:'Builds tiles for big files', c:'build-pmtiles.yml', d:'Started by the dashboard when an uploaded GeoJSON or JSON is 1 MB or more. It reads the file from R2, makes the tiled copy and stores it beside the original.', k:'tools/tile-one.mjs · tippecanoe 2.49.0'},
    {id:'tools', x:144,y:860,w:200,h:50, lane:'admin', t:'Offline build tools', s:'Search manifest, all tiles', c:'tools/build-pmtiles.mjs', d:'Rebuilds every tiled copy and the dataset manifest that the search box reads, straight from the layer list in the code so the two never drift apart.', k:'build-pmtiles.mjs · bump-versions.mjs'},
    {id:'pages', x:440,y:72, w:220,h:50, lane:'cloud', t:'GitHub Pages', s:'Serves athensgis.gr', c:'index.html · style.css · JS/', d:'Hosts the page, the stylesheet and the scripts. The domain’s DNS runs on Cloudflare.', k:'CNAME athensgis.gr · ?v= hashes force fresh copies'},
    {id:'cdn',   x:440,y:128,w:220,h:40, lane:'cloud', t:'Libraries & basemaps', s:'Leaflet, PMTiles, Fuse.js…', c:'unpkg · jsDelivr · cdnjs', d:'Leaflet, Turf, PMTiles, Fuse.js, JSZip and FileSaver come from public CDNs. Basemap tiles come from CARTO, OpenStreetMap and Esri.', k:'leaflet@1.9.4 · pmtiles@3.2.0 · fuse.js 7.0.0'},
    {id:'rstate',x:440,y:212,w:220,h:40, lane:'cloud', file:1, t:'site-state.json', s:'News + switched-off layers', c:'announcements · inactiveLayers', d:'Written by the admin dashboard. Holds the announcements for the news box and the list of layers the owner switched off.', k:'data/site-state.json'},
    {id:'rleg',  x:440,y:270,w:220,h:40, lane:'cloud', file:1, t:'legends.json', s:'Colours and classes', c:'replaces built-in legends', d:'Written by the admin dashboard. When it is valid, its legends replace the ones built into the code.', k:'data/legends.json'},
    {id:'rlayers',x:440,y:480,w:220,h:40,lane:'cloud', file:1, t:'Layer files', s:'GeoJSON / JSON', c:'data/<Category>/<name>.geojson', d:'The original data of every vector layer. Small layers are drawn from these directly; every download uses them.', k:'fetched with cache: no-cache'},
    {id:'rpm',   x:440,y:550,w:220,h:40, lane:'cloud', file:1, t:'Tiled copies', s:'For files of 1 MB or more', c:'<name>.pmtiles', d:'Pre-simplified vector tiles stored beside the big layer files. The map reads only the tiles it needs, a few kilobytes at a time.', k:'HTTP range requests · built by tippecanoe'},
    {id:'rras',  x:440,y:620,w:220,h:40, lane:'cloud', file:1, t:'Raster images', s:'GeoTIFF', c:'data/…/*.tif', d:'Grid layers such as population density or tree cover. Downloaded as they are.', k:'drawn by georaster-layer-for-leaflet'},
    {id:'rtxt',  x:440,y:690,w:220,h:40, lane:'cloud', file:1, t:'Layer descriptions', s:'One text file per layer', c:'info/<Category>/<Layer>.txt', d:'Description, source, coverage, date and keywords for each layer. Shown in Layer information, scored for the metadata score, searched, and packed into every download.', k:'parsed by metadata-score.js and dataset-search.js'},
    {id:'rman',  x:440,y:860,w:220,h:40, lane:'cloud', file:1, t:'Dataset manifest', s:'Fields, values, extents', c:'data/dataset-manifest.json', d:'Every layer’s fields, attribute values, feature count and extent, computed in advance, so search finds values in layers nobody has opened yet.', k:'built by tools/build-pmtiles.mjs'},
    {id:'load',  x:698,y:72, w:180,h:50, t:'Page loads', s:'HTML, styles, scripts', c:'defer · window.AthensGIS', d:'The page sets up one shared state object (open layers, opacities, draw order) before any script runs, then the local scripts load in order.', k:'AthensGIS = {geojsonLayers, activeLayerOrder, …}'},
    {id:'map',   x:892,y:72, w:180,h:50, t:'Map opens on Athens', s:'Light basemap, zoom 12', c:'map-init.js', d:'Leaflet draws the map over Athens with the light basemap, the zoom buttons, the basemap switcher and a live scale label.', k:'L.map(…).setView([37.98, 23.72], 12)'},
    {id:'welcome',x:1086,y:72,w:180,h:50, t:'Welcome & tour', s:'Every visit · 5-step tour', c:'welcome.js · tour.js', d:'A welcome window opens on every visit. “Take the tour” starts five short tasks: switch on three layers, search, change opacity or draw order, download and cite.', k:'native <dialog> · showModal()'},
    {id:'bstate',x:698,y:212,w:180,h:50, t:'Read site state', s:'Waits up to 3 seconds', c:'site-state.js', d:'Fetches the dashboard’s site-state.json. If it is missing, invalid or slower than 3 seconds, the page carries on as if nothing was switched off.', k:'AthensGIS.siteStateReady · never rejects'},
    {id:'bleg',  x:698,y:270,w:180,h:50, t:'Read legends', s:'Waits up to 3 seconds', c:'legend.js', d:'Fetches legends.json. A valid file replaces the built-in legends; otherwise the built-in ones stay.', k:'AthensGIS.legendsReady'},
    {id:'hide',  x:892,y:212,w:180,h:50, t:'Drop hidden layers', s:'Before the panel is built', c:'filterLayerCategories()', d:'Layers the owner switched off are removed from the layer list. Empty groups disappear. Search and this About page use the same list.', k:'keyed by each layer’s data file'},
    {id:'news',  x:1280,y:212,w:180,h:50, t:'News box', s:'The admin’s announcements', c:'announcement.js', d:'Shows the announcements from site-state.json, newest first, until the visitor closes it.', k:'state.announcements → #announcement-box'},
    {id:'panel', x:1086,y:241,w:180,h:50, t:'Layer panel', s:'Categories, subcategories, layers', c:'renderLayerControl()', d:'The panel is built once both files are read: count badges, Terrain and Shaded Relief on top, and the 5 layers this browser opened most recently.', k:'AthensGIS.layersReady → renderLayerControl()'},
    {id:'tick',  x:698,y:330,w:180,h:50, t:'Visitor ticks a layer', s:'A spinner starts', c:'change → AbortController', d:'Ticking a layer starts a spinner and its own cancellable request. Unticking cancels it and frees the memory.', k:'createLayerRow() change handler'},
    {id:'dec',   x:698,y:420,w:170,h:64, shape:'diamond', t:'Which file?', s:'size and type', c:'info.file', d:'The layer list says which file renders the layer: a plain GeoJSON, a .pmtiles copy for big files, or a GeoTIFF raster.', k:'isPmtilesFile(file) · info.type === "raster"'},
    {id:'small', x:892,y:480,w:180,h:50, t:'Small file', s:'Downloaded whole', c:'indexLayerData()', d:'The whole file is downloaded once and indexed; only the features in view are drawn, refreshed as the map moves.', k:'loadLayerData() → getViewportData()'},
    {id:'tiled', x:892,y:550,w:180,h:50, t:'Big file', s:'Only the tiles in view', c:'pmtiles-loader.js', d:'Only the tiles that cover the screen are fetched and decoded, at the detail that suits the zoom.', k:'getFeaturesForBounds() · 150 ms debounce'},
    {id:'raster',x:892,y:620,w:180,h:50, t:'Raster', s:'Libraries load on demand', c:'georaster + GeoTIFF', d:'The raster libraries load the first time a raster is switched on, then the GeoTIFF is read and drawn.', k:'georaster 1.6.0'},
    {id:'render',x:1086,y:550,w:180,h:50, t:'One renderer', s:'Polygons, lines, points', c:'createLayerFromGeoJSON()', d:'All three paths end here, so styling, clicks, legends and highlights work the same for every layer.', k:'panes: vector-bottom / vector-line / vector-top'},
    {id:'legend',x:1280,y:470,w:180,h:50, t:'Legend bar', s:'Colours from legends.json', c:'updateLegendBar()', d:'The legend for every open layer, merged by title.', k:'window.legendConfigs'},
    {id:'onmap', x:1280,y:550,w:180,h:50, t:'On the map', s:'Clusters when zoomed out', c:'clusters < 1:30,000', d:'Polygons at the back, lines in the middle, points in front. Dense point layers cluster until the map is closer than 1:30,000.', k:'CLUSTER_MAX_SCALE_DENOM = 30000'},
    {id:'info',  x:1280,y:640,w:180,h:50, t:'Layer information', s:'Description + metadata score', c:'metadata-score.js', d:'The layer’s description file fills the Layer information box with its metadata score: 0 to 100 for how well the layer is documented and offered.', k:'scoreLayer() · five classes, Bad to Excellent'},
    {id:'tools2',x:892,y:770,w:180,h:50, t:'Shape the view', s:'Basemap, opacity, filter…', c:'draw-order · layer-filter', d:'Basemaps, opacity, draw order, layer colour, attribute filters, zoom to selected layers and the distance measure.', k:'utils.js · draw-order.js · layer-filter.js · measure.js'},
    {id:'click', x:1086,y:770,w:180,h:50, t:'Click a feature', s:'Highlighted on the map', c:'onEachFeature → click', d:'Clicking a feature highlights it. Clicking a cluster zooms in on it; clicking a raster shows the cell value.', k:'applyHighlightOverlay()'},
    {id:'attr',  x:1280,y:770,w:180,h:50, t:'Attributes box', s:'Every field of the feature', c:'buildPropertyTable()', d:'All the feature’s fields, in up to three columns when they do not fit.', k:'#infoContent · info-box.js'},
    {id:'search',x:698,y:860,w:180,h:50, t:'Search box', s:'Names, descriptions, values', c:'dataset-search.js', d:'Finds layers by name, category, description or attribute value. Picking one switches it on, opens its group and flies the map to it.', k:'Fuse.js 7.0.0 · waits for layersReady'},
    {id:'zip',   x:698,y:950,w:180,h:50, t:'Download ZIP', s:'Data + description', c:'JSZip', d:'The layer’s original data and its description in one ZIP.', k:'downloadLayerAsZip() · <Layer>.zip'},
    {id:'export',x:892,y:950,w:180,h:50, t:'Export map', s:'Image with legend & locator', c:'export.js', d:'Turns the current view into a page image with the layers, legend, Attica locator and scale.', k:'leaflet-easyprint'},
    {id:'cite',  x:1086,y:950,w:180,h:50, t:'Cite', s:'Seven citation styles', c:'citation.js', d:'APA, Chicago, MLA, ASA, IEEE, Vancouver and BibTeX, built from CITATION.cff, with a copy button.', k:'DOI 10.5281/zenodo.18727779'},
    {id:'v3d',   x:1280,y:950,w:180,h:50, t:'3D Viewer', s:'Opens in a new tab', c:'3d-viewer.html', d:'The separate 3D map of central Athens: buildings, trees, terrain, sun, shadows and route shade.', k:'header .page-btn → 3d-viewer.html'}
  ];
  var NI = {}; N.forEach(function(n){ NI[n.id] = n; });
  var E = [
    {id:'e1', d:'M244,212 H330', to:'rstate', lab:'writes', lx:287,ly:206, admin:1},
    {id:'e2', d:'M244,270 H330', to:'rleg', lab:'writes', lx:287,ly:264, admin:1},
    {id:'e3', d:'M226,281 C226,420 268,480 330,480', to:'rlayers', lab:'uploads', lx:262,ly:400, admin:1},
    {id:'e4', d:'M144,281 V525', to:'actions', lab:'file ≥ 1 MB: build', lx:136,ly:420, anchor:'end', admin:1},
    {id:'e5', d:'M330,486 C292,492 262,526 244,538', to:'actions', lab:'reads', lx:300,ly:524, admin:1},
    {id:'e6', d:'M244,562 H330', to:'rpm', lab:'stores tiles', lx:287,ly:580, admin:1},
    {id:'e7', d:'M550,72 H608', to:'load', lab:'serves', lx:579,ly:66},
    {id:'e8', d:'M550,124 C584,124 592,90 608,86', to:'load'},
    {id:'e9', d:'M550,136 H892 V97', to:'map', lab:'basemap tiles', lx:742,ly:150},
    {id:'e10',d:'M788,72 H802', to:'map'},
    {id:'e11',d:'M982,72 H996', to:'welcome'},
    {id:'e12',d:'M698,97 V187', to:'bstate', lab:'asks R2', lx:706,ly:146, anchor:'start'},
    {id:'e13',d:'M550,212 H608', to:'bstate'},
    {id:'e14',d:'M788,212 H802', to:'hide'},
    {id:'e15',d:'M760,187 V166 H1280 V187', to:'news', lab:'announcements', lx:1180,ly:160},
    {id:'e16',d:'M550,270 H608', to:'bleg'},
    {id:'e17',d:'M788,270 C900,270 930,256 996,256', to:'panel', lab:'legends', lx:900,ly:282},
    {id:'e18',d:'M982,212 C990,212 990,226 996,226', to:'panel'},
    {id:'e19',d:'M1086,266 C1086,318 920,330 788,330', to:'tick', lab:'visitor ticks', lx:1000,ly:318},
    {id:'e20',d:'M698,355 V388', to:'dec'},
    {id:'e21',d:'M783,420 C796,420 796,470 802,470', to:'small'},
    {id:'e22',d:'M783,420 C796,420 796,540 802,540', to:'tiled'},
    {id:'e23',d:'M783,420 C796,420 796,610 802,610', to:'raster'},
    {id:'e24',d:'M550,490 H802', to:'small', lab:'whole file', lx:690,ly:484},
    {id:'e25',d:'M550,560 H802', to:'tiled', lab:'tiles in view', lx:690,ly:554},
    {id:'e26',d:'M550,630 H802', to:'raster', lab:'GeoTIFF', lx:690,ly:624},
    {id:'e27',d:'M982,480 C990,480 990,540 996,540', to:'render'},
    {id:'e28',d:'M982,550 H996', to:'render'},
    {id:'e29',d:'M982,620 C990,620 990,560 996,560', to:'render'},
    {id:'e30',d:'M1176,550 H1190', to:'onmap'},
    {id:'e31',d:'M1176,540 C1183,540 1183,470 1190,470', to:'legend'},
    {id:'e32',d:'M1176,560 C1183,560 1183,640 1190,640', to:'info'},
    {id:'e33',d:'M550,690 H1280 V665', to:'info', lab:'description', lx:1010,ly:684},
    {id:'e34',d:'M1086,575 V745', to:'click', lab:'click', lx:1094,ly:728, anchor:'start'},
    {id:'e35',d:'M1176,770 H1190', to:'attr'},
    {id:'e36',d:'M930,745 C930,660 1040,640 1066,575', to:'render', lab:'restyles', lx:962,ly:648},
    {id:'e37',d:'M550,860 H608', to:'search', lab:'reads', lx:579,ly:854},
    {id:'e39',d:'M608,872 H600 V342 H608', to:'tick', lab:'switches the layer on', lx:592,ly:778, rot:1},
    {id:'e40',d:'M520,902 V950 H608', to:'zip', lab:'GeoJSON + .txt', lx:560,ly:944},
    {id:'e41',d:'M244,72 H330', to:'pages', lab:'deploys', lx:287,ly:66, admin:1},
    {id:'e42',d:'M244,860 H330', to:'rman', lab:'builds', lx:287,ly:854, admin:1}
  ];
  var EI = {}; E.forEach(function(e){ EI[e.id] = e; });
  var S0 = [
    {t:'Before anyone visits: the admin dashboard', short:'The dashboard', kicker:'Prologue',
     p:'The site is run from an admin dashboard. From there the owner uploads layer files, writes the news, switches layers off and edits the legend colours. The map never talks to the dashboard directly: it reads the files the dashboard leaves on Cloudflare R2. Upload a file of 1 MB or more and the dashboard also asks GitHub to build a tiled copy of it.',
     h:['Writes <code>site-state.json</code> and <code>legends.json</code> to the R2 bucket.','Uploads layer files to <code>data/&lt;Category&gt;/</code>; a file of 1 MB or more starts the <b>Build PMTiles</b> job.','The job builds the tiles with tippecanoe and writes <code>&lt;name&gt;.pmtiles</code> beside the original.'],
     nodes:['admin','rstate','rleg','rlayers','actions','rpm'], stops:['e1','e2','e3','e4','e5','e6']},
    {t:'A visitor arrives', short:'A visitor arrives', kicker:'Scene 2',
     p:'GitHub Pages sends the page; the map libraries and basemap tiles come from their own servers. The map opens over Athens with the light basemap, and a welcome window offers a five-step tour of the site.',
     h:['An inline script creates <code>window.AthensGIS</code> before anything else runs; the local scripts follow with <code>defer</code>.','<code>map-init.js</code>: Leaflet centred on 37.98, 23.72 at zoom 12.','<code>welcome.js</code> opens a native <code>&lt;dialog&gt;</code> on every visit.'],
     nodes:['pages','cdn','load','map','welcome'], stops:['e7','e8','e10','e9','e11']},
    {t:'The page reads the admin’s settings', short:'Settings arrive', kicker:'Scene 3',
     p:'Before the layer panel appears, the page reads the two files the dashboard wrote. Layers the owner switched off are taken out, the news box shows the latest announcements, and the dashboard’s legends replace the built-in ones. If a file is missing or takes longer than 3 seconds, the page carries on without it.',
     h:['<code>site-state.js</code> fetches with a 3 s timeout; <code>siteStateReady</code> never rejects.','<code>filterLayerCategories()</code> removes the switched-off layers. Search and the About page see the same list.','<code>layersReady</code> waits for both files, then <code>renderLayerControl()</code> builds the panel.'],
     nodes:['load','rstate','bstate','hide','news','rleg','bleg','panel'], stops:['e12','e13','e14','e18','e15','e16','e17']},
    {t:'Switching a layer on', short:'Switching a layer on', kicker:'Scene 4',
     p:'When the visitor ticks a layer, the page decides how to fetch it. A small file is downloaded whole. A big file has a tiled copy, so only the tiles on screen are fetched. A raster first loads the libraries that can draw it. All three end in the same renderer, while the legend and the layer’s description load alongside.',
     h:['Each tick gets its own <code>AbortController</code>; unticking cancels the request.','Big files: <code>pmtiles-loader.js</code> reads tiles by HTTP range requests, 150 ms after the map stops moving.','<code>createLayerFromGeoJSON()</code> splits polygons, lines and points into three panes.'],
     nodes:['panel','tick','dec','small','tiled','raster','rlayers','rpm','rras','render','onmap','legend','info','rtxt'],
     stops:['e19','e20','e21','e24','e27','e30','e22','e25','e28','e23','e26','e29','e31','e33']},
    {t:'Exploring the map', short:'Exploring', kicker:'Scene 5',
     p:'Clicking a feature highlights it and lists all its fields in the Attributes box. A cluster zooms in when clicked, and a raster shows the value of the cell. The toolbar and the layer rows reshape the view: basemap, opacity, draw order, colour, filters, zoom to the selected layers, and measuring distances.',
     h:['Feature click → <code>buildPropertyTable()</code> → <code>#infoContent</code>.','<code>draw-order.js</code> reorders layers within polygons, lines or points.','<code>layer-filter.js</code> shows only features with one attribute value.'],
     nodes:['render','click','attr','tools2','onmap'], stops:['e34','e35','e36']},
    {t:'Finding a layer', short:'Finding a layer', kicker:'Scene 6',
     p:'The search box looks through layer names, categories, descriptions and attribute values, even in layers that have never been opened. Picking a result switches the layer on, opens its group in the panel and flies the map to it.',
     h:['<code>dataset-search.js</code> indexes the layer list and each layer’s <code>.txt</code>, then adds fields and values from <code>dataset-manifest.json</code>.','Fuse.js does the fuzzy matching.'],
     nodes:['rman','search','tick','dec'], stops:['e37','e39','e20']},
    {t:'Taking it with you', short:'Taking it with you', kicker:'Scene 7',
     p:'Download packs the layer’s data and its description into one ZIP. Export turns the current view into an image with legend, locator and scale. Cite gives the reference in seven styles, and the 3D Viewer button opens the 3D map of Athens in a new tab.',
     h:['<code>downloadLayerAsZip()</code> fetches the original GeoJSON (never the tiles) and its <code>.txt</code>.','<code>citation.js</code> reads <code>CITATION.cff</code>.','The 3D Viewer is a separate page with its own scripts in <code>code_3D/</code>.'],
     nodes:['zip','export','cite','v3d','rlayers','rtxt'], stops:['e40','#export','#cite','#v3d']},
    {t:'Behind the scenes', short:'Behind the scenes', kicker:'Epilogue',
     p:'Three places keep the site running. GitHub holds the code and serves the page. Cloudflare R2 holds every data file and the dashboard’s settings. GitHub Actions and the offline tools turn big files into tiles and keep the search manifest up to date.',
     h:['<code>athensgis.gr</code> → GitHub Pages; <code>data.athensgis.gr</code> → Cloudflare R2.','<code>tools/bump-versions.mjs</code> rewrites the <code>?v=</code> stamps so browsers fetch fresh scripts.'],
     nodes:['repo','pages','cdn','tools','rman','actions','rpm','admin'], stops:['e41','e7','e6','e42']}
  ];
  // Visitor's path first; the admin and server scenes only with "Technical details".
  function scn(o, t, sh, p, isTech){ return {t:t, short:sh, p:p || o.p, h:o.h, nodes:o.nodes, stops:o.stops, tech:!!isTech}; }
  var S = [
    scn(S0[1], 'You open the map', 'Open the map', 'The page arrives from GitHub Pages, and the map libraries and basemap tiles come from their own servers. The map opens over Athens on the light basemap, and a welcome window offers a five-step tour.'),
    scn(S0[3], 'You switch a layer on', 'Switch a layer on', 'Tick a layer and the page works out how to fetch it. A small file is downloaded whole. A big one has a tiled copy, so only the part on screen is fetched, again after every pan or zoom. A grid layer first loads the code that can draw it. All three are drawn the same way, while the legend and the layer’s description load alongside.'),
    scn(S0[4], 'You explore it', 'Explore'),
    scn(S0[5], 'You find a layer by searching', 'Search'),
    scn(S0[6], 'You download and cite it', 'Download and cite'),
    scn(S0[0], 'Behind the scenes: the admin dashboard', 'The dashboard', null, true),
    scn(S0[2], 'The page reads the dashboard’s settings', 'Settings', null, true),
    scn(S0[7], 'Where everything lives', 'Where it lives', null, true)
  ];
  var hf = document.getElementById('hf'), hfPin = document.getElementById('hfPin'), hfBlock = document.getElementById('hfBlock');
  var gE = document.getElementById('hfEdges'), gN = document.getElementById('hfNodes'), tech = false;
  E.forEach(function(e){
    var g = el('g', {'class':'hf-edge' + (e.admin ? ' admin' : '')}, gE);
    e.path = el('path', {d:e.d, 'marker-end':'url(#hfArr)'}, g);
    if (e.lab) { var a = {x:e.lx, y:e.ly, 'text-anchor':e.anchor || 'middle'}; if (e.rot) a.transform = 'rotate(-90 ' + e.lx + ' ' + e.ly + ')'; el('text', a, g).textContent = e.lab; }
    e.g = g;
  });
  N.forEach(function(n){
    var g = el('g', {'class':'hf-node' + (n.lane === 'admin' ? ' admin' : ''), tabindex:'-1', role:'button', 'aria-label':n.t + ': ' + n.s + '. Show details.'}, gN);
    var x0 = n.x - n.w/2, y0 = n.y - n.h/2;
    if (n.shape === 'diamond') {
      el('polygon', {'class':'box', points:[n.x,y0, n.x+n.w/2,n.y, n.x,y0+n.h, n.x-n.w/2,n.y].join(' ')}, g);
      el('text', {'class':'t', x:n.x, y:n.y-3, 'text-anchor':'middle'}, g).textContent = n.t;
      n.sub = el('text', {'class':'s', x:n.x, y:n.y+14, 'text-anchor':'middle'}, g);
    } else {
      el('rect', {'class':'box', x:x0, y:y0, width:n.w, height:n.h, rx:9}, g);
      el('rect', {'class':'bar', x:x0, y:y0+6, width:4, height:n.h-12, rx:2}, g);
      var single = n.h <= 40;
      var tt = el('text', {'class':'t', x:x0+14, y:single ? n.y-2 : n.y-4}, g); tt.textContent = n.t;
      n.sub = el('text', {'class':'s', x:x0+14, y:single ? n.y+14 : n.y+15}, g);
      if (n.h > 60) tt.setAttribute('y', n.y - 8);
    }
    n.g = g;
    g.addEventListener('click', function(){ showDetail(n); });
    g.addEventListener('keydown', function(ev){ if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); showDetail(n); } });
  });
  function setSubs(){ N.forEach(function(n){ n.sub.textContent = tech ? n.c : n.s; n.sub.setAttribute('class', tech ? 's code' : 's'); }); }
  S.forEach(function(s){
    var x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
    s.nodes.forEach(function(id){ var n = NI[id]; x1 = Math.min(x1, n.x-n.w/2); y1 = Math.min(y1, n.y-n.h/2); x2 = Math.max(x2, n.x+n.w/2); y2 = Math.max(y2, n.y+n.h/2); });
    var bw = Math.max(760, (x2-x1)+92), bh = Math.max(520, (y2-y1)+96), cx = (x1+x2)/2, cy = (y1+y2)/2 - 6;
    // Keep the camera inside the drawing (0..1400 × 0..990): centring alone showed empty space above the top
    // lanes and cut the boxes at the right edge in half.
    bw = Math.min(bw, 1400); bh = Math.min(bh, 990);
    var bx = Math.max(0, Math.min(1400 - bw, cx - bw/2)), by = Math.max(0, Math.min(990 - bh, cy - bh/2));
    s.box = [bx, by, bw, bh];
  });
  var vbNow = [0, 0, 1400, 990], anim = 0, cur = 0, played = false;
  var scenesEl = document.getElementById('hfScenes'), listEl = document.getElementById('hfList');
  var prevBtn = document.getElementById('hfPrev'), nextBtn = document.getElementById('hfNext');
  function shown(){ return S.filter(function(s){ return tech || !s.tech; }); }
  function renderSteps(){
    var sc = shown(); scenesEl.innerHTML = ''; listEl.innerHTML = '';
    sc.forEach(function(s, i){
      var li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.innerHTML = '<b>' + (i+1) + '</b>' + s.short; b.title = s.t;
      b.addEventListener('click', function(){ go(i, true); });
      li.appendChild(b); scenesEl.appendChild(li);
      listEl.insertAdjacentHTML('beforeend', '<li><h4>' + s.t + '</h4><p>' + s.p + '</p></li>');
    });
  }
  function stopTarget(st){ return st.charAt(0) === '#' ? st.slice(1) : EI[st].to; }
  function go(i, run){
    var sc = shown(); cur = Math.max(0, Math.min(sc.length - 1, i)); var s = sc[cur];
    document.getElementById('hfTitle').textContent = s.t;
    document.getElementById('hfText').textContent = s.p;
    document.getElementById('hfHoodList').innerHTML = s.h.map(function(x){ return '<li>' + x + '</li>'; }).join('');
    document.getElementById('hfCount').textContent = (cur + 1) + ' of ' + sc.length;
    prevBtn.disabled = cur === 0; nextBtn.disabled = cur === sc.length - 1;
    Array.prototype.forEach.call(scenesEl.querySelectorAll('button'), function(b, j){ if (j === cur) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    hf.classList.add('dim');
    N.forEach(function(n){ var on = s.nodes.indexOf(n.id) !== -1; n.g.classList.toggle('on', on); n.g.classList.remove('hit'); n.g.setAttribute('tabindex', on ? '0' : '-1'); });
    var act = {}; s.stops.forEach(function(st){ if (st.charAt(0) !== '#') act[st] = 1; });
    E.forEach(function(e){ var on = !!act[e.id]; e.g.classList.toggle('on', on); e.path.setAttribute('marker-end', on ? (e.admin ? 'url(#hfArrAdmin)' : 'url(#hfArrOn)') : 'url(#hfArr)'); });
    if (run) play(s);
  }
  // The step's box, grown to the stage's own proportions (so the SVG fills the stage with no empty bands) and kept
  // inside the drawing.
  var hfStage = hf.parentNode;
  function fitStage(box){
    var sw = hfStage.clientWidth, sh = hfStage.clientHeight;
    if (!sw || !sh) return box;
    var ar = sw / sh, w = box[2], h = box[3], cx = box[0] + w / 2, cy = box[1] + h / 2;
    if (w / h < ar) w = h * ar; else h = w / ar;
    if (w > 1400) { w = 1400; h = w / ar; }
    if (h > 990) { h = 990; w = Math.min(1400, h * ar); }
    var x = Math.max(0, Math.min(1400 - w, cx - w / 2)), y = Math.max(0, Math.min(990 - h, cy - h / 2));
    return [x, y, w, h];
  }
  // One authored moment per step: the camera settles on the step's part of the diagram, then the pin walks its arrows.
  function play(s){
    cancelAnimationFrame(anim);
    var from = vbNow.slice(), to = fitStage(s.box), t0 = performance.now(), CAM = reduce ? 0 : 650, STEP = 800, k = s.stops.length;
    function frame(now){
      var e = now - t0, ct = CAM ? Math.min(1, e / CAM) : 1, ce = 1 - Math.pow(1 - ct, 3);
      vbNow = from.map(function(v, j){ return v + (to[j] - v) * ce; });
      hf.setAttribute('viewBox', vbNow.map(function(v){ return v.toFixed(1); }).join(' '));
      if (reduce) { s.stops.forEach(function(st){ NI[stopTarget(st)].g.classList.add('hit'); }); hfPin.setAttribute('opacity', 0); return; }
      var pe = e - CAM; if (pe < 0) { anim = requestAnimationFrame(frame); return; }
      var prog = pe / STEP, idx = Math.floor(prog), tt = prog - idx;
      for (var j = 0; j < Math.min(idx, k); j++) NI[stopTarget(s.stops[j])].g.classList.add('hit');
      if (idx < k) {
        var st = s.stops[idx];
        if (st.charAt(0) === '#') { var n = NI[st.slice(1)]; place(n.x, n.y - n.h/2 - 2, Math.min(1, tt * 2)); }
        else { var ed = EI[st], L = ed.len || (ed.len = ed.path.getTotalLength()), pt = ed.path.getPointAtLength(ease(tt) * L); place(pt.x, pt.y, 1); }
        anim = requestAnimationFrame(frame);
      } else hfPin.setAttribute('opacity', 0);
    }
    anim = requestAnimationFrame(frame);
  }
  function place(x, y, o){ hfPin.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ')'); hfPin.setAttribute('opacity', o); }
  prevBtn.addEventListener('click', function(){ go(cur - 1, true); });
  nextBtn.addEventListener('click', function(){ go(cur + 1, true); });
  hfBlock.addEventListener('keydown', function(ev){
    if (ev.target.tagName === 'INPUT') return;
    if (ev.key === 'ArrowRight') { ev.preventDefault(); go(cur + 1, true); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); go(cur - 1, true); }
  });
  var hfDetail = document.getElementById('hfDetail'), laneName = {admin:'ADMIN SIDE', cloud:'CLOUD', browser:'YOUR BROWSER'};
  function showDetail(n){
    document.getElementById('hfWhere').textContent = laneName[n.lane || 'browser'] + (n.file ? ' · FILE ON R2' : '');
    document.getElementById('hfDT').textContent = n.t;
    document.getElementById('hfDP').textContent = n.d;
    document.getElementById('hfDC').innerHTML = '<code>' + n.k.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</code>';
    hfDetail.hidden = false;
  }
  document.getElementById('hfX').addEventListener('click', function(){ hfDetail.hidden = true; });
  document.addEventListener('keydown', function(ev){ if (ev.key === 'Escape') hfDetail.hidden = true; });
  document.getElementById('hfTech').addEventListener('change', function(){
    var was = shown()[cur]; tech = this.checked;
    document.getElementById('hfHood').classList.toggle('on', tech); setSubs(); renderSteps();
    var idx = shown().indexOf(was); go(idx < 0 ? 0 : idx, true);
  });
  setSubs(); renderSteps(); go(0, false);
  new IntersectionObserver(function(es, ob){ if (es[0].isIntersecting && !played) { played = true; play(shown()[cur]); ob.disconnect(); } }, {threshold:.35}).observe(hfBlock);

  /* ---------- CATEGORIES: one full-width image each ---------- */
  var CAT = [
    {n:'Transportation Systems', c:26, img:'transport', subs:['Road network','Road transport','Rail transport'], ex:'Metro, tram and suburban railway lines and stations, OASA bus and trolleybus routes and stops, traffic lights, toll stations, AI traffic cameras and traffic accidents 2023–2025.', src:'OpenStreetMap, OASA, STASY, Elliniko Metro, Hellenic Train, Ministry of Digital Governance', bg:'OASA bus and trolleybus routes with the metro, tram and railway lines'},
    {n:'Urban Planning and Land Cover', c:15, img:'urban', subs:['Cadastral parcels (KAEK)','Land cover','Public spaces'], ex:'Land cover and land use (2018, 2021), building height, tree cover density, the Athens urban plan, parcels, parks, gardens, playgrounds and archaeological sites.', src:'Hellenic Cadastre, Copernicus Land Monitoring Service, City of Athens, OpenStreetMap', bg:'Land cover and land use (2021)'},
    {n:'Points of Interest', c:13, img:'poi', subs:['City services','Commerce','Education','Entertainment','Healthcare'], ex:'Banks, police stations, EV charging, supermarkets, schools, universities, cinemas, theatres, restaurants, bars and cafés, hospitals and pharmacies.', src:'OpenStreetMap, National School Network, Electro-mobility Register', bg:'Restaurants, bars and cafés in the centre'},
    {n:'Administrative Boundaries', c:10, img:'admin', subs:['Regions of Greece','Regional units of Attica','Municipalities'], ex:'The regions of Greece, the eight regional units of Attica and the municipal communities of Athens.', src:'gov.gr, Region of Attica, City of Athens', bg:'The regional units of Attica'},
    {n:'Environment', c:10, img:'environment', subs:['Geology','Hydrology','Protection zones','Trees and vegetation'], ex:'Soil groups, rivers and streams, Natura 2000 sites, dominant leaf type, trees and the vegetation index.', src:'SoilGrids, Ministry of Environment and Energy, European Environment Agency, USGS', bg:'Natura 2000 sites with rivers and streams'},
    {n:'Natural Hazards', c:7, img:'hazards', subs:['Wildfires','Earthquakes','Floods'], ex:'Wildfires 2015–2025, earthquakes 2006–2026, seismic hazard zones, flood-risk zones for 50, 100 and 1000 years, and flood events.', src:'EFFIS, USGS, Greek Seismic Code (EAK), Ministry of Environment and Energy', bg:'Wildfire perimeters, 2015–2025'},
    {n:'Population and social conditions', c:7, img:'population', subs:['Population census','Employment'], ex:'The 2011 and 2021 censuses, population density, employment, unemployment and the economically inactive.', src:'ELSTAT, Region of Attica, Eurostat', bg:'Population density, 2021 census'},
    {n:'Terrain and relief', c:2, img:'terrain', subs:['Terrain','Shaded relief'], ex:'An elevation model of Attica and its shaded relief, on top of the layer panel.', src:'Elevation model of Attica', bg:'Shaded relief of Attica'},
    {n:'Energy', c:1, img:'energy', subs:['Wind'], ex:'Wind farms in and around Attica.', src:'Regulatory Authority for Energy (RAE)', bg:'Wind farm turbines west of Athens, each one shown'}
  ];
  var catsTrack = document.getElementById('catsTrack'), catsSticky = document.getElementById('catsSticky'), catsRow = document.getElementById('catsRow'), catDots = [], catCur = -1, catsHint, catPanels = [];
  var lastModel = null, catRail;
  var GENERAL_CAT = 'Terrain and relief';   // the chart script's name for the layers outside the categories
  (function(){
    var top = document.createElement('div'); top.className = 'cats-top';
    top.innerHTML = '<h3>The categories</h3><div class="side"><span class="cats-hint">Keep scrolling <svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div class="cats-rail"></div></div>';
    catsSticky.insertBefore(top, catsRow);
    catRail = top.querySelector('.cats-rail'); catsHint = top.querySelector('.cats-hint');
    var cap = document.createElement('div'); cap.className = 'cats-cap'; cap.textContent = 'Images rendered from the main map on the light basemap · © CARTO, OpenStreetMap contributors'; catsSticky.appendChild(cap);
    catPanels = catsRow.children;
    // Until the live list arrives: the known categories, without counts.
    buildCatPanels(CAT.map(function(c){ return { n: c.n, c: null, subs: c.subs, info: c }; }));
  })();
  // One panel per category. Counts and subcategories are live (about:layer-model); the image, the summary and
  // the sources come from CAT for the categories it knows. A category it does not know gets a plain panel that
  // lists its layers. Names from the layer list are written as text.
  function buildCatPanels(list){
    catsRow.textContent = ''; catRail.textContent = ''; catDots = []; catCur = -1;
    function t(tag, cls, text){ var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
    list.forEach(function(c){
      var info = c.info, panel = t('section', 'cat-panel');
      panel.setAttribute('aria-label', c.n);
      var pic = t('div', 'pic' + (info ? '' : ' pic-none'));
      if (info) { pic.setAttribute('role', 'img'); pic.setAttribute('aria-label', info.bg); pic.style.backgroundImage = 'url(images/about/cat-' + info.img + '.webp)'; }
      else { pic.setAttribute('aria-hidden', 'true'); pic.appendChild(t('span', null, c.n)); }
      panel.appendChild(pic);
      var card = t('div', 'card-glass');
      card.appendChild(t('h3', null, c.n));
      if (c.c != null && c.n === GENERAL_CAT) card.appendChild(t('p', 'cat-meta', 'General layers, outside the categories · ' + c.c + (c.c === 1 ? ' layer' : ' layers')));
      else if (c.c != null) card.appendChild(t('p', 'cat-meta', c.c + (c.c === 1 ? ' layer' : ' layers') + (c.subs.length ? ' · ' + c.subs.length + (c.subs.length === 1 ? ' subcategory' : ' subcategories') : '')));
      if (c.subs.length) { var subs = t('div', 'subs'); c.subs.forEach(function(s){ subs.appendChild(t('span', null, s)); }); card.appendChild(subs); }
      if (info) {
        card.appendChild(t('p', null, info.ex));
        var src = t('p', 'cat-src'); src.appendChild(t('b', null, 'Main sources: ')); src.appendChild(document.createTextNode(info.src)); card.appendChild(src);
        card.appendChild(t('p', 'cat-img', 'Image: ' + info.bg + ', on the main map.'));
      } else if (c.layers) {
        card.appendChild(t('p', null, 'Layers: ' + c.layers.slice(0, 12).join(', ') + (c.layers.length > 12 ? ' and ' + (c.layers.length - 12) + ' more' : '') + '.'));
      }
      panel.appendChild(card);
      catsRow.appendChild(panel);
      var dot = t('i'); dot.title = c.n; catRail.appendChild(dot); catDots.push(dot);
    });
    catsTrack.style.height = (list.length * 70 + 30) + 'vh';
    if (narrowQ) updateCats();   // narrowQ is set further down; on the first build the scroll loop does this
  }
  // F5: bring a category's panel into view. On a desktop the row is driven by the vertical scroll, so scroll to
  // the point of the track where that panel is centred; on phones the panels are stacked.
  function jumpToCategory(name){
    var panels = Array.prototype.slice.call(catPanels), j = -1;
    panels.forEach(function(el, k){ if (el.getAttribute('aria-label') === name) j = k; });
    if (j < 0) return;
    var behavior = reduce ? 'auto' : 'smooth', target;
    if (isNarrow()) target = panels[j].getBoundingClientRect().top + scrollY - 80;
    else {
      var o0 = panels[0].offsetLeft, last = panels[panels.length - 1].offsetLeft - o0;
      var q = last > 0 ? (panels[j].offsetLeft - o0) / last : 0, p = .05 + q * .9;
      var top = catsTrack.getBoundingClientRect().top + scrollY;
      target = top + p * Math.max(1, catsTrack.offsetHeight - innerHeight);
    }
    window.scrollTo({ top: target, behavior: behavior });
    panels[j].setAttribute('tabindex', '-1');
    setTimeout(function(){ panels[j].focus({ preventScroll: true }); }, reduce ? 0 : 700);
  }
  document.addEventListener('about:layer-model', function(e){
    lastModel = e.detail;
    var known = {}; CAT.forEach(function(c){ known[c.n.toLowerCase()] = c; });
    // F4: the general layers (Terrain and relief) come last, marked as outside the categories.
    var ordered = e.detail.cats.filter(function(m){ return m.name !== GENERAL_CAT; }).concat(e.detail.cats.filter(function(m){ return m.name === GENERAL_CAT; }));
    buildCatPanels(ordered.map(function(m){
      var layers = [], subs = [];
      m.groups.forEach(function(g){ if (g.label) subs.push(g.label); g.layers.forEach(function(n){ layers.push(n); }); });
      if (!subs.length && m.name === 'Terrain and relief') subs = layers.slice();
      return { n: m.name, c: m.count, subs: subs, layers: layers, info: known[m.name.toLowerCase()] || null };
    }));
  });
  function updateCats(){
    if (isNarrow()) { catsRow.style.transform = ''; Array.prototype.forEach.call(catPanels, function(el){ el.classList.add('on'); }); catCur = -1; return; }
    // vertical scroll moves the row sideways; a short hold on the first and last panel
    var p = trackP(catsTrack), n = catPanels.length, q = seg(p, .05, .95);
    if (!n) return;
    var o0 = catPanels[0].offsetLeft, offs = Array.prototype.map.call(catPanels, function(el){ return el.offsetLeft - o0; });
    var shift = q * offs[n - 1];
    catsRow.style.transform = 'translate3d(' + (-shift).toFixed(1) + 'px,0,0)';
    var best = 0; offs.forEach(function(o, j){ if (Math.abs(o - shift) < Math.abs(offs[best] - shift)) best = j; });
    catsHint.style.opacity = best >= n - 1 ? 0 : 1;
    if (best === catCur) return; catCur = best;
    catDots.forEach(function(dt, j){ dt.classList.toggle('on', j === best); });
    Array.prototype.forEach.call(catPanels, function(el, j){ el.classList.toggle('on', j === best); });
  }

  /* ---------- ROUTE SHADE: a real case ---------- */
  readData('route').then(function(D){
    var SH = '#1d2a48', SU = '#d9ae4a';
    function mix(f){ // 0 = shade colour, 1 = sun colour
      var a = [29,42,72], b = [217,174,74];
      return 'rgb(' + a.map(function(v, i){ return Math.round(v + (b[i] - v) * f); }).join(',') + ')';
    }
    function mins(s){ var p = s.split(':'); return +p[0] * 60 + +p[1]; }
    var t0 = 6 * 60, t1 = 21 * 60;
    // facts
    var avgShade = D.shade.reduce(function(a, b){ return a + b; }, 0) / D.shade.length;
    document.getElementById('rsFacts').innerHTML = ['<b>' + (D.total / 1000).toFixed(2) + ' km</b> on foot', '<b>' + D.date + '</b>', 'sun <b>' + D.sunrise + '–' + D.sunset + '</b>', D.elev ? 'climb <b>' + D.elev.ascent + ' m</b>' : ''].filter(Boolean).map(function(s){ return '<span>' + s + '</span>'; }).join('');
    document.getElementById('rsSum').innerHTML = '<b>From the tool:</b> ' + D.summary + ' From 11:00 to 15:00 less than a tenth of the walk is in shade. Ermou, between Syntagma and Monastiraki, keeps the most shade (in sun 58% of the day); the last stretch along Dionysiou Areopagitou to the museum keeps the least (in sun 83% of the day).';

    // 1. hour-by-hour bars, with the 10-minute line on top
    var hs = document.getElementById('rsHours'), X0 = 44, X1 = 530, Y0 = 16, Y1 = 250, h = '';
    function X(m){ return X0 + (m - t0) / (t1 - t0) * (X1 - X0); }
    function Y(v){ return Y1 - v / 100 * (Y1 - Y0); }
    [0, 25, 50, 75, 100].forEach(function(v){ h += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="rgba(55,65,81,.12)"/><text x="' + (X0 - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end" font-size="12" fill="#4b5563">' + v + '%</text>'; });
    for (var hr = 6; hr < 21; hr++) {
      var vals = []; D.hhmm.forEach(function(t, i){ var m = mins(t); if (m >= hr * 60 && m < hr * 60 + 60) vals.push(D.shade[i]); });
      if (!vals.length) continue;
      var v = vals.reduce(function(a, b){ return a + b; }, 0) / vals.length, x = X(hr * 60) + 3, w = X(hr * 60 + 60) - X(hr * 60) - 6;
      h += '<rect x="' + x.toFixed(1) + '" y="' + Y(v).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (Y1 - Y(v)).toFixed(1) + '" rx="3" fill="' + mix(1 - v / 100) + '"><title>' + ('0' + hr).slice(-2) + ':00–' + ('0' + (hr + 1)).slice(-2) + ':00 · ' + Math.round(v) + '% in shade</title></rect>';
      if (v >= 8) h += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (Y(v) - 5).toFixed(1) + '" text-anchor="middle" font-size="11.5" fill="#1f2937">' + Math.round(v) + '</text>';
    }
    h += '<path d="' + D.hhmm.map(function(t, i){ return (i ? 'L' : 'M') + X(mins(t)).toFixed(1) + ' ' + Y(D.shade[i]).toFixed(1); }).join('') + '" fill="none" stroke="#111827" stroke-width="1.4" stroke-dasharray="3 3" opacity=".55"/>';
    for (var tk = 6; tk <= 21; tk += 3) h += '<text x="' + X(tk * 60) + '" y="' + (Y1 + 18) + '" text-anchor="middle" font-size="12" fill="#4b5563">' + ('0' + tk).slice(-2) + ':00</text>';
    h += '<text x="' + X1 + '" y="' + (Y1 + 36) + '" text-anchor="end" font-size="12" fill="#4b5563">bars: hourly average · dashed: every 10 minutes</text>';
    hs.innerHTML = h;

    // 2. distance x time grid ("Sun map")
    var hm = document.getElementById('rsHeat'), HX0 = 44, HX1 = 520, HY0 = 10, HY1 = 260, g = '';
    function HX(m){ return HX0 + (m - t0) / (t1 - t0) * (HX1 - HX0); }
    var nb = D.nb, bh = (HY1 - HY0) / nb;
    D.hhmm.forEach(function(t, i){
      var m = mins(t), mn = i + 1 < D.hhmm.length ? mins(D.hhmm[i + 1]) : m + 5, x = HX(m), w = Math.max(1, HX(mn) - x + .4);
      D.grid[i].forEach(function(sun, b){ g += '<rect x="' + x.toFixed(1) + '" y="' + (HY1 - (b + 1) * bh).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (bh + .4).toFixed(1) + '" fill="' + mix(sun / 100) + '"/>'; });
    });
    g += '<rect x="' + HX0 + '" y="' + HY0 + '" width="' + (HX1 - HX0) + '" height="' + (HY1 - HY0) + '" fill="none" stroke="rgba(55,65,81,.25)"/>';
    for (var k = 0; k <= 3; k++) { var yk = HY1 - (k * 1000 / D.bin) * bh; if (yk >= HY0 - 1) g += '<text x="' + (HX0 - 6) + '" y="' + (yk + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="#4b5563">' + k + ' km</text>'; }
    for (var tk2 = 6; tk2 <= 21; tk2 += 3) g += '<text x="' + HX(tk2 * 60) + '" y="' + (HY1 + 18) + '" text-anchor="middle" font-size="12" fill="#4b5563">' + ('0' + tk2).slice(-2) + ':00</text>';
    // places along the route (right side)
    var per = D.total / D.line.length, PL = [['Syntagma', 23.7346, 37.9757], ['Monastiraki', 23.7258, 37.9761], ['Thissio', 23.7211, 37.9768], ['Areopagitou', 23.7245, 37.9703], ['Acropolis Museum', 23.7285, 37.9688]];
    function along(lon, lat){ var bi = 0, bd = 1e9; D.line.forEach(function(p, i){ var d = Math.hypot((p[0] - lon) * .79, p[1] - lat); if (d < bd) { bd = d; bi = i; } }); return bi * per; }
    PL.forEach(function(pl){ var y = HY1 - along(pl[1], pl[2]) / D.bin * bh; g += '<line x1="' + HX1 + '" x2="' + (HX1 + 6) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#4b5563"/><text x="' + (HX1 + 9) + '" y="' + (y + 4).toFixed(1) + '" font-size="12" fill="#1f2937">' + pl[0] + '</text>'; });
    hm.innerHTML = g;

    // 3. the route on a small map, coloured by its share of the day in sun
    var rm = document.getElementById('rsMap'), lon0 = 1e9, lon1 = -1e9, lat0 = 1e9, lat1 = -1e9;
    D.line.forEach(function(p){ lon0 = Math.min(lon0, p[0]); lon1 = Math.max(lon1, p[0]); lat0 = Math.min(lat0, p[1]); lat1 = Math.max(lat1, p[1]); });
    var kx = Math.cos(37.97 * Math.PI / 180), MW = 480, MH = 300, s = Math.min(MW / ((lon1 - lon0) * kx), MH / (lat1 - lat0));
    var ox = 280 - (lon1 - lon0) * kx * s / 2, oy = 190 - (lat1 - lat0) * s / 2;
    function P(lon, lat){ return [ox + (lon - lon0) * kx * s, oy + (lat1 - lat) * s]; }
    var r = '<rect width="560" height="380" rx="12" fill="#f6f7f5"/>';
    var ac = P(23.7262, 37.9715); r += '<ellipse cx="' + ac[0].toFixed(1) + '" cy="' + ac[1].toFixed(1) + '" rx="46" ry="24" fill="rgba(63,125,51,.16)" stroke="rgba(63,125,51,.35)"/><text x="' + ac[0].toFixed(1) + '" y="' + (ac[1] + 4).toFixed(1) + '" text-anchor="middle" font-size="12" fill="#3f7d33">Acropolis</text>';
    for (var i2 = 1; i2 < D.line.length; i2++) { var a = P(D.line[i2 - 1][0], D.line[i2 - 1][1]), b = P(D.line[i2][0], D.line[i2][1]); r += '<line x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) + '" y2="' + b[1].toFixed(1) + '" stroke="' + mix(D.line[i2][2] / 100) + '" stroke-width="7" stroke-linecap="round"/>'; }
    PL.forEach(function(pl, j){ var q = P(pl[1], pl[2]), end = j === 0 || j === PL.length - 1; r += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + (end ? 6 : 4) + '" fill="#fff" stroke="#111827" stroke-width="1.6"/><text x="' + (q[0] + (j === 0 ? -10 : 10)).toFixed(1) + '" y="' + (q[1] - 10).toFixed(1) + '" text-anchor="' + (j === 0 ? 'end' : 'start') + '" font-size="12.5" font-weight="' + (end ? 600 : 400) + '" fill="#111827">' + pl[0] + '</text>'; });
    r += '<text x="16" y="364" font-size="12" fill="#4b5563">Route: OpenStreetMap pedestrian routing · shade: Athens GIS 3D Viewer</text>';
    rm.innerHTML = r;
  });

  /* ---------- 3D background ---------- */
  var v3 = document.getElementById('viewer-3d'), v3img = document.getElementById('v3img');
  function updateV3(){
    var r = v3.getBoundingClientRect(), vh = innerHeight;
    var into = clamp(-r.top / vh);                      // 0 at arrival, 1 after one screen
    var blur = reduce ? 4 : 5 * ease(clamp((into - .25) / .6));
    v3img.style.setProperty('--v3blur', blur.toFixed(2) + 'px');
    v3.style.setProperty('--v3dark', (0.12 + 0.33 * clamp((into - .25) / .6)).toFixed(2));
  }

  /* ---------- narrow screens: section menu, pin list, source list ---------- */
  var narrowQ = matchMedia('(max-width: 760px)');
  function isNarrow(){ return narrowQ.matches; }
  (function(){
    var btn = document.getElementById('secBtn'), sheet = document.getElementById('secSheet'), html = '';
    bar.querySelectorAll('.sec').forEach(function(sec){
      var top = sec.querySelector(':scope > a');
      html += '<a class="top" href="' + top.getAttribute('href') + '">' + top.textContent.trim() + '</a>';
      sec.querySelectorAll('.drop a').forEach(function(a){ html += '<a class="child" href="' + a.getAttribute('href') + '">' + a.textContent + '</a>'; });
    });
    sheet.innerHTML = html;
    function setOpen(o){ sheet.hidden = !o; btn.setAttribute('aria-expanded', String(o)); }
    btn.addEventListener('click', function(){ setOpen(sheet.hidden); if (!sheet.hidden) sheet.querySelector('a').focus(); });
    sheet.addEventListener('click', function(e){ if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && !sheet.hidden) { setOpen(false); btn.focus(); } });
    // The scattered sources as a plain list on narrow screens, under the gathered map.
    var ul = document.createElement('ul'); ul.className = 'src-mini';
    SRC.forEach(function(x){ ul.insertAdjacentHTML('beforeend', '<li><b>' + x.n + '</b><span>' + x.f + ' · ' + x.crs + '</span></li>'); });
    document.getElementById('scatterCap').parentNode.after(ul);
  })();

  /* ---------- "Using the map": GIF-style loops ----------
     Each .howto carries its frames in data-frames ({src, t = caption, x/y = click ring in % of the frame}).
     A loop plays only while its card is on screen; the button pauses it; a dot jumps to a step (and pauses).
     Reduced motion: no autoplay, the last frame is shown and the dots still step through. */
  (function(){
    var ICON_PAUSE = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.6v9H2.5zM6.9 1.5h2.6v9H6.9z"/></svg>',
        ICON_PLAY = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z"/></svg>';
    document.querySelectorAll('.howto').forEach(function(card){
      var frames = JSON.parse(card.getAttribute('data-frames')), reel = card.querySelector('.reel');
      var title = card.querySelector('h4').textContent;
      // The pictures sit in their own role=img box so the controls beside them stay operable.
      var box = document.createElement('div'); box.className = 'frames';
      box.setAttribute('role', 'img'); box.setAttribute('aria-label', reel.getAttribute('aria-label'));
      reel.removeAttribute('role'); reel.removeAttribute('aria-label');
      // F7: each frame's focus point: the control it presses, else its own fx/fy, else the previous frame's. On phones
      // the CSS zooms every frame around that point (a phone crop of the same recording); the ring stays on its control.
      var fx = 50, fy = 50;
      var imgs = frames.map(function(f){
        var im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.dataset.src = f.src;
        if (f.x != null) { fx = f.x; fy = f.y; } else if (f.fx != null) { fx = f.fx; fy = f.fy; }
        im.style.setProperty('--fx', fx + '%'); im.style.setProperty('--fy', fy + '%');
        box.appendChild(im); return im;
      });
      var ring = document.createElement('div'); ring.className = 'ring'; ring.setAttribute('aria-hidden', 'true');
      var cap = document.createElement('div'); cap.className = 'cap'; cap.setAttribute('aria-hidden', 'true');
      var ctl = document.createElement('div'); ctl.className = 'ctl';
      var dots = frames.map(function(f, i){
        var d = document.createElement('button'); d.type = 'button'; d.className = 'dot';
        d.setAttribute('aria-label', title + ', step ' + (i + 1) + ' of ' + frames.length + ': ' + f.t);
        d.addEventListener('click', function(){ setPaused(true); show(i); });
        ctl.appendChild(d); return d;
      });
      var pp = document.createElement('button'); pp.type = 'button'; pp.className = 'pp';
      pp.addEventListener('click', function(){ setPaused(!paused); });
      ctl.appendChild(pp);
      var strip = document.createElement('div'); strip.className = 'reel-bar';
      strip.append(cap, ctl);
      reel.append(box, ring);
      reel.after(strip);

      var cur = 0, timer = null, visible = false, loaded = false, paused = reduce;
      function load(){ if (loaded) return; loaded = true; imgs.forEach(function(im){ im.src = im.dataset.src; }); }
      function show(i){
        cur = i;
        imgs.forEach(function(im, j){ im.classList.toggle('on', j === i); });
        dots.forEach(function(d, j){ d.classList.toggle('on', j === i); d.setAttribute('aria-current', j === i ? 'step' : 'false'); });
        var f = frames[i];
        cap.innerHTML = '<span class="n"></span><span class="t"></span>';
        cap.firstChild.textContent = (i + 1) + '/' + frames.length;
        cap.lastChild.textContent = f.t;
        ring.classList.remove('on');
        if (f.x != null) { ring.style.left = f.x + '%'; ring.style.top = f.y + '%'; void ring.offsetWidth; ring.classList.add('on'); }
      }
      function tick(){
        clearTimeout(timer);
        if (paused || !visible) return;
        timer = setTimeout(function(){ show((cur + 1) % frames.length); tick(); }, cur === frames.length - 1 ? 3400 : 2300);
      }
      function setPaused(v){
        paused = v;
        pp.innerHTML = paused ? ICON_PLAY : ICON_PAUSE;
        pp.setAttribute('aria-label', (paused ? 'Play ' : 'Pause ') + title + ' animation');
        tick();
      }
      show(reduce ? frames.length - 1 : 0);
      setPaused(paused);
      // Load the frames a little before the card arrives; play only while 40% of it is on screen.
      new IntersectionObserver(function(es, ob){ if (es[0].isIntersecting) { load(); ob.disconnect(); } }, { rootMargin: '600px 0px' }).observe(reel);
      new IntersectionObserver(function(es){ visible = es[0].intersectionRatio >= .4; tick(); }, { threshold: [0, .4] }).observe(reel);
    });
  })();

  /* ---------- "Using the map", drive mode ----------
     Desktop with motion: each article gets its steps as a spaced-out list; the step crossing the line at
     45% of the viewport drives one sticky screen (frame + ghost cursor + click ripple + tool rail).
     State depends only on scroll position, so scrolling back and jumping just work.
     Below 760px and under reduced motion the section stays as the looping cards. */
  var updateDrive = (function(){
    var sec = document.getElementById('using-the-map'), grid = sec.querySelector('.howtos');
    var cards = [].slice.call(grid.querySelectorAll('.howto'));
    var steps = [], tools = [];
    var screen = document.createElement('div'); screen.className = 'drive-screen';
    screen.innerHTML = '<div class="drive-sticky"><div class="drive-frame" aria-hidden="true">' +
      '<div class="gripple"></div><div class="gcur off"><svg viewBox="0 0 24 24"><path d="M4 2.5l15.5 9.2-6.6 1.4 3.9 7-3 1.6-3.9-7-5.1 4.4z" fill="#fff" stroke="#111827" stroke-width="1.5" stroke-linejoin="round"/></svg></div>' +
      '</div><div class="drive-rail" role="group" aria-label="Map tools"></div></div>';
    var frame = screen.querySelector('.drive-frame'), cursor = screen.querySelector('.gcur'),
        ripple = screen.querySelector('.gripple'), rail = screen.querySelector('.drive-rail');
    var imgBySrc = {};
    cards.forEach(function(card, ti){
      var frames = JSON.parse(card.getAttribute('data-frames')), h4 = card.querySelector('h4'), p = card.querySelector('p');
      // Sticky header: "Tool n of 4", title, description.
      var hd = document.createElement('div'); hd.className = 'hd';
      card.insertBefore(hd, h4);
      hd.insertAdjacentHTML('beforeend', '<span class="no">Tool ' + (ti + 1) + ' of ' + cards.length + '</span>');
      hd.appendChild(h4); hd.appendChild(p);
      var ol = document.createElement('ol'); ol.className = 'steps';
      card.appendChild(ol);
      var tool = { card: card, first: steps.length, n: frames.length, title: h4.textContent };
      frames.forEach(function(f, i){
        var li = document.createElement('li');
        li.innerHTML = '<span class="n"></span><span></span>';
        li.firstChild.textContent = String(i + 1).padStart(2, '0');
        li.lastChild.textContent = f.t;
        ol.appendChild(li);
        if (!imgBySrc[f.src]) { var im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.dataset.src = f.src; frame.insertBefore(im, ripple); imgBySrc[f.src] = im; }
        steps.push({ li: li, f: f, tool: ti, i: i });
      });
      var b = document.createElement('button'); b.type = 'button';
      b.innerHTML = '<b>' + String(ti + 1).padStart(2, '0') + '</b><span></span><span class="bar-t"><i></i></span>';
      b.children[1].textContent = card.getAttribute('data-short');
      b.setAttribute('aria-label', 'Go to tool ' + (ti + 1) + ': ' + tool.title);
      b.addEventListener('click', function(){
        var li = steps[tool.first].li;
        window.scrollTo({ top: li.getBoundingClientRect().top + scrollY - innerHeight * 0.45 + 4, behavior: reduce ? 'auto' : 'smooth' });
      });
      rail.appendChild(b); tool.btn = b; tool.fill = b.querySelector('.bar-t i');
      tools.push(tool);
    });
    grid.appendChild(screen);

    var loaded = false;
    function load(){ if (loaded) return; loaded = true; Object.keys(imgBySrc).forEach(function(k){ imgBySrc[k].src = imgBySrc[k].dataset.src; }); }
    new IntersectionObserver(function(es, ob){ if (es[0].isIntersecting) { load(); ob.disconnect(); } }, { rootMargin: '100% 0px' }).observe(sec);

    var cur = -1, rippleTimer = null;
    function setStep(k){
      var prev = cur; cur = k;
      var s = steps[k], toolChanged = prev < 0 || steps[prev].tool !== s.tool;
      Object.keys(imgBySrc).forEach(function(src){ imgBySrc[src].classList.toggle('on', src === s.f.src); });
      steps.forEach(function(x, j){ x.li.classList.toggle('on', j === k); x.li.classList.toggle('done', x.tool === s.tool && j < k); });
      tools.forEach(function(t, ti){
        t.btn.setAttribute('aria-current', ti === s.tool ? 'true' : 'false');
        var done = ti < s.tool ? 1 : ti > s.tool ? 0 : (k - t.first + 1) / t.n;
        t.fill.style.transform = 'scaleX(' + done + ')';
      });
      clearTimeout(rippleTimer);
      if (toolChanged) {
        // New tool: the cursor fades in from a resting spot, then glides to its first control.
        cursor.classList.add('jump', 'off');
        cursor.style.left = '58%'; cursor.style.top = '62%';
        void cursor.offsetWidth;
        cursor.classList.remove('jump');
      }
      if (s.f.x != null) {
        cursor.classList.remove('off');
        requestAnimationFrame(function(){
          cursor.style.left = s.f.x + '%'; cursor.style.top = s.f.y + '%';
          rippleTimer = setTimeout(function(){
            if (cur !== k) return;
            ripple.style.left = s.f.x + '%'; ripple.style.top = s.f.y + '%';
            ripple.classList.remove('go'); void ripple.offsetWidth; ripple.classList.add('go');
          }, 560);
        });
      }
      // A result frame without a control: the cursor stays where it clicked.
    }

    var driving = false;
    function setMode(){
      driving = !reduce && !narrowQ.matches;
      sec.classList.toggle('driving', driving);
      if (driving) { cur = -1; update(); }
    }
    function update(){
      if (!driving) return;
      var line = innerHeight * 0.45, k = 0;
      for (var j = 0; j < steps.length; j++) { if (steps[j].li.getBoundingClientRect().top <= line) k = j; else break; }
      if (k !== cur) setStep(k);
    }
    if (narrowQ.addEventListener) narrowQ.addEventListener('change', setMode); else narrowQ.addListener(setMode);
    setMode();
    return update;
  })();

  /* ---------- main scroll loop ---------- */
  var ticking = false;
  function onScroll(){
    var vh = innerHeight, vw = innerWidth, r = track.getBoundingClientRect();
    var p = Math.min(1, Math.max(0, -r.top / (r.height - vh)));
    var e = reduce ? (p > .5 ? 1 : 0) : p;
    var ix = e * Math.max(32, (vw - 1240) / 2 + 32), iy = e * vh * 0.14;
    [media, media.parentNode].forEach(function(x){ x.style.setProperty('--inset-x', ix + 'px'); x.style.setProperty('--inset-y', iy + 'px'); });
    media.style.setProperty('--r', (e * 28) + 'px');
    media.style.setProperty('--zoom', (1.1 - e * 0.08).toFixed(3));
    media.style.setProperty('--blur', (3 * (1 - Math.min(1, e * 1.6))).toFixed(2) + 'px');
    media.style.setProperty('--tint', (1 - e * 0.6).toFixed(2));
    copy.style.setProperty('--copy-o', Math.max(0, 1 - p * 1.6).toFixed(3));
    copy.style.setProperty('--copy-y', (-p * 60) + 'px');
    cue.style.setProperty('--cue-o', Math.max(0, .85 - p * 4).toFixed(2));

    var wide = r.bottom < vh * 0.55 || barFocus;
    if (!wide) bar.style.setProperty('--bar-w', compactW() + 'px'); else bar.style.removeProperty('--bar-w');
    bar.classList.toggle('wide', wide);
    bar.classList.remove('nopage', 'tight');
    if (wide) {
      // Do the section links fit in the final (100vw - 20px) bar? Measured from the links' own widths,
      // not the animating bar, so the answer doesn't flicker during the width transition.
      // Step 1: drop the "| ABOUT" label. Step 2: links give way to the Sections menu button.
      var secs = bar.querySelectorAll('.sections > .sec'), secW = 0;
      secs.forEach(function(s){ secW += s.offsetWidth; });
      secW += Math.max(0, secs.length - 1) * 4;
      var avail = innerWidth - 20, rest = acts.offsetWidth + 2 * 14 + 27 + 16;
      var pageW = brand.querySelector('.page').offsetWidth + brand.querySelector('.sep').offsetWidth + 20;
      if (secW > 0 && brand.offsetWidth + secW + rest > avail) {
        if (brand.offsetWidth - pageW + secW + rest <= avail) bar.classList.add('nopage');
        else bar.classList.add('tight');
      }
    }

    var sr = w.getBoundingClientRect();
    var sp = reduce ? 1 : Math.min(1, Math.max(0, (vh * 0.85 - sr.top) / (sr.height + vh * 0.35)));
    maxLit = Math.max(maxLit, Math.round(sp * words.length));
    words.forEach(function(x, i){ x.classList.toggle('on', i < maxLit); });

    updateCity(); updateScatter(); updateCats(); updateV3(); updateDrive();

    var gid = ['introduction','repository-structure','sources-and-citation','viewer-3d','contact'].filter(function(id){
      return document.getElementById(id).getBoundingClientRect().top < vh * 0.4; }).pop();
    bar.querySelectorAll('[data-sec]').forEach(function(a){ a.classList.toggle('current', a.getAttribute('data-sec') === gid); });
  }
  function schedule(){ if (!ticking) { ticking = true; requestAnimationFrame(function(){ ticking = false; onScroll(); }); } }
  addEventListener('scroll', schedule, {passive:true});
  addEventListener('resize', schedule);
  addEventListener('load', onScroll);
  onScroll();

  /* ---------- Deep links (e.g. about.html#metadata-score from the map's Layer information box) ----------
     The browser jumps to the anchor on load, but the live table, the category panels and the pinned tracks
     grow above it afterwards. Re-align to the anchor as they arrive, until the visitor scrolls on their own. */
  (function(){
    var id = location.hash && decodeURIComponent(location.hash.slice(1));
    var target = id && document.getElementById(id);
    if (!target) return;
    var userMoved = false;
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function(t){ addEventListener(t, function(){ userMoved = true; }, { passive: true, once: true }); });
    function align(){ if (!userMoved) target.scrollIntoView({ block: 'start', behavior: 'instant' }); }
    ['about:layer-model', 'about:layer-scores'].forEach(function(t){ document.addEventListener(t, function(){ setTimeout(align, 60); }); });
    addEventListener('load', function(){ setTimeout(align, 60); });
    setTimeout(function(){ userMoved = true; }, 15000);   // stop re-aligning after 15 s whatever happens
  })();

  /* ---------- Layers per category: bars (live: about:layer-model from the chart script) ----------
     One bar per category, longest first, scaled to the largest. Names are written as text. The fill grows when
     the panel scrolls into view (the reveal observer below), or at once if it is already in view. */
  document.addEventListener('about:layer-model', function(e){
    var model = e.detail, ul = document.getElementById('bars'), panel = document.getElementById('bars-panel');
    if (!ul || !model || !model.cats.length) return;
    var max = model.cats.reduce(function(m, c){ return Math.max(m, c.count); }, 1);
    ul.textContent = '';
    // The real categories first; "Terrain and relief" (general layers outside the categories) below a divider, so
    // the rows agree with the "N categories" count.
    var cats = model.cats.filter(function(c){ return c.name !== GENERAL_CAT; }), general = model.cats.filter(function(c){ return c.name === GENERAL_CAT; });
    function row(c){
      var li = document.createElement('li');
      // F5: each bar is a button that brings its category's panel into view in the row below.
      var b = document.createElement('button'); b.type = 'button'; b.className = 'bar-btn';
      b.setAttribute('aria-label', c.name + ': ' + c.count + (c.count === 1 ? ' layer' : ' layers') + '. Show this category');
      var name = document.createElement('span'); name.textContent = c.name; b.appendChild(name);
      var track = document.createElement('span'); track.className = 'track'; track.setAttribute('aria-hidden', 'true');
      var fill = document.createElement('span'); fill.className = 'fill';
      fill.setAttribute('data-w', (c.count / max * 100).toFixed(1));
      if (panel.classList.contains('in')) fill.style.width = fill.getAttribute('data-w') + '%';
      track.appendChild(fill); b.appendChild(track);
      var v = document.createElement('span'); v.className = 'v'; v.textContent = String(c.count); b.appendChild(v);
      b.addEventListener('click', function(){ jumpToCategory(c.name); });
      li.appendChild(b); ul.appendChild(li);
    }
    cats.forEach(row);
    if (general.length) {
      var sep = document.createElement('li'); sep.className = 'bars-sep'; sep.textContent = 'Outside the ' + cats.length + ' categories';
      ul.appendChild(sep);
      general.forEach(row);
    }
    var note = document.getElementById('bars-note'), common = model.total - model.cats.filter(function(c){ return c.name !== 'Terrain and relief'; }).reduce(function(s, c){ return s + c.count; }, 0);
    note.textContent = model.total + ' layers in total: ' + (model.total - common) + ' in ' + model.categoryCount + ' categories' +
      (common ? ', plus ' + common + ' general-purpose terrain ' + (common === 1 ? 'layer' : 'layers') : '') + '.';
    document.getElementById('bars-status').hidden = true;
    ul.hidden = false; note.hidden = false;
  });
  // The chart script does not announce a failure; if no model has come after 20 s, say so in place.
  setTimeout(function(){
    var ul = document.getElementById('bars'), st = document.getElementById('bars-status');
    if (ul && ul.hidden && st) st.textContent = 'The chart could not be loaded right now. The table below lists every layer.';
  }, 20000);

  /* ---------- Metadata score gauge (live: about:layer-scores from the Metadata score script) ---------- */
  var CLASS_COLOR = { Bad: '#b3261e', Poor: '#b85c00', Fair: '#8a6d00', Good: '#3f7d33', Excellent: '#17692f' };
  document.addEventListener('about:layer-scores', function(e){
    var app = e.detail.app, arc = document.getElementById('garc'), gauge = document.getElementById('ms-gauge');
    if (!arc || !app) return;
    arc.setAttribute('stroke', CLASS_COLOR[app.label] || '#3f7d33');
    gauge.setAttribute('aria-label', 'Repository score ' + app.score + ' out of 100, ' + app.label);
    var off = (345.6 * (1 - Math.max(0, Math.min(100, app.score)) / 100)).toFixed(1);
    arc.style.cssText = reduce ? 'stroke-dashoffset:' + off : 'transition:stroke-dashoffset 1.2s cubic-bezier(.2,.7,.2,1);stroke-dashoffset:' + off;
  });

  /* ---------- "All layers at a glance" (live) ----------
     Rows come from the layer model first (names only), then gain the upload dates and sources once the
     Metadata score script has read every description file. Everything from the files is written as text. */
  var tableBody = document.getElementById('layer-table-body');
  function ttext(tag, cls, text){ var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function fmtDate(s){
    // description files write dd-mm-yyyy (or yyyy-mm-dd)
    var m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(s || '') || null, y, mo, d;
    if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s || ''))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else return null;
    var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    if (mo < 1 || mo > 12) return null;
    return { iso: y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0'), label: d + ' ' + MON[mo - 1] + ' ' + y };
  }
  // F11: one name per body. The description files spell sources in several ways (OSM / OpenStreetMap, EUROSTAT /
  // Eurostat, …); keys are lower-case, values the name shown. Anything not listed is shown as written.
  var SOURCE_ALIAS = {
    'osm': 'OpenStreetMap', 'openstreetmap': 'OpenStreetMap', 'openstreetmap contributors': 'OpenStreetMap',
    'eurostat': 'Eurostat',
    'stasy': 'STASY', 'oasa': 'OASA',
    'rae': 'Regulatory Authority for Energy (RAE)', 'regulatory authority for energy': 'Regulatory Authority for Energy (RAE)',
    'eea': 'European Environment Agency (EEA)', 'european environment agency': 'European Environment Agency (EEA)',
    'elstat': 'ELSTAT', 'elstat (hellenic statistical authority)': 'ELSTAT', 'hellenic statistical authority': 'ELSTAT',
    'eak': 'Greek Seismic Code (EAK)',
    'effis': 'EFFIS', 'european forest fire information system (effis)': 'EFFIS', 'european forest fire information system': 'EFFIS',
    'hellenic ministry of environment and energy': 'Ministry of Environment and Energy', 'ministry of environment and energy': 'Ministry of Environment and Energy',
    'copernicus land monitoring service': 'Copernicus Land Monitoring Service', 'copernicus': 'Copernicus Land Monitoring Service',
    'usgs': 'USGS', 'gov.gr': 'gov.gr', 'data.gov.gr': 'data.gov.gr'
  };
  function sourcesOf(layers){
    var seen = {}, out = [];
    layers.forEach(function(l){
      var s = l.info && l.info.source;
      if (!s) return;
      // Split on commas and semicolons only: "and" belongs to names such as "Ministry of Environment and Energy".
      String(s).split(/[;,]/).forEach(function(part){
        var t = part.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
        if (!t || t.length > 80) return;
        t = SOURCE_ALIAS[t.toLowerCase()] || t;
        var k = t.toLowerCase();
        if (!seen[k]) { seen[k] = 1; out.push(t); }
      });
    });
    return out;
  }
  function buildTable(rows){
    if (!tableBody) return;
    tableBody.textContent = '';
    rows.forEach(function(cat){
      var tr = document.createElement('tr');
      var th = ttext('th', null, cat.name); th.setAttribute('scope', 'row'); tr.appendChild(th);
      var td = document.createElement('td'), ul = ttext('ul', 'layer-list');
      cat.layers.forEach(function(l){
        var li = document.createElement('li');
        li.appendChild(ttext('span', 'layer-name', l.name));
        var d = l.info && fmtDate(l.info.uploaded);
        if (d) { var t = ttext('time', 'layer-date', d.label); t.setAttribute('datetime', d.iso); li.appendChild(t); }
        ul.appendChild(li);
      });
      td.appendChild(ul); tr.appendChild(td);
      var src = cat.sources || [];
      var sd = ttext('td', 'layer-src', src.length ? (src.length > 10 ? src.slice(0, 10).join(', ') + ' and ' + (src.length - 10) + ' more' : src.join(', ')) : '–');
      tr.appendChild(sd);
      tableBody.appendChild(tr);
    });
  }
  var tableHasScores = false;
  document.addEventListener('about:layer-model', function(e){
    if (tableHasScores) return;
    buildTable(e.detail.cats.map(function(c){
      var layers = [];
      c.groups.forEach(function(g){ g.layers.forEach(function(n){ layers.push({ name: n }); }); });
      return { name: c.name, layers: layers };
    }));
  });
  document.addEventListener('about:layer-scores', function(e){
    tableHasScores = true;
    var order = {};
    (lastModel ? lastModel.cats : []).forEach(function(c, i){ order[c.name] = i; });
    var cats = e.detail.cats.slice().sort(function(a, b){
      var oa = order[a.name] != null ? order[a.name] : 99, ob = order[b.name] != null ? order[b.name] : 99;
      return oa - ob || a.name.localeCompare(b.name);
    });
    buildTable(cats.map(function(c){ return { name: c.name, layers: c.layers, sources: sourcesOf(c.layers) }; }));
  });

  /* ---------- Athena chat ---------- */
  var chat = document.getElementById('chat'), chatDone = false;
  function runChat(){
    if (chatDone) return; chatDone = true;
    var text = 'show me hospitals and pharmacies';
    var u = document.createElement('div'); u.className = 'msg user'; chat.appendChild(u);
    if (reduce) { u.textContent = text; bot(); return; }
    var i = 0; (function type(){ u.innerHTML = text.slice(0, i) + '<span class="caret"></span>'; if (i++ < text.length) setTimeout(type, 45); else { u.textContent = text; setTimeout(bot, 500); } })();
    function bot(){ chat.insertAdjacentHTML('beforeend','<div class="msg bot">I switched on two layers for you.<div class="chips"><span class="chip">Hospitals</span><span class="chip">Pharmacies</span></div></div>'); }
  }

  var io = new IntersectionObserver(function(es){
    es.forEach(function(en){
      if (!en.isIntersecting) return;
      en.target.classList.add('in'); io.unobserve(en.target);
      en.target.querySelectorAll('.fill').forEach(function(f){ f.style.width = f.getAttribute('data-w') + '%'; });
      if (en.target.querySelector('#chat')) runChat();
    });
  }, {rootMargin:'0px 0px -10% 0px'});
  document.querySelectorAll('.reveal').forEach(function(x){ io.observe(x); });

  document.getElementById('copyBtn').addEventListener('click', function(){
    var b = this, t = 'Athens GIS Repository. (2026). Athens GIS Repository [Dataset]. https://doi.org/10.5281/zenodo.18727779';
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.resolve()).then(function(){ b.textContent = 'Copied'; setTimeout(function(){ b.textContent = 'Copy'; }, 1600); });
  });
})();
