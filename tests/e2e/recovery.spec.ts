import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createServer,type Server} from 'node:http';

async function shot(page:Page){await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Aim degrees',{exact:true}).fill('-90');await page.getByLabel('Power percent',{exact:true}).fill('42');await page.getByRole('button',{name:'Shoot',exact:true}).click();}
async function outboxCount(page:Page){return page.evaluate(()=>new Promise<number>((resolve,reject)=>{const request=indexedDB.open('create-golf-v1');request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,r=db.transaction('outbox').objectStore('outbox').count();r.onsuccess=()=>{resolve(r.result);db.close();};};}));}

test('offline completion survives reload and reconnecting twice grants exactly once',async({page,context},info)=>{
 test.skip(info.project.name!=='chromium','Service-worker fault injection is measured in Chromium.');
 const ticket=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');
 await page.goto('/h/hello-cup?v=1');await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();expect((await ticket).ok()).toBe(true);
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 const before=await(await page.request.get('/api/session')).json();
 await context.setOffline(true);await shot(page);await expect(page.getByText('Hole in one!',{exact:true})).toBeVisible();await expect(page.getByRole('status')).toContainText('Round saved for retry');await expect.poll(()=>outboxCount(page)).toBe(1);
 await page.screenshot({path:'docs/evidence/chromium-offline-result.png',fullPage:true});
 await page.reload();await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.offline-banner')).toBeVisible();await expect.poll(()=>outboxCount(page)).toBe(1);
 await context.setOffline(false);await expect.poll(()=>outboxCount(page)).toBe(0);
 const first=await(await page.request.get('/api/session')).json();expect(first.id).toBe(before.id);expect(first.coins).toBeGreaterThan(before.coins);expect(first.firstClears).toContain('hello-cup');
 await context.setOffline(true);await context.setOffline(false);await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Saved rounds & recovery'}).click();await page.getByRole('button',{name:'Retry verification',exact:true}).click();await expect(page.getByText('All rounds are up to date.')).toBeVisible();
 const second=await(await page.request.get('/api/session')).json();expect(second.coins).toBe(first.coins);expect(second.xp).toBe(first.xp);expect(second.entitlements).toEqual(first.entitlements);
});

test('a service-worker update waits until the round and editor are left',async({page,baseURL},info)=>{
 test.skip(info.project.name!=='chromium','Service-worker update injection is measured in Chromium.');
 const original=await readFile('dist/web/sw.js','utf8');
 let revision=0;const proxy=createServer(async(req,res)=>{try{if(req.url==='/sw.js'){res.setHeader('Content-Type','text/javascript');res.setHeader('Cache-Control','no-store');res.end(original+'\n// Acceptance revision '+revision);return;}const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value&&!['host','content-length','connection','accept-encoding'].includes(key))headers.set(key,Array.isArray(value)?value.join(','):value);if(headers.has('origin'))headers.set('origin',baseURL!);const response=await fetch(baseURL!+(req.url||'/'),{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});res.statusCode=response.status;response.headers.forEach((value,key)=>{if(!['content-encoding','content-length','transfer-encoding'].includes(key))res.setHeader(key,value);});res.end(Buffer.from(await response.arrayBuffer()));}catch{res.statusCode=502;res.end('Acceptance proxy failed');}});
 await new Promise<void>(resolve=>proxy.listen(0,'127.0.0.1',resolve));
 try{await page.goto(`http://127.0.0.1:${(proxy.address() as {port:number}).port}/h/hello-cup?v=2`);await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);revision++;
 await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg?.update();});
 await expect.poll(()=>page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(true);
 await expect(page.locator('.update-banner')).toHaveCount(0);
 await page.getByRole('button',{name:'Create',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();await expect(page.locator('.update-banner')).toHaveCount(0);
 await page.getByRole('button',{name:'Collection',exact:true}).click();await expect(page.locator('.update-banner')).toBeVisible();await page.getByRole('button',{name:'Save & reload',exact:true}).click();await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();
 }finally{proxy.close();proxy.closeAllConnections();}
});

test('iframe on a separate local host is click-to-play and offers full-page identity',async({page,baseURL},info)=>{
 let host:Server|undefined;
 try{host=createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<!doctype html><title>infini.golf embed test host</title><h1>Private embed acceptance</h1><iframe title="Golf embed" src="${baseURL}/embed/h/hello-cup?v=1" width="600" height="620" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" style="border:0"></iframe>`);});
 await new Promise<void>(resolve=>host!.listen(0,'127.0.0.1',resolve));const address=host.address() as {port:number};await page.goto(`http://127.0.0.1:${address.port}`);const frame=page.frameLocator('iframe');
 await expect(frame.getByRole('button',{name:'Click to play',exact:true})).toBeVisible();await expect(frame.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(frame.locator('.scene-status')).toHaveCount(0);await frame.locator('body').press('Space');await expect(frame.getByTestId('strokes')).toHaveText('0 / 12');await expect(frame.getByRole('link',{name:'Open full game · sign in & keep rewards'})).toHaveAttribute('target','_blank');await frame.getByRole('button',{name:'Click to play',exact:true}).click();await expect(frame.locator('.scene-status')).toHaveCount(0);await frame.getByRole('button',{name:'Aim controls',exact:true}).click();await frame.getByLabel('Aim degrees',{exact:true}).fill('-90');await frame.getByLabel('Power percent',{exact:true}).fill('42');await expect(frame.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();await frame.getByRole('button',{name:'Shoot',exact:true}).click();await expect(frame.getByTestId('strokes')).toHaveText('1 / 12');await expect(frame.locator('.reward-row')).toContainText('Verified');await page.screenshot({path:`docs/evidence/${info.project.name}-iframe.png`,fullPage:true});
 }finally{host?.close();}
});

test('offline draft edits survive reload and save after reconnect',async({page,context},info)=>{
 test.skip(info.project.name!=='chromium','Offline browser lifecycle measured in Chromium.');
 await page.goto('/h/hello-cup?v=2');await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await page.getByRole('button',{name:'Create',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();await expect(page.getByTitle('Save draft now')).toHaveText('Saved');
 await context.setOffline(true);await page.getByLabel('Hole title',{exact:true}).fill('Offline recovery garden');await page.getByTitle('Save draft now').click();await expect(page.getByText('You are offline. Your edits stay on this device. Reconnect to test or publish.')).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();await page.getByRole('button',{name:'Create',exact:true}).click();await expect(page.getByLabel('Hole title',{exact:true})).toHaveValue('Offline recovery garden');await context.setOffline(false);await page.getByTitle('Save draft now').click();await expect(page.getByTitle('Save draft now')).toHaveText('Saved');const drafts=await(await page.request.get('/api/drafts')).json();expect(drafts.some((d:any)=>d.hole.title==='Offline recovery garden')).toBe(true);
});

test('storage denial preserves online putting and explains draft export recovery',async({page})=>{
 await page.addInitScript(()=>{IDBFactory.prototype.open=function(){throw new DOMException('Storage disabled by acceptance test','SecurityError');} as typeof IDBFactory.prototype.open;});
 await page.goto('/h/hello-cup?v=2');await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await shot(page);await expect(page.locator('.reward-row')).toContainText('Verified');await page.getByRole('button',{name:'Create',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();await expect(page.getByText(/Browser recovery is unavailable|Browser storage is unavailable|Export a copy before leaving/).first()).toBeVisible();await expect(page.getByTitle('Save draft now')).toHaveText('Saved');
});
