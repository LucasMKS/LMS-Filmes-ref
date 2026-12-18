// Atualize a versão ao trocar o conteúdo da página de reconexão.
const prefix = 'lms-filmes-offline-';
const current = prefix + 'v1';
const fallback = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(fallback, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) {
      throw new Error('Página de reconexão indisponível');
    }
    await (await caches.open(current)).put(fallback, response);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== current).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Somente navegações do app. API, streaming, formulários e recuperação de senha
// continuam sob controle do navegador. Nenhuma resposta de usuário é armazenada.
const pages = /^\/(?:(?:filmes|series|atores|listas)(?:\/.*)?|watchlist|favoritos|para-voce|retrospectiva|historico|estatisticas|dashboard|avaliados|login|cadastro)?\/?$/;
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' || request.destination !== 'document') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !pages.test(url.pathname)) return;
  event.respondWith(fetch(request).catch(async () => {
    const offline = await caches.match(fallback, { cacheName: current });
    return offline || Response.error();
  }));
});
