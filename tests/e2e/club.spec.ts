import {expect,test,type Browser,type Page,type Response} from '@playwright/test';
import type {ClubFeed,ClubMessage,ClubAdminPage,Profile} from '@infini-golf/shared';

// Real messages/accounts belong only to the explicitly enabled validation
// branch. Retain the host bypass cookie; never reuse a player's game identity.
test.use({serviceWorkers:'block',trace:'off',screenshot:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 let preview=false;try{const url=new URL(baseURL||'');preview=url.protocol==='https:'&&/^infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(url.hostname);}catch{}
 test.skip(!preview||process.env.E2E_CLUB_WRITES!=='1','Club writes require the isolated protected preview and E2E_CLUB_WRITES=1.');
 await page.context().clearCookies({name:'cg_session'});
});
const tag=()=>crypto.randomUUID().slice(0,8);
const composer=(page:Page)=>page.getByRole('textbox',{name:'Club message',exact:true});
const message=(page:Page,id:string)=>page.locator(`article[data-message-id="${id}"]`);
const requestFor=(page:Page,path:string,method:string)=>page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()===method);
async function ok(response:Response){expect(response.ok(),await response.text()).toBe(true);}
async function openClub(page:Page){await page.goto('/club');await expect(page.getByRole('heading',{name:'Infinigolf Club',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'Club conversation',exact:true})).toBeVisible();await expect(page.locator('.profile-chip')).not.toContainText('Guest golfer');}
async function refresh(page:Page){const loaded=requestFor(page,'/api/club','GET');await page.getByRole('button',{name:'Refresh Club',exact:true}).click();await ok(await loaded);}
async function profile(page:Page){const response=await page.request.get('/api/session');expect(response.ok()).toBe(true);return await response.json() as Profile;}
async function feed(page:Page){const response=await page.request.get('/api/club');expect(response.ok()).toBe(true);return await response.json() as ClubFeed;}
function credentials(){const id=tag();return {name:'Club golfer '+id,email:`club-preview-${crypto.randomUUID()}@example.test`,password:'Preview:'+crypto.randomUUID()};}
async function registerUI(page:Page){
 const account=credentials();await openClub(page);await page.getByRole('button',{name:'Create account',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Keep my progress',exact:true});await expect(dialog).toBeVisible();await dialog.getByLabel('Display name',{exact:true}).fill(account.name);await dialog.getByLabel('Email',{exact:true}).fill(account.email);await dialog.getByLabel('Password',{exact:true}).fill(account.password);await dialog.getByRole('button',{name:'Create account',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(composer(page)).toBeEnabled();const registered=await profile(page);expect(registered).toMatchObject({name:account.name,isGuest:false,role:'player'});return registered;
}
async function registerFixture(page:Page){
 await profile(page);const account=credentials(),response=await page.request.post('/api/account/upgrade',{data:account});expect(response.ok(),await response.text()).toBe(true);await openClub(page);await expect(composer(page)).toBeEnabled();return await profile(page);
}
async function secondContext(browser:Browser,page:Page,baseURL:string){
 const cookies=(await page.context().storageState()).cookies.filter(cookie=>cookie.name==='_vercel_jwt');
 const context=await browser.newContext({baseURL,storageState:{cookies,origins:[]},serviceWorkers:'block',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'},viewport:{width:1366,height:768}});return {context,page:await context.newPage()};
}
async function send(page:Page,text:string){await composer(page).fill(text);const response=requestFor(page,'/api/club/messages','POST');await page.getByRole('button',{name:'Send message',exact:true}).click();const received=await response;await ok(received);const saved=await received.json() as ClubMessage;expect(saved.message).toBe(text.trim());await expect(message(page,saved.id)).toContainText(text.trim());await expect(composer(page)).toHaveValue('');return saved;}
async function report(page:Page,id:string,reason:'spam'|'harassment'|'unsafe'|'other'='spam'){
 await message(page,id).getByRole('button',{name:'Report',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Report message',exact:true});await expect(dialog).toBeVisible();await dialog.getByRole('combobox',{name:'Report reason',exact:true}).selectOption(reason);const response=requestFor(page,'/api/club/reports','POST');await dialog.getByRole('button',{name:'Send report',exact:true}).click();await ok(await response);await expect(dialog).toHaveCount(0);
}

test('360px guests read Club, cannot mutate or moderate, and enter separate account forms after Feedback',async({page},info)=>{
 await page.goto('/');await expect(page.locator('.profile-chip')).not.toContainText('Guest golfer');const art=page.locator('img[src="/art/infini-golf-landscape.png"]').first();await expect(art).toBeVisible();await expect.poll(()=>art.evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBe(1672);await art.evaluate(image=>(image as HTMLImageElement).decode());await info.attach('club-desktop-hub-art',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});await page.setViewportSize({width:360,height:800});const nav=page.getByRole('navigation',{name:'Main navigation'}),names=await nav.getByRole('button').allTextContents(),friend=names.findIndex(name=>name.trim()==='Friends');expect(friend).toBeGreaterThanOrEqual(0);expect(names.slice(friend,friend+3).map(name=>name.trim())).toEqual(['Friends','Player Feedback','Club']);await expect(nav).not.toContainText(/admin|moderation/i);
 await nav.getByRole('button',{name:'Club',exact:true}).click();await expect(page).toHaveURL(/\/club$/);await expect(page.getByRole('heading',{name:'Infinigolf Club',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'Club conversation',exact:true})).toBeVisible();expect((await feed(page)).canPost).toBe(false);
 expect((await page.request.post('/api/club/messages',{data:{idempotencyKey:crypto.randomUUID(),message:'Guest post must be refused.'}})).status()).toBe(403);expect((await page.request.get('/api/admin/club')).status()).toBe(403);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();let account=page.getByRole('dialog',{name:'Sign in',exact:true});await expect(account.getByLabel('Display name',{exact:true})).toHaveCount(0);await account.getByRole('button',{name:'Close',exact:true}).click();await page.getByRole('button',{name:'Create account',exact:true}).click();account=page.getByRole('dialog',{name:'Keep my progress',exact:true});await expect(account.getByLabel('Display name',{exact:true})).toBeVisible();await account.getByRole('button',{name:'Close',exact:true}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);const bounds=await nav.getByRole('button',{name:'Club',exact:true}).boundingBox();expect(bounds).toBeTruthy();expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(360);await info.attach('club-mobile-guest',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 await page.reload();await expect(page.getByRole('heading',{name:'Infinigolf Club',exact:true})).toBeVisible();await page.goto('/admin/club');await expect(page.getByRole('heading',{name:'Staff access required',exact:true})).toBeVisible();
});

test('Club displays approved responsive artwork and an invitation with its own deep link',async({page},info)=>{
 await openClub(page);const portrait=page.locator('.club-desktop-art img');await expect(portrait).toBeVisible();await expect.poll(()=>portrait.evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBe(1024);await portrait.evaluate(image=>(image as HTMLImageElement).decode());await expect(page.getByRole('log',{name:'Lounge messages'})).toBeVisible();await info.attach('club-desktop-lounge',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 await page.getByRole('button',{name:'Share Club',exact:true}).click();const share=page.getByRole('dialog',{name:'Invite someone to the Club',exact:true});await expect(share).toBeVisible();await expect(share.getByLabel('Club link',{exact:true})).toHaveValue(/^https:\/\/[^/]+\/club$/);const art=share.locator('img');await expect.poll(()=>art.evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBe(1672);await art.evaluate(image=>(image as HTMLImageElement).decode());await share.getByRole('button',{name:'Close',exact:true}).click();
 await page.setViewportSize({width:800,height:900});await expect.poll(()=>portrait.evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBe(1254);await portrait.evaluate(image=>(image as HTMLImageElement).decode());expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.setViewportSize({width:360,height:800});await page.locator('.club-mobile-art summary').click();const square=page.locator('.club-mobile-art img');await expect(square).toBeVisible();await expect.poll(()=>square.evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBe(1254);await square.evaluate(image=>(image as HTMLImageElement).decode());expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('two UI-registered people exchange real safely rendered messages, reload, and remove an own message',async({page,browser,baseURL})=>{
 test.setTimeout(120000);const alice=await registerUI(page),other=await secondContext(browser,page,baseURL!);
 try{
  const bob=await registerUI(other.page);expect(bob.id).not.toBe(alice.id);const text=`Hello ${tag()} <img src=x onerror="window.clubUnsafe=1"> <script>window.clubUnsafe=2</script>`,first=await send(page,text);await refresh(other.page);await expect(message(other.page,first.id)).toContainText(text);await expect(message(other.page,first.id).locator('img,script,iframe')).toHaveCount(0);expect(await other.page.evaluate(()=>(window as any).clubUnsafe)).toBeUndefined();
  const reply=await send(other.page,'Good putt, '+tag()+'. Preview conversation reply.');await refresh(page);await expect(message(page,reply.id)).toContainText(reply.message);await expect(message(page,reply.id)).toContainText(bob.name);await page.reload();await expect(message(page,first.id)).toContainText(text);await expect(message(page,reply.id)).toContainText(reply.message);
  expect((await other.page.request.delete('/api/club/messages/'+first.id)).status()).toBe(403);expect((await other.page.request.get('/api/admin/club')).status()).toBe(403);
  await message(page,first.id).getByRole('button',{name:'Remove',exact:true}).click();const confirm=page.getByRole('dialog',{name:'Remove your message?',exact:true}),removed=requestFor(page,'/api/club/messages/'+first.id,'DELETE');await confirm.getByRole('button',{name:'Remove message',exact:true}).click();await ok(await removed);await expect(message(page,first.id)).toHaveCount(0);await refresh(other.page);await expect(message(other.page,first.id)).toHaveCount(0);expect((await feed(other.page)).messages.some(m=>m.id===reply.id)).toBe(true);
 }finally{await other.context.close();}
});

test('composer validates bounds and a pending lost-response retry retains one idempotent message',async({page})=>{
 await registerFixture(page);await expect(page.getByRole('button',{name:'Send message',exact:true})).toBeDisabled();await composer(page).fill('   ');await expect(page.getByRole('button',{name:'Send message',exact:true})).toBeDisabled();await expect(composer(page)).toHaveAttribute('maxlength','500');const text=('Limit '+tag()+' ').padEnd(500,'x');await composer(page).fill(text);
 const oversized=await page.request.post('/api/club/messages',{data:{idempotencyKey:crypto.randomUUID(),message:'x'.repeat(501)}});expect(oversized.status()).toBe(400);
 let release!:()=>void,entered!:()=>void,first=true,committed:ClubMessage|undefined;const hold=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;}),keys:string[]=[];
 await page.route('**/api/club/messages',async route=>{if(route.request().method()!=='POST'){await route.continue();return;}keys.push(route.request().postDataJSON().idempotencyKey);if(first){first=false;const response=await route.fetch();expect(response.ok(),await response.text()).toBe(true);committed=await response.json();entered();await hold;await route.abort('failed');}else await route.continue();});
 try{
  await page.getByRole('button',{name:'Send message',exact:true}).click();await arrived;await expect(page.getByRole('button',{name:'Sending…',exact:true})).toBeDisabled();await expect(composer(page)).toHaveValue(text);release();await expect(page.getByRole('button',{name:'Retry send',exact:true})).toBeVisible();await expect(composer(page)).toHaveValue(text);
  const response=requestFor(page,'/api/club/messages','POST');await page.getByRole('button',{name:'Retry send',exact:true}).click();const retry=await response;await ok(retry);expect((await retry.json() as ClubMessage).id).toBe(committed!.id);expect(keys).toHaveLength(2);expect(keys[1]).toBe(keys[0]);await expect(composer(page)).toHaveValue('');expect((await feed(page)).messages.filter(m=>m.id===committed!.id)).toHaveLength(1);
 }finally{release();}
});

test('reporting and mute/unmute work through controls and mute affects only its reader',async({page,browser,baseURL})=>{
 const reader=await registerFixture(page),other=await secondContext(browser,page,baseURL!);
 try{
  const author=await registerFixture(other.page),saved=await send(other.page,'Mute and report preview '+tag());await refresh(page);await report(page,saved.id,'other');
  const muted=requestFor(page,'/api/club/mutes','POST');await message(page,saved.id).getByRole('button',{name:'Mute',exact:true}).click();await ok(await muted);await expect(message(page,saved.id)).toHaveCount(0);expect((await feed(page)).muted).toEqual(expect.arrayContaining([expect.objectContaining({id:author.id})]));expect((await feed(other.page)).messages.some(m=>m.id===saved.id)).toBe(true);expect((await feed(other.page)).muted.some(person=>person.id===reader.id)).toBe(false);
  await page.reload();await expect(message(page,saved.id)).toHaveCount(0);await page.locator('.club-muted > summary').click();const unmuted=requestFor(page,'/api/club/mutes','POST');await page.getByRole('button',{name:'Unmute '+author.name,exact:true}).click();await ok(await unmuted);await expect(message(page,saved.id)).toContainText(saved.message);expect((await feed(page)).muted.some(person=>person.id===author.id)).toBe(false);
 }finally{await other.context.close();}
});

test('offline drafts remain unsent and a real cookie change refuses the old identity until explicit reload',async({page})=>{
 const original=await registerFixture(page);const text='Offline draft '+tag();await composer(page).fill(text);let posts=0;page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/club/messages')posts++;});await page.context().setOffline(true);
 try{await expect(composer(page)).toHaveValue(text);await expect(page.getByRole('button',{name:'Send message',exact:true})).toBeDisabled();await page.waitForTimeout(200);await expect(composer(page)).toHaveValue(text);}finally{await page.context().setOffline(false);}
 expect(posts).toBe(0);await page.waitForTimeout(1500);expect(posts).toBe(0);await expect(composer(page)).toHaveValue(text);expect((await feed(page)).messages.some(m=>m.message===text)).toBe(false);
 // Hold background feed reads only to exercise a send before polling notices
 // the changed cookie. Both identity changes and the refused send hit the real
 // preview backend; no profile, response or result is fabricated.
 let release!:()=>void,nextId='';const held=new Promise<void>(resolve=>{release=resolve;});await page.route('**/api/club',async route=>{await held;await route.continue();});
 try{
  const out=await page.request.post('/api/account/signout',{data:{}});expect(out.ok()).toBe(true);const next=await profile(page);expect(next.isGuest).toBe(true);expect(next.id).not.toBe(original.id);nextId=next.id;
  const rejected=requestFor(page,'/api/club/messages','POST');await page.getByRole('button',{name:'Send message',exact:true}).click();const refused=await rejected;expect(refused.status()).toBe(409);expect(refused.request().headers()['x-club-viewer']).toBe(original.id);await expect(composer(page)).toHaveValue(text);expect((await page.request.get('/api/club',{headers:{'x-club-viewer':original.id}})).status()).toBe(409);expect((await feed(page)).messages.some(m=>m.message===text)).toBe(false);await expect(page.getByRole('button',{name:'Reload Club',exact:true})).toBeVisible();
 }finally{release();await page.unroute('**/api/club');}
 await page.getByRole('button',{name:'Reload Club',exact:true}).click();await expect(page.locator('.club-account-note')).toBeVisible();await expect(composer(page)).toHaveCount(0);const afterReload=await feed(page);expect(afterReload).toMatchObject({viewerId:nextId,canPost:false,muted:[]});expect(afterReload.messages.some(m=>m.message===text)).toBe(false);
});

test('hidden Club pauses feed polling and refreshes when visible again',async({page})=>{
 await registerFixture(page);let reads=0;page.on('request',r=>{if(r.method()==='GET'&&new URL(r.url()).pathname==='/api/club')reads++;});await refresh(page);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));});await page.waitForTimeout(200);const before=reads;await page.waitForTimeout(5600);expect(reads).toBe(before);
 const resumed=requestFor(page,'/api/club','GET');await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'));});await ok(await resumed);expect(reads).toBeGreaterThan(before);
});

test.describe('registered preview staff',()=>{
 // Staff credentials are supplied privately. Neither traces nor failure
 // screenshots may retain their form fields.
 test('staff remove a reported message, restrict and restore its author, resolve it, then lose access on sign-out',async({page,browser,baseURL})=>{
  test.setTimeout(120000);test.skip(!process.env.E2E_FEEDBACK_ADMIN_EMAIL||!process.env.E2E_FEEDBACK_ADMIN_PASSWORD,'Registered staff credentials are supplied privately for the validation preview.');
  const reporter=await registerFixture(page),other=await secondContext(browser,page,baseURL!);
  try{
   const author=await registerFixture(other.page),saved=await send(other.page,'Staff review preview '+tag());await refresh(page);await report(page,saved.id,'other');
   await page.goto('/admin/club');await expect(page.getByRole('heading',{name:'Staff access required',exact:true})).toBeVisible();await page.getByRole('button',{name:'Sign in to staff account',exact:true}).click();const account=page.getByRole('dialog',{name:'Sign in',exact:true});await expect(account.getByLabel('Display name',{exact:true})).toHaveCount(0);await account.getByLabel('Email',{exact:true}).fill(process.env.E2E_FEEDBACK_ADMIN_EMAIL!);await account.getByLabel('Password',{exact:true}).fill(process.env.E2E_FEEDBACK_ADMIN_PASSWORD!);await account.getByRole('button',{name:'Sign in',exact:true}).click();await expect(account).toHaveCount(0);expect(await profile(page)).toMatchObject({isGuest:false,role:'staff'});
   await expect(page.getByRole('heading',{name:'Club moderation',exact:true})).toBeVisible();await expect(page.getByRole('navigation',{name:'Main navigation'})).not.toContainText(/admin|moderation/i);const listed=await page.request.get('/api/admin/club');expect(listed.ok()).toBe(true);const reported=(await listed.json() as ClubAdminPage).reports.find(item=>item.message.id===saved.id&&item.reporter.id===reporter.id);expect(reported).toBeTruthy();
   const row=page.getByRole('button',{name:`Open report by ${reporter.name}: other`,exact:true});await row.click();const detail=page.getByRole('region',{name:'Selected Club report',exact:true});await expect(detail).toContainText(saved.message);await expect(detail).toContainText(reported!.id);
   await detail.getByRole('button',{name:'Remove reported message',exact:true}).click();const confirmation=page.getByRole('dialog',{name:'Remove reported message?',exact:true}),removed=requestFor(page,'/api/club/messages/'+saved.id,'DELETE');await confirmation.getByRole('button',{name:'Remove message',exact:true}).click();await ok(await removed);await expect(confirmation).not.toBeVisible();await expect(detail).toContainText('This message is removed from the lounge.');await refresh(other.page);await expect(message(other.page,saved.id)).toHaveCount(0);
   await detail.getByRole('combobox',{name:'Posting restriction',exact:true}).selectOption('24');await detail.getByRole('textbox',{name:'Restriction reason',exact:true}).fill('Preview acceptance restriction; restored in this same journey.');const restricted=requestFor(page,'/api/admin/club/restrictions','POST');await detail.getByRole('button',{name:'Apply posting restriction',exact:true}).click();await ok(await restricted);await refresh(other.page);await expect(composer(other.page)).toBeDisabled();expect(await feed(other.page)).toMatchObject({viewerId:author.id,canPost:false,restrictedUntil:expect.any(String)});expect((await other.page.request.post('/api/club/messages',{data:{idempotencyKey:crypto.randomUUID(),message:'Restricted post must not be stored.'}})).status()).toBe(403);
   await detail.getByRole('combobox',{name:'Posting restriction',exact:true}).selectOption('0');await detail.getByRole('textbox',{name:'Restriction reason',exact:true}).fill('Preview acceptance complete; restoring posting.');const lifted=requestFor(page,'/api/admin/club/restrictions','POST');await detail.getByRole('button',{name:'Lift posting restriction',exact:true}).click();await ok(await lifted);await refresh(other.page);await expect(composer(other.page)).toBeEnabled();expect(await feed(other.page)).toMatchObject({canPost:true,restrictedUntil:null});await page.waitForTimeout(3100);await send(other.page,'Posting restored '+tag());
   const resolved=requestFor(page,'/api/admin/club/reports/'+reported!.id,'PATCH');await detail.getByRole('button',{name:'Mark resolved',exact:true}).click();await ok(await resolved);const stored=await page.request.get('/api/admin/club?status=resolved');expect(stored.ok()).toBe(true);expect((await stored.json() as ClubAdminPage).reports).toEqual(expect.arrayContaining([expect.objectContaining({id:reported!.id,status:'resolved',removed:true})]));await page.reload();await expect(page.getByRole('heading',{name:'Club moderation',exact:true})).toBeVisible();await page.getByRole('combobox',{name:'Report status',exact:true}).selectOption('resolved');await row.click();await expect(detail).toContainText(saved.message);await expect(detail.getByRole('button',{name:'Reopen report',exact:true})).toBeVisible();
   await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page.getByRole('heading',{name:'Club moderation',exact:true})).toHaveCount(0);await expect.poll(async()=>(await page.request.get('/api/admin/club')).status()).toBe(403);await expect(page.getByRole('heading',{name:'Staff access required',exact:true})).toBeVisible();
  }finally{await other.context.close();}
 });
});
