innToB24LoadSettings(function (settings) {
  var el = document.getElementById('state');
  if (innToB24BuildRegistryUrl(settings)) {
    el.className = 'ok';
    el.textContent =
      'Реестр задан. На страницах ИНН подчёркиваются, по клику откроется Реестр → Клиенты с поиском.';
    return;
  }
  el.className = 'warn';
  el.textContent =
    'Укажите адрес Реестра из строки браузера (Приложения → Реестр, путь /marketplace/app/…).';
});
