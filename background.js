chrome.runtime.onMessage.addListener(function (msg) {
  if (!msg || msg.type !== 'inn-to-b24-open-options') return;
  chrome.runtime.openOptionsPage();
});
