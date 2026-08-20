chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
  if (!msg || !msg.type) return;
  if (msg.type === 'inn-to-b24-open-options') {
    chrome.runtime.openOptionsPage();
    return;
  }
  if (msg.type === 'inn-to-b24-fetch') {
    var url = String(msg.url || '');
    if (!/^https:\/\/docs\.google\.com\//i.test(url)) {
      sendResponse({ ok: false, error: 'bad url' });
      return;
    }
    fetch(url, { credentials: 'include', redirect: 'follow', cache: 'no-store' })
      .then(function (res) {
        return res.text().then(function (text) {
          sendResponse({
            ok: res.ok,
            status: res.status,
            text: String(text || '').slice(0, 8000000)
          });
        });
      })
      .catch(function (e) {
        sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
      });
    return true;
  }
});
