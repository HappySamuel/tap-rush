/* Minimal QR code generator (byte mode, ECC level M, versions 1-10).
 * No dependencies. Works in browser (window.QR) and Node (module.exports).
 * QR.encode(text) -> { size, get(x,y) }   ;  QR.toSvg(text, {margin, dark, light})
 */
(function (root) {
  'use strict';

  // [dataCodewordsPerBlock for group1, blocks1, dataPerBlock group2, blocks2, ecPerBlock] per version, ECC M
  var VERS = [
    null,
    { b1: 1, d1: 16, b2: 0, d2: 0, ec: 10 },
    { b1: 1, d1: 28, b2: 0, d2: 0, ec: 16 },
    { b1: 1, d1: 44, b2: 0, d2: 0, ec: 26 },
    { b1: 2, d1: 32, b2: 0, d2: 0, ec: 18 },
    { b1: 2, d1: 43, b2: 0, d2: 0, ec: 24 },
    { b1: 4, d1: 27, b2: 0, d2: 0, ec: 16 },
    { b1: 4, d1: 31, b2: 0, d2: 0, ec: 18 },
    { b1: 2, d1: 38, b2: 2, d2: 39, ec: 22 },
    { b1: 3, d1: 36, b2: 2, d2: 37, ec: 22 },
    { b1: 4, d1: 43, b2: 1, d2: 44, ec: 26 }
  ];
  var ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  // GF(256)
  var EXP = new Array(512), LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x; LOG[x] = i;
      x <<= 1; if (x & 0x100) x ^= 0x11d;
    }
    for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();
  function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

  function rsGenerator(deg) {
    var poly = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(poly.length + 1).fill(0);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gmul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly; // length deg+1, leading coeff 1
  }
  function rsRemainder(data, gen) {
    var deg = gen.length - 1;
    var rem = new Array(deg).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ rem[0];
      rem.shift(); rem.push(0);
      for (var j = 0; j < deg; j++) rem[j] ^= gmul(gen[j + 1], factor);
    }
    return rem;
  }

  function utf8(str) {
    var out = [];
    var s = unescape(encodeURIComponent(str));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function dataCapacity(v) { var o = VERS[v]; return o.b1 * o.d1 + o.b2 * o.d2; }

  function encode(text) {
    var bytes = utf8(text);
    var ver = 0;
    for (var v = 1; v <= 10; v++) {
      var ccBits = v < 10 ? 8 : 16;
      if (4 + ccBits + 8 * bytes.length <= 8 * dataCapacity(v)) { ver = v; break; }
    }
    if (!ver) throw new Error('QR: text too long');
    var info = VERS[ver];
    var size = ver * 4 + 17;

    // bit stream
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4);
    put(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    var capBits = 8 * dataCapacity(ver);
    for (var t = 0; t < 4 && bits.length < capBits; t++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var byte = 0;
      for (var j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      data.push(byte);
    }
    for (var pad = 0xec; data.length < dataCapacity(ver); pad ^= 0xec ^ 0x11) data.push(pad);

    // split into blocks, add ECC, interleave
    var blocks = [], pos = 0, gen = rsGenerator(info.ec);
    for (i = 0; i < info.b1 + info.b2; i++) {
      var len = i < info.b1 ? info.d1 : info.d2;
      var d = data.slice(pos, pos + len); pos += len;
      blocks.push({ d: d, e: rsRemainder(d, gen) });
    }
    var final = [];
    var maxD = Math.max(info.d1, info.d2);
    for (i = 0; i < maxD; i++) blocks.forEach(function (b) { if (i < b.d.length) final.push(b.d[i]); });
    for (i = 0; i < info.ec; i++) blocks.forEach(function (b) { final.push(b.e[i]); });

    // matrix
    var mod = [], isFn = [];
    for (i = 0; i < size; i++) { mod.push(new Array(size).fill(false)); isFn.push(new Array(size).fill(false)); }
    function setFn(x, y, val) { mod[y][x] = !!val; isFn[y][x] = true; }

    for (i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFn(xx, yy, dist !== 2 && dist !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var ap = ALIGN[ver], n = ap.length;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++)
        setFn(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    // reserve format area
    function drawFormat(mask) {
      var d = (0 << 3) | mask; // ECC M = 0b00
      var rem = d;
      for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bitsF = ((d << 10) | rem) ^ 0x5412;
      function bit(k) { return ((bitsF >>> k) & 1) !== 0; }
      for (var k = 0; k <= 5; k++) setFn(8, k, bit(k));
      setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
      for (k = 9; k < 15; k++) setFn(14 - k, 8, bit(k));
      for (k = 0; k < 8; k++) setFn(size - 1 - k, 8, bit(k));
      for (k = 8; k < 15; k++) setFn(8, size - 15 + k, bit(k));
      setFn(8, size - 8, true);
    }
    drawFormat(0);
    if (ver >= 7) {
      var rem = ver;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      var vb = (ver << 12) | rem;
      for (i = 0; i < 18; i++) {
        var color = ((vb >>> i) & 1) !== 0, a = size - 11 + (i % 3), b = Math.floor(i / 3);
        setFn(a, b, color); setFn(b, a, color);
      }
    }

    // place codewords
    var bi = 0, total = final.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (j = 0; j < 2; j++) {
          var x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert;
          if (!isFn[y][x] && bi < total) {
            mod[y][x] = ((final[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0;
            bi++;
          }
        }
      }
    }

    function applyMask(m) {
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
        if (isFn[y][x]) continue;
        var inv;
        switch (m) {
          case 0: inv = (x + y) % 2 === 0; break;
          case 1: inv = y % 2 === 0; break;
          case 2: inv = x % 3 === 0; break;
          case 3: inv = (x + y) % 3 === 0; break;
          case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: inv = (x * y) % 2 + (x * y) % 3 === 0; break;
          case 6: inv = ((x * y) % 2 + (x * y) % 3) % 2 === 0; break;
          default: inv = ((x + y) % 2 + (x * y) % 3) % 2 === 0;
        }
        if (inv) mod[y][x] = !mod[y][x];
      }
    }
    function penalty() {
      var p = 0, x, y, run, dark = 0;
      for (y = 0; y < size; y++) {
        run = 1;
        for (x = 1; x < size; x++) {
          if (mod[y][x] === mod[y][x - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
        }
      }
      for (x = 0; x < size; x++) {
        run = 1;
        for (y = 1; y < size; y++) {
          if (mod[y][x] === mod[y - 1][x]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
        }
      }
      for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) {
        var c = mod[y][x];
        if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3;
      }
      var pat = [true, false, true, true, true, false, true];
      function matchAt(get, k) {
        for (var q = 0; q < 7; q++) if (get(k + q) !== pat[q]) return false;
        return true;
      }
      function lightRun(get, from, to) {
        if (from < 0 || to > size) return false;
        for (var q = from; q < to; q++) if (get(q)) return false;
        return true;
      }
      for (y = 0; y < size; y++) {
        var gr = function (k) { return mod[y][k]; };
        for (x = 0; x + 7 <= size; x++) if (matchAt(gr, x)) {
          if (lightRun(gr, x - 4, x) ) p += 40;
          if (lightRun(gr, x + 7, x + 11) ) p += 40;
        }
      }
      for (x = 0; x < size; x++) {
        var gc = function (k) { return mod[k][x]; };
        for (y = 0; y + 7 <= size; y++) if (matchAt(gc, y)) {
          if (lightRun(gc, y - 4, y)) p += 40;
          if (lightRun(gc, y + 7, y + 11)) p += 40;
        }
      }
      for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (mod[y][x]) dark++;
      var tot = size * size;
      var k = Math.ceil(Math.abs(dark * 20 - tot * 10) / tot) - 1;
      p += k * 10;
      return p;
    }

    var best = 0, bestPen = Infinity;
    for (var m = 0; m < 8; m++) {
      applyMask(m); drawFormat(m);
      var pen = penalty();
      if (pen < bestPen) { bestPen = pen; best = m; }
      applyMask(m); // undo
    }
    applyMask(best); drawFormat(best);

    return { size: size, version: ver, get: function (x, y) { return mod[y][x]; } };
  }

  function toSvg(text, opts) {
    opts = opts || {};
    var margin = opts.margin == null ? 2 : opts.margin;
    var dark = opts.dark || '#000', light = opts.light || '#fff';
    var q = encode(text), s = q.size + margin * 2, d = '';
    for (var y = 0; y < q.size; y++) {
      var x = 0;
      while (x < q.size) {
        if (q.get(x, y)) {
          var x0 = x;
          while (x < q.size && q.get(x, y)) x++;
          d += 'M' + (x0 + margin) + ' ' + (y + margin) + 'h' + (x - x0) + 'v1h-' + (x - x0) + 'z';
        } else x++;
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" shape-rendering="crispEdges">' +
      '<rect width="100%" height="100%" fill="' + light + '"/><path d="' + d + '" fill="' + dark + '"/></svg>';
  }

  var QR = { encode: encode, toSvg: toSvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = QR;
  else root.QR = QR;
})(typeof window !== 'undefined' ? window : this);
