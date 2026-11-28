import {expect,test,type Browser,type Page} from '@playwright/test';
import type {ClubFeed,ClubMessage,Profile} from '@infini-golf/shared';

// These journeys create only disposable validation accounts and messages.
// Inherit the preview bypass cookie, never a player's game session.
test.use({serviceWorkers:'block',trace:'off',screenshot:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 let preview=false;
 try{const url=new URL(baseURL||'');preview=url.protocol==='https:'&&/^infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(url.hostname);}catch{}
 test.skip(!preview||process.env.E2E_CLUB_WRITES!=='1','Club writes require the isolated protected preview and E2E_CLUB_WRITES=1.');
 await page.context().clearCookies({name:'cg_session'});
});

const tag=()=>crypto.randomUUID().slice(0,8);
const composer=(page:Page)=>page.getByRole('textbox',{name:'Club message',exact:true});
const invitation=(page:Page)=>page.getByRole('region',{name:'Ready to share a course?',exact:true});
const message=(page:Page,id:string)=>page.locator(`article[data-message-id="${id}"]`);
const requestFor=(page:Page,path:string,method:string)=>page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()===method);
function account(){return {name:'Course sharing '+tag(),email:`club-share-${crypto.randomUUID()}@example.test`,password:'Preview:'+crypto.randomUUID()};}
async function profile(page:Page){const response=await page.request.get('/api/session');expect(response.ok()).toBe(true);return await response.json() as Profile;}
async function feed(page:Page){const response=await page.request.get('/api/club');expect(response.ok()).toBe(true);return await response.json() as ClubFeed;}
async function home(page:Page){await profile(page);await page.goto('/');await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();await expect(page.locator('.profile-chip')).not.toContainText('Guest golfer');}
async function helloShare(page:Page){
 await home(page);await page.getByLabel('Search holes',{exact:true}).fill('Hello, Cup');await expect(page.locator('.hole-card')).toHaveCount(1);
 await page.getByRole('button',{name:'Share Hello, Cup',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Share this course',exact:true});
 await expect(dialog.getByLabel('Course link',{exact:true})).toHaveValue(/^https:\/\/[^/]+\/[A-HJ-NP-Z2-9]{7}$/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await dialog.evaluate(element=>{const rect=element.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth;})).toBe(true);
 const url=await dialog.getByLabel('Course link',{exact:true}).inputValue(),code=new URL(url).pathname.slice(1);
 const resolved=await page.request.get('/api/links/resolve/'+code);expect(resolved.ok()).toBe(true);expect(await resolved.json()).toEqual({kind:'hole',id:'hello-cup',version:2});
 await dialog.locator('summary').filter({hasText:'Preview your message'}).click();const text=await dialog.getByLabel('Share message',{exact:true}).inputValue();expect(text).toContain('Hello, Cup');expect(text).toContain(url);
 return {dialog,url,code,text};
}
async function inviteFromHome(page:Page){const shared=await helloShare(page);await shared.dialog.getByRole('button',{name:'Share in Club',exact:true}).click();await expect(shared.dialog).toHaveCount(0);await expect(page).toHaveURL(/\/club$/);await expect(invitation(page)).toBeVisible();await expect(invitation(page).locator('.club-invitation-text')).toHaveText(shared.text);return shared;}
async function registerUI(page:Page){
 const data=account();await page.getByRole('button',{name:'Create account',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Keep my progress',exact:true});
 await dialog.getByLabel('Display name',{exact:true}).fill(data.name);await dialog.getByLabel('Email',{exact:true}).fill(data.email);await dialog.getByLabel('Password',{exact:true}).fill(data.password);await dialog.getByRole('button',{name:'Create account',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(composer(page)).toBeEnabled();const saved=await profile(page);expect(saved).toMatchObject({name:data.name,isGuest:false,role:'player'});return saved;
}
async function registerFixture(page:Page){await profile(page);const response=await page.request.post('/api/account/upgrade',{data:account()});expect(response.ok(),await response.text()).toBe(true);return await profile(page);}
async function secondGuest(browser:Browser,page:Page,baseURL:string){
 const cookies=(await page.context().storageState()).cookies.filter(cookie=>cookie.name==='_vercel_jwt');
 const context=await browser.newContext({baseURL,storageState:{cookies,origins:[]},serviceWorkers:'block',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'},viewport:{width:1366,height:768}}),reader=await context.newPage();
 await profile(reader);await reader.goto('/club');await expect(reader.getByRole('heading',{name:'Infinigolf Club',exact:true})).toBeVisible();return {context,page:reader};
}
async function postDraft(page:Page,expected:string){const response=requestFor(page,'/api/club/messages','POST');await page.getByRole('button',{name:'Send message',exact:true}).click();const received=await response;expect(received.ok(),await received.text()).toBe(true);const saved=await received.json() as ClubMessage;expect(saved.message).toBe(expected.trim());await expect(message(page,saved.id)).toContainText(expected.trim());await expect(composer(page)).toHaveValue('');return saved;}
function trackPosts(page:Page){const posts:string[]=[];page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/club/messages')posts.push(request.postDataJSON().message);});return posts;}
async function openExactCourse(page:Page,id:string,code:string,baseURL:string){
 const anchor=message(page,id).getByRole('link',{name:`Open course ${code} in a new tab`,exact:true});await expect(anchor).toHaveCount(1);await expect(anchor).toHaveAttribute('href','/'+code);await expect(anchor).toHaveAttribute('target','_blank');const rel=await anchor.getAttribute('rel');expect(rel?.split(/\s+/)).toEqual(expect.arrayContaining(['noopener','noreferrer']));
 const opened=page.context().waitForEvent('page');await anchor.click();const destination=await opened;
 try{await expect(destination).toHaveURL(new URL('/'+code,baseURL).href);await expect(destination.locator('.play-heading')).toContainText('Hello, Cup');expect(await destination.evaluate(()=>window.opener===null)).toBe(true);const resolved=await destination.request.get('/api/links/resolve/'+code);expect(resolved.ok()).toBe(true);expect(await resolved.json()).toEqual({kind:'hole',id:'hello-cup',version:2});}finally{await destination.close();}
}

test('a guest shares from the homepage, signs up, reviews before posting, and another reader opens the exact course',async({page,browser,baseURL},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width:360,height:800});const posts=trackPosts(page),shared=await inviteFromHome(page);
 await expect(invitation(page).getByRole('button',{name:'Add to message',exact:true})).toBeDisabled();await expect(composer(page)).toHaveCount(0);expect(posts).toEqual([]);expect((await feed(page)).canPost).toBe(false);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await invitation(page).evaluate(element=>{const rect=element.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth;})).toBe(true);await info.attach('club-course-mobile-guest-invitation',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 const author=await registerUI(page);await expect(invitation(page)).toBeVisible();await expect(composer(page)).toHaveValue('');expect(posts).toEqual([]);
 await invitation(page).getByRole('button',{name:'Add to message',exact:true}).click();await expect(invitation(page)).toHaveCount(0);await expect(composer(page)).toHaveValue(shared.text);await expect(composer(page)).toBeFocused();await expect(page.getByRole('status').filter({hasText:'Invitation added. Review it, then send when ready.'})).toBeVisible();expect(posts).toEqual([]);
 const saved=await postDraft(page,shared.text);expect(posts).toEqual([shared.text]);expect(saved.author.id).toBe(author.id);const reader=await secondGuest(browser,page,baseURL!);
 try{expect((await profile(reader.page)).id).not.toBe(author.id);expect((await feed(reader.page)).canPost).toBe(false);await expect(message(reader.page,saved.id)).toContainText(shared.text);await reader.page.reload();await expect(message(reader.page,saved.id)).toContainText(shared.text);await openExactCourse(reader.page,saved.id,shared.code,baseURL!);}finally{await reader.context.close();}
});

test('an invitation preserves an overflowing draft, then appends to a shorter draft without sending',async({page})=>{
 await registerFixture(page);const posts=trackPosts(page),shared=await inviteFromHome(page),full=('Keep this entire draft '+tag()+' ').padEnd(500,'x');await composer(page).fill(full);
 await invitation(page).getByRole('button',{name:'Add to message',exact:true}).click();await expect(composer(page)).toHaveValue(full);await expect(invitation(page)).toBeVisible();await expect(invitation(page).locator('.club-invitation-text')).toHaveText(shared.text);await expect(page.getByRole('alert')).toContainText('Shorten your draft');await expect(page.getByRole('alert')).toContainText('Your draft has not changed.');expect(posts).toEqual([]);
 const prefix='A little recommendation '+tag()+'.';await composer(page).fill(prefix);await invitation(page).getByRole('button',{name:'Add to message',exact:true}).click();await expect(composer(page)).toHaveValue(prefix+'\n\n'+shared.text);await expect(composer(page)).toBeFocused();await expect(invitation(page)).toHaveCount(0);await expect(page.getByRole('alert')).toHaveCount(0);expect(posts).toEqual([]);expect((await feed(page)).messages.some(item=>item.message.includes(prefix))).toBe(false);
});

test('typed hostile URLs stay plain text while a canonical course link opens locally and preserves the source draft',async({page,baseURL})=>{
 await registerFixture(page);const shared=await helloShare(page);await shared.dialog.getByRole('button',{name:'Close',exact:true}).click();await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Club',exact:true}).click();await expect(composer(page)).toBeEnabled();
 const text=[`Link safety ${tag()}`,`https://infini.golf/${shared.code}`,`https://example.test/${shared.code}`,`https://infini.golf.evil.test/${shared.code}`,`https://infini.golf@evil.test/${shared.code}`,`https://evil.test/?next=https://infini.golf/${shared.code}`,'javascript:alert(1)',`golfer@infini.golf/${shared.code}`,'mailto:golfer@infini.golf'].join('\n');expect(text.length).toBeLessThanOrEqual(500);await composer(page).fill(text);const saved=await postDraft(page,text);
 await expect(message(page,saved.id).getByRole('link')).toHaveCount(1);await expect(message(page,saved.id)).toContainText('javascript:alert(1)');await expect(message(page,saved.id)).toContainText(`https://infini.golf@evil.test/${shared.code}`);await expect(message(page,saved.id).locator('script,iframe,img')).toHaveCount(0);
 const draft='Keep my unfinished thought '+tag();await composer(page).fill(draft);await openExactCourse(page,saved.id,shared.code,baseURL!);await expect(page).toHaveURL(/\/club$/);await expect(composer(page)).toHaveValue(draft);expect((await feed(page)).messages.some(item=>item.message===draft)).toBe(false);
});
