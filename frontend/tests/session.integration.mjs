import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const port=Number(process.argv[2]);
assert.ok(Number.isInteger(port) && port>0 && port<65536);
const origin='http://127.0.0.1:4199';
const server=await preview({configFile:false,preview:{
  host:'127.0.0.1',port:4199,strictPort:true,
  proxy:{'/api':{target:'http://127.0.0.1:'+port,rewrite:path=>path.slice(4)}}
}});
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const page=await browser.newPage({serviceWorkers:'block'});
  const context=page.context();
  await page.route('**/*', route=>{
    const url=new URL(route.request().url());
    if (url.origin!==origin || route.request().resourceType()==='eventsource') return route.abort();
    if (url.pathname.startsWith('/api/') && !/^\/api\/(auth\/|rate\/preferences)/.test(url.pathname))
      return route.fulfill({json:[]});
    return route.continue();
  });
  const response=(path,method)=>page.waitForResponse(r=>r.url()===origin+'/api/'+path && r.request().method()===method,{timeout:10000});
  await page.goto(origin+'/perfil');
  await expect(page).toHaveURL(/\/login/);
  await page.locator('input[name=email]').fill('browser@example.org');
  await page.locator('input[name=password]').fill('test-only');
  const login=response('auth/login','POST');
  const read=response('rate/preferences','GET');
  await page.locator('main form button[type=submit]').click();
  const signedIn=await login;
  assert.equal(signedIn.status(),200);
  assert.equal('token' in await signedIn.json(),false);
  assert.equal((await read).status(),200);
  await expect(page).toHaveURL(origin+'/perfil');
  const cookies=await context.cookies(origin);
  const session=cookies.find(c=>c.name==='__Host-lms_session');
  assert.ok(session?.secure && session.httpOnly && session.sameSite==='Lax');
  assert.equal(await page.evaluate(()=>document.cookie.includes('__Host-lms_session=')),false);
  await page.reload();
  const main=page.locator('main');
  await main.getByRole('button',{name:/Categorias ocultas/}).click();
  await main.getByRole('button',{name:'Animação',exact:true}).click();
  const saved=response('rate/preferences','PUT');
  await main.getByRole('button',{name:'Salvar alterações'}).click();
  const updated=await saved;
  assert.equal(updated.status(),200);
  assert.equal(updated.request().headers().authorization,undefined);
  assert.deepEqual((await updated.json()).hiddenGenres,[16]);
  await page.getByRole('button',{name:'Menu da conta'}).click();
  const logout=response('auth/logout','POST');
  await page.getByRole('button',{name:'Sair da conta'}).click();
  assert.equal((await logout).status(),204);
  await expect.poll(async()=>(await context.cookies(origin)).some(c=>c.name.startsWith('__Host-lms_'))).toBe(false);
  assert.equal((await context.request.get(origin+'/api/rate/preferences')).status(),401);
  console.log('OK sessão real no navegador, preferências, recarga e saída');
} finally {
  await browser?.close();
  await server.close();
}
