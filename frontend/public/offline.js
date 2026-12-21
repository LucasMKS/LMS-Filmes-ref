// A tela pública não contém formulários. Só ela volta à URL original automaticamente.
if (location.pathname !== '/offline.html') {
  const delays = [1500, 5000, 15000, 30000];
  const message = document.getElementById('connection');
  const retry = document.getElementById('retry');
  let attempt = 0;
  let timer;
  let active;

  function pause() {
    clearTimeout(timer);
    active?.abort();
    active = undefined;
    retry.removeAttribute('aria-busy');
  }
  function schedule() {
    if (!document.hidden && navigator.onLine && attempt < delays.length) {
      timer = setTimeout(reconnect, delays[attempt++]);
    }
  }
  async function reconnect() {
    if (active || document.hidden) return;
    clearTimeout(timer);
    const controller = new AbortController();
    active = controller;
    const limit = setTimeout(() => controller.abort(), 6000);
    retry.setAttribute('aria-busy', 'true');
    message.textContent = 'Verificando a conexão com o LMS Filmes…';
    try {
      // Sem cookies, dados da conta ou parâmetros da página original.
      const result = await fetch('/offline.html', {
        method: 'HEAD', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal
      });
      if (active !== controller) return;
      if (result.ok && result.headers.get('content-type')?.startsWith('text/html')) {
        message.textContent = 'Conexão restabelecida. Voltando à página…';
        location.reload();
        return;
      }
    } catch { /* A tentativa manual continua disponível. */ }
    finally { clearTimeout(limit); }
    if (active !== controller) return;
    active = undefined;
    retry.removeAttribute('aria-busy');
    message.textContent = 'Ainda sem acesso ao LMS Filmes. Confira sua conexão e tente novamente.';
    schedule();
  }
  retry.addEventListener('click', event => {
    event.preventDefault();
    attempt = 0;
    reconnect();
  });
  window.addEventListener('offline', () => {
    pause();
    message.textContent = 'Vamos tentar de novo quando a conexão voltar.';
  });
  window.addEventListener('online', () => {
    pause();
    attempt = 0;
    reconnect();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else if (navigator.onLine) reconnect();
  });
  schedule();
}
