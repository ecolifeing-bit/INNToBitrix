(function () {
  if (window !== window.top) return;
  if (typeof innToB24IsGoogleSheetsPage !== 'function' || !innToB24IsGoogleSheetsPage()) return;

  var host = null;
  var marks = {};
  var hideTimer = 0;

  function ensureHost() {
    if (host && host.isConnected) return host;
    host = document.getElementById('inn-to-b24-sheets-marks');
    if (!host) {
      host = document.createElement('div');
      host.id = 'inn-to-b24-sheets-marks';
      document.documentElement.appendChild(host);
    }
    return host;
  }

  function syncRects(rects) {
    var root = ensureHost();
    var next = {};
    (rects || []).forEach(function (r) {
      if (!r || !r.inn) return;
      var key = r.inn + ':' + Math.round(r.left) + ':' + Math.round(r.top);
      var el = marks[key];
      if (!el) {
        el = document.createElement('span');
        el.className = 'inn-to-b24-mark inn-to-b24-mark--overlay';
        el.setAttribute('data-inn-to-b24', r.inn);
        el.setAttribute('title', 'Открыть ИНН');
        root.appendChild(el);
      }
      el.style.left = r.left + 'px';
      el.style.top = r.top + 'px';
      el.style.width = Math.max(18, r.width) + 'px';
      el.style.height = Math.max(12, r.height) + 'px';
      next[key] = el;
    });
    Object.keys(marks).forEach(function (key) {
      if (!next[key] && marks[key] && marks[key].parentNode) marks[key].parentNode.removeChild(marks[key]);
    });
    marks = next;
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window) return;
    var data = ev.data;
    if (!data || data.source !== 'inn-to-b24-sheets' || !Array.isArray(data.rects)) return;
    if (hideTimer) cancelAnimationFrame(hideTimer);
    syncRects(data.rects);
    hideTimer = requestAnimationFrame(function () {
      hideTimer = 0;
    });
  });
})();
