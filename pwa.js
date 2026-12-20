(() => {
  const status = document.getElementById('pwa-status');
  const install = document.getElementById('pwa-install');
  const retry = document.getElementById('pwa-retry');
  const hint = document.getElementById('pwa-hint');
  const workers = navigator.serviceWorker;
  let installPrompt;
  let offlineReady = false;
  let preparing = false;

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  }

  function installInstructions() {
    install.hidden = true;
    hint.hidden = true;
    if (!offlineReady || isStandalone()) return;

    if (installPrompt) {
      install.hidden = false;
      return;
    }

    const isiOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    hint.textContent = isiOS
      ? 'В Safari нажмите «Поделиться» → «На экран „Домой“». Затем один раз откройте приложение с экрана «Домой» при включённом интернете и дождитесь готовности офлайн-режима.'
      : 'В меню браузера выберите «Установить приложение» или «Добавить на главный экран». После установки откройте приложение и дождитесь готовности офлайн-режима.';
    hint.hidden = false;
  }

  function verifyCache(worker) {
    return new Promise(resolve => {
      if (!worker) {
        resolve(false);
        return;
      }
      const channel = new MessageChannel();
      const finish = ready => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(ready);
      };
      const timeout = setTimeout(() => finish(false), 30000);
      channel.port1.onmessage = event => finish(event.data?.ready === true);
      try {
        worker.postMessage({ type: 'CHECK_OFFLINE' }, [channel.port2]);
      } catch {
        finish(false);
      }
    });
  }

  function waitForController() {
    if (workers.controller) return Promise.resolve(workers.controller);
    return new Promise((resolve, reject) => {
      const finish = () => {
        if (!workers.controller) return;
        clearTimeout(timeout);
        workers.removeEventListener('controllerchange', finish);
        resolve(workers.controller);
      };
      const timeout = setTimeout(() => {
        workers.removeEventListener('controllerchange', finish);
        reject(new Error('Service worker activation timed out'));
      }, 45000);
      workers.addEventListener('controllerchange', finish);
      finish();
    });
  }

  async function prepareOffline() {
    if (preparing) return;
    preparing = true;
    offlineReady = false;
    retry.hidden = true;
    status.dataset.state = 'loading';
    status.textContent = 'Сохраняем 832 вопроса для офлайн-работы…';
    installInstructions();

    if (!workers || !window.isSecureContext) {
      status.dataset.state = 'error';
      status.textContent = 'Для установки откройте тренажёр по HTTPS.';
      preparing = false;
      return;
    }

    try {
      let controller = workers.controller;
      if (!controller) {
        await workers.register('./sw.js', { scope: './', updateViaCache: 'none' });
        controller = await waitForController();
      }
      if (!await verifyCache(controller)) throw new Error('Offline cache is incomplete');
      offlineReady = true;
      status.dataset.state = 'ready';
      status.textContent = 'Готов к работе без интернета · 832 вопроса';
      installInstructions();
    } catch (error) {
      console.warn('Unable to prepare offline mode', error);
      status.dataset.state = 'error';
      status.textContent = 'Офлайн-режим пока не готов. Проверьте подключение.';
      retry.hidden = false;
    } finally {
      preparing = false;
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    installInstructions();
  });

  install.addEventListener('click', async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = undefined;
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } finally {
      installInstructions();
    }
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = undefined;
    install.hidden = true;
    hint.hidden = true;
  });

  retry.addEventListener('click', prepareOffline);
  window.addEventListener('online', () => { if (!offlineReady) prepareOffline(); });
  window.addEventListener('pageshow', event => { if (event.persisted) prepareOffline(); });
  prepareOffline();
})();
