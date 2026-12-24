/* MadeHere globe on MapLibre GL, with self-hosted Natural Earth data (public domain).
 * Same interface as globe.js, which stays as the fallback. Borders, cities and names are drawn as
 * vectors, so they stay sharp at any zoom, and the map follows the finger, so dragging slows as you zoom in. */
(function (root) {
  'use strict';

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

  function style(base) {
    function data(name) { return { type: 'geojson', data: base + name + '.json', maxzoom: 10 }; }
    function cityLayers(id, maxRank, minzoom, size) {
      var filter = ['<=', ['get', 'rank'], maxRank];
      return [
        { id: id + '-dot', type: 'circle', source: 'cities', minzoom: minzoom, filter: filter,
          paint: { 'circle-radius': 2.6, 'circle-color': '#ffffff', 'circle-stroke-width': 1, 'circle-stroke-color': '#0b1a2e' } },
        { id: id + '-name', type: 'symbol', source: 'cities', minzoom: minzoom, filter: filter,
          layout: { 'text-field': ['get', 'name'], 'text-size': size, 'text-anchor': 'left', 'text-offset': [0.55, 0],
            'symbol-sort-key': ['get', 'rank'] },
          paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b1a2e', 'text-halo-width': 1.4 } },
      ];
    }
    return {
      version: 8,
      projection: { type: 'globe' },
      sources: {
        countries: data('countries'), states: data('states'), lakes: data('lakes'),
        'country-labels': data('country-labels'), cities: data('cities'),
        line: { type: 'geojson', data: empty() },
      },
      sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 4, 0.3, 6, 0] },
      layers: [
        { id: 'ocean', type: 'background', paint: { 'background-color': '#12365c' } },
        { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': '#4d7a52' } },
        { id: 'lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': '#12365c' } },
        { id: 'states', type: 'line', source: 'states', minzoom: 3.2,
          paint: { 'line-color': 'rgba(244,239,230,0.38)', 'line-width': 0.8, 'line-dasharray': [3, 2] } },
        { id: 'borders', type: 'line', source: 'countries',
          paint: { 'line-color': '#e9f0d8', 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 6, 1.6] } },
        { id: 'country-name', type: 'symbol', source: 'country-labels', maxzoom: 6,
          filter: ['step', ['zoom'], ['<=', ['get', 'rank'], 2], 2.4, ['<=', ['get', 'rank'], 4], 3.6, true],
          layout: { 'text-field': ['get', 'name'], 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 15],
            'symbol-sort-key': ['get', 'rank'], 'text-transform': 'uppercase', 'text-letter-spacing': 0.06 },
          paint: { 'text-color': '#f7f2e2', 'text-halo-color': '#22402c', 'text-halo-width': 1.3 } },
      ].concat(
        cityLayers('major', 2, 3.2, 12),
        cityLayers('mid', 5, 4.6, 12),
        cityLayers('town', 20, 6, 12),
        [{ id: 'answer-line', type: 'line', source: 'line', paint: { 'line-color': '#f0c56a', 'line-width': 2.4 } }]
      ),
    };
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
    map.keyboard.disableRotation();

    var pin = null, pinMarker = null, siteMarkers = [], locked = false, ready = false, lineData = empty();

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
    function setPinMarker(p) {
      if (pinMarker) pinMarker.remove();
      pinMarker = p ? new maplibre.Marker({ element: dot('mine') }).setLngLat([p.lon, p.lat]).addTo(map) : null;
    }
    function setLine(features) {
      lineData = { type: 'FeatureCollection', features: features };
      if (ready) map.getSource('line').setData(lineData);
    }
    function clearSites() {
      siteMarkers.forEach(function (m) { m.remove(); });
      siteMarkers = [];
    }
    // Keep the answer above the result card that covers the lower part of the map.
    function focus(site, zoom) {
      if (!site) return;
      var h = container.clientHeight;
      map.easeTo({ center: [site.lon, site.lat], zoom: zoom == null ? map.getZoom() : zoom,
        offset: [0, -h * 0.24], duration: 900 });
    }

    map.on('load', function () { ready = true; map.getSource('line').setData(lineData); });
    map.on('click', function (e) {
      if (locked) return;
      var p = e.lngLat.wrap();
      pin = { lat: p.lat, lon: p.lng };
      setPinMarker(pin);
      onPin(pin);
    });

    return {
      map: map,
      setPin: function (p) { pin = p; setPinMarker(p); },
      getPin: function () { return pin; },
      clearRound: function () {
        pin = null;
        locked = false;
        setPinMarker(null);
        clearSites();
        setLine([]);
        map.easeTo({ zoom: 1.4, duration: 600 });
      },
      lockReveal: function (guess, sites, nearest) {
        pin = guess;
        locked = true;
        setPinMarker(guess);
        clearSites();
        (sites || []).forEach(function (s) {
          siteMarkers.push(new maplibre.Marker({ element: dot('site', s.city) }).setLngLat([s.lon, s.lat]).addTo(map));
        });
        var target = nearest || (sites && sites[0]);
        if (guess && target) {
          setLine([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: greatCircle(guess, target) } }]);
          focus(target, 3);
        }
      },
      revealFocus: function (site) { focus(site, 3); },
      setLocked: function (v) { locked = !!v; },
      resize: function () { map.resize(); },
      destroy: function () { map.remove(); },
    };
  }

  root.MadeHereMap = { create: createMap, greatCircle: greatCircle };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MadeHereMap;
})(typeof window !== 'undefined' ? window : globalThis);
