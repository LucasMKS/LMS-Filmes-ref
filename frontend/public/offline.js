// Esta página não tem formulários. A tela normal do app nunca recarrega sozinha.
if (location.pathname !== '/offline.html') {
  const delays = [1500, 5000, 15000, 30000];
  let attempt = 0;
  let timer;
  let checking = false;

  async function reconnect() {
    if (checking || document.hidden) return;
    clearTimeout(timer);
    checking = true;
    try {
      // Uma interface de rede ativa não garante acesso ao site.
      const result = await fetch('/offline.html', {
        method: 'HEAD', cache: 'no-store', credentials: 'omit', redirect: 'error'
      });
      if (result.ok) {
        location.reload();
        return;
      }
    } catch { /* O botão manual permanece disponível. */ }
    checking = false;
    schedule();
  }
  function schedule() {
    // Alguns navegadores mantêm onLine=true mesmo durante uma falha de rede.
    if (!document.hidden && navigator.onLine && attempt < delays.length) {
      timer = setTimeout(reconnect, delays[attempt++]);
    }
  }
  window.addEventListener('online', reconnect);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else if (navigator.onLine) reconnect();
  });
  schedule();
}
