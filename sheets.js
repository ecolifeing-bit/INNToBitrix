(function () {
  if (window !== window.top) return;
  if (typeof innToB24IsGoogleSheetsPage !== 'function' || !innToB24IsGoogleSheetsPage()) return;

  var host = null;
  var root = null;
  var lastKey = '';
  var loading = false;
  var loadSeq = 0;
  var expanded = false;
  var inns = [];
  var statusText = '';

  function sheetKey() {
    var m = location.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!m) return '';
    var gid = '0';
    var gm = (location.hash || '').match(/gid=(\d+)/) || (location.search || '').match(/[?&]gid=(\d+)/);
    if (gm) gid = gm[1];
    return m[1] + ':' + gid;
  }

  function parseGvizJson(text) {
    var start = text.indexOf('{');
    var end = text.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('no json');
    return JSON.parse(text.slice(start, end + 1));
  }

  function innsFromGviz(data) {
    var table = data && data.table;
    if (!table || !table.rows) return [];
    var seen = {};
    var out = [];
    table.rows.forEach(function (row) {
      (row.c || []).forEach(function (cell) {
        if (!cell) return;
        var parts = [];
        if (cell.f != null) parts.push(String(cell.f));
        if (cell.v != null) parts.push(String(cell.v));
        parts.forEach(function (part) {
          innToB24ExtractInns(part).forEach(function (inn) {
            if (seen[inn]) return;
            seen[inn] = true;
            out.push(inn);
          });
        });
      });
    });
    (table.cols || []).forEach(function (col) {
      if (!col || col.label == null) return;
      innToB24ExtractInns(String(col.label)).forEach(function (inn) {
        if (seen[inn]) return;
        seen[inn] = true;
        out.push(inn);
      });
    });
    return out;
  }

  function parseCsv(text) {
    var rows = [];
    var row = [];
    var cell = '';
    var quoted = false;
    for (var i = 0; i < text.length; i += 1) {
      var ch = text.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') {
            cell += '"';
            i += 1;
          } else quoted = false;
        } else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  function innsFromCsv(text) {
    var seen = {};
    var out = [];
    parseCsv(text).forEach(function (row) {
      row.forEach(function (cell) {
        innToB24ExtractInns(cell).forEach(function (inn) {
          if (seen[inn]) return;
          seen[inn] = true;
          out.push(inn);
        });
      });
    });
    return out;
  }

  function fetchText(url) {
    return fetch(url, { credentials: 'include', cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    });
  }

  function loadInns(force) {
    var key = sheetKey();
    if (!key) return;
    if (!force && key === lastKey && !loading) return;
    lastKey = key;
    loading = true;
    var seq = ++loadSeq;
    statusText = 'Читаю лист…';
    inns = [];
    render();
    var parts = key.split(':');
    var id = parts[0];
    var gid = parts[1] || '0';
    var gviz =
      'https://docs.google.com/spreadsheets/d/' +
      encodeURIComponent(id) +
      '/gviz/tq?tqx=out:json&headers=0&gid=' +
      encodeURIComponent(gid);
    var csv =
      'https://docs.google.com/spreadsheets/d/' +
      encodeURIComponent(id) +
      '/gviz/tq?tqx=out:csv&headers=0&gid=' +
      encodeURIComponent(gid);

    fetchText(gviz)
      .then(function (text) {
        if (/^\s*</.test(text)) throw new Error('html');
        var data = parseGvizJson(text);
        if (data.status === 'error') throw new Error((data.errors && data.errors[0] && data.errors[0].message) || 'gviz');
        return innsFromGviz(data);
      })
      .catch(function () {
        return fetchText(csv).then(function (text) {
          if (/^\s*</.test(text)) throw new Error('html');
          return innsFromCsv(text);
        });
      })
      .then(function (found) {
        if (seq !== loadSeq) return;
        inns = found || [];
        statusText = inns.length ? '' : 'На этом листе ИНН не найдены';
      })
      .catch(function () {
        if (seq !== loadSeq) return;
        inns = [];
        statusText = 'Не удалось прочитать ячейки. Нажмите «Обновить» или откройте лист под своей учёткой.';
      })
      .then(function () {
        if (seq !== loadSeq) return;
        loading = false;
        render();
      });
  }

  function ensureUi() {
    if (root) return root;
    host = document.createElement('div');
    host.id = 'inn-to-b24-sheets-host';
    document.documentElement.appendChild(host);
    root = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent =
      ':host{all:initial;}' +
      '.box{position:fixed;right:16px;bottom:16px;z-index:2147483645;width:280px;max-height:70vh;' +
      'display:flex;flex-direction:column;background:#fff;color:#1c1f23;border:1px solid #dfe3e6;' +
      'border-radius:12px;box-shadow:0 12px 32px rgba(28,31,35,.2);font:13px/1.4 "Segoe UI",sans-serif;}' +
      '.head{display:flex;align-items:center;gap:8px;padding:10px 12px;cursor:pointer;user-select:none;}' +
      '.head strong{flex:1;font-size:13px;}' +
      '.count{background:#2066b0;color:#fff;border-radius:999px;padding:1px 8px;font-size:12px;font-weight:700;}' +
      '.tools{display:flex;gap:8px;padding:0 12px 8px;}' +
      '.btn{border:0;background:none;color:#2066b0;cursor:pointer;padding:0;font:inherit;font-weight:600;}' +
      '.list{overflow:auto;padding:0 8px 10px;}' +
      '.item{display:block;width:100%;text-align:left;border:0;background:none;padding:7px 8px;border-radius:6px;' +
      'cursor:pointer;font:inherit;font-weight:650;text-decoration:underline;color:#1c1f23;}' +
      '.item:hover{background:rgba(47,198,246,.18);}' +
      '.muted{padding:0 12px 12px;color:#828b95;margin:0;}';
    root.appendChild(style);
    return root;
  }

  function render() {
    var wrap = ensureUi();
    var box = wrap.querySelector('.box');
    if (!box) {
      box = document.createElement('div');
      box.className = 'box';
      wrap.appendChild(box);
    }
    box.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'head';
    var title = document.createElement('strong');
    title.textContent = 'ИНН в таблице';
    var count = document.createElement('span');
    count.className = 'count';
    count.textContent = loading ? '…' : String(inns.length);
    head.appendChild(title);
    head.appendChild(count);
    head.addEventListener('click', function () {
      expanded = !expanded;
      render();
    });
    box.appendChild(head);
    if (!expanded) return;
    var tools = document.createElement('div');
    tools.className = 'tools';
    var refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.className = 'btn';
    refresh.textContent = 'Обновить';
    refresh.addEventListener('click', function (ev) {
      ev.stopPropagation();
      loadInns(true);
    });
    tools.appendChild(refresh);
    box.appendChild(tools);
    if (statusText) {
      var muted = document.createElement('p');
      muted.className = 'muted';
      muted.textContent = statusText;
      box.appendChild(muted);
    }
    if (!inns.length) return;
    var list = document.createElement('div');
    list.className = 'list';
    inns.forEach(function (inn) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'item';
      item.textContent = inn;
      item.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof window.innToB24ShowBubble === 'function') {
          window.innToB24ShowBubble(item, inn);
        }
      });
      list.appendChild(item);
    });
    box.appendChild(list);
  }

  function onNav() {
    var key = sheetKey();
    if (key && key !== lastKey) loadInns(true);
  }

  render();
  loadInns(true);
  window.addEventListener('hashchange', onNav);
  window.addEventListener('popstate', onNav);
  setInterval(onNav, 1500);
})();
