(function () {
  var SKIP_TAGS = {
    SCRIPT: 1,
    STYLE: 1,
    NOSCRIPT: 1,
    TEXTAREA: 1,
    INPUT: 1,
    SELECT: 1,
    OPTION: 1,
    BUTTON: 1,
    SVG: 1,
    CANVAS: 1,
    VIDEO: 1,
    AUDIO: 1,
    IFRAME: 1
  };
  var MAX_MARKS = 400;
  var wrapping = false;
  var scanTimer = null;
  var bubbleHost = null;
  var bubbleRoot = null;
  var cachedSettings = null;
  var pendingApplyTimer = null;
  var pendingApplyUntil = 0;
  var pendingAppliedAt = 0;

  function closestUnmarkable(node) {
    var el = node.nodeType === 1 ? node : node.parentElement;
    while (el) {
      if (SKIP_TAGS[el.tagName]) return true;
      if (el.isContentEditable) return true;
      if (el.id === 'inn-to-b24-host') return true;
      if (el.classList && el.classList.contains('inn-to-b24-mark')) return true;
      el = el.parentElement;
    }
    return false;
  }

  function isRegistryApp() {
    return !!(document.getElementById('input-search-ls') && document.getElementById('tab-btn-clients'));
  }

  function applyInnToRegistry(inn) {
    var tabBtn = document.getElementById('tab-btn-clients');
    if (tabBtn) tabBtn.click();
    var input = document.getElementById('input-search-ls');
    if (!input) return false;
    input.value = inn;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function tryApplyPendingInn() {
    if (!isRegistryApp()) return;
    chrome.storage.local.get(['pendingInn', 'pendingAt'], function (data) {
      var inn = data && data.pendingInn ? String(data.pendingInn).replace(/\D/g, '') : '';
      var at = Number(data && data.pendingAt) || 0;
      if (!inn) return;
      if (Date.now() - at > INN_TO_B24_PENDING_TTL_MS) {
        chrome.storage.local.remove(['pendingInn', 'pendingAt']);
        return;
      }
      if (!applyInnToRegistry(inn)) return;
      if (!pendingAppliedAt) pendingAppliedAt = Date.now();
      if (Date.now() - pendingAppliedAt < 2500) return;
      chrome.storage.local.remove(['pendingInn', 'pendingAt']);
      if (pendingApplyTimer) {
        clearInterval(pendingApplyTimer);
        pendingApplyTimer = null;
      }
    });
  }

  function startPendingInnWatch() {
    chrome.storage.local.get(['pendingInn'], function (data) {
      if (!data || !data.pendingInn) return;
      tryApplyPendingInn();
      if (pendingApplyTimer) return;
      pendingApplyUntil = Date.now() + 20000;
      pendingApplyTimer = setInterval(function () {
        tryApplyPendingInn();
        if (Date.now() > pendingApplyUntil && pendingApplyTimer) {
          clearInterval(pendingApplyTimer);
          pendingApplyTimer = null;
        }
      }, 400);
    });
  }

  function wrapTextNode(node, remaining) {
    if (remaining <= 0) return 0;
    var text = node.nodeValue;
    if (!text || text.length < 10) return 0;
    if (closestUnmarkable(node)) return 0;
    var hits = innToB24FindInns(text);
    if (!hits.length) return 0;
    if (hits.length > remaining) hits = hits.slice(0, remaining);
    var parent = node.parentNode;
    if (!parent) return 0;
    var frag = document.createDocumentFragment();
    var last = 0;
    for (var i = 0; i < hits.length; i += 1) {
      var hit = hits[i];
      if (hit.start > last) frag.appendChild(document.createTextNode(text.slice(last, hit.start)));
      var span = document.createElement('span');
      span.className = 'inn-to-b24-mark';
      span.setAttribute('data-inn-to-b24', hit.inn);
      span.setAttribute('title', 'Открыть ИНН');
      span.textContent = text.slice(hit.start, hit.end);
      frag.appendChild(span);
      last = hit.end;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    parent.replaceChild(frag, node);
    return hits.length;
  }

  function countMarks() {
    return document.querySelectorAll('span.inn-to-b24-mark').length;
  }

  function scanRoot(root) {
    if (!root) return;
    if (innToB24IsGoogleSheetsPage()) return;
    if (isRegistryApp()) {
      tryApplyPendingInn();
      return;
    }
    wrapping = true;
    try {
      var remaining = MAX_MARKS - countMarks();
      if (remaining <= 0) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var nodes = [];
      var n;
      while ((n = walker.nextNode())) nodes.push(n);
      for (var i = 0; i < nodes.length && remaining > 0; i += 1) {
        remaining -= wrapTextNode(nodes[i], remaining);
      }
    } finally {
      wrapping = false;
    }
  }

  function scheduleScan(root) {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(function () {
      scanTimer = null;
      scanRoot(root || document.body);
    }, 120);
  }

  function ensureBubble() {
    if (bubbleRoot) return bubbleRoot;
    bubbleHost = document.createElement('div');
    bubbleHost.id = 'inn-to-b24-host';
    document.documentElement.appendChild(bubbleHost);
    bubbleRoot = bubbleHost.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent =
      '.card{pointer-events:auto;position:fixed;min-width:220px;max-width:280px;' +
      'padding:12px 14px 12px;background:#fff;color:#1c1f23;border:1px solid #dfe3e6;' +
      'border-radius:10px;box-shadow:0 10px 28px rgba(28,31,35,.18);font:13px/1.45 "Open Sans",Segoe UI,sans-serif;}' +
      '.kicker{font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#828b95;margin:0 0 4px;}' +
      '.inn{font-size:16px;font-weight:700;margin:0 0 10px;word-break:break-all;}' +
      '.links{display:flex;flex-direction:column;gap:8px;}' +
      '.link{display:inline-flex;align-items:center;gap:6px;color:#2066b0;text-decoration:none;font-weight:600;}' +
      '.link:hover{text-decoration:underline;}' +
      '.muted{color:#828b95;margin:0 0 8px;}' +
      '.btn{border:0;background:none;color:#2066b0;cursor:pointer;padding:0;font:inherit;font-weight:600;}' +
      '.close{position:absolute;top:6px;right:8px;border:0;background:none;color:#828b95;cursor:pointer;font-size:16px;line-height:1;}';
    bubbleRoot.appendChild(style);
    return bubbleRoot;
  }

  function hideBubble() {
    if (!bubbleRoot) return;
    var card = bubbleRoot.querySelector('.card');
    if (card) card.remove();
  }

  function placeCard(card, anchor) {
    var rect = anchor.getBoundingClientRect();
    var width = 260;
    var left = rect.left;
    var top = rect.bottom + 8;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
    if (left < 8) left = 8;
    card.style.left = left + 'px';
    card.style.top = top + 'px';
    requestAnimationFrame(function () {
      var box = card.getBoundingClientRect();
      if (box.bottom > window.innerHeight - 8) {
        card.style.top = Math.max(8, rect.top - box.height - 8) + 'px';
      }
    });
  }

  function showBubble(anchor, inn) {
    var root = ensureBubble();
    hideBubble();
    var card = document.createElement('div');
    card.className = 'card';
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.setAttribute('aria-label', 'Закрыть');
    close.textContent = '×';
    close.addEventListener('click', hideBubble);
    var kicker = document.createElement('p');
    kicker.className = 'kicker';
    kicker.textContent = 'ИНН';
    var innEl = document.createElement('p');
    innEl.className = 'inn';
    innEl.textContent = inn;
    card.appendChild(close);
    card.appendChild(kicker);
    card.appendChild(innEl);

    var links = document.createElement('div');
    links.className = 'links';
    var checkoUrl = innToB24BuildCheckoUrl(inn);
    if (checkoUrl) {
      var checko = document.createElement('a');
      checko.className = 'link';
      checko.href = checkoUrl;
      checko.target = '_blank';
      checko.rel = 'noopener noreferrer';
      checko.textContent = 'Открыть в Checko.ru';
      links.appendChild(checko);
    }
    var extra = document.createElement('div');
    extra.className = 'extra';
    links.appendChild(extra);
    card.appendChild(links);

    function renderWithSettings(settings) {
      cachedSettings = settings;
      extra.textContent = '';
      var url = innToB24BuildRegistryUrl(settings);
      if (!url) {
        var muted = document.createElement('p');
        muted.className = 'muted';
        muted.textContent = 'Чтобы открыть Реестр, укажите его адрес в настройках.';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn';
        btn.textContent = 'Настройки Реестра';
        btn.addEventListener('click', function () {
          chrome.runtime.sendMessage({ type: 'inn-to-b24-open-options' });
        });
        extra.appendChild(muted);
        extra.appendChild(btn);
        return;
      }
      var link = document.createElement('a');
      link.className = 'link';
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Открыть в Реестре → Клиенты';
      link.addEventListener('click', function (ev) {
        ev.preventDefault();
        innToB24SetPendingInn(inn, function () {
          window.open(url, '_blank', 'noopener,noreferrer');
        });
      });
      extra.appendChild(link);
    }

    if (cachedSettings) renderWithSettings(cachedSettings);
    else {
      var loading = document.createElement('p');
      loading.className = 'muted';
      loading.textContent = 'Загрузка настроек…';
      extra.appendChild(loading);
    }
    innToB24LoadSettings(function (settings) {
      cachedSettings = settings;
      renderWithSettings(settings);
    });

    root.appendChild(card);
    placeCard(card, anchor);
  }

  window.innToB24ShowBubble = showBubble;

  document.addEventListener(
    'click',
    function (ev) {
      var mark = ev.target && ev.target.closest && ev.target.closest('span.inn-to-b24-mark');
      if (!mark) {
        var path = ev.composedPath ? ev.composedPath() : [];
        var insideBubble = false;
        for (var i = 0; i < path.length; i += 1) {
          if (path[i] === bubbleHost || (path[i].classList && path[i].classList.contains('card'))) {
            insideBubble = true;
            break;
          }
        }
        if (!insideBubble) hideBubble();
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      showBubble(mark, mark.getAttribute('data-inn-to-b24') || mark.textContent);
    },
    true
  );

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') hideBubble();
  });

  window.addEventListener('scroll', hideBubble, true);

  startPendingInnWatch();
  if (!innToB24IsGoogleSheetsPage()) {
    if (document.body) scanRoot(document.body);
    else document.addEventListener('DOMContentLoaded', function () {
      scanRoot(document.body);
    });
    var observer = new MutationObserver(function (records) {
      if (wrapping) return;
      for (var i = 0; i < records.length; i += 1) {
        var rec = records[i];
        if (rec.target && rec.target.id === 'inn-to-b24-host') continue;
        if (rec.target && rec.target.closest && rec.target.closest('#inn-to-b24-host')) continue;
        scheduleScan(document.body);
        return;
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }
})();
