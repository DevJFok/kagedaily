/* MadeHere globe on MapLibre GL, with self-hosted Natural Earth data (public domain).
 * Same interface as globe.js, which stays as the fallback. Borders, country names and city lights are drawn as
 * vectors, so they stay sharp at any zoom, and the map follows the finger, so dragging slows as you zoom in. */
(function (root) {
  'use strict';

  // 0.55 of full size at the opening view (zoom 1.4), never under 0.42 or over 0.9.
  function pinScale(zoom) { return Math.min(0.9, Math.max(0.42, 0.55 + (zoom - 1.4) * 0.08)); }

  function empty() { return { type: 'FeatureCollection', features: [] }; }

  function greatCircle(a, b) {
    function vec(p) {
      var la = p.lat * Math.PI / 180, lo = p.lon * Math.PI / 180;
      return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    }
    var u = vec(a), v = vec(b);
    var w = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
    var out = [], prev = a.lon;
    for (var i = 0; i <= 64; i++) {
      var t = i / 64;
      var s0 = w < 1e-6 ? 1 - t : Math.sin((1 - t) * w) / Math.sin(w);
      var s1 = w < 1e-6 ? t : Math.sin(t * w) / Math.sin(w);
      var x = s0 * u[0] + s1 * v[0], y = s0 * u[1] + s1 * v[1], z = s0 * u[2] + s1 * v[2];
      var lon = Math.atan2(y, x) * 180 / Math.PI;
      while (lon - prev > 180) lon -= 360;
      while (prev - lon > 180) lon += 360;
      prev = lon;
      out.push([lon, Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI]);
    }
    return out;
  }

  // Glow size grows with zoom and shrinks with rank (0 is the largest city).
  function lightRadius(scale) {
    function at(px) { return ['*', scale * px, ['max', 0.35, ['-', 1.5, ['*', 0.13, ['get', 'rank']]]]]; }
    return ['interpolate', ['linear'], ['zoom'], 1, at(1.2), 4, at(2.4), 7, at(4.5), 10, at(8)];
  }

  function style(base) {
    function data(name) { return { type: 'geojson', data: base + name + '.json', maxzoom: 10 }; }
    return {
      version: 8,
      projection: { type: 'globe' },
      sources: {
        countries: data('countries'), states: data('states'), lakes: data('lakes'),
        'country-labels': data('country-labels'), cities: data('cities'), urban: data('urban'),
        line: { type: 'geojson', data: empty() },
      },
      sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 4, 0.3, 6, 0] },
      layers: [
        { id: 'ocean', type: 'background', paint: { 'background-color': '#0a1a33' } },
        { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': '#1d3b3a' } },
        { id: 'lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': '#0a1a33' } },
        { id: 'states', type: 'line', source: 'states', minzoom: 3.2,
          paint: { 'line-color': 'rgba(244,239,230,0.38)', 'line-width': 0.8, 'line-dasharray': [3, 2] } },
        { id: 'borders', type: 'line', source: 'countries',
          paint: { 'line-color': '#8fb7c9', 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 6, 1.6] } },
        { id: 'country-name', type: 'symbol', source: 'country-labels', maxzoom: 6,
          filter: ['step', ['zoom'], ['<=', ['get', 'rank'], 2], 2.4, ['<=', ['get', 'rank'], 4], 3.6, true],
          layout: { 'text-field': ['get', 'name'], 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 15],
            'symbol-sort-key': ['get', 'rank'], 'text-transform': 'uppercase', 'text-letter-spacing': 0.06 },
          paint: { 'text-color': '#f7f2e2', 'text-halo-color': '#0f2627', 'text-halo-width': 1.3 } },
        // City lights: real built-up areas, plus a glow on each populated place (bigger city, bigger glow).
        { id: 'urban', type: 'fill', source: 'urban', minzoom: 3, paint: { 'fill-color': '#ffd479',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0.25, 5, 0.32, 8, 0.18] } },
        { id: 'light-glow', type: 'circle', source: 'cities', paint: {
          'circle-color': '#ffc861', 'circle-blur': 1, 'circle-opacity': 0.55,
          'circle-radius': lightRadius(2.6) } },
        { id: 'light-core', type: 'circle', source: 'cities', paint: {
          'circle-color': '#fff1c4', 'circle-blur': 0.35,
          'circle-opacity': ['interpolate', ['linear'], ['zoom'],
            1, ['case', ['<=', ['get', 'rank'], 3], 0.9, 0], 4, ['case', ['<=', ['get', 'rank'], 6], 0.95, 0.35], 6, 0.95],
          'circle-radius': lightRadius(0.8) } },
        { id: 'answer-line', type: 'line', source: 'line', paint: { 'line-color': ['coalesce', ['get', 'color'], '#7fd8ff'], 'line-width': 3.5, 'line-dasharray': [2, 1.6] } },
      ],
    };
  }

  // Lifting the finger drops a pin unless it was dragging. A finger that has rested a moment rolls
  // further than a quick tap, so a longer press is allowed more movement.
  function isPin(ms, moved) {
    return moved <= (ms >= 250 ? 36 : 16);
  }

  function createMap(container, opts) {
    var maplibre = root.maplibregl;
    if (!maplibre) throw new Error('MapLibre did not load');
    opts = opts || {};
    var onPin = typeof opts.onPin === 'function' ? opts.onPin : function () {};
    var base = new URL(opts.dataBase || 'mapdata/', root.location.href).href;
    var map = new maplibre.Map({
      container: container, style: style(base), center: [20, 20], zoom: 1.4, minZoom: 0.4, maxZoom: 10,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false,
      attributionControl: false,
    });
    map.addControl(new maplibre.AttributionControl({ compact: true, customAttribution: 'Natural Earth' }), 'top-right');
    map.touchZoomRotate.disableRotation();
    // The pin grows as the map zooms in, between limits that keep it visible from far out and small up close.
    function sizePin() { container.style.setProperty('--pin-scale', pinScale(map.getZoom()).toFixed(3)); }
    map.on('zoom', sizePin);
    sizePin();
    map.keyboard.disableRotation();

    var pin = null, pinMarker = null, labelMarker = null, siteMarkers = [], locked = false, ready = false, lineData = empty();

    function dot(cls, label) {
      var el = document.createElement('div');
      el.className = 'mark ' + cls;
      if (label) {
        var t = document.createElement('span');
        t.textContent = label;
        el.appendChild(t);
      }
      return el;
    }
    // The pin is a thrown kunai when the ninja art is on the page, a dot otherwise.
    function pinElement(thrown) {
      if (!root.KDNinja) return { element: dot('mine') };
      var el = document.createElement('div');
      el.className = 'mark-kunai' + (thrown && !root.KDNinja.still ? ' thrown' : '');
      el.innerHTML = root.KDNinja.kunaiSvg();
      return { element: el, anchor: 'bottom' };
    }
    function setPinMarker(p, thrown) {
      if (pinMarker) pinMarker.remove();
      pinMarker = p ? new maplibre.Marker(pinElement(thrown)).setLngLat([p.lon, p.lat]).addTo(map) : null;
    }
    function burst() {
      if (!pinMarker) return;
      var rings = document.createElement('span');
      rings.className = 'mark-burst';
      rings.innerHTML = '<i></i><i></i><i></i>';
      pinMarker.getElement().appendChild(rings);
    }
    function setLine(features) {
      lineData = { type: 'FeatureCollection', features: features };
      if (ready) map.getSource('line').setData(lineData);
    }
    function setLabel(at, text, color) {
      if (labelMarker) labelMarker.remove();
      labelMarker = null;
      if (!at) return;
      var el = document.createElement('div');
      el.className = 'line-label';
      el.textContent = text;
      el.style.borderColor = color;
      labelMarker = new maplibre.Marker({ element: el, offset: [0, -16] }).setLngLat(at).addTo(map);
    }
    function clearSites() {
      siteMarkers.forEach(function (m) { m.remove(); });
      siteMarkers = [];
    }
    // Keep the answer above the result card that covers the lower part of the map.
    function focus(site, zoom, done) {
      if (!site) { if (done) done(); return; }
      var h = container.clientHeight;
      var called = false;
      function finish() { if (!called) { called = true; if (done) done(); } }
      map.easeTo({ center: [site.lon, site.lat], zoom: zoom == null ? map.getZoom() : zoom,
        offset: [0, -h * 0.24], duration: 1100 });
      if (done) { map.once('moveend', finish); setTimeout(finish, 1600); }
    }

    map.on('load', function () { ready = true; map.getSource('line').setData(lineData); });
    function drop(at) {
      if (locked) return;
      var p = at.wrap();
      pin = { lat: p.lat, lon: p.lng };
      setPinMarker(pin, true);
      onPin(pin);
    }
    // Touch is read here, because the browser only reports a "click" for a light, quick tap.
    var area = map.getCanvasContainer();
    var press = null, touchedAt = 0;
    area.addEventListener('touchstart', function (e) {
      touchedAt = Date.now();
      press = null;
      if (e.touches.length !== 1) return;
      var t = e.touches[0], box = area.getBoundingClientRect();
      press = { x: t.clientX, y: t.clientY, at: e.timeStamp, far: 0, to: map.unproject([t.clientX - box.left, t.clientY - box.top]) };
    }, { passive: true });
    area.addEventListener('touchmove', function (e) {
      if (!press) return;
      var t = e.touches[0];
      press.far = Math.max(press.far, Math.hypot(t.clientX - press.x, t.clientY - press.y));
      if (e.touches.length !== 1 || !isPin(e.timeStamp - press.at, press.far)) press = null;
    }, { passive: true });
    area.addEventListener('touchend', function (e) {
      touchedAt = Date.now();
      if (press && !e.touches.length && isPin(e.timeStamp - press.at, press.far)) drop(press.to);
      press = null;
    }, { passive: true });
    area.addEventListener('touchcancel', function () { press = null; }, { passive: true });
    area.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    map.on('click', function (e) {
      if (Date.now() - touchedAt > 800) drop(e.lngLat); // a mouse
    });

    return {
      map: map,
      setPin: function (p) { pin = p; setPinMarker(p); },
      getPin: function () { return pin; },
      clearRound: function () {
        pin = null;
        locked = false;
        setPinMarker(null);
        setLabel(null);
        clearSites();
        setLine([]);
        map.easeTo({ zoom: 1.4, duration: 600 });
      },
      lockReveal: function (guess, sites, nearest, line, done) {
        pin = guess;
        locked = true;
        setPinMarker(guess);
        clearSites();
        (sites || []).forEach(function (s) {
          siteMarkers.push(new maplibre.Marker({ element: dot('site', s.city) }).setLngLat([s.lon, s.lat]).addTo(map));
        });
        var target = nearest || (sites && sites[0]);
        if (guess && target) {
          var path = greatCircle(guess, target);
          setLine(line && line.perfect ? [] : [{ type: 'Feature', properties: { color: line && line.color }, geometry: { type: 'LineString', coordinates: path } }]);
          focus(target, 3, function () {
            if (line && line.perfect && locked) burst();
            // Once the camera stops, put the label on the part of the line that is on screen.
            if (line && locked) {
              var w = container.clientWidth, h = container.clientHeight, at = path[56];
              for (var i = 32; i <= 56; i++) {
                var pt = map.project(path[i]);
                // The top corner holds the map's credit badge.
                var badge = pt.y < 70 && pt.x > w - 210;
                if (pt.x > 80 && pt.x < w - 80 && pt.y > 40 && pt.y < h * 0.4 && !badge) { at = path[i]; break; }
              }
              setLabel(at, line.label, line.color);
            }
            if (done) done();
          });
        } else if (done) done();
      },
      revealFocus: function (site) { focus(site, 3); },
      setLocked: function (v) { locked = !!v; },
      resize: function () { map.resize(); },
      destroy: function () { map.remove(); },
    };
  }

  root.MadeHereMap = { create: createMap, greatCircle: greatCircle, isPin: isPin };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MadeHereMap;
})(typeof window !== 'undefined' ? window : globalThis);
