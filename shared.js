/** Общие настройки, URL и разбор ИНН. */

var INN_TO_B24_DEFAULTS = {
  registryUrl: '',
  portalUrl: '',
  appCode: ''
};

var INN_TO_B24_PENDING_TTL_MS = 120000;

function innToB24NormalizePortal(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s.replace(/\/+$/, '');
}

function innToB24NormalizeRegistryUrl(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  s = s.replace(/[?#].*$/, '');
  return s.replace(/\/+$/, '') + '/';
}

function innToB24BuildRegistryUrl(settings) {
  var direct = innToB24NormalizeRegistryUrl(settings && settings.registryUrl);
  if (direct) return direct;
  var portal = innToB24NormalizePortal(settings && settings.portalUrl);
  var code = String((settings && settings.appCode) || '').trim();
  if (portal && /\/marketplace\/app\//i.test(portal)) {
    return innToB24NormalizeRegistryUrl(portal);
  }
  if (portal && /^\d+$/.test(code)) {
    return portal + '/marketplace/app/' + code + '/';
  }
  return '';
}

function innToB24LoadSettings(cb) {
  chrome.storage.sync.get(INN_TO_B24_DEFAULTS, function (items) {
    var settings = {
      registryUrl: items && items.registryUrl ? String(items.registryUrl) : '',
      portalUrl: items && items.portalUrl ? String(items.portalUrl) : '',
      appCode: items && items.appCode ? String(items.appCode) : ''
    };
    if (!settings.registryUrl) {
      settings.registryUrl = innToB24BuildRegistryUrl(settings);
    }
    cb(settings);
  });
}

function innToB24SaveSettings(settings, cb) {
  chrome.storage.sync.set(
    {
      registryUrl: innToB24NormalizeRegistryUrl(settings && settings.registryUrl),
      portalUrl: innToB24NormalizePortal(settings && settings.portalUrl),
      appCode: String((settings && settings.appCode) || '').trim()
    },
    cb
  );
}

function innToB24BuildCheckoUrl(inn) {
  var value = String(inn || '').replace(/\D/g, '');
  if (!value) return '';
  return 'https://checko.ru/search?query=' + encodeURIComponent(value);
}

function innToB24SetPendingInn(inn, cb) {
  chrome.storage.local.set(
    {
      pendingInn: String(inn || '').replace(/\D/g, ''),
      pendingAt: Date.now()
    },
    cb
  );
}

function innToB24IsGoogleSheetsPage() {
  return (
    /(?:^|\.)(?:docs|spreadsheets)\.google\.com$/i.test(location.hostname) &&
    /\/spreadsheets\//.test(location.pathname || '')
  );
}

function innToB24ParseSheetLocation(loc) {
  loc = loc || location;
  var path = String(loc.pathname || '');
  var m = path.match(/\/spreadsheets\/(?:u\/(\d+)\/)?d\/([a-zA-Z0-9-_]+)/);
  if (!m) return null;
  var gid = '';
  var gm =
    String(loc.hash || '').match(/gid=(\d+)/) ||
    String(loc.search || '').match(/[?&]gid=(\d+)/);
  if (gm) gid = gm[1];
  return {
    user: m[1] || '',
    id: m[2],
    gid: gid
  };
}

function innToB24SheetDataUrls(info) {
  if (!info || !info.id) return [];
  var prefixes = [];
  if (info.user !== '') prefixes.push('/spreadsheets/u/' + info.user + '/d/');
  prefixes.push('/spreadsheets/d/');
  var gid = encodeURIComponent(info.gid || '0');
  var urls = [];
  prefixes.forEach(function (prefix) {
    var base = 'https://docs.google.com' + prefix + info.id;
    urls.push(base + '/export?format=tsv&gid=' + gid);
    urls.push(base + '/export?format=csv&gid=' + gid);
    urls.push(base + '/gviz/tq?tqx=out:csv&headers=0&gid=' + gid);
    urls.push(base + '/gviz/tq?tqx=out:json&headers=0&gid=' + gid);
  });
  return urls;
}

function innToB24ValidateInn10(inn) {
  if (!/^\d{10}$/.test(inn)) return false;
  var n = inn.split('').map(Number);
  var c = [2, 4, 10, 3, 5, 9, 4, 6, 8];
  var s = 0;
  for (var i = 0; i < 9; i += 1) s += c[i] * n[i];
  return (s % 11) % 10 === n[9];
}

function innToB24ValidateInn12(inn) {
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

function innToB24IsValidInn(inn) {
  if (inn.length === 10) return innToB24ValidateInn10(inn);
  if (inn.length === 12) return innToB24ValidateInn12(inn);
  return false;
}

function innToB24FindInns(text) {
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
    if (!innToB24IsValidInn(inn)) continue;
    hits.push({ start: start, end: end, inn: inn });
  }
  return hits;
}

function innToB24ExtractInns(text) {
  var seen = {};
  var out = [];
  function add(inn) {
    if (!inn || seen[inn] || !innToB24IsValidInn(inn)) return;
    seen[inn] = true;
    out.push(inn);
  }
  function addFrom(src) {
    innToB24FindInns(src).forEach(function (hit) {
      add(hit.inn);
    });
  }
  var raw = String(text == null ? '' : text);
  addFrom(raw);
  var compact = raw.replace(/[\s\-]/g, '');
  if (compact && compact !== raw) addFrom(compact);
  if (/^\d{9}$/.test(compact)) add('0' + compact);
  return out;
}
