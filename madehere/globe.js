/* Lightweight WebGL Earth: drag to rotate, wheel/pinch zoom, tap to pick lat/lon. */
(function (root) {
  'use strict';

  var VERT = [
    'attribute vec3 aPos;',
    'attribute vec2 aUv;',
    'uniform mat4 uMVP;',
    'uniform mat3 uRot;',
    'varying vec2 vUv;',
    'varying vec3 vN;',
    'void main(){',
    '  vUv = aUv;',
    '  vN = normalize(uRot * aPos);',
    '  gl_Position = uMVP * vec4(aPos, 1.0);',
    '}',
  ].join('\n');

  var FRAG = [
    'precision mediump float;',
    'uniform sampler2D uTex;',
    'uniform vec3 uLight;',
    'varying vec2 vUv;',
    'varying vec3 vN;',
    'void main(){',
    '  vec3 n = normalize(vN);',
    '  vec3 albedo = texture2D(uTex, vUv).rgb;',
    '  float ndl = max(dot(n, normalize(uLight)), 0.0);',
    '  float wrap = ndl * 0.72 + 0.28;',
    '  float rim = pow(1.0 - max(n.z, 0.0), 2.4);',
    '  vec3 color = albedo * wrap + vec3(0.18, 0.38, 0.72) * rim * 0.55;',
    '  gl_FragColor = vec4(color, 1.0);',
    '}',
  ].join('\n');

  var ATM_VERT = [
    'attribute vec3 aPos;',
    'uniform mat4 uMVP;',
    'varying vec3 vN;',
    'void main(){',
    '  vN = aPos;',
    '  gl_Position = uMVP * vec4(aPos, 1.0);',
    '}',
  ].join('\n');

  var ATM_FRAG = [
    'precision mediump float;',
    'varying vec3 vN;',
    'void main(){',
    '  float rim = pow(1.0 - abs(normalize(vN).z), 2.2);',
    '  gl_FragColor = vec4(0.35, 0.62, 1.0, rim * 0.42);',
    '}',
  ].join('\n');

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'shader');
    }
    return s;
  }

  function program(gl, vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p) || 'program');
    }
    return p;
  }

  function mat4Identity() {
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }

  function mat4Multiply(a, b) {
    var o = new Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  function mat4Perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2);
    var nf = 1 / (near - far);
    return [
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ];
  }

  function mat4Translate(z) {
    var m = mat4Identity();
    m[14] = z;
    return m;
  }

  function quatIdentity() { return [0, 0, 0, 1]; }

  function quatMul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
  }

  function quatNorm(q) {
    var n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
  }

  function quatFromAxisAngle(x, y, z, ang) {
    var h = ang * 0.5;
    var s = Math.sin(h);
    var n = Math.hypot(x, y, z) || 1;
    return [x / n * s, y / n * s, z / n * s, Math.cos(h)];
  }

  function quatFromTo(from, to) {
    var ax = from[0], ay = from[1], az = from[2];
    var bx = to[0], by = to[1], bz = to[2];
    var cx = ay * bz - az * by;
    var cy = az * bx - ax * bz;
    var cz = ax * by - ay * bx;
    var d = ax * bx + ay * by + az * bz;
    if (d > 0.999999) return quatIdentity();
    if (d < -0.999999) {
      var ox = Math.abs(ax) < 0.9 ? 1 : 0;
      var oy = ox ? 0 : 1;
      var rx = ay * 0 - az * oy;
      var ry = az * ox - ax * 0;
      var rz = ax * oy - ay * ox;
      return quatFromAxisAngle(rx, ry, rz, Math.PI);
    }
    return quatNorm([cx, cy, cz, 1 + d]);
  }

  function quatToMat3(q) {
    var x = q[0], y = q[1], z = q[2], w = q[3];
    var xx = x * x, yy = y * y, zz = z * z;
    var xy = x * y, xz = x * z, yz = y * z;
    var wx = w * x, wy = w * y, wz = w * z;
    return [
      1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy),
      2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx),
      2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy),
    ];
  }

  function rotateVec(q, v) {
    var m = quatToMat3(q);
    return [
      m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
      m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
      m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
    ];
  }

  function invertQuat(q) { return [-q[0], -q[1], -q[2], q[3]]; }

  function latLonToVec(lat, lon) {
    var la = lat * Math.PI / 180;
    var lo = lon * Math.PI / 180;
    var cl = Math.cos(la);
    // Camera looks from +Z with +Y up. Negating Z puts east on the right
    // when north is up, instead of mirroring the continents.
    return [cl * Math.cos(lo), Math.sin(la), -cl * Math.sin(lo)];
  }

  function vecToLatLon(v) {
    var n = Math.hypot(v[0], v[1], v[2]) || 1;
    var x = v[0] / n, y = v[1] / n, z = v[2] / n;
    return {
      lat: Math.asin(Math.max(-1, Math.min(1, y))) * 180 / Math.PI,
      lon: Math.atan2(-z, x) * 180 / Math.PI,
    };
  }

  function slerp(a, b, t) {
    var ax = a[0], ay = a[1], az = a[2];
    var bx = b[0], by = b[1], bz = b[2];
    var dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
    var omega = Math.acos(dot);
    if (omega < 1e-6) return [ax, ay, az];
    var so = Math.sin(omega);
    var s0 = Math.sin((1 - t) * omega) / so;
    var s1 = Math.sin(t * omega) / so;
    return [ax * s0 + bx * s1, ay * s0 + by * s1, az * s0 + bz * s1];
  }

  function buildSphere(latBands, lonBands) {
    var pos = [];
    var uv = [];
    var idx = [];
    // Equirectangular earth-day.jpg: u=0 is lon -180, u=0.5 is lon 0.
    // After UNPACK_FLIP_Y, v=1 is the north pole. Use the same latLonToVec as
    // markers and picking so a site lands on its texture pixel.
    for (var lat = 0; lat <= latBands; lat++) {
      var v = 1 - lat / latBands;
      var latDeg = 90 - (lat / latBands) * 180;
      for (var lon = 0; lon <= lonBands; lon++) {
        var u = lon / lonBands;
        var lonDeg = -180 + u * 360;
        var p = latLonToVec(latDeg, lonDeg);
        pos.push(p[0], p[1], p[2]);
        uv.push(u, v);
      }
    }
    for (var i = 0; i < latBands; i++) {
      for (var j = 0; j < lonBands; j++) {
        var a = i * (lonBands + 1) + j;
        var b = a + lonBands + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return { pos: pos, uv: uv, idx: idx };
  }

  function createGlobe(canvas, overlay, opts) {
    opts = opts || {};
    var gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL unavailable');
    var earthProg = program(gl, VERT, FRAG);
    var atmProg = program(gl, ATM_VERT, ATM_FRAG);
    var mesh = buildSphere(64, 96);
    var posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.pos), gl.STATIC_DRAW);
    var uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.uv), gl.STATIC_DRAW);
    var idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.idx), gl.STATIC_DRAW);
    var indexCount = mesh.idx.length;

    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 50, 90, 255]));

    var img = new Image();
    img.onload = function () {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // Image rows start at the north pole; WebGL v=0 is the first uploaded row
      // unless the upload is flipped. Markers treat +Y as north, so flip Y and
      // keep v=1 on the north pole.
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      draw();
    };
    img.src = opts.textureUrl || 'textures/earth-day.jpg';

    var quat = quatFromAxisAngle(0, 1, 0, -0.6);
    quat = quatMul(quatFromAxisAngle(1, 0, 0, 0.35), quat);
    var dist = 3.15;
    var minDist = 1.55;
    var maxDist = 4.6;
    var dragging = false;
    var rotating = false;
    var suppressTap = false;
    var startX = 0;
    var startY = 0;
    var pointers = {};
    var pinch0 = 0;
    var dist0 = dist;
    var tapSlop = 16;
    // A finger that rests before lifting rolls further than a quick tap, and still means "pin here".
    var holdMs = 250;
    var holdSlop = 36;
    var downAt = 0;
    var held = false;
    var lastX = 0;
    var lastY = 0;
    var pin = null;
    var sites = [];
    var lineTo = null;
    var lineStyle = null;
    var locked = false;
    var raf = 0;
    var onPin = typeof opts.onPin === 'function' ? opts.onPin : function () {};

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = canvas.clientWidth;
      var h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      overlay.width = canvas.width;
      overlay.height = canvas.height;
      overlay.style.width = w + 'px';
      overlay.style.height = h + 'px';
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    }

    function mvp() {
      var aspect = canvas.width / Math.max(1, canvas.height);
      var proj = mat4Perspective(38 * Math.PI / 180, aspect, 0.1, 20);
      var view = mat4Translate(-dist);
      var rot = quatToMat3(quat);
      var model = [
        rot[0], rot[1], rot[2], 0,
        rot[3], rot[4], rot[5], 0,
        rot[6], rot[7], rot[8], 0,
        0, 0, 0, 1,
      ];
      return { mvp: mat4Multiply(proj, mat4Multiply(view, model)), rot: rot, proj: proj, view: view };
    }

    function project(lat, lon, mats) {
      var v = latLonToVec(lat, lon);
      var r = rotateVec(quat, v);
      if (r[2] < 0.02) return null;
      var clipX = r[0];
      var clipY = r[1];
      var clipZ = r[2] - dist;
      var aspect = canvas.width / Math.max(1, canvas.height);
      var f = 1 / Math.tan(38 * Math.PI / 360);
      var ndcX = (f / aspect) * clipX / -clipZ;
      var ndcY = f * clipY / -clipZ;
      return {
        x: (ndcX * 0.5 + 0.5) * overlay.width,
        y: (1 - (ndcY * 0.5 + 0.5)) * overlay.height,
        z: r[2],
      };
    }

    function drawOverlay(mats) {
      var ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      var dpr = overlay.width / Math.max(1, overlay.clientWidth || canvas.clientWidth);
      function mark(lat, lon, fill, ring, label) {
        var p = project(lat, lon, mats);
        if (!p) return;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 2.4 * dpr;
        ctx.strokeStyle = ring;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 13 * dpr, 0, Math.PI * 2);
        ctx.lineWidth = 1.6 * dpr;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.stroke();
        if (label) {
          ctx.font = '600 ' + Math.round(12 * dpr) + 'px Outfit, system-ui, sans-serif';
          ctx.fillStyle = '#f4efe6';
          ctx.strokeStyle = 'rgba(8,12,20,0.7)';
          ctx.lineWidth = 3 * dpr;
          ctx.strokeText(label, p.x + 10 * dpr, p.y - 8 * dpr);
          ctx.fillText(label, p.x + 10 * dpr, p.y - 8 * dpr);
        }
      }
      if (lineTo && pin) {
        var a = latLonToVec(pin.lat, pin.lon);
        var b = latLonToVec(lineTo.lat, lineTo.lon);
        ctx.beginPath();
        var started = false;
        for (var i = 0; i <= 48; i++) {
          var v = slerp(a, b, i / 48);
          var ll = vecToLatLon(v);
          var p = project(ll.lat, ll.lon, mats);
          if (!p) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; }
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = (lineStyle && lineStyle.color) || 'rgba(240, 197, 106, 0.95)';
        ctx.lineWidth = 3.5 * dpr;
        ctx.stroke();
        var mid = vecToLatLon(slerp(a, b, 0.7));
        var at = lineStyle && project(mid.lat, mid.lon, mats);
        if (at) {
          ctx.font = '700 ' + Math.round(13 * dpr) + 'px Outfit, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 4 * dpr;
          ctx.strokeStyle = 'rgba(8,12,20,0.85)';
          ctx.strokeText(lineStyle.label, at.x, at.y - 10 * dpr);
          ctx.fillStyle = '#f3ead8';
          ctx.fillText(lineStyle.label, at.x, at.y - 10 * dpr);
          ctx.textAlign = 'start';
        }
      }
      sites.forEach(function (s) {
        mark(s.lat, s.lon, '#7dbe96', '#e8ffe8', s.city || '');
      });
      if (pin) mark(pin.lat, pin.lon, '#f0c56a', '#fff6d8', '');
    }

    function draw() {
      var mats = mvp();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      gl.useProgram(earthProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      var aPos = gl.getAttribLocation(earthProg, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      var aUv = gl.getAttribLocation(earthProg, 'aUv');
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.uniformMatrix4fv(gl.getUniformLocation(earthProg, 'uMVP'), false, new Float32Array(mats.mvp));
      gl.uniformMatrix3fv(gl.getUniformLocation(earthProg, 'uRot'), false, new Float32Array(mats.rot));
      gl.uniform3f(gl.getUniformLocation(earthProg, 'uLight'), 0.45, 0.35, 0.82);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(earthProg, 'uTex'), 0);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);

      gl.useProgram(atmProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      var aPos2 = gl.getAttribLocation(atmProg, 'aPos');
      gl.enableVertexAttribArray(aPos2);
      gl.vertexAttribPointer(aPos2, 3, gl.FLOAT, false, 0, 0);
      var atmMvp = mats.mvp.slice();
      // Slightly larger atmosphere shell.
      var scale = 1.035;
      var rot = mats.rot;
      var model = [
        rot[0] * scale, rot[1] * scale, rot[2] * scale, 0,
        rot[3] * scale, rot[4] * scale, rot[5] * scale, 0,
        rot[6] * scale, rot[7] * scale, rot[8] * scale, 0,
        0, 0, 0, 1,
      ];
      var aspect = canvas.width / Math.max(1, canvas.height);
      var proj = mat4Perspective(38 * Math.PI / 180, aspect, 0.1, 20);
      var view = mat4Translate(-dist);
      atmMvp = mat4Multiply(proj, mat4Multiply(view, model));
      gl.uniformMatrix4fv(gl.getUniformLocation(atmProg, 'uMVP'), false, new Float32Array(atmMvp));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.cullFace(gl.FRONT);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);

      drawOverlay(mats);
    }

    function dragScale() {
      var rect = canvas.getBoundingClientRect();
      return Math.PI / Math.max(160, Math.min(rect.width, rect.height));
    }

    function applyScreenDrag(dx, dy) {
      quat = dragRotate(quat, dx, dy, dragScale());
    }

    function alignNorth() {
      var north = rotateVec(quat, [0, 1, 0]);
      var ang = Math.atan2(north[0], north[1]);
      if (Math.abs(ang) < 1e-6) return;
      // Positive Z rotation increases atan2(x, y), so add ang to cancel the roll.
      quat = quatNorm(quatMul(quatFromAxisAngle(0, 0, 1, ang), quat));
    }

    function faceLatLon(lat, lon) {
      var facing = rotateVec(quat, latLonToVec(lat, lon));
      quat = quatNorm(quatMul(quatFromTo(facing, [0, 0, 1]), quat));
      alignNorth();
    }

    function revealBand() {
      var minY = overlay.height * 0.16;
      var maxY = overlay.height * 0.36;
      var reveal = document.getElementById('reveal');
      var card = reveal && !reveal.hidden ? reveal.querySelector('.card') : null;
      if (card) {
        var overlayRect = overlay.getBoundingClientRect();
        var cardTop = card.getBoundingClientRect().top;
        var dpr = overlay.height / Math.max(1, overlayRect.height);
        var clearY = (cardTop - overlayRect.top - 36) * dpr;
        if (isFinite(clearY)) maxY = Math.min(maxY, Math.max(minY + 8, clearY));
      }
      return { minY: minY, maxY: maxY, target: (minY + maxY) / 2 };
    }

    function viewFromOverlayPixel(px, py) {
      var rect = canvas.getBoundingClientRect();
      var clientX = rect.left + (px / Math.max(1, overlay.width)) * rect.width;
      var clientY = rect.top + (py / Math.max(1, overlay.height)) * rect.height;
      return viewHit(clientX, clientY, false);
    }

    function revealFocus(lat, lon) {
      if (!isFinite(lat) || !isFinite(lon)) {
        draw();
        return;
      }
      faceLatLon(lat, lon);
      var band = revealBand();
      var want = viewFromOverlayPixel(overlay.width / 2, band.target);
      var current = rotateVec(quat, latLonToVec(lat, lon));
      if (want) {
        quat = quatNorm(quatMul(quatFromTo(current, want), quat));
      }
      draw();
    }

    function pointerPos(e) {
      return { x: e.clientX, y: e.clientY };
    }

    function rayDir(clientX, clientY) {
      var r = canvas.getBoundingClientRect();
      var x = ((clientX - r.left) / r.width) * 2 - 1;
      var y = 1 - ((clientY - r.top) / r.height) * 2;
      var aspect = r.width / Math.max(1, r.height);
      var f = Math.tan(38 * Math.PI / 360);
      var dirCam = [x * f * aspect, y * f, -1];
      var n = Math.hypot(dirCam[0], dirCam[1], dirCam[2]) || 1;
      return [dirCam[0] / n, dirCam[1] / n, dirCam[2] / n];
    }

    function viewHit(clientX, clientY, clampMiss) {
      var dirCam = rayDir(clientX, clientY);
      var origin = [0, 0, dist];
      var b = origin[0] * dirCam[0] + origin[1] * dirCam[1] + origin[2] * dirCam[2];
      var c = origin[0] * origin[0] + origin[1] * origin[1] + origin[2] * origin[2] - 1;
      var disc = b * b - c;
      var hit;
      if (disc >= 0) {
        var t = -b - Math.sqrt(disc);
        if (t < 0) t = -b + Math.sqrt(disc);
        if (t < 0) return null;
        hit = [origin[0] + dirCam[0] * t, origin[1] + dirCam[1] * t, origin[2] + dirCam[2] * t];
      } else if (clampMiss) {
        var px = origin[0] + dirCam[0] * (-b);
        var py = origin[1] + dirCam[1] * (-b);
        var pz = origin[2] + dirCam[2] * (-b);
        var pn = Math.hypot(px, py, pz) || 1;
        hit = [px / pn, py / pn, pz / pn];
        if (hit[2] < 0.05) hit[2] = 0.05;
      } else {
        return null;
      }
      var hn = Math.hypot(hit[0], hit[1], hit[2]) || 1;
      return [hit[0] / hn, hit[1] / hn, hit[2] / hn];
    }

    function pick(clientX, clientY) {
      var hit = viewHit(clientX, clientY, false);
      if (!hit) return null;
      var local = rotateVec(invertQuat(quat), hit);
      return vecToLatLon(local);
    }

    function pinchDistance() {
      var ids = Object.keys(pointers);
      if (ids.length < 2) return 0;
      var a = pointers[ids[0]];
      var b = pointers[ids[1]];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }

    canvas.addEventListener('pointerdown', function (e) {
      canvas.setPointerCapture(e.pointerId);
      pointers[e.pointerId] = pointerPos(e);
      if (Object.keys(pointers).length === 1) {
        dragging = true;
        rotating = false;
        suppressTap = false;
        startX = e.clientX;
        startY = e.clientY;
        downAt = e.timeStamp;
        held = false;
        lastX = e.clientX;
        lastY = e.clientY;
      } else if (Object.keys(pointers).length === 2) {
        dragging = false;
        rotating = false;
        suppressTap = true;
        pinch0 = pinchDistance();
        dist0 = dist;
      }
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = pointerPos(e);
      if (Object.keys(pointers).length >= 2) {
        var d = pinchDistance();
        if (pinch0 > 0) {
          dist = Math.max(minDist, Math.min(maxDist, dist0 * (pinch0 / d)));
          draw();
        }
        return;
      }
      if (!dragging) return;
      var travel = Math.hypot(e.clientX - startX, e.clientY - startY);
      // Still inside the tap circle this long after touching down: this is a press, so give it more room.
      if (!rotating && e.timeStamp - downAt >= holdMs) held = true;
      if (!rotating && travel < (held ? holdSlop : tapSlop)) return;
      if (!rotating) {
        rotating = true;
        lastX = startX;
        lastY = startY;
      }
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (dx || dy) {
        applyScreenDrag(dx, dy);
        draw();
      }
    });

    function endPointer(e) {
      var was = pointers[e.pointerId];
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinch0 = 0;
      if (Object.keys(pointers).length === 1) {
        var remainId = Object.keys(pointers)[0];
        var remain = pointers[remainId];
        dragging = true;
        rotating = false;
        suppressTap = true;
        startX = remain.x;
        startY = remain.y;
        lastX = remain.x;
        lastY = remain.y;
        return;
      }
      if (Object.keys(pointers).length === 0) {
        var travel = was ? Math.hypot(e.clientX - startX, e.clientY - startY) : tapSlop + 1;
        var pressed = held || e.timeStamp - downAt >= holdMs;
        var canPin = was && !suppressTap && !rotating && travel <= (pressed ? holdSlop : tapSlop) && !locked;
        dragging = false;
        rotating = false;
        if (canPin) {
          // A press pins where the finger first landed, not where it rolled to.
          var hit = pressed ? pick(startX, startY) : pick(e.clientX, e.clientY);
          if (hit) {
            pin = hit;
            draw();
            onPin(hit);
          }
        }
        suppressTap = false;
      }
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    // A long press must not open the browser's own menu, which would cancel the touch.
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      dist = Math.max(minDist, Math.min(maxDist, dist * (e.deltaY > 0 ? 1.06 : 0.94)));
      draw();
    }, { passive: false });

    window.addEventListener('resize', resize);
    resize();

    return {
      setPin: function (p) { pin = p; draw(); },
      getPin: function () { return pin; },
      clearRound: function () {
        pin = null;
        sites = [];
        lineTo = null;
        locked = false;
        draw();
      },
      lockReveal: function (guess, revealSites, nearest, line, done) {
        lineStyle = line || null;
        pin = guess;
        sites = revealSites || [];
        lineTo = nearest || null;
        locked = true;
        var focus = nearest || (sites.length ? sites[0] : null);
        if (focus) revealFocus(focus.lat, focus.lon);
        else draw();
        if (done) setTimeout(done, 700);
      },
      revealFocus: function (site) {
        if (site) revealFocus(site.lat, site.lon);
      },
      setLocked: function (v) { locked = !!v; },
      resize: resize,
      destroy: function () {
        window.removeEventListener('resize', resize);
        if (raf) cancelAnimationFrame(raf);
      },
    };
  }

  // Yaw follows horizontal drag, pitch follows vertical drag, then roll is removed
  // so north stays up. Pitch stops before the view crosses a pole.
  function centerLatitude(q) {
    var facing = rotateVec(invertQuat(q), [0, 0, 1]);
    return Math.asin(Math.max(-1, Math.min(1, facing[1]))) * 180 / Math.PI;
  }

  function alignQuatNorth(q) {
    var north = rotateVec(q, [0, 1, 0]);
    var ang = Math.atan2(north[0], north[1]);
    if (Math.abs(ang) < 1e-6) return q;
    return quatNorm(quatMul(quatFromAxisAngle(0, 0, 1, ang), q));
  }

  function dragRotate(q, dx, dy, scale) {
    var step = scale || 0.005;
    var next = quatNorm(quatMul(quatFromAxisAngle(0, 1, 0, dx * step), q));
    var pitched = quatNorm(quatMul(quatFromAxisAngle(1, 0, 0, dy * step), next));
    if (Math.abs(centerLatitude(pitched)) <= 78) next = pitched;
    return alignQuatNorth(next);
  }

  root.MadeHereGlobe = {
    create: createGlobe,
    latLonToVec: latLonToVec,
    vecToLatLon: vecToLatLon,
    dragRotate: dragRotate,
    centerLatitude: centerLatitude,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MadeHereGlobe;
})(typeof window !== 'undefined' ? window : globalThis);
