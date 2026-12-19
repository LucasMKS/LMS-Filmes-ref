// O Vite inclui a versão do build. Só a tela pública de reconexão fica no cache.
const prefix = 'lms-filmes-offline-';
const current = prefix + '__RELEASE__';
const fallback = '/offline.html';
const retry = '/offline.js';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(current);
    const files = await Promise.all([fallback, retry].map(async path => {
      const response = await fetch(path, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
      const type = response.headers.get('content-type') || '';
      if (!response.ok || !(path === fallback ? type.startsWith('text/html') : type.includes('javascript'))) {
        throw new Error('Página de reconexão indisponível');
      }
      return [path, response];
    }));
    await Promise.all(files.map(([path, response]) => cache.put(path, response)));
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting());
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
const pages = /^\/(?:(?:filmes|series|atores|listas)(?:\/.*)?|watchlist|perfil|favoritos|para-voce|retrospectiva|historico|estatisticas|dashboard|avaliados|login|cadastro)?\/?$/;
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.destination === 'script' && request.url === self.location.origin + retry) {
    event.respondWith(caches.match(retry, { cacheName: current }).then(script => script || fetch(request)));
    return;
  }
  if (request.mode !== 'navigate' || request.destination !== 'document') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !pages.test(url.pathname)) return;
  event.respondWith(fetch(request).catch(async () => {
    const offline = await caches.match(fallback, { cacheName: current });
    return offline || Response.error();
  }));
});
