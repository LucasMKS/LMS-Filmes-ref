import { webSession } from './session.mjs';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';
mkdirSync('test-results',{recursive:true});
import assert from 'node:assert/strict';

const { chromium, expect } = createRequire(import.meta.url)('@playwright/test');
const origin = 'http://127.0.0.1:4187';
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 4187, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch:true, serviceWorkers: 'block' });
  page.setDefaultTimeout(5500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await webSession(page.context(),origin);
  await page.addInitScript(() => {
    localStorage.setItem('user_data', JSON.stringify({ id: 7, nickname: 'Lucas', name: 'Lucas' }));
    sessionStorage.setItem('lms_wl_cached_series:7', JSON.stringify([{ serieId: '42', status: 'PLANNING' }]));
  });
  const titles = Object.fromEntries([11, 42].map(id => [id, {
    id, name: 'Série ' + id, first_air_date: '2021-12-01', vote_average: 8,
    genres: [], seasons: [], credits: {cast: [], crew: []}, networks: [], status: 'Returning Series',
  }]));
  const writes = [];
  let historyReads = 0;
  let following = true;
  let rating = 8;
  let failOnce = true;
  await page.route('**/*', async route => {
    if(new URL(route.request().url()).pathname==='/api/rate/preferences') return route.fulfill({
      json:{hiddenGenres:[],hideRated:false,hideHighlights:false,reduceMotion:false}
    });
    const req = route.request();
    const url = new URL(req.url());
    if (!['fetch', 'xhr'].includes(req.resourceType())) {
      if (url.origin === origin && !url.pathname.startsWith('/api/')) return route.continue();
      return route.abort();
    }
    const path = url.pathname.replace(/^\/api/, '');
    const method = req.method();
    if(path==='/watched/episodes/serie/42/rewatches'){
      historyReads++;
      return route.fulfill({json:[
        {id:'b',state:'ACTIVE',startedAt:'2026-03-11T12:00:00',endedAt:null,watchedCount:0},
        {id:'a',state:'CANCELLED',startedAt:'2025-02-01T13:00:00',endedAt:'2025-02-03T12:00:00',watchedCount:2}
      ]});
    }
    if (method !== 'GET') writes.push(method + ' ' + path);
    if (path === '/watchlist/serie/42' && method === 'DELETE') following = false;
    if (path === '/watchlist/serie/status' && method === 'PATCH') following = req.postDataJSON().status === 'COMPLETED';
    if (path === '/rate/serie' && method === 'POST') {
      if (failOnce) {
        failOnce = false;
        return route.fulfill({status:503,json:{}});
      }
      rating = req.postDataJSON().rating;
      following = true;
    }
    const status = { isWatchlist: following, status: following ? 'COMPLETED' : null };
    const rated = { serieId: '42', rating, rewatchCount: 0 };
    const values = {
      '/watchlist/series': [{ serieId: '11', status: 'PLAN_TO_WATCH' },
        ...(following ? [{ serieId: '42', status: 'COMPLETED' }] : [])],
      '/watchlist/serie/status/42': status, '/watchlist/serie/status': status,
      '/series/batch': titles, '/series/42': titles[42], '/series/42/recommendations': { results: [] },
      '/rate/serie': rated, '/rate/serie/42': rated, '/rate/serie/user': [rated],
    };
    await route.fulfill({ json: values[path] ?? [] });
  });
  const button = name => page.getByRole('button', { name }).first();
  const tracking = button(/^Acompanhando no LifeOS$/);
  await page.goto(origin + '/watchlist');
  await expect(page.getByText('Série 11', {exact:true}).first()).toBeVisible();
  await expect(page.getByText('Série 42', {exact:true})).toHaveCount(0);
  await button(/Acompanhando \(1\)/).click();
  await expect(page.getByText('Série 42', {exact:true}).first()).toBeVisible();
  await page.goto(origin + '/series/42');
  await expect(tracking).toBeVisible();
  assert.equal(historyReads,0);
  const history=page.getByText('Histórico de revisões',{exact:true});
  await history.click();
  await expect(page.locator('.lm-rewatch-log li')).toHaveCount(2);
  await expect(page.locator('.lm-rewatch-log')).toContainText('2 episódios');
  assert.equal(historyReads,1);
  await history.click();
  await button(/Minha Nota/i).click();
  const modal=page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(button(/Minha Nota/i)).toBeFocused();
  await button(/Minha Nota/i).click();
  const slider = modal.getByRole('slider');
  await page.setViewportSize({width:320,height:600});
  await page.getByTitle('Nota 10',{exact:true}).tap();
  await expect(slider).toHaveAttribute('aria-valuenow','10');
  await page.getByTitle('Nota 8',{exact:true}).tap();
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow','8.5');
  await page.keyboard.press('End');
  await expect(slider).toHaveAttribute('aria-valuenow','10');
  await page.getByTitle('Nota 9', {exact:true}).click();
  await modal.locator('textarea').fill('Minha resenha de teste');
  await button('Salvar Avaliação').click();
  await expect(modal.getByRole('alert')).toBeVisible();
  await expect(modal.locator('textarea')).toHaveValue('Minha resenha de teste');
  for(const [width,height] of [[390,844],[320,568],[640,320]]){
    await page.setViewportSize({width,height});
    await page.screenshot({path:'test-results/avaliar'+width+'.png'});
    assert.ok(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    assert.ok(await slider.evaluate(s=>s.scrollWidth<=s.clientWidth+1));
    const score=modal.locator('.lm-score-value span').first();
    assert.ok(await score.evaluate(s=>s.getBoundingClientRect().height<45));
  }
  await page.setViewportSize({width:390,height:844});
  await button('Salvar Avaliação').click();
  await expect(button(/Minha Nota.*9/)).toBeVisible();
  await expect(tracking).toBeVisible();
  await page.reload();
  await expect(tracking).toBeVisible();
  await tracking.click();
  await expect(button(/^Acompanhar no LifeOS$/)).toBeVisible();
  await page.reload();
  await button(/^Acompanhar no LifeOS$/).click();
  await expect(tracking).toBeVisible();
  assert.equal(rating, 9);
  assert.deepEqual(writes, ['POST /rate/serie', 'POST /rate/serie', 'DELETE /watchlist/serie/42', 'PATCH /watchlist/serie/status']);
  assert.deepEqual(errors, []);
  console.log('OK — watchlist, avaliação, recarga, remoção e retomada');
} finally {
  await browser?.close();
  await server.close();
}
