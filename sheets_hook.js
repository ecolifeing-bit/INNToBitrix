/** MAIN world: перехват canvas.fillText, чтобы найти ИНН в ячейках Google Таблиц. */
(function () {
  if (window.__innToB24CanvasHook) return;
  window.__innToB24CanvasHook = true;

  function validateInn10(inn) {
    if (!/^\d{10}$/.test(inn)) return false;
    var n = inn.split('').map(Number);
    var c = [2, 4, 10, 3, 5, 9, 4, 6, 8];
    var s = 0;
    for (var i = 0; i < 9; i += 1) s += c[i] * n[i];
    return (s % 11) % 10 === n[9];
  }

  function validateInn12(inn) {
    if (!/^\d{12}$/.test(inn)) return false;
    var n = inn.split('').map(Number);
    var c1 = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
    var s1 = 0;
    for (var i = 0; i < 10; i += 1) s1 += c1[i] * n[i];
    if ((s1 % 11) % 10 !== n[10]) return false;
    var c2 = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
    var s2 = 0;
    for (var i = 0; i < 11; i += 1) s2 += c2[i] * n[i];
    return (s2 % 11) % 10 === n[11];
  }

  function isValidInn(inn) {
    return inn.length === 10 ? validateInn10(inn) : inn.length === 12 ? validateInn12(inn) : false;
  }

  function findInns(text) {
    var src = String(text || '');
    var hits = [];
    var re = /\d{12}|\d{10}/g;
    var m;
    while ((m = re.exec(src))) {
      var start = m.index;
      var inn = m[0];
      if (start > 0 && src.charAt(start - 1) >= '0' && src.charAt(start - 1) <= '9') continue;
      var end = start + inn.length;
      if (end < src.length && src.charAt(end) >= '0' && src.charAt(end) <= '9') continue;
      if (!isValidInn(inn)) continue;
      hits.push({ start: start, end: end, inn: inn });
    }
    var compact = src.replace(/[\s\-]/g, '');
    if (compact !== src) {
      var mapped = [];
      var k = 0;
      for (var i = 0; i < src.length; i += 1) {
        if (/[\s\-]/.test(src.charAt(i))) continue;
        mapped[k] = i;
        k += 1;
      }
      var re2 = /\d{12}|\d{10}/g;
      var m2;
      while ((m2 = re2.exec(compact))) {
        if (!isValidInn(m2[0])) continue;
        var a = mapped[m2.index];
        var b = mapped[m2.index + m2[0].length - 1];
        if (a == null || b == null) continue;
        hits.push({ start: a, end: b + 1, inn: m2[0] });
      }
    }
    return hits;
  }

  var canvasIds = new WeakMap();
  var nextCanvasId = 1;
  var glyphs = [];
  var flushTimer = 0;

  function canvasId(canvas) {
    if (!canvas) return 0;
    var id = canvasIds.get(canvas);
    if (!id) {
      id = nextCanvasId++;
      canvasIds.set(canvas, id);
    }
    return id;
  }

  function toViewport(ctx, x, y) {
    var canvas = ctx.canvas;
    if (!canvas || !canvas.getBoundingClientRect) return null;
    var m = ctx.getTransform();
    var pt = new DOMPoint(x, y).matrixTransform(m);
    var rect = canvas.getBoundingClientRect();
    var sx = canvas.width ? rect.width / canvas.width : 1;
    var sy = canvas.height ? rect.height / canvas.height : 1;
    return { left: rect.left + pt.x * sx, top: rect.top + pt.y * sy, sx: sx, sy: sy, rect: rect };
  }

  function record(ctx, text, x, y) {
    text = String(text || '');
    if (!text || text.length > 80 || !/\d/.test(text)) return;
    var canvas = ctx.canvas;
    if (!canvas || canvas.width < 20 || canvas.height < 20) return;
    var metrics;
    try {
      metrics = ctx.measureText(text);
    } catch (e) {
      return;
    }
    var w = metrics.width || 0;
    if (w <= 0) return;
    var ascent = metrics.actualBoundingBoxAscent || 11;
    var descent = metrics.actualBoundingBoxDescent || 3;
    var start = toViewport(ctx, x, y - ascent);
    var end = toViewport(ctx, x + w, y + descent);
    if (!start || !end) return;
    glyphs.push({
      cid: canvasId(canvas),
      x: x,
      y: y,
      text: text,
      innHits: findInns(text),
      left: Math.min(start.left, end.left),
      top: Math.min(start.top, end.top),
      width: Math.abs(end.left - start.left),
      height: Math.abs(end.top - start.top)
    });
    if (!flushTimer) flushTimer = requestAnimationFrame(flush);
  }

  function flush() {
    flushTimer = 0;
    var batch = glyphs;
    glyphs = [];
    var rects = [];
    var seen = {};
    function addRect(inn, left, top, width, height) {
      if (width < 8 || height < 6) return;
      var key = inn + ':' + Math.round(left) + ':' + Math.round(top);
      if (seen[key]) return;
      seen[key] = true;
      rects.push({
        inn: inn,
        left: Math.round(left * 10) / 10,
        top: Math.round(top * 10) / 10,
        width: Math.round(width * 10) / 10,
        height: Math.round(height * 10) / 10
      });
    }

    batch.forEach(function (g) {
      if (g.innHits && g.innHits.length) {
        g.innHits.forEach(function (hit) {
          var ratio = g.text.length ? (hit.end - hit.start) / g.text.length : 1;
          var offset = g.text.length ? hit.start / g.text.length : 0;
          addRect(hit.inn, g.left + g.width * offset, g.top, Math.max(24, g.width * ratio), g.height);
        });
      }
    });

    var groups = {};
    batch.forEach(function (g) {
      if (g.text.length > 4 && g.innHits && g.innHits.length) return;
      var key = g.cid + ':' + Math.round(g.top);
      if (!groups[key]) groups[key] = [];
      groups[key].push(g);
    });
    Object.keys(groups).forEach(function (key) {
      var list = groups[key].sort(function (a, b) {
        return a.left - b.left;
      });
      var joined = '';
      var map = [];
      list.forEach(function (g) {
        var from = joined.length;
        joined += g.text;
        for (var i = 0; i < g.text.length; i += 1) {
          map[from + i] = g;
        }
      });
      findInns(joined).forEach(function (hit) {
        var a = map[hit.start];
        var b = map[hit.end - 1] || a;
        if (!a) return;
        var left = a.left;
        var right = b.left + b.width;
        var top = Math.min(a.top, b.top);
        var bottom = Math.max(a.top + a.height, b.top + b.height);
        addRect(hit.inn, left, top, right - left, bottom - top);
      });
    });

    window.postMessage({ source: 'inn-to-b24-sheets', rects: rects.slice(0, 300) }, '*');
  }

  function wrap(proto) {
    if (!proto || proto.__innToB24Wrapped) return;
    var origFill = proto.fillText;
    var origStroke = proto.strokeText;
    if (typeof origFill === 'function') {
      proto.fillText = function (text, x, y, maxWidth) {
        try {
          record(this, text, x, y);
        } catch (e) {}
        if (maxWidth == null) return origFill.call(this, text, x, y);
        return origFill.call(this, text, x, y, maxWidth);
      };
    }
    if (typeof origStroke === 'function') {
      proto.strokeText = function (text, x, y, maxWidth) {
        try {
          record(this, text, x, y);
        } catch (e) {}
        if (maxWidth == null) return origStroke.call(this, text, x, y);
        return origStroke.call(this, text, x, y, maxWidth);
      };
    }
    proto.__innToB24Wrapped = true;
  }

  wrap(window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype);
  wrap(window.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype);
})();
