// Let clicks and hover reach features drawn in lower map panes.
//
// The map uses preferCanvas, and layer-control.js draws polygons, lines and points in three
// panes (vector-bottom 450, vector-line 550, vector-top 650). Leaflet 1.9 then gives each pane its
// own full-size <canvas>. A canvas hit-tests only the features it draws itself and, when it hits
// nothing, reports a plain map click - so the topmost canvas swallowed every click meant for the
// panes under it: with any line or point layer on (or switched on once and then off, since an
// empty canvas stays in place), polygons stopped opening their attributes and showed no hand cursor.
//
// Fix: when a canvas receives a pointer event, every canvas renderer of the map is hit-tested from
// the top pane down, and the first one with a feature under the pointer handles it exactly as
// Leaflet would. Only when no canvas has a feature there does the event become a map click.
//
// Must load after leaflet.js and before JS/map-init.js: Leaflet binds these handlers when a
// renderer's canvas is created, so the patch has to be in place before the first one exists.
(function () {
  'use strict';
  if (!window.L || !L.Canvas || !L.Canvas.prototype._onClick) return;

  var P = L.Canvas.prototype;
  var origOnClick = P._onClick;
  var origHandleMouseHover = P._handleMouseHover;
  var origHandleMouseOut = P._handleMouseOut;

  // Is any interactive feature of this renderer under the point? (Same test Leaflet uses.)
  function hits(renderer, point) {
    for (var order = renderer._drawFirst; order; order = order.next) {
      var layer = order.layer;
      if (layer.options.interactive && layer._containsPoint(point)) return true;
    }
    return false;
  }

  function paneZ(renderer) {
    var pane = renderer._container && renderer._container.parentNode;
    var z = pane ? parseInt(window.getComputedStyle(pane).zIndex, 10) : NaN;
    return isNaN(z) ? 0 : z;
  }

  // The map's canvas renderers, topmost pane first.
  function canvasStack(map) {
    var list = [];
    function add(r) {
      if (r && r instanceof L.Canvas && r._map === map && r._container && list.indexOf(r) < 0) list.push(r);
    }
    var byPane = map._paneRenderers || {};
    for (var name in byPane) add(byPane[name]);
    add(map._renderer);
    list.sort(function (a, b) { return paneZ(b) - paneZ(a); });
    return list;
  }

  // The topmost renderer with a feature under the point, or null.
  function rendererAt(map, point) {
    var stack = canvasStack(map);
    for (var i = 0; i < stack.length; i++) if (hits(stack[i], point)) return stack[i];
    return null;
  }

  P._onClick = function (e) {
    if (!this._map) return;
    var target = rendererAt(this._map, this._map.mouseEventToLayerPoint(e));
    origOnClick.call(target || this, e);
  };

  P._handleMouseHover = function (e, point) {
    if (!this._map || this._paneHoverThrottled) return;
    // Same 32 ms throttle as Leaflet's own hover test, since this one checks every canvas.
    this._paneHoverThrottled = true;
    setTimeout(L.Util.bind(function () { this._paneHoverThrottled = false; }, this), 32);
    var target = rendererAt(this._map, point) || this;
    // Clear hover left over in the other canvases (the pointer moved off their feature).
    var stack = canvasStack(this._map);
    for (var i = 0; i < stack.length; i++) {
      if (stack[i] !== target && stack[i]._hoveredLayer) origHandleMouseOut.call(stack[i], e);
    }
    origHandleMouseHover.call(target, e, point);
    // The cursor comes from the canvas actually under the pointer (this one), so its hand cursor
    // follows whichever canvas has the feature - and goes away again on empty ground.
    L.DomUtil[target._hoveredLayer ? 'addClass' : 'removeClass'](this._container, 'leaflet-interactive');
  };

  // Leaving the map from the top canvas: end the hover in every canvas, not just this one.
  P._handleMouseOut = function (e) {
    var stack = this._map ? canvasStack(this._map) : [this];
    if (stack.indexOf(this) < 0) stack.push(this);
    for (var i = 0; i < stack.length; i++) {
      if (stack[i]._hoveredLayer) origHandleMouseOut.call(stack[i], e);
      else if (stack[i] === this) L.DomUtil.removeClass(this._container, 'leaflet-interactive');
    }
  };
})();
