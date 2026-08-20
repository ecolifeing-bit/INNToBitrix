(function () {
  var urlEl = document.getElementById('registry-url');
  var previewEl = document.getElementById('preview');
  var statusEl = document.getElementById('status');
  var saveBtn = document.getElementById('save');

  function currentSettings() {
    return { registryUrl: urlEl.value };
  }

  function updatePreview() {
    var url = innToB24BuildRegistryUrl(currentSettings());
    if (!url) {
      previewEl.hidden = true;
      previewEl.textContent = '';
      return;
    }
    previewEl.hidden = false;
    previewEl.textContent = 'Откроется: ' + url;
  }

  innToB24LoadSettings(function (settings) {
    urlEl.value = settings.registryUrl || '';
    updatePreview();
  });

  urlEl.addEventListener('input', updatePreview);

  saveBtn.addEventListener('click', function () {
    innToB24SaveSettings(currentSettings(), function () {
      urlEl.value = innToB24NormalizeRegistryUrl(urlEl.value);
      updatePreview();
      statusEl.hidden = false;
      statusEl.textContent = 'Сохранено';
      setTimeout(function () {
        statusEl.hidden = true;
      }, 2000);
    });
  });
})();
